"""해외주식(Alpaca) + 코인 현물(Spot CCXT) E2E 테스트 (v10.2 — 2026-05-13)

- UnifiedRegistry 가 us_stock / spot 라우팅
- AlpacaBroker mock 주문 — OrderResult ok
- SpotCCXTAdapter mock 주문 — order id 반환
- ScheduledStrategy engine asset_class 분기

이 테스트는 ccxt / httpx 미설치 환경에서도 통과해야 함 (mock 모드).
"""
from __future__ import annotations

import pytest

from app.adapters.unified_registry import UnifiedRegistry
from app.engine.scheduled_strategy_engine import _call, _get_current_price


# ── UnifiedRegistry 자산군 매핑 ────────────────────────────────────────────

def test_asset_class_us_stock():
    assert UnifiedRegistry.asset_class_for("alpaca") == "us_stock"
    assert UnifiedRegistry.asset_class_for("ibkr") == "us_stock"


def test_asset_class_spot():
    assert UnifiedRegistry.asset_class_for("binance_spot") == "spot"
    assert UnifiedRegistry.asset_class_for("coinbase") == "spot"
    assert UnifiedRegistry.asset_class_for("kraken") == "spot"


def test_asset_class_futures_unchanged():
    """기존 매핑 — 회귀 방지."""
    assert UnifiedRegistry.asset_class_for("binance") == "futures"
    assert UnifiedRegistry.asset_class_for("kiwoom") == "stock"
    assert UnifiedRegistry.asset_class_for("upbit") == "crypto"


def test_supported_brokers_includes_new():
    s = UnifiedRegistry.supported_brokers()
    assert "us_stock" in s
    assert "spot" in s
    assert "alpaca" in s["us_stock"]
    assert "binance_spot" in s["spot"]


# ── Alpaca 어댑터 ──────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_alpaca_mock_buy():
    """API 키 없으면 mock — 항상 success=True 반환."""
    broker = UnifiedRegistry.get_adapter(
        user_id=1, broker_type="alpaca", account_no="alpaca", is_mock=True,
        api_key="", api_secret="",
    )
    assert broker is not None
    res = await broker.buy("AAPL", 10, 150.0, "limit")
    assert res.success is True
    assert "AAPL" in res.message or "mock" in res.message.lower()


@pytest.mark.asyncio
async def test_alpaca_mock_sell():
    broker = UnifiedRegistry.get_adapter(
        user_id=1, broker_type="alpaca", account_no="alpaca", is_mock=True,
        api_key="", api_secret="",
    )
    res = await broker.sell("TSLA", 5, 0, "market")
    assert res.success is True


@pytest.mark.asyncio
async def test_alpaca_balance_mock_shape():
    broker = UnifiedRegistry.get_adapter(
        user_id=1, broker_type="alpaca", account_no="alpaca", is_mock=True,
        api_key="", api_secret="",
    )
    bal = await broker.get_balance()
    assert bal.total_asset > 0
    assert bal.available_cash > 0


# ── Spot CCXT 어댑터 ───────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_spot_binance_mock_create_order():
    broker = UnifiedRegistry.get_adapter(
        user_id=1, broker_type="binance_spot", account_no="", is_mock=True,
        api_key="", api_secret="",
    )
    assert broker is not None
    res = await broker.create_order("BTC/USDT", "buy", 0.01, 60000.0, "limit")
    assert res["id"]
    assert res["mock"] is True


@pytest.mark.asyncio
async def test_spot_get_ticker_mock():
    broker = UnifiedRegistry.get_adapter(
        user_id=1, broker_type="binance_spot", account_no="", is_mock=True,
        api_key="", api_secret="",
    )
    t = await broker.get_ticker("BTC/USDT")
    assert t["last"] > 0


# ── ScheduledStrategy 엔진 분기 ────────────────────────────────────────────

@pytest.mark.asyncio
async def test_engine_price_us_stock_routes_to_get_quote():
    class Fake:
        async def get_quote(self, sym):
            class Q:
                price = 200.5
            return Q()
    price = await _get_current_price(Fake(), "us_stock", "AAPL")
    assert price == 200.5


@pytest.mark.asyncio
async def test_engine_price_spot_routes_to_ticker():
    class Fake:
        async def fetch_ticker(self, sym):
            return {"last": 65000.0}
    price = await _get_current_price(Fake(), "spot", "BTC/USDT")
    assert price == 65000.0
