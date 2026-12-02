"""보조지표 계산 모듈"""
from typing import List
import math


def sma(prices: List[float], period: int) -> List[float]:
    """단순 이동평균선"""
    result = [None] * (period - 1)
    for i in range(period - 1, len(prices)):
        result.append(sum(prices[i - period + 1:i + 1]) / period)
    return result


def ema(prices: List[float], period: int) -> List[float]:
    """지수 이동평균선"""
    k = 2 / (period + 1)
    result = [None] * (period - 1)
    result.append(sum(prices[:period]) / period)
    for i in range(period, len(prices)):
        result.append(prices[i] * k + result[-1] * (1 - k))
    return result


def rsi(prices: List[float], period: int = 14) -> List[float]:
    """RSI (Relative Strength Index)"""
    result = [None] * period
    gains, losses = [], []
    for i in range(1, len(prices)):
        diff = prices[i] - prices[i - 1]
        gains.append(max(diff, 0))
        losses.append(max(-diff, 0))

    avg_gain = sum(gains[:period]) / period
    avg_loss = sum(losses[:period]) / period

    if avg_loss == 0:
        result.append(100.0)
    else:
        rs = avg_gain / avg_loss
        result.append(100 - (100 / (1 + rs)))

    for i in range(period, len(gains)):
        avg_gain = (avg_gain * (period - 1) + gains[i]) / period
        avg_loss = (avg_loss * (period - 1) + losses[i]) / period
        if avg_loss == 0:
            result.append(100.0)
        else:
            rs = avg_gain / avg_loss
            result.append(round(100 - (100 / (1 + rs)), 2))
    return result


def _price_decimals(prices: List[float]) -> int:
    """가격대에 맞는 반올림 자릿수.

    ★고정 2자리는 1 미만 종목을 통째로 0 으로 뭉갠다★ $0.0000119 짜리 페어는
    MACD 선도 볼린저 밴드도 전부 ``0.0`` 이 되어, 이 지표를 진입 조건으로 건
    전략이 **영원히 발동하지 않는다**(엔진 `_entry_met` 의 골든크로스는
    ``0.0 > 0.0`` 이 거짓, 하단밴드 터치는 ``price <= 0.0`` 이 거짓).
    1 이상 종목은 종전과 똑같이 2자리 — 기존 계산값을 바꾸지 않는다.
    """
    ref = max((abs(p) for p in prices if p), default=0.0)
    if ref >= 1.0 or ref <= 0.0:
        return 2
    return min(14, 6 - math.floor(math.log10(ref)))

def macd(prices: List[float], fast: int = 12, slow: int = 26, signal: int = 9) -> dict:
    """MACD (Moving Average Convergence Divergence)"""
    ema_fast = ema(prices, fast)
    ema_slow = ema(prices, slow)
    nd = _price_decimals(prices)

    macd_line = []
    for i in range(len(prices)):
        if ema_fast[i] is not None and ema_slow[i] is not None:
            macd_line.append(round(ema_fast[i] - ema_slow[i], nd))
        else:
            macd_line.append(None)

    valid_macd = [v for v in macd_line if v is not None]
    signal_line_raw = ema(valid_macd, signal) if len(valid_macd) >= signal else []

    signal_line = [None] * (len(macd_line) - len(signal_line_raw)) + signal_line_raw

    histogram = []
    for i in range(len(macd_line)):
        if macd_line[i] is not None and i < len(signal_line) and signal_line[i] is not None:
            histogram.append(round(macd_line[i] - signal_line[i], nd))
        else:
            histogram.append(None)

    return {"macd": macd_line, "signal": signal_line, "histogram": histogram}


def bollinger_bands(prices: List[float], period: int = 20, num_std: float = 2.0) -> dict:
    """볼린저 밴드"""
    middle = sma(prices, period)
    nd = _price_decimals(prices)
    upper, lower = [], []

    for i in range(len(prices)):
        if middle[i] is not None:
            variance = sum((prices[j] - middle[i]) ** 2 for j in range(i - period + 1, i + 1)) / period
            std = math.sqrt(variance)
            upper.append(round(middle[i] + num_std * std, nd))
            lower.append(round(middle[i] - num_std * std, nd))
        else:
            upper.append(None)
            lower.append(None)

    return {
        "upper": upper,
        "middle": [round(v, nd) if v is not None else None for v in middle],
        "lower": lower,
    }


