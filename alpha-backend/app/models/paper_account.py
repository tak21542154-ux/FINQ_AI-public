"""내장 모의투자 계좌 영속 모델.

회원이 프로그램 안에서 직접 하는 모의투자(증권사 계정 불필요)의 상태를 담는다.
체결·평가 로직은 `app/engine/paper_account.PaperAccount` 가 갖고, 이 테이블은
그 직렬화 결과(`to_dict()`)를 그대로 보관한다 — 로직이 늘어도 스키마가 안 바뀐다.

★AI 자동 모의투자(`app/ai/autoresearch/paper_trading.py`)와 별개다.★
  그쪽은 시스템이 전략을 검증하려고 돌리는 것이고, 이쪽은 **회원이 직접 주문을
  넣는** 체험용 계좌다. 둘 다 유지된다.

★Base.metadata 등록 체인(신규 테이블 생성 경로):
  main.py → app/api/routes/paper_trading.py(라우터 import) → 본 모듈 import
  → Base.metadata 등록 → lifespan 의 Base.metadata.create_all(bind=engine).
"""

from sqlalchemy import (
    Column, DateTime, ForeignKey, Integer, JSON, String, UniqueConstraint,
)
from sqlalchemy.sql import func

from app.db.database import Base


class PaperAccountState(Base):
    """회원 1인당 **자산군별로** 모의투자 계좌 1개.

    state: `PaperAccount.to_dict()` — {cash, seed_cash, realized_pnl, holdings, trades}

    ★2026-08-23 제약 수정★ 예전에는 user_id 에 UNIQUE 가 걸려 있어 **회원당 계좌가
    전체 1개**였다. 그런데 서비스 코드(`paper_trading_service._row`)는 (user_id, market)
    으로 조회·생성한다. 그래서 국내주식 모의투자를 쓰던 회원이 코인 모의투자를 누르면
    새 행 INSERT 가 UNIQUE 위반으로 터졌다 — 고객 화면에는 500 이 떴다.
    자산군별 계좌가 설계 의도이므로 복합 UNIQUE(user_id, market) 로 바꾼다.
    원화 계좌와 달러 계좌가 한 행에 섞이면 안 되기도 한다.
    """

    __tablename__ = "paper_account_states"
    __table_args__ = (
        UniqueConstraint("user_id", "market", name="uq_paper_account_user_market"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), index=True, nullable=False)
    #: 자산군 — kr_stock | crypto | us_stock | spot | futures
    market = Column(String(20), default="kr_stock", nullable=False)
    state = Column(JSON, default=dict, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
