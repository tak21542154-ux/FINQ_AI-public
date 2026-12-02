"""
CoinoneAdapter 단위 테스트

테스트 항목:
1. _parse_market — 마켓 코드 파싱
2. _make_payload — payload 인코딩
3. _sign — HMAC-SHA512 서명
4. get_ticker — 시세 조회 (Mock)
5. get_orderbook — 호가창 조회 (Mock)
6. get_balance — 잔고 조회 (Mock)
7. buy_market / buy_limit — 매수 (Mock)
8. sell_market / sell_limit — 매도 (Mock)
9. cancel_order — 주문 취소 (Mock)
10. get_open_orders — 미체결 주문 목록 (Mock)
11. get_crypto_exchange 팩토리 — coinone 반환
"""

import base64
import json
import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from app.adapters.coinone_adapter import CoinoneAdapter


# ──────────────────────────────────────────────────────────────────────────────
# Fixtures
# ──────────────────────────────────────────────────────────────────────────────

@pytest.fixture
def adapter():
    a = CoinoneAdapter()
    a._access_token = "test_access"
    a._secret_key = "testsecret"
    a._client = MagicMock()
    return a


# ──────────────────────────────────────────────────────────────────────────────
# 1. _parse_market
# ──────────────────────────────────────────────────────────────────────────────

class TestParseMarket:
    # 2026-07 v2.1 리라이트: _parse_market 는 (quote, target) 튜플(대문자)을 반환한다.
    # (구버전은 target 소문자 문자열이었음.) 어댑터가 quote_currency/target_currency 를
    # 분리 전송하는 v2.1 규격에 맞춘 시그니처 변경.
    def test_krw_btc(self, adapter):
        assert adapter._parse_market("KRW-BTC") == ("KRW", "BTC")

    def test_krw_eth(self, adapter):
        assert adapter._parse_market("KRW-ETH") == ("KRW", "ETH")

    def test_single_symbol_defaults_quote_krw(self, adapter):
        """분리 불가능한 단일 심볼은 quote=KRW 로 간주, target 대문자."""
        assert adapter._parse_market("btc") == ("KRW", "BTC")

    def test_krw_xrp(self, adapter):
        assert adapter._parse_market("KRW-XRP") == ("KRW", "XRP")


# ──────────────────────────────────────────────────────────────────────────────
# 2. _make_payload
# ──────────────────────────────────────────────────────────────────────────────

class TestMakePayload:
    def test_payload_is_base64(self, adapter):
        encoded = adapter._make_payload({"currency": "btc"})
        # base64 디코딩 가능 여부
        decoded = base64.b64decode(encoded)
        data = json.loads(decoded)
        assert data["access_token"] == "test_access"
        assert "nonce" in data
        assert data["currency"] == "btc"

    def test_payload_contains_nonce(self, adapter):
        # v2.1: nonce 는 UUID v4 문자열(밀리초 timestamp 아님).
        import uuid as _uuid
        encoded = adapter._make_payload({})
        decoded = json.loads(base64.b64decode(encoded))
        nonce = decoded["nonce"]
        # UUID 로 파싱 가능해야 한다
        assert str(_uuid.UUID(nonce)) == nonce


# ──────────────────────────────────────────────────────────────────────────────
# 3. _sign
# ──────────────────────────────────────────────────────────────────────────────

class TestSign:
    def test_sign_returns_hex_string(self, adapter):
        payload = adapter._make_payload({"test": "value"})
        sig = adapter._sign(payload)
        # 16진수 문자열 (SHA512 = 128자)
        assert len(sig) == 128
        assert all(c in "0123456789abcdef" for c in sig)

    def test_sign_deterministic(self, adapter):
        """같은 payload → 같은 서명"""
        payload = base64.b64encode(b'{"fixed": "data"}').decode()
        sig1 = adapter._sign(payload)
        sig2 = adapter._sign(payload)
        assert sig1 == sig2


