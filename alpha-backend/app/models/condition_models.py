"""
조건검색식 모델 (S12) — 핀큐AI 자체 조건검색 엔진의 사용자 조건식 저장.

★ 소유권: app/models/models.py 와 app/db/runtime_migrations.py 는 S1 트랙 소유이므로
  이 테이블은 분리 모듈로 정의한다(app/models/payment.py 분리 선례와 동일).

★ Base.metadata 등록 체인(신규 테이블 생성 경로):
  main.py → app/api/routes/condition_search.py(라우터 import) → 본 모듈 import
  → Base.metadata 에 테이블 등록 → lifespan 의 Base.metadata.create_all(bind=engine)
  시점에 실제 생성된다. (alembic 미사용 환경 — 컬럼 '추가'가 아니라 신규 테이블이므로
  runtime_migrations.PENDING_COLUMNS 는 불필요.)

법적(§ 절대규칙 1): 이 모델은 '조건검색식 저장'만 담당한다. 조건 충족 시 자동 주문하는
경로는 없다 — 실주문은 오직 사용자가 [예]로 등록하는 ScheduledStrategy(사전동의)로만.
"""
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, JSON
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.database import Base


class UserCondition(Base):
    """사용자 조건검색식.

    rules: [{indicator, op, value, params}] — AND 조합(v1). OR 는 조건식을 여러 개 만든다.
    universe: 'stock' | 'coin' | 'all' — 스캔 대상 유니버스.
    source_preset: 프리셋 복제로 만들어진 조건식이면 원본 프리셋 key (프리셋 원본은
                   코드 상수(app/ai/condition_engine.PRESETS)로만 제공 — 수정 불가,
                   복제본만 이 테이블에 저장되어 편집 가능).
    """
    __tablename__ = "user_conditions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)

    name = Column(String(100), nullable=False)
    rules = Column(JSON, nullable=False)                    # [{indicator, op, value, params}]
    universe = Column(String(10), nullable=False, default="all")  # stock | coin | all
    source_preset = Column(String(50), nullable=True)       # 복제 원본 프리셋 key

    # tz-aware(UTC) — 규칙 5
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    user = relationship("User", backref="user_conditions")
