"""
미래에셋증권 어댑터 단위 테스트
MiraeBroker — 연결/잔고/보유종목/매수/매도/정정/취소/호가/호가창
모든 HTTP 호출은 unittest.mock으로 완전 격리
"""
import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from app.adapters.mirae_broker import MiraeBroker
from app.adapters.broker_base import OrderResult, AccountBalance, StockQuote


# ─────────────────────────── Fixture ───────────────────────────

@pytest.fixture
def broker():
    """모의투자 모드 브로커 (is_mock=True)"""
    b = MiraeBroker(is_mock=True)
    return b


@pytest.fixture
def real_broker():
    """실전 모드 브로커"""
    return MiraeBroker(is_mock=False)


def _mock_response(json_data: dict, status_code: int = 200):
    """httpx Response 모킹 헬퍼"""
    resp = MagicMock()
    resp.status_code = status_code
    resp.json.return_value = json_data
    return resp


# ─────────────────────── 초기화 테스트 ───────────────────────────

class TestMiraeBrokerInit:
    def test_mock_mode_url(self):
        b = MiraeBroker(is_mock=True)
        assert "mock" in b.base

    def test_real_mode_url(self):
        b = MiraeBroker(is_mock=False)
        assert "mock" not in b.base

    def test_initial_token_empty(self, broker):
        assert broker.token == ""

    def test_initial_account_empty(self, broker):
        assert broker.account_no == ""


# ─────────────────────── connect 테스트 ─────────────────────────

class TestMiraeBrokerConnect:
    @pytest.mark.asyncio
    async def test_connect_success(self, broker):
        resp = _mock_response({"access_token": "test_token_abc"})
        broker.client.post = AsyncMock(return_value=resp)

        result = await broker.connect("appkey", "appsecret", "111111111111")
        assert result is True
        assert broker.token == "test_token_abc"
        assert broker.app_key == "appkey"
        assert broker.account_no == "111111111111"

    @pytest.mark.asyncio
    async def test_connect_failure_no_token(self, broker):
        resp = _mock_response({"error": "invalid_client"}, status_code=401)
        broker.client.post = AsyncMock(return_value=resp)

        result = await broker.connect("bad", "bad", "000")
        assert result is False

    @pytest.mark.asyncio
    async def test_connect_stores_credentials(self, broker):
        resp = _mock_response({"access_token": "tok"})
        broker.client.post = AsyncMock(return_value=resp)

        await broker.connect("k1", "s1", "acct1")
        assert broker.app_key == "k1"
        assert broker.app_secret == "s1"

    @pytest.mark.asyncio
    async def test_connect_empty_token_returns_false(self, broker):
        resp = _mock_response({"access_token": ""})
        broker.client.post = AsyncMock(return_value=resp)

        result = await broker.connect("k", "s", "a")
        assert result is False


# ─────────────────────── 헤더 구성 테스트 ─────────────────────────

class TestMiraeBrokerHeaders:
    def test_headers_no_tr_cd(self, broker):
        broker.token = "mytoken"
        broker.app_key = "mykey"
        broker.app_secret = "mysecret"
        h = broker._headers()
        assert h["Authorization"] == "Bearer mytoken"
        assert h["appKey"] == "mykey"
        assert "trCd" not in h

    def test_headers_with_tr_cd(self, broker):
        broker.token = "tok"
        h = broker._headers("tr_001")
        assert h["trCd"] == "tr_001"

    def test_headers_content_type(self, broker):
        h = broker._headers()
        assert "application/json" in h["Content-Type"]


# ─────────────────────── 잔고 조회 테스트 ─────────────────────────

