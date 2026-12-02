"""돈치안 채널 돌파 전략 (Donchian Channel Breakout)
======================================================

리처드 돈치안(Richard Donchian) 이 1960년대에 정립하고, 1980년대
터틀 트레이더(Turtle Traders) 가 대중화한 추세 추종 시스템.
N 일 최고가를 돌파하면 매수, N 일 최저가를 하향 이탈하면 매도.

핵심 공식
---------
    Upper Band = max(High over N periods)
    Lower Band = min(Low over N periods)
    Middle     = (Upper + Lower) / 2

진입: 현재 종가 > 직전 N 일 최고가 → 매수 (지정가)
청산: 현재 종가 < 직전 M 일 최저가 → 매도 (M < N, 보통 10)

⚠ 자본시장법 §6 — 봇 임의 종목 발굴 금지. 본 전략은 사용자가
   ScheduledStrategy 로 사전 등록한 종목에 대해서만 evaluate/backtest 수행.

참조
----
- https://www.investopedia.com/terms/d/donchianchannels.asp
- https://en.wikipedia.org/wiki/Donchian_channel
- Turtle Traders 시스템: https://www.tradingblox.com/originalturtles/

자산군: 국내주식 / 해외주식 / 코인현물 / 코인선물 (추세장에 적합)
적합도: 상 — 단순 lookback 만 필요, 한국 시스템트레이딩 친화적.
"""
from __future__ import annotations

from typing import Any, Dict, Optional

from . import BacktestResult, Signal, register

try:
    import pandas as pd
except ImportError:  # pragma: no cover
    pd = None  # type: ignore[assignment]


NAME = "donchian_channel"


def default_params() -> Dict[str, Any]:
    """돈치안 채널 표준 파라미터 (터틀 시스템1)."""
    return {
        "entry_period": 20,        # 진입 lookback (터틀 표준)
        "exit_period": 10,         # 청산 lookback
        "atr_period": 14,          # 변동성 측정
        "stop_loss_atr": 2.0,      # ATR × 배수 만큼 손절
        "min_band_pct": 1.0,       # 채널 폭이 이 % 미만이면 신호 무시 (횡보장 필터)
    }


