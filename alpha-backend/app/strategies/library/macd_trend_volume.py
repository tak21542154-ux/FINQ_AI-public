"""MACD + 이동평균 정배열 + 거래량 추세추종 전략
===================================================

MACD 모멘텀, 이동평균 정배열, 거래량 급증을 동시에 확인해 "가짜 신호"를
걸러내는 추세추종 조합. 지표 하나만으로는 신호로 인정하지 않고, 세 조건이
동시에 충족될 때만 매수/매도로 판단한다.

진입 (모두 만족)
    1. 이동평균 정배열: MA(단기) > MA(중기) > MA(장기)
    2. MACD 골든크로스: MACD선이 시그널선을 상향 돌파
    3. 거래량: 최근 N일 평균 대비 volume_mult 배 이상

청산 (하나라도 만족)
    1. MACD 데드크로스: MACD선이 시그널선을 하향 돌파
    2. 이동평균 정배열 붕괴 (직전엔 정배열, 현재는 아님)
    3. 종가 < entry × (1 − stop_loss_pct) (손절)

자산군: 국내주식 / 해외주식 / 코인현물 / 코인선물 (추세장 적합)
적합도: 상 — 추세추종 + 거래량 필터로 저거래량 가짜 돌파를 걸러낸다.
"""
from __future__ import annotations

from typing import Any, Dict, Optional

from . import BacktestResult, Signal, register

try:
    import pandas as pd
except ImportError:  # pragma: no cover
    pd = None  # type: ignore[assignment]


NAME = "macd_trend_volume"


def default_params() -> Dict[str, Any]:
    return {
        "ma_short": 5,
        "ma_mid": 20,
        "ma_long": 60,
        "macd_fast": 12,
        "macd_slow": 26,
        "macd_signal": 9,
        "volume_period": 20,
        "volume_mult": 1.5,
        "stop_loss_pct": 5.0,
    }


def meta() -> Dict[str, Any]:
    return {
        "display_name": "MACD + 이동평균 정배열 + 거래량",
        "category": "추세추종",
        "asset_classes": ["stock", "us_stock", "crypto", "spot", "futures"],
        "timeframe": "1d / 1h",
        "description": (
            "이동평균이 정배열(단기 > 중기 > 장기)인 상태에서 MACD 골든크로스가 "
            "거래량 급증(평균 대비 1.5배 이상)과 함께 발생하면 매수. "
            "MACD 데드크로스 또는 정배열 붕괴 시 매도."
        ),
        "params_schema": {
            "ma_short": {"type": "int", "min": 3, "max": 20, "default": 5},
            "ma_mid": {"type": "int", "min": 10, "max": 60, "default": 20},
            "ma_long": {"type": "int", "min": 20, "max": 250, "default": 60},
            "macd_fast": {"type": "int", "min": 5, "max": 20, "default": 12},
            "macd_slow": {"type": "int", "min": 15, "max": 40, "default": 26},
            "macd_signal": {"type": "int", "min": 3, "max": 15, "default": 9},
            "volume_period": {"type": "int", "min": 5, "max": 60, "default": 20},
            "volume_mult": {"type": "float", "min": 1.0, "max": 5.0, "default": 1.5},
            "stop_loss_pct": {"type": "float", "min": 1.0, "max": 20.0, "default": 5.0},
        },
        "risk_level": "중",
    }


# ── 지표 계산 (pandas, 외부 ta 라이브러리 미사용 — 의존성 최소화) ─────────────


def _ma(series, period: int):
    return series.rolling(window=period, min_periods=period).mean()


def _macd(close, fast: int = 12, slow: int = 26, signal: int = 9):
    """MACD 선 / 시그널선 — pandas Series 3개(macd, signal, histogram) 반환."""
    ema_fast = close.ewm(span=fast, adjust=False, min_periods=fast).mean()
    ema_slow = close.ewm(span=slow, adjust=False, min_periods=slow).mean()
    macd_line = ema_fast - ema_slow
    signal_line = macd_line.ewm(span=signal, adjust=False, min_periods=signal).mean()
    histogram = macd_line - signal_line
    return macd_line, signal_line, histogram