# ──────────────────────────────────────────────────────────────────────────────
# 4. get_ticker
# ──────────────────────────────────────────────────────────────────────────────

class TestGetTicker:
    @pytest.mark.asyncio
    async def test_get_ticker_basic(self, adapter):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        # v2.1: GET /public/v2/ticker_new/{quote}/{target} → {"tickers":[{...}]}
        # 24h 거래량 필드는 target_volume.
        mock_resp.json.return_value = {
            "server_time": 1710000000000,
            "tickers": [{
                "last": "85000000",
                "first": "84000000",
                "high": "86000000",
                "low": "83000000",
                "yesterday_last": "84500000",
                "target_volume": "100.5",
                "quote_volume": "8500000000",
            }],
        }
        adapter._client.get = AsyncMock(return_value=mock_resp)

        ticker = await adapter.get_ticker("KRW-BTC")

        assert ticker.market == "KRW-BTC"
        assert ticker.trade_price == 85_000_000.0
        assert ticker.opening_price == 84_000_000.0
        assert ticker.high_price == 86_000_000.0
        assert ticker.low_price == 83_000_000.0
        assert ticker.acc_trade_volume_24h == 100.5

    @pytest.mark.asyncio
    async def test_get_ticker_change_rate_positive(self, adapter):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "server_time": 0,
            "tickers": [{
                "last": "110",
                "yesterday_last": "100",
                "first": "100",
                "high": "115",
                "low": "99",
                "target_volume": "50",
            }],
        }
        adapter._client.get = AsyncMock(return_value=mock_resp)

        ticker = await adapter.get_ticker("KRW-ETH")
        assert abs(ticker.change_rate - 0.1) < 0.001  # +10%


# ──────────────────────────────────────────────────────────────────────────────
# 4-1. get_tickers — 여러 종목 한 번에
# ──────────────────────────────────────────────────────────────────────────────

class TestGetTickers:
    """★한 요청으로 여러 종목★ 예전에는 종목마다 한 번씩 두드렸다.

    2026-09-11 실측 — 코인원 전체 조회(`/public/v2/ticker_new/KRW`)는 364종을
    0.17초에 준다. 목록 시세는 5초마다 도는 폴링이라, 종목별 호출은 고객 한 명이
    1분에 거래소를 종목수×12 번 두드리게 만든다.
    """

    ALL = {
        "result": "success",
        "server_time": 1710000000000,
        "tickers": [
            {"target_currency": "btc", "last": "85000000", "first": "84000000",
             "high": "86000000", "low": "83000000", "yesterday_last": "84500000",
             "target_volume": "100.5", "quote_volume": "8500000000"},
            {"target_currency": "eth", "last": "3300000", "first": "3200000",
             "high": "3350000", "low": "3150000", "yesterday_last": "3250000",
             "target_volume": "10", "quote_volume": "33000000000"},
        ],
    }

    @staticmethod
    def _client(adapter, payload):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = payload
        adapter._client.get = AsyncMock(return_value=mock_resp)
        return adapter._client

    @pytest.mark.asyncio
    async def test_한_번만_두드린다(self, adapter):
        client = self._client(adapter, self.ALL)
        await adapter.get_tickers(["KRW-BTC", "KRW-ETH"])
        assert client.get.await_count == 1
        assert client.get.call_args[0][0].endswith("/public/v2/ticker_new/KRW")

    @pytest.mark.asyncio
    async def test_어제_종가를_함께_받는다(self, adapter):
        """`additional_data=true` 가 없으면 `yesterday_last` 가 안 와서
        등락률이 «당일 시가 대비»로 조용히 바뀐다 — 단일 조회와 달라진다."""
        client = self._client(adapter, self.ALL)
        await adapter.get_tickers(["KRW-BTC"])
        assert client.get.call_args.kwargs["params"] == {"additional_data": "true"}

    @pytest.mark.asyncio
    async def test_값이_단일_조회와_같다(self, adapter):
        """★두 갈래가 서로 다른 말을 하면 안 된다★ 파싱은 한 벌이다."""
        self._client(adapter, self.ALL)
        bulk = (await adapter.get_tickers(["KRW-BTC"]))["KRW-BTC"]
        self._client(adapter, {"server_time": 1710000000000,
                               "tickers": [self.ALL["tickers"][0]]})
        single = await adapter.get_ticker("KRW-BTC")
        assert bulk == single

    @pytest.mark.asyncio
    async def test_없는_종목은_빈_칸을_지어내지_않는다(self, adapter):
        """§178 — 거래소에 없는 종목에 ₩0 을 시세라고 붙이지 않는다."""
        self._client(adapter, self.ALL)
        got = await adapter.get_tickers(["KRW-BTC", "KRW-LTC"])
        assert "KRW-LTC" not in got
        assert got["KRW-BTC"].trade_price == 85_000_000.0

    @pytest.mark.asyncio
    async def test_기준통화가_섞이면_종목별로_돌아간다(self, adapter):
        from app.adapters.crypto_base import CryptoTicker
        calls = []

        async def fake_get_ticker(market):
            calls.append(market)
            return CryptoTicker(market=market, trade_price=1.0)

        adapter.get_ticker = fake_get_ticker
        got = await adapter.get_tickers(["KRW-BTC", "USDT-ETH"])
        assert sorted(calls) == ["KRW-BTC", "USDT-ETH"]
        assert sorted(got) == ["KRW-BTC", "USDT-ETH"]


