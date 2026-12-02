"""매매 감사 추적 로그 (TradeLog, 2026-07)

핀큐AI 시스템 트레이딩의 '모든' 실행 경로를 구조화 로그로 남기는 감사 추적 테이블.
기존 OrderLog(order_engine 성공/재시도/실패 텍스트)와 별개로, 주문 제출·체결·부분체결·
거절·취소·재시도·진입·청산·DCA·절반매도·분할 등 전 매매 이벤트를 한 행/이벤트로 기록한다.

설계 원칙(§178 정직):
  - 실제 매매를 시도/성공한 시점의 실데이터만 기록(가짜 로그 금지).
  - 모의/실계좌 반드시 구분(is_mock).
  - 계좌번호는 마스킹된 값만 저장(앞4·뒤2). 비밀번호/키 미저장.
  - 이 테이블 기록 실패가 실제 매매를 절대 막지 않도록 서비스 계층이 best-effort 처리.

역할 분리: OrderExecution = 주문 단위 멱등 진실원장 / ScheduledStrategy = 전략 단위 상태 /
          TradeLog = 사람이 읽는 감사 추적(전 실행 경로 커버, 조회/컴플라이언스 증빙).
테이블 생성: main.py lifespan 의 Base.metadata.create_all()(신규 테이블).
"""
from datetime import datetime, timezone

from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, Text, ForeignKey, Index
from sqlalchemy.sql import func

from app.db.database import Base


def _utcnow() -> datetime:
    """tz-aware UTC now — created_at 기본값(파이썬 측). server_default 와 병용."""
    return datetime.now(timezone.utc)


#: ★반복매매의 «끝난 사이클» 한 행★ (2026-09-19)
#: 반복매매가 재무장되면 `ScheduledStrategy` 행은 `pending_entry` 로 되돌아가고
#: 실현손익·청산시각이 0/None 으로 지워진다. 집계하는 자리는 전부
#: `status == "exited"` 를 걸러 세므로, 그 순간 **끝난 사이클은 어느 집계에도
#: 남지 않는다** — 반복매매만 돌리는 고객은 하루에 다섯 번을 청산하고도 15:30
#: 장 마감 알림에서 「청산된 예약매매 없음」 을 받았다.
#: 그래서 `_maybe_recurse` 가 지우기 직전의 값을 이 이벤트로 한 행 남기고,
#: 집계는 그 행을 함께 센다.
#: ★한 사이클은 정확히 한 번 세어진다★ 이 행은 **재무장에 성공한 사이클에만**
#: 쓰인다. 재무장하지 않고 끝난 사이클(마지막 사이클·만료·반복매매 아님)은
#: `ScheduledStrategy` 행이 `exited` 로 남아 종전대로 세어진다 — 두 장부가
#: 겹치지 않는다.
CYCLE_EXIT_EVENT = "cycle_exit"


class TradeLog(Base):
    """매매 실행 감사 로그 — 1 이벤트 = 1 행."""
    __tablename__ = "trade_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    instance_id = Column(Integer, nullable=True, index=True)   # TradingInstance.id (nullable — order_engine 경로는 없음)
    strategy_id = Column(Integer, nullable=True)               # ScheduledStrategy.id (nullable)

    # 실행 경로: manual / scheduled / dca / half_sell / split / sniper / recursive / recover / other
    source = Column(String(20), nullable=False, default="other")
    # 이벤트: submit / fill / partial_fill / reject / cancel / retry / fail / entry / exit
    event = Column(String(20), nullable=False, index=True)

    side = Column(String(4), nullable=True)          # BUY / SELL (nullable)
    asset_class = Column(String(20), nullable=True)  # stock / us_stock / crypto / spot / futures ...
    broker = Column(String(20), nullable=True)       # mock / kis / upbit / binance ...
    account_no = Column(String(30), nullable=True)   # ★마스킹 저장(앞4·뒤2만)★ — 원문 저장 금지
    is_mock = Column(Boolean, nullable=False, default=False)  # 모의/실계좌 구분

    symbol = Column(String(30), nullable=False, index=True)
    symbol_name = Column(String(50), nullable=True)
    qty = Column(Float, nullable=True)
    price = Column(Float, nullable=True)
    filled_qty = Column(Float, nullable=True)
    filled_price = Column(Float, nullable=True)
    order_no = Column(String(40), nullable=True)

    status = Column(String(20), nullable=True)   # SUCCESS / FAILED / ambiguous / rejected ...
    message = Column(Text, nullable=True)
    meta_json = Column(Text, nullable=True)      # 추가 컨텍스트 JSON(선택)

    created_at = Column(DateTime(timezone=True), default=_utcnow, server_default=func.now(), index=True)

    __table_args__ = (
        Index("ix_trade_logs_user_created", "user_id", "created_at"),
        Index("ix_trade_logs_instance_created", "instance_id", "created_at"),
    )