def _to_dataframe(candles: Any):
    if pd is None:
        raise RuntimeError("MACD/이동평균 계산에는 pandas 가 필요합니다.")
    if isinstance(candles, pd.DataFrame):
        return candles
    return pd.DataFrame(candles)


# ── 평가 ─────────────────────────────────────────────────────────────────────


def evaluate(symbol: str, candles: Any, params: Optional[Dict[str, Any]] = None) -> Signal:
    """정배열 + MACD 골든크로스 + 거래량 신호 평가.

    매수/매도 모두 ★직전 캔들 대비 변화(크로스/정배열 붕괴)★ 기준으로 판정해
    같은 상태가 계속될 때 매번 신호를 재발생시키지 않는다 (look-ahead bias 방지).
    """
    p = {**default_params(), **(params or {})}
    if pd is None:
        return Signal(action="hold", reason="pandas 미설치")

    df = _to_dataframe(candles)
    min_len = max(p["ma_long"], p["macd_slow"] + p["macd_signal"]) + 5
    if "close" not in df.columns or len(df) < min_len:
        return Signal(action="hold", reason="캔들 데이터 부족")

    close = df["close"].astype(float)
    ma_short = _ma(close, p["ma_short"])
    ma_mid = _ma(close, p["ma_mid"])
    ma_long = _ma(close, p["ma_long"])
    macd_line, signal_line, _ = _macd(close, p["macd_fast"], p["macd_slow"], p["macd_signal"])

    required = (
        ma_short.iloc[-1], ma_mid.iloc[-1], ma_long.iloc[-1],
        ma_short.iloc[-2], ma_mid.iloc[-2], ma_long.iloc[-2],
        macd_line.iloc[-1], signal_line.iloc[-1],
        macd_line.iloc[-2], signal_line.iloc[-2],
    )
    if any(pd.isna(v) for v in required):
        return Signal(action="hold", reason="지표 미산출 (데이터 부족)")

    last_close = float(close.iloc[-1])
    s_now, m_now, l_now = float(ma_short.iloc[-1]), float(ma_mid.iloc[-1]), float(ma_long.iloc[-1])
    s_prev, m_prev, l_prev = float(ma_short.iloc[-2]), float(ma_mid.iloc[-2]), float(ma_long.iloc[-2])
    macd_now, sig_now = float(macd_line.iloc[-1]), float(signal_line.iloc[-1])
    macd_prev, sig_prev = float(macd_line.iloc[-2]), float(signal_line.iloc[-2])

    aligned_now = s_now > m_now > l_now
    aligned_prev = s_prev > m_prev > l_prev
    macd_golden_cross = macd_prev <= sig_prev and macd_now > sig_now
    macd_dead_cross = macd_prev >= sig_prev and macd_now < sig_now
    alignment_break = aligned_prev and not aligned_now

    vol_ok = False
    last_vol: Optional[float] = None
    vol_avg: Optional[float] = None
    if "volume" in df.columns and len(df) >= p["volume_period"] + 1:
        vol = df["volume"].astype(float)
        vol_avg_series = vol.rolling(p["volume_period"]).mean()
        if not pd.isna(vol_avg_series.iloc[-1]) and vol_avg_series.iloc[-1] > 0:
            vol_avg = float(vol_avg_series.iloc[-1])
            last_vol = float(vol.iloc[-1])
            vol_ok = last_vol >= vol_avg * p["volume_mult"]

    meta_dict = {
        "close": last_close,
        "ma_short": s_now, "ma_mid": m_now, "ma_long": l_now,
        "macd": macd_now, "signal": sig_now,
        "aligned_bullish": aligned_now,
        "volume": last_vol, "volume_avg": vol_avg,
    }

    if aligned_now and macd_golden_cross and vol_ok:
        return Signal(
            action="buy",
            price=last_close,
            qty=0,
            reason=f"정배열 + MACD 골든크로스 + 거래량 {p['volume_mult']}배 이상",
            confidence=0.8,
            meta=meta_dict,
        )

    if macd_dead_cross or alignment_break:
        reason = "MACD 데드크로스" if macd_dead_cross else "이동평균 정배열 붕괴"
        return Signal(
            action="sell",
            price=last_close,
            qty=0,
            reason=reason,
            confidence=0.65,
            meta=meta_dict,
        )

    return Signal(action="hold", price=last_close, reason="조건 미충족 (가짜 신호 가능성)", meta=meta_dict)


