"""텔레그램 양방향 챗봇 (v10.4 — 2026-05-14)

사용자가 텔레그램 봇에 메시지를 보내면 명령을 처리하고 응답.

지원 명령:
- /도움말  /help   /start    — 사용 가능 명령 목록
- /잔고             — 통합 포트폴리오 요약
- /pnl   /수익      — 오늘 실현손익
- /예약   /scheduled — 진행 중 예약 매매
- /취소 {id}        — 예약 매매 취소
- /신호   /signals   — 챔피언 시그널 Top 3

흐름:
1. 봇이 사용자로부터 메시지 받음 (webhook 또는 polling)
2. chat_id 로 User 조회 → 본인 인증
3. 명령 파싱 → 핵심 정보 조회
4. 텔레그램 sendMessage 응답

webhook 라우트: POST /api/telegram/webhook (텔레그램이 호출, secret 토큰 검증)
"""
from __future__ import annotations

import json
import logging
import os
import re
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy.orm import Session

from app.db.database import SessionLocal
from app.models.models import ScheduledStrategy, User
from app.services.asset_class_label import asset_class_label
from app.services.portfolio_aggregator import build_user_portfolio
from app.services.portfolio_class_text import CLASS_ASSET_UNKNOWN, class_asset_known
from app.services.portfolio_pnl_text import (
    today_pnl_pct_text,
    today_pnl_unconfirmed_note,
)
from app.services.scheduled_place import SCHEDULED_PLACE

logger = logging.getLogger(__name__)

# ★이 봇이 «가라»고 시키는 앱 화면 이름은 «있는 기기» 를 밝혀 적는다★
# (2026-09-20 · 조각 ᵈʳᵛ-p² · `git grep` 으로 셌다 · 추측 0건)
#
# 텔레그램 말풍선은 **PC 고객에게도 폰 고객에게도 똑같이** 간다 — 봇은 상대가 어느
# 기기를 쓰는지 모른다. 그런데 여태 이 파일이 가리킨 두 이름은 **폰에만** 있었다.
#
# ⑴ 「설정 → 텔레그램」(미등록 안내) — 폰에는 실재한다(홈 `(tabs)/index.tsx:352` 의
#    `label="설정"` → `app/settings.tsx:974` 의 `label="텔레그램 연동 (6자리 코드)"`).
#    ★그러나 PC 의 [⚙ 설정] 은 «화면 배치 · 접근성» 창(`TitleBar.tsx:135` →
#    `LayoutModal`)이고 그 안에 「텔레그램」 이 **0건**이다★ PC 에서 연동하는 자리는
#    `상단 타이틀바 [👤 마이페이지] → [✈ 텔레그램 알림 설정]`
#    (`TitleBar.tsx:148` · `MyPageModal.tsx:174`)이다.
#    ★이 한 문장이 가장 아프다★ 이 안내는 **아직 연동을 못 끝낸** 사람에게만 간다.
#    PC 고객이 시킨 대로 [⚙ 설정] 을 열면 텔레그램이 없어 코드를 못 받고, 그러면
#    이 봇 전체(잔고·수익·예약·긴급정지)에 **영영 못 닿는다.**
# ⑵ 「라이브 신호」(`/신호` 답) — 폰 `(tabs)/system.tsx:409` 한 곳뿐이고
#    **PC 소스 전체에 0건**이다. PC 고객은 없는 메뉴를 뒤졌다.
#
# ★이름을 새로 짓지 않았다★ PC 쪽 글자는 온보딩이 이미 쓰는 그대로고
# (`onboardingStepGuide.MYPAGE_BUTTON_NAME`·`TELEGRAM_SETTING_NAME`), 「기기를 밝혀
# 적는」 꼴도 이 코드베이스가 이미 쓴다(`order_error_text.executed_ledger_place()`).
# ★그때 「예약 매매」 는 «결함이 아니다» 라고 적었는데 그 판단이 낡았다
#  (2026-10-01 · 조각 ᵈʳᵛ-ˢᶜʰᵈᵖˡᶜ · 소스로 다시 셌다)★ 09-20 에 센 것은 «그 이름이
#  두 기기에 있는가» 였고 답은 맞았다. 그러나 폰에서 그것은 **탭이 아니다** —
#  하단 탭은 「홈 · 시스템 · 계좌 · 정보 · 시세」 다섯뿐이고 `scheduled` 는
#  `href: null` 이라 탭바에 안 뜬다(들어가는 길은 「시스템」 탭 안의 카드다).
#  그 한 걸음은 사흘 뒤 폰 쪽에서야 측정됐고(`scheduledResumeGuide.SCHEDULED_WHERE`),
#  이 파일의 `/예약` 답만 「앱의 [예약 매매] 메뉴」 라고 남아 있었다 —
#  ★이름은 맞았고 찾아가는 길이 틀렸다.★ 이제 `SCHEDULED_PLACE` 한 벌을 쓴다.
TELEGRAM_LINK_PLACE = (
    "폰 앱 [설정] → [텔레그램 연동 (6자리 코드)] · "
    "PC 프로그램 상단 타이틀바 [👤 마이페이지] → [✈ 텔레그램 알림 설정]"
)

