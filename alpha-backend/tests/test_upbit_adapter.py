"""UpbitAdapter 단위 테스트 — 25개"""
import asyncio
import pytest
import uuid

import httpx
from unittest.mock import AsyncMock, MagicMock, patch

from app.adapters.upbit_adapter import UpbitAdapter
from app.adapters.crypto_base import (
    CryptoBalance,
    CryptoTicker,
    CryptoOrderbook,
    CryptoOrderResult,
    CryptoOpenOrder,
)
from app.services.order_error_text import ORDER_ERROR_TAIL


# ── fixtures ──────────────────────────────────────────────────────────

@pytest.fixture
def adapter():
    a = UpbitAdapter()
    a._access_key = "test_access"
    a._secret_key = "test_secret"
    return a


@pytest.fixture
def connected_adapter(adapter):
    mock_client = AsyncMock()
    adapter._client = mock_client
    return adapter, mock_client


# ── _make_jwt ─────────────────────────────────────────────────────────

class TestMakeJwt:
    def test_returns_string(self, adapter):
        token = adapter._make_jwt()
        assert isinstance(token, str)
        assert len(token) > 0

    def test_with_query_params(self, adapter):
        token = adapter._make_jwt({"market": "KRW-BTC"})
        assert isinstance(token, str)
        assert len(token) > 0

    def test_tokens_are_unique(self, adapter):
        t1 = adapter._make_jwt()
        t2 = adapter._make_jwt()
        # nonce(uuid4)가 다르므로 토큰이 달라야 함
        assert t1 != t2


# ── _auth_headers ─────────────────────────────────────────────────────

class TestAuthHeaders:
    def test_has_authorization_key(self, adapter):
        headers = adapter._auth_headers()
        assert "Authorization" in headers

    def test_starts_with_bearer(self, adapter):
        headers = adapter._auth_headers()
        assert headers["Authorization"].startswith("Bearer ")

    def test_with_params_still_bearer(self, adapter):
        headers = adapter._auth_headers({"markets": "KRW-BTC"})
        assert headers["Authorization"].startswith("Bearer ")


# ── get_ticker ────────────────────────────────────────────────────────

