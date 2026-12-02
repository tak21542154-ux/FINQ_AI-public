"""BithumbAdapter 단위 테스트"""
import asyncio
import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from app.adapters.bithumb_adapter import BithumbAdapter, BithumbAPIError
from app.adapters.crypto_base import (
    CryptoBalance,
    CryptoTicker,
    CryptoOrderbook,
    CryptoOrderResult,
    CryptoOpenOrder,
)
from app.services.order_error_text import ORDER_ERROR_TAIL


# ── fixture ───────────────────────────────────────────────────────────

@pytest.fixture
def adapter():
    a = BithumbAdapter()
    a._access_key = "test_access"
    a._secret_key = "test_secret"
    return a


@pytest.fixture
def connected_adapter(adapter):
    mock_client = AsyncMock()
    adapter._client = mock_client
    return adapter, mock_client


# ── _parse_market ─────────────────────────────────────────────────────

class TestParseMarket:
    def test_krw_btc(self, adapter):
        coin, currency = adapter._parse_market("KRW-BTC")
        assert coin == "BTC"
        assert currency == "KRW"

    def test_krw_eth(self, adapter):
        coin, currency = adapter._parse_market("KRW-ETH")
        assert coin == "ETH"
        assert currency == "KRW"

    def test_plain_symbol_fallback(self, adapter):
        coin, currency = adapter._parse_market("BTC")
        assert coin == "BTC"
        assert currency == "KRW"


# ── _hmac_sign ────────────────────────────────────────────────────────

class TestHmacSign:
    def test_returns_hex_string(self, adapter):
        sig = adapter._hmac_sign("/info/balance", {"currency": "ALL"}, "1234567890")
        assert isinstance(sig, str)
        assert len(sig) > 0

    def test_different_params_produce_different_sigs(self, adapter):
        sig1 = adapter._hmac_sign("/info/balance", {"currency": "ALL"}, "1000")
        sig2 = adapter._hmac_sign("/info/balance", {"currency": "BTC"}, "1000")
        assert sig1 != sig2

    def test_different_nonces_produce_different_sigs(self, adapter):
        sig1 = adapter._hmac_sign("/info/balance", {"currency": "ALL"}, "1000")
        sig2 = adapter._hmac_sign("/info/balance", {"currency": "ALL"}, "2000")
        assert sig1 != sig2


# ── connect / disconnect ──────────────────────────────────────────────

class TestConnect:
    @pytest.mark.asyncio
    async def test_connect_success(self, adapter):
        mock_balance = [CryptoBalance(currency="KRW", balance=1000000.0, locked=0.0)]
        with patch.object(adapter, "get_balance", new=AsyncMock(return_value=mock_balance)):
            with patch("httpx.AsyncClient") as mock_cls:
                mock_cls.return_value = AsyncMock()
                result = await adapter.connect("acc", "sec")
        assert result is True
        assert adapter._access_key == "acc"
        assert adapter._secret_key == "sec"

    @pytest.mark.asyncio
    async def test_connect_failure(self, adapter):
        with patch.object(adapter, "get_balance", new=AsyncMock(side_effect=Exception("auth error"))):
            with patch("httpx.AsyncClient") as mock_cls:
                mock_cls.return_value = AsyncMock()
                result = await adapter.connect("bad", "creds")
        assert result is False

    @pytest.mark.asyncio
    async def test_disconnect_closes_client(self, adapter):
        mock_client = AsyncMock()
        adapter._client = mock_client
        await adapter.disconnect()
        mock_client.aclose.assert_called_once()


# ── get_ticker ────────────────────────────────────────────────────────

