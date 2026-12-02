"""변동성 돌파 전략 (래리 윌리엄스, Larry Williams Volatility Breakout)
====================================================================

한국 시스템트레이딩의 고전. 전일 변동폭의 K배를 당일 시가에 더한 가격을
'목표가'로 삼아, 당일 가격이 목표가를 돌파하면 매수. 다음날 시가 또는
당일 종가에 청산.

핵심 공식
---------
    Range  = 전일 High − 전일 Low
    Target = 당일 Open + (Range × K)
    K      = 0.5 (표준, Williams 원전), 0.3~0.7 권장

진입: 당일 고가 ≥ Target → Target 가격에 매수 (지정가)
청산: 당일 종가 또는 다음날 시가 (시장가)

참조
----
- https://www.quantifiedstrategies.com/larry-williams-volatility-strategy/
- https://github.com/sharebook-kr/larry_simple
- alpha-backend/app/services/coin_strategy_engine.py::VolatilityBreakoutStrategy

자산군: 국내주식 / 해외주식 / 코인현물 / 코인선물 (모두 적합)
적합도: 상 — 일봉 데이터만 있으면 동작, 한국 자본시장법 친화적 (사용자 사전 동의 후 단순 조건 실행).
"""
from __future__ import annotations

from typing import Any, Dict, Optional

from . import BacktestResult, Signal, register

# pandas 는 백테스트에만 필요. 실시간 evaluate 는 dict-of-list 도 허용.
try:
    import pandas as pd
except ImportError:  # pragma: no cover - pandas 는 alpha-backend 표준 의존성
    pd = None  # type: ignore[assignment]


NAME = "volatility_breakout"


def default_params() -> Dict[str, Any]:
    """변동성 돌파 표준 파라미터."""
    return {
        "k": 0.5,                  # Williams 원전 표준
        "stop_loss_pct": 2.0,      # 손절
        "take_profit_pct": 5.0,    # 익절 (None 이면 종가 청산)
        "sell_at_close": True,     # 당일 종가 강제 청산 (overnight risk 회피)
        "min_range_pct": 0.5,      # 전일 변동폭이 이 % 미만이면 신호 무시 (잡음 필터)
    }


def meta() -> Dict[str, Any]:
    """전략 메타데이터 — UI 카탈로그/문서 자동 생성용."""
    return {
        "display_name": "변동성 돌파 (Larry Williams)",
        "category": "변동성",
        "asset_classes": ["stock", "us_stock", "crypto", "spot", "futures"],
        "timeframe": "1d",
        "description": "전일 변동폭의 K배를 당일 시가에 더한 가격을 돌파하면 매수.",
        "params_schema": {
            "k": {"type": "float", "min": 0.1, "max": 1.5, "default": 0.5},
            "stop_loss_pct": {"type": "float", "min": 0.5, "max": 10.0, "default": 2.0},
            "take_profit_pct": {"type": "float", "min": 1.0, "max": 30.0, "default": 5.0},
            "sell_at_close": {"type": "bool", "default": True},
            "min_range_pct": {"type": "float", "min": 0.0, "max": 5.0, "default": 0.5},
        },
        "risk_level": "중",
    }


# ── 핵심 평가 ────────────────────────────────────────────────────────────────


def _safe_float(value: Any, default: float = 0.0) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _last_two_candles(candles: Any) -> Optional[Dict[str, float]]:
    """전일/당일 캔들에서 high/low/close/open/current 추출.

    Args:
        candles: 다음 중 하나
          - pandas DataFrame (columns: open/high/low/close, index=ts)
          - list of dict [{open, high, low, close, ts}, ...]  (최소 2개)

    Returns:
        {"prev_high","prev_low","prev_close","today_open","current"} 또는 None
    """
    try:
        if pd is not None and isinstance(candles, pd.DataFrame) and len(candles) >= 2:
            prev = candles.iloc[-2]
            today = candles.iloc[-1]
            return {
                "prev_high": _safe_float(prev.get("high")),
                "prev_low": _safe_float(prev.get("low")),
                "prev_close": _safe_float(prev.get("close")),
                "today_open": _safe_float(today.get("open")),
                "current": _safe_float(today.get("close")),  # 마지막 캔들 close = 현재가
            }
        if isinstance(candles, list) and len(candles) >= 2:
            prev = candles[-2]
            today = candles[-1]
            return {
                "prev_high": _safe_float(prev.get("high")),
                "prev_low": _safe_float(prev.get("low")),
                "prev_close": _safe_float(prev.get("close")),
                "today_open": _safe_float(today.get("open")),
                "current": _safe_float(today.get("close") or today.get("current")),
            }
    except Exception:  # noqa: BLE001
        return None
    return None