# ──────────────────────────────────────────────────────────────────────────────
# 5. get_orderbook
# ──────────────────────────────────────────────────────────────────────────────

class TestGetOrderbook:
    @pytest.mark.asyncio
    async def test_get_orderbook_units(self, adapter):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        # v2.1: {"asks":[{price,qty}], "bids":[{price,qty}]} (복수형)
        mock_resp.json.return_value = {
            "asks": [{"price": "85100000", "qty": "0.5"}],
            "bids": [{"price": "85000000", "qty": "1.0"}],
            "timestamp": "1710000000000",
        }
        adapter._client.get = AsyncMock(return_value=mock_resp)

        ob = await adapter.get_orderbook("KRW-BTC")

        assert ob.market == "KRW-BTC"
        assert len(ob.orderbook_units) == 1
        assert ob.orderbook_units[0].ask_price == 85_100_000.0
        assert ob.orderbook_units[0].bid_price == 85_000_000.0
        assert ob.orderbook_units[0].ask_size == 0.5
        assert ob.orderbook_units[0].bid_size == 1.0

    @pytest.mark.asyncio
    async def test_get_orderbook_empty(self, adapter):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"ask": [], "bid": [], "timestamp": "0"}
        adapter._client.get = AsyncMock(return_value=mock_resp)

        ob = await adapter.get_orderbook("KRW-BTC")
        assert ob.orderbook_units == []


# ──────────────────────────────────────────────────────────────────────────────
# 6. get_balance
# ──────────────────────────────────────────────────────────────────────────────

class TestGetBalance:
    @pytest.mark.asyncio
    async def test_get_balance_returns_list(self, adapter):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        # v2.1: {"result":"success","balances":[{currency,available,limit,average_price}]}
        mock_resp.json.return_value = {
            "result": "success",
            "error_code": "0",
            "balances": [
                {"currency": "KRW", "available": "500000", "limit": "0"},
                {"currency": "BTC", "available": "0.5", "limit": "0.1"},
            ],
        }
        adapter._client.post = AsyncMock(return_value=mock_resp)

        balances = await adapter.get_balance()

        coins = {b.currency for b in balances}
        assert "KRW" in coins
        assert "BTC" in coins

    @pytest.mark.asyncio
    async def test_get_balance_locked_calculated(self, adapter):
        """v2.1: locked = limit(주문에 묶인 잔고), balance = available + limit."""
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "result": "success",
            "balances": [{"currency": "BTC", "available": "0.3", "limit": "0.2"}],
        }
        adapter._client.post = AsyncMock(return_value=mock_resp)

        balances = await adapter.get_balance()
        btc = next(b for b in balances if b.currency == "BTC")
        assert abs(btc.locked - 0.2) < 1e-9
        assert abs(btc.balance - 0.5) < 1e-9

    @pytest.mark.asyncio
    async def test_get_balance_currency_filter(self, adapter):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "result": "success",
            "balances": [
                {"currency": "BTC", "available": "0.1", "limit": "0"},
                {"currency": "ETH", "available": "1.0", "limit": "0"},
            ],
        }
        adapter._client.post = AsyncMock(return_value=mock_resp)

        balances = await adapter.get_balance(currency="BTC")
        assert all(b.currency == "BTC" for b in balances)
        assert len(balances) == 1