class TestGetTicker:
    @pytest.mark.asyncio
    async def test_returns_ticker(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "status": "0000",
            "data": {
                "closing_price": "95000000",
                "opening_price": "94000000",
                "max_price": "96000000",
                "min_price": "93000000",
                "prev_closing_price": "94500000",
                "fluctate_rate_24H": "1.5",
                "units_traded_24H": "1234.56",
                "acc_trade_value_24H": "117300000000",
                "date": "1711500000000",
            }
        }
        mock_client.get = AsyncMock(return_value=mock_resp)
        ticker = await adapter.get_ticker("KRW-BTC")
        assert isinstance(ticker, CryptoTicker)
        assert ticker.market == "KRW-BTC"
        assert ticker.trade_price == 95000000.0
        assert ticker.high_price == 96000000.0
        assert abs(ticker.change_rate - 0.015) < 1e-6

    @pytest.mark.asyncio
    async def test_ticker_url_contains_coin(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"data": {}}
        mock_client.get = AsyncMock(return_value=mock_resp)
        await adapter.get_ticker("KRW-ETH")
        call_url = mock_client.get.call_args[0][0]
        assert "ETH_KRW" in call_url


# ── get_tickers (여러 종목 한 번에) ──────────────────────────────────

class TestGetTickers:
    """★한 요청으로 여러 종목★ 예전에는 종목마다 한 번씩 두드렸다.

    2026-09-11 실측 — 빗썸 공개 API 로 8종을 따로 부르면 8요청·1.25초,
    `/public/ticker/ALL_KRW` 한 번이면 1요청·0.21초였다. 목록 시세는 5초마다
    도는 폴링이라 고객 한 명이 1분에 96번 두드리고 있었다.
    """

    ALL = {
        "status": "0000",
        "data": {
            "BTC": {
                "closing_price": "95000000", "opening_price": "94000000",
                "max_price": "96000000", "min_price": "93000000",
                "prev_closing_price": "94500000", "fluctate_rate_24H": "1.5",
                "units_traded_24H": "1234.56", "acc_trade_value_24H": "117300000000",
            },
            "ETH": {
                "closing_price": "3300000", "opening_price": "3200000",
                "max_price": "3350000", "min_price": "3150000",
                "prev_closing_price": "3250000", "fluctate_rate_24H": "-2.0",
                "units_traded_24H": "10", "acc_trade_value_24H": "33000000000",
            },
            "date": "1711500000000",
        },
    }

    @staticmethod
    def _client(adapter, payload):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = payload
        adapter._client.get = AsyncMock(return_value=mock_resp)
        return adapter._client

    @pytest.mark.asyncio
    async def test_한_번만_두드린다(self, connected_adapter):
        adapter, _ = connected_adapter
        client = self._client(adapter, self.ALL)
        await adapter.get_tickers(["KRW-BTC", "KRW-ETH"])
        assert client.get.await_count == 1
        assert "ALL_KRW" in client.get.call_args[0][0]

    @pytest.mark.asyncio
    async def test_물은_종목만_돌려준다(self, connected_adapter):
        adapter, _ = connected_adapter
        self._client(adapter, self.ALL)
        got = await adapter.get_tickers(["KRW-BTC"])
        assert list(got) == ["KRW-BTC"]

    @pytest.mark.asyncio
    async def test_값이_단일_조회와_같다(self, connected_adapter):
        """★두 갈래가 서로 다른 말을 하면 안 된다★ 파싱은 한 벌이다."""
        adapter, _ = connected_adapter
        self._client(adapter, self.ALL)
        bulk = (await adapter.get_tickers(["KRW-BTC"]))["KRW-BTC"]
        self._client(adapter, {"status": "0000", "data": dict(
            self.ALL["data"]["BTC"], date="1711500000000")})
        single = await adapter.get_ticker("KRW-BTC")
        assert bulk == single

    @pytest.mark.asyncio
    async def test_없는_종목은_빈_칸을_지어내지_않는다(self, connected_adapter):
        """§178 — 거래소에 없는 종목에 ₩0 을 시세라고 붙이지 않는다."""
        adapter, _ = connected_adapter
        self._client(adapter, self.ALL)
        got = await adapter.get_tickers(["KRW-BTC", "KRW-LTC"])
        assert "KRW-LTC" not in got
        assert got["KRW-BTC"].trade_price == 95000000.0

    @pytest.mark.asyncio
    async def test_date_는_응답_맨_위의_것을_쓴다(self, connected_adapter):
        adapter, _ = connected_adapter
        self._client(adapter, self.ALL)
        got = await adapter.get_tickers(["KRW-BTC"])
        assert got["KRW-BTC"].timestamp == 1711500000000

    @pytest.mark.asyncio
    async def test_기준통화가_섞이면_종목별로_돌아간다(self, connected_adapter):
        """ALL 은 한 통화만 준다 — 섞이면 기본 구현(종목별)이 맡는다."""
        adapter, _ = connected_adapter
        calls = []

        async def fake_get_ticker(market):
            calls.append(market)
            return CryptoTicker(market=market, trade_price=1.0)

        adapter.get_ticker = fake_get_ticker
        got = await adapter.get_tickers(["KRW-BTC", "BTC-ETH"])
        assert sorted(calls) == ["BTC-ETH", "KRW-BTC"]
        assert sorted(got) == ["BTC-ETH", "KRW-BTC"]

    @pytest.mark.asyncio
    async def test_한_종목이_터져도_나머지는_나간다(self, connected_adapter):
        """기본 구현(종목별) 갈래의 종전 판단 — 하나가 터져도 목록은 산다."""
        adapter, _ = connected_adapter

        async def fake_get_ticker(market):
            if market == "BTC-ETH":
                raise RuntimeError("boom")
            return CryptoTicker(market=market, trade_price=1.0)

        adapter.get_ticker = fake_get_ticker
        got = await adapter.get_tickers(["KRW-BTC", "BTC-ETH"])
        assert list(got) == ["KRW-BTC"]


