"""주간 보고서 서비스 테스트 (test_weekly_report.py, 2026-07 7차).

대상: app/services/weekly_report.build_weekly_report (I/O 없음, 순수 집계)
검증:
  - 실결제 매출(결제원장 Payment status='done') 이 지난 7일 기준으로 집계·표시된다.
  - 실패/취소 결제·7일 이전 결제는 제외(§178 — 가짜/과대 수치 금지).
  - 데이터 없으면 0건/0원 정직 표시.

실 DB(인메모리 SQLite, StaticPool — test_crm_admin.py 패턴).
"""
import pytest
from datetime import datetime, timezone, timedelta

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base
from app.models.models import User, License
from app.models.payment import Payment
from app.services.weekly_report import build_weekly_report


def _utc(delta_days: float = 0.0) -> datetime:
    return datetime.now(timezone.utc) + timedelta(days=delta_days)


@pytest.fixture
def db():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    s = Session()
    yield s
    s.close()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def _add_user(db, uid, username):
    db.add(User(id=uid, username=username, email=f"{username}@t.com", hashed_password="x", is_active=True))
    db.commit()


def _add_payment(db, uid, amount, status="done", paid_at=None, oid=None):
    db.add(Payment(
        user_id=uid, order_id=oid or f"o-{uid}-{status}-{amount}",
        order_name="플랜", amount=amount, status=status, plan_type="pro",
        paid_at=paid_at,
    ))
    db.commit()


def test_weekly_report_includes_real_payment_revenue(db):
    _add_user(db, 1, "alice")
    _add_user(db, 2, "bob")
    _add_payment(db, 1, 99000, paid_at=_utc(-1), oid="p1")      # 지난 7일 내 결제
    _add_payment(db, 2, 50000, paid_at=_utc(-3), oid="p2")      # 지난 7일 내 결제
    _add_payment(db, 2, 30000, status="failed", paid_at=_utc(-1), oid="p3")  # 실패 → 제외
    _add_payment(db, 1, 77000, paid_at=_utc(-10), oid="p4")     # 7일 이전 → 제외

    text = build_weekly_report(db, days=7)
    # 실결제 2건 / 149,000원 (실패·기간외 제외)
    assert "실결제(결제원장): 2건 / 149,000원" in text


def test_weekly_report_zero_payments_is_honest(db):
    """결제 없으면 0건/0원 정직 표시(§178)."""
    _add_user(db, 1, "alice")
    text = build_weekly_report(db, days=7)
    assert "실결제(결제원장): 0건 / 0원" in text


def test_weekly_report_uses_created_at_when_paid_at_null(db):
    """paid_at 이 없으면 created_at 기준으로 기간 판정(누락 방지)."""
    _add_user(db, 1, "alice")
    # paid_at=None → created_at(방금=now) 이 지난 7일 내이므로 포함돼야 함
    _add_payment(db, 1, 12000, paid_at=None, oid="pn")
    text = build_weekly_report(db, days=7)
    assert "실결제(결제원장): 1건 / 12,000원" in text
