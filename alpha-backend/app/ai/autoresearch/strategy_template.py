"""6-신호 앙상블 전략 (auto-researchtrading exp102 이식)

원본: github.com/Nunchi-trade/auto-researchtrading (MIT)
원래 성과: Sharpe 21.4 / Max DD 0.3% / 7605 trades (2024-07~2025-03 Hyperliquid BTC·ETH·SOL 시봉)

이 모듈은 autoresearch 의 진입점 — LLM 이 수정할 수 있는 유일한 코드.
다른 모듈(scorer, backtest_engine)은 immutable.

⚠ 합법성: 백테스트 + 추천 신호만. 실거래는 사용자 사전 동의 기반 ScheduledStrategy 통해서만.
"""
from __future__ import annotations

import numpy as np
from dataclasses import dataclass

# ────────────────────────────────────────────────────────────────────
# 파라미터 (LLM 이 조정 가능)
# ────────────────────────────────────────────────────────────────────
ACTIVE_SYMBOLS = ["BTC", "ETH", "SOL"]
SYMBOL_WEIGHTS = {"BTC": 0.33, "ETH": 0.33, "SOL": 0.33}

SHORT_WINDOW = 6
MED_WINDOW = 12
MED2_WINDOW = 24
LONG_WINDOW = 36

EMA_FAST = 7
EMA_SLOW = 26
RSI_PERIOD = 8
RSI_BULL = 50
RSI_BEAR = 50
RSI_OVERBOUGHT = 69
RSI_OVERSOLD = 31

MACD_FAST = 14
MACD_SLOW = 23
MACD_SIGNAL = 9

BB_PERIOD = 7
BB_PCTILE_THRESHOLD = 85

ATR_LOOKBACK = 24
ATR_STOP_MULT = 5.5

BASE_THRESHOLD = 0.012
BASE_POSITION_PCT = 0.08
TARGET_VOL = 0.015
VOL_LOOKBACK = 36

COOLDOWN_BARS = 2
MIN_VOTES = 4


# ────────────────────────────────────────────────────────────────────
# 데이터 타입 (백테스트 엔진과 호환)
# ────────────────────────────────────────────────────────────────────
@dataclass
class BarData:
    close: float
    open: float
    high: float
    low: float
    volume: float
    funding_rate: float
    history: "np.ndarray"  # DataFrame-like — close/high/low/volume/funding_rate 컬럼


@dataclass
class Signal:
    symbol: str
    target_position: float  # USD notional (+long / -short / 0=close)
    order_type: str = "market"


@dataclass
class PortfolioState:
    cash: float
    equity: float
    positions: dict  # symbol → signed USD notional


# ────────────────────────────────────────────────────────────────────
# 인디케이터 헬퍼
# ────────────────────────────────────────────────────────────────────
def ema(values: np.ndarray, span: int) -> np.ndarray:
    alpha = 2.0 / (span + 1)
    out = np.empty_like(values, dtype=float)
    out[0] = values[0]
    for i in range(1, len(values)):
        out[i] = alpha * values[i] + (1 - alpha) * out[i - 1]
    return out


def calc_rsi(closes: np.ndarray, period: int) -> float:
    if len(closes) < period + 1:
        return 50.0
    deltas = np.diff(closes[-(period + 1):])
    gains = np.where(deltas > 0, deltas, 0)
    losses = np.where(deltas < 0, -deltas, 0)
    avg_gain = float(np.mean(gains))
    avg_loss = float(np.mean(losses))
    rs = avg_gain / max(avg_loss, 1e-10)
    return 100 - 100 / (1 + rs)


def calc_atr(history, lookback: int) -> float | None:
    if len(history) < lookback + 1:
        return None
    highs = history["high"].values[-lookback:]
    lows = history["low"].values[-lookback:]
    closes = history["close"].values[-(lookback + 1):-1]
    tr = np.maximum(highs - lows, np.maximum(np.abs(highs - closes), np.abs(lows - closes)))
    return float(np.mean(tr))


def calc_bb_width_pctile(closes: np.ndarray, period: int) -> float:
    if len(closes) < period * 3:
        return 50.0
    widths = []
    for i in range(period * 2, len(closes)):
        window = closes[i - period:i]
        sma = float(np.mean(window))
        std = float(np.std(window))
        widths.append((2 * std / sma) if sma > 0 else 0)
    if len(widths) < 2:
        return 50.0
    current = widths[-1]
    return 100.0 * sum(1 for w in widths if w <= current) / len(widths)


def calc_macd_hist(closes: np.ndarray) -> float:
    if len(closes) < MACD_SLOW + MACD_SIGNAL + 5:
        return 0.0
    seg = closes[-(MACD_SLOW + MACD_SIGNAL + 5):]
    fast = ema(seg, MACD_FAST)
    slow = ema(seg, MACD_SLOW)
    macd_line = fast - slow
    signal_line = ema(macd_line, MACD_SIGNAL)
    return float(macd_line[-1] - signal_line[-1])


