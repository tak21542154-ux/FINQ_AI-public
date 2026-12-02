"""
인증 서비스 단위 테스트 (test_auth_service.py)

외부 DB 없이 unittest.mock으로 SQLAlchemy 세션을 모킹:
1. 회원가입 — 정상, 중복 아이디, 중복 이메일
2. 로그인 — 정상, 비밀번호 오류, 로그인 실패 누적, 계정 잠금
3. 토큰 갱신 (Refresh Token Rotation) — 정상, 무효 토큰, 비활성 계정
"""

import pytest
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch, call

from fastapi import HTTPException

# ════════════════════════════════════════════
# helpers
# ════════════════════════════════════════════

def _make_user(
    user_id=1,
    username="testuser",
    email="test@alpha.com",
    hashed_password=None,
    is_active=True,
    login_fail_count=0,
    locked_until=None,
    full_name="Test User",
):
    from app.core.security import get_password_hash
    from datetime import datetime, timezone
    user = MagicMock()
    user.id = user_id
    user.username = username
    user.email = email
    user.hashed_password = hashed_password or get_password_hash("correct_pw")
    user.is_active = is_active
    user.login_fail_count = login_fail_count
    user.locked_until = locked_until
    # UserOut.model_validate 가 요구하는 필드 — MagicMock 기본값(자동 Mock)은 pydantic 검증 실패
    user.full_name = full_name
    user.is_admin = False
    user.created_at = datetime(2026, 1, 1, tzinfo=timezone.utc)
    # 실제 User 기본값과 동일하게 — MagicMock 자동속성은 int() 시 0이 아니어서
    # token_version 대조(세션 무효화)가 오탐하므로 명시적으로 0 으로 세팅.
    user.token_version = 0
    return user


def _make_db(existing_user=None, user_by_id=None):
    """SQLAlchemy Session 모킹. query().filter().first() 체인 지원."""
    db = MagicMock()

    # query chain helper
    def _query_side_effect(model):
        q = MagicMock()

        def _filter_side(*args, **kwargs):
            f = MagicMock()
            f.first.return_value = existing_user
            f.order_by.return_value = f
            return f

        q.filter.side_effect = _filter_side
        return q

    db.query.side_effect = _query_side_effect
    db.add = MagicMock()
    db.flush = MagicMock()
    db.commit = MagicMock()
    db.refresh = MagicMock()
    return db


# ════════════════════════════════════════════
# 1. 회원가입
# ════════════════════════════════════════════

class TestRegisterUser:
    def _mock_user_account(self):
        """User/Account 모델 클래스를 패치하여 mapper 초기화 오류 방지"""
        mock_user = _make_user(username="newuser", email="new@alpha.com")
        mock_user.id = 1

        mock_account_cls = MagicMock(return_value=MagicMock())
        mock_user_cls = MagicMock(return_value=mock_user)

        return mock_user, mock_user_cls, mock_account_cls

    def test_register_success_returns_tokens(self):
        """정상 회원가입 → access_token, refresh_token 반환"""
        from app.services.auth_service import register_user
        from app.schemas.schemas import UserRegister

        mock_user, mock_user_cls, mock_account_cls = self._mock_user_account()
        db = _make_db(existing_user=None)

        with patch("app.services.auth_service.User", mock_user_cls), \
             patch("app.services.auth_service.Account", mock_account_cls):
            data = UserRegister(
                username="newuser",
                email="new@alpha.com",
                password="strongPw123",
                full_name="New User",
            )
            result = register_user(db, data)

        assert result.access_token
        assert result.refresh_token
        assert result.username == "newuser"

    def test_register_duplicate_username_raises_400(self):
        """중복 아이디 → 400"""
        from app.services.auth_service import register_user
        from app.schemas.schemas import UserRegister

        existing = _make_user(username="dupeuser")
        db = _make_db(existing_user=existing)

        data = UserRegister(
            username="dupeuser",
            email="unique@alpha.com",
            password="pw",
            full_name="X",
        )
        with pytest.raises(HTTPException) as exc:
            register_user(db, data)
        assert exc.value.status_code == 400
        assert "아이디" in exc.value.detail

    def test_register_success_commits_to_db(self):
        """회원가입 성공 시 DB commit 호출"""
        from app.services.auth_service import register_user
        from app.schemas.schemas import UserRegister

        mock_user, mock_user_cls, mock_account_cls = self._mock_user_account()
        db = _make_db(existing_user=None)

        with patch("app.services.auth_service.User", mock_user_cls), \
             patch("app.services.auth_service.Account", mock_account_cls):
            data = UserRegister(
                username="user2",
                email="u2@alpha.com",
                password="pw2",
                full_name="User Two",
            )
            register_user(db, data)
        assert db.commit.called


