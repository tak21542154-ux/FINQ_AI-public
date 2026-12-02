"""
test_oauth_state.py — OAuth CSRF state 검증 + 토큰 누출 방지 (D27 보안 하드닝)

- 로그인 시작 시 state 쿠키가 심어지고 authorize URL 에 state 가 포함되는가
- 콜백에서 state 불일치/누락 시 400 (CSRF 차단)
- 토큰이 쿼리(?)가 아니라 프래그먼트(#)로 전달되는가 (로그/Referer 누출 방지)
"""
import pytest
from contextlib import contextmanager
from unittest.mock import MagicMock, patch


def _req(cookie_state=None):
    req = MagicMock()
    req.cookies = {} if cookie_state is None else {"alpha_oauth_state": cookie_state}
    return req


@contextmanager
def _urls_configured():
    """콜백 주소들이 «서버에 설정된» 상태를 만든다.

    테스트 환경에는 `*_REDIRECT_URI`·`FRONTEND_CALLBACK_URL` 이 없어 모듈 기본값
    (자리표시자 yourdomain.com)으로 떨어지고, 로그인은 시작 전에 503 으로 막힌다.
    여기서 재려는 것은 «정상 설정됐을 때의 state 쿠키·프래그먼트» 이므로 실제
    주소를 넣는다.
    """
    import app.api.routes.social_auth as sa
    names = {
        "KAKAO_REDIRECT_URI": "https://api.krai.co.kr/api/auth/kakao/callback",
        "NAVER_REDIRECT_URI": "https://api.krai.co.kr/api/auth/naver/callback",
        "GOOGLE_REDIRECT_URI": "https://api.krai.co.kr/api/auth/google/callback",
        "FRONTEND_CALLBACK_URL": "https://krai.co.kr/auth/social-callback",
    }
    saved = {k: getattr(sa, k) for k in names}
    for k, v in names.items():
        setattr(sa, k, v)
    try:
        yield sa
    finally:
        for k, v in saved.items():
            setattr(sa, k, v)


# ─── state 쿠키 발급 (로그인 시작) ────────────────────────────────────────────
class TestStateCookieIssued:
    def test_kakao_login_sets_state_cookie_and_url(self):
        import app.api.routes.social_auth as sa
        original = sa.KAKAO_CLIENT_ID
        sa.KAKAO_CLIENT_ID = "kid"
        try:
            with _urls_configured():
                resp = sa.kakao_login()
            assert "state=" in resp.headers["location"]
            assert "alpha_oauth_state=" in resp.headers.get("set-cookie", "")
            assert "httponly" in resp.headers.get("set-cookie", "").lower()
        finally:
            sa.KAKAO_CLIENT_ID = original

    def test_naver_login_sets_state_cookie(self):
        import app.api.routes.social_auth as sa
        original = sa.NAVER_CLIENT_ID
        sa.NAVER_CLIENT_ID = "nid"
        try:
            with _urls_configured():
                resp = sa.naver_login()
            assert "state=" in resp.headers["location"]
            assert "alpha_oauth_state=" in resp.headers.get("set-cookie", "")
        finally:
            sa.NAVER_CLIENT_ID = original

    def test_google_login_sets_state_cookie(self):
        import app.api.routes.social_auth as sa
        original = sa.GOOGLE_CLIENT_ID
        sa.GOOGLE_CLIENT_ID = "gid"
        try:
            with _urls_configured():
                resp = sa.google_login()
            assert "state=" in resp.headers["location"]
            assert "alpha_oauth_state=" in resp.headers.get("set-cookie", "")
        finally:
            sa.GOOGLE_CLIENT_ID = original

    def test_state_is_unpredictable(self):
        from app.api.routes.social_auth import _new_state
        s1, s2 = _new_state(), _new_state()
        assert s1 != s2
        assert len(s1) >= 20


# ─── _verify_state 직접 검증 ─────────────────────────────────────────────────
class TestVerifyState:
    def test_missing_cookie_rejected(self):
        from app.api.routes.social_auth import _verify_state
        from fastapi import HTTPException
        with pytest.raises(HTTPException) as exc:
            _verify_state(_req(cookie_state=None), "abc")
        assert exc.value.status_code == 400

    def test_missing_query_state_rejected(self):
        from app.api.routes.social_auth import _verify_state
        from fastapi import HTTPException
        with pytest.raises(HTTPException) as exc:
            _verify_state(_req(cookie_state="abc"), "")
        assert exc.value.status_code == 400

    def test_mismatch_rejected(self):
        from app.api.routes.social_auth import _verify_state
        from fastapi import HTTPException
        with pytest.raises(HTTPException) as exc:
            _verify_state(_req(cookie_state="abc"), "xyz")
        assert exc.value.status_code == 400

    def test_match_passes(self):
        from app.api.routes.social_auth import _verify_state
        # 예외 없이 통과해야 함
        _verify_state(_req(cookie_state="same"), "same")


# ─── 콜백 CSRF 차단 (state 불일치 시 토큰 교환 전에 400) ───────────────────────
class TestCallbackCsrfBlocked:
    def test_kakao_callback_csrf_mismatch_400_no_httpx(self):
        import app.api.routes.social_auth as sa
        from fastapi import HTTPException
        with patch("app.api.routes.social_auth.httpx.post") as mpost:
            with pytest.raises(HTTPException) as exc:
                sa.kakao_callback(request=_req(cookie_state="real"), code="c", state="forged", db=MagicMock())
            assert exc.value.status_code == 400
            # state 실패 시 외부 토큰 교환은 시도조차 하지 않아야 함
            mpost.assert_not_called()

    def test_google_callback_csrf_missing_cookie_400(self):
        import app.api.routes.social_auth as sa
        from fastapi import HTTPException
        with patch("app.api.routes.social_auth.httpx.post") as mpost:
            with pytest.raises(HTTPException) as exc:
                sa.google_callback(request=_req(cookie_state=None), code="c", state="x", db=MagicMock())
            assert exc.value.status_code == 400
            mpost.assert_not_called()


# ─── 토큰 누출 방지: 프래그먼트 사용 ─────────────────────────────────────────
class TestTokenInFragment:
    def test_tokens_in_fragment_not_query(self):
        from app.api.routes.social_auth import _issue_tokens_redirect
        user = MagicMock()
        user.id = 5
        user.username = "u"
        with _urls_configured():
            with patch("app.api.routes.social_auth.create_access_token", return_value="ACC"):
                with patch("app.api.routes.social_auth.create_refresh_token", return_value="REF"):
                    resp = _issue_tokens_redirect(user)
        loc = resp.headers["location"]
        # 토큰은 프래그먼트(#) 뒤에만, 쿼리(?)에는 없어야 함
        assert "#access_token=ACC" in loc
        query_part = loc.split("#", 1)[0]
        assert "ACC" not in query_part and "REF" not in query_part
