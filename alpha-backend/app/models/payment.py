"""
결제 모델 — 토스페이먼츠 구독 결제 내역 저장
"""
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, Text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.db.database import Base


class Payment(Base):
    """결제 내역 테이블"""
    __tablename__ = "payments"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)

    # 토스페이먼츠 필드
    payment_key = Column(String(100), unique=True, nullable=True, index=True)  # Toss paymentKey
    order_id = Column(String(64), unique=True, nullable=False, index=True)    # 우리가 생성하는 주문번호
    order_name = Column(String(100), nullable=False)                          # 주문 이름 (예: "핀큐AI Pro 구독")

    # 금액
    amount = Column(Integer, nullable=False)          # 결제 금액 (원)
    currency = Column(String(10), default="KRW")

    # 상태
    status = Column(String(30), nullable=False, default="pending")
    # pending | done | failed | canceled | partial_canceled | aborted

    # 플랜 정보
    plan_type = Column(String(20), nullable=False)    # starter / pro / vip
    billing_cycle = Column(String(10), default="month")  # month / year

    # 빌링 키 (정기결제용)
    billing_key = Column(String(200), nullable=True)
    customer_key = Column(String(100), nullable=True)  # 고객 고유 키

    # 실패/취소 사유
    failure_code = Column(String(50), nullable=True)
    failure_message = Column(Text, nullable=True)
    cancel_reason = Column(Text, nullable=True)

    # 메타
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())
    paid_at = Column(DateTime(timezone=True), nullable=True)
    canceled_at = Column(DateTime(timezone=True), nullable=True)

    # 관계
    user = relationship("User", backref="payments")


class BillingKey(Base):
    """빌링 키 테이블 — 정기 자동결제용"""
    __tablename__ = "billing_keys"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), unique=True, nullable=False)
    customer_key = Column(String(100), unique=True, nullable=False)
    billing_key = Column(String(200), unique=True, nullable=False)
    card_company = Column(String(50), nullable=True)    # 카드사 (예: "현대카드")
    card_number = Column(String(30), nullable=True)     # 마스킹된 카드번호 (예: "1234****5678")
    is_active = Column(String(5), default="true")

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    user = relationship("User", backref="billing_keys")


class SettlebankPayment(Base):
    """세틀뱅크 가상계좌 입금 이력 테이블

    웹훅 수신 시 중복 처리 방지(idempotency) + 라이센스 연장 이력 추적용
    """
    __tablename__ = "settlebank_payments"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)  # 연결 실패 시 NULL
    order_no = Column(String(50), unique=True, nullable=False, index=True)  # 세틀뱅크 주문번호 (idempotency key)
    merc_id = Column(String(50), nullable=True)       # 상점 아이디
    amount = Column(Integer, nullable=False)           # 입금 금액 (원)
    grade = Column(String(20), nullable=True)          # gold / platinum / diamond
    extend_days = Column(Integer, nullable=True)       # 연장 일수
    bank_code = Column(String(10), nullable=True)      # 입금 은행코드
    bank_name = Column(String(30), nullable=True)      # 입금 은행명
    depositor_name = Column(String(50), nullable=True) # 입금자명
    # 처리 상태: pending / license_extended / user_not_found / duplicate / error
    status = Column(String(30), nullable=False, default="pending")
    error_message = Column(Text, nullable=True)
    raw_payload = Column(Text, nullable=True)          # 원본 웹훅 payload (디버깅용)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    processed_at = Column(DateTime(timezone=True), nullable=True)

    user = relationship("User", backref="settlebank_payments")
