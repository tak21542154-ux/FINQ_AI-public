"""
보안 코어 — Phase 7 Security
- JWT HS256 (기존) + RS256 (비대칭 키) 지원
- bcrypt 비밀번호 해시
- Refresh Token rotation 지원
"""

import os
from datetime import datetime, timedelta, timezone
from typing import Optional

from jose import JWTError, jwt
from passlib.context import CryptContext

from app.core.config import settings

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


# ─── 비밀번호 ──────────────────────────────────────────────────────────────────
def verify_password(plain_password: str, hashed_password: str) -> bool:
    """평문 비밀번호와 bcrypt 해시를 비교하여 일치 여부를 반환한다."""
    return pwd_context.verify(plain_password, hashed_password)


def get_password_hash(password: str) -> str:
    """평문 비밀번호를 bcrypt 해시로 변환한다."""
    return pwd_context.hash(password)


# ─── RS256 키 로드 (환경변수 우선) ────────────────────────────────────────────
def _load_rs256_private_key() -> Optional[str]:
    """PEM 형식 RSA 개인키. 환경변수 RS256_PRIVATE_KEY 또는 파일 경로."""
    key = os.environ.get("RS256_PRIVATE_KEY")
    if key:
        return key.replace("\\n", "\n")
    path = os.environ.get("RS256_PRIVATE_KEY_PATH")
    if path and os.path.exists(path):
        with open(path) as f:
            return f.read()
    return None


def _load_rs256_public_key() -> Optional[str]:
    """PEM 형식 RSA 공개키. 환경변수 RS256_PUBLIC_KEY 또는 파일 경로."""
    key = os.environ.get("RS256_PUBLIC_KEY")
    if key:
        return key.replace("\\n", "\n")
    path = os.environ.get("RS256_PUBLIC_KEY_PATH")
    if path and os.path.exists(path):
        with open(path) as f:
            return f.read()
    return None


def _use_rs256() -> bool:
    """RS256 비대칭 키가 설정되어 있으면 True를 반환한다."""
    return bool(_load_rs256_private_key())


# ─── 토큰 생성 ────────────────────────────────────────────────────────────────
def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    """Access JWT 토큰을 생성한다.

    Args:
        data: 토큰 페이로드 (sub, username 등)
        expires_delta: 만료 시간 오버라이드. None이면 설정값 사용.

    Returns:
        서명된 JWT 문자열
    """
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    to_encode.update({"exp": expire, "type": "access"})

    if _use_rs256():
        return jwt.encode(to_encode, _load_rs256_private_key(), algorithm="RS256")
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def create_refresh_token(data: dict) -> str:
    """Refresh JWT 토큰을 생성한다.

    Args:
        data: 토큰 페이로드 (sub 필수)

    Returns:
        서명된 Refresh JWT 문자열 (만료: REFRESH_TOKEN_EXPIRE_DAYS)
    """
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    to_encode.update({"exp": expire, "type": "refresh"})

    if _use_rs256():
        return jwt.encode(to_encode, _load_rs256_private_key(), algorithm="RS256")
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def decode_token(token: str) -> Optional[dict]:
    """HS256 또는 RS256 모두 지원하는 디코더."""
    # RS256 시도
    pub_key = _load_rs256_public_key()
    if pub_key:
        try:
            return jwt.decode(token, pub_key, algorithms=["RS256"])
        except JWTError:
            pass

    # HS256 폴백
    try:
        return jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    except JWTError:
        return None
