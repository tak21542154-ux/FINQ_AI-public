"""RSI + 볼린저 밴드 평균회귀 전략
==================================

평균회귀(mean reversion) 시스템트레이딩의 대표 조합. 가격이 통계적 정상범위
밖으로 이탈하고, 동시에 RSI 가 과매도 상태일 때 진입 → 반대 극단 도달 시 청산.

진입 (모두 만족)
    1. 종가 ≤ 볼린저 하단 (BB Lower = SMA(N) − k × σ)
    2. RSI(N) ≤ rsi_oversold (기본 30)

청산 (둘 중 먼저)
    1. 종가 ≥ 볼린저 상단 (익절)
    2. RSI(N) ≥ rsi_overbought (선택)
    3. 종가 < entry × (1 − stop_loss_pct) (손절)

참조
----
- https://eodhd.com/financial-academy/technical-analysis-examples/trading-stocks-using-bollinger-bands-keltner-channel-and-rsi-in-python
- https://medium.com/@redsword_23261/enhanced-mean-reversion-strategy-with-bollinger-bands-and-rsi-integration-87ec8ca1059f
- https://blog.quantinsti.com/pairs-trading-basics/ (지표 계산 참조)

자산군: 국내주식 / 해외주식 / 코인현물 (횡보장 적합)
적합도: 상 — RSI/BB 는 모든 자산에 보편적, 사용자 명시 종목에 평균회귀 가설 적용.
"""
from __future__ import annotations

from typing import Any, Dict, Optional

from . import BacktestResult, Signal, register

try:
    import pandas as pd
except ImportError:  # pragma: no cover
    pd = None  # type: ignore[assignment]


NAME = "rsi_bollinger"


def default_params() -> Dict[str, Any]:
    return {
        "bb_period": 20,           # 볼린저 기간
        "bb_std": 2.0,             # 표준편차 배수
        "rsi_period": 14,          # RSI 기간
        "rsi_oversold": 30,        # 과매도 진입 임계
        "rsi_overbought": 70,      # 과매수 청산 임계
        "stop_loss_pct": 3.0,      # 손절
        "exit_on_middle_band": True,  # SMA 도달 시 청산 (보수적 익절)
    }


def meta() -> Dict[str, Any]:
    return {
        "display_name": "RSI + 볼린저 밴드 평균회귀",
        "category": "평균회귀",
        "asset_classes": ["stock", "us_stock", "crypto", "spot"],
        "timeframe": "1d / 1h",
        "description": "볼린저 하단 + RSI 과매도 동시 충족 시 진입 → 중심선/상단/RSI 과매수 청산.",
        "params_schema": {
            "bb_period": {"type": "int", "min": 10, "max": 50, "default": 20},
            "bb_std": {"type": "float", "min": 1.5, "max": 3.0, "default": 2.0},
            "rsi_period": {"type": "int", "min": 5, "max": 30, "default": 14},
            "rsi_oversold": {"type": "int", "min": 10, "max": 40, "default": 30},
            "rsi_overbought": {"type": "int", "min": 60, "max": 90, "default": 70},
            "stop_loss_pct": {"type": "float", "min": 0.5, "max": 10.0, "default": 3.0},
            "exit_on_middle_band": {"type": "bool", "default": True},
        },
        "risk_level": "중",
    }


# ── 지표 계산 (pandas, 외부 ta 라이브러리 미사용 — 의존성 최소화) ─────────────


def _rsi(close, period: int = 14):
    """Wilder RSI — pandas Series 반환. 외부 ta 의존 없이 자체 계산."""
    delta = close.diff()
    gain = delta.clip(lower=0)
    loss = -delta.clip(upper=0)
    # Wilder's smoothing == EMA with alpha=1/period
    avg_gain = gain.ewm(alpha=1 / period, min_periods=period, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1 / period, min_periods=period, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0, 1e-9)
    return 100 - (100 / (1 + rs))


def _bollinger(close, period: int = 20, std_mult: float = 2.0):
    """볼린저 밴드 — (mid, upper, lower) Series 3개 반환."""
    mid = close.rolling(window=period, min_periods=period).mean()
    std = close.rolling(window=period, min_periods=period).std(ddof=0)
    upper = mid + std_mult * std
    lower = mid - std_mult * std
    return mid, upper, lower


def _to_dataframe(candles: Any):
    if pd is None:
        raise RuntimeError("RSI/볼린저 계산에는 pandas 가 필요합니다.")
    if isinstance(candles, pd.DataFrame):
        return candles
    return pd.DataFrame(candles)


# ── 평가 ─────────────────────────────────────────────────────────────────────


