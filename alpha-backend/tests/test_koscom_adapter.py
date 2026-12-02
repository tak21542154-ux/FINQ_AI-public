"""코스콤 OPEN API 어댑터 테스트 — 30개+ Mock 완전 격리"""
import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from app.adapters.koscom_adapter import (
    KoscomAdapter,
    KOSCOM_BASE,
    KOSCOM_PROD,
    KoscomQuote,
    KoscomOrderBook,
    KoscomOrderBookEntry,
)
from app.adapters.broker_base import OrderResult, AccountBalance, StockQuote


# ════════════════════════════════════════════
# 1. 초기화 테스트
# ════════════════════════════════════════════

class TestKoscomInit:
    def test_default_sandbox(self):
        adapter = KoscomAdapter(api_key="test-key")
        assert adapter.is_sandbox is True
        assert adapter.base_url == KOSCOM_BASE
        assert adapter.connected is False

    def test_production_mode(self):
        adapter = KoscomAdapter(api_key="prod-key", is_sandbox=False)
        assert adapter.base_url == KOSCOM_PROD

    def test_initial_state(self):
        adapter = KoscomAdapter()
        assert adapter.api_key == ""
        assert adapter.broker is None
        assert adapter.connected is False

    def test_with_broker_adapter(self):
        mock_broker = MagicMock()
        adapter = KoscomAdapter(broker_adapter=mock_broker)
        assert adapter.broker is mock_broker

    def test_isin_conversion(self):
        assert KoscomAdapter._to_isin("005930") == "KR7005930003"

    def test_isin_already_formatted(self):
        assert KoscomAdapter._to_isin("KR7005930003") == "KR7005930003"

    def test_isin_short_code_padding(self):
        assert KoscomAdapter._to_isin("930") == "KR7000930003"


# ════════════════════════════════════════════
# 2. 연결 테스트
# ════════════════════════════════════════════

class TestKoscomConnect:
    @pytest.mark.asyncio
    async def test_connect_success(self):
        adapter = KoscomAdapter(api_key="key")
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"result": {"trdPrc": 70000}}
        adapter.client = AsyncMock()
        adapter.client.get = AsyncMock(return_value=mock_resp)

        result = await adapter.connect("key", "secret", "12345678")
        assert result is True
        assert adapter.connected is True

    @pytest.mark.asyncio
    async def test_connect_api_fail_still_connects(self):
        """샌드박스 미응답 시에도 connected = True"""
        adapter = KoscomAdapter(api_key="key")
        adapter.client = AsyncMock()
        adapter.client.get = AsyncMock(side_effect=Exception("timeout"))

        result = await adapter.connect("key", "secret", "12345678")
        assert result is True  # 예외 시에도 연결 허용

    @pytest.mark.asyncio
    async def test_disconnect(self):
        adapter = KoscomAdapter()
        adapter.connected = True
        adapter.client = AsyncMock()
        await adapter.disconnect()
        assert adapter.connected is False

    def test_is_connected(self):
        adapter = KoscomAdapter()
        assert adapter.is_connected() is False
        adapter.connected = True
        assert adapter.is_connected() is True


# ════════════════════════════════════════════
# 3. 시세 조회 테스트
# ════════════════════════════════════════════

class TestKoscomGetQuote:
    @pytest.mark.asyncio
    async def test_get_quote_success(self):
        adapter = KoscomAdapter(api_key="key")
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "result": {
                "isuKorNm": "삼성전자",
                "trdPrc": 70000,
                "cmpprevddTpCd": 1,
                "cmpprevddPrc": 500,
                "fluctRate": 0.72,
                "accTrdvol": 15000000,
                "opnprc": 69500,
                "hgprc": 70500,
                "lwprc": 69000,
            }
        }
        adapter.client = AsyncMock()
        adapter.client.get = AsyncMock(return_value=mock_resp)

        quote = await adapter.get_quote("005930")
        assert quote.code == "005930"
        assert quote.name == "삼성전자"
        assert quote.price == 70000.0
        assert quote.volume == 15000000

    @pytest.mark.asyncio
    async def test_get_quote_empty_response(self):
        adapter = KoscomAdapter(api_key="key")
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {}
        adapter.client = AsyncMock()
        adapter.client.get = AsyncMock(return_value=mock_resp)

        quote = await adapter.get_quote("005930")
        assert quote.code == "005930"
        assert quote.price == 0.0

    @pytest.mark.asyncio
    async def test_get_quote_api_error(self):
        adapter = KoscomAdapter(api_key="key")
        adapter.client = AsyncMock()
        adapter.client.get = AsyncMock(side_effect=Exception("network"))

        quote = await adapter.get_quote("005930")
        assert quote.code == "005930"
        assert quote.price == 0.0