# ──────────────────────────────────────────────────────────────────────────────
# 6-1. get_trading_fee (2026-10-18, BACKLOG ⓨ-2 — POST /v2.1/account/trade_fee)
# ──────────────────────────────────────────────────────────────────────────────

class TestGetTradingFee:
    @pytest.mark.asyncio
    async def test_matching_pair_returns_taker(self, adapter):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "result": "success",
            "error_code": "0",
            "fee_rates": [
                {"quote_currency": "KRW", "target_currency": "ETH", "maker": "0.001", "taker": "0.002"},
                {"quote_currency": "KRW", "target_currency": "BTC", "maker": "0.0015", "taker": "0.0025"},
            ],
        }
        adapter._client.post = AsyncMock(return_value=mock_resp)

        fee = await adapter.get_trading_fee("KRW-BTC")
        assert fee["bid_fee"] == pytest.approx(0.0025)
        assert fee["ask_fee"] == pytest.approx(0.0025)

    @pytest.mark.asyncio
    async def test_no_matching_pair_is_none(self, adapter):
        """모르는 쌍을 아는 척하지 않는다 — §178."""
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "result": "success",
            "fee_rates": [
                {"quote_currency": "KRW", "target_currency": "ETH", "maker": "0.001", "taker": "0.001"},
            ],
        }
        adapter._client.post = AsyncMock(return_value=mock_resp)

        fee = await adapter.get_trading_fee("KRW-BTC")
        assert fee["bid_fee"] is None
        assert fee["ask_fee"] is None

    @pytest.mark.asyncio
    async def test_api_failure_is_none(self, adapter):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"result": "error", "error_code": "4"}
        adapter._client.post = AsyncMock(return_value=mock_resp)

        fee = await adapter.get_trading_fee("KRW-BTC")
        assert fee["bid_fee"] is None
        assert fee["ask_fee"] is None

    @pytest.mark.asyncio
    async def test_out_of_range_value_is_none(self, adapter):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "result": "success",
            "fee_rates": [
                {"quote_currency": "KRW", "target_currency": "BTC", "maker": "0.001", "taker": "1.5"},
            ],
        }
        adapter._client.post = AsyncMock(return_value=mock_resp)

        fee = await adapter.get_trading_fee("KRW-BTC")
        assert fee["bid_fee"] is None
        assert fee["ask_fee"] is None


# ──────────────────────────────────────────────────────────────────────────────
# 7. buy_market / buy_limit
# ──────────────────────────────────────────────────────────────────────────────