#: 「라이브 신호」 는 폰에만 있다 — PC 고객이 헛되이 찾지 않게 그 사실을 적는다.
LIVE_SIGNAL_PLACE = (
    "폰 앱 [시스템] 탭 → [라이브 신호](PC 프로그램에는 이 메뉴가 없습니다)"
)


def _fmt_krw(v: float) -> str:
    if abs(v) >= 1_0000_0000:
        return f"{v / 1_0000_0000:.2f}억"
    if abs(v) >= 1_0000:
        return f"{v / 1_0000:.0f}만"
    return f"{v:,.0f}"


def _find_user(db: Session, chat_id: str) -> Optional[User]:
    return (
        db.query(User)
        .filter(User.telegram_chat_id == str(chat_id), User.is_active == True)
        .first()
    )


# ── 명령 핸들러 ────────────────────────────────────────────────────────────


def _help_text() -> str:
    return (
        "🤖 핀큐AI 봇 명령\n\n"
        "/잔고  /balance    — 통합 포트폴리오\n"
        "/pnl   /수익        — 오늘 실현손익\n"
        "/예약  /scheduled   — 진행 중 예약 매매\n"
        "/취소 {id}          — 예약 매매 취소\n"
        "/신호  /signals     — 챔피언 시그널\n"
        "/긴급정지 /stop     — 가동 중인 계좌·예약 매매를 전부 정지(확인 후 실행)\n"
        "/도움말 /help        — 이 메시지"
    )


