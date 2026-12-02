"""홈페이지 '내 규칙 만들기' 빌더 관심도 수집 모델 (2026-08).

랜딩(finqai.php)의 인터랙티브 규칙 빌더에서 방문자가 고른 조합
(자산 · 진입조건 · 실행 · 리스크)을 1행으로 남긴다. "어떤 규칙 조합에
관심이 몰리는가"를 마케팅·제품 판단에 쓰기 위한 **집계 전용** 테이블이다.

★ 기존 테이블 변경 없음 — 신규 테이블만 추가한다(analytics_events 는 그대로).

★ 개인정보(컴플라이언스): 원문 IP 저장 금지 — sha256(ip+salt) 해시만
  보관한다(app/api/routes/analytics.py 의 hash_ip 재사용). 회원 식별정보 미저장.

★ 값 화이트리스트: 임의 문자열은 저장하지 않는다. 허용값은
  app/api/routes/rule_interest.py 의 ALLOWED_* 가 단일 출처이며,
  빌더 UI 의 data-val 과 1:1 로 맞춘다.

★ Base.metadata 등록 체인(신규 테이블 생성 경로 — analytics 와 동일 관례):
  main.py → app/api/routes/rule_interest.py(라우터 import) → 본 모듈 import
  → Base.metadata 에 테이블 등록 → lifespan 의 Base.metadata.create_all(bind=engine)
  시점에 실제 생성. (alembic 미사용 — 신규 테이블이라 runtime_migrations 불필요.)
"""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import Boolean, Column, DateTime, Float, Index, Integer, String
from sqlalchemy.sql import func

from app.db.database import Base


def _utcnow() -> datetime:
    """UTC now — naive(tzinfo 제거) 로 저장(app/models/analytics.py 와 동일 규약)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


class RuleInterestEvent(Base):
    """규칙 빌더에서 고른 조합 1행.

    asset:     'stock' | 'coin'
    entry:     'rsi' | 'golden' | 'volume' | 'volatility'
    exec_mode: 'split' | 'once'          (JSON 키는 'exec' — 파이썬 내장명 회피)
    risk:      'both' | 'target'
    source:    'builder' 등 유입 지점(화이트리스트)
    ip_hash:   ★원문 IP 저장 금지★ — sha256(ip+salt) 해시만.
    """

    __tablename__ = "rule_interest_events"
    __table_args__ = (
        Index("ix_rule_interest_events_created_at", "created_at"),
        Index("ix_rule_interest_events_combo", "asset", "entry", "exec_mode", "risk"),
    )

    id = Column(Integer, primary_key=True, index=True)

    asset = Column(String(20), nullable=False)
    entry = Column(String(20), nullable=False)
    exec_mode = Column(String(20), nullable=False)
    risk = Column(String(20), nullable=False)

    source = Column(String(30), nullable=True)      # builder|landing|trial|check|unknown

    # 랜딩에서 '실제 시세로 확인' 까지 한 경우, 무엇으로 확인했는지(선택 항목).
    # 어떤 종목·기간에 관심이 있었는지는 상담·마케팅 판단에 직접 쓰인다.
    # 확인하지 않은 기록은 NULL — 값을 지어내지 않는다(§178).
    checked_market = Column(String(20), nullable=True)   # KRW-BTC | 005930 | AAPL | BTCUSDT ...
    checked_days = Column(Integer, nullable=True)        # 90 | 180 | 365
    # 조건 강도 — 지표 기준값을 얼마나 조였는지. 랜딩에서 고르지 않았으면 NULL.
    checked_strict = Column(String(10), nullable=True)   # loose | base | tight
    # 봉 단위 — 같은 규칙도 일봉과 주봉에서 성격이 완전히 다르다. 어느 쪽으로 보고 갔는지는
    # 상담에서 바로 쓰인다("주봉으로 보셨네요"). 고르지 않았으면 NULL.
    checked_bar = Column(String(10), nullable=True)      # day | week | month
    # 분할 매수 간격(초). 랜딩이 "3회 분할" 만 보여 주고 간격은 안 밝히던 것을 열면서 함께 모은다.
    exec_gap = Column(Integer, nullable=True)            # 30 | 300 | 1800 | 3600
    # 목표 수익 %(진입가 대비). 손절은 짝으로 정해지므로 따로 담지 않는다.
    target_pct = Column(Float, nullable=True)            # 2 | 3 | 5 | 10
    # 2026-08-26: 빌더가 그동안 열어 온 설정들 — "어떤 조합에 관심이 몰리는가" 를 보려면
    # 분할 횟수·보유선·자동보유선·차수 물타기·분할매도가 빠질 수 없다. 고르지 않았으면 NULL.
    splits = Column(Integer, nullable=True)          # 분할 매수 횟수 1~20
    hold_pct = Column(Float, nullable=True)          # 보유선 -N%(손절을 대체)
    auto_hold = Column(Boolean, nullable=True)       # 자동보유선을 켰는가(매도를 전담)
    dca_tiers = Column(Integer, nullable=True)       # 차수 물타기 최대 차수
    split_sell = Column(Integer, nullable=True)      # 청산을 몇 조각으로 나누는가

    session_id = Column(String(64), nullable=True)
    ip_hash = Column(String(64), nullable=True)     # ★sha256(ip+salt) — 원문 IP 금지★

    created_at = Column(
        DateTime(timezone=True), nullable=False,
        default=_utcnow, server_default=func.now(),
    )
