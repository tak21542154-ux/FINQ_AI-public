"""주문 예외 갈래가 고객에게 하는 말 — 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ.

★무엇을 못박는가★
⑴ 예외 **원문이 고객 화면(detail)에 실리지 않는다** — URL·자격증명이 섞일 수 있고,
   영어 원문은 고객이 읽을 것이 아니다.
⑵ 어느 갈래에서도 **「나갔는지 모른다 · 다시 내기 전에 확인하라」**를 말한다.
   이 자리에서 «주문 실패» 라고 단정하면 실제로 접수된 주문을 고객이 없는 것으로
   여겨 같은 주문을 다시 낸다(중복 체결).
⑶ 사유는 **예외 종류로만** 가른다 — message 낱말로 추측하지 않는다(§178).
"""
from __future__ import annotations

import asyncio

import pytest

from app.services.order_error_text import (
    MOCK_ORDER_ERROR_TAIL,
    ORDER_ERROR_TAIL,
    ORDER_REJECTED_HEAD,
    ORDER_VENUE_ERROR_HEAD,
    VENUE_REASON_LEAD,
    order_error_kind,
    order_error_message,
    order_submit_failure_message,
)


# ── 갈래 판정 ────────────────────────────────────────────────────────────────


class ReadTimeout(Exception):
    """httpx.ReadTimeout 흉내 — 이름만으로 잡혀야 한다."""


class ConnectError(Exception):
    """httpx.ConnectError 흉내."""


class NetworkError(Exception):
    """ccxt.NetworkError 흉내."""


class SSLError(Exception):
    """ssl 계열 흉내."""


class InsufficientFunds(Exception):
    """ccxt.InsufficientFunds 흉내 — 우리가 가를 근거가 없는 갈래."""


@pytest.mark.parametrize(
    "exc",
    [
        asyncio.TimeoutError(),
        TimeoutError(),
        ReadTimeout("timed out"),
    ],
)
def test_timeout_갈래(exc):
    assert order_error_kind(exc) == "timeout"


@pytest.mark.parametrize(
    "exc",
    [
        ConnectionError("refused"),
        ConnectionRefusedError("refused"),
        ConnectError("no route"),
        NetworkError("boom"),
        SSLError("handshake"),
    ],
)
def test_connection_갈래(exc):
    assert order_error_kind(exc) == "connection"


@pytest.mark.parametrize(
    "exc",
    [
        AttributeError("'AlpacaBroker' object has no attribute 'buy_market'"),
        ValueError("bad qty"),
        KeyError("id"),
        InsufficientFunds("not enough balance"),
    ],
)
def test_모르는_것은_unknown(exc):
    """★지어내지 않는다★ 잔고부족·속성오류를 사유로 «고르지» 않는다."""
    assert order_error_kind(exc) == "unknown"


def test_message_낱말로_사유를_고르지_않는다():
    """예외 **종류**만 본다 — message 에 'timeout'/'connection' 이 들어 있어도
    종류가 다르면 그 갈래로 부르지 않는다. 우연한 낱말로 사유를 지어내면
    엉뚱한 조치를 안내하게 된다."""
    assert order_error_kind(ValueError("connection timeout while parsing")) == "unknown"


def test_ConnectionError_는_이름표식이_없어도_connection():
    """`ConnectionError` 는 이름에 표식이 있지만, 이름 판정이 못 잡는 자식
    클래스라도 isinstance 갈래가 받아 준다."""

    class 사내예외(ConnectionError):
        pass

    assert order_error_kind(사내예외("x")) == "connection"


# ── 고객에게 나가는 문장 ─────────────────────────────────────────────────────


ALL = [
    asyncio.TimeoutError(),
    ConnectError("no route"),
    AttributeError("'AlpacaBroker' object has no attribute 'buy_market'"),
]


@pytest.mark.parametrize("exc", ALL)
def test_어느_갈래든_나갔는지_모른다고_말한다(exc):
    msg = order_error_message(exc)
    assert ORDER_ERROR_TAIL in msg
    assert "미체결" in msg and "체결내역" in msg


@pytest.mark.parametrize("exc", ALL)
def test_실패했다고_단정하지_않는다(exc):
    """★§178★ 접수됐을 수 있는 주문을 «실패» 라고 부르면 고객이 다시 낸다."""
    msg = order_error_message(exc)
    assert "주문 실패" not in msg
    assert "주문이 취소" not in msg


def test_예외_원문을_고객에게_싣지_않는다():
    """URL·자격증명이 섞일 수 있는 자리다. 원문은 서버 로그의 것이다."""
    exc = ConnectError(
        "https://paper-api.alpaca.markets/v2/orders?key=SECRETKEY123 로 연결 실패"
    )
    msg = order_error_message(exc)
    assert "SECRETKEY123" not in msg
    assert "paper-api.alpaca.markets" not in msg
    assert "https://" not in msg


def test_예외_클래스_이름만_참조로_붙는다():
    """운영자가 서버 로그의 그 줄을 찾을 수 있어야 한다 — 클래스 이름에는
    URL·키가 들어가지 않는다."""
    msg = order_error_message(ReadTimeout("timed out reading from host"))
    assert "ReadTimeout" in msg
    assert "timed out reading from host" not in msg


def test_옛_문구는_더_이상_나가지_않는다():
    """종전: `주문 실행 오류: 'AlpacaBroker' object has no attribute 'buy_market'`"""
    exc = AttributeError("'AlpacaBroker' object has no attribute 'buy_market'")
    msg = order_error_message(exc)
    assert "주문 실행 오류:" not in msg
    assert "object has no attribute" not in msg


def test_타임아웃은_보냈다는_사실을_말한다():
    """이 갈래는 «요청은 나갔고 답만 못 받은» 갈래다 — 중복 주문 위험이 가장 크다."""
    msg = order_error_message(asyncio.TimeoutError())
    assert "보냈지만" in msg


def test_연결실패도_안_나갔다고_단정하지_않는다():
    msg = order_error_message(ConnectError("refused"))
    assert "연결하지 못했습니다" in msg
    # 그래도 «나가지 않았습니다» 로 단정하지 않는다.
    assert "나가지 않았습니다" not in msg


def test_모르는_갈래는_사유를_지어내지_않는다():
    msg = order_error_message(ValueError("x"))
    assert "서버에서 오류가 발생했습니다" in msg
    assert "인증" not in msg
    assert "잔고" not in msg


# ── 라우트 배선 ──────────────────────────────────────────────────────────────


def test_두_주문_라우트가_같은_말을_쓴다():
    """인스턴스 주문(`instances.py`)과 코인 주문(`crypto.py`)이 같은 회를 다르게
    부르면 안 된다. 옛 f-string 갈래가 남아 있으면 여기서 깨진다."""
    import io
    import pathlib

    root = pathlib.Path(__file__).resolve().parents[1]
    for rel in ("app/api/routes/instances.py", "app/api/routes/crypto.py"):
        src = io.open(root / rel, encoding="utf-8").read()
        # 인스턴스 주문은 `is_mock` 을 함께 넘긴다(아래 전용 테스트가 못박는다).
        # ★줄바꿈을 허용한다★ 인자가 늘면서 여러 줄로 갈렸다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ) —
        # 글자 한 줄로 못박으면 인자를 더하는 회마다 내용과 무관하게 깨진다.
        import re as _re

        assert _re.search(r"order_error_message\(\s*e\b", src), rel
        # 고객에게 나가는 detail 로 예외 원문을 흘리는 옛 꼴이 없어야 한다.
        assert 'HTTPException(500, f"주문 실행 오류' not in src, rel


def test_인스턴스_주문_라우트는_모의_여부를_넘긴다():
    """실계좌와 모의투자가 **같은 라우트**를 지난다. `is_mock` 을 안 넘기면 모의 주문에도
    「증권사·거래소로 나갔는지」가 나가, 고객이 증권사 앱을 뒤지다 아무것도 없으니
    「안 나갔구나」로 읽고 같은 주문을 다시 낸다."""
    import io
    import pathlib

    root = pathlib.Path(__file__).resolve().parents[1]
    src = io.open(root / "app/api/routes/instances.py", encoding="utf-8").read()
    import re as _re

    call = _re.search(
        r"order_error_message\(\s*e\b[\s\S]*?\n        \)", src
    )
    assert call is not None
    assert "is_mock=inst.is_mock" in call.group(0)
    # ★«확인해 보라» 고 보낼 곳이 정말 있는 회만 「계좌 → 체결」 을 짚는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ)★
    # 판정을 여기서 다시 짓지 않고 `instance_open_orders` 한 벌을 부른다 — 폰과 같은 규칙이다.
    assert "paper_engine_executed_tab_shows(" in call.group(0)
    assert "inst.status" in call.group(0)


# ── 모의투자 갈래 ────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    "exc",
    [ReadTimeout("t"), ConnectError("c"), ValueError("x"), asyncio.TimeoutError()],
)
def test_모의_주문에는_증권사_거래소로_나갔다고_말하지_않는다(exc):
    """★§178★ 모의 주문은 증권사·거래소로 나가지 않거나(서버 안의 모의 broker),
    나가더라도 **모의투자 계좌**다. 실계좌 꼬리를 그대로 쓰면 고객이 자기 증권사
    계좌를 뒤진다."""
    msg = order_error_message(exc, is_mock=True)
    assert "증권사" not in msg
    assert "거래소" not in msg
    assert MOCK_ORDER_ERROR_TAIL in msg


@pytest.mark.parametrize(
    "exc",
    [ReadTimeout("t"), ConnectError("c"), ValueError("x"), asyncio.TimeoutError()],
)
def test_모의_갈래도_실패로_단정하지_않는다(exc):
    msg = order_error_message(exc, is_mock=True)
    assert "주문 실패" not in msg
    assert "나가지 않았습니다" not in msg
    assert "접수됐는지는 확인되지 않았습니다" in msg
    # 갈래 참조(운영자용)는 실계좌와 같은 자리에 그대로 붙는다.
    assert f"(오류 종류: {type(exc).__name__})" in msg


def test_모의_꼬리도_다시_내기_전에_확인하라를_말한다():
    """PC·폰은 이 «행동» 절을 정규식으로 찾아 따로 그린다
    (`orderResultWarning.ts` 의 `ACTION_CLAUSE`). 낱말이 바뀌면 그 강조가 조용히 사라진다."""
    assert "같은 주문을 다시 내기 전에" in MOCK_ORDER_ERROR_TAIL
    assert MOCK_ORDER_ERROR_TAIL.rstrip().endswith("확인해 주세요.")


def test_모의_꼬리는_폰이_쓰는_문장_그대로다():
    """★새 문구를 짓지 않았다★ 서버가 답한 회와 답 못 한 회(폰이 스스로 짓는 회)에서
    같은 사정을 다르게 말하면 둘 중 하나가 곧 거짓이 된다. 폰 원문이 바뀌면 여기서 깨진다.

    ★한 파일만 보다가 빨강이 됐다 — 고객이 잃은 글자는 0건이었다(2026-10-01 · 조각 ᵈʳᵛ-ᵒʳᵈᵗˣᵗᵈʳᶦᶠᵗ)★
    폰이 머리말을 `orderPlaceResult.MOCK_ORDER_UNKNOWN_HEAD` 한 벌로 내려 두고
    `orderResultWarning` 이 그것을 **import 해서** 꼬리를 짓도록 바꾸면서, 이 시험이 보던
    파일에서 머리말 리터럴이 사라졌다. 화면에 나가는 문장은 **글자 하나 안 변했다**
    (`MOCK_ORDER_UNKNOWN_TAIL = MOCK_ORDER_UNKNOWN_HEAD + '같은 주문을 …'`).
    ★그래서 «어느 파일에 있는가» 를 묻지 않는다★ 폰이 상수를 또 옮기는 날 이 시험이
    다시 거짓 빨강이 되면, 다음 사람은 진짜 글자 변화를 이 빨강 속에서 못 본다.
    두 파일을 **합쳐** 읽고 «그 글자가 폰에 살아 있는가» 만 묻는다 — 지워지면 깨진다.
    """
    import io
    import pathlib

    root = pathlib.Path(__file__).resolve().parents[2]
    src = chr(10).join(
        io.open(root / "alpha-mobile/src/lib" / name, encoding="utf-8").read()
        for name in ("orderResultWarning.ts", "orderPlaceResult.ts")
    )
    for part in (
        "이 주문이 모의투자 계좌에 접수됐는지는 확인되지 않았습니다 — ",
        "같은 주문을 다시 내기 전에 체결·미체결 내역과 잔고를 반드시 확인해 주세요.",
    ):
        assert part in src, part
        assert part in MOCK_ORDER_ERROR_TAIL


