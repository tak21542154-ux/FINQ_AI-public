"""
암호화 유틸 — Phase 7 Security
- AES-256-GCM 암호화/복호화 (증권사 API Key 저장용)
- 키 관리: 환경변수 ENCRYPTION_KEY (32바이트 base64)
- bcrypt 비밀번호 해시는 app/core/security.py 의 passlib 사용 (확인)
"""

import os
import base64
import secrets
from typing import Optional

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

# ─── 키 로드 ──────────────────────────────────────────────────────────────────
_RAW_KEY_ENV = "ENCRYPTION_KEY"


def _load_key() -> bytes:
    """
    환경변수 ENCRYPTION_KEY 에서 Base64 인코딩된 32바이트 키를 로드.
    없으면 ValueError 발생 — 프로덕션에서 반드시 설정해야 함.
    """
    raw = os.environ.get(_RAW_KEY_ENV)
    if not raw:
        raise ValueError(
            f"환경변수 {_RAW_KEY_ENV} 가 설정되지 않았습니다. "
            "generate_encryption_key() 로 키를 생성하고 .env에 저장하세요."
        )
    try:
        key = base64.urlsafe_b64decode(raw)
    except Exception as e:
        raise ValueError(f"ENCRYPTION_KEY 디코딩 실패: {e}") from e

    if len(key) != 32:
        raise ValueError(
            f"ENCRYPTION_KEY 는 32바이트(256비트)여야 합니다. 현재: {len(key)}바이트"
        )
    return key


def generate_encryption_key() -> str:
    """
    신규 AES-256 키 생성 (Base64).
    최초 배포 시 한 번 실행 후 .env 에 ENCRYPTION_KEY=<output> 저장.
    """
    key = secrets.token_bytes(32)
    return base64.urlsafe_b64encode(key).decode()


# ─── AES-256-GCM 암호화 ───────────────────────────────────────────────────────
def encrypt(plaintext: str) -> str:
    """
    AES-256-GCM으로 평문 암호화.

    반환 형식: base64(nonce[12] + ciphertext + tag[16])
    """
    key = _load_key()
    aesgcm = AESGCM(key)
    nonce = secrets.token_bytes(12)          # GCM 권장 12바이트 nonce
    ct = aesgcm.encrypt(nonce, plaintext.encode(), None)
    blob = nonce + ct                        # nonce + ciphertext+tag
    return base64.urlsafe_b64encode(blob).decode()


def decrypt(ciphertext_b64: str) -> str:
    """
    AES-256-GCM으로 암호문 복호화.
    tamper 탐지 실패 시 InvalidTag 예외 발생.
    """
    key = _load_key()
    aesgcm = AESGCM(key)
    try:
        blob = base64.urlsafe_b64decode(ciphertext_b64)
    except Exception as e:
        raise ValueError(f"암호문 Base64 디코딩 실패: {e}") from e

    if len(blob) < 12 + 16:
        raise ValueError("암호문이 너무 짧습니다.")

    nonce = blob[:12]
    ct = blob[12:]
    plaintext = aesgcm.decrypt(nonce, ct, None)
    return plaintext.decode()


# ─── API 키 전용 래퍼 (broker 인스턴스 저장/로드) ──────────────────────────────
def encrypt_api_key(api_key: str) -> Optional[str]:
    """증권사 API 키 암호화. None 입력 시 None 반환."""
    if not api_key:
        return None
    return encrypt(api_key)


def decrypt_api_key(ciphertext: Optional[str]) -> Optional[str]:
    """증권사 API 키 복호화. None 입력 시 None 반환."""
    if not ciphertext:
        return None
    return decrypt(ciphertext)
