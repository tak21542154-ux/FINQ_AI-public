"""삼성증권 어댑터 단위 테스트 — Mock HTTP 완전 격리"""
import pytest
from unittest.mock import AsyncMock, MagicMock
from app.adapters.samsung_broker import SamsungBroker, BASE_URL, MOCK_URL
from app.adapters.broker_base import OrderResult, AccountBalance, StockQuote


class TestSamsungInit:
    def test_default_mock(self):
        b = SamsungBroker()
        assert b.is_mock is True
        assert b.base == MOCK_URL

    def test_real_mode(self):
        b = SamsungBroker(is_mock=False)
        assert b.base == BASE_URL


class TestSamsungHeaders:
    def test_headers(self):
        b = SamsungBroker()
        b.token = "tok"
        b.app_key = "key"
        b.app_secret = "secret"
        h = b._headers()
        assert h["Authorization"] == "Bearer tok"
        assert h["appkey"] == "key"
        assert h["cont_yn"] == "N"


class TestSamsungConnect:
    @pytest.mark.asyncio
    async def test_connect_success(self):
        b = SamsungBroker()
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"access_token": "ss-tok"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.connect("key", "secret", "12345678")
        assert result is True
        assert b.token == "ss-tok"

    @pytest.mark.asyncio
    async def test_connect_failure(self):
        b = SamsungBroker()
        mock_resp = MagicMock()
        mock_resp.status_code = 401
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.connect("key", "secret", "12345678")
        assert result is False


class TestSamsungBalance:
    @pytest.mark.asyncio
    async def test_balance(self):
        b = SamsungBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {
            "output": {"tot_evlt_amt": 10000000, "ord_able_amt": 5000000,
                       "stk_evlt_amt": 5000000, "evlt_pfls_amt": 200000, "evlt_pfls_rt": 4.0}
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        bal = await b.get_balance()
        assert bal.total_asset == 10000000
        assert bal.pnl_rate == 4.0


class TestSamsungHoldings:
    @pytest.mark.asyncio
    async def test_holdings(self):
        b = SamsungBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {
            "output": [
                {"stk_cd": "005930", "stk_nm": "삼성전자", "hld_qty": 10,
                 "pchs_avg_prc": 70000, "cur_prc": 75000, "evlt_pfls_amt": 50000, "evlt_pfls_rt": 7.14}
            ]
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        h = await b.get_holdings()
        assert len(h) == 1
        assert h[0]["code"] == "005930"


class TestSamsungBuySell:
    @pytest.mark.asyncio
    async def test_buy_success(self):
        b = SamsungBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"return_code": "0", "ord_no": "SS001"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.buy("005930", 10, 75000.0)
        assert result.success is True
        assert result.order_no == "SS001"

    @pytest.mark.asyncio
    async def test_buy_failure(self):
        b = SamsungBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"return_code": "1", "return_msg": "잔고 부족"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.buy("005930", 10, 75000.0)
        assert result.success is False

    @pytest.mark.asyncio
    async def test_sell_success(self):
        b = SamsungBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"return_code": "0", "ord_no": "SS002"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.sell("005930", 5, 76000.0)
        assert result.success is True


class TestSamsungModifyCancel:
    @pytest.mark.asyncio
    async def test_modify_success(self):
        b = SamsungBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"return_code": "0"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.modify_order("SS001", 5, 76000.0)
        assert result.success is True

    @pytest.mark.asyncio
    async def test_cancel_success(self):
        b = SamsungBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"return_code": "0"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.cancel_order("SS001")
        assert result.success is True

    @pytest.mark.asyncio
    async def test_cancel_failure(self):
        b = SamsungBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"return_code": "1", "return_msg": "이미 체결"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.cancel_order("SS001")
        assert result.success is False


class TestSamsungQuote:
    @pytest.mark.asyncio
    async def test_quote(self):
        b = SamsungBroker()
        b.token = "tok"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {
            "output": {"stk_nm": "삼성전자", "cur_prc": 75000, "dif_prc": 1000,
                       "dif_rt": 1.35, "trde_qty": 5000000, "open_prc": 74000,
                       "hgh_prc": 76000, "low_prc": 73500}
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        q = await b.get_quote("005930")
        assert q.price == 75000

    @pytest.mark.asyncio
    async def test_orderbook(self):
        b = SamsungBroker()
        b.token = "tok"
        data = {}
        for i in range(1, 6):
            data[f"ask_prc{i}"] = 75000 + i * 100
            data[f"ask_qty{i}"] = 1000 * i
            data[f"bid_prc{i}"] = 75000 - i * 100
            data[f"bid_qty{i}"] = 1500 * i
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"output": data}
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        ob = await b.get_orderbook("005930")
        assert len(ob["asks"]) == 5
        assert len(ob["bids"]) == 5