def meta() -> Dict[str, Any]:
    """전략 메타데이터."""
    return {
        "display_name": "돈치안 채널 돌파 (Turtle)",
        "category": "추세추종",
        "asset_classes": ["stock", "us_stock", "crypto", "spot", "futures"],
        "timeframe": "1d",
        "description": "N일 최고가 돌파 매수, M일 최저가 이탈 매도.",
        "params_schema": {
            "entry_period": {"type": "int", "min": 5, "max": 100, "default": 20},
            "exit_period": {"type": "int", "min": 5, "max": 50, "default": 10},
            "atr_period": {"type": "int", "min": 5, "max": 50, "default": 14},
            "stop_loss_atr": {"type": "float", "min": 0.5, "max": 5.0, "default": 2.0},
            "min_band_pct": {"type": "float", "min": 0.0, "max": 10.0, "default": 1.0},
        },
        "risk_level": "중",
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


def _compute_atr(df: "pd.DataFrame", period: int) -> "pd.Series":
    """평균진폭 (Average True Range) — pandas 직접 계산."""
    high = df["high"].astype(float)
    low = df["low"].astype(float)
    close = df["close"].astype(float)
    prev_close = close.shift(1)
    tr1 = high - low
    tr2 = (high - prev_close).abs()
    tr3 = (low - prev_close).abs()
    tr = pd.concat([tr1, tr2, tr3], axis=1).max(axis=1)
    return tr.rolling(window=period, min_periods=1).mean()


# ── 핵심 평가 ────────────────────────────────────────────────────────────────


def evaluate(symbol: str, candles: Any, params: Optional[Dict[str, Any]] = None) -> Signal:
    """실시간 신호 평가. ScheduledStrategy 엔진에서 1회/사이클 호출."""
    p = {**default_params(), **(params or {})}
    df = _to_df(candles)
    if df is None or len(df) < p["entry_period"] + 2:
        return Signal(action="hold", reason="캔들 부족 (lookback 부족)")

    required = {"open", "high", "low", "close"}
    if not required.issubset(set(df.columns)):
        return Signal(action="hold", reason=f"컬럼 부족: 필요 {required}")

    # 마지막 캔들 직전까지의 N 일 최고/최저 (lookahead bias 회피)
    recent = df.iloc[-(p["entry_period"] + 1):-1]
    upper = float(recent["high"].max())
    lower_exit_window = df.iloc[-(p["exit_period"] + 1):-1]
    lower = float(lower_exit_window["low"].min())
    last = df.iloc[-1]
    current = float(last["close"])
    prev_close = float(df.iloc[-2]["close"])

    band_width_pct = (upper - lower) / max(current, 1e-9) * 100
    if band_width_pct < p["min_band_pct"]:
        return Signal(
            action="hold",
            reason=f"채널폭 {band_width_pct:.2f}% < 최소 {p['min_band_pct']:.2f}% (횡보장)",
            meta={"upper": upper, "lower": lower, "band_width_pct": band_width_pct},
        )

    atr = _compute_atr(df, p["atr_period"]).iloc[-1]
    atr_val = float(atr) if pd.notna(atr) else 0.0

    # 상향 돌파 (매수)
    if current > upper and prev_close <= upper:
        excess = (current - upper) / max(upper, 1e-9)
        confidence = min(0.6 + excess * 20, 1.0)
        return Signal(
            action="buy",
            price=upper,
            qty=0,
            reason=f"돈치안 상단 돌파 upper={upper:.2f} current={current:.2f}",
            confidence=confidence,
            meta={
                "upper": upper, "lower": lower, "atr": atr_val,
                "stop_loss": upper - atr_val * p["stop_loss_atr"],
                "entry_period": p["entry_period"],
            },
        )

    # 하향 이탈 (매도/청산)
    if current < lower and prev_close >= lower:
        excess = (lower - current) / max(lower, 1e-9)
        confidence = min(0.6 + excess * 20, 1.0)
        return Signal(
            action="sell",
            price=lower,
            qty=0,
            reason=f"돈치안 하단 이탈 lower={lower:.2f} current={current:.2f}",
            confidence=confidence,
            meta={"upper": upper, "lower": lower, "atr": atr_val},
        )

    return Signal(
        action="hold",
        reason=f"채널 내부 upper={upper:.2f} current={current:.2f} lower={lower:.2f}",
        meta={"upper": upper, "lower": lower, "band_width_pct": band_width_pct},
    )


# ── 백테스트 ─────────────────────────────────────────────────────────────────


def backtest(candles: Any, params: Optional[Dict[str, Any]] = None) -> BacktestResult:
    """과거 일봉으로 백테스트.

    매일:
      - 직전 N 일 최고/최저 산출
      - 종가가 상단 돌파 시 매수 (포지션 없을 때)
      - 종가가 하단 이탈 시 매도 (포지션 있을 때)
      - ATR × stop_loss_atr 손절 동시 적용
    """
    if pd is None:
        raise RuntimeError("백테스트에는 pandas 가 필요합니다.")

    df = candles if isinstance(candles, pd.DataFrame) else pd.DataFrame(candles)
    required = {"open", "high", "low", "close"}
    if not required.issubset(set(df.columns)):
        raise ValueError(f"백테스트 캔들 컬럼 부족: 필요 {required}")

    p = {**default_params(), **(params or {})}
    n = p["entry_period"]
    m = p["exit_period"]

    atr_series = _compute_atr(df, p["atr_period"])

    initial_equity = 1_000_000.0
    equity = initial_equity
    trades: list[Dict[str, Any]] = []
    position: Optional[Dict[str, Any]] = None
    peak = initial_equity
    max_dd = 0.0
    returns: list[float] = []

    for i in range(n + 1, len(df)):
        upper = float(df["high"].iloc[i - n:i].max())
        lower = float(df["low"].iloc[i - m:i].min())
        today = df.iloc[i]
        close = float(today["close"])
        high = float(today["high"])
        low = float(today["low"])
        atr = float(atr_series.iloc[i]) if pd.notna(atr_series.iloc[i]) else 0.0

        if position is None:
            # 진입
            if high >= upper and close > upper:
                position = {
                    "entry": upper,
                    "entry_ts": str(today.name) if hasattr(today, "name") else i,
                    "stop": upper - atr * p["stop_loss_atr"],
                }
        else:
            # 청산 조건: 하단 이탈 또는 손절
            exit_price = None
            exit_reason = ""
            if low <= position["stop"]:
                exit_price = position["stop"]
                exit_reason = "stop_loss"
            elif close < lower:
                exit_price = lower
                exit_reason = "channel_exit"

            if exit_price is not None:
                pnl_pct = (exit_price - position["entry"]) / position["entry"]
                equity *= 1 + pnl_pct
                returns.append(pnl_pct)
                peak = max(peak, equity)
                dd = (equity - peak) / peak
                max_dd = min(max_dd, dd)
                trades.append({
                    "ts": str(today.name) if hasattr(today, "name") else i,
                    "entry": position["entry"],
                    "exit": exit_price,
                    "pnl_pct": pnl_pct * 100,
                    "exit_reason": exit_reason,
                    "is_win": pnl_pct > 0,
                })
                position = None

    wins = sum(1 for t in trades if t["is_win"])
    win_rate = wins / len(trades) if trades else 0.0
    total_return = (equity - initial_equity) / initial_equity * 100

    sharpe = 0.0
    if len(returns) > 1:
        mean = sum(returns) / len(returns)
        var = sum((r - mean) ** 2 for r in returns) / (len(returns) - 1)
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