def test_모르는_회는_실계좌_꼴_그대로다():
    """`is_mock` 이 `None`(모름)이면 모의라고 **단정하지 않는다** — 실제로 실계좌였다면
    고객이 증권사 미체결을 안 보게 된다. 기본값도 여태 쓰던 그 문장이다."""
    exc = ReadTimeout("t")
    assert order_error_message(exc, is_mock=None) == order_error_message(exc)
    assert ORDER_ERROR_TAIL in order_error_message(exc, is_mock=None)
    # ★`False`(실계좌라고 «확인한» 회)는 이제 갈린다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²″)★
    #   그 회는 앱 안에 가리킬 장부가 없다고 적는다. 여기서 못 박는 것은
    #   **`None` 과 갈린다**는 것뿐이다 — 실계좌 갈래의 글자는 아래 전용 시험이 본다.
    assert order_error_message(exc, is_mock=False) != order_error_message(exc, is_mock=None)
    # 실계좌라고 말하는 머리말은 두 회가 똑같다(모의 머리말로 새지 않았다).
    assert "증권사·거래소로 나갔는지는 확인되지 않았습니다" in order_error_message(
        exc, is_mock=False
    )


def test_두_꼬리가_서로_베끼지_않았다():
    assert MOCK_ORDER_ERROR_TAIL != ORDER_ERROR_TAIL
    assert "증권사" in ORDER_ERROR_TAIL and "증권사" not in MOCK_ORDER_ERROR_TAIL


# ── 어댑터가 «예외를 삼키는» 자리 — 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴²ⓐ″ ────────────────────
#
# 코인 거래소 어댑터 셋(`upbit`·`bithumb`·`coinone`)의 `_place_order` 는 주문 POST 를
# `try/except` 로 통째로 감싸 예외를 삼키고 `success=False, message=str(e)` 를 돌려준다.
# 그 값은 HTTP **200 + `ok:false`** 로 나가 화면에 그대로 실린다 — 라우트의 `except`
# 갈래(위 `order_error_message`)를 못 지난다. 여기서 못박는 것은 둘이다:
#   ⑴ 예외 원문(영어·요청 URL)이 화면에 나가지 않는다.
#   ⑵ **답을 못 받은 회를 「실패」로 단정하지 않는다** — 거래소에 접수돼 있을 수 있다.
#      다만 **거래소가 답한 4xx** 에는 없는 불확실을 지어내지 않는다.


class _Resp:
    """`exc.response.status_code` 만 흉내낸다 — httpx 를 끌어오지 않는다."""

    def __init__(self, status_code):
        self.status_code = status_code


class _HttpStatusError(Exception):
    def __init__(self, message, status_code):
        super().__init__(message)
        self.response = _Resp(status_code)


def test_4xx_는_거절이라_확인을_권하지_않는다():
    msg = order_submit_failure_message(
        _HttpStatusError(
            "Client error '400 Bad Request' for url 'https://api.upbit.com/v1/orders'", 400
        )
    )
    assert ORDER_REJECTED_HEAD in msg
    assert "HTTP 400" in msg
    # ★없는 불확실을 지어내지 않는다★ 거래소가 분명히 거절했다.
    assert ORDER_ERROR_TAIL not in msg
    # 원문도 URL 도 나가지 않는다.
    assert "Bad Request" not in msg
    assert "api.upbit.com" not in msg


# ── 거래소가 «왜» 거절했는지 (조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹ᵇ) ─────────────────────────
#
# 4xx 는 「고쳐서 다시 내면 되는」 회다. 무엇을 고칠지는 거래소만 알고, 그 말은
# 응답 **본문**에 이미 실려 와 있다. 못 찾은 회는 종전 문장이 **한 글자도** 안 바뀐다.


class _JsonResp(_Resp):
    """`status_code` 와 `json()` 을 함께 흉내낸다(httpx 를 끌어오지 않는다)."""

    def __init__(self, status_code, body=None, raises=False):
        super().__init__(status_code)
        self._body = body
        self._raises = raises

    def json(self):
        if self._raises:
            raise ValueError("not json")
        return self._body


class _HttpBodyError(Exception):
    def __init__(self, message, status_code, body=None, raises=False):
        super().__init__(message)
        self.response = _JsonResp(status_code, body, raises)


def test_업비트가_밝힌_사유가_고객_문장에_실린다():
    """실제 꼴 — {"error": {"name": ..., "message": "주문가능한 금액(KRW)이 부족합니다."}}"""
    msg = order_submit_failure_message(
        _HttpBodyError(
            "Client error '400 Bad Request' for url 'https://api.upbit.com/v1/orders'",
            400,
            {"error": {"name": "insufficient_funds_bid",
                       "message": "주문가능한 금액(KRW)이 부족합니다."}},
        )
    )
    assert ORDER_REJECTED_HEAD in msg
    assert f"{VENUE_REASON_LEAD} 주문가능한 금액(KRW)이 부족합니다." in msg
    assert "HTTP 400" in msg
    # 종전 규칙은 그대로다 — 없는 불확실도, 원문도, URL 도 안 나간다.
    assert ORDER_ERROR_TAIL not in msg
    assert "Bad Request" not in msg
    assert "api.upbit.com" not in msg


def test_빗썸_코인원처럼_맨_위에_있는_사유도_읽는다():
    for body, said in (
        ({"status": "5600", "message": "거래 금액이 최소 주문금액 미만입니다."},
         "거래 금액이 최소 주문금액 미만입니다."),
        ({"result": "error", "error_code": "108", "error_msg": "주문 수량이 올바르지 않습니다."},
         "주문 수량이 올바르지 않습니다."),
        ({"errorMsg": "호가 단위가 맞지 않습니다."}, "호가 단위가 맞지 않습니다."),
    ):
        msg = order_submit_failure_message(_HttpBodyError("nope", 400, body))
        assert f"{VENUE_REASON_LEAD} {said}" in msg


def test_사유를_못_찾으면_종전_문장_그대로다():
    """★없는 사유를 지어내지 않는다(§178)★ 붙일 말이 없으면 한 글자도 안 바꾼다."""
    was = f"{ORDER_REJECTED_HEAD} (HTTP 400, 오류 종류: _HttpBodyError)"
    for body, raises in (
        (None, False),                       # 본문이 없다
        ({}, False),                         # 아는 칸이 하나도 없다
        ({"message": "   "}, False),         # 공백뿐이다
        ({"message": 4001}, False),          # 문자열이 아니다
        ({"error": ["nope"]}, False),        # 아는 꼴이 아니다
        (["nope"], False),                   # 본문이 dict 가 아니다
        (None, True),                        # JSON 이 아니다(HTML 오류 페이지 등)
    ):
        msg = order_submit_failure_message(_HttpBodyError("nope", 400, body, raises))
        assert msg == was
        assert VENUE_REASON_LEAD not in msg


def test_사유에_URL_이_섞이면_통째로_버린다():
    """★쿼리에 자격증명이 실릴 수 있다★ 이 파일의 규칙 ⑴ 그대로다."""
    msg = order_submit_failure_message(
        _HttpBodyError("nope", 400,
                       {"message": "https://api.upbit.com/v1/orders?access_key=AAA 거절"})
    )
    assert VENUE_REASON_LEAD not in msg
    assert "access_key" not in msg
    assert "api.upbit.com" not in msg


def test_긴_사유는_잘라_붙인다():
    msg = order_submit_failure_message(
        _HttpBodyError("nope", 400, {"message": "가" * 500})
    )
    assert VENUE_REASON_LEAD in msg
    assert "…" in msg
    assert len(msg) < 300


def test_줄바꿈_공백은_한_칸으로_접는다():
    msg = order_submit_failure_message(
        _HttpBodyError("nope", 400, {"message": "  잔고가\n\n 부족합니다.  "})
    )
    assert f"{VENUE_REASON_LEAD} 잔고가 부족합니다. (HTTP 400" in msg


def test_5xx_와_타임아웃에는_사유를_안_붙인다():
    """★붙일 자리가 아니다★ 그 둘은 「접수됐는지 모른다」가 할 말이고, 거기에
    거래소의 거절 사유를 섞으면 «거절됐다» 로 읽힌다(§178)."""
    msg = order_submit_failure_message(
        _HttpBodyError("boom", 503, {"message": "잔고가 부족합니다."})
    )
    assert VENUE_REASON_LEAD not in msg
    assert ORDER_VENUE_ERROR_HEAD in msg
    assert ORDER_ERROR_TAIL in msg


def test_401_403_429_도_같은_갈래다():
    for code in (401, 403, 429):
        msg = order_submit_failure_message(_HttpStatusError("nope", code))
        assert f"HTTP {code}" in msg
        assert ORDER_ERROR_TAIL not in msg


def test_5xx_는_닿았지만_모르는_회다():
    msg = order_submit_failure_message(_HttpStatusError("Server error", 503))
    assert ORDER_VENUE_ERROR_HEAD in msg
    assert ORDER_ERROR_TAIL in msg          # 접수 여부는 모른다
    assert "HTTP 503" in msg
    # 「핀큐 서버에서 오류」로 읽히는 문장을 쓰지 않는다 — 확인할 곳은 거래소다.
    assert "서버에서 오류가 발생했습니다" not in msg


def test_타임아웃은_라우트와_같은_문장을_쓴다():
    exc = asyncio.TimeoutError()
    assert order_submit_failure_message(exc) == order_error_message(exc)
    assert ORDER_ERROR_TAIL in order_submit_failure_message(exc)


def test_상태코드가_없는_예외는_라우트와_같은_문장이다():
    exc = Exception("API Error")
    assert order_submit_failure_message(exc) == order_error_message(exc)
    assert "API Error" not in order_submit_failure_message(exc)


def test_status_code_가_숫자가_아니면_없는_것으로_본다():
    """★모르는 것을 상태코드로 읽지 않는다★ mock 객체가 `MagicMock` 을 물고 오면
    `400 <= code` 비교 자체가 엉뚱해진다 — int 가 아니면 없는 것으로 본다."""

    class _Weird(Exception):
        response = _Resp("400")          # 문자열

    class _Bool(Exception):
        response = _Resp(True)           # bool 은 int 의 자식이다

    for exc in (_Weird(), _Bool()):
        msg = order_submit_failure_message(exc)
        assert "HTTP" not in msg
        assert ORDER_ERROR_TAIL in msg


def test_범위를_벗어난_상태코드는_안_읽는다():
    msg = order_submit_failure_message(_HttpStatusError("weird", 9999))
    assert "HTTP" not in msg
    assert ORDER_ERROR_TAIL in msg


# ── «확인해 보라» 고 보낼 곳이 정말 있는 회 — 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ ──────────────────
#
# 모의 꼬리는 여태 「체결·미체결 내역과 잔고를」 확인하라고 했는데, 그 「미체결」 은
# 모의 계좌에서 **언제나 0건**이다(`Order(PENDING)` 행을 만드는 곳은
# `routes/order.py` 한 곳뿐이고 어느 화면도 안 부른다). 빈 목록을 보고 「안 나갔구나」
# 로 읽고 한 번 더 내는 것이 이 꼬리가 막으려던 실패다.


