"""백테스트 데이터 소스 — 우선순위:
  1. KOSPI (FinanceDataReader 사용, 일봉)
  2. Crypto (ccxt 설치 시 Binance 시봉)
  3. 합성 OHLCV (위 둘 다 실패 시)

설치 여부를 import 시점에 자동 감지. 결정론적 시드로 백테스트 재현 가능.
"""
from __future__ import annotations

import logging
import math
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Optional

import numpy as np
import pandas as pd

logger = logging.getLogger(__name__)

# KOSPI 50 — 대형주 (FinanceDataReader 지원)
KOSPI_UNIVERSE = [
    "005930", "000660", "373220", "035420", "035720", "207940", "005380",
    "000270", "068270", "051910", "006400", "028260", "012330", "055550",
    "105560", "086790", "316140", "017670", "030200", "096770",
]

# Crypto — Hyperliquid/Binance 호환
CRYPTO_UNIVERSE = ["BTC", "ETH", "SOL"]


@dataclass
class BarData:
    """전략 인터페이스용 1바 + 과거 history."""
    close: float
    open: float
    high: float
    low: float
    volume: float
    funding_rate: float
    history: pd.DataFrame   # columns: open, high, low, close, volume, funding_rate


def generate_synthetic_series(
    symbol: str,
    *,
    n_bars: int = 1500,
    seed: int = 42,
    initial_price: float = 50_000.0,
    annual_vol: float = 0.6,
    annual_drift: float = 0.2,
    bar_interval_hours: int = 1,
) -> pd.DataFrame:
    """기하 브라운 운동 + 사인파 추세 — 결정론적 백테스트용.

    Hyperliquid 시봉 데이터와 유사한 구조: open/high/low/close/volume/funding_rate.
    """
    rng = np.random.default_rng(seed + hash(symbol) % 10_000)
    dt = bar_interval_hours / (24 * 365)
    mu = annual_drift * dt
    sigma = annual_vol * math.sqrt(dt)

    # 사인파 추세 + GBM
    t = np.arange(n_bars)
    trend = 0.0003 * np.sin(2 * math.pi * t / 720)   # 30일 주기
    shocks = rng.normal(mu, sigma, n_bars) + trend
    log_prices = np.log(initial_price) + np.cumsum(shocks)
    closes = np.exp(log_prices)

    # OHLC: 봉 내부 변동 시뮬
    bar_vol = sigma * 0.4
    highs = closes * np.exp(np.abs(rng.normal(0, bar_vol, n_bars)))
    lows = closes * np.exp(-np.abs(rng.normal(0, bar_vol, n_bars)))
    opens = np.concatenate(([closes[0]], closes[:-1]))

    # 거래량 — log-normal
    base_vol = rng.lognormal(15.0, 0.5, n_bars)

    # 펀딩 비율 — 작은 평균회귀 noise
    funding = rng.normal(0.0001, 0.0003, n_bars)

    end = datetime.now(timezone.utc)
    timestamps = [end - timedelta(hours=bar_interval_hours * (n_bars - i - 1)) for i in range(n_bars)]

    return pd.DataFrame({
        "timestamp": timestamps,
        "open": opens, "high": highs, "low": lows, "close": closes,
        "volume": base_vol, "funding_rate": funding,
    })


