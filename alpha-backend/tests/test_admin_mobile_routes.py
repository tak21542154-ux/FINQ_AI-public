"""alpha-admin-mobile 이 쓰는데 백엔드에 없던 5개 라우트 — /api/admin/{dashboard,licenses,push,revenue,trials}"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from unittest.mock import patch
from datetime import datetime, timezone

from app.db.database import Base, get_db
from app.models.models import User, License, TrialRegistration
from app.models.payment import Payment, SettlebankPayment
from app.api.deps import get_current_admin
from main import app

SQLALCHEMY_TEST_URL = "sqlite://"


@pytest.fixture(scope="module")
def db_engine():
    engine = create_engine(SQLALCHEMY_TEST_URL, connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    yield engine
    Base.metadata.drop_all(bind=engine)


@pytest.fixture
def db_session(db_engine):
    connection = db_engine.connect()
    transaction = connection.begin()
    Session = sessionmaker(bind=connection)
    session = Session()
    yield session
    session.close()
    transaction.rollback()
    connection.close()


def _fake_admin():
    return User(id=999, username="admin", email="admin@test.com", is_admin=True, is_active=True)


@pytest.fixture
def client(db_session):
    def override_db():
        yield db_session

    def override_admin():
        return _fake_admin()

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_admin] = override_admin
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def _make_user(db, *, uid: int, username: str) -> User:
    u = User(
        id=uid, username=username, email=f"{username}@test.com", full_name=f"{username}_full",
        hashed_password="x", is_active=True, is_admin=False,
        created_at=datetime.now(timezone.utc),
    )
    db.add(u)
    db.flush()
    return u


def _make_license(db, *, user_id: int, lic_type: str, status: str = "active") -> License:
    import uuid
    lic = License(
        user_id=user_id, license_key=str(uuid.uuid4()), type=lic_type, status=status,
        created_at=datetime.now(timezone.utc),
    )
    db.add(lic)
    db.flush()
    return lic


# ── /api/admin/dashboard ───────────────────────────────────────────────────

def test_dashboard_empty(client):
    resp = client.get("/api/admin/dashboard")
    assert resp.status_code == 200
    data = resp.json()
    assert data["todaySignups"] == 0
    assert data["trialRequests"] == 0
    assert data["monthlyMrr"] == 0.0
    assert data["activeCustomers"] == 0
    assert len(data["signupTrend"]) == 7
    assert data["recentTrials"] == []


def test_dashboard_counts_active_paid_customers(client, db_session):
    u1 = _make_user(db_session, uid=1, username="paid1")
    u2 = _make_user(db_session, uid=2, username="trialer")
    _make_license(db_session, user_id=u1.id, lic_type="pro", status="active")
    _make_license(db_session, user_id=u2.id, lic_type="trial", status="active")
    db_session.flush()

    resp = client.get("/api/admin/dashboard")
    assert resp.status_code == 200
    assert resp.json()["activeCustomers"] == 1  # trial 은 제외


# ── /api/admin/licenses ─────────────────────────────────────────────────────

def test_licenses_empty(client):
    resp = client.get("/api/admin/licenses")
    assert resp.status_code == 200
    data = resp.json()
    assert data["licenses"] == []
    assert data["total"] == 0


def test_licenses_list_and_filter(client, db_session):
    u = _make_user(db_session, uid=10, username="licensee")
    _make_license(db_session, user_id=u.id, lic_type="vip", status="active")
    db_session.flush()

    resp = client.get("/api/admin/licenses")
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] == 1
    assert data["licenses"][0]["grade"] == "vip"
    assert data["licenses"][0]["customerName"] == u.full_name

    resp2 = client.get("/api/admin/licenses?status=expired")
    assert resp2.json()["total"] == 0


# ── /api/admin/revenue ──────────────────────────────────────────────────────

def test_revenue_empty_is_honest_zero(client):
    resp = client.get("/api/admin/revenue")
    assert resp.status_code == 200
    data = resp.json()
    assert data["mrr"] == 0.0
    assert len(data["monthlyRevenue"]) == 6
    assert data["gradeBreakdown"] == []


def test_revenue_sums_real_payments(client, db_session):
    now = datetime.now(timezone.utc)
    db_session.add(Payment(
        user_id=1, order_id="ORD-1", order_name="핀큐AI Pro 구독", amount=49900,
        status="done", plan_type="pro", paid_at=now, created_at=now,
    ))
    db_session.add(SettlebankPayment(
        order_no="SB-1", amount=500000, grade="gold", status="license_extended",
        created_at=now,
    ))
    db_session.flush()

    resp = client.get("/api/admin/revenue")
    assert resp.status_code == 200
    data = resp.json()
    assert data["mrr"] == 549900.0
    grades = {g["grade"]: g["amount"] for g in data["gradeBreakdown"]}
    assert grades["pro"] == 49900.0
    assert grades["gold"] == 500000.0


# ── POST /api/admin/push ────────────────────────────────────────────────────

def test_push_all_delegates_to_notification_send(client, db_session):
    _make_user(db_session, uid=20, username="pushtarget")
    db_session.flush()

    resp = client.post("/api/admin/push", json={
        "type": "fcm", "title": "t", "message": "m", "target": "all",
    })
    assert resp.status_code == 200
    body = resp.json()
    assert body["total_targets"] == 0  # 디바이스 토큰이 없으니 발송 대상 0 — 거짓 성공 없음
    assert "sent" in body and "failed" in body


# ── GET /api/admin/trials ───────────────────────────────────────────────────

def test_trials_empty(client):
    resp = client.get("/api/admin/trials")
    assert resp.status_code == 200
    assert resp.json() == []


def test_trials_status_from_license(client, db_session):
    u = _make_user(db_session, uid=30, username="trialapplicant")
    _make_license(db_session, user_id=u.id, lic_type="trial", status="active")
    db_session.add(TrialRegistration(
        user_id=u.id, full_name=u.full_name, email=u.email, phone="010-0000-0000",
        broker="키움증권", created_at=datetime.now(timezone.utc),
    ))
    db_session.flush()

    resp = client.get("/api/admin/trials")
    assert resp.status_code == 200
    items = resp.json()
    assert len(items) == 1
    assert items[0]["status"] == "active"
    assert items[0]["memo"] == ""
