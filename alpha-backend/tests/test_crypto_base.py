"""
test_crypto_base.py — CryptoExchangeAdapter 인터페이스 계약 단위 테스트

테스트 클래스:
  TestCryptoBalance      (5) — 기본값/필드/타입
  TestCryptoTicker       (6) — 기본값/필드/변화율/타입
  TestOrderbookUnit      (4) — 기본값/필드
  TestCryptoOrderbook    (5) — 기본값/units목록/총잔량
  TestCryptoOrderResult  (7) — 기본값/성공실패/side/ord_type/state
  TestCryptoOpenOrder    (6) — 기본값/필드
  TestCryptoAdapterABC   (7) — 추상메서드 강제/구체구현/메서드목록/시그니처
"""

import asyncio
import pytest
from abc import ABC
from typing import List, Optional, Callable
from unittest.mock import AsyncMock, MagicMock

from app.adapters.crypto_base import (
    CryptoBalance,
    CryptoTicker,
    OrderbookUnit,
    CryptoOrderbook,
    CryptoOrderResult,
    CryptoOpenOrder,
    CryptoExchangeAdapter,
)


# ══════════════════════════════════════════════════════════════════════════════
# TestCryptoBalance — 5개
# ══════════════════════════════════════════════════════════════════════════════

class TestCryptoBalance:
    def test_default_values(self):
        b = CryptoBalance()
        assert b.currency == ""
        assert b.balance == 0.0
        assert b.locked == 0.0
        assert b.avg_buy_price == 0.0

    def test_set_fields(self):
        b = CryptoBalance(currency="BTC", balance=1.5, locked=0.2, avg_buy_price=65_000_000.0)
        assert b.currency == "BTC"
        assert b.balance == 1.5
        assert b.locked == 0.2
        assert b.avg_buy_price == 65_000_000.0

    def test_available_balance(self):
        b = CryptoBalance(balance=2.0, locked=0.5)
        assert b.balance - b.locked == pytest.approx(1.5)

    def test_type_is_float(self):
        b = CryptoBalance(balance=1, locked=0, avg_buy_price=1000)
        assert isinstance(b.balance, (int, float))

    def test_multiple_instances_independent(self):
        b1 = CryptoBalance(currency="BTC", balance=1.0)
        b2 = CryptoBalance(currency="ETH", balance=2.0)
        assert b1.currency != b2.currency
        assert b1.balance != b2.balance


# ══════════════════════════════════════════════════════════════════════════════
# TestCryptoTicker — 6개
# ══════════════════════════════════════════════════════════════════════════════

class TestCryptoTicker:
    def test_default_values(self):
        t = CryptoTicker()
        assert t.market == ""
        assert t.trade_price == 0.0
        assert t.change_rate == 0.0
        assert t.timestamp == 0

    def test_set_all_fields(self):
        t = CryptoTicker(
            market="KRW-BTC",
            trade_price=90_000_000.0,
            opening_price=88_000_000.0,
            high_price=91_000_000.0,
            low_price=87_000_000.0,
            prev_closing_price=88_000_000.0,
            change_rate=2.27,
            acc_trade_volume_24h=1234.5,
            acc_trade_price_24h=111_111_111_111.0,
            timestamp=1711000000000,
        )
        assert t.market == "KRW-BTC"
        assert t.trade_price == 90_000_000.0
        assert t.change_rate == pytest.approx(2.27)

    def test_negative_change_rate(self):
        t = CryptoTicker(change_rate=-1.5)
        assert t.change_rate < 0

    def test_market_field_format(self):
        for market in ["KRW-BTC", "KRW-ETH", "KRW-XRP", "KRW-SOL"]:
            t = CryptoTicker(market=market)
            prefix, coin = market.split("-")
            assert prefix == "KRW"
            assert len(coin) >= 3

    def test_acc_volume_and_price(self):
        t = CryptoTicker(acc_trade_volume_24h=5000.0, acc_trade_price_24h=450_000_000_000.0)
        assert t.acc_trade_volume_24h > 0
        assert t.acc_trade_price_24h > 0

    def test_timestamp_is_int(self):
        t = CryptoTicker(timestamp=1711000000000)
        assert isinstance(t.timestamp, int)
        assert t.timestamp > 0


# ══════════════════════════════════════════════════════════════════════════════
# TestOrderbookUnit — 4개
# ══════════════════════════════════════════════════════════════════════════════