class TestBuyOrders:
    @pytest.mark.asyncio
    async def test_buy_market_success(self, adapter):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        # v2.1: 성공 응답은 {result:success, order_id:...}
        mock_resp.json.return_value = {"result": "success", "order_id": "ORD001"}
        adapter._client.post = AsyncMock(return_value=mock_resp)

        result = await adapter.buy_market("KRW-BTC", 100_000)

        assert result.success is True
        assert result.order_id == "ORD001"
        assert result.side == "bid"

    @pytest.mark.asyncio
    async def test_buy_limit_success(self, adapter):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"result": "success", "order_id": "ORD002"}
        adapter._client.post = AsyncMock(return_value=mock_resp)

        result = await adapter.buy_limit("KRW-BTC", 85_000_000, 0.001)

        assert result.success is True
        assert result.order_id == "ORD002"

    @pytest.mark.asyncio
    async def test_buy_market_failure(self, adapter):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"result": "error", "errorCode": "4015"}
        adapter._client.post = AsyncMock(return_value=mock_resp)

        result = await adapter.buy_market("KRW-BTC", 50_000)
        assert result.success is False


# ──────────────────────────────────────────────────────────────────────────────
# 8. sell_market / sell_limit
# ──────────────────────────────────────────────────────────────────────────────

class TestSellOrders:
    @pytest.mark.asyncio
    async def test_sell_market_success(self, adapter):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"result": "success", "orderId": "ORD003"}
        adapter._client.post = AsyncMock(return_value=mock_resp)

        result = await adapter.sell_market("KRW-ETH", 0.5)

        assert result.success is True
        assert result.side == "ask"

    @pytest.mark.asyncio
    async def test_sell_limit_success(self, adapter):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"result": "success", "order_id": "ORD004"}
        adapter._client.post = AsyncMock(return_value=mock_resp)

        result = await adapter.sell_limit("KRW-ETH", 4_000_000, 0.1)
        assert result.success is True
        assert result.order_id == "ORD004"


# ──────────────────────────────────────────────────────────────────────────────
# 9. cancel_order
# ──────────────────────────────────────────────────────────────────────────────

class TestCancelOrder:
    @pytest.mark.asyncio
    async def test_cancel_order_success(self, adapter):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"result": "success"}
        adapter._client.post = AsyncMock(return_value=mock_resp)

        result = await adapter.cancel_order("ORD001", "KRW-BTC", "bid")

        assert result.success is True
        assert result.order_id == "ORD001"
        assert result.state == "cancel"

    @pytest.mark.asyncio
    async def test_cancel_order_ask_side(self, adapter):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"result": "success"}
        adapter._client.post = AsyncMock(return_value=mock_resp)

        result = await adapter.cancel_order("ORD002", "KRW-ETH", "ask")
        assert result.success is True

    @pytest.mark.asyncio
    async def test_cancel_order_exception_handled(self, adapter):
        adapter._client.post = AsyncMock(side_effect=Exception("network error"))

        result = await adapter.cancel_order("ORD_BAD", "KRW-BTC")
        assert result.success is False
        assert "network error" in result.message


# ──────────────────────────────────────────────────────────────────────────────
# 10. get_open_orders
# ──────────────────────────────────────────────────────────────────────────────

