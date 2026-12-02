"""D4 — 코인원 실주문 '직전까지' 전 경로 검증 (전부 mock, 실호출 없음).

★ 이 파일의 모든 테스트는 네트워크를 절대 타지 않는다(캡처 스텁 사용).
  실주문 실행은 금지 — 회장님이 소액 1회 직접 실행하기 전, 요청 바디/서명/
  라우팅/에러 정직성을 코드 수준에서 완전 검증해 두는 것이 목적.

검증 항목:
 1) 주문 요청 바디 — 심볼 정규화(KRW- 분리/단일심볼 KRW 간주), qty/price/amount
    문자열 형식, side/type(v2.1 대문자 규격), 엔드포인트 경로
 2) v2.1 서명 헤더 — X-COINONE-PAYLOAD(base64 JSON, access_token+UUID nonce 주입),
    X-COINONE-SIGNATURE(HMAC-SHA512 hex, secret 원문), Content-Type,
    body == payload (base64 문자열 그대로 전송)
 3) 취소/미체결조회 바디 — /v2.1/order/cancel, /v2.1/order/active_orders
 4) 에러 정직성(§178) — 잔고부족/권한없음 응답 시 success=False + 원문 메시지 보존,
    HTTP 401 시 success=False + 예외 메시지 전달, 성공 판정 기본 False
 5) 엔진 라우팅 — crypto 자산군이 coinone 어댑터(buy_limit/sell_market/sell_limit)로
    라우팅되는지 (UnifiedRegistry + scheduled_strategy_engine._place_buy)
"""

import base64
import hashlib
import hmac
import json
import uuid

import httpx
import pytest
from unittest.mock import MagicMock

from app.adapters.coinone_adapter import CoinoneAdapter, REST_BASE
from app.services.order_error_text import ORDER_REJECTED_HEAD

TEST_TOKEN = "test-access-token"
TEST_SECRET = "test-secret-key"


# ──────────────────────────────────────────────────────────────────────────────
# 캡처 스텁 — 실제 네트워크 없이 요청(url/content/headers)을 기록하고 응답 반환
# ──────────────────────────────────────────────────────────────────────────────

class CaptureClient:
    """httpx.AsyncClient 대역. post/get 호출 내용을 기록한다."""

    def __init__(self, response_json=None, status_code=200):
        self.response_json = response_json or {"result": "success", "order_id": "ORD-1"}
        self.status_code = status_code
        self.calls = []  # [{method, url, content, headers, params}]

    def _resp(self, url):
        resp = MagicMock()
        resp.status_code = self.status_code
        resp.json.return_value = self.response_json
        if self.status_code >= 400:
            req = httpx.Request("POST", url)
            raw = httpx.Response(self.status_code, request=req)
            resp.raise_for_status.side_effect = httpx.HTTPStatusError(
                f"{self.status_code} error", request=req, response=raw,
            )
        else:
            resp.raise_for_status = MagicMock()
        return resp

    async def post(self, url, content=None, headers=None, **kw):
        self.calls.append({"method": "POST", "url": url, "content": content,
                           "headers": headers or {}})
        return self._resp(url)

    async def get(self, url, params=None, **kw):
        self.calls.append({"method": "GET", "url": url, "params": params or {},
                           "headers": {}})
        return self._resp(url)

    async def aclose(self):
        pass


@pytest.fixture
def adapter():
    a = CoinoneAdapter()
    a._access_token = TEST_TOKEN
    a._secret_key = TEST_SECRET
    a._client = CaptureClient()
    return a


def _decode_payload(call) -> dict:
    """캡처된 요청의 base64 payload 를 dict 로 복원."""
    return json.loads(base64.b64decode(call["content"]))


def _expected_signature(encoded_payload: str) -> str:
    return hmac.new(
        TEST_SECRET.encode("utf-8"),
        encoded_payload.encode("utf-8"),
        hashlib.sha512,
    ).hexdigest()


# ──────────────────────────────────────────────────────────────────────────────
# 1) 매수 주문 바디 검증
# ──────────────────────────────────────────────────────────────────────────────