def test_도는_제품안_모의는_계좌_체결_탭을_짚는다():
    from app.services.order_error_text import MOCK_RUNNING_ORDER_ERROR_TAIL

    msg = order_error_message(ReadTimeout("t"), is_mock=True, executed_tab=True)
    assert MOCK_RUNNING_ORDER_ERROR_TAIL in msg
    assert "「계좌 → 체결」" in msg
    # 언제나 0건인 장부로 보내지 않는다.
    assert "미체결" not in MOCK_RUNNING_ORDER_ERROR_TAIL
    # ★실패로 단정하지 않는 것은 종전 그대로다(§178)★
    assert "접수됐는지는 확인되지 않았습니다" in msg
    assert "주문 실패" not in msg
    # 실계좌 낱말이 모의 꼬리에 섞이지 않는다.
    assert "증권사" not in msg and "거래소" not in msg


def test_새_꼬리도_다시_내기_전에_확인하라를_말한다():
    """PC·폰이 이 «행동» 절을 정규식(`orderResultWarning.ACTION_CLAUSE`)으로 찾아
    따로 그린다 — 절이 깨지면 ⚠️ 한 줄이 조용히 사라진다."""
    import re

    from app.services.order_error_text import MOCK_RUNNING_ORDER_ERROR_TAIL

    action = re.compile(
        r"(?:같은 주문을 )?다시 (?:누르기|내기|시도하기) 전에[\s\S]*?확인해\s?주세요\.?"
    )
    m = action.search(MOCK_RUNNING_ORDER_ERROR_TAIL)
    assert m is not None
    assert "「계좌 → 체결」" in m.group(0)


def test_새_꼬리는_폰이_쓰는_문장_그대로다():
    """★새 문구를 짓지 않았다★ 폰 `MOCK_ORDER_CHECK_LEDGER` 원문이 바뀌면 여기서 깨진다.

    ★한 자리만 갈린다 — «기기» 다(2026-09-20 · 조각 ᵈʳᵛ-q¹)★ 폰이 짓는 문장은
    폰 화면에만 뜨므로 「앱 「계좌 → 체결」」 이면 참이다. 이 꼬리는 **PC 에도**
    그대로 실려 가는데 PC 프로그램에는 그 목록이 0곳이라, 장부 이름 뒤에 그것이
    있는 기기를 밝혀 적는다(`executed_ledger_place`). 나머지 낱말은 폰 원문 그대로다.
    """
    import io
    import pathlib

    from app.services.order_error_text import MOCK_RUNNING_ORDER_ERROR_TAIL

    root = pathlib.Path(__file__).resolve().parents[2]
    src = io.open(
        root / "alpha-mobile/src/lib/orderPlaceResult.ts", encoding="utf-8"
    ).read()
    # 폰 원문은 한 글자도 안 바뀌었다.
    assert "앱 「계좌 → 체결」 에서 확인해 주세요" in src
    # 백엔드 꼬리는 그 문장에서 **기기 안내만** 끼워 넣은 것이다.
    for part in (
        "「계좌 → 체결」",
        "에서 확인해 주세요",
        "아직 체결되지 않은 모의 주문은 그 목록에 없습니다(안 나갔다는 뜻이 아닙니다).",
    ):
        assert part in src, part
        assert part in MOCK_RUNNING_ORDER_ERROR_TAIL, part


def test_안_물어본_회는_종전_꼬리_그대로다():
    """기본값(`executed_tab=False`)은 모름이다 — 없는 탭을 짚지 않는다(§178)."""
    exc = ReadTimeout("t")
    assert order_error_message(exc, is_mock=True) == order_error_message(
        exc, is_mock=True, executed_tab=False
    )
    assert MOCK_ORDER_ERROR_TAIL in order_error_message(exc, is_mock=True)


def test_실계좌는_이_값을_보지_않는다():
    """실계좌에는 그 탭이 없다 — 참으로 넘어와도 실계좌 꼬리 그대로다."""
    exc = ReadTimeout("t")
    assert order_error_message(exc, is_mock=False, executed_tab=True) == (
        order_error_message(exc, is_mock=False)
    )
    assert ORDER_ERROR_TAIL in order_error_message(
        exc, is_mock=None, executed_tab=True
    )


# ── 판정 한 벌(`paper_engine_executed_tab_shows`) ─────────────────────────────


def test_계좌_체결_탭_판정은_셋을_다_알아야_참이다():
    from app.services.instance_open_orders import paper_engine_executed_tab_shows as f

    # 제품 안 가상엔진 + 도는 회 — 정말로 뜬다.
    assert f("crypto", "upbit", True, "running") is True
    assert f("stock", "mock", True, "running") is True
    # 멎은 회는 임시 broker 를 타 그 탭 합산(`status == "running"`)에 안 걸린다.
    for st in ("stopped", "paused", "error", None, ""):
        assert f("crypto", "upbit", True, st) is False
    # `spot`·`futures` 의 모의 어댑터는 `orders` 목록이 없어 그 탭에 구조적으로 0건이다.
    assert f("spot", "binance", True, "running") is False
    assert f("futures", "binance", True, "running") is False
    # KIS 모의투자는 실제 서버로 나가고 그 탭에는 0건이다.
    assert f("us_stock", "kis", True, "running") is False
    assert f("stock", "hantu", True, "running") is False
    # 실계좌는 이 갈래가 아니다.
    assert f("crypto", "upbit", False, "running") is False


# ── 가리킬 곳이 «아예 없는» 회 — 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ ─────────────────────────────
#
# 멎어 있는 제품 안 가상엔진 계좌의 주문은 임시 broker 를 타(`instances.py` 의 「런타임
# 인스턴스 조회 — 없으면 임시 broker 생성」) ⑴ 「계좌 → 체결」 합산(`status == "running"`
# 만 훑는다)에도 ⑵ `Order(PENDING)` 장부(「미체결」)에도 안 남는다. 그런데 앞 회차까지
# 이 회가 받은 꼬리는 그 **둘을 확인하라**는 것이었다 — 고객은 빈 목록 둘을 보고
# 「안 나갔구나」로 읽고 같은 주문을 한 번 더 냈다.


def test_멎은_제품안_모의는_확인할_곳이_없다고_말한다():
    from app.services.order_error_text import MOCK_STOPPED_ORDER_ERROR_TAIL

    msg = order_error_message(
        ReadTimeout("t"), is_mock=True, executed_tab=False, stopped_no_ledger=True
    )
    assert MOCK_STOPPED_ORDER_ERROR_TAIL in msg
    # 0건인 장부 둘로 «확인하러» 보내지 않는다 — 없다고 말한다.
    assert "남지 않습니다" in msg
    assert "체결·미체결 내역과 잔고를 반드시 확인해 주세요" not in msg
    # ★실패로 단정하지 않는 것은 종전 그대로다(§178)★
    assert "접수됐는지는 확인되지 않았습니다" in msg
    assert "안 나갔다는 뜻이 아닙니다" in msg
    assert "주문 실패" not in msg
    # 실계좌 낱말이 모의 꼬리에 섞이지 않는다.
    assert "증권사" not in msg and "거래소" not in msg
    # ★이미 낸 이 주문이 [시작] 뒤에 뜬다고는 하지 않는다★ 폰이 정한 대로 «그 뒤에 낸» 것부터다.
    assert "[시작] 한 뒤 낸 주문부터" in msg


def test_멎은_꼬리도_다시_내기_전에_확인하라를_말한다():
    """PC·폰이 이 «행동» 절을 정규식(`orderResultWarning.ACTION_CLAUSE`)으로 찾아
    따로 그린다 — 절이 깨지면 ⚠️ 한 줄이 조용히 사라진다. 이 회의 «행동» 은 어디를
    보라가 아니라 **빈 목록을 «안 나갔다»로 읽지 않는 것**이다."""
    import re

    from app.services.order_error_text import MOCK_STOPPED_ORDER_ERROR_TAIL

    action = re.compile(
        r"(?:같은 주문을 )?다시 (?:누르기|내기|시도하기) 전에[\s\S]*?확인해\s?주세요\.?"
    )
    m = action.search(MOCK_STOPPED_ORDER_ERROR_TAIL)
    assert m is not None
    assert "안 나갔다" in m.group(0)


def test_멎은_꼬리는_폰이_쓰는_문장_그대로다():
    """★새 문구를 짓지 않았다★ 폰 `MOCK_STOPPED_ORDER_CHECK_LEDGER` 원문이 바뀌면
    여기서 깨진다 — 같은 사정을 두 자리가 다르게 말하지 않는다.

    ★끝줄은 폰이 «일부러» 갈랐다 — 이 시험이 그것을 모르고 빨강이었다(2026-10-01 · 조각 ᵈʳᵛ-ᵒʳᵈᵗˣᵗᵈʳᶦᶠᵗ)★
    폰은 2026-09-23(조각 `ᵈʳᵛ-o¹ᵇ⁴ᵃ²`)에 끝줄을 `INSTANCE_START_WHERE`
    (「시스템」 탭 › 「인스턴스」 에서 [시작])로 바꿨다 — 주문판 둘(`app/order.tsx` ·
    `app/mock-trading.tsx`)에 「시작」 이라는 글자가 0건이라 고객이 자리를 못 찾았기
    때문이다. ★서버는 기기를 모르므로 그 이름을 박을 수 없다★(PC 의 그 자리는
    「통합 대시보드」 탭 계좌 표다) — 그래서 **갈리는 것이 맞다.** 폰 쪽 시험
    (`orderPlaceResult.test.ts` 의 「백엔드 꼬리와 갈리는 것은 일부러다」)이
    반대 방향에서 같은 약속을 못질한다.
    ★그러니 이 시험이 물 것은 둘이다★ ⑴ 갈리지 **않기로** 한 앞마디는 글자 그대로인가
    ⑵ 끝줄이 갈린 것이 «폰이 자리를 적었기 때문» 인가(폰이 그 상수를 쓰는가) —
    폰이 자리를 **안 적는** 옛 글자로 되돌아가면 여기서 깨진다.
    """
    import io
    import pathlib

    from app.services.order_error_text import MOCK_STOPPED_ORDER_ERROR_TAIL

    root = pathlib.Path(__file__).resolve().parents[2]
    src = io.open(
        root / "alpha-mobile/src/lib/orderPlaceResult.ts", encoding="utf-8"
    ).read()
    # ⑴ 갈리지 않기로 한 앞마디 — 글자 그대로다.
    part = "이 계좌가 멎어 있어 이 주문은 앱 「계좌 → 체결」 에도 「미체결」 목록에도 남지 않습니다"
    assert part in src, part
    assert part in MOCK_STOPPED_ORDER_ERROR_TAIL, part
    # ⑵ 끝줄 — 폰은 «자리» 를 적고(기기를 안다), 서버는 안 적는다(기기를 모른다).
    assert "${INSTANCE_START_WHERE} 을 누른 뒤 낸 주문부터 「계좌 → 체결」 에 뜹니다." in src
    assert "낸 주문부터" in MOCK_STOPPED_ORDER_ERROR_TAIL
    assert "INSTANCE_START_WHERE" not in MOCK_STOPPED_ORDER_ERROR_TAIL
    assert "시스템」 탭 › 「" not in MOCK_STOPPED_ORDER_ERROR_TAIL