class TestGetOpenOrders:
    @pytest.mark.asyncio
    async def test_get_open_orders_list(self, adapter):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        # v2.1: {"active_orders":[{order_id, side:BUY/SELL, type, price,
        #        original_qty, remain_qty, ordered_at}]}
        mock_resp.json.return_value = {
            "result": "success",
            "active_orders": [
                {
                    "order_id": "111",
                    "side": "BUY",
                    "type": "LIMIT",
                    "price": "85000000",
                    "original_qty": "0.01",
                    "remain_qty": "0.01",
                    "ordered_at": "1710000000",
                }
            ],
        }
        adapter._client.post = AsyncMock(return_value=mock_resp)

        orders = await adapter.get_open_orders("KRW-BTC")

        assert len(orders) == 1
        assert orders[0].order_id == "111"
        assert orders[0].side == "bid"
        assert orders[0].price == 85_000_000.0

    @pytest.mark.asyncio
    async def test_get_open_orders_empty(self, adapter):
        """미체결이 없는 계좌는 result=success + 빈 배열이다(공식 예시).

        종전 이 테스트는 빗썸 키(`limitOrders`)를 적고 있었다 — 코인원 응답이
        아니라, 「아무 키도 없으면 빈 목록」이라는 옛 동작을 통과시킬 뿐이었다.
        """
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"result": "success", "active_orders": []}
        adapter._client.post = AsyncMock(return_value=mock_resp)

        orders = await adapter.get_open_orders("KRW-BTC")
        assert orders == []

    @pytest.mark.asyncio
    async def test_open_orders_키도_받는다(self, adapter):
        """공식 문서의 같은 기능 라우트는 목록을 `open_orders` 로 적는다."""
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "result": "success",
            "open_orders": [{"order_id": "222", "side": "SELL", "price": "1000",
                             "original_qty": "1", "remain_qty": "1"}],
        }
        adapter._client.post = AsyncMock(return_value=mock_resp)

        orders = await adapter.get_open_orders("KRW-BTC")
        assert [o.order_id for o in orders] == ["222"]
        assert orders[0].side == "ask"

    # ── 「모른다」를 «0건» 이라 말하지 않는다 (§178) ────────────────────
    #   그리드 전략은 «목록에서 사라진 주문 = 체결» 로 읽어 반대편 주문을 실제로
    #   낸다(`coin_strategy_engine.py:324`). 조회가 실패했는데 빈 목록을 돌려주면
    #   **전부 체결됐다** 고 읽혀 실돈 주문이 나간다. 빗썸과 같은 자리다.

    def _fail_post(self, adapter, error_code, error_msg=""):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()   # 코인원은 실패도 200 이라 안 걸린다
        mock_resp.json.return_value = {
            "result": "error", "error_code": error_code, "error_msg": error_msg,
        }
        adapter._client.post = AsyncMock(return_value=mock_resp)

    @pytest.mark.asyncio
    async def test_키_거부는_미체결_0건이_아니라_예외다(self, adapter):
        self._fail_post(adapter, "12", "Invalid access token")
        with pytest.raises(RuntimeError, match="error_code=12"):
            await adapter.get_open_orders("KRW-BTC")

    @pytest.mark.asyncio
    async def test_다른_실패코드도_0건이_아니다(self, adapter):
        """코인원 에러코드표(4~3018)에는 「자료 없음」 코드가 없다 — 전부 실패다."""
        for code in ("40", "107", "405"):
            self._fail_post(adapter, code, "server said no")
            with pytest.raises(RuntimeError, match=f"error_code={code}"):
                await adapter.get_open_orders("KRW-BTC")

    @pytest.mark.asyncio
    async def test_성공인데_목록_키가_없으면_0건이_아니다(self, adapter):
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"result": "success", "error_code": "0"}
        adapter._client.post = AsyncMock(return_value=mock_resp)
        with pytest.raises(RuntimeError, match="미체결을 못 읽었다"):
            await adapter.get_open_orders("KRW-BTC")

    @pytest.mark.asyncio
    async def test_못_닿으면_예외가_그대로_올라간다(self, adapter):
        """종전에는 timeout 을 삼키고 [] 를 돌려주었다 — 업비트와 달랐다."""
        adapter._client.post = AsyncMock(side_effect=Exception("timeout"))
        with pytest.raises(Exception, match="timeout"):
            await adapter.get_open_orders("KRW-BTC")


# ──────────────────────────────────────────────────────────────────────────────
# 11. 팩토리 — get_crypto_exchange("coinone")
# ──────────────────────────────────────────────────────────────────────────────

class TestCoinoneFactory:
    def test_factory_returns_coinone_adapter(self):
        from app.adapters.crypto_factory import get_crypto_exchange
        adapter = get_crypto_exchange("coinone")
        assert isinstance(adapter, CoinoneAdapter)

    def test_factory_case_insensitive(self):
        from app.adapters.crypto_factory import get_crypto_exchange
        a1 = get_crypto_exchange("Coinone")
        a2 = get_crypto_exchange("COINONE")
        assert isinstance(a1, CoinoneAdapter)
        assert isinstance(a2, CoinoneAdapter)
