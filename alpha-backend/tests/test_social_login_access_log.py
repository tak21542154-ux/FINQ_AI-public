"""소셜 로그인(카카오·네이버·구글)이 «접속 기록»에 줄을 남기는가
(2026-09-30 · 조각 ᵈʳᵛ-ˢᵒᶜᵃᶜˡ).

★왜 이 시험이 필요한가★ `social_auth.py` 는 카카오·네이버·구글 세 갈래로 **실제
액세스/리프레시 토큰을 발급하는 살아 있는 로그인 길**이다(`_homepage_cafe24/trial.php` ·
PC `components/login/SocialLoginButtons.tsx` 가 부른다). 그런데 `record_access` 호출이
**0건**이었다 — `grep -c '_log_access\\|record_access_from_request'` 로 세면
`auth.py` 14 · `password_reset.py` 7 · `social_auth.py` **0** 이다.

그래서 소셜로만 들어오는 고객의 「내 기록 › 접속」에는 「로그인」 줄이 **한 줄도** 서지
않았다. `/api/auth/refresh` 가 적는 「토큰 갱신」만 줄줄이 서서, «이 세션이 언제·어느
기기·어느 IP 에서 시작됐나» 를 가를 단서가 **0곳**이었다 — 그 화면이 있는 이유가
통째로 사라진 셈이다. 비밀번호 세 자리(조각 ᵈʳᵛ-ᵖʷᵃᶜˡᵒᵍ)·로그아웃(ᵈʳᵛ-ˡᵒᵍᵒᵘᵗᵃᶜˡ)·
이메일 변경(ᵈʳᵛ-ᵉᵐᵃⁱˡᵃᶜˡ)과 **같은 꼴**이다: 읽는 쪽은 이름표까지 다 갖춰 놓고
(`accessEventLabel('login') === '로그인'` — 폰 `:24` · PC `:20`) 적는 쪽만 0곳이었다.

검증 항목:
  1. 토큰을 들려 보내는 회에 `login` 1줄이 본인 user_id 로 남는다
  2. 그 값이 `VALID_EVENTS` 안에 있다 — 화면이 영문 원문(`unknown`)을 찍지 않는다
  3. ★돌아갈 화면이 미설정이라 토큰을 **안** 준 회는 줄을 안 남긴다★(§178 — 로그인을
     마치지 못한 회다)
  4. 기록이 터져도 로그인은 그대로 마쳐진다 (best-effort)
  5. 세 제공자 콜백이 **전부** 그 줄을 남긴다 — 한 곳에 두었으니 세 갈래가 따라온다
  6. state 검증 실패·토큰 교환 실패·프로필 조회 실패 회는 줄을 **안 남긴다**
"""
import pytest
from contextlib import contextmanager
from unittest.mock import MagicMock, patch

from app.api.routes.access_logs import VALID_EVENTS


def _req_with_state(state: str = "s"):
    """OAuth state 쿠키가 심어진 가짜 Request (콜백 state 검증 통과용)."""
    req = MagicMock()
    req.cookies = {"alpha_oauth_state": state}
    # ★진짜 dict 를 넣는 까닭★ 미설정 갈래는 `_error_page` → `_safe_return_url` 로
    # 가는데, 거기서 Referer 헤더를 URL 로 파싱한다. MagicMock 을 그대로 두면
    # 「돌아갈 곳」 파싱이 TypeError 로 터져 재려던 것(줄이 0건인가)을 못 잰다.
    req.headers = {}
    return req


@contextmanager
def _urls_configured(**overrides):
    """콜백 주소들이 «서버에 설정된» 상태를 만든다(`test_social_auth.py` 와 같은 틀)."""
    import app.api.routes.social_auth as sa
    names = {
        "KAKAO_CLIENT_ID": "kid",
        "NAVER_CLIENT_ID": "nid",
        "GOOGLE_CLIENT_ID": "gid",
        "KAKAO_REDIRECT_URI": "https://api.krai.co.kr/api/auth/kakao/callback",
        "NAVER_REDIRECT_URI": "https://api.krai.co.kr/api/auth/naver/callback",
        "GOOGLE_REDIRECT_URI": "https://api.krai.co.kr/api/auth/google/callback",
        "FRONTEND_CALLBACK_URL": "https://krai.co.kr/auth/social-callback",
    }
    names.update(overrides)
    saved = {k: getattr(sa, k) for k in names}
    for k, v in names.items():
        setattr(sa, k, v)
    try:
        yield sa
    finally:
        for k, v in saved.items():
            setattr(sa, k, v)