# ───────────────────────────────────────────────────────────────────
# 데이터 소스 어댑터
# ───────────────────────────────────────────────────────────────────
def _try_load_kospi(code: str, n_bars: int) -> Optional[pd.DataFrame]:
    """FinanceDataReader 로 한국 주식 일봉 데이터. 실패 시 None."""
    try:
        import FinanceDataReader as fdr
    except ImportError:
        return None
    try:
        # n_bars 일치 일봉 → 약 n_bars/250 년 (영업일 ~250/년)
        years_back = max(1, n_bars // 250 + 1)
        end = datetime.now()
        start = end - timedelta(days=years_back * 365 + 30)
        df = fdr.DataReader(code, start.strftime("%Y-%m-%d"), end.strftime("%Y-%m-%d"))
        if df is None or len(df) < 50:
            return None
        df = df.reset_index()
        out = pd.DataFrame({
            "timestamp": pd.to_datetime(df["Date"]),
            "open": df["Open"].astype(float),
            "high": df["High"].astype(float),
            "low": df["Low"].astype(float),
            "close": df["Close"].astype(float),
            "volume": df["Volume"].astype(float),
            "funding_rate": 0.0,   # 한국 주식 — 펀딩 없음
        })
        # 가장 최근 n_bars 만
        if len(out) > n_bars:
            out = out.iloc[-n_bars:].reset_index(drop=True)
        return out
    except Exception as e:
        logger.warning(f"[data_source] FDR 실패 {code}: {e}")
        return None


def _try_load_ccxt(symbol: str, n_bars: int) -> Optional[pd.DataFrame]:
    """ccxt 가 설치되어 있으면 Binance 시봉 데이터 시도. 실패 시 None."""
    try:
        import ccxt
    except ImportError:
        return None
    try:
        ex = ccxt.binance({"enableRateLimit": True})
        ohlcv = ex.fetch_ohlcv(f"{symbol}/USDT", timeframe="1h", limit=min(n_bars, 1000))
        df = pd.DataFrame(ohlcv, columns=["timestamp", "open", "high", "low", "close", "volume"])
        df["timestamp"] = pd.to_datetime(df["timestamp"], unit="ms", utc=True)
        df["funding_rate"] = 0.0001
        return df
    except Exception as e:
        logger.warning(f"[data_source] ccxt 실패 {symbol}: {e}")
        return None


def load_series(
    symbol: str,
    *,
    n_bars: int = 1500,
    seed: int = 42,
    asset_class: str = "auto",
    allow_synthetic: bool = True,
) -> Optional[pd.DataFrame]:
    """실 데이터 우선, 실패 시(허용된 경우에만) 합성.

    asset_class:
      'kospi'  → FDR 만 시도
      'crypto' → ccxt 만 시도
      'auto'   → 종목코드가 6자리 숫자면 KOSPI, 아니면 crypto

    ★§178★ 반환 DataFrame 에 `df.attrs["data_source"] = "real" | "synthetic"` 을
    **반드시 찍는다.** 과거엔 실데이터 조회가 실패하면 아무 표시 없이
    `generate_synthetic_series`(기하 브라운 운동 난수)로 폴백했고, 호출부는
    그것이 삼성전자의 실제 과거인지 합성 난수인지 알 방법이 없었다. 그 시계열이
    전략 채점·모의투자 손익 산출에 그대로 쓰였다.

    `allow_synthetic=False` 면 실데이터가 없을 때 ``None`` 을 반환한다 —
    고객에게 성과로 보이는 경로(모의투자 등)는 반드시 이 모드를 써야 한다.
    """
    if asset_class == "auto":
        asset_class = "kospi" if symbol.isdigit() and len(symbol) == 6 else "crypto"

    real: Optional[pd.DataFrame] = None
    if asset_class == "kospi":
        real = _try_load_kospi(symbol, n_bars)
    elif asset_class == "crypto":
        real = _try_load_ccxt(symbol, n_bars)

    if real is not None and len(real) > 100:
        real.attrs["data_source"] = "real"
        return real

    if not allow_synthetic:
        logger.warning(
            "[autoresearch] %s 실데이터 조회 실패 — 합성 미허용이라 제외 (§178)", symbol
        )
        return None

    logger.info("[autoresearch] %s 실데이터 없음 → 합성 시계열 사용(연구 전용)", symbol)
    df = generate_synthetic_series(symbol, n_bars=n_bars, seed=seed)
    df.attrs["data_source"] = "synthetic"
    return df


def load_universe(
    symbols: list[str],
    *,
    n_bars: int = 1500,
    asset_class: str = "auto",
    allow_synthetic: bool = True,
) -> dict[str, pd.DataFrame]:
    """유니버스 로드. `allow_synthetic=False` 면 실데이터 있는 종목만 담긴다."""
    out: dict[str, pd.DataFrame] = {}
    for s in symbols:
        df = load_series(
            s,
            n_bars=n_bars,
            seed=hash(s) % 10_000,
            asset_class=asset_class,
            allow_synthetic=allow_synthetic,
        )
        if df is not None:
            out[s] = df
    return out


def default_universe(asset_class: str = "kospi", top_n: int = 5) -> list[str]:
    """기본 백테스트 유니버스 — KOSPI 또는 크립토."""
    if asset_class == "kospi":
        return KOSPI_UNIVERSE[:top_n]
    return CRYPTO_UNIVERSE[:top_n]
