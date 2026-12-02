"""
핵심 보안 함수 단위 테스트 (test_security.py)

- verify_password / get_password_hash
- create_access_token / create_refresh_token
- decode_token 기본 동작
"""
import pytest
from datetime import timedelta, timezone
from datetime import datetime


class TestPasswordFunctions:
    """비밀번호 해시 및 검증 테스트"""

    def test_verify_password_correct(self):
        """올바른 비밀번호 검증 성공"""
        from app.core.security import verify_password, get_password_hash
        password = "mySecurePassword123!"
        hashed = get_password_hash(password)
        assert verify_password(password, hashed) is True

    def test_verify_password_incorrect(self):
        """잘못된 비밀번호 검증 실패"""
        from app.core.security import verify_password, get_password_hash
        password = "mySecurePassword123!"
        hashed = get_password_hash(password)
        assert verify_password("wrongPassword", hashed) is False

    def test_get_password_hash_random_salt(self):
        """동일 비밀번호에 대해 다른 해시 (salt 랜덤성)"""
        from app.core.security import get_password_hash
        password = "consistentPassword"
        hash1 = get_password_hash(password)
        hash2 = get_password_hash(password)
        assert hash1 != hash2


class TestTokenFunctions:
    """JWT 토큰 생성/디코딩 테스트"""

    def test_create_access_token_contains_claims(self):
        """access token에 exp, type, sub 포함"""
        from app.core.security import create_access_token, decode_token
        data = {"sub": "user123", "username": "tony"}
        token = create_access_token(data)
        assert token is not None
        payload = decode_token(token)
        assert payload is not None
        assert payload["sub"] == "user123"
        assert payload["username"] == "tony"
        assert payload["type"] == "access"
        assert "exp" in payload

    def test_create_access_token_expiry_default(self):
        """기본 만료 시간 (ACCESS_TOKEN_EXPIRE_MINUTES) 적용"""
        from app.core.security import create_access_token, decode_token
        data = {"sub": "1"}
        token = create_access_token(data)
        payload = decode_token(token)
        exp = datetime.fromtimestamp(payload["exp"], tz=timezone.utc)
        now = datetime.now(timezone.utc)
        # 기본 60분 이내 만료
        delta = exp - now
        assert 0 < delta.total_seconds() < 3660  # 60분 + 여유

    def test_create_refresh_token_type(self):
        """refresh token의 type=refresh"""
        from app.core.security import create_refresh_token, decode_token
        data = {"sub": "user456"}
        token = create_refresh_token(data)
        payload = decode_token(token)
        assert payload["type"] == "refresh"

    def test_create_refresh_token_expiry_longer(self):
        """refresh token 기본 만료 7일"""
        from app.core.security import create_refresh_token, decode_token
        data = {"sub": "user789"}
        token = create_refresh_token(data)
        payload = decode_token(token)
        exp = datetime.fromtimestamp(payload["exp"], tz=timezone.utc)
        now = datetime.now(timezone.utc)
        delta = exp - now
        # 7일 근처 (6~8일)
        assert 6 * 86400 < delta.total_seconds() < 8 * 86400

    def test_decode_invalid_token_returns_none(self):
        """잘못된 토큰 디코딩 시 None 반환"""
        from app.core.security import decode_token
        assert decode_token("invalid.token.here") is None
