"""이동평균 교차 전략 (Moving Average Crossover)
===============================================

추세추종(trend-following)의 클래식. 빠른 MA 가 느린 MA 를 상향 돌파하면
'골든 크로스' → 매수, 하향 돌파하면 '데드 크로스' → 매도.

표준 조합
---------
- 단기/중기: 5/20일 (단타)
- 중기/장기: 20/60일 (스윙)
- 장기/초장기: 50/200일 (포지션, Golden Cross 원전)

진입 (골든 크로스)
    fast_MA[t-1] ≤ slow_MA[t-1] AND fast_MA[t] > slow_MA[t]

청산 (데드 크로스)
    fast_MA[t-1] ≥ slow_MA[t-1] AND fast_MA[t] < slow_MA[t]

옵션: ATR 기반 트레일링 스탑, 추세 강도 필터 (ADX)

참조
----
- https://www.quantifiedstrategies.com/golden-cross-trading-strategy/
- https://github.com/pratiknabriya/Moving-Average-Crossover-Trading-Strategy-with-Python

자산군: 국내주식 / 해외주식 / 코인현물 / 코인선물 (장기 추세장 적합)
적합도: 상 — 단순 + 강건, 모든 자산군 보편적. 사용자가 종목/타임프레임 명시.
"""
from __future__ import annotations

from typing import Any, Dict, Optional

from . import BacktestResult, Signal, register

try:
    import pandas as pd
except ImportError:  # pragma: no cover
    pd = None  # type: ignore[assignment]


NAME = "ma_crossover"


def default_params() -> Dict[str, Any]:
    return {
        "fast_period": 20,
        "slow_period": 60,
        "ma_type": "sma",          # 'sma' | 'ema'
        "stop_loss_pct": 5.0,      # 손절 (None 이면 데드 크로스만으로 청산)
        "use_volume_filter": False,  # 거래량 평균 대비 1.5배 이상일 때만 진입
        "volume_mult": 1.5,
    }


def meta() -> Dict[str, Any]:
    return {
        "display_name": "이동평균 교차 (Golden/Dead Cross)",
        "category": "추세추종",
        "asset_classes": ["stock", "us_stock", "crypto", "spot", "futures"],
        "timeframe": "1d / 1h",
        "description": "단기 MA 가 장기 MA 를 상향/하향 돌파 시 매수/매도. 골든·데드 크로스.",
        "params_schema": {
            "fast_period": {"type": "int", "min": 3, "max": 50, "default": 20},
            "slow_period": {"type": "int", "min": 10, "max": 250, "default": 60},
            "ma_type": {"type": "str", "options": ["sma", "ema"], "default": "sma"},
            "stop_loss_pct": {"type": "float", "min": 1.0, "max": 20.0, "default": 5.0},
            "use_volume_filter": {"type": "bool", "default": False},
            "volume_mult": {"type": "float", "min": 1.0, "max": 5.0, "default": 1.5},
        },
        "risk_level": "중",
    }


# ── 지표 ─────────────────────────────────────────────────────────────────────


def _ma(series, period: int, ma_type: str = "sma"):
    if ma_type == "ema":
        return series.ewm(span=period, adjust=False, min_periods=period).mean()
    return series.rolling(window=period, min_periods=period).mean()


def _to_dataframe(candles: Any):
    if pd is None:
        raise RuntimeError("MA 계산에는 pandas 가 필요합니다.")
    if isinstance(candles, pd.DataFrame):
        return candles
    return pd.DataFrame(candles)


# ── 평가 ─────────────────────────────────────────────────────────────────────


