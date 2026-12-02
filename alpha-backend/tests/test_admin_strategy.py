"""어드민 전략 관리 API 테스트 — /api/admin/strategy"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from datetime import datetime, timezone

from app.db.database import Base, get_db
from app.models.models import User, Strategy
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

def _make_user(db, *, uid: int, username: str = "user", email: str = "u@test.com") -> User:
    u = User(
        id=uid,
        username=username,
        email=email,
        full_name=f"{username}_full",
        hashed_password="x",
        is_active=True,
        is_admin=False,
        created_at=datetime.now(timezone.utc),
    )
    db.add(u)
    db.flush()
    return u


def _make_strategy(db, *, sid: int, user_id: int, name: str = "test", strategy_type: str = "MOMENTUM") -> Strategy:
    s = Strategy(
        id=sid,
        user_id=user_id,
        name=name,
        strategy_type=strategy_type,
        is_active=False,
        settings={},
        performance={"win_rate": 0, "total_return": 0},
        created_at=datetime.now(timezone.utc),
    )
    db.add(s)
    db.flush()
    return s


# ═══════════════════════════════════════════════════════════════════════════════
# POST /api/admin/strategy — 전략 등록
# ═══════════════════════════════════════════════════════════════════════════════

class TestAdminCreateStrategy:
    """전략 등록 (어드민) — 5개 케이스"""

    def test_create_basic(self, client, db_session):
        """정상 등록 — 기본 전략 생성"""
        _make_user(db_session, uid=10, username="u10", email="u10@t.com")
        resp = client.post("/api/admin/strategy", json={
            "name": "모멘텀전략A",
            "strategy_type": "MOMENTUM",
            "user_id": 10,
        })
        assert resp.status_code == 200
        data = resp.json()
        assert data["name"] == "모멘텀전략A"
        assert data["strategy_type"] == "MOMENTUM"
        assert data["is_active"] is False

    def test_create_with_description_and_settings(self, client, db_session):
        """description + settings 포함 등록"""
        _make_user(db_session, uid=11, username="u11", email="u11@t.com")
        resp = client.post("/api/admin/strategy", json={
            "name": "DCA전략",
            "description": "코인 DCA 전략",
            "strategy_type": "COIN_DCA",
            "settings": {"interval": 60, "amount": 50000},
            "user_id": 11,
        })
        assert resp.status_code == 200
        data = resp.json()
        assert data["description"] == "코인 DCA 전략"
        assert data["settings"]["interval"] == 60

    def test_create_global_strategy_no_user_id(self, client, db_session):
        """user_id 없이 등록 → admin.id 사용 (글로벌 전략)"""
        resp = client.post("/api/admin/strategy", json={
            "name": "글로벌전략",
            "strategy_type": "BREAKOUT",
        })
        assert resp.status_code == 200
        data = resp.json()
        assert data["name"] == "글로벌전략"

    def test_create_missing_name_fails(self, client):
        """name 누락 → 422"""
        resp = client.post("/api/admin/strategy", json={
            "strategy_type": "MOMENTUM",
        })
        assert resp.status_code == 422

    def test_create_missing_strategy_type_fails(self, client):
        """strategy_type 누락 → 422"""
        resp = client.post("/api/admin/strategy", json={
            "name": "이름만있는전략",
        })
        assert resp.status_code == 422


# ═══════════════════════════════════════════════════════════════════════════════
# PUT /api/admin/strategy/{id} — 전략 수정
# ═══════════════════════════════════════════════════════════════════════════════

class TestAdminUpdateStrategy:
    """전략 수정 (어드민) — 4개 케이스"""

    def test_update_name(self, client, db_session):
        """이름 변경"""
        _make_user(db_session, uid=20, username="u20", email="u20@t.com")
        _make_strategy(db_session, sid=200, user_id=20, name="원래이름")
        resp = client.put("/api/admin/strategy/200", json={"name": "새이름"})
        assert resp.status_code == 200
        assert resp.json()["name"] == "새이름"

    def test_update_is_active(self, client, db_session):
        """is_active 토글"""
        _make_user(db_session, uid=21, username="u21", email="u21@t.com")
        _make_strategy(db_session, sid=201, user_id=21, name="비활성전략")
        resp = client.put("/api/admin/strategy/201", json={"is_active": True})
        assert resp.status_code == 200
        assert resp.json()["is_active"] is True

    def test_update_settings(self, client, db_session):
        """settings 업데이트"""
        _make_user(db_session, uid=22, username="u22", email="u22@t.com")
        _make_strategy(db_session, sid=202, user_id=22, name="설정전략")
        resp = client.put("/api/admin/strategy/202", json={
            "settings": {"rsi_period": 14, "macd_fast": 12}
        })
        assert resp.status_code == 200
        assert resp.json()["settings"]["rsi_period"] == 14

    def test_update_not_found(self, client):
        """존재하지 않는 전략 → 404"""
        resp = client.put("/api/admin/strategy/99999", json={"name": "없는전략"})
        assert resp.status_code == 404
        assert "찾을 수 없습니다" in resp.json()["detail"]


# ═══════════════════════════════════════════════════════════════════════════════
# DELETE /api/admin/strategy/{id} — 전략 삭제
# ═══════════════════════════════════════════════════════════════════════════════

class TestAdminDeleteStrategy:
    """전략 삭제 (어드민) — 3개 케이스"""

    def test_delete_success(self, client, db_session):
        """정상 삭제"""
        _make_user(db_session, uid=30, username="u30", email="u30@t.com")
        _make_strategy(db_session, sid=300, user_id=30, name="삭제할전략")
        resp = client.delete("/api/admin/strategy/300")
        assert resp.status_code == 200
        body = resp.json()
        assert body["strategy_id"] == 300
        assert "삭제" in body["message"]

    def test_delete_removes_from_db(self, client, db_session):
        """삭제 후 PUT 시도 → 404"""
        _make_user(db_session, uid=31, username="u31", email="u31@t.com")
        _make_strategy(db_session, sid=301, user_id=31, name="삭제확인전략")
        client.delete("/api/admin/strategy/301")
        resp = client.put("/api/admin/strategy/301", json={"name": "삭제후수정"})
        assert resp.status_code == 404

    def test_delete_not_found(self, client):
        """존재하지 않는 전략 삭제 → 404"""
        resp = client.delete("/api/admin/strategy/88888")
        assert resp.status_code == 404


# ═══════════════════════════════════════════════════════════════════════════════
# POST /api/admin/strategy/{id}/params — 파라미터 일괄 설정
# ═══════════════════════════════════════════════════════════════════════════════

class TestAdminSetStrategyParams:
    """파라미터 일괄 설정 — 4개 케이스"""

    def test_set_params_new(self, client, db_session):
        """빈 settings에 신규 파라미터 추가"""
        _make_user(db_session, uid=40, username="u40", email="u40@t.com")
        _make_strategy(db_session, sid=400, user_id=40, name="파라미터전략")
        resp = client.post("/api/admin/strategy/400/params", json={
            "params": {"stop_loss": 5.0, "take_profit": 15.0}
        })
        assert resp.status_code == 200
        body = resp.json()
        assert body["settings"]["stop_loss"] == 5.0
        assert body["settings"]["take_profit"] == 15.0

    def test_set_params_merge(self, client, db_session):
        """기존 settings와 병합 (기존 키 보존)"""
        _make_user(db_session, uid=41, username="u41", email="u41@t.com")
        s = _make_strategy(db_session, sid=401, user_id=41, name="병합전략")
        s.settings = {"existing_key": "keep_me"}
        db_session.flush()

        resp = client.post("/api/admin/strategy/401/params", json={
            "params": {"new_key": 42}
        })
        assert resp.status_code == 200
        settings = resp.json()["settings"]
        assert settings["existing_key"] == "keep_me"
        assert settings["new_key"] == 42

    def test_set_params_overwrite_existing(self, client, db_session):
        """기존 키 덮어쓰기"""
        _make_user(db_session, uid=42, username="u42", email="u42@t.com")
        s = _make_strategy(db_session, sid=402, user_id=42, name="덮어쓰기전략")
        s.settings = {"rsi_period": 7}
        db_session.flush()

        resp = client.post("/api/admin/strategy/402/params", json={
            "params": {"rsi_period": 14}
        })
        assert resp.status_code == 200
        assert resp.json()["settings"]["rsi_period"] == 14

    def test_set_params_not_found(self, client):
        """존재하지 않는 전략 → 404"""
        resp = client.post("/api/admin/strategy/77777/params", json={
            "params": {"key": "val"}
        })
        assert resp.status_code == 404
