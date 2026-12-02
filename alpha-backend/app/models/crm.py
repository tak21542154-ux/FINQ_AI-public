"""
CRM 자동화 - 고객 라이프사이클 & 터치포인트 모델
2026-05-25
"""
from sqlalchemy import Column, Integer, String, Float, DateTime, Text, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.db.database import Base
import enum

# 단계/채널 값은 str-enum 으로 정의하되, DB 컬럼은 String 으로 저장한다.
# 이유: 구 라우트(admin_payment/admin_lifecycle)는 원시 문자열("paid")을,
# 신 엔진(lifecycle_engine)은 enum 멤버(LifecycleStage.PAID)를 사용하는데,
# str-enum 의 멤버 값이 곧 문자열("paid")이라 String 저장 시 양쪽이 그대로 호환된다.
# (SQLAlchemy Enum() 컬럼은 기본적으로 enum NAME 을 저장해 신/구 코드가 깨진다.)


class LifecycleStage(str, enum.Enum):
    """고객 단계"""
    VISITOR = "visitor"          # 방문자
    LEAD = "lead"                # 리드 (체험 신청)
    CONSULT = "consult"          # 상담 완료
    TRIAL = "trial"              # 체험 중
    PAID = "paid"                # 결제 완료
    ACTIVE = "active"            # 활성 사용
    RENEW = "renew"              # 갱신 단계
    LOYAL = "loyal"              # 로열티 고객
    CHURNED = "churned"          # 이탈


class TouchpointChannel(str, enum.Enum):
    """접점 채널"""
    TELEGRAM = "telegram"
    SMS = "sms"
    EMAIL = "email"
    CALL = "call"
    KAKAO = "kakao"
    MANUAL = "manual"
    SYSTEM = "system"


class TouchpointDirection(str, enum.Enum):
    """방향"""
    IN = "in"       # 고객 → 운영
    OUT = "out"     # 운영 → 고객


class CustomerLifecycle(Base):
    """
    고객 라이프사이클 추적
    - 각 사용자의 현재 단계
    - 자동화 액션 스케줄
    - 이탈 위험 점수
    """
    __tablename__ = "customer_lifecycle"

    user_id = Column(Integer, ForeignKey("users.id"), primary_key=True)
    
    # 현재 단계 (LifecycleStage 값 문자열로 저장)
    current_stage = Column(String(20), nullable=False, default=LifecycleStage.VISITOR.value, index=True)
    stage_started_at = Column(DateTime(timezone=True), server_default=func.now())
    
    # 누적 지표
    total_paid = Column(Integer, default=0, comment="누적 결제액 (만원)")
    total_orders = Column(Integer, default=0, comment="총 거래 횟수")
    total_profit = Column(Float, default=0.0, comment="누적 실현손익")
    
    # 활동 추적
    last_login_at = Column(DateTime(timezone=True), nullable=True)
    last_trade_at = Column(DateTime(timezone=True), nullable=True)
    
    # 자동화
    churn_risk_score = Column(Integer, default=0, comment="이탈 위험 0-100")
    next_action = Column(String(60), nullable=True, comment="다음 자동 액션")
    next_action_at = Column(DateTime(timezone=True), nullable=True)
    
    # 메모
    notes = Column(Text, nullable=True)
    
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())
    
    # Relations
    user = relationship("User", backref="lifecycle")
    touchpoints = relationship("CustomerTouchpoint", back_populates="lifecycle", order_by="CustomerTouchpoint.occurred_at.desc()")


class CustomerTouchpoint(Base):
    """
    고객 터치포인트 기록
    - 모든 커뮤니케이션 이력
    - 시스템 자동 발송 + 수동 기록
    """
    __tablename__ = "customer_touchpoints"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    # nullable: 구 라우트(admin_payment/admin_lifecycle)는 lifecycle_id 없이 기록함.
    # 값은 user_id 와 동일하므로 비워둬도 user_id 로 조회 가능.
    lifecycle_id = Column(Integer, ForeignKey("customer_lifecycle.user_id"), nullable=True)
    
    # 채널 & 방향 (TouchpointChannel / TouchpointDirection 값 문자열로 저장)
    channel = Column(String(20), nullable=False)
    direction = Column(String(10), nullable=False)

    # 내용
    content = Column(Text, nullable=False)
    # 'metadata' 는 SQLAlchemy declarative 예약어라 사용 불가 → meta_json 으로 명명
    meta_json = Column(Text, nullable=True, comment="JSON: message_id, status 등")
    
    # 추적
    occurred_at = Column(DateTime(timezone=True), server_default=func.now())
    created_by = Column(String(40), default="system", comment="system or admin_username")
    
    # Relations
    lifecycle = relationship("CustomerLifecycle", back_populates="touchpoints")


class AutomationAction(Base):
    """
    자동화 액션 템플릿
    - 각 단계별 자동 발송 시나리오
    """
    __tablename__ = "automation_actions"

    id = Column(Integer, primary_key=True, index=True)
    action_key = Column(String(60), unique=True, nullable=False, comment="welcome_sms, trial_d3 등")
    
    # 트리거 조건 (LifecycleStage 값 문자열)
    trigger_stage = Column(String(20), nullable=False)
    trigger_offset_hours = Column(Integer, default=0, comment="단계 진입 후 N시간 후 발송")

    # 채널 & 템플릿 (TouchpointChannel 값 문자열)
    channel = Column(String(20), nullable=False)
    template = Column(Text, nullable=False, comment="Jinja2 템플릿")
    
    # 활성화
    is_active = Column(Integer, default=1)
    
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())