# ── 백테스트 ─────────────────────────────────────────────────────────────────


def backtest(candles: Any, params: Optional[Dict[str, Any]] = None) -> BacktestResult:
    """롱-온리 백테스트. 정배열+MACD골든크로스+거래량 충족 시 진입."""
    if pd is None:
        raise RuntimeError("백테스트에는 pandas 가 필요합니다.")
    p = {**default_params(), **(params or {})}
    df = _to_dataframe(candles)
    if "close" not in df.columns:
        raise ValueError("백테스트 캔들에 close 컬럼 필요")

    close = df["close"].astype(float).reset_index(drop=True)
    ma_short = _ma(close, p["ma_short"])
    ma_mid = _ma(close, p["ma_mid"])
    ma_long = _ma(close, p["ma_long"])
    macd_line, signal_line, _ = _macd(close, p["macd_fast"], p["macd_slow"], p["macd_signal"])

    has_volume = "volume" in df.columns
    volume = df["volume"].astype(float).reset_index(drop=True) if has_volume else None
    vol_avg_series = volume.rolling(p["volume_period"]).mean() if has_volume else None

    initial_equity = 1_000_000.0
    equity = initial_equity
    position_entry: Optional[float] = None
    trades: list[Dict[str, Any]] = []
    peak = initial_equity
    max_dd = 0.0
    returns: list[float] = []
    sl = p["stop_loss_pct"] / 100.0 if p["stop_loss_pct"] else None

    start = max(p["ma_long"], p["macd_slow"] + p["macd_signal"]) + 1
    for i in range(start, len(close)):
        window = (
            ma_short.iloc[i], ma_mid.iloc[i], ma_long.iloc[i],
            ma_short.iloc[i - 1], ma_mid.iloc[i - 1], ma_long.iloc[i - 1],
            macd_line.iloc[i], signal_line.iloc[i],
            macd_line.iloc[i - 1], signal_line.iloc[i - 1],
        )
        if any(pd.isna(v) for v in window):
            continue

        c = float(close.iloc[i])
        aligned_now = ma_short.iloc[i] > ma_mid.iloc[i] > ma_long.iloc[i]
        aligned_prev = ma_short.iloc[i - 1] > ma_mid.iloc[i - 1] > ma_long.iloc[i - 1]
        macd_golden = macd_line.iloc[i - 1] <= signal_line.iloc[i - 1] and macd_line.iloc[i] > signal_line.iloc[i]
        macd_dead = macd_line.iloc[i - 1] >= signal_line.iloc[i - 1] and macd_line.iloc[i] < signal_line.iloc[i]

        vol_ok = False
        if has_volume and not pd.isna(vol_avg_series.iloc[i]) and vol_avg_series.iloc[i] > 0:
            vol_ok = volume.iloc[i] >= vol_avg_series.iloc[i] * p["volume_mult"]

        if position_entry is None:
            if aligned_now and macd_golden and vol_ok:
                position_entry = c
        else:
            should_exit = False
            reason = ""
            if sl and c <= position_entry * (1 - sl):
                should_exit = True
                reason = "stop_loss"
            elif macd_dead:
                should_exit = True
                reason = "macd_dead_cross"
            elif aligned_prev and not aligned_now:
                should_exit = True
                reason = "alignment_break"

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
