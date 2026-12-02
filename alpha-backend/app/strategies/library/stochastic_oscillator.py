"""스토캐스틱 오실레이터 전략 (Slow Stochastic %K/%D Crossover)
=================================================================

조지 레인(George C. Lane) 이 1950년대 개발한 모멘텀 지표.
'종가가 N 일 최고/최저 범위 내 어느 위치에 있는가' 를 0~100 으로 정규화.

공식
----
    %K (fast) = 100 × (Close - Lowest_N) / (Highest_N - Lowest_N)
    %D (slow) = SMA(%K, smooth)
    Slow %K  = SMA(%K, smooth_k)        # Slow 스토캐스틱
    Slow %D  = SMA(Slow %K, smooth_d)

진입: Slow %K 가 %D 를 상향 돌파 + %K < 20 (과매도 구간) → 매수
청산: Slow %K 가 %D 를 하향 돌파 + %K > 80 (과매수 구간) → 매도

⚠ 자본시장법 §6 — 봇 임의 종목 발굴 금지. 본 전략은 사용자가
   ScheduledStrategy 로 사전 등록한 종목에 대해서만 evaluate/backtest 수행.

참조
----
- https://www.investopedia.com/terms/s/stochasticoscillator.asp
- https://en.wikipedia.org/wiki/Stochastic_oscillator
- George C. Lane 1950s research

자산군: 국내주식 / 해외주식 / 코인현물 (횡보장에 강함)
적합도: 상 — 한국 단타 트레이더 사이에서 RSI 와 함께 가장 많이 쓰임.
"""
from __future__ import annotations

from typing import Any, Dict, Optional

from . import BacktestResult, Signal, register

try:
    import pandas as pd
except ImportError:  # pragma: no cover
    pd = None  # type: ignore[assignment]


NAME = "stochastic_oscillator"


def default_params() -> Dict[str, Any]:
    """Slow Stochastic 표준 파라미터 (한국 HTS 기본값)."""
    return {
        "k_period": 14,           # %K 계산 lookback
        "k_smooth": 3,            # Slow %K = SMA(%K, 3)
        "d_smooth": 3,            # Slow %D = SMA(Slow %K, 3)
        "oversold": 20.0,         # 과매도 임계값
        "overbought": 80.0,       # 과매수 임계값
        "stop_loss_pct": 3.0,
        "take_profit_pct": 6.0,
    }


