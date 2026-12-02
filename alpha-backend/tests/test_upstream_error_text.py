"""주문 밖 갈래 — 거래소 예외 원문이 고객 화면에 나가던 것을 막는다.

★무엇을 못박는가★
⑴ 예외 **원문이 한 글자도** 문구에 안 들어간다(자격증명·URL 이 섞일 수 있다).
⑵ 갈래 판정은 `order_error_kind()` 한 벌 위에 `auth` 만 얹은 것이다.
⑶ 단정하지 않는다 — 「키가 틀렸다」는 거래소가 실제로 거절했을 때만 한다.
"""
from __future__ import annotations

import asyncio

import pytest

from app.services.order_error_text import order_error_kind
from app.services.upstream_error_text import (
    AUTH_HINT,
    upstream_error_kind,
    upstream_error_message,
)


# ── 실제로 이 자리에서 날 법한 예외들(라이브러리를 import 하지 않고 이름만 흉내낸다) ──
class ReadTimeout(Exception):
    pass


class ConnectError(Exception):
    pass


class AuthenticationError(Exception):
    pass


class PermissionDenied(Exception):
    pass


class InvalidNonce(Exception):
    pass


class InsufficientFunds(Exception):
    pass


class ExchangeNotAvailable(Exception):
    pass


# ── ⑴ 갈래 판정 ──────────────────────────────────────────────────────────────
@pytest.mark.parametrize(
    "exc,expected",
    [
        (ReadTimeout("x"), "timeout"),
        (asyncio.TimeoutError(), "timeout"),
        (TimeoutError(), "timeout"),
        (ConnectError("x"), "connection"),
        (ConnectionError("x"), "connection"),
        (AuthenticationError("x"), "auth"),
        (PermissionDenied("x"), "auth"),
        (InvalidNonce("x"), "auth"),
        (InsufficientFunds("x"), "unknown"),
        (ExchangeNotAvailable("x"), "unknown"),
        (ValueError("x"), "unknown"),
    ],
)
def test_kind(exc, expected):
    assert upstream_error_kind(exc) == expected


def test_message_words_are_not_read():
    """★§178★ message 낱말로 사유를 고르지 않는다 — 종류만 본다."""
    assert upstream_error_kind(ValueError("connection timeout while authenticating")) == "unknown"
    assert upstream_error_kind(RuntimeError("invalid_access_key")) == "unknown"


def test_order_kind_is_not_overturned():
    """앞의 셋은 주문 갈래가 정한 것을 그대로 쓴다(판정이 두 벌이 되면 갈린다)."""
    for exc in (ReadTimeout("x"), ConnectError("x"), ValueError("x"), TimeoutError()):
        kind = order_error_kind(exc)
        if kind != "unknown":
            assert upstream_error_kind(exc) == kind


# ── ⑵ 예외 원문이 새지 않는다 ────────────────────────────────────────────────
_LEAKY = (
    'upbit GET https://api.upbit.com/v1/accounts?access_key=SECRET123&nonce=1 '
    '{"error":{"name":"invalid_access_key"}}'
)


@pytest.mark.parametrize(
    "exc",
    [
        AuthenticationError(_LEAKY),
        ReadTimeout(_LEAKY),
        ConnectError(_LEAKY),
        ValueError(_LEAKY),
    ],
)
def test_exception_body_never_reaches_the_customer(exc):
    text = upstream_error_message("잔고를 불러오지 못했습니다.", exc)
    assert "SECRET123" not in text
    assert "api.upbit.com" not in text
    assert "access_key" not in text
    assert str(exc) not in text


def test_class_name_is_the_only_reference():
    text = upstream_error_message("잔고를 불러오지 못했습니다.", ReadTimeout(_LEAKY))
    assert "(오류 종류: ReadTimeout)" in text


# ── ⑶ 고객에게 실제로 쓸모 있는 말인가 ───────────────────────────────────────
def test_auth_branch_tells_where_to_look():
    text = upstream_error_message("잔고를 불러오지 못했습니다.", AuthenticationError("x"))
    assert "API 키를 받아들이지 않았습니다" in text
    assert AUTH_HINT in text


def test_non_auth_branches_do_not_blame_the_key():
    """★단정 금지★ 연결이 끊긴 것은 키가 틀린 것이 아니다."""
    for exc in (ReadTimeout("x"), ConnectError("x"), ValueError("x")):
        text = upstream_error_message("잔고를 불러오지 못했습니다.", exc)
        assert "API 키" not in text
        assert AUTH_HINT not in text


def test_action_comes_from_the_caller():
    text = upstream_error_message("전략을 시작하지 못했습니다.", ReadTimeout("x"))
    assert text.startswith("전략을 시작하지 못했습니다.")


def test_tail_is_kept_for_non_auth():
    text = upstream_error_message(
        "전략을 시작하지 못했습니다.",
        ReadTimeout("x"),
        tail="전략 목록에서 현재 상태를 확인한 뒤 다시 시작해 주세요.",
    )
    assert "전략 목록에서 현재 상태를 확인" in text


def test_auth_hint_replaces_the_tail():
    """키를 거절당한 갈래에서는 «상태를 보라» 보다 «키를 보라» 가 먼저다."""
    text = upstream_error_message(
        "전략을 시작하지 못했습니다.",
        AuthenticationError("x"),
        tail="전략 목록에서 현재 상태를 확인한 뒤 다시 시작해 주세요.",
    )
    assert AUTH_HINT in text
    assert "전략 목록에서" not in text


def test_no_branch_asserts_failure_it_cannot_know():
    """전략이 «안 켜졌다» 고 말하지 않는다 — 우리가 아는 것은 끝까지 못 갔다는 것뿐."""
    for exc in (ReadTimeout("x"), ConnectError("x"), AuthenticationError("x"), ValueError("x")):
        text = upstream_error_message("전략을 시작하지 못했습니다.", exc, tail="전략 목록에서 확인해 주세요.")
        assert "시작되지 않았습니다" not in text
        assert "실행되지 않았습니다" not in text


# ── ⑷ 라우트가 실제로 이 문구를 쓴다 ─────────────────────────────────────────
def test_routes_no_longer_interpolate_the_exception():
    """★회귀 방지★ 고친 세 자리에 `{e}`/`{str(e)}` 가 다시 들어오면 여기서 걸린다."""
    import io
    import pathlib

    src = io.open(
        pathlib.Path(__file__).resolve().parents[1] / "app" / "api" / "routes" / "crypto.py",
        encoding="utf-8",
    ).read()
    assert 'f"잔고 조회 실패: {str(e)}"' not in src
    assert 'f"잔고 조회 사전단계 실패: {type(e).__name__}: {e}"' not in src
    assert 'f"전략 시작 실패: {str(e)}"' not in src
    # ★실제 호출 자리만 센다★ 주석·독스트링의 «언급» 까지 세면, 이 함수를 쓰는 새
    # 자리가 생길 때마다 여기가 엉뚱하게 깨진다(2026-09-20 에 실제로 그랬다).
    # 넷째 자리가 늘었다 — 코인 전략 [중지] 의 `coin_stop_fail_detail`(BACKLOG ᵈʳᵛ-g⁴ᵃ).
    call_sites = [
        ln.strip()
        for ln in src.splitlines()
        if "upstream_error_message(" in ln and not ln.lstrip().startswith("#") and "`" not in ln
    ]
    assert len(call_sites) == 4, call_sites