def test_멎은_꼬리의_끝줄도_기기를_밝혀_적는다():
    """★PC 프로그램에 «0곳» 인 목록을 약속하지 않는다(2026-10-01 · 조각 ᵈʳᵛ-ᵒʳᵈᵗˣᵗᵈʳᶦᶠᵗ¹)★

    이 꼬리의 끝줄은 「… 낸 주문부터 「계좌 → 체결」 에 뜹니다」 — 이 꼬리에서 고객이
    «다음에 무엇을 하면 확인할 수 있는가» 를 읽는 **단 한 줄**이고, 부정문이 아니라
    **약속**이다. 그런데 그 목록은 폰에만 있다(`executed_ledger_place` 머리말의 실측 —
    `/api/account/executed` 호출이 PC 소스 전체에 0건). 밝혀 적지 않으면 PC 고객은
    계좌를 켠 뒤 생기지 않을 목록을 기다리거나, 이름이 비슷한 「체결」 탭(키움 브리지
    당일 국내주식 · 예약매매 체결 — **다른 장부**)의 빈 목록을 보고 「안 나갔구나」로
    읽고 같은 주문을 한 번 더 낸다.
    ★바로 위 `MOCK_RUNNING_ORDER_ERROR_TAIL` 과 같은 한 벌을 쓰는가까지 묻는다★
    표를 두 벌로 두면 기기 안내를 고친 날 한쪽만 바뀐다.
    """
    from app.services.order_error_text import (
        MOCK_RUNNING_ORDER_ERROR_TAIL,
        MOCK_STOPPED_ORDER_ERROR_TAIL,
        executed_ledger_place,
    )

    assert f"낸 주문부터 {executed_ledger_place()} 에 뜹니다." in (
        MOCK_STOPPED_ORDER_ERROR_TAIL
    )
    # 두 꼬리가 **같은 한 벌**을 쓴다 — 기기 안내 글자가 갈리지 않는다.
    note = "(폰 앱에 있습니다 — PC 프로그램에는 이 목록이 없습니다)"
    assert note in MOCK_RUNNING_ORDER_ERROR_TAIL
    assert note in MOCK_STOPPED_ORDER_ERROR_TAIL
    # ★«약속» 하는 자리에만 붙였다★ 앞 부정문(「… 에도 … 에도 남지 않습니다」)은
    #   못 찾은 PC 고객이 잃는 것이 없어 종전 글자 그대로다(조각 ᵈʳᵛ-q¹ 의 규칙).
    assert "앱 「계좌 → 체결」 에도 「미체결」 목록에도 남지 않습니다(안" in (
        MOCK_STOPPED_ORDER_ERROR_TAIL
    )
    assert MOCK_STOPPED_ORDER_ERROR_TAIL.count(note) == 1


def test_멎은_꼬리를_고쳐도_경고_한_줄은_그대로다():
    r"""★PC·폰이 ⚠️ 로 떼어 그리는 절이 기기 안내를 데려가지 않는가★

    두 화면은 `orderResultWarning.ACTION_CLAUSE` 로 «다시 내기 전에 … 확인해 주세요»
    를 통째로 떼어 ⚠️ 한 줄로 세운다. 그 정규식 꼬리 `(?:\([^)]*\))?` 는 「주세요.」
    **바로 뒤** 괄호를 데려가는데, 이번에 넣은 괄호는 그 뒤 **다음 문장 안**에 선다 —
    경고 한 줄은 고치기 전과 글자까지 같아야 한다.
    """
    import re

    from app.services.order_error_text import MOCK_STOPPED_ORDER_ERROR_TAIL

    action_clause = re.compile(
        r"(?:같은 주문을 )?다시 (?:누르기|내기|시도하기) 전에[\s\S]*?확인해\s?주세요\.?(?:\([^)]*\))?"
    )
    m = action_clause.search(MOCK_STOPPED_ORDER_ERROR_TAIL)
    assert m is not None
    assert m.group(0) == (
        "같은 주문을 다시 내기 전에, 그 두 목록이 비어 있는 것이 «안 나갔다»는 뜻은 "
        "아니라는 점을 확인해 주세요."
    )
    # 기기 안내는 경고 밖에 남는다 — 본문 쪽이다.
    assert "PC 프로그램에는" not in m.group(0)


def test_안_물어본_회와_실계좌는_이_값을_보지_않는다():
    """기본값은 모름이다 — 모르는 회에 「멎어 있어서」라고 적지 않는다(§178)."""
    exc = ReadTimeout("t")
    assert order_error_message(exc, is_mock=True) == order_error_message(
        exc, is_mock=True, stopped_no_ledger=False
    )
    # 실계좌에는 이 갈래가 없다.
    assert order_error_message(exc, is_mock=False, stopped_no_ledger=True) == (
        order_error_message(exc, is_mock=False)
    )
    assert ORDER_ERROR_TAIL in order_error_message(
        exc, is_mock=None, stopped_no_ledger=True
    )


def test_둘_다_참이면_뜨는_곳이_있는_쪽을_따른다():
    """판정 둘은 배타적이라(도는 회 / 멎은 회) 라우트에서 같이 참이 될 수 없다.
    그래도 «없다»고 먼저 말해 버리면 뜨는 목록을 안 보게 된다 — 순서를 못박는다."""
    from app.services.order_error_text import MOCK_RUNNING_ORDER_ERROR_TAIL

    msg = order_error_message(
        ReadTimeout("t"), is_mock=True, executed_tab=True, stopped_no_ledger=True
    )
    assert MOCK_RUNNING_ORDER_ERROR_TAIL in msg


# ── 판정 한 벌(`paper_engine_stopped_has_no_ledger`) ──────────────────────────


def test_멎은_장부없음_판정은_셋을_다_알아야_참이다():
    from app.services.instance_open_orders import (
        paper_engine_stopped_has_no_ledger as f,
    )

    # 제품 안 가상엔진 + 멎은 것이 확인된 회 — 가리킬 곳이 없다.
    for st in ("stopped", "paused", "error"):
        assert f("crypto", "upbit", True, st) is True
        assert f("stock", "mock", True, st) is True
    # 도는 회는 「계좌 → 체결」 에 정말로 뜬다 — 이 갈래가 아니다.
    assert f("crypto", "upbit", True, "running") is False
    # ★모르면 말하지 않는다★ 상태를 못 받은 회에 「멎어 있어」라고 적지 않는다.
    for st in (None, "", "   "):
        assert f("crypto", "upbit", True, st) is False
    # `spot`·`futures` 는 **도는 회에도** 그 탭에 0건이라 「멎어 있어서」가 사유가 아니다.
    assert f("spot", "binance", True, "stopped") is False
    assert f("futures", "binance", True, "stopped") is False
    # KIS 모의투자는 멎어 있어도 증권사에 직접 묻는 미체결 칸이 답한다.
    assert f("us_stock", "kis", True, "stopped") is False
    assert f("stock", "hantu", True, "stopped") is False
    # 실계좌는 이 갈래가 아니다.
    assert f("crypto", "upbit", False, "stopped") is False


def test_두_판정은_같은_회에_동시에_참이_되지_않는다():
    from app.services.instance_open_orders import (
        paper_engine_executed_tab_shows as shows,
        paper_engine_stopped_has_no_ledger as none_,
    )

    for ac, bt in (("crypto", "upbit"), ("stock", "mock"), ("spot", "binance"),
                   ("us_stock", "kis"), ("stock", "hantu")):
        for mock in (True, False):
            for st in ("running", "stopped", "paused", None, ""):
                assert not (shows(ac, bt, mock, st) and none_(ac, bt, mock, st))


def test_인스턴스_주문_라우트는_멎은_회도_넘긴다():
    import io
    import pathlib
    import re as _re

    root = pathlib.Path(__file__).resolve().parents[1]
    src = io.open(root / "app/api/routes/instances.py", encoding="utf-8").read()
    call = _re.search(r"order_error_message\(\s*e\b[\s\S]*?\n        \)", src)
    assert call is not None
    assert "stopped_no_ledger=paper_engine_stopped_has_no_ledger(" in call.group(0)


# ─────────────────────────────────────────────────────────────────────────────
# ★KIS 모의투자는 «증권사에 진짜로 걸려 있다»(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ)★
#
# 모의 해외주식(`kis_us`)·한투 모의 국내주식은 제품 안 가상엔진이 아니라 **실제 KIS
# 모의투자 서버**로 나간다. 그래서 위 두 판정이 모두 거짓이라 종전 꼬리
# (「체결·미체결 내역과 잔고를 … 확인해 주세요」)를 받았는데, 그 두 장부는 이 계좌에서
# **언제나 0건**이다 — 주문은 증권사에 걸려 있는데 고객은 빈 목록 둘을 보고
# 「안 나갔구나」로 읽고 같은 주문을 한 번 더 냈다.


def test_KIS_모의는_증권사_미체결_칸을_짚는다():
    from app.services.order_error_text import KIS_PAPER_ORDER_ERROR_TAIL

    msg = order_error_message(ReadTimeout("t"), is_mock=True, kis_paper_panel=True)
    assert KIS_PAPER_ORDER_ERROR_TAIL in msg
    # 0건인 장부 둘로 보내지 않는다.
    assert "체결·미체결 내역과 잔고를 반드시 확인해 주세요" not in msg
    # 「계좌 → 체결」 에는 «없다» 고 밝힌다(빈 탭을 보고 「안 나갔구나」로 읽지 않게).
    assert "앱 「계좌 → 체결」 에는 이 주문이 남지 않습니다" in msg
    # ★모의인데 왜 증권사인가 — 그 말을 먼저 푼다★
    assert "모의투자여도 증권사 모의투자 서버로 실제 주문이 나갑니다" in msg
    # ★실패로 단정하지 않는 것은 종전 그대로다(§178)★
    assert "접수됐는지는 확인되지 않았습니다" in msg
    assert "주문 실패" not in msg
    # 「멎어 있어서」·「[시작] 한 뒤」 는 제품 안 엔진의 말이라 이 계좌에 거짓이다.
    assert "멎어 있어" not in msg and "[시작]" not in msg


def test_KIS_모의_꼬리도_다시_내기_전에_확인하라를_말한다():
    """PC·폰이 이 «행동» 절을 `orderResultWarning.ACTION_CLAUSE` 로 떼어 ⚠️ 한 줄로
    그린다 — 절이 깨지면 강조가 조용히 사라진다. 뒤 괄호까지 **붙여 쓴** 것이라
    「체결된 주문은 그 칸에 없습니다」 도 같은 줄에 실린다."""
    import re

    from app.services.order_error_text import KIS_PAPER_ORDER_ERROR_TAIL

    action = re.compile(
        r"(?:같은 주문을 )?다시 (?:누르기|내기|시도하기) 전에[\s\S]*?"
        r"확인해\s?주세요\.?(?:\([^)]*\))?"
    )
    m = action.search(KIS_PAPER_ORDER_ERROR_TAIL)
    assert m is not None
    assert "「증권사 미체결 주문」 칸" in m.group(0)
    assert "체결된 주문은 그 칸에 없습니다" in m.group(0)


def test_KIS_모의_꼬리는_폰이_쓰는_문장_그대로다():
    """★새 문구를 짓지 않았다★ 폰 `kisPaperOrderCheckText` 원문이 바뀌면 여기서
    깨진다 — 같은 사정을 두 자리가 다르게 말하지 않는다."""
    import io
    import pathlib

    from app.services.order_error_text import KIS_PAPER_ORDER_ERROR_TAIL

    root = pathlib.Path(__file__).resolve().parents[2]
    src = io.open(
        root / "alpha-mobile/src/lib/orderPlaceResult.ts", encoding="utf-8"
    ).read()
    for part in (
        "이 계좌는 모의투자여도 ",
        " 모의투자 서버로 실제 주문이 나갑니다",
        "(체결된 주문은 그 칸에 없습니다). ",
        "앱 「계좌 → 체결」 에는 이 주문이 남지 않습니다.",
    ):
        assert part in src, part
        assert part.strip() in KIS_PAPER_ORDER_ERROR_TAIL, part


def test_KIS_모의_갈래도_안_물어본_회와_실계좌는_보지_않는다():
    exc = ReadTimeout("t")
    assert order_error_message(exc, is_mock=True) == order_error_message(
        exc, is_mock=True, kis_paper_panel=False
    )
    assert order_error_message(exc, is_mock=False, kis_paper_panel=True) == (
        order_error_message(exc, is_mock=False)
    )
    assert ORDER_ERROR_TAIL in order_error_message(
        exc, is_mock=None, kis_paper_panel=True
    )


def test_세_꼬리가_서로_베끼지_않았다():
    """세 갈래는 서로 다른 곳을 짚는다 — 한 벌로 뭉치면 둘이 거짓이 된다."""
    from app.services.order_error_text import (
        KIS_PAPER_ORDER_ERROR_TAIL,
        MOCK_ORDER_ERROR_TAIL,
        MOCK_RUNNING_ORDER_ERROR_TAIL,
        MOCK_STOPPED_ORDER_ERROR_TAIL,
    )

    tails = (
        MOCK_ORDER_ERROR_TAIL,
        MOCK_RUNNING_ORDER_ERROR_TAIL,
        MOCK_STOPPED_ORDER_ERROR_TAIL,
        KIS_PAPER_ORDER_ERROR_TAIL,
    )
    assert len(set(tails)) == len(tails)