def handle_command(db: Session, user: User, text: str) -> str:
    t = text.strip()
    low = t.lower()

    if low in ("/start", "/help", "/도움말"):
        return _help_text()

    if low in ("/잔고", "/balance"):
        snap = build_user_portfolio(db, user)
        s = snap["summary"]
        lines = [
            f"💼 통합 포트폴리오",
            # ★비율을 못 낸 회에 「0.00%」 를 적지 않는다★ (2026-10-08)
            #  이 비율의 분모(`total_asset`)는 어느 고객에게도 0 보다 커지지
            #  않는다(`portfolio_aggregator` 가 그 사슬을 적어 두었다) → 수는
            #  **언제나 `+0.00%`** 였고, 오늘 50만원을 번 고객이 「▲ 500,000
            #  (+0.00%)」 를 읽었다. 그 0 은 「안 벌었다」가 아니라 「분모가
            #  없어 못 냈다」다(§178). 판정·글자는 `portfolio_pnl_text` 한 벌이
            #  쥔다 — `/수익`·AI 컨텍스트와 갈라질 수 없다.
            f"총평가: {_fmt_krw(s['total_krw'])} KRW",
            f"  자산 {_fmt_krw(s['asset_krw'])} · 현금 {_fmt_krw(s['cash_krw'])}",
            f"오늘 PnL: {'▲' if s['today_pnl_krw'] >= 0 else '▼'} {_fmt_krw(abs(s['today_pnl_krw']))} {today_pnl_pct_text(s['today_pnl_pct'], s.get('today_pnl_pct_known'))}",
            f"인스턴스 {s['instance_count']}개 (가동 {s['running_count']})",
            "",
            "자산군별:",
        ]
        # ★자산군을 영문 내부 키로 말하지 않는다★ (2026-10-02 · 조각 ᵈʳᵛ-ᵗˡᵍᵃᶜᶠ)
        #  여태 이 목록은 「  · us_stock: 1,200만 (31.4%)」 라고 적었다. 같은 계좌를
        #  PC·폰의 자산군 칸은 이미 「해외주식」 이라 부른다 — 한 제품이 같은 것을
        #  두 글자로 말했다.
        #  ★표본이 100%다 — 소스로 셨다(추측 0건)★ 이 칸의 열쇠는
        #  `portfolio_aggregator.ASSET_CLASSES` 다섯 개로 **고정**이라
        #  (`stock`·`us_stock`·`crypto`·`spot`·`futures`) 계좌가 한 개라도 있는
        #  고객은 ★언제나★ 영문 토큰을 읽었다. 다섯 전부 이름 한 벌에 있다.
        #  ★새 어휘를 0글자 지었다★ PC·폰 `assetClassLabel.ts` 와 같은 한 벌을 부른다.
        # ★평가금액을 못 읽은 자산군에 「0 (0.0%)」 을 적지 않는다★ (2026-10-08)
        #  여태 이 목록은 **실계좌만 가진 자산군**(서버가 금액을 조회하지 않는다)과
        #  **보유 종목 현재가를 못 가져온 자산군**에도 `asset_krw` 0 을 그대로 적어,
        #  5천만원이 들어 있는 국내주식이 「국내주식: 0 (0.0%)」 로 왔다. 그 0 은
        #  「없다」가 아니라 「못 읽었다」다 — 집계가 그것을 `asset_known` 으로
        #  말해 주고 있다(`portfolio_aggregator`). 못 읽었으면 그렇게 적는다(§178).
        #  ★새 어휘 0단어★ 「평가」·「미확인」 은 이 봇·앱이 이미 쓰는 말이다.
        for k, v in snap["by_asset_class"].items():
            if v["count"] == 0:
                continue
            # ★판정·글자를 여기서 쥐지 않는다★ (2026-10-08) 같은 판정을 폰·
            #  AI 컨텍스트가 각자 베껴 쓰고 있었고 그래서 ★컨텍스트 한 곳이
            #  2026-10-08 까지 안 고쳐졌다★ — `portfolio_class_text` 한 벌로 옮긴다.
            #  ★칸이 없으면 종전 글자다★ 종전 `if v.get("asset_known")` 는 칸을
            #  모르는 낡은 스냅샷(`None`)도 「평가 미확인」 으로 적었다 — 모르는
            #  것을 「못 읽었다」 고 단정한 자리다(§178). 이제 `False` 인 회에만 적는다.
            if class_asset_known(v):
                amount = f"{_fmt_krw(v['asset_krw'])} ({v['pct']:.1f}%)"
            else:
                amount = CLASS_ASSET_UNKNOWN
            lines.append(f"  · {asset_class_label(k)}: {amount}")
        # ★「총평가」 가 ⟪무엇을 빼고 센 수인가⟫ 를 말한다★ (2026-10-08)
        #  집계는 금액을 못 읽은 계좌를 세어 `summary.notice` 로 보내고, 폰은 그
        #  문장을 총평가 카드 아래에 ⚠ 로 그린다(`app/portfolio.tsx:190`).
        #  이 봇은 ★0글자★ 였다 — 실계좌만 가진 고객이 「총평가: 0 KRW」 를
        #  **전액**으로 읽었다. 서버가 이미 만든 문장을 그대로 싣는다(새 문구 0단어).
        # ★「오늘 PnL」 이 ⟪확정된 실현손익인가⟫ 를 말한다★ (2026-10-08)
        #  엔진은 매도가 **접수(ack)만 된** 회에도 행을 청산으로 닫고
        #  `realized_pnl` 을 ⟪그 시점 현재가⟫ 로 계산해 넣는다 — 재폴링·대사가
        #  진짜 체결가로 되쓰면 그 수가 ★말없이 바뀐다★. PC·폰의 전략 한 줄은
        #  2026-09-26 부터 그것을 적고 있었는데(`lib/scheduledExitPending.ts`)
        #  ★그 줄들을 더한 합계는 0글자★ 였다. 집계가 세어 보낸 문장을 그대로
        #  싣는다 — 글자는 `portfolio_pnl_text` 한 벌이 쥔다(새 문구 0단어 · §178).
        pnl_note = today_pnl_unconfirmed_note(s.get("unconfirmed_exits"))
        if pnl_note:
            lines.append("")
            lines.append(f"⚠ {pnl_note}")
        if s.get("notice"):
            lines.append("")
            lines.append(f"⚠ {s['notice']}")
        return "\n".join(lines)

    if low in ("/pnl", "/수익"):
        snap = build_user_portfolio(db, user)
        sc = snap["scheduled"]
        s = snap["summary"]
        # ★이 창은 ⟪오늘 실현손익⟫ 하나만 보여 주는 창이다★ (2026-10-08)
        #  그래서 그 수가 확정이 아닌 회를 말하지 않으면 고객이 읽을 다른 칸이
        #  0개다. 판정·글자는 `/잔고`·AI 컨텍스트와 **같은 한 벌**이다 —
        #  갈라지면 한 채널에서만 「확인 중」을 읽는다(§178).
        pnl_note = today_pnl_unconfirmed_note(s.get("unconfirmed_exits"))
        return (
            f"📊 오늘 실현손익\n"
            f"청산: {sc['exited_today']}건\n"
            f"PnL: {'▲' if s['today_pnl_krw'] >= 0 else '▼'} {_fmt_krw(abs(s['today_pnl_krw']))} {today_pnl_pct_text(s['today_pnl_pct'], s.get('today_pnl_pct_known'))}\n"
            f"진행 중: 대기 {sc['pending']} · 보유 {sc['entered']}"
            + (f"\n⚠ {pnl_note}" if pnl_note else "")
        )

    if low in ("/예약", "/scheduled"):
        rows = (
            db.query(ScheduledStrategy)
            .filter(
                ScheduledStrategy.user_id == user.id,
                ScheduledStrategy.status.in_(["pending_entry", "entered"]),
            )
            .order_by(ScheduledStrategy.created_at.desc())
            .limit(10)
            .all()
        )
        if not rows:
            return (
                "📅 진행 중인 예약 매매가 없습니다.\n"
                f"{SCHEDULED_PLACE}에서 등록하세요."
            )
        # ★진입 조건을 영어 내부 이름으로 말하지 않는다★ (2026-09-27 · 조각 drv-entlab ⓑ)
        #  여태 이 줄은 `price_below=50000.0` 이라고 적었다 — 앱의 전략 카드가
        #  「진입 ≤ 50,000」 으로 적는 그 **같은 전략의 같은 조건**이다. 즉 고객은 한
        #  조건을 화면에서는 한국어로, 텔레그램에서는 영어 토큰으로 읽었다.
        #  ★이 봇은 «고객 채널» 이다 — 쟀다★ `process_update` 가 `telegram_chat_id` 로
        #  본인을 찾아 **그 사람의 전략만** 돌려준다(운영자 채널은 `TELEGRAM_CHAT_ID` 를
        #  쓰는 `telegram_alert.send_telegram_alert` 쪽이다 — 이 파일이 아니다).
        #  ★새 어휘를 0줄 짓지 않는다★ 엔진이 만료 알림·전략 카드에 쓰는 **그 한 벌**을
        #  그대로 부른다(`0feea2d6f`). 표에 없는 조건은 종전 `type=value` 그대로다(§178).
        #  ★underscore 이름을 함수 안에서 가져오는 꼴은 이 코드베이스가 이미 쓴다★
        #  (`app/engine/scheduled_preview.py` → `_closes_needed`) · 순환 import 를 피한다.
        from app.engine.scheduled_strategy_engine import _entry_condition_label

        # ★자산군 칸도 같은 한 벌로 부른다★ (2026-10-02 · 조각 ᵈʳᵛ-ᵗˡᵍᵃᶜᶠ)
        #  진입 조건은 2026-09-27 에 한글로 고쳤지만 바로 앞 칸은 `· us_stock` 으로
        #  남아 있었다 — 한 줄 안에서 말이 갈렸다.
        #  표에 없는 값은 받은 그대로 적는다(§178 — `asset_class_label`).
        lines = [f"📅 진행 중 예약 매매 ({len(rows)})"]
        for r in rows:
            status = "⏳대기" if r.status == "pending_entry" else "📌보유"
            lines.append(
                f"#{r.id} {status} {r.symbol} · {asset_class_label(r.asset_class)}\n"
                f"  {_entry_condition_label(r.entry_condition_type, r.entry_value)}"
                f" TP+{r.take_profit_pct}% SL-{r.stop_loss_pct}%"
            )
        lines.append("\n/취소 {id} 로 개별 취소 가능")
        return "\n".join(lines)

    m = re.match(r"^/취소\s+(\d+)$|^/cancel\s+(\d+)$", t)
    if m:
        sid = int(m.group(1) or m.group(2))
        s = (
            db.query(ScheduledStrategy)
            .filter(ScheduledStrategy.id == sid, ScheduledStrategy.user_id == user.id)
            .first()
        )
        if not s:
            return f"❌ 예약 매매 #{sid} 를 찾을 수 없습니다."
        if s.status in ("exited", "expired", "cancelled"):
            # ★엔진의 한 벌을 그대로 부른다★ 같은 상태를 예약매매 라우터의 400 사유문도
            #   `_strategy_status_label` 로 「청산완료」·「만료」·「취소」 라 적는다.
            from app.engine.scheduled_strategy_engine import _strategy_status_label

            return (
                f"⚠️ 예약 매매 #{sid} 는 이미 종료됨 "
                f"(지금 상태: {_strategy_status_label(s.status)})."
            )
        s.status = "cancelled"
        s.note = (s.note or "") + " [텔레그램 봇 취소]"
        db.commit()
        return f"✅ 예약 매매 #{sid} ({s.symbol}) 취소 완료."

    if low in ("/신호", "/signals"):
        # 챔피언 시그널 — 단순화: 최근 paper trades 의 winning 종목
        return f"🎯 챔피언 시그널\n\n{LIVE_SIGNAL_PLACE} 에서 실시간 상세를 확인하세요."

    # ★긴급정지는 «묻는 단계» 까지만 여기서 한다★ 실제 정지는 러닝 이벤트 루프
    #   위에서만 안전하므로 `try_emergency_stop_async` 가 가로챈다(아래 참조).
    step = parse_emergency_stop(t)
    if step == "ask":
        return emergency_stop_prompt()

    # ★이미 연동된 고객의 «맨 6자리»★ (2026-09-27 · 조각 ᵈʳᵛ-ˢⁱˣᵈᵍ)
    #   여기 오는 사람은 `process_update` 가 `telegram_chat_id` 로 찾아낸 **본인**이다
    #   — 즉 「연동되어 있다」는 조회로 아는 사실이고 짐작이 아니다(§178).
    #   무엇을 하려던 여섯 자인지는 **모르므로 단정하지 않는다** — 종목코드일 수도,
    #   연동 코드를 다시 보낸 것일 수도 있다. 아는 것만 적고 길은 둘 다 열어 둔다.
    if _BARE_SIX_RE.match(t):
        return (
            f"❓ 인식할 수 없는 명령: {t}\n"
            "이 텔레그램은 이미 연동되어 있습니다 — 6자리 연동 코드를 다시 보내실 "
            "필요가 없습니다.\n"
            f"다른 계정으로 옮겨 연동하시려면 `/link {t}` 처럼 /link 를 앞에 "
            f"붙여주세요.\n\n{_help_text()}"
        )

    return f"❓ 인식할 수 없는 명령: {t[:40]}\n\n{_help_text()}"


