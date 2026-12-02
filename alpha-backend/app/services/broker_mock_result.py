"""어댑터가 돌려준 결과가 **밖으로 나간 주문인가** 를 가른다.

(2026-09-07, 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵈ″ — 직전 회차 `a573f446a` 가 PC 화면만 막고
 "서버 알림은 안 봤다" 며 남긴 자리.)

★지어낸 문제가 아니다 — 소스로 셌다★
  `alpaca_broker._place`(`app/adapters/alpaca_broker.py:161~166`)는 API 키가 없으면
  밖으로 POST 를 **하지 않고** 이렇게 돌려준다::

      OrderResult(success=True,
                  order_no="mock-buy-AAPL",
                  message="[mock] buy AAPL 10@mkt")

  `filled_qty` 는 기본값 0 이다. 그래서 `POST /api/instances/{id}/order`
  (`app/api/routes/instances.py:600~`)는 `order_ok=True` · `_filled==0` 갈래로 들어가
  `notify_trade_accepted` 를 부른다 — **증권사에 닿지도 않은 주문에 「주문 접수」
  텔레그램이 나간다.** 그 회가 흉내였다는 단서는 `message` 의 `[mock]` 한 자리뿐인데
  라우트는 `message` 를 알림 판단에 **한 번도 쓰지 않았다**(§178 성공 위장).

  화면은 직전 회차가 막았다(`alpha-desktop/src/lib/orderAcceptedText.ts` —
  같은 `[mock]` 표식을 본다). ★그런데 기록은 화면보다 오래 남는다★ 알림함에 남은
  「주문 접수」 한 줄은 고객이 며칠 뒤에도 다시 읽는다.

★여기서 정하는 것은 「나갔는가」 하나뿐이다★ 주문 인자·전송·`ok` 응답값은
  호출부 그대로다. 이 파일은 어떤 요청도 만들지 않는다.
"""

from __future__ import annotations

from typing import Any

#: 어댑터가 "밖으로 안 보내고 흉내만 냈다" 에 붙이는 표식.
#: 지금 이 표식을 다는 곳(전수 grep): `alpaca_broker.py:165`(주문)·`:209`(취소)·
#: `:220`(정정) · `kiwoom_bridge_broker.py:253`(취소)·`:262`(정정).
MOCK_FALLBACK_MARKER = "[mock]"


def broker_result_message(result: Any) -> str:
    """어댑터 결과에서 서버가 할 말을 꺼낸다.

    ★두 모양을 모두 받는다★ 증권사·코인 어댑터는 ``OrderResult`` 객체이고,
    CCXT 갈래(`spot`·`futures`)는 **dict** 다. 라우트가 응답 `message` 를 만들 때
    쓰는 ``getattr(result, "message", "")`` 는 dict 에서 **언제나 빈 문자열**이라,
    여기서는 dict 도 함께 본다(있는 사실을 못 보고 지나치지 않는다).

    문자열이 아닌 값은 「할 말이 없다」로 본다 — 지어내지 않는다.
    """
    if result is None:
        return ""
    if isinstance(result, dict):
        raw = result.get("message")
    else:
        raw = getattr(result, "message", "")
    return raw.strip() if isinstance(raw, str) else ""


def is_mock_fallback_message(message: Any) -> bool:
    """★서버가 준 문장에서만 찾는다★ — 우리가 모드를 넘겨짚지 않는다.

    데스크톱 `orderAcceptedText.isOrderMockFallbackMessage` 와 **같은 규칙**이다
    (대소문자 무시·부분 일치). 두 쪽이 같은 회를 다르게 부르면 안 된다.
    """
    if not isinstance(message, str):
        return False
    return MOCK_FALLBACK_MARKER in message.lower()


def order_result_not_sent(result: Any) -> bool:
    """이 결과가 **밖으로 나가지 않은** 회인가.

    ``True`` 면 증권사·거래소에는 아무것도 남지 않았다 — 체결도, 미체결도 없다.
    ``False`` 는 "나갔다" 가 아니라 **"안 나갔다고 볼 근거가 없다"** 이다(§178).
    표식 없이 흉내만 내는 어댑터가 나중에 생기면 여기서는 알 길이 없고,
    그때는 그 어댑터가 표식을 달아야 한다.
    """
    return is_mock_fallback_message(broker_result_message(result))


def order_result_filled_qty(result: Any) -> float | None:
    """어댑터가 **재서 적어 보낸** 체결 수량. 모르면 ``None``.

    (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹.)

    ★지어낸 값이 아니다 — 어댑터 소스로 셌다★
      제품 안 가상엔진으로 강등된 **모의 현물**(`SpotCCXTAdapter.create_order` 의
      `self._mock` 갈래 · `spot_ccxt_adapter.py:179~190`)은 ``status:"closed"`` ·
      ``filled: amount`` 를 돌려준다 — 그 주문은 **접수 즉시 체결**이라 걸려 있는
      주문이 아니다. 같은 자리의 **모의 선물**(`CCXTAdapter`)은 ``status:"open"``
      이고 ``filled`` 키가 **아예 없다**(`ccxt_adapter.py:196~203`).

    ★자산군으로 넘겨짚지 않는다★ 가르는 값은 어댑터가 스스로 낸 이 한 수다.
      키가 없거나 수로 읽히지 않으면 **모른다**(``None``) — 0 으로 접으면
      「안 체결됐다」 로 읽혀 §178 위반이 된다.
    """
    if result is None:
        return None
    if isinstance(result, dict):
        raw: Any = result.get("filled")
        if raw is None:
            raw = result.get("filled_qty")
    else:
        raw = getattr(result, "filled_qty", None)
    if isinstance(raw, bool) or not isinstance(raw, (int, float)):
        return None
    value = float(raw)
    # NaN·inf 는 «잰 값» 이 아니다.
    if value != value or value in (float("inf"), float("-inf")):
        return None
    return value


def order_result_fill_price(result: Any) -> float | None:
    """어댑터가 **재서 적어 보낸** 체결단가. 모르면 ``None``.

    (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹ᵃ².)

    ★0 은 «잰 값» 이 아니다★
      체결단가 0 에 채워지는 주문은 없다. KIS 해외주식처럼 **접수만** 보고하는
      어댑터는 `filled_price=0` 을 주는데, 그 0 을 그대로 옮기면 고객 텔레그램에
      「가격 0원 · 금액 0원」 으로 나간다 — 체결됐다고 말해 놓고 값은 거짓이다.
      그래서 양수 유한값만 «잰 값» 으로 본다(§178).

    ★키 이름을 여기 한 곳에 모은다★ CCXT 갈래는 dict 의 ``average``(체결 평균가)
      이고, 증권사 어댑터는 객체의 ``filled_price`` 다. 호출부마다 따로 읽으면
      화면과 알림이 서로 다른 단가를 적는다.
    """
    if result is None:
        return None
    if isinstance(result, dict):
        raw: Any = result.get("average")
        if raw is None:
            raw = result.get("filled_price")
    else:
        raw = getattr(result, "filled_price", None)
    if isinstance(raw, bool) or not isinstance(raw, (int, float)):
        return None
    value = float(raw)
    if value != value or value in (float("inf"), float("-inf")):
        return None
    if value <= 0:
        return None
    return value
