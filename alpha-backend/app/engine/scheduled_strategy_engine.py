"""예약 매매 실행 엔진 (v9 — 2026-05-11)

한국 시스템트레이딩 표준 패턴:
  - 사용자가 장 종료 후 1회 등록 (종목 + 매수 조건 + 매도 조건)
  - 봇은 등록된 조건만 정확히 실행 — 임의 발굴 / 추가 매매 ✗
  - 매수 체결 후 매도 조건 도달까지 며칠~수일 유지
  - 만료 시각 도달 시 미체결 자동 취소

법적 근거:
  - 사용자가 사전에 명시적으로 동의한 조건의 자동 실행 = 합법 시스템트레이딩 도구
  - 무인가 일임매매(자본시장법 §6) 비해당

구조:
  - 단일 asyncio.Task 가 모든 active strategy 를 30초~1분 주기로 폴링
  - 자산군별 어댑터 (UnifiedRegistry) 로 가격 조회 + 주문 실행
  - 체결 시 텔레그램 알림 (확인용, 승인 불필요 — 사전 동의 기반)
"""
from __future__ import annotations

import asyncio
import logging
import re
import time
from datetime import datetime, timezone, timedelta
from typing import Optional

from app.core.background_tasks import spawn as _spawn_bg
from app.db.database import SessionLocal
from app.models.models import OrderExecution, ScheduledStrategy, TradingInstance
from app.models.trade_log import CYCLE_EXIT_EVENT
from app.services.user_push import (CATEGORY_EXECUTION, CATEGORY_SYSTEM,
                                    CATEGORY_TARGET, exit_push_category)
# S2(2026-07): 멱등 실행예약 계층 — S1 소유 모듈은 import 만 (수정 금지)
# ★매수 체결 푸시의 「매도 조건 모니터링」 한 줄은 ⟪이 파일의 문⟫ 을 그대로 옮겨 적는다★
#   (보유선·자동보유선·목표선 0·손절선 0 에서 엔진이 안 보는 수를 적지 않게 한다 · 근거는 그 파일 머리말)
from app.services.exit_rules_notice import entry_fill_exit_rules_text
# ★수량 단위는 지어내지 않고 ⟪정본 한 벌⟫ 을 부른다★ 코인은 「개」·국내 선물·옵션은 「계약」 이다
#   (그 함수의 docstring 이 「소수 수량이 나가는 계좌(코인)를 『주』 로 세는 것」 을 종전의 결함으로 적어 두었다)
from app.services.asset_class_label import asset_class_qty_unit
from app.services.order_reservation import (
    execution_idempotency_key,
    find_unsettled_executions,
    reserve_execution,
)

logger = logging.getLogger(__name__)

POLL_INTERVAL_SEC = 30.0   # 모든 활성 전략 일괄 평가 주기
ENTERED_POLL_SEC = 10.0    # 체결 후 매도 모니터링은 더 자주 (반응성)

#: 엔진 루프가 마지막으로 한 바퀴 돈 시각(단조시계). ★전략 수와 무관하게 값 하나★
#  이유 — `last_check_at` 은 throttle(같은 문장 5분) 때문에 장외에 최대 5분 뒤처진다.
#  그래서 그 값만으로는 「엔진이 죽었는지, 대기 중인지」를 고객이 못 가린다(§178).
#  DB 쓰기를 늘리지 않으려고 프로세스 메모리에만 둔다 — 엔진 루프와 API 가 같은
#  프로세스(main.py lifespan 에서 create_task)라서 읽을 수 있다.
#  루프가 안 떠 있으면 None 이고, 그때 화면은 아무 말도 하지 않는다(지어내지 않는다).
_LAST_POLL_MONO: Optional[float] = None


def mark_engine_poll() -> None:
    """엔진 루프가 한 바퀴 돌 때마다 호출 — 마지막 폴링 시각을 갱신한다."""
    global _LAST_POLL_MONO
    _LAST_POLL_MONO = time.monotonic()


def engine_poll_age_sec() -> Optional[int]:
    """마지막 폴링으로부터 몇 초 지났는가. 루프가 아직 안 돌았으면 None.

    ★서버에서 센다★ 클라이언트 시계와 서버 시계가 어긋나도 이 값은 안 틀린다.
    단조시계라 시스템 시각이 바뀌어도 음수가 나오지 않는다.
    """
    if _LAST_POLL_MONO is None:
        return None
    return max(0, int(time.monotonic() - _LAST_POLL_MONO))

# S4(2026-07): 폴링 대상 전략 상태 — 'paused'(Circuit Breaker)는 여기 없으므로
# 폴링에서 자동 제외된다. ★자동 재개 없음★ — 사용자가 확인 후 수동 재개(법적/안전).
ACTIVE_STATUSES = ("pending_entry", "entered", "entering", "exiting")

#: 전략은 살아 있는데 **연결된 계좌(인스턴스) 행이 아예 없을 때** 쓰는 사유.
#: ★왜 필요한가(2026-09-17 실측)★ `DELETE /api/instances/{id}` 는 인스턴스 행만
#: 지우고 그 계좌에 물린 `ScheduledStrategy` 는 손대지 않는다(일부러 그렇다 —
#: 전략 상태를 서버가 임의로 바꾸는 것은 실매매에 닿는다). 그래서 전략은
#: `ACTIVE_STATUSES` 로 남아 30초마다 평가되는데, `_evaluate_one` 은 `if not inst:
#: return` 으로 **한 글자도 남기지 않고** 끝났고, 목록 라우트의 `_with_instance_state`
#: 도 `continue` 로 넘어가 `instance_notice` 가 빈 채였다. 즉 고객 화면에는
#: 「감시중」만 뜨고, 왜 영영 아무 일도 안 일어나는지 말해 주는 자리가 **0곳**이었다
#: (§178 — 조용한 무동작은 장애와 구분되지 않는다).
#: ★단정하는 것은 코드가 실제로 하는 일까지다★ 「취소했다」·「정지했다」고 하지
#: 않는다 — 이 갈래는 전략 상태를 **한 줄도 바꾸지 않는다**. 주문을 보낼 계좌가
#: 없다는 사실과, 고객이 할 수 있는 일만 적는다.
INSTANCE_GONE_NOTICE = (
    "이 전략이 연결됐던 계좌(인스턴스)가 삭제되어 남아 있지 않습니다 — 주문을 보낼 "
    "곳이 없어 조건이 맞아도 아무것도 하지 않습니다. 계좌를 다시 만든 뒤 이 전략을 "
    "새로 등록하세요."
)

# S3(2026-07): acked 후 체결(fill) 확인 재폴링 — 3초 간격 × 최대 5회 (비블로킹 task).
# 5회 미확인 지정가는 '실패'가 아니라 정상(미체결) — acked 유지 + 로그(§178 정직).
FILL_POLL_ATTEMPTS = 5
FILL_POLL_INTERVAL_SEC = 3.0

# S4(2026-07): Circuit Breaker — 같은 전략이 연속 N회 '최종 실패'(rejected/failed)하면
# 자동 paused. AMBIGUOUS(접수 여부 불명)는 세지 않는다(대사가 확정할 때 반영).
CB_MAX_CONSECUTIVE_FAILURES = 3

# 증권사류 자산군 — buy/sell(code, qty, price, order_type) 시그니처를 공유.
# 2026-07: 국내 선물옵션(kr_futures/kr_options)도 동일 시그니처(정수 수량=계약수)라
#   여기 포함. ⚠️ 단, 선물옵션 어댑터는 _LIVE_ORDER_ENABLED=False 로 실주문 차단(미검증).
_STOCK_LIKE = ("stock", "us_stock", "kr_futures", "kr_options")

#: 점검 기록의 현재가 표기(국내 선물·옵션은 pt) — 표기 규칙 한 벌.
from app.engine.scheduled_check_price import check_note_price


# ── [취소] 를 누른 고객에게 «증권사에 내 주문이 남았는가» 를 말해 준다 ────────────
#
# 왜 필요한가(2026-09-13 실측, BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ):
#   코인 그리드 [중지] 는 거래소의 미체결을 **취소까지** 하고, 그 실패를 고객에게
#   말해 준다(`coin_stop_cancel_note`, `84fd9b78d`). 그런데 예약매매(국내·해외주식·
#   선물옵션)의 [취소] 는 `DELETE /api/strategies/scheduled/{id}` 에서
#   `status = "cancelled"` 한 줄이고 **취소 호출이 0건**이다 — 소스로 셌다
#   (`scheduled_strategy_engine.py` 전체에 `cancel` 은 asyncio task 취소뿐).
#   기본 주문은 지정가다(`_place_buy(order_type="limit")`). 그래서 ★고객이 전략을
#   취소해도 증권사에는 그 전략이 낸 지정가 주문이 그대로 살아 있고, 응답은
#   전략 dict 하나뿐이라 화면 어디에도 그 사실이 없었다.★
#
# ★취소를 «대신 해 주지» 않는다★ 증권사 주문 취소는 실자금 경로다. 게다가 여기서
#   「이미 체결됨」·「이미 취소됨」·「장 마감」을 가르지 못한다 — 코인 쪽이 같은 이유로
#   「알린다」를 골랐고, 이 자리도 같다(§178: 일어난 일을 그대로 말한다).
#
# ★원장은 한 벌이다★ 미확정 주문의 정의는 `find_unsettled_executions`
#   (`submitting`/`acked`)를 그대로 쓴다 — 엔진의 이중주문 차단·재기동 대사가
#   보는 것과 같은 집합이다. 여기서 다시 정의하면 두 집합이 갈린다.
def scheduled_unsettled_report(db, strategy_id: int) -> dict:
    """전략 하나의 미확정 실행 행을 센 표. **못 셌으면 0 이라고 적지 않는다.**

    `{"checked": bool, "acked": int, "submitting": int, "error": str|None}`
      · acked      = 증권사가 접수했지만 체결은 확인되지 않음(지정가 미체결) —
                     ★이것이 증권사에 살아 남는 주문이다★
      · submitting = 전송 결과 자체가 미확정(AMBIGUOUS_DISCONNECT 포함) — 나갔는지
                     조차 모른다. 「없다」고 말해선 안 된다.
    """
    report: dict = {"checked": False, "acked": 0, "submitting": 0, "error": None}
    try:
        rows = find_unsettled_executions(db, int(strategy_id))
    except Exception as exc:  # noqa: BLE001 — 못 세는 것은 「0건」이 아니라 「모른다」다.
        report["error"] = str(exc)
        logger.warning("[ScheduledStrategy #%s] 미확정 주문 조회 실패: %s", strategy_id, exc)
        return report
    report["checked"] = True
    for r in rows:
        st = (getattr(r, "status", "") or "").strip()
        if st == "acked":
            report["acked"] += 1
        elif st == "submitting":
            report["submitting"] += 1
    return report


def _unsettled_count(value) -> int:
    """표의 숫자 칸을 안전하게 읽는다 — bool 은 숫자로 받아 주지 않는다."""
    if isinstance(value, bool):
        return 0
    try:
        return max(0, int(value or 0))
    except (TypeError, ValueError):
        return 0


def scheduled_cancel_unsettled_note(report) -> Optional[str]:
    """[취소] 를 누른 고객에게 보일 한 문장. **할 말이 없으면 `None`** 이다.

      · 표가 아니다 → `None`(아무 말도 하지 않는다)
      · 못 셌다(`checked` False 또는 `error`) → 「남았다」고도 「없다」고도 단정하지
        않고 확인을 청한다
      · `acked`/`submitting` 이 있다 → 몇 건인지 그대로 적고, ★예약 취소가 그 주문을
        취소하지 않는다는 사실★ 을 함께 말한다
      · 둘 다 0 → `None`. 미확정 주문이 없다는 뜻이고, 그때는 종전 응답과 같다.
    """
    if not isinstance(report, dict):
        return None
    if not report.get("checked") or report.get("error"):
        return ("전략은 취소됐지만 이 전략이 증권사에 낸 주문이 남아 있는지 "
                "확인하지 못했습니다 — 증권사 앱에서 미체결 주문을 확인해 주세요.")
    acked = _unsettled_count(report.get("acked"))
    submitting = _unsettled_count(report.get("submitting"))
    if acked and submitting:
        return (f"전략은 취소됐지만 증권사에 낸 주문 {acked}건이 아직 체결되지 않았고, "
                f"{submitting}건은 전송 결과가 확정되지 않았습니다 — 예약 취소는 "
                "이미 낸 주문을 취소하지 않습니다. 증권사 앱에서 확인·취소해 주세요.")
    if acked:
        return (f"전략은 취소됐지만 증권사에 낸 주문 {acked}건이 아직 체결되지 "
                "않았습니다 — 예약 취소는 이미 낸 주문을 취소하지 않습니다. "
                "증권사 앱에서 확인·취소해 주세요.")
    if submitting:
        return (f"전략은 취소됐지만 주문 {submitting}건의 증권사 전송 결과가 "
                "확정되지 않았습니다 — 증권사 앱에서 미체결 주문을 확인해 주세요.")
    return None


# ── 계좌를 통째로 멈출 때 (2026-09-14 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²) ──────────────
#
# ★같은 자리가 [일시정지] 에도 있다★ `pause_strategies_for_instance` 는 그 계좌의
#   예약매매 전략을 한꺼번에 'paused' 로 두지만 **증권사에 이미 나간 지정가 주문은
#   그대로 살아 있다** — 취소 경로와 똑같다. 그런데 응답에는 「전략 N건도 함께
#   멈췄습니다」밖에 없어서, 고객은 계좌를 멈춘 줄 알고 창을 닫는다.
#
# ★건수는 합산한다 — 전략별로 나열하지 않는다★ 한 번에 여러 전략이 멈추므로
#   전략마다 한 문장을 띄우면 읽히지 않는다. 고객이 할 행동은 어느 전략이든 같다
#   (증권사 앱에서 미체결을 확인·취소). 그래서 **한 문장에 합계**를 적는다.
#
# ★못 센 전략은 0 으로 합치지 않는다★ 센 것이 0건인 것과 못 센 것은 다른 사실이다
#   (§178). 못 센 전략 수를 따로 세어 그대로 말한다.
#
# ★「취소됐지만」으로 시작하면 안 된다★ 일시정지는 되돌릴 수 있다 — 전략이 끝났다고
#   읽히면 거짓이다. 그래서 문장 한 벌을 취소용과 갈라 둔다.
def instance_pause_unsettled_report(db, strategy_ids) -> dict:
    """함께 멈춘 전략들의 미확정 주문 합계.

    `{"strategies": int, "uncounted": int, "acked": int, "submitting": int}`
      · uncounted = 원장을 못 센 전략 수 — 이 전략들의 주문은 「없다」고 말할 수 없다.
    """
    report = {"strategies": 0, "uncounted": 0, "acked": 0, "submitting": 0}
    for sid in (strategy_ids or []):
        report["strategies"] += 1
        one = scheduled_unsettled_report(db, sid)
        if not one.get("checked") or one.get("error"):
            report["uncounted"] += 1
            continue
        report["acked"] += _unsettled_count(one.get("acked"))
        report["submitting"] += _unsettled_count(one.get("submitting"))
    return report


def _instance_halt_unsettled_note(report, action: str) -> Optional[str]:
    """계좌를 멈춘 고객에게 보일 한 문장. **할 말이 없으면 `None`** 이다.

      · 멈춘 전략이 0건 → `None`(종전 응답과 글자 하나 다르지 않다)
      · 남은 주문이 0건이고 전부 셌다 → `None`
      · 남았거나 못 셌다 → 그대로 적고, ★그 멈춤이 주문을 취소하지 않는다는 사실★ 을
        함께 말한다

    ★갈래가 셋이 됐으므로 표 하나로 묶는다★ (2026-09-14 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ)
    취소용(`scheduled_cancel_unsettled_note`)은 「전략은 취소됐지만」으로 시작해야 해서
    문장 얼개가 다르지만, [일시정지] 와 [중지] 는 **같은 얼개에 머리말만 다르다**.
    세 벌을 따로 적으면 한 곳만 고쳐져 PC·폰·갈래마다 다른 말을 하게 된다.
    `action` 은 고객이 누른 버튼 이름 그대로다(「일시정지」·「중지」).
    """
    if not isinstance(report, dict):
        return None
    if not _unsettled_count(report.get("strategies")):
        return None
    acked = _unsettled_count(report.get("acked"))
    submitting = _unsettled_count(report.get("submitting"))
    uncounted = _unsettled_count(report.get("uncounted"))
    if acked and submitting:
        body = (f"증권사에 낸 주문 {acked}건이 아직 체결되지 않았고, {submitting}건은 "
                "전송 결과가 확정되지 않았습니다.")
    elif acked:
        body = f"증권사에 낸 주문 {acked}건이 아직 체결되지 않았습니다."
    elif submitting:
        body = f"주문 {submitting}건의 증권사 전송 결과가 확정되지 않았습니다."
    elif uncounted:
        return (f"{action}한 전략 {uncounted}건이 증권사에 낸 주문이 남아 있는지 "
                f"확인하지 못했습니다 — {action}는 이미 낸 주문을 취소하지 않습니다. "
                "증권사 앱에서 미체결 주문을 확인해 주세요.")
    else:
        return None
    tail = (f" 전략 {uncounted}건은 남은 주문을 확인하지 못했습니다." if uncounted else "")
    return (f"{action}는 이미 낸 주문을 취소하지 않습니다 — " + body + tail
            + " 증권사 앱에서 확인·취소해 주세요.")


def instance_pause_unsettled_note(report) -> Optional[str]:
    """[일시정지] 를 누른 고객에게 보일 한 문장 — 얼개는 `_instance_halt_unsettled_note`."""
    return _instance_halt_unsettled_note(report, "일시정지")


def instance_stop_unsettled_note(report) -> Optional[str]:
    """[중지] 를 누른 고객에게 보일 한 문장 — 얼개는 `_instance_halt_unsettled_note`.

    ★더 센 말이 더 적게 말하고 있었다★ (2026-09-14 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ)
    [중지] 도 [일시정지] 와 **같은** `pause_strategies_for_instance` 를 부른다 —
    전략 상태만 바뀌고 증권사에 나간 지정가 주문은 그대로 살아 있다. 그런데 [일시정지]
    만 그 사실을 말하고 [중지] 는 침묵했다. 계좌를 «껐다» 고 읽는 쪽이 [중지] 라
    창을 닫을 확률은 오히려 더 높다.
    ★보고서는 같은 것을 쓴다★ 세는 규칙(`instance_pause_unsettled_report`)은 갈래와
    무관하다 — 두 벌로 만들지 않는다.
    """
    return _instance_halt_unsettled_note(report, "중지")


def instance_emergency_stop_unsettled_note(report) -> Optional[str]:
    """긴급정지(/stop)를 누른 고객에게 보일 한 문장 — 얼개는 `_instance_halt_unsettled_note`.

    ★가장 센 말이 아무 말도 안 하고 있었다★ (2026-09-14 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ¹)
    `emergency_stop_all` 은 인스턴스마다 `stop_instance` 를 부르면서 **돌려받은 dict 를
    쓰지 않았다** — [중지] 가 싣는 `open_orders_note` 가 그 자리에서 통째로 버려졌다.
    게다가 그 뒤 사용자 단위 sweep 은 «인스턴스에 안 걸린 전략» 을 따로 멈추는데,
    그쪽 미체결은 아예 세지도 않았다.
    ★합계는 계좌를 건너 하나다★ 인스턴스마다 온 문장을 이어 붙이면 계좌 수만큼 문단이
    늘어난다. 고객이 할 행동은 어느 계좌든 같으므로 **멈춘 전략 전부를 한 번에 세어**
    한 문장으로 만든다(sweep 이 멈춘 전략까지 같은 합계에 넣는다).
    """
    return _instance_halt_unsettled_note(report, "긴급정지")


# ── TradeLog 감사 추적 (비침습·best-effort) ──────────────────────────────────
# 예약 매매 전 실행 경로(진입/청산/DCA/절반매도/분할)를 구조화 로그로 남긴다.
# ★로깅 실패가 매매를 절대 막지 않게★ — record_trade 내부가 try/except 로 삼키고,
# 여기서도 이중 안전망을 둔다. is_mock 은 broker 어댑터 기준(모의/실계좌 구분).
def _trade_log(strategy: "ScheduledStrategy", broker, *, event: str, source: str,
               side: Optional[str], qty=None, price=None, filled_qty=None,
               filled_price=None, order_no=None, status=None, message=None,
               meta=None, is_mock: Optional[bool] = None) -> None:
    """``is_mock`` 는 브로커가 없는 자리(재무장 등)에서만 넘긴다 — 넘기지 않으면
    종전대로 브로커에게 묻는다. 브로커가 없다고 `False`(=실계좌)로 적으면
    모의투자 연습이 감사 원장에 **실계좌 거래로** 남는다(§178)."""
    try:
        from app.services.trade_log_service import record_trade
        record_trade(
            user_id=strategy.user_id, event=event, source=source,
            symbol=strategy.symbol, symbol_name=(strategy.symbol_name or None),
            side=side, qty=qty, price=price,
            filled_qty=filled_qty, filled_price=filled_price, order_no=order_no,
            is_mock=(bool(getattr(broker, "is_mock", False))
                     if is_mock is None else bool(is_mock)),
            instance_id=strategy.instance_id, strategy_id=strategy.id,
            asset_class=strategy.asset_class, status=status, message=message, meta=meta,
        )
    except Exception as exc:  # noqa: BLE001 — 이중 안전망
        # ★삼키되 반드시 남긴다★ 로깅 실패가 매매를 막아선 안 되지만,
        #   조용히 넘기면 **주문은 나갔는데 감사 기록만 없는 상태**가 되고
        #   아무도 그 사실을 모른다. 유료 금융 서비스에서 감사 추적 유실은
        #   장애로 취급해야 한다(§178: 실패를 숨기지 않는다).
        logger.warning(
            "[TradeLog] 감사 기록 실패(매매는 계속) — strategy=%s event=%s side=%s: %s",
            getattr(strategy, "id", None), event, side, exc,
        )


# ── 가격 조회 ────────────────────────────────────────────────────────────────

async def _call(fn, *args, **kwargs):
    """sync/async 양쪽 broker 메서드를 안전하게 호출.

    Why: CCXTAdapter 의 get_ticker/create_order 는 async, stock broker 의
    get_quote/buy 는 sync. `asyncio.to_thread` 만 쓰면 async 함수를 그대로
    반환하여 coroutine 객체가 흘러나간다 → 실주문이 안 됨 (버그). 분기 처리.
    """
    if asyncio.iscoroutinefunction(fn):
        return await fn(*args, **kwargs)
    return await asyncio.to_thread(fn, *args, **kwargs)


async def _get_current_price(
    broker, asset_class: str, symbol: str, error_out: Optional[dict] = None
) -> Optional[float]:
    """자산군별 broker 어댑터로 현재가 조회. 실패 시 None.

    v10.2: us_stock / spot 추가.

    ★`error_out` — 증권사가 알려 온 사유를 호출부로 올려 보낸다(§178)★ 종전에는
    어댑터가 올린 사유를 `logger.debug` 로 **삼켰다.** 그래서 시세가 안 오면 고객
    화면에는 「시세를 가져오지 못해 이번 점검을 건너뛰었습니다.」 ★한 줄만★ 찍혔고,
    종목코드가 틀렸는지·키가 죽었는지·증권사가 막았는지 고객이 알 길이 없었다.
    `error_out` 에 dict 를 주면 실패한 회에 `{"reason": "<증권사 사유>"}` 가 담긴다.
    ★기본값은 None 이라 지금까지의 호출부·시험은 한 줄도 안 바뀐다★ ·
    ★돌려주는 값(가격/None)은 한 글자도 안 바뀐다★ — 매매 판단은 그대로다.
    """
    try:
        # kr_futures/kr_options(국내 선물옵션) 도 get_quote(StockQuote.price) 사용.
        # ⚠️ 선물옵션 시세는 실데이터 조회 실패 시 0 → 호출부는 진입 보류(가짜값 금지).
        if asset_class in ("stock", "us_stock", "kr_futures", "kr_options"):
            # 증권사 broker — get_quote(code) 표준 시그니처
            if hasattr(broker, "get_quote"):
                q = await _call(broker.get_quote, symbol)
                return float(
                    getattr(q, "current_price", 0)
                    or getattr(q, "price", 0)
                    or 0
                )
        elif asset_class in ("crypto", "spot", "futures"):
            # ccxt / crypto factory
            if hasattr(broker, "fetch_ticker"):
                t = await _call(broker.fetch_ticker, symbol)
                if isinstance(t, dict):
                    return float(t.get("last") or 0)
                return float(getattr(t, "last", 0) or getattr(t, "price", 0) or 0)
            if hasattr(broker, "get_ticker"):
                t = await _call(broker.get_ticker, symbol)
                if isinstance(t, dict):
                    return float(t.get("last") or t.get("price") or t.get("trade_price") or 0)
                # CryptoTicker(업비트/빗썸/코인원)는 현재가가 trade_price 필드 — 반드시 포함.
                return float(
                    getattr(t, "trade_price", 0)
                    or getattr(t, "price", 0)
                    or getattr(t, "last", 0)
                    or 0
                )
    except Exception as exc:  # noqa: BLE001
        logger.debug(f"[ScheduledStrategy] 가격 조회 실패 {symbol}: {exc}")
        if error_out is not None:
            # ★사유는 어댑터가 준 문장 그대로다★ 여기서 다시 쓰지 않는다 —
            #   「키움 시세 조회 실패 — …」 처럼 증권사 이름과 거절 문구가 들어 있다.
            #   사유가 없는 예외(빈 메시지)는 타입 이름으로 떨어진다.
            reason = str(exc).strip() or type(exc).__name__
            error_out["reason"] = reason
    return None


# ── 진입 조건 평가 ──────────────────────────────────────────────────────────

def _check_entry_condition(strategy: ScheduledStrategy, current_price: float) -> bool:
    """등록된 진입 조건이 충족되었는지 평가."""
    t = strategy.entry_condition_type
    v = strategy.entry_value or 0
    if t == "market":
        return True
    if t == "price_below":
        return current_price > 0 and current_price <= v
    if t == "price_above":
        return current_price > 0 and current_price >= v
    # rsi_below 는 캔들 데이터가 필요 → _entry_met(async)에서 처리
    return False


async def _recent_closes(broker, asset_class: str, symbol: str, n: int = 40) -> Optional[list]:
    """RSI 등 지표용 최근 종가 시계열. stock=FinanceDataReader, 그 외=일봉 조달 경로.

    ★코인·글로벌 현물/선물은 종가를 조달할 길이 아예 없었다★ 이 함수는 그 세
    자산군에서 `broker.get_candles`/`get_ohlcv`/`fetch_ohlcv` 를 찾는데, **어떤
    어댑터도 그 세 메서드를 구현하지 않는다**(실측 2026-08-27: `app/adapters/`
    전 모듈 전 클래스 조회 결과 0건). 그래서 항상 None 이 돌아갔고, 호출부
    `_entry_met` 는 '지표 판정 보류' 로그만 남기고 **영원히 False** 였다. 즉
    RSI·MACD·이동평균·볼린저를 진입 조건으로 건 예약매매가 이 세 자산군에서는
    한 번도 발동하지 못했다 — 국내·해외주식만 FDR 로 돌고 있었다.

    미리보기(`scheduled_strategy._preview_real_candles`)는 같은 종목에 대해
    `_chart_impl` 로 실제 일봉을 받아 제대로 판정한다. 즉 "미리보기에선 걸렸는데
    등록하니 안 걸린다" 가 그대로 성립했다 — `50e5f383`(장기 MA) 과 **같은 함정**이며,
    해법도 같다: 엔진이 미리보기와 **같은 재료**를 쓰게 한다.

    실측(2026-08-27, 라이브 공개 API): crypto `KRW-BTC`·`KRW-DOGE` 140봉(업비트),
    spot·futures `BTC/USDT` 140봉(바이낸스), spot `PEPE/USDT` 140봉.
    `_chart_impl` 은 거래소 후보 체인을 돌므로 운영에서 바이낸스가 막혀도 OKX 로
    이월한다 — 차트가 이미 쓰는 그 경로다.

    실패/미지원 시 None (호출부는 진입 보류). 지어내지 않는다(§178).
    """
    try:
        if asset_class in ("stock", "us_stock"):
            def _fdr():
                import FinanceDataReader as fdr
                df = fdr.DataReader(symbol).tail(n + 1)
                return [float(x) for x in df["Close"].tolist() if x == x]  # NaN 제외
            return await asyncio.to_thread(_fdr)
        # crypto/spot/futures — 어댑터가 캔들 메서드를 제공하면 먼저 사용(기존 동작 보존)
        for meth in ("get_candles", "get_ohlcv", "fetch_ohlcv"):
            fn = getattr(broker, meth, None)
            if fn:
                data = await _call(fn, symbol)
                if isinstance(data, list) and data:
                    # [{close:..}] 또는 OHLCV [ts,o,h,l,c,v]
                    closes = []
                    for row in data[-(n + 1):]:
                        if isinstance(row, dict):
                            c = row.get("close") or row.get("c") or row.get("trade_price")
                        elif isinstance(row, (list, tuple)) and len(row) >= 5:
                            c = row[4]
                        else:
                            c = None
                        if c is not None:
                            closes.append(float(c))
                    if closes:
                        return closes
        # 어댑터가 못 주면 미리보기와 같은 일봉 경로로 조달한다.
        return await _daily_closes_via_chart(asset_class, symbol, n)
    except Exception as e:  # noqa: BLE001
        logger.warning(f"[ScheduledStrategy] 종가 조회 실패({symbol}): {e}")
    return None


async def _daily_closes_via_chart(asset_class: str, symbol: str, n: int) -> Optional[list]:
    """모의투자 차트·미리보기와 **같은 조달 경로**(`_chart_impl`)로 받은 최근 종가.

    자산군 이름 매핑은 미리보기의 `PREVIEW_CHART_MARKET` 을 그대로 재사용한다 —
    따로 두면 한쪽만 자산군이 늘어 다시 어긋난다. 일봉 소스가 없는 자산군
    (국내 선물·옵션)은 매핑에 없으므로 None(진입 보류)이다.
    """
    from app.api.routes.scheduled_strategy import PREVIEW_CHART_MARKET

    market = PREVIEW_CHART_MARKET.get(asset_class)
    if not market:
        return None
    from app.api.routes.paper_trading import _chart_impl

    got = await _chart_impl(symbol, max(30, n + 5), market)
    if not got.get("available"):
        logger.info(
            "[ScheduledStrategy] 일봉 미조달 %s/%s: %s",
            asset_class, symbol, got.get("reason"),
        )
        return None
    closes = [float(c) for c in (got.get("closes") or []) if c is not None]
    return closes[-(n + 1):] or None


# 캔들 기반 진입 조건 (지표) — 현재가를 마지막 봉으로 붙여 실시간 반영
_INDICATOR_ENTRIES = {"rsi_below", "macd_cross_up", "ma_cross_up", "bb_lower"}


def _closes_needed(entry_type: str, entry_value) -> int:
    """그 진입 조건을 **판정할 수 있으려면** 필요한 최소 종가 개수.

    ★고정 40봉은 장기 이동평균을 통째로 만들지 못한다★ `_recent_closes` 는 조건이
    무엇이든 41봉만 받아 왔다. 그런데 화면은 장기 MA 를 **5~120** 으로 받는다.
    41봉으로 `sma(closes, 60)`·`sma(closes, 120)` 을 만들면 결과가 **전부 None**
    이라 `_last2` 가 (None, None) 을 돌려주고, `ma_cross_up` 은 **영원히 False** 가
    된다 — 오류도 로그도 없이 조용히 안 걸린다. 미리보기는 앞쪽 140봉을 함께 받아
    (`scheduled_strategy.py` 의 warmup) 제대로 판정하므로, 고객은 "미리보기에선
    걸렸는데 등록하니 몇 달째 안 걸린다" 를 겪는다.

    실측(2026-08-27, FDR 라이브 일봉): 41봉이면 long_p 41 이상이 전부 판정불가.
    삼성전자 120일 골든크로스는 2026-08-14, SK하이닉스는 2026-08-21 에 실제로
    났는데 엔진은 그 봉에서 판정 자체를 못 했다.

    크로스 계열은 **직전·현재 두 봉**의 값이 필요해 기간+2 다.
    """
    if entry_type == "ma_cross_up":
        ev = entry_value or 0
        long_p = int(ev) if 5 <= ev <= 120 else 20
        return long_p + 2
    if entry_type == "macd_cross_up":
        return 26 + 9 + 2      # slow EMA + signal EMA + 직전/현재 두 봉
    if entry_type == "bb_lower":
        return 20 + 1
    if entry_type == "rsi_below":
        return 14 + 2
    return 26


def _last2(series: list):
    """리스트에서 마지막 두 유효값(prev, cur) 반환. 부족하면 (None, None)."""
    vals = [v for v in series if v is not None]
    if len(vals) < 2:
        return None, None
    return vals[-2], vals[-1]


async def _entry_met(strategy: ScheduledStrategy, broker, current_price: float) -> bool:
    """진입 조건 충족 여부.

    - price_below/above/market: 동기(현재가만)
    - rsi_below / macd_cross_up / ma_cross_up / bb_lower: 캔들(종가)+현재가 기반 지표
    - finq_condition / condition_search (S9): 조건검색을 '진입 신호원'으로 —
      _INDICATOR_ENTRIES 와 같은 계열의 신호원 추가일 뿐, 새 매매 경로가 아니다.
      성립 이후는 기존 pending_entry→entered 흐름 그대로(멱등 S2·감사·라이센스 게이트
      전부 기존 계층 자동 통과).
    """
    t = strategy.entry_condition_type
    if t in _CONDITION_ENTRIES:
        return await _condition_entry_met(strategy)
    if t not in _INDICATOR_ENTRIES:
        return _check_entry_condition(strategy, current_price)

    # 지표는 완성봉(종가) 기준으로 계산(표준). 가격 비교(볼린저 하단)만 현재가 사용.
    # ★조건마다 필요한 봉 수가 다르다★ 40봉 고정은 장기 MA 를 못 만든다(_closes_needed).
    need = max(26, _closes_needed(t, strategy.entry_value))
    # RSI·MACD 는 Wilder 평활·EMA 시드가 요청 봉 수에 따라 미세하게 달라진다.
    # 40봉으로 이미 판정되던 조건은 **요청 봉 수를 바꾸지 않는다**(기존 판정값 보존).
    # SMA 는 창 기반이라 더 받아도 마지막 두 값이 같다 — 장기 MA 만 넓힌다.
    want = 40 if need <= 40 else need + 20
    closes = await _recent_closes(broker, strategy.asset_class, strategy.symbol, n=want)
    if not closes or len(closes) < need:
        # 조용히 False 로 삼키지 않는다 — 왜 안 걸리는지 알 수 있어야 한다(§178).
        logger.info(
            "[ScheduledStrategy] 지표 판정 보류 %s/%s %s: 종가 %s봉 (필요 %s봉)",
            strategy.asset_class, strategy.symbol, t,
            len(closes) if closes else 0, need,
        )
        return False
    from app.engine.indicators import rsi as _rsi, macd as _macd, sma as _sma, bollinger_bands as _bb

    if t == "rsi_below":
        r = _rsi(closes)
        cur = next((v for v in reversed(r) if v is not None), None)
        return cur is not None and cur <= (strategy.entry_value or 30)

    if t == "macd_cross_up":
        m = _macd(closes)
        p_m, c_m = _last2(m["macd"])
        p_s, c_s = _last2(m["signal"])
        if None in (p_m, c_m, p_s, c_s):
            return False
        return p_m <= p_s and c_m > c_s          # MACD 골든크로스(최근 봉)

    if t == "ma_cross_up":
        # 단기(5) 이 장기(entry_value 5~120, 기본 20) 를 상향 돌파(골든크로스)
        ev = strategy.entry_value or 0
        long_p = int(ev) if 5 <= ev <= 120 else 20
        p_s, c_s = _last2(_sma(closes, 5))
        p_l, c_l = _last2(_sma(closes, long_p))
        if None in (p_s, c_s, p_l, c_l):
            return False
        return p_s <= p_l and c_s > c_l

    if t == "bb_lower":
        b = _bb(closes, 20, 2.0)
        low = b["lower"]
        return bool(low and low[-1] is not None and current_price <= low[-1])  # 하단밴드 터치(과매도)

    return False


# ── 조건검색 진입 신호원 (S9, 2026-07) ──────────────────────────────────────
# 기존 사전동의(ScheduledStrategy) 흐름에 '신호원'만 추가 — ★새 매매 경로 금지(규칙 1)★.
#   finq_condition   : entry_value = UserCondition.id (기존 컬럼 재사용 — 모델 변경 없음).
#                      S12 condition_engine(app/ai/condition_engine.py, 수정 금지)의
#                      evaluate_symbol 을 '해당 전략 종목 1개'에만 재사용 — 폴링마다
#                      전 유니버스 스캔 금지. 캔들은 60초 캐시(condition_engine CACHE_TTL 존중).
#   condition_search : entry_value = 영웅문(키움) 조건식 seq. S8 kiwoom_condition_ws 는
#                      import 대상일 뿐(수정 금지) — 키움 WS 미연결/앱키 없음(블로커 B-A)
#                      환경에서는 ★정직하게 '감시 불가' 로그 + 진입 보류★(가짜 충족 금지 §178).
# 판단 불가(조건식 삭제·데이터 부족·WS 미연결)는 전부 False(보류) — 성공 기본값 False(§178).
_CONDITION_ENTRIES = {"finq_condition", "condition_search"}

# 종목 단위 캔들 캐시(60초) — 엔진 폴링(30초)마다 외부(FDR/업비트) 재호출 금지.
_S9_CANDLE_TTL = 60.0
_s9_candle_cache: dict = {}   # (kind, symbol) -> (fetched_ts, candle dict)

# 키움 조건검색 실연동 훅 — B-A(키움 REST 모의 앱키) 도착 후 연결된
# S8 KiwoomConditionWSClient 를 주입한다. 미주입/미연결 = '감시 불가' 정직 보류.
_kiwoom_condition_client = None
_kiwoom_condition_hits: dict = {}   # seq(str) -> set(종목코드) — 현재 편입 상태


def set_kiwoom_condition_client(client) -> None:
    """실연동(B-A 이후) 시 연결된 KiwoomConditionWSClient 주입. None=해제."""
    global _kiwoom_condition_client
    _kiwoom_condition_client = client


def seed_kiwoom_condition_snapshot(seq, codes) -> None:
    """ka10173 등록 직후 스냅샷(ConditionRealtimeSnapshot.codes)으로 편입 상태 초기화."""
    _kiwoom_condition_hits[str(seq).strip()] = set(codes or [])


def on_kiwoom_condition_event(event) -> None:
    """S8 ConditionRealtimeEvent 콜백 — 편입(I)/이탈(D)만 상태 반영.

    inserted=None(공식 열거 미확정 값 — kiwoom_condition_ws 참고)은 상태를 바꾸지
    않는다: 추측으로 편입/이탈을 단정하지 않음(§178).
    """
    seq = str(getattr(event, "seq", "") or "").strip()
    code = str(getattr(event, "code", "") or "").strip()
    if not seq or not code:
        return
    hits = _kiwoom_condition_hits.setdefault(seq, set())
    inserted = getattr(event, "inserted", None)
    if inserted is True:
        hits.add(code)
    elif inserted is False:
        hits.discard(code)


async def _condition_entry_met(strategy: ScheduledStrategy) -> bool:
    """조건검색 계열 진입 신호원 분기 (finq_condition / condition_search)."""
    if strategy.entry_condition_type == "finq_condition":
        return await _finq_condition_met(strategy)
    return _kiwoom_condition_met(strategy)


async def _s9_symbol_candles(asset_class: str, symbol: str, name: str) -> Optional[dict]:
    """전략 종목 1개의 일봉 — S12 condition_engine 실데이터 파이프 재사용 + 60초 캐시.

    stock/us_stock = FDR, 그 외 = 업비트 공개 REST(KRW 마켓). 실패/미지원(예: 업비트 외
    마켓 심볼)은 None — 호출부는 진입 보류(§178: 가짜 캔들 금지). 실패는 캐시하지 않는다.
    """
    kind = "stock" if asset_class in ("stock", "us_stock") else "coin"
    key = (kind, symbol)
    hit = _s9_candle_cache.get(key)
    if hit and (time.time() - hit[0]) < _S9_CANDLE_TTL:
        return hit[1]
    from app.ai import condition_engine  # S12 소유 모듈 — import 만(수정 금지)
    data = None
    try:
        if kind == "stock":
            data = await asyncio.to_thread(
                condition_engine._fetch_stock_candles_sync, symbol, name or symbol)
        else:
            import httpx
            async with httpx.AsyncClient(
                    timeout=10, headers={"Accept": "application/json"}) as client:
                data = await condition_engine._fetch_coin_candles(client, symbol, name or symbol)
    except Exception as e:  # noqa: BLE001
        logger.warning("[ScheduledStrategy] S9 캔들 조회 실패(%s %s): %s", asset_class, symbol, e)
        data = None
    if data:
        _s9_candle_cache[key] = (time.time(), data)
    return data


async def _finq_condition_met(strategy: ScheduledStrategy) -> bool:
    """핀큐AI 조건검색식(entry_value=UserCondition.id) 충족 여부 — 해당 종목 단위 평가.

    조건식 삭제/소유권 불일치/캔들 조회 불가/데이터 부족 = 전부 진입 보류(False) + 정직 로그.
    """
    try:
        cond_id = int(float(strategy.entry_value or 0))
    except (TypeError, ValueError):
        cond_id = 0
    if cond_id <= 0:
        logger.warning(
            "[ScheduledStrategy #%s] finq_condition: entry_value(조건식 ID) 없음 → 진입 보류",
            strategy.id)
        return False

    from app.models.condition_models import UserCondition  # S12 소유 — import 만
    db = SessionLocal()
    try:
        cond = db.query(UserCondition).filter(
            UserCondition.id == cond_id,
            UserCondition.user_id == strategy.user_id,   # 소유권 — 남의 조건식 참조 금지
        ).first()
        rules = list(cond.rules or []) if cond else None
        cond_name = cond.name if cond else None
    finally:
        db.close()
    if not rules:
        logger.warning(
            "[ScheduledStrategy #%s] finq_condition: 조건식 #%s %s → 진입 보류(§178 정직)",
            strategy.id, cond_id,
            "삭제됨/소유권 불일치" if rules is None else "규칙 비어 있음")
        return False

    candles = await _s9_symbol_candles(
        strategy.asset_class, strategy.symbol, strategy.symbol_name or "")
    if not candles:
        logger.warning(
            "[ScheduledStrategy #%s] finq_condition '%s': 캔들 조회 불가(%s) → 진입 보류(§178)",
            strategy.id, cond_name, strategy.symbol)
        return False

    from app.ai import condition_engine  # 평가기 재사용 — 수정 금지
    try:
        result = condition_engine.evaluate_symbol(
            rules, candles.get("closes") or [], candles.get("volumes") or [])
    except Exception as e:  # noqa: BLE001
        logger.warning(
            "[ScheduledStrategy #%s] finq_condition '%s' 평가 실패: %s → 진입 보류",
            strategy.id, cond_name, e)
        return False
    if result is None:
        # 데이터<21봉 또는 지표 계산 불가 — condition_engine 과 동일하게 정직 보류
        logger.info(
            "[ScheduledStrategy #%s] finq_condition '%s': 데이터 부족/지표 계산 불가 → 진입 보류",
            strategy.id, cond_name)
        return False
    if result["matched"]:
        logger.info(
            "[ScheduledStrategy #%s] finq_condition '%s' 충족 — 근거 %s",
            strategy.id, cond_name, result.get("evidence"))
        return True
    return False


def _kiwoom_condition_met(strategy: ScheduledStrategy) -> bool:
    """영웅문(키움) 조건검색 편입 여부 — entry_value = 조건식 seq.

    실연동(B-A) 전(클라이언트 미주입/미연결)이거나 해당 seq 실시간 감시 미등록이면
    '감시 불가' — 정직하게 로그 + 진입 보류(가짜 충족 금지 §178, 불명 단정 금지 규칙 6).
    """
    client = _kiwoom_condition_client
    if client is None or not bool(getattr(client, "connected", False)):
        logger.warning(
            "[ScheduledStrategy #%s] 키움 조건검색 감시 불가 — WS 미연결(앱키 미발급, "
            "블로커 B-A). 진입 보류(가짜 충족 금지 · §178)", strategy.id)
        return False
    try:
        seq = str(int(float(strategy.entry_value or 0)))
    except (TypeError, ValueError):
        logger.warning(
            "[ScheduledStrategy #%s] condition_search: entry_value(조건식 seq) 불가 → 진입 보류",
            strategy.id)
        return False
    hits = _kiwoom_condition_hits.get(seq)
    if hits is None:
        logger.warning(
            "[ScheduledStrategy #%s] 키움 조건 seq=%s 실시간 감시 미등록 — 판정 불가 → "
            "진입 보류(§178)", strategy.id, seq)
        return False
    return strategy.symbol in hits


def _check_exit_condition(strategy: ScheduledStrategy, current_price: float,
                          high_price: float) -> Optional[str]:
    """등록된 매도 조건이 충족되었는지 평가. 충족 시 이유 반환."""
    if strategy.entry_fill_price <= 0:
        return None
    entry = strategy.entry_fill_price
    change_pct = (current_price - entry) / entry * 100

    if change_pct >= (strategy.take_profit_pct or 999):
        return "take_profit"

    # 보유선(holdprc): 설정 시 손절 로직을 보유선으로 대체 — 보유선 위에서는 버티고(물타기 유도),
    # 보유선(-N%) 이하로 내려가면 하드 스탑. 미설정 시 기존 stop_loss 그대로.
    hold_line = getattr(strategy, "hold_line_pct", None)
    if hold_line and hold_line > 0:
        if change_pct <= -abs(hold_line):
            return "hold_line_stop"
    elif change_pct <= -abs(strategy.stop_loss_pct or 999):
        return "stop_loss"

    # 트레일링 스탑 (선택)
    if strategy.trailing_arm_pct and strategy.trailing_distance_pct and high_price > 0:
        gain_pct = (high_price - entry) / entry * 100
        if gain_pct >= strategy.trailing_arm_pct:
            trail_floor = high_price * (1 - strategy.trailing_distance_pct / 100)
            if current_price <= trail_floor:
                return "trailing_stop"
    return None


# ── 주문 실행 ────────────────────────────────────────────────────────────────

def _order_ok(res) -> bool:
    """주문 결과가 실제 성공인지 판정. 기본값은 반드시 False(성공을 가정하지 않음).

    - dict(CCXT): id 존재 = 접수 성공
    - OrderResult 등 객체: success 속성이 명시적으로 True
    """
    if res is None:
        return False
    if isinstance(res, dict):
        return bool(res.get("id") or res.get("order_no") or res.get("uuid"))
    return bool(getattr(res, "success", False))


def _fill_price(res, fallback: float) -> float:
    """체결가 추출. 브로커가 실제 체결가를 주면 그것을, 없으면 fallback(현재가)."""
    try:
        if isinstance(res, dict):
            v = res.get("average") or res.get("price") or res.get("filled_price")
            return float(v) if v else float(fallback)
        v = getattr(res, "filled_price", None)
        return float(v) if v else float(fallback)
    except Exception:  # noqa: BLE001
        return float(fallback)


def _blend_exit_pct(*, prior_pct, prior_exit_qty, piece_pct: float, sell_qty: float):
    """조각 청산의 수익률을 «판 수량 가중평균» 으로 누적한다 — 없으면 None(§178).

    ★왜 평균인가★ 분할·계단 청산은 한 매매를 여러 번에 나눠 판다. 조각마다
    체결가가 다르므로 «마지막 조각의 율» 은 그 매매의 수익률이 아니다 —
    20주를 72,000 에, 20주를 76,000 에 판 회(진입 72,000)는 실제 5.71% 인데
    마지막 조각만 보면 8.57% 로 **과장**된다.
    진입가 하나에서 갈라져 나온 조각들이라 이 가중평균은
    `realized_pnl / (진입가 × 판 수량 합) × 100` 과 **같은 값**이다.

    `prior_exit_qty` 는 이 조각을 더하기 **전**의 `exit_fill_qty` 다.
      - `None`  = 이 칸이 생기기 전 행이거나 사이클 재무장 직후.
      - `0`     = 이 사이클의 첫 조각 → 지난 사이클 율 위에 «더하지» 않고 덮어쓴다.
      - `> 0`   = 앞 조각들의 판 수량 → 그 수량으로 가중해 섞는다.

    못 재면 `None` 을 돌려준다(호출부가 종전 값을 그대로 둔다) — 0.0 으로
    메우면 '본전'과 구별이 안 된다.
    """
    if sell_qty <= 0:
        return None
    base_qty = float(prior_exit_qty or 0)
    if base_qty <= 0:
        return piece_pct
    return (float(prior_pct or 0) * base_qty + piece_pct * float(sell_qty)) / (base_qty + float(sell_qty))


def _ack_echoes_request(filled_price, req_price, broker=None) -> bool:
    """★증권사가 「체결」 칸에 ‹우리가 보낸 가객› 을 그대로 다시 적어 보낸 회인가★(§178).

    ★고친 문제★ `_fill_confirmation` 은 `OrderResult.filled_qty`·`filled_price` 가
    둘 다 새워져 오면 「증권사가 체결을 확인해 줬다」(`confirmed=True` ·
    `source='broker'`)고 보았다. 그런데 이 제품의 국내주식 어댑터 여름은
    주문 접수 성공(`rt_cd == "0"`)에 ★체결 조회를 한 번도 하지 않고★
    `filled_qty=qty, filled_price=price` 를 ‹우리가 넘긴 인자로› 지어 넣어
    돌려주었다(`hantu_broker.py:508`·`:530` · 동드리가 `daishin`·`db`·
    `ebest`·`kiwoom`·`mirae`·`nh`·`samsung`·`toss` 다해서 여덛 자리).
    ⇒ ★접수만 된 지정가·시장가 주문이 고객 화면에 「증권사 확정 체결가」 로
    서 버렸다★ — 그 수는 주문을 낼 때 엔진이 본 현재가일 뿐이다.

    ★여름인가를 정확하게 가릴 수 있다★ 이 엔진은 네 자리 다(`_place_buy` ·
    전량 직산 · 자동보유선 계단 · 분할매도) ★동일한 `current_price` 를
    브로커 주문가와 `_fill_confirmation(..., fallback)` 에 같이 넘긴다★ —
    그러보니 `filled_price == fallback` 은 ‹우리가 보낸 가객의 에코› 라는 뜻이다.
    이 저장소의 어댑터 여덟은 ★주문 전송 생답에서 체결가를 리는 것이 0개★ 라
    이 여름은 ★항상 지어낸 것★ 이다(뒤로 진짜 체결가를 리는 어댑터가
    생기면 하필 그 가객에 체결된 회만 보수적으로 무름가 되고,
    그 회는 S3 재폴링·대사가 같은 값으로 곧 올린다 — 돌이킬 수 없는 거짓보다
    돌이킬 수 있는 「모른다」 가 싫다).

    ★모의는 제외한다★ `PaperAccount` 는 지정가가 안 닿으면 `filled_qty=0` 을
    정직하게 돌려주는 ★원장 그 자신★ 이다 — 그가 「체결됐다」 고 하면 진짜로
    그 가객에 체결된 것이다(여기에 가리면 모의 고객만 없는 「확인 중」 을 봉는다).

    ★돈 쓰는 수는 0글자 움지지 않는다★ 에코인 회의 체결가는 `fallback` 과
    같은 값이라 `_fill_price` 가 돌려주는 수와 동일하다 — `entry_fill_price`·
    `exit_fill_price`·`realized_pnl`·`realized_pnl_pct` 는 그대로고, 바띀는 것은
    ⟪확정인가⟫ 두 칸(`*_fill_confirmed`·`*_fill_source`)일 뿐이다.
    """
    if getattr(broker, "is_mock", False):
        return False
    try:
        rp = float(req_price)
        fp = float(filled_price)
    except (TypeError, ValueError):
        return False
    if rp <= 0:
        return False
    return abs(fp - rp) <= abs(rp) * 1e-9


def _fill_confirmation(res, fallback: float, broker=None) -> tuple:
    """(체결가, 체결확정여부, 출처) — 접수(ack)를 체결로 단정하지 않는다(§178).

    ★고친 문제★ 예전에는 `_fill_price` 하나만 썼다. 그 함수는 브로커가 체결가를
    안 주면 **현재가를 그대로 체결가로** 돌려준다(fallback). 호출부는 그 값을
    `entry_fill_price` 에 넣고 status 를 'entered' 로 바꿨다 —
    **미체결 지정가인데 "현재가에 체결됨"으로 고객 화면에 뜬 것이다.**
    청산 쪽은 그 가정 가격으로 `realized_pnl` 까지 계산했다.

    판정 기준은 '수량과 가격이 둘 다 실제로 왔는가' 하나다:
      - CCXT dict: `filled`(체결수량) > 0 이고 `average`(평균체결가) 가 있어야 확정.
        ※ `price` 는 미체결이어도 지정가가 그대로 담기므로 근거로 쓰면 안 된다.
      - OrderResult: `filled_qty` > 0 이고 `filled_price` > 0.
      - 그 외(접수 응답만 온 경우)는 confirmed=False + 'assumed_ack'.
        가격은 종전대로 fallback 을 쓰되, **확정이 아니라는 사실을 같이 넘긴다.**

    확정 못 해도 실패가 아니다 — 미체결 지정가는 정상이고, S3 재폴링·재기동
    대사가 나중에 진짜 체결가로 되쓴다(`_sync_strategy_fill`).
    """
    price = _fill_price(res, fallback)
    src_ok = "paper" if getattr(broker, "is_mock", False) else "broker"
    try:
        if isinstance(res, dict):
            fq = res.get("filled", res.get("filled_qty", res.get("executedQty")))
            px = res.get("average") or res.get("filled_price")
            if fq is not None and float(fq) > 0 and px and float(px) > 0:
                return float(px), True, src_ok
            return price, False, "assumed_ack"
        fq = getattr(res, "filled_qty", 0) or 0
        px = getattr(res, "filled_price", 0) or 0
        if float(fq) > 0 and float(px) > 0:
            # ★우리가 보낸 가객을 그대로 되돌려받은 회는 「체결 근거」가 아니다(§178)★
            if _ack_echoes_request(px, fallback, broker):
                return price, False, "assumed_ack"
            return float(px), True, src_ok
    except (TypeError, ValueError):
        # 숫자로 못 바꾸는 응답 = 체결 근거가 없다는 뜻. 실패를 삼키는 게 아니라
        # **보수적인 쪽(미확정)으로 확정**하는 것이므로 명시적으로 반환한다.
        # (bare pass 로 두면 '실패를 조용히 넘기는 코드' 와 구분되지 않는다.)
        return price, False, "assumed_ack"
    return price, False, "assumed_ack"


def _split_sell_tranche_no(boundary: str) -> Optional[int]:
    """`split_sell_{n}`(+사이클 suffix `_c{cycle}`) 에서 조각 회차 n 을 뽑는다.

    분할매도가 아니면 None. boundary 명명은 `_cycle_boundary` 가 고정한다 —
    `split_sell_3` / `split_sell_3_c2` 둘 다 3 이다.
    """
    mo = re.match(r"^split_sell_(\d+)", str(boundary or ""))
    return int(mo.group(1)) if mo else None


def _split_buy_tranche_no(boundary: str) -> Optional[int]:
    """`split_buy_{n}`(+사이클 suffix `_c{cycle}`) 에서 조각 회차 n 을 뽑는다.

    분할매수가 아니면 None. `_split_sell_tranche_no` 와 ★같은 꼴★ 이다 — boundary
    명명은 `_cycle_boundary` 가 고정한다(`split_buy_2` / `split_buy_2_c3` 둘 다 2).
    """
    mo = re.match(r"^split_buy_(\d+)", str(boundary or ""))
    return int(mo.group(1)) if mo else None


def _sync_strategy_fill(execution_id: int, *, fill_price: float, fill_qty: float,
                        source: str) -> None:
    """체결 확정을 ★전략 행에도 되쓴다★ — 고객이 보는 값을 진짜로 만든다(§178).

    ★고친 문제★ `_poll_fill_confirm`(S3 재폴링)과 `_mark_reconciled`(재기동 대사)는
    OrderExecution 만 갱신하고 ScheduledStrategy 에는 **한 번도 되쓰지 않았다.**
    그래서 나중에 진짜 체결가가 확인돼도 전략 행에는 접수 시점의 가정 가격이
    **영구히** 남았고, 청산 손익도 그 가정 위에서 계산된 채 고정됐다.

    boundary 로 진입/청산을 구분해 해당 필드만 갱신한다. DCA/분할매수 등 그 외
    boundary 는 진입 평단이 별도 로직으로 관리되므로 건드리지 않는다(오염 방지).
    청산이 확정되면 확정 체결가로 realized_pnl 을 다시 계산한다.

    ★분할매도(`split_sell_{n}`)는 ⟪덮지 않고 그 조각만⟫ 고친다★ 전량 청산은 한 번에
    끝나므로 `realized_pnl` 을 다시 계산해도 되지만, 분할의 그 칸은 조각마다 더한
    ⟪합⟫ 이다 — 덮으면 앞 조각들이 번 돈이 사라진다. 그래서 마지막 조각이 미확정으로
    끝난 회에만, 행에 적힌 가정가가 그 조각의 `req_price` 와 같음을 ★재고 나서★
    차액만큼 더한다(아래 갈래의 주석에 까닭을 적었다).

    fill_price<=0 은 '체결 사실은 확인됐지만 ★가격은 모른다★'는 뜻이다(잔고 교차확인
    같은 보조 신호). 이때 가격은 손대지 않고 출처만 남기며 confirmed 는 올리지
    않는다 — 모르는 가격을 확정으로 표기하는 것이야말로 지어내는 것이다(§178).
    """
    if not execution_id:
        return
    price_known = fill_price > 0
    db = SessionLocal()
    try:
        row = db.query(OrderExecution).filter(OrderExecution.id == execution_id).first()
        if row is None or not row.strategy_id:
            return
        boundary = str(row.boundary or "")
        s = db.query(ScheduledStrategy).filter(
            ScheduledStrategy.id == row.strategy_id).first()
        if s is None:
            return
        # ★boundary 는 'entry' / 'exit_<사유>' 형태다★ — 정확일치로 비교하면 청산이
        #   영영 반영되지 않는다(`_warn_if_contradicts` 도 startswith 를 쓴다).
        if boundary.startswith("entry") and str(row.action).upper() == "BUY":
            if fill_qty > 0:
                s.entry_fill_qty = float(fill_qty)
            s.entry_fill_source = source
            if price_known:
                s.entry_fill_price = float(fill_price)
                s.entry_fill_confirmed = True
                # 물타기 기준가도 확정가로 맞춘다 — 가정가 기준이면 다음 차수가 어긋난다.
                s.dca_last_fill_price = float(fill_price)
        elif boundary.startswith("exit") and str(row.action).upper() == "SELL":
            s.exit_fill_source = source
            if price_known:
                s.exit_fill_price = float(fill_price)
                s.exit_fill_confirmed = True
                entry_px = float(s.entry_fill_price or 0)
                qty = float(fill_qty or s.entry_fill_qty or 0)
                if entry_px > 0 and qty > 0:
                    s.realized_pnl = (float(fill_price) - entry_px) * qty
                    s.realized_pnl_pct = (float(fill_price) - entry_px) / entry_px * 100
        elif _split_sell_tranche_no(boundary) and str(row.action).upper() == "SELL":
            # ★분할매도 조각은 여태 ⟪이 함수에 닿는 길이 0개⟫ 였다★ 조각의 boundary 는
            #   `split_sell_{n}`(+사이클 suffix) 이라 위 `startswith("exit")` 에
            #   ★한 번도 안 걸린다★ — 형제 조각(`0b632c83f`)이 분할 갈래에
            #   `exit_fill_confirmed` 를 세우면서 「`_sync_strategy_fill` 도 이 갈래를
            #   못 고친다」 고 그 자리에 적어 둔 바로 그 막힌 길이다.
            #   그 뒤 ⟪에코면 미확정⟫(`60efde9ca`)이 서자 ★분할매도로 끝난 전략이
            #   미확정으로 남는 회가 실제로 생겼다★ — 재폴링이 진짜 체결가를 들고
            #   와도 전략 행은 안 바뀌니 PC·폰·웹 세 화면이 ⟪영영⟫ 「청산 체결
            #   확인 중」 을 적는다.
            tranche = _split_sell_tranche_no(boundary)
            # ★다 끝난 청산의 ⟪마지막 조각⟫ 에만 적는다★ 그 두 칸(`exit_fill_price`·
            #   `exit_fill_confirmed`)을 쓰는 자리가 분할 갈래에서는 마지막 조각
            #   하나뿐이다(`engine:4020`) — 중간 조각으로 채우면 아직 파는 중인
            #   전략에 청산가가 서고, 앞 조각으로 채우면 마지막 조각의 수를 덮는다.
            if s.status != "exited" or tranche != int(s.split_sell_done or 0):
                return
            # ★이미 확정인 회는 한 글자도 안 고친다★ 주문 시점에 증권사가 체결
            #   (수량·가격)을 돌려준 회다 — 그 값은 이 재폴링 값과 같은 출처이고,
            #   되쓸 근거가 0개다.
            if s.exit_fill_confirmed:
                return
            s.exit_fill_source = source
            if price_known:
                # ★⟪행에 적힌 수⟫ 가 정말 이 조각의 가정가인가를 ★재고 나서★ 고친다(§178)★
                #   미확정 회의 `fill_px` 는 `_fill_confirmation` 의 fallback 이고 그것은
                #   예약 행의 `req_price`(주문 때의 현재가) 와 ★같은 수★ 다. 두 수가
                #   어긋나는 회는 ⟪무엇을 얼마로 적었는지 모른다⟫ 는 뜻이므로 돈은
                #   손대지 않고 출처만 남긴다 — 모르는 값을 고치는 것이 지어내는 것이다.
                assumed = float(row.req_price or 0)
                if assumed > 0 and abs(float(s.exit_fill_price or 0) - assumed) <= 1e-9:
                    s.exit_fill_price = float(fill_price)
                    s.exit_fill_confirmed = True
                    # ★덮어쓰지 않고 ⟪이 조각만⟫ 고친다★ 분할의 `realized_pnl` 은
                    #   조각마다 ⟪더한 합⟫ 이다(`engine:4005`) — 위 전량청산 갈래처럼
                    #   `(체결가−진입가)×수량` 으로 덮으면 앞 조각들이 번 돈이 사라진다.
                    entry_px = float(s.entry_fill_price or 0)
                    qty = float(fill_qty or 0)
                    total = float(s.exit_fill_qty or 0)
                    diff = float(fill_price) - assumed
                    if entry_px > 0 and qty > 0:
                        s.realized_pnl = float(s.realized_pnl or 0) + diff * qty
                        # ★율도 조각 갈래와 ⟪같은 규약⟫ 이다★ 수량 가중평균이라
                        #   (`_blend_exit_pct`) 이 조각의 몫만 그 무게로 움직인다.
                        if total > 0:
                            s.realized_pnl_pct = float(s.realized_pnl_pct or 0) + (
                                diff / entry_px * 100) * qty / total
        elif _split_buy_tranche_no(boundary) and str(row.action).upper() == "BUY":
            # ★분할매수 조각도 이 함수에 ⟪닿는 길이 0개⟫ 였다★ 조각의 boundary 는
            #   `split_buy_{n}`(+사이클 suffix) 이라 위 `startswith("entry")` 에
            #   ★한 번도 안 걸린다★ — 형제 조각(`686250303`)이 분할매수 갈래에
            #   `_fill_confirmation` 을 세우면서 「국내주식 어댑터 아홉은 접수 응답에
            #   ⟪우리가 보낸 주문가⟫ 를 되돌려 주므로(`_ack_echoes_request`) 그 조각은
            #   거의 늘 `assumed_ack` 으로 끝나고, 재폴링·대사가 진짜 체결가를 들고
            #   와도 `_sync_strategy_fill` 이 못 고친다」 고 그 자리에 적어 둔 바로
            #   그 막힌 길이다. ★그 수는 표시용이 아니다★ — `_check_exit_condition`
            #   이 익절·손절·보유선을 `entry_fill_price` 로 재므로(`:800`~`:812`)
            #   가정가가 굳으면 ⟪고객의 익절선이 영영 어긋난 자리에 선다⟫.
            tranche = _split_buy_tranche_no(boundary)
            # ★진입이 ⟪다 끝난⟫ 행의 ⟪마지막 조각⟫ 에만 손댄다★ 아직 사는 중
            #   (`entering`)인 행은 다음 조각이 평단을 또 움직이고, 마지막이 아닌
            #   조각의 뒤늦은 확정은 ⟪그 조각이 평단에 아직 그 가정가로 들어 있는가⟫
            #   를 잴 근거가 0개다(원장에 조각별 확정 여부를 적는 칸이 없다 — 분할매도
            #   갈래와 같은 사람 몫이다).
            if s.status != "entered" or tranche != int(s.split_buy_done or 0):
                return
            # ★이미 확정인 회는 한 글자도 안 고친다★ 주문 시점에 증권사가 체결
            #   (수량·가격)을 돌려준 회다 — 되쓸 근거가 0개다.
            if s.entry_fill_confirmed:
                return
            # ★조각이 ⟪하나뿐⟫ 인 회는 ⟪체결 사실⟫ 만이라도 올린다★ 그 회의 진입은
            #   주문 한 장이므로 ⟪그 장이 체결됐다⟫ = ⟪포지션이 살아 있다⟫ 다 — 화면
            #   한 벌이 그 갈림을 `entry_fill_source` 로 읽어 「✓ 체결 … (체결가 확인
            #   중)」 으로 적는다(`entryFillPriceOnlyPending` — `broker`·`balance`·
            #   `reconcile` 셋). ★앞 조각이 있는 회는 적지 않는다★ 앞 조각이 아직
            #   미체결 지정가일 수 있어 ⟪다 샀다⟫ 로 읽히면 안 된다(그 갈림을 잴 칸이
            #   원장에 0개다 — 위 ⟪사람 몫⟫ 과 같은 자리).
            if tranche == 1:
                s.entry_fill_source = source
            if price_known:
                # ★⟪행에 적힌 수⟫ 가 정말 이 조각의 가정가인가를 ★재고 나서★ 고친다(§178)★
                #   `_split_buy_tranche` 는 조각마다 `dca_last_fill_price = fill_px` 를
                #   적고 미확정 회의 그 수는 예약 행의 `req_price`(주문 때의 현재가)와
                #   ★같은 수★ 다. 두 수가 어긋나는 회는 ⟪무엇을 얼마로 적었는지 모른다⟫
                #   는 뜻이거나(물타기가 뒤에 그 칸을 덮은 회) ⟪이미 고친 회⟫ 다 —
                #   어느 쪽이든 돈은 손대지 않는다.
                assumed = float(row.req_price or 0)
                last = float(s.dca_last_fill_price or 0)
                qty = float(fill_qty or row.qty or 0)
                total = float(s.entry_fill_qty or 0)
                avg = float(s.entry_fill_price or 0)
                if (assumed > 0 and abs(last - assumed) <= 1e-9
                        and qty > 0 and total >= qty and avg > 0):
                    # ★덮어쓰지 않고 ⟪이 조각의 무게만큼⟫ 만 움직인다★ 평단은 조각들의
                    #   ⟪가중평균⟫ 이다(`_weighted_avg`) — 위 전량진입 갈래처럼
                    #   `entry_fill_price = fill_price` 로 덮으면 앞 조각들이 산 가격이
                    #   사라진다. 분할매도의 `realized_pnl` 과 ★같은 규약★ 이다.
                    s.entry_fill_price = avg + (float(fill_price) - assumed) * qty / total
                    # ★`dca_last_fill_price` 는 평단과 규약이 다르다★ ⟪마지막 조각의
                    #   체결가⟫ 이고 다음 물타기 차수의 기준이다 ⇒ 마지막 조각이 확정된
                    #   이 회에 그대로 선다(위 ⟪재고 나서⟫ 의 자가 되기도 한다 — 고친
                    #   뒤에는 `assumed` 와 어긋나 ★두 번 고쳐지지 않는다★).
                    s.dca_last_fill_price = float(fill_price)
                    # ★조각이 ⟪하나뿐⟫ 인 회만 확정으로 적는다★ 그 회의 평단은 이
                    #   조각의 수 하나이므로 ⟪가정가가 섞이지 않았다⟫ 가 증명된다
                    #   (`avg == assumed`). 앞 조각이 있는 회는 그 조각들이 확정이었는지
                    #   잴 칸이 0개라 ★확정이라 적지 않는다★ — 없는 근거로 「체결」 을
                    #   단정하는 것이 지어내는 것이다(§178). 그 회의 카드는 종전대로
                    #   「@ 약 … (체결 확인 중)」 이고 ⟪수만 진짜 체결가로 고쳐진다⟫.
                    if tranche == 1 and abs(avg - assumed) <= 1e-9:
                        s.entry_fill_confirmed = True
                # ★`entry_fill_qty` 는 손대지 않는다★ 그 칸은 조각들의 ⟪합⟫ 이다
                #   (`prev_qty + qty`) — 위 전량진입 갈래처럼 이 조각 수량으로 덮으면
                #   앞 조각들이 산 수량이 사라진다.
        else:
            return
        db.commit()
        logger.info(
            "[FillSync] 전략 #%s %s 체결 확정 반영 — price=%s qty=%s source=%s",
            row.strategy_id, boundary, fill_price, fill_qty, source,
        )
    except Exception as exc:  # noqa: BLE001
        logger.warning("[FillSync] exec=%s 전략 행 반영 실패(무시): %s", execution_id, exc)
    finally:
        db.close()


# ── 멱등 실행예약 (S2, 2026-07) ──────────────────────────────────────────────
# 역할 분리: OrderExecution = '주문 단위' 진실원장(submitting→acked→filled/rejected/failed)
#          / ScheduledStrategy = '전략 단위' 상태(pending_entry/entered/exited …).
# 모든 실주문 지점은 ① reserve → ② 브로커 호출 → ③ 상태 확정 순서를 따른다.
# ★ OrderResult.success 는 브로커 '접수(ack)' 응답일 뿐 체결(fill)이 아니다(§178) —
#   fill 확정(fill_qty/fill_price)은 S3 재폴링·대사(reconciliation)가 기록한다.
# 모의(is_mock) 브로커도 예약 계층을 통과한다(멱등은 모의에서도 검증 가치가 있음).

# reserve 가 이 상태의 기존 행을 돌려주면 '주문 스킵 + 경고 로그'(멱등의 핵심):
#  - submitting: 직전 시도가 접수 여부 불명(disconnect 등) — S3 대사 확정 전 재주문 금지
#  - acked / filled: 이미 접수/체결 — 재주문 = 이중주문
# rejected / failed 는 '접수되지 않았음이 확정'된 상태이므로 정당한 재시도를 허용한다.
_SKIP_ORDER_STATUSES = ("submitting", "acked", "filled")


def _kst_trading_day() -> str:
    """KST 거래일(YYYY-MM-DD) — 멱등키 재료. 날짜가 바뀌면 정당한 재실행으로 구분."""
    return datetime.now(timezone.utc).astimezone(_KST).strftime("%Y-%m-%d")


def _cycle_boundary(strategy: ScheduledStrategy, base: str) -> str:
    """실행경계 문자열 — 반복매매(recursive) 재무장 사이클마다 고유하게.

    같은 거래일 안의 재무장 후 재진입(사이클 N)은 '정당한 재실행'이므로 boundary 에
    사이클 회차를 붙여 구분한다 — 멱등이 정당한 재실행을 막으면 안 된다.
    (boundary 명명 고정: entry / dca_t{n} / half_sell / split_buy_{n} / split_sell_{n}
     / exit_{reason} + 사이클 suffix `_c{cycle}`)
    """
    c = int(getattr(strategy, "cycle_count", 0) or 0)
    return f"{base}_c{c}" if c > 0 else base


def _reserve_or_skip(strategy: ScheduledStrategy, action: str, boundary: str,
                     qty: float, req_price: float) -> Optional[int]:
    """브로커 호출 '전에' 실행예약 행 확보. 반환: OrderExecution.id — None 이면 ★주문 스킵★.

    기존 행이 rejected/failed 면 정당한 재시도로 보고 같은 행을 submitting 으로 재무장.
    """
    trading_day = _kst_trading_day()
    key = execution_idempotency_key(strategy.id, action, boundary, trading_day, qty)
    db = SessionLocal()
    try:
        # S3-(A) ★qty-키 우회 차단★ (2026-07-09 어드버서리얼 검증자 지적):
        # percent_balance/krw 사이징은 가격 변동으로 다음 폴링에 qty 가 달라져
        # '새 멱등키'가 생성된다 — AMBIGUOUS_DISCONNECT(submitting)나 acked 행이
        # 남아 있어도 키가 달라 reserve 를 통과, 이중주문이 나갈 수 있다.
        # 같은 (strategy, action, boundary, trading_day) 의 미확정 행은 qty 와
        # 무관하게 선차단한다. rejected/failed(접수 안 됨 확정)는 차단하지 않아
        # 정당한 재시도(아래 재무장 경로)는 그대로 살아 있다.
        blockers = find_unsettled_executions(
            db, strategy.id, action=action, boundary=boundary,
            trading_day=trading_day, statuses=_SKIP_ORDER_STATUSES,
        )
        if blockers:
            b = blockers[0]
            logger.warning(
                "[ScheduledStrategy #%s] ★중복 실행 차단(멱등·qty무관)★ boundary=%s day=%s "
                "기존행 id=%s status=%s qty=%s (이번 요청 qty=%s) → 브로커 주문 스킵, "
                "확정은 대사(S3)가 한다",
                strategy.id, boundary, trading_day, b.id, b.status, b.qty, qty,
            )
            return None

        res = reserve_execution(
            db, key,
            strategy_id=strategy.id, user_id=strategy.user_id,
            action=action, boundary=boundary, trading_day=trading_day,
            qty=float(qty), req_price=float(req_price),
        )
        if not res.is_new:
            prev = res.execution.status
            if prev in _SKIP_ORDER_STATUSES:
                logger.warning(
                    "[ScheduledStrategy #%s] ★중복 실행 차단(멱등)★ boundary=%s day=%s "
                    "기존상태=%s → 브로커 주문 스킵 (key=%s…)",
                    strategy.id, boundary, trading_day, prev, key[:12],
                )
                return None
            # rejected/failed → 재시도 재무장 (접수 안 된 것이 확정된 실패만 여기 온다)
            row = res.execution
            row.status = "submitting"
            row.qty = float(qty)
            row.req_price = float(req_price)
            row.error_message = (f"retry after {prev}: {row.error_message or ''}")[:2000]
            row.updated_at = datetime.now(timezone.utc)
            db.commit()
            logger.info(
                "[ScheduledStrategy #%s] 실행예약 재무장(재시도) boundary=%s 이전상태=%s",
                strategy.id, boundary, prev,
            )
        else:
            # ── S3-(B) ★삽입 직후 경합 재확인★ (2026-08-18) ─────────────────
            # 위 선차단(blockers)은 SELECT 이므로, 백엔드가 **여러 프로세스로**
            # 뜨면 두 프로세스가 동시에 '차단 대상 없음' 을 보고 지나갈 수 있다.
            # 그다음 reserve 는 서로 다른 qty → 서로 다른 멱등키를 만들므로
            # **유니크 제약이 잡아주지 못한다** → 실주문이 두 번 나간다.
            #
            # 창은 좁지만(수 ms) 실자금이 두 번 빠지는 사고라 타이밍 논증에
            # 기대지 않는다. 삽입 뒤 한 번 더 확인해서, 같은 실행경계에
            # **우리보다 먼저 만들어진 미확정 행**이 있으면 우리가 물러난다.
            # id 최소값이 이기는 결정론적 규칙이라 양쪽이 동시에 물러나
            # 아무 주문도 안 나가는 일이 없다(정확히 하나만 진행).
            rivals = [
                r for r in find_unsettled_executions(
                    db, strategy.id, action=action, boundary=boundary,
                    trading_day=trading_day, statuses=_SKIP_ORDER_STATUSES,
                )
                if r.id != res.execution.id
            ]
            if rivals and min(r.id for r in rivals) < res.execution.id:
                winner = min(r.id for r in rivals)
                # 우리 행은 브로커에 나간 적이 없다 — rejected 로 닫아 감사 흔적을
                # 남긴다(삭제하지 않는다). rejected 는 차단 상태가 아니므로
                # 정당한 재시도 경로는 그대로 살아 있다.
                row = res.execution
                row.status = "rejected"
                row.error_message = (
                    f"DUPLICATE_RACE: 동시 실행 경합에서 물러남 "
                    f"(승자 execution_id={winner}) — 브로커 미전송"
                )[:2000]
                row.updated_at = datetime.now(timezone.utc)
                db.commit()
                logger.warning(
                    "[ScheduledStrategy #%s] ★동시 실행 경합 감지★ boundary=%s day=%s "
                    "우리 행 id=%s → 승자 id=%s 에게 양보하고 주문 스킵 "
                    "(멀티프로세스 이중주문 방지)",
                    strategy.id, boundary, trading_day, res.execution.id, winner,
                )
                return None
        return res.execution.id
    finally:
        db.close()


def _is_ambiguous_network_error(exc: BaseException) -> bool:
    """예외가 «요청이 증권사에 닿았을 수 있는» 네트워크 예외인가 — `order_ambiguity` 한 벌."""
    from app.services.order_ambiguity import is_ambiguous_network_error
    return is_ambiguous_network_error(exc)


def _is_disconnect_result(res) -> bool:
    """브로커 응답이 '접수 여부 불명'(disconnect)인지 — S5 hantu_broker 가 msg_cd=DISCONNECTED 로 표식.

    ★ disconnect 는 rejected/failed 로 단정하지 말 것 — 브로커가 주문을 이미 접수했을 수
    있다(결과 불명). S2 는 ambiguous(submitting 유지+메모)로 기록하고 확정은 S3 대사가 한다. ★
    """
    if res is None:
        return False
    if isinstance(res, dict):
        return str(res.get("msg_cd", "")).strip().upper() == "DISCONNECTED"
    msg = str(getattr(res, "message", "") or "")
    return ("DISCONNECTED" in msg.upper()
            or "server disconnected" in msg.lower()
            or "접수 여부 불명" in msg)


def _extract_order_no(res) -> Optional[str]:
    """브로커 응답에서 주문번호 추출 (OrderResult.order_no / CryptoOrderResult.order_id / dict.id)."""
    if res is None:
        return None
    if isinstance(res, dict):
        v = res.get("order_no") or res.get("id") or res.get("uuid")
    else:
        v = (getattr(res, "order_no", None) or getattr(res, "order_id", None)
             or getattr(res, "id", None))
    return str(v) if v else None


def _result_message(res) -> str:
    """브로커 거절 원문 메시지 추출 — rejected 기록용(§178: 원문 그대로, 가공 금지)."""
    if res is None:
        return "브로커 응답 없음(미지원 자산군/None)"
    if isinstance(res, dict):
        return str(res.get("msg1") or res.get("message") or res)[:2000]
    return str(getattr(res, "message", "") or res)[:2000]


# ── 이번 사이클의 «증권사가 뭐라고 하면서 거절했는지» ────────────────────────────
#
#  ★왜 필요한가 — 사유가 원장에만 있고 화면에는 없었다★ 진입 주문이 거절되면
#  `_finalize_execution` 이 브로커 원문(`msg1`)을 `OrderExecution.error_message` 와
#  `ScheduledStrategy.last_fail_reason` 에 **이미 적는다.** 그런데 화면이 그 원문을
#  읽는 자리는 PC 카드의 📌 줄 하나뿐이고, 그 줄은 `isCircuit`(=서킷브레이커로
#  영구 정지) 일 때만 그려진다(`ScheduledStrategyPanel.tsx:1183`). 폰은 더 좁아서
#  `pausedView.cause === 'circuit_breaker'` 일 때만이다(`scheduled.tsx:1197`).
#
#  즉 **전략이 멈추기 전까지** — 1·2번째 거절, 그리고 장 미개장 갈래처럼 카운터를
#  아예 안 올려 영영 멈추지 않는 거절 — 고객이 보는 것은 30초마다 갱신되는
#  🔍 "진입 조건은 충족했으나 주문이 체결되지 않았습니다." 한 줄뿐이다. 잔고가
#  모자란 것인지, 지금이 그 증권사가 안 받는 시간대인지, 종목이 거래정지인지가
#  **한 글자도** 없다. 이 문구가 계좌·연결 고장으로 오해된다는 것은 이 파일의
#  `_kr_stock_closed`·`_kr_offhours_note`·`_us_stock_closed` docstring 이 ㉠ 으로
#  세 번 적어 둔 그 자리다 — 게이트를 단 세 갈래는 고쳤지만, **게이트를 통과해
#  실제로 증권사까지 갔다가 거절당한** 갈래는 그대로 남아 있었다.
#
#  ★가공하지 않는다(§178)★ 원문을 그대로 붙인다. 우리가 뜻을 풀어 쓰면 틀릴 때
#  고객이 증권사에 물어볼 근거까지 사라진다. 없는 사유를 지어내지도 않는다 —
#  빈 문자열이면 한 글자도 안 붙이고 예전 문장 그대로 둔다.


def _set_order_fail_note(strategy, *, res=None, error: Optional[BaseException] = None) -> None:
    """이번 주문이 거절된 사유를 **이 사이클 동안만** 전략 객체에 들려 둔다.

    컬럼이 아니라 인스턴스 속성이다 — DB 에 안 들어가고, 다음 사이클에 새로
    읽어 온 객체에는 없다. 원장(`OrderExecution.error_message`)·
    `last_fail_reason` 은 `_finalize_execution` 이 이미 적으므로 **새 쓰기는
    0건**이고, 여기서 하는 일은 바로 뒤 `_record_check` 가 같은 말을 할 수 있게
    건네주는 것뿐이다.
    """
    try:
        msg = str(error) if error is not None else _result_message(res)
    except Exception:  # noqa: BLE001 — 사유를 못 만든다고 매매 흐름을 죽이지 않는다
        msg = ""
    # 카드는 한 줄이다. 브로커 원문의 줄바꿈·연속공백을 한 칸으로 눕힌다.
    flat = " ".join(str(msg or "").split())
    # ★파이썬 repr 을 고객에게 보여주지 않는다(§178)★ 브로커가 사유 없는
    #   OrderResult 를 돌려주면 `_result_message` 의 마지막 폴백이 객체 자체를
    #   문자열로 만든다 — `<OrderResult object at 0x000001...>`. 그것은 사유가
    #   아니라 우리 내부 사정이고, 붙이면 카드가 고장난 것처럼 보인다.
    #   (원장에는 그대로 남는다 — 여기서 거르는 것은 **화면에 붙일 말**뿐이다.)
    if "object at 0x" in flat:
        flat = ""
    setattr(strategy, "_order_fail_note", flat[:120])


def _order_fail_suffix(strategy) -> str:
    """`_record_check` 문장 뒤에 붙일 `" — {증권사 원문}"`. 사유가 없으면 빈 문자열."""
    note = (getattr(strategy, "_order_fail_note", "") or "").strip()
    return f" — {note}" if note else ""


# ── 매도가 안 됐을 때 그것을 고객에게 말하는 자리 ─────────────────
#
#  ★왜 필요한가 — 매도 실패는 화면에 «한 글자도» 안 남았다★ 진입 실패는 그래도
#  「진입 조건은 충족했으나 주문이 체결되지 않았습니다」 한 줄이라도 카드에 떴다.
#  그런데 `_execute_exit` 가 False 를 돌려주는 자리는 호출부 다섯 곳
#  (`close_time` · `auto_hold_floor` · `auto_hold_final` · `stop_loss` · TP/트레일링)
#  어느 하나도 `_record_check` 를 하지 않는다 — `if ok:` 만 있고 `else` 가 없다.
#  그래서 카드에는 **직전 점검의 예전 문장이 그대로 남아 있다.**
#
#  즉 고객은 익절가에 닿았거나 손절선을 뚫고 내려갔는데도 팔리지 않은 채,
#  돈이 들어간 포지션을 그대로 들고 있으면서 화면에서는 「조건 감시 중」 같은
#  직전 문장만 본다. **매도 실패는 진입 실패보다 급하다** — 이미 돈이 들어가
#  있는 포지션이 안 팔리는 것이고, 그것을 모르면 고객은 손으로 팔 기회도 놓친다.
#
#  ★지어내지 않는다(§178)★ 증권사 원문은 `_order_fail_suffix` 로 그대로 붙이고,
#  사유가 비면 한 글자도 더 적지 않는다. 매도 종류 이름도 모르는 것은 내부 이름
#  그대로 내보낸다 — 우리가 지어낸 한글이 틀리면 고객이 증권사에 물을 근거가 사라진다.
#
# ★2026-10-02 — 매매일지 「사유」 칸도 이 한 벌로 들어왔다(조각 ᵈʳᵛ-ᵗˡᵉˣᵗʳᵉᵃˢᵒⁿ)★
#  PC 매매일지 표의 「사유」 칸은 서버 `message` 를 그대로 그리는데
#  (`MyLogsPanel.tsx:553` 의 `columns` · `tradeLogView.tradeLogReason`), 청산 줄의
#  그 칸만 `reason=take_profit`·`AMBIGUOUS_DISCONNECT reason=stop_loss`·
#  `split_sell 1/3 reason=…` 를 올려 보냈다 — 카드·알림은 같은 청산을 이미
#  「익절」·「분할 매도 2/5회차(익절)」 라 부르는데도. 이제 일곱 자리 전부
#  `_exit_reason_label`(단일 청산) · `piece`(분할 매도) 를 쓴다.
#  ★감사 원장은 안 건드렸다★ `_audit_real_order` 의 `result=` 는 컴플라이언스
#  증빙이라 내부 토큰 그대로 남는다(`_audit_to_notification` 이 그 쪽을 번역한다).
#
# ★2026-10-02 — 같은 표의 ★매수 쪽·접수불명 줄★ 열 자리도 들어왔다(조각 ᵈʳᵛ-ᵗˡᵇᵘʸʳᵉᵃˢᵒⁿ)★
#  위 조각이 닫은 것은 **매도** 쪽이었다. 같은 「사유」 칸이 매수·접수불명 줄에서는
#  아직 내부 토큰이었다 — `AMBIGUOUS_DISCONNECT`(다섯 자리) · `dca_tier=2`(셋) ·
#  `split_buy 2/5`(셋) · `half_sell` · `auto_hold_level=2` · `cycle=3 재무장`.
#  ★새 어휘를 0글자 지었다★ 열 자리 전부 **이 파일이 이미 쓰던 낱말**이다 ::
#    「물타기 {n}차」(알림 제목) · 「분할매수 {n}/{m}번째 조각」(카드 🔍 줄) ·
#    「절반매도」(카드) · 「자동보유선 {n}단계 부분매도」(카드) ·
#    「반복매매 재무장(사이클 {n})」(바로 다음 줄의 로거) · 「진입」(게이트 이름표).
#  ★`result=` 는 또 한 글자도 안 바꿨다★ `routes/notifications.py:224` 가
#  `AMBIGUOUS_DISCONNECT` 접두로 「접수 불명」을 가르기 때문이다 —
#  `tests/test_trade_log_buy_reason_label.py` 가 그 둘을 각각 못질한다.

_EXIT_REASON_LABELS = {
    "take_profit": "익절",
    "stop_loss": "손절",
    "trailing_stop": "트레일링 손절",
    "hold_line_stop": "보유선 이탈",
    "close_time": "종가 청산",
    "auto_hold_floor": "자동보유선 플로어",
    "auto_hold_final": "자동보유선 마무리",
}


def _exit_reason_label(reason: str) -> str:
    """매도 사유의 한글 이름. 모르는 사유는 **내부 이름 그대로** 돌려준다(§178)."""
    r = (reason or "").strip()
    return _EXIT_REASON_LABELS.get(r, r) or "매도"


# ── 진입 조건의 말 ───────────────────────────────────────────────────────────
#
# ★고객이 읽는 두 자리가 내부 이름이었다(2026-09-27 · 소스로 셌다 · 추측 0건)★
#  바로 위 `_EXIT_REASON_LABELS`(`6e8014db2`) 가 매도 쪽에서 닫은 것과 **같은 부류**가
#  진입 쪽에 그대로 남아 있었다 — 「화면은 한국어 이름표를 쓰는데 서버가 적는 자리만
#  내부 이름」. 진입 조건 이름이 고객에게 가는 자리가 둘이다 ::
#   · **예약 매매 만료 알림**(폰 푸시·앱 알림함·텔레그램) —
#     `진입 조건(price_below=50000.0) 미충족 → 자동 취소`
#   · **전략 카드의 「진입 조건 대기 중」 줄**(`_record_check` — 화면이 그대로 그린다) —
#     `진입 조건 대기 중 — 현재가 50,000.00 / 조건 price_below=50000.0`
#  두 자리 다 같은 전략의 **같은 조건**을 가리키는데, 등록 화면과 전략 목록은 그것을
#  이미 한국어로 적는다(PC·폰 `lib/scheduledEntry.ts` 의 `scheduledEntryLabel` —
#  「진입 ≤ 50,000」·「MACD 골든크로스」…). 즉 고객은 한 전략의 진입 조건을 화면에서는
#  한국어로, 알림에서는 영어 내부 토큰으로 읽었다.
#
# ★새 어휘를 0줄 지었다★ 여덟 갈래의 말이 전부 `scheduledEntryLabel` 의 글자 그대로다.
#
# ★수는 엔진이 «실제로 쓰는» 값을 적는다(§178)★ `rsi_below` 의 임계값이 비면 엔진은
#  30 으로 재고(`_entry_met_async`), `ma_cross_up` 의 장기선은 5~120 밖이면 20 이다
#  (`_entry_met_async` 의 `int(ev) if 5 <= ev <= 120 else 20` — 같은 식을 쓴다).
#  화면은 입력값을 그대로 적지만, 이 자리는 「왜 아직 안 들어갔나」를 말하는 자리라
#  **재는 데 쓴 수**를 적는 것이 참이다.
#
# ★모르는 조건은 지어내지 않는다(§178)★ 표에 없으면 **종전 문자열 그대로**
#  `"{type}={value}"` 를 돌려준다 — 백엔드가 조건을 더 늘려도 우리가 지은 한글이
#  틀리는 일이 없다(`_exit_reason_label` 과 같은 잣대).
_ENTRY_CONDITION_LABELS = {
    "market": "즉시 진입",
    "macd_cross_up": "MACD 골든크로스",
    "bb_lower": "볼린저 하단 터치",
    "finq_condition": "조건검색식 충족",
}


def _entry_num_text(value) -> str:
    """진입 조건의 수 — 잘리지도, 0 으로 뭉개지지도 않게 적는다.

    ★`,.2f` 로 찍지 않는다★ 이 값은 가격일 수 있고, 0.00001234 짜리 코인의 진입가가
    「0.00」 이 되면 고객은 있지도 않은 값을 읽는다(PC·폰이 `scheduledPriceText` 로
    같은 자리를 고쳐 둔 그 까닭이다). 꼬리 0 은 떼므로 50000.0 은 「50,000」 이다.
    """
    try:
        v = float(value or 0)
    except (TypeError, ValueError):
        return str(value)
    text = f"{v:,.8f}".rstrip("0").rstrip(".")
    return text or "0"


def _entry_condition_label(entry_type, entry_value) -> str:
    """진입 조건의 한글 이름. 모르는 조건은 **종전 `type=value` 그대로**(§178)."""
    t = (entry_type or "").strip()
    static = _ENTRY_CONDITION_LABELS.get(t)
    if static:
        return static
    if t == "price_below":
        return f"진입 ≤ {_entry_num_text(entry_value)}"
    if t == "price_above":
        return f"진입 ≥ {_entry_num_text(entry_value)}"
    if t == "rsi_below":
        return f"RSI ≤ {_entry_num_text(entry_value or 30)}"
    if t == "ma_cross_up":
        try:
            ev = float(entry_value or 0)
        except (TypeError, ValueError):
            ev = 0.0
        long_p = int(ev) if 5 <= ev <= 120 else 20
        return f"MA5×{long_p:,} 골든크로스"
    return f"{entry_type}={entry_value}"


# ★전략 상태의 한글 이름 — 화면이 이미 쓰는 그 낱말이다(2026-09-27, 조각 ᵈʳᵛ-ˢᵗᵃᵗˡᵃᵇ)★
#  고객에게 상태를 말하는 자리(라우트의 400 사유문 등)가 여태 `status=expired` 라는
#  **영어 내부 이름**을 그대로 실어 보냈다. 같은 전략의 같은 상태를 PC·폰 화면은
#  이미 한글 배지로 적는다 — 두 벌이 갈리면 고객은 같은 것을 다른 것으로 읽는다.
#
# ★새 어휘를 지어 넣지 않았다(소스로 셌다 · 추측 0건)★ 화면의 세 표를 읽고 옮겼다 ::
#  · 폰 `src/lib/scheduledPausedView.ts:87` `STATUS_LABELS` (`scheduledStatusLabel` 한 벌)
#  · PC `components/trading/StrategyRunList.tsx:67` · `ScheduledStrategyPanel.tsx:109`
#  셋이 **완전히 같은 낱말**을 쓰는 것은 `paused`·`expired`·`cancelled` 셋이고,
#  나머지(`pending_entry`·`entered`·`exited`)는 표마다 꾸밈말이 다르다
#  (예: `entered` → 「보유중」/「진입(보유중)」/「진입 완료」). 그래서 **폰의 한 벌**을
#  따른다 — 셋 중 스스로 「한 벌」이라 적고 이름으로 불러 쓰는 표가 그것뿐이다.
#
# ★모르는 상태는 지어내지 않는다(§178)★ 표에 없으면 **저장값 그대로** 돌려준다
#  (`_entry_condition_label`·폰 `scheduledStatusLabel` 과 같은 잣대).
#
# ★`entering`·`exiting` 을 2026-09-27 에 채웠다(조각 ᵈʳᵛ-ˢᵖˡⁱᵗˡᵃᵇ)★ 이 표를 처음 적을
#  때 「화면 세 표가 아직 한 글자도 안 적었으니 우리가 지어 붙이면 또 갈린다」고
#  남겨 뒀다. 그 회차가 같이 **화면 네 표에 그 두 낱말을 넣었다** — 폰
#  `scheduledPausedView.STATUS_LABELS` · PC `ScheduledStrategyPanel` ·
#  `StrategyRunList` · `StrategyPanel`. 그러니 이제 갈리지 않는다(시험이 폰 파일을
#  직접 읽어 대조한다). 꾸밈말은 종전과 같이 **폰 표**를 따른다.
_STRATEGY_STATUS_LABELS = {
    "pending_entry": "감시중",
    "entered": "보유중",
    "entering": "분할매수중",
    "exiting": "분할매도중",
    "paused": "일시정지",
    "exited": "청산완료",
    "expired": "만료",
    "cancelled": "취소",
}


def _strategy_status_label(status) -> str:
    """전략 상태의 한글 이름. 모르는 상태는 **저장값 그대로**(§178)."""
    s = (status or "").strip() if isinstance(status, str) else str(status or "").strip()
    return _STRATEGY_STATUS_LABELS.get(s, s)


# ── S3-(B) exit 사유 변경 창구 차단 ──────────────────────────────────────────

# boundary 의 반복매매 사이클 suffix 파싱: 'exit_stop_loss_c2' → (base, 2), suffix 없음 → 0
_CYCLE_SUFFIX_RE = re.compile(r"^(?P<base>.+)_c(?P<cycle>\d+)$")


def _boundary_cycle(boundary: str) -> int:
    """boundary 문자열의 사이클 번호 (suffix `_c{n}` 없으면 0 = 첫 사이클)."""
    m = _CYCLE_SUFFIX_RE.match(boundary or "")
    return int(m.group("cycle")) if m else 0


def _unsettled_exit_boundary(strategy: ScheduledStrategy) -> Optional[str]:
    """S3-(B): 현재 사이클에 미확정(submitting/acked) SELL exit 행이 있으면 그 boundary.

    ★exit 사유 변경 창구 차단★ (2026-07-09 어드버서리얼 검증자 지적): exit_take_profit
    지정가가 acked(미체결) 상태에서 가격이 급락해 stop_loss 가 트리거되면 boundary 가
    exit_stop_loss 로 달라져 멱등키가 새로 생긴다 → 같은 포지션에 이중 매도.
    전략 단위로 미확정 SELL exit 가 있으면 '다른 reason 의 exit 도' 새로 내지 않는다
    (대사/체결확인 우선). 사이클 suffix 로 스코프를 현재 포지션에 한정 —
    이전 사이클의 영구 미확정(acked 지정가) 행이 다음 사이클 청산을 막으면 안 된다.
    """
    cycle = int(getattr(strategy, "cycle_count", 0) or 0)
    db = SessionLocal()
    try:
        rows = find_unsettled_executions(
            db, strategy.id, action="SELL", statuses=("submitting", "acked"),
        )
        # C-1: exit 뿐 아니라 부분매도(half_sell·auto_hold·split_sell)의 미확정 SELL 도
        #   같은 포지션 수량을 차감하므로, 확정 전 전량청산을 내면 초과매도가 된다.
        #   현재 사이클의 어떤 미확정 SELL 이든 있으면 새 청산을 보류(대사/체결확인 우선).
        for r in rows:
            b = r.boundary or ""
            if _boundary_cycle(b) != cycle:
                continue
            if (b.startswith("exit_") or b.startswith("half_sell")
                    or b.startswith("auto_hold_") or b.startswith("split_sell")):
                return b
        return None
    finally:
        db.close()


# ── S3 체결확인 재폴링 (acked → filled) ──────────────────────────────────────

async def _poll_fill_confirm(execution_id: int, broker, order_no: str,
                             attempts: Optional[int] = None,
                             interval: Optional[float] = None) -> bool:
    """acked 주문의 체결(fill)을 짧게 재폴링 — 3초 × 최대 5회 (모듈 상수).

    - 전량 체결 확인 → status='filled' + fill_qty/fill_price, True 반환.
    - 부분 체결 → fill_qty/fill_price 만 기록하고 acked 유지(정직), 계속 폴링.
    - 5회 미확인 → acked 유지 + 로그. ★미체결 지정가는 실패가 아니라 정상★(§178) —
      확정은 다음 재기동 대사(reconcile_unsettled_executions)가 이어받는다.
    """
    attempts = FILL_POLL_ATTEMPTS if attempts is None else attempts
    interval = FILL_POLL_INTERVAL_SEC if interval is None else interval
    for i in range(attempts):
        if interval > 0:
            await asyncio.sleep(interval)
        try:
            info = await _call(broker.get_order_fills, order_no)
        except Exception as exc:  # noqa: BLE001
            logger.warning("[FillPoll] exec=%s 체결 조회 실패(%s/%s): %s",
                           execution_id, i + 1, attempts, exc)
            continue
        if not isinstance(info, dict) or not info.get("found"):
            continue
        fq = float(info.get("filled_qty") or 0)
        oq = float(info.get("order_qty") or 0)
        fp = float(info.get("filled_price") or 0)
        if fq <= 0:
            continue  # 접수 확인만 되고 체결 0 — 미체결 대기(다음 시도)
        db = SessionLocal()
        try:
            row = db.query(OrderExecution).filter(OrderExecution.id == execution_id).first()
            if row is None:
                return False
            row.fill_qty = fq
            if fp > 0:
                row.fill_price = fp
            full = oq <= 0 or fq >= oq
            if full:
                row.status = "filled"
            row.updated_at = datetime.now(timezone.utc)
            db.commit()
        finally:
            db.close()
        if full:
            logger.info("[FillPoll] exec=%s 체결 확정(filled) qty=%s price=%s (시도 %s/%s)",
                        execution_id, fq, fp, i + 1, attempts)
            # ★전략 행에도 되쓴다★ — 예전엔 OrderExecution 만 갱신해서, 고객 화면의
            #   체결가는 접수 시점의 가정값에 영원히 머물렀다(§178).
            _sync_strategy_fill(execution_id, fill_price=fp, fill_qty=fq, source="broker")
            return True
        logger.info("[FillPoll] exec=%s 부분체결 %s/%s — acked 유지, 계속 확인",
                    execution_id, fq, oq)
    # ── 잔고 교차확인(보조 신호) — daily-ccld 가 stale 일 때 '초기 진입' 매수 체결을
    #    주식 보유수량으로 corroborate. 모의서버는 당일체결 조회(VTTC8001R)가 지연돼도
    #    잔고(주식평가)엔 즉시 반영된다(2026-07-09 S6 라이브 실측: 체결됐는데 조회만 stale).
    #    모호성 회피: BUY + boundary='entry'(진입 전 보유 ~0) 에만 적용 — DCA/매도/분할은
    #    기존 포지션과 뒤섞여 판단 불가하므로 제외. 확정 시 fill_source='balance'(추정) 명시(§178).
    if hasattr(broker, "get_holding_qty"):
        db = SessionLocal()
        try:
            row = db.query(OrderExecution).filter(OrderExecution.id == execution_id).first()
            if (row is not None and row.status == "acked"
                    and str(row.action).upper() == "BUY"
                    and str(row.boundary or "") == "entry"):
                strat = db.query(ScheduledStrategy).filter(
                    ScheduledStrategy.id == row.strategy_id).first()
                sym = getattr(strat, "symbol", None)
                need = float(row.qty or 0)
                if sym and need > 0:
                    held = await _call(broker.get_holding_qty, sym)
                    # held is None = 조회 실패/불완전(판단 불가) → 그대로 acked 유지.
                    if held is not None and float(held) >= need:
                        row.fill_qty = need
                        row.status = "filled"
                        row.fill_source = "balance"
                        row.updated_at = datetime.now(timezone.utc)
                        db.commit()
                        logger.info(
                            "[FillPoll] exec=%s 잔고 교차확인으로 체결 확정(balance-inferred): "
                            "%s 보유 %s주 ≥ 주문 %s주 — 당일체결 조회 지연 보완",
                            execution_id, sym, held, need,
                        )
                        # 수량만 확정 — ★체결가는 여전히 모른다★(fill_price=0 으로 명시).
                        _sync_strategy_fill(execution_id, fill_price=0.0,
                                            fill_qty=need, source="balance")
                        return True
        except Exception as exc:  # noqa: BLE001
            logger.warning("[FillPoll] exec=%s 잔고 교차확인 실패(무시, acked 유지): %s",
                           execution_id, exc)
        finally:
            db.close()

    logger.info(
        "[FillPoll] exec=%s %s회 폴링에도 체결 미확인 — acked 유지. "
        "미체결 지정가는 정상 상황(§178, 실패 아님) — 재기동 대사가 이어서 확정",
        execution_id, attempts,
    )
    return False


def _spawn_fill_poll(execution_id: Optional[int], broker, order_no: Optional[str]) -> None:
    """fill 재폴링 task 생성 — 엔진 30초 폴링 루프를 블로킹하지 않는다(asyncio.create_task).

    브로커가 get_order_fills 를 지원하지 않으면(모의/코인 등) 정직하게 생략 —
    가짜 filled 승격 금지(§178). 이벤트 루프 밖(동기 컨텍스트)이면 생략하고
    재기동 대사가 확정한다.
    """
    if not execution_id or not order_no or not hasattr(broker, "get_order_fills"):
        return
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        logger.debug("[FillPoll] 이벤트 루프 없음 — 재폴링 생략(재기동 대사가 확정)")
        return
    # ★참조를 붙든다★ 이벤트 루프는 태스크를 약한 참조로만 들고 있다 — 반환값을
    # 아무도 안 잡으면 GC 가 **재폴링 중인** 태스크를 가져갈 수 있고, 그러면 그 예약
    # 행은 「주문중」에서 안 움직인 채 재기동 때까지 남는다. 터져도 여태 아무 데도
    # 안 찍혔다(예외가 Task 에 갇힌다) — 이제 `[bg]` 로 사유가 남는다.
    _spawn_bg(
        _poll_fill_confirm(execution_id, broker, order_no),
        f"fill-poll:{execution_id}",
        loop=loop,
    )


# ── S4 Circuit Breaker (연속 최종실패 자동 정지 — 자동 재개 없음) ─────────────

async def _cb_notify_safe(title: str, body: str, user_id: Optional[int]) -> None:
    """CB 알림 발송 래퍼 — 발송 실패해도 예외를 밖으로 던지지 않는다.

    ★fail-safe★: paused 는 이미 커밋된 뒤이므로 알림이 죽어도 정지 상태는 유지된다.
    """
    try:
        await _notify(title, body, user_id=user_id, category=CATEGORY_SYSTEM)
    except Exception as exc:  # noqa: BLE001
        logger.error("[CircuitBreaker] 알림 발송 실패(전략은 paused 유지 — fail-safe): %s", exc)



#: 브로커가 "지금은 거래 시간이 아니다" 라고 거부할 때 흔히 담기는 문구들.
#  ★왜 필요한가★ 서킷브레이커는 **고장난 전략을 멈추라고** 있는 장치인데,
#  '장이 닫혀 있다' 는 고장이 아니라 시간이 지나면 저절로 풀리는 환경 조건이다.
#  한국 증시는 연 15일 안팎의 공휴일이 있고 엔진은 휴장일을 알지 못한다.
#  공휴일에 조건이 맞아 3번 주문하면 **고객 전략이 영구 정지(자동 재개 없음)** 되고,
#  고객이 알아채고 수동으로 재개하기 전까지 죽어 있는다. 실제로 그렇게 될 수 있었다.
_MARKET_CLOSED_HINTS = (
    "장 시작", "장시작", "장 개시", "장 종료", "장종료", "장이 열리",
    "정규장", "거래시간", "거래 시간", "매매시간", "매매 시간",
    "휴장", "영업일이 아", "장 마감", "장마감",
    "market closed", "market is closed", "outside trading", "trading hours",
)


def _is_market_closed_reason(reason: Optional[str]) -> bool:
    """거부 사유가 '지금 장이 아니다' 인지 — 전략 고장과 구분한다.

    맞으면 서킷브레이커 카운터를 올리지 않는다(기록은 남긴다).
    잔고부족·권한없음 같은 진짜 실패는 여기 걸리지 않아야 하므로 문구를
    좁게 잡는다. 애매하면 **실패로 세는 쪽**이 안전하다(과소차단 방지).
    """
    if not reason:
        return False
    low = str(reason).lower()
    return any(h.lower() in low for h in _MARKET_CLOSED_HINTS)


def _apply_circuit_breaker(
    strategy_id: Optional[int],
    final_status: Optional[str],
    fail_reason: Optional[str] = None,
) -> None:
    """S4: 주문 '최종 결과' 1건당 1회 호출되는 CB 카운터 반영.

      - acked/filled(성공)          → consecutive_failures = 0 리셋
      - rejected/failed(최종 실패)  → +1, CB_MAX(3) 도달 시 status='paused'
                                      + exit_reason='circuit_breaker' + 알림
      - 그 외(submitting=AMBIGUOUS) → no-op — ★불명은 실패로 세지 않는다★
                                      (대사가 filled/rejected 로 확정할 때 반영)

    ★이중 계산 금지★: _send_order 내부의 rate-limit/토큰 재시도는 브로커 어댑터가
    삼키고 최종 결과 1건만 돌려주므로, 이 함수는 브로커 호출 1회당 정확히 1회 불린다
    (_finalize_execution 경유). ★자동 재개 없음★ — 사용자 수동 재개(법적/안전).
    """
    if strategy_id is None or final_status is None:
        return
    if final_status in ("acked", "filled"):
        db = SessionLocal()
        try:
            s = db.query(ScheduledStrategy).filter(ScheduledStrategy.id == strategy_id).first()
            if s is not None and int(getattr(s, "consecutive_failures", 0) or 0) != 0:
                s.consecutive_failures = 0
                db.commit()
        except Exception as exc:  # noqa: BLE001
            logger.error("[CircuitBreaker] 리셋 실패 strategy=%s: %s", strategy_id, exc)
        finally:
            db.close()
        return
    if final_status not in ("rejected", "failed"):
        return  # submitting(AMBIGUOUS) 등 — 불명은 카운트 제외

    tripped = False
    title = body = None
    uid = None
    db = SessionLocal()
    try:
        s = db.query(ScheduledStrategy).filter(ScheduledStrategy.id == strategy_id).first()
        if s is None:
            return
        # ★환경 사유(장 미개장/휴장)는 실패로 세지 않는다★
        #   서킷브레이커는 고장난 전략을 멈추는 장치다. 공휴일에 3번 거부됐다고
        #   전략을 영구 정지(자동 재개 없음)시키면, 고객은 장이 열린 뒤에도
        #   자기 전략이 죽어 있는 것을 모른다. 기록은 남기되 카운터는 그대로 둔다.
        if _is_market_closed_reason(fail_reason):
            s.last_fail_reason = (str(fail_reason).strip() or "")[:300]
            # 사유와 **같은 자리에서** 시각도 남긴다. 사유만 갱신하고 시각을 두면
            # 화면이 옛 시각을 새 사유 옆에 적어 거짓말이 된다(§178).
            s.last_fail_at = datetime.now(timezone.utc)
            db.commit()
            logger.info(
                "[CircuitBreaker] 전략 #%s — 장 미개장/휴장 사유는 실패로 세지 않음 "
                "(연속실패 %s 유지): %s",
                strategy_id, s.consecutive_failures, s.last_fail_reason,
            )
            _record_check(strategy_id,
                          f"장이 열려 있지 않아 주문이 거부됐습니다 — {s.last_fail_reason}")
            return
        s.consecutive_failures = int(getattr(s, "consecutive_failures", 0) or 0) + 1
        # #22: 마지막 실패 사유(브로커 거부 메시지/예외)를 별도 필드에 항상 저장 →
        #      프로그램·알림에서 "왜 정지됐는지"를 정확히 보여준다(1회 실패도 기록).
        reason = (str(fail_reason).strip() if fail_reason else "") or "사유 미상(브로커 응답 없음)"
        reason_short = reason[:300]
        s.last_fail_reason = reason_short
        s.last_fail_at = datetime.now(timezone.utc)
        if s.consecutive_failures >= CB_MAX_CONSECUTIVE_FAILURES and s.status != "paused":
            prev_status = s.status
            s.status = "paused"
            s.exit_reason = "circuit_breaker"
            # [paused_from=X] 마커는 resume 엔드포인트가 복귀 status 를 정밀 판단하는 데 쓴다
            # (없으면 entry_fill_qty 기준 fallback — 대부분 맞지만 마커가 더 정확).
            s.note = ((s.note or "")
                      + f"\n[paused_from={prev_status}] [circuit_breaker] 주문 연속 "
                      f"{s.consecutive_failures}회 최종실패 → 자동 정지 "
                      f"({datetime.now(timezone.utc).isoformat()}) "
                      f"| 마지막 사유: {reason_short} "
                      "— 자동 재개 없음, 원인 확인 후 수동 재개 필요")
            tripped = True
            uid = s.user_id
            title = f"⛔ 서킷브레이커 발동 — {s.symbol_name or s.symbol}"
            body = (f"주문이 연속 {s.consecutive_failures}회 최종 실패하여 전략을 자동 정지(paused)했습니다.\n"
                    f"📌 마지막 실패 사유: {reason_short}\n"
                    f"자동 재개는 없습니다 — 위 사유를 확인·해결 후 수동으로 재개하세요.\n"
                    f"전략 #{s.id} · 인스턴스 #{s.instance_id}")
        # ★paused 커밋을 알림보다 먼저★ — 알림 발송이 실패해도 paused 유지(fail-safe)
        db.commit()
    except Exception as exc:  # noqa: BLE001
        logger.error("[CircuitBreaker] 카운터 반영 실패 strategy=%s: %s", strategy_id, exc)
        return
    finally:
        db.close()
    if tripped:
        logger.error(
            "[ScheduledStrategy #%s] ⛔ Circuit Breaker — 연속 최종실패 %s회 → paused "
            "(자동 재개 없음, 폴링 제외)", strategy_id, CB_MAX_CONSECUTIVE_FAILURES,
        )
        try:
            _cb_loop = asyncio.get_running_loop()
        except RuntimeError:
            _cb_loop = None
        if _cb_loop is None:
            logger.warning("[CircuitBreaker] 이벤트 루프 없음 — 알림 생략(전략은 paused 유지)")
        else:
            # ★참조를 붙든다★ 전략은 이미 paused 로 커밋됐다 — 이 알림이 사라지면
            # 고객은 자기 전략이 멈춘 것을 모른 채 돌고 있는 줄 안다(자동 재개도 없다).
            _spawn_bg(
                _cb_notify_safe(title, body, uid),
                f"cb-notify:{strategy_id}",
                loop=_cb_loop,
            )


def _finalize_execution(execution_id: Optional[int], *, res=None, ok: bool = False,
                        error: Optional[BaseException] = None, broker=None) -> None:
    """브로커 실응답으로 예약 행 상태 확정 (§178: 성공 판정 기본 False).

      - 예외(error)                 → failed + 예외 원문
      - disconnect(접수 여부 불명)  → ★status=submitting 유지★ + 메모 — rejected 단정 금지.
                                      S3 대사가 filled/rejected 를 확정한다. submitting 이
                                      남아 있으면 재진입 시 주문 스킵(멱등)이 자동으로
                                      이중주문을 막는다.
      - 접수 성공(ok)               → acked + broker_order_no (접수≠체결 — fill 확정은 S3)
      - 접수 실패                   → rejected + 브로커 원문 메시지

    후처리(S3/S4): 최종 상태를 CB 카운터에 반영하고(ambiguous 는 no-op),
    acked 면 fill 재폴링 task 를 띄운다(broker 전달 시 — 비블로킹).
    """
    if execution_id is None:
        return
    final_status: Optional[str] = None
    strategy_id: Optional[int] = None
    order_no: Optional[str] = None
    fail_reason: Optional[str] = None
    db = SessionLocal()
    try:
        row = db.query(OrderExecution).filter(OrderExecution.id == execution_id).first()
        if row is None:
            return
        if error is not None and _is_ambiguous_network_error(error):
            # ★(2026-10-28) 읽기 타임아웃 류 예외는 failed 가 아니다★ 요청이 증권사에
            #   닿았을 수 있다 — status 는 submitting 그대로 두어 다음 주기의 재주문을
            #   막고(멱등), S3 대사가 체결 조회로 확정한다.
            row.error_message = ("AMBIGUOUS_TIMEOUT: 접수 여부 불명 — 재전송 금지, "
                                 "S3 대사(reconciliation) 확정 대기 | "
                                 f"{type(error).__name__}: {error}")[:2000]
        elif error is not None:
            row.status = "failed"
            row.error_message = str(error)[:2000]
        elif _is_disconnect_result(res):
            # status 는 submitting 그대로 — ambiguous(접수 여부 불명) 메모만 남긴다.
            row.error_message = ("AMBIGUOUS_DISCONNECT: 접수 여부 불명 — 재전송 금지, "
                                 "S3 대사(reconciliation) 확정 대기 | "
                                 + _result_message(res))[:2000]
        elif ok:
            row.status = "acked"
            row.broker_order_no = _extract_order_no(res)
        else:
            row.status = "rejected"
            row.error_message = _result_message(res)
        row.updated_at = datetime.now(timezone.utc)
        db.commit()
        final_status = row.status
        strategy_id = row.strategy_id
        order_no = row.broker_order_no
        # #22: 최종 실패면 사유(브로커 거부 메시지/예외)를 캡처 → 서킷브레이커가 그대로 노출
        if row.status in ("rejected", "failed"):
            fail_reason = row.error_message
    except Exception as exc:  # noqa: BLE001 — 원장 기록 실패가 매매 흐름을 죽이면 안 되지만 숨기지도 않는다
        logger.error("[ScheduledStrategy] OrderExecution 상태 기록 실패 id=%s: %s", execution_id, exc)
        return
    finally:
        db.close()

    # S4: 최종 결과 → CB 카운터 (submitting=AMBIGUOUS 는 내부에서 no-op)
    _apply_circuit_breaker(strategy_id, final_status, fail_reason)
    # S3: acked → 체결확인 재폴링 (비블로킹 task, 브로커가 체결 조회를 지원할 때만)
    if final_status == "acked" and broker is not None:
        _spawn_fill_poll(execution_id, broker, order_no)


async def _available_cash(broker, asset_class: str) -> Optional[float]:
    """주문가능 잔고(원화/USDT 등) 조회. 실패 시 None (→ percent_balance 진입 보류)."""
    try:
        if not hasattr(broker, "get_balance"):
            return None
        bal = await _call(broker.get_balance)
        if bal is None:
            return None
        # 증권사 AccountBalance
        if hasattr(bal, "available_cash"):
            return float(getattr(bal, "available_cash") or 0)
        # 코인 잔고 리스트(List[CryptoBalance]) — KRW/USDT 가용 수량
        if isinstance(bal, list):
            for b in bal:
                cur = (getattr(b, "currency", "") or "").upper()
                if cur in ("KRW", "USDT", "USD"):
                    return float(getattr(b, "balance", 0) or 0)
            return None
        # ccxt 잔고 dict({"USDT":{"free":..},"total":{..}} 또는 평면)
        if isinstance(bal, dict):
            for k in ("available_cash", "krw", "KRW", "balance", "free"):
                if bal.get(k) is not None:
                    return float(bal[k])
            for ccy in ("USDT", "USD", "KRW"):
                node = bal.get(ccy)
                if isinstance(node, dict) and node.get("free") is not None:
                    return float(node["free"])
        for attr in ("available", "free", "balance"):
            if hasattr(bal, attr):
                return float(getattr(bal, attr) or 0)
    except Exception as e:  # noqa: BLE001
        logger.warning(f"[ScheduledStrategy] 잔고 조회 실패: {e}")
    return None


async def _calc_qty(strategy: ScheduledStrategy, broker, ac: str,
                    current_price: float, size_value: float) -> float:
    """주문 수량 계산. size_type(usdt/krw/shares/percent_balance) + size_value 기준.

    percent_balance 는 실제 주문가능 잔고를 조회해 (잔고 × %) ÷ 현재가. 조회 실패 시 0.
    국내/해외 주식은 정수 주로 내림. 계산 불가 시 0 반환.
    """
    # 지난 사이클의 사유가 이번 0 에 붙으면 화면이 거짓말을 한다(§178).
    setattr(strategy, "_qty_zero_reason", "")
    st = strategy.entry_size_type
    if st in ("usdt", "krw"):
        qty = size_value / max(current_price, 1e-9)
    elif st == "shares":
        qty = size_value
    elif st == "percent_balance":
        avail = await _available_cash(broker, ac)
        # ★«못 받았다» 와 «0 이다» 는 다른 말이다★ 앞은 증권사 조회가 실패한 것이고
        #   뒤는 정말 돈이 없는 것이다. 고객이 할 일이 다르므로 갈라서 적는다.
        if avail is None:
            logger.warning(
                f"[ScheduledStrategy #{strategy.id}] 잔고 조회 실패 — percent_balance 보류(오주문 방지)"
            )
            _set_qty_zero_reason(strategy, "증권사에서 주문가능 금액을 받지 못했습니다")
            return 0.0
        if avail <= 0:
            logger.warning(
                f"[ScheduledStrategy #{strategy.id}] 잔고 0 — percent_balance 보류(오주문 방지)"
            )
            _set_qty_zero_reason(strategy, "주문가능 금액이 0 입니다")
            return 0.0
        qty = (avail * (size_value / 100.0)) / max(current_price, 1e-9)
    else:
        qty = size_value
    # 주식류·선물옵션은 정수 수량(선물옵션은 '계약 수'). ⚠️ 선물옵션 1계약의 명목가치는
    # 승수 때문에 매우 클 수 있다(증거금·손익 증폭) — 수량 산정 시 주의.
    raw = qty
    if ac in _STOCK_LIKE:
        qty = int(qty)
    if qty > 0:
        return qty
    # ★0 이 된 까닭은 둘뿐이다★ 정수로 내리다 0 이 됐거나(1주 값에 못 미침),
    #   애초에 설정한 크기가 0 이하였거나. 지어내지 않고 센 그대로 적는다(§178).
    if raw > 0:
        _set_qty_zero_reason(
            strategy,
            f"계산된 주문 수량이 {raw:.4f} 로 1주에 못 미쳐 0주가 됩니다",
        )
    else:
        _set_qty_zero_reason(strategy, "설정된 주문 크기로 계산한 수량이 0 입니다")
    return 0.0


def _set_qty_zero_reason(strategy, reason: str) -> None:
    """수량이 0 으로 계산된 까닭을 **이 사이클 동안만** 전략 객체에 들려 둔다.

    컬럼이 아니라 인스턴스 속성이다 — `_order_fail_note` 와 같은 꼴이라
    DB 에 안 들어가고 **새 쓰기는 0건**이다. 하는 일은 바로 뒤
    `_record_qty_zero` 가 같은 말을 카드에 적을 수 있게 건네주는 것뿐이다.
    """
    setattr(strategy, "_qty_zero_reason", " ".join(str(reason or "").split())[:120])


def _record_qty_zero(strategy, label: str) -> None:
    """수량이 0 이라 **주문을 한 건도 안 냈다**는 것을 카드에 적는다.

    ★왜 필요한가 — 여기는 증권사에게 물어보기도 «전»이다★ `_calc_qty` 가 0 을
    돌려주면 호출부 셋(`_execute_entry`·`_execute_dca_add`·`_split_buy_tranche`)은
    전부 그냥 `return` 한다 — 주문이 나간 적이 없으니 증권사 원문도, 원장도,
    실패 기록도 없다. 그래서 카드에는 **직전 점검의 예전 문장이 그대로 남고**,
    고객은 조건이 맞았는데도 사지 않은 것을 「조건 감시 중」 으로 읽는다.

    ★증권사 탓으로 적지 않는다★ 잔고가 모자라거나 1주 값에 못 미치는 것은
    우리 쪽 계산 결과다. 여기에 증권사 원문(`_order_fail_suffix`)을 붙이면
    고객이 증권사에 헛되이 문의하게 된다 — 붙이지 않는다.
    """
    reason = (getattr(strategy, "_qty_zero_reason", "") or "").strip()
    if reason:
        _record_check(strategy.id, f"{label} 보류 — {reason}")
    else:
        _record_check(strategy.id, f"{label} 보류 — 주문 수량이 0 으로 계산되었습니다.")


async def _place_buy(broker, ac: str, sym: str, qty: float, price: float, credit: bool = False,
                     order_type: str = "limit"):
    """자산군별 매수 호출 — (result, ok, fill_price) 반환. credit=신용융자(국내주식만).
    order_type: 'limit'(기본) 또는 'market'(#42 종가매수 등 시장가 진입).

    ⚠️ kr_futures/kr_options 는 buy(code,qty,price,order_type) 를 공유하지만, 어댑터가
    _LIVE_ORDER_ENABLED=False 로 실주문 POST 를 차단한다(미검증 → ok=False 로 정직 반환).
    """
    ot = "market" if order_type == "market" else "limit"
    if ac in _STOCK_LIKE:
        # 신용융자 매수는 국내주식 + credit 지원 어댑터(hantu)일 때만
        if credit and ac == "stock":
            try:
                import inspect as _inspect
                if "credit" in _inspect.signature(broker.buy).parameters:
                    res = await _call(broker.buy, sym, int(qty), price, ot, True)
                else:
                    res = await _call(broker.buy, sym, int(qty), price, ot)
            except (TypeError, ValueError):
                res = await _call(broker.buy, sym, int(qty), price, ot)
        else:
            res = await _call(broker.buy, sym, int(qty), price, ot)
    elif ac == "crypto":
        res = (await _call(broker.buy_market, sym, qty) if ot == "market"
               else await _call(broker.buy_limit, sym, price, qty))
    elif ac in ("spot", "futures"):
        res = await _call(broker.create_order, sym, "buy", qty, price, ot)
    else:
        return None, False, price
    return res, _order_ok(res), _fill_price(res, price)


def pause_strategies_for_instance(db, instance_id: int, reason: str) -> list:
    """인스턴스를 멈출 때 그 인스턴스의 **예약매매 전략도 함께 일시정지**한다.

    ★고친 문제 (2026-08-18)★ 예약매매 엔진은 `ScheduledStrategy.status` 만 보고
    돌고, `TradingInstance.status` 는 **어디서도 확인하지 않는다**(0곳).
    한편 긴급정지(`emergency_stop_all`)와 수동 인스턴스 정지(`stop_instance`)는
    `TradingInstance` 만 'stopped' 로 바꿨다.

    → **고객이 '긴급정지' 를 눌러도 예약매매 전략은 계속 실주문을 냈다.**
      "다 멈춰" 라고 했는데 정작 매매하는 주체가 안 멈춘 것이다.

    엔진에 "인스턴스가 running 일 때만 매매" 규칙을 넣는 방법도 있지만,
    신규 인스턴스 기본 상태가 'stopped' 라 **한 번도 시작하지 않은 인스턴스의
    전략까지 멈춰** 지금 잘 돌고 있는 고객 전략을 죽인다. 그래서 여기서는
    '고객이 멈추라고 지시한 것' 만 확실히 멈춘다.

    'cancelled'(종료)가 아니라 'paused'(복구 가능)로 둔다 — 긴급정지는 되돌릴
    수 있어야 한다. 복귀 상태 판단을 위해 기존 규약대로 `[paused_from=X]`
    마커를 note 에 남긴다(resume 엔드포인트가 읽는다).

    Returns:
        일시정지된 전략 id 목록. 실패는 삼키지 않고 로그로 남긴다(§178).
    """
    paused = []
    try:
        rows = (db.query(ScheduledStrategy)
                .filter(ScheduledStrategy.instance_id == instance_id,
                        ScheduledStrategy.status.in_(list(ACTIVE_STATUSES)))
                .all())
        for s in rows:
            prev = s.status
            s.status = "paused"
            s.note = ((s.note or "")
                      + "\n[paused_from=" + str(prev) + "] [instance_stop] "
                      + str(reason)
                      + " (" + datetime.now(timezone.utc).isoformat() + ")"
                      + " — 인스턴스 정지와 함께 자동 일시정지됨. 재개는 수동.")
            _record_check(s.id, f"인스턴스가 정지되어 매매를 멈췄습니다 — {reason}"[:200])
            paused.append(s.id)
        if paused:
            db.commit()
            logger.warning(
                "[InstanceStop] 인스턴스 #%s 정지 — 예약매매 전략 %s건 일시정지 %s",
                instance_id, len(paused), paused,
            )
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        # 문구를 한 리터럴로 유지한다 — 쪼개 놓으면 운영에서 grep 이 안 걸린다.
        logger.error(
            "[InstanceStop] 인스턴스 #%s 전략 일시정지 실패 — ★전략이 계속 주문할 수 있다★: %s",
            instance_id, exc,
        )
    return paused


# ── 재개(공통 규칙 한 벌) ──────────────────────────────────────────────────
#
# ★왜 여기 있나★ (2026-09-06) 재개 규칙이 `scheduled_strategy.py` 의 라우트 본문에만
#   있어서, 인스턴스 단위 일괄 재개를 만들면 같은 규칙이 두 벌이 된다. 한쪽만 고치면
#   전략 한 건을 켤 때와 계좌를 통째로 켤 때 **복귀 상태가 갈린다** — 그러면 「보유
#   중이던」이라 적어 놓고 감시로 돌아가는 어긋남이 생긴다. 두 경로가 이 함수를 쓴다.

INSTANCE_STOP_MARKER = "[instance_stop]"
CIRCUIT_BREAKER_MARKER = "[circuit_breaker]"
EMERGENCY_STOP_MARKER = "[emergency_stop]"


def clear_pause_markers(note: Optional[str]) -> Optional[str]:
    """일시정지 때 붙인 마커와 그 안내 문구를 걷어 낸다. 없으면 None."""
    cleaned = re.sub(r"\s*\[paused_from=\w+\]", "", note or "")
    cleaned = re.sub(r"\s*\[circuit_breaker\][^\n]*", "", cleaned)
    # ★인스턴스 정지 안내도 같이 걷는다★ 안 걷으면 재개한 뒤에도 화면 사유 칸에
    #   「인스턴스 정지와 함께 자동 일시정지됨」이 그대로 남아 지금 멈춘 것처럼 보인다.
    cleaned = re.sub(r"\s*\[instance_stop\][^\n]*", "", cleaned)
    # ★긴급정지 표식도 걷는다 — 안 걷으면 그 전략은 영영 안 켜진다★ (2026-09-25)
    #   `resume_strategies_for_instance` 는 note 에 `[emergency_stop]` 이 보이면 그
    #   전략을 **건너뛴다**(묶어서 되살리지 않는다). 그런데 여기서 그 줄을 안 지웠기
    #   때문에, 한 번 「다 멈춰」를 겪고 손수 [재개] 해 둔 전략은 그 표식을 영영 달고
    #   다녔다 — 그 뒤로 계좌를 [중지] 했다 다시 켤 때마다 그 전략만 안 켜지고
    #   「긴급정지로 멈춘 N건」으로 세졌다. 이번 회에 긴급정지를 한 적이 없는데도다.
    #   지금 **정말로** 긴급정지로 멈춰 있는 전략은 여전히 표식을 쥐고 있어 계속
    #   건너뛴다 — 이 함수는 재개가 확정된 뒤에만 돌기 때문이다.
    #   ★`[webhook#N]` 은 일부러 안 걷는다★ 동시 활성 상한을 그 글자로 센다
    #   (`webhooks.py`) — 같이 지우면 상한이 무너진다.
    cleaned = re.sub(r"\s*\[emergency_stop\][^\n]*", "", cleaned)
    cleaned = re.sub(r"\n[ \t]*\n+", "\n", cleaned)
    return cleaned.strip() or None


def scheduled_resume_target(s) -> str:
    """paused 전략을 재개하면 **어느 status 로 돌아가는가** — 판정만 한다(행은 안 바꾼다).

    ★왜 떼어 냈나★ 이 규칙은 여태 `resume_strategy_row` 안에 있었는데 그 함수는
    판정과 **행 수정**을 함께 한다. 「재개하기 전에 되돌아갈 자리가 어디냐」만 묻고
    싶은 자리(라우트의 만료 문 — `scheduled_resume_expiry_block`)가 생겼고, 그
    규칙을 거기서 다시 적으면 마커 규칙이 **두 벌**이 된다.

    ★마커가 없으면 보유 여부로 보정한다★ 무조건 pending_entry 로 두면 이미 사 둔
    포지션이 청산 감시 없이 방치된다(종전과 같은 규칙 — 글자 하나 안 바꿨다).
    """
    note = getattr(s, "note", None) or ""
    m = re.search(r"\[paused_from=(\w+)\]", note)
    if m and m.group(1) in ("pending_entry", "entered"):
        return m.group(1)
    return "entered" if (getattr(s, "entry_fill_qty", 0) or 0) > 0 else "pending_entry"


def scheduled_resume_expiry_block(s, now: Optional[datetime] = None) -> Optional[str]:
    """재개가 **곧바로 만료로 떨어지는 회**면 고객에게 할 말을 돌려준다(아니면 None).

    ★무슨 결함을 막는가(2026-10-04 코드 실측)★ `paused` 는 `ACTIVE_STATUSES` 에
    **없다** — 엔진은 일시정지한 전략을 아예 평가하지 않으므로 그동안 만료 판정도
    돌지 않는다. 그런데 `expires_at` 은 등록 때 박힌 **절대 시각**이라 일시정지
    중에도 그대로 지나간다. 유효기간이 지난 뒤 [재개] 를 누르면 ::
      ⑴ 이 라우트가 status 를 `pending_entry` 로 돌리고 **200** 을 돌려준다 →
         화면은 「전략 재개됨」 을 띄운다(PC `StrategyRunList.handleResume` ·
         예약매매 패널 · 폰 카드 셋 다 같다),
      ⑵ 다음 폴링(30초)에서 `_evaluate_one` 의 만료 문
         (`now >= expires_at and status == "pending_entry"`)이 바로 `expired` 로
         떨구고 「진입 조건 … 미충족 → 자동 취소」 쪽지를 보낸다.
    ⟹ 고객은 「재개됨」 을 읽은 직후 그 쪽지를 받는데, **두 문장 어디에도
    ⟪유효기간이 지났다⟫ 가 없다.** 쪽지는 조건 탓으로 적혀 있어 사유까지 틀렸다.

    ★보유분(`entered`)은 막지 않는다★ 만료는 **신규 매수만** 막고 손절·익절은 계속
    관리한다(`_expired_blocks_buy`) — 그 전략의 재개는 지금도 옳은 일이다.

    ★해석 못 하는 값에는 입을 다문다★ `_expired_blocks_buy` 와 같은 원칙이다 —
    손상된 날짜 하나로 고객의 [재개] 를 막는 쪽이 더 나쁘다.

    ★값을 바꾸지 않는다(§178)★ 이 함수는 **문장만** 만든다. 행을 `expired` 로
    옮기지 않으므로 고객은 그 전략을 그대로 두거나 직접 취소할 수 있다.
    """
    if scheduled_resume_target(s) != "pending_entry":
        return None
    exp = getattr(s, "expires_at", None)
    if exp is None:
        return None
    try:
        if exp.tzinfo is None:      # SQLite 는 tz-naive 로 저장된다
            exp = exp.replace(tzinfo=timezone.utc)
        if (now or datetime.now(timezone.utc)) < exp:
            return None
    except (AttributeError, TypeError, ValueError) as exc:
        logger.warning(
            "[ScheduledStrategy #%s] expires_at 해석 불가(%r) — 재개 만료 문 생략: %s",
            getattr(s, "id", None), exp, exc,
        )
        return None
    return (
        f"유효기간이 이미 지났습니다(만료 {exp.astimezone(_KST).strftime('%m/%d %H:%M')}). "
        "일시정지 중에도 유효기간은 그대로 흐르고, 만료된 전략은 진입하지 않습니다 — "
        "지금 재개하면 진입하기 전에 곧바로 만료되므로 재개하지 않았습니다. "
        "같은 조건으로 새로 등록해주세요."
    )


def resume_strategy_row(s) -> str:
    """paused 전략 한 건을 원래 status 로 되돌린다. 복귀한 status 를 돌려준다.

    ★마커가 없으면 보유 여부로 보정한다★ 무조건 pending_entry 로 두면 이미 사 둔
    포지션이 청산 감시 없이 방치된다.
    """
    resume_to = scheduled_resume_target(s)
    s.status = resume_to

    # ★서킷브레이커 정지에서 재개하면 실패 카운터를 반드시 리셋한다★ 안 하면
    #   이미 임계값이라 다음 실패 1회에 즉시 재정지된다.
    if getattr(s, "exit_reason", None) == "circuit_breaker":
        s.consecutive_failures = 0
        s.exit_reason = None

    s.note = clear_pause_markers(s.note or "")
    return resume_to


def resume_strategies_for_instance(db, instance_id: int, user_id: Optional[int] = None) -> dict:
    """**인스턴스와 함께 멈춘** 전략만 한 번에 재개한다.

    ★아무거나 켜지 않는다★ 같은 'paused' 라도 멈춘 이유가 다르다.
    · `[instance_stop]` — 고객이 계좌를 [중지]/[일시정지] 해서 함께 멈춘 것.
      계좌를 다시 켜는 지금 되살릴 대상은 **이것뿐이다.**
    · `[circuit_breaker]` — 주문이 연속 실패해 엔진이 스스로 멈춘 것. 원인을 확인하지
      않고 되살리면 같은 실패를 실계좌에서 반복한다.
    · `[emergency_stop]` — 고객이 "다 멈춰" 라고 한 것. 묶어서 되살리지 않는다.
    · 마커 없음 — 고객이 그 전략 하나만 직접 멈춘 것. 남의 뜻을 뒤집지 않는다.
    건너뛴 것은 **숨기지 않고 건수로 돌려준다** — 화면이 그대로 말한다(§178).

    Returns:
        {"resumed": [id...], "resumed_to": {...}, "skipped": {...}, "paused_total": n}
    """
    resumed: list = []
    resumed_to = {"pending_entry": 0, "entered": 0}
    skipped = {"circuit_breaker": 0, "emergency_stop": 0, "manual_pause": 0}
    q = db.query(ScheduledStrategy).filter(
        ScheduledStrategy.instance_id == instance_id,
        ScheduledStrategy.status == "paused",
    )
    if user_id is not None:
        q = q.filter(ScheduledStrategy.user_id == user_id)
    rows = q.all()

    for s in rows:
        note = s.note or ""
        if getattr(s, "exit_reason", None) == "circuit_breaker" or CIRCUIT_BREAKER_MARKER in note:
            skipped["circuit_breaker"] += 1
            continue
        if EMERGENCY_STOP_MARKER in note:
            skipped["emergency_stop"] += 1
            continue
        if INSTANCE_STOP_MARKER not in note:
            skipped["manual_pause"] += 1
            continue
        to = resume_strategy_row(s)
        resumed_to[to] = resumed_to.get(to, 0) + 1
        _record_check(s.id, "계좌를 다시 시작해 매매 감시를 재개했습니다.")
        resumed.append(s.id)

    if resumed:
        db.commit()
        logger.info(
            "[InstanceResume] 인스턴스 #%s — 예약매매 전략 %s건 재개 %s",
            instance_id, len(resumed), resumed,
        )
    return {"resumed": resumed, "resumed_to": resumed_to,
            "skipped": skipped, "paused_total": len(rows)}


def _expired_blocks_buy(strategy: ScheduledStrategy, label: str) -> bool:
    """만료된 전략의 **신규 매수를 막는다**. 매도·청산은 막지 않는다.

    ★고친 문제 (2026-08-18)★ 만료 검사는 `status == "pending_entry"` 일 때만
    동작했다. 이미 진입해 포지션을 들고 있으면(`entered`) 만료가 **무시되고**
    전략이 계속 평가됐다.

    포지션의 손절·익절을 계속 관리하는 것 자체는 옳다 — 만료됐다고 보유분을
    방치하거나 강제 청산하는 쪽이 더 위험하다. 문제는 **추가 매수까지 계속됐다**
    는 점이다. 물타기(DCA)·분할매수는 새 자금을 넣는 행위이고, 고객은
    "이 날짜까지" 라는 조건으로 사전 동의했다. 그 날짜가 지난 뒤의 신규 매수는
    **동의 범위를 벗어난다.**

    → 만료 후에는 매수만 차단하고, 보유 포지션 관리(매도·청산)는 그대로 둔다.
      라이센스 게이트와 같은 원칙이다(매도를 막는 쪽이 더 위험하다).

    Returns:
        True 면 **차단**(호출부는 즉시 중단).
    """
    exp = getattr(strategy, "expires_at", None)
    if exp is None:
        return False
    # ★만료일을 해석하지 못하면 막지 않는다★
    #   여기서 예외가 새어 나가면 전략 평가 전체가 죽어 **매매가 조용히 멈춘다.**
    #   (실제로 tz-naive 비교 예외로 평가가 크래시한 전례가 있어 다른 곳에도
    #    같은 보정이 들어가 있다.) 손상된 값 하나로 고객 전략을 세우는 것보다
    #   통과시키고 크게 로그를 남기는 편이 낫다 — 한도 판정과 같은 원칙이다.
    try:
        if exp.tzinfo is None:      # SQLite 는 tz-naive 로 저장된다
            exp = exp.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) < exp:
            return False
    except (AttributeError, TypeError, ValueError) as exc:
        logger.warning(
            "[ScheduledStrategy #%s] expires_at 해석 불가(%r) — 만료 판정 생략, "
            "매수 진행: %s", getattr(strategy, "id", None), exp, exc,
        )
        return False
    logger.warning(
        "[ScheduledStrategy #%s] 만료된 전략 — %s 차단(보유분 관리는 계속) exp=%s",
        strategy.id, label, exp.isoformat(),
    )
    _record_check(
        strategy.id,
        f"전략 기간이 만료되어 {label}를 하지 않습니다 — 보유분의 손절·익절은 계속 관리합니다.",
    )
    return True


def _license_blocks_buy(strategy: ScheduledStrategy, broker, sym: str, label: str) -> bool:
    """만료/무효 라이센스면 **실자금 매수를 막는다**(defense-in-depth, Day24).

    ★고친 문제 (2026-08-17)★ 이 검사는 `_execute_entry` 안에만 인라인으로 있었다.
    그런데 실자금 매수 경로는 **세 개**다:

        _execute_entry        (최초 진입)      ← 검사 있었음
        _execute_dca_add      (차수 물타기)    ← ★검사 없음★
        _split_buy_tranche    (분할 매수)      ← ★검사 없음★

    즉 라이센스가 만료돼도 **이미 진입한 전략의 추가 매수는 계속 나갔다.**
    물타기는 차수마다 금액이 커지므로(배수) 피해가 오히려 더 크다.
    검사를 함수로 빼서 세 경로 전부에 건다.

    매도/청산은 막지 않는다 — 만료 후에도 보유 포지션 정리는 허용해야 안전하다.
    모의(is_mock)는 미적용이라 모의투자·테스트에는 영향이 없다.

    Returns:
        True 면 **차단**(호출부는 즉시 중단해야 한다).
    """
    if getattr(broker, "is_mock", True):
        return False
    from app.services.license_service import is_license_valid

    _lic_db = SessionLocal()
    try:
        if is_license_valid(_lic_db, strategy.user_id):
            return False
        logger.warning(
            "[ScheduledStrategy] 라이센스 만료/무효 — %s 주문 차단 "
            "(user=%s, strategy=%s, %s)",
            label, strategy.user_id, strategy.id, sym,
        )
        _audit_real_order(
            user_id=strategy.user_id, action="BUY", symbol=sym, qty=0, price=0,
            order_id=None, result="BLOCKED_LICENSE", strategy_id=strategy.id,
        )
        # 감사로그에만 남기면 고객 화면은 여전히 침묵한다 — 만료 게이트
        # (`_expired_blocks_buy`)와 같은 꼴로 카드에도 적는다.
        _record_check(
            strategy.id,
            f"라이선스가 만료되었거나 유효하지 않아 {label}를 하지 않습니다 — "
            f"보유분의 손절·익절은 계속 관리합니다.",
        )
        return True
    finally:
        _lic_db.close()


def _limit_blocks_buy(strategy: ScheduledStrategy, broker, qty: float,
                      price: float, label: str) -> bool:
    """라이센스 등급별 **주문 한도**를 예약매매에도 건다(§한도 방어).

    ★고친 문제 (2026-08-17)★ 5단계 검증(`app/middleware/order_validator.py`)은
    수동 주문 API(`/api/order`)에만 걸려 있었다. 예약매매(시스템 트레이딩)는
    `order_engine` 큐를 타지 않고 어댑터를 직접 호출하므로 **한도 검사를 한 번도
    거치지 않았다.** 체험판 고객이 전략 하나로 한도의 수십 배를 주문할 수 있었다.

    ★일일 누적을 두 원장에서 함께 센다★
        수동 주문은 `orders` 테이블, 예약매매는 `order_executions` 에 쌓인다.
        validator 의 Step3 는 `orders` 만 보므로, 그대로 가져다 쓰면 예약매매가
        하루 종일 주문해도 누적이 0으로 잡힌다. 두 원장을 합산해야 실제 한도다.

    validator 를 직접 호출하지 않는 이유:
      - `validate()` 는 실패 시 `HTTPException` 을 던진다(라우터용). 30초 폴링
        루프 안에서 터뜨릴 예외가 아니다.
      - Step5(5초 내 동일 종목 중복 차단)는 **분할매수를 정상 동작으로 하는**
        예약매매와 상충한다. 조각 주문이 서로를 막아버린다.
      → 한도(Step3)만 같은 기준표(`DEFAULT_LIMITS`)로 떼어 적용한다.

    모의(is_mock)는 미적용 — 연습에 한도를 걸 이유가 없다.

    Returns:
        True 면 **차단**(호출부는 즉시 중단).
    """
    if getattr(broker, "is_mock", True):
        return False
    amount = float(qty) * float(price)
    if amount <= 0:
        return False
    from app.middleware.order_validator import (
        limits_for_license_type, unknown_grade_note,
    )
    from app.models.models import License
    from app.services.daily_buy_usage import daily_buy_used_krw

    db = SessionLocal()
    try:
        lic = (db.query(License)
               .filter(License.user_id == strategy.user_id)
               .order_by(License.created_at.desc()).first())
        # ★등급이 표에 없어 체험판 한도로 떨어진 회는 그 사실을 사유에 적는다★
        #   (수동 주문 `order_validator._step3_amount_limit` 과 **같은 함수·같은 말**이다
        #    — 같은 고객이 경로에 따라 다른 설명을 받으면 안 된다.)
        limits, unknown_grade = limits_for_license_type(getattr(lic, "type", None))
        note = unknown_grade_note(unknown_grade)
        reason = ""
        if amount > limits["per_stock"]:
            reason = (f"종목당 주문 한도 초과 ({amount:,.0f}원 > "
                      f"{limits['per_stock']:,.0f}원){note}")
        else:
            # ★합산식은 ⟪한 벌⟫ 이다 (2026-10-09 · 조각 `ᵈʳᵛ-ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊀)★
            #   종전엔 두 원장 합산이 **이 함수 안에 인라인**으로만 있어,
            #   `GET /api/account/license` 가 「오늘 이미 쓴 금액」을 내려줄 수
            #   없었다 — 그래서 등록 전 경고가 실제 누계를 말하지 못하고
            #   «오늘 다른 주문이 0원이어도» 라는 바닥에서만 말했다.
            #   그 식을 `services/daily_buy_usage` 로 떼어 라우트가 **같은 함수**를
            #   읽게 한다. 세는 수·상태 목록·날짜 기준은 ★0줄 안 바뀌었다★ —
            #   갈라지면 화면이 엔진과 다른 수를 말한다(§178).
            used = daily_buy_used_krw(db, strategy.user_id, _kst_trading_day())
            if used + amount > limits["daily"]:
                reason = (f"일일 매수 한도 초과 (오늘 {used:,.0f}원 + 이번 {amount:,.0f}원 "
                          f"> {limits['daily']:,.0f}원){note}")
        if not reason:
            return False
        logger.warning("[ScheduledStrategy #%s] %s 주문 차단 — %s",
                       strategy.id, label, reason)
        _audit_real_order(
            user_id=strategy.user_id, action="BUY", symbol=strategy.symbol,
            qty=qty, price=price, order_id=None,
            result=f"BLOCKED_LIMIT — {reason}", strategy_id=strategy.id,
        )
        _record_check(strategy.id, f"{label} 차단 — {reason}")
        return True
    except Exception as exc:  # noqa: BLE001
        # ★한도를 못 재면 막지 않는다★ 조회 실패로 정상 주문까지 죽이면
        #   고객 전략이 조용히 멈춘다. 대신 반드시 로그로 표면화한다.
        logger.warning("[ScheduledStrategy #%s] 한도 조회 실패(주문은 진행): %s",
                       strategy.id, exc)
        # ★그런데 로그는 고객이 못 본다★ 「한도 안이라 통과」와 「한도를 못 잰 채
        #   통과」는 고객에게 전혀 다른 일이다. 앞은 안전이 확인된 것이고 뒤는
        #   확인되지 않은 것인데, 화면에는 둘 다 똑같이 «아무 말 없음» 이었다.
        #   막는 판정은 그대로 두고(위 주석), 못 쟀다는 사실만 카드에 적는다(§178).
        #   예외 «본문» 은 적지 않는다 — DB 오류 문구에 접속 문자열이 섞여 나올 수
        #   있다. 종류(클래스명)만으로도 고객은 재졌는지 아닌지를 가릴 수 있다.
        _record_check(
            strategy.id,
            f"{label} — 주문 한도를 확인하지 못했습니다"
            f"(조회 실패: {type(exc).__name__}). 한도로는 막지 않았습니다 — "
            f"오늘 누적 매수가 등급 한도를 넘었을 수 있습니다.",
        )
        return False
    finally:
        db.close()


async def _execute_entry(strategy: ScheduledStrategy, broker, current_price: float) -> bool:
    """진입 주문 실행 — 자산군별 broker 메서드 호출. 체결 성공 시 True."""
    # 정지 3종 문지기(매수정지·매매정지에서 막힘) — 막히면 주문도 상태 변경도 없다.
    if _halt_gate(strategy, "buy"):
        return False
    ac = strategy.asset_class
    sym = strategy.symbol
    # 지난 사이클의 사유가 이번 실패에 붙으면 화면이 거짓말을 한다(§178).
    setattr(strategy, "_order_fail_note", "")

    if _expired_blocks_buy(strategy, "진입"):
        return False
    if _license_blocks_buy(strategy, broker, sym, "진입"):
        return False

    qty = await _calc_qty(strategy, broker, ac, current_price, strategy.entry_size_value)
    if qty <= 0:
        _record_qty_zero(strategy, "진입")
        return False
    if _limit_blocks_buy(strategy, broker, qty, current_price, "진입"):
        return False

    # S2 멱등: 브로커 호출 '전에' 실행예약 확보 — 같은 실행경계 중복이면 주문 스킵
    boundary = _cycle_boundary(strategy, "entry")
    exec_id = _reserve_or_skip(strategy, "BUY", boundary, qty, current_price)
    if exec_id is None:
        return False

    try:
        # #42 종가매수(buy_at_close)는 시장가 진입 — 지정가면 종가 미체결로 조용히 실패(I-1).
        _entry_ot = "market" if getattr(strategy, "buy_at_close", False) else "limit"
        res, ok, entry_px = await _place_buy(broker, ac, sym, qty, current_price,
                                             credit=bool(getattr(strategy, "use_credit", False)),
                                             order_type=_entry_ot)
        if res is None:
            _finalize_execution(exec_id, res=None, ok=False)
            _set_order_fail_note(strategy, res=None)
            return False

        if _is_disconnect_result(res):
            # 접수 여부 불명 — rejected 단정 금지(규칙 6). submitting 유지 → S3 대사 확정 대기.
            _finalize_execution(exec_id, res=res, ok=False)
            logger.warning(
                "[ScheduledStrategy #%s] entry disconnect — 접수 여부 불명(ambiguous), "
                "재주문 금지·대사(S3) 대기", strategy.id,
            )
            _audit_real_order(
                user_id=strategy.user_id, action="BUY", symbol=sym, qty=qty,
                price=current_price, order_id=None,
                result="AMBIGUOUS_DISCONNECT — 접수 여부 불명(대사 대기)",
                strategy_id=strategy.id, venue=getattr(strategy, "venue", "auto") or "auto",
            )
            _trade_log(strategy, broker, event="submit", source="scheduled", side="BUY",
                       qty=qty, price=current_price, status="ambiguous",
                       message="진입 매수 — 접수 여부 불명(대사 대기)")
            # ★'안 나갔다' 고 말하지 않는다★ 접수됐을 수도 있다. 원문을 그대로 붙여
            #   고객이 증권사 앱에서 주문내역을 확인할 근거를 준다(§178).
            _set_order_fail_note(strategy, res=res)
            return False

        _finalize_execution(exec_id, res=res, ok=ok, broker=broker)  # acked(접수) / rejected
        if ok:
            db = SessionLocal()
            try:
                s = db.query(ScheduledStrategy).filter(ScheduledStrategy.id == strategy.id).first()
                if s:
                    # 접수(ack)를 체결로 단정하지 않는다(§178) — 확정 여부를 같이 기록하고,
                    # 미확정이면 S3 재폴링/대사가 `_sync_strategy_fill` 로 되쓴다.
                    entry_px, _confirmed, _src = _fill_confirmation(res, current_price, broker)
                    s.status = "entered"
                    s.entry_filled_at = datetime.now(timezone.utc)
                    s.entry_fill_price = entry_px
                    s.entry_fill_qty = qty
                    s.entry_fill_confirmed = _confirmed
                    s.entry_fill_source = _src
                    # 차수 물타기: 1차 진입 기록 (다음 차수 트리거 기준가 = 이번 체결가)
                    s.dca_current_tier = 1
                    s.dca_last_fill_price = entry_px
                    s.half_sold = False
                    db.commit()
                    # FABLE5(경미): 전달된 detached 객체도 동기화 — 안 하면 진입 알림이 '수량 0'으로 표기됨.
                    strategy.status = "entered"
                    strategy.entry_fill_price = entry_px
                    strategy.entry_fill_qty = qty
                    strategy.dca_current_tier = 1
                    strategy.dca_last_fill_price = entry_px
            finally:
                db.close()
            # 감사 로그 — compliance 증빙
            _audit_real_order(
                user_id=strategy.user_id,
                action="BUY",
                symbol=sym,
                qty=qty,
                price=entry_px,
                order_id=getattr(res, "order_no", None) or getattr(res, "id", None),
                result="SUCCESS",
                strategy_id=strategy.id,
                venue=getattr(strategy, "venue", "auto") or "auto",
            )
            _trade_log(strategy, broker, event="entry", source="scheduled", side="BUY",
                       qty=qty, price=current_price, filled_qty=qty, filled_price=entry_px,
                       order_no=_extract_order_no(res), status="SUCCESS")
            return True
        else:
            # 실패도 감사
            _audit_real_order(
                user_id=strategy.user_id, action="BUY", symbol=sym, qty=qty,
                price=current_price, order_id=None, result="FAILED",
                strategy_id=strategy.id, venue=getattr(strategy, "venue", "auto") or "auto",
            )
            _trade_log(strategy, broker, event="reject", source="scheduled", side="BUY",
                       qty=qty, price=current_price, status="FAILED",
                       message=_result_message(res))
            _set_order_fail_note(strategy, res=res)
    except Exception as exc:  # noqa: BLE001
        _finalize_execution(exec_id, error=exc)
        logger.warning(f"[ScheduledStrategy #{strategy.id}] entry 실패: {exc}")
        _audit_real_order(
            user_id=strategy.user_id, action="BUY", symbol=sym, qty=qty,
            price=current_price, order_id=None, result=f"ERROR: {exc}",
            strategy_id=strategy.id, venue=getattr(strategy, "venue", "auto") or "auto",
        )
        _trade_log(strategy, broker, event="fail", source="scheduled", side="BUY",
                   qty=qty, price=current_price, status="FAILED", message=str(exc))
        _set_order_fail_note(strategy, error=exc)
    return False


# ── 미확정 매도가 «무엇» 이었는지 고객 말로 부르는 자리 ──────────────────────
#
# ★왜 필요한가(2026-10-07 · 소스로 셌다 · 추측 0건)★ 바로 아래 `_execute_exit` 의
#  첫 문(S3-(B) 미확정 exit 차단)은 **손절·익절을 포함한 모든 새 매도를 막는다.**
#  그런데 그 문은 `logger.warning` 한 줄만 남기고 **카드에는 0글자**였다 — 고객이
#  읽는 자리(`last_check_note`)는 직전 점검의 옛 문장 그대로다. 즉 ::
#    · 절반매도·분할매도·자동보유선 조각이 **접수만 되고 체결이 안 확인된** 동안
#      (지정가 미체결은 실패가 아니라 정상이다 — `_poll_fill_confirm` 머리말)
#      전략은 `entered` 로 남아 30초마다 평가되는데,
#    · 그 사이 가격이 손절선을 뚫어도 **손절 주문이 한 번도 나가지 않는다**(이 문).
#    · 그 사실을 말하는 자리가 ★한 군데도 없었다★ — 고객은 손절선이 자기 포지션을
#      지키고 있다고 믿는다. 카드의 「접수 여부를 확인 중입니다 — … 같은 주문을 다시
#      내지 않습니다」 는 **그 주문** 이야기라 「손절도 멈춘다」 를 담지 않는다(§178).
#
# ★새 어휘를 0글자 지었다★ 네 갈래의 이름은 이 파일이 이미 고객에게 쓰는 그 글자다 ::
#  「절반매도」(`_execute_half_sell`) · 「자동보유선 {n}단계 부분매도」
#  (`_execute_auto_hold_scale`) · 「분할 매도 {n}/{m}회차」(`_split_sell_tranche`) ·
#  「{사유} 청산」(`_exit_reason_label`).
# ★모르는 boundary 는 내부 이름 그대로 돌려준다(§178)★ 우리가 지어낸 한글이 틀리면
#  고객이 고객센터에 물을 근거가 사라진다 — `_exit_reason_label` 과 같은 잣대다.


def _pending_sell_label(boundary: str, strategy: ScheduledStrategy) -> str:
    """미확정 SELL 실행경계를 고객이 읽는 이름으로. 모르는 것은 내부 이름 그대로."""
    base = (boundary or "").strip()
    m = _CYCLE_SUFFIX_RE.match(base)
    if m:
        base = m.group("base")
    if base == "half_sell":
        return "절반매도"
    if base.startswith("auto_hold_"):
        tail = base[len("auto_hold_"):]
        if tail.isdigit():
            # boundary 는 `auto_hold_{level}` 이고 고객에게 적는 말은 `{level+1}단계`다
            # (`_execute_auto_hold_scale` 이 그렇게 센다) — 그 셈을 그대로 따른다.
            return f"자동보유선 {int(tail) + 1}단계 부분매도"
        return base
    if base.startswith("split_sell_"):
        tail = base[len("split_sell_"):]
        if tail.isdigit():
            count = max(1, int(getattr(strategy, "split_sell_count", 0) or 1))
            return f"분할 매도 {int(tail)}/{count}회차"
        return base
    if base.startswith("exit_"):
        return f"{_exit_reason_label(base[len('exit_'):])} 청산"
    return base or "앞선 매도"


async def _execute_exit(strategy: ScheduledStrategy, broker, current_price: float,
                        reason: str) -> bool:
    """매도 주문 실행. 시장가 우선."""
    # 정지 3종 문지기(매도정지·매매정지에서 막힘) — 막히면 주문도 상태 변경도 없다.
    if _halt_gate(strategy, "sell"):
        return False
    ac = strategy.asset_class
    sym = strategy.symbol
    qty = strategy.entry_fill_qty
    label = _exit_reason_label(reason)
    # 지난 사이클의 사유가 이번 실패에 붙으면 화면이 거짓말을 한다(§178).
    setattr(strategy, "_order_fail_note", "")

    # S3-(B) ★exit 사유 변경 창구 차단★: 현재 사이클에 미확정(submitting/acked)
    # SELL exit 행이 있으면 — reason 이 달라 boundary/멱등키가 바뀌어도 — 신규 exit
    # 주문을 내지 않는다(같은 포지션 이중 매도 방지, 대사/체결확인 우선).
    pending_exit = _unsettled_exit_boundary(strategy)
    if pending_exit is not None:
        logger.warning(
            "[ScheduledStrategy #%s] 미확정 exit(%s) 존재 — 신규 exit(reason=%s) 스킵, "
            "대사(S3)/체결확인 우선", strategy.id, pending_exit, reason,
        )
        # ★조용히 건너뛰지 않는다(§178)★ 이 문은 손절까지 막는다 — 그 사실을
        #   고객이 읽는 자리에 적는다. 증권사 원문(`_order_fail_suffix`)은 붙이지
        #   않는다: 앞 주문은 거절된 것이 아니고 확인을 기다리는 중이다.
        # ★같은 말을 30초마다 다시 쓰지 않는다★ 지정가 미체결은 오래 서 있을 수
        #   있어 throttle 없이는 전략 하나당 하루 약 2,880회 DB 쓰기가 더 생긴다
        #   (`_record_check` 머리말 · 수량 0 갈래와 같은 300초).
        _record_check(
            strategy.id,
            f"{label} 청산을 보류합니다 — 앞서 낸 "
            f"{_pending_sell_label(pending_exit, strategy)} 주문의 체결이 아직 "
            f"확인되지 않았습니다. 확인될 때까지 손절·익절을 포함한 새 매도 주문을 "
            f"내지 않습니다. 보유분은 그대로 있습니다.",
            throttle_sec=300,
        )
        return False

    # ★«0주 매도» 는 주문이 아니다★ 여기에 0 을 들고 닿는 길이 둘 있다 —
    #   ① 고객이 증권사 앱에서 직접 전량 매도해 `entry_fill_qty` 가 0 이 된 뒤,
    #   ② 자동보유선 부분매도가 1주에 못 미쳐 `_execute_auto_hold_scale` 이
    #      남은 전량 청산으로 내려보낼 때(보유 자체가 0 이면 그 전량도 0 이다).
    #   지금까지 이 함수는 수량을 한 번도 안 보고 `broker.sell(sym, 0, …)` 을
    #   그대로 보냈고, 증권사는 수량 오류로 **거절**했다. 그 거절이 둘을 망친다:
    #     ① 카드에 증권사 원문이 붙어 «증권사가 거절했다» 로 읽힌다 — 0 을 만든 것은
    #        우리 쪽 계산인데 고객이 증권사에 헛되이 문의한다(§178).
    #     ② `_record_order_failure` 가 연속실패를 세어 **3회에 서킷브레이커가 전략을
    #        영구 정지**시킨다(자동 재개 없음). 형제 갈래는 이미 같은 이유로 막아 두었다
    #        (`_execute_auto_hold_scale` 의 잔량 소진 주석 — 「거부 3회 → 오해성
    #        서킷브레이커」).
    #   → 주문을 내지 않고 왜 0 인지만 적는다. 수량 0 은 증권사에게 물어보기도 «전»
    #     이라 원문(`_order_fail_suffix`)을 붙이지 않는다 — 절반매도·분할매도의
    #     수량 0 갈래와 **같은 규칙**이다.
    #   ★막을 수 있는 주문을 막지 않는다★ `qty > 0` 이면 한 글자도 안 달라진다.
    #     0/None 은 어차피 나갈 수 없는 주문이므로 이 문으로 사라지는 매도는 없다.
    #   ★상태는 한 줄도 안 바꾼다★ 보유 0 인 전략을 끝내야 하는지는 아직 안 쟀다
    #     (BACKLOG ㋐-…ᵃ²ᵃ¹ᵃ¹) — 여기서 단정하지 않는다.
    #   ★같은 말을 30초마다 다시 쓰지 않는다★ 보유가 0 인 채로 전략은 계속 돌아
    #     throttle 없이는 전략 하나당 하루 약 2,880회의 DB 쓰기가 더 생긴다.
    if (qty or 0) <= 0:
        logger.warning(
            "[ScheduledStrategy #%s] 보유 수량 0 — %s 청산 주문을 내지 않는다"
            "(0주 주문은 거절되어 서킷브레이커를 오발동시킨다) reason=%s",
            strategy.id, label, reason,
        )
        _record_check(
            strategy.id,
            f"{label} 청산을 보류합니다 — 팔 수 있는 보유 수량이 0 입니다. "
            f"주문은 한 건도 나가지 않았습니다.",
            throttle_sec=300,
        )
        return False

    # S2 멱등: exit_{reason} 실행경계로 예약 — 중복이면 주문 스킵
    boundary = _cycle_boundary(strategy, f"exit_{reason}")
    exec_id = _reserve_or_skip(strategy, "SELL", boundary, qty, current_price)
    if exec_id is None:
        return False

    try:
        if ac in _STOCK_LIKE:
            res = await _call(
                broker.sell, sym, int(qty), current_price,
                "market" if strategy.use_market_exit else "limit",
            )
        elif ac == "crypto":
            if strategy.use_market_exit:
                res = await _call(broker.sell_market, sym, qty)
            else:
                res = await _call(broker.sell_limit, sym, current_price, qty)
        elif ac in ("spot", "futures"):
            res = await _call(
                broker.create_order, sym, "sell", qty, current_price,
                "market" if strategy.use_market_exit else "limit",
            )
        else:
            _finalize_execution(exec_id, res=None, ok=False)
            _record_check(
                strategy.id,
                f"{label} 매도를 보낼 수 없습니다 — 이 계좌 유형({ac})에는 "
                f"예약 매도 경로가 없습니다. 보유분은 그대로 있습니다.",
            )
            return False

        if _is_disconnect_result(res):
            # 접수 여부 불명 — submitting 유지(+메모), S3 대사가 확정. 재주문은 멱등이 차단.
            _finalize_execution(exec_id, res=res, ok=False)
            logger.warning(
                "[ScheduledStrategy #%s] exit disconnect — 접수 여부 불명(ambiguous), "
                "대사(S3) 대기 (reason=%s)", strategy.id, reason,
            )
            _audit_real_order(
                user_id=strategy.user_id, action="SELL", symbol=sym, qty=qty,
                price=current_price, order_id=None,
                result=f"AMBIGUOUS_DISCONNECT reason={reason} — 접수 여부 불명(대사 대기)",
                strategy_id=strategy.id, venue=getattr(strategy, "venue", "auto") or "auto",
            )
            _trade_log(strategy, broker, event="submit", source="scheduled", side="SELL",
                       qty=qty, price=current_price, status="ambiguous",
                       message=f"{label} — 접수 여부 불명(대사 대기)")
            # ★«거절» 이라고 단정하지 않는다★ 연결이 끊겨 증권사 응답을 못 받은 것이라
            #   접수됐을 수도 있다. 확인될 때까지 다시 주문하지 않는다는 것까지 적는다.
            _record_check(
                strategy.id,
                f"{label} 매도 주문의 접수 여부를 확인 중입니다 — 증권사 응답이 오지 "
                f"않았습니다. 확인될 때까지 같은 주문을 다시 내지 않습니다.",
            )
            return False

        # ★ 2026-07 수정: 이전엔 주문 성공 여부를 확인하지 않고 무조건 'exited'
        # 처리 → 매도 거부/실패 시에도 청산 완료로 기록되어 실포지션이 방치됐다.
        # 반드시 주문 성공을 확인한 뒤에만 청산으로 기록한다.
        _finalize_execution(exec_id, res=res, ok=_order_ok(res), broker=broker)  # acked(접수) / rejected
        if not _order_ok(res):
            msg = ""
            if res is not None and not isinstance(res, dict):
                msg = getattr(res, "message", "") or ""
            logger.warning(
                f"[ScheduledStrategy #{strategy.id}] 매도 실패 — 포지션 유지, 다음 폴링 재시도 "
                f"(reason={reason}, msg={msg})"
            )
            _audit_real_order(
                user_id=strategy.user_id, action="SELL", symbol=sym, qty=qty,
                price=current_price, order_id=None,
                result=f"FAILED reason={reason} msg={msg}",
                strategy_id=strategy.id, venue=getattr(strategy, "venue", "auto") or "auto",
            )
            _trade_log(strategy, broker, event="reject", source="scheduled", side="SELL",
                       qty=qty, price=current_price, status="FAILED",
                       message=f"{label} {_result_message(res)}")
            # 원장에는 이미 적히던 것과 **같은 원문**을 카드에도 그대로 내보낸다.
            _set_order_fail_note(strategy, res=res)
            _record_check(
                strategy.id,
                f"{label} 매도 주문이 체결되지 않아 보유분을 그대로 들고 있습니다 — "
                f"다음 점검에서 다시 시도합니다." + _order_fail_suffix(strategy),
            )
            return False

        # 실제 체결가로 손익 계산 (없으면 현재가 — ★가정임을 반드시 표기★, §178)
        exit_px, _x_confirmed, _x_src = _fill_confirmation(res, current_price, broker)
        # ★진입 체결가를 모르면 손익을 «짓지» 않는다(§178)★
        #   `entry_fill_price` 는 `default=0.0` 이고, 이 저장소에는 «체결 사실은
        #   확인됐지만 가격은 모른다» 는 상태가 명시적으로 있다
        #   (`_sync_strategy_fill` 의 `price_known = fill_price > 0` — 잔고
        #   교차확인 같은 보조 신호로 확정된 진입은 수량만 알고 가격은 0 이다).
        #   여태 이 두 줄은 그 0 을 «진입가 0원» 으로 읽어, 74,000 에 20주를
        #   청산한 행에 **실현손익 +1,480,000원**(매도대금 전부)과
        #   **수익률 +7,400,000,000,000,000%**(1e-9 로 나눈 수)를 적었다.
        #   카드·거래내역·통계 평균·장 마감 알림·홈페이지가 그 두 칸을 읽는다.
        entry_px_row = float(strategy.entry_fill_price or 0)
        pnl_measured = entry_px_row > 0
        pnl = (exit_px - entry_px_row) * qty if pnl_measured else None
        pnl_pct = (exit_px - entry_px_row) / entry_px_row * 100 if pnl_measured else None

        db = SessionLocal()
        try:
            s = db.query(ScheduledStrategy).filter(ScheduledStrategy.id == strategy.id).first()
            if s:
                # ★먼저 «앞 조각이 있었는가» 를 잡는다(§178)★ 계단(auto_hold)·분할
                #   (split_sell)이 몇 조각을 판 뒤에 손절·만료가 걸리면 **남은 전량**이
                #   이 함수로 내려온다. 여태 아래 세 칸을 그대로 덮어써서, 앞 조각에서
                #   번 돈(`realized_pnl`)과 판 수량(`exit_fill_qty`)이 행에서 지워졌다 —
                #   40주 중 20주를 74,000 에 팔아 +8만원을 번 매매가 손절로 끝나면
                #   카드·거래내역에 그 8만원이 아예 없던 일이 된다.
                #   두 조각 갈래는 이미 «더하기» 규약이므로 같은 규약을 쓴다.
                prior_pieces = (int(getattr(s, "auto_hold_level", 0) or 0)
                                + int(getattr(s, "split_sell_done", 0) or 0))
                prior_exit_qty = s.exit_fill_qty
                s.status = "exited"
                s.exit_filled_at = datetime.now(timezone.utc)
                s.exit_fill_price = exit_px
                # ★판 수량을 «재서» 적는다★ 전량청산은 여태 라우트가 `entry_fill_qty`
                #   로 대신 적어 맞았지만, 이제 세 갈래가 모두 이 칸 하나를 채운다.
                # ★판 수량은 «잰» 값이라 진입가와 무관하게 적는다★ 손익을 못 재는
                #   것과 청산이 안 된 것은 다르다 — 청산 행 자체는 그대로 남긴다.
                if prior_pieces > 0:
                    s.exit_fill_qty = float(prior_exit_qty or 0) + float(qty)
                else:
                    # ★조각을 한 번도 안 밟은 회는 한 글자도 안 달라진다★
                    s.exit_fill_qty = float(qty)
                if pnl_measured and prior_pieces > 0:
                    s.realized_pnl = (s.realized_pnl or 0) + pnl
                    # 율도 조각 갈래와 **같은 한 벌**(`_blend_exit_pct`)로 섞는다 —
                    # 마지막 조각의 율은 그 매매의 수익률이 아니다.
                    # 앞 조각을 «못 센» 옛 행(`exit_fill_qty` NULL)에서는 그 한 벌이
                    # 이 조각의 율을 그대로 돌려준다 — 남은 몫만으로 가중치를 지어내지
                    # 않는다(원액은 조각 갈래가 늘 더해 왔으므로 그대로 쌓는다).
                    blended = _blend_exit_pct(
                        prior_pct=s.realized_pnl_pct,
                        prior_exit_qty=prior_exit_qty,
                        piece_pct=pnl_pct,
                        sell_qty=float(qty),
                    )
                    if blended is not None:
                        s.realized_pnl_pct = blended
                elif pnl_measured:
                    s.realized_pnl = pnl
                    s.realized_pnl_pct = pnl_pct
                # ★못 재는 회는 두 칸을 «건드리지 않는다»★ 앞 조각이 잰 돈이
                #   행에 있으면 그대로 남고, 없으면 종전 기본값(0.0) 그대로다.
                s.exit_reason = reason
                s.exit_fill_confirmed = _x_confirmed
                s.exit_fill_source = _x_src
                db.commit()
        finally:
            db.close()
        # 빈칸만 남기지 않고 왜 못 적었는지를 고객이 읽는 자리에 적는다(§178).
        # ★이 세션이 닫힌 뒤에 부른다★ `_record_check` 는 제 세션을 따로 연다.
        if not pnl_measured:
            _record_check(
                strategy.id,
                f"{label} 청산은 체결됐지만(수량 {qty:g} · 청산가 "
                f"{exit_px:,.0f}) 실현손익은 산출하지 못했습니다 — 이 매매의 "
                f"진입 체결가가 기록되어 있지 않습니다.",
            )
        _audit_real_order(
            user_id=strategy.user_id, action="SELL", symbol=sym, qty=qty,
            price=exit_px,
            order_id=getattr(res, "order_no", None) or getattr(res, "id", None),
            result=(f"SUCCESS reason={reason} pnl={pnl:+.0f} ({pnl_pct:+.2f}%)"
                    if pnl_measured else
                    f"SUCCESS reason={reason} pnl=미산출(진입 체결가 없음)"),
            strategy_id=strategy.id, venue=getattr(strategy, "venue", "auto") or "auto",
        )
        _trade_log(strategy, broker, event="exit", source="scheduled", side="SELL",
                   qty=qty, price=current_price, filled_qty=qty, filled_price=exit_px,
                   order_no=_extract_order_no(res), status="SUCCESS",
                   message=label,
                   meta={"reason": reason, "realized_pnl": pnl, "realized_pnl_pct": pnl_pct})
        return True
    except Exception as exc:  # noqa: BLE001
        _finalize_execution(exec_id, error=exc)
        logger.warning(f"[ScheduledStrategy #{strategy.id}] exit 실패: {exc}")
        _audit_real_order(
            user_id=strategy.user_id, action="SELL", symbol=sym, qty=qty,
            price=current_price, order_id=None, result=f"ERROR: {exc}",
            strategy_id=strategy.id, venue=getattr(strategy, "venue", "auto") or "auto",
        )
        _trade_log(strategy, broker, event="fail", source="scheduled", side="SELL",
                   qty=qty, price=current_price, status="FAILED",
                   message=f"{label}: {exc}")
        _set_order_fail_note(strategy, error=exc)
        _record_check(
            strategy.id,
            f"{label} 매도 주문 중 오류가 나 보유분을 그대로 들고 있습니다 — "
            f"다음 점검에서 다시 시도합니다." + _order_fail_suffix(strategy),
        )
    return False


# ── 차수 물타기(DCA) / 절반매도 ───────────────────────────────────────────────

_KST = timezone(timedelta(hours=9))


def _kr_closed_reason(now_kst: Optional[datetime] = None) -> Optional[str]:
    """오늘(KST)이 국내 시장이 **열리지 않는 날**이면 사유, 열리는 날이면 None.

    ★왜 필요한가★ 종가매수/종가매도는 **시각으로 발동한다.** 조건이 맞기를
    기다리는 것이 아니라 15:20 이 되면 무조건 시장가를 낸다. 그런데 두 판정이
    주말만 걸렀고 **휴장일은 걸러지지 않았다.** 실측(수정 전):

        2026-09-24(목) 추석 연휴   종가매도 True · 종가매수 True
        2026-09-25(금) 추석        종가매도 True · 종가매수 True
        2026-10-09(금) 한글날      종가매도 True · 종가매수 True
        2026-12-31(목) 연말 폐장일  종가매도 True · 종가매수 True
        2027-02-08(월) 설날 연휴    종가매도 True · 종가매수 True

    엔진 루프에는 개장일 게이트가 없다(24시간 폴링). 그래서 추석 연휴 목요일
    15:20 이 되면 `sell_at_close` 를 켠 고객의 보유 포지션이 **열리지도 않은
    장에서 '종가 청산'** 된다 — 그날은 종가가 없고, `_get_current_price` 가
    돌려주는 건 연휴 전 마지막 값이다. 종가매수도 같은 자리에서 발동한다.

    ★모르는 해는 막지 않는다(§178)★ `market_holidays.is_holiday` 는 달력이
    없는 해에 False 를 돌려준다. 여기서도 그 판단을 그대로 따른다 — 모른다고
    영업일을 막으면 고객이 그날 매매를 통째로 잃는다. 지금 방향은 반대다:
    **아는 휴장일에만 주문을 내지 않는다.**
    """
    now_kst = now_kst or datetime.now(timezone.utc).astimezone(_KST)
    if now_kst.weekday() >= 5:
        return "주말"
    # 종가매수/매도는 asset_class == 'stock' (KRX·NXT) 에서만 쓰인다.
    from app.services import market_holidays
    return market_holidays.holiday_name("kr_stock", now_kst.date())


def _past_close_time_only(close_time_kst: str) -> bool:
    """**달력을 보지 않고** 시각만 본다 — 지금 KST 가 마감 시각(HH:MM) 이후인가.

    개장일 판정과 갈라 둔 이유: 휴장일에 "지금이 원래 종가매도 시각인데 오늘은
    장이 없어서 안 판다" 를 화면에 적으려면, '시각은 됐다' 와 '오늘은 연다' 를
    따로 물어야 한다. 둘을 합친 판정(`_is_past_close_kst`)만 있으면 그 두 경우가
    똑같이 False 라 **조용한 무동작**과 구분되지 않는다.
    """
    try:
        hh, mm = (close_time_kst or "15:20").split(":")
        now_kst = datetime.now(timezone.utc).astimezone(_KST)
        close_dt = now_kst.replace(hour=int(hh), minute=int(mm), second=0, microsecond=0)
        return now_kst >= close_dt
    except Exception:  # noqa: BLE001
        return False


def _within_close_time_only(close_time_kst: str, window_min: int = 15) -> bool:
    """달력을 보지 않고 시각만 본다 — [마감시각, 마감시각+window분] 안인가."""
    try:
        hh, mm = (close_time_kst or "15:20").split(":")
        now_kst = datetime.now(timezone.utc).astimezone(_KST)
        close_dt = now_kst.replace(hour=int(hh), minute=int(mm), second=0, microsecond=0)
        return close_dt <= now_kst <= (close_dt + timedelta(minutes=max(1, window_min)))
    except Exception:  # noqa: BLE001
        return False


def _is_past_close_kst(close_time_kst: str) -> bool:
    """현재 KST 시각이 장 마감 시각(HH:MM) 이후이고 **오늘이 개장일**인지. 종가매도용.
    주말·휴장일이면 False — 그날은 청산할 '종가' 가 없다."""
    if _kr_closed_reason() is not None:   # 주말·휴장일 제외
        return False
    return _past_close_time_only(close_time_kst)


def _within_close_window(close_time_kst: str, window_min: int = 15) -> bool:
    """#42 종가매수용 — 현재 KST 가 [마감시각, 마감시각+window분] 안이고 개장일인지.
    마감 직후 짧은 창에서만 매수해 늦은 시각 오매수를 방지한다.
    주말·휴장일이면 False — 그날은 매수할 '종가' 가 없다."""
    if _kr_closed_reason() is not None:
        return False
    return _within_close_time_only(close_time_kst, window_min)


def _kr_stock_closed(strategy) -> Optional[str]:
    """이 전략이 **오늘 국내 시장에 주문을 낼 수 없는** 상태면 사유, 아니면 None.

    ★왜 필요한가 — 조용한 무동작이 아니라 '거절 폭탄' 이었다★ 엔진 루프에는
    개장일 게이트가 없다(24시간 30초 폴링). 그래서 휴장일·주말에도 조건이
    맞으면 `_execute_entry`/`_execute_exit` 가 **실제로 주문을 낸다.** 증권사는
    "장 시작 전" 으로 거절하고, 엔진은 30초 뒤 똑같이 다시 낸다. 추석 연휴
    나흘이면 한 전략이 **1만 번 가까이 거절당한다.**

    그 거절이 화면에 남기는 문구는 "진입 조건은 충족했으나 주문이 체결되지
    않았습니다" 다 — 고객은 계좌·잔고·연결이 고장난 줄 안다. 진짜 이유(오늘은
    장이 열리지 않는다)는 어디에도 없다(§178: 사유 없는 실패는 장애와 구분되지
    않는다).

    ★더 나쁜 자리★ 서킷브레이커는 이 거절을 `_MARKET_CLOSED_HINTS`(한국어
    문구 목록)로 걸러 카운터를 올리지 않는다. 그 목록에 없는 문구로 거절하는
    증권사(영문 메시지·에러코드만 주는 경로)에서는 3연속 실패로 **전략이 영구
    정지**된다 — 자동 재개가 없어 고객이 알아채기 전까지 죽어 있다. 문구 대조로
    막던 것을, 애초에 주문을 내지 않는 것으로 바꾼다.

    ★코인·해외는 절대 막지 마라★ 코인은 24시간이고 미국장은 한국 공휴일과
    무관하다. `asset_class == 'stock'`(KRX·NXT) 에만 적용한다.
    ★모르는 해는 막지 않는다★ `_kr_closed_reason` 이 달력 없는 해에 None 을
    돌려주는 판단을 그대로 따른다 — 모른다고 영업일을 막으면 고객이 그날
    매매를 통째로 잃는다.
    """
    if getattr(strategy, "asset_class", None) != "stock":
        return None
    return _kr_closed_reason()


def _next_kr_open_label(now_kst: datetime, open_time, venue=None) -> str:
    """내일 이후 **처음 열리는 날**을 "MM/DD HH:MM" 으로. 모르는 해면 날짜를 빼고 말한다.

    ★§178 — 모르면 날짜를 지어내지 않는다★ 달력이 없는 해는 `is_holiday` 가
    False 를 돌려주므로 설날·추석을 개장일로 세게 된다. 그 해에 "02/08 09:00
    부터" 라고 단정하면 화면이 거짓을 말한다. 그럴 때는 "다음 개장일" 로만
    적는다 — 덜 친절하지만 틀리지 않는다.
    """
    from app.services import market_holidays
    if venue is None:
        from app.core.venues import get_venue
        venue = get_venue("krx")
    d = now_kst.date() + timedelta(days=1)
    for _ in range(30):                      # 어떤 연휴보다 길다(무한루프 방지)
        if not market_holidays.covers("kr_stock", d.year):
            return f"다음 개장일 {open_time:%H:%M}"
        if d.weekday() < 5 and not market_holidays.is_holiday("kr_stock", d):
            # 그날이 수능이면 09:00 이 아니라 10:00 에 열린다 — 오늘 시간표로
            # 내일을 말하면 한 시간을 틀린다.
            return f"{d:%m/%d} {venue.hours_on(d)[0]:%H:%M}"
        d += timedelta(days=1)
    return f"다음 개장일 {open_time:%H:%M}"


def _kr_resume_label(strategy, now_kst: Optional[datetime] = None) -> str:
    """휴장일 카드에 적을 «언제 다시 도는가» — 그 계좌 venue 의 **실제** 시간표로.

    ★왜 맨값 "09:00" 이면 안 되나 — 기본값이 09:00 이 아니다★ 휴장일 갈래는
    오래도록 `"다음 개장일 09:00 부터"` 라고 못박아 두고 있었다. 그런데 09:00 은
    **`krx` 한 곳만의** 시각이다(`venues.py`). `nxt` 와, venue 를 고르지 않은
    전략이 받는 **기본값 `auto`(SOR)** 는 둘 다 **08:00** 이다. 즉 틀리는 쪽이
    예외가 아니라 기본값이었다 — 고객은 한 시간 늦게 열린다고 알고 기다린다.
    수능일이면 `hours_on` 이 또 다르게 답한다(KRX 10:00 · NXT 프리마켓 미운영).

    ★이미 옳게 답하는 자리가 있었다★ 같은 파일의 **장중 시간대 밖** 갈래는
    `_next_kr_open_label(now, v.open_time, v)` 로 venue 시간표를 그대로 읽어
    "09/28 08:00" 처럼 **날짜까지** 말한다. 휴장일 갈래만 그 답을 안 쓰고 있었다
    — 그래서 같은 계좌가 금요일 밤엔 날짜를 말하고 토요일엔 못 말했다.
    여기서는 **새 판정을 만들지 않고** 그 자리를 그대로 부른다.

    ★§178 — 모르는 해는 날짜를 지어내지 않는다★ 달력 없는 해는
    `_next_kr_open_label` 이 날짜를 빼고 "다음 개장일 08:00" 으로만 답한다.
    그 판단을 여기서 뒤집지 않는다.

    호출부는 `_kr_stock_closed(strategy) is not None` 을 이미 통과한 자리뿐이라
    `asset_class == 'stock'` 이 보장된다(코인·미국주식은 그 가드가 None 이다).
    """
    from app.core.venues import get_venue
    v = get_venue(getattr(strategy, "venue", None) or "auto")
    now_kst = now_kst or datetime.now(timezone.utc).astimezone(_KST)
    return _next_kr_open_label(now_kst, v.open_time, v)


def _kr_offhours_note(strategy, now_kst: Optional[datetime] = None) -> Optional[str]:
    """오늘은 개장일인데 **지금이 그 전략 venue 의 접수 시간대 밖**이면 화면에
    그대로 띄울 한 줄, 시간대 안이면 ``None``.

    ★휴장일 가드로는 절반밖에 못 막았다★ `_kr_stock_closed` 는 **주말과 달력상
    휴장일만** 본다. 평일 밤에는 여전히 열려 있다고 보므로, `price_below` 가
    직전 종가로 이미 성립한 전략은 15:30~09:00 사이 17시간 30분 동안 30초마다
    주문을 내고 거절당한다 — 하루 2,000번, **연 250일**. 피해는 휴장일과 똑같다
    (㉠ "주문이 체결되지 않았습니다" 라는 오해를 부르는 문구 · ㉡ 문구 대조에
    안 걸리는 증권사에서 3연속 실패로 전략 영구 정지).

    ★★venue 로 갈라야 한다 — 09:00~15:30 으로 자르면 지금보다 나쁘다★★
    `venue` 에는 **NXT(넥스트레이드)** 가 있다. NXT 는 08:00~20:00 을 운영한다.
    KRX 시간표로 일괄로 막으면 NXT 고객의 장전·장후 매매를 **통째로 없앤다.**
    그래서 판정은 `app.core.venues` 의 venue 별 시간표를 그대로 쓴다:
        krx  09:00~15:30 · nxt 08:00~20:00 · auto(SOR) 08:00~20:00
    venue 를 모르는(=예전) 전략은 `get_venue` 가 기본값을 주지 않도록 'auto' 로
    본다 — **가장 넓은 창**이다. 막는 쪽으로 기울면 고객이 매매를 잃는다.

    ★NXT 의 10분 공백(08:50~09:00 · 15:20~15:30)은 막지 않는다★ 확인된 바깥
    경계만 막는다. 안쪽을 잘라 들어가면 얻는 것(10분치 거절)보다 잃는 것(그
    10분에 정말 접수되는 주문)이 크다.

    ★코인·해외는 절대 막지 마라★ `asset_class == 'stock'` (KRX·NXT) 에만 쓴다.
    """
    if getattr(strategy, "asset_class", None) != "stock":
        return None
    from app.core.venues import get_venue
    v = get_venue(getattr(strategy, "venue", None) or "auto")
    now_kst = now_kst or datetime.now(timezone.utc).astimezone(_KST)
    open_t, close_t, special = v.hours_on(now_kst.date())
    t = now_kst.time()
    if open_t <= t <= close_t:
        return None
    resume = (f"오늘 {open_t:%H:%M}" if t < open_t
              else _next_kr_open_label(now_kst, v.open_time, v))
    # ★그 날의 실제 시간표를 말한다★ 수능일에 "평일 09:00~15:30 입니다" 가 뜨면
    # 고객은 15:30~16:30 에 열린 장을 두고 화면이 고장난 줄 안다(§178).
    window = (f"평일 {v.open_time:%H:%M}~{v.close_time:%H:%M} 입니다"
              if not special
              else f"{special}이라 오늘은 {open_t:%H:%M}~{close_t:%H:%M} 입니다")
    return (f"장 시간 아님 — {v.name} 주문 접수는 {window}. "
            f"{resume} 부터 다시 평가합니다.")


def _us_stock_closed(strategy, now_utc: Optional[datetime] = None) -> Optional[str]:
    """미국주식 전략이 **지금 주문을 낼 수 없는** 상태면 사유, 낼 수 있으면 ``None``.

    ★국내에만 문을 달고 미국은 24시간 열어 두고 있었다★ `_kr_stock_closed` 도
    `_kr_offhours_note` 도 첫 줄이 `asset_class != 'stock'` → ``None`` 이다.
    그래서 `asset_class == 'us_stock'` 전략은 **어떤 거래시간 게이트도 통과하지
    않았다.** 실측(2026-08-27):
        · 한국시간 하루 1,440분 중 미국 정규장은 **390분** — 나머지 1,050분은 닫혀 있다.
        · 엔진은 30초 폴링이므로, `price_below` 가 직전 종가로 이미 성립한 전략
          하나가 **하루 2,100번** 주문을 내고 거절당한다. 국내 장외(하루 약
          2,000번, `88e3d00b`)와 같은 크기다.
        · 2026-09-07 Labor Day · 11-26 Thanksgiving Day 같은 미국 휴장일은 통째로.
    피해도 국내와 똑같다 — ㉠ 화면에 남는 문구는 "진입 조건은 충족했으나 주문이
    체결되지 않았습니다" 뿐이라 고객은 계좌·잔고·연결이 고장난 줄 안다(§178).
    ㉡ 서킷브레이커가 `_MARKET_CLOSED_HINTS`(한국어 문구 목록)로 못 거르는 응답
    에서는 3연속 실패로 **전략이 영구 정지**된다 — 자동 재개가 없다.

    ★프리마켓·애프터마켓을 잃지 않는가 — 잃지 않는다★ 해외 주문 어댑터
    (`app/adapters/kis_overseas_broker.py`)는 정규장 TR(`TTTT1002U` 매수 /
    `TTTT1006U` 매도, 모의 `VTTT…`) 하나만 쓴다. 주간거래(데이마켓) TR 이 없어
    정규장 밖에서 접수되는 경로가 **애초에 없다.** 막아서 사라지는 매매가 없다.
    (NXT 때와 달리 넓혀 둘 창이 없다 — 그래서 정규장 경계로 자른다.)

    ★판정은 `market_hours` 에 맡긴다★ 서머타임 전환과 미국 휴장일을 **미국 동부
    날짜**로 보는 처리가 이미 거기 있다. 달력이 없는 해는 `is_holiday` 가 False 라
    **영업일을 막지 않는다** — 모른다고 고객 매매를 없애지 않는다는 원칙 그대로다.
    """
    if getattr(strategy, "asset_class", None) != "us_stock":
        return None
    from app.services import market_holidays, market_hours

    now_utc = (now_utc or datetime.now(timezone.utc)).astimezone(timezone.utc)
    sess = market_hours.session("us_stock", now_utc)
    if sess.is_open:
        return None

    off = market_hours.us_eastern_offset_hours(now_utc)
    et = now_utc.astimezone(timezone(timedelta(hours=off)))
    holiday = market_holidays.holiday_name("us_stock", et.date())
    early = market_holidays.early_close("us_stock", et.date())
    if holiday:
        head = f"미국 증시 휴장 — {holiday}"
    elif early:
        # ★'09:30~16:00 입니다' 라고 하면 고객은 화면이 고장난 줄 안다★ 그 날은
        #   실제로 13:00 에 닫혔다 — 왜 닫혔는지를 말해야 사유가 사유 노릇을 한다.
        head = (f"미국장 조기폐장 — {early[0]}이라 "
                f"{early[1] // 60:02d}:{early[1] % 60:02d}(미국 동부)에 마감했습니다")
    else:
        head = "미국장 시간 아님 — 미국 정규장은 평일 09:30~16:00(미국 동부)입니다"
    resume = (f"한국시간 {sess.next_open:%m/%d %H:%M}" if sess.next_open
              else "다음 개장")
    return f"{head}. {resume} 부터 다시 평가합니다."


def _live_order_unsupported_note(strategy) -> Optional[str]:
    """이 자산군이 **실주문 자체를 아직 못 보내는** 상태면 사유, 보낼 수 있으면 ``None``.

    ★여기는 '거절 폭탄' 이 아니었다 — 더 조용하고 더 나쁜 자리였다★
    국내 선물·옵션(`kr_futures`·`kr_options`)은 증권사까지 주문이 **나가지도
    않는다.** `kis_derivatives_broker._LIVE_ORDER_ENABLED=False` 라 어댑터가
    POST 전에 막고 `success=False, "선물옵션 실주문 미검증 — …(주문 미전송)"` 을
    돌려준다(§178 — 가짜 체결을 만들지 않는 것은 옳다).

    문제는 **그 다음**이다. 엔진은 그 실패를 `rejected` 로 원장에 적고
    `_apply_circuit_breaker` 를 +1 한다. 그런데 그 문구에는
    `_MARKET_CLOSED_HINTS`("휴장"·"거래시간"·"market closed" …) 가 **하나도 없다**
    — '장이 아니라서' 가 아니라 '전략이 고장나서' 로 세어진다. 30초 폴링이므로
    조건이 성립한 순간부터 **약 90초 만에 3연속 실패**로 CB 가 터지고,
    `status='paused'` · `exit_reason='circuit_breaker'` 가 된다. **자동 재개는
    없다**(수동 재개만 — 법적/안전 설계).

    그래서 고객이 실제로 겪는 것은 이렇다. 등록 화면은
    `LIVE_ORDER_UNSUPPORTED` 로 "조건 감시·기록은 동작하지만 주문은 나가지
    않습니다" 라고 **약속한다.** 하지만 조건이 처음 맞는 순간 전략은 90초 만에
    통째로 정지하고, 화면에 남는 사유는 '서킷브레이커' 다 — 감시도 기록도
    그때부터 멈춘다. **약속이 지켜지지 않았고, 사유는 고장으로 표시됐다.**

    막는 것은 주문 시도뿐이다 — 시세 조회·고가 갱신·점검 기록은 그대로 돈다.
    ★실주문이 켜지면 이 문은 저절로 열린다★ 판정은 어댑터의 마스터 스위치를
    직접 읽는다. 상수를 복제해 두면 스위치를 켠 뒤에도 여기가 계속 막는다.
    ★다른 자산군은 절대 막지 마라★ 주식·미국주식·코인·현물·선물(해외)은 실주문
    경로가 살아 있다 — `LIVE_ORDER_UNSUPPORTED` 에 있는 자산군만 본다.
    """
    from app.api.routes.scheduled_strategy import LIVE_ORDER_UNSUPPORTED

    ac = getattr(strategy, "asset_class", None)
    note = LIVE_ORDER_UNSUPPORTED.get(ac)
    if not note:
        return None
    if ac in ("kr_futures", "kr_options"):
        # 마스터 스위치가 켜졌으면 막을 이유가 없다(실주문이 실제로 나간다).
        try:
            from app.adapters import kis_derivatives_broker as _deriv
            if getattr(_deriv, "_LIVE_ORDER_ENABLED", False):
                return None
        except Exception:  # noqa: BLE001 — 어댑터를 못 읽으면 '미지원' 쪽이 안전하다
            pass
    return note


def _weighted_avg(prev_avg: float, prev_qty: float, fill_px: float, add_qty: float) -> float:
    """가중평균 평단가. 물타기 시 (기존평단×기존수량 + 체결가×추가수량) / 총수량.

    ★앞 조각 평단을 모르면 «지어내지» 않는다 — 0.0(= 미산출)을 돌려준다(§178)★
        이 저장소에는 «체결 사실은 확인됐지만 가격은 모른다» 는 상태가 명시적으로
        있다(`_sync_strategy_fill` 의 `price_known = fill_price > 0` — 잔고 교차확인
        같은 보조 신호로 확정된 진입은 수량만 알고 가격은 0 이다).
        여태 이 함수는 `prev_avg or fill_px` 로 **그 0 자리에 이번 체결가를 끼워
        넣었다.** 10주(평단 미확인)에 5주를 물타면 평단이 «2차 체결가» 로 적히고,
        그 행은 이후 `entry_fill_price > 0` 이라 **«잰 행» 처럼 보인다** — 전량청산
        (`a5295b1c1`)·절반매도(`cddfe5d30`)·계단(`3a123d47d`)·분할매도(`83e0e5494`)
        가 세운 `entry_px > 0` 가드가 전부 **통과해**, 지어낸 평단으로 낸 손익이
        고객 카드·거래내역·통계·장 마감 알림에 «잰 값» 으로 적힌다.
        못 재면 0 을 유지한다 — 그러면 그 가드들이 종전대로 「산출 안 됨」 을 적는다.
    """
    prev_qty = prev_qty or 0
    add_qty = add_qty or 0
    new_qty = prev_qty + add_qty
    if new_qty <= 0:
        return fill_px
    if prev_qty <= 0:
        # 앞 조각이 없다 — 이번 체결가가 곧 평단이다(가정이 아니라 사실).
        return fill_px
    if (prev_avg or 0) <= 0:
        return 0.0
    return (prev_avg * prev_qty + fill_px * add_qty) / new_qty


def _dca_should_add(strategy: ScheduledStrategy, current_price: float) -> bool:
    """다음 차수 진입 조건: DCA 활성 + 남은 차수 있음 + 직전 체결가 대비 drop% 하락."""
    if (strategy.dca_max_tiers or 1) <= 1 or (strategy.dca_drop_pct or 0) <= 0:
        return False
    if (strategy.dca_current_tier or 0) >= (strategy.dca_max_tiers or 1):
        return False
    base = strategy.dca_last_fill_price or strategy.entry_fill_price
    if base <= 0:
        return False
    trigger = base * (1 - strategy.dca_drop_pct / 100.0)
    return current_price <= trigger


async def _execute_dca_add(strategy: ScheduledStrategy, broker, current_price: float) -> bool:
    """추가 차수 매수(물타기). 체결 시 평단가/수량/차수 갱신."""
    # 정지 3종 문지기(매수정지·매매정지에서 막힘) — 막히면 주문도 상태 변경도 없다.
    if _halt_gate(strategy, "buy"):
        return False
    ac = strategy.asset_class
    sym = strategy.symbol
    tier = (strategy.dca_current_tier or 1)          # 현재까지 체결된 차수
    # 다음 차수 크기 = entry_size × 배수^(현재차수)  (2차 = 배수^1, 3차 = 배수^2 ...)
    # 라이센스 만료 시 추가매수 차단 — 물타기는 차수마다 금액이 커져 피해가 더 크다.
    if _expired_blocks_buy(strategy, f"{tier + 1}차 추가매수"):
        return False
    if _license_blocks_buy(strategy, broker, sym, f"{tier + 1}차 추가매수"):
        return False
    # 고객이 읽는 이름 한 벌 — 알림 제목(`➕ 물타기 {n}차 체결`)과 같은 낱말이다.
    tier_label = f"물타기 {tier + 1}차"
    mult = (strategy.dca_multiplier or 1.0) ** tier
    size_value = strategy.entry_size_value * mult
    qty = await _calc_qty(strategy, broker, ac, current_price, size_value)
    if qty <= 0:
        _record_qty_zero(strategy, f"{tier + 1}차 추가매수")
        return False
    if _limit_blocks_buy(strategy, broker, qty, current_price, f"{tier + 1}차 추가매수"):
        return False
    # S2 멱등: 차수별 고유 실행경계 dca_t{n} 예약 — 중복이면 주문 스킵
    boundary = _cycle_boundary(strategy, f"dca_t{tier + 1}")
    exec_id = _reserve_or_skip(strategy, "BUY", boundary, qty, current_price)
    if exec_id is None:
        return False
    try:
        res, ok, fill_px = await _place_buy(broker, ac, sym, qty, current_price,
                                            credit=bool(getattr(strategy, "use_credit", False)))
        if _is_disconnect_result(res):
            # 접수 여부 불명 — submitting 유지(+메모), S3 대사가 확정.
            _finalize_execution(exec_id, res=res, ok=False)
            _audit_real_order(
                user_id=strategy.user_id, action="BUY", symbol=sym, qty=qty,
                price=current_price, order_id=None,
                result=f"AMBIGUOUS_DISCONNECT dca_tier={tier + 1} — 접수 여부 불명(대사 대기)",
                strategy_id=strategy.id, venue=getattr(strategy, "venue", "auto") or "auto",
            )
            _trade_log(strategy, broker, event="submit", source="dca", side="BUY",
                       qty=qty, price=current_price, status="ambiguous",
                       message=f"{tier_label} — 접수 여부 불명(대사 대기)")
            return False
        _finalize_execution(exec_id, res=res, ok=ok, broker=broker)  # acked(접수) / rejected
        if res is None or not ok:
            _audit_real_order(
                user_id=strategy.user_id, action="BUY", symbol=sym, qty=qty,
                price=current_price, order_id=None,
                result=f"FAILED dca_tier={tier + 1}",
                strategy_id=strategy.id, venue=getattr(strategy, "venue", "auto") or "auto",
            )
            _trade_log(strategy, broker, event="reject", source="dca", side="BUY",
                       qty=qty, price=current_price, status="FAILED",
                       message=f"{tier_label} {_result_message(res)}")
            return False
        # 가중평균 평단가 갱신
        db = SessionLocal()
        try:
            s = db.query(ScheduledStrategy).filter(ScheduledStrategy.id == strategy.id).first()
            if s:
                prev_qty = s.entry_fill_qty or 0
                # ★`or fill_px` 를 걷어냈다★ 앞 차수 평단이 0(미확인)인데 이번
                #   체결가를 끼워 넣으면 그 행이 «잰 행» 으로 둔갑한다
                #   (`_weighted_avg` 주석).
                s.entry_fill_price = _weighted_avg(s.entry_fill_price or 0.0, prev_qty, fill_px, qty)
                s.entry_fill_qty = prev_qty + qty
                s.dca_current_tier = tier + 1
                s.dca_last_fill_price = fill_px
                db.commit()
                # 로컬 객체도 최신화(같은 폴링 내 후속 매도 판정 정확)
                strategy.entry_fill_price = s.entry_fill_price
                strategy.entry_fill_qty = s.entry_fill_qty
                strategy.dca_current_tier = s.dca_current_tier
                strategy.dca_last_fill_price = s.dca_last_fill_price
        finally:
            db.close()
        # ★평단을 못 잰 회에는 수를 적지 않는다(§178)★ 아래 세 자리(감사 로그 ·
        #   원장 meta · 고객 알림)가 여태 `0.0000` 을 «평단» 이라 적었다.
        avg_known = (strategy.entry_fill_price or 0) > 0
        avg_text = f"{strategy.entry_fill_price:.4f}" if avg_known else "산출 안 됨(앞 차수 진입가 미확인)"
        _audit_real_order(
            user_id=strategy.user_id, action="BUY", symbol=sym, qty=qty, price=fill_px,
            order_id=getattr(res, "order_no", None) or getattr(res, "id", None),
            result=f"SUCCESS dca_tier={tier + 1}/{strategy.dca_max_tiers} avg={avg_text}",
            strategy_id=strategy.id, venue=getattr(strategy, "venue", "auto") or "auto",
        )
        _trade_log(strategy, broker, event="dca", source="dca", side="BUY",
                   qty=qty, price=current_price, filled_qty=qty, filled_price=fill_px,
                   order_no=_extract_order_no(res), status="SUCCESS",
                   meta={"dca_tier": tier + 1,
                         "avg_price": strategy.entry_fill_price if avg_known else None})
        if not avg_known:
            # 매수는 나갔다 — 그런데 평단을 모르면 익절·손절 판정이 서지 않는다
            # (`_check_exit_condition` 이 `entry_fill_price <= 0` 에서 돌아선다).
            # 종전에는 지어낸 평단으로 그 판정이 «섰고», 그래서 남의 가격으로 익절·
            # 손절이 걸렸다. 이제 안 서므로 **그 사실을 고객이 읽을 자리에 적는다.**
            _record_check(
                strategy.id,
                f"물타기 {tier + 1}차는 체결됐지만 앞 차수 진입 체결가가 확인되지 "
                "않아 평단을 산출하지 못했습니다 — 평단이 없으면 익절·손절 조건이 "
                "판정되지 않습니다. 증권사·거래소 앱에서 보유 평단을 직접 확인해 "
                "주세요.",
            )
        await _notify(
            f"➕ 물타기 {tier + 1}차 체결 — {strategy.symbol_name or strategy.symbol}",
            f"체결가 {fill_px:.4f} · 수량 {qty:.6f}\n평단 {avg_text} · "
            f"총수량 {strategy.entry_fill_qty:.6f}\n전략 #{strategy.id}",
            user_id=strategy.user_id,
        )
        return True
    except Exception as exc:  # noqa: BLE001
        _finalize_execution(exec_id, error=exc)
        logger.warning(f"[ScheduledStrategy #{strategy.id}] DCA {tier + 1}차 실패: {exc}")
        _trade_log(strategy, broker, event="fail", source="dca", side="BUY",
                   qty=qty, price=current_price, status="FAILED",
                   message=f"{tier_label}: {exc}")
        return False


async def _execute_half_sell(strategy: ScheduledStrategy, broker, current_price: float) -> bool:
    """절반매도(target_gravity) — 보유의 절반을 시장/지정가 매도. 나머지는 계속 보유."""
    # 정지 3종 문지기(매도정지·매매정지에서 막힘) — 막히면 주문도 상태 변경도 없다.
    if _halt_gate(strategy, "sell"):
        return False
    ac = strategy.asset_class
    sym = strategy.symbol
    total = strategy.entry_fill_qty or 0
    sell_qty = int(total / 2) if ac in _STOCK_LIKE else total / 2
    # ★«영영 못 나간다» 와 «이번엔 막혔다» 를 가르는 한 칸★ 호출부는 이 칸이 True 일
    #   때만 아래 익절·손절 평가로 내려간다. 거절·예외·접수불명·멱등 스킵은 False 로
    #   남아 그대로 return 된다 — 통과시키면 절반매도가 거절된 바로 뒤에 전량 청산이
    #   나간다. 지난 사이클 값이 남지 않도록 **먼저 지운다**.
    setattr(strategy, "_half_sell_qty_zero", False)
    if sell_qty <= 0:
        # ★여기는 «계단 마감» 이 아니라 그냥 멈춤이다★ 같은 꼴의 수량 0 이 셋인데
        #   둘은 어디론가 간다 — 자동보유선(`_execute_auto_hold_scale`)은 전량 청산으로
        #   내려가고, 분할매도(`_split_sell_tranche`)는 마감 처리로 내려간다. 절반매도만
        #   아무 데도 안 가고 `return False` 하는데, 부르는 쪽은 그 False 를 보지 않고
        #   `return` 한다 — 주문은 한 건도 안 나가고 카드는 직전 점검 문장 그대로다.
        #   `half_sold` 도 False 로 남아 **다음 사이클에 똑같이 조용히 멈춘다.**
        # ★증권사 탓으로 적지 않는다★ 여기는 증권사에게 물어보기도 전이다 —
        #   수량이 0 인 것은 우리 쪽 계산 결과이므로 원문(`_order_fail_suffix`)을
        #   붙이지 않는다. 붙이면 고객이 증권사에 헛되이 문의한다.
        # ★같은 말을 30초마다 다시 쓰지 않는다★ 위 주석이 적은 대로 이 갈래는
        #   「다음 사이클에 똑같이 조용히 멈춘다」 — 즉 보유가 늘 때까지 **영영**
        #   글자 하나까지 같은 문장을 다시 쓴다(전략 하나당 하루 약 2,880회 DB 쓰기).
        #   형제 갈래(보유0 전량청산 `ad798f1f2`)는 이미 눌러 두었는데 여기 둘만
        #   빠져 있었다. 문장이 달라지면(보유 수량이 바뀌면) 즉시 쓴다.
        if total <= 0:
            _record_check(
                strategy.id,
                "절반매도 보류 — 팔 수 있는 보유 수량이 0 입니다.",
                throttle_sec=300,
            )
        else:
            unit = "계약" if ac in ("kr_futures", "kr_options") else "주"
            # 보유는 있는데 절반이 1{unit} 에 못 미치는 경우 — 이 전략의 절반매도는
            # 수량이 늘기 전까지 **영영 나갈 수 없다**. 그래서 익절·손절만이라도
            # 평가되도록 호출부에 알린다(아래 `_evaluate_one` 2) 갈래).
            setattr(strategy, "_half_sell_qty_zero", True)
            _record_check(
                strategy.id,
                f"절반매도 보류 — 보유 {total:g}{unit}의 절반이 1{unit}에 못 미쳐 "
                f"0{unit}가 됩니다. 절반매도는 나가지 않지만 익절·손절은 계속 "
                f"감시합니다.",
                throttle_sec=300,
            )
        return False
    # S2 멱등: half_sell 실행경계 예약 — 중복이면 주문 스킵
    boundary = _cycle_boundary(strategy, "half_sell")
    exec_id = _reserve_or_skip(strategy, "SELL", boundary, sell_qty, current_price)
    if exec_id is None:
        return False
    # 지난 사이클의 사유가 이번 실패에 붙으면 화면이 거짓말을 한다(§178).
    setattr(strategy, "_order_fail_note", "")
    try:
        if ac in _STOCK_LIKE:
            res = await _call(broker.sell, sym, int(sell_qty), current_price,
                              "market" if strategy.use_market_exit else "limit")
        elif ac == "crypto":
            res = (await _call(broker.sell_market, sym, sell_qty) if strategy.use_market_exit
                   else await _call(broker.sell_limit, sym, current_price, sell_qty))
        elif ac in ("spot", "futures"):
            res = await _call(broker.create_order, sym, "sell", sell_qty, current_price,
                              "market" if strategy.use_market_exit else "limit")
        else:
            _finalize_execution(exec_id, res=None, ok=False)
            _record_check(
                strategy.id,
                f"절반매도 주문을 보낼 수 없습니다 — 이 계좌 유형({ac})에는 예약 매도 "
                f"경로가 없습니다. 보유분은 그대로 있습니다.",
            )
            return False
        if _is_disconnect_result(res):
            # 접수 여부 불명 — submitting 유지(+메모), S3 대사가 확정. 재주문은 멱등이 차단.
            _finalize_execution(exec_id, res=res, ok=False)
            logger.warning(
                "[ScheduledStrategy #%s] 절반매도 disconnect — 접수 여부 불명(ambiguous), "
                "대사(S3) 대기", strategy.id,
            )
            _trade_log(strategy, broker, event="submit", source="half_sell", side="SELL",
                       qty=sell_qty, price=current_price, status="ambiguous",
                       message="절반매도 — 접수 여부 불명(대사 대기)")
            # ★«거절» 이라고 단정하지 않는다★ 응답을 못 받았을 뿐 접수됐을 수도 있다.
            _record_check(
                strategy.id,
                "절반매도 주문의 접수 여부를 확인 중입니다 — 증권사 응답이 오지 "
                "않았습니다. 확인될 때까지 같은 주문을 다시 내지 않습니다.",
            )
            return False
        _finalize_execution(exec_id, res=res, ok=_order_ok(res), broker=broker)  # acked(접수) / rejected
        if not _order_ok(res):
            _trade_log(strategy, broker, event="reject", source="half_sell", side="SELL",
                       qty=sell_qty, price=current_price, status="FAILED",
                       message=_result_message(res))
            # 원장에 이미 적히던 것과 **같은 원문**을 카드에도 그대로 내보낸다.
            _set_order_fail_note(strategy, res=res)
            _record_check(
                strategy.id,
                "절반매도 주문이 체결되지 않아 보유분을 그대로 들고 있습니다 — "
                "다음 점검에서 다시 시도합니다." + _order_fail_suffix(strategy),
            )
            return False
        fill_px = _fill_price(res, current_price)
        # ★진입 체결가를 모르면 손익을 «짓지» 않는다(§178)★
        #   앞 회차(`a5295b1c1`)가 전량청산(`_execute_exit`)에서 닫은 것과 같은
        #   병이다. `entry_fill_price` 는 `default=0.0` 이고 «체결 사실은 확인됐지만
        #   가격은 모른다» 는 상태가 이 저장소에 명시적으로 있다
        #   (`_sync_strategy_fill` 의 `price_known = fill_price > 0`).
        #   여태 아래 한 줄은 그 0 을 «진입가 0원» 으로 읽어, 74,000 에 10주를 판
        #   행의 `realized_pnl` 에 **매도대금 전부(+740,000원)** 를 더했다 — 그 칸을
        #   카드·거래내역·통계 평균·장 마감 알림이 읽고, 체결 알림 본문에도 그 수가
        #   그대로 박혀 나갔다. 못 재면 그 칸을 **건드리지 않는다.**
        entry_px_row = float(strategy.entry_fill_price or 0)
        pnl_measured = entry_px_row > 0
        realized = (fill_px - entry_px_row) * sell_qty if pnl_measured else None
        db = SessionLocal()
        try:
            s = db.query(ScheduledStrategy).filter(ScheduledStrategy.id == strategy.id).first()
            if s:
                # ★판 수량은 «잰» 값이라 진입가와 무관하게 적는다★ 손익을 못 재는
                #   것과 매도가 안 된 것은 다르다 — 여기서 차감을 건너뛰면 다음
                #   사이클이 같은 절반을 또 판다.
                s.entry_fill_qty = (s.entry_fill_qty or 0) - sell_qty
                s.half_sold = True
                if pnl_measured:
                    s.realized_pnl = (s.realized_pnl or 0) + realized
                db.commit()
                strategy.entry_fill_qty = s.entry_fill_qty
                strategy.half_sold = True
        finally:
            db.close()
        # 빈칸만 남기지 않고 왜 못 적었는지를 고객이 읽는 자리에 적는다(§178).
        # ★이 세션이 닫힌 뒤에 부른다★ `_record_check` 는 제 세션을 따로 연다.
        if not pnl_measured:
            _record_check(
                strategy.id,
                f"절반매도는 체결됐지만(수량 {sell_qty:g} · 청산가 {fill_px:,.0f}) "
                f"실현손익은 산출하지 못했습니다 — 이 매매의 진입 체결가가 기록되어 "
                f"있지 않습니다. 잔여 보유는 계속 감시합니다.",
            )
        _audit_real_order(
            user_id=strategy.user_id, action="SELL", symbol=sym, qty=sell_qty, price=fill_px,
            order_id=getattr(res, "order_no", None) or getattr(res, "id", None),
            result=(f"SUCCESS half_sell pnl={realized:+.0f}" if pnl_measured
                    else "SUCCESS half_sell pnl=미산출(진입 체결가 없음)"),
            strategy_id=strategy.id, venue=getattr(strategy, "venue", "auto") or "auto",
        )
        _trade_log(strategy, broker, event="half_sell", source="half_sell", side="SELL",
                   qty=sell_qty, price=current_price, filled_qty=sell_qty, filled_price=fill_px,
                   order_no=_extract_order_no(res), status="SUCCESS",
                   meta={"realized_pnl": realized})
        await _notify(
            f"½ 절반매도 체결 — {strategy.symbol_name or strategy.symbol}",
            f"청산가 {fill_px:.4f} · 수량 {sell_qty:.6f} · "
            + (f"실현 {realized:+,.0f}" if pnl_measured
               else "실현손익 산출 안 됨(진입 체결가 없음)")
            + f"\n잔여 {strategy.entry_fill_qty:.6f} 보유 계속 · 전략 #{strategy.id}",
            user_id=strategy.user_id,
        )
        return True
    except Exception as exc:  # noqa: BLE001
        _finalize_execution(exec_id, error=exc)
        logger.warning(f"[ScheduledStrategy #{strategy.id}] 절반매도 실패: {exc}")
        _trade_log(strategy, broker, event="fail", source="half_sell", side="SELL",
                   qty=sell_qty, price=current_price, status="FAILED", message=str(exc))
        _set_order_fail_note(strategy, error=exc)
        _record_check(
            strategy.id,
            "절반매도 주문 중 오류가 나 보유분을 그대로 들고 있습니다 — "
            "다음 점검에서 다시 시도합니다." + _order_fail_suffix(strategy),
        )
        return False


async def _execute_auto_hold_scale(strategy: ScheduledStrategy, broker, current_price: float, level: int) -> bool:
    """#8 자동보유선 — 이번 레벨 도달 → 남은 보유의 scale% 부분매도 + auto_hold_level 증가.
    (절반매도와 동일 실행 패턴. 레벨별 멱등 경계로 중복주문 방지.)"""
    # 정지 3종 문지기(매도정지·매매정지에서 막힘) — 막히면 주문도 상태 변경도 없다.
    if _halt_gate(strategy, "sell"):
        return False
    ac = strategy.asset_class
    sym = strategy.symbol
    remaining = strategy.entry_fill_qty or 0
    scale = max(0.0, min(100.0, float(getattr(strategy, "auto_hold_scale_pct", 30.0) or 30.0)))
    raw = remaining * scale / 100.0
    sell_qty = int(raw) if ac in _STOCK_LIKE else raw
    if sell_qty <= 0:
        # 남은 수량이 1주 미만 등으로 부분매도 불가 → 전량 청산으로 마무리(계단 종료)
        ok = await _execute_exit(strategy, broker, current_price, "auto_hold_final")
        if ok:  # I-3: 청산 성공 시 고점 정리 + 반복매매 재무장(안 하면 사이클이 조용히 죽음)
            _high_prices.pop(strategy.id, None)
            await _maybe_recurse(strategy, current_price)
        return ok
    boundary = _cycle_boundary(strategy, f"auto_hold_{level}")
    exec_id = _reserve_or_skip(strategy, "SELL", boundary, sell_qty, current_price)
    if exec_id is None:
        return False
    # 지난 사이클의 사유가 이번 실패에 붙으면 화면이 거짓말을 한다(§178).
    setattr(strategy, "_order_fail_note", "")
    try:
        if ac in _STOCK_LIKE:
            res = await _call(broker.sell, sym, int(sell_qty), current_price,
                              "market" if strategy.use_market_exit else "limit")
        elif ac == "crypto":
            res = (await _call(broker.sell_market, sym, sell_qty) if strategy.use_market_exit
                   else await _call(broker.sell_limit, sym, current_price, sell_qty))
        elif ac in ("spot", "futures"):
            res = await _call(broker.create_order, sym, "sell", sell_qty, current_price,
                              "market" if strategy.use_market_exit else "limit")
        else:
            _finalize_execution(exec_id, res=None, ok=False)
            _record_check(
                strategy.id,
                f"자동보유선 {level+1}단계 부분매도 주문을 보낼 수 없습니다 — 이 계좌 "
                f"유형({ac})에는 예약 매도 경로가 없습니다. 보유분은 그대로 있습니다.",
            )
            return False
        if _is_disconnect_result(res):
            _finalize_execution(exec_id, res=res, ok=False)
            _trade_log(strategy, broker, event="submit", source="auto_hold", side="SELL",
                       qty=sell_qty, price=current_price, status="ambiguous",
                       message=f"자동보유선 {level+1}단계 부분매도 — 접수 여부 불명(대사 대기)")
            # ★«거절» 이라고 단정하지 않는다★ 응답을 못 받았을 뿐 접수됐을 수도 있다.
            _record_check(
                strategy.id,
                f"자동보유선 {level+1}단계 부분매도 주문의 접수 여부를 확인 중입니다 — "
                "증권사 응답이 오지 않았습니다. 확인될 때까지 같은 주문을 다시 내지 않습니다.",
            )
            return False
        _finalize_execution(exec_id, res=res, ok=_order_ok(res), broker=broker)
        if not _order_ok(res):
            _trade_log(strategy, broker, event="reject", source="auto_hold", side="SELL",
                       qty=sell_qty, price=current_price, status="FAILED", message=_result_message(res))
            # 원장에 이미 적히던 것과 **같은 원문**을 카드에도 그대로 내보낸다.
            _set_order_fail_note(strategy, res=res)
            _record_check(
                strategy.id,
                f"자동보유선 {level+1}단계 부분매도 주문이 체결되지 않아 보유분을 그대로 "
                "들고 있습니다 — 목표가도 그대로입니다. 다음 점검에서 다시 시도합니다."
                + _order_fail_suffix(strategy),
            )
            return False
        # ★가정가인지 확정가인지를 같이 받는다(§178)★ 값 자체는 `_fill_price` 와
        #   같고(확정 못 하면 같은 fallback), «확정 여부» 를 아래 청산 행에 적는다.
        fill_px, x_confirmed, x_src = _fill_confirmation(res, current_price, broker)
        # ★진입 체결가를 모르면 손익을 «짓지» 않는다(§178)★
        #   앞 두 회차가 전량청산(`a5295b1c1`)·절반매도(`cddfe5d30`)에서
        #   닫은 것과 같은 병이다. `entry_fill_price` 는 `default=0.0` 이고
        #   «체결 사실은 확인됐지만 가격은 모른다» 는 상태가 명시적으로 있다
        #   (`_sync_strategy_fill` 의 `price_known = fill_price > 0`).
        #   여태 아래 한 줄은 그 0 을 «진입가 0원» 으로 읽어 매도대금 전부를
        #   `realized_pnl` 에 더했다 — 계단은 ★계단마다 다시 불리므로 조각
        #   수만큼 부풀었다.★ 못 재면 그 칸을 건드리지 않는다.
        #   (율·`realized_pnl_pct` 는 이미 `entry_px_row > 0` 가드가 있었다.)
        entry_px_mem = float(strategy.entry_fill_price or 0)
        pnl_measured = entry_px_mem > 0
        realized = (fill_px - entry_px_mem) * sell_qty if pnl_measured else None
        exhausted = False
        db = SessionLocal()
        try:
            s = db.query(ScheduledStrategy).filter(ScheduledStrategy.id == strategy.id).first()
            if s:
                # ★바꾸기 전의 두 값을 먼저 잡는다★ 아래 수익률 계산이 이 둘을 본다.
                #   `prior_exit_qty is None` = 이 사이클에서 아직 한 조각도 안 판 행.
                prior_level = int(getattr(s, "auto_hold_level", 0) or 0)
                prior_exit_qty = s.exit_fill_qty
                s.entry_fill_qty = (s.entry_fill_qty or 0) - sell_qty
                s.auto_hold_level = prior_level + 1
                # ★판 수량·계단은 «잰» 값이라 진입가와 무관하게 적는다★ 손익을 못
                #   재는 것과 매도가 안 된 것은 다르다 — 여기서 차감을 건너뛰면 다음
                #   사이클이 같은 계단을 또 판다.
                if pnl_measured:
                    s.realized_pnl = (s.realized_pnl or 0) + realized
                # ★계단도 조각마다 더한다★ 분할매도와 같은 규약이다.
                s.exit_fill_qty = float(s.exit_fill_qty or 0) + float(sell_qty)
                # ★계단 수익률을 조각마다 «수량 가중평균» 으로 적는다(§178)★
                #   여태 계단 갈래는 `realized_pnl`(원액)만 더하고 율은 기본값 0.0 에
                #   머물러, 벌었는데도 카드·거래내역·통계·카페24 가 「0.00%」 로 적었다.
                #   조각마다 체결가가 다르므로 «마지막 조각의 율» 은 계단에선 틀린 수다.
                #   판 수량으로 가중해 평균을 낸다 — 진입가 하나에서 갈라져 나온 조각들이라
                #   이 평균은 `realized_pnl / (진입가 × 판 수량 합)` 과 같은 값이다.
                entry_px_row = float(s.entry_fill_price or 0)
                # ★못 재는 회는 안 적는다★ ⑴ 진입가가 없으면 분모가 없다.
                #   ⑵ `exit_fill_qty` 칸이 생기기 전에 이미 계단을 밟던 행(NULL 인데
                #      단계는 1 이상)은 **앞 조각들을 한 번도 못 세었다** — 남은 조각만으로
                #      낸 율을 그 매매의 수익률이라 적으면 과장이 된다. 종전(0.0) 그대로 둔다.
                straddled = prior_exit_qty is None and prior_level > 0
                if entry_px_row > 0 and sell_qty > 0 and not straddled:
                    blended = _blend_exit_pct(
                        prior_pct=s.realized_pnl_pct,
                        prior_exit_qty=prior_exit_qty,
                        piece_pct=(fill_px - entry_px_row) / entry_px_row * 100,
                        sell_qty=sell_qty,
                    )
                    if blended is not None:
                        s.realized_pnl_pct = blended
                # I-2: 잔량 소진(주식 0 이하 / 코인 dust)이면 계단 종료 → exited 전이.
                #   (안 하면 다음 폴링부터 sell_qty=0 반복 주문 → 거부 3회 → 오해성 서킷브레이커)
                rem = s.entry_fill_qty or 0
                exhausted = (rem <= 0) if ac in _STOCK_LIKE else (rem <= 1e-8)
                if exhausted:
                    s.entry_fill_qty = 0
                    s.status = "exited"
                    s.exit_reason = "auto_hold_done"
                    s.exit_filled_at = datetime.now(timezone.utc)
                    # ★계단이 끝난 회의 청산 «체결가» 를 적는다★ 안 적으면 체결 목록
                    #   라우트가 `exit_fill_price > 0` 에서 이 청산을 통째로 버려
                    #   (`api/routes/instances.py`) 고객 눈에 **없던 일**이 된다 —
                    #   0 으로 찍히는 것이 아니라 세 화면에서 행 자체가 사라진다.
                    #   적는 값은 «마지막 조각» 의 체결가다(분할매도와 같은 규약).
                    s.exit_fill_price = fill_px
                    s.exit_fill_confirmed = x_confirmed
                    s.exit_fill_source = x_src
                db.commit()
                strategy.entry_fill_qty = s.entry_fill_qty
                strategy.auto_hold_level = s.auto_hold_level
                strategy.status = s.status
        finally:
            db.close()
        # 빈칸만 남기지 않고 왜 못 적었는지를 고객이 읽는 자리에 적는다(§178).
        # ★이 세션이 닫힌 뒤에 부른다★ `_record_check` 는 제 세션을 따로 연다.
        if not pnl_measured:
            _record_check(
                strategy.id,
                f"자동보유선 {level+1}단계 부분매도는 체결됐지만(수량 {sell_qty:g} · "
                f"청산가 {fill_px:,.0f}) 실현손익은 산출하지 못했습니다 — 이 매매의 "
                f"진입 체결가가 기록되어 있지 않습니다."
                + ("" if exhausted else " 잔여 보유는 계속 감시합니다."),
            )
        _audit_real_order(
            user_id=strategy.user_id, action="SELL", symbol=sym, qty=sell_qty, price=fill_px,
            order_id=getattr(res, "order_no", None) or getattr(res, "id", None),
            result=(f"SUCCESS auto_hold_level={level+1} pnl={realized:+.0f}" if pnl_measured
                    else f"SUCCESS auto_hold_level={level+1} pnl=미산출(진입 체결가 없음)"),
            strategy_id=strategy.id, venue=getattr(strategy, "venue", "auto") or "auto",
        )
        _trade_log(strategy, broker, event="half_sell", source="auto_hold", side="SELL",
                   qty=sell_qty, price=current_price, filled_qty=sell_qty, filled_price=fill_px,
                   order_no=_extract_order_no(res), status="SUCCESS",
                   meta={"realized_pnl": realized, "auto_hold_level": level + 1})
        await _notify(
            f"📈 자동보유선 {level+1}단계 익절 — {strategy.symbol_name or strategy.symbol}",
            f"목표 도달 → {scale:.0f}% 부분매도 (청산 {fill_px:.4f} · "
            + (f"실현 {realized:+,.0f})" if pnl_measured
               else "실현손익 산출 안 됨 — 진입 체결가 없음)")
            + f"\n잔여 {strategy.entry_fill_qty:.6f} 보유 · 목표가 자동 상향 · 전략 #{strategy.id}",
            user_id=strategy.user_id,
            # 목표가에 닿아 나간 부분익절이다 — 본문도 「목표 도달 →」 라고 적는다.
            category=CATEGORY_TARGET,
        )
        # I-2: 잔량 소진으로 계단 종료(exited)면 고점 정리 + 반복매매 재무장.
        if exhausted:
            _high_prices.pop(strategy.id, None)
            await _maybe_recurse(strategy, current_price)
        return True
    except Exception as exc:  # noqa: BLE001
        _finalize_execution(exec_id, error=exc)
        logger.warning(f"[ScheduledStrategy #{strategy.id}] 자동보유선 부분매도 실패: {exc}")
        _trade_log(strategy, broker, event="fail", source="auto_hold", side="SELL",
                   qty=sell_qty, price=current_price, status="FAILED", message=str(exc))
        _set_order_fail_note(strategy, error=exc)
        _record_check(
            strategy.id,
            f"자동보유선 {level+1}단계 부분매도 주문 중 오류가 나 보유분을 그대로 들고 "
            "있습니다 — 다음 점검에서 다시 시도합니다." + _order_fail_suffix(strategy),
        )
        return False


# ── 분할매수/매도 (시간분할 bsec·bcnt / ssec·scnt) ─────────────────────────────

def _due(next_at) -> bool:
    """분할 다음 조각 실행 시각 도달 여부(None=즉시)."""
    if next_at is None:
        return True
    if next_at.tzinfo is None:
        next_at = next_at.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc) >= next_at


async def _split_buy_tranche(strategy: ScheduledStrategy, broker, current_price: float, first: bool) -> None:
    """분할 매수 한 조각 체결. 마지막 조각이면 status='entered'."""
    ac = strategy.asset_class
    sym = strategy.symbol
    # 라이센스 만료 시 분할매수 조각도 차단 — 진입만 막으면 나머지 조각이 계속 나간다.
    if _expired_blocks_buy(strategy, "분할매수"):
        return
    if _license_blocks_buy(strategy, broker, sym, "분할매수"):
        return
    count = max(1, strategy.split_buy_count or 1)
    tranche_size = (strategy.entry_size_value or 0) / count
    qty = await _calc_qty(strategy, broker, ac, current_price, tranche_size)
    if qty <= 0:
        # 조각이 몇 번째인지까지 적는다 — 평단이 계획과 얼마나 달라졌는지는
        # 빠진 조각을 알아야 셀 수 있다(아래 실패 문장들과 같은 꼴로 적는다).
        _record_qty_zero(
            strategy,
            f"분할매수 {(strategy.split_buy_done or 0) + 1}/{count}번째 조각",
        )
        return
    if _limit_blocks_buy(strategy, broker, qty, current_price, "분할매수"):
        return
    # S2 멱등: 조각별 고유 실행경계 split_buy_{n} 예약 — 중복이면 주문 스킵
    tranche_no = (strategy.split_buy_done or 0) + 1
    # 카드에 적을 이름 — 「분할매수 2/5번째 조각」(아래 `_record_check` 들과 같은 말).
    piece = f"분할매수 {tranche_no}/{count}번째 조각"
    boundary = _cycle_boundary(strategy, f"split_buy_{tranche_no}")
    exec_id = _reserve_or_skip(strategy, "BUY", boundary, qty, current_price)
    if exec_id is None:
        return
    # 이 조각이 막히면 DB 를 안 건드리고 돌아가므로 `split_buy_done` 도 그대로다 —
    # 즉 이 조각을 포함해 아직 안 들어간 조각이 몇 개인지는 여기서 셀 수 있다.
    remaining = max(1, count - tranche_no + 1)
    # 지난 사이클의 사유가 이번 실패에 붙으면 화면이 거짓말을 한다(§178).
    setattr(strategy, "_order_fail_note", "")
    try:
        res, ok, fill_px = await _place_buy(broker, ac, sym, qty, current_price,
                                            credit=bool(getattr(strategy, "use_credit", False)))
    except Exception as exc:  # noqa: BLE001
        _finalize_execution(exec_id, error=exc)
        logger.warning(f"[ScheduledStrategy #{strategy.id}] 분할매수 예외: {exc}")
        _trade_log(strategy, broker, event="fail", source="split", side="BUY",
                   qty=qty, price=current_price, status="FAILED",
                   message=f"{piece}: {exc}")
        _set_order_fail_note(strategy, error=exc)
        _record_check(
            strategy.id,
            f"분할매수 {tranche_no}/{count}번째 조각 주문 중 오류가 나 들어가지 "
            f"않았습니다 — 남은 조각 {remaining}개는 그대로이고 다음 점검에서 다시 "
            "시도합니다." + _order_fail_suffix(strategy),
        )
        return
    if _is_disconnect_result(res):
        # 접수 여부 불명 — submitting 유지(+메모), S3 대사가 확정. 재주문은 멱등이 차단.
        _finalize_execution(exec_id, res=res, ok=False)
        _audit_real_order(user_id=strategy.user_id, action="BUY", symbol=sym, qty=qty,
                          price=current_price, order_id=None,
                          result=f"AMBIGUOUS_DISCONNECT split_buy {tranche_no}/{count} — 접수 여부 불명(대사 대기)",
                          strategy_id=strategy.id, venue=getattr(strategy, "venue", "auto") or "auto")
        _trade_log(strategy, broker, event="submit", source="split", side="BUY",
                   qty=qty, price=current_price, status="ambiguous",
                   message=f"{piece} — 접수 여부 불명(대사 대기)")
        # ★«안 들어갔다» 고 단정하지 않는다★ 응답을 못 받았을 뿐 접수됐을 수도 있다.
        #   안 들어갔다고 적으면 고객이 같은 조각을 손으로 또 사 **이중 매수**가 된다.
        _record_check(
            strategy.id,
            f"분할매수 {tranche_no}/{count}번째 조각 주문의 접수 여부를 확인 중입니다 "
            "— 증권사 응답이 오지 않았습니다. 확인될 때까지 같은 조각을 다시 "
            "주문하지 않습니다.",
        )
        return
    _finalize_execution(exec_id, res=res, ok=ok, broker=broker)  # acked(접수) / rejected
    if res is None or not ok:
        _audit_real_order(user_id=strategy.user_id, action="BUY", symbol=sym, qty=qty,
                          price=current_price, order_id=None,
                          result=f"FAILED split_buy {tranche_no}/{count}",
                          strategy_id=strategy.id, venue=getattr(strategy, "venue", "auto") or "auto")
        _trade_log(strategy, broker, event="reject", source="split", side="BUY",
                   qty=qty, price=current_price, status="FAILED",
                   message=f"{piece} {_result_message(res)}")
        if res is None:
            # `_place_buy` 는 아는 자산군이 아니면 (None, False, price) 를 돌려준다 —
            # 증권사가 거절한 것이 아니라 **보낼 길이 없었다.** 증권사 탓처럼 적지 않는다.
            _record_check(
                strategy.id,
                f"분할매수 {tranche_no}/{count}번째 조각 주문을 보낼 수 없습니다 — 이 "
                f"계좌 유형({ac})에는 예약 매수 경로가 없습니다. 남은 조각 "
                f"{remaining}개는 그대로입니다.",
            )
            return
        # 원장에 이미 적히던 것과 **같은 원문**을 카드에도 그대로 내보낸다.
        _set_order_fail_note(strategy, res=res)
        _record_check(
            strategy.id,
            f"분할매수 {tranche_no}/{count}번째 조각이 체결되지 않았습니다 — 남은 조각 "
            f"{remaining}개는 그대로이고 다음 점검에서 다시 시도합니다."
            + _order_fail_suffix(strategy),
        )
        return
    # ★가정가인지 확정가인지를 같이 받는다(§178)★ 형제 네 갈래(전량 진입 `:2509` ·
    #   전량 청산 `:2775` · 자동보유선 계단 `:3595` · 분할매도 `:4043`)가 이미 쓰는
    #   그 한 벌이고 ★이 갈래만 `_place_buy` 의 `_fill_price` 를 써 ⟪확정인가⟫ 를
    #   버렸다★ — 그래서 분할매수로 진입을 다 끝낸 전략은 `entry_fill_confirmed` 가
    #   영영 `False` · `entry_fill_source` 가 영영 0글자였고, PC·폰 카드가
    #   ★증권사가 진짜 체결가를 돌려준 회까지★ 「접수됨 … @ 약 … (체결 확인 중)」
    #   으로 적었다(그 두 칸을 읽는 자리 — `entryFillLabelText`·`entryFillHintText`).
    #   ★돈 쓰는 수는 한 글자도 안 바뀐다★ `_place_buy` 가 돌려준 `fill_px` 는
    #   `_fill_price(res, current_price)` 이고 이 함수도 미확정 회에는 ⟪같은 것⟫ 을
    #   돌려준다(확정 회는 둘 다 `filled_price`·`average`) ⇒ `entry_fill_price`·
    #   평단·`dca_last_fill_price`·원장·알림의 수는 그대로다.
    fill_px, e_confirmed, e_src = _fill_confirmation(res, current_price, broker)
    now = datetime.now(timezone.utc)
    db = SessionLocal()
    final = False
    try:
        s = db.query(ScheduledStrategy).filter(ScheduledStrategy.id == strategy.id).first()
        if s:
            prev_qty = s.entry_fill_qty or 0
            # 이 조각을 더하기 **전**의 확정 여부 — 아래 AND 누적이 이것을 본다.
            prev_confirmed = bool(s.entry_fill_confirmed)
            # ★`or fill_px` 를 걷어냈다★ 앞 조각 평단이 0(미확인)인 회에 이번
            #   체결가를 끼워 넣으면 그 행이 «잰 행» 으로 둔갑한다(`_weighted_avg`
            #   주석). `prev_qty <= 0`(첫 조각)은 함수가 종전대로 `fill_px` 를 준다.
            s.entry_fill_price = _weighted_avg(s.entry_fill_price or 0.0, prev_qty, fill_px, qty)
            s.entry_fill_qty = prev_qty + qty
            # ★조각 하나만 세지 않는다 — 평단은 조각들의 ⟪가중평균⟫ 이다★
            #   그 한 수에 가정가가 한 조각이라도 섞이면 그 수는 확정이 아니다(§178)
            #   ⇒ 조각마다 ★AND★ 로 눌러 간다. 첫 조각(`first`)은 앞이 없으니 이번
            #   조각의 값이 그대로 서고 — 반복매매 재무장으로 되돌아온 행도 그래서
            #   지난 사이클의 확정을 물려받지 않는다 — 평단을 못 잰 회
            #   (`_weighted_avg` 가 0 을 돌려주는 회 = 앞 조각 평단이 0 이던 행)는
            #   ★확정이라 적지 않는다★(없는 수를 확정으로 적는 것이 지어내는 것이다).
            s.entry_fill_confirmed = bool(
                e_confirmed and (s.entry_fill_price or 0) > 0
                and (first or prev_confirmed)
            )
            # ★확정이 아닌 회는 가장 약한 쪽을 남긴다★ 앞 조각이 가정가였으면 이번
            #   조각이 확정이어도 ⟪평단은 가정⟫ 이다 — 카드는 이 글자로 「체결 확인
            #   중」 을 적는다. 모의(`paper`)·실증권사(`broker`)의 갈림은 한 전략에
            #   브로커가 하나뿐이라 조각들 사이에서 섞이지 않는다.
            s.entry_fill_source = e_src if s.entry_fill_confirmed else "assumed_ack"
            s.split_buy_done = (s.split_buy_done or 0) + 1
            s.dca_current_tier = 1
            s.dca_last_fill_price = fill_px
            if first:
                s.entry_filled_at = now
                s.half_sold = False
            if s.split_buy_done >= count:
                s.status = "entered"
                s.split_next_at = None
                final = True
            else:
                s.status = "entering"
                s.split_next_at = now + timedelta(seconds=max(0, strategy.split_buy_interval_sec or 0))
            db.commit()
            done, avg, tqty = s.split_buy_done, s.entry_fill_price, s.entry_fill_qty
            strategy.status = s.status
            strategy.entry_fill_qty = tqty
            strategy.entry_fill_price = avg
            strategy.split_buy_done = done
            strategy.split_next_at = s.split_next_at
    finally:
        db.close()
    _high_prices[strategy.id] = current_price
    # ★평단을 못 잰 회에는 수를 적지 않는다(§178)★ 위 물타기와 같은 규약이다.
    avg_known = (avg or 0) > 0
    avg_text = f"{avg:.4f}" if avg_known else "산출 안 됨(앞 조각 진입가 미확인)"
    _audit_real_order(user_id=strategy.user_id, action="BUY", symbol=sym, qty=qty, price=fill_px,
                      order_id=getattr(res, "order_no", None) or getattr(res, "id", None),
                      result=f"SUCCESS split_buy {done}/{count} avg={avg_text}",
                      strategy_id=strategy.id, venue=getattr(strategy, "venue", "auto") or "auto")
    _trade_log(strategy, broker, event="split", source="split", side="BUY",
               qty=qty, price=current_price, filled_qty=qty, filled_price=fill_px,
               order_no=_extract_order_no(res), status="SUCCESS",
               meta={"split_buy": f"{done}/{count}",
                     "avg_price": avg if avg_known else None, "final": final})
    if not avg_known:
        # 평단이 없으면 익절·손절 판정이 서지 않는다 — 고객이 읽을 자리에 적는다.
        _record_check(
            strategy.id,
            f"분할매수 {done}/{count}번째 조각은 체결됐지만 앞 조각 진입 체결가가 "
            "확인되지 않아 평단을 산출하지 못했습니다 — 평단이 없으면 익절·손절 "
            "조건이 판정되지 않습니다. 증권사·거래소 앱에서 보유 평단을 직접 "
            "확인해 주세요.",
        )
    tail = " · 진입 완료" if final else ""
    await _notify(
        f"🧩 분할 매수 {done}/{count}회 — {strategy.symbol_name or strategy.symbol}{tail}",
        f"체결가 {fill_px:.4f} · 조각수량 {qty:.6f}\n평단 {avg_text} · 누적 {tqty:.6f}\n전략 #{strategy.id}",
        user_id=strategy.user_id,
    )


async def _split_sell_tranche(strategy: ScheduledStrategy, broker, current_price: float,
                              reason: str, first: bool) -> None:
    """분할 매도 한 조각 체결. 마지막 조각/잔량 소진이면 status='exited' + 반복매매 재무장."""
    # 정지 3종 문지기(매도정지·매매정지에서 막힘) — 막히면 주문도 상태 변경도 없다.
    if _halt_gate(strategy, "sell"):
        return
    ac = strategy.asset_class
    sym = strategy.symbol
    count = max(1, strategy.split_sell_count or 1)
    done = strategy.split_sell_done or 0
    remaining_tranches = max(1, count - done)
    total_qty = strategy.entry_fill_qty or 0
    sell_qty = total_qty if remaining_tranches <= 1 else (total_qty / remaining_tranches)
    futures = ac in ("kr_futures", "kr_options")
    unit = "계약" if futures else "주"
    josa = "이" if futures else "가"   # 「0계약이」 · 「0주가」
    indivisible_all = False
    if ac in _STOCK_LIKE:
        sell_qty = int(sell_qty)
        # ★더 쪼개질 수 없는 잔량을 «조각만 삼키며» 기다리게 두지 않는다★
        #   보유가 1단위뿐이면 뒤쪽 조각도 전부 int(1/n)==0 이라, 결국 마지막
        #   조각에서 그 1단위를 한 번에 내보내게 된다 — 나가는 수량도 주문 건수도
        #   같은데 그때까지 split_sell_interval_sec × (남은조각-1) 만큼 늦다.
        #   익절·손절로 걸린 청산이라 그 대기 동안 값이 움직인다 — 결과가 같은
        #   기다림은 하지 않는다. 보유가 2단위 이상이면 뒤쪽 조각이 실제로
        #   쪼개지므로(예: 2주·3조각 → 0·1·1) 여기서 앞당기지 않는다 — 그건
        #   분할 자체를 바꾸는 일이라 따로 재야 한다.
        if sell_qty <= 0 and int(total_qty) == 1:
            sell_qty = 1
            indivisible_all = True
    # ★«0주 조각» 은 주문이 아니다★ 여기서 사유를 들고 내려가지 않으면 아래 원장·
    #   알림이 「분할 매도 n/N회 · 조각수량 0.000000 · 실현 +0」 을 그대로 내보낸다 —
    #   한 주도 안 팔렸는데 고객의 텔레그램·푸시에 «체결» 이 뜨고 실주문 원장에는
    #   SUCCESS 가 적힌다(§178 가짜 성공 금지). 무엇이 0 인지는 이 자리에서만 갈린다 —
    #   보유가 아예 0 인가, 조각이 1주에 못 미쳐 0 이 된 것인가.
    zero_reason: Optional[str] = None
    if sell_qty <= 0:
        # 팔 수량 없음 → 청산 마감 처리
        sell_qty = 0
        if total_qty <= 0:
            zero_reason = "팔 수 있는 보유 수량이 0 입니다"
        else:
            zero_reason = (f"보유 {total_qty:g}{unit}을 남은 {remaining_tranches}조각으로 "
                           f"나누면 한 조각이 1{unit}에 못 미쳐 0{unit}{josa} 됩니다")
    # ★진입 체결가를 모르면 손익을 «짓지» 않는다(§178)★
    #   앞 세 회차가 전량청산(`a5295b1c1`)·절반매도(`cddfe5d30`)·자동보유선 계단
    #   (`3a123d47d`)에서 닫은 것과 같은 병이지만 **여기는 병세가 다르다** —
    #   여태 이 줄은 `or current_price` 라 진입가가 0 인 행에 **조회가를 슬쩍
    #   끼워 넣었다.** 그래서 `realized_piece` 가 «체결가 − 조회가»(슬리피지 몇
    #   푼)가 되고, 아래 율 갈래의 `entry_px > 0` 가드는 **한 번도 안 걸려**
    #   그 몇 푼이 `realized_pnl_pct` 에까지 섞였다. 앞 셋과 달리 눈에 잘 안
    #   띄는 대신 **조각마다** 쌓인다. `entry_fill_price` 는 `default=0.0` 이고
    #   «체결 사실은 확인됐지만 가격은 모른다» 는 상태가 명시적으로 있다
    #   (`_sync_strategy_fill` 의 `price_known = fill_price > 0`).
    entry_px = float(strategy.entry_fill_price or 0)
    pnl_measured = entry_px > 0
    ok = True
    fill_px = current_price
    res = None
    # ★주문이 한 건도 안 나간 회는 ⟪확정도 미확정도 아니다⟫(§178)★ `x_src is None`
    #   이 그 회다 — 아래 청산 행의 두 칸을 ★한 글자도 안 적는다★(종전 그대로 모델
    #   기본값이 남는다). 0주 조각으로 닫히는 회에 'assumed_ack' 를 적으면
    #   ⟪접수는 됐다⟫ 는 없는 주장이 된다.
    x_confirmed = False
    x_src: Optional[str] = None
    if sell_qty > 0:
        # 카드에 적을 이름 — 「분할 매도 2/5회차(익절)」. 모르는 사유는 내부 이름 그대로(§178).
        piece = f"분할 매도 {done + 1}/{count}회차({_exit_reason_label(reason)})"
        # 지난 사이클의 사유가 이번 실패에 붙으면 화면이 거짓말을 한다(§178).
        setattr(strategy, "_order_fail_note", "")
        # S2 멱등: 조각별 고유 실행경계 split_sell_{n} 예약 — 중복이면 주문 스킵
        boundary = _cycle_boundary(strategy, f"split_sell_{done + 1}")
        exec_id = _reserve_or_skip(strategy, "SELL", boundary, sell_qty, current_price)
        if exec_id is None:
            return
        try:
            if ac in _STOCK_LIKE:
                res = await _call(broker.sell, sym, int(sell_qty), current_price,
                                  "market" if strategy.use_market_exit else "limit")
            elif ac == "crypto":
                res = (await _call(broker.sell_market, sym, sell_qty) if strategy.use_market_exit
                       else await _call(broker.sell_limit, sym, current_price, sell_qty))
            elif ac in ("spot", "futures"):
                res = await _call(broker.create_order, sym, "sell", sell_qty, current_price,
                                  "market" if strategy.use_market_exit else "limit")
            else:
                _finalize_execution(exec_id, res=None, ok=False)
                _record_check(
                    strategy.id,
                    f"{piece}를 보낼 수 없습니다 — 이 계좌 유형({ac})에는 예약 매도 "
                    f"경로가 없습니다. 남은 보유분은 그대로 있습니다.",
                )
                return
        except Exception as exc:  # noqa: BLE001
            _finalize_execution(exec_id, error=exc)
            logger.warning(f"[ScheduledStrategy #{strategy.id}] 분할매도 예외: {exc}")
            _trade_log(strategy, broker, event="fail", source="split", side="SELL",
                       qty=sell_qty, price=current_price, status="FAILED",
                       message=f"{piece}: {exc}")
            _set_order_fail_note(strategy, error=exc)
            _record_check(
                strategy.id,
                f"{piece} 주문 중 오류가 나 남은 보유분을 그대로 들고 있습니다 — "
                f"다음 점검에서 다시 시도합니다." + _order_fail_suffix(strategy),
            )
            return
        if _is_disconnect_result(res):
            # 접수 여부 불명 — submitting 유지(+메모), S3 대사가 확정. 재주문은 멱등이 차단.
            _finalize_execution(exec_id, res=res, ok=False)
            _audit_real_order(user_id=strategy.user_id, action="SELL", symbol=sym, qty=sell_qty,
                              price=current_price, order_id=None,
                              result=f"AMBIGUOUS_DISCONNECT split_sell {done + 1}/{count} reason={reason} — 접수 여부 불명(대사 대기)",
                              strategy_id=strategy.id, venue=getattr(strategy, "venue", "auto") or "auto")
            _trade_log(strategy, broker, event="submit", source="split", side="SELL",
                       qty=sell_qty, price=current_price, status="ambiguous",
                       message=f"{piece} — 접수 여부 불명(대사 대기)")
            # ★«거절» 이라고 단정하지 않는다★ 응답을 못 받았을 뿐 접수됐을 수도 있다.
            _record_check(
                strategy.id,
                f"{piece} 주문의 접수 여부를 확인 중입니다 — 증권사 응답이 오지 "
                f"않았습니다. 확인될 때까지 같은 주문을 다시 내지 않습니다.",
            )
            return
        ok = _order_ok(res)
        _finalize_execution(exec_id, res=res, ok=ok, broker=broker)  # acked(접수) / rejected
        if not ok:
            _audit_real_order(user_id=strategy.user_id, action="SELL", symbol=sym, qty=sell_qty,
                              price=current_price, order_id=None,
                              result=f"FAILED split_sell {done + 1}/{count} reason={reason}",
                              strategy_id=strategy.id, venue=getattr(strategy, "venue", "auto") or "auto")
            _trade_log(strategy, broker, event="reject", source="split", side="SELL",
                       qty=sell_qty, price=current_price, status="FAILED",
                       message=f"{piece} {_result_message(res)}")
            # 원장에 이미 적히던 것과 **같은 원문**을 카드에도 그대로 내보낸다.
            _set_order_fail_note(strategy, res=res)
            _record_check(
                strategy.id,
                f"{piece} 주문이 체결되지 않아 남은 보유분을 그대로 들고 있습니다 — "
                f"다음 점검에서 다시 시도합니다." + _order_fail_suffix(strategy),
            )
            return  # 포지션 유지, 다음 폴링 재시도
        # ★가정가인지 확정가인지를 같이 받는다(§178)★ 형제 두 갈래(전량 청산 `:2665` ·
        #   자동보유선 계단 `:3485`)가 이미 쓰는 그 한 벌이다 — 이 갈래만 `_fill_price`
        #   를 써 ⟪확정 여부⟫ 를 버렸고, 그래서 분할매도로 끝난 전략은
        #   `exit_fill_confirmed` 가 영영 `False` 에 머물렀다.
        #   ★값은 한 글자도 안 바뀐다★ 이 엔진이 받는 응답은 세 갈래뿐이고 셋 다 두
        #   함수의 값이 같다(시험이 그 같음을 센다) ::
        #     · `OrderResult`(국내·해외 주식·선물) — 둘 다 `filled_price`.
        #     · `CryptoOrderResult`(업비트·빗썸·코인원) — 체결 칸이 0개라 둘 다 fallback.
        #     · ccxt dict(현물·선물) — `average` 가 있으면 둘 다 `average`, 없으면 둘 다 fallback.
        #   ⇒ `exit_fill_price`·`realized_pnl`·`realized_pnl_pct` 는 ★0글자 변동★ 이고
        #     새로 적는 것은 ⟪확정인가⟫ 두 칸뿐이다(실주문 전송 경로 0줄).
        fill_px, x_confirmed, x_src = _fill_confirmation(res, current_price, broker)

    realized_piece = (fill_px - entry_px) * sell_qty if pnl_measured else None
    now = datetime.now(timezone.utc)
    db = SessionLocal()
    final = False
    try:
        s = db.query(ScheduledStrategy).filter(ScheduledStrategy.id == strategy.id).first()
        if s:
            # ★바꾸기 전의 두 값을 먼저 잡는다★ 아래 수익률 계산이 이 둘을 본다.
            #   `prior_exit_qty is None` = 이 사이클에서 아직 한 조각도 안 판 행.
            prior_split_done = int(s.split_sell_done or 0)
            prior_exit_qty = s.exit_fill_qty
            s.entry_fill_qty = max(0.0, (s.entry_fill_qty or 0) - sell_qty)
            s.split_sell_done = (s.split_sell_done or 0) + 1
            # ★판 수량·회차는 «잰» 값이라 진입가와 무관하게 적는다★ 손익을 못
            #   재는 것과 매도가 안 된 것은 다르다 — 여기서 차감을 건너뛰면
            #   다음 사이클이 같은 조각을 또 판다. 못 잰 회는 앞서 «잰» 돈이
            #   행에 있으면 그대로 남는다(0 으로 덮지 않는다).
            if pnl_measured:
                s.realized_pnl = (s.realized_pnl or 0) + realized_piece
            # ★조각마다 더한다★ 마지막 조각만 적으면 3조각 중 1조각만 판 것처럼 보인다.
            s.exit_fill_qty = float(s.exit_fill_qty or 0) + float(sell_qty)
            # ★분할 수익률도 조각마다 «수량 가중평균» 으로 적는다(§178)★
            #   여태 이 갈래는 **마지막 조각의 체결가 하나**로 율을 적었다 —
            #   3조각이 72,000·74,000·76,000 에 팔린 회(진입 72,000)는 8.57% 로
            #   찍혔지만 실제로는 5.71% 다. 계단 갈래와 **같은 규약**을 쓴다.
            #   ★못 재는 회는 안 적는다★ ⑴ 진입가가 없으면 분모가 없다.
            #   ⑵ `exit_fill_qty` 칸이 생기기 전에 이미 분할을 밟던 행(NULL 인데
            #      회차는 1 이상)은 앞 조각들을 한 번도 못 세었다 — 남은 조각만으로
            #      낸 율을 그 매매의 수익률이라 적으면 과장이다. 종전(0.0) 그대로 둔다.
            straddled = prior_exit_qty is None and prior_split_done > 0
            if entry_px > 0 and not straddled:
                blended = _blend_exit_pct(
                    prior_pct=s.realized_pnl_pct,
                    prior_exit_qty=prior_exit_qty,
                    piece_pct=(fill_px - entry_px) / entry_px * 100,
                    sell_qty=sell_qty,
                )
                if blended is not None:
                    s.realized_pnl_pct = blended
            if first:
                s.exit_reason = reason
            if s.split_sell_done >= count or (s.entry_fill_qty or 0) <= 1e-9:
                s.status = "exited"
                s.exit_filled_at = now
                s.exit_fill_price = fill_px
                # ★⟪접수만 된 회⟫ 와 ⟪증권사가 체결을 돌려준 회⟫ 를 갈라 적는다(§178)★
                #   형제 두 갈래(`:2721`·`:3546`)가 쓰는 그 두 칸이고 이 갈래만 0글자였다 —
                #   그래서 분할매도로 정상 종료된 전략은 PC·폰·웹 세 화면에 「청산 체결
                #   확인 중」 을 ★영영★ 적었다(`_sync_strategy_fill` 도 이 갈래를 못 고친다 —
                #   boundary 가 `split_sell_{n}` 이라 `startswith("exit")` 에 안 걸린다).
                #   ★주문이 나간 회에만 적는다★ 0주 조각으로 닫힌 회(`x_src is None`)는
                #   종전과 같이 모델 기본값 그대로 둔다.
                if x_src is not None:
                    s.exit_fill_confirmed = x_confirmed
                    s.exit_fill_source = x_src
                s.split_next_at = None
                final = True
            else:
                s.status = "exiting"
                # ★주문이 한 건도 안 나간 조각은 «간격» 을 먹지 않는다★
                #   분할 간격은 «방금 낸 주문» 과 다음 주문 사이를 벌리는 값이다.
                #   0주 조각은 낸 주문이 없으므로 벌릴 것도 없는데, 지금까지는
                #   똑같이 split_sell_interval_sec 를 재웠다 — 2주·3조각이면 1회차가
                #   0주로 지나가며 한 번, 5주·9조각이면 넷(1~4회차)을 헛대기한다.
                #   보유(entry_fill_qty)는 청산 중에 늘지 않으므로 그 조각은 **다시
                #   봐도 영영 0주다** — 기다림이 사는 것이 하나도 없다. 익절·손절로
                #   걸린 청산이라 그 대기 동안 값만 움직인다.
                #   고객이 고른 조각 수(count)·n/N 표기·소진 순서는 **한 줄도 안
                #   바꾼다** — 다음 조각을 «지금» 볼 수 있게만 한다(_due 가 집는다).
                s.split_next_at = now if sell_qty <= 0 else (
                    now + timedelta(seconds=max(0, strategy.split_sell_interval_sec or 0)))
            db.commit()
            sdone = s.split_sell_done
            strategy.status = s.status
            strategy.entry_fill_qty = s.entry_fill_qty
            strategy.split_sell_done = sdone
            strategy.split_next_at = s.split_next_at
    finally:
        db.close()
    if sell_qty > 0:
        _audit_real_order(user_id=strategy.user_id, action="SELL", symbol=sym, qty=sell_qty, price=fill_px,
                          order_id=getattr(res, "order_no", None) or getattr(res, "id", None),
                          result=(f"SUCCESS split_sell {sdone}/{count} reason={reason} "
                                  f"pnl={realized_piece:+.0f}" if pnl_measured else
                                  f"SUCCESS split_sell {sdone}/{count} reason={reason} "
                                  f"pnl=미산출(진입 체결가 없음)"),
                          strategy_id=strategy.id, venue=getattr(strategy, "venue", "auto") or "auto")
    else:
        # ★주문이 한 건도 안 나갔다★ 원장은 **실주문** 전용이라 여기서 부르면 0주
        #   매도를 SUCCESS 로 적는다. 대신 왜 0주였는지를 카드에 적는다 — 지금까지
        #   이 갈래는 `_record_check` 를 아예 안 해 직전 점검 문장이 그대로 남았다.
        # ★증권사 탓으로 적지 않는다★ 수량이 0 인 것은 우리 쪽 계산 결과이므로
        #   원문(`_order_fail_suffix`)을 붙이지 않는다 — 붙이면 헛되이 문의한다.
        if final:
            _record_check(
                strategy.id,
                f"분할 매도 {done + 1}/{count}회차로 전략을 종료합니다 — {zero_reason}. "
                f"주문은 한 건도 나가지 않았습니다.",
            )
        elif total_qty > 0:
            _record_check(
                strategy.id,
                f"분할 매도 {done + 1}/{count}회차 보류 — {zero_reason}. 이번 조각은 "
                f"주문을 내지 않았으므로 분할 간격을 기다리지 않고 바로 다음 조각을 "
                f"봅니다. 남은 보유분은 뒤쪽 조각에서 나갑니다.",
            )
        else:
            _record_check(
                strategy.id,
                f"분할 매도 {done + 1}/{count}회차 보류 — {zero_reason}. 주문을 "
                f"내지 않았습니다.",
            )
    # sell_qty>0 (실제 주문이 나간 경우)만 기록 — 잔량0 청산 마감은 실주문 아님(§178 가짜 금지)
    if sell_qty > 0:
        _trade_log(strategy, broker, event="split", source="split", side="SELL",
                   qty=sell_qty, price=current_price, filled_qty=sell_qty, filled_price=fill_px,
                   order_no=_extract_order_no(res), status="SUCCESS",
                   meta={"split_sell": f"{sdone}/{count}", "reason": reason,
                         "realized_pnl": realized_piece, "final": final})
    # ★왜 «분할» 인데 한 번에 다 나갔는지를 카드가 말한다★ 이 갈래에서만 적는다 —
    #   보통 조각(1{unit} 이상)은 종전과 글자 하나 다르지 않다.
    if sell_qty > 0 and indivisible_all:
        _record_check(
            strategy.id,
            f"분할 매도 {sdone}/{count}회차 — 남은 보유가 1{unit}뿐이라 더는 쪼갤 수 "
            f"없어 이번 조각에서 전량 내보냈습니다. 남은 조각은 없습니다.",
        )
    # ★빈칸만 남기지 않는다★ 손익을 못 적은 회는 **왜** 못 적었는지를 고객이 읽는
    #   자리에 적는다(§178). 알림은 흘러가지만 이 줄은 카드에 남는다.
    # ★이 세션이 닫힌 뒤에 부른다★ `_record_check` 는 제 세션을 따로 연다.
    if sell_qty > 0 and not pnl_measured:
        # ★위 「더 쪼갤 수 없어」 줄과 겹치는 회는 두 사실을 한 줄에 적는다★
        #   `_record_check` 는 마지막 한 줄만 남기므로 따로 부르면 앞 줄이 지워진다.
        head = (f"남은 보유가 1{unit}뿐이라 더는 쪼갤 수 없어 이번 조각에서 전량 "
                f"내보냈습니다. " if indivisible_all else "")
        _record_check(
            strategy.id,
            head + f"분할 매도 {sdone}/{count}회차는 체결됐지만(수량 {sell_qty:g} · "
            f"청산가 {fill_px:,.0f}) 실현손익은 산출하지 못했습니다 — 이 매매의 "
            f"진입 체결가가 기록되어 있지 않습니다."
            + ("" if final else " 남은 조각은 그대로 나갑니다."),
        )
    # ★이 알림은 «체결» 알림이다★ 주문이 한 건도 안 나간 0주 조각에서 보내면
    #   고객의 통장에는 아무 일도 없는데 푸시만 «분할 매도 1/3회» 가 뜬다(§178).
    if sell_qty > 0:
        tail = " · 청산 완료" if final else ""
        why = ""
        # ★카드에 적은 사실이 알림에도 있어야 한다★ 「1/3회」만 보면 조각이 둘 더
        #   남은 줄 안다. 꼬리의 「청산 완료」는 끝났다는 결과만 말할 뿐 «왜 1회차에서»
        #   끝났는지를 말하지 않아, 고객은 남은 두 조각이 조용히 사라졌다고 읽는다.
        #   카드(🔍 줄)와 **같은 문장**을 그대로 옮긴다 — 두 화면이 다른 말을 하지
        #   않게. 보통 조각에서는 이 두 줄이 아예 안 나온다(종전과 글자 하나 같다).
        if indivisible_all:
            tail = " · 더 쪼갤 수 없어 전량 청산"
            why = (f"\n남은 보유가 1{unit}뿐이라 더는 쪼갤 수 없어 이번 조각에서 "
                   f"전량 내보냈습니다. 남은 조각은 없습니다.")
        await _notify(
            # ★사유는 고객 말로 적는다 (2026-09-27, 조각 ᵈʳᵛ-ˣʳˡᵃᵇ)★ 바로 위 `piece` 는
            #   이미 `_exit_reason_label(reason)` 을 쓰는데(카드의 🔍 줄) 알림 제목만
            #   내부 이름이었다 — 같은 회차를 두 자리가 다른 말로 불렀다.
            f"🧩 분할 매도 {sdone}/{count}회 — {strategy.symbol_name or strategy.symbol}"
            f" ({_exit_reason_label(reason)}){tail}",
            f"청산가 {fill_px:.4f} · 조각수량 {sell_qty:.6f} · "
            + (f"실현 {realized_piece:+,.0f}" if pnl_measured
               else "실현손익 산출 안 됨 — 진입 체결가 없음")
            + f"{why}\n전략 #{strategy.id}",
            user_id=strategy.user_id,
            category=exit_push_category(reason),
        )
    if final:
        _high_prices.pop(strategy.id, None)
        await _maybe_recurse(strategy, current_price)


# ── 알림 ────────────────────────────────────────────────────────────────────

async def _notify(title: str, body: str, *, user_id: Optional[int] = None,
                  category: str = CATEGORY_EXECUTION) -> None:
    """예약매매 엔진이 한 일을 알린다 — 앱 알림함(고객) + 텔레그램(운영자 채널) + FCM.

    ★2026-07-09 수정★: 기존엔 존재하지 않는 notify_market_alert 를 import 해
    ImportError 가 except 로 삼켜져 CB paused·체결 등 엔진 알림이 전부 no-op 였다.
    telegram_alert.send_telegram_alert(message) 로 실발송하도록 교정.

    ★2026-09-19 · 고객에게 도착하는 통로가 «0개» 였다(BACKLOG ˢⁿᵖ-b′³ · 소스로 셌다)★
    이 함수가 가진 통로는 둘인데 **어느 쪽도 고객에게 닿지 않았다**:
    ⑴ `send_telegram_alert(msg)` 는 **운영자 채널** 한 통이다(`TELEGRAM_CHAT_ID`
       환경변수 · 고객의 `User.telegram_chat_id` 가 아니다).
    ⑵ FCM 갈래는 `send_push(user_id, title, body)` 인데 그 함수의 첫 인자는
       `token: str` **FCM 디바이스 토큰**이다(`firebase_service.py:64~70` ·
       같은 저장소의 바른 사용례는 `order_engine.py:705` 의 `token=dt.token`).
       정수 `user_id` 를 토큰 자리에 넣었으니 이 갈래는 한 통도 배달되지 않는다 —
       Firebase 가 초기화돼 있지 않으면 예외조차 없이 `{"success": False}` 딕셔너리를
       돌려주고 끝나서 위 `except` 의 경고도 안 찍힌다.
    즉 예약 매수 체결·청산·분할·물타기·만료·서킷브레이커 정지까지 **엔진이 하는 말
    전부**가 고객 쪽에는 한 줄도 남지 않았다. 그래서 **먼저 앱 알림함에 남긴다** —
    `save_user_inbox_message` 는 `Message` 표에 그 고객 소유의 행을 적고
    `/api/notifications` 가 그것을 읽는다(코인 봇이 쓰는 것과 **같은 한 벌**이다 ·
    `wild_sniper._notify`). 세 통로는 서로를 막지 않는다.

    ★2026-09-19 · 푸시 갈래를 고쳤다(BACKLOG ˢⁿᵖ-b′³ᵃ)★
    토큰 자리를 `user_push.send_user_push` 한 벌로 바꿨다 — 그 함수가 `DeviceToken` 에서
    그 고객의 `is_active` 토큰들을 읽어 `send_batch_push` 로 보낸다. **새로 알리기로
    한 사건은 하나도 없다** — 이 함수가 이미 부르고 있던 `send_push` 가 인자를 잘못
    받아 배달되지 않던 것을 고친 것이고, 부르는 사건의 수는 0개 늘었다. 따라서 한
    고객이 받는 통수는 그 고객의 **제 주문이 실제로 체결·청산된 횟수** 만큼이다
    (전체 발송이 아니다 — `ˢⁿᵖ-c`·`ᶜᵖⁿ-c` 가 재기로 한 «사람 수만큼 부르는 비용» 과
    다른 자리다).
    고객이 그 카테고리를 껐거나 활성 단말이 없으면 **한 통도 안 나간다** — 그 사유는
    로그에 남는다(§178 · 0건 발송을 성공이라 적지 않는다).
    """
    if user_id is not None:
        # ★주인을 아는 회에만 적는다(§178)★ 알림함에서 `user_id=None` 은 **전체
        #   공지**라, 주인을 모르는 회에 적으면 남의 계좌 손익이 모든 고객에게 보인다.
        #   문구는 아래 텔레그램·푸시와 **같은 글자**다 — 채널마다 다르면 고객이
        #   같은 사건을 두 가지로 읽는다.
        try:
            from app.services.app_inbox import (inbox_type_for_category,
                                                save_user_inbox_message)
            # ★종전에는 카테고리를 한 글자도 안 넘겼다★ 기본값(`ALERT`)으로 적혀
            #   매수 체결·목표수익 청산·손절 청산이 폰 알림함에서 **같은 파란 종
            #   아이콘 하나**였다. 아래 푸시가 쓰는 그 카테고리를 알림함에도 넘겨
            #   폰 표(`notifications.tsx`)의 아이콘·색이 사건마다 갈리게 한다.
            await asyncio.to_thread(save_user_inbox_message, user_id, title, body,
                                    message_type=inbox_type_for_category(category))
        except Exception as exc:  # noqa: BLE001 — 저장 실패가 매매를 막지 않게(정직 로그)
            logger.warning("[Notify] 앱 알림함 저장 실패(무시) user=%s: %s", user_id, exc)

    try:
        from app.services.telegram_alert import send_telegram_alert
        msg = f"{title}\n{body}" if body else str(title)
        await asyncio.to_thread(send_telegram_alert, msg)
    except Exception as exc:  # noqa: BLE001 — 알림 실패가 매매 흐름을 막지 않게(정직 로그)
        logger.warning("[Notify] 텔레그램 알림 실패(무시): %s", exc)

    if user_id is not None:
        try:
            from app.services.user_push import send_user_push
            result = await asyncio.to_thread(
                send_user_push,
                user_id=user_id, title=title, body=body, category=category,
                # 앱이 눌렀을 때 어디로 갈지 알 수 있게 종류를 싣는다.
                # ★FCM 은 문자열 외를 받지 않는다★
                data={"type": "scheduled_strategy"},
            )
            if not (result or {}).get("sent"):
                # 텔레그램 분기와 같은 규칙 — 알림 실패는 매매를 막지 않되 기록은 남긴다.
                # 조용히 넘기면 "고객이 체결 알림을 못 받았다" 는 문의가 들어와도
                # 발송을 시도했는지조차 확인할 수 없다.
                logger.info(
                    "[Notify] 푸시 미발송 user=%s 사유=%s err=%s",
                    user_id, (result or {}).get("skipped"), (result or {}).get("error"),
                )
        except Exception as exc:  # noqa: BLE001
            logger.warning("[Notify] 푸시 발송 실패(무시) user=%s: %s", user_id, exc)


def _audit_real_order(
    *, user_id: int, action: str, symbol: str, qty: float, price: float,
    order_id: Optional[str], result: str, strategy_id: int, venue: str = "auto",
) -> None:
    """실주문 감사 로그 (compliance 증빙) — DB + 파일 + S3 (가능 시)."""
    try:
        from app.services.audit_service import log_order_audit
        log_order_audit(
            user_id=user_id,
            action=action,                # BUY / SELL / CANCEL
            symbol=symbol,
            qty=int(qty),
            price=float(price),
            order_id=order_id,
            result=result,                # SUCCESS / FAILED
            strategy=f"ScheduledStrategy#{strategy_id} venue={venue}",
        )
    except Exception as e:
        logger.error(f"[Audit] 실주문 감사 로그 실패: {e}")


# ── 메인 루프 ──────────────────────────────────────────────────────────────

# 메모리 상 high price 추적 (트레일링 스탑용)
_high_prices: dict[int, float] = {}


# ─────────────────────────────────────────────────────────────────────────────
# 어댑터가 «아예 없는» 계좌와 «이번에 못 붙은» 계좌를 갈라 말한다 (2026-09-10)
# ─────────────────────────────────────────────────────────────────────────────
#
# ★왜 갈라야 하나(BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ¹ 실측)★
# `broker is None` 일 때 지금까지 남긴 사유는 한 문장뿐이었다 —
# 「증권사/거래소 연결이 없어 점검할 수 없습니다.」 이 말은 **재접속하면 될 것처럼
# 읽힌다.** 그런데 IBKR·Schwab·TD·유안타·KB·NXT 는 어댑터가 백엔드에 **0건**이라
# 기다려도 오지 않는다. 이 사유는 PC(`ScheduledStrategyPanel`)·폰(`scheduled.tsx`)의
# 🔍 줄로 그대로 나가므로, 고객은 「일시적인 문제겠지」 하고 몇 주를 기다리게 된다.
# 등록 폼은 이미 그 차이를 말하지만(`fe73636bd`) 이미 걸어 둔 예약은 못 말했다.
#
# ★판정을 새로 만들지 않는다★ «어댑터가 있는가» 는 실행 경로가 보는 그 표
# (`UnifiedRegistry`)를 읽는 `adapter_missing()` 한 벌뿐이다 — 어드민 감시가 쓰는
# 그 함수를 그대로 쓴다. 증권사 이름을 여기 적어 두면 어댑터가 생긴 날 거짓말이 된다.
#
# ★모르면 갈라 말하지 않는다(§178)★ `adapter_missing()` 이 `None`(판단 근거 없음)을
# 돌려주면 원래 문장을 그대로 남긴다. 없는 확신을 지어내지 않는다.

_BROKER_NONE_TRANSIENT = "증권사/거래소 연결이 없어 점검할 수 없습니다."

# ★문장을 두 벌로 두지 않는다 (2026-09-10 · BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ¹²)★
#   같은 사실을 말해야 하는 자리가 하나 더 생겼다 — 인스턴스 [시작] 실패 사유
#   (`instance_manager.start_instance`). 문장과 판정을 함께 `instance_admin_view`
#   한 곳에 두고 양쪽이 그것을 읽는다. 이 이름은 옛 임포트를 위해 남겨 둔다.
from app.services.instance_admin_view import NO_ADAPTER_NOTE as _BROKER_NONE_NO_ADAPTER


def broker_unavailable_note(
    broker_type: Optional[str] = None,
    asset_class: Optional[str] = None,
) -> str:
    """broker 가 `None` 일 때 화면에 남길 사유 한 줄 (순수 · DB 접근 없음).

    어댑터가 아예 없으면 «기다려도 안 온다» 를, 그 밖(일시 실패·판단 불가)은
    원래의 «연결이 없어 점검할 수 없다» 를 그대로 돌려준다.
    """
    from app.services.instance_admin_view import no_adapter_note

    return no_adapter_note(broker_type, asset_class) or _BROKER_NONE_TRANSIENT


def _record_check(
    strategy_id: int, note: str, throttle_sec: Optional[int] = None
) -> None:
    """이번 점검에서 무슨 일이 있었는지 전략에 기록한다.

    ★왜 필요한가★ 엔진은 30초마다 조건을 평가하는데, 조건 미충족·시세 조회
    실패·매수정지 같은 이유로 **아무 일도 하지 않고 조용히 끝난다.** 그러면
    사용자는 "전략을 걸어놨는데 왜 안 사요?" 에 답을 얻을 수 없고, 엔진이
    죽은 것인지 조건이 안 맞는 것인지도 구분되지 않는다.
    (§178: 조용한 무동작은 장애와 구분되지 않는다 — 사유를 남긴다.)

    ★`throttle_sec` — 하루 종일 같은 말을 하는 갈래에만 준다★ 이 함수는 한 번
    부를 때마다 **DB 쓰기 한 번**이다. 30초 폴링이므로 개장일 하루 종일 서 있는
    갈래(예: 종가매수 대기)는 전략 하나당 하루 **약 2,880회**를 새로 더한다 —
    저사양 환경에서 그 비용을 감당할 이유가 없다. `throttle_sec` 을 주면
    **문장이 글자 하나까지 같고** 직전 기록이 그 초 안쪽일 때만 쓰기를 건너뛴다.
    ★문장이 달라지면 언제나 즉시 쓴다★ — 상태가 바뀐 순간은 절대 늦지 않는다.
    ★기본값은 None(지금까지와 똑같이 매번 쓴다)★ 이라 다른 호출부는 그대로다.

    실패해도 매매 로직에 영향을 주지 않도록 예외를 삼킨다.
    """
    try:
        db = SessionLocal()
        try:
            s = db.query(ScheduledStrategy).filter(
                ScheduledStrategy.id == strategy_id
            ).first()
            if s is not None:
                text = (note or "")[:200]
                if throttle_sec and s.last_check_note == text and s.last_check_at:
                    # SQLite 는 tz-naive 로 저장한다 — aware 로 보정 후 비교하지
                    # 않으면 TypeError 로 점검 기록이 통째로 날아간다.
                    prev = s.last_check_at
                    if prev.tzinfo is None:
                        prev = prev.replace(tzinfo=timezone.utc)
                    age = (datetime.now(timezone.utc) - prev).total_seconds()
                    if 0 <= age < throttle_sec:
                        return
                s.last_check_at = datetime.now(timezone.utc)
                s.last_check_note = text
                db.commit()
        finally:
            db.close()
    except Exception as exc:  # noqa: BLE001
        # 점검 기록은 "왜 아직 안 샀는지" 를 화면에 보여주는 유일한 근거다.
        # 이게 조용히 실패하면 고객은 전략이 멈춘 것인지 조건 대기인지 구분할 수 없다.
        logger.warning("[CheckNote] 점검 기록 실패 strategy=%s: %s", strategy_id, exc)


def _halt_gate(strategy: ScheduledStrategy, side: str) -> Optional[str]:
    """정지 3종(2026-10-28 · 토니) — 이 사이클에서 `side`(buy|sell) 주문이 막혔으면 사유.

    `_evaluate_one` 이 사이클마다 `strategy._halt_blocks` 를 채운다. 막히면 호출부는
    **주문을 만들지 않고 상태도 바꾸지 않는다**(§178) — 사유는 점검 기록(`_record_check`)에 남긴다.
    """
    blocks = getattr(strategy, "_halt_blocks", None)
    # `_evaluate_one` 이 채운 dict 만 믿는다 — 채운 적 없는 객체(테스트 대역 등)는 «안 막힘».
    note = blocks.get(side) if isinstance(blocks, dict) else None
    if note:
        _record_check(strategy.id, note, throttle_sec=300)
    return note


async def _evaluate_one(strategy: ScheduledStrategy) -> None:
    """단일 전략 평가 — 진입/만료/매도 처리.

    역할 분리(S2, 2026-07): OrderExecution 이 '주문 단위' 진실원장
    (reserve→acked/filled/rejected/failed — 각 주문 지점의 예약 계층이 기록)이고,
    ScheduledStrategy 는 '전략 단위' 상태(pending_entry/entered/exited 등)다.
    아래 상태 전이(entered/exited 기록)는 기존 그대로 — 전략 상태의 진실은 여기,
    개별 주문의 접수/체결 진실은 OrderExecution 에 있다.
    """
    from app.adapters.unified_registry import UnifiedRegistry
    from app.services.instance_manager import _decrypt

    now = datetime.now(timezone.utc)

    # 만료 체크 — SQLite 는 tz-naive 로 저장되므로 aware 로 보정 후 비교
    # (보정 없으면 "can't compare offset-naive and offset-aware" 로 평가가 크래시 → 매매 미실행)
    expires_at = strategy.expires_at
    if expires_at is not None and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at and now >= expires_at and strategy.status == "pending_entry":
        db = SessionLocal()
        try:
            s = db.query(ScheduledStrategy).filter(ScheduledStrategy.id == strategy.id).first()
            if s and s.status == "pending_entry":
                s.status = "expired"
                db.commit()
                await _notify(
                    f"⏰ 예약 매매 만료 — {s.symbol_name or s.symbol}",
                    # ★조건은 고객 말로 적는다 (2026-09-27, 조각 ᵈʳᵛ-ᵉⁿᵗˡᵃᵇ)★ 같은 전략의
                    #   같은 조건을 등록 화면·전략 목록은 이미 「진입 ≤ 50,000」 으로
                    #   적는데 이 알림만 `price_below=50000.0` 이었다.
                    f"진입 조건({_entry_condition_label(s.entry_condition_type, s.entry_value)}) "
                    "미충족 → 자동 취소",
                    user_id=s.user_id,
                    category=CATEGORY_SYSTEM,
                )
        finally:
            db.close()
        return

    # 인스턴스 + broker 어댑터 확보
    db = SessionLocal()
    try:
        inst = db.query(TradingInstance).filter(TradingInstance.id == strategy.instance_id).first()
        if not inst:
            # ★없어진 계좌를 말없이 지나치지 않는다(§178)★ 지워진 인스턴스는
            #   다시 생기지 않으므로 이 문장은 글자 하나까지 영원히 같다 —
            #   위 어댑터 부재 갈래와 같은 이유로 throttle 을 준다(30초마다
            #   같은 UPDATE 를 내보낼 이유가 없다). 문장이 달라지면 즉시 쓴다.
            _record_check(strategy.id, INSTANCE_GONE_NOTICE, throttle_sec=300)
            return
        # async 변형 사용 — 한투 KIS 같은 stock 어댑터는 OAuth 토큰 발급까지 await
        broker = await UnifiedRegistry.get_adapter_async(
            user_id=inst.user_id,
            broker_type=inst.broker_type,
            account_no=inst.account_no,
            is_mock=inst.is_mock,
            api_key=_decrypt(inst.api_key_enc) if inst.api_key_enc else None,
            api_secret=_decrypt(inst.api_secret_enc) if inst.api_secret_enc else None,
            connection_type=getattr(inst, "connection_type", "openapi"),
            # 2026-07: 명시 자산군 전달 — 선물옵션(kr_futures/kr_options)은 broker_type
            #   (kis/hantu)만으론 추론 불가하므로 전략의 asset_class 로 라우팅한다.
            asset_class=getattr(strategy, "asset_class", None) or getattr(inst, "asset_class", None),
            # ★모의 어댑터는 인스턴스별로 따로다(2026-09-07)★ 인스턴스 런타임이 쓰는
            #   그 어댑터와 **같은 것**을 받으려면 여기서도 같은 번호를 넘겨야 한다.
            instance_id=inst.id,
        )
        if broker is None:
            # ★어댑터가 «아예 없는» 계좌는 그렇게 말한다(§178)★ 「연결이 없다」는
            #   재접속하면 될 것처럼 읽히는데, IBKR·유안타 같은 자리는 기다려도
            #   오지 않는다. 판정은 `adapter_missing()` 한 벌만 본다.
            # ★이 갈래는 «장 시간과 무관하게» 하루 종일 같은 문장이다★
            #   `broker_unavailable_note()` 는 broker_type·asset_class 만 보는
            #   순수 함수라 글자 하나까지 고정이고, 어댑터가 없는 계좌는 기다려도
            #   생기지 않는다. 게다가 여기서 `return` 하므로 아래 휴장·장외
            #   throttle 에는 **닿지도 않는다** — 밤낮 없이 30초(보유 중이면
            #   10초)마다 같은 UPDATE 가 나갔다. 문장이 달라지면 즉시 쓴다.
            _record_check(strategy.id, broker_unavailable_note(
                inst.broker_type,
                getattr(strategy, "asset_class", None) or getattr(inst, "asset_class", None),
            ), throttle_sec=300)
            return
    finally:
        db.close()

    # ★플랫폼 전역 킬스위치(2026-10-18 · 토니 승인 "진행해")★ 세 주문 진입점 중
    #   하나 — 여기서 막히면 이번 사이클은 진입/매도/물타기 어떤 주문도 만들지
    #   않는다(§178: 가짜 성공 금지). 판정은 `platform_halt` 한 벌만 본다.
    _halt_db = SessionLocal()
    try:
        from app.services.platform_halt import is_halted_for

        _halt_ac = getattr(strategy, "asset_class", None) or getattr(inst, "asset_class", None)
        _buy_halted, _buy_note = is_halted_for(_halt_db, _halt_ac, "buy")
        _sell_halted, _sell_note = is_halted_for(_halt_db, _halt_ac, "sell")
    except Exception as exc:  # noqa: BLE001
        # ★읽기 실패를 "안 막혔다" 로 단정하지 않되, 엔진 전체를 죽이지도 않는다★
        #   이 사이클만 보수적으로 스킵한다 — 다음 폴링에서 다시 본다.
        logger.error("[ScheduledStrategy #%s] 킬스위치 조회 실패 — 이번 사이클 스킵: %s",
                     strategy.id, exc)
        return
    finally:
        _halt_db.close()
    if _buy_halted and _sell_halted:
        # 매매정지 — 이번 사이클은 진입/매도(손절 포함)/물타기 어떤 주문도 만들지 않는다.
        _record_check(strategy.id, _buy_note, throttle_sec=300)
        return
    # 매수정지·매도정지 — 사이클은 돌고, 막힌 쪽 주문만 각 실행 함수 첫머리(`_halt_gate`)가
    # 거절한다. 매수정지 중 손절선에 닿으면 손절은 그대로 나간다(토니 결정 2026-10-28).
    strategy._halt_blocks = {"buy": _buy_note if _buy_halted else None,
                             "sell": _sell_note if _sell_halted else None}

    # 하이브리드 경로(Day8): OCX(로컬 브릿지) 인스턴스는 사용자 PC bridge_server 가
    # 실행 주체다. 브릿지 미가동(connect 실패)이면 서버 엔진이 실주문을 조용히 흉내내지
    # 않고 정직하게 스킵한다(§178: 가짜 성공 금지). REST/OpenAPI(서버 엔진 실행)는 무관.
    try:
        from app.adapters.kiwoom_bridge_broker import KiwoomBridgeBroker
        if (isinstance(broker, KiwoomBridgeBroker)
                and not getattr(broker, "is_mock", False)
                and not broker.is_connected()):
            logger.warning(
                "[ScheduledStrategy #%s] OCX 브릿지 미가동 — 사용자 PC 로컬 bridge_server "
                "실행 필요. 실주문 스킵(가짜 성공 금지 · §178)", strategy.id,
            )
            # 브릿지는 고객이 PC 에서 켜기 전까지 꺼진 채로 있다 — 그동안
            # 글자 하나까지 같은 문장이고, 여기서 `return` 하므로 아래 장외
            # throttle 에 닿지 않는다. 켜지는 순간 다른 갈래로 빠져 즉시 쓴다.
            _record_check(
                strategy.id,
                "키움 OCX 브릿지가 실행되지 않아 주문을 보낼 수 없습니다.",
                throttle_sec=300,
            )
            return
    except Exception as exc:  # noqa: BLE001
        # 브릿지 상태 확인 자체가 실패한 경우 — 주문은 계속 시도한다(이 검사는
        # 조기 차단용 보조 장치다). 다만 조용히 넘기면 '왜 스킵됐는지' 를
        # 영영 알 수 없으므로 사유를 남긴다.
        logger.warning("[ScheduledStrategy #%s] 브릿지 상태 확인 실패(주문 계속 시도): %s",
                       getattr(strategy, "id", None), exc)

    _price_error: dict = {}
    current_price = await _get_current_price(
        broker, strategy.asset_class, strategy.symbol, _price_error)
    if current_price is None or current_price <= 0:
        # 시세 실패는 «잠깐» 이 아닐 수 있다(키 미설정·폐지 종목). 그동안 같은
        # 문장이고 여기서 `return` 하므로 장외 throttle 에 닿지 않는다. 한 번
        # 성공하면 다른 문장이 나가고, 다시 실패하면 그 순간 즉시 쓴다.
        # ★사유를 알면 적는다★ 같은 문장을 하루 종일 쓰지 않도록 throttle 은
        #   그대로다(`_record_check` 는 **글자 하나까지 같을 때만** 쓰기를 건너뛴다 —
        #   사유가 바뀌는 순간은 즉시 쓴다). `_record_check` 가 200자로 자른다.
        _reason = (_price_error.get("reason") or "").strip()
        _record_check(
            strategy.id,
            "시세를 가져오지 못해 이번 점검을 건너뛰었습니다."
            + (f" (증권사가 알려 온 사유: {_reason})" if _reason else ""),
            throttle_sec=300,
        )
        return

    # 고가 갱신 (트레일링용)
    if strategy.status == "entered":
        prev_high = _high_prices.get(strategy.id, strategy.entry_fill_price)
        if current_price > prev_high:
            _high_prices[strategy.id] = current_price

    # 실주문 경로가 아직 없는 자산군(국내 선물·옵션)은 **주문을 시도하지 않는다.**
    # 시도하면 어댑터가 "실주문 미검증(주문 미전송)" 으로 실패시키고, 그 문구는
    # 서킷브레이커의 '장 마감' 목록에 안 걸려 **90초 만에 전략이 영구 정지**된다.
    # 등록 화면이 약속한 '조건 감시·기록은 계속된다' 를 지키려면 여기서 멈춰야 한다.
    # (시세 조회·고가 갱신은 위에서 이미 끝났다 — 감시는 살아 있다.)
    _unsupported = _live_order_unsupported_note(strategy)
    if _unsupported is not None:
        # ★단위를 빼면 25만분의 1 로 잘못 말한다★ 이 문장은 국내 선물·옵션만
        # 받는데(위 표에 그 둘뿐이다) 그 자산군의 가격은 원이 아니라 지수
        # 포인트다. 같은 목록의 국내주식이 `현재가 71,900`(원)이라 단위 없는
        # `385.20` 은 원처럼 읽힌다 — 1pt 는 승수(25만원/pt)만큼의 명목가치다.
        # 서버가 만든 문장을 화면이 그대로 찍으므로(`last_check_note`) 옛 앱을
        # 쓰는 고객에게도 닿으려면 여기서 붙여야 한다. 표기는 데스크톱
        # `scheduledPriceText` 와 같은 한 벌이다(사본을 만들지 않았다).
        # ★`throttle_sec` — 이 문장은 «장이 닫힌 동안» 얼어붙는다★
        #   문장의 변수는 현재가 하나뿐이다(사유는 asset_class 만 보는 순수
        #   함수, 표기는 `check_note_price` — 둘 다 시각을 안 본다). 그리고
        #   `futs_prpr` 는 «마지막 체결가» 라 체결이 없는 동안에는 움직일 수
        #   없다 — KRX 파생 정규장은 09:00~15:45 뿐이고, 나머지 열일곱 시간과
        #   주말·휴장일 내내 같은 값이다. 이 갈래도 위쪽에서 `return` 하므로
        #   아래 장외·휴장 throttle 에 **닿지 않아**, 전략 하나가 장외에만
        #   하루 약 2,070회(보유 중이면 6,210회)를 글자 하나까지 같은 문장으로
        #   다시 썼다.
        # ★장중은 한 박자도 안 늦는다★ throttle 은 «직전 문장과 글자까지 같을
        #   때» 만 든다. 선물 한 틱(0.05pt)·옵션 한 틱(0.01pt)이면 표기가
        #   달라지므로(`check_note_price` 는 소수 2자리 이상을 남긴다) 그
        #   자리에서 즉시 나간다. 체결이 없어 값이 그대로인 회차만 건너뛴다.
        _px = check_note_price(strategy.asset_class, current_price)
        _record_check(
            strategy.id,
            f"{_unsupported} 현재가 {_px} · 감시는 계속됩니다.",
            throttle_sec=300,
        )
        return

    # #43 매수정지: 신규진입은 막고(매수 차단) 상태는 유지 — 감시만 계속, 매수만 안 함.
    buy_halted = bool(getattr(strategy, "buy_halted", False))

    # 진입 조건 평가 (price/market 동기, rsi_below 는 캔들 기반)
    if strategy.status == "pending_entry":
        if buy_halted:
            # 매수정지 — 진입(신규매수) 보류. 조건 성립해도 매수하지 않는다.
            # 매수정지는 고객이 끌 때까지 켜져 있고, 이 문장에는 현재가가
            # 안 들어가 켜 둔 내내 글자 하나까지 같다. 여기서 `return` 하므로
            # 아래 장외 throttle 에 닿지 않는다. 해제하면 즉시 다른 문장이 나간다.
            _record_check(
                strategy.id,
                "매수정지 상태 — 조건이 맞아도 신규 매수하지 않습니다.",
                throttle_sec=300,
            )
            return
        # #42 종가매수 — 장 마감 시각 창(마감~+15분) 안에서 시장가 진입. stock 만.
        #   창 밖이면 대기(오매수 방지). 창 안이면 조건 무관하게 진입.
        if getattr(strategy, "buy_at_close", False) and strategy.asset_class == "stock":
            # 휴장일에는 살 '종가' 가 없다. 시각만 보고 사면 연휴 전 마지막 값에
            # 시장가가 나간다 — 사지 않고, 왜 안 샀는지 화면에 남긴다(§178).
            _closed = _kr_closed_reason()
            if _closed is not None:
                # ★휴장일에는 카드가 하루 중 «15분»만 말했다★ 이 갈래는
                #   `_within_close_time_only`(마감~+15분) 안일 때만 사유를 적고
                #   나머지 시간에는 `_record_check` 없이 그대로 `return` 했다.
                #   그런데 휴장은 하루 종일이고 연휴면 며칠이다 — 추석 연휴
                #   (2026-09-24·25 + 주말)에 종가매수를 걸어 둔 고객은 나흘 내내
                #   카드에서 전략을 걸기 전의 옛 문장만 본다. 바로 아래 개장일
                #   갈래(`else`)는 앞 회차가 이미 닫았는데 휴장일 갈래만 남아
                #   있었다(§178: 조용한 무동작은 장애와 구분되지 않는다).
                # ★시각으로 가르지 않는다 — 일부러다★ 개장일 갈래는 「아직
                #   이르다」와 「오늘은 창이 지났다」를 가른다(고객이 할 일이
                #   다르다). 휴장일에는 몇 시든 답이 하나다: 다음 개장일까지
                #   기다린다. 없는 구분을 지어내지 않는다.
                # ★`throttle_sec` — 이 문장은 하루(연휴면 며칠) 내내 서 있다★
                #   그냥 채우면 30초 폴링 × 휴장 나흘 = 전략당 약 11,500회 쓰기가
                #   새로 는다. 문장이 글자 하나까지 같을 때만 건너뛰므로, 개장일로
                #   바뀌어 문장이 달라지는 순간은 늦지 않는다.
                # ★`or "15:20"` — 이 갈래만 맨값을 적고 있었다★ 형제 문장들은
                #   전부 폴백이 있는데 여기만 없어, `close_time_kst` 가 빈 옛 행
                #   (컬럼 기본값은 파이썬 쪽이라 NULL 인 행이 남을 수 있다)에서
                #   고객 카드에 「다음 개장일 None 에 실행됩니다」가 나갔다.
                _record_check(
                    strategy.id,
                    f"휴장({_closed}) — 종가매수는 다음 개장일 "
                    f"{strategy.close_time_kst or '15:20'} 에 실행됩니다.",
                    throttle_sec=300,
                )
                return
            if _within_close_window(strategy.close_time_kst):
                ok = await _execute_entry(strategy, broker, current_price)
                if ok:
                    _high_prices[strategy.id] = current_price
                    await _notify(
                        f"🔔 종가매수 체결 — {strategy.symbol_name or strategy.symbol}",
                        f"장 마감({strategy.close_time_kst}) 시장가 진입 · 수량 {strategy.entry_fill_qty:.6f} "
                        f"· 체결가 {current_price:.4f} · 전략 #{strategy.id}",
                        user_id=strategy.user_id,
                    )
                else:
                    # ★종가매수 실패는 화면에 «한 글자도» 안 남았다★ 형제(일반 진입)
                    #   갈래는 `else` 에서 사유를 적는데 이 갈래만 `if ok:` 뿐이라,
                    #   False 를 돌려줘도 `_record_check` 를 아예 안 했다. 하필
                    #   15:20 에 **시각으로** 발동하는 주문이라 고객은 화면을 보고
                    #   있지도 않고, 카드에는 직전 점검의 옛 문장이 그대로 남는다
                    #   (§178: 사유 없는 실패는 장애와 구분되지 않는다).
                    # ★다시 시도하는 범위를 그대로 적는다 — 넓혀 적지 않는다★ 이
                    #   갈래는 `_within_close_window`(마감~+15분) 안에서만 다시 돈다.
                    #   창을 넘기면 오늘은 끝이고 다음 개장일 같은 시각이다.
                    # 증권사 원문은 형제와 **같은 한 벌**(`_order_fail_suffix`)로
                    # 붙인다 — 사유가 비면 한 글자도 더 적지 않는다.
                    _record_check(
                        strategy.id,
                        f"종가매수({strategy.close_time_kst or '15:20'}) 주문이 "
                        f"체결되지 않았습니다. 마감 후 15분 창 안에서만 다시 "
                        f"시도합니다." + _order_fail_suffix(strategy),
                    )
            else:
                # ★창 밖에서는 카드가 하루 «종일» 비어 있었다★ 개장일이고 아직
                #   마감 시각이 아니면 이 갈래는 `_record_check` 없이 그대로
                #   `return` 했다(말하는 것은 휴장일 갈래뿐이었다). 그래서 아침에
                #   전략을 걸어 둔 고객은 「왜 안 사지?」 를 15:20 까지 물을 수
                #   없었다 — 카드에는 전략을 만들기 전의 옛 문장이거나 아무것도
                #   없었다(§178: 조용한 무동작은 장애와 구분되지 않는다).
                # ★두 상태를 뭉뚱그리지 않는다★ 창 밖은 「아직 이르다」와 「오늘은
                #   지났다」 두 가지인데, 둘은 고객이 할 일이 다르다(기다린다 /
                #   오늘은 안 산다). `_past_close_time_only` 로 갈라 적는다.
                # ★현재가를 넣지 않는다 — 일부러다★ 넣으면 문장이 30초마다 달라져
                #   아래 `throttle_sec` 이 통째로 무력해진다(전략당 하루 약
                #   2,880회 쓰기). 현재가는 카드가 이미 따로 보여준다.
                if _past_close_time_only(strategy.close_time_kst):
                    _note_close = (
                        f"오늘 종가매수 창(마감 {strategy.close_time_kst or '15:20'} "
                        f"후 15분)이 지났습니다. 다음 개장일 같은 시각에 다시 "
                        f"시도합니다."
                    )
                else:
                    _note_close = (
                        f"종가매수 대기 — 오늘 장 마감"
                        f"({strategy.close_time_kst or '15:20'}) 직후 15분 안에 "
                        f"시장가로 매수합니다. 그때까지는 조건과 무관하게 "
                        f"사지 않습니다."
                    )
                _record_check(strategy.id, _note_close, throttle_sec=300)
            return  # 종가매수 모드는 일반 진입조건을 평가하지 않는다
        # 휴장일·주말에는 조건이 맞아도 주문이 접수되지 않는다. 거절을 30초마다
        # 반복하는 대신 **왜 아직 안 샀는지** 를 남긴다.
        _closed = _kr_stock_closed(strategy)
        if _closed is not None:
            # ★"09:00" 은 KRX 한 곳만의 시각이다★ 기본값 venue 인 auto(SOR) 와
            #   nxt 는 08:00 에 연다 — 맨값은 **기본값부터** 틀리고 있었다.
            # ★`throttle_sec` — 휴장일 갈래 넷이 전부 같은 값이다★ 이 문장은 휴장
            #   내내 글자 하나까지 같은데 30초 폴링이라 전략당 연휴 나흘에 약
            #   11,500회를 새로 쓴다(종가매수 갈래가 이미 같은 이유로 눌려 있다).
            #   ★개장을 늦추지 않는다★ 휴장이 끝나면 `_kr_stock_closed` 가 None 을
            #   돌려줘 이 갈래에 **들어오지도 않는다** — 다른 갈래가 다른 문장을
            #   즉시 쓴다. 막는 것은 «같은 말의 반복» 뿐이다.
            #   ★현재가는 일부러 남겼다★ 휴장 중 이 값은 굳은 직전 종가라 문장이
            #   바뀌지 않는다. 혹 시세가 흔들려 글자가 달라지면 throttle 이 그냥
            #   안 들 뿐(지금과 같은 꼴) — 늦거나 틀리는 쪽으로는 못 간다.
            _record_check(
                strategy.id,
                f"휴장({_closed}) — {_kr_resume_label(strategy)} 부터 진입 조건을 "
                f"평가합니다. 현재가 {current_price:,.2f}(직전 종가)",
                throttle_sec=300,
            )
            return
        # 개장일이어도 **접수 시간대 밖**이면 마찬가지다 — venue 시간표로 판정한다
        # (KRX 09:00~15:30 · NXT/SOR 08:00~20:00). 언제 다시 보는지까지 남긴다.
        # ★`throttle_sec` — 휴장일 갈래와 같은 이유인데 **훨씬 잦은 자리다**★
        #   `_kr_offhours_note` 는 그 창 안에서 글자 하나까지 같은 문장을 돌려준다
        #   (`window` 는 그 날 시간표, `resume` 은 다음 개장 시각 — 둘 다 창 단위로
        #   고정이고 현재가를 안 넣는다). 국내 장외는 **연 250일** 하루 17시간
        #   30분이라 휴장일(연 17일)과 비교가 안 된다.
        #   ★개장을 늦추지 않는다★ 창을 넘기면 `_kr_offhours_note` 가 None 을
        #   돌려줘 이 갈래에 **들어오지도 않는다** — 아래 조건 평가가 그 즉시 돈다.
        #   막는 것은 «같은 말의 반복» 뿐이다.
        _off = _kr_offhours_note(strategy)
        if _off is not None:
            _record_check(strategy.id, _off, throttle_sec=300)
            return
        # 미국주식은 위 두 가드가 모두 'stock' 전용이라 **문이 하나도 없었다** —
        # 정규장 밖 하루 1,050분과 미국 휴장일 전체가 거절 폭탄 구간이었다.
        # ★`throttle_sec`★ 위와 같다. `_us_stock_closed` 의 `head`·`resume` 도
        #   닫힌 창 안에서는 고정이고(`sess.next_open` 은 분 단위로 굳는다),
        #   정규장이 열리면 `sess.is_open` 이 True 라 여기 들어오지 않는다.
        _us_off = _us_stock_closed(strategy)
        if _us_off is not None:
            _record_check(strategy.id, _us_off, throttle_sec=300)
            return
        met = await _entry_met(strategy, broker, current_price)
        if not met:
            # ★가장 흔한 경우★ 조건이 아직 안 맞은 것뿐인데, 예전에는 아무 기록도
            #   남기지 않아 사용자가 "고장난 건지 대기 중인 건지" 구분할 수 없었다.
            #   현재가와 목표값을 함께 남겨 화면이 그대로 보여줄 수 있게 한다.
            _record_check(
                strategy.id,
                f"진입 조건 대기 중 — 현재가 {current_price:,.2f} / "
                # ★조건은 고객 말로 적는다 (2026-09-27, 조각 ᵈʳᵛ-ᵉⁿᵗˡᵃᵇ)★ 이 줄은 화면이
                #   그대로 그리는 자리다(전략 카드의 🔍 줄) — 그 위 「현재가」는 한국어인데
                #   「조건」만 내부 이름이었다.
                f"조건 {_entry_condition_label(strategy.entry_condition_type, strategy.entry_value)}",
            )
            return
        if (strategy.split_buy_count or 1) > 1:
            # 분할 매수 — 첫 조각 체결(이후 entering 상태에서 나머지 조각)
            await _split_buy_tranche(strategy, broker, current_price, first=True)
        else:
            ok = await _execute_entry(strategy, broker, current_price)
            if ok:
                _high_prices[strategy.id] = current_price
                venue = getattr(strategy, "venue", None) or "auto"
                venue_tag = f" · venue: {venue.upper()}" if strategy.asset_class == "stock" else ""
                _record_check(strategy.id, f"진입 조건 충족 — {current_price:,.2f} 에 매수 체결")
                # ★엔진이 ⟪실제로 평가하는⟫ 매도 조건만 적는다★ 종전에는 TP/SL 두 수를 조건 없이 적어,
                #   보유선·자동보유선을 켜거나 목표선·손절선을 0 으로 둔 전략에도 「TP +2.0% / SL -1.5%」 이 떴다.
                #   판정·글자는 `exit_rules_notice` 한 벌이다(근거는 그 파일 머리말 — 이 함수의 문을 그대로 옮겨 적었다).
                _exit_rules_line = entry_fill_exit_rules_text(
                    take_profit_pct=strategy.take_profit_pct,
                    stop_loss_pct=strategy.stop_loss_pct,
                    hold_line_pct=getattr(strategy, 'hold_line_pct', None),
                    auto_hold_enabled=getattr(strategy, 'auto_hold_enabled', False),
                    trailing_arm_pct=strategy.trailing_arm_pct,
                    trailing_distance_pct=strategy.trailing_distance_pct,
                )
                await _notify(
                    f"🎯 예약 매수 체결 — {strategy.symbol_name or strategy.symbol}{venue_tag}",
                    f"수량 {strategy.entry_fill_qty:.6f} · 체결가 {current_price:.4f}\n"
                    f"{_exit_rules_line}\n"
                    f"인스턴스 #{strategy.instance_id} · 전략 #{strategy.id}",
                    user_id=strategy.user_id,
                )
            else:
                # 조건은 맞았는데 주문이 안 됐다 — 사용자가 알아야 할 상태다.
                # ★증권사가 «뭐라고 하면서» 거절했는지까지 적는다★ 이 문장만으로는
                #   잔고 부족인지·지금이 그 증권사가 안 받는 시간대인지·거래정지
                #   종목인지를 고객이 가릴 수 없어 계좌·연결 고장으로 오해한다.
                #   사유는 `_finalize_execution` 이 원장에 적은 것과 **같은 원문**이다.
                _record_check(
                    strategy.id,
                    "진입 조건은 충족했으나 주문이 체결되지 않았습니다."
                    + _order_fail_suffix(strategy),
                )
        return

    # 분할 매수 진행 중 — 간격 도달 시 다음 조각
    if strategy.status == "entering":
        if buy_halted:
            # ★사유 없이 `return` 하면 화면이 «거짓»을 계속 적는다 (2026-09-27, 조각 ᵈʳᵛ-ᵇʰᵃˡᵗ²⑶)★
            #   종전에는 이 갈래만 `_record_check` 없이 되돌아갔다. 그러면
            #   `last_check_note` 가 **직전 문장에 그대로 굳는다** — 분할 조각을 든
            #   고객의 카드는 바로 아래 휴장 줄(「… 10/02(목) 09:00 부터 이어집니다」)을
            #   매수정지를 켜 둔 내내 계속 적었다. 사실은 해제할 때까지 한 조각도
            #   나가지 않는다(§178: 조용한 무동작은 거짓 문장보다도 낫다).
            #   같은 카드에 「⏸ 매수정지」 배지가 함께 서므로(`ᵈʳᵛ-ᵇʰᵃˡᵗ`) 종전에는
            #   **두 줄이 서로 다른 말**을 했다.
            #   ★`pending_entry` 갈래의 문장을 그대로 쓰지 않는다★ 그쪽은 「조건이
            #   맞아도 신규 매수하지 않습니다」 인데, 이 갈래의 고객은 **이미 일부를
            #   들고 있고** 걸려 있는 것은 «남은 조각»이다 — 물어보는 것이 다르다.
            #   ★`throttle_sec=300` — 그쪽과 같은 이유다★ 매수정지는 고객이 끌 때까지
            #   켜져 있고 이 문장에는 현재가·시각이 안 들어가 켜 둔 내내 글자 하나까지
            #   같다. 여기서 `return` 하므로 아래 장외 throttle 에 닿지 않는다.
            #   해제하면 문장이 달라져 그 즉시 다른 줄이 나간다(5분 안 기다린다).
            _record_check(
                strategy.id,
                "매수정지 상태 — 남은 분할매수 조각을 보류했습니다. "
                "해제하면 이어집니다.",
                throttle_sec=300,
            )
            return  # #43 매수정지 — 남은 분할매수 조각 보류(매수 차단)
        _closed = _kr_stock_closed(strategy)
        if _closed is not None:
            # ★«언제» 이어지는지까지 적는다★ 분할 조각을 든 고객은 연휴 나흘 동안
            #   남은 조각이 언제 도는지 물을 곳이 없었다. 진입 대기·보유중 갈래가
            #   이미 쓰는 그 자리를 그대로 부른다 — 새 판정을 만들지 않는다.
            _record_check(
                strategy.id,
                f"휴장({_closed}) — 남은 분할매수 조각은 "
                f"{_kr_resume_label(strategy)} 부터 이어집니다.",
                throttle_sec=300,
            )
            return
        # 개장일이어도 **접수 시간대 밖**이면 마찬가지다 — venue 시간표로 판정한다
        # (KRX 09:00~15:30 · NXT/SOR 08:00~20:00). 언제 다시 보는지까지 남긴다.
        _off = _kr_offhours_note(strategy)
        if _off is not None:
            _record_check(strategy.id, _off, throttle_sec=300)
            return
        # 미국주식은 위 두 가드가 모두 'stock' 전용이라 **문이 하나도 없었다** —
        # 정규장 밖 하루 1,050분과 미국 휴장일 전체가 거절 폭탄 구간이었다.
        _us_off = _us_stock_closed(strategy)
        if _us_off is not None:
            _record_check(strategy.id, _us_off, throttle_sec=300)
            return
        if _due(strategy.split_next_at):
            await _split_buy_tranche(strategy, broker, current_price, first=False)
        return

    # 분할 매도 진행 중 — 간격 도달 시 다음 조각
    if strategy.status == "exiting":
        _closed = _kr_stock_closed(strategy)
        if _closed is not None:
            # ★«언제» 이어지는지까지 적는다★ 분할매수 갈래와 같은 자리다.
            _record_check(
                strategy.id,
                f"휴장({_closed}) — 남은 분할매도 조각은 "
                f"{_kr_resume_label(strategy)} 부터 이어집니다.",
                throttle_sec=300,
            )
            return
        # 개장일이어도 **접수 시간대 밖**이면 마찬가지다 — venue 시간표로 판정한다
        # (KRX 09:00~15:30 · NXT/SOR 08:00~20:00). 언제 다시 보는지까지 남긴다.
        _off = _kr_offhours_note(strategy)
        if _off is not None:
            _record_check(strategy.id, _off, throttle_sec=300)
            return
        # 미국주식은 위 두 가드가 모두 'stock' 전용이라 **문이 하나도 없었다** —
        # 정규장 밖 하루 1,050분과 미국 휴장일 전체가 거절 폭탄 구간이었다.
        _us_off = _us_stock_closed(strategy)
        if _us_off is not None:
            _record_check(strategy.id, _us_off, throttle_sec=300)
            return
        if _due(strategy.split_next_at):
            await _split_sell_tranche(strategy, broker, current_price,
                                      strategy.exit_reason or "split_exit", first=False)
        return

    # 'entered' — 종가매도 → 차수 물타기 → 절반매도 → 전량 청산 순으로 평가
    if strategy.status == "entered":
        # 0) 휴장일·주말이면 이 아래 **어떤 매도도 접수되지 않는다** — 종가매도도,
        #    익절·손절도, 물타기도. 굳은 직전 종가로 주문을 내 봐야 증권사가
        #    거절할 뿐이므로 내지 않고 사유만 남긴다(§178).
        _closed = _kr_stock_closed(strategy)
        if _closed is not None:
            # 사유는 구체적인 쪽을 남긴다 — '종가매도 시각인데 오늘은 장이 없다'
            # 와 '오늘은 아예 감시할 장이 없다' 는 고객에게 다른 말이다.
            if strategy.sell_at_close and _past_close_time_only(strategy.close_time_kst):
                # ★맨값을 함께 적는다★ `_past_close_time_only` 는 빈 값을 '15:20'
                #   으로 보고 True 를 돌려주므로, 그대로 찍으면 옛 행에서 카드에
                #   「다음 개장일 None 에 실행됩니다」가 나간다(매수 갈래와 같은 자리).
                _record_check(
                    strategy.id,
                    f"휴장({_closed}) — 종가매도는 다음 개장일 "
                    f"{strategy.close_time_kst or '15:20'} 에 실행됩니다.",
                    throttle_sec=300,
                )
            else:
                # ★"09:00" 은 KRX 한 곳만의 시각이다★ ㉠ 과 같은 자리다.
                _record_check(
                    strategy.id,
                    f"휴장({_closed}) — {_kr_resume_label(strategy)} 부터 매도 조건"
                    f"(익절·손절·물타기)을 평가합니다.",
                    throttle_sec=300,
                )
            return
        # 개장일이어도 **접수 시간대 밖**이면 마찬가지다 — venue 시간표로 판정한다
        # (KRX 09:00~15:30 · NXT/SOR 08:00~20:00). 언제 다시 보는지까지 남긴다.
        _off = _kr_offhours_note(strategy)
        if _off is not None:
            _record_check(strategy.id, _off, throttle_sec=300)
            return
        # 미국주식은 위 두 가드가 모두 'stock' 전용이라 **문이 하나도 없었다** —
        # 정규장 밖 하루 1,050분과 미국 휴장일 전체가 거절 폭탄 구간이었다.
        _us_off = _us_stock_closed(strategy)
        if _us_off is not None:
            _record_check(strategy.id, _us_off, throttle_sec=300)
            return
        if (strategy.sell_at_close and strategy.asset_class == "stock"
                and _is_past_close_kst(strategy.close_time_kst)):
            exit_reason = "close_time"
            ok = await _execute_exit(strategy, broker, current_price, exit_reason)
            if ok:
                await _notify(
                    f"🔔 종가 청산 — {strategy.symbol_name or strategy.symbol}",
                    f"장 마감({strategy.close_time_kst}) 도달 → 시장가 청산 · 전략 #{strategy.id}",
                    user_id=strategy.user_id,
                )
                _high_prices.pop(strategy.id, None)
                await _maybe_recurse(strategy, current_price)
            return

        # 1) 차수 물타기: 하락 시 추가 매수(평단 낮춤). 추가하면 이번 폴링은 종료(다음 폴링에 매도 재평가)
        #    #43 매수정지면 물타기(추가매수)는 건너뛴다 — 아래 매도 평가는 그대로 진행(매도 허용).
        if not buy_halted and _dca_should_add(strategy, current_price):
            await _execute_dca_add(strategy, broker, current_price)
            return

        # 1.5) #8 자동보유선(계단식 트레일링 익절) — 활성 시 이 로직이 매도를 전담한다.
        #   • 다음 목표가 도달 → 남은 비중의 scale% 부분매도 + 목표가 자동 상향(레벨+1)
        #   • 직전 목표가(플로어)로 하락 → 남은 전량 청산
        #   • 급락 안전장치로 하드 스탑로스만 병행. (정규 절반매도/TP 는 건너뜀)
        if getattr(strategy, "auto_hold_enabled", False) and (strategy.entry_fill_price or 0) > 0:
            profit_pct = (current_price / strategy.entry_fill_price - 1) * 100
            level = int(getattr(strategy, "auto_hold_level", 0) or 0)
            first = float(getattr(strategy, "auto_hold_first_pct", 3.0) or 3.0)
            step = float(getattr(strategy, "auto_hold_step_pct", 3.0) or 3.0)
            next_target = first + level * step        # 이번에 도달해야 할 목표가 %
            if profit_pct >= next_target:
                await _execute_auto_hold_scale(strategy, broker, current_price, level)
                return
            # 플로어 = 직전 목표가(바로 아래 단계). level>=1 이어야 플로어 존재.
            floor_pct = first + (level - 2) * step
            if level >= 1 and profit_pct <= floor_pct:
                ok = await _execute_exit(strategy, broker, current_price, "auto_hold_floor")
                if ok:
                    _high_prices.pop(strategy.id, None)
                    await _notify(
                        f"🔻 자동보유선 청산 — {strategy.symbol_name or strategy.symbol}",
                        f"직전 목표가(플로어 {floor_pct:+.1f}%) 하락 터치 → 남은 전량 청산 · 전략 #{strategy.id}",
                        user_id=strategy.user_id,
                    )
                    await _maybe_recurse(strategy, current_price)
                return
            # 급락 안전장치 — 하드 스탑로스만(자동보유선 자체 플로어와 별개)
            if strategy.stop_loss_pct and profit_pct <= -abs(strategy.stop_loss_pct):
                ok = await _execute_exit(strategy, broker, current_price, "stop_loss")
                if ok:
                    _high_prices.pop(strategy.id, None)
                    await _maybe_recurse(strategy, current_price)
                return
            return  # 자동보유선 관리 중 — 정규 매도 로직 스킵

        # 2) 절반매도: 평단 대비 +half_sell_pct 도달 + 아직 절반매도 안 했으면 절반 청산(보유 계속)
        if strategy.half_sell_pct and not strategy.half_sold and (strategy.entry_fill_price or 0) > 0:
            profit_pct = (current_price / strategy.entry_fill_price - 1) * 100
            if profit_pct >= strategy.half_sell_pct:
                await _execute_half_sell(strategy, broker, current_price)
                # ★«수량 0» 갈래 하나만 아래로 통과시킨다★ `half_sold` 는 성공해야만
                #   True 가 되므로, 절반이 1주에 못 미치는 전략은 매 사이클 이 가지로
                #   들어갔다 나오며 익절·손절이 **한 번도** 평가되지 않았다 — 손절선을
                #   지나도 안 팔렸다. 그 갈래는 주문을 한 건도 내지 않았고 앞으로도 낼
                #   수 없으므로 통과시켜도 이중 매도가 되지 않는다. 거절·예외·접수불명·
                #   멱등 스킵은 그대로 return 한다(거절 직후 전량 청산 금지).
                if not getattr(strategy, "_half_sell_qty_zero", False):
                    return

        # 3) 청산 (TP/SL/트레일링) — 분할매도면 조각으로, 아니면 전량
        high = _high_prices.get(strategy.id, current_price)
        exit_reason = _check_exit_condition(strategy, current_price, high)
        if exit_reason:
            if (strategy.split_sell_count or 1) > 1:
                await _split_sell_tranche(strategy, broker, current_price, exit_reason, first=True)
                return
            ok = await _execute_exit(strategy, broker, current_price, exit_reason)
            if ok:
                pnl = (current_price - strategy.entry_fill_price) * strategy.entry_fill_qty
                pnl_pct = (current_price / strategy.entry_fill_price - 1) * 100
                emoji = "💰" if pnl > 0 else "🔻"
                venue = getattr(strategy, "venue", None) or "auto"
                venue_tag = f" · venue: {venue.upper()}" if strategy.asset_class == "stock" else ""
                await _notify(
                    # ★사유는 고객 말로 적는다 (2026-09-27, 조각 ᵈʳᵛ-ˣʳˡᵃᵇ)★ 같은 청산을
                    #   카드(🔍 줄)는 `_exit_reason_label` 로 「익절」이라 적는데 폰 알림
                    #   제목만 `take_profit` 이라는 내부 이름을 그대로 내보냈다. 모르는
                    #   사유는 그 함수가 원문을 그대로 돌려주므로 지어내지 않는다(§178).
                    f"{emoji} 예약 매도 체결 — {strategy.symbol_name or strategy.symbol}"
                    f" ({_exit_reason_label(exit_reason)}){venue_tag}",
                    f"진입 {strategy.entry_fill_price:.4f} → 청산 {current_price:.4f}\n"
                    f"손익 {pnl:+,.0f} ({pnl_pct:+.2f}%)\n"
                    # ★「보유 기간」 은 ⟪이 칸이 재는 것이 아니었다⟫★ 그 자리에 실린 것은
                    #   ⟪수량⟫ 이다 — 엔진은 이 푸시에서 보유 기간을 한 번도 안 잰다.
                    #   형제 푸시 둘(예약 진입 `:4641` · 종가매수 `:4509`)이 이미 쓰는
                    #   「수량」 이라는 그 낱말로 적는다(새 어휘 0글자).
                    # ★단위를 「주」 로 못 박지 않는다★ 이 갈래는 자산군을 가리지 않으므로
                    #   코인(소수 수량)·국내 선물·옵션도 이 줄을 받는다. 바로 윗줄의
                    #   `venue_tag` 가 `asset_class == "stock"` 을 보면서도 이 칸만
                    #   「주」 로 박혀 있었다 — 정본 한 벌(`asset_class_qty_unit`)을 부른다.
                    f"수량 {strategy.entry_fill_qty:.6f}{asset_class_qty_unit(strategy.asset_class)}"
                    f" · 인스턴스 #{strategy.instance_id} · 전략 #{strategy.id}",
                    user_id=strategy.user_id,
                    category=exit_push_category(exit_reason),
                )
                _high_prices.pop(strategy.id, None)
                await _maybe_recurse(strategy, current_price)


async def _maybe_recurse(strategy: ScheduledStrategy, current_price: float) -> None:
    """반복매매(recursive): 전량 청산 후 만료 전이고 사이클 여유가 있으면 진입 재무장.

    status 를 pending_entry 로 되돌리고 런타임 상태(체결/차수/절반매도)를 초기화한다.
    """
    if not strategy.recursive:
        return
    db = SessionLocal()
    try:
        s = db.query(ScheduledStrategy).filter(ScheduledStrategy.id == strategy.id).first()
        if not s or s.status != "exited":
            return
        # 만료 체크
        exp = s.expires_at
        if exp is not None and exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp and datetime.now(timezone.utc) >= exp:
            return
        # 사이클 한도 체크 (0 = 무제한)
        s.cycle_count = (s.cycle_count or 0) + 1
        if s.recursive_max_cycles and s.cycle_count >= s.recursive_max_cycles:
            db.commit()  # 마지막 사이클 카운트만 반영, 재무장 안 함
            return
        # ★비우기 전에 «끝난 사이클» 을 감사 원장에 한 행으로 남긴다★
        #   아래에서 status 를 pending_entry 로, exit_filled_at 을 None 으로
        #   되돌리는 순간 이 사이클은 **집계하는 모든 자리에서 사라진다** —
        #   집계는 전부 `status == "exited"` 를 걸러 세기 때문이다
        #   (`closing_pnl` 15:30 푸시 · `daily_stats` · 통계·승률).
        #   그래서 반복매매만 돌리는 고객은 오늘 다섯 번을 청산하고도 장 마감
        #   알림에서 「청산된 예약매매 없음」 을 받았다. 행에서 지우기 전에
        #   장부에 옮겨 적는다 — 지우는 것과 적는 것이 같은 자리에 있어야
        #   다음 사람이 한쪽만 고치지 못한다.
        finished = {
            "cycle": s.cycle_count,
            "realized_pnl": float(s.realized_pnl or 0.0),
            "realized_pnl_pct": float(s.realized_pnl_pct or 0.0),
            "exit_reason": s.exit_reason or "",
            "exit_filled_at": (s.exit_filled_at.isoformat()
                               if s.exit_filled_at is not None else None),
        }
        finished_qty, finished_px = s.exit_fill_qty, s.exit_fill_price
        # 계좌가 모의인지는 이 세션에서 읽는다 — 재무장 자리에는 브로커가 없다.
        cycle_is_mock = bool(
            db.query(TradingInstance.is_mock)
            .filter(TradingInstance.id == s.instance_id)
            .scalar()
        )
        # 재무장 — 런타임 상태 초기화
        s.status = "pending_entry"
        s.entry_filled_at = None
        s.entry_fill_price = 0.0
        s.entry_fill_qty = 0.0
        s.exit_filled_at = None
        s.exit_fill_price = 0.0
        # ★사이클마다 비운다★ 안 비우면 다음 사이클의 분할·계단 청산이 지난 사이클의
        #   판 수량 위에 더해져 「30주 매도」 같은 없는 수가 화면에 뜬다.
        s.exit_fill_qty = None
        # ★번 돈도 «이 사이클» 이다 — 판 수량과 짝이 맞아야 한다★
        #   여태 이 둘만 안 비웠다. 전량청산 갈래는 `= pnl` 로 덮어써서 우연히
        #   맞았지만, 조각 갈래(분할매도·자동보유선 계단)는 늘 `+=` 라 **지난
        #   사이클에서 번 돈 위에** 이번 조각을 더했다 — 카드·거래내역·통계의
        #   「실현손익」 이 두 사이클 합이 되고, 율은 바로 위에서 비운
        #   `exit_fill_qty`(=이번 사이클 판 수량)와 짝지어져 어느 쪽도 아닌
        #   수가 된다(`realized_pnl / (진입가 × 판 수량)`). 한 행은 한 사이클을
        #   적는다 — 세 갈래가 같은 규약이 된다.
        s.realized_pnl = 0.0
        s.realized_pnl_pct = 0.0
        s.exit_reason = ""
        s.dca_current_tier = 0
        s.dca_last_fill_price = 0.0
        s.half_sold = False
        s.auto_hold_level = 0   # #8 자동보유선 레벨 초기화(재무장)
        s.split_buy_done = 0
        s.split_sell_done = 0
        s.split_next_at = None
        db.commit()
        # ★커밋이 끝난 뒤에 적는다★ 먼저 적고 커밋이 깨지면 행은 `exited` 인 채
        #   장부에도 남아 **한 사이클이 두 번 세어진다.** 반대로 커밋이 끝난 뒤
        #   기록이 실패하면 그 사이클은 한 번도 안 세어지고, `_trade_log` 가
        #   그 실패를 경고로 남긴다(조용히 사라지지 않는다).
        _trade_log(s, None, event=CYCLE_EXIT_EVENT, source="recursive", side="SELL",
                   filled_qty=finished_qty, filled_price=finished_px,
                   status="SUCCESS", is_mock=cycle_is_mock,
                   message=f"반복매매 재무장(사이클 {finished['cycle']})",
                   meta=finished)
        logger.info(f"[ScheduledStrategy #{s.id}] 반복매매 재무장 (사이클 {s.cycle_count})")
    finally:
        db.close()


# ── S3 재기동 대사 (reconciliation) ─────────────────────────────────────────
# NautilusTrader reconciliation 개념 + python-kis pending_orders() 패턴(09 문서 §2).
# 서버 재기동 시 미확정(submitting/acked) OrderExecution 을 브로커 체결/미체결 조회로
# filled/rejected 확정. 판단 불가는 유지 + 경고(§178 — 단정 금지, 규칙 6).


def _day_compact(trading_day: str) -> str:
    """'YYYY-MM-DD' → 'YYYYMMDD' (KIS 조회 파라미터 형식)."""
    return (trading_day or "").replace("-", "")


async def _get_reconcile_broker(instance_id: int, asset_class: Optional[str]):
    """대사용 브로커 어댑터 확보 — _evaluate_one 과 동일 경로. 실패 시 None(정직 스킵)."""
    from app.adapters.unified_registry import UnifiedRegistry
    from app.services.instance_manager import _decrypt

    db = SessionLocal()
    try:
        inst = db.query(TradingInstance).filter(TradingInstance.id == instance_id).first()
        if inst is None:
            return None
        return await UnifiedRegistry.get_adapter_async(
            user_id=inst.user_id,
            broker_type=inst.broker_type,
            account_no=inst.account_no,
            is_mock=inst.is_mock,
            api_key=_decrypt(inst.api_key_enc) if inst.api_key_enc else None,
            api_secret=_decrypt(inst.api_secret_enc) if inst.api_secret_enc else None,
            connection_type=getattr(inst, "connection_type", "openapi"),
            asset_class=asset_class or getattr(inst, "asset_class", None),
            instance_id=inst.id,
        )
    except Exception as exc:  # noqa: BLE001
        logger.warning("[Reconcile] 브로커 어댑터 확보 실패 instance=%s: %s", instance_id, exc)
        return None
    finally:
        db.close()


def _mark_reconciled(execution_id: int, *, status: str,
                     broker_order_no: Optional[str] = None,
                     fill_qty: Optional[float] = None,
                     fill_price: Optional[float] = None,
                     note: str = "") -> None:
    """대사 결과를 OrderExecution 행에 기록."""
    db = SessionLocal()
    try:
        row = db.query(OrderExecution).filter(OrderExecution.id == execution_id).first()
        if row is None:
            return
        row.status = status
        if broker_order_no:
            row.broker_order_no = broker_order_no
        if fill_qty is not None and fill_qty > 0:
            row.fill_qty = fill_qty
        if fill_price is not None and fill_price > 0:
            row.fill_price = fill_price
        if note:
            row.error_message = (f"{note} | {row.error_message or ''}")[:2000]
        row.updated_at = datetime.now(timezone.utc)
        db.commit()
    finally:
        db.close()
    # 대사로 체결이 확정되면 ★전략 행에도 되쓴다★(§178) — 재기동 전에 체결된 주문의
    # 진짜 체결가가 고객 화면에 반영되는 유일한 경로다. 커밋 이후에 호출한다(별도 세션).
    if status == "filled":
        _sync_strategy_fill(execution_id, fill_price=float(fill_price or 0),
                            fill_qty=float(fill_qty or 0), source="reconcile")


def _warn_if_contradicts(snap: dict, final_status: str) -> None:
    """대사 결과가 ScheduledStrategy 상태와 모순되면 로그로 표면화.

    §178 — 조용히 덮지 않는다. 자동 수정도 하지 않는다(전략 상태의 진실은
    ScheduledStrategy, 주문의 진실은 OrderExecution — 모순은 사람이 확인).
    """
    s_status = snap.get("strategy_status")
    b = snap.get("boundary") or ""
    action = snap.get("action")
    contradiction = None
    if (action == "BUY" and b.startswith("entry")
            and final_status in ("filled", "acked") and s_status == "pending_entry"):
        contradiction = "매수 entry 가 브로커에 접수/체결됐는데 전략은 아직 pending_entry"
    elif (action == "SELL" and b.startswith("exit_")
            and final_status == "rejected" and s_status == "exited"):
        contradiction = "exit 주문이 접수 안 됨(rejected)인데 전략은 exited — 실포지션 잔존 가능"
    elif (action == "SELL" and b.startswith("exit_")
            and final_status in ("filled", "acked") and s_status == "entered"):
        contradiction = "exit 이 접수/체결됐는데 전략은 entered — 상태 전이 유실 가능"
    if contradiction:
        logger.warning(
            "[Reconcile][모순] 전략 #%s exec=%s: %s (전략상태=%s, 대사결과=%s) "
            "— 자동 수정하지 않음, 확인 필요(§178)",
            snap.get("sid"), snap.get("exec_id"), contradiction, s_status, final_status,
        )


async def _reconcile_one(exec_id: int, broker_getter) -> str:
    """미확정 실행 1건 대사. 반환: filled/acked/rejected/kept/skipped.

      - broker_order_no 있음(acked): get_order_fills 로 체결 확인 —
        전량 체결 → filled / 미체결·부분 → acked 유지(정상, §178) / 미발견 → 유지+경고
      - broker_order_no 없음(AMBIGUOUS_DISCONNECT submitting): list_day_orders 로
        종목+방향+수량 매칭 — 1건 매칭 → acked/filled 확정 / 0건(조회 성공) →
        접수 안 됨 확정 = rejected / 다건·조회 실패 → 판단 불가 유지+경고
    """
    db = SessionLocal()
    try:
        row = db.query(OrderExecution).filter(OrderExecution.id == exec_id).first()
        if row is None or row.status not in ("submitting", "acked"):
            return "skipped"
        strategy = db.query(ScheduledStrategy).filter(
            ScheduledStrategy.id == row.strategy_id).first()
        if strategy is None:
            logger.warning("[Reconcile] exec=%s 전략(#%s) 없음 — 유지", exec_id, row.strategy_id)
            return "kept"
        snap = {
            "exec_id": exec_id, "sid": strategy.id, "action": row.action,
            "boundary": row.boundary, "qty": row.qty, "trading_day": row.trading_day,
            "broker_order_no": row.broker_order_no, "row_status": row.status,
            "symbol": strategy.symbol, "strategy_status": strategy.status,
            "instance_id": strategy.instance_id, "asset_class": strategy.asset_class,
        }
        # 이미 다른 실행 행과 연결된 주문번호 집합 — 무주문번호 행 매칭 시 제외
        linked = {
            r.broker_order_no
            for r in db.query(OrderExecution).filter(
                OrderExecution.strategy_id == row.strategy_id,
                OrderExecution.broker_order_no.isnot(None),
            ).all()
        }
    finally:
        db.close()

    broker = await broker_getter(snap["instance_id"], snap["asset_class"])
    if broker is None:
        # 브로커 자격증명/어댑터 없음 — 정직하게 건너뛰고 로그(위조 확정 금지)
        logger.warning("[Reconcile] exec=%s 브로커 자격증명/어댑터 없음 — 정직 스킵(상태 유지)",
                       exec_id)
        return "skipped"
    if not hasattr(broker, "get_order_fills"):
        logger.info("[Reconcile] exec=%s 브로커(%s) 체결 조회 미지원 — 유지",
                    exec_id, type(broker).__name__)
        return "skipped"

    day = _day_compact(snap["trading_day"])

    # ① 주문번호가 있는 행 — 체결 조회로 직접 확정
    if snap["broker_order_no"]:
        try:
            info = await _call(broker.get_order_fills, snap["broker_order_no"], day)
        except Exception as exc:  # noqa: BLE001
            logger.warning("[Reconcile] exec=%s 체결 조회 예외 — 유지: %s", exec_id, exc)
            return "kept"
        if not isinstance(info, dict):
            return "kept"
        if info.get("found"):
            fq = float(info.get("filled_qty") or 0)
            oq = float(info.get("order_qty") or 0)
            fp = float(info.get("filled_price") or 0)
            if fq > 0 and (oq <= 0 or fq >= oq):
                _mark_reconciled(exec_id, status="filled", fill_qty=fq, fill_price=fp,
                                 note="RECONCILED_FILLED: 재기동 대사로 체결 확정")
                _apply_circuit_breaker(snap["sid"], "filled")
                _warn_if_contradicts(snap, "filled")
                return "filled"
            # 접수 확인 + 미체결/부분체결 — acked 확정(미체결 지정가는 정상, §178)
            _mark_reconciled(exec_id, status="acked",
                             fill_qty=fq if fq > 0 else None,
                             fill_price=fp if fq > 0 else None,
                             note="RECONCILED_ACKED: 접수 확인, 미체결/부분체결 잔존(정상)")
            _apply_circuit_breaker(snap["sid"], "acked")
            _warn_if_contradicts(snap, "acked")
            return "acked"
        logger.warning(
            "[Reconcile] exec=%s 주문번호=%s 가 당일(%s) 조회에 없음 — 판단 불가, "
            "유지+경고 (msg=%s)", exec_id, snap["broker_order_no"], day,
            (info.get("status_name") or "")[:200],
        )
        return "kept"

    # ② 주문번호 없는 submitting(AMBIGUOUS_DISCONNECT) — 당일 주문 목록 매칭
    if not hasattr(broker, "list_day_orders"):
        logger.warning("[Reconcile] exec=%s 주문번호 없음 + 브로커(%s) 목록 조회 미지원 "
                       "— 판단 불가, 유지", exec_id, type(broker).__name__)
        return "kept"
    try:
        orders = await _call(broker.list_day_orders, day)
    except Exception as exc:  # noqa: BLE001
        logger.warning("[Reconcile] exec=%s 주문 목록 조회 예외 — 유지: %s", exec_id, exc)
        return "kept"
    if orders is None:
        # 조회 '실패' — 접수 안 됨으로 단정 금지(규칙 6), 유지+경고
        logger.warning("[Reconcile] exec=%s 당일 주문 목록 조회 실패 — 판단 불가, 유지", exec_id)
        return "kept"
    cands = [
        o for o in orders
        if str(o.get("symbol", "")) == str(snap["symbol"])
        and str(o.get("side", "")).upper() == str(snap["action"]).upper()
        and abs(float(o.get("order_qty") or 0) - float(snap["qty"] or 0)) < 1e-9
        and o.get("order_no") not in linked
    ]
    if len(cands) == 1:
        o = cands[0]
        fq = float(o.get("filled_qty") or 0)
        oq = float(o.get("order_qty") or 0)
        fp = float(o.get("filled_price") or 0)
        st = "filled" if (fq > 0 and (oq <= 0 or fq >= oq)) else "acked"
        _mark_reconciled(exec_id, status=st, broker_order_no=str(o.get("order_no") or "") or None,
                         fill_qty=fq if fq > 0 else None,
                         fill_price=fp if fq > 0 else None,
                         note=f"RECONCILED_{st.upper()}: 당일 주문 목록 매칭으로 확정")
        _apply_circuit_breaker(snap["sid"], st)
        _warn_if_contradicts(snap, st)
        return st
    if len(cands) == 0:
        # 목록 조회가 '성공'했는데 매칭이 없다 = 브로커에 접수되지 않았음이 확정
        _mark_reconciled(exec_id, status="rejected",
                         note="RECONCILED_REJECTED: 당일 주문 목록에 없음 — 접수 안 됨 확정")
        _apply_circuit_breaker(snap["sid"], "rejected")
        _warn_if_contradicts(snap, "rejected")
        return "rejected"
    logger.warning("[Reconcile] exec=%s 매칭 후보 %s건(모호) — 판단 불가, 유지+경고",
                   exec_id, len(cands))
    return "kept"


async def reconcile_unsettled_executions(broker_getter=None) -> dict:
    """★재기동 대사★ — main.py lifespan 복구 훅에서 호출 (ALPHA_SKIP_SCHEDULERS=1 이면
    lifespan 이 이 함수를 아예 부르지 않는다 — 테스트 오염 방지).

    submitting(AMBIGUOUS_DISCONNECT 포함)/acked 행 전체를 브로커 조회로 대사해
    filled/rejected 를 확정하고, 판단 불가는 유지+경고한다. 대사 확정(rejected/filled)은
    S4 CB 카운터에도 반영된다(불명 상태에서는 세지 않던 것을 확정 시점에 반영).
    반환: 결과 요약 dict (로그/테스트 검증용).
    """
    getter = broker_getter or _get_reconcile_broker
    summary = {"checked": 0, "filled": 0, "acked": 0, "rejected": 0, "kept": 0, "skipped": 0}
    db = SessionLocal()
    try:
        ids = [
            r.id for r in db.query(OrderExecution)
            .filter(OrderExecution.status.in_(("submitting", "acked")))
            .order_by(OrderExecution.id).all()
        ]
    finally:
        db.close()
    if not ids:
        logger.info("[Reconcile] 재기동 대사 — 미확정 주문 없음")
        return summary
    logger.info("[Reconcile] 재기동 대사 시작 — 미확정 %s건", len(ids))
    for exec_id in ids:
        try:
            outcome = await _reconcile_one(exec_id, getter)
        except Exception as exc:  # noqa: BLE001
            outcome = "kept"
            logger.warning("[Reconcile] exec=%s 대사 예외 — 유지: %s", exec_id, exc)
        summary["checked"] += 1
        summary[outcome] = summary.get(outcome, 0) + 1
    logger.info("[Reconcile] 재기동 대사 완료 — %s", summary)
    return summary


async def run_scheduled_strategy_cycle() -> list:
    """활성 예약 매매를 **한 바퀴** 평가하고, 이번 바퀴에 본 전략들을 돌려준다.

    ★왜 떼어냈나 (2026-09-16)★ 종전에는 이 본문이 `while True:` 안에 통째로
    들어 있어, 「인스턴스 여러 개를 동시에 굴려도 서로 섞이지 않는가」를 테스트로
    확인할 방법이 없었다(루프를 부르면 영원히 안 끝난다). 회장님 지시(2026-09-06)
    「인스턴스 동시에 여러개 가동 되는지도 테스트해봐야돼」를 실제 루프 본문으로
    재려면 한 바퀴만 부를 수 있어야 한다.

    ★동작은 한 줄도 바꾸지 않았다★ 폴링 표시·활성 조회·병렬 평가·예외 기록까지
    순서와 내용이 종전과 같다. 잘라 낸 것은 `while` 과 `sleep` 뿐이고, 그 둘은
    아래 `run_scheduled_strategy_loop` 에 그대로 남았다.

    Returns: 이번 바퀴에 평가한 `ScheduledStrategy` 목록(다음 폴링 간격을 정하는
    데 쓴다). 조회 자체가 터지면 빈 목록이다 — 그때는 긴 간격으로 쉰다.
    """
    # ★한 바퀴의 «시작»에 찍는다★ 평가가 터지든(except) 활성 전략이 0개든
    #   루프 자체는 돌았다 — 그게 「엔진이 살아 있는가」의 답이다.
    mark_engine_poll()
    active: list = []
    try:
        db = SessionLocal()
        try:
            # S4: 'paused'(Circuit Breaker) 는 ACTIVE_STATUSES 에 없어 폴링 제외
            active = db.query(ScheduledStrategy).filter(
                ScheduledStrategy.status.in_(list(ACTIVE_STATUSES))
            ).all()
        finally:
            db.close()

        if active:
            # 병렬 평가 (각 전략 독립)
            # ★결과를 반드시 확인한다★ `return_exceptions=True` 는 예외를
            #   '결과값' 으로 바꿔 돌려줄 뿐, 아무도 안 보면 **그대로 사라진다.**
            #   전략 하나가 매 사이클 터져도 로그 한 줄 없이 조용히 아무 일도
            #   일어나지 않았고, 고객은 '실행중' 표시만 봤다(§178).
            #   한 전략의 실패가 다른 전략을 막지 않도록 gather 는 그대로 두되,
            #   어떤 전략이 왜 터졌는지는 반드시 남긴다.
            results = await asyncio.gather(
                *[_evaluate_one(s) for s in active], return_exceptions=True,
            )
            for s, r in zip(active, results):
                if isinstance(r, BaseException):
                    logger.error(
                        "[ScheduledStrategy #%s] 평가 중 예외 — %s: %s "
                        "(다른 전략은 계속 평가됨)",
                        s.id, type(r).__name__, r, exc_info=r,
                    )
                    _record_check(s.id, f"점검 중 오류 — {type(r).__name__}: {r}"[:200])
    except Exception as exc:  # noqa: BLE001
        logger.warning(f"[ScheduledStrategy] loop error: {exc}")
    return active


async def run_scheduled_strategy_loop() -> None:
    """모든 활성 예약 매매를 주기적으로 평가. main.py lifespan 에서 task 로 등록."""
    logger.info("[ScheduledStrategy] 예약 매매 엔진 시작 (30초 주기)")
    while True:
        active = await run_scheduled_strategy_cycle()
        # entered/분할진행(entering·exiting) 있으면 10초, 아니면 30초 주기
        # ★종전의 `if 'active' in dir()` 를 대신한다★ 그 판정은 「조회가 터져
        #   변수가 아예 안 생겼는가」를 보려던 것인데, 이제 한 바퀴 함수가 어떤
        #   경우에도 목록(터졌으면 빈 목록)을 돌려주므로 그대로 세면 된다.
        any_active = any(s.status in ("entered", "entering", "exiting") for s in active)
        await asyncio.sleep(ENTERED_POLL_SEC if any_active else POLL_INTERVAL_SEC)
