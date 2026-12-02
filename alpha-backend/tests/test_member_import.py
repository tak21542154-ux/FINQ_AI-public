"""레거시 알파 회원 일괄 이관 API 테스트 — POST /api/admin/members/import"""
import json

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base, get_db
from app.models.models import User, License, TrialRegistration, UserSettings
from app.api.deps import get_current_admin, get_current_user
from app.core.security import get_password_hash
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

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_admin] = _fake_admin
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def _import(client, members, dry_run=False):
    return client.post(
        "/api/admin/members/import",
        json={"members": members, "dry_run": dry_run},
    )


# ── 1: 신규 생성 ──────────────────────────────────────────────────────────────

def test_import_creates_new_member(client, db_session):
    resp = _import(client, [{"username": "alpha_migrant_1", "full_name": "이관회원", "source": "알파이관"}])
    assert resp.status_code == 200
    data = resp.json()
    assert data["summary"]["created"] == 1
    assert data["summary"]["skipped"] == 0
    entry = data["created"][0]
    assert entry["username"] == "alpha_migrant_1"
    assert entry["user_id"] is not None
    assert entry["temp_password"] and len(entry["temp_password"]) >= 8

    user = db_session.query(User).filter(User.username == "alpha_migrant_1").first()
    assert user is not None
    assert user.is_active is True
    assert user.email == "alpha_migrant_1@migrated.finq.local"
    assert user.full_name == "이관회원"


# ── 2: 중복 skip (멱등 — 2회 호출 동일결과) ────────────────────────────────────

def test_import_duplicate_skips_idempotent(client, db_session):
    payload = [{"username": "alpha_migrant_2", "full_name": "홍길동"}]

    first = _import(client, payload).json()
    assert first["summary"]["created"] == 1
    created_uid = first["created"][0]["user_id"]
    hashed_before = db_session.query(User).filter(User.username == "alpha_migrant_2").first().hashed_password

    # 2회차 — 절대 덮어쓰지 않고 skip("exists")
    second = _import(client, payload).json()
    assert second["summary"]["created"] == 0
    assert second["summary"]["skipped"] == 1
    assert second["skipped"][0]["username"] == "alpha_migrant_2"
    assert second["skipped"][0]["reason"] == "exists"

    # 새 유저 미생성 + 비번 불변
    users = db_session.query(User).filter(User.username == "alpha_migrant_2").all()
    assert len(users) == 1
    assert users[0].id == created_uid
    assert users[0].hashed_password == hashed_before


# ── 3: dry_run 무변경 ────────────────────────────────────────────────────────

def test_import_dry_run_no_changes(client, db_session):
    resp = _import(client, [{"username": "alpha_dryrun", "full_name": "예상회원"}], dry_run=True)
    assert resp.status_code == 200
    data = resp.json()
    assert data["dry_run"] is True
    assert data["summary"]["created"] == 1
    # dry_run 이면 실제 생성/비번 없음
    assert data["created"][0]["user_id"] is None
    assert data["created"][0]["temp_password"] is None
    # DB 변경 없음
    assert db_session.query(User).filter(User.username == "alpha_dryrun").first() is None


# ── 4: 임시비번 반환 + 로그인 가능 ────────────────────────────────────────────

def test_import_temp_password_allows_login(client, db_session):
    resp = _import(client, [{"username": "alpha_login", "full_name": "로그인회원"}])
    temp = resp.json()["created"][0]["temp_password"]
    assert temp

    login = client.post("/api/auth/login", json={"username": "alpha_login", "password": temp})
    assert login.status_code == 200, login.text
    assert "access_token" in login.json()


# ── 5: phone 저장 (정본 TrialRegistration) ────────────────────────────────────

def test_import_stores_phone(client, db_session):
    _import(client, [{
        "username": "alpha_phone",
        "full_name": "연락처회원",
        "phone": "010-1234-5678",
        "broker": "키움증권",
    }])
    user = db_session.query(User).filter(User.username == "alpha_phone").first()
    reg = db_session.query(TrialRegistration).filter(TrialRegistration.user_id == user.id).first()
    assert reg is not None
    assert reg.phone == "010-1234-5678"
    assert reg.broker == "키움증권"
    # 이관 회원은 trial 알림 대상 아님 — 발송 플래그 선점 확인
    assert reg.d3_notified is True
    assert reg.expired_notified is True


# ── 6: 마스킹 phone 플래그 ────────────────────────────────────────────────────

def test_import_masked_phone_flag(client, db_session):
    _import(client, [{
        "username": "alpha_masked",
        "full_name": "마스킹회원",
        "phone": "566-5-",
    }])
    user = db_session.query(User).filter(User.username == "alpha_masked").first()
    reg = db_session.query(TrialRegistration).filter(TrialRegistration.user_id == user.id).first()
    assert reg.phone == "566-5-"  # 그대로 저장

    us = db_session.query(UserSettings).filter(UserSettings.user_id == user.id).first()
    meta = json.loads(us.data)["migration"]
    assert meta["phone_masked"] is True
    assert meta["phone_verified"] is False
    assert "번호확인필요" in meta["note"]


# ── 7: 비관리자 403 ──────────────────────────────────────────────────────────

def test_import_non_admin_forbidden(db_session):
    """이름에 'forbidden' 포함 → conftest override_auth 가 인증 override 를 건너뛴다.
    get_current_user 만 비관리자로 주입하고 실제 get_current_admin 이 403 을 던지는지 검증."""
    def override_db():
        yield db_session

    non_admin = User(id=500, username="plainuser", email="p@t.com", is_admin=False, is_active=True)
    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_user] = lambda: non_admin
    app.dependency_overrides.pop(get_current_admin, None)  # 실제 의존성 사용
    try:
        with TestClient(app) as c:
            resp = c.post(
                "/api/admin/members/import",
                json={"members": [{"username": "x", "full_name": "X"}]},
            )
        assert resp.status_code == 403
    finally:
        app.dependency_overrides.clear()


# ── 8: 라이센스 부여 (license_until 반영) ─────────────────────────────────────

def test_import_grants_license(client, db_session):
    _import(client, [{
        "username": "alpha_lic",
        "full_name": "라이센스회원",
        "license_until": "2027-12-31",
    }])
    user = db_session.query(User).filter(User.username == "alpha_lic").first()
    lic = db_session.query(License).filter(License.user_id == user.id).first()
    assert lic is not None
    assert lic.status == "active"
    assert lic.end_date is not None
    assert lic.end_date.year == 2027


# ── 9: license_until 미지정 → 장기(무기한) 활성 라이센스 ───────────────────────

def test_import_default_longterm_license(client, db_session):
    _import(client, [{"username": "alpha_longterm", "full_name": "장기회원"}])
    user = db_session.query(User).filter(User.username == "alpha_longterm").first()
    lic = db_session.query(License).filter(License.user_id == user.id).first()
    assert lic is not None
    assert lic.status == "active"
    # 3650일(≈10년) 장기 — 현재보다 여러 해 뒤
    assert lic.end_date.year >= 2035
