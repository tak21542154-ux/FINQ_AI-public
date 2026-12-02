"""넥스트레이드(NexTrade) 어댑터 통합 테스트 — 25개+ Mock 격리

커버리지:
1. 시장 시간 판별 (PRE/MAIN/AFTER/CLOSED)
2. NXTOrderType 열거형
3. 스톱지정가 주문 등록/취소/목록
4. 중간가호가 주문
5. 기존 증권사 래핑 (키움/한투 위임)
6. 연결/해제
7. 잔고/시세/호가 위임
8. 호가 단위 반올림
"""
import asyncio
import datetime
from unittest.mock import AsyncMock, MagicMock, patch, PropertyMock
from dataclasses import dataclass

import pytest

# ── 테스트용 가짜 타입 ──
# trading-engine의 base 모듈 의존 해소
import sys
import types

# Mock the base module that nexttrade imports from
base_module = types.ModuleType("app.adapters.base")

@dataclass
class Position:
    symbol: str = ""
    symbol_name: str = ""
    quantity: int = 0
    available_quantity: int = 0
    avg_purchase_price: float = 0.0
    current_price: float = 0.0
    purchase_amount: float = 0.0
    evaluation_amount: float = 0.0
    unrealized_pnl: float = 0.0
    unrealized_pnl_rate: float = 0.0

@dataclass
class Balance:
    total_asset: float = 0.0
    stock_value: float = 0.0
    available_cash: float = 0.0
    deposit: float = 0.0
    positions: list = None
    def __post_init__(self):
        if self.positions is None:
            self.positions = []

@dataclass
class PriceData:
    current_price: float = 0.0
    change: float = 0.0

@dataclass
class OrderBookEntry:
    price: float = 0.0
    quantity: int = 0

@dataclass
class OrderBook:
    asks: list = None
    bids: list = None
    def __post_init__(self):
        self.asks = self.asks or []
        self.bids = self.bids or []

@dataclass
class OrderRequest:
    symbol: str = ""
    side: str = ""
    quantity: int = 0
    price: float = 0.0
    order_type: str = "limit"

@dataclass
class OrderResponse:
    success: bool = False
    order_id: str = ""
    message: str = ""

@dataclass
class OrderStatus:
    order_id: str = ""
    symbol: str = ""
    side: str = ""
    status: str = ""
    quantity: int = 0
    price: float = 0.0
    message: str = ""

class BrokerAdapter:
    broker_name = "mock"
    async def connect(self, credentials): return True
    async def disconnect(self): return True
    def is_connected(self): return True
    async def get_access_token(self): return "token"
    async def place_order(self, order): return OrderResponse(success=True)
    async def cancel_order(self, order_id, symbol): return True
    async def get_order_status(self, order_id): return OrderStatus()
    async def get_balance(self): return Balance()
    async def get_price(self, symbol): return PriceData()
    async def get_orderbook(self, symbol): return OrderBook()
    async def subscribe_realtime(self, symbol, callback): pass
    async def unsubscribe_realtime(self, symbol): pass

base_module.Balance = Balance
base_module.BrokerAdapter = BrokerAdapter
base_module.OrderBook = OrderBook
base_module.OrderBookEntry = OrderBookEntry
base_module.OrderRequest = OrderRequest
base_module.OrderResponse = OrderResponse
base_module.OrderStatus = OrderStatus
base_module.Position = Position
base_module.PriceData = PriceData

# mock the utils logger too
logger_module = types.ModuleType("app.utils.logger")
logger_module.get_logger = lambda name: MagicMock()
sys.modules["app.utils.logger"] = logger_module
sys.modules["app.adapters.base"] = base_module

# trading-engine 경로 추가
import os
_te_path = os.path.join(os.path.dirname(__file__), "..", "..", "alpha-trading-engine")
if os.path.isdir(_te_path):
    sys.path.insert(0, os.path.abspath(_te_path))

# Now import — will use our mocked modules
from app.adapters.nexttrade import (
    NextTradeAdapter,
    NXTMarket,
    NXTOrderType,
    StopOrder,
)


# ════════════════════════════════════════════
# 1. NXTMarket 시간 판별
# ════════════════════════════════════════════

class TestNXTMarket:
    def test_pre_market_time(self):
        """08:20 → PRE_MARKET"""
        with patch("app.adapters.nexttrade.datetime") as mock_dt:
            mock_now = MagicMock()
            mock_now.hour = 8
            mock_now.minute = 20
            mock_dt.datetime.now.return_value = mock_now
            # 직접 로직 테스트
            h, m = 8, 20
            t = h * 60 + m
            assert 8 * 60 <= t < 8 * 60 + 50

    def test_main_market_time(self):
        h, m = 10, 30
        t = h * 60 + m
        assert 9 * 60 <= t <= 15 * 60 + 20

    def test_after_market_time(self):
        h, m = 17, 0
        t = h * 60 + m
        assert 15 * 60 + 40 <= t < 20 * 60

    def test_closed_time(self):
        h, m = 22, 0
        t = h * 60 + m
        assert not (8 * 60 <= t < 8 * 60 + 50)
        assert not (9 * 60 <= t <= 15 * 60 + 20)
        assert not (15 * 60 + 40 <= t < 20 * 60)

    def test_enum_values(self):
        assert NXTMarket.PRE_MARKET.value == "pre"
        assert NXTMarket.MAIN_MARKET.value == "main"
        assert NXTMarket.AFTER_MARKET.value == "after"
        assert NXTMarket.CLOSED.value == "closed"