# ── 판정 한 벌(`kis_paper_open_orders_panel_answers`) ─────────────────────────


def test_KIS_모의_판정은_그_칸이_정말_답하는_회만_참이다():
    from app.services.instance_open_orders import (
        kis_paper_open_orders_panel_answers as f,
    )

    # 한투 모의 국내주식(OpenAPI) · 모의 해외주식 — `get_open_orders` 가 실재한다.
    for bt in ("hantu", "kis", "korea", "koreainvestment", "KIS"):
        assert f("stock", bt, True, "openapi") is True
    assert f("us_stock", "kis_us", True, None) is True
    # 연결 방식을 안 준 국내주식은 라우트 기본값(`openapi`)과 같게 본다.
    assert f("stock", "hantu", True, None) is True

    # ★키움 OCX 브리지는 그 칸이 답하지 못한다★ 라우트가 키 검사보다 먼저
    #   `adapter_no_open_orders` 로 답한다 — 그 브리지에 조회 메서드가 0개다.
    assert f("stock", "hantu", True, "ocx") is False
    assert f("stock", "kiwoom", True, "ocx") is False
    # ★Alpaca 모의도 아니다★ 그 어댑터의 `get_orders` 는 미체결 목록이 아니다.
    assert f("us_stock", "alpaca", True, None) is False
    # 제품 안 가상엔진(증권사 `mock`)은 다른 판정 둘이 본다.
    assert f("stock", "mock", True, "openapi") is False
    # 코인·현물·선물은 이 갈래가 아니다.
    for ac in ("crypto", "spot", "futures"):
        assert f(ac, "upbit", True, None) is False
    # ★모르면 말하지 않는다(§178)★
    for bad in (None, "", "   "):
        assert f(bad, "hantu", True, None) is False
        assert f("stock", bad, True, None) is False
    # 실계좌는 이 갈래가 아니다(실계좌 꼴 그대로 말한다).
    assert f("stock", "hantu", False, "openapi") is False
    assert f("us_stock", "kis_us", None, None) is False


def test_세_판정은_같은_회에_동시에_참이_되지_않는다():
    from app.services.instance_open_orders import (
        kis_paper_open_orders_panel_answers as kis,
        paper_engine_executed_tab_shows as shows,
        paper_engine_stopped_has_no_ledger as none_,
    )

    for ac, bt in (("crypto", "upbit"), ("stock", "mock"), ("spot", "binance"),
                   ("us_stock", "kis_us"), ("stock", "hantu"), ("stock", "kiwoom")):
        for mock in (True, False, None):
            for st in ("running", "stopped", "paused", None, ""):
                for ct in ("openapi", "ocx", None):
                    flags = (shows(ac, bt, mock, st), none_(ac, bt, mock, st),
                             kis(ac, bt, mock, ct))
                    assert sum(1 for x in flags if x) <= 1, (ac, bt, mock, st, ct)


def test_인스턴스_주문_라우트는_KIS_모의_회도_넘긴다():
    import io
    import pathlib
    import re as _re

    root = pathlib.Path(__file__).resolve().parents[1]
    src = io.open(root / "app/api/routes/instances.py", encoding="utf-8").read()
    call = _re.search(r"order_error_message\(\s*e\b[\s\S]*?\n        \)", src)
    assert call is not None
    assert "kis_paper_panel=kis_paper_open_orders_panel_answers(" in call.group(0)
    # ★`connection_type` 까지 봐야 키움 OCX 브리지가 갈린다★
    assert 'getattr(inst, "connection_type", None)' in call.group(0)


# ─────────────────────────────────────────────────────────────────────────────
# ★실계좌 갈래 — 돈이 나가는 회를 «0건인 장부 둘» 로 보내지 않는다
#   (2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′)★
# ─────────────────────────────────────────────────────────────────────────────


def test_실계좌_KIS_회는_증권사_미체결_칸을_짚는다():
    """`ORDER_ERROR_TAIL` 이 가리키던 두 장부는 실계좌에서 언제나 0건이다."""
    from app.services.order_error_text import (
        LIVE_ORDER_ERROR_TAIL, ORDER_ERROR_TAIL, order_error_message,
    )

    # ★자산군을 넘긴다★ 칸 이름이 자산군마다 다르다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ²) —
    #   `LIVE_ORDER_ERROR_TAIL` 은 국내·해외주식 회의 글자다.
    msg = order_error_message(
        TimeoutError(), is_mock=False, live_open_orders_panel=True, asset_class="stock",
    )
    assert LIVE_ORDER_ERROR_TAIL in msg
    assert ORDER_ERROR_TAIL not in msg
    # 여태 보내던 두 이름이 한 번도 안 나와야 한다 — 그 목록은 언제나 비어 있다.
    assert "미체결 목록과 체결내역" not in msg
    # 실계좌의 머리말을 그대로 쓴다 — 「모의투자 계좌에」 라고 적으면 고객이
    # 돈 나간 자리를 안 본다(§178).
    assert "증권사·거래소로 나갔는지는 확인되지 않았습니다" in msg
    assert "모의투자 계좌에 접수됐는지" not in msg
    # 그 칸이 «비어 있어도 안 나갔다는 뜻이 아니다» 까지 적는다.
    assert "체결된 주문은 그 칸에 없습니다" in msg


def test_안_물어본_회는_종전_꼬리_글자_그대로다():
    """★«모르는» 회만 종전 꼬리다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²″)★

    `is_mock=False` 는 **실계좌라고 확인한** 회라 더는 0건인 장부 둘로 안 보낸다.
    가르는 것이 바로 그 확인이다 — 모르는 회에 「앱에 안 남습니다」라고 적으면
    모의였을 때 거짓이 된다(그 계좌는 「계좌 → 체결」 에 정말로 뜬다).
    """
    from app.services.order_error_text import ORDER_ERROR_TAIL, order_error_message

    assert ORDER_ERROR_TAIL in order_error_message(TimeoutError(), is_mock=None)
    assert ORDER_ERROR_TAIL not in order_error_message(TimeoutError(), is_mock=False)


# ─────────────────────────────────────────────────────────────────────────────
# ★칸이 답하지 «못하는» 실계좌 — 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²″
#
# 판정 셋이 모두 거짓인 실계좌(키움·대신·NH·이베스트 · 키움 OCX 브리지 · Alpaca ·
# 키를 아직 안 건 실계좌)는 여태 맨 위 `ORDER_ERROR_TAIL` 을 받았다. 그 두 장부는
# 실계좌에서 구조적으로 0건이라, **돈이 나가는 계좌**에 빈 목록 둘을 가리킨 셈이다.
# ─────────────────────────────────────────────────────────────────────────────


def test_칸이_못_답하는_실계좌는_0건인_장부_둘로_안_간다():
    from app.services.order_error_text import (
        LIVE_NO_LEDGER_ORDER_ERROR_TAIL, ORDER_ERROR_TAIL, order_error_message,
    )

    msg = order_error_message(TimeoutError(), is_mock=False, live_open_orders_panel=False)
    assert LIVE_NO_LEDGER_ORDER_ERROR_TAIL in msg
    # 여태 보내던 두 이름이 한 번도 안 나와야 한다 — 실계좌에서 언제나 비어 있다.
    assert ORDER_ERROR_TAIL not in msg
    assert "미체결 목록과 체결내역" not in msg
    # 없는 칸을 새로 짚지도 않는다 — 앱 안에는 가리킬 곳이 없는 회다.
    assert "미체결 주문」 칸에서 확인해 주세요" not in msg
    # 그 주문이 «정말로 있는» 곳은 말한다.
    assert "증권사·거래소에서 직접 확인해 주세요" in msg
    # ★«없다» 가 «안 나갔다» 가 아니라는 것까지 적는다★
    assert "안 나갔다는 뜻이 아닙니다" in msg
    # 실계좌의 머리말 그대로다 — 「모의투자 계좌에」 라고 적으면 돈 나간 자리를 안 본다.
    assert "증권사·거래소로 나갔는지는 확인되지 않았습니다" in msg
    assert "모의투자 계좌에 접수됐는지" not in msg


def test_칸이_답하는_실계좌는_이_꼬리를_안_받는다():
    """칸을 짚을 수 있는 회에 「앱에 안 남습니다」라고 적으면 확인을 포기하게 만든다."""
    from app.services.order_error_text import (
        LIVE_NO_LEDGER_ORDER_ERROR_TAIL, LIVE_ORDER_ERROR_TAIL, order_error_message,
    )

    msg = order_error_message(
        TimeoutError(), is_mock=False, live_open_orders_panel=True, asset_class="stock",
    )
    assert LIVE_ORDER_ERROR_TAIL in msg
    assert LIVE_NO_LEDGER_ORDER_ERROR_TAIL not in msg


def test_모의_회는_이_꼬리를_받지_않는다():
    """모의 갈래 넷은 한 글자도 안 바뀐다 — 그쪽에는 정말로 뜨는 탭이 있다."""
    from app.services.order_error_text import (
        LIVE_NO_LEDGER_ORDER_ERROR_TAIL, MOCK_ORDER_ERROR_TAIL, order_error_message,
    )

    msg = order_error_message(TimeoutError(), is_mock=True)
    assert MOCK_ORDER_ERROR_TAIL in msg
    assert LIVE_NO_LEDGER_ORDER_ERROR_TAIL not in msg


def test_새_꼬리도_행동_한_줄이_떼어진다():
    """★PC·폰이 정규식으로 «행동» 을 떼어 ⚠️ 한 줄로 그린다★ 절이 깨지면 강조가
    조용히 사라지고 제목이 다시 「주문 실패」로 단정된다."""
    import re

    from app.services.order_error_text import (
        LIVE_NO_LEDGER_ORDER_ERROR_TAIL, LIVE_ORDER_UNKNOWN_HEAD,
    )

    # `alpha-mobile/src/lib/orderResultWarning.ts` 의 `ACTION_CLAUSE` 그대로.
    action = re.compile(
        r"(?:같은 주문을 )?다시 (?:누르기|내기|시도하기) 전에[\s\S]*?확인해\s?주세요\.?"
    )
    m = action.search(LIVE_NO_LEDGER_ORDER_ERROR_TAIL)
    assert m is not None
    assert m.group(0).endswith("증권사·거래소에서 직접 확인해 주세요.")
    # ★머리말 한 마디는 한 글자도 안 바뀐다★ 폰·PC 가 이 마디로 «모름» 을 가른다
    #   (`orderPlaceResult.orderReasonSaysUnknown`).
    assert LIVE_NO_LEDGER_ORDER_ERROR_TAIL.startswith(LIVE_ORDER_UNKNOWN_HEAD)


def test_모의_회는_실계좌_꼬리를_받지_않는다():
    """`is_mock` 이 참이면 이 값은 보지 않는다 — 모의에 「증권사·거래소」는 거짓이다."""
    from app.services.order_error_text import (
        LIVE_ORDER_ERROR_TAIL, MOCK_ORDER_ERROR_TAIL, order_error_message,
    )

    msg = order_error_message(TimeoutError(), is_mock=True, live_open_orders_panel=True)
    assert LIVE_ORDER_ERROR_TAIL not in msg
    assert MOCK_ORDER_ERROR_TAIL in msg


def test_실계좌_판정은_조회가_있는_증권사만_참이다():
    from app.services.instance_open_orders import live_open_orders_panel_answers as live

    # 답하는 연결 — 어댑터에 `get_open_orders` 가 실제로 있는 것만.
    assert live("stock", "hantu", False) is True
    assert live("stock", "korea", False) is True
    assert live("us_stock", "kis_us", False) is True
    # 모의는 이 갈래가 아니다(판정 셋이 따로 본다).
    assert live("stock", "hantu", True) is False
    # 조회 메서드가 0개인 증권사·브리지.
    assert live("stock", "kiwoom", False) is False
    assert live("stock", "hantu", False, "ocx") is False
    assert live("us_stock", "alpaca", False) is False
    # 안 센 자산군은 참이라 하지 않는다(§178).
    assert live("crypto", "upbit", False) is False
    assert live("futures", "binance", False) is False
    # 모르면 거짓.
    assert live("", "", False) is False
    assert live(None, None, False) is False