class TestBuyRequestBody:
    async def test_buy_limit_body(self, adapter):
        res = await adapter.buy_limit("KRW-BTC", 85_000_000, 0.0001)

        call = adapter._client.calls[0]
        assert call["url"] == f"{REST_BASE}/v2.1/order"
        body = _decode_payload(call)
        assert body["quote_currency"] == "KRW"
        assert body["target_currency"] == "BTC"
        assert body["side"] == "BUY"
        assert body["type"] == "LIMIT"
        # 수치는 문자열로 직렬화되어야 한다 (v2.1 규격)
        assert body["price"] == "85000000"
        assert body["qty"] == "0.0001"
        assert res.success is True
        assert res.side == "bid"

    async def test_buy_market_body_uses_amount_krw(self, adapter):
        """시장가 매수는 amount(지불 KRW) 기준 — qty/price 없어야 한다."""
        await adapter.buy_market("KRW-BTC", 10_000)

        body = _decode_payload(adapter._client.calls[0])
        assert body["side"] == "BUY"
        assert body["type"] == "MARKET"
        assert body["amount"] == "10000"
        assert "qty" not in body
        assert "price" not in body

    async def test_symbol_normalization_single_symbol(self, adapter):
        """'btc' 단일 심볼 → quote=KRW, target=BTC 정규화."""
        await adapter.buy_limit("btc", 1000, 1)
        body = _decode_payload(adapter._client.calls[0])
        assert body["quote_currency"] == "KRW"
        assert body["target_currency"] == "BTC"

    async def test_symbol_normalization_lowercase_pair(self, adapter):
        await adapter.buy_limit("krw-eth", 1000, 1)
        body = _decode_payload(adapter._client.calls[0])
        assert body["quote_currency"] == "KRW"
        assert body["target_currency"] == "ETH"


# ──────────────────────────────────────────────────────────────────────────────
# 2) 매도 주문 바디 검증
# ──────────────────────────────────────────────────────────────────────────────

class TestSellRequestBody:
    async def test_sell_market_body_uses_qty(self, adapter):
        """시장가 매도는 qty(수량) 기준 — amount/price 없어야 한다."""
        res = await adapter.sell_market("KRW-BTC", 0.0001)

        call = adapter._client.calls[0]
        assert call["url"] == f"{REST_BASE}/v2.1/order"
        body = _decode_payload(call)
        assert body["side"] == "SELL"
        assert body["type"] == "MARKET"
        assert body["qty"] == "0.0001"
        assert "amount" not in body
        assert "price" not in body
        assert res.side == "ask"

    async def test_sell_limit_body(self, adapter):
        await adapter.sell_limit("KRW-ETH", 4_000_000, 0.01)
        body = _decode_payload(adapter._client.calls[0])
        assert body["side"] == "SELL"
        assert body["type"] == "LIMIT"
        assert body["price"] == "4000000"
        assert body["qty"] == "0.01"
        assert body["quote_currency"] == "KRW"
        assert body["target_currency"] == "ETH"


# ──────────────────────────────────────────────────────────────────────────────
# 3) v2.1 서명 헤더 검증
# ──────────────────────────────────────────────────────────────────────────────

class TestSignatureHeaders:
    async def test_headers_and_signature(self, adapter):
        await adapter.buy_limit("KRW-BTC", 85_000_000, 0.0001)

        call = adapter._client.calls[0]
        headers = call["headers"]
        encoded = call["content"]

        assert headers["Content-Type"] == "application/json"
        # payload 헤더 == body (base64 문자열 그대로 전송)
        assert headers["X-COINONE-PAYLOAD"] == encoded
        # 서명 = HMAC-SHA512(payload, secret 원문) hexdigest
        assert headers["X-COINONE-SIGNATURE"] == _expected_signature(encoded)
        assert len(headers["X-COINONE-SIGNATURE"]) == 128

    async def test_payload_injects_token_and_uuid_nonce(self, adapter):
        await adapter.sell_market("KRW-BTC", 0.5)

        body = _decode_payload(adapter._client.calls[0])
        assert body["access_token"] == TEST_TOKEN
        # nonce 는 UUID v4 문자열
        nonce = body["nonce"]
        assert str(uuid.UUID(nonce)) == nonce
        assert uuid.UUID(nonce).version == 4

    async def test_nonce_unique_per_request(self, adapter):
        await adapter.buy_limit("KRW-BTC", 1000, 1)
        await adapter.buy_limit("KRW-BTC", 1000, 1)
        n1 = _decode_payload(adapter._client.calls[0])["nonce"]
        n2 = _decode_payload(adapter._client.calls[1])["nonce"]
        assert n1 != n2

    async def test_params_not_mutated_by_payload(self, adapter):
        """_make_payload 는 호출측 params 원본을 오염시키지 않는다."""
        params = {"side": "BUY"}
        adapter._make_payload(params)
        assert params == {"side": "BUY"}  # access_token/nonce 미주입


