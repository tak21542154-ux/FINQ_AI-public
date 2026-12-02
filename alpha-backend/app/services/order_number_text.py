"""주문 바디에 실리는 **숫자를 문자열로 적는 법** — 한 벌.

★왜 이 파일이 있는가(2026-09-09 실측)★

코인 거래소 세 곳(업비트·빗썸·코인원)의 주문 바디는 수량·가격을 **문자열**로
받는다. 우리는 그동안 파이썬 `str(float)` 을 그대로 썼다. 그 함수는 사람이 읽는
표현이지 **거래소 규격이 아니다.** 두 자리에서 어긋난다.

⑴ ★지수 표기★ `str()` 은 값이 `1e-4` 보다 작아지면 지수꼴로 적는다::

       str(5000 / 85_000_000)  ->  '5.882352941176471e-05'

   `coin_strategy_engine.py:105` 의 `volume = per_amount / level` 이 바로 이
   나눗셈이다. 즉 **BTC 를 8,500원보다 잘게 쪼개 거는 그리드**는 수량 칸에
   `'5.88...e-05'` 를 실어 보낸다. 십진수 문자열을 기대하는 거래소가 이걸 그대로
   받아 줄 이유는 없다.

⑵ **뒤에 붙는 `.0`** `str()` 은 정수값 float 도 `'85000000.0'` 으로 적는다.
   코인원 지정가 가격이 이 꼴이었다(`_align_price` 가 float 을 돌려주기 때문 —
   커밋 `554dd284e` 이후). 거래소가 거절하는지는 ★재 보지 않았다★. 다만
   문서의 예시는 `"85000000"` 이고, 이쪽이 규격에 더 가깝다.

★이 파일이 하는 일과 하지 않는 일★

하는 일은 **표기를 고치는 것뿐**이다. `to_order_str` 은 받은 값과 **같은 수**를
십진수로 적는다 — 반올림도, 자리 자르기도, 호가단위 맞춤도 하지 않는다.
주문 바디는 실자금이 나가는 자리라 **값을 바꾸는 것은 이 파일의 일이 아니다**
(호가단위 맞춤은 어댑터의 `_align_price` 가 따로 한다).

수가 아닌 것(`inf`/`nan`)은 조용히 넘기지 않고 `ValueError` 로 세운다 —
주문 바디에 `'Infinity'` 라고 적어 보내는 것보다 주문이 안 나가는 편이 낫다.
"""

from __future__ import annotations

import math
from decimal import Decimal


def to_order_str(value) -> str:
    """주문 바디에 실을 십진수 문자열. 지수 표기·군더더기 `.0` 없이 같은 값으로.

    >>> to_order_str(5000 / 85_000_000)
    '0.00005882352941176471'
    >>> to_order_str(85_000_000.0)
    '85000000'
    >>> to_order_str(0.01)
    '0.01'
    """
    if isinstance(value, str):
        # 이미 문자열로 정해 준 값은 손대지 않는다(빗썸 시장가의 "0" 등).
        return value
    if isinstance(value, int) and not isinstance(value, bool):
        return str(value)

    number = float(value)
    if not math.isfinite(number):
        raise ValueError(f"주문 수치가 유한한 값이 아니다: {value!r}")

    # repr 최단표현(str) 을 Decimal 로 옮겨 십진수로 적는다 —
    # 2진 부동소수의 꼬리(0.1 -> 0.1000000000000000055...)를 새로 만들지 않는다.
    text = format(Decimal(str(number)), "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text or "0"