class TestOrderbookUnit:
    def test_default_values(self):
        u = OrderbookUnit()
        assert u.ask_price == 0.0
        assert u.bid_price == 0.0
        assert u.ask_size == 0.0
        assert u.bid_size == 0.0

    def test_spread_calculation(self):
        u = OrderbookUnit(ask_price=90_100_000.0, bid_price=90_000_000.0)
        spread = u.ask_price - u.bid_price
        assert spread == pytest.approx(100_000.0)

    def test_set_size(self):
        u = OrderbookUnit(ask_size=0.5, bid_size=1.2)
        assert u.ask_size == pytest.approx(0.5)
        assert u.bid_size == pytest.approx(1.2)

    def test_ask_above_bid(self):
        u = OrderbookUnit(ask_price=100.0, bid_price=99.0)
        assert u.ask_price > u.bid_price


# ══════════════════════════════════════════════════════════════════════════════
# TestCryptoOrderbook — 5개
# ══════════════════════════════════════════════════════════════════════════════

class TestCryptoOrderbook:
    def test_default_values(self):
        ob = CryptoOrderbook()
        assert ob.market == ""
        assert ob.timestamp == 0
        assert ob.total_ask_size == 0.0
        assert ob.total_bid_size == 0.0
        assert ob.orderbook_units == []

    def test_with_units(self):
        units = [
            OrderbookUnit(ask_price=90_000_000.0, bid_price=89_900_000.0, ask_size=0.3, bid_size=0.5),
            OrderbookUnit(ask_price=90_100_000.0, bid_price=89_800_000.0, ask_size=0.2, bid_size=0.4),
        ]
        ob = CryptoOrderbook(market="KRW-BTC", orderbook_units=units)
        assert len(ob.orderbook_units) == 2
        assert ob.orderbook_units[0].ask_price == 90_000_000.0

    def test_total_ask_size(self):
        ob = CryptoOrderbook(total_ask_size=10.5, total_bid_size=8.3)
        assert ob.total_ask_size == pytest.approx(10.5)
        assert ob.total_bid_size == pytest.approx(8.3)

    def test_orderbook_units_type(self):
        ob = CryptoOrderbook()
        assert isinstance(ob.orderbook_units, list)

    def test_units_are_orderbook_unit_instances(self):
        unit = OrderbookUnit(ask_price=100.0, bid_price=99.0)
        ob = CryptoOrderbook(orderbook_units=[unit])
        assert isinstance(ob.orderbook_units[0], OrderbookUnit)


# ══════════════════════════════════════════════════════════════════════════════
# TestCryptoOrderResult — 7개
# ══════════════════════════════════════════════════════════════════════════════

class TestCryptoOrderResult:
    def test_default_values(self):
        r = CryptoOrderResult()
        assert r.success is False
        assert r.order_id == ""
        assert r.market == ""
        assert r.side == ""
        assert r.ord_type == ""
        assert r.price == 0.0
        assert r.volume == 0.0
        assert r.state == ""
        assert r.message == ""

    def test_successful_buy(self):
        r = CryptoOrderResult(
            success=True, order_id="abc123", market="KRW-BTC",
            side="bid", ord_type="market", price=0.0, volume=0.001,
            state="done", message=""
        )
        assert r.success is True
        assert r.side == "bid"
        assert r.state == "done"

    def test_failed_order(self):
        r = CryptoOrderResult(success=False, message="잔액 부족")
        assert r.success is False
        assert "부족" in r.message

    def test_side_values(self):
        buy = CryptoOrderResult(side="bid")
        sell = CryptoOrderResult(side="ask")
        assert buy.side == "bid"
        assert sell.side == "ask"

    def test_ord_type_values(self):
        market = CryptoOrderResult(ord_type="market")
        limit = CryptoOrderResult(ord_type="limit")
        assert market.ord_type == "market"
        assert limit.ord_type == "limit"

    def test_state_values(self):
        for state in ["wait", "done", "cancel"]:
            r = CryptoOrderResult(state=state)
            assert r.state == state

    def test_price_volume_set(self):
        r = CryptoOrderResult(price=90_000_000.0, volume=0.01)
        assert r.price == pytest.approx(90_000_000.0)
        assert r.volume == pytest.approx(0.01)


# ══════════════════════════════════════════════════════════════════════════════
# TestCryptoOpenOrder — 6개
# ══════════════════════════════════════════════════════════════════════════════

