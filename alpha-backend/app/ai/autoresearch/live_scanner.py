"""실시간 신호 스캐너 — 챔피언 전략을 최신 바에 적용해 살아있는 신호만 추출.

paper trading 과 달리 가상 포지션 추적 없이 순수 신호 생성만.
이전 호출 결과를 인메모리 캐시 (300s) — API 호출 폭주 방지.
"""
from __future__ import annotations

import logging
import time
from typing import Optional

from app.ai.autoresearch import strategy_template as _st
from app.ai.autoresearch.strategy_template import Strategy
from app.ai.autoresearch.data_source import load_universe, default_universe, BarData

logger = logging.getLogger(__name__)

_CACHE: dict[str, tuple[float, dict]] = {}
CACHE_TTL_SECONDS = 300


def scan_live_signals(
    asset_class: str = "kospi",
    universe: Optional[list[str]] = None,
    n_bars: int = 300,
) -> dict:
    """현재 바 기준 살아있는 신호만 반환 — 종목별 bull/bear 투표 + 추천 액션."""
    cache_key = f"{asset_class}_{','.join(universe or [])}_{n_bars}"
    cached = _CACHE.get(cache_key)
    if cached and time.time() - cached[0] < CACHE_TTL_SECONDS:
        return cached[1]

    syms = universe or default_universe(asset_class, top_n=10)

    # ACTIVE_SYMBOLS 임시 오버라이드
    saved_syms = _st.ACTIVE_SYMBOLS
    saved_weights = _st.SYMBOL_WEIGHTS
    _st.ACTIVE_SYMBOLS = syms
    weight = 1.0 / max(len(syms), 1)
    _st.SYMBOL_WEIGHTS = {s: weight for s in syms}

    signals: list[dict] = []
    try:
        series = load_universe(syms, n_bars=n_bars, asset_class=asset_class)
        if not series:
            return _build_result(asset_class, [], "데이터 없음")

        # 마지막 바 하나에 대해 신호 평가
        hw = 100 if asset_class == "kospi" else 250

        for sym, df in series.items():
            if len(df) < hw + 50:
                continue
            i = len(df) - 1
            row = df.iloc[i]
            hist = df.iloc[max(0, i - hw):i].reset_index(drop=True)
            bar = BarData(
                close=float(row["close"]),
                open=float(row["open"]),
                high=float(row["high"]),
                low=float(row["low"]),
                volume=float(row["volume"]),
                funding_rate=float(row["funding_rate"]),
                history=hist,
            )

            # 단일 종목 신호 평가 — Strategy 인스턴스로 직접 추출
            signal_info = _evaluate_single_bar(sym, bar, asset_class)
            if signal_info is not None:
                signals.append(signal_info)

    finally:
        _st.ACTIVE_SYMBOLS = saved_syms
        _st.SYMBOL_WEIGHTS = saved_weights

    result = _build_result(asset_class, signals)
    _CACHE[cache_key] = (time.time(), result)
    return result


def _evaluate_single_bar(symbol: str, bar: BarData, asset_class: str) -> Optional[dict]:
    """단일 종목 단일 바 → 신호 정보 (또는 None — 신호 미발생)."""
    import numpy as np
    from app.ai.autoresearch.strategy_template import (
        ema, calc_rsi, calc_atr, calc_bb_width_pctile, calc_macd_hist,
        SHORT_WINDOW, MED_WINDOW, EMA_FAST, EMA_SLOW, RSI_PERIOD, RSI_BULL, RSI_BEAR,
        BB_PERIOD, BB_PCTILE_THRESHOLD, ATR_LOOKBACK, ATR_STOP_MULT,
        BASE_THRESHOLD, MIN_VOTES, VOL_LOOKBACK, TARGET_VOL, MACD_SLOW, MACD_SIGNAL,
    )

    closes = bar.history["close"].values
    min_len = max(36, EMA_SLOW, MACD_SLOW + MACD_SIGNAL + 5, BB_PERIOD * 3) + 1
    if len(closes) < min_len:
        return None

    realized_vol = max(float(np.std(np.diff(np.log(closes[-VOL_LOOKBACK:])))), 1e-6)
    dyn_th = max(0.005, min(0.020, BASE_THRESHOLD * (0.3 + (realized_vol / TARGET_VOL) * 0.7)))

    ret_vshort = (closes[-1] - closes[-SHORT_WINDOW]) / closes[-SHORT_WINDOW]
    ret_short = (closes[-1] - closes[-MED_WINDOW]) / closes[-MED_WINDOW]

    bull_signals = {
        "mom_12": bool(ret_short > dyn_th),
        "vshort_6": bool(ret_vshort > dyn_th * 0.7),
        "ema_cross": bool(ema(closes[-(EMA_SLOW + 10):], EMA_FAST)[-1] > ema(closes[-(EMA_SLOW + 10):], EMA_SLOW)[-1]),
        "rsi": bool(calc_rsi(closes, RSI_PERIOD) > RSI_BULL),
        "macd": bool(calc_macd_hist(closes) > 0),
        "bb_compressed": bool(calc_bb_width_pctile(closes, BB_PERIOD) < BB_PCTILE_THRESHOLD),
    }
    bear_signals = {
        "mom_12": bool(ret_short < -dyn_th),
        "vshort_6": bool(ret_vshort < -dyn_th * 0.7),
        "ema_cross": bool(ema(closes[-(EMA_SLOW + 10):], EMA_FAST)[-1] < ema(closes[-(EMA_SLOW + 10):], EMA_SLOW)[-1]),
        "rsi": bool(calc_rsi(closes, RSI_PERIOD) < RSI_BEAR),
        "macd": bool(calc_macd_hist(closes) < 0),
        "bb_compressed": bool(calc_bb_width_pctile(closes, BB_PERIOD) < BB_PCTILE_THRESHOLD),
    }
    bull_votes = int(sum(bull_signals.values()))
    bear_votes = int(sum(bear_signals.values()))

    if bull_votes < MIN_VOTES and bear_votes < MIN_VOTES:
        return None

    is_long = bull_votes >= MIN_VOTES
    votes = bull_votes if is_long else bear_votes

    atr = calc_atr(bar.history, ATR_LOOKBACK) or (bar.close * 0.02)
    stop_price = bar.close - ATR_STOP_MULT * atr if is_long else bar.close + ATR_STOP_MULT * atr

    # 신호 강도 등급: 6/6 = S, 5/6 = A, 4/6 = B
    grade = "S" if votes == 6 else "A" if votes == 5 else "B"

    return {
        "symbol": symbol,
        "direction": "long" if is_long else "short",
        "votes": votes,
        "votes_max": 6,
        "grade": grade,
        "entry_price": round(bar.close, 2),
        "stop_price": round(stop_price, 2),
        "stop_distance_pct": round(abs(bar.close - stop_price) / bar.close * 100, 2),
        "signals_breakdown": {
            "bull": [k for k, v in bull_signals.items() if v],
            "bear": [k for k, v in bear_signals.items() if v],
        },
    }


def _build_result(asset_class: str, signals: list[dict], note: str = "") -> dict:
    return {
        "asset_class": asset_class,
        "scanned_at": int(time.time()),
        "signal_count": len(signals),
        "long_count": sum(1 for s in signals if s["direction"] == "long"),
        "short_count": sum(1 for s in signals if s["direction"] == "short"),
        "live_signals": signals,
        "note": note,
        "cache_ttl_seconds": CACHE_TTL_SECONDS,
    }
