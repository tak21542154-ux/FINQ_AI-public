"""사용자별 일일 다이제스트 (v10 — 2026-05-13)

매일 23:55 등록된 chat_id 보유 사용자에게 개인 다이제스트 텔레그램 발송.
어드민용 일일 리포트는 기존 `daily_report.py` 가 처리.

호출:
    python -c "from app.services.user_daily_digest import run; run()"
"""
from __future__ import annotations

import logging
import os
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.db.database import SessionLocal
from app.engine.paper_fill import format_money
from app.models.models import (
    DailyReportLog,
    ScheduledStrategy,
    User,
    UserActivityEvent,
    UserSettings,
)
from app.services.fx_rate import detect_currency, get_usd_krw, to_krw

logger = logging.getLogger(__name__)

KST = timezone(timedelta(hours=9))


def _today_str() -> str:
    """고객이 읽는 '오늘' 은 한국 날짜다 — UTC 날짜가 아니다."""
    return datetime.now(KST).strftime("%Y-%m-%d")


def _today_start_utc() -> datetime:
    """한국시간 오늘 00:00 에 해당하는 UTC 시각.

    ★UTC 자정으로 자르면 새벽 청산이 영영 안 보인다★ 이 다이제스트는 23:55 KST
    에 나가는데, 예전에는 창의 시작이 UTC 자정(= 그날 09:00 KST)이었다. 그래서
    한국시간 00:00~09:00 에 청산된 건은 그날 다이제스트에서 빠졌고, 다음 날
    창은 그보다 뒤에서 시작하므로 **어느 날 다이제스트에도 안 나왔다**.
    국내장은 09:00 개장이라 티가 안 났지만 미국주식(22:30~05:00 KST)과
    코인(24시간)의 청산은 대부분 그 시간대에 일어난다.
    """
    return datetime.now(KST).replace(
        hour=0, minute=0, second=0, microsecond=0
    ).astimezone(timezone.utc)


def _already_sent(db: Session, user_id: int, report_type: str, date_str: str) -> bool:
    return (
        db.query(DailyReportLog)
        .filter(
            DailyReportLog.user_id == user_id,
            DailyReportLog.report_type == report_type,
            DailyReportLog.target_date == date_str,
            DailyReportLog.status == "sent",
        )
        .first()
        is not None
    )


def build_user_summary(db: Session, user: User) -> str:
    """사용자별 다이제스트 텍스트."""
    today = _today_start_utc()

    activity_today = (
        db.query(func.count(UserActivityEvent.id))
        .filter(UserActivityEvent.user_id == user.id, UserActivityEvent.occurred_at >= today)
        .scalar()
        or 0
    )
    pending = (
        db.query(func.count(ScheduledStrategy.id))
        .filter(
            ScheduledStrategy.user_id == user.id,
            ScheduledStrategy.status.in_(["pending_entry", "entered"]),
        )
        .scalar()
        or 0
    )
    # ★통화를 섞어 더하지 않는다★ 예전에는 `func.sum(realized_pnl)` 로 SQL 이
    # 통째로 합산해 자산군을 볼 수 없었다. 국내주식 100,000원과 미국주식 $50 이
    # "100050" 한 숫자가 됐고 단위조차 안 붙었다 — 고객이 자기 손익을 틀린
    # 숫자로 통보받는 자리다(§178). 포트폴리오 화면(`portfolio_aggregator`)은
    # 이미 자산군별로 환산하고 있었으므로 **같은 한 벌**(fx_rate)을 쓴다.
    exited_rows = (
        db.query(ScheduledStrategy.asset_class, ScheduledStrategy.realized_pnl)
        .filter(
            ScheduledStrategy.user_id == user.id,
            ScheduledStrategy.status == "exited",
            ScheduledStrategy.exit_filled_at >= today,
        )
        .all()
    )
    exited_count = len(exited_rows)
    realized_krw = 0.0
    converted = False
    for asset_class, pnl in exited_rows:
        currency = detect_currency(asset_class)
        if currency != "KRW":
            converted = True
        realized_krw += to_krw(float(pnl or 0), currency)

    if exited_count:
        sign = "+" if realized_krw >= 0 else ""
        # 환산이 실제로 일어났을 때만 환율을 밝힌다 — 고객이 검산할 수 있어야
        # 하고, 없는 환산을 말해서도 안 된다.
        note = (
            f" · 원화 환산, 1 USD={format_money(get_usd_krw(), 'KRW')}"
            if converted else ""
        )
        exit_line = (
            f"• 오늘 청산: {exited_count}건 "
            f"(실현손익 {sign}{format_money(realized_krw, 'KRW')}{note})"
        )
    else:
        # 청산이 없으면 손익 숫자를 만들어 내지 않는다.
        exit_line = "• 오늘 청산: 0건"

    name = user.username or user.email or f"User #{user.id}"
    return "\n".join(
        [
            f"📊 핀큐AI 일일 리포트 — {_today_str()}",
            f"안녕하세요 {name} 님,",
            "",
            f"• 오늘 활동: {activity_today}건",
            f"• 진행 중 예약 매매: {pending}건",
            exit_line,
            "",
            "내일도 신중한 투자 되세요. — 핀큐AI",
        ]
    )


def _send_telegram(text: str, chat_id: str, token: str) -> bool:
    import urllib.parse
    import urllib.request

    if not chat_id or not token:
        return False
    if len(text) > 3800:
        text = text[:3800] + "\n…"
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    data = urllib.parse.urlencode({"chat_id": chat_id, "text": text}).encode("utf-8")
    try:
        with urllib.request.urlopen(url, data=data, timeout=10) as resp:
            return resp.status == 200
    except Exception as exc:  # noqa: BLE001
        logger.warning("텔레그램 발송 실패: %s", exc)
        return False


def run(db: Optional[Session] = None) -> dict:
    """모든 사용자에게 다이제스트 발송 — 통계 반환."""
    bot_token = os.getenv("TELEGRAM_BOT_TOKEN", "")
    today = _today_str()
    stats = {"sent": 0, "skipped": 0, "failed": 0}

    own_db = False
    if db is None:
        db = SessionLocal()
        own_db = True
    try:
        rows = (
            db.query(UserSettings, User)
            .join(User, UserSettings.user_id == User.id)
            .filter(User.is_active == True)
            .all()
        )
        for settings, user in rows:
            user_chat = getattr(settings, "telegram_chat_id", None)
            if not user_chat:
                stats["skipped"] += 1
                continue
            if _already_sent(db, user.id, "user_daily", today):
                stats["skipped"] += 1
                continue
            msg = build_user_summary(db, user)
            ok = _send_telegram(msg, str(user_chat), bot_token)
            db.add(
                DailyReportLog(
                    user_id=user.id,
                    report_type="user_daily",
                    target_date=today,
                    channel="telegram",
                    status="sent" if ok else "failed",
                    summary=msg[:1000],
                )
            )
            db.commit()
            if ok:
                stats["sent"] += 1
            else:
                stats["failed"] += 1
        return stats
    finally:
        if own_db:
            db.close()


if __name__ == "__main__":
    print(run())