def evaluate(symbol: str, candles: Any, params: Optional[Dict[str, Any]] = None) -> Signal:
    """평균회귀 신호 평가.

    Args:
        candles: 최소 (bb_period + 5)개 이상의 캔들 (DataFrame 또는 list of dict)
        params: default_params() override
    """
    p = {**default_params(), **(params or {})}
    if pd is None:
        return Signal(action="hold", reason="pandas 미설치")

    df = _to_dataframe(candles)
    if "close" not in df.columns or len(df) < p["bb_period"] + 2:
        return Signal(action="hold", reason="캔들 데이터 부족")

    close = df["close"].astype(float)
    mid, upper, lower = _bollinger(close, p["bb_period"], p["bb_std"])
    rsi = _rsi(close, p["rsi_period"])

    last_close = float(close.iloc[-1])
    last_mid = float(mid.iloc[-1]) if not pd.isna(mid.iloc[-1]) else 0.0
    last_upper = float(upper.iloc[-1]) if not pd.isna(upper.iloc[-1]) else 0.0
    last_lower = float(lower.iloc[-1]) if not pd.isna(lower.iloc[-1]) else 0.0
    last_rsi = float(rsi.iloc[-1]) if not pd.isna(rsi.iloc[-1]) else 50.0

    meta_dict = {
        "close": last_close,
        "bb_mid": last_mid,
        "bb_upper": last_upper,
        "bb_lower": last_lower,
        "rsi": last_rsi,
    }

    # 진입 조건: 종가 ≤ 하단 AND RSI ≤ 과매도
    if last_close <= last_lower and last_rsi <= p["rsi_oversold"]:
        # confidence: 하단 이탈 정도 + RSI 과매도 정도
        bb_pen = (last_lower - last_close) / max(last_lower, 1e-9)
        rsi_pen = (p["rsi_oversold"] - last_rsi) / max(p["rsi_oversold"], 1e-9)
        confidence = min(0.5 + (bb_pen + rsi_pen) * 5, 1.0)
        return Signal(
            action="buy",
            price=last_close,
            qty=0,
            reason=f"BB 하단 이탈 + RSI {last_rsi:.1f} ≤ {p['rsi_oversold']}",
            confidence=max(confidence, 0.5),
            meta=meta_dict,
        )

    # 청산 조건: 종가 ≥ 중심선/상단 OR RSI ≥ 과매수
    if p["exit_on_middle_band"] and last_close >= last_mid:
        return Signal(
            action="sell",
            price=last_close,
            qty=0,
            reason=f"중심선 도달 close={last_close:.2f} ≥ mid={last_mid:.2f}",
            confidence=0.7,
            meta=meta_dict,
        )
    if last_close >= last_upper:
        return Signal(
            action="sell",
            price=last_close,
            qty=0,
            reason=f"BB 상단 도달 close={last_close:.2f}",
            confidence=0.9,
            meta=meta_dict,
        )
    if last_rsi >= p["rsi_overbought"]:
        return Signal(
            action="sell",
            price=last_close,
            qty=0,
            reason=f"RSI 과매수 {last_rsi:.1f} ≥ {p['rsi_overbought']}",
            confidence=0.8,
            meta=meta_dict,
        )

    return Signal(action="hold", price=last_close, reason="조건 미충족", meta=meta_dict)


# ── 백테스트 ─────────────────────────────────────────────────────────────────


def backtest(candles: Any, params: Optional[Dict[str, Any]] = None) -> BacktestResult:
    """평균회귀 백테스트.

    포지션: 0 또는 1 (1주만 보유). 진입 → 청산 사이클 반복.
    """
    if pd is None:
        raise RuntimeError("백테스트에는 pandas 가 필요합니다.")
    p = {**default_params(), **(params or {})}
    df = _to_dataframe(candles)
    if "close" not in df.columns:
        raise ValueError("백테스트 캔들에 close 컬럼 필요")

    close = df["close"].astype(float).reset_index(drop=True)
    mid, upper, lower = _bollinger(close, p["bb_period"], p["bb_std"])
    rsi = _rsi(close, p["rsi_period"])

    initial_equity = 1_000_000.0
    equity = initial_equity
    position_entry: Optional[float] = None
    trades: list[Dict[str, Any]] = []
    peak = initial_equity
    max_dd = 0.0
    returns: list[float] = []

    sl = p["stop_loss_pct"] / 100.0

    for i in range(p["bb_period"], len(close)):
        c = float(close.iloc[i])
        m = float(mid.iloc[i]) if not pd.isna(mid.iloc[i]) else 0.0
        u = float(upper.iloc[i]) if not pd.isna(upper.iloc[i]) else 0.0
        lo = float(lower.iloc[i]) if not pd.isna(lower.iloc[i]) else 0.0
        r = float(rsi.iloc[i]) if not pd.isna(rsi.iloc[i]) else 50.0

        if position_entry is None:
            if c <= lo and r <= p["rsi_oversold"]:
                position_entry = c
        else:
            should_exit = False
            reason = ""
            if c <= position_entry * (1 - sl):
                should_exit = True
                reason = "stop_loss"
            elif p["exit_on_middle_band"] and c >= m:
                should_exit = True
                reason = "middle_band"
            elif c >= u:
                should_exit = True
                reason = "upper_band"
            elif r >= p["rsi_overbought"]:
                should_exit = True
                reason = "rsi_overbought"

            if should_exit:
                pnl_pct = (c - position_entry) / position_entry
                equity *= 1 + pnl_pct
                returns.append(pnl_pct)
                peak = max(peak, equity)
                dd = (equity - peak) / peak
                max_dd = min(max_dd, dd)
                trades.append({
                    "ts": i,
                    "entry": position_entry,
                    "exit": c,
                    "pnl_pct": pnl_pct * 100,
                    "exit_reason": reason,
                    "is_win": pnl_pct > 0,
                })
                position_entry = None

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


register(
    NAME,
    evaluate=evaluate,
    backtest=backtest,
    default_params=default_params,
    meta=meta,
    requires_user_consent=True,
)
