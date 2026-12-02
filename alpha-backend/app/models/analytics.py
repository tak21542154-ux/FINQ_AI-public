"""웹/앱 트래픽·유입경로(acquisition) 분석 모델 (2026-07).

기존엔 거래·회원 통계만 있고 방문 트래픽·유입경로(referrer/UTM) 추적이 없었다.
본 모듈은 방문 이벤트(pageview/signup_start/app_open/custom)를 수집하는 단일
테이블을 정의한다. 어드민 대시보드·홈페이지 비콘은 이 계약을 소비한다.

★ 개인정보(컴플라이언스): 원문 IP 는 절대 저장하지 않는다 — sha256(ip+salt) 해시만
  보관한다(app/api/routes/analytics.py 의 hash_ip). 비밀번호·민감정보 미저장.

★ Base.metadata 등록 체인(신규 테이블 생성 경로):
  main.py → app/api/routes/analytics.py(라우터 import) → 본 모듈 import
  → Base.metadata 에 테이블 등록 → lifespan 의 Base.metadata.create_all(bind=engine)
  시점에 실제 생성. (alembic 미사용 — 신규 테이블이라 runtime_migrations 불필요.)
"""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import Column, DateTime, ForeignKey, Index, Integer, String
from sqlalchemy.sql import func

from app.db.database import Base


def _utcnow() -> datetime:
    """UTC now — naive(tzinfo 제거) 로 저장한다.

    컬럼 타입은 DateTime(timezone=True) 로 UTC 의도를 선언하되, 실제 저장값은
    naive UTC 로 통일한다. 이는 기존 집계(app/api/routes/crm_admin.py 의
    `datetime.now(timezone.utc).replace(tzinfo=None)` 비교) 와 동일 규약으로,
    SQLite(문자열 저장)·Postgres 양쪽에서 days 윈도우 필터가 일관되게 동작한다.
    """
    return datetime.now(timezone.utc).replace(tzinfo=None)


class AnalyticsEvent(Base):
    """방문/유입 이벤트 1행.

    event: 'pageview' | 'signup_start' | 'app_open' | 'custom'
    ip_hash: ★원문 IP 저장 금지★ — sha256(ip+salt) 해시만.
    device_type: 'mobile' | 'desktop' | 'tablet' | 'bot' | 'unknown' (UA 파싱).
    referrer_host: referrer URL 의 host 만 파싱 저장(집계·채널 분류용).
    """

    __tablename__ = "analytics_events"
    __table_args__ = (
        Index("ix_analytics_events_created_at", "created_at"),
        Index("ix_analytics_events_session_id", "session_id"),
        Index("ix_analytics_events_event", "event"),
    )

    id = Column(Integer, primary_key=True, index=True)

    event = Column(String(30), nullable=False)                 # pageview|signup_start|app_open|custom
    path = Column(String(300), nullable=False, default="")

    referrer = Column(String(500), nullable=True)
    referrer_host = Column(String(150), nullable=True)

    utm_source = Column(String(150), nullable=True)
    utm_medium = Column(String(150), nullable=True)
    utm_campaign = Column(String(150), nullable=True)
    utm_term = Column(String(150), nullable=True)
    utm_content = Column(String(150), nullable=True)

    session_id = Column(String(64), nullable=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    ip_hash = Column(String(64), nullable=True)                # ★sha256(ip+salt) — 원문 IP 금지★
    user_agent = Column(String(300), nullable=True)
    device_type = Column(String(20), nullable=True)            # mobile|desktop|tablet|bot|unknown

    # tz-aware(UTC) — 규칙 5. server_default 로 DB 시각도 보장.
    created_at = Column(
        DateTime(timezone=True), nullable=False,
        default=_utcnow, server_default=func.now(),
    )
