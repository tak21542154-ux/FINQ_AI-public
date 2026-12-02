"""코인 전략 [중지] 가 터진 회에 고객이 읽을 말 (2026-09-20 · BACKLOG ᵈʳᵛ-g⁴ᵃ).

★고객이 겪던 일★ 폰 코인 홈에서 돌고 있는 전략의 [중지] 를 눌렀는데 서버가 터지면,
`POST /api/crypto/strategy/{id}/stop` 에는 `try/except` 가 없어 Starlette 기본 평문
`Internal Server Error` 가 나갔다. JSON 이 아니니 폰 `src/api/client.ts` 는 사유를
못 뽑고 `API Error: 500` 만 던진다 — 고객은 **돈이 걸린 전략을 못 멈춘 채** 왜 안
되는지 한 마디도 못 받았다. 짝인 [시작] 은 같은 자리를 이미 한국어로 말하고 있었다.

여기서 못질하는 계약:
  · [중지] 라우트가 예외를 **감싼다**(안 감싸면 다시 평문 500 이 나간다)
  · 예외 **원문을 싣지 않는다** — 거래소 응답·URL·자격증명이 섞일 수 있다
  · 갈래 판정은 [시작]·잔고와 **한 벌**(`upstream_error_message`)이다
  · 「멈췄다」고도 「안 멈췄다」고도 **단정하지 않고**, 확인할 자리를 말한다
  · 확인할 자리가 **둘**이다 — 전략 목록(정말 꺼졌는가)과 거래소(미체결이 남았는가)
"""

import inspect

import pytest

from app.api.routes import crypto
from app.api.routes.crypto import (
    COIN_STOP_FAIL_ACTION,
    COIN_STOP_FAIL_TAIL,
    coin_stop_fail_detail,
)
from app.services.upstream_error_text import AUTH_HINT


class _Timeout(TimeoutError):
    pass


class AuthenticationError(Exception):
    """ccxt 가 자격증명 거절에 쓰는 이름. 갈래는 클래스 이름으로 가른다."""


SECRET = "https://api.upbit.com/v1/orders?access_key=AKIA-SECRET-123&signature=deadbeef"


class TestRouteIsWrapped:
    """★이 조각이 고친 것★ 감싸개가 없으면 고객은 평문 500 만 받는다."""

    def test_중지_라우트가_예외를_감싸_사유를_낸다(self):
        src = inspect.getsource(crypto.stop_strategy)
        assert "except Exception" in src, src
        assert "coin_stop_fail_detail" in src, src

    def test_시작_라우트와_같은_한_벌을_쓴다(self):
        # 갈래 판정이 두 벌이 되면 언젠가 갈린다.
        assert "upstream_error_message" in inspect.getsource(crypto.coin_stop_fail_detail)


class TestNoRawExceptionText:

    def test_예외_원문을_고객에게_싣지_않는다(self):
        d = coin_stop_fail_detail(Exception(SECRET))
        assert "access_key" not in d, d
        assert "AKIA-SECRET-123" not in d, d
        assert "api.upbit.com" not in d, d

    def test_오류_종류만_참조용으로_붙는다(self):
        # 고객이 문의했을 때 운영자가 서버 로그의 그 줄을 찾을 수 있어야 한다.
        assert "(오류 종류: ValueError)" in coin_stop_fail_detail(ValueError("x"))


class TestDoesNotAssertStopped:
    """§178 — 아는 것은 「끝까지 못 갔다」 하나다."""

    @pytest.mark.parametrize("exc", [Exception("x"), _Timeout("x"), OSError("x")])
    def test_중지됐다고_말하지_않는다(self, exc):
        d = coin_stop_fail_detail(exc)
        assert "중지 완료" not in d, d
        assert "중지했습니다" not in d, d

    def test_첫_문장은_못_마쳤다는_관측_사실이다(self):
        assert coin_stop_fail_detail(ValueError("x")).startswith(COIN_STOP_FAIL_ACTION)


class TestTellsWhereToCheck:

    @pytest.mark.parametrize("exc", [Exception("x"), _Timeout("x"), OSError("x")])
    def test_전략_목록과_거래소_두_자리를_말한다(self, exc):
        d = coin_stop_fail_detail(exc)
        assert "전략 목록에서 현재 상태를 확인" in d, d
        assert "거래소에서도 확인" in d, d

    def test_다시_시작이_아니라_다시_중지라고_말한다(self):
        # [시작] 의 tail 을 그대로 베끼면 이 자리에서 **틀린 할 일**이 된다.
        assert "다시 중지해" in COIN_STOP_FAIL_TAIL
        assert "다시 시작해" not in COIN_STOP_FAIL_TAIL

    def test_키를_거절당한_회에는_키_확인이_먼저다(self):
        # `auth` 갈래에서는 `upstream_error_message` 가 tail 대신 AUTH_HINT 를 넣는다.
        d = coin_stop_fail_detail(AuthenticationError("rejected"))
        assert AUTH_HINT in d, d
        assert "거래소가 API 키를 받아들이지 않았습니다." in d, d