def test_네_판정은_같은_회에_동시에_참이_되지_않는다():
    from app.services.instance_open_orders import (
        kis_paper_open_orders_panel_answers as kis,
        live_open_orders_panel_answers as live,
        paper_engine_executed_tab_shows as shows,
        paper_engine_stopped_has_no_ledger as none_,
    )

    for ac, bt in (("crypto", "upbit"), ("stock", "mock"), ("spot", "binance"),
                   ("us_stock", "kis_us"), ("stock", "hantu"), ("stock", "kiwoom")):
        for mock in (True, False, None):
            for st in ("running", "stopped", "paused", None, ""):
                for ct in ("openapi", "ocx", None):
                    flags = (shows(ac, bt, mock, st), none_(ac, bt, mock, st),
                             kis(ac, bt, mock, ct), live(ac, bt, mock, ct))
                    assert sum(1 for x in flags if x) <= 1, (ac, bt, mock, st, ct)


def test_새_꼬리도_행동_한_줄이_떼어진다():
    """PC·폰이 ⚠️ 한 줄로 떼어 그리는 절이 그대로 물려 있어야 한다.

    정규식은 폰 `orderResultWarning.ACTION_CLAUSE` 의 것을 글자 그대로 옮긴 것이다 —
    낱말이 어긋나면 강조가 **조용히** 사라진다.
    """
    import re

    from app.services.order_error_text import LIVE_ORDER_ERROR_TAIL

    action = re.compile(
        r"(?:같은 주문을 )?다시 (?:누르기|내기|시도하기) 전에[\s\S]*?"
        r"확인해\s?주세요\.?(?:\([^)]*\))?"
    )
    m = action.search(LIVE_ORDER_ERROR_TAIL)
    assert m is not None
    assert "「증권사 미체결 주문」 칸(폰은 「주문 → 정정/취소」 탭 안)에서 확인해 주세요" in m.group(0)


def test_인스턴스_주문_라우트는_실계좌_회도_넘긴다():
    import io
    import pathlib
    import re as _re

    root = pathlib.Path(__file__).resolve().parents[1]
    src = io.open(root / "app/api/routes/instances.py", encoding="utf-8").read()
    call = _re.search(r"order_error_message\(\s*e\b[\s\S]*?\n        \)", src)
    assert call is not None
    assert "live_open_orders_panel_answers(" in call.group(0)
    # ★실계좌 현물·선물도 같은 자리로 넘어와야 한다★
    assert "live_ccxt_open_orders_panel_answers(" in call.group(0)
    # 키를 «있다» 고 확인한 회에만 짚는다 — 두 판정이 같은 값을 본다.
    assert call.group(0).count("_has_keys") == 2


# ─────────────────────────────────────────────────────────────────────────────
# ★실계좌 «현물·선물» 도 0건인 장부 둘로 보내고 있었다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ)★
#
# 앞 조각은 증권사 표로 가를 수 있는 국내·해외주식만 갈랐고, 글로벌 거래소
# (`spot`·`futures`)는 「안 센 것을 참이라 하지 않는다」며 종전 꼬리
# (`ORDER_ERROR_TAIL` — 「미체결 목록과 체결내역을」)에 남겨 두었다. 그 두 장부는
# 실계좌에서 구조적으로 0건이다. 하필 이 갈래는 라우트 `except` 가 **실제로 닿는**
# 자리다 — 두 ccxt 어댑터의 `create_order` 는 예외를 되던진다(국내 코인 어댑터 셋과
# 달리 삼키지 않는다).
# ─────────────────────────────────────────────────────────────────────────────


class _FakeCcxtAdapter:
    """`SpotCCXTAdapter`/`CCXTAdapter` 가 «실전으로 섰을 때» 내는 값만 흉내 낸다."""

    def __init__(self, mock: bool = False, has_get_orders: bool = True) -> None:
        self._mock = mock
        if has_get_orders:
            self.get_orders = lambda symbol=None: []


def test_실계좌_현물선물_판정은_ccxt_로_선_어댑터에만_참이다():
    from app.services.instance_open_orders import (
        live_ccxt_open_orders_panel_answers as ccxt_live,
    )

    live_adapter = _FakeCcxtAdapter()
    assert ccxt_live("spot", False, True, live_adapter) is True
    assert ccxt_live("futures", False, True, live_adapter) is True

    # 모의는 이 갈래가 아니다(판정 셋이 따로 본다).
    assert ccxt_live("spot", True, True, live_adapter) is False
    # 키가 없으면 그 칸은 `no_keys` 사유 문장만 낸다 — 거기로 보내지 않는다.
    assert ccxt_live("spot", False, False, live_adapter) is False
    # 모르면 말하지 않는다(§178) — `None` 은 참이 아니다.
    assert ccxt_live("spot", False, None, live_adapter) is False
    # 인메모리로 강등된 어댑터는 라우트가 `mock_adapter` 로 답한다.
    assert ccxt_live("spot", False, True, _FakeCcxtAdapter(mock=True)) is False
    # `_mock` 을 아예 안 가진 종류(KIS·업비트·MockBroker)는 이 판정이 센 어댑터가 아니다.
    assert ccxt_live("spot", False, True, object()) is False
    # 조회 메서드가 없으면 라우트가 `adapter_no_open_orders` 로 답한다.
    assert ccxt_live(
        "futures", False, True, _FakeCcxtAdapter(has_get_orders=False)
    ) is False
    # 안 센 자산군은 참이라 하지 않는다 — 코인은 어댑터를 짓는 길이 다르다.
    assert ccxt_live("crypto", False, True, live_adapter) is False
    assert ccxt_live("stock", False, True, live_adapter) is False
    # 모르면 거짓.
    assert ccxt_live("", False, True, live_adapter) is False
    assert ccxt_live(None, False, True, live_adapter) is False


def test_실계좌_현물선물은_이제_칸을_가리키는_꼬리를_받는다():
    from app.services.instance_open_orders import (
        live_ccxt_open_orders_panel_answers as ccxt_live,
    )
    from app.services.order_error_text import (
        LIVE_ORDER_ERROR_TAIL, ORDER_ERROR_TAIL, order_error_message,
    )

    flag = ccxt_live("futures", False, True, _FakeCcxtAdapter())
    msg = order_error_message(
        TimeoutError(), is_mock=False, live_open_orders_panel=flag, asset_class="futures",
    )
    # ★칸을 «화면에 있는 이름» 으로 짚는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ²)★ 글로벌 거래소
    #   계좌의 그 칸은 「거래소 미체결 주문」 이다 — 여태 「증권사」라고 적어 보냈다.
    assert "「거래소 미체결 주문」 칸(폰은 「주문 → 정정/취소」 탭 안)에서 확인해 주세요" in msg
    assert "증권사 미체결 주문" not in msg
    assert LIVE_ORDER_ERROR_TAIL not in msg
    # 언제나 0건인 장부 둘을 **한 번도** 안 짚어야 한다.
    assert ORDER_ERROR_TAIL not in msg
    assert "미체결 목록과 체결내역" not in msg


def test_키가_없는_실계좌는_주식도_그_칸을_안_짚는다():
    """`GET /{id}/open-orders` 는 키가 없으면 `no_keys` 사유만 낸다.

    ★모르는 회(`None`)는 종전 그대로다★ 안 물어본 회를 「키가 없다」로 단정하면
    실제로 키가 있던 계좌가 짚을 곳을 잃는다(§178).
    """
    from app.services.instance_open_orders import live_open_orders_panel_answers as live

    assert live("stock", "hantu", False, None, True) is True
    assert live("stock", "hantu", False, None, False) is False
    assert live("us_stock", "kis_us", False, None, False) is False
    assert live("stock", "hantu", False, None, None) is True


def test_다섯_판정은_같은_회에_동시에_참이_되지_않는다():
    from app.services.instance_open_orders import (
        kis_paper_open_orders_panel_answers as kis,
        live_ccxt_open_orders_panel_answers as ccxt_live,
        live_open_orders_panel_answers as live,
        paper_engine_executed_tab_shows as shows,
        paper_engine_stopped_has_no_ledger as none_,
    )

    adapter = _FakeCcxtAdapter()
    for ac, bt in (("crypto", "upbit"), ("stock", "mock"), ("spot", "binance"),
                   ("futures", "bybit"), ("us_stock", "kis_us"), ("stock", "hantu"),
                   ("stock", "kiwoom")):
        for mock in (True, False, None):
            for st in ("running", "stopped", None, ""):
                for ct in ("openapi", "ocx", None):
                    for hk in (True, False, None):
                        flags = (
                            shows(ac, bt, mock, st), none_(ac, bt, mock, st),
                            kis(ac, bt, mock, ct), live(ac, bt, mock, ct, hk),
                            ccxt_live(ac, mock, hk, adapter),
                        )
                        assert sum(1 for x in flags if x) <= 1, (ac, bt, mock, st, ct, hk)


def test_새_갈래는_문장을_새로_짓지_않았다():
    """실계좌 현물·선물은 이미 있던 꼬리를 그대로 쓴다 — 꼬리 수가 늘지 않았다."""
    from app.services import order_error_text as t

    tails = {
        t.ORDER_ERROR_TAIL, t.LIVE_ORDER_ERROR_TAIL, t.KIS_PAPER_ORDER_ERROR_TAIL,
        t.MOCK_ORDER_ERROR_TAIL, t.MOCK_RUNNING_ORDER_ERROR_TAIL,
        t.MOCK_STOPPED_ORDER_ERROR_TAIL,
    }
    assert len(tails) == 6


# ─────────────────────────────────────────────────────────────────────────────
# ★짚은 칸의 «이름» 이 화면에 없었다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ²)★
#
# 앞 조각이 글로벌 거래소(`spot`·`futures`) 실계좌를 `LIVE_ORDER_ERROR_TAIL` 로
# 데려왔는데, 그 꼬리는 「증권사 미체결 주문」 을 **글자로 박고** 있었다. 화면이 그
# 칸을 그리는 이름은 `openOrdersTitle(assetClass)` 이고 코인·현물·선물은
# 「거래소 미체결 주문」 이다 — 즉 주문이 나갔는지 모르는 회에 고객을 **없는 이름**으로
# 보냈다. 못 찾으면 확인을 포기하고 같은 주문을 한 번 더 낸다(실자금 이중 체결).
# ─────────────────────────────────────────────────────────────────────────────


def test_칸_이름은_자산군을_따른다():
    """국내·해외주식만 「증권사」다 — 나머지는 전부 「거래소」."""
    from app.services.order_error_text import open_orders_panel_venue as venue

    for ac in ("stock", "us_stock", "STOCK", " us_stock "):
        assert venue(ac) == "증권사", ac
    for ac in ("crypto", "spot", "futures", "kr_futures", "unknown_thing"):
        assert venue(ac) == "거래소", ac


def test_자산군을_모르는_회는_화면과_같은_쪽으로_간다():
    """★서버의 기본값(`stock`)이 아니라 «화면의» 기본값을 따른다(§178)★

    라우트는 빈 자산군을 `stock` 으로 읽지만(`ac = inst.asset_class or "stock"`),
    폰·PC 의 `openOrdersVenueLabel` 은 빈 값을 「거래소」로 읽는다. 이 문장이 짚는
    것은 **고객 눈에 보이는 칸 이름**이므로 화면 쪽이 맞다.
    """
    from app.services.order_error_text import open_orders_panel_venue as venue

    assert venue(None) == "거래소"
    assert venue("") == "거래소"
    assert venue("   ") == "거래소"