# ────────────────────────────────────────────────────────────────────
# 전략 클래스 (백테스트 엔진 contract)
# ────────────────────────────────────────────────────────────────────
class Strategy:
    """on_bar(bar_data, portfolio) → list[Signal] 만 구현하면 됨."""

    def __init__(self):
        self.entry_prices: dict[str, float] = {}
        self.peak_prices: dict[str, float] = {}
        self.atr_at_entry: dict[str, float] = {}
        self.exit_bar: dict[str, int] = {}
        self.bar_count = 0

    def on_bar(self, bar_data: dict, portfolio: PortfolioState) -> list[Signal]:
        signals: list[Signal] = []
        equity = portfolio.equity if portfolio.equity > 0 else portfolio.cash
        self.bar_count += 1

        for symbol in ACTIVE_SYMBOLS:
            if symbol not in bar_data:
                continue
            bd = bar_data[symbol]
            min_len = max(LONG_WINDOW, EMA_SLOW, MACD_SLOW + MACD_SIGNAL + 5, BB_PERIOD * 3) + 1
            if len(bd.history) < min_len:
                continue

            closes = bd.history["close"].values
            mid = bd.close

            # 동적 임계치 — 실현변동성 비율 기반
            log_rets = np.diff(np.log(closes[-VOL_LOOKBACK:]))
            realized_vol = max(float(np.std(log_rets)), 1e-6)
            vol_ratio = realized_vol / TARGET_VOL
            dyn_th = max(0.005, min(0.020, BASE_THRESHOLD * (0.3 + vol_ratio * 0.7)))

            ret_vshort = (closes[-1] - closes[-SHORT_WINDOW]) / closes[-SHORT_WINDOW]
            ret_short = (closes[-1] - closes[-MED_WINDOW]) / closes[-MED_WINDOW]

            mom_bull = ret_short > dyn_th
            mom_bear = ret_short < -dyn_th
            vshort_bull = ret_vshort > dyn_th * 0.7
            vshort_bear = ret_vshort < -dyn_th * 0.7

            ema_arr_fast = ema(closes[-(EMA_SLOW + 10):], EMA_FAST)
            ema_arr_slow = ema(closes[-(EMA_SLOW + 10):], EMA_SLOW)
            ema_bull = ema_arr_fast[-1] > ema_arr_slow[-1]
            ema_bear = ema_arr_fast[-1] < ema_arr_slow[-1]

            rsi = calc_rsi(closes, RSI_PERIOD)
            rsi_bull = rsi > RSI_BULL
            rsi_bear = rsi < RSI_BEAR

            macd_hist = calc_macd_hist(closes)
            macd_bull = macd_hist > 0
            macd_bear = macd_hist < 0

            bb_pctile = calc_bb_width_pctile(closes, BB_PERIOD)
            bb_compressed = bb_pctile < BB_PCTILE_THRESHOLD

            bull_votes = sum([mom_bull, vshort_bull, ema_bull, rsi_bull, macd_bull, bb_compressed])
            bear_votes = sum([mom_bear, vshort_bear, ema_bear, rsi_bear, macd_bear, bb_compressed])

            bullish = bull_votes >= MIN_VOTES
            bearish = bear_votes >= MIN_VOTES

            in_cooldown = (self.bar_count - self.exit_bar.get(symbol, -999)) < COOLDOWN_BARS
            size = equity * BASE_POSITION_PCT * SYMBOL_WEIGHTS.get(symbol, 0.33)

            current_pos = portfolio.positions.get(symbol, 0.0)
            target = current_pos

            if current_pos == 0:
                if not in_cooldown:
                    if bullish:
                        target = size
                    elif bearish:
                        target = -size
            else:
                atr = calc_atr(bd.history, ATR_LOOKBACK) or (mid * 0.02)
                if symbol not in self.peak_prices:
                    self.peak_prices[symbol] = mid

                # 트레일링 스톱
                if current_pos > 0:
                    self.peak_prices[symbol] = max(self.peak_prices[symbol], mid)
                    stop = self.peak_prices[symbol] - ATR_STOP_MULT * atr
                    if mid < stop:
                        target = 0.0
                else:
                    self.peak_prices[symbol] = min(self.peak_prices[symbol], mid)
                    stop = self.peak_prices[symbol] + ATR_STOP_MULT * atr
                    if mid > stop:
                        target = 0.0

                # RSI 평균회귀 청산
                if current_pos > 0 and rsi > RSI_OVERBOUGHT:
                    target = 0.0
                elif current_pos < 0 and rsi < RSI_OVERSOLD:
                    target = 0.0

                # 신호 반전 → 즉시 역포지션
                if current_pos > 0 and bearish and not in_cooldown:
                    target = -size
                elif current_pos < 0 and bullish and not in_cooldown:
                    target = size

            if abs(target - current_pos) > 1.0:
                signals.append(Signal(symbol=symbol, target_position=target))
                if target != 0 and current_pos == 0:
                    self.entry_prices[symbol] = mid
                    self.peak_prices[symbol] = mid
                elif target == 0:
                    self.entry_prices.pop(symbol, None)
                    self.peak_prices.pop(symbol, None)
                    self.exit_bar[symbol] = self.bar_count
                elif (target > 0 and current_pos < 0) or (target < 0 and current_pos > 0):
                    self.entry_prices[symbol] = mid
                    self.peak_prices[symbol] = mid

        return signals


# 현재 챔피언 파라미터 스냅샷 (UI 노출용)
CHAMPION_PARAMS = {
    "rsi_period": RSI_PERIOD,
    "atr_stop_mult": ATR_STOP_MULT,
    "base_position_pct": BASE_POSITION_PCT,
    "cooldown_bars": COOLDOWN_BARS,
    "min_votes": MIN_VOTES,
    "bb_pctile_threshold": BB_PCTILE_THRESHOLD,
}