# ──────────────────────────────────────────────────────────────────────────────
# 4) 취소 / 미체결 조회 바디 검증
# ──────────────────────────────────────────────────────────────────────────────

class TestCancelAndOpenOrders:
    async def test_cancel_order_body(self, adapter):
        adapter._client.response_json = {"result": "success"}
        res = await adapter.cancel_order("ORD-42", "KRW-BTC", "bid")

        call = adapter._client.calls[0]
        assert call["url"] == f"{REST_BASE}/v2.1/order/cancel"
        body = _decode_payload(call)
        assert body["order_id"] == "ORD-42"
        assert body["quote_currency"] == "KRW"
        assert body["target_currency"] == "BTC"
        assert res.success is True
        assert res.state == "cancel"

    async def test_active_orders_body(self, adapter):
        adapter._client.response_json = {"result": "success", "active_orders": []}
        orders = await adapter.get_open_orders("KRW-ETH")

        call = adapter._client.calls[0]
        assert call["url"] == f"{REST_BASE}/v2.1/order/active_orders"
        body = _decode_payload(call)
        assert body["quote_currency"] == "KRW"
        assert body["target_currency"] == "ETH"
        assert orders == []

    async def test_active_orders_parsing(self, adapter):
        adapter._client.response_json = {
            "result": "success",
            "active_orders": [{
                "order_id": "OID-1", "side": "SELL", "type": "LIMIT",
                "price": "90000000", "original_qty": "0.002",
                "remain_qty": "0.001", "ordered_at": "1710000000",
                "quote_currency": "KRW", "target_currency": "BTC",
            }],
        }
        orders = await adapter.get_open_orders("KRW-BTC")
        assert len(orders) == 1
        o = orders[0]
        assert o.order_id == "OID-1"
        assert o.side == "ask"
        assert o.market == "KRW-BTC"
        assert o.price == 90_000_000.0
        assert o.remaining_volume == 0.001


# ──────────────────────────────────────────────────────────────────────────────
# 5) 에러 정직성 (§178) — success 기본 False, 원문 메시지 보존
# ──────────────────────────────────────────────────────────────────────────────

class TestErrorHonesty:
    async def test_insufficient_balance_message_preserved(self, adapter):
        """잔고부족: success=False + 거래소 원문 error_msg 그대로 전달.

        ★2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹ᵇ² 가 «자리» 를 바꿨다★ 여태 이 회의
        사유는 「error_code=103 Lack of Balance」 였다 — 코드가 앞에 서서 고객이
        읽을 말이 뒤로 밀렸고, 앞머리(「거래소가 거절했습니다」)가 없어 거절인지
        우리 쪽 오류인지도 못 갈랐다. 지금은 4xx 갈래와 같은 두 마디로 나간다.
        **원문 사유와 코드는 여전히 둘 다 간다**(§178) — 자리만 바뀌었다.
        """
        adapter._client.response_json = {
            "result": "error", "error_code": "103",
            "error_msg": "Lack of Balance",
        }
        res = await adapter.buy_limit("KRW-BTC", 85_000_000, 100.0)
        assert res.success is False
        assert "103" in res.message
        assert "Lack of Balance" in res.message
        assert res.message.startswith(ORDER_REJECTED_HEAD)

    async def test_permission_denied_message_preserved(self, adapter):
        """권한없음(API 키 주문 권한 미부여): 원문 메시지 보존."""
        adapter._client.response_json = {
            "result": "error", "error_code": "40",
            "error_msg": "Invalid API permission",
        }
        res = await adapter.sell_market("KRW-BTC", 0.001)
        assert res.success is False
        assert "Invalid API permission" in res.message

    async def test_http_401_returns_false_with_message(self, adapter):
        """HTTP 401(인증 실패): 예외를 삼키지 않고 success=False + 메시지 전달."""
        adapter._client = CaptureClient(status_code=401)
        res = await adapter.buy_market("KRW-BTC", 10_000)
        assert res.success is False
        assert "401" in res.message

    async def test_cancel_error_message_preserved(self, adapter):
        adapter._client.response_json = {
            "result": "error", "error_code": "104",
            "error_msg": "Order id is not exist",
        }
        res = await adapter.cancel_order("NOPE", "KRW-BTC")
        assert res.success is False
        assert "Order id is not exist" in res.message

    async def test_success_never_assumed_on_missing_result(self, adapter):
        """result 필드 없는 비정상 응답 → 성공으로 간주하지 않는다."""
        adapter._client.response_json = {}
        res = await adapter.buy_limit("KRW-BTC", 1000, 1)
        assert res.success is False

    async def test_balance_error_raises_with_original_message(self, adapter):
        """잔고 조회 실패도 원문 error_msg 를 포함해 예외로 정직 보고."""
        adapter._client.response_json = {
            "result": "error", "error_code": "12",
            "error_msg": "Invalid access token",
        }
        with pytest.raises(RuntimeError, match="Invalid access token"):
            await adapter.get_balance()


