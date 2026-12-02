"""키움 `GetLoginInfo("GetServerGubun")` 원문 → **모의투자/실서버** 판정 — 순수 모듈.

★왜 이 파일이 따로 있나★ `bridge_server.py` 는 PyQt5·키움 OpenAPI OCX 가 있어야
import 되고 32비트 파이썬에서만 뜬다. 판정을 여기로 떼어 두면 개발 PC 의 pytest 가
그대로 못박을 수 있다 — `market_session.py`·`balance_cache.py`·`cors_policy.py`·
`quote_cache_ttl.py` 와 **같은 선례**다.

★고치는 것(백로그 조각 ⓐ-3ᵖ³⁸ᵈ)★ 브리지는 로그인 직후 이 값을 **읽기는 했다**
(`bridge_server.py` `_on_connect`) — 그런데 지역변수로 콘솔에 한 줄 찍고 끝이라
전역에도, 캐시에도, `/balance`·`/deposit`·`/executions` 어느 응답에도 안 실렸다.
그래서 데스크톱 「체결」 표(키움 브리지 국내주식 장부 한 벌)는 거기 뜬 체결이
**모의투자 로그인으로 낸 것인지 실계좌로 낸 것인지 알 방법이 없었다.**

★빈 문자열을 「실서버」라고 단정하지 않는다(§178)★ 키움 OpenAPI 는 모의투자일 때
`"1"` 을 준다 — 이건 확실하다. 문제는 **그 밖의 값**이다. `dynamicCall` 이 실패했을
때도 빈 문자열이 돌아오므로, 빈 값은 「실서버다」와 「못 읽었다」가 **구분되지 않는다.**
종전 콘솔 문구(`"모의투자" if server_type == "1" else "실서버"`)는 그 둘을 뭉쳐
실서버라고 불렀는데, 그건 사람이 보는 로그 한 줄이었다. 고객 화면에 나갈 값은
다르다 — 실계좌라고 잘못 적으면 모의투자 체결을 실거래로 읽는다. 그래서 여기서는
**아는 값만** 판정하고 나머지는 `None`(모른다)이다. 읽는 쪽은 `None` 이면 종전과
똑같이 **아무 말도 하지 않는다.**
"""

from typing import Optional

__all__ = ["MOCK", "REAL", "server_kind_from_gubun"]

#: 모의투자 서버에 로그인해 있다(GetServerGubun = `"1"`).
MOCK = "mock"
#: 실서버에 로그인해 있다(GetServerGubun = `"0"` — 명시적으로 그렇게 온 경우만).
REAL = "real"

# 키움이 주는 장구분 원문 → 판정. 표에 없는 값(빈 문자열·None·공백)은 **모른다**.
_KNOWN = {
    "1": MOCK,
    "0": REAL,
}


def server_kind_from_gubun(raw: object) -> Optional[str]:
    """`GetLoginInfo("GetServerGubun")` 원문에서 서버 종류를 판정한다.

    아는 값이 아니면 `None` — 「실서버」로 채우지 않는다(위 모듈 주석 참조).
    """
    if not isinstance(raw, str):
        return None
    return _KNOWN.get(raw.strip())
