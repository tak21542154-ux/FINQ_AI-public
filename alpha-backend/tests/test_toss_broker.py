"""토스증권 어댑터 단위 테스트 — Mock HTTP 완전 격리"""
import pytest
from unittest.mock import AsyncMock, MagicMock
from app.adapters.toss_broker import TossBroker, BASE_URL, MOCK_URL
from app.adapters.broker_base import OrderResult, AccountBalance, StockQuote


class TestTossInit:
    def test_default_mock(self):
        b = TossBroker()
        assert b.is_mock is True
        assert b.base == MOCK_URL

    def test_real_mode(self):
        b = TossBroker(is_mock=False)
        assert b.base == BASE_URL


class TestTossHeaders:
    def test_headers(self):
        b = TossBroker()
        b.token = "tok"
        b.app_key = "key"
        h = b._headers()
        assert h["Authorization"] == "Bearer tok"
        assert h["appKey"] == "key"


class TestTossConnect:
    @pytest.mark.asyncio
    async def test_connect_success(self):
        b = TossBroker()
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"accessToken": "toss-tok"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.connect("key", "secret", "12345678")
        assert result is True
        assert b.token == "toss-tok"

    @pytest.mark.asyncio
    async def test_connect_failure(self):
        b = TossBroker()
        mock_resp = MagicMock()
        mock_resp.status_code = 401
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.connect("key", "secret", "12345678")
        assert result is False

    @pytest.mark.asyncio
    async def test_disconnect(self):
        b = TossBroker()
        b.client = AsyncMock()
        b.client.aclose = AsyncMock()
        await b.disconnect()
        b.client.aclose.assert_called_once()


class TestTossBalance:
    @pytest.mark.asyncio
    async def test_balance(self):
        b = TossBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        # ★`status_code` 를 세운다★ 종전 이 시험은 그것을 안 세워 「잔고 조회는
        #   HTTP 상태를 보지 않는다」 를 못 박고 있었다 — 거절 본문을 「0원」 으로
        #   말하던 자리다(§178 · `test_toss_broker_balance.py`).
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "data": {"totalAsset": 10000000, "availableCash": 5000000,
                     "stockValue": 5000000, "totalPnl": 200000, "pnlRate": 4.0}
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        bal = await b.get_balance()
        assert bal.total_asset == 10000000
        assert bal.pnl_rate == 4.0


class TestTossHoldings:
    @pytest.mark.asyncio
    async def test_holdings(self):
        b = TossBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        # ★`status_code` 를 세운다★ 종전 이 시험은 그것을 안 세워 「보유 조회는
        #   HTTP 상태를 보지 않는다」 를 못 박고 있었다 — 거절 본문을 「보유 0건」
        #   으로 말하던 자리다(§178 · `test_toss_broker_holdings.py`).
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "data": [
                {"ticker": "005930", "name": "삼성전자", "quantity": 10,
                 "avgPrice": 70000, "currentPrice": 75000, "pnl": 50000, "pnlRate": 7.14}
            ]
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        h = await b.get_holdings()
        assert len(h) == 1
        assert h[0]["code"] == "005930"


class TestTossBuySell:
    @pytest.mark.asyncio
    async def test_buy_limit(self):
        b = TossBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.status_code = 201
        mock_resp.json.return_value = {"code": "0", "data": {"orderId": "TOSS001"}}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.buy("005930", 10, 75000.0, "지정가")
        assert result.success is True
        assert result.order_no == "TOSS001"

    @pytest.mark.asyncio
    async def test_buy_market(self):
        b = TossBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"code": "0", "data": {"orderId": "TOSS002"}}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.buy("005930", 10, 0, "시장가")
        assert result.success is True

    @pytest.mark.asyncio
    async def test_buy_failure(self):
        b = TossBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.status_code = 400
        mock_resp.json.return_value = {"code": "1", "message": "잔고 부족"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.buy("005930", 10, 75000.0)
        assert result.success is False

    @pytest.mark.asyncio
    async def test_sell_success(self):
        b = TossBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"code": "0", "data": {"orderId": "TOSS003"}}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.sell("005930", 5, 76000.0)
        assert result.success is True


class TestTossModifyCancel:
    @pytest.mark.asyncio
    async def test_modify(self):
        b = TossBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"code": "0"}
        b.client = AsyncMock()
        b.client.patch = AsyncMock(return_value=mock_resp)
        result = await b.modify_order("TOSS001", 5, 76000.0)
        assert result.success is True

    @pytest.mark.asyncio
    async def test_cancel(self):
        b = TossBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"code": "0"}
        b.client = AsyncMock()
        b.client.delete = AsyncMock(return_value=mock_resp)
        result = await b.cancel_order("TOSS001")
        assert result.success is True

    @pytest.mark.asyncio
    async def test_cancel_failure(self):
        b = TossBroker()
        b.token = "tok"
        b.account_no = "12345678"
        mock_resp = MagicMock()
        mock_resp.status_code = 404
        mock_resp.json.return_value = {"code": "1", "message": "주문 없음"}
        b.client = AsyncMock()
        b.client.delete = AsyncMock(return_value=mock_resp)
        result = await b.cancel_order("TOSS999")
        assert result.success is False


class TestTossQuote:
    @pytest.mark.asyncio
    async def test_quote(self):
        b = TossBroker()
        b.token = "tok"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {
            "data": {"name": "삼성전자", "price": 75000, "change": 1000,
                     "changeRate": 1.35, "volume": 5000000, "openPrice": 74000,
                     "highPrice": 76000, "lowPrice": 73500}
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        q = await b.get_quote("005930")
        assert q.price == 75000

    @pytest.mark.asyncio
    async def test_orderbook(self):
        b = TossBroker()
        b.token = "tok"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {
            "data": {
                "asks": [{"price": 75100, "quantity": 1000}, {"price": 75200, "quantity": 2000}],
                "bids": [{"price": 75000, "quantity": 1500}, {"price": 74900, "quantity": 2500}]
            }
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        ob = await b.get_orderbook("005930")
        assert len(ob["asks"]) == 2
        assert len(ob["bids"]) == 2
        assert ob["asks"][0]["price"] == 75100
