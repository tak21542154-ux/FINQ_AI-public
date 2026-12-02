"""거래소·증권사를 부르다 **예외로 끝났을 때** 고객에게 할 말 — 주문 밖의 한 벌.

★왜 이 파일이 있는가(2026-09-07 실측)★

`order_error_text.py` 가 주문 갈래에서 닫은 구멍과 **똑같은 꼴**이 주문 밖에도
남아 있었다. `alpha-backend/app/api/routes/` 를 전수 grep 하면 예외를
`HTTPException` 문구에 그대로 싣는 자리가 28곳이고, 그중 **고객 화면에 닿으면서
거래소 자격증명이 예외에 실릴 수 있는 곳**이 셋이었다::

    crypto.py:567  raise HTTPException(500, f"잔고 조회 사전단계 실패: {type(e).__name__}: {e}")
    crypto.py:629  raise HTTPException(500, f"잔고 조회 실패: {str(e)}")
    crypto.py:849  raise HTTPException(500, f"전략 시작 실패: {str(e)}")

셋 다 바로 윗줄에서 `ExchangeCredential.decrypt(...)` 로 **access_key/secret_key 를
풀어** 어댑터에 넘긴 뒤다. 거래소 클라이언트(ccxt·httpx)의 예외 message 에는 요청
URL 과 응답 본문이 통째로 들어가는 경우가 있다 — 쿼리·헤더에 자격증명이 실리면
그것까지 고객 화면에 나간다. 예외 원문은 **서버 로그의 것**이지 고객 화면의 것이
아니다.

그리고 원문은 고객에게 **아무것도 알려 주지 못한다.** 폰 코인 홈
(`cryptoHomeSections.ts:41` → `/api/crypto/balance`)과 전략 토글
(`cryptoStrategyList.ts:123` → `/api/crypto/strategy/{id}/start`)이 이 문구를 그대로
띄우므로, 고객이 읽던 것은 이런 줄이었다 —

    잔고 조회 실패: upbit {"error":{"name":"invalid_access_key", ...}}
    전략 시작 실패: ReadTimeout

★그래서 이 파일의 규칙 (주문 갈래와 같다)★

- 갈래는 **예외의 종류로만** 가른다. message 안의 낱말을 뒤져 사유를 고르지
  않는다(§178) — 모르면 `unknown` 이다.
- 갈래 판정은 **한 벌**로 간다. `order_error_kind()` 를 그대로 부르고 그 위에
  `auth` 한 갈래만 얹는다. 두 벌이 되면 언젠가 갈린다.
- 예외 **원문은 싣지 않는다.** 클래스 이름만 참조용으로 붙인다(클래스 이름에는
  URL·키가 들어가지 않는다). 원문은 부르는 쪽이 `logger` 로 서버에 남긴다.
- **단정하지 않는다.** 「연결이 끊겼다」는 「키가 틀렸다」가 아니고, 전략 시작이
  예외로 끝났다고 「안 켜졌다」고 말하지 않는다 — 부르는 쪽이 `tail` 로 **확인할
  자리**를 알려 준다.
"""
from __future__ import annotations

from app.services.order_error_text import order_error_kind

__all__ = [
    "upstream_error_kind",
    "upstream_error_message",
    "data_source_error_message",
]


# 거래소·증권사가 **자격증명을 거절한** 갈래의 클래스 이름 표식.
# ccxt 는 `AuthenticationError`·`PermissionDenied`·`InvalidNonce` 를, HTTP 계층은
# `Unauthorized`·`Forbidden` 을 쓴다. 그 라이브러리를 여기서 import 하지 않으므로
# isinstance 가 아니라 이름으로 가른다(주문 갈래와 같은 방식).
_AUTH_MARKS = (
    "auth",           # AuthenticationError · OAuthError
    "permissiondenied",
    "unauthorized",
    "forbidden",
    "invalidnonce",
    "invalidkey",
    "invalidcredential",
)

_HEAD_BY_KIND = {
    # 요청은 보냈는데 답이 안 왔다.
    "timeout": "거래소가 제한 시간 안에 답하지 않았습니다.",
    # 연결 자체가 안 됐다. '키가 틀렸다' 와 섞지 않는다.
    "connection": "거래소에 연결하지 못했습니다.",
    # 거래소가 우리 자격증명을 명시적으로 거절했다.
    "auth": "거래소가 API 키를 받아들이지 않았습니다.",
    # 우리가 가를 근거가 없는 갈래. 지어내지 않는다.
    "unknown": "서버에서 오류가 발생했습니다.",
}

# `auth` 갈래에서만 할 수 있는 말 — 고객이 실제로 손댈 수 있는 세 자리다.
# (조회 전용 키·IP 허용 목록은 거래소 설정이고, 우리가 대신 고칠 수 없다.)
AUTH_HINT = "거래소에서 API 키·시크릿과 IP 허용 목록을 확인해 주세요."


