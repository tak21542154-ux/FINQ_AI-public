"""시스템 트레이딩 전략 라이브러리 v18 회귀 테스트.

레지스트리 + 13 전략의 evaluate / backtest 가 합성 캔들 데이터에서 정상 동작하는지 검증.
v2 (2026-05-22): donchian_channel, rsi_divergence, stochastic_oscillator,
                 bollinger_squeeze, time_separated_dca, opening_range_breakout 6개 추가.
v3 (2026-10-06): macd_trend_volume 1개 추가 (MACD+정배열+거래량 복합조건).
"""
from __future__ import annotations

from typing import Any, Dict, List

import math

import pytest
import pandas as pd

from app.strategies.library import (
    Signal,
    BacktestResult,
    list_strategies,
    get_strategy,
    has_strategy,
)


# ── 합성 캔들 생성 헬퍼 ──────────────────────────────────────────────────────


def _synthetic_candles(n: int = 120, base: float = 70000, trend: float = 0.002, vol: float = 0.01) -> pd.DataFrame:
    """추세 + 변동성 결합 합성 일봉. 백테스트 시뮬레이션용."""
    import random
    random.seed(42)
    rows = []
    p = base
    for i in range(n):
        # 추세 + 노이즈
        change = trend + random.uniform(-vol, vol)
        new_p = p * (1 + change)
        high = new_p * (1 + abs(random.uniform(0, vol)))
        low = new_p * (1 - abs(random.uniform(0, vol)))
        open_p = p
        rows.append({
            "ts": f"2026-01-{(i % 28) + 1:02d}",
            "open": open_p, "high": high, "low": low, "close": new_p,
            "volume": 1_000_000 + random.randint(0, 5_000_000),
        })
        p = new_p
    return pd.DataFrame(rows)


# ── 레지스트리 ──────────────────────────────────────────────────────────────


def test_registry_has_thirteen_strategies():
    """13개 전략(v1 6개 + v2 6개 + v3 1개)이 모두 등록되어 있는지."""
    strategies = list_strategies()
    names = {s["name"] for s in strategies}
    expected = {
        # v1
        "volatility_breakout", "rsi_bollinger", "ma_crossover",
        "grid_trading", "dca", "pair_trading",
        # v2 (2026-05-22)
        "donchian_channel", "rsi_divergence", "stochastic_oscillator",
        "bollinger_squeeze", "time_separated_dca", "opening_range_breakout",
        # v3 (2026-10-06)
        "macd_trend_volume",
    }
    missing = expected - names
    assert not missing, f"누락 전략: {missing}"


def test_registry_metadata_fields():
    """각 전략의 메타데이터 필수 필드."""
    for s in list_strategies():
        assert s["name"], "name 필수"
        assert s["category"], "category 필수"
        assert "requires_user_consent" in s, "법적 가드 명시 필수"
        assert s["requires_user_consent"] is True, "한국 자본시장법 §6 — 모든 전략은 사용자 사전 동의 필요"


def test_has_strategy_lookup():
    assert has_strategy("volatility_breakout")
    assert not has_strategy("does_not_exist_strategy_xyz")


def test_get_strategy_raises_on_unknown():
    with pytest.raises(Exception):
        get_strategy("does_not_exist_strategy_xyz")


# ── 각 전략 evaluate() smoke test ───────────────────────────────────────────


@pytest.mark.parametrize("name", [
    # v1
    "volatility_breakout", "rsi_bollinger", "ma_crossover",
    "grid_trading", "dca", "pair_trading",
    # v2 (2026-05-22)
    "donchian_channel", "rsi_divergence", "stochastic_oscillator",
    "bollinger_squeeze", "time_separated_dca", "opening_range_breakout",
    # v3 (2026-10-06)
    "macd_trend_volume",
])
def test_strategy_evaluate_returns_signal(name):
    """각 전략의 evaluate() 가 Signal 객체 반환."""
    if name == "pair_trading":
        pytest.skip("pair_trading 은 두 종목 캔들 필요 — 별도 테스트")
    mod = get_strategy(name)
    df = _synthetic_candles(n=120)
    signal = mod.evaluate("TEST", df, {})
    assert isinstance(signal, Signal)
    assert signal.action in ("buy", "sell", "hold")
    assert isinstance(signal.confidence, (int, float))
    assert 0.0 <= signal.confidence <= 1.0


# ── 각 전략 backtest() smoke test ───────────────────────────────────────────


@pytest.mark.parametrize("name", [
    # v1
    "volatility_breakout", "rsi_bollinger", "ma_crossover",
    "dca",
    # v2 (2026-05-22)
    "donchian_channel", "rsi_divergence", "stochastic_oscillator",
    "bollinger_squeeze", "time_separated_dca", "opening_range_breakout",
    # v3 (2026-10-06)
    "macd_trend_volume",
])
def test_strategy_backtest_returns_result(name):
    """각 전략의 backtest() 가 BacktestResult 반환 + 정합성 체크."""
    mod = get_strategy(name)
    df = _synthetic_candles(n=120)
    result = mod.backtest(df, {})
    assert isinstance(result, BacktestResult)
    assert result.trade_count >= 0
    assert isinstance(result.total_return_pct, (int, float))
    assert not math.isnan(result.total_return_pct), "수익률 NaN 불가"
    # 거래가 있으면 trades 리스트 비어있지 않음
    if result.trade_count > 0:
        assert len(result.trades) > 0


# ── 진단성: confidence 가 0 ~ 1 범위 ─────────────────────────────────────────


def test_signal_confidence_in_range():
    """모든 전략의 신호 confidence 는 [0, 1] 범위."""
    df = _synthetic_candles(n=120)
    names = [
        "volatility_breakout", "rsi_bollinger", "ma_crossover", "grid_trading", "dca",
        "donchian_channel", "rsi_divergence", "stochastic_oscillator",
        "bollinger_squeeze", "time_separated_dca", "opening_range_breakout",
        "macd_trend_volume",
    ]
    for name in names:
        mod = get_strategy(name)
        signal = mod.evaluate("TEST", df, {})
        assert 0.0 <= signal.confidence <= 1.0, f"{name}: confidence={signal.confidence}"


# ── 법적 가드 ───────────────────────────────────────────────────────────────


def test_all_strategies_require_user_consent():
    """모든 전략이 requires_user_consent=True — 한국 자본시장법 §6 가드."""
    for s in list_strategies():
        assert s["requires_user_consent"] is True, (
            f"{s['name']}: 사용자 사전 동의 가드 missing — "
            "봇 자동 매매 금지 (자본시장법 §6 일임매매)"
        )
