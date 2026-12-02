"""
test_auth_routes.py — 인증 라우터 HTTP 레이어 단위 테스트

커버리지:
  POST /api/auth/register
    - 정상 가입 → 200 + access_token/refresh_token/user_id/username 반환
    - 중복 아이디 → 400
    - 중복 이메일 → 400
    - 필수 필드 누락 → 422

  POST /api/auth/login
    - 정상 로그인 → 200 + TokenResponse
    - 비밀번호 오류 → 401
    - 잠긴 계정 → 429
    - 비활성 계정 → 403

  POST /api/auth/refresh
    - 정상 갱신 → 200 + 새 TokenResponse
    - 유효하지 않은 리프레시 토큰 → 401
    - 비활성 사용자 → 401

모든 DB 의존성은 register_user / login_user / refresh_access_token Mock으로 완전 격리.
"""

import pytest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient
from fastapi import HTTPException


# ─────────────────────────────────────────────────────────────────────────────
# 공통 픽스처
# ─────────────────────────────────────────────────────────────────────────────

@pytest.fixture
def client():
    from main import app
    from app.db.database import get_db
    app.dependency_overrides[get_db] = lambda: MagicMock()
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def _token_response(user_id=1, username="testuser"):
    """재사용 가능한 TokenResponse 딕셔너리."""
    return {
        "access_token": "access.token.here",
        "refresh_token": "refresh.token.here",
        "token_type": "bearer",
        "user_id": user_id,
        "username": username,
    }


def _make_token_response_obj(user_id=1, username="testuser"):
    """Pydantic TokenResponse mock 객체."""
    from app.schemas.schemas import TokenResponse
    return TokenResponse(
        access_token="access.token.here",
        refresh_token="refresh.token.here",
        token_type="bearer",
        user_id=user_id,
        username=username,
    )


# ─────────────────────────────────────────────────────────────────────────────
# POST /api/auth/register
# ─────────────────────────────────────────────────────────────────────────────

class TestRegister:
    def test_register_success(self, client):
        """정상 가입 → 200 + TokenResponse 반환."""
        with patch(
            "app.api.routes.auth.register_user",
            return_value=_make_token_response_obj(),
        ):
            resp = client.post(
                "/api/auth/register",
                json={"username": "newuser", "email": "new@alpha.com", "password": "pass1234"},
            )
        assert resp.status_code == 200
        data = resp.json()
        assert "access_token" in data
        assert "refresh_token" in data
        assert data["username"] == "testuser"
        assert data["user_id"] == 1

    def test_register_duplicate_username(self, client):
        """중복 아이디 → 400."""
        with patch(
            "app.api.routes.auth.register_user",
            side_effect=HTTPException(status_code=400, detail="이미 사용 중인 아이디입니다."),
        ):
            resp = client.post(
                "/api/auth/register",
                json={"username": "dup", "email": "dup@alpha.com", "password": "pass"},
            )
        assert resp.status_code == 400
        assert "아이디" in resp.json()["detail"]

    def test_register_duplicate_email(self, client):
        """중복 이메일 → 400."""
        with patch(
            "app.api.routes.auth.register_user",
            side_effect=HTTPException(status_code=400, detail="이미 사용 중인 이메일입니다."),
        ):
            resp = client.post(
                "/api/auth/register",
                json={"username": "user2", "email": "dup@alpha.com", "password": "pass"},
            )
        assert resp.status_code == 400
        assert "이메일" in resp.json()["detail"]

    def test_register_missing_required_fields(self, client):
        """필수 필드 누락 (username 없음) → 422."""
        resp = client.post(
            "/api/auth/register",
            json={"email": "x@alpha.com", "password": "pass"},
        )
        assert resp.status_code == 422

    def test_register_missing_password(self, client):
        """password 누락 → 422."""
        resp = client.post(
            "/api/auth/register",
            json={"username": "user3", "email": "x@alpha.com"},
        )
        assert resp.status_code == 422

    def test_register_full_name_optional(self, client):
        """full_name 옵션 필드 — 없어도 정상 가입."""
        with patch(
            "app.api.routes.auth.register_user",
            return_value=_make_token_response_obj(username="noname"),
        ):
            resp = client.post(
                "/api/auth/register",
                json={"username": "noname", "email": "noname@alpha.com", "password": "pw"},
            )
        assert resp.status_code == 200

    def test_register_with_full_name(self, client):
        """full_name 포함 정상 가입."""
        with patch(
            "app.api.routes.auth.register_user",
            return_value=_make_token_response_obj(username="fulluser"),
        ):
            resp = client.post(
                "/api/auth/register",
                json={
                    "username": "fulluser",
                    "email": "full@alpha.com",
                    "password": "pw",
                    "full_name": "홍길동",
                },
            )
        assert resp.status_code == 200


