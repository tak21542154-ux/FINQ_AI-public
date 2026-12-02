"""주간 매출/회원 보고서 (2026-07, Fable5)

매주 월요일 09:00 KST 어드민 텔레그램으로 자동 발송 + 입금봇 /주간보고 로 즉시 조회.
(기존엔 일일 리포트(daily_report.py)만 있었음 — 주간매출 양식 신규.)

집계(백엔드 DB 기준, 지난 7일):
  - 매출: 신규/갱신 라이센스 건수, 투자금 합계, 등급 분포
  - 회원: 신규 가입, 활성 라이센스, 7일 내 만료 임박(연장 영업 대상)
  - 매매: 예약전략 청산 건수/실현손익 (고객 성과 — 홈페이지 수익통계와 동일 원천)
설정: WEEKLY_REPORT_ENABLED=0 으로 끔. 발송 채널은 입금봇 토큰(폴백: 알림봇).
"""
from __future__ import annotations

import asyncio
import logging
import os
from datetime import datetime, timedelta, timezone

import httpx
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.db.database import SessionLocal
from app.engine.paper_fill import format_money
from app.models.models import License, ScheduledStrategy, User
from app.models.payment import Payment
from app.services.fx_rate import detect_currency, get_usd_krw, to_krw

from app.services.grade_names import GRADE_NAMES

logger = logging.getLogger(__name__)

KST = timezone(timedelta(hours=9))

#: ★한 벌로 모았다(2026-09-17)★ 이 표가 두 파일에 똑같이 있었다.
#: 세 번째가 필요해진 자리(가상계좌 주문명)에서 또 베끼지 않으려고 `grade_names`
#: 로 옮겼다. 이름은 그대로 두어 아래 호출부를 건드리지 않는다.
GRADE_LABEL = GRADE_NAMES


def _aware(dt):
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def _week_start_utc(days: int) -> datetime:
    """집계창의 시작 — 한국시간 `days` 일 전의 00:00 에 해당하는 UTC 시각.

    ★`now - 7일` 로 자르면 보고서 제목이 거짓말을 한다★ 제목은 KST 날짜로
    "08/20 ~ 08/27" 라고 적으면서 실제 창은 08/20 09:00 부터였다(월 09:00 발송).
    그래서 08/20 00:00~09:00 의 결제·가입·청산은 **그 주 보고서에서 빠지고**,
    다음 주 창은 그보다 뒤에서 시작하므로 ★어느 주 보고서에도 안 나왔다★.
    미국주식(22:30~05:00 KST)·코인(24시간) 청산과 새벽 카드결제가 그 시간대다.
    KST 자정으로 맞추면 제목의 날짜와 창이 같아지고 빠지는 구간이 없어진다.
    """
    kst_midnight = datetime.now(KST).replace(hour=0, minute=0, second=0, microsecond=0)
    return (kst_midnight - timedelta(days=days)).astimezone(timezone.utc)


def _pnl_line(week_exits: list, week_pnl: float, converted: bool) -> str:
    """실현손익 줄. 청산이 없으면 손익 숫자를 만들어 내지 않는다(§178)."""
    if not week_exits:
        return "· 실현손익 합계: — (청산 없음)"
    sign = "+" if week_pnl >= 0 else ""
    # 환산이 실제로 일어났을 때만 환율을 밝힌다 — 검산할 수 있어야 하고,
    # 없는 환산을 말해서도 안 된다.
    note = f" · 원화 환산, 1 USD={format_money(get_usd_krw(), 'KRW')}" if converted else ""
    return f"· 실현손익 합계: {sign}{format_money(week_pnl, 'KRW')}{note}"


