# -*- coding: utf-8 -*-
"""실전 전환 기록 — 고객이 **언제** 모의에서 실전으로 넘어갔는가.

★왜 이게 없으면 안 되나★ 준비 상태(`go_live_service`)는 매번 **새로 계산**하는
값이라, 고객이 실제로 넘어갔는지 제품이 알지 못했다. 그 결과
  · 이미 실전으로 간 고객에게도 화면이 계속 "다음 할 일" 을 보여줬고,
  · 언제 넘어갔는지 몰라 CS·환불 문의("나는 실전을 쓴 적 없다")에 댈 근거가 없었다.

★이 테이블은 주문을 내지 않는다★ 실자금 주문 경로(`_LIVE_ORDER_ENABLED` 등)와
무관한 **기록**이다. 여기에 행이 있다고 해서 어떤 주문 권한도 열리지 않는다.

★§178★ 자동으로 추정해서 적지 않는다. 고객이 화면에서 직접 표시했을 때만
행이 생긴다 — 추측한 시각을 사실인 것처럼 남기지 않기 위해서다.

★Base.metadata 등록 체인:
  main.py → app/api/routes/paper_trading.py(라우터 import) → 본 모듈 import
  → Base.metadata 등록 → lifespan 의 Base.metadata.create_all(bind=engine).
"""

from sqlalchemy import (
    Column, DateTime, ForeignKey, Integer, String, UniqueConstraint,
)
from sqlalchemy.sql import func

from app.db.database import Base


class GoLiveTransition(Base):
    """회원 1인 × 자산군 1개당 전환 기록 1행.

    자산군별로 나누는 이유: 국내주식은 실전으로 갔지만 코인은 아직 모의인
    고객이 정상이다. 한 행으로 묶으면 그 사람에게 코인 "다음 할 일" 이
    사라지거나(잘못 숨김) 국내주식 안내가 계속 남는다(잘못 표시).
    """

    __tablename__ = "go_live_transitions"
    __table_args__ = (
        UniqueConstraint("user_id", "market", name="uq_go_live_user_market"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), index=True, nullable=False)
    #: 자산군 — kr_stock | crypto | us_stock | spot | futures
    market = Column(String(20), nullable=False)
    #: 고객이 "실전으로 넘어갔다" 고 표시한 시각(UTC 저장, 화면은 KST 로 보여준다).
    went_live_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    #: 표시 당시 무엇이 갖춰져 있었는가 — 나중에 "그때 라이선스가 있었나" 를
    #: 되짚을 수 있도록 남긴다. 사람이 읽을 짧은 문장 한 줄.
    snapshot = Column(String(300), default="", nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