# ── 긴급정지(/긴급정지) — 두 단계 ──────────────────────────────────────────
# ★왜 여기에 붙였나(2026-09-14 실측)★ `trade_telegram_notifier.emergency_stop_all`
#   은 주석·테스트가 전부 「긴급정지(/stop)」라고 부르는데, 정작 그것을 부르는 자리가
#   **저장소 전체에 0곳**이었다(라우트 0 · 봇 명령 0 · PC·폰 화면 0). 즉 고객은
#   "다 멈춰" 를 누를 방법이 없었다 — 계좌를 하나씩 [중지] 하는 길뿐이었고, 장이
#   급변해 여러 계좌가 동시에 도는 순간이 바로 그것을 못 하는 순간이다.
#
# ★두 단계로 만든 이유★ `/stop` 은 텔레그램에서 «봇을 끄는» 관용 명령이다. 한 번에
#   실행하면, 봇 알림을 끄려던 고객의 **실계좌 전략이 전부 멈춘다**(재개는 수동).
#   그래서 첫 마디는 «무엇이 멈추는지» 를 말하고 확인을 요구하기만 한다.
#
# 컴플라이언스: 사용자가 직접 트리거하는 안전 기능이다 — 새 주문을 내지 않고,
#   증권사에 이미 나간 미체결도 **대신 취소하지 않는다**(그 사실을 답장에 적는다).