def build_weekly_report(db: Session, days: int = 7) -> str:
    """주간 보고서 본문(텔레그램 HTML) 생성 — I/O 없음, 테스트 가능."""
    now = datetime.now(timezone.utc)
    since = _week_start_utc(days)
    week_label = f"{since.astimezone(KST):%m/%d} ~ {now.astimezone(KST):%m/%d}"

    licenses = db.query(License).all()
    new_lic = [l for l in licenses if _aware(l.created_at) and _aware(l.created_at) >= since]
    renewed = [l for l in licenses
               if _aware(l.updated_at) and _aware(l.updated_at) >= since
               and l not in new_lic]
    active = [l for l in licenses if l.status == "active"
              and _aware(l.end_date) and _aware(l.end_date) >= now]
    expiring = [l for l in active
                if _aware(l.end_date) <= now + timedelta(days=7)]

    new_invest = sum(float(l.investment_amount or 0) for l in new_lic)
    week_invest = new_invest + sum(float(l.investment_amount or 0) for l in renewed)

    # 실결제 매출 — 결제 원장(Payment status='done') 진실원본. 지난 7일 결제 기준.
    # (investment_amount 는 수기 등록 투자금이라 실제 입금과 다를 수 있음 → 실결제 병기, §178)
    paid_when = func.coalesce(Payment.paid_at, Payment.created_at)
    paid_rows = (
        db.query(Payment.amount)
        .filter(Payment.status == "done", paid_when >= since)
        .all()
    )
    week_paid_krw = sum(int(r.amount or 0) for r in paid_rows)
    week_paid_count = len(paid_rows)

    grade_dist: dict[str, int] = {}
    for l in active:
        grade_dist[l.type] = grade_dist.get(l.type, 0) + 1

    new_users = db.query(User).filter(User.created_at >= since).count()

    exited = (
        db.query(ScheduledStrategy)
        .filter(ScheduledStrategy.status == "exited")
        .all()
    )
    week_exits = [s for s in exited
                  if _aware(s.exit_filled_at or s.updated_at or s.created_at)
                  and _aware(s.exit_filled_at or s.updated_at or s.created_at) >= since]
    # ★통화를 섞어 더하지 않는다★ 예전에는 자산군을 안 보고 realized_pnl 을
    # 통째로 더해 "{원}" 을 붙였다 — 국내 100,000원 + 미국 $50 이 "100,050원"
    # 이 됐다(달러가 1/1350 로 뭉개진다). 이 숫자로 매출·성과를 판단하므로
    # 틀리면 안 된다(§178). 다이제스트·수익차트와 **같은 한 벌**(fx_rate)을 쓴다.
    week_pnl = 0.0
    pnl_converted = False
    for s in week_exits:
        currency = detect_currency(s.asset_class)
        amount = float(s.realized_pnl or 0)
        if currency != "KRW" and amount:
            pnl_converted = True
        week_pnl += to_krw(amount, currency)
    wins = sum(1 for s in week_exits if (s.realized_pnl or 0) > 0)

    def _uname(l: License) -> str:
        u = db.query(User).filter(User.id == l.user_id).first()
        return (u.full_name or u.username) if u else f"user{l.user_id}"

    lines = [
        f"📊 <b>주간 보고서</b> ({week_label})",
        "━━━━━━━━━━━━━━━",
        "💰 <b>매출</b>",
        f"· 실결제(결제원장): {week_paid_count}건 / {week_paid_krw:,}원",
        f"· 신규 라이센스: {len(new_lic)}건",
        f"· 갱신/변경: {len(renewed)}건",
        f"· 투자금 등록 합계: {int(week_invest):,}원",
        "",
        "👥 <b>회원</b>",
        f"· 신규 가입: {new_users}명",
        f"· 활성 라이센스: {len(active)}건 "
        + ("(" + ", ".join(f"{GRADE_LABEL.get(g, g)} {n}" for g, n in sorted(grade_dist.items())) + ")" if grade_dist else ""),
    ]
    if expiring:
        lines.append(f"⏰ <b>7일 내 만료 {len(expiring)}건</b> — 연장 영업 대상:")
        for l in sorted(expiring, key=lambda x: _aware(x.end_date))[:8]:
            lines.append(f"   · {_uname(l)} — {_aware(l.end_date).astimezone(KST):%m/%d} 만료 ({GRADE_LABEL.get(l.type, l.type)})")
    else:
        lines.append("⏰ 7일 내 만료 예정 없음")
    lines += [
        "",
        "📈 <b>고객 매매 (예약전략)</b>",
        f"· 청산 {len(week_exits)}건 / 승 {wins}건"
        + (f" (승률 {wins / len(week_exits) * 100:.0f}%)" if week_exits else ""),
        _pnl_line(week_exits, week_pnl, pnl_converted),
        "━━━━━━━━━━━━━━━",
        "입금 반영: 봇에게 \"홍길동 5\" 처럼 보내면 자동 해석 · /도움말",
    ]
    return "\n".join(lines)


async def send_weekly_report() -> bool:
    """보고서 생성 + 어드민 텔레그램 발송."""
    token = os.environ.get("TELEGRAM_DEPOSIT_BOT_TOKEN", "") or os.environ.get("TELEGRAM_BOT_TOKEN", "")
    chat = (os.environ.get("TELEGRAM_ADMIN_CHAT_IDS", "") or os.environ.get("TELEGRAM_ALERT_CHAT_ID", "")).split(",")[0].strip()
    if not (token and chat):
        logger.info("[weekly] 토큰/챗 미설정 — 발송 스킵")
        return False
    db = SessionLocal()
    try:
        text = build_weekly_report(db)
    finally:
        db.close()
    try:
        async with httpx.AsyncClient(timeout=10) as c:
            r = await c.post(f"https://api.telegram.org/bot{token}/sendMessage",
                             json={"chat_id": chat, "text": text, "parse_mode": "HTML"})
            ok = r.status_code == 200 and r.json().get("ok")
        logger.info("[weekly] 발송 %s", "OK" if ok else "실패")
        return bool(ok)
    except Exception as e:  # noqa: BLE001
        logger.warning("[weekly] 발송 실패: %s", e)
        return False


async def weekly_report_loop() -> None:
    """매주 월요일 09:00 KST 발송 — main.py lifespan 등록."""
    if os.environ.get("WEEKLY_REPORT_ENABLED", "1").lower() in ("0", "false", "no"):
        logger.info("[weekly] 비활성 (WEEKLY_REPORT_ENABLED=0)")
        return
    sent_for: str | None = None
    while True:
        now = datetime.now(KST)
        key = now.strftime("%G-W%V")
        if now.weekday() == 0 and now.hour == 9 and sent_for != key:
            await send_weekly_report()
            sent_for = key
        await asyncio.sleep(600)