@pytest.fixture
def access_box(monkeypatch):
    """`record_access_from_request` 를 가로채 (event, user_id) 를 모은다.

    ★진짜 DB 를 안 쓰는 까닭★ `_log_access` 는 **격리 세션**으로 적는다(로그인
    트랜잭션에 개입하지 않기 위해서다). 여기서는 «부르는가·무엇으로 부르는가» 를
    못 박는다 — 행을 실제로 넣는 일은 `test_access_log.py` 가 본다.
    """
    import app.api.routes.access_logs as al
    box = []

    def _fake(request, *, event, user_id=None, username_tried=None):
        box.append({"event": event, "user_id": user_id})
        return len(box)

    monkeypatch.setattr(al, "record_access_from_request", _fake)
    return box


def _user(uid=42, username="social_tester"):
    u = MagicMock()
    u.id = uid
    u.username = username
    u.token_version = 0
    return u


@contextmanager
def _tokens_stubbed():
    with patch("app.api.routes.social_auth.create_access_token", return_value="acc"):
        with patch("app.api.routes.social_auth.create_refresh_token", return_value="ref"):
            yield


class TestSocialLoginLeavesAccessLog:
    def test_issuing_tokens_records_one_login_line(self, access_box):
        """1. 토큰을 들려 보내는 회에 `login` 1줄이 본인 user_id 로 남는다."""
        from app.api.routes.social_auth import _issue_tokens_redirect
        from fastapi.responses import RedirectResponse

        req = _req_with_state()
        with _urls_configured(), _tokens_stubbed():
            resp = _issue_tokens_redirect(_user(uid=42), req)

        assert isinstance(resp, RedirectResponse)
        assert "acc" in resp.headers["location"]
        assert access_box == [{"event": "login", "user_id": 42}]

    def test_event_is_a_known_label(self):
        """2. 적는 값이 `VALID_EVENTS` 안에 있다.

        ★이 한 줄이 지키는 것★ `record_access` 는 모르는 값을 `unknown` 으로 갈아 적는다.
        그러면 두 기기의 `accessEventLabel('unknown')` 이 원문을 그대로 찍어, 고객이
        보안 화면에서 영문 한 낱말을 보게 된다.
        """
        assert "login" in VALID_EVENTS

    def test_unset_frontend_callback_records_nothing(self, access_box):
        """3. ★토큰을 **안** 준 회는 줄을 안 남긴다★(§178).

        `FRONTEND_CALLBACK_URL` 이 자리표시자면 토큰을 한 개도 들려 보내지 않고
        안내 화면으로 되돌린다 — 고객은 로그인을 **마치지 못했다**. 그 회에 「로그인」
        줄이 서면 보안 화면이 거짓을 말한다.
        """
        from app.api.routes.social_auth import _issue_tokens_redirect

        req = _req_with_state()
        with _urls_configured(FRONTEND_CALLBACK_URL="https://yourdomain.com/callback"):
            with _tokens_stubbed():
                resp = _issue_tokens_redirect(_user(), req)

        assert resp.status_code == 503
        assert access_box == []

    def test_record_failure_does_not_block_login(self, monkeypatch):
        """4. 기록이 터져도 로그인은 그대로 마쳐진다 — 막을 이유가 0건이다."""
        import app.api.routes.access_logs as al
        from app.api.routes.social_auth import _issue_tokens_redirect
        from fastapi.responses import RedirectResponse

        def _boom(request, **kw):
            raise RuntimeError("기록 저장소가 죽었다")

        monkeypatch.setattr(al, "record_access_from_request", _boom)

        req = _req_with_state()
        with _urls_configured(), _tokens_stubbed():
            resp = _issue_tokens_redirect(_user(uid=9), req)

        assert isinstance(resp, RedirectResponse)
        assert "acc" in resp.headers["location"]
        assert "user_id=9" in resp.headers["location"]