_STOP_TRIGGERS = ("/긴급정지", "/정지", "/stop", "/stopall", "/emergency")
_STOP_CONFIRM = ("확인", "실행", "네", "confirm", "yes", "y")
STOP_CONFIRM_CMD = "/긴급정지 확인"


def parse_emergency_stop(text: str) -> Optional[str]:
    """긴급정지 명령 판정 — `None`(해당 없음) · `'ask'`(확인 요구) · `'confirmed'`.

    ★`/start` 를 삼키지 않는다★ 첫 토큰이 위 목록과 **정확히** 같을 때만 잡는다.
    """
    parts = (text or "").strip().split()
    if not parts or parts[0].lower() not in _STOP_TRIGGERS:
        return None
    if len(parts) >= 2 and parts[1].strip().lower() in _STOP_CONFIRM:
        return "confirmed"
    return "ask"


def emergency_stop_prompt() -> str:
    """실행 «전» 에 무엇이 멈추는지 알린다 — 누른 뒤에 알면 늦다."""
    return (
        "🛑 긴급정지 — 확인이 필요합니다\n"
        "\n"
        "실행하면 지금 가동 중인 계좌와 예약 매매가 모두 멈춥니다.\n"
        "· 재개는 자동으로 되지 않습니다 — 앱에서 직접 다시 켜셔야 합니다.\n"
        "· 증권사·거래소에 ★이미 낸 주문은 취소되지 않습니다★ — 미체결은 직접 확인하세요.\n"
        "· 보유 종목을 팔지 않습니다(청산하지 않습니다).\n"
        "\n"
        f"그래도 멈추시려면 이렇게 보내주세요:  {STOP_CONFIRM_CMD}"
    )


