"""NH투자증권 어댑터 단위 테스트 — Mock HTTP 완전 격리"""
import pytest
from unittest.mock import AsyncMock, MagicMock
from app.adapters.nh_broker import NHBroker, BASE_URL, MOCK_URL
from app.adapters.broker_base import OrderResult, AccountBalance, StockQuote


class TestNHInit:
    def test_default_mock(self):
        b = NHBroker()
        assert b.is_mock is True

    def test_real_mode(self):
        b = NHBroker(is_mock=False)
        assert b.base == BASE_URL


class TestNHTrId:
    def test_mock_prefix(self):
        b = NHBroker(is_mock=True)
        assert b._tr("TTTC8434R") == "VTTC8434R"

    def test_real_prefix(self):
        b = NHBroker(is_mock=False)
        assert b._tr("TTTC8434R") == "TTTC8434R"

    def test_non_t_prefix(self):
        b = NHBroker(is_mock=True)
        assert b._tr("FHKST01010100") == "FHKST01010100"


class TestNHHeaders:
    def test_headers(self):
        b = NHBroker()
        b.token = "tok"
        b.app_key = "key"
        b.app_secret = "secret"
        h = b._headers("TTTC8434R")
        assert h["authorization"] == "Bearer tok"
        assert h["tr_id"] == "TTTC8434R"
        assert h["appkey"] == "key"
        assert h["appsecret"] == "secret"


class TestNHConnect:
    @pytest.mark.asyncio
    async def test_connect_success(self):
        b = NHBroker()
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"access_token": "nh-tok"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.connect("key", "secret", "1234567801")
        assert result is True
        assert b.token == "nh-tok"

    @pytest.mark.asyncio
    async def test_connect_failure(self):
        b = NHBroker()
        mock_resp = MagicMock()
        mock_resp.status_code = 500
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.connect("key", "secret", "12345678")
        assert result is False


class TestNHBalance:
    @pytest.mark.asyncio
    async def test_balance(self):
        b = NHBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {
            "output2": [{"tot_evlu_amt": 10000000, "dnca_tot_amt": 5000000,
                         "scts_evlu_amt": 5000000, "evlu_pfls_smtl_amt": 200000}]
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        bal = await b.get_balance()
        assert bal.total_asset == 10000000
        assert bal.available_cash == 5000000

    @pytest.mark.asyncio
    async def test_balance_empty(self):
        b = NHBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"output2": []}
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        bal = await b.get_balance()
        assert bal.total_asset == 0


class TestNHHoldings:
    @pytest.mark.asyncio
    async def test_holdings(self):
        b = NHBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {
            "output1": [
                {"pdno": "005930", "prdt_name": "삼성전자", "hldg_qty": 10,
                 "pchs_avg_pric": 70000, "prpr": 75000, "evlu_pfls_amt": 50000, "evlu_pfls_rt": 7.14}
            ]
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        h = await b.get_holdings()
        assert len(h) == 1
        assert h[0]["code"] == "005930"


class TestNHBuySell:
    @pytest.mark.asyncio
    async def test_buy_success(self):
        b = NHBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "0", "output": {"ODNO": "NH001"}}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.buy("005930", 10, 75000.0)
        assert result.success is True
        assert result.order_no == "NH001"

    @pytest.mark.asyncio
    async def test_buy_market(self):
        b = NHBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "0", "output": {"ODNO": "NH002"}}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.buy("005930", 10, 0, "시장가")
        assert result.success is True

    @pytest.mark.asyncio
    async def test_buy_failure(self):
        b = NHBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "1", "msg1": "잔고 부족"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.buy("005930", 10, 75000.0)
        assert result.success is False

    @pytest.mark.asyncio
    async def test_sell_success(self):
        b = NHBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "0", "output": {"ODNO": "NH003"}}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.sell("005930", 5, 76000.0)
        assert result.success is True


class TestNHModifyCancel:
    @pytest.mark.asyncio
    async def test_modify_success(self):
        b = NHBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "0"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.modify_order("NH001", 5, 76000.0)
        assert result.success is True

    @pytest.mark.asyncio
    async def test_cancel_success(self):
        b = NHBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "0"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.cancel_order("NH001")
        assert result.success is True

    @pytest.mark.asyncio
    async def test_cancel_failure(self):
        b = NHBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "1", "msg1": "이미 체결"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.cancel_order("NH001")
        assert result.success is False


class TestNHQuote:
    @pytest.mark.asyncio
    async def test_quote(self):
        b = NHBroker()
        b.token = "tok"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {
            "output": {"hts_kor_isnm": "삼성전자", "stck_prpr": 75000, "prdy_vrss": 1000,
                       "prdy_ctrt": 1.35, "acml_vol": 5000000, "stck_oprc": 74000,
                       "stck_hgpr": 76000, "stck_lwpr": 73500}
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        q = await b.get_quote("005930")
        assert q.price == 75000
        assert q.name == "삼성전자"

    @pytest.mark.asyncio
    async def test_orderbook(self):
        b = NHBroker()
        b.token = "tok"
        mock_resp = MagicMock()
        data = {}
        for i in range(1, 6):
            data[f"askp{i}"] = 75000 + i * 100
            data[f"askp_rsqn{i}"] = 1000 * i
            data[f"bidp{i}"] = 75000 - i * 100
            data[f"bidp_rsqn{i}"] = 1500 * i
        mock_resp.json.return_value = {"output1": data}
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        ob = await b.get_orderbook("005930")
        assert len(ob["asks"]) == 5
        assert len(ob["bids"]) == 5
        assert ob["asks"][0]["price"] == 75100