def evaluate(symbol: str, candles: Any, params: Optional[Dict[str, Any]] = None) -> Signal:
    """실시간 신호 평가. ScheduledStrategy 엔진에서 1회/사이클 호출.

    Args:
        symbol: 종목 코드/심볼 (로깅용)
        candles: 최근 2개 이상의 일봉 (DataFrame 또는 list of dict)
        params: default_params() 으로 override 가능

    Returns:
        Signal — action='buy' 시점에 ScheduledStrategy 가 사용자 사전 동의 기반 주문.
    """
    p = {**default_params(), **(params or {})}
    cd = _last_two_candles(candles)
    if cd is None or cd["prev_close"] <= 0:
        return Signal(action="hold", reason="캔들 데이터 부족")

    range_ = cd["prev_high"] - cd["prev_low"]
    range_pct = (range_ / cd["prev_close"]) * 100 if cd["prev_close"] > 0 else 0.0

    if range_pct < p["min_range_pct"]:
        return Signal(
            action="hold",
            reason=f"전일 변동폭 {range_pct:.2f}% < 최소 {p['min_range_pct']:.2f}%",
            meta={"range_pct": range_pct},
        )

    target = cd["today_open"] + (range_ * p["k"])
    current = cd["current"]

    if current <= 0:
        return Signal(action="hold", reason="현재가 0")

    # 돌파 매수 신호
    if current >= target:
        # confidence: 목표 대비 얼마나 초과 돌파했는지 (0.5 ~ 1.0)
        excess = (current - target) / max(target, 1e-9)
        confidence = min(0.5 + excess * 10, 1.0)
        return Signal(
            action="buy",
            price=target,            # 지정가 — 목표가에 진입
            qty=0,                   # 호출자가 size 계산
            reason=f"변동성 돌파 target={target:.2f} current={current:.2f} k={p['k']}",
            confidence=confidence,
            meta={
                "target": target,
                "range": range_,
                "range_pct": range_pct,
                "k": p["k"],
                "stop_loss_pct": p["stop_loss_pct"],
                "take_profit_pct": p["take_profit_pct"],
            },
        )

    return Signal(
        action="hold",
        price=target,
        reason=f"미돌파 current={current:.2f} < target={target:.2f}",
        meta={"target": target, "range": range_},
    )


# ── 백테스트 ─────────────────────────────────────────────────────────────────


def backtest(candles: Any, params: Optional[Dict[str, Any]] = None) -> BacktestResult:
    """과거 일봉 데이터로 백테스트 실행.

    매일:
      - 전일 H/L → Range
      - 당일 시가 + Range × k = Target
      - 당일 High >= Target 이면 Target 에 매수
      - 익절/손절 도달 시 즉시 청산, 아니면 당일 종가에 청산

    Args:
        candles: pandas DataFrame (columns: open/high/low/close, 시계열 순)
        params: 전략 파라미터

    Returns:
        BacktestResult — 거래 내역 + 통계
    """
    if pd is None:
        raise RuntimeError("백테스트에는 pandas 가 필요합니다.")

    df = candles if isinstance(candles, pd.DataFrame) else pd.DataFrame(candles)
    required = {"open", "high", "low", "close"}
    if not required.issubset(set(df.columns)):
        raise ValueError(f"백테스트 캔들에 컬럼 부족: 필요 {required}, 실제 {set(df.columns)}")

    p = {**default_params(), **(params or {})}
    k = p["k"]
    sl = p["stop_loss_pct"] / 100.0
    tp = p["take_profit_pct"] / 100.0 if p["take_profit_pct"] else None
    min_range_pct = p["min_range_pct"] / 100.0

    initial_equity = 1_000_000.0
    equity = initial_equity
    trades: list[Dict[str, Any]] = []
    peak = initial_equity
    max_dd = 0.0
    daily_returns: list[float] = []

    for i in range(1, len(df)):
        prev = df.iloc[i - 1]
        today = df.iloc[i]
        prev_close = float(prev["close"])
        if prev_close <= 0:
            continue
        range_ = float(prev["high"]) - float(prev["low"])
        if range_ / prev_close < min_range_pct:
            continue

        target = float(today["open"]) + range_ * k
        if float(today["high"]) < target:
            continue  # 미돌파

        entry = target
        # 청산 가격 결정: 당일 high/low 가 SL/TP 를 건드리면 그 가격, 아니면 종가
        exit_price = float(today["close"])
        exit_reason = "close"
        sl_price = entry * (1 - sl)
        tp_price = entry * (1 + tp) if tp else None

        if float(today["low"]) <= sl_price:
            exit_price = sl_price
            exit_reason = "stop_loss"
        elif tp_price and float(today["high"]) >= tp_price:
            exit_price = tp_price
            exit_reason = "take_profit"

        pnl_pct = (exit_price - entry) / entry
        equity *= 1 + pnl_pct
        daily_returns.append(pnl_pct)

        peak = max(peak, equity)
        dd = (equity - peak) / peak
        max_dd = min(max_dd, dd)

        trades.append({
            "ts": str(today.name) if hasattr(today, "name") else i,
            "entry": entry,
            "exit": exit_price,
            "pnl_pct": pnl_pct * 100,
            "exit_reason": exit_reason,
            "is_win": pnl_pct > 0,
        })

    wins = sum(1 for t in trades if t["is_win"])
    win_rate = wins / len(trades) if trades else 0.0
    total_return = (equity - initial_equity) / initial_equity * 100

    # 간이 샤프 비율 (일별 수익률 평균 / 표준편차 × √252)
    sharpe = 0.0
    if len(daily_returns) > 1:
        mean = sum(daily_returns) / len(daily_returns)
        var = sum((r - mean) ** 2 for r in daily_returns) / (len(daily_returns) - 1)
        std = var ** 0.5
        if std > 0:
            sharpe = (mean / std) * (252 ** 0.5)

    return BacktestResult(
        trades=trades,
        total_return_pct=total_return,
        win_rate=win_rate,
        max_drawdown_pct=max_dd * 100,
        sharpe=sharpe,
        trade_count=len(trades),
        final_equity=equity,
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
