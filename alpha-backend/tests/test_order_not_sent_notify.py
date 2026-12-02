"""§178 — **밖으로 나가지 않은 주문**에 매매 알림을 보내지 않는다 (회귀 고정).

과거 결함(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵈ″ 이 고친 것):
  · `alpaca_broker._place`(`app/adapters/alpaca_broker.py:161~166`)는 API 키가 없으면
    밖으로 POST 를 **하지 않고** `success=True` · `order_no="mock-buy-AAPL"` ·
    `message="[mock] buy AAPL 10@mkt"` · `filled_qty=0` 을 돌려준다.
  · `POST /api/instances/{id}/order`(`app/api/routes/instances.py`)는 `order_ok` 만
    보고 `notify_trade_accepted` 를 불렀다 — 증권사에 접수도 체결도 없는 주문에
    「📥 주문 접수」 텔레그램이 나갔다. 화면은 직전 회차(`a573f446a`)가 막았지만
    **알림 기록은 화면보다 오래 남는다.**

이 파일이 못박는 것:
  ① 표식(`[mock]`)이 붙은 결과는 「나가지 않은 회」로 판정된다.
  ② 표식이 없는 평범한 접수/체결 결과는 **종전 그대로** 알림 갈래로 간다
     (알림을 통째로 막아 버리는 과잉수정을 막는다).
  ③ 판정은 데스크톱 `orderAcceptedText.isOrderMockFallbackMessage` 와 같은 규칙이다.
"""

import pytest

from app.services.broker_mock_result import (
    MOCK_FALLBACK_MARKER,
    broker_result_message,
    is_mock_fallback_message,
    order_result_not_sent,
)


class _Result:
    """`OrderResult` 를 흉내 낸 최소 객체 — 어댑터가 주는 모양 그대로."""

    def __init__(self, message=None, success=True, filled_qty=0):
        if message is not None:
            self.message = message
        self.success = success
        self.filled_qty = filled_qty


class TestMockFallbackDetection:
    def test_alpaca_no_key_result_is_not_sent(self):
        """실제로 나가는 값 그대로 — `alpaca_broker.py:165` 의 포맷."""
        r = _Result(message="[mock] buy AAPL 10@mkt")
        assert order_result_not_sent(r) is True

    def test_marker_is_case_insensitive(self):
        """데스크톱 판정도 `toLowerCase()` 뒤에 찾는다 — 두 쪽이 갈리면 안 된다."""
        assert is_mock_fallback_message("[MOCK] buy AAPL 1@mkt") is True
        assert is_mock_fallback_message("[Mock] cancelled") is True

    def test_marker_constant_matches_adapters(self):
        assert MOCK_FALLBACK_MARKER == "[mock]"

    def test_normal_broker_message_is_sent(self):
        """★과잉수정 방지★ 표식이 없으면 「안 나갔다」고 하지 않는다."""
        assert order_result_not_sent(_Result(message="정상처리 되었습니다")) is False
        assert order_result_not_sent(_Result(message="")) is False
        assert order_result_not_sent(_Result()) is False

    def test_word_mock_without_brackets_is_not_a_marker(self):
        """모의투자 어댑터의 평범한 사유 문장을 「안 나갔다」로 오독하지 않는다."""
        assert order_result_not_sent(_Result(message="mock 계좌 잔고 부족")) is False
        assert order_result_not_sent(_Result(message="모의투자 주문 접수")) is False

    def test_ccxt_dict_result(self):
        """CCXT 갈래는 dict 다 — 라우트의 `getattr` 은 여기서 언제나 빈 문자열이었다."""
        assert order_result_not_sent({"id": "abc", "message": "[mock] x"}) is True
        assert order_result_not_sent({"id": "abc"}) is False
        assert order_result_not_sent({"id": "abc", "message": None}) is False

    def test_non_string_message_is_no_message(self):
        assert broker_result_message(_Result(message=123)) == ""
        assert order_result_not_sent(_Result(message=123)) is False
        assert order_result_not_sent(None) is False

    def test_message_is_trimmed(self):
        assert broker_result_message(_Result(message="  접수  ")) == "접수"


class TestRouteSkipsNotifyWhenNotSent:
    """라우트가 실제로 그 갈래에서 알림을 **안 부르는지**.

    전체 요청을 태우려면 인증·DB·인스턴스·어댑터가 다 필요하다. 여기서는 라우트가
    쓰는 **판정 그대로**(`order_ok and not order_result_not_sent(result)`)를 세워
    두 결과를 통과시킨다 — 조건이 뒤집히면 이 테스트가 깨진다.
    """

    @staticmethod
    def _would_notify(result) -> bool:
        # 라우트 `place_order_on_instance` 의 성공 판정과 같은 식.
        if isinstance(result, dict):
            order_ok = bool(result.get("id") or result.get("order_no") or result.get("uuid"))
        else:
            order_ok = bool(getattr(result, "success", False))
        return order_ok and not order_result_not_sent(result)

    def test_mock_fallback_does_not_notify(self):
        r = _Result(message="[mock] buy AAPL 10@mkt", success=True, filled_qty=0)
        assert self._would_notify(r) is False

    def test_real_accepted_still_notifies(self):
        """KIS 해외주식의 '접수 — 체결은 별도 확인'(filled_qty=0)은 종전대로 알린다."""
        r = _Result(message="", success=True, filled_qty=0)
        assert self._would_notify(r) is True

    def test_rejected_still_does_not_notify(self):
        r = _Result(message="주문가능금액 부족", success=False)
        assert self._would_notify(r) is False


def test_route_wires_the_check():
    """라우트가 이 판정을 실제로 import 해서 쓰는지 — 배선이 빠지면 조용히 되돌아간다."""
    import inspect

    from app.api.routes import instances as route_mod

    assert route_mod.order_result_not_sent is order_result_not_sent
    src = inspect.getsource(route_mod.place_order_on_instance)
    assert "order_result_not_sent(result)" in src
    assert "if order_ok and not order_not_sent:" in src