def moving_averages(prices: List[float]) -> dict:
    """이동평균선 5, 10, 20, 60, 120"""
    return {
        "ma5": sma(prices, 5),
        "ma10": sma(prices, 10),
        "ma20": sma(prices, 20),
        "ma60": sma(prices, 60),
        "ma120": sma(prices, 120),
    }


def volume_ma(volumes: List[int], period: int = 20) -> List[float]:
    """거래량 이동평균"""
    return sma([float(v) for v in volumes], period)


def atr(highs: List[float], lows: List[float], closes: List[float], period: int = 14) -> List[float]:
    """ATR (Average True Range) — 변동성 측정 지표"""
    if len(highs) != len(lows) or len(highs) != len(closes):
        raise ValueError("highs, lows, closes 길이가 동일해야 합니다")
    if len(highs) < period + 1:
        return [None] * len(highs)

    true_ranges = [None]  # 첫 번째 TR은 계산 불가
    for i in range(1, len(highs)):
        tr = max(
            highs[i] - lows[i],
            abs(highs[i] - closes[i - 1]),
            abs(lows[i] - closes[i - 1]),
        )
        true_ranges.append(tr)

    result = [None] * period  # period 이전은 None

    # 첫 번째 ATR: 단순평균
    first_atr = sum(true_ranges[1:period + 1]) / period
    result.append(round(first_atr, 4))

    # 이후: Wilder 평활 이동평균
    for i in range(period + 1, len(highs)):
        prev_atr = result[-1]
        new_atr = (prev_atr * (period - 1) + true_ranges[i]) / period
        result.append(round(new_atr, 4))

    return result


def stochastic(
    highs: List[float],
    lows: List[float],
    closes: List[float],
    k_period: int = 14,
    d_period: int = 3,
) -> dict:
    """스토캐스틱 오실레이터 (%K, %D)
    
    %K = (현재가 - 최저가) / (최고가 - 최저가) * 100
    %D = %K의 d_period 단순이동평균
    """
    if len(highs) != len(lows) or len(highs) != len(closes):
        raise ValueError("highs, lows, closes 길이가 동일해야 합니다")

    k_values: List[float] = []
    for i in range(len(closes)):
        if i < k_period - 1:
            k_values.append(None)
            continue
        window_high = max(highs[i - k_period + 1:i + 1])
        window_low = min(lows[i - k_period + 1:i + 1])
        if window_high == window_low:
            k_values.append(50.0)
        else:
            k = (closes[i] - window_low) / (window_high - window_low) * 100
            k_values.append(round(k, 2))

    # %D: %K의 d_period 이동평균
    d_values: List[float] = []
    valid_k = [v for v in k_values if v is not None]
    if len(valid_k) >= d_period:
        d_raw = sma(valid_k, d_period)
        d_values = [None] * (len(k_values) - len(d_raw)) + [
            round(v, 2) if v is not None else None for v in d_raw
        ]
    else:
        d_values = [None] * len(k_values)

    return {"k": k_values, "d": d_values}


def williams_r(
    highs: List[float],
    lows: List[float],
    closes: List[float],
    period: int = 14,
) -> List[float]:
    """Williams %R — 과매수/과매도 오실레이터 (범위: -100 ~ 0)
    
    %R = (최고가 - 현재가) / (최고가 - 최저가) * -100
    -80 이하: 과매도 구간, -20 이상: 과매수 구간
    """
    if len(highs) != len(lows) or len(highs) != len(closes):
        raise ValueError("highs, lows, closes 길이가 동일해야 합니다")

    result: List[float] = []
    for i in range(len(closes)):
        if i < period - 1:
            result.append(None)
            continue
        window_high = max(highs[i - period + 1:i + 1])
        window_low = min(lows[i - period + 1:i + 1])
        if window_high == window_low:
            result.append(-50.0)
        else:
            wr = (window_high - closes[i]) / (window_high - window_low) * -100
            result.append(round(wr, 2))
    return result
