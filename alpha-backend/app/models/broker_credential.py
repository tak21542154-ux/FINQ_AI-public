from sqlalchemy import Column, Integer, String, Boolean, ForeignKey, DateTime, Text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.encryption import decrypt as decrypt_secret
from app.core.encryption import encrypt as encrypt_secret
from app.db.database import Base

class BrokerCredential(Base):
    """
    증권사 API 인증 정보 모델
    
    지원 증권사:
    - korea_investment: 한국투자증권
    
    필드:
    - broker_code: 증권사 코드
    - account_no: 계좌번호
    - encrypted_app_key: 암호화된 API 앱키
    - encrypted_app_secret: 암호화된 API 시크릿
    - trading_mode: paper=모의투자, real=실전투자
    """
    __tablename__ = "broker_credentials"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    broker_code = Column(String(20), nullable=False)  # 예: "korea_investment"
    account_no = Column(String(30), nullable=True)
    
    # 한국투자증권용 필드
    encrypted_app_key = Column(Text, nullable=True)  # API 앱키
    encrypted_app_secret = Column(Text, nullable=True)  # API 시크릿
    trading_mode = Column(String(10), default="paper")  # "paper" or "real"
    
    # 레거시 필드 (기존 호환성)
    encrypted_login_id = Column(String(500), nullable=True)
    encrypted_password = Column(String(500), nullable=True)
    encrypted_cert_pw = Column(String(500), nullable=True)
    
    auto_login = Column(Boolean, default=False)
    last_login_at = Column(DateTime, nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    user = relationship("User", back_populates="broker_credentials")

    @classmethod
    def _key(cls):
        """Deprecated compatibility hook.

        Credentials used to derive a Fernet key from a predictable fallback.
        All new reads and writes now use the centrally validated AES-256-GCM
        key in ``app.core.encryption``.  Keep this method only so external
        callers fail explicitly instead of silently using an unsafe key.
        """
        raise RuntimeError("BrokerCredential._key is retired; use ENCRYPTION_KEY")

    @classmethod
    def encrypt(cls, value: str) -> str:
        if not value:
            return ""
        return encrypt_secret(value)

    @classmethod
    def decrypt(cls, value: str) -> str:
        if not value:
            return ""
        return decrypt_secret(value)
