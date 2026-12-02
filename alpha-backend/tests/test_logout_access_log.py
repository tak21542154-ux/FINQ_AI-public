"""로그아웃이 «접속 기록»에 줄을 남기는가 (2026-09-30 · 조각 ᵈʳᵛ-ˡᵒᵍᵒᵘᵗᵃᶜˡ).

★왜 이 시험이 필요한가★ `access_logs.VALID_EVENTS` 에 `logout` 이 있고, 폰·PC 두 기기가
이미 「로그아웃」이라는 이름표를 갖고 있었는데(`accessLogView.accessEventLabel`)
**적는 자리가 0건**이었다 — auth.py 의 다섯 자리는 login·login_fail·token_refresh 뿐이고
`sso.py` 의 유일한 로그아웃 라우트는 `record_access` 호출이 0건이다. 그래서 고객의 보안
화면에는 «들어온 자리»만 줄줄이 서고 «내가 끝낸 자리»는 한 줄도 없었다.

검증 항목:
  1. POST /api/auth/logout → `logout` 1줄 (본인 user_id 로)
  2. 그 값이 `VALID_EVENTS` 안에 있다 — 화면이 원문 영문(`unknown`)을 찍지 않는다
  3. 기록이 터져도 200 이다 (best-effort — 로그아웃을 막지 않는다)
  4. 토큰 없이 부르면 401 이고 줄을 **안 남긴다** (남의 로그아웃을 지어내지 않는다)
"""
import pytest

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_current_user
from app.db.database import Base, get_db
from app.models.models import User
from app.core.security import get_password_hash
from app.api.routes.access_logs import VALID_EVENTS
from app.api.routes.auth import router


@pytest.fixture
def db_engine():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    yield engine
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


@pytest.fixture
def SessionLocal(db_engine):
    return sessionmaker(bind=db_engine)


def _make_user(SessionLocal, username="tester", email="user@alpha.com"):
    s = SessionLocal()
    try:
        u = User(
            username=username,
            email=email,
            hashed_password=get_password_hash("pw1234!!"),
            full_name="테스터",
        )
        s.add(u)
        s.commit()
        s.refresh(u)
        return u.id
    finally:
        s.close()


@pytest.fixture
def app(db_engine, SessionLocal):
    app = FastAPI()
    app.include_router(router)

    def _get_db():
        s = SessionLocal()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = _get_db
    yield app
    app.dependency_overrides.clear()


@pytest.fixture
def client(app):
    with TestClient(app) as c:
        yield c


@pytest.fixture
def login_as(app, SessionLocal):
    """`get_current_user` 를 갈아 끼워 «그 사람으로 로그인한 상태»를 만든다."""
    def _apply(uid):
        s = SessionLocal()
        try:
            u = s.query(User).filter(User.id == uid).first()
        finally:
            s.close()
        app.dependency_overrides[get_current_user] = lambda: u
        return u
    return _apply


@pytest.fixture
def access_box(monkeypatch):
    """`record_access_from_request` 를 가로채 (event, user_id) 를 모은다.

    ★진짜 DB 를 안 쓰는 까닭★ 라우트의 `_log_access` 는 **격리 세션**(자체 SessionLocal)
    으로 적는다 — 로그인/로그아웃 트랜잭션에 개입하지 않기 위해서다. 그래서 시험용
    인메모리 DB 에는 그 행이 안 들어온다. 여기서는 «부르는가·무엇으로 부르는가» 를
    못 박는다(행을 실제로 넣는 일은 `test_access_log.py` 가 본다).
    """
    import app.api.routes.access_logs as al
    box = []

    def _fake(request, *, event, user_id=None, username_tried=None):
        box.append({"event": event, "user_id": user_id})
        return len(box)

    monkeypatch.setattr(al, "record_access_from_request", _fake)
    return box


class TestLogoutLeavesAccessLog:
    def test_logout_records_one_line(self, client, SessionLocal, login_as, access_box):
        """1. 로그아웃하면 접속 기록에 `logout` 1줄이 본인 user_id 로 남는다."""
        uid = _make_user(SessionLocal)
        login_as(uid)

        r = client.post("/api/auth/logout")

        assert r.status_code == 200, r.text
        assert r.json() == {"ok": True}
        assert access_box == [{"event": "logout", "user_id": uid}]

    def test_event_is_a_known_label(self):
        """2. 적는 값이 `VALID_EVENTS` 안에 있다.

        ★이 한 줄이 지키는 것★ `record_access` 는 모르는 값을 `unknown` 으로 갈아 적는다.
        그러면 두 기기의 `accessEventLabel('unknown')` 이 원문을 그대로 찍어, 고객이
        보안 화면에서 영문 한 낱말을 보게 된다.
        """
        assert "logout" in VALID_EVENTS

    def test_record_failure_does_not_block_logout(self, client, SessionLocal, login_as, monkeypatch):
        """3. 기록이 터져도 200 이다 — 기록 실패가 로그아웃을 막을 이유가 0건이다."""
        import app.api.routes.access_logs as al

        def _boom(request, **kw):
            raise RuntimeError("기록 저장소가 죽었다")

        monkeypatch.setattr(al, "record_access_from_request", _boom)
        uid = _make_user(SessionLocal)
        login_as(uid)

        r = client.post("/api/auth/logout")

        assert r.status_code == 200, r.text
        assert r.json() == {"ok": True}

    def test_logout_no_token_records_nothing(self, client, access_box):
        """4. 토큰 없이 부르면 막히고 줄을 **안 남긴다**.

        ★§178★ 주인을 모르는 로그아웃을 지어내 적으면, 그 줄은 누구의 보안 화면에도
        설 수 없거나(user_id 없음) 엉뚱한 사람 화면에 선다.

        ★이름에 `no_token` 이 든 까닭★ `tests/conftest.py` 의 autouse `override_auth` 가
        **새로 만드는 모든 FastAPI 앱**에 `get_current_user` 우회를 꽂는다. 이름에
        그 표식(`_REAL_AUTH_NAME_HINTS`)이 있어야 진짜 인증으로 돈다.
        ★401/403 을 둘 다 받는 까닭★ `HTTPBearer(auto_error=True)` 는 헤더가 아예
        없는 회에 403 을 낸다 — 무효 토큰(401)과 갈린다. 여기서 못 박는 것은
        «막혔는가 · 줄이 0건인가» 이지 그 수가 아니다.
        """
        r = client.post("/api/auth/logout")

        assert r.status_code in (401, 403), r.text
        assert access_box == []
