"""어드민 회원 관리 API 테스트 — /api/admin/members"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from unittest.mock import patch
from datetime import datetime, timezone

from app.db.database import Base, get_db
from app.models.models import User, License
from app.api.deps import get_current_admin
from main import app

# ── 인메모리 DB 세팅 ─────────────────────────────────────────────────────────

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


# ── 헬퍼 ─────────────────────────────────────────────────────────────────────

def _make_user(db, *, uid: int, username: str, email: str, is_active: bool = True) -> User:
    u = User(
        id=uid,
        username=username,
        email=email,
        full_name=f"{username}_full",
        hashed_password="x",
        is_active=is_active,
        is_admin=False,
        created_at=datetime.now(timezone.utc),
    )
    db.add(u)
    db.flush()
    return u


def _make_license(db, *, user_id: int, lic_type: str, status: str = "active") -> License:
    import uuid
    lic = License(
        user_id=user_id,
        license_key=str(uuid.uuid4()),
        type=lic_type,
        status=status,
        created_at=datetime.now(timezone.utc),
    )
    db.add(lic)
    db.flush()
    return lic


# ── 테스트 1: 회원 통계 (회원 없을 때 0) ─────────────────────────────────────

def test_member_stats_empty(client):
    resp = client.get("/api/admin/members/stats")
    assert resp.status_code == 200
    data = resp.json()
    assert data["total_members"] == 0
    assert data["active_members"] == 0
    assert data["trial_members"] == 0
    assert data["subscribed_members"] == 0
    assert data["trial_to_sub_rate"] == 0.0


# ── 테스트 2: 회원 통계 — 트라이얼 + 구독 혼재 ───────────────────────────────

def test_member_stats_with_data(client, db_session):
    u1 = _make_user(db_session, uid=1, username="user1", email="u1@test.com")
    u2 = _make_user(db_session, uid=2, username="user2", email="u2@test.com")
    u3 = _make_user(db_session, uid=3, username="user3", email="u3@test.com", is_active=False)
    _make_license(db_session, user_id=u1.id, lic_type="trial")
    _make_license(db_session, user_id=u2.id, lic_type="pro")
    db_session.flush()

    resp = client.get("/api/admin/members/stats")
    assert resp.status_code == 200
    data = resp.json()
    assert data["total_members"] == 3
    assert data["active_members"] == 2
    assert data["trial_members"] == 1
    assert data["subscribed_members"] == 1
    # trial_total=1 → rate = subscribed/trial*100 = 100.0
    assert data["trial_to_sub_rate"] == 100.0


# ── 테스트 3: 회원 목록 페이지네이션 ────────────────────────────────────────

def test_list_members_pagination(client, db_session):
    for i in range(10, 15):
        _make_user(db_session, uid=i, username=f"pguser{i}", email=f"pg{i}@test.com")
    db_session.flush()

    resp = client.get("/api/admin/members?page=1&page_size=3")
    assert resp.status_code == 200
    data = resp.json()
    assert len(data["items"]) <= 3
    assert data["page"] == 1
    assert data["page_size"] == 3
    assert data["total_pages"] >= 1


# ── 테스트 4: 회원 검색 ────────────────────────────────────────────────────

def test_list_members_search(client, db_session):
    _make_user(db_session, uid=20, username="searchable", email="find_me@test.com")
    db_session.flush()

    resp = client.get("/api/admin/members?q=find_me")
    assert resp.status_code == 200
    data = resp.json()
    emails = [m["email"] for m in data["items"]]
    assert "find_me@test.com" in emails


# ── 테스트 5: 존재하지 않는 회원 상세 404 ──────────────────────────────────

def test_get_member_detail_not_found(client):
    resp = client.get("/api/admin/members/99999")
    assert resp.status_code == 404
    assert "찾을 수 없습니다" in resp.json()["detail"]


# ── 테스트 6: 회원 상태 변경 — active → inactive ─────────────────────────────

def test_update_member_status_inactive(client, db_session):
    u = _make_user(db_session, uid=30, username="deactivate_me", email="dm@test.com")
    db_session.flush()

    resp = client.put(f"/api/admin/members/{u.id}/status", json={"status": "inactive"})
    assert resp.status_code == 200
    assert "inactive" in resp.json()["message"]

    db_session.refresh(u)
    assert u.is_active is False


# ── 테스트 7: 회원 상태 변경 — locked 시 라이센스도 잠금 ──────────────────────

def test_update_member_status_locked_suspends_license(client, db_session):
    u = _make_user(db_session, uid=31, username="lock_me", email="lm@test.com")
    lic = _make_license(db_session, user_id=u.id, lic_type="pro", status="active")
    db_session.flush()

    resp = client.put(f"/api/admin/members/{u.id}/status", json={"status": "locked"})
    assert resp.status_code == 200

    db_session.refresh(lic)
    assert lic.status == "locked"


# ── 테스트 8: 잘못된 status 값 → 400 ────────────────────────────────────────

def test_update_member_status_invalid(client, db_session):
    u = _make_user(db_session, uid=32, username="bad_status_user", email="bs@test.com")
    db_session.flush()

    resp = client.put(f"/api/admin/members/{u.id}/status", json={"status": "suspended_forever"})
    assert resp.status_code == 400


# ── 테스트 9~12: 정지/잠금은 매매 엔진까지 끊는다 (조각 ⓞ-1ᵃ) ─────────────────
#
# Why: 예전에는 `user.is_active = False` 만 껐다. 인스턴스 매매 엔진은 별도
#   asyncio task 로 돌며 `is_active` 도 `TradingInstance.status` 도 읽지 않아서,
#   어드민이 정지한 회원의 실계좌에서 주문이 계속 나갔다(§178).

def _make_instance(db, *, iid: int, user_id: int, status: str = "running"):
    from app.models.models import TradingInstance
    inst = TradingInstance(
        id=iid, user_id=user_id, name=f"inst{iid}", broker_type="kiwoom",
        asset_class="stock", account_no="0001", is_mock=False, status=status,
    )
    db.add(inst)
    return inst


def test_status_inactive_stops_running_instance(client, db_session):
    u = _make_user(db_session, uid=40, username="halt_me", email="hm@test.com")
    inst = _make_instance(db_session, iid=4001, user_id=u.id, status="running")
    db_session.flush()

    with patch("app.services.instance_manager.instance_manager.halt_runtime_sync",
               return_value={"halted": True, "reason": "halted"}) as halt:
        resp = client.put(f"/api/admin/members/{u.id}/status", json={"status": "inactive"})

    assert resp.status_code == 200
    halt.assert_called_once_with(inst.id)
    db_session.refresh(inst)
    assert inst.status == "stopped"
    body = resp.json()
    assert body["trading_halted"] is True
    assert body["trading"]["instances_stopped"] == 1
    assert body["trading"]["runtimes_halted"] == 1
    assert "warning" not in body


def test_status_locked_stops_running_instance(client, db_session):
    u = _make_user(db_session, uid=41, username="lock_halt", email="lh@test.com")
    inst = _make_instance(db_session, iid=4101, user_id=u.id, status="running")
    db_session.flush()

    with patch("app.services.instance_manager.instance_manager.halt_runtime_sync",
               return_value={"halted": True, "reason": "halted"}):
        resp = client.put(f"/api/admin/members/{u.id}/status", json={"status": "locked"})

    assert resp.status_code == 200
    db_session.refresh(inst)
    assert inst.status == "stopped"
    assert resp.json()["trading_halted"] is True


def test_status_inactive_reports_when_engine_not_halted(client, db_session):
    """★못 끊었으면 끊었다고 하지 않는다(§178)★ 운영자가 알아야 실주문을 막는다."""
    u = _make_user(db_session, uid=42, username="halt_fail", email="hf@test.com")
    _make_instance(db_session, iid=4201, user_id=u.id, status="running")
    db_session.flush()

    with patch("app.services.instance_manager.instance_manager.halt_runtime_sync",
               return_value={"halted": False, "reason": "timeout"}):
        resp = client.put(f"/api/admin/members/{u.id}/status", json={"status": "inactive"})

    assert resp.status_code == 200
    body = resp.json()
    assert body["trading_halted"] is False
    assert body["trading"]["runtimes_failed"] == 1
    assert "주문이 계속 나갈 수 있습니다" in body["warning"]


def test_status_inactive_reports_when_coin_bot_survives(client, db_session):
    """★인스턴스 엔진과 코인 봇은 따로 돈다(조각 ⓞ-2)★ 봇이 살아 있으면
    회원을 정지시켜도 실계좌 주문이 계속 나간다 — 「끊었다」고 하면 안 된다."""
    u = _make_user(db_session, uid=44, username="bot_alive", email="ba@test.com")
    _make_instance(db_session, iid=4401, user_id=u.id, status="running")
    db_session.flush()

    with patch("app.services.instance_manager.instance_manager.halt_runtime_sync",
               return_value={"halted": True, "reason": "halted"}),          patch("app.services.instance_manager.instance_manager.halt_sniper_sync",
               return_value={"checked": True, "was_running": True, "stopped": False,
                             "still_running": True, "open_positions": ["BTC/USDT"],
                             "outcome": "still_running", "error": ""}):
        resp = client.put(f"/api/admin/members/{u.id}/status", json={"status": "inactive"})

    assert resp.status_code == 200
    body = resp.json()
    # 인스턴스 엔진은 끊었지만 봇이 살아 있다 — 전체로는 「못 끊음」이다.
    assert body["trading"]["runtimes_halted"] == 1
    assert body["trading"]["snipers_failed"] == 1
    assert body["trading_halted"] is False
    assert "주문이 계속 나갈 수 있습니다" in body["warning"]


def test_status_inactive_stops_coin_bot(client, db_session):
    """만료 잠금과 같은 함수를 쓰므로 어드민 정지도 코인 봇을 함께 멈춘다."""
    u = _make_user(db_session, uid=45, username="bot_halt", email="bh@test.com")
    inst = _make_instance(db_session, iid=4501, user_id=u.id, status="running")
    db_session.flush()

    with patch("app.services.instance_manager.instance_manager.halt_runtime_sync",
               return_value={"halted": True, "reason": "halted"}),          patch("app.services.instance_manager.instance_manager.halt_sniper_sync",
               return_value={"checked": True, "was_running": True, "stopped": True,
                             "still_running": False, "open_positions": [],
                             "outcome": "halted", "error": ""}) as bot_halt:
        resp = client.put(f"/api/admin/members/{u.id}/status", json={"status": "inactive"})

    assert resp.status_code == 200
    assert bot_halt.call_args.args[1] == inst.id
    body = resp.json()
    assert body["trading"]["snipers_halted"] == 1
    assert body["trading_halted"] is True
    assert "warning" not in body


def test_status_active_does_not_touch_trading(client, db_session):
    """활성화(정지 해제)는 매매를 끊지 않는다 — 남의 인스턴스를 멈추면 안 된다."""
    u = _make_user(db_session, uid=43, username="reactivate", email="ra@test.com",
                   is_active=False)
    inst = _make_instance(db_session, iid=4301, user_id=u.id, status="running")
    db_session.flush()

    with patch("app.services.instance_manager.instance_manager.halt_runtime_sync") as halt:
        resp = client.put(f"/api/admin/members/{u.id}/status", json={"status": "active"})

    assert resp.status_code == 200
    halt.assert_not_called()
    db_session.refresh(inst)
    assert inst.status == "running"
    assert "trading_halted" not in resp.json()
