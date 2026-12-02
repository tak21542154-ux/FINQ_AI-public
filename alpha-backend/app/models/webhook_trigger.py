"""
오픈 트리거 웹훅 모델 (D2) — 외부 시그널(트레이딩뷰 얼럿 등)의 '방아쇠' 등록소.

★ 컴플라이언스(절대규칙): 웹훅 본문에서 주문 파라미터를 절대 받지 않는다.
  종목/수량/가격/방향은 전부 회원이 사전에 명시적으로 등록·동의해 둔
  strategy_config(마켓플레이스 C1 의 STRATEGY_SETTING_FIELDS 화이트리스트와 동일)
  에서만 온다. 발화(fire)는 기존 ScheduledStrategy 등록 경로
  (app/api/routes/scheduled_strategy.register_scheduled_strategy)를 그대로 재사용
  — '사용자가 사전에 동의한 조건의 자동 실행'(합법 시스템트레이딩) 프레임 유지,
  신규 주문 경로 발명 ✗.

★ 시크릿:
  - url_token: secrets.token_urlsafe(32). 생성 응답에서 1회만 전체 노출,
    이후 목록/응답은 앞 6자+*** 마스킹. 로그 출력 ✗.
  - passphrase: 트레이딩뷰가 평문으로 전송하므로 해시 저장이 아니라 단순 보관
    + 상수시간 비교(hmac.compare_digest). 응답·로그 출력 ✗.

★ 소유권: app/models/models.py 는 S1 트랙 소유 — 분리 모듈로 정의한다
  (app/models/marketplace.py / condition_models.py 분리 선례와 동일).

★ Base.metadata 등록 체인(신규 테이블 생성 경로):
  main.py → app/api/routes/webhooks.py(라우터 import) → 본 모듈 import
  → Base.metadata 등록 → lifespan 의 Base.metadata.create_all(bind=engine).
  (alembic 미사용 환경 — 신규 테이블이므로 runtime_migrations.PENDING_COLUMNS 불필요.)
"""
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, JSON, String
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.database import Base


class WebhookTrigger(Base):
    """회원이 사전 등록·동의한 전략 설정을 실행하는 웹훅 트리거.

    strategy_config: 등록 시점 스냅샷(화이트리스트 필드만) — 발화 시 이 설정으로만
    ScheduledStrategy 가 생성된다. 웹훅 본문의 어떤 값도 여기에 개입할 수 없다.
    fire_count / last_fired_at: 성공 발화 통계 + 레이트리밋 기준.
    """
    __tablename__ = "webhook_triggers"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    instance_id = Column(Integer, ForeignKey("trading_instances.id"), nullable=False, index=True)

    name = Column(String(100), nullable=False)
    url_token = Column(String(64), nullable=False, unique=True, index=True)
    passphrase = Column(String(200), nullable=True)  # 평문 보관(트레이딩뷰 평문 전송) — 응답·로그 노출 ✗

    strategy_config = Column(JSON, nullable=False)   # STRATEGY_SETTING_FIELDS 화이트리스트만

    is_active = Column(Boolean, nullable=False, default=True)
    fire_count = Column(Integer, nullable=False, default=0)
    last_fired_at = Column(DateTime(timezone=True), nullable=True)

    # tz-aware(UTC) — 규칙 5
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    owner = relationship("User", backref="webhook_triggers")
