"""
test_social_auth.py — SNS OAuth 로그인 단위 테스트
카카오 / 네이버 / 구글 OAuth 플로우 완전 Mock 격리

커버리지:
  _random_password      (2) — 길이/문자 집합
  _generate_username    (3) — 기본/공백/긴 이름
  _get_or_create_user   (8) — 기존소셜/이메일매핑/신규생성/소셜없이기존유저
  _issue_tokens_redirect(2) — URL 포함 여부
  kakao_login           (2) — 미설정 503 / 정상 302
  kakao_callback        (3) — 토큰실패/프로필실패/정상
  naver_login           (2) — 미설정 503 / 정상 302
  naver_callback        (3) — 토큰실패/프로필실패/정상
  google_login          (2) — 미설정 503 / 정상 302
  google_callback       (3) — 토큰실패/프로필실패/정상
  총 30개
"""
import pytest
from contextlib import contextmanager
from unittest.mock import MagicMock, patch


def _req_with_state(state: str = "s"):
    """OAuth state 쿠키가 심어진 가짜 Request (콜백 state 검증 통과용)."""
    req = MagicMock()
    req.cookies = {"alpha_oauth_state": state}
    return req


@contextmanager
def _urls_configured(**overrides):
    """콜백 주소들이 «서버에 설정된» 상태를 만든다.

    테스트 환경에는 KAKAO_REDIRECT_URI 등이 없어 모듈 기본값(자리표시자
    yourdomain.com)으로 떨어진다. 코드가 그 자리표시자를 «미설정» 으로 보고
    막으므로, 「정상 설정됐을 때」를 재는 테스트는 실제 주소를 넣어야 한다.
    """
    import app.api.routes.social_auth as sa
    names = {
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


# ─────────────────────────────────────────────────────────────────────────────
# 헬퍼 함수 단위 테스트
# ─────────────────────────────────────────────────────────────────────────────

class TestRandomPassword:
    """_random_password"""

    def test_length_16(self):
        from app.api.routes.social_auth import _random_password
        pw = _random_password()
        assert len(pw) == 16

    def test_only_allowed_chars(self):
        from app.api.routes.social_auth import _random_password
        import string
        allowed = set(string.ascii_letters + string.digits + "!@#$%")
        pw = _random_password()
        assert all(c in allowed for c in pw)


class TestGenerateUsername:
    """_generate_username"""

    def test_basic_name(self):
        from app.api.routes.social_auth import _generate_username
        un = _generate_username("Alice")
        assert un.startswith("Alice")
        assert len(un) == len("Alice") + 5

    def test_space_removed(self):
        from app.api.routes.social_auth import _generate_username
        un = _generate_username("Kim Dae Hoon")
        # 공백 제거 후 최대 8자 + 5자리 숫자
        assert " " not in un
        assert len(un) == 8 + 5

    def test_none_base_fallback(self):
        from app.api.routes.social_auth import _generate_username
        un = _generate_username(None)
        assert un.startswith("user")
        assert len(un) == 4 + 5


# ─────────────────────────────────────────────────────────────────────────────
# _get_or_create_user
# ─────────────────────────────────────────────────────────────────────────────

class TestGetOrCreateUser:
    """_get_or_create_user 8가지 경로"""

    def _db(self):
        return MagicMock()

    def test_existing_social_account_returns_user(self):
        """SocialAccount 이미 있으면 기존 User 반환."""
        from app.api.routes.social_auth import _get_or_create_user
        db = self._db()
        mock_social = MagicMock()
        mock_social.user_id = 42
        mock_user = MagicMock()
        mock_user.id = 42

        db.query.return_value.filter.return_value.first.side_effect = [
            mock_social,   # SocialAccount 조회
            mock_user,     # User 조회
            MagicMock(),   # Account 조회 — 이미 있는 고객이라 새로 안 만든다
        ]
        result = _get_or_create_user(db, "kakao", "k001", "a@b.com", "홍길동")
        assert result == mock_user
        # ★기존 소셜 고객도 계좌 행이 있는지 본다(조각 `ᵈʳᵛ-h⁴ᵐ³`)★ 이 경로는
        # 그동안 `Account` 를 한 줄도 안 만들어, 소셜로 가입한 고객은 주문에서
        # `account.cash_balance` 가 None 이라 터졌다. 다시 가입하지는 않으므로
        # 로그인하는 회에 채우지 않으면 영영 계좌가 없다.
        assert db.query.return_value.filter.return_value.first.call_count == 3

    def test_email_match_existing_user(self):
        """SocialAccount 없고 이메일로 기존 User 매핑."""
        from app.api.routes.social_auth import _get_or_create_user
        db = self._db()
        mock_user = MagicMock()
        mock_user.id = 7

        # SocialAccount 없음 → User by email 있음 → username 중복 없음
        db.query.return_value.filter.return_value.first.side_effect = [
            None,       # SocialAccount 없음
            mock_user,  # User by email
            None,       # username 중복 없음 (first() = None)
        ]
        result = _get_or_create_user(db, "naver", "n002", "exist@b.com", "테스트")
        assert result == mock_user
        db.add.assert_called()  # SocialAccount 추가
        db.commit.assert_called()

    def test_new_user_created_when_no_social_no_email(self):
        """SocialAccount 없고 이메일도 없으면 신규 유저 생성."""
        from app.api.routes.social_auth import _get_or_create_user
        db = self._db()
        created_user = MagicMock()
        created_user.id = 99

        call_count = [0]

        def first_side_effect():
            call_count[0] += 1
            # 1: SocialAccount, 2: User by email(None이므로 스킵), 3: username 중복
            if call_count[0] == 1:
                return None   # SocialAccount
            if call_count[0] == 2:
                return None   # username 중복 없음
            return None

        db.query.return_value.filter.return_value.first.side_effect = first_side_effect
        db.flush = MagicMock()
        db.refresh = MagicMock(side_effect=lambda u: None)

        # refresh 후 user id 세팅 시뮬레이션
        with patch("app.api.routes.social_auth._generate_username", return_value="newuser12345"):
            with patch("app.api.routes.social_auth.get_password_hash", return_value="hashed"):
                _get_or_create_user(db, "google", "g003", None, "새유저")

        db.add.assert_called()
        db.commit.assert_called()

    def test_existing_social_no_email_fallback_address(self):
        """SocialAccount가 없고 email이 None이면 fake email 생성."""
        from app.api.routes.social_auth import _get_or_create_user
        db = self._db()

        call_count = [0]

        def first_side_effect():
            call_count[0] += 1
            if call_count[0] == 1:
                return None   # SocialAccount
            if call_count[0] == 2:
                return None   # username 중복
            return None

        db.query.return_value.filter.return_value.first.side_effect = first_side_effect
        db.flush = MagicMock()
        db.refresh = MagicMock()

        added_objects = []
        db.add.side_effect = lambda obj: added_objects.append(obj)

        with patch("app.api.routes.social_auth._generate_username", return_value="kakao99999"):
            with patch("app.api.routes.social_auth.get_password_hash", return_value="h"):
                _get_or_create_user(db, "kakao", "k999", None, None)

        # User 객체에 fake email 포함 확인
        from app.models.models import User
        user_objs = [o for o in added_objects if hasattr(o, "email")]
        assert any("kakao_k999@social.alpha" in str(getattr(o, "email", "")) for o in user_objs)

    def test_flush_called_before_social_account(self):
        """신규 유저 생성 시 flush() 호출 확인 (PK 획득 목적)."""
        from app.api.routes.social_auth import _get_or_create_user
        db = self._db()
        db.flush = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = None

        with patch("app.api.routes.social_auth._generate_username", return_value="u12345"):
            with patch("app.api.routes.social_auth.get_password_hash", return_value="h"):
                _get_or_create_user(db, "naver", "n001", None, "name")

        db.flush.assert_called()

    def test_returns_user_after_refresh(self):
        """db.refresh() 후 user 반환 확인."""
        from app.api.routes.social_auth import _get_or_create_user
        db = self._db()

        refreshed_user = MagicMock()
        refreshed_user.id = 55

        db.query.return_value.filter.return_value.first.return_value = None
        db.flush = MagicMock()

        refreshed = []
        db.refresh.side_effect = lambda u: refreshed.append(u)

        with patch("app.api.routes.social_auth._generate_username", return_value="refresh99"):
            with patch("app.api.routes.social_auth.get_password_hash", return_value="h"):
                _get_or_create_user(db, "google", "g555", "e@f.com", "name")

        db.refresh.assert_called()

    def test_second_add_is_social_account(self):
        """두 번째 db.add() 호출은 SocialAccount 객체여야 함."""
        from app.api.routes.social_auth import _get_or_create_user
        from app.models.models import SocialAccount
        db = self._db()
        db.flush = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = None

        added = []
        db.add.side_effect = lambda o: added.append(o)

        with patch("app.api.routes.social_auth._generate_username", return_value="sa12345"):
            with patch("app.api.routes.social_auth.get_password_hash", return_value="h"):
                _get_or_create_user(db, "kakao", "k111", "x@y.com", "x")

        # 마지막 add는 SocialAccount
        assert isinstance(added[-1], SocialAccount)

    def test_provider_and_id_stored_in_social_account(self):
        """SocialAccount에 provider/provider_id 저장 확인."""
        from app.api.routes.social_auth import _get_or_create_user
        from app.models.models import SocialAccount
        db = self._db()
        db.flush = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = None

        added = []
        db.add.side_effect = lambda o: added.append(o)

        with patch("app.api.routes.social_auth._generate_username", return_value="pp12345"):
            with patch("app.api.routes.social_auth.get_password_hash", return_value="h"):
                _get_or_create_user(db, "naver", "nav_abc", "u@v.com", "유저")

        social_objs = [o for o in added if isinstance(o, SocialAccount)]
        assert len(social_objs) == 1
        assert social_objs[0].provider == "naver"
        assert social_objs[0].provider_id == "nav_abc"


# ─────────────────────────────────────────────────────────────────────────────
# _is_unset_url — «서버에 값이 안 들어왔다» 판정
# ─────────────────────────────────────────────────────────────────────────────

class TestIsUnsetUrl:
    """_is_unset_url

    ★가장 중요한 것은 «설정된 주소를 미설정이라 하지 않는 것»★ 거짓 양성이 나면
    멀쩡히 되던 로그인이 503 으로 막힌다.
    """

    @pytest.mark.parametrize("url", [
        "https://api.krai.co.kr/api/auth/kakao/callback",
        "https://krai.co.kr/auth/social-callback",
        "http://localhost:8000/api/auth/google/callback",
        "https://finq.krai.co.kr:8443/auth/cb?next=/trial",
        "https://notyourdomain.com/cb",          # 호스트가 «포함» 이 아니라 «일치» 여야 한다
        "https://yourdomain.com.krai.co.kr/cb",  # 접미사 흉내
    ])
    def test_configured_urls_are_not_unset(self, url):
        from app.api.routes.social_auth import _is_unset_url
        assert _is_unset_url(url) is False

    @pytest.mark.parametrize("url", [
        "",
        "   ",
        None,
        "https://yourdomain.com/api/auth/kakao/callback",
        "https://YourDomain.com/auth/social-callback",  # 대소문자
        "https://yourdomain.com:443/cb",
        "javascript:alert(1)",
        "/api/auth/kakao/callback",  # 스킴·호스트 없음
    ])
    def test_placeholder_and_empty_are_unset(self, url):
        from app.api.routes.social_auth import _is_unset_url
        assert _is_unset_url(url) is True


# ─────────────────────────────────────────────────────────────────────────────
# _issue_tokens_redirect
# ─────────────────────────────────────────────────────────────────────────────

class TestIssueTokensRedirect:
    """_issue_tokens_redirect"""

    def test_redirect_contains_access_token(self):
        from app.api.routes.social_auth import _issue_tokens_redirect
        from fastapi.responses import RedirectResponse
        user = MagicMock()
        user.id = 1
        user.username = "testuser"

        with _urls_configured():
            with patch("app.api.routes.social_auth.create_access_token", return_value="acc_tok"):
                with patch("app.api.routes.social_auth.create_refresh_token", return_value="ref_tok"):
                    resp = _issue_tokens_redirect(user)

        assert isinstance(resp, RedirectResponse)
        assert "acc_tok" in resp.headers["location"]

    def test_redirect_contains_user_id(self):
        from app.api.routes.social_auth import _issue_tokens_redirect
        user = MagicMock()
        user.id = 77
        user.username = "tony"

        with _urls_configured():
            with patch("app.api.routes.social_auth.create_access_token", return_value="a"):
                with patch("app.api.routes.social_auth.create_refresh_token", return_value="r"):
                    resp = _issue_tokens_redirect(user)

        assert "user_id=77" in resp.headers["location"]

    def test_no_token_when_frontend_callback_unset(self):
        """★돌아갈 화면이 자리표시자면 토큰을 들려 보내지 않는다★

        남의 도메인(yourdomain.com)의 스크립트가 location.hash 로 액세스·리프레시
        토큰을 그대로 읽을 수 있다. 로그인을 못 마쳤다고 말하는 편이 낫다.
        """
        from app.api.routes.social_auth import _issue_tokens_redirect
        from fastapi.responses import RedirectResponse
        user = MagicMock()
        user.id = 5
        user.username = "nobody"

        with _urls_configured(FRONTEND_CALLBACK_URL="https://yourdomain.com/auth/social-callback"):
            with patch("app.api.routes.social_auth.create_access_token", return_value="acc_tok"):
                with patch("app.api.routes.social_auth.create_refresh_token", return_value="ref_tok"):
                    resp = _issue_tokens_redirect(user)

        assert not isinstance(resp, RedirectResponse)
        assert resp.status_code == 503
        body = resp.body.decode("utf-8")
        assert "acc_tok" not in body and "ref_tok" not in body
        assert "yourdomain.com" not in body


# ─────────────────────────────────────────────────────────────────────────────
# 카카오 OAuth 엔드포인트
# ─────────────────────────────────────────────────────────────────────────────

class TestKakaoLogin:
    """kakao_login 엔드포인트"""

    def test_503_when_no_client_id(self):
        """KAKAO_CLIENT_ID 미설정 시 503."""
        import importlib
        import app.api.routes.social_auth as sa
        original = sa.KAKAO_CLIENT_ID
        sa.KAKAO_CLIENT_ID = ""
        try:
            from fastapi import HTTPException
            with pytest.raises(HTTPException) as exc:
                sa.kakao_login()
            assert exc.value.status_code == 503
        finally:
            sa.KAKAO_CLIENT_ID = original

    def test_redirect_302_when_configured(self):
        """KAKAO_CLIENT_ID 설정 시 302 리다이렉트."""
        import app.api.routes.social_auth as sa
        original = sa.KAKAO_CLIENT_ID
        sa.KAKAO_CLIENT_ID = "test_kakao_id"
        try:
            from fastapi.responses import RedirectResponse
            with _urls_configured():
                resp = sa.kakao_login()
            assert isinstance(resp, RedirectResponse)
            assert "kauth.kakao.com" in resp.headers["location"]
        finally:
            sa.KAKAO_CLIENT_ID = original

    def test_503_when_redirect_uri_is_placeholder(self):
        """★자격증명이 있어도 콜백 주소가 자리표시자면 시작 전에 막는다★

        고객이 카카오 로그인 화면에서 아이디·비번을 넣고 «동의» 까지 누른 뒤에
        없는 도메인으로 튕기는 것을 막는다.
        """
        import app.api.routes.social_auth as sa
        from fastapi import HTTPException
        original = sa.KAKAO_CLIENT_ID
        sa.KAKAO_CLIENT_ID = "test_kakao_id"
        try:
            with _urls_configured(KAKAO_REDIRECT_URI="https://yourdomain.com/api/auth/kakao/callback"):
                with pytest.raises(HTTPException) as ei:
                    sa.kakao_login()
            assert ei.value.status_code == 503
            assert "카카오" in ei.value.detail
        finally:
            sa.KAKAO_CLIENT_ID = original

    def test_503_when_frontend_callback_is_placeholder(self):
        """콜백 주소는 있는데 돌아갈 화면이 없으면, 그것도 시작 전에 막는다."""
        import app.api.routes.social_auth as sa
        from fastapi import HTTPException
        original = sa.KAKAO_CLIENT_ID
        sa.KAKAO_CLIENT_ID = "test_kakao_id"
        try:
            with _urls_configured(FRONTEND_CALLBACK_URL=""):
                with pytest.raises(HTTPException) as ei:
                    sa.kakao_login()
            assert ei.value.status_code == 503
            assert "돌아갈 화면" in ei.value.detail
        finally:
            sa.KAKAO_CLIENT_ID = original


class TestKakaoCallback:
    """kakao_callback 엔드포인트"""

    def test_token_exchange_failure_400(self):
        """토큰 교환 실패 시 400."""
        import app.api.routes.social_auth as sa
        mock_resp = MagicMock()
        mock_resp.status_code = 400

        with patch("app.api.routes.social_auth.httpx.post", return_value=mock_resp):
            from fastapi import HTTPException
            db = MagicMock()
            with pytest.raises(HTTPException) as exc:
                sa.kakao_callback(request=_req_with_state(), code="bad_code", state="s", db=db)
            assert exc.value.status_code == 400

    def test_profile_fetch_failure_400(self):
        """프로필 조회 실패 시 400."""
        import app.api.routes.social_auth as sa
        token_resp = MagicMock()
        token_resp.status_code = 200
        token_resp.json.return_value = {"access_token": "tok"}

        profile_resp = MagicMock()
        profile_resp.status_code = 500

        with patch("app.api.routes.social_auth.httpx.post", return_value=token_resp):
            with patch("app.api.routes.social_auth.httpx.get", return_value=profile_resp):
                from fastapi import HTTPException
                db = MagicMock()
                with pytest.raises(HTTPException) as exc:
                    sa.kakao_callback(request=_req_with_state(), code="ok_code", state="s", db=db)
                assert exc.value.status_code == 400

    def test_success_returns_redirect(self):
        """정상 플로우 → RedirectResponse."""
        import app.api.routes.social_auth as sa
        token_resp = MagicMock()
        token_resp.status_code = 200
        token_resp.json.return_value = {"access_token": "kakao_tok"}

        profile_resp = MagicMock()
        profile_resp.status_code = 200
        profile_resp.json.return_value = {
            "id": 12345,
            "kakao_account": {
                "email": "kakao@test.com",
                "profile": {"nickname": "카카오유저"},
            },
        }

        mock_user = MagicMock()
        mock_user.id = 1
        mock_user.username = "kakao_user"

        with patch("app.api.routes.social_auth.httpx.post", return_value=token_resp):
            with patch("app.api.routes.social_auth.httpx.get", return_value=profile_resp):
                with patch("app.api.routes.social_auth._get_or_create_user", return_value=mock_user):
                    with patch("app.api.routes.social_auth._issue_tokens_redirect") as mock_redir:
                        mock_redir.return_value = MagicMock()
                        db = MagicMock()
                        req = _req_with_state()
                        sa.kakao_callback(request=req, code="valid_code", state="s", db=db)
                        # ★request 를 같이 넘긴다★ FRONTEND_CALLBACK_URL 미설정 503 갈래가
                        # 「돌아갈 곳」을 알아야 막다른 화면이 되지 않는다.
                        mock_redir.assert_called_once_with(mock_user, req)


# ─────────────────────────────────────────────────────────────────────────────
# 네이버 OAuth 엔드포인트
# ─────────────────────────────────────────────────────────────────────────────

class TestNaverLogin:
    """naver_login 엔드포인트"""

    def test_503_when_no_client_id(self):
        import app.api.routes.social_auth as sa
        original = sa.NAVER_CLIENT_ID
        sa.NAVER_CLIENT_ID = ""
        try:
            from fastapi import HTTPException
            with pytest.raises(HTTPException) as exc:
                sa.naver_login()
            assert exc.value.status_code == 503
        finally:
            sa.NAVER_CLIENT_ID = original

    def test_redirect_302_when_configured(self):
        import app.api.routes.social_auth as sa
        original = sa.NAVER_CLIENT_ID
        sa.NAVER_CLIENT_ID = "naver_id"
        try:
            from fastapi.responses import RedirectResponse
            with _urls_configured():
                resp = sa.naver_login()
            assert isinstance(resp, RedirectResponse)
            assert "nid.naver.com" in resp.headers["location"]
        finally:
            sa.NAVER_CLIENT_ID = original

    def test_503_when_redirect_uri_is_placeholder(self):
        import app.api.routes.social_auth as sa
        from fastapi import HTTPException
        original = sa.NAVER_CLIENT_ID
        sa.NAVER_CLIENT_ID = "naver_id"
        try:
            with _urls_configured(NAVER_REDIRECT_URI="https://yourdomain.com/api/auth/naver/callback"):
                with pytest.raises(HTTPException) as ei:
                    sa.naver_login()
            assert ei.value.status_code == 503
            assert "네이버" in ei.value.detail
        finally:
            sa.NAVER_CLIENT_ID = original


class TestNaverCallback:
    """naver_callback 엔드포인트"""

    def test_token_exchange_failure_400(self):
        import app.api.routes.social_auth as sa
        mock_resp = MagicMock()
        mock_resp.status_code = 401

        with patch("app.api.routes.social_auth.httpx.post", return_value=mock_resp):
            from fastapi import HTTPException
            with pytest.raises(HTTPException) as exc:
                sa.naver_callback(request=_req_with_state(), code="bad", state="s", db=MagicMock())
            assert exc.value.status_code == 400

    def test_profile_fetch_failure_400(self):
        import app.api.routes.social_auth as sa
        token_resp = MagicMock()
        token_resp.status_code = 200
        token_resp.json.return_value = {"access_token": "ntok"}

        profile_resp = MagicMock()
        profile_resp.status_code = 403

        with patch("app.api.routes.social_auth.httpx.post", return_value=token_resp):
            with patch("app.api.routes.social_auth.httpx.get", return_value=profile_resp):
                from fastapi import HTTPException
                with pytest.raises(HTTPException) as exc:
                    sa.naver_callback(request=_req_with_state(), code="ok", state="s", db=MagicMock())
                assert exc.value.status_code == 400

    def test_success_returns_redirect(self):
        import app.api.routes.social_auth as sa
        token_resp = MagicMock()
        token_resp.status_code = 200
        token_resp.json.return_value = {"access_token": "naver_tok"}

        profile_resp = MagicMock()
        profile_resp.status_code = 200
        profile_resp.json.return_value = {
            "response": {
                "id": "naver_999",
                "email": "naver@test.com",
                "name": "네이버유저",
            }
        }

        mock_user = MagicMock()
        mock_user.id = 2
        mock_user.username = "naver_user"

        with patch("app.api.routes.social_auth.httpx.post", return_value=token_resp):
            with patch("app.api.routes.social_auth.httpx.get", return_value=profile_resp):
                with patch("app.api.routes.social_auth._get_or_create_user", return_value=mock_user):
                    with patch("app.api.routes.social_auth._issue_tokens_redirect") as mock_redir:
                        mock_redir.return_value = MagicMock()
                        req = _req_with_state()
                        sa.naver_callback(request=req, code="valid", state="s", db=MagicMock())
                        # ★request 를 같이 넘긴다★ FRONTEND_CALLBACK_URL 미설정 503 갈래가
                        # 「돌아갈 곳」을 알아야 막다른 화면이 되지 않는다.
                        mock_redir.assert_called_once_with(mock_user, req)


# ─────────────────────────────────────────────────────────────────────────────
# 구글 OAuth 엔드포인트
# ─────────────────────────────────────────────────────────────────────────────

class TestGoogleLogin:
    """google_login 엔드포인트"""

    def test_503_when_no_client_id(self):
        import app.api.routes.social_auth as sa
        original = sa.GOOGLE_CLIENT_ID
        sa.GOOGLE_CLIENT_ID = ""
        try:
            from fastapi import HTTPException
            with pytest.raises(HTTPException) as exc:
                sa.google_login()
            assert exc.value.status_code == 503
        finally:
            sa.GOOGLE_CLIENT_ID = original

    def test_redirect_302_when_configured(self):
        import app.api.routes.social_auth as sa
        original = sa.GOOGLE_CLIENT_ID
        sa.GOOGLE_CLIENT_ID = "google_id"
        try:
            from fastapi.responses import RedirectResponse
            with _urls_configured():
                resp = sa.google_login()
            assert isinstance(resp, RedirectResponse)
            assert "accounts.google.com" in resp.headers["location"]
        finally:
            sa.GOOGLE_CLIENT_ID = original

    def test_503_when_redirect_uri_is_placeholder(self):
        import app.api.routes.social_auth as sa
        from fastapi import HTTPException
        original = sa.GOOGLE_CLIENT_ID
        sa.GOOGLE_CLIENT_ID = "google_id"
        try:
            with _urls_configured(GOOGLE_REDIRECT_URI="https://yourdomain.com/api/auth/google/callback"):
                with pytest.raises(HTTPException) as ei:
                    sa.google_login()
            assert ei.value.status_code == 503
            assert "구글" in ei.value.detail
        finally:
            sa.GOOGLE_CLIENT_ID = original


class TestGoogleCallback:
    """google_callback 엔드포인트"""

    def test_token_exchange_failure_400(self):
        import app.api.routes.social_auth as sa
        mock_resp = MagicMock()
        mock_resp.status_code = 400

        with patch("app.api.routes.social_auth.httpx.post", return_value=mock_resp):
            from fastapi import HTTPException
            with pytest.raises(HTTPException) as exc:
                sa.google_callback(request=_req_with_state(), code="bad", state="s", db=MagicMock())
            assert exc.value.status_code == 400

    def test_profile_fetch_failure_400(self):
        import app.api.routes.social_auth as sa
        token_resp = MagicMock()
        token_resp.status_code = 200
        token_resp.json.return_value = {"access_token": "g_tok"}

        profile_resp = MagicMock()
        profile_resp.status_code = 500

        with patch("app.api.routes.social_auth.httpx.post", return_value=token_resp):
            with patch("app.api.routes.social_auth.httpx.get", return_value=profile_resp):
                from fastapi import HTTPException
                with pytest.raises(HTTPException) as exc:
                    sa.google_callback(request=_req_with_state(), code="ok", state="s", db=MagicMock())
                assert exc.value.status_code == 400

    def test_success_returns_redirect(self):
        import app.api.routes.social_auth as sa
        token_resp = MagicMock()
        token_resp.status_code = 200
        token_resp.json.return_value = {"access_token": "google_tok"}

        profile_resp = MagicMock()
        profile_resp.status_code = 200
        profile_resp.json.return_value = {
            "id": "google_777",
            "email": "google@test.com",
            "name": "구글유저",
        }

        mock_user = MagicMock()
        mock_user.id = 3
        mock_user.username = "google_user"

        with patch("app.api.routes.social_auth.httpx.post", return_value=token_resp):
            with patch("app.api.routes.social_auth.httpx.get", return_value=profile_resp):
                with patch("app.api.routes.social_auth._get_or_create_user", return_value=mock_user):
                    with patch("app.api.routes.social_auth._issue_tokens_redirect") as mock_redir:
                        mock_redir.return_value = MagicMock()
                        req = _req_with_state()
                        sa.google_callback(request=req, code="valid", state="s", db=MagicMock())
                        # ★request 를 같이 넘긴다★ FRONTEND_CALLBACK_URL 미설정 503 갈래가
                        # 「돌아갈 곳」을 알아야 막다른 화면이 되지 않는다.
                        mock_redir.assert_called_once_with(mock_user, req)


# ─────────────────────────────────────────────────────────────────────────────
# 오류 화면 — 브라우저 탭으로 넘어온 경우 막다른 길로 두지 않는다
#   (홈페이지 trial.php 의 소셜 버튼은 <a href> 라 탭 전체가 이동한다)
# ─────────────────────────────────────────────────────────────────────────────

class _FakeReq:
    def __init__(self, referer=None):
        self.headers = {"referer": referer} if referer else {}


class TestSafeReturnUrl:
    """_safe_return_url — 우리 페이지에서 온 경우에만 돌아갈 곳을 인정한다."""

    def test_allowed_origin_accepted(self):
        import app.api.routes.social_auth as sa
        got = sa._safe_return_url(_FakeReq("https://alphakai.cafe24.com/trial.php"))
        assert got == "https://alphakai.cafe24.com/trial.php"

    def test_query_kept_fragment_dropped(self):
        """사용자가 있던 그 화면으로 정확히 돌아가야 한다(쿼리 유지)."""
        import app.api.routes.social_auth as sa
        got = sa._safe_return_url(_FakeReq("https://alphakai.cafe24.com/trial.php?ref=ad#x"))
        assert got == "https://alphakai.cafe24.com/trial.php?ref=ad"

    def test_foreign_host_rejected(self):
        """★오픈 리다이렉트 방지★ 허용 목록 밖은 링크로 만들지 않는다."""
        import app.api.routes.social_auth as sa
        assert sa._safe_return_url(_FakeReq("https://evil.example.com/x")) is None

    def test_oauth_provider_host_rejected(self):
        import app.api.routes.social_auth as sa
        assert sa._safe_return_url(_FakeReq("https://kauth.kakao.com/oauth/authorize")) is None

    def test_no_referer_is_none(self):
        """데스크톱 OAuth 창은 Referer 가 없다 → 예전 그대로 창을 닫는 안내."""
        import app.api.routes.social_auth as sa
        assert sa._safe_return_url(_FakeReq(None)) is None

    def test_non_http_scheme_rejected(self):
        import app.api.routes.social_auth as sa
        assert sa._safe_return_url(_FakeReq("javascript:alert(1)")) is None

    def test_overlong_referer_rejected(self):
        import app.api.routes.social_auth as sa
        long_ref = "https://alphakai.cafe24.com/trial.php?x=" + ("a" * 600)
        assert sa._safe_return_url(_FakeReq(long_ref)) is None

    def test_none_request_is_none(self):
        import app.api.routes.social_auth as sa
        assert sa._safe_return_url(None) is None


class TestErrorPageReturnLink:
    """_error_page — 돌아갈 곳을 알 때와 모를 때"""

    def test_back_link_rendered_when_return_url(self):
        import app.api.routes.social_auth as sa
        body = sa._error_page("카카오 OAuth 미설정", 503,
                              "https://alphakai.cafe24.com/trial.php").body.decode()
        assert 'href="https://alphakai.cafe24.com/trial.php"' in body
        assert "이전 화면으로 돌아가기" in body

    def test_no_close_window_lie_when_return_url(self):
        """탭 전체가 이동해 온 화면에서 '창이 닫힙니다'는 거짓이다."""
        import app.api.routes.social_auth as sa
        body = sa._error_page("카카오 OAuth 미설정", 503,
                              "https://alphakai.cafe24.com/trial.php").body.decode()
        assert "자동으로 닫힙니다" not in body

    def test_close_window_notice_kept_without_return_url(self):
        import app.api.routes.social_auth as sa
        body = sa._error_page("카카오 OAuth 미설정", 503).body.decode()
        assert "자동으로 닫힙니다" in body
        assert "이전 화면으로 돌아가기" not in body

    def test_social_error_hash_always_present(self):
        """★데스크톱 계약★ electron 이 듣는 프래그먼트는 두 경우 모두 남는다."""
        import app.api.routes.social_auth as sa
        with_url = sa._error_page("x", 503, "https://alphakai.cafe24.com/trial.php").body.decode()
        without = sa._error_page("x", 503).body.decode()
        assert "location.hash='social_error='" in with_url
        assert "location.hash='social_error='" in without

    def test_return_url_is_html_escaped(self):
        import app.api.routes.social_auth as sa
        body = sa._error_page("x", 503, 'https://alphakai.cafe24.com/a"><b>').body.decode()
        assert '"><b>' not in body
        assert "&quot;&gt;&lt;b&gt;" in body

    def test_status_code_preserved(self):
        import app.api.routes.social_auth as sa
        resp = sa._error_page("카카오 OAuth 미설정", 503,
                              "https://alphakai.cafe24.com/trial.php")
        assert resp.status_code == 503


class TestErrorPageThroughRoute:
    """라우트 레이어 — 실제 요청에서 Referer 가 버튼으로 이어지는지."""

    def _client(self):
        from fastapi import FastAPI
        from fastapi.testclient import TestClient
        import app.api.routes.social_auth as sa
        app_ = FastAPI()
        app_.include_router(sa.router)
        return TestClient(app_)

    def test_503_page_has_back_link_from_homepage(self):
        """★고객이 실제로 겪는 경로★ trial.php → /api/auth/kakao → 503."""
        import app.api.routes.social_auth as sa
        original = sa.KAKAO_CLIENT_ID
        sa.KAKAO_CLIENT_ID = ""
        try:
            r = self._client().get(
                "/api/auth/kakao",
                headers={"referer": "https://alphakai.cafe24.com/trial.php"},
                follow_redirects=False,
            )
            assert r.status_code == 503
            assert "카카오 OAuth 미설정" in r.text
            assert 'href="https://alphakai.cafe24.com/trial.php"' in r.text
        finally:
            sa.KAKAO_CLIENT_ID = original

    def test_503_page_without_referer_keeps_old_notice(self):
        import app.api.routes.social_auth as sa
        original = sa.NAVER_CLIENT_ID
        sa.NAVER_CLIENT_ID = ""
        try:
            r = self._client().get("/api/auth/naver", follow_redirects=False)
            assert r.status_code == 503
            assert "자동으로 닫힙니다" in r.text
            assert "이전 화면으로 돌아가기" not in r.text
        finally:
            sa.NAVER_CLIENT_ID = original

    def test_foreign_referer_gets_no_link(self):
        import app.api.routes.social_auth as sa
        original = sa.GOOGLE_CLIENT_ID
        sa.GOOGLE_CLIENT_ID = ""
        try:
            r = self._client().get(
                "/api/auth/google",
                headers={"referer": "https://evil.example.com/phish"},
                follow_redirects=False,
            )
            assert r.status_code == 503
            assert "evil.example.com" not in r.text
        finally:
            sa.GOOGLE_CLIENT_ID = original


# ─────────────────────────────────────────────────────────────────────────────
# 콜백 다리도 막다른 길로 두지 않는다 (2026-09-10)
#
# ★고친 결함★ 제공자에서 돌아오는 /api/auth/{provider}/callback 은 Referer 가
# 제공자 호스트이거나 아예 없다. 그래서 _safe_return_url 이 **항상** None 이었고,
# 신청서를 다 쓰고 소셜 로그인을 눌렀다가 콜백에서 실패한 사용자는 탭 전체가
# 이동해 온 상태인데도 「이 창은 잠시 후 자동으로 닫힙니다」만 보고 갇혔다.
# → 시작 다리에서 «돌아갈 곳» 을 왕복 쿠키에 심고, 콜백 오류 화면이 그것을
#   다시 검증해서 쓴다.
# ─────────────────────────────────────────────────────────────────────────────

class _FakeReqCookie:
    """Referer 는 없고(=콜백 다리) 왕복 쿠키만 있는 가짜 Request."""

    def __init__(self, cookies=None, referer=None):
        self.headers = {"referer": referer} if referer else {}
        self.cookies = cookies or {}


class TestReturnCookie:
    """왕복 쿠키 — 콜백에서 돌아갈 곳을 아는 유일한 근거."""

    def test_cookie_used_when_no_referer(self):
        """★이 항목의 핵심★ Referer 가 없어도 쿠키로 돌아갈 곳을 안다."""
        import app.api.routes.social_auth as sa
        req = _FakeReqCookie({sa._RETURN_COOKIE: "https://alphakai.cafe24.com/trial.php"})
        assert sa._safe_return_url(req) == "https://alphakai.cafe24.com/trial.php"

    def test_cookie_used_when_referer_is_provider(self):
        """콜백은 제공자에서 온다 — 남의 Referer 를 넘어 쿠키를 본다."""
        import app.api.routes.social_auth as sa
        req = _FakeReqCookie(
            {sa._RETURN_COOKIE: "https://alphakai.cafe24.com/trial.php"},
            referer="https://kauth.kakao.com/oauth/authorize",
        )
        assert sa._safe_return_url(req) == "https://alphakai.cafe24.com/trial.php"

    def test_referer_wins_when_both_present(self):
        """시작 다리에서는 Referer 가 더 정확하다(그 화면이 바로 직전이다)."""
        import app.api.routes.social_auth as sa
        req = _FakeReqCookie(
            {sa._RETURN_COOKIE: "https://alphakai.cafe24.com/old.php"},
            referer="https://alphakai.cafe24.com/trial.php",
        )
        assert sa._safe_return_url(req) == "https://alphakai.cafe24.com/trial.php"

    def test_cookie_from_foreign_origin_rejected(self):
        """★오픈 리다이렉트 방지★ 쿠키라고 그냥 믿지 않고 다시 검증한다."""
        import app.api.routes.social_auth as sa
        req = _FakeReqCookie({sa._RETURN_COOKIE: "https://evil.example.com/phish"})
        assert sa._safe_return_url(req) is None

    def test_cookie_javascript_scheme_rejected(self):
        import app.api.routes.social_auth as sa
        req = _FakeReqCookie({sa._RETURN_COOKIE: "javascript:alert(1)"})
        assert sa._safe_return_url(req) is None

    def test_no_cookie_no_referer_is_none(self):
        """★모르면 링크를 안 그린다★"""
        import app.api.routes.social_auth as sa
        assert sa._safe_return_url(_FakeReqCookie()) is None

    def test_set_return_cookie_plants_our_page(self):
        import app.api.routes.social_auth as sa
        from fastapi.responses import RedirectResponse
        resp = RedirectResponse(url="https://kauth.kakao.com/oauth/authorize")
        sa._set_return_cookie(resp, _FakeReq("https://alphakai.cafe24.com/trial.php"))
        raw = "; ".join(v for k, v in resp.raw_headers and
                        [(k.decode(), v.decode()) for k, v in resp.raw_headers]
                        if k == "set-cookie")
        assert sa._RETURN_COOKIE in raw
        assert "HttpOnly" in raw

    def test_set_return_cookie_plants_nothing_when_unknown(self):
        """★모르면 아무것도 심지 않는다★ 데스크톱 OAuth 창은 Referer 가 없다."""
        import app.api.routes.social_auth as sa
        from fastapi.responses import RedirectResponse
        resp = RedirectResponse(url="https://kauth.kakao.com/oauth/authorize")
        sa._set_return_cookie(resp, _FakeReq(None))
        raw = "".join(v.decode() for k, v in resp.raw_headers if k.decode() == "set-cookie")
        assert sa._RETURN_COOKIE not in raw

    def test_set_return_cookie_rejects_foreign_referer(self):
        import app.api.routes.social_auth as sa
        from fastapi.responses import RedirectResponse
        resp = RedirectResponse(url="https://kauth.kakao.com/oauth/authorize")
        sa._set_return_cookie(resp, _FakeReq("https://evil.example.com/x"))
        raw = "".join(v.decode() for k, v in resp.raw_headers if k.decode() == "set-cookie")
        assert sa._RETURN_COOKIE not in raw

    def test_error_page_clears_return_cookie(self):
        """1회용이다 — 오류 화면을 그리면서 지운다."""
        import app.api.routes.social_auth as sa
        resp = sa._error_page("x", 400, "https://alphakai.cafe24.com/trial.php")
        raw = "".join(v.decode() for k, v in resp.raw_headers if k.decode() == "set-cookie")
        assert sa._RETURN_COOKIE in raw
        assert 'Max-Age=0' in raw or 'expires=' in raw.lower()


class TestCallbackDeadEnd:
    """라우트 레이어 — 콜백 실패가 실제로 돌아갈 버튼을 그리는지."""

    def _client(self):
        from fastapi import FastAPI
        from fastapi.testclient import TestClient
        import app.api.routes.social_auth as sa
        app_ = FastAPI()
        app_.include_router(sa.router)
        # ★https 로 재야 한다★ 왕복 쿠키는 state 쿠키와 같이 Secure 다 —
        # http 로 재면 브라우저(httpx)가 되돌려 주지 않아 왕복이 성립하지 않는다.
        return TestClient(app_, base_url="https://testserver")

    def test_login_entry_sets_return_cookie(self):
        """시작 다리(302)가 «돌아갈 곳» 을 들려 보낸다."""
        import app.api.routes.social_auth as sa
        with _urls_configured():
            original = sa.KAKAO_CLIENT_ID
            sa.KAKAO_CLIENT_ID = "cid"
            try:
                r = self._client().get(
                    "/api/auth/kakao",
                    headers={"referer": "https://alphakai.cafe24.com/trial.php"},
                    follow_redirects=False,
                )
                assert r.status_code in (302, 307)
                assert sa._RETURN_COOKIE in r.cookies
                # 값에 ':' '/' 가 있어 Set-Cookie 는 따옴표로 감싸 나간다.
                # 브라우저가 되돌려 줄 때 풀리는지는 아래 왕복 테스트가 못박는다.
                assert "alphakai.cafe24.com/trial.php" in r.cookies[sa._RETURN_COOKIE]
            finally:
                sa.KAKAO_CLIENT_ID = original

    def test_round_trip_start_then_failed_callback_has_back_link(self):
        """★끝까지 이어 본다★ 시작 다리에서 심은 쿠키가 콜백 오류 화면까지 산다.

        같은 클라이언트(=같은 브라우저)로 /api/auth/kakao → 콜백 실패를 밟는다.
        """
        import app.api.routes.social_auth as sa
        client = self._client()
        with _urls_configured():
            original = sa.KAKAO_CLIENT_ID
            sa.KAKAO_CLIENT_ID = "cid"
            try:
                client.get("/api/auth/kakao",
                           headers={"referer": "https://alphakai.cafe24.com/trial.php"},
                           follow_redirects=False)
            finally:
                sa.KAKAO_CLIENT_ID = original
        r = client.get("/api/auth/kakao/callback?code=x&state=mismatch",
                       follow_redirects=False)
        assert r.status_code == 400
        assert 'href="https://alphakai.cafe24.com/trial.php"' in r.text
        assert "자동으로 닫힙니다" not in r.text

    def test_callback_state_failure_has_back_link(self):
        """★고객이 실제로 겪는 경로★ trial.php → 카카오 → 콜백 실패."""
        import app.api.routes.social_auth as sa
        client = self._client()
        client.cookies.set(sa._RETURN_COOKIE, "https://alphakai.cafe24.com/trial.php")
        r = client.get("/api/auth/kakao/callback?code=x&state=mismatch",
                       follow_redirects=False)
        assert r.status_code == 400
        assert 'href="https://alphakai.cafe24.com/trial.php"' in r.text
        assert "자동으로 닫힙니다" not in r.text

    def test_callback_without_cookie_keeps_close_notice(self):
        """★없는 것을 지어내지 않는다★ 돌아갈 곳을 모르면 예전 안내 그대로."""
        r = self._client().get("/api/auth/kakao/callback?code=x&state=mismatch",
                               follow_redirects=False)
        assert r.status_code == 400
        assert "자동으로 닫힙니다" in r.text
        assert "이전 화면으로 돌아가기" not in r.text