class TestGetTicker:
    @pytest.mark.asyncio
    async def test_returns_crypto_ticker(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = [{
            "market": "KRW-BTC",
            "trade_price": 135000000.0,
            "opening_price": 133000000.0,
            "high_price": 136000000.0,
            "low_price": 132000000.0,
            "prev_closing_price": 133500000.0,
            "signed_change_rate": 0.011,
            "acc_trade_volume_24h": 2500.0,
            "acc_trade_price_24h": 337500000000.0,
            "timestamp": 1700000000000,
        }]
        mock_client.get = AsyncMock(return_value=mock_resp)

        ticker = await adapter.get_ticker("KRW-BTC")
        assert isinstance(ticker, CryptoTicker)
        assert ticker.market == "KRW-BTC"
        assert ticker.trade_price == 135000000.0

    @pytest.mark.asyncio
    async def test_change_rate_parsed(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = [{
            "market": "KRW-ETH",
            "trade_price": 5000000.0,
            "opening_price": 4900000.0,
            "high_price": 5100000.0,
            "low_price": 4800000.0,
            "prev_closing_price": 4950000.0,
            "signed_change_rate": -0.025,
            "acc_trade_volume_24h": 100.0,
            "acc_trade_price_24h": 500000000.0,
            "timestamp": 1700000000001,
        }]
        mock_client.get = AsyncMock(return_value=mock_resp)

        ticker = await adapter.get_ticker("KRW-ETH")
        assert ticker.change_rate == pytest.approx(-0.025)


# ── get_orderbook ─────────────────────────────────────────────────────

class TestGetOrderbook:
    @pytest.mark.asyncio
    async def test_returns_orderbook(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = [{
            "market": "KRW-BTC",
            "timestamp": 1700000000000,
            "total_ask_size": 10.5,
            "total_bid_size": 8.3,
            "orderbook_units": [
                {"ask_price": 135100000.0, "bid_price": 135000000.0,
                 "ask_size": 0.5, "bid_size": 0.8},
                {"ask_price": 135200000.0, "bid_price": 134900000.0,
                 "ask_size": 1.0, "bid_size": 1.2},
            ],
        }]
        mock_client.get = AsyncMock(return_value=mock_resp)

        ob = await adapter.get_orderbook("KRW-BTC")
        assert isinstance(ob, CryptoOrderbook)
        assert ob.market == "KRW-BTC"
        assert len(ob.orderbook_units) == 2
        assert ob.total_ask_size == pytest.approx(10.5)

    @pytest.mark.asyncio
    async def test_empty_units(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = [{
            "market": "KRW-XRP",
            "timestamp": 1700000000000,
            "total_ask_size": 0.0,
            "total_bid_size": 0.0,
            "orderbook_units": [],
        }]
        mock_client.get = AsyncMock(return_value=mock_resp)

        ob = await adapter.get_orderbook("KRW-XRP")
        assert ob.orderbook_units == []


# ── get_balance ───────────────────────────────────────────────────────

class TestGetBalance:
    @pytest.mark.asyncio
    async def test_returns_list(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = [
            {"currency": "KRW", "balance": "1000000", "locked": "0", "avg_buy_price": "0"},
            {"currency": "BTC", "balance": "0.5", "locked": "0.1", "avg_buy_price": "130000000"},
        ]
        mock_client.get = AsyncMock(return_value=mock_resp)

        balances = await adapter.get_balance()
        assert len(balances) == 2
        assert balances[0].currency == "KRW"
        assert balances[1].balance == pytest.approx(0.5)

    @pytest.mark.asyncio
    async def test_filter_by_currency(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = [
            {"currency": "KRW", "balance": "1000000", "locked": "0", "avg_buy_price": "0"},
            {"currency": "BTC", "balance": "0.5", "locked": "0", "avg_buy_price": "130000000"},
        ]
        mock_client.get = AsyncMock(return_value=mock_resp)

        balances = await adapter.get_balance(currency="BTC")
        assert len(balances) == 1
        assert balances[0].currency == "BTC"


# ── get_trading_fee ───────────────────────────────────────────────────

class TestGetTradingFee:
    @pytest.mark.asyncio
    async def test_parses_bid_ask_fee(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "bid_fee": "0.0005", "ask_fee": "0.0005",
            "market": {"id": "KRW-BTC"},
        }
        mock_client.get = AsyncMock(return_value=mock_resp)

        fee = await adapter.get_trading_fee("KRW-BTC")
        assert fee["bid_fee"] == pytest.approx(0.0005)
        assert fee["ask_fee"] == pytest.approx(0.0005)

    @pytest.mark.asyncio
    async def test_missing_key_is_none(self, connected_adapter):
        """모르는 칸을 아는 척하지 않는다 — 없으면 `None`."""
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"market": {"id": "KRW-BTC"}}
        mock_client.get = AsyncMock(return_value=mock_resp)

        fee = await adapter.get_trading_fee("KRW-BTC")
        assert fee["bid_fee"] is None
        assert fee["ask_fee"] is None

    @pytest.mark.asyncio
    async def test_out_of_range_value_is_none(self, connected_adapter):
        """비율이 아닌 값(음수·1 이상)은 우리가 읽은 칸이 아니라는 뜻이다."""
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"bid_fee": "1.5", "ask_fee": "-0.1"}
        mock_client.get = AsyncMock(return_value=mock_resp)

        fee = await adapter.get_trading_fee("KRW-BTC")
        assert fee["bid_fee"] is None
        assert fee["ask_fee"] is None

    @pytest.mark.asyncio
    async def test_sends_auth_header(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"bid_fee": "0.0005", "ask_fee": "0.0005"}
        mock_client.get = AsyncMock(return_value=mock_resp)

        await adapter.get_trading_fee("KRW-BTC")
        call_kwargs = mock_client.get.call_args
        assert "Authorization" in call_kwargs.kwargs["headers"]
        assert call_kwargs.kwargs["headers"]["Authorization"].startswith("Bearer ")


# ── buy_market ────────────────────────────────────────────────────────

class TestBuyMarket:
    @pytest.mark.asyncio
    async def test_success(self, connected_adapter):
        adapter, mock_client = connected_adapter
        order_uuid = str(uuid.uuid4())
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "uuid": order_uuid,
            "market": "KRW-BTC",
            "side": "bid",
            "ord_type": "price",
            "price": "100000",
            "volume": None,
            "state": "wait",
        }
        mock_client.post = AsyncMock(return_value=mock_resp)

        result = await adapter.buy_market("KRW-BTC", 100000.0)
        assert result.success is True
        assert result.order_id == order_uuid
        assert result.side == "bid"

    @pytest.mark.asyncio
    async def test_failure_returns_false(self, connected_adapter):
        """★계약을 뒤집었다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴²ⓐ″)★

        종전 이 테스트는 `"API Error" in result.message` 를 못박아, **예외 원문이
        고객 화면에 그대로 나가는 것**을 계약으로 삼고 있었다. 이 `message` 는
        라우트에서 HTTP 200 + `ok:false` 로 나가 화면에 그대로 실린다.
        """
        adapter, mock_client = connected_adapter
        mock_client.post = AsyncMock(side_effect=Exception("API Error"))

        result = await adapter.buy_market("KRW-BTC", 100000.0)
        assert result.success is False
        # 원문은 로그의 것이지 화면의 것이 아니다.
        assert "API Error" not in result.message
        # 가를 근거가 없는 갈래 — 「나갔는지 모른다」를 반드시 말한다.
        assert ORDER_ERROR_TAIL in result.message
        assert "오류 종류: Exception" in result.message

    @pytest.mark.asyncio
    async def test_timeout_is_not_called_a_failure(self, connected_adapter):
        """타임아웃은 «보낸 뒤 답만 못 받은» 회다 — 업비트에 이미 접수됐을 수 있다."""
        adapter, mock_client = connected_adapter
        mock_client.post = AsyncMock(side_effect=asyncio.TimeoutError())

        result = await adapter.buy_market("KRW-BTC", 100000.0)
        assert result.success is False          # 반환 계약은 그대로다
        assert ORDER_ERROR_TAIL in result.message
        assert "제한 시간 안에 답하지 않았습니다" in result.message

    @pytest.mark.asyncio
    async def test_http_4xx_does_not_invent_uncertainty(self, connected_adapter):
        """거래소가 «답했고 그 답이 거절» 인 회에는 확인을 권하지 않는다(§178)."""
        adapter, mock_client = connected_adapter
        req = httpx.Request("POST", "https://api.upbit.com/v1/orders")
        exc = httpx.HTTPStatusError(
            "Client error '400 Bad Request' for url 'https://api.upbit.com/v1/orders'",
            request=req, response=httpx.Response(400, request=req),
        )
        mock_client.post = AsyncMock(side_effect=exc)

        result = await adapter.buy_market("KRW-BTC", 100000.0)
        assert result.success is False
        assert "HTTP 400" in result.message
        assert ORDER_ERROR_TAIL not in result.message
        # 요청 URL 이 화면에 나가지 않는다.
        assert "api.upbit.com" not in result.message


# ── sell_market ───────────────────────────────────────────────────────

class TestSellMarket:
    @pytest.mark.asyncio
    async def test_success(self, connected_adapter):
        adapter, mock_client = connected_adapter
        order_uuid = str(uuid.uuid4())
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "uuid": order_uuid,
            "market": "KRW-ETH",
            "side": "ask",
            "ord_type": "market",
            "price": None,
            "volume": "1.0",
            "state": "wait",
        }
        mock_client.post = AsyncMock(return_value=mock_resp)

        result = await adapter.sell_market("KRW-ETH", 1.0)
        assert result.success is True
        assert result.side == "ask"


# ── cancel_order ──────────────────────────────────────────────────────

class TestCancelOrder:
    @pytest.mark.asyncio
    async def test_success(self, connected_adapter):
        adapter, mock_client = connected_adapter
        order_uuid = str(uuid.uuid4())
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "uuid": order_uuid,
            "state": "cancel",
        }
        mock_client.delete = AsyncMock(return_value=mock_resp)

        result = await adapter.cancel_order(order_uuid)
        assert result.success is True
        assert result.order_id == order_uuid
        assert result.state == "cancel"

    @pytest.mark.asyncio
    async def test_cancel_failure(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_client.delete = AsyncMock(side_effect=Exception("Not found"))

        result = await adapter.cancel_order("invalid-uuid")
        assert result.success is False


# ── get_open_orders ───────────────────────────────────────────────────

class TestGetOpenOrders:
    @pytest.mark.asyncio
    async def test_returns_list(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = [
            {
                "uuid": "order-001",
                "market": "KRW-BTC",
                "side": "bid",
                "ord_type": "limit",
                "price": "130000000",
                "volume": "0.01",
                "remaining_volume": "0.01",
                "created_at": "2026-03-28T00:00:00+09:00",
                "state": "wait",
            },
        ]
        mock_client.get = AsyncMock(return_value=mock_resp)

        orders = await adapter.get_open_orders()
        assert len(orders) == 1
        assert orders[0].order_id == "order-001"
        assert orders[0].side == "bid"

    @pytest.mark.asyncio
    async def test_filter_by_market(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = []
        mock_client.get = AsyncMock(return_value=mock_resp)

        orders = await adapter.get_open_orders(market="KRW-XRP")
        assert orders == []
        # market 파라미터가 포함되어 요청됐는지 확인
        call_kwargs = mock_client.get.call_args
        assert "KRW-XRP" in str(call_kwargs)


# ── disconnect ────────────────────────────────────────────────────────

class TestDisconnect:
    @pytest.mark.asyncio
    async def test_disconnect_closes_client(self, connected_adapter):
        adapter, mock_client = connected_adapter
        await adapter.disconnect()
        mock_client.aclose.assert_called_once()

    @pytest.mark.asyncio
    async def test_disconnect_cancels_ws_task(self, connected_adapter):
        adapter, _ = connected_adapter
        mock_task = MagicMock()
        mock_task.done.return_value = False
        adapter._ws_task = mock_task

        await adapter.disconnect()
        mock_task.cancel.assert_called_once()