class TestMiraeBrokerBalance:
    @pytest.mark.asyncio
    async def test_get_balance_success(self, broker):
        resp = _mock_response({
            "output": {
                "totEvltAmt": "10000000",
                "ordAbleAmt": "5000000",
                "stkEvltAmt": "5000000",
                "evltPflsAmt": "500000",
                "evltPflsRt": "5.0",
            }
        })
        broker.client.get = AsyncMock(return_value=resp)

        balance = await broker.get_balance()
        assert isinstance(balance, AccountBalance)
        assert balance.total_asset == 10_000_000.0
        assert balance.available_cash == 5_000_000.0
        assert balance.pnl_rate == 5.0

    @pytest.mark.asyncio
    async def test_get_balance_empty_output(self, broker):
        resp = _mock_response({"output": {}})
        broker.client.get = AsyncMock(return_value=resp)

        balance = await broker.get_balance()
        assert balance.total_asset == 0.0
        assert balance.available_cash == 0.0

    @pytest.mark.asyncio
    async def test_get_balance_mock_flag(self, broker):
        """모의 모드에서 simulYn=Y 파라미터 전달 확인"""
        resp = _mock_response({"output": {}})
        mock_get = AsyncMock(return_value=resp)
        broker.client.get = mock_get

        await broker.get_balance()
        call_kwargs = mock_get.call_args
        assert call_kwargs[1]["params"]["simulYn"] == "Y"


# ─────────────────────── 보유종목 조회 테스트 ─────────────────────────

class TestMiraeBrokerHoldings:
    @pytest.mark.asyncio
    async def test_get_holdings_success(self, broker):
        resp = _mock_response({
            "output": [
                {
                    "isinNo": "005930",
                    "stkNm": "삼성전자",
                    "holdQty": "10",
                    "avgPrc": "70000",
                    "curPrc": "75000",
                    "evltPflsAmt": "50000",
                    "evltPflsRt": "7.14",
                }
            ]
        })
        broker.client.get = AsyncMock(return_value=resp)

        holdings = await broker.get_holdings()
        assert len(holdings) == 1
        assert holdings[0]["code"] == "005930"
        assert holdings[0]["name"] == "삼성전자"
        assert holdings[0]["qty"] == 10
        assert holdings[0]["avg_price"] == 70000.0

    @pytest.mark.asyncio
    async def test_get_holdings_empty(self, broker):
        resp = _mock_response({"output": []})
        broker.client.get = AsyncMock(return_value=resp)

        holdings = await broker.get_holdings()
        assert holdings == []

    @pytest.mark.asyncio
    async def test_get_holdings_multiple(self, broker):
        resp = _mock_response({
            "output": [
                {"isinNo": "A", "stkNm": "종목A", "holdQty": "5", "avgPrc": "1000",
                 "curPrc": "1100", "evltPflsAmt": "500", "evltPflsRt": "10.0"},
                {"isinNo": "B", "stkNm": "종목B", "holdQty": "20", "avgPrc": "2000",
                 "curPrc": "1900", "evltPflsAmt": "-2000", "evltPflsRt": "-5.0"},
            ]
        })
        broker.client.get = AsyncMock(return_value=resp)

        holdings = await broker.get_holdings()
        assert len(holdings) == 2
        assert holdings[1]["pnl"] == -2000.0


# ─────────────────────── 매수 테스트 ─────────────────────────────

class TestMiraeBrokerBuy:
    @pytest.mark.asyncio
    async def test_buy_success(self, broker):
        resp = _mock_response({"returnCode": "0", "ordNo": "ORD001"})
        broker.client.post = AsyncMock(return_value=resp)

        result = await broker.buy("005930", 5, 70000.0)
        assert result.success is True
        assert result.order_no == "ORD001"
        assert result.filled_qty == 5
        assert result.filled_price == 70000.0

    @pytest.mark.asyncio
    async def test_buy_failure(self, broker):
        resp = _mock_response({"returnCode": "1", "returnMsg": "잔고 부족"})
        broker.client.post = AsyncMock(return_value=resp)

        result = await broker.buy("005930", 100, 70000.0)
        assert result.success is False
        assert "잔고 부족" in result.message

    @pytest.mark.asyncio
    async def test_buy_market_order(self, broker):
        resp = _mock_response({"returnCode": "0", "ordNo": "ORD002"})
        mock_post = AsyncMock(return_value=resp)
        broker.client.post = mock_post

        await broker.buy("005930", 3, 0.0, order_type="시장가")
        body = mock_post.call_args[1]["json"]
        assert body["ordTp"] == "01"

    @pytest.mark.asyncio
    async def test_buy_limit_order_type_code(self, broker):
        resp = _mock_response({"returnCode": "0", "ordNo": "X"})
        mock_post = AsyncMock(return_value=resp)
        broker.client.post = mock_post

        await broker.buy("005930", 1, 70000.0, order_type="지정가")
        body = mock_post.call_args[1]["json"]
        assert body["ordTp"] == "00"