def format_emergency_stop_reply(result: dict) -> str:
    """긴급정지 결과 → 답장(평문). ★센 것만 적는다(§178)★

    `send_message` 는 `parse_mode` 를 안 쓴다 — HTML 태그를 넣으면 고객 화면에
    `<b>` 가 그대로 보인다. 그래서 알림용 HTML 문구를 재사용하지 않는다.
    """
    r = result or {}
    stopped = list(r.get("stopped") or [])
    failed = list(r.get("failed") or [])
    paused = list(r.get("paused_strategies") or [])

    if not stopped and not failed and not paused:
        # ★「전부 멈췄습니다」라고 하지 않는다★ 멈출 것이 없었던 것이다.
        return "ℹ️ 가동 중인 계좌와 예약 매매가 없습니다 — 멈출 것이 없었습니다."

    lines = ["🛑 긴급정지 실행"]
    lines.append(f"⏹️ 정지된 계좌: {len(stopped)}개"
                 + (f" (#{', #'.join(map(str, stopped))})" if stopped else ""))
    if paused:
        lines.append(f"⏸️ 함께 멈춘 예약 매매: {len(paused)}건")
    if failed:
        from app.services.trade_telegram_notifier import group_failed_by_reason

        lines.append(f"⚠️ 정지 실패: {len(failed)}개 (#{', #'.join(map(str, failed))})"
                     " — ★이 계좌는 계속 주문이 나갈 수 있습니다★")
        for why, ids in group_failed_by_reason(failed, r.get("stop_failed_reasons")):
            if not why:
                continue  # 무엇이 도는지 모른다 — 지어내지 않는다(§178)
            lines.append(f"   · #{', #'.join(map(str, ids))}: {why}")
    if r.get("strategy_stop_error"):
        lines.append("⚠️ 예약 매매 일시정지 중 오류가 났습니다 — 앱에서 상태를 확인하세요.")
    if r.get("open_orders_note"):
        lines.append(f"⚠️ {r['open_orders_note']}")
    lines.append("ℹ️ 재개는 자동으로 되지 않습니다 — 앱에서 직접 다시 켜주세요.")
    return "\n".join(lines)


