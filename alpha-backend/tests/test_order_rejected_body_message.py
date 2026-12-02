"""거절인데 **HTTP 200** 으로 오는 회 — 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹ᵇ².

★왜 이 파일이 있는가(2026-09-19 · 소스로 셌다)★

빗썸·코인원은 주문 거절을 **예외가 아니라 200 응답의 판정 칸**으로 준다
(`status != "0000"` · `result != "success"`). 그래서 그 둘의 거절은
`order_submit_failure_message`(4xx 갈래에서 사유를 꺼내는 한 벌)를 **한 번도 안
지났고**, 고객이 읽은 것은 이랬다 —

  · 빗썸  : `data["message"]` 그대로 — 빈 문자열이면 「매수 실패 — 」 로 끝난다.
  · 코인원: 「error_code=108 Invalid order amount」 — 코드가 앞에 선다.

둘 다 앞머리가 없어 **거절인지 우리 쪽 오류인지**를 못 가른다.

이 시험이 못질하는 것 —
 ⑴ 두 어댑터의 거절이 4xx 갈래와 **같은 두 마디**로 나간다.
 ⑵ **성공/실패 판정은 한 글자도 안 바뀌었다**(말만 바꾼 조각이다).
 ⑶ 거절에 「나갔는지 모른다」를 **안 붙인다**(§178 — 없는 불확실을 지어내지 않는다).
 ⑷ 사유를 못 찾아도 **지어내지 않는다** — 앞머리만 나간다.
"""
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.adapters.bithumb_adapter import BithumbAdapter
from app.adapters.coinone_adapter import CoinoneAdapter
from app.services.order_error_text import (
    LIVE_ORDER_UNKNOWN_HEAD,
    ORDER_ERROR_TAIL,
    ORDER_REJECTED_HEAD,
    VENUE_REASON_LEAD,
    order_rejected_body_message,
)


# ── 순수함수 ───────────────────────────────────────────────────────────

class TestOrderRejectedBodyMessage:
    def test_reason_and_code(self):
        msg = order_rejected_body_message(
            {"status": "5600", "message": "거래 금액이 최소 주문금액 미만입니다."},
            "5600",
        )
        assert msg == (
            f"{ORDER_REJECTED_HEAD} {VENUE_REASON_LEAD} "
            "거래 금액이 최소 주문금액 미만입니다. (거래소 코드: 5600)"
        )

    def test_reason_stands_before_code(self):
        """★코드가 앞에 서지 않는다★ 고객이 읽을 말이 먼저다."""
        msg = order_rejected_body_message(
            {"error_msg": "Lack of Balance", "error_code": "103"}, "103",
        )
        assert msg.index("Lack of Balance") < msg.index("103")

    def test_no_reason_keeps_head_only(self):
        """사유를 못 찾으면 지어내지 않는다 — 앞머리만."""
        assert order_rejected_body_message({"status": "5600"}, None) == ORDER_REJECTED_HEAD

    def test_no_reason_still_carries_code(self):
        msg = order_rejected_body_message({"status": "5600"}, "5600")
        assert msg == f"{ORDER_REJECTED_HEAD} (거래소 코드: 5600)"
        assert VENUE_REASON_LEAD not in msg

    def test_never_says_unknown(self):
        """★거절이 확실한 회다★ 「나갔는지 모른다」를 붙이면 없는 불확실을 짓는 것이다."""
        msg = order_rejected_body_message({"message": "잔고 부족"}, "5600")
        assert LIVE_ORDER_UNKNOWN_HEAD not in msg
        assert ORDER_ERROR_TAIL not in msg

    def test_nested_upbit_shape(self):
        msg = order_rejected_body_message(
            {"error": {"name": "insufficient_funds_bid",
                       "message": "주문가능한 금액(KRW)이 부족합니다."}},
        )
        assert "주문가능한 금액(KRW)이 부족합니다." in msg

    def test_url_in_reason_is_dropped(self):
        """자격증명이 쿼리에 실릴 수 있다 — URL 이 섞이면 통째로 버린다."""
        msg = order_rejected_body_message(
            {"message": "see https://api.bithumb.com/trade/place?key=SECRET"}, "5600",
        )
        assert "://" not in msg
        assert msg == f"{ORDER_REJECTED_HEAD} (거래소 코드: 5600)"

    def test_long_reason_is_cut(self):
        msg = order_rejected_body_message({"message": "가" * 300})
        assert msg.endswith("…")
        assert len(msg) < 300

    def test_non_dict_body(self):
        assert order_rejected_body_message("에러", None) == ORDER_REJECTED_HEAD
        assert order_rejected_body_message(None, None) == ORDER_REJECTED_HEAD

    @pytest.mark.parametrize("code", [None, True, False, "", "   ", "x" * 41,
                                      "http://a.b/c"])
    def test_code_that_is_not_a_code_is_dropped(self, code):
        assert order_rejected_body_message({}, code) == ORDER_REJECTED_HEAD

    def test_int_code(self):
        assert order_rejected_body_message({}, 108).endswith("(거래소 코드: 108)")