# ── get_orderbook ─────────────────────────────────────────────────────

class TestGetOrderbook:
    @pytest.mark.asyncio
    async def test_returns_orderbook(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "data": {
                "timestamp": "1711500000000",
                "asks": [{"price": "95100000", "quantity": "0.5"}],
                "bids": [{"price": "94900000", "quantity": "1.2"}],
            }
        }
        mock_client.get = AsyncMock(return_value=mock_resp)
        ob = await adapter.get_orderbook("KRW-BTC")
        assert isinstance(ob, CryptoOrderbook)
        assert ob.market == "KRW-BTC"
        assert len(ob.orderbook_units) == 1
        assert ob.orderbook_units[0].ask_price == 95100000.0
        assert ob.orderbook_units[0].bid_price == 94900000.0

    @pytest.mark.asyncio
    async def test_orderbook_unequal_depth(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "data": {
                "timestamp": "0",
                "asks": [
                    {"price": "95100000", "quantity": "0.5"},
                    {"price": "95200000", "quantity": "0.3"},
                ],
                "bids": [{"price": "94900000", "quantity": "1.0"}],
            }
        }
        mock_client.get = AsyncMock(return_value=mock_resp)
        ob = await adapter.get_orderbook("KRW-BTC")
        # max(2, 1) = 2 units, second unit has empty bid
        assert len(ob.orderbook_units) == 2
        assert ob.orderbook_units[1].bid_price == 0.0


# ── get_balance ───────────────────────────────────────────────────────