# ──────────────────────────────────────────────────────────────────────────────
# 6) 엔진 라우팅 — crypto 자산군 → coinone 어댑터 (READ-ONLY 코드 검증)
# ──────────────────────────────────────────────────────────────────────────────

class TestEngineRouting:
    def test_registry_maps_coinone_to_crypto(self):
        from app.adapters.unified_registry import UnifiedRegistry
        assert "coinone" in UnifiedRegistry.CRYPTO_BROKERS
        assert UnifiedRegistry.asset_class_for("coinone") == "crypto"
        # 코인은 서버 엔진이 직접 실행 (OCX 브릿지 아님)
        assert UnifiedRegistry.execution_location("coinone") == "server"

    def test_factory_returns_coinone_adapter(self):
        from app.adapters.crypto_factory import get_crypto_exchange
        assert isinstance(get_crypto_exchange("coinone"), CoinoneAdapter)

    def test_sync_get_adapter_returns_coinone_with_keys_injected(self):
        """실거래(is_mock=False)에서는 키가 어댑터에 주입돼야 한다.

        ★2026-08-17 변경★ 이 테스트는 원래 `is_mock=True` 로 호출하면서 실제 키가
        CoinoneAdapter 에 심기는 것을 검증했다. 원래 의도는 '키가 없어 실주문이
        전부 401 이던 문제'(2026-07)의 회귀 방지였지만, 검증 조건이
        **모의투자인데 실거래소 어댑터에 실키를 심는 것**이었다 —
        즉 모의 인스턴스에서 실주문이 나갈 수 있는 상태를 고정하고 있었다.
        의도(키 주입)는 그대로 두고 조건만 실거래로 바로잡는다.
        모의 쪽 분리는 아래 `test_mock_does_not_return_live_adapter` 가 맡는다.
        """
        from app.adapters.unified_registry import UnifiedRegistry
        a = UnifiedRegistry.get_adapter(
            user_id=1, broker_type="coinone", is_mock=False,
            api_key="k", api_secret="s",
        )
        assert isinstance(a, CoinoneAdapter)
        assert a._access_token == "k"
        assert a._secret_key == "s"
        # 실거래 어댑터에는 is_mock=False 가 명시돼야 한다 — 없으면 엔진의
        # `getattr(broker, "is_mock", True)` 가 True 로 읽혀 라이센스 검사를 건너뛴다.
        assert a.is_mock is False

    def test_mock_does_not_return_live_adapter(self):
        """★모의투자는 실거래소에 붙지 않는다★ — 실주문 유출 방지."""
        from app.adapters.mock_broker import PaperCryptoBroker
        from app.adapters.unified_registry import UnifiedRegistry

        a = UnifiedRegistry.get_adapter(
            user_id=1, broker_type="coinone", is_mock=True,
            api_key="k", api_secret="s",
        )
        assert not isinstance(a, CoinoneAdapter)
        assert isinstance(a, PaperCryptoBroker)
        assert getattr(a, "_access_token", None) != "k"

    async def test_scheduled_engine_place_buy_routes_to_buy_limit(self, adapter):
        """scheduled_strategy_engine._place_buy(ac='crypto') → adapter.buy_limit."""
        from app.engine.scheduled_strategy_engine import _place_buy

        res, ok, px = await _place_buy(adapter, "crypto", "KRW-BTC", 0.0001, 85_000_000)

        call = adapter._client.calls[0]
        assert call["url"] == f"{REST_BASE}/v2.1/order"
        body = _decode_payload(call)
        assert body["side"] == "BUY"
        assert body["type"] == "LIMIT"
        assert body["qty"] == "0.0001"
        assert ok is True
        assert px == 85_000_000

    async def test_scheduled_engine_order_ok_uses_success_flag(self, adapter):
        """_order_ok 는 CryptoOrderResult.success 를 그대로 판정(성공 가정 금지)."""
        from app.engine.scheduled_strategy_engine import _order_ok
        adapter._client.response_json = {
            "result": "error", "error_code": "103", "error_msg": "Lack of Balance",
        }
        res = await adapter.buy_limit("KRW-BTC", 85_000_000, 100.0)
        assert _order_ok(res) is False
        assert _order_ok(None) is False