# ════════════════════════════════════════════
# 4. 호가 조회 테스트
# ════════════════════════════════════════════

class TestKoscomOrderbook:
    @pytest.mark.asyncio
    async def test_get_orderbook_success(self):
        result_data = {"trdTm": "100000"}
        for i in range(1, 11):
            result_data[f"askStep{i}Prc"] = 70000 + i * 100
            result_data[f"askStep{i}Qty"] = 1000 * i
            result_data[f"bidStep{i}Prc"] = 70000 - i * 100
            result_data[f"bidStep{i}Qty"] = 800 * i

        adapter = KoscomAdapter(api_key="key")
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"result": result_data}
        adapter.client = AsyncMock()
        adapter.client.get = AsyncMock(return_value=mock_resp)

        ob = await adapter.get_orderbook("005930")
        assert len(ob["asks"]) == 10
        assert len(ob["bids"]) == 10
        assert ob["asks"][0]["price"] == 70100.0

    @pytest.mark.asyncio
    async def test_get_orderbook_empty(self):
        adapter = KoscomAdapter(api_key="key")
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {}
        adapter.client = AsyncMock()
        adapter.client.get = AsyncMock(return_value=mock_resp)

        ob = await adapter.get_orderbook("005930")
        assert ob["asks"] == []
        assert ob["bids"] == []


# ════════════════════════════════════════════
# 5. 브로커 위임 테스트 (주문/잔고)
# ════════════════════════════════════════════

class TestKoscomBrokerDelegation:
    @pytest.mark.asyncio
    async def test_buy_without_broker(self):
        adapter = KoscomAdapter()
        result = await adapter.buy("005930", 10, 70000)
        assert result.success is False
        assert "미설정" in result.message

    @pytest.mark.asyncio
    async def test_sell_without_broker(self):
        adapter = KoscomAdapter()
        result = await adapter.sell("005930", 10, 70000)
        assert result.success is False

    @pytest.mark.asyncio
    async def test_buy_with_broker(self):
        mock_broker = AsyncMock()
        mock_broker.buy = AsyncMock(return_value=OrderResult(success=True, order_no="ORD001"))
        adapter = KoscomAdapter(broker_adapter=mock_broker)

        result = await adapter.buy("005930", 10, 70000)
        assert result.success is True
        assert result.order_no == "ORD001"
        mock_broker.buy.assert_called_once_with("005930", 10, 70000, "지정가")

    @pytest.mark.asyncio
    async def test_sell_with_broker(self):
        mock_broker = AsyncMock()
        mock_broker.sell = AsyncMock(return_value=OrderResult(success=True, order_no="ORD002"))
        adapter = KoscomAdapter(broker_adapter=mock_broker)

        result = await adapter.sell("005930", 5, 71000, "시장가")
        assert result.success is True
        mock_broker.sell.assert_called_once()

    @pytest.mark.asyncio
    async def test_modify_order_without_broker(self):
        adapter = KoscomAdapter()
        result = await adapter.modify_order("ORD001", 5, 71000)
        assert result.success is False

    @pytest.mark.asyncio
    async def test_cancel_order_without_broker(self):
        adapter = KoscomAdapter()
        result = await adapter.cancel_order("ORD001")
        assert result.success is False

    @pytest.mark.asyncio
    async def test_cancel_order_with_broker(self):
        mock_broker = AsyncMock()
        mock_broker.cancel_order = AsyncMock(return_value=OrderResult(success=True))
        adapter = KoscomAdapter(broker_adapter=mock_broker)

        result = await adapter.cancel_order("ORD001")
        assert result.success is True

    @pytest.mark.asyncio
    async def test_get_balance_without_broker(self):
        adapter = KoscomAdapter()
        bal = await adapter.get_balance()
        assert bal.total_asset == 0.0

    @pytest.mark.asyncio
    async def test_get_balance_with_broker(self):
        mock_broker = AsyncMock()
        mock_broker.get_balance = AsyncMock(return_value=AccountBalance(total_asset=10000000))
        adapter = KoscomAdapter(broker_adapter=mock_broker)

        bal = await adapter.get_balance()
        assert bal.total_asset == 10000000

    @pytest.mark.asyncio
    async def test_get_holdings_without_broker(self):
        adapter = KoscomAdapter()
        holdings = await adapter.get_holdings()
        assert holdings == []


# ════════════════════════════════════════════
# 6. 코스콤 전용 기능 테스트
# ════════════════════════════════════════════

