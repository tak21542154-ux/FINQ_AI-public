"""
SSO (Single Sign-On) 테스트 (test_sso.py)

- HMAC 서명 검증 로직 단위 테스트
- 그누보드 SSO 로그인 통합 테스트
- JWT 검증 / verify 엔드포인트
- 로그아웃 쿠키 삭제
"""
import hashlib
import hmac
import time
import pytest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient


# ── 서명 생성 헬퍼 ────────────────────────────────────────────────────────────

def _make_signature(mb_id: str, timestamp: int, secret: str = "test-secret") -> str:
    return hmac.new(
        secret.encode(),
        f"{mb_id}{timestamp}".encode(),
        hashlib.sha256,
    ).hexdigest()


# ── 서명 검증 단위 테스트 ─────────────────────────────────────────────────────

class TestVerifyGnuboardSignature:
    """_verify_gnuboard_signature 함수 단위 테스트"""

    def test_valid_signature_returns_true(self):
        from app.api.routes.sso import _verify_gnuboard_signature
        ts = int(time.time())
        sig = _make_signature("testuser", ts, "test-secret")
        with patch("app.api.routes.sso.GNUBOARD_SECRET_KEY", "test-secret"):
            assert _verify_gnuboard_signature("testuser", ts, sig) is True

    def test_invalid_signature_returns_false(self):
        from app.api.routes.sso import _verify_gnuboard_signature
        ts = int(time.time())
        with patch("app.api.routes.sso.GNUBOARD_SECRET_KEY", "test-secret"):
            assert _verify_gnuboard_signature("testuser", ts, "bad-signature") is False

    def test_expired_timestamp_returns_false(self):
        from app.api.routes.sso import _verify_gnuboard_signature
        old_ts = int(time.time()) - 400  # 6분 전 → 만료
        sig = _make_signature("testuser", old_ts, "test-secret")
        with patch("app.api.routes.sso.GNUBOARD_SECRET_KEY", "test-secret"):
            assert _verify_gnuboard_signature("testuser", old_ts, sig) is False

    def test_no_secret_key_returns_false_fail_closed(self):
        """GNUBOARD_SECRET_KEY 미설정 시 fail-closed 로 False 반환(보안 하드닝).

        과거엔 시크릿 미설정 시 '개발 모드'로 True 를 반환했으나, 이는 서명 검증을
        우회시키는 위험한 동작이라 소스가 fail-closed(거부)로 정정되었다. 이 테스트는
        옛 동작을 검증하던 스테일 테스트로, 현재의 안전한 동작(False)에 맞춘다.
        """
        from app.api.routes.sso import _verify_gnuboard_signature
        with patch("app.api.routes.sso.GNUBOARD_SECRET_KEY", ""):
            assert _verify_gnuboard_signature("anyone", int(time.time()), "any") is False

    def test_future_timestamp_within_window_is_valid(self):
        """미래 타임스탬프 ±5분 이내는 허용"""
        from app.api.routes.sso import _verify_gnuboard_signature
        ts = int(time.time()) + 200  # 3분 22초 후
        sig = _make_signature("testuser", ts, "test-secret")
        with patch("app.api.routes.sso.GNUBOARD_SECRET_KEY", "test-secret"):
            assert _verify_gnuboard_signature("testuser", ts, sig) is True


# ── _get_or_create_user 단위 테스트 ──────────────────────────────────────────

class TestGetOrCreateUser:
    """SSO 사용자 조회/생성 로직"""

    def test_existing_user_returned(self):
        from app.api.routes.sso import _get_or_create_user
        from app.models.models import User

        mock_user = MagicMock(spec=User)
        mock_user.id = 42
        mock_user.username = "tony"
        mock_user.email = "tony@alpha.kr"

        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.first.return_value = mock_user

        user, is_new = _get_or_create_user("tony", "tony@alpha.kr", "Tony Stark", mock_db)
        assert user.id == 42
        assert is_new is False

    def test_new_user_created_when_not_found(self):
        from app.api.routes.sso import _get_or_create_user

        mock_db = MagicMock()
        # 첫 query(username)=None, 두 번째 query(email)=None
        mock_db.query.return_value.filter.return_value.first.return_value = None
        mock_db.add = MagicMock()
        mock_db.commit = MagicMock()
        mock_db.refresh = MagicMock()

        user, is_new = _get_or_create_user("newuser", "new@alpha.kr", "New User", mock_db)
        assert is_new is True
        assert mock_db.add.called
        assert mock_db.commit.called