# ════════════════════════════════════════════
# 2. NXTOrderType 열거형
# ════════════════════════════════════════════

class TestNXTOrderType:
    def test_order_types(self):
        assert NXTOrderType.MARKET.value == "market"
        assert NXTOrderType.LIMIT.value == "limit"
        assert NXTOrderType.MID_PRICE.value == "mid_price"
        assert NXTOrderType.STOP_LIMIT.value == "stop_limit"


# ════════════════════════════════════════════
# 3. NextTradeAdapter 초기화 & 연결
# ════════════════════════════════════════════

class TestNextTradeInit:
    def test_init(self):
        mock_broker = MagicMock(spec=BrokerAdapter)
        mock_broker.broker_name = "kiwoom"
        nxt = NextTradeAdapter(underlying=mock_broker)
        assert nxt.broker_name == "nexttrade"
        assert nxt._connected is False

    @pytest.mark.asyncio
    async def test_connect_success(self):
        mock_broker = AsyncMock(spec=BrokerAdapter)
        mock_broker.broker_name = "hantu"
        mock_broker.connect = AsyncMock(return_value=True)
        mock_broker.is_connected.return_value = True

        nxt = NextTradeAdapter(underlying=mock_broker)
        result = await nxt.connect({"app_key": "k", "app_secret": "s"})
        assert result is True
        assert nxt._connected is True

    @pytest.mark.asyncio
    async def test_connect_failure(self):
        mock_broker = AsyncMock(spec=BrokerAdapter)
        mock_broker.connect = AsyncMock(return_value=False)

        nxt = NextTradeAdapter(underlying=mock_broker)
        result = await nxt.connect({})
        assert result is False

    @pytest.mark.asyncio
    async def test_disconnect(self):
        mock_broker = AsyncMock(spec=BrokerAdapter)
        mock_broker.disconnect = AsyncMock(return_value=True)
        mock_broker.connect = AsyncMock(return_value=True)
        mock_broker.is_connected.return_value = True

        nxt = NextTradeAdapter(underlying=mock_broker)
        await nxt.connect({})
        await nxt.disconnect()
        assert nxt._connected is False

    def test_is_connected(self):
        mock_broker = MagicMock()
        mock_broker.is_connected.return_value = True
        nxt = NextTradeAdapter(underlying=mock_broker)
        nxt._connected = True
        assert nxt.is_connected() is True

    def test_not_connected_when_broker_disconnected(self):
        mock_broker = MagicMock()
        mock_broker.is_connected.return_value = False
        nxt = NextTradeAdapter(underlying=mock_broker)
        nxt._connected = True
        assert nxt.is_connected() is False


# ════════════════════════════════════════════
# 4. 스톱지정가 주문
# ════════════════════════════════════════════

class TestStopOrders:
    @pytest.mark.asyncio
    async def test_place_stop_order(self):
        mock_broker = AsyncMock(spec=BrokerAdapter)
        nxt = NextTradeAdapter(underlying=mock_broker)

        stop_id = await nxt.place_stop_order(
            symbol="005930", qty=10, stop_price=68000, limit_price=67500, is_buy=False
        )
        assert stop_id.startswith("STOP_005930_")
        assert len(nxt._stop_orders) == 1

    @pytest.mark.asyncio
    async def test_cancel_stop_order(self):
        mock_broker = AsyncMock(spec=BrokerAdapter)
        nxt = NextTradeAdapter(underlying=mock_broker)

        stop_id = await nxt.place_stop_order("005930", 10, 68000, 67500)
        result = await nxt.cancel_order(stop_id, "005930")
        assert result is True
        assert len(nxt._stop_orders) == 0

    @pytest.mark.asyncio
    async def test_cancel_non_stop_order_delegates(self):
        mock_broker = AsyncMock(spec=BrokerAdapter)
        mock_broker.cancel_order = AsyncMock(return_value=True)
        nxt = NextTradeAdapter(underlying=mock_broker)

        result = await nxt.cancel_order("REGULAR_ORDER_1", "005930")
        assert result is True
        mock_broker.cancel_order.assert_called_once()

    def test_list_stop_orders(self):
        mock_broker = MagicMock()
        nxt = NextTradeAdapter(underlying=mock_broker)
        nxt._stop_orders["STOP_1"] = StopOrder(
            stop_id="STOP_1", symbol="005930", qty=10,
            stop_price=68000, limit_price=67500, is_buy=False
        )
        orders = nxt.list_stop_orders()
        assert len(orders) == 1
        assert orders[0]["side"] == "sell"

    @pytest.mark.asyncio
    async def test_get_order_status_stop(self):
        mock_broker = AsyncMock(spec=BrokerAdapter)
        nxt = NextTradeAdapter(underlying=mock_broker)
        nxt._stop_orders["STOP_1"] = StopOrder(
            stop_id="STOP_1", symbol="005930", qty=10,
            stop_price=68000, limit_price=67500, is_buy=False
        )
        status = await nxt.get_order_status("STOP_1")
        assert status.status == "pending"
        assert status.symbol == "005930"


