"""시간 분할 적립식 매수 (Time-Separated DCA, 한국 특화)
=============================================================

기존 DCA(Dollar Cost Averaging) 의 한국시장 특화 버전.
정규장(09:00~15:30) + 시간외 단일가(15:40~16:00, 16:00~18:00) 등
복수 세션에 분할 매수하여 평단가를 분산.

세션별 비중 (디폴트)
--------------------
    정규장 종가 (15:25 동시호가)     : 50%
    시간외 단일가 마감 (15:40~16:00) : 25%
    시간외 단일가 저녁 (16:00~18:00) : 25%

★위 시각은 '평소' 다★ 그 날 시장이 실제로 여는 시간표는
`app/services/market_holidays.py` 가 안다. 수능일(정규장 10:00~16:30 ·
장후 단일가 17:00~18:00)에는 세션도 함께 밀리고, 휴장일·주말에는 세션이 없다.

또는 코인의 경우:
    오전 (09:00 KST) : 33%
    오후 (15:00 KST) : 33%
    저녁 (21:00 KST) : 34%

⚠ 자본시장법 §6 — 봇 임의 종목 발굴 금지. 본 전략은 사용자가
   ScheduledStrategy 로 사전 등록한 종목/금액/세션 비중에 대해서만 실행.

참조
----
- https://www.investopedia.com/terms/d/dollarcostaveraging.asp
- 한국거래소 시간외 단일가: https://regulation.krx.co.kr
- alpha-backend/app/strategies/library/dca.py (기본 DCA 모듈)

자산군: 국내주식 (시간외 단일가 활용), 코인 (시간 분산)
적합도: 상 — 한국 자본시장법 친화적 (단순 사전 정의 일정 실행).
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from . import BacktestResult, Signal, register

try:
    import pandas as pd
except ImportError:  # pragma: no cover
    pd = None  # type: ignore[assignment]


NAME = "time_separated_dca"


def default_params() -> Dict[str, Any]:
    """시간 분할 DCA 표준 파라미터 (국내주식 3-세션)."""
    return {
        "amount_per_cycle": 100_000.0,  # 1 사이클 총 매수 금액 (KRW)
        "sessions": [
            # name, hour, minute, weight, anchor
            # ``anchor`` 는 그 시각이 **국내 증시의 어느 경계에 붙어 있는가**다.
            # 수능일처럼 시간표가 밀리는 날 이 앵커를 따라 함께 밀린다(_KR_ANCHOR).
            # 앵커가 없는 세션(코인 등 사용자 지정)은 **절대 밀지 않는다.**
            {"name": "regular_close", "hour": 15, "minute": 25, "weight": 0.5,
             "anchor": "regular_close"},
            {"name": "after_market_close", "hour": 16, "minute": 0, "weight": 0.25,
             "anchor": "after_open"},
            {"name": "after_market_evening", "hour": 18, "minute": 0, "weight": 0.25,
             "anchor": "after_close"},
        ],
        "skip_if_volatile_pct": 5.0,    # 당일 변동 ±5% 이상이면 스킵 (시장 충격 회피)
        "tolerance_minutes": 30,         # 세션 시각 ±N 분 내면 매수
    }


def meta() -> Dict[str, Any]:
    """전략 메타데이터."""
    return {
        "display_name": "시간 분할 적립식 (한국 시간외 활용)",
        "category": "적립식",
        "asset_classes": ["stock", "crypto", "spot"],
        "timeframe": "1h",
        "description": "정규장 + 시간외 단일가 세션별 가중 분할 매수.",
        "params_schema": {
            "amount_per_cycle": {"type": "float", "min": 10_000.0, "max": 100_000_000.0, "default": 100_000.0},
            "sessions": {"type": "list", "default": "3-session 한국 표준"},
            "skip_if_volatile_pct": {"type": "float", "min": 0.0, "max": 30.0, "default": 5.0},
            "tolerance_minutes": {"type": "int", "min": 5, "max": 120, "default": 30},
        },
        "risk_level": "하",
    }


# ── 보조 함수 ───────────────────────────────────────────────────────────────


def _to_df(candles: Any) -> Optional["pd.DataFrame"]:
    if pd is None:
        return None
    if isinstance(candles, pd.DataFrame):
        return candles
    if isinstance(candles, list) and candles:
        return pd.DataFrame(candles)
    return None


#: 세션 시각을 **KST 벽시계**로 읽는다. 파라미터의 "15:25" 는 한국 증시의
#: 15:25 이지 서버 로컬시각이 아니다 — 컨테이너가 UTC 면 하루 종일 어느 세션도
#: 안 걸려 전략이 한 주도 사지 못한다.
_KST = timezone(timedelta(hours=9))

#: 국내 증시 **세션 앵커의 평소 시각(분)**. 그 날 실제 시각은 `market_holidays`
#: 특례표에서 읽고, 두 값의 차이만큼 세션을 민다.
#:   regular_close — 정규장 마감 15:30
#:   after_open    — 장후 시간외단일가 개시 16:00 (= 시간외종가 마감)
#:   after_close   — 장후 시간외단일가 마감 18:00
_KR_ANCHOR: Dict[str, int] = {
    "regular_close": 15 * 60 + 30,
    "after_open": 16 * 60,
    "after_close": 18 * 60,
}


def _kr_session_offsets(day: Any) -> Dict[str, int]:
    """그 날 국내 세션 앵커가 평소보다 **몇 분 밀렸는가**.

    수능일(2026-11-19 · 2027-11-18)에는 정규장이 10:00~16:30 으로 한 시간
    순연하고, 장후 시간외단일가는 **개시만** 17:00 으로 밀리고 마감은 18:00
    그대로다. 그래서 오프셋이 세 앵커에서 서로 다르다 — +60 / +60 / 0.

    ★한 앵커만 밀지 마라★ 정규장만 밀면 16:00 분할이 그 날 아직 정규장인
    시각에 '시간외' 라는 이름으로 남는다.
    ★모르는 해는 전부 0★ `market_holidays` 가 ``None`` 을 주면 평소 시각을
    그대로 쓴다(§178 — 모른다고 세션을 옮겨 고객 매수 기회를 흘리지 않는다).
    """
    from app.services import market_holidays

    offsets = {k: 0 for k in _KR_ANCHOR}
    special = market_holidays.special_hours("kr_stock", day)
    if special:
        offsets["regular_close"] = special[2] - _KR_ANCHOR["regular_close"]
    after = market_holidays.special_after_hours("kr_stock", day)
    if after:
        offsets["after_open"] = after[1] - _KR_ANCHOR["after_open"]
        offsets["after_close"] = after[2] - _KR_ANCHOR["after_close"]
    return offsets


def _uses_kr_calendar(sessions: List[Dict[str, Any]]) -> bool:
    """이 세션표가 **국내 증시 달력에 매인 것인가.**

    기본 3-세션은 앵커를 달고 있다. 코인처럼 사용자가 직접 적은 세션표
    (앵커 없음)는 휴장일도 수능일도 적용하지 않는다 — 코인은 그 날도 돈다.
    """
    return any(s.get("anchor") in _KR_ANCHOR for s in sessions)


def _session_minutes(s: Dict[str, Any], offsets: Optional[Dict[str, int]] = None) -> int:
    """그 날 이 세션의 실제 시각(분). 앵커가 없으면 적힌 시각 그대로."""
    base = s["hour"] * 60 + s.get("minute", 0)
    anchor = s.get("anchor")
    if anchor and offsets:
        return base + offsets.get(anchor, 0)
    return base


def _current_session(
    now: datetime,
    sessions: List[Dict[str, Any]],
    tolerance_min: int,
    offsets: Optional[Dict[str, int]] = None,
) -> Optional[Dict[str, Any]]:
    """현재 시각이 어느 세션에 속하는지 — tolerance_minutes ±내.

    ``offsets`` 를 주면 그 날 밀린 시간표로 판정한다(`_kr_session_offsets`).
    """
    now_minutes = now.hour * 60 + now.minute
    for s in sessions:
        if abs(now_minutes - _session_minutes(s, offsets)) <= tolerance_min:
            return s
    return None


def _kr_market_closed_reason(day: Any) -> Optional[str]:
    """국내 증시가 그 날 **통째로 안 여는** 사유. 열면 ``None``.

    주말은 달력 없이도 안다. 공휴일은 `market_holidays` 가 아는 해만 —
    ★모르는 해는 막지 않는다★(달력 밖 연도에 영업일을 닫으면 고객이 그 해
    내내 한 주도 못 산다).
    """
    from app.services import market_holidays

    if day.weekday() >= 5:
        return "주말"
    return market_holidays.holiday_name("kr_stock", day)


# ── 핵심 평가 ────────────────────────────────────────────────────────────────


def evaluate(symbol: str, candles: Any, params: Optional[Dict[str, Any]] = None) -> Signal:
    """실시간 신호 평가 — 현재 시각이 세션 윈도 내면 매수.

    현재 시각은 **KST 벽시계**로 측정한다 — 파라미터의 "15:25" 는 한국 증시의
    15:25 이지 서버 로컬시각이 아니다.

    기본 3-세션은 국내 증시 달력을 따른다 — 휴장일·주말이면 세션이 없고,
    수능일처럼 시간표가 밀리는 날은 세션도 함께 밀린다(`_kr_session_offsets`).
    앵커 없는 사용자 세션표(코인 등)에는 달력을 적용하지 않는다.
    """
    p = {**default_params(), **(params or {})}
    df = _to_df(candles)
    if df is None or len(df) < 2:
        return Signal(action="hold", reason="캔들 부족")

    if "close" not in df.columns:
        return Signal(action="hold", reason="컬럼 부족: close")

    now = datetime.now(_KST)
    day = now.date()

    # 국내 증시 달력 — 그 날 아예 안 열면 세션도 없다. 그 날 시간표가 밀리면
    # 세션도 함께 민다. 앵커 없는 세션표(코인 등)에는 적용하지 않는다.
    offsets: Optional[Dict[str, int]] = None
    if _uses_kr_calendar(p["sessions"]):
        closed = _kr_market_closed_reason(day)
        if closed is not None:
            return Signal(
                action="hold",
                reason=f"휴장 — {closed} · 이 날은 매수 세션이 없습니다",
                meta={
                    "current_time": now.strftime("%H:%M"),
                    "market_closed": closed,
                    "date": day.isoformat(),
                },
            )
        offsets = _kr_session_offsets(day)

    session = _current_session(now, p["sessions"], p["tolerance_minutes"], offsets)
    if session is None:
        return Signal(
            action="hold",
            reason=f"세션 외 시각 {now:%H:%M} — 매수 세션 대기",
            meta={"current_time": now.strftime("%H:%M")},
        )

    shift = _session_minutes(session, offsets) - _session_minutes(session)

    current_price = float(df["close"].iloc[-1])
    if current_price <= 0:
        return Signal(action="hold", reason="현재가 0")

    # 당일 변동성 체크 (직전 캔들 종가 대비)
    prev_close = float(df["close"].iloc[-2])
    if prev_close > 0:
        change_pct = abs((current_price - prev_close) / prev_close) * 100
        if change_pct > p["skip_if_volatile_pct"]:
            return Signal(
                action="hold",
                reason=f"고변동성 스킵: {change_pct:.2f}% > {p['skip_if_volatile_pct']:.1f}%",
                meta={"change_pct": change_pct, "session": session["name"]},
            )

    # 세션 가중 금액
    session_amount = p["amount_per_cycle"] * float(session["weight"])
    qty = session_amount / current_price

    return Signal(
        action="buy",
        price=current_price,
        qty=qty,
        reason=(
            f"시간분할DCA 세션='{session['name']}' weight={session['weight']:.2f} "
            f"amount={session_amount:.0f}"
            + (f" · 그 날 시간표 {shift:+d}분 반영" if shift else "")
        ),
        confidence=0.7,  # DCA 는 시점 신호 강도 낮음 (꾸준함이 핵심)
        meta={
            "session": session["name"],
            "session_shift_minutes": shift,
            "weight": session["weight"],
            "amount_krw": session_amount,
            "current_time": now.strftime("%H:%M"),
            "amount_per_cycle": p["amount_per_cycle"],
        },
    )


# ── 백테스트 ─────────────────────────────────────────────────────────────────


def backtest(candles: Any, params: Optional[Dict[str, Any]] = None) -> BacktestResult:
    """백테스트 — 캔들마다 세션 가중치를 시간 분할 누적 매수로 시뮬레이션.

    실제 시간외 데이터는 없으므로, 한 일봉을 3 등분 (open/middle/close)
    가격에 가중 매수하는 simplification 적용.
    """
    if pd is None:
        raise RuntimeError("백테스트에는 pandas 가 필요합니다.")

    df = candles if isinstance(candles, pd.DataFrame) else pd.DataFrame(candles)
    required = {"open", "high", "low", "close"}
    if not required.issubset(set(df.columns)):
        raise ValueError(f"백테스트 컬럼 부족: {required}")

    p = {**default_params(), **(params or {})}
    amount = p["amount_per_cycle"]
    sessions = p["sessions"]
    skip_vol = p["skip_if_volatile_pct"] / 100.0

    initial_equity = 1_000_000.0
    total_qty = 0.0
    total_cost = 0.0
    trades: list[Dict[str, Any]] = []
    daily_avg_prices: list[float] = []

    for i in range(1, len(df)):
        today = df.iloc[i]
        prev_close = float(df.iloc[i - 1]["close"])
        if prev_close <= 0:
            continue
        today_close = float(today["close"])
        today_open = float(today["open"])
        # 변동성 필터
        change = abs((today_close - prev_close) / prev_close)
        if change > skip_vol:
            continue

        # 세션 별로 가격을 다르게 (open / mid / close)
        prices_by_session = [today_open, (today_open + today_close) / 2, today_close]

        for j, session in enumerate(sessions[:3]):
            price = prices_by_session[j] if j < len(prices_by_session) else today_close
            session_amount = amount * float(session["weight"])
            if price <= 0 or total_cost + session_amount > initial_equity * 10:
                continue
            qty = session_amount / price
            total_qty += qty
            total_cost += session_amount
            trades.append({
                "ts": str(today.name) if hasattr(today, "name") else i,
                "session": session["name"],
                "entry": price, "qty": qty,
                "amount": session_amount,
            })

        if total_qty > 0:
            daily_avg_prices.append(total_cost / total_qty)

    # 마지막 시점 가치로 평가
    final_price = float(df["close"].iloc[-1])
    final_value = total_qty * final_price
    total_return = ((final_value - total_cost) / total_cost * 100) if total_cost > 0 else 0.0
    final_equity = initial_equity - total_cost + final_value

    # win_rate: 매수 가격 < 최종 가격 비율
    wins = sum(1 for t in trades if final_price > t["entry"])
    win_rate = wins / len(trades) if trades else 0.0

    # 평단가 vs 시장가 추적으로 간단 드로다운
    max_dd = 0.0
    if daily_avg_prices:
        peak_val = max(daily_avg_prices[0], final_price)
        for avg in daily_avg_prices:
            dd = (final_price - avg) / max(avg, 1e-9)
            max_dd = min(max_dd, dd)
            peak_val = max(peak_val, avg)

    return BacktestResult(
        trades=trades,
        total_return_pct=total_return,
        win_rate=win_rate,
        max_drawdown_pct=max_dd * 100,
        sharpe=0.0,  # DCA 는 샤프 비율 의미 약함
        trade_count=len(trades),
        final_equity=final_equity,
        initial_equity=initial_equity,
    )


# ── 자동 등록 ────────────────────────────────────────────────────────────────

register(
    NAME,
    evaluate=evaluate,
    backtest=backtest,
    default_params=default_params,
    meta=meta,
    requires_user_consent=True,
)