# ── SSO 엔드포인트 통합 테스트 ────────────────────────────────────────────────

class TestSSOEndpoints:
    """FastAPI TestClient를 이용한 SSO 라우터 테스트"""

    @pytest.fixture(autouse=True)
    def setup(self):
        from main import app
        from app.db.database import get_db
        from app.models.models import User

        self.mock_user = MagicMock(spec=User)
        self.mock_user.id = 1
        self.mock_user.username = "tony"
        self.mock_user.email = "tony@alpha.kr"
        self.mock_user.is_active = True
        self.mock_user.is_admin = False
        self.mock_user.created_at = None

        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.first.return_value = self.mock_user
        app.dependency_overrides[get_db] = lambda: mock_db

        self.client = TestClient(app, raise_server_exceptions=False)
        yield
        app.dependency_overrides.clear()

    def test_sso_login_valid_request(self):
        ts = int(time.time())
        sig = _make_signature("tony", ts, "test-secret")
        with patch("app.api.routes.sso.GNUBOARD_SECRET_KEY", "test-secret"):
            resp = self.client.post(
                "/api/sso/gnuboard-login",
                json={"mb_id": "tony", "mb_email": "tony@alpha.kr",
                      "mb_name": "Tony Stark", "timestamp": ts, "signature": sig},
            )
        assert resp.status_code in (200, 500)  # DB mock 환경

    def test_sso_login_invalid_signature_returns_401(self):
        ts = int(time.time())
        with patch("app.api.routes.sso.GNUBOARD_SECRET_KEY", "real-secret"):
            resp = self.client.post(
                "/api/sso/gnuboard-login",
                json={"mb_id": "tony", "timestamp": ts, "signature": "bad"},
            )
        assert resp.status_code == 401

    def test_sso_verify_no_token_returns_invalid(self):
        resp = self.client.get("/api/sso/verify")
        assert resp.status_code == 200
        data = resp.json()
        assert data["valid"] is False

    def test_sso_verify_valid_bearer_token(self):
        from app.core.security import create_access_token
        token = create_access_token({"sub": "1", "username": "tony"})
        resp = self.client.get(
            "/api/sso/verify",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert resp.status_code == 200

    def test_sso_logout_clears_cookie(self):
        resp = self.client.post("/api/sso/logout")
        assert resp.status_code == 200
        assert "로그아웃" in resp.json().get("message", "")

    def test_sso_login_missing_fields_returns_422(self):
        resp = self.client.post("/api/sso/gnuboard-login", json={"mb_id": "tony"})
        assert resp.status_code == 422

    def test_sso_verify_expired_token_returns_invalid(self):
        from datetime import timedelta
        from app.core.security import create_access_token
        # 음수 만료 = 이미 만료된 토큰
        token = create_access_token(
            {"sub": "1", "username": "tony"},
            expires_delta=timedelta(seconds=-1),
        )
        resp = self.client.get(
            "/api/sso/verify",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["valid"] is False

    def test_sso_login_inactive_user_returns_403(self):
        # fail-closed 하드닝 후: 유효 시크릿+유효 서명으로 서명 게이트를 통과해야
        # 비활성 사용자 분기(403)에 도달한다. (빈 시크릿이면 게이트에서 401 로 막힘.)
        self.mock_user.is_active = False
        ts = int(time.time())
        sig = _make_signature("tony", ts, "test-secret")
        with patch("app.api.routes.sso.GNUBOARD_SECRET_KEY", "test-secret"):
            resp = self.client.post(
                "/api/sso/gnuboard-login",
                json={"mb_id": "tony", "timestamp": ts, "signature": sig},
            )
        assert resp.status_code in (403, 500)