# ─────────────────────────────────────────────────────────────────────────────
# POST /api/auth/login
# ─────────────────────────────────────────────────────────────────────────────

class TestLogin:
    def test_login_success(self, client):
        """정상 로그인 → 200 + TokenResponse."""
        with patch(
            "app.api.routes.auth.login_user",
            return_value=_make_token_response_obj(),
        ):
            resp = client.post(
                "/api/auth/login",
                json={"username": "testuser", "password": "correct_pw"},
            )
        assert resp.status_code == 200
        data = resp.json()
        assert data["access_token"] == "access.token.here"
        assert data["token_type"] == "bearer"
        assert data["user_id"] == 1

    def test_login_wrong_password(self, client):
        """비밀번호 오류 → 401."""
        with patch(
            "app.api.routes.auth.login_user",
            side_effect=HTTPException(status_code=401, detail="아이디 또는 비밀번호가 올바르지 않습니다."),
        ):
            resp = client.post(
                "/api/auth/login",
                json={"username": "testuser", "password": "wrong_pw"},
            )
        assert resp.status_code == 401
        assert "비밀번호" in resp.json()["detail"]

    def test_login_locked_account(self, client):
        """계정 잠금(5회 실패) → 429."""
        with patch(
            "app.api.routes.auth.login_user",
            side_effect=HTTPException(status_code=429, detail="로그인 시도가 너무 많습니다."),
        ):
            resp = client.post(
                "/api/auth/login",
                json={"username": "locked", "password": "any"},
            )
        assert resp.status_code == 429

    def test_login_inactive_account(self, client):
        """비활성 계정 → 403."""
        with patch(
            "app.api.routes.auth.login_user",
            side_effect=HTTPException(status_code=403, detail="비활성화된 계정입니다."),
        ):
            resp = client.post(
                "/api/auth/login",
                json={"username": "inactive", "password": "pw"},
            )
        assert resp.status_code == 403

    def test_login_missing_username(self, client):
        """username 누락 → 422."""
        resp = client.post("/api/auth/login", json={"password": "pw"})
        assert resp.status_code == 422

    def test_login_token_fields_present(self, client):
        """응답에 access_token, refresh_token, user_id, username 모두 포함."""
        with patch(
            "app.api.routes.auth.login_user",
            return_value=_make_token_response_obj(user_id=42, username="alice"),
        ):
            resp = client.post(
                "/api/auth/login",
                json={"username": "alice", "password": "pw"},
            )
        data = resp.json()
        assert all(k in data for k in ["access_token", "refresh_token", "user_id", "username"])
        assert data["user_id"] == 42
        assert data["username"] == "alice"


# ─────────────────────────────────────────────────────────────────────────────
# POST /api/auth/refresh
# ─────────────────────────────────────────────────────────────────────────────

class TestRefresh:
    def test_refresh_success(self, client):
        """유효한 refresh_token → 200 + 새 TokenResponse."""
        with patch(
            "app.api.routes.auth.refresh_access_token",
            return_value=_make_token_response_obj(user_id=1, username="testuser"),
        ):
            resp = client.post(
                "/api/auth/refresh",
                json={"refresh_token": "valid.refresh.token"},
            )
        assert resp.status_code == 200
        data = resp.json()
        assert "access_token" in data
        assert "refresh_token" in data

    def test_refresh_invalid_token(self, client):
        """유효하지 않은 refresh_token → 401."""
        with patch(
            "app.api.routes.auth.refresh_access_token",
            side_effect=HTTPException(status_code=401, detail="유효하지 않은 리프레시 토큰입니다."),
        ):
            resp = client.post(
                "/api/auth/refresh",
                json={"refresh_token": "bad.token"},
            )
        assert resp.status_code == 401
        assert "리프레시" in resp.json()["detail"]

    def test_refresh_inactive_user(self, client):
        """비활성 사용자 → 401."""
        with patch(
            "app.api.routes.auth.refresh_access_token",
            side_effect=HTTPException(status_code=401, detail="사용자를 찾을 수 없습니다."),
        ):
            resp = client.post(
                "/api/auth/refresh",
                json={"refresh_token": "valid.but.inactive"},
            )
        assert resp.status_code == 401

    def test_refresh_missing_token(self, client):
        """refresh_token 필드 누락 → 422."""
        resp = client.post("/api/auth/refresh", json={})
        assert resp.status_code == 422

    def test_refresh_returns_new_tokens(self, client):
        """갱신 후 새 access_token/refresh_token 포함 확인."""
        with patch(
            "app.api.routes.auth.refresh_access_token",
            return_value=_make_token_response_obj(),
        ):
            resp = client.post(
                "/api/auth/refresh",
                json={"refresh_token": "old.refresh.token"},
            )
        data = resp.json()
        assert data["access_token"] is not None
        assert data["refresh_token"] is not None
        assert data["token_type"] == "bearer"
