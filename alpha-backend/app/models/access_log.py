"""고객 접속(로그인) 감사 로그 (AccessLog, 2026-07).

로그인/로그아웃/토큰갱신/비밀번호재설정 등 '접속' 이벤트를 한 행/이벤트로 남기는
감사 추적 테이블. 매매 감사 로그(TradeLog)와 동일한 설계 원칙을 따른다.

설계 원칙(§178 정직 · 개인정보 최소화):
  - ★원문 IP 전체는 절대 저장하지 않는다★ — sha256(ip+salt) 해시(ip_hash) +
    앞 2옥텟만("1.2.x.x") 표시용(ip_prefix) 만 저장한다.
  - 실패 로그인처럼 유저를 특정 못하면 user_id 는 null 이 될 수 있고, 시도된
    아이디는 username_tried 로 남긴다(있으면 user_id 도 채운다).
  - 이 테이블 기록 실패가 로그인 자체를 절대 막지 않도록 라우트가 best-effort 처리.

테이블 생성: main.py lifespan 의 Base.metadata.create_all()(신규 테이블).
"""
from datetime import datetime, timezone

from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, Index
from sqlalchemy.sql import func

from app.db.database import Base


def _utcnow() -> datetime:
    """tz-aware UTC now — created_at 기본값(파이썬 측). server_default 와 병용."""
    return datetime.now(timezone.utc)


class AccessLog(Base):
    """고객 접속 감사 로그 — 1 이벤트 = 1 행."""
    __tablename__ = "access_logs"

    id = Column(Integer, primary_key=True, index=True)
    # 로그인 실패로 유저를 특정 못하면 null 가능. username 으로 조회된 user 가 있으면 채운다.
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    username_tried = Column(String(50), nullable=True)   # 실패 시 시도된 아이디(원문 저장 X 계정만)

    # 이벤트: login / login_fail / logout / token_refresh / password_reset
    event = Column(String(20), nullable=False, index=True)

    # ★원문 IP 저장 금지★ — 해시 + 앞2옥텟 prefix 만.
    ip_hash = Column(String(64), nullable=True)     # sha256(ip+salt) — 중복/보안(레인보우 방지)
    ip_prefix = Column(String(20), nullable=True)   # 앞 2옥텟 표시용 "1.2.x.x"(원문 전체 저장 금지)

    user_agent = Column(String(300), nullable=True)
    device_type = Column(String(20), nullable=True)  # mobile / desktop / tablet / bot / unknown

    # ★어느 앱에서 들어왔나★ pc-app / mobile-app / admin-web / homepage / browser / unknown.
    # device_type 은 «기기»(desktop/mobile) 만 가르므로 ⟪PC 프로그램⟫ 과 ⟪웹 브라우저⟫ 가
    # 둘 다 `desktop` 한 값으로 뭉개진다 — 보안 화면에서 「이게 나였나」를 가르는 단서가
    # 그만큼 없었다. 옛 행은 null 이고 화면은 그때 종전처럼 device_type 만 그린다(§178).
    client_app = Column(String(20), nullable=True)

    created_at = Column(DateTime(timezone=True), default=_utcnow, server_default=func.now(), index=True)

    __table_args__ = (
        Index("ix_access_logs_user_created", "user_id", "created_at"),
        Index("ix_access_logs_event_created", "event", "created_at"),
    )
