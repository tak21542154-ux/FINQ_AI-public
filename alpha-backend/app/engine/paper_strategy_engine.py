"""모의투자 전략매매 엔진 — N차 분할매수·목표가·손절가·반복매매 (Phase 1).

★재사용 vs 복제 — 이 파일의 핵심 설계 결정★

실전 예약매매(`app/engine/scheduled_strategy_engine.py`)가 "진입해야 하는가·
물타기 다음 차수인가·익절/손절인가"를 판정하는 함수들은 이미 **순수 함수**다
(DB·브로커 호출이 없고, `strategy` 라는 이름의 duck-typed 객체 속성만 읽는다).
그래서 이 엔진은 그 함수들을 **그대로 import 해서 쓴다** — 복제하지 않는다:

  · `_check_entry_condition` / `_entry_met`  — 진입 조건 판정(가격·지표·조건검색).
    `_entry_met(strategy, broker, price)` 의 `broker` 는 캔들 조달이 안 되면
    `None` 이어도 안전하게 미리보기와 같은 조달 경로(`_daily_closes_via_chart`)로
    떨어진다 — 실측(이 파일 작성 시 코드 추적): `_recent_closes` 는
    `getattr(broker, meth, None)` 로만 쓰고, stock/us_stock 분기는 broker 를
    아예 보지 않는다. `_condition_entry_met`(finq_condition/조건검색)도 broker 를
    쓰지 않는다. 그래서 `broker=None` 으로 안전하게 재사용할 수 있다.
  · `_dca_should_add`      — 차수 물타기(DCA) 다음 차수 트리거 판정.
  · `_check_exit_condition` — 익절/손절/트레일링/보유선 판정.
  · `_weighted_avg`        — 물타기 가중평균 평단가.
  · `_blend_exit_pct`      — 조각 청산(절반매도 뒤 전량청산)의 수익률 가중평균.
  · `_exit_reason_label` / `_strategy_status_label` — 고객이 읽는 한국어 표기.

이렇게 재사용하는 이유는 토니가 지적한 핵심 요구사항 때문이다: "실전과 모의가
같은 조건에서 다른 판단을 내리면 모의로 검증한 전략이 실전과 다르게 움직인다."
위 함수들을 import 만 하므로(수정 금지) 실전 쪽 동작은 1바이트도 바뀌지 않는다.

★복제한 것— 왜★

  · 주문 사이즈 계산(`_calc_entry_qty`)만 복제했다. 실전의 `_calc_qty` 는
    `percent_balance` 산정에 **브로커 어댑터의 비동기 `get_balance()`** 를 쓰는데,
    모의투자는 브로커가 없고 `PaperAccount.available_cash()` 를 동기로 바로 읽을
    수 있어 그 쪽이 더 간단하고 정확하다. 공식(usdt/krw/shares/percent_balance
    네 갈래)은 숫자 하나까지 `_calc_qty` 와 같다 — 이것은 "판단"이 아니라 단순
    산술이므로 두 엔진이 갈릴 위험이 없다(계약 테스트
    `tests/test_paper_strategy_engine.py::TestQtyFormulaParity` 로 고정).
  · 상태 전이(진입 체결 후 `dca_current_tier=1` 로 세팅 등)·실행 순서(DCA →
    절반매도 → 전량청산)·반복매매 재무장 필드 초기화는 실전의 `_evaluate_one`/
    `_maybe_recurse` 흐름을 그대로 옮겨 적었다 — 그 함수들 자체는 브로커·
    OrderExecution·서킷브레이커·국내 시간표 게이트·OCX 브릿지 점검이 전부 한
    함수에 섞여 있어(5,600줄 파일 전체가 한 함수 `_evaluate_one`) import 로
    떼어 쓸 수 없었다. 흐름만 같게 옮기고 로직(각 분기의 판정)은 전부 위에서
    import 한 순수 함수에 맡긴다.

★이번(Phase 1)에서 평가하지 않는 것 — §178 정직하게 적는다★

  자동보유선(계단식 트레일링 — `auto_hold_*`)·분할매수/매도(`split_*`)·
  종가매수/매도(`sell_at_close`/`buy_at_close`)·신용거래(`use_credit`)는
  `PaperScheduledStrategy` 모델에 컬럼은 있지만(Phase 2 폼 재사용 목적) 이
  엔진은 아직 그 값을 읽지 않는다. 등록은 받아도 효과가 없다 — API 응답에
  고지해야 한다(라우트 쪭 책임, `app/api/routes/paper_strategy.py` 참고).

★주문 실행은 이 파일이 직접 하지 않는다★ 전부
`app/services/paper_trading_service.place_order()` 를 통해서만 낸다 —
그 함수가 쓰는 `app/engine/paper_fill.py`(실호가 소진 체결)·`PaperAccount`
(보유·예수금)을 그대로 탄다. 실전 브로커 어댑터는 이 파일에서 한 번도
import 하지 않는다.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.paper_strategy import ACTIVE_STATUSES, PaperScheduledStrategy
from app.services import paper_trading_service as svc

# ── 실전 엔진의 순수 판단 함수 — import 만 한다(수정 금지, 복제 금지) ──────────
from app.engine.scheduled_strategy_engine import (
    _blend_exit_pct,
    _check_exit_condition,
    _dca_should_add,
    _entry_met,
    _exit_reason_label,
    _strategy_status_label,
    _weighted_avg,
)

logger = logging.getLogger(__name__)

#: paper_trading_service.MARKETS 키 → 실전 엔진의 asset_class 이름.
#: `_entry_met`(지표 판정)가 이 이름으로 분기한다. 실전 미리보기
#: (`app/api/routes/scheduled_strategy.py::PREVIEW_CHART_MARKET`)의 역방향
#: 매핑과 같은 짝이다 — 따로 두면 한쪽만 자산군이 늘어 다시 어긋난다.
MARKET_TO_ASSET_CLASS: Dict[str, str] = {
    "kr_stock": "stock",
    "crypto": "crypto",
    "us_stock": "us_stock",
    "spot": "spot",
    "futures": "futures",
}


def _asset_class_for(market: str) -> str:
    return MARKET_TO_ASSET_CLASS.get(market, market)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _record_check(strategy: PaperScheduledStrategy, note: str) -> None:
    """고객이 전략 카드에서 보는 '마지막 점검' 한 줄. 조용한 무동작을 남기지 않는다(§178)."""
    strategy.last_check_at = _now()
    strategy.last_check_note = (note or "")[:200]


def _exit_order_type(strategy: PaperScheduledStrategy) -> str:
    return "시장가" if strategy.use_market_exit else "지정가"


def _calc_entry_qty(strategy: PaperScheduledStrategy, acc, current_price: float,
                    size_value: float) -> "tuple[float, str]":
    """매수 수량 계산 — `scheduled_strategy_engine._calc_qty` 와 같은 공식(복제 이유는
    모듈 docstring 참고). 반환: (수량, 0이 된 사유 — 수량>0이면 빈 문자열)."""
    st = strategy.entry_size_type
    if st in ("usdt", "krw"):
        qty = size_value / max(current_price, 1e-9)
    elif st == "shares":
        qty = size_value
    elif st == "percent_balance":
        avail = acc.available_cash()
        if avail <= 0:
            return 0.0, "주문가능 금액이 0 입니다"
        qty = (avail * (size_value / 100.0)) / max(current_price, 1e-9)
    else:
        qty = size_value
    raw = qty
    if acc.integer_qty:
        qty = int(qty)
    if qty > 0:
        return qty, ""
    unit = "주" if acc.integer_qty else "개"
    if raw > 0:
        return 0.0, f"계산된 주문 수량이 {raw:.6f}{unit} 로 1{unit}에 못 미쳐 0{unit}이 됩니다"
    return 0.0, "설정된 주문 크기로 계산한 수량이 0 입니다"


async def _place(db: Session, strategy: PaperScheduledStrategy, side: str, qty: float,
                 current_price: float, *, market_order: bool = True) -> dict:
    """주문 한 건 — 반드시 `paper_trading_service.place_order()` 를 거친다(실호가 소진)."""
    order_type = "시장가" if market_order else "지정가"
    limit_price = None if market_order else current_price
    return await svc.place_order(
        db, strategy.user_id, strategy.symbol, side, qty,
        order_type=order_type, limit_price=limit_price, market=strategy.market,
    )


# ── 진입 ─────────────────────────────────────────────────────────────────────

async def _evaluate_pending_entry(db: Session, strategy: PaperScheduledStrategy,
                                  acc, current_price: float) -> None:
    met = await _entry_met(strategy, None, current_price)
    if not met:
        _record_check(strategy, f"진입 조건 대기 중 — 현재가 {current_price:,.4f}")
        return

    qty, zero_reason = _calc_entry_qty(strategy, acc, current_price, strategy.entry_size_value)
    if qty <= 0:
        _record_check(strategy, f"진입 조건 충족했지만 매수 보류 — {zero_reason}")
        return

    # ★진입은 시장가로 낸다 — 실전과의 의도적인 차이(확인필요)★
    #   실전 엔진의 기본 진입 주문유형은 '지정가'(buy_at_close 가 아닌 한)다.
    #   그런데 그 지정가는 "이번 폴링에서 조회한 current_price" 를 그대로 거는
    #   것이라 사실상 "지금 이 가격에 사라"는 뜻이고, 틱 반올림·그 사이 가격
    #   변동에 따라 대기(resting)로 빠질 수 있다. 모의투자는 상주 루프가 없는
    #   "조회 시점 평가" 구조라 대기로 빠지면 다음 조회(사용자가 화면을 다시
    #   열 때)까지 체결이 미뤄진다. 트리거가 이미 "지금 사라"는 의미이므로
    #   즉시체결을 보장하는 시장가가 더 정확히 그 의도를 반영한다고 판단해
    #   의도적으로 다르게 했다 — 토니 확인 필요.
    res = await _place(db, strategy, "buy", qty, current_price, market_order=True)
    filled = float(res.get("filled_qty") or 0)
    if res.get("ok") and filled > 0:
        avg_price = float(res.get("avg_price") or current_price)
        strategy.status = "entered"
        strategy.entry_filled_at = _now()
        strategy.entry_fill_price = avg_price
        strategy.entry_fill_qty = filled
        strategy.dca_current_tier = 1
        strategy.dca_last_fill_price = avg_price
        strategy.half_sold = False
        strategy.high_water_price = avg_price
        strategy.last_fail_reason = ""
        _record_check(strategy, f"진입 체결 — {avg_price:,.4f} 에 {filled:g} 매수")
    else:
        reason = str(res.get("reason") or "사유 미확인")
        strategy.last_fail_reason = reason[:400]
        strategy.last_fail_at = _now()
        _record_check(strategy, f"진입 조건은 충족했으나 주문이 체결되지 않았습니다 — {reason}")


# ── 보유 중 (DCA → 절반매도 → 전량청산) ─────────────────────────────────────

async def _execute_dca_add(db: Session, strategy: PaperScheduledStrategy,
                           acc, current_price: float) -> None:
    tier = strategy.dca_current_tier or 1
    mult = (strategy.dca_multiplier or 1.0) ** tier    # 2차=배수^1, 3차=배수^2 … (실전과 같은 식)
    size_value = strategy.entry_size_value * mult
    qty, zero_reason = _calc_entry_qty(strategy, acc, current_price, size_value)
    if qty <= 0:
        _record_check(strategy, f"물타기 {tier + 1}차 보류 — {zero_reason}")
        return
    res = await _place(db, strategy, "buy", qty, current_price, market_order=True)
    filled = float(res.get("filled_qty") or 0)
    if res.get("ok") and filled > 0:
        avg_price = float(res.get("avg_price") or current_price)
        new_avg = _weighted_avg(strategy.entry_fill_price, strategy.entry_fill_qty, avg_price, filled)
        strategy.entry_fill_qty = (strategy.entry_fill_qty or 0) + filled
        strategy.entry_fill_price = new_avg
        strategy.dca_current_tier = tier + 1
        strategy.dca_last_fill_price = avg_price
        strategy.last_fail_reason = ""
        _record_check(
            strategy,
            f"물타기 {tier + 1}차 체결 — {avg_price:,.4f} 에 {filled:g} 추가매수 "
            f"(평단 {new_avg:,.4f})",
        )
    else:
        reason = str(res.get("reason") or "사유 미확인")
        strategy.last_fail_reason = reason[:400]
        strategy.last_fail_at = _now()
        _record_check(strategy, f"물타기 {tier + 1}차 주문이 체결되지 않았습니다 — {reason}")


async def _execute_half_sell(db: Session, strategy: PaperScheduledStrategy,
                             acc, current_price: float) -> bool:
    """절반매도. 반환 True = "팔 수 있는 수량이 0이라 건너뜀"(호출부가 계속
    익절·손절을 평가한다) · False = (성공/실패 불문) 이번 사이클은 여기서 끝(실전과 같은 규약)."""
    total = strategy.entry_fill_qty or 0
    raw_half = total / 2
    sell_qty = int(raw_half) if acc.integer_qty else raw_half
    if sell_qty <= 0:
        if total <= 0:
            _record_check(strategy, "절반매도 보류 — 팔 수 있는 보유 수량이 0 입니다.")
        else:
            _record_check(
                strategy,
                "절반매도 보류 — 보유량의 절반이 1단위에 못 미쳐 0이 됩니다. "
                "익절·손절은 계속 감시합니다.",
            )
        return True

    res = await _place(db, strategy, "sell", sell_qty, current_price,
                       market_order=strategy.use_market_exit)
    filled = float(res.get("filled_qty") or 0)
    if res.get("ok") and filled > 0:
        avg_price = float(res.get("avg_price") or current_price)
        entry_px = float(strategy.entry_fill_price or 0)
        pnl_measured = entry_px > 0
        strategy.entry_fill_qty = (strategy.entry_fill_qty or 0) - filled
        strategy.half_sold = True
        strategy.last_fail_reason = ""
        if pnl_measured:
            realized = (avg_price - entry_px) * filled
            strategy.realized_pnl = (strategy.realized_pnl or 0) + realized
            _record_check(
                strategy,
                f"절반매도 체결 — 청산가 {avg_price:,.4f} · 수량 {filled:g} · "
                f"실현 {realized:+,.0f} · 잔여 {strategy.entry_fill_qty:g} 보유 계속",
            )
        else:
            _record_check(
                strategy,
                f"절반매도는 체결됐지만(수량 {filled:g} · 청산가 {avg_price:,.4f}) "
                "실현손익은 산출하지 못했습니다 — 진입 체결가가 없습니다.",
            )
    else:
        reason = str(res.get("reason") or "사유 미확인")
        strategy.last_fail_reason = reason[:400]
        strategy.last_fail_at = _now()
        _record_check(
            strategy,
            f"절반매도 주문이 체결되지 않아 보유분을 그대로 들고 있습니다 — {reason}",
        )
    return False


async def _maybe_recurse(strategy: PaperScheduledStrategy) -> None:
    """반복매매 — 전량 청산 후 만료 전·사이클 여유가 있으면 진입 재무장.

    실전의 `_maybe_recurse` 와 같은 필드를 같은 값으로 초기화한다. 단, 실전은
    재무장 전에 끝난 사이클을 `TradeLog` 에 옮겨 적는다(ScheduledStrategy 행이
    유일한 손익 집계처라서 지우기 전에 보존해야 한다) — 모의투자는 이 사이클의
    체결이 이미 `PaperAccount.trades`(장부, 500건까지 보존)에 전부 남아 있으므로
    같은 보존 절차가 필요 없다(확인 근거: `paper_account.py::_record`).
    """
    if not strategy.recursive or strategy.status != "exited":
        return
    expires_at = strategy.expires_at
    if expires_at is not None and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at and _now() >= expires_at:
        return
    strategy.cycle_count = (strategy.cycle_count or 0) + 1
    if strategy.recursive_max_cycles and strategy.cycle_count >= strategy.recursive_max_cycles:
        return  # 마지막 사이클 카운트만 반영 — 재무장하지 않는다(실전과 동일)

    strategy.status = "pending_entry"
    strategy.entry_filled_at = None
    strategy.entry_fill_price = 0.0
    strategy.entry_fill_qty = 0.0
    strategy.exit_filled_at = None
    strategy.exit_fill_price = 0.0
    strategy.exit_fill_qty = None
    strategy.realized_pnl = 0.0
    strategy.realized_pnl_pct = 0.0
    strategy.exit_reason = ""
    strategy.dca_current_tier = 0
    strategy.dca_last_fill_price = 0.0
    strategy.half_sold = False
    strategy.high_water_price = 0.0
    strategy.last_fail_reason = ""
    _record_check(strategy, f"반복매매 재무장(사이클 {strategy.cycle_count}) — 진입 조건 재평가 시작")


async def _execute_full_exit(db: Session, strategy: PaperScheduledStrategy,
                             acc, current_price: float, exit_reason: str) -> None:
    qty = strategy.entry_fill_qty or 0
    label = _exit_reason_label(exit_reason)
    if qty <= 0:
        # 이미 절반매도로 소진된 뒤 손절선 등에 닿은 경우 — 팔 것이 없으니 상태만 정리.
        strategy.status = "exited"
        strategy.exit_reason = exit_reason
        strategy.exit_filled_at = _now()
        strategy.high_water_price = 0.0
        _record_check(strategy, f"{label} — 남은 보유가 없어 그대로 종료합니다.")
        await _maybe_recurse(strategy)
        return

    res = await _place(db, strategy, "sell", qty, current_price,
                       market_order=strategy.use_market_exit)
    filled = float(res.get("filled_qty") or 0)
    if res.get("ok") and filled > 0:
        avg_price = float(res.get("avg_price") or current_price)
        entry_px = float(strategy.entry_fill_price or 0)
        pnl_measured = entry_px > 0
        prior_pieces = 1 if strategy.half_sold else 0
        prior_exit_qty = strategy.exit_fill_qty
        strategy.exit_fill_qty = (
            float(prior_exit_qty or 0) + filled if prior_pieces > 0 else float(filled)
        )
        piece_pnl: Optional[float] = None
        if pnl_measured:
            piece_pnl = (avg_price - entry_px) * filled
            piece_pct = (avg_price - entry_px) / entry_px * 100
            if prior_pieces > 0:
                strategy.realized_pnl = (strategy.realized_pnl or 0) + piece_pnl
                blended = _blend_exit_pct(
                    prior_pct=strategy.realized_pnl_pct, prior_exit_qty=prior_exit_qty,
                    piece_pct=piece_pct, sell_qty=filled,
                )
                if blended is not None:
                    strategy.realized_pnl_pct = blended
            else:
                strategy.realized_pnl = piece_pnl
                strategy.realized_pnl_pct = piece_pct
        strategy.entry_fill_qty = 0.0
        strategy.exit_fill_price = avg_price
        strategy.exit_filled_at = _now()
        strategy.exit_reason = exit_reason
        strategy.status = "exited"
        strategy.high_water_price = 0.0
        strategy.last_fail_reason = ""
        pnl_text = f"실현 {piece_pnl:+,.0f}" if piece_pnl is not None else "손익 산출 안 됨(진입 체결가 없음)"
        _record_check(
            strategy,
            f"{label} 체결 — 진입 {entry_px:,.4f} → 청산 {avg_price:,.4f} ({pnl_text})",
        )
        await _maybe_recurse(strategy)
    else:
        reason = str(res.get("reason") or "사유 미확인")
        strategy.last_fail_reason = reason[:400]
        strategy.last_fail_at = _now()
        _record_check(
            strategy,
            f"{label} 조건 충족 — 매도 주문이 체결되지 않아 다음 점검에서 다시 "
            f"시도합니다 — {reason}",
        )


async def _evaluate_entered(db: Session, strategy: PaperScheduledStrategy,
                            acc, current_price: float) -> None:
    if current_price > (strategy.high_water_price or 0):
        strategy.high_water_price = current_price

    # 1) 차수 물타기 — 추가하면 이번 평가는 끝(다음 조회에서 매도 재평가, 실전과 동일)
    if _dca_should_add(strategy, current_price):
        await _execute_dca_add(db, strategy, acc, current_price)
        return

    # 2) 절반매도 — 수량 0(1단위 미만)이 아니면 이번 평가는 여기서 끝(실전과 동일 규약)
    if strategy.half_sell_pct and not strategy.half_sold and (strategy.entry_fill_price or 0) > 0:
        profit_pct = (current_price / strategy.entry_fill_price - 1) * 100
        if profit_pct >= strategy.half_sell_pct:
            qty_was_zero = await _execute_half_sell(db, strategy, acc, current_price)
            if not qty_was_zero:
                return

    # 3) 전량 청산 (익절/손절/트레일링/보유선)
    exit_reason = _check_exit_condition(strategy, current_price, strategy.high_water_price or current_price)
    if exit_reason:
        await _execute_full_exit(db, strategy, acc, current_price, exit_reason)
        return

    _record_check(
        strategy,
        f"보유 중 — 현재가 {current_price:,.4f} · 평단 {strategy.entry_fill_price:,.4f}",
    )


async def _evaluate_one(db: Session, strategy: PaperScheduledStrategy, acc,
                        current_price: float) -> None:
    now = _now()
    expires_at = strategy.expires_at
    if expires_at is not None and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at and now >= expires_at and strategy.status == "pending_entry":
        strategy.status = "expired"
        _record_check(strategy, "진입 조건 미충족 → 유효기간 만료로 자동 취소")
        return

    if strategy.status == "pending_entry":
        await _evaluate_pending_entry(db, strategy, acc, current_price)
    elif strategy.status == "entered":
        await _evaluate_entered(db, strategy, acc, current_price)
    # exited/expired/cancelled — 더 평가하지 않는다.


# ── 진입점 — 조회 시점에 평가한다(모의투자의 다른 트리거들과 같은 패턴) ────────

async def evaluate_active_strategies(db: Session, user_id: int, market: str) -> List[int]:
    """해당 (user_id, market) 의 활성 전략을 평가해 다음 주문까지 낸다.

    ★효율★ 활성 전략이 없으면 시세 조회조차 하지 않고 즉시 반환한다. 활성
    전략이 있으면 **그 전략들이 걸려 있는 종목만** 한 번씩 조회한다(여러
    전략이 같은 종목이면 중복 조회하지 않는다).
    """
    rows = (
        db.query(PaperScheduledStrategy)
        .filter(
            PaperScheduledStrategy.user_id == user_id,
            PaperScheduledStrategy.market == market,
            PaperScheduledStrategy.status.in_(ACTIVE_STATUSES),
        )
        .all()
    )
    if not rows:
        return []

    symbols = {s.symbol for s in rows}
    prices = await svc.price_map(symbols, market=market)

    touched: List[int] = []
    for s in rows:
        price = prices.get(s.symbol)
        if price is None or price <= 0:
            _record_check(s, "시세를 가져오지 못해 이번 점검을 건너뛰었습니다.")
            touched.append(s.id)
            continue
        # place_order()가 내부에서 계좌를 다시 읽고/쓰므로, 수량 계산에 쓸
        # 계좌 스냅샷은 전략마다(=주문마다) 새로 읽는다 — 같은 사이클에 같은
        # 종목에 두 전략이 걸려 있어도 예수금이 꼬이지 않는다.
        acc = await svc._load_async(db, user_id, market)
        await _evaluate_one(db, s, acc, price)
        touched.append(s.id)

    db.commit()
    return touched


async def evaluate_for_portfolio(db: Session, user_id: int, market: str) -> None:
    """`get_portfolio()` 호출 시점에 그 자산군의 활성 전략을 평가한다.

    평가가 실패해도 포트폴리오 조회 자체를 막지 않는다 — 전략 평가는 조회의
    부가 기능이다(§178: 실패를 삼키되 반드시 로그로 남긴다).
    """
    try:
        await evaluate_active_strategies(db, user_id, market)
    except Exception as exc:  # noqa: BLE001
        logger.warning(
            "[PaperStrategy] 평가 실패(포트폴리오 조회는 계속) user=%s market=%s: %s",
            user_id, market, exc,
        )
