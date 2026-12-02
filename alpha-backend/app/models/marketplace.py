"""
전략 마켓플레이스 모델 (C1) — 회원 설정 템플릿 공유.

★ 컴플라이언스(절대규칙): 이 테이블은 회원이 자신의 조건검색식/시스템 트레이딩 설정을
  '템플릿'으로 공개하는 저장소일 뿐이다. 투자자문·추천·리딩이 아니며, 복제해도
  주문/전략 실행이 생성되지 않는다 — condition 은 내 조건식 목록에 복사, strategy 는
  클라이언트 폼 프리필용 payload 반환까지만. 실주문 등록은 오직 기존
  ScheduledStrategy(사용자 사전동의) 경로로만 이뤄진다.

★ 소유권: app/models/models.py 는 S1 트랙 소유 — 분리 모듈로 정의한다
  (app/models/condition_models.py / payment.py 분리 선례와 동일).

★ Base.metadata 등록 체인(신규 테이블 생성 경로):
  main.py → app/api/routes/marketplace.py(라우터 import) → 본 모듈 import
  → Base.metadata 에 테이블 등록 → lifespan 의 Base.metadata.create_all(bind=engine)
  시점에 실제 생성된다. (alembic 미사용 환경 — 신규 테이블이므로
  runtime_migrations.PENDING_COLUMNS 불필요.)

payload 형태:
  - template_type='condition': {"rules":[{indicator,op,value,params}], "universe": "stock|coin|all"}
    (UserCondition 과 동일 shape — 공유 시점 스냅샷)
  - template_type='strategy' : ScheduledStrategy 의 '설정 필드만'
    (런타임 필드 dca_current_tier/status/cycle_count 등과 user_id/instance_id 는 절대 불포함
     — 추출 목록은 app/api/routes/marketplace.py 의 STRATEGY_SETTING_FIELDS 참조)
"""
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.database import Base


class StrategyTemplate(Base):
    """회원이 공유한 설정 템플릿 — 투자자문·추천이 아닌 '설정 공유'.

    is_public: 삭제는 soft(is_public=False) — 행은 보존(복제 이력/감사 추적).
    clone_count: 타인이 복제한 횟수(본인 복제는 제외 — 통계 조작 금지, §178).
    """
    __tablename__ = "strategy_templates"

    id = Column(Integer, primary_key=True, index=True)
    owner_user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)

    title = Column(String(100), nullable=False)
    description = Column(Text, nullable=True)

    template_type = Column(String(20), nullable=False, index=True)  # 'condition' | 'strategy'
    asset_class = Column(String(10), nullable=False, default="all")  # 'stock' | 'coin' | 'futures' | 'all'

    # 공유 시점 스냅샷 — 원본(UserCondition/ScheduledStrategy) 이후 변경과 무관
    payload = Column(JSON, nullable=False)

    is_public = Column(Boolean, nullable=False, default=True, index=True)
    clone_count = Column(Integer, nullable=False, default=0)

    # tz-aware(UTC) — 규칙 5
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    owner = relationship("User", backref="strategy_templates")


class TemplateRating(Base):
    """템플릿 별점(C2) — 사용자당 템플릿 1행(UNIQUE), 재평가는 기존 행 UPDATE(upsert).

    stars: 1~5 정수 — 범위 검증은 API 계층(pydantic, 범위 밖 422).
    ★ §178: avg_rating/rating_count 는 항상 본 테이블 rows 실집계로만 계산한다
      — 캐시 컬럼·수동 보정 등 통계 조작 경로를 만들지 않는다.
    본인 템플릿 평가 금지(400)는 API 계층에서 강제.
    """
    __tablename__ = "template_ratings"
    __table_args__ = (
        UniqueConstraint("template_id", "user_id", name="uq_template_rating_template_user"),
    )

    id = Column(Integer, primary_key=True, index=True)
    template_id = Column(Integer, ForeignKey("strategy_templates.id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)

    stars = Column(Integer, nullable=False)  # 1~5

    # tz-aware(UTC) — 규칙 5
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    template = relationship("StrategyTemplate", backref="ratings")