async def try_emergency_stop_async(update: dict) -> Optional[dict]:
    """이 update 가 ★확인된★ 긴급정지면 실행하고 답장까지 보낸다. 아니면 `None`.

    ★왜 여기만 async 인가★ `stop_instance` 는 매매 엔진 task 를 **그 task 가 만들어진
    이벤트 루프 위에서** 끊어야 한다. 동기 `process_update` 는 워커 스레드에서 돌아
    (`asyncio.to_thread`) 새 루프를 만들게 되고, 그러면 취소가 남의 루프로 가 실제로는
    안 멈춘 채 '실패' 로만 돌아온다. 그래서 **부르는 쪽(webhook 라우트 · 폴러)이 이미
    올라와 있는 그 루프 위에서** 이 함수를 await 한다.
    """
    message = update.get("message") or update.get("edited_message") or {}
    chat = message.get("chat") or {}
    chat_id = str(chat.get("id") or "")
    text = (message.get("text") or "").strip()
    if not chat_id or not text or parse_emergency_stop(text) != "confirmed":
        return None

    db: Session = SessionLocal()
    try:
        user = _find_user(db, chat_id)
        if user is None:
            return None  # 미연결 chat_id 는 기존 경로가 안내한다

        from app.services.trade_telegram_notifier import emergency_stop_all

        try:
            result = await emergency_stop_all(
                user.id,
                reason="텔레그램 긴급정지(사용자 확인)",
                db=db,
                notify=False,   # 답장이 곧 알림이다 — 같은 말을 두 번 보내지 않는다
            )
            reply = format_emergency_stop_reply(result)
        except Exception as exc:  # noqa: BLE001
            # ★멈췄다고 하지 않는다★ 무엇이 멈췄는지 모르는 상태다(§178).
            logger.exception("[chatbot] 긴급정지 실패 user=%s", user.id)
            result = {"error": str(exc)[:200]}
            reply = ("⚠️ 긴급정지를 끝내지 못했습니다 — 멈췄는지 확인되지 않았습니다.\n"
                     "앱에서 계좌 상태를 직접 확인하고 [중지] 를 눌러주세요.")

        ok = send_message(chat_id, reply)
        return {"ok": ok, "reason": "emergency_stop", "user_id": user.id,
                "result": result}
    finally:
        db.close()


# ── 텔레그램 발송 (수신/응답 양방향) ──────────────────────────────────────


def send_message(chat_id: str, text: str) -> bool:
    """봇 → 사용자 응답 발송. urllib 만 사용 (외부 의존성 0)."""
    import urllib.parse
    import urllib.request

    token = os.getenv("TELEGRAM_BOT_TOKEN", "")
    if not token or not chat_id:
        logger.warning("[chatbot] TELEGRAM_BOT_TOKEN 또는 chat_id 누락")
        return False
    if len(text) > 3800:
        text = text[:3800] + "\n…"
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    data = urllib.parse.urlencode({"chat_id": chat_id, "text": text}).encode("utf-8")
    try:
        with urllib.request.urlopen(url, data=data, timeout=10) as resp:
            return resp.status == 200
    except Exception as exc:  # noqa: BLE001
        logger.warning("[chatbot] 발송 실패: %s", exc)
        return False


# ── webhook 처리 진입점 ───────────────────────────────────────────────────


#: `/link 123456` 또는 맨 6자리. ★`/link` 를 **붙였는지**를 따로 잡는다★ —
#: 이미 연동된 고객이 보낸 «맨 6자리» 는 연동 코드가 아니라 그냥 여섯 자다
#: (국내 종목코드가 여섯 자리다 — 아래 `_try_consume_link_code` 참조).
_LINK_CODE_RE = re.compile(r"^\s*(/link\s+)?(\d{6})\s*$")

#: 「맨 6자리 숫자」 — 이미 연동된 고객의 일반 명령 갈래에서 한 번 더 가른다.
_BARE_SIX_RE = re.compile(r"^\s*\d{6}\s*$")