def upstream_error_kind(exc: BaseException) -> str:
    """예외 → 갈래(`timeout` | `connection` | `auth` | `unknown`).

    ★한 벌★ 앞의 셋은 `order_error_kind()` 가 이미 정해 둔 것을 **그대로** 쓴다.
    이 함수가 더하는 것은 `auth` 하나뿐이고, 그것도 `order_error_kind()` 가
    `unknown` 이라 한 뒤에만 본다 — 주문 갈래의 판정을 뒤집지 않는다.
    """
    kind = order_error_kind(exc)
    if kind != "unknown":
        return kind

    name = type(exc).__name__.lower()
    if any(mark in name for mark in _AUTH_MARKS):
        return "auth"
    return "unknown"


def upstream_error_message(action: str, exc: BaseException, tail: str = "") -> str:
    """고객 화면에 그대로 나갈 한국어 한 문장.

    :param action: 무엇을 하다 실패했는지(예: ``"잔고를 불러오지 못했습니다"``).
        **부르는 쪽이 정한다** — 이 모듈이 화면 맥락을 알 수 없다.
    :param exc: 잡은 예외. **원문은 쓰지 않고 종류만 본다.**
    :param tail: 그 화면에서만 할 수 있는 확인 안내. `auth` 갈래에서는 이 자리에
        `AUTH_HINT` 가 대신 들어간다(키를 확인하는 것이 먼저다).

    예외 원문은 **싣지 않는다**(URL·자격증명이 섞일 수 있다). 대신 클래스 이름만
    참조용으로 붙여, 고객이 문의했을 때 운영자가 서버 로그의 그 줄을 찾을 수 있게 한다.
    """
    kind = upstream_error_kind(exc)
    parts = [action.strip(), _HEAD_BY_KIND.get(kind, _HEAD_BY_KIND["unknown"])]

    hint = AUTH_HINT if kind == "auth" else tail.strip()
    if hint:
        parts.append(hint)

    parts.append(f"(오류 종류: {type(exc).__name__})")
    return " ".join(p for p in parts if p)


# ── 시세·시장 데이터 갈래 ─────────────────────────────────────────────────
#
# ★왜 문구를 나누는가(2026-09-07 실측)★
#
# 위의 거래소 갈래와 **판정은 같고 할 말만 다른** 자리가 있다. 조건검색
# (`condition_search.py:245`)이 그렇다 —
#
#     raise HTTPException(503, f"조건검색 데이터 연결 안 됨: {e}")
#
# 이 갈래에는 **고객의 자격증명이 한 건도 끼지 않는다.** 조건검색은 공개 시세
# (업비트 공개 REST · FinanceDataReader)만 읽고, 고객이 키를 넣는 자리 자체가
# 없다. 그러므로 이 화면에서 `AUTH_HINT`(「거래소에서 API 키·시크릿과 IP 허용
# 목록을 확인해 주세요」)를 그대로 쓰면 **고객이 확인할 수 없는 것을 확인하라고
# 시키는 거짓 안내**가 된다. 갈래 판정(`upstream_error_kind`)은 한 벌로 쓰고,
# 할 말만 여기서 따로 둔다.
_DATA_HEAD_BY_KIND = {
    "timeout": "시세 데이터 서버가 제한 시간 안에 답하지 않았습니다.",
    "connection": "시세 데이터 서버에 연결하지 못했습니다.",
    # 데이터 제공처가 **우리 서버의** 접근을 거절한 갈래다. 고객의 키가 아니다.
    "auth": "시세 데이터 서버가 우리 서버의 접근을 거절했습니다.",
    "unknown": "시세 데이터를 불러오지 못했습니다.",
}

# `auth` 갈래에서 고객에게 할 수 있는 말. ★고객이 손댈 자리가 없다★ 그러니
# 「키를 확인하라」고 하지 않고, 우리 쪽 일이라는 것과 다음에 할 일만 말한다.
DATA_AUTH_HINT = (
    "고객님 설정 문제가 아닙니다. 잠시 후 다시 시도해 주시고, 계속되면 문의해 주세요."
)


def data_source_error_message(action: str, exc: BaseException, tail: str = "") -> str:
    """시세·시장 데이터를 읽다 예외로 끝났을 때 고객 화면에 나갈 한국어 한 문장.

    :param action: 무엇을 하다 실패했는지. **부르는 쪽이 정한다.**
    :param exc: 잡은 예외. **원문은 쓰지 않고 종류만 본다.**
    :param tail: 그 화면에서만 할 수 있는 확인 안내. `auth` 갈래에서는
        `DATA_AUTH_HINT` 가 대신 들어간다.

    규칙은 `upstream_error_message` 와 같다 — 갈래는 `upstream_error_kind()`
    한 벌로 정하고, 예외 **원문은 싣지 않으며**(URL·내부 경로가 섞일 수 있다),
    클래스 이름만 참조용으로 붙인다.
    """
    kind = upstream_error_kind(exc)
    parts = [action.strip(), _DATA_HEAD_BY_KIND.get(kind, _DATA_HEAD_BY_KIND["unknown"])]

    hint = DATA_AUTH_HINT if kind == "auth" else tail.strip()
    if hint:
        parts.append(hint)

    parts.append(f"(오류 종류: {type(exc).__name__})")
    return " ".join(p for p in parts if p)
