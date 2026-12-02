"""고객이 «끈» 푸시 토글이 재시작 뒤에도 남는다 (ˢⁿᵖ-b′³ᵃ¹, 2026-09-19).

여태 `app/api/routes/push.py` 의 `_user_prefs` 는 **프로세스 메모리**뿐이었다.
배포·재시작(Render 는 자주 잰다)이면 그 dict 가 비고, 고객이 끈 알림은
`DEFAULT_PREFS`(전부 켬)로 돌아가 **말없이 다시 오기 시작**했다.

여기서 못박는 것:
  1. PUT 으로 끈 값이 `push_preferences` 표에 적힌다
  2. 프로세스 메모리(`_user_prefs`)를 통째로 비워도(=재시작) 그 값이 그대로 읽힌다
  3. 재시작 뒤 `is_category_enabled()` 도 **끈 것으로** 답한다 — 발송을 가르는 자리다
  4. 저장한 적 없는 고객은 종전대로 전부 켬이다(행이 없으면 기본값)
  5. 표에 못 적으면 「저장됨」 이라고 답하지 않는다(§178)
"""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_current_user
from app.api.routes import push as push_routes
from app.db.database import Base, get_db
from app.models.models import PushPreference, User


@pytest.fixture
def SessionLocal():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False},
                           poolclass=StaticPool)
    Base.metadata.create_all(bind=engine)
    yield sessionmaker(bind=engine)
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


@pytest.fixture
def user(SessionLocal):
    db = SessionLocal()
    u = User(username="pref_u", email="pref@finq.test", hashed_password="x")
    db.add(u)
    db.commit()
    db.refresh(u)
    uid = u.id
    db.close()
    return uid


@pytest.fixture
def client(SessionLocal, user, monkeypatch):
    # 라우트가 자기 세션을 열 때도 이 테스트 DB 를 쓰게 한다(재시작 흉내 뒤 조회용)
    monkeypatch.setattr("app.db.database.SessionLocal", SessionLocal, raising=False)
    push_routes._user_prefs.clear()

    app = FastAPI()
    app.include_router(push_routes.router)

    def _db():
        db = SessionLocal()
        try:
            yield db
        finally:
            db.close()

    def _me():
        db = SessionLocal()
        try:
            return db.query(User).filter(User.id == user).first()
        finally:
            db.close()

    app.dependency_overrides[get_db] = _db
    app.dependency_overrides[get_current_user] = _me
    yield TestClient(app)
    push_routes._user_prefs.clear()


def _restart():
    """재시작 흉내 — 프로세스 메모리 사본만 사라진다(표는 남는다)."""
    push_routes._user_prefs.clear()


def test_off_toggle_is_written_to_table(client, SessionLocal, user):
    r = client.put("/api/push/preferences", json={"categories": {"signal": False}})
    assert r.status_code == 200
    assert r.json()["saved"] is True
    assert r.json()["categories"]["signal"] is False

    db = SessionLocal()
    rows = {p.category: p.enabled for p in
            db.query(PushPreference).filter(PushPreference.user_id == user).all()}
    db.close()
    assert rows["signal"] is False
    # 켠 것도 같이 적힌다 — 「끈 적 없음」 과 「켰다」 를 구분할 필요는 없지만 한 벌로 둔다
    assert rows["execution"] is True


def test_off_toggle_survives_restart(client):
    client.put("/api/push/preferences", json={"categories": {"signal": False, "system": False}})
    _restart()

    got = client.get("/api/push/preferences").json()["categories"]
    assert got["signal"] is False
    assert got["system"] is False
    assert got["execution"] is True


def test_sending_gate_reads_the_table_after_restart(client, user):
    client.put("/api/push/preferences", json={"categories": {"signal": False}})
    _restart()

    # 발송을 실제로 가르는 자리 — 세션을 안 줘도(스케줄러 경로) 표를 읽는다
    assert push_routes.is_category_enabled(user, "signal") is False
    assert push_routes.is_category_enabled(user, "execution") is True


def test_never_saved_user_is_all_on(client, user):
    _restart()
    got = client.get("/api/push/preferences").json()["categories"]
    assert got == dict(push_routes.DEFAULT_PREFS)
    assert push_routes.is_category_enabled(user, "signal") is True


def test_unknown_category_is_ignored(client, SessionLocal, user):
    r = client.put("/api/push/preferences", json={"categories": {"drop_me": False, "target": False}})
    assert r.status_code == 200
    assert "drop_me" not in r.json()["categories"]

    db = SessionLocal()
    cats = {p.category for p in
            db.query(PushPreference).filter(PushPreference.user_id == user).all()}
    db.close()
    assert "drop_me" not in cats


def test_failed_write_is_not_reported_as_saved(client, monkeypatch):
    def _boom(*a, **kw):
        raise RuntimeError("DB down")

    monkeypatch.setattr(push_routes, "save_user_push_prefs", _boom)
    r = client.put("/api/push/preferences", json={"categories": {"signal": False}})
    assert r.status_code == 500
    assert "저장" in r.json()["detail"]


def test_read_failure_falls_back_to_memory(client, monkeypatch, user):
    """표를 못 읽는 회에는 종전(메모리) 동작으로 물러난다 — 알림을 죽이지 않는다."""
    push_routes._user_prefs[user] = dict(push_routes.DEFAULT_PREFS, signal=False)
    monkeypatch.setattr(push_routes, "_load_prefs_from_db", lambda uid, db=None: None)
    assert push_routes.is_category_enabled(user, "signal") is False
    assert push_routes.is_category_enabled(user, "execution") is True