class TestKoscomSpecific:
    @pytest.mark.asyncio
    async def test_get_daily_prices_success(self):
        adapter = KoscomAdapter(api_key="key")
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "result": {
                "output": [
                    {"trdDd": "20260328", "opnprc": 69000, "hgprc": 70500, "lwprc": 68500, "trdPrc": 70000, "accTrdvol": 15000000},
                    {"trdDd": "20260327", "opnprc": 68000, "hgprc": 69500, "lwprc": 67500, "trdPrc": 69000, "accTrdvol": 12000000},
                ]
            }
        }
        adapter.client = AsyncMock()
        adapter.client.get = AsyncMock(return_value=mock_resp)

        prices = await adapter.get_daily_prices("005930", count=2)
        assert len(prices) == 2
        assert prices[0]["close"] == 70000.0
        assert prices[0]["date"] == "20260328"

    @pytest.mark.asyncio
    async def test_get_daily_prices_empty(self):
        adapter = KoscomAdapter(api_key="key")
        adapter.client = AsyncMock()
        adapter.client.get = AsyncMock(side_effect=Exception("fail"))

        prices = await adapter.get_daily_prices("005930")
        assert prices == []

    @pytest.mark.asyncio
    async def test_get_investor_trends(self):
        adapter = KoscomAdapter(api_key="key")
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "result": {
                "frnBuyTrdvol": 5000000,
                "frnSellTrdvol": 3000000,
                "orgBuyTrdvol": 2000000,
                "orgSellTrdvol": 1500000,
                "indBuyTrdvol": 8000000,
                "indSellTrdvol": 9000000,
            }
        }
        adapter.client = AsyncMock()
        adapter.client.get = AsyncMock(return_value=mock_resp)

        trends = await adapter.get_investor_trends("005930")
        assert trends["foreign_buy"] == 5000000
        assert trends["institution_sell"] == 1500000

    @pytest.mark.asyncio
    async def test_get_investor_trends_error(self):
        adapter = KoscomAdapter(api_key="key")
        adapter.client = AsyncMock()
        adapter.client.get = AsyncMock(side_effect=Exception("fail"))

        trends = await adapter.get_investor_trends("005930")
        assert trends == {}

    @pytest.mark.asyncio
    async def test_search_stock(self):
        adapter = KoscomAdapter(api_key="key")
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "result": {
                "output": [
                    {"isuSrtCd": "005930", "isuKorNm": "삼성전자", "isuCd": "KR7005930003", "mktNm": "KOSPI"},
                ]
            }
        }
        adapter.client = AsyncMock()
        adapter.client.get = AsyncMock(return_value=mock_resp)

        results = await adapter.search_stock("삼성")
        assert len(results) == 1
        assert results[0]["code"] == "005930"

    @pytest.mark.asyncio
    async def test_search_stock_empty(self):
        adapter = KoscomAdapter(api_key="key")
        adapter.client = AsyncMock()
        adapter.client.get = AsyncMock(side_effect=Exception("fail"))

        results = await adapter.search_stock("없는종목")
        assert results == []


# ════════════════════════════════════════════
# 7. 내부 헬퍼 테스트
# ════════════════════════════════════════════

class TestKoscomHelpers:
    def test_headers(self):
        adapter = KoscomAdapter(api_key="test-api-key")
        h = adapter._headers()
        assert h["apikey"] == "test-api-key"
        assert "application/json" in h["Content-Type"]

    @pytest.mark.asyncio
    async def test_request_get_success(self):
        adapter = KoscomAdapter(api_key="key")
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"result": "ok"}
        adapter.client = AsyncMock()
        adapter.client.get = AsyncMock(return_value=mock_resp)

        result = await adapter._request("GET", "/test", {"param": "value"})
        assert result == {"result": "ok"}

    @pytest.mark.asyncio
    async def test_request_post(self):
        adapter = KoscomAdapter(api_key="key")
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"result": "posted"}
        adapter.client = AsyncMock()
        adapter.client.post = AsyncMock(return_value=mock_resp)

        result = await adapter._request("POST", "/test", {"data": "value"})
        assert result == {"result": "posted"}

    @pytest.mark.asyncio
    async def test_request_error_returns_none(self):
        adapter = KoscomAdapter(api_key="key")
        adapter.client = AsyncMock()
        adapter.client.get = AsyncMock(side_effect=Exception("network"))

        result = await adapter._request("GET", "/fail")
        assert result is None

    @pytest.mark.asyncio
    async def test_request_non_200_returns_none(self):
        adapter = KoscomAdapter(api_key="key")
        mock_resp = MagicMock()
        mock_resp.status_code = 403
        adapter.client = AsyncMock()
        adapter.client.get = AsyncMock(return_value=mock_resp)

        result = await adapter._request("GET", "/forbidden")
        assert result is None
