"""대신증권 어댑터 단위 테스트 — Mock HTTP 완전 격리"""
import pytest
from unittest.mock import AsyncMock, MagicMock
from app.adapters.daishin_broker import DaishinBroker, BASE_URL, MOCK_URL
from app.adapters.broker_base import OrderResult, AccountBalance, StockQuote


class TestDaishinInit:
    def test_default_mock(self):
        b = DaishinBroker()
        assert b.is_mock is True
        assert b.base == MOCK_URL

    def test_real_mode(self):
        b = DaishinBroker(is_mock=False)
        assert b.base == BASE_URL

    def test_initial_state(self):
        b = DaishinBroker()
        assert b.token == ""


class TestDaishinHeaders:
    def test_headers(self):
        b = DaishinBroker()
        b.token = "tok"
        h = b._headers()
        assert h["Authorization"] == "Bearer tok"
        assert "application/json" in h["Content-Type"]


class TestDaishinConnect:
    @pytest.mark.asyncio
    async def test_connect_success(self):
        b = DaishinBroker()
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"access_token": "ds-tok"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.connect("key", "secret", "12345678")
        assert result is True
        assert b.token == "ds-tok"

    @pytest.mark.asyncio
    async def test_connect_failure(self):
        b = DaishinBroker()
        mock_resp = MagicMock()
        mock_resp.status_code = 401
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.connect("key", "secret", "12345678")
        assert result is False

    @pytest.mark.asyncio
    async def test_disconnect(self):
        b = DaishinBroker()
        b.client = AsyncMock()
        b.client.aclose = AsyncMock()
        await b.disconnect()
        b.client.aclose.assert_called_once()


class TestDaishinBalance:
    @pytest.mark.asyncio
    async def test_balance(self):
        b = DaishinBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {
            "data": {"total_asset": 8000000, "available_cash": 4000000,
                     "stock_value": 4000000, "total_pnl": 100000, "pnl_rate": 2.5}
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        bal = await b.get_balance()
        assert bal.total_asset == 8000000
        assert bal.pnl_rate == 2.5


class TestDaishinHoldings:
    @pytest.mark.asyncio
    async def test_holdings(self):
        b = DaishinBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {
            "data": [
                {"stock_code": "005930", "stock_name": "삼성전자", "hold_qty": 10,
                 "avg_price": 70000, "current_price": 75000, "pnl_amount": 50000, "pnl_rate": 7.14}
            ]
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        h = await b.get_holdings()
        assert len(h) == 1
        assert h[0]["code"] == "005930"


class TestDaishinBuySell:
    @pytest.mark.asyncio
    async def test_buy_success(self):
        b = DaishinBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"result_code": "0", "order_no": "DS001"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.buy("005930", 10, 75000.0)
        assert result.success is True
        assert result.order_no == "DS001"

    @pytest.mark.asyncio
    async def test_buy_failure(self):
        b = DaishinBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"result_code": "1", "result_msg": "잔고 부족"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.buy("005930", 10, 75000.0)
        assert result.success is False

    @pytest.mark.asyncio
    async def test_sell_success(self):
        b = DaishinBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"result_code": "0", "order_no": "DS002"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.sell("005930", 5, 76000.0)
        assert result.success is True


class TestDaishinModifyCancel:
    @pytest.mark.asyncio
    async def test_modify_success(self):
        b = DaishinBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"result_code": "0"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.modify_order("DS001", 5, 76000.0)
        assert result.success is True

    @pytest.mark.asyncio
    async def test_cancel_success(self):
        b = DaishinBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"result_code": "0"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.cancel_order("DS001")
        assert result.success is True


class TestDaishinQuote:
    @pytest.mark.asyncio
    async def test_quote(self):
        b = DaishinBroker()
        b.token = "tok"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {
            "data": {"stock_name": "삼성전자", "current_price": 75000, "price_change": 1000,
                     "change_rate": 1.35, "volume": 5000000, "open_price": 74000,
                     "high_price": 76000, "low_price": 73500}
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        q = await b.get_quote("005930")
        assert q.price == 75000
        assert q.name == "삼성전자"

    @pytest.mark.asyncio
    async def test_orderbook(self):
        b = DaishinBroker()
        b.token = "tok"
        mock_resp = MagicMock()
        resp_data = {"data": {}}
        for i in range(1, 6):
            resp_data["data"][f"ask_price_{i}"] = 75000 + i * 100
            resp_data["data"][f"ask_qty_{i}"] = 1000 * i
            resp_data["data"][f"bid_price_{i}"] = 75000 - i * 100
            resp_data["data"][f"bid_qty_{i}"] = 1500 * i
        mock_resp.json.return_value = resp_data
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        ob = await b.get_orderbook("005930")
        assert len(ob["asks"]) == 5
        assert len(ob["bids"]) == 5