class TestGetBalance:
    @pytest.mark.asyncio
    async def test_single_currency(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "status": "0000",
            "data": {
                "total_krw": "1000000",
                "available_krw": "800000",
                "xcoin_last_krw": "0",
            }
        }
        mock_client.post = AsyncMock(return_value=mock_resp)
        balances = await adapter.get_balance("KRW")
        assert len(balances) == 1
        assert balances[0].currency == "KRW"
        assert balances[0].balance == 1000000.0
        assert balances[0].locked == 200000.0

    @pytest.mark.asyncio
    async def test_all_currencies(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "status": "0000",
            "data": {
                "available_krw": "800000",
                "total_krw": "1000000",
                "available_btc": "0.1",
                "total_btc": "0.15",
                "xcoin_last_krw": "0",
                "xcoin_last_btc": "95000000",
            }
        }
        mock_client.post = AsyncMock(return_value=mock_resp)
        balances = await adapter.get_balance("ALL")
        currencies = {b.currency for b in balances}
        assert "KRW" in currencies
        assert "BTC" in currencies

    # ── 실패를 성공으로 읽지 않는다 (§178) ─────────────────────────────
    #   빗썸은 인증이 틀려도 HTTP 200 을 준다. 본문 status 를 안 보면 `data` 가 비어
    #   「잔고 0원 조회 성공」이 되고, 연결 테스트가 「실계좌 확인」이라 적어 버린다.

    def _fail_post(self, mock_client, status, message=""):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()   # 빗썸은 200 이라 아무것도 안 걸린다
        mock_resp.json.return_value = {"status": status, "message": message}
        mock_client.post = AsyncMock(return_value=mock_resp)

    @pytest.mark.asyncio
    async def test_키_거부는_빈_잔고가_아니라_예외다(self, connected_adapter):
        adapter, mock_client = connected_adapter
        self._fail_post(mock_client, "5300", "Invalid Apikey")
        with pytest.raises(BithumbAPIError) as ei:
            await adapter.get_balance()
        assert ei.value.status == "5300"
        assert ei.value.is_auth_rejected is True

    @pytest.mark.asyncio
    async def test_단일_통화_조회도_같다(self, connected_adapter):
        """'KRW' 갈래는 ₩0 짜리 잔고를 지어내고 있었다 — 이쪽도 예외여야 한다."""
        adapter, mock_client = connected_adapter
        self._fail_post(mock_client, "5300", "Invalid Apikey")
        with pytest.raises(BithumbAPIError):
            await adapter.get_balance("KRW")

    @pytest.mark.asyncio
    async def test_모르는_실패코드는_키_탓으로_돌리지_않는다(self, connected_adapter):
        """★거꾸로 틀리면 키가 멀쩡한 고객이 계좌를 못 만든다★"""
        adapter, mock_client = connected_adapter
        for code in ("5100", "5400", "5900"):
            self._fail_post(mock_client, code, "server said no")
            with pytest.raises(BithumbAPIError) as ei:
                await adapter.get_balance()
            assert ei.value.is_auth_rejected is False, code

    @pytest.mark.asyncio
    async def test_거래소가_한_말은_예외에_남는다(self, connected_adapter):
        adapter, mock_client = connected_adapter
        self._fail_post(mock_client, "5300", "Invalid Apikey")
        with pytest.raises(BithumbAPIError) as ei:
            await adapter.get_balance()
        assert "5300" in str(ei.value) and "Invalid Apikey" in str(ei.value)


# ── _make_jwt_v2 (Open API 2.0) ──────────────────────────────────────

class TestMakeJwtV2:
    def test_returns_string(self, adapter):
        token = adapter._make_jwt_v2()
        assert isinstance(token, str)
        assert len(token) > 0

    def test_with_query_params(self, adapter):
        token = adapter._make_jwt_v2({"market": "KRW-BTC"})
        assert isinstance(token, str)
        assert len(token) > 0

    def test_tokens_are_unique(self, adapter):
        t1 = adapter._make_jwt_v2()
        t2 = adapter._make_jwt_v2()
        # nonce(uuid4)가 다르므로 토큰이 달라야 함
        assert t1 != t2


# ── get_trading_fee (Open API 2.0 — JWT) ─────────────────────────────

class TestGetTradingFee:
    @pytest.mark.asyncio
    async def test_parses_bid_ask_fee(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"bid_fee": "0.0025", "ask_fee": "0.0025"}
        mock_client.get = AsyncMock(return_value=mock_resp)

        fee = await adapter.get_trading_fee("KRW-BTC")
        assert fee["bid_fee"] == pytest.approx(0.0025)
        assert fee["ask_fee"] == pytest.approx(0.0025)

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
        mock_resp.json.return_value = {"bid_fee": "2.0", "ask_fee": "-0.5"}
        mock_client.get = AsyncMock(return_value=mock_resp)

        fee = await adapter.get_trading_fee("KRW-BTC")
        assert fee["bid_fee"] is None
        assert fee["ask_fee"] is None

    @pytest.mark.asyncio
    async def test_sends_bearer_auth_header(self, connected_adapter):
        """구버전(`Api-Key`/`Api-Sign`)이 아니라 ★새 JWT Bearer★ 를 보낸다."""
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"bid_fee": "0.0025", "ask_fee": "0.0025"}
        mock_client.get = AsyncMock(return_value=mock_resp)

        await adapter.get_trading_fee("KRW-BTC")
        call_kwargs = mock_client.get.call_args
        headers = call_kwargs.kwargs["headers"]
        assert "Authorization" in headers
        assert headers["Authorization"].startswith("Bearer ")
        assert "Api-Key" not in headers

    @pytest.mark.asyncio
    async def test_calls_v1_orders_chance(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"bid_fee": "0.0025", "ask_fee": "0.0025"}
        mock_client.get = AsyncMock(return_value=mock_resp)

        await adapter.get_trading_fee("KRW-BTC")
        call_args = mock_client.get.call_args
        assert call_args.args[0].endswith("/v1/orders/chance")
        assert call_args.kwargs["params"] == {"market": "KRW-BTC"}