class TestCryptoOpenOrder:
    def test_default_values(self):
        o = CryptoOpenOrder()
        assert o.order_id == ""
        assert o.market == ""
        assert o.side == ""
        assert o.ord_type == ""
        assert o.price == 0.0
        assert o.volume == 0.0
        assert o.remaining_volume == 0.0
        assert o.created_at == ""
        assert o.state == ""

    def test_set_all_fields(self):
        o = CryptoOpenOrder(
            order_id="order-001",
            market="KRW-ETH",
            side="bid",
            ord_type="limit",
            price=5_000_000.0,
            volume=0.5,
            remaining_volume=0.3,
            created_at="2026-03-29T05:00:00+09:00",
            state="wait",
        )
        assert o.order_id == "order-001"
        assert o.remaining_volume == pytest.approx(0.3)

    def test_filled_amount(self):
        o = CryptoOpenOrder(volume=1.0, remaining_volume=0.4)
        filled = o.volume - o.remaining_volume
        assert filled == pytest.approx(0.6)

    def test_state_wait(self):
        o = CryptoOpenOrder(state="wait")
        assert o.state == "wait"

    def test_created_at_string(self):
        o = CryptoOpenOrder(created_at="2026-03-29T05:00:00+09:00")
        assert "2026" in o.created_at

    def test_multiple_orders_independent(self):
        o1 = CryptoOpenOrder(order_id="1", market="KRW-BTC")
        o2 = CryptoOpenOrder(order_id="2", market="KRW-ETH")
        assert o1.order_id != o2.order_id
        assert o1.market != o2.market


# ══════════════════════════════════════════════════════════════════════════════
# TestCryptoAdapterABC — 7개
# ══════════════════════════════════════════════════════════════════════════════

class ConcreteCryptoAdapter(CryptoExchangeAdapter):
    """테스트용 최소 구현체"""

    async def connect(self, access_key: str, secret_key: str) -> bool:
        return True

    async def disconnect(self) -> None:
        pass

    async def get_ticker(self, market: str) -> CryptoTicker:
        return CryptoTicker(market=market, trade_price=1000.0)

    async def get_orderbook(self, market: str) -> CryptoOrderbook:
        return CryptoOrderbook(market=market)

    async def get_balance(self, currency: Optional[str] = None) -> List[CryptoBalance]:
        return [CryptoBalance(currency="KRW", balance=1_000_000.0)]

    async def buy_market(self, market: str, amount_krw: float) -> CryptoOrderResult:
        return CryptoOrderResult(success=True, side="bid", ord_type="market")

    async def buy_limit(self, market: str, price: float, volume: float) -> CryptoOrderResult:
        return CryptoOrderResult(success=True, side="bid", ord_type="limit", price=price, volume=volume)

    async def sell_market(self, market: str, volume: float) -> CryptoOrderResult:
        return CryptoOrderResult(success=True, side="ask", ord_type="market", volume=volume)

    async def sell_limit(self, market: str, price: float, volume: float) -> CryptoOrderResult:
        return CryptoOrderResult(success=True, side="ask", ord_type="limit", price=price, volume=volume)

    async def cancel_order(self, order_id: str) -> CryptoOrderResult:
        return CryptoOrderResult(success=True, order_id=order_id, state="cancel")

    async def get_open_orders(self, market: Optional[str] = None) -> List[CryptoOpenOrder]:
        return []

    async def subscribe_ticker(
        self,
        markets: List[str],
        callback: Callable[[CryptoTicker], None],
    ) -> None:
        pass


class TestCryptoAdapterABC:
    def test_cannot_instantiate_abstract_class(self):
        with pytest.raises(TypeError):
            CryptoExchangeAdapter()

    def test_concrete_adapter_instantiates(self):
        adapter = ConcreteCryptoAdapter()
        assert adapter is not None

    def test_abstract_methods_list(self):
        abstract_methods = {
            "connect", "disconnect",
            "get_ticker", "get_orderbook", "get_balance",
            "buy_market", "buy_limit",
            "sell_market", "sell_limit",
            "cancel_order", "get_open_orders",
            "subscribe_ticker",
        }
        assert CryptoExchangeAdapter.__abstractmethods__ == abstract_methods

    def test_connect_returns_bool(self):
        adapter = ConcreteCryptoAdapter()
        result = asyncio.run(adapter.connect("key", "secret"))
        assert result is True

    def test_get_ticker_returns_crypto_ticker(self):
        adapter = ConcreteCryptoAdapter()
        ticker = asyncio.run(adapter.get_ticker("KRW-BTC"))
        assert isinstance(ticker, CryptoTicker)
        assert ticker.market == "KRW-BTC"

    def test_buy_market_returns_order_result(self):
        adapter = ConcreteCryptoAdapter()
        result = asyncio.run(adapter.buy_market("KRW-ETH", 100_000.0))
        assert isinstance(result, CryptoOrderResult)
        assert result.success is True
        assert result.side == "bid"

    def test_get_open_orders_returns_list(self):
        adapter = ConcreteCryptoAdapter()
        orders = asyncio.run(adapter.get_open_orders())
        assert isinstance(orders, list)