def evaluate(symbol: str, candles: Any, params: Optional[Dict[str, Any]] = None) -> Signal:
    """이동평균 교차 신호 평가.

    교차가 ★직전 캔들에서★ 발생한 경우 신호 발생 (look-ahead bias 방지).
    """
    p = {**default_params(), **(params or {})}
    if pd is None:
        return Signal(action="hold", reason="pandas 미설치")

    df = _to_dataframe(candles)
    if "close" not in df.columns or len(df) < p["slow_period"] + 2:
        return Signal(action="hold", reason="캔들 데이터 부족")

    close = df["close"].astype(float)
    fast = _ma(close, p["fast_period"], p["ma_type"])
    slow = _ma(close, p["slow_period"], p["ma_type"])

    if pd.isna(fast.iloc[-1]) or pd.isna(slow.iloc[-1]) or pd.isna(fast.iloc[-2]) or pd.isna(slow.iloc[-2]):
        return Signal(action="hold", reason="MA 미산출 (데이터 부족)")

    f_prev, s_prev = float(fast.iloc[-2]), float(slow.iloc[-2])
    f_now, s_now = float(fast.iloc[-1]), float(slow.iloc[-1])
    last_close = float(close.iloc[-1])

    meta_dict = {
        "fast": f_now,
        "slow": s_now,
        "fast_prev": f_prev,
        "slow_prev": s_prev,
        "close": last_close,
        "spread_pct": (f_now - s_now) / max(s_now, 1e-9) * 100,
    }

    # 거래량 필터 (선택)
    if p["use_volume_filter"] and "volume" in df.columns and len(df) >= p["fast_period"]:
        vol = df["volume"].astype(float)
        vol_avg = vol.rolling(p["fast_period"]).mean().iloc[-1]
        last_vol = vol.iloc[-1]
        if vol_avg > 0 and last_vol < vol_avg * p["volume_mult"]:
            return Signal(
                action="hold",
                price=last_close,
                reason=f"거래량 부족 {last_vol:.0f} < {vol_avg * p['volume_mult']:.0f}",
                meta=meta_dict,
            )

    # 골든 크로스 — 매수
    if f_prev <= s_prev and f_now > s_now:
        return Signal(
            action="buy",
            price=last_close,
            qty=0,
            reason=f"골든 크로스 fast={f_now:.2f} > slow={s_now:.2f}",
            confidence=0.75,
            meta=meta_dict,
        )

    # 데드 크로스 — 매도
    if f_prev >= s_prev and f_now < s_now:
        return Signal(
            action="sell",
            price=last_close,
            qty=0,
            reason=f"데드 크로스 fast={f_now:.2f} < slow={s_now:.2f}",
            confidence=0.75,
            meta=meta_dict,
        )

    return Signal(action="hold", price=last_close, reason="교차 없음", meta=meta_dict)


# ── 백테스트 ─────────────────────────────────────────────────────────────────


def backtest(candles: Any, params: Optional[Dict[str, Any]] = None) -> BacktestResult:
    """롱-온리 MA 교차 백테스트."""
    if pd is None:
        raise RuntimeError("백테스트에는 pandas 가 필요합니다.")
    p = {**default_params(), **(params or {})}
    df = _to_dataframe(candles)
    if "close" not in df.columns:
        raise ValueError("백테스트 캔들에 close 컬럼 필요")

    close = df["close"].astype(float).reset_index(drop=True)
    fast = _ma(close, p["fast_period"], p["ma_type"])
    slow = _ma(close, p["slow_period"], p["ma_type"])

    initial_equity = 1_000_000.0
    equity = initial_equity
    position_entry: Optional[float] = None
    trades: list[Dict[str, Any]] = []
    peak = initial_equity
    max_dd = 0.0
    returns: list[float] = []
    sl = p["stop_loss_pct"] / 100.0 if p["stop_loss_pct"] else None

    for i in range(p["slow_period"] + 1, len(close)):
        f_prev = float(fast.iloc[i - 1]) if not pd.isna(fast.iloc[i - 1]) else 0.0
        s_prev = float(slow.iloc[i - 1]) if not pd.isna(slow.iloc[i - 1]) else 0.0
        f_now = float(fast.iloc[i]) if not pd.isna(fast.iloc[i]) else 0.0
        s_now = float(slow.iloc[i]) if not pd.isna(slow.iloc[i]) else 0.0
        c = float(close.iloc[i])

        if position_entry is None:
            if f_prev <= s_prev and f_now > s_now:
                position_entry = c
        else:
            should_exit = False
            reason = ""
            if sl and c <= position_entry * (1 - sl):
                should_exit = True
                reason = "stop_loss"
            elif f_prev >= s_prev and f_now < s_now:
                should_exit = True
                reason = "dead_cross"

            if should_exit:
                pnl_pct = (c - position_entry) / position_entry
                equity *= 1 + pnl_pct
                returns.append(pnl_pct)
                peak = max(peak, equity)
                max_dd = min(max_dd, (equity - peak) / peak)
                trades.append({
                    "ts": i,
                    "entry": position_entry,
                    "exit": c,
                    "pnl_pct": pnl_pct * 100,
                    "exit_reason": reason,
                    "is_win": pnl_pct > 0,
                })
                position_entry = None

    # 마지막에 포지션 남으면 마지막 종가에 청산
    if position_entry is not None:
        c = float(close.iloc[-1])
        pnl_pct = (c - position_entry) / position_entry
        equity *= 1 + pnl_pct
        trades.append({
            "ts": len(close) - 1,
            "entry": position_entry,
            "exit": c,
            "pnl_pct": pnl_pct * 100,
            "exit_reason": "force_close",
            "is_win": pnl_pct > 0,
        })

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