def test_칸_이름_규칙은_폰_PC_와_한_벌이다():
    """세 자리가 어긋나면 어느 한쪽이 없는 이름을 대게 된다 — 소스로 대조한다."""
    import io as _io
    import pathlib as _pathlib

    root = _pathlib.Path(__file__).resolve().parents[2]
    for rel in (
        "alpha-mobile/src/lib/coinOpenOrders.ts",
        "alpha-desktop/src/lib/coinOpenOrders.ts",
    ):
        src = _io.open(root / rel, encoding="utf-8").read()
        # 화면의 한 벌: `ac === 'us_stock' || ac === 'stock' ? '증권사' : '거래소'`
        assert "'us_stock'" in src and "'stock'" in src, rel
        assert "'증권사' : '거래소'" in src, rel


def test_꼬리에서_바뀌는_것은_칸_이름_한_마디뿐이다():
    """★문장을 새로 짓지 않았다★ 자산군만 갈리고 나머지는 한 글자도 안 바뀐다."""
    from app.services.order_error_text import (
        LIVE_ORDER_ERROR_TAIL, live_order_error_tail,
    )

    stock = live_order_error_tail("stock")
    coin = live_order_error_tail("crypto")
    assert stock == LIVE_ORDER_ERROR_TAIL
    assert stock.replace("「증권사 미체결 주문」", "「거래소 미체결 주문」") == coin


def test_새_꼬리도_행동_한_줄이_떼어진다_코인():
    """PC·폰이 ⚠️ 한 줄로 떼어 그리는 절이 자산군이 갈려도 그대로 물려 있어야 한다."""
    import re

    from app.services.order_error_text import live_order_error_tail

    action = re.compile(
        r"(?:같은 주문을 )?다시 (?:누르기|내기|시도하기) 전에[\s\S]*?"
        r"확인해\s?주세요\.?(?:\([^)]*\))?"
    )
    for ac in ("stock", "us_stock", "crypto", "spot", "futures", None):
        m = action.search(live_order_error_tail(ac))
        assert m is not None, ac
        assert "미체결 주문」 칸(폰은 「주문 → 정정/취소」 탭 안)에서 확인해 주세요" in m.group(0), ac


def test_주문_라우트가_자산군을_넘긴다():
    """넘기지 않으면 국내·해외주식 회가 「거래소 미체결 주문」 이라고 적힌다."""
    import io as _io
    import pathlib as _pathlib
    import re as _re

    root = _pathlib.Path(__file__).resolve().parents[1]
    src = _io.open(root / "app/api/routes/instances.py", encoding="utf-8").read()
    call = _re.search(r"order_error_message\(\s*e\b[\s\S]*?\n        \)", src)
    assert call is not None
    assert "asset_class=inst.asset_class" in call.group(0)


# ── 실계좌 코인 — 어댑터가 삼킨 사유의 «꼬리 한 마디» (조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹) ────
#
# 국내 코인 어댑터 셋은 주문 POST 예외를 삼키고 `ok:false + message` 로 답해 라우트의
# `except` 갈래를 지나지 않는다. 그래서 돈이 나가는 코인 실계좌만 종전 꼬리(언제나
# 0건인 장부 둘)를 받았다 — 빈 목록 둘을 보고 한 번 더 내면 실자금 이중 체결이다.


def test_종전_꼬리는_한_글자도_안_바뀌었다():
    """★앞 마디를 한 벌로 묶었을 뿐이다★ 폰·PC 가 글자까지 대조하는 원문이다."""
    from app.services.order_error_text import LIVE_ORDER_UNKNOWN_HEAD

    assert ORDER_ERROR_TAIL == (
        "이 주문이 증권사·거래소로 나갔는지는 확인되지 않았습니다 — "
        "같은 주문을 다시 내기 전에 미체결 목록과 체결내역을 반드시 확인해 주세요."
    )
    # 두 꼬리가 **나눠 쓰는** 마디여야 한다 — 하나라도 어긋나면 폰·PC 판정이 거짓이 된다.
    from app.services.order_error_text import live_order_error_tail

    assert ORDER_ERROR_TAIL.startswith(LIVE_ORDER_UNKNOWN_HEAD)
    for ac in ("stock", "us_stock", "crypto", "spot", "futures", None):
        assert live_order_error_tail(ac).startswith(LIVE_ORDER_UNKNOWN_HEAD), ac


def test_꼬리를_문_사유만_갈아_끼운다():
    from app.services.order_error_text import (
        live_order_error_tail, with_live_order_error_tail,
    )

    msg = f"{ORDER_VENUE_ERROR_HEAD} {ORDER_ERROR_TAIL} (HTTP 502, 오류 종류: X)"
    out = with_live_order_error_tail(msg, "crypto")
    # 꼬리만 갈렸다 — 머리말도 참조도 한 글자도 안 바뀐다.
    assert out == f"{ORDER_VENUE_ERROR_HEAD} {live_order_error_tail('crypto')} (HTTP 502, 오류 종류: X)"
    assert "미체결 목록과 체결내역" not in out
    assert "「거래소 미체결 주문」 칸(폰은 「주문 → 정정/취소」 탭 안)에서 확인해 주세요" in out


def test_거절이_확실한_회는_한_글자도_안_바뀐다():
    """4xx 갈래에는 이 꼬리가 없다 — 없는 불확실을 지어내지 않는다(§178)."""
    from app.services.order_error_text import with_live_order_error_tail

    rejected = f"{ORDER_REJECTED_HEAD} (HTTP 400, 오류 종류: HTTPStatusError)"
    assert with_live_order_error_tail(rejected, "crypto") == rejected
    assert with_live_order_error_tail("주문가능금액이 부족합니다.", "crypto") == (
        "주문가능금액이 부족합니다."
    )
    # 사유가 아예 없는 회(문자열이 아닌 값 포함)도 지어내지 않는다.
    assert with_live_order_error_tail("", "crypto") == ""
    assert with_live_order_error_tail(None, "crypto") == ""


def test_어댑터가_삼킨_5xx도_같이_갈린다():
    """`order_submit_failure_message` 의 5xx·타임아웃 두 갈래가 모두 꼬리를 문다."""
    from app.services.order_error_text import with_live_order_error_tail

    class _Resp:
        status_code = 503

    class _Err(Exception):
        response = _Resp()

    for exc in (_Err("x"), asyncio.TimeoutError()):
        built = order_submit_failure_message(exc)
        assert ORDER_ERROR_TAIL in built
        swapped = with_live_order_error_tail(built, "crypto")
        assert "「거래소 미체결 주문」 칸(폰은 「주문 → 정정/취소」 탭 안)에서 확인해 주세요" in swapped


def test_주문_라우트가_실계좌_코인_사유를_갈아_끼운다():
    """라우트가 이 함수를 안 부르면 코인 실계좌가 다시 0건인 장부 둘로 간다."""
    import io as _io
    import pathlib as _pathlib

    root = _pathlib.Path(__file__).resolve().parents[1]
    src = _io.open(root / "app/api/routes/instances.py", encoding="utf-8").read()
    assert '"message": _live_crypto_order_message(result, inst, broker),' in src
    assert 'getattr(result, "message", "")' in src  # 헬퍼 안에 그대로 남아 있다


# ── 칸이 답하지 «못하는» 실계좌 코인 (조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²″ᵞ) ──────────────────
#
# 국내 코인 어댑터 셋이 삼킨 사유는 라우트의 `except` 를 안 지난다. 그래서 「주문 →
# 정정/취소」 탭의 미체결 칸이 답하지 못하는 실계좌(키가 없거나 못 읽은 회)만
# 종전 꼬리 — 실계좌에서 구조적으로 0건인 장부 둘 — 로 가고 있었다.


class _FakeInst:
    def __init__(self, *, asset_class="crypto", is_mock=False):
        self.asset_class = asset_class
        self.is_mock = is_mock
        self.api_key_enc = ""
        self.api_secret_enc = ""


class _PanelAdapter:
    async def get_open_orders(self, *a, **kw):  # pragma: no cover - 존재만 본다
        return []


def _crypto_message(result_message, inst, broker=None):
    from app.api.routes.instances import _live_crypto_order_message

    class _R:
        message = result_message

    return _live_crypto_order_message(_R(), inst, broker)


def test_칸이_못_답하는_실계좌_코인은_앱_안에_없다고_적는다():
    from app.services.order_error_text import LIVE_NO_LEDGER_ORDER_ERROR_TAIL

    # 키가 없는 실계좌 — 그 칸은 `no_keys` 사유 문장만 낸다.
    built = order_submit_failure_message(asyncio.TimeoutError())
    assert ORDER_ERROR_TAIL in built

    out = _crypto_message(built, _FakeInst(), _PanelAdapter())
    assert LIVE_NO_LEDGER_ORDER_ERROR_TAIL in out
    # 0건인 장부 둘로는 이제 안 보낸다.
    assert "미체결 목록과 체결내역" not in out
    # 머리말·참조는 한 글자도 안 바뀐다(폰·PC 가 이 마디로 «모른다» 를 가른다).
    assert out.startswith(built.split(ORDER_ERROR_TAIL)[0])
    assert out.endswith(built.split(ORDER_ERROR_TAIL)[1])


def test_모르는_회와_모의는_한_글자도_안_바뀐다():
    """`is_mock` 이 `None`·참이면 종전 그대로다 — 없는 사실을 적지 않는다(§178)."""
    built = order_submit_failure_message(asyncio.TimeoutError())
    for is_mock in (None, True):
        out = _crypto_message(built, _FakeInst(is_mock=is_mock), _PanelAdapter())
        assert out == built, is_mock


def test_거절이_확실한_회는_이_갈래에서도_안_바뀐다():
    """꼬리가 애초에 없는 회(4xx·사유를 아는 회)는 원문 그대로다."""
    rejected = f"{ORDER_REJECTED_HEAD} (HTTP 400, 오류 종류: HTTPStatusError)"
    assert _crypto_message(rejected, _FakeInst(), _PanelAdapter()) == rejected
    assert _crypto_message("주문가능금액이 부족합니다.", _FakeInst()) == (
        "주문가능금액이 부족합니다."
    )
    assert _crypto_message(None, _FakeInst()) == ""


def test_두_갈래가_같은_꼬리를_쓴다():
    """예외가 라우트까지 올라온 회와 어댑터가 삼킨 회가 같은 계좌에 같은 말을 한다."""
    from app.services.order_error_text import LIVE_NO_LEDGER_ORDER_ERROR_TAIL

    raised = order_error_message(asyncio.TimeoutError(), is_mock=False)
    swallowed = _crypto_message(
        order_submit_failure_message(asyncio.TimeoutError()),
        _FakeInst(),
        _PanelAdapter(),
    )
    assert LIVE_NO_LEDGER_ORDER_ERROR_TAIL in raised
    assert LIVE_NO_LEDGER_ORDER_ERROR_TAIL in swallowed


def test_꼬리를_문_사유만_갈아_끼운다_없는_칸():
    from app.services.order_error_text import (
        LIVE_NO_LEDGER_ORDER_ERROR_TAIL, with_live_no_ledger_order_error_tail,
    )

    msg = f"{ORDER_VENUE_ERROR_HEAD} {ORDER_ERROR_TAIL} (HTTP 502, 오류 종류: X)"
    out = with_live_no_ledger_order_error_tail(msg)
    assert out == (
        f"{ORDER_VENUE_ERROR_HEAD} {LIVE_NO_LEDGER_ORDER_ERROR_TAIL} "
        "(HTTP 502, 오류 종류: X)"
    )
    assert with_live_no_ledger_order_error_tail("") == ""
    assert with_live_no_ledger_order_error_tail(None) == ""


def test_라우트가_실계좌_확인_회를_가른다():
    """이 문이 빠지면 키 없는 실계좌 코인이 다시 0건인 장부 둘로 간다."""
    import io as _io
    import pathlib as _pathlib

    root = _pathlib.Path(__file__).resolve().parents[1]
    src = _io.open(root / "app/api/routes/instances.py", encoding="utf-8").read()
    assert 'if getattr(inst, "is_mock", None) is False:' in src
    assert "return with_live_no_ledger_order_error_tail(message)" in src