# ── 빗썸 ───────────────────────────────────────────────────────────────

def _bithumb(payload):
    a = BithumbAdapter()
    a._access_key, a._secret_key = "k", "s"
    resp = MagicMock()
    resp.raise_for_status = MagicMock()
    resp.json.return_value = payload
    client = AsyncMock()
    client.post = AsyncMock(return_value=resp)
    a._client = client
    return a


class TestBithumbRejection:
    @pytest.mark.asyncio
    async def test_rejection_reads_like_the_4xx_branch(self):
        a = _bithumb({"status": "5600",
                      "message": "거래 금액이 최소 주문금액 미만입니다.",
                      "data": {}})
        res = await a.buy_limit("KRW-BTC", 85_000_000, 0.0001)
        assert res.success is False
        assert res.message.startswith(ORDER_REJECTED_HEAD)
        assert "거래 금액이 최소 주문금액 미만입니다." in res.message
        assert "5600" in res.message

    @pytest.mark.asyncio
    async def test_empty_message_no_longer_ends_in_nothing(self):
        """★이것이 이 조각의 시작이다★ 여태 이 회의 사유는 **빈 문자열**이었다."""
        a = _bithumb({"status": "5600", "message": "", "data": {}})
        res = await a.buy_market("KRW-BTC", 1_000)
        assert res.success is False
        assert res.message == f"{ORDER_REJECTED_HEAD} (거래소 코드: 5600)"

    @pytest.mark.asyncio
    async def test_success_message_is_untouched(self):
        """성공 회는 한 글자도 안 바뀐다."""
        a = _bithumb({"status": "0000", "message": "OK",
                      "data": {"order_id": "ORD-1"}})
        res = await a.sell_limit("KRW-BTC", 85_000_000, 0.001)
        assert res.success is True
        assert res.message == "OK"
        assert res.order_id == "ORD-1"

    @pytest.mark.parametrize("status,success", [("0000", True), ("5600", False),
                                                ("5100", False), ("", False)])
    @pytest.mark.asyncio
    async def test_success_verdict_unchanged(self, status, success):
        """★판정은 이 조각이 안 건드렸다★ 바꾼 것은 말뿐이다."""
        a = _bithumb({"status": status, "message": "x", "data": {}})
        res = await a.buy_market("KRW-BTC", 10_000)
        assert res.success is success


# ── 코인원 ─────────────────────────────────────────────────────────────

def _coinone(payload):
    from tests.test_d4_coinone_order_path import CaptureClient

    a = CoinoneAdapter()
    a._access_token, a._secret_key = "t", "s"
    a._client = CaptureClient(response_json=payload)
    return a


class TestCoinoneRejection:
    @pytest.mark.asyncio
    async def test_code_no_longer_stands_first(self):
        a = _coinone({"result": "error", "error_code": "108",
                      "error_msg": "Invalid order amount"})
        res = await a.buy_limit("KRW-BTC", 85_000_000, 0.0001)
        assert res.success is False
        assert res.message.startswith(ORDER_REJECTED_HEAD)
        assert res.message.index("Invalid order amount") < res.message.index("108")

    @pytest.mark.asyncio
    async def test_reason_is_kept(self):
        """§178 — 거래소 원문 사유는 여전히 고객에게 간다(자리만 바뀌었다)."""
        a = _coinone({"result": "error", "error_code": "103",
                      "error_msg": "Lack of Balance"})
        res = await a.sell_market("KRW-BTC", 0.001)
        assert "Lack of Balance" in res.message
        assert "103" in res.message

    @pytest.mark.asyncio
    async def test_success_message_is_untouched(self):
        a = _coinone({"result": "success", "order_id": "ORD-1"})
        res = await a.buy_market("KRW-BTC", 10_000)
        assert res.success is True
        assert res.message == "ok"

    @pytest.mark.parametrize("result,success", [("success", True), ("error", False),
                                                ("", False)])
    @pytest.mark.asyncio
    async def test_success_verdict_unchanged(self, result, success):
        a = _coinone({"result": result, "error_code": "0", "order_id": "ORD-1"})
        res = await a.buy_market("KRW-BTC", 10_000)
        assert res.success is success
