"""점검 기록에 적는 **현재가**의 단위 — 국내 선물·옵션은 원이 아니라 지수 포인트다.

★고치기 전에 무슨 일이 있었나★
`scheduled_strategy_engine` 이 국내 선물·옵션 전략에 남기는 점검 기록은
`f"… 현재가 {current_price:,.2f} · 감시는 계속됩니다."` 였다. 단위가 한 글자도
없다. 그런데 이 문장은 **서버가 만든 뒤 화면이 그대로 찍는다**
(`ScheduledStrategy.last_check_note` → PC·폰의 '점검 진단'). 같은 목록에서
국내주식 전략은 `현재가 71,900`(원)을 보여주므로, KOSPI200 선물의
`현재가 385.20` 은 **원처럼 읽힌다.**

★왜 그것이 틀린 말인가★ 1pt 의 명목가치는 승수(KOSPI200 선물 25만원/pt ·
미니 5만원/pt)만큼이다. '원' 으로 읽히면 값을 **25만분의 1** 로 잘못 말하는
것이다. 데스크톱은 이미 그 이유로 `scheduledPriceText`(`api/backend.ts`)에서
`385.20pt` 로 적고 있는데, **이 문장만은 서버가 만들어 화면이 손댈 수 없다** —
그래서 여기서 고쳐야 옛 버전 앱을 쓰는 고객에게도 닿는다.

★표기를 두 벌로 만들지 않는다★ 자릿수 규칙은 위 `scheduledPriceText` 의
국내 선물·옵션 갈래와 **같다**(1 이상이면 소수 2자리, 1 미만이면 유효숫자가
사라지지 않게 최대 8자리까지 늘리되 최소 2자리). 옵션은 0.01pt 호가가 있어
2자리 고정이면 값이 통째로 0.00 이 된다.

★다른 자산군은 한 글자도 안 바꾼다★ 국내 선물·옵션이 아니면 종전과
**바이트까지 같은** `f"{price:,.2f}"` 를 돌려준다. 단위를 새로 붙이는 것은
이 조각의 일이 아니다(그 문장들은 이 함수가 아니라 다른 갈래가 쓴다).
"""
from __future__ import annotations

import math

#: 가격이 지수 포인트(pt)인 자산군 — 원화 금액이 아니다.
_POINT_QUOTED = ("kr_futures", "kr_options")


def check_note_price(asset_class: str | None, price: float) -> str:
    """점검 기록 문장에 넣을 현재가 표기.

    국내 선물·옵션이면 `385.20pt`, 그 밖에는 종전 그대로 `71,900.00`.
    ★값은 한 글자도 바꾸지 않는다★ 반올림 자리를 늘리기만 하고, 없는 숫자를
    지어내거나 0 으로 채우지 않는다.
    """
    ac = (asset_class or "").strip().lower()
    if ac not in _POINT_QUOTED:
        # 종전 포맷 그대로 — 다른 자산군의 문장은 한 글자도 안 바뀐다.
        return f"{price:,.2f}"
    if not math.isfinite(price) or price <= 0:
        # 여기까지 오는 회는 호출부가 이미 막지만(시세 0 이면 점검을 건너뛴다),
        # 0 에 pt 를 붙여 '값이 있다' 처럼 보이게 하지 않는다.
        return f"{price:,.2f}pt"
    if price >= 1:
        digits = 2
    else:
        # 0.01pt 옵션 호가가 2자리 반올림으로 사라지지 않게 자리를 늘린다.
        digits = max(2, min(8, math.ceil(-math.log10(price)) + 3))
    body = f"{price:,.{digits}f}"
    if "." in body and digits > 2:
        # 유효숫자 뒤의 0 은 떨어뜨리되 소수 2자리는 남긴다(데스크톱과 같은 규칙).
        head, tail = body.split(".")
        tail = tail.rstrip("0")
        while len(tail) < 2:
            tail += "0"
        body = f"{head}.{tail}"
    return f"{body}pt"