# ── buy / sell ────────────────────────────────────────────────────────

class TestOrders:
    def _mock_post(self, mock_client, success=True, order_id="ORD001"):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "status": "0000" if success else "5100",
            "message": "OK" if success else "Bad request",
            "data": {"order_id": order_id},
        }
        mock_client.post = AsyncMock(return_value=mock_resp)

    @pytest.mark.asyncio
    async def test_buy_market_success(self, connected_adapter):
        adapter, mock_client = connected_adapter
        self._mock_post(mock_client, order_id="BUY001")
        result = await adapter.buy_market("KRW-BTC", 100000.0)
        assert isinstance(result, CryptoOrderResult)
        assert result.success is True
        assert result.order_id == "BUY001"

    @pytest.mark.asyncio
    async def test_buy_limit_success(self, connected_adapter):
        adapter, mock_client = connected_adapter
        self._mock_post(mock_client, order_id="LMT001")
        result = await adapter.buy_limit("KRW-BTC", 94000000.0, 0.001)
        assert result.success is True
        assert result.order_id == "LMT001"

    @pytest.mark.asyncio
    async def test_sell_market_success(self, connected_adapter):
        adapter, mock_client = connected_adapter
        self._mock_post(mock_client, order_id="SELL001")
        result = await adapter.sell_market("KRW-BTC", 0.001)
        assert result.success is True

    @pytest.mark.asyncio
    async def test_sell_limit_success(self, connected_adapter):
        adapter, mock_client = connected_adapter
        self._mock_post(mock_client, order_id="SLMT001")
        result = await adapter.sell_limit("KRW-BTC", 96000000.0, 0.001)
        assert result.success is True

    @pytest.mark.asyncio
    async def test_place_order_failure_status(self, connected_adapter):
        adapter, mock_client = connected_adapter
        self._mock_post(mock_client, success=False)
        result = await adapter.buy_market("KRW-BTC", 100000.0)
        assert result.success is False

    @pytest.mark.asyncio
    async def test_place_order_exception(self, connected_adapter):
        """★계약을 뒤집었다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴²ⓐ″)★ 종전에는 예외 원문이 그대로
        고객 화면(200 + `ok:false` 의 `message`)에 나가는 것을 못박고 있었다."""
        adapter, mock_client = connected_adapter
        mock_client.post = AsyncMock(side_effect=Exception("network error"))
        result = await adapter.buy_market("KRW-BTC", 100000.0)
        assert result.success is False
        assert "network error" not in result.message
        assert ORDER_ERROR_TAIL in result.message

    @pytest.mark.asyncio
    async def test_place_order_timeout_is_not_called_a_failure(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_client.post = AsyncMock(side_effect=asyncio.TimeoutError())
        result = await adapter.buy_market("KRW-BTC", 100000.0)
        assert result.success is False
        assert ORDER_ERROR_TAIL in result.message


# ── cancel_order ──────────────────────────────────────────────────────

class TestCancelOrder:
    @pytest.mark.asyncio
    async def test_cancel_success(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"status": "0000", "message": "OK", "data": {}}
        mock_client.post = AsyncMock(return_value=mock_resp)
        result = await adapter.cancel_order("ORD001", market="KRW-BTC", side="bid")
        assert result.success is True
        assert result.order_id == "ORD001"

    @pytest.mark.asyncio
    async def test_cancel_failure_status(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"status": "5100", "message": "bad", "data": {}}
        mock_client.post = AsyncMock(return_value=mock_resp)
        result = await adapter.cancel_order("BAD", market="KRW-BTC", side="ask")
        assert result.success is False

    @pytest.mark.asyncio
    async def test_cancel_exception(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_client.post = AsyncMock(side_effect=Exception("timeout"))
        result = await adapter.cancel_order("ORD999")
        assert result.success is False
        assert "timeout" in result.message


# ── get_open_orders ───────────────────────────────────────────────────

class TestGetOpenOrders:
    @pytest.mark.asyncio
    async def test_returns_open_orders(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "status": "0000",
            "data": [
                {
                    "order_id": "111",
                    "type": "bid",
                    "price": "94000000",
                    "units": "0.01",
                    "units_remaining": "0.01",
                    "order_date": "1711500000000",
                }
            ]
        }
        mock_client.post = AsyncMock(return_value=mock_resp)
        orders = await adapter.get_open_orders("KRW-BTC")
        assert len(orders) == 1
        assert orders[0].order_id == "111"
        assert orders[0].side == "bid"
        assert orders[0].price == 94000000.0

    @pytest.mark.asyncio
    async def test_open_orders_empty(self, connected_adapter):
        adapter, mock_client = connected_adapter
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"status": "0000", "data": []}
        mock_client.post = AsyncMock(return_value=mock_resp)
        orders = await adapter.get_open_orders("KRW-BTC")
        assert orders == []

    # ── 「모른다」를 «0건» 이라 말하지 않는다 (§178) ────────────────────
    #   그리드 전략은 «목록에서 사라진 주문 = 체결» 로 읽어 반대편 주문을 실제로
    #   낸다. 조회가 실패했는데 빈 목록을 돌려주면 **전부 체결됐다** 고 읽혀
    #   실돈 주문이 나간다. 그래서 이 함수는 모를 때 조용히 [] 를 주지 않는다.

    def _fail_post(self, mock_client, status, message=""):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()   # 빗썸은 200 이라 아무것도 안 걸린다
        mock_resp.json.return_value = {"status": status, "message": message}
        mock_client.post = AsyncMock(return_value=mock_resp)

    @pytest.mark.asyncio
    async def test_키_거부는_미체결_0건이_아니라_예외다(self, connected_adapter):
        adapter, mock_client = connected_adapter
        self._fail_post(mock_client, "5300", "Invalid Apikey")
        with pytest.raises(BithumbAPIError) as ei:
            await adapter.get_open_orders("KRW-BTC")
        assert ei.value.status == "5300"
        assert ei.value.is_auth_rejected is True

    @pytest.mark.asyncio
    async def test_모르는_실패코드도_0건이_아니다(self, connected_adapter):
        """키 탓으로 «단정» 은 안 하지만, 빈 목록으로 읽지도 않는다."""
        adapter, mock_client = connected_adapter
        for code in ("5100", "5400", "5900"):
            self._fail_post(mock_client, code, "server said no")
            with pytest.raises(BithumbAPIError) as ei:
                await adapter.get_open_orders("KRW-BTC")
            assert ei.value.is_auth_rejected is False, code

    @pytest.mark.asyncio
    async def test_자료_없음_안내는_진짜_빈_목록이다(self, connected_adapter):
        """★거꾸로 틀리면 멀쩡한 고객의 그리드가 매 주기 멈춘다★

        5600 은 빗썸의 «CUSTOM NOTICE» 로, 조회 계열에서 「거래 체결 내역이
        존재하지 않습니다」가 이 코드로 온다 — 실패가 아니라 0건이다.
        """
        adapter, mock_client = connected_adapter
        self._fail_post(mock_client, "5600", "거래 체결 내역이 존재하지 않습니다.")
        assert await adapter.get_open_orders("KRW-BTC") == []

    @pytest.mark.asyncio
    async def test_못_닿으면_예외가_그대로_올라간다(self, connected_adapter):
        """종전에는 network 오류를 삼키고 [] 를 돌려주었다 — 업비트와 달랐다."""
        adapter, mock_client = connected_adapter
        mock_client.post = AsyncMock(side_effect=Exception("network"))
        with pytest.raises(Exception, match="network"):
            await adapter.get_open_orders("KRW-BTC")