class TestAllThreeProvidersRecord:
    """5. 세 제공자 콜백이 **전부** 그 줄을 남긴다.

    적는 자리를 `_issue_tokens_redirect` 한 곳에 두었으므로 세 갈래가 따라온다 —
    이 세 시험이 그 «따라옴» 을 못 박는다(한 곳이 빠지면 여기서 빨강이 난다).
    """

    def _ok(self, payload):
        r = MagicMock()
        r.status_code = 200
        r.json.return_value = payload
        return r

    def test_kakao_callback_records_login(self, access_box):
        from app.api.routes.social_auth import kakao_callback

        tok = self._ok({"access_token": "kt"})
        prof = self._ok({
            "id": 123,
            "kakao_account": {
                "email": "k@alpha.com",
                "is_email_verified": True,
                "profile": {"nickname": "카카오"},
            },
        })
        with _urls_configured(), _tokens_stubbed():
            with patch("app.api.routes.social_auth.httpx.post", return_value=tok):
                with patch("app.api.routes.social_auth.httpx.get", return_value=prof):
                    with patch(
                        "app.api.routes.social_auth._get_or_create_user",
                        return_value=_user(uid=101),
                    ):
                        kakao_callback(_req_with_state(), code="c", state="s", db=MagicMock())

        assert access_box == [{"event": "login", "user_id": 101}]

    def test_naver_callback_records_login(self, access_box):
        from app.api.routes.social_auth import naver_callback

        tok = self._ok({"access_token": "nt"})
        prof = self._ok({
            "response": {"id": "n1", "email": "n@alpha.com", "name": "네이버"},
        })
        with _urls_configured(), _tokens_stubbed():
            with patch("app.api.routes.social_auth.httpx.post", return_value=tok):
                with patch("app.api.routes.social_auth.httpx.get", return_value=prof):
                    with patch(
                        "app.api.routes.social_auth._get_or_create_user",
                        return_value=_user(uid=202),
                    ):
                        naver_callback(_req_with_state(), code="c", state="s", db=MagicMock())

        assert access_box == [{"event": "login", "user_id": 202}]

    def test_google_callback_records_login(self, access_box):
        from app.api.routes.social_auth import google_callback

        tok = self._ok({"access_token": "gt"})
        prof = self._ok({
            "id": "g1", "email": "g@alpha.com", "name": "구글", "verified_email": True,
        })
        with _urls_configured(), _tokens_stubbed():
            with patch("app.api.routes.social_auth.httpx.post", return_value=tok):
                with patch("app.api.routes.social_auth.httpx.get", return_value=prof):
                    with patch(
                        "app.api.routes.social_auth._get_or_create_user",
                        return_value=_user(uid=303),
                    ):
                        google_callback(_req_with_state(), code="c", state="s", db=MagicMock())

        assert access_box == [{"event": "login", "user_id": 303}]


class TestFailedCallbacksRecordNothing:
    """6. 로그인이 성립하지 않은 회는 줄을 **안 남긴다**(§178).

    ★왜 «안 남긴다» 를 시험하는가★ 이 줄들은 고객이 「내가 한 것인가」를 가르는 데
    쓰인다. 실패한 회에 「로그인」이 서면 고객은 «누군가 내 계정에 들어왔다» 고 읽는다 —
    보안 화면에서 그것은 거짓 경보다. `login_fail` 로도 안 적는다: 이 세 갈래는 누구인지
    아직 모르는 회(state 위조 · 제공자 쪽 실패)라 적을 user_id 가 없고, 본인 조회는
    user_id 로 거르므로 고객에게 보이지도 않는 행만 쌓인다.
    """

    def test_bad_state_records_nothing(self, access_box):
        from fastapi import HTTPException
        from app.api.routes.social_auth import kakao_callback

        req = _req_with_state("planted")
        with _urls_configured():
            with pytest.raises(HTTPException):
                kakao_callback(req, code="c", state="attacker", db=MagicMock())

        assert access_box == []

    def test_token_exchange_failure_records_nothing(self, access_box):
        from fastapi import HTTPException
        from app.api.routes.social_auth import kakao_callback

        bad = MagicMock()
        bad.status_code = 400
        with _urls_configured():
            with patch("app.api.routes.social_auth.httpx.post", return_value=bad):
                with pytest.raises(HTTPException):
                    kakao_callback(_req_with_state(), code="c", state="s", db=MagicMock())

        assert access_box == []

    def test_profile_failure_records_nothing(self, access_box):
        from fastapi import HTTPException
        from app.api.routes.social_auth import kakao_callback

        tok = MagicMock()
        tok.status_code = 200
        tok.json.return_value = {"access_token": "kt"}
        bad = MagicMock()
        bad.status_code = 401
        with _urls_configured():
            with patch("app.api.routes.social_auth.httpx.post", return_value=tok):
                with patch("app.api.routes.social_auth.httpx.get", return_value=bad):
                    with pytest.raises(HTTPException):
                        kakao_callback(_req_with_state(), code="c", state="s", db=MagicMock())

        assert access_box == []