# ─────────────────────── 매도 테스트 ─────────────────────────────

class TestMiraeBrokerSell:
    @pytest.mark.asyncio
    async def test_sell_success(self, broker):
        resp = _mock_response({"returnCode": "0", "ordNo": "SELL001"})
        broker.client.post = AsyncMock(return_value=resp)

        result = await broker.sell("005930", 3, 75000.0)
        assert result.success is True
        assert result.order_no == "SELL001"
        assert result.filled_qty == 3

    @pytest.mark.asyncio
    async def test_sell_failure(self, broker):
        resp = _mock_response({"returnCode": "99", "returnMsg": "주문 실패"})
        broker.client.post = AsyncMock(return_value=resp)

        result = await broker.sell("005930", 1, 70000.0)
        assert result.success is False

    @pytest.mark.asyncio
    async def test_sell_passes_correct_code(self, broker):
        resp = _mock_response({"returnCode": "0", "ordNo": "X"})
        mock_post = AsyncMock(return_value=resp)
        broker.client.post = mock_post

        await broker.sell("000660", 2, 100000.0)
        body = mock_post.call_args[1]["json"]
        assert body["isinNo"] == "000660"
        assert body["ordQty"] == 2


# ─────────────────────── 정정 테스트 ─────────────────────────────

class TestMiraeBrokerModifyOrder:
    @pytest.mark.asyncio
    async def test_modify_success(self, broker):
        resp = _mock_response({"returnCode": "0"})
        broker.client.post = AsyncMock(return_value=resp)

        result = await broker.modify_order("ORD001", 5, 71000.0)
        assert result.success is True
        assert result.order_no == "ORD001"
        assert "정정" in result.message

    @pytest.mark.asyncio
    async def test_modify_failure(self, broker):
        resp = _mock_response({"returnCode": "1", "returnMsg": "정정 불가"})
        broker.client.post = AsyncMock(return_value=resp)

        result = await broker.modify_order("ORD999", 1, 0.0)
        assert result.success is False
        assert "정정 불가" in result.message

    @pytest.mark.asyncio
    async def test_modify_sends_org_ord_no(self, broker):
        resp = _mock_response({"returnCode": "0"})
        mock_post = AsyncMock(return_value=resp)
        broker.client.post = mock_post

        await broker.modify_order("ORGORD123", 10, 50000.0)
        body = mock_post.call_args[1]["json"]
        assert body["orgOrdNo"] == "ORGORD123"
        assert body["ordQty"] == 10
        assert body["ordPrc"] == 50000


# ─────────────────────── 취소 테스트 ─────────────────────────────

class TestMiraeBrokerCancelOrder:
    @pytest.mark.asyncio
    async def test_cancel_success(self, broker):
        resp = _mock_response({"returnCode": "0"})
        broker.client.post = AsyncMock(return_value=resp)

        result = await broker.cancel_order("ORD001")
        assert result.success is True
        assert "취소" in result.message

    @pytest.mark.asyncio
    async def test_cancel_failure(self, broker):
        resp = _mock_response({"returnCode": "1", "returnMsg": "이미 체결됨"})
        broker.client.post = AsyncMock(return_value=resp)

        result = await broker.cancel_order("ORD002")
        assert result.success is False
        assert "이미 체결됨" in result.message

    @pytest.mark.asyncio
    async def test_cancel_sends_order_no(self, broker):
        resp = _mock_response({"returnCode": "0"})
        mock_post = AsyncMock(return_value=resp)
        broker.client.post = mock_post

        await broker.cancel_order("CXL999")
        body = mock_post.call_args[1]["json"]
        assert body["orgOrdNo"] == "CXL999"