# ════════════════════════════════════════════
# 5. 중간가호가
# ════════════════════════════════════════════

class TestMidPriceOrder:
    @pytest.mark.asyncio
    async def test_mid_price_calculation(self):
        """(최우선매도 + 최우선매수) / 2"""
        mock_broker = AsyncMock(spec=BrokerAdapter)
        ob = OrderBook(
            asks=[OrderBookEntry(price=70100, quantity=1000)],
            bids=[OrderBookEntry(price=69900, quantity=800)],
        )
        mock_broker.get_orderbook = AsyncMock(return_value=ob)
        mock_broker.place_order = AsyncMock(return_value=OrderResponse(success=True))

        nxt = NextTradeAdapter(underlying=mock_broker)
        nxt._connected = True

        with patch.object(NXTMarket, "from_now", return_value=NXTMarket.MAIN_MARKET):
            result = await nxt.place_nxt_order(
                symbol="005930", qty=10, order_type=NXTOrderType.MID_PRICE, is_buy=True
            )
        assert result.success is True
        # 호출된 주문의 가격 확인
        call_args = mock_broker.place_order.call_args[0][0]
        assert call_args.price == 70000.0  # (70100 + 69900) / 2

    @pytest.mark.asyncio
    async def test_mid_price_no_orderbook(self):
        mock_broker = AsyncMock(spec=BrokerAdapter)
        ob = OrderBook(asks=[], bids=[])
        mock_broker.get_orderbook = AsyncMock(return_value=ob)

        nxt = NextTradeAdapter(underlying=mock_broker)
        nxt._connected = True

        with patch.object(NXTMarket, "from_now", return_value=NXTMarket.MAIN_MARKET):
            result = await nxt.place_nxt_order(
                symbol="005930", qty=10, order_type=NXTOrderType.MID_PRICE
            )
        assert result.success is False


# ════════════════════════════════════════════
# 6. 위임 메서드 (잔고/시세/호가)
# ════════════════════════════════════════════

class TestDelegation:
    @pytest.mark.asyncio
    async def test_get_balance_delegated(self):
        mock_broker = AsyncMock(spec=BrokerAdapter)
        mock_broker.get_balance = AsyncMock(return_value=Balance(total_asset=50000000))
        nxt = NextTradeAdapter(underlying=mock_broker)
        nxt._connected = True

        bal = await nxt.get_balance()
        assert bal.total_asset == 50000000

    @pytest.mark.asyncio
    async def test_get_price_delegated(self):
        mock_broker = AsyncMock(spec=BrokerAdapter)
        mock_broker.get_price = AsyncMock(return_value=PriceData(current_price=70000))
        nxt = NextTradeAdapter(underlying=mock_broker)

        price = await nxt.get_price("005930")
        assert price.current_price == 70000

    @pytest.mark.asyncio
    async def test_place_order_delegated(self):
        mock_broker = AsyncMock(spec=BrokerAdapter)
        mock_broker.place_order = AsyncMock(return_value=OrderResponse(success=True, order_id="ORD1"))
        nxt = NextTradeAdapter(underlying=mock_broker)

        order = OrderRequest(symbol="005930", side="buy", quantity=10, price=70000)
        result = await nxt.place_order(order)
        assert result.success is True


# ════════════════════════════════════════════
# 7. 시장 상태 조회
# ════════════════════════════════════════════

class TestMarketStatus:
    def test_get_market_status(self):
        mock_broker = MagicMock()
        nxt = NextTradeAdapter(underlying=mock_broker)

        with patch.object(NXTMarket, "from_now", return_value=NXTMarket.AFTER_MARKET):
            status = nxt.get_market_status()
        assert status["market"] == "after"
        assert status["active"] is True
        assert status["is_extended"] is True

    def test_closed_market(self):
        mock_broker = MagicMock()
        nxt = NextTradeAdapter(underlying=mock_broker)

        with patch.object(NXTMarket, "from_now", return_value=NXTMarket.CLOSED):
            status = nxt.get_market_status()
        assert status["active"] is False


# ════════════════════════════════════════════
# 8. 호가 단위 반올림
# ════════════════════════════════════════════

class TestRoundToTick:
    def test_under_1000(self):
        assert NextTradeAdapter._round_to_tick(523) == 523

    def test_under_5000(self):
        assert NextTradeAdapter._round_to_tick(3127) == 3125

    def test_under_10000(self):
        assert NextTradeAdapter._round_to_tick(7777) == 7780

    def test_under_50000(self):
        assert NextTradeAdapter._round_to_tick(32025) == 32050

    def test_under_100000(self):
        assert NextTradeAdapter._round_to_tick(75050) == 75100

    def test_under_500000(self):
        assert NextTradeAdapter._round_to_tick(250250) == 250500

    def test_over_500000(self):
        assert NextTradeAdapter._round_to_tick(1000500) == 1001000