def _try_consume_link_code(
    db: Session,
    chat_id: str,
    text: str,
    *,
    already_linked: bool = False,
) -> Optional[str]:
    """메시지가 링크 코드('/link 123456' 또는 '123456')면 계정 연결을 시도.

    - 유효한 코드면 chat_id 를 코드 소유 계정에 연결하고 성공 응답 문구 반환.
    - 코드 형식이 아니면 None (일반 명령 처리로 진행).
    - 코드 형식이나 무효(만료/오타)면 안내 문구 반환(무시하지 않고 힌트만).

    ★`already_linked` 는 왜 있나(2026-09-27 · 조각 ᵈʳᵛ-ˢⁱˣᵈᵍ)★
    **국내 종목코드는 여섯 자리다**(`005930` · `373220` …). 그런데 이 함수는
    `process_update` 가 사용자 조회 **전에** 부르므로, 이미 연동을 끝낸 고객이 이
    시스템 트레이딩 봇에 종목코드 여섯 자를 보내면 — 트레이딩 봇에 가장 자연스러운
    입력이다 — 그것을 «연동 코드» 로 읽고 「⚠️ 유효하지 않거나 만료된 코드입니다.
    … 연결 코드를 다시 발급받아 5분 내에 보내주세요」 를 돌려줬다. 멀쩡히 연결된
    고객이 **연결이 끊긴 줄 알고** 연동을 처음부터 다시 했다.
    그래서 이미 연동된 chat_id 의 «맨 6자리» 는 연동 시도로 **읽지 않는다**.
    `/link 123456` 처럼 **`/link` 를 붙인 회는 뜻이 분명하므로** 종전대로 시도한다
    (다른 계정으로 옮겨 붙이는 길이 막히지 않는다).
    """
    m = _LINK_CODE_RE.match(text)
    if not m:
        return None
    explicit = m.group(1) is not None
    if already_linked and not explicit:
        return None
    code = m.group(2)
    from app.services.telegram_link import consume_link_code

    user = consume_link_code(db, code, chat_id)
    if user is not None:
        name = user.full_name or user.username or f"#{user.id}"
        return (
            f"✅ 계정 연결 완료 — {name} 님\n"
            "이제 이 텔레그램으로 전략 제안을 받아 [예]/[아니오] 로 본인 계정에 등록할 수 있습니다."
        )
    # ★가리키는 이름은 «화면에 실재하는» 것이어야 한다★ 이 갈래는 «연동을 하다가
    # 코드가 만료·오타난» 사람에게만 간다 — 바로 아래 미등록 갈래(`process_update`)와
    # **같은 자리**를 가리켜야 하는데, 여기만 `[텔레그램 연결]` 이라는 **두 기기 어디에도
    # 없는 이름**을 적고 있었다(2026-09-20 · `git grep` 으로 셌다 · PC·폰 0곳).
    return (
        "⚠️ 유효하지 않거나 만료된 코드입니다.\n"
        f"{TELEGRAM_LINK_PLACE} 에서 연결 코드를 다시 발급받아 "
        "5분 내에 보내주세요."
    )


def process_update(update: dict) -> dict:
    """텔레그램 webhook payload → 응답 발송.

    update = { "message": { "chat": { "id": ... }, "text": ... } }
    """
    message = update.get("message") or update.get("edited_message") or {}
    chat = message.get("chat") or {}
    chat_id = str(chat.get("id") or "")
    text = (message.get("text") or "").strip()

    if not chat_id or not text:
        return {"ok": False, "reason": "no chat_id or text"}

    db: Session = SessionLocal()
    try:
        # ★이 chat_id 가 이미 누구에게 붙어 있는지 «먼저» 본다★ (조각 ᵈʳᵛ-ˢⁱˣᵈᵍ)
        #   종전에는 연결 코드 갈래가 사용자 조회보다 앞이라, 이미 연동된 고객이 보낸
        #   종목코드 여섯 자(`005930`)가 «만료된 연동 코드» 로 읽혔다. 조회는 읽기뿐이라
        #   순서를 바꿔도 미연결 chat_id 의 연동 갈래는 그대로 성립한다(본인 인증은
        #   코드 발급 단계에서 이미 끝났다).
        user = _find_user(db, chat_id)

        # 계정 연결 코드('/link 코드' 또는 **미연결** chat_id 의 맨 6자리).
        link_reply = _try_consume_link_code(
            db, chat_id, text, already_linked=user is not None
        )
        if link_reply is not None:
            ok = send_message(chat_id, link_reply)
            return {"ok": ok, "reason": "link_code", "chat_id": chat_id}

        if not user:
            send_message(
                chat_id,
                "❌ 등록된 사용자가 아닙니다.\n"
                f"{TELEGRAM_LINK_PLACE} 에서 연결 코드를 발급받아 "
                "저에게 보내주세요 (예: /link 123456).\n"
                f"내 chat_id: {chat_id}",
            )
            return {"ok": True, "reason": "unregistered", "chat_id": chat_id}

        try:
            reply = handle_command(db, user, text)
        except Exception as exc:  # noqa: BLE001
            logger.exception("[chatbot] handle_command 오류")
            reply = f"⚠️ 처리 오류: {exc}"

        ok = send_message(chat_id, reply)
        return {"ok": ok, "user_id": user.id, "reply_len": len(reply)}
    finally:
        db.close()