# ─────────────────────── 현재가 조회 테스트 ──────────────────────

class TestMiraeBrokerQuote:
    @pytest.mark.asyncio
    async def test_get_quote_success(self, broker):
        resp = _mock_response({
            "output": {
                "stkNm": "삼성전자",
                "curPrc": "75000",
                "prcChg": "500",
                "chgRt": "0.67",
                "trdVol": "10000000",
                "opnPrc": "74500",
                "hghPrc": "75500",
                "lowPrc": "74000",
            }
        })
        broker.client.get = AsyncMock(return_value=resp)

        quote = await broker.get_quote("005930")
        assert isinstance(quote, StockQuote)
        assert quote.code == "005930"
        assert quote.name == "삼성전자"
        assert quote.price == 75000.0
        assert quote.high == 75500.0
        assert quote.low == 74000.0

    @pytest.mark.asyncio
    async def test_get_quote_empty(self, broker):
        resp = _mock_response({"output": {}})
        broker.client.get = AsyncMock(return_value=resp)

        quote = await broker.get_quote("000000")
        assert quote.price == 0.0
        assert quote.name == ""

    @pytest.mark.asyncio
    async def test_get_quote_passes_isin(self, broker):
        resp = _mock_response({"output": {}})
        mock_get = AsyncMock(return_value=resp)
        broker.client.get = mock_get

        await broker.get_quote("005380")
        call_params = mock_get.call_args[1]["params"]
        assert call_params["isinNo"] == "005380"


# ─────────────────────── 호가창 조회 테스트 ──────────────────────

class TestMiraeBrokerOrderbook:
    @pytest.mark.asyncio
    async def test_get_orderbook_structure(self, broker):
        output = {}
        for i in range(1, 6):
            output[f"askPrc{i}"] = str(75000 + i * 100)
            output[f"askQty{i}"] = str(100 * i)
            output[f"bidPrc{i}"] = str(74900 - i * 100)
            output[f"bidQty{i}"] = str(200 * i)

        resp = _mock_response({"output": output})
        broker.client.get = AsyncMock(return_value=resp)

        ob = await broker.get_orderbook("005930")
        assert ob["code"] == "005930"
        assert len(ob["asks"]) == 5
        assert len(ob["bids"]) == 5
        assert ob["asks"][0]["price"] == 75100.0
        assert ob["bids"][0]["qty"] == 200

    @pytest.mark.asyncio
    async def test_get_orderbook_empty(self, broker):
        resp = _mock_response({"output": {}})
        broker.client.get = AsyncMock(return_value=resp)

        ob = await broker.get_orderbook("000000")
        assert ob["asks"][0]["price"] == 0.0
        assert ob["bids"][0]["qty"] == 0


# ─────────────────────── 실전 vs 모의 분기 테스트 ─────────────────

class TestMiraeBrokerModeSwitch:
    @pytest.mark.asyncio
    async def test_mock_mode_simul_yn_true(self, broker):
        resp = _mock_response({"output": {}})
        mock_get = AsyncMock(return_value=resp)
        broker.client.get = mock_get

        await broker.get_balance()
        params = mock_get.call_args[1]["params"]
        assert params["simulYn"] == "Y"

    @pytest.mark.asyncio
    async def test_real_mode_simul_yn_false(self, real_broker):
        resp = _mock_response({"output": {}})
        mock_get = AsyncMock(return_value=resp)
        real_broker.client.get = mock_get

        await real_broker.get_balance()
        params = mock_get.call_args[1]["params"]
        assert params["simulYn"] == "N"

    @pytest.mark.asyncio
    async def test_mock_url_contains_mock(self, broker):
        assert "mock" in broker.base.lower()

    @pytest.mark.asyncio
    async def test_real_url_no_mock(self, real_broker):
        assert "mock" not in real_broker.base.lower()