def meta() -> Dict[str, Any]:
    """전략 메타데이터."""
    return {
        "display_name": "스토캐스틱 (Slow %K/%D)",
        "category": "모멘텀",
        "asset_classes": ["stock", "us_stock", "crypto", "spot"],
        "timeframe": "1d",
        "description": "Slow %K 가 %D 를 과매도/과매수 구간에서 교차 시 매매.",
        "params_schema": {
            "k_period": {"type": "int", "min": 5, "max": 30, "default": 14},
            "k_smooth": {"type": "int", "min": 1, "max": 10, "default": 3},
            "d_smooth": {"type": "int", "min": 1, "max": 10, "default": 3},
            "oversold": {"type": "float", "min": 5.0, "max": 30.0, "default": 20.0},
            "overbought": {"type": "float", "min": 70.0, "max": 95.0, "default": 80.0},
            "stop_loss_pct": {"type": "float", "min": 0.5, "max": 10.0, "default": 3.0},
            "take_profit_pct": {"type": "float", "min": 1.0, "max": 30.0, "default": 6.0},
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


def _compute_stochastic(
    df: "pd.DataFrame", k_period: int, k_smooth: int, d_smooth: int
) -> "pd.DataFrame":
    """Slow Stochastic %K / %D 직접 계산 (외부 ta 의존 ✗)."""
    high = df["high"].astype(float)
    low = df["low"].astype(float)
    close = df["close"].astype(float)

    lowest = low.rolling(window=k_period, min_periods=1).min()
    highest = high.rolling(window=k_period, min_periods=1).max()
    denom = (highest - lowest).replace(0, 1e-9)
    fast_k = 100.0 * (close - lowest) / denom
    slow_k = fast_k.rolling(window=k_smooth, min_periods=1).mean()
    slow_d = slow_k.rolling(window=d_smooth, min_periods=1).mean()

    return pd.DataFrame({"fast_k": fast_k, "slow_k": slow_k, "slow_d": slow_d}, index=df.index)


# ── 핵심 평가 ────────────────────────────────────────────────────────────────


def evaluate(symbol: str, candles: Any, params: Optional[Dict[str, Any]] = None) -> Signal:
    """실시간 신호 평가."""
    p = {**default_params(), **(params or {})}
    df = _to_df(candles)
    min_len = p["k_period"] + p["k_smooth"] + p["d_smooth"] + 2
    if df is None or len(df) < min_len:
        return Signal(action="hold", reason="캔들 부족")

    required = {"high", "low", "close"}
    if not required.issubset(set(df.columns)):
        return Signal(action="hold", reason="컬럼 부족: high/low/close")

    stoch = _compute_stochastic(df, p["k_period"], p["k_smooth"], p["d_smooth"])
    slow_k = stoch["slow_k"]
    slow_d = stoch["slow_d"]

    if len(slow_k) < 2:
        return Signal(action="hold", reason="스토캐스틱 계산 부족")

    curr_k = float(slow_k.iloc[-1])
    curr_d = float(slow_d.iloc[-1])
    prev_k = float(slow_k.iloc[-2])
    prev_d = float(slow_d.iloc[-2])
    current_price = float(df["close"].iloc[-1])

    # 골든 크로스 + 과매도 → 매수
    if prev_k <= prev_d and curr_k > curr_d and curr_k < p["oversold"] + 10:
        confidence = min(0.6 + (p["oversold"] - curr_k) / 100, 1.0) if curr_k < p["oversold"] else 0.55
        return Signal(
            action="buy",
            price=current_price,
            qty=0,
            reason=f"스토캐스틱 골든크로스 %K={curr_k:.1f} > %D={curr_d:.1f} (과매도)",
            confidence=confidence,
            meta={
                "slow_k": curr_k, "slow_d": curr_d,
                "stop_loss_pct": p["stop_loss_pct"],
                "take_profit_pct": p["take_profit_pct"],
            },
        )

    # 데드 크로스 + 과매수 → 매도
    if prev_k >= prev_d and curr_k < curr_d and curr_k > p["overbought"] - 10:
        confidence = min(0.6 + (curr_k - p["overbought"]) / 100, 1.0) if curr_k > p["overbought"] else 0.55
        return Signal(
            action="sell",
            price=current_price,
            qty=0,
            reason=f"스토캐스틱 데드크로스 %K={curr_k:.1f} < %D={curr_d:.1f} (과매수)",
            confidence=confidence,
            meta={"slow_k": curr_k, "slow_d": curr_d},
        )

    return Signal(
        action="hold",
        reason=f"교차 없음 %K={curr_k:.1f} %D={curr_d:.1f}",
        meta={"slow_k": curr_k, "slow_d": curr_d},
    )


# ── 백테스트 ─────────────────────────────────────────────────────────────────


def backtest(candles: Any, params: Optional[Dict[str, Any]] = None) -> BacktestResult:
    """과거 일봉으로 백테스트."""
    if pd is None:
        raise RuntimeError("백테스트에는 pandas 가 필요합니다.")

    df = candles if isinstance(candles, pd.DataFrame) else pd.DataFrame(candles)
    required = {"open", "high", "low", "close"}
    if not required.issubset(set(df.columns)):
        raise ValueError(f"백테스트 컬럼 부족: {required}")

    p = {**default_params(), **(params or {})}
    sl = p["stop_loss_pct"] / 100.0
    tp = p["take_profit_pct"] / 100.0

    stoch = _compute_stochastic(df, p["k_period"], p["k_smooth"], p["d_smooth"])
    slow_k = stoch["slow_k"].values
    slow_d = stoch["slow_d"].values

    initial_equity = 1_000_000.0
    equity = initial_equity
    trades: list[Dict[str, Any]] = []
    position: Optional[Dict[str, Any]] = None
    peak = initial_equity
    max_dd = 0.0
    returns: list[float] = []
    warmup = p["k_period"] + p["k_smooth"] + p["d_smooth"]

    for i in range(warmup, len(df)):
        today = df.iloc[i]
        close = float(today["close"])
        high = float(today["high"])
        low = float(today["low"])
        ck, cd = float(slow_k[i]), float(slow_d[i])
        pk, pd_ = float(slow_k[i - 1]), float(slow_d[i - 1])

        # 청산
        if position is not None:
            sl_price = position["entry"] * (1 - sl)
            tp_price = position["entry"] * (1 + tp)
            exit_price = None
            exit_reason = ""
            if low <= sl_price:
                exit_price = sl_price
                exit_reason = "stop_loss"
            elif high >= tp_price:
                exit_price = tp_price
                exit_reason = "take_profit"
            elif pk >= pd_ and ck < cd and ck > p["overbought"] - 10:
                exit_price = close
                exit_reason = "dead_cross"

            if exit_price is not None:
                pnl_pct = (exit_price - position["entry"]) / position["entry"]
                equity *= 1 + pnl_pct
                returns.append(pnl_pct)
                peak = max(peak, equity)
                dd = (equity - peak) / peak
                max_dd = min(max_dd, dd)
                trades.append({
                    "ts": str(today.name) if hasattr(today, "name") else i,
                    "entry": position["entry"], "exit": exit_price,
                    "pnl_pct": pnl_pct * 100,
                    "exit_reason": exit_reason,
                    "is_win": pnl_pct > 0,
                })
                position = None

        # 진입
        if position is None:
            if pk <= pd_ and ck > cd and ck < p["oversold"] + 10:
                position = {"entry": close, "entry_ts": str(today.name) if hasattr(today, "name") else i}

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
