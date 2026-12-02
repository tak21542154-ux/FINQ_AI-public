"""
코인 거래소 API Key 암호화 저장 모델
AES-256 (Fernet) 방식 — BrokerCredential과 동일 패턴
"""
from sqlalchemy import Column, Integer, String, Boolean, ForeignKey, DateTime
from sqlalchemy.sql import func
from app.core.encryption import decrypt as decrypt_secret
from app.core.encryption import encrypt as encrypt_secret
from app.db.database import Base


class ExchangeCredential(Base):
    """코인 거래소 API 키 (암호화 저장)"""

    __tablename__ = "exchange_credentials"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    exchange = Column(String(20), nullable=False)         # "upbit" | "bithumb" | "coinone"
    access_key_enc = Column(String(1000), nullable=False)  # Fernet 암호화
    secret_key_enc = Column(String(1000), nullable=False)  # Fernet 암호화
    is_active = Column(Boolean, default=True)
    last_used_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, onupdate=func.now())

    # ── 암호화/복호화 ──────────────────────────────────────────

    @classmethod
    def _key(cls) -> bytes:
        """Deprecated compatibility hook; credential crypto is centralized."""
        raise RuntimeError("ExchangeCredential._key is retired; use ENCRYPTION_KEY")

    @classmethod
    def encrypt(cls, value: str) -> str:
        if not value:
            return ""
        return encrypt_secret(value)

    @classmethod
    def decrypt(cls, value: str) -> str:
        """Decrypt AES-256-GCM ciphertext; failures are never treated as plaintext."""
        if not value:
            return ""
        return decrypt_secret(value)

    @classmethod
    def try_decrypt(cls, value) -> "str | None":
        """풀리면 평문, **풀리지 않으면 `None`** — 원문을 되돌려 주지 않는다.

        ★왜 있는가★ `decrypt()` 는 일부러 예외로 끝난다(풀리지 않은 바이트를
        평문처럼 거래소에 보내지 않기 위해). 그런데 **고객 화면을 그리는 자리**는
        그 예외를 그대로 터뜨리면 안 된다 — 거래소 연결 목록이 통째로 죽으면
        고객이 그 키를 지우고 다시 넣을 화면에 들어갈 수조차 없다.
        그런 자리는 이것을 써서 `None` 을 받고, **사유를 고객에게 말한다**
        (`app/services/credential_error_text.py`).

        빈 값은 `decrypt()` 와 같이 빈 문자열이다(저장된 것이 없는 것은 결함이 아니다).
        """
        if not value:
            return ""
        try:
            return decrypt_secret(value)
        except Exception:
            # 원문은 부르는 쪽이 logger 로 서버에 남긴다. 여기서는 삼킨 사실만 돌려준다.
            return None