# ── 모의 «모른다» 꼬리 넷이 한 마디를 나눠 쓴다 (2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²‴) ──
#
# PC 는 `MOCK_ORDER_ERROR_TAIL` **한 벌을 통째로** 물어 «모름» 을 갈랐다. 그 뒤 회차들이
# 모의 꼬리를 셋 더 지었고(`MOCK_RUNNING`·`MOCK_STOPPED`·`KIS_PAPER`) 그 셋은 그 판정에
# 한 번도 안 걸렸다 — 모의 주문이 예외로 끝난 회에 PC 가 「매수 실패 —」 로 단정하면서
# 바로 뒤에 서버가 준 「접수됐는지는 확인되지 않았습니다」 를 그대로 실었다(§178).
def test_모의_꼬리_넷이_같은_머리말로_시작한다():
    from app.services.order_error_text import (
        KIS_PAPER_ORDER_ERROR_TAIL,
        MOCK_ORDER_UNKNOWN_HEAD,
        MOCK_RUNNING_ORDER_ERROR_TAIL,
        MOCK_STOPPED_ORDER_ERROR_TAIL,
    )

    tails = (
        MOCK_ORDER_ERROR_TAIL,
        MOCK_RUNNING_ORDER_ERROR_TAIL,
        MOCK_STOPPED_ORDER_ERROR_TAIL,
        KIS_PAPER_ORDER_ERROR_TAIL,
    )
    for tail in tails:
        assert tail.startswith(MOCK_ORDER_UNKNOWN_HEAD), tail
    # 뒤 마디는 서로 달라야 한다 — 같아지면 갈라 둘 이유가 없다.
    assert len({t[len(MOCK_ORDER_UNKNOWN_HEAD):] for t in tails}) == len(tails)
    # 실계좌 머리말과 섞이지 않는다(그쪽은 「증권사·거래소로 나갔는지」다).
    from app.services.order_error_text import LIVE_ORDER_UNKNOWN_HEAD
    assert LIVE_ORDER_UNKNOWN_HEAD not in MOCK_ORDER_UNKNOWN_HEAD


def test_머리말을_뽑아도_고객_문장은_한_글자도_안_바뀐다():
    """머리말 추출이 문구를 바꾸지 않았다는 못질 — 옛 글자 그대로 대조한다."""
    from app.services.order_error_text import (
        KIS_PAPER_ORDER_ERROR_TAIL,
        MOCK_RUNNING_ORDER_ERROR_TAIL,
        MOCK_STOPPED_ORDER_ERROR_TAIL,
    )

    assert MOCK_ORDER_ERROR_TAIL == (
        "이 주문이 모의투자 계좌에 접수됐는지는 확인되지 않았습니다 — "
        "같은 주문을 다시 내기 전에 체결·미체결 내역과 잔고를 반드시 확인해 주세요."
    )
    assert MOCK_RUNNING_ORDER_ERROR_TAIL == (
        "이 주문이 모의투자 계좌에 접수됐는지는 확인되지 않았습니다 — "
        "같은 주문을 다시 내기 전에 "
        "「계좌 → 체결」(폰 앱에 있습니다 — PC 프로그램에는 이 목록이 없습니다)"
        "에서 확인해 주세요. "
        "아직 체결되지 않은 모의 주문은 그 목록에 없습니다(안 나갔다는 뜻이 아닙니다)."
    )
    assert MOCK_STOPPED_ORDER_ERROR_TAIL == (
        "이 주문이 모의투자 계좌에 접수됐는지는 확인되지 않았습니다 — "
        "이 계좌가 멎어 있어 이 주문은 앱 「계좌 → 체결」 에도 「미체결」 목록에도 남지 않습니다"
        "(안 나갔다는 뜻이 아닙니다). "
        "같은 주문을 다시 내기 전에, 그 두 목록이 비어 있는 것이 «안 나갔다»는 뜻은 아니라는 점을 "
        "확인해 주세요. "
        "계좌를 [시작] 한 뒤 낸 주문부터 "
        "「계좌 → 체결」(폰 앱에 있습니다 — PC 프로그램에는 이 목록이 없습니다)"
        " 에 뜹니다."
    )
    assert KIS_PAPER_ORDER_ERROR_TAIL == (
        "이 주문이 모의투자 계좌에 접수됐는지는 확인되지 않았습니다 — "
        "이 계좌는 모의투자여도 증권사 모의투자 서버로 실제 주문이 나갑니다. "
        "같은 주문을 다시 내기 전에 걸려 있는지를 "
        "「증권사 미체결 주문」 칸(폰은 「주문 → 정정/취소」 탭 안)에서 확인해 주세요"
        "(체결된 주문은 그 칸에 없습니다). "
        "앱 「계좌 → 체결」 에는 이 주문이 남지 않습니다."
    )


def test_PC_가_그_머리말로_문다():
    """PC 판정이 꼬리 한 벌이 아니라 머리말을 물어야 모의 갈래 넷이 다 걸린다."""
    import io as _io
    import pathlib as _pathlib

    from app.services.order_error_text import MOCK_ORDER_UNKNOWN_HEAD

    root = _pathlib.Path(__file__).resolve().parents[2]
    src = _io.open(
        root / "alpha-desktop/src/lib/backendOrderFailText.ts", encoding="utf-8"
    ).read()
    assert MOCK_ORDER_UNKNOWN_HEAD in src
    assert "text.includes(MOCK_ORDER_UNKNOWN_HEAD)" in src


# ─────────────────────────────────────────────────────────────────────────────
# ★모의 «현물·선물» 갈래 — 마지막 남은 «0건인 장부 둘» 자리(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵇ)★
#
# 위 셋(`MOCK_RUNNING` · `MOCK_STOPPED` · `KIS_PAPER`)이 **모두 거짓**인 모의 계좌가
# 하나 남아 있었다 — `spot`·`futures` 모의다. 그 둘은 제품 안 가상엔진이어도 어댑터에
# `orders` 목록이 없어 **도는 회에도** 「계좌 → 체결」 에 0건이라, 앞 두 판정이
# 「멎어 있어서」를 거짓 사유로 적지 않으려고 일부러 뺀 자리다. 그래서 그 회가 받던
# 꼬리는 맨 위 `MOCK_ORDER_ERROR_TAIL`(「체결·미체결 내역과 잔고를 … 확인해 주세요」)
# 였는데, 그 두 장부는 이 계좌에서 **언제나 0건**이다.


def test_모의_현물선물은_거래소_미체결_칸을_짚는다():
    from app.services.order_error_text import PAPER_CCXT_ORDER_ERROR_TAIL

    msg = order_error_message(ReadTimeout("t"), is_mock=True, paper_ccxt_panel=True,
                              asset_class="spot")
    assert PAPER_CCXT_ORDER_ERROR_TAIL in msg
    # ★0건인 장부 둘로 보내지 않는다★ 이 조각이 고치려던 바로 그 문장이다.
    assert "체결·미체결 내역과 잔고를 반드시 확인해 주세요" not in msg
    # ★없는 것을 단정하지 않는다(§178)★ 「안 나갔다」고 하지 않는다.
    assert "안 나갔다는 뜻이 아닙니다" in msg


def test_모의_현물선물_꼬리가_ACTION_절을_문다():
    """PC·폰이 ⚠️ 한 줄로 떼어 그리는 절(`orderResultWarning.ACTION_CLAUSE`)이
    이 꼬리에서도 서고, 그 안에 칸 이름이 들어 있어야 고객이 어디를 볼지 안다."""
    import re

    from app.services.order_error_text import PAPER_CCXT_ORDER_ERROR_TAIL

    action = re.compile(
        r"(?:같은 주문을 )?다시 (?:누르기|내기|시도하기) 전에[\s\S]*?"
        r"확인해\s?주세요\.?(?:\([^)]*\))?"
    )
    m = action.search(PAPER_CCXT_ORDER_ERROR_TAIL)
    assert m is not None
    assert "「거래소 미체결 주문」 칸" in m.group(0)
    assert "체결된 주문은 그 칸에 없습니다" in m.group(0)


def test_모의_현물선물_꼬리는_폰이_쓰는_문장_그대로다():
    """★새 문구를 짓지 않았다★ 폰 `paperEngineNoLedgerText` 의 **모르는 회** 갈래
    원문이 바뀌면 여기서 깨진다 — 같은 사정을 두 자리가 다르게 말하지 않는다.
    ★«다시 내기 전에 … 확인해 주세요» 절만 다르다★ 폰은 화면 안이라 「…에서 보세요」
    로 끝내는데, 백엔드 꼬리는 그 절이 있어야 ⚠️ 강조가 선다(바로 위 시험)."""
    import io
    import pathlib

    from app.services.order_error_text import PAPER_CCXT_ORDER_ERROR_TAIL

    root = pathlib.Path(__file__).resolve().parents[2]
    src = io.open(
        root / "alpha-mobile/src/lib/orderPlaceResult.ts", encoding="utf-8"
    ).read()
    assert "export function paperEngineNoLedgerText(" in src, "폰 함수 이름이 바뀌었다"
    for part in (
        "이 주문은 앱 「계좌 → 체결」 에 뜨지 않습니다",
        "(체결된 주문은 그 칸에 없습니다). ",
        "모의 계좌는 거래소에 닿지 못하는 회가 있어 그 칸이 사유 문장으로 답할 수 ",
        "있습니다 — 그래도 안 나갔다는 뜻이 아닙니다.",
    ):
        assert part.strip() in PAPER_CCXT_ORDER_ERROR_TAIL, part
        # 폰 소스에도 그 마디가 그대로 있다(줄바꿈으로 접혀 있을 수 있어 조각으로 센다).
        assert part.strip().rstrip(".") in src.replace("` +\n    `", "").replace(
            "` +\n      `", ""
        ), f"폰에 없다: {part}"


def test_모르는_회와_실계좌는_이_갈래가_아니다():
    """★§178 — 안 물어본 회를 이 꼬리로 보내지 않는다★"""
    from app.services.order_error_text import (
        MOCK_ORDER_ERROR_TAIL,
        PAPER_CCXT_ORDER_ERROR_TAIL,
    )

    exc = ReadTimeout("t")
    # 모의인데 이 갈래가 아니면 종전 꼬리 그대로다.
    assert MOCK_ORDER_ERROR_TAIL in order_error_message(
        exc, is_mock=True, paper_ccxt_panel=False
    )
    # 실계좌·모르는 회는 모의 갈래 자체가 안 열린다.
    for mock in (False, None):
        assert PAPER_CCXT_ORDER_ERROR_TAIL not in order_error_message(
            exc, is_mock=mock, paper_ccxt_panel=True
        )


def test_모의_꼬리_다섯이_같은_머리말을_문다():
    """꼬리를 하나 더 지었으므로 PC 의 «모른다» 판정이 여전히 다섯을 다 문다."""
    from app.services.order_error_text import (
        KIS_PAPER_ORDER_ERROR_TAIL,
        MOCK_ORDER_ERROR_TAIL,
        MOCK_ORDER_UNKNOWN_HEAD,
        MOCK_RUNNING_ORDER_ERROR_TAIL,
        MOCK_STOPPED_ORDER_ERROR_TAIL,
        PAPER_CCXT_ORDER_ERROR_TAIL,
    )

    for tail in (
        MOCK_ORDER_ERROR_TAIL,
        MOCK_RUNNING_ORDER_ERROR_TAIL,
        MOCK_STOPPED_ORDER_ERROR_TAIL,
        KIS_PAPER_ORDER_ERROR_TAIL,
        PAPER_CCXT_ORDER_ERROR_TAIL,
    ):
        assert tail.startswith(MOCK_ORDER_UNKNOWN_HEAD)


def test_인스턴스_주문_라우트는_모의_현물선물_회도_넘긴다():
    import io
    import pathlib
    import re as _re

    root = pathlib.Path(__file__).resolve().parents[1]
    src = io.open(root / "app/api/routes/instances.py", encoding="utf-8").read()
    call = _re.search(r"order_error_message\(\s*e\b[\s\S]*?\n        \)", src)
    assert call is not None
    assert "paper_ccxt_panel=paper_ccxt_no_ledger(" in call.group(0)
    # 칸 이름을 짚으려면 자산군이 같이 가야 한다.
    assert "asset_class=inst.asset_class" in call.group(0)
