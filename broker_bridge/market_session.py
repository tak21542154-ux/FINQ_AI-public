"""KRX 장운영구분(FID 215) → **장 구간** 판정 — 순수 모듈(표준 라이브러리만).

★왜 이 파일이 따로 있나★ `bridge_server.py` 는 PyQt5·키움 OpenAPI OCX 가 있어야
import 되고 32비트 파이썬에서만 뜬다. 판정을 여기로 떼어 두면 개발 PC 의 pytest 가
그대로 못박을 수 있다 — `cors_policy.py`·`balance_cache.py`·`quote_cache_ttl.py` 와
**같은 선례**다.

★고치는 것(백로그 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶′ᵇ)★ 브리지는 FID 215 의 `4/8/9`(장종료·장마감)만
`market_closed=True` 로 접고 **`0`(장시작전)은 아무 데도 싣지 않았다.** 그래서 개장 전
화면의 값(= 어제 종가)도 데스크톱에서 「현재가」라 불렸다 — 그 숫자는 주문 가격 칸의
첫 값(`orderPriceSeed`)으로도 들어간다.

★`market_closed` 의 뜻을 한 글자도 바꾸지 않는다★ 그 값은 실시간성 TR 을 **단락**
시키는 스위치다(`bridge_server.py` `_tr_request`). 개장 전에 그걸 켜면 TR 이 안 나가
화면이 통째로 빈다 — 지금은 나가고 있고(전일 종가를 받는다) 그 동작은 그대로 둔다.
구간은 **따로 싣는** 값(`market_session`)이다.
"""

from typing import Optional

__all__ = [
    "PRE_OPEN",
    "OPEN",
    "CLOSED",
    "next_market_session",
    "next_market_closed",
]

#: 정규장 시작 전(FID 215 = `0`). 화면의 값은 **직전 정규장이 남긴 것**이다.
PRE_OPEN = "pre_open"
#: 정규장 중(FID 215 = `3` 장시작 · `2` 장종료전 — 둘 다 아직 안 끝났다).
OPEN = "open"
#: 정규장이 끝났다(FID 215 = `4`/`8` 장종료 · `9` 장마감).
CLOSED = "closed"

# 키움이 보내는 장운영구분 원문 → 구간.
#
# ★`2`(장종료전)를 `OPEN` 으로 둔 이유★ 15:20 동시호가 진입 신호라 장은 **아직**
# 끝나지 않았다. 그리고 `OPEN` 은 데스크톱에서 **종전과 똑같은 화면**(「현재가」)이라
# 새로 만드는 주장이 0개다 — 새 주장은 `PRE_OPEN` 하나뿐이다.
_SESSION_BY_STATUS = {
    "0": PRE_OPEN,
    "2": OPEN,
    "3": OPEN,
    "4": CLOSED,
    "8": CLOSED,
    "9": CLOSED,
}

# 실시간성 TR 을 단락시키는 갈래. **종전 `bridge_server.py` 와 같은 집합이다.**
_CLOSING_STATUS = ("4", "8", "9")
_OPENING_STATUS = "3"


def next_market_session(status: object, prev: Optional[str]) -> Optional[str]:
    """FID 215 원문 한 건을 받아 새 구간을 낸다. 모르는 값이면 **직전 값을 지킨다.**

    ★모르는 것을 지어내지 않는다(§178)★ 표에 없는 코드(키움이 늘리는 경우)나 빈
    문자열에는 아무 말도 하지 않는다 — `prev` 가 `None` 이면 `None` 그대로다.
    데스크톱은 `None` 을 「표식을 안 싣는 브리지」로 보고 종전 문구를 낸다.
    """
    if not isinstance(status, str):
        return prev
    return _SESSION_BY_STATUS.get(status.strip(), prev)


def next_market_closed(status: object, prev_closed: bool) -> bool:
    """FID 215 원문 한 건을 받아 `market_closed` 를 낸다.

    ★종전 동작과 한 글자도 다르지 않다★ `4`/`8`/`9` 에서만 켜지고 `3` 에서만 꺼진다.
    `0`(장시작전)·`2`(장종료전)·모르는 값은 **직전 값을 그대로 지킨다** — 개장 전에
    TR 단락을 켜면 화면이 통째로 비기 때문이다.
    """
    if not isinstance(status, str):
        return prev_closed
    s = status.strip()
    if s in _CLOSING_STATUS:
        return True
    if s == _OPENING_STATUS:
        return False
    return prev_closed
