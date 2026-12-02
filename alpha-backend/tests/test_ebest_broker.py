"""이베스트투자증권 어댑터 단위 테스트 — Mock HTTP 완전 격리"""
import pytest
from unittest.mock import AsyncMock, MagicMock
from app.adapters.ebest_broker import EbestBroker, BASE_URL, MOCK_URL
from app.adapters.broker_base import OrderResult, AccountBalance, StockQuote


class TestEbestInit:
    def test_default_mock(self):
        b = EbestBroker()
        assert b.is_mock is True
        assert b.base == MOCK_URL

    def test_real_mode(self):
        b = EbestBroker(is_mock=False)
        assert b.base == BASE_URL

    def test_initial_state(self):
        b = EbestBroker()
        assert b.token == ""
        assert b.app_key == ""


class TestEbestHeaders:
    def test_headers_format(self):
        b = EbestBroker()
        b.token = "tok"
        h = b._headers("CSPAQ12200")
        assert h["authorization"] == "Bearer tok"
        assert h["tr_cd"] == "CSPAQ12200"
        assert h["tr_cont"] == "N"


class TestEbestConnect:
    @pytest.mark.asyncio
    async def test_connect_success(self):
        b = EbestBroker()
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"access_token": "ebest-tok"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.connect("key", "secret", "1234567890")
        assert result is True
        assert b.token == "ebest-tok"
        assert b.account_no == "1234567890"

    @pytest.mark.asyncio
    async def test_connect_failure(self):
        b = EbestBroker()
        mock_resp = MagicMock()
        mock_resp.status_code = 403
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.connect("key", "secret", "1234567890")
        assert result is False

    @pytest.mark.asyncio
    async def test_disconnect(self):
        b = EbestBroker()
        b.client = AsyncMock()
        b.client.aclose = AsyncMock()
        await b.disconnect()
        b.client.aclose.assert_called_once()


class TestEbestBalance:
    @pytest.mark.asyncio
    async def test_balance_success(self):
        b = EbestBroker()
        b.token = "tok"
        b.account_no = "1234567890"
        mock_resp = MagicMock()
        # ★HTTP 상태를 못 박는다★ 종전 이 시험은 status_code 를 안 세워 두어
        #   「잔고 조회는 HTTP 상태를 보지 않는다」 를 고정하고 있었다 — 그 자리가
        #   401·500 을 「0원」 으로 말한 자리다(조각 `ebest_broker.get_balance`).
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "CSPAQ12200OutBlock2": {
                "TotAmt": 10000000, "MnyOrdAbleAmt": 5000000,
                "BalEvalAmt": 5000000, "EvalPnlAmt": 200000, "EvalPnlRt": 4.0
            }
        }
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        bal = await b.get_balance()
        assert bal.total_asset == 10000000
        assert bal.available_cash == 5000000
        assert bal.pnl_rate == 4.0


class TestEbestHoldings:
    @pytest.mark.asyncio
    async def test_holdings_success(self):
        b = EbestBroker()
        b.token = "tok"
        b.account_no = "1234567890"
        mock_resp = MagicMock()
        # ★HTTP 200 + 요약 바깥(OutBlock2)이 「물어봤다」의 표다★ 종전 이 시험은
        #   둘 다 없이 통과했다 — 그 길이 거절 본문을 「보유 0건」 으로 말하던
        #   바로 그 길이다(`get_holdings` docstring).
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "CSPAQ12200OutBlock2": {"TotAmt": 10000000},
            "CSPAQ12200OutBlock3": [
                {"IsuNo": "A005930", "IsuNm": "삼성전자", "BalQty": 10,
                 "AvrPrc": 70000, "CurPrc": 75000, "EvalPnlAmt": 50000, "EvalPnlRt": 7.14}
            ],
        }
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        holdings = await b.get_holdings()
        assert len(holdings) == 1
        assert holdings[0]["code"] == "005930"  # lstrip("A")
        assert holdings[0]["qty"] == 10


class TestEbestBuy:
    @pytest.mark.asyncio
    async def test_buy_limit_success(self):
        b = EbestBroker()
        b.token = "tok"
        b.account_no = "1234567890"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"CSPAT00601OutBlock2": {"OrdNo": "EB001"}}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.buy("005930", 10, 75000.0, "지정가")
        assert result.success is True
        assert result.order_no == "EB001"

    @pytest.mark.asyncio
    async def test_buy_market_success(self):
        b = EbestBroker()
        b.token = "tok"
        b.account_no = "1234567890"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"CSPAT00601OutBlock2": {"OrdNo": "EB002"}}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.buy("005930", 10, 0, "시장가")
        assert result.success is True

    @pytest.mark.asyncio
    async def test_buy_failure(self):
        b = EbestBroker()
        b.token = "tok"
        b.account_no = "1234567890"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"CSPAT00601OutBlock2": {}, "rsp_msg": "잔고 부족"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.buy("005930", 10, 75000.0)
        assert result.success is False


class TestEbestSell:
    @pytest.mark.asyncio
    async def test_sell_success(self):
        b = EbestBroker()
        b.token = "tok"
        b.account_no = "1234567890"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"CSPAT00601OutBlock2": {"OrdNo": "EB003"}}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.sell("005930", 5, 76000.0)
        assert result.success is True
        assert result.order_no == "EB003"


class TestEbestModifyCancel:
    @pytest.mark.asyncio
    async def test_modify_success(self):
        b = EbestBroker()
        b.token = "tok"
        b.account_no = "1234567890"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"CSPAT00701OutBlock2": {"OrdNo": "EB001"}}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.modify_order("EB001", 5, 76000.0)
        assert result.success is True

    @pytest.mark.asyncio
    async def test_cancel_success(self):
        b = EbestBroker()
        b.token = "tok"
        b.account_no = "1234567890"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"CSPAT00801OutBlock2": {"OrdNo": "EB001"}}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.cancel_order("EB001")
        assert result.success is True

    @pytest.mark.asyncio
    async def test_cancel_failure(self):
        b = EbestBroker()
        b.token = "tok"
        b.account_no = "1234567890"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"CSPAT00801OutBlock2": {}, "rsp_msg": "이미 체결"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.cancel_order("EB001")
        assert result.success is False


class TestEbestQuote:
    @pytest.mark.asyncio
    async def test_get_quote(self):
        b = EbestBroker()
        b.token = "tok"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {
            "t1102OutBlock": {
                "hname": "삼성전자", "price": 75000, "change": 1000,
                "diff": 1.35, "volume": 5000000, "open": 74000,
                "high": 76000, "low": 73500
            }
        }
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        q = await b.get_quote("005930")
        assert q.code == "005930"
        assert q.name == "삼성전자"
        assert q.price == 75000

    @pytest.mark.asyncio
    async def test_get_orderbook(self):
        b = EbestBroker()
        b.token = "tok"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {
            "offerho1": 75100, "offercnt1": 1000,
            "offerho2": 75200, "offercnt2": 2000,
            "offerho3": 75300, "offercnt3": 3000,
            "offerho4": 75400, "offercnt4": 4000,
            "offerho5": 75500, "offercnt5": 5000,
            "bidho1": 75000, "bidcnt1": 1500,
            "bidho2": 74900, "bidcnt2": 2500,
            "bidho3": 74800, "bidcnt3": 3500,
            "bidho4": 74700, "bidcnt4": 4500,
            "bidho5": 74600, "bidcnt5": 5500,
        }
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        ob = await b.get_orderbook("005930")
        assert ob["code"] == "005930"
        assert len(ob["asks"]) == 5
        assert len(ob["bids"]) == 5
        assert ob["asks"][0]["price"] == 75100