# ════════════════════════════════════════════
# 2. 로그인
# ════════════════════════════════════════════

class TestLoginUser:
    def test_login_success(self):
        """올바른 자격증명 → 토큰 반환"""
        from app.services.auth_service import login_user
        from app.schemas.schemas import UserLogin

        user = _make_user()
        db = _make_db(existing_user=user)

        data = UserLogin(username="testuser", password="correct_pw")
        result = login_user(db, data)

        assert result.access_token
        assert result.refresh_token
        assert result.username == "testuser"

    def test_login_wrong_password_raises_401(self):
        """잘못된 비밀번호 → 401"""
        from app.services.auth_service import login_user
        from app.schemas.schemas import UserLogin

        user = _make_user()
        db = _make_db(existing_user=user)

        data = UserLogin(username="testuser", password="wrong_pw")
        with pytest.raises(HTTPException) as exc:
            login_user(db, data)
        assert exc.value.status_code == 401

    def test_login_unknown_user_raises_401(self):
        """존재하지 않는 사용자 → 401"""
        from app.services.auth_service import login_user
        from app.schemas.schemas import UserLogin

        db = _make_db(existing_user=None)
        data = UserLogin(username="ghost", password="pw")
        with pytest.raises(HTTPException) as exc:
            login_user(db, data)
        assert exc.value.status_code == 401

    def test_login_fail_increments_counter(self):
        """로그인 실패 시 login_fail_count 증가"""
        from app.services.auth_service import login_user
        from app.schemas.schemas import UserLogin

        user = _make_user(login_fail_count=0)
        db = _make_db(existing_user=user)

        data = UserLogin(username="testuser", password="wrong_pw")
        with pytest.raises(HTTPException):
            login_user(db, data)

        assert user.login_fail_count == 1

    def test_login_5_failures_locks_account(self):
        """5회 실패 → 계정 잠금 (429) + locked_until 설정"""
        from app.services.auth_service import login_user, MAX_LOGIN_ATTEMPTS
        from app.schemas.schemas import UserLogin

        user = _make_user(login_fail_count=MAX_LOGIN_ATTEMPTS - 1)
        db = _make_db(existing_user=user)

        data = UserLogin(username="testuser", password="wrong_pw")
        with pytest.raises(HTTPException) as exc:
            login_user(db, data)
        assert exc.value.status_code == 429
        assert user.locked_until is not None

    def test_login_locked_account_raises_429(self):
        """잠금 중인 계정 → 429"""
        from app.services.auth_service import login_user
        from app.schemas.schemas import UserLogin

        future_lock = datetime.now(timezone.utc) + timedelta(minutes=25)
        user = _make_user(locked_until=future_lock, login_fail_count=5)
        db = _make_db(existing_user=user)

        data = UserLogin(username="testuser", password="correct_pw")
        with pytest.raises(HTTPException) as exc:
            login_user(db, data)
        assert exc.value.status_code == 429

    def test_login_expired_lock_resets_counter(self):
        """잠금 만료 후 로그인 성공 → 카운터 초기화"""
        from app.services.auth_service import login_user
        from app.schemas.schemas import UserLogin

        past_lock = datetime.now(timezone.utc) - timedelta(minutes=5)
        user = _make_user(locked_until=past_lock, login_fail_count=5)
        db = _make_db(existing_user=user)

        data = UserLogin(username="testuser", password="correct_pw")
        result = login_user(db, data)

        assert result.access_token
        assert user.login_fail_count == 0

    def test_login_inactive_account_raises_403(self):
        """비활성 계정 → 403"""
        from app.services.auth_service import login_user
        from app.schemas.schemas import UserLogin

        user = _make_user(is_active=False)
        db = _make_db(existing_user=user)

        data = UserLogin(username="testuser", password="correct_pw")
        with pytest.raises(HTTPException) as exc:
            login_user(db, data)
        assert exc.value.status_code == 403

    def test_login_success_resets_fail_counter(self):
        """로그인 성공 시 실패 카운터 0으로 초기화"""
        from app.services.auth_service import login_user
        from app.schemas.schemas import UserLogin

        user = _make_user(login_fail_count=3)
        db = _make_db(existing_user=user)

        data = UserLogin(username="testuser", password="correct_pw")
        login_user(db, data)

        assert user.login_fail_count == 0


# ════════════════════════════════════════════
# 3. 토큰 갱신 (Refresh Token Rotation)
# ════════════════════════════════════════════

class TestRefreshAccessToken:
    def _make_refresh_token(self, user_id: int) -> str:
        from app.core.security import create_refresh_token
        return create_refresh_token({"sub": str(user_id)})

    def test_refresh_success_returns_new_tokens(self):
        """유효한 refresh token → 새 access/refresh token 반환"""
        from app.services.auth_service import refresh_access_token

        user = _make_user(user_id=42)
        db = _make_db(existing_user=user)

        token = self._make_refresh_token(42)
        result = refresh_access_token(db, token)

        assert result.access_token
        assert result.refresh_token
        assert result.user_id == 42

    def test_refresh_invalid_token_raises_401(self):
        """잘못된 토큰 → 401"""
        from app.services.auth_service import refresh_access_token

        db = _make_db(existing_user=None)
        with pytest.raises(HTTPException) as exc:
            refresh_access_token(db, "not.a.valid.token")
        assert exc.value.status_code == 401

    def test_refresh_access_token_not_accepted(self):
        """access token을 refresh endpoint에 사용 → 401"""
        from app.services.auth_service import refresh_access_token
        from app.core.security import create_access_token

        db = _make_db(existing_user=None)
        access_tok = create_access_token({"sub": "1", "username": "u"})

        with pytest.raises(HTTPException) as exc:
            refresh_access_token(db, access_tok)
        assert exc.value.status_code == 401

    def test_refresh_inactive_user_raises_401(self):
        """비활성 사용자의 refresh → 401"""
        from app.services.auth_service import refresh_access_token

        user = _make_user(user_id=99, is_active=False)
        db = _make_db(existing_user=user)

        token = self._make_refresh_token(99)
        with pytest.raises(HTTPException) as exc:
            refresh_access_token(db, token)
        assert exc.value.status_code == 401

    def test_refresh_returns_access_token_with_correct_type(self):
        """Rotation: 반환된 access_token은 refresh 타입이 아님을 확인"""
        from app.services.auth_service import refresh_access_token
        from app.core.security import decode_token

        user = _make_user(user_id=7)
        db = _make_db(existing_user=user)

        original = self._make_refresh_token(7)
        result = refresh_access_token(db, original)

        # 새 access_token은 type="access" 여야 한다
        payload = decode_token(result.access_token)
        assert payload is not None
        assert payload.get("type") == "access"

        # 새 refresh_token은 type="refresh" 여야 한다
        r_payload = decode_token(result.refresh_token)
        assert r_payload is not None
        assert r_payload.get("type") == "refresh"
