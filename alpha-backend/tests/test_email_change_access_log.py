"""이메일 주소 변경이 «접속 기록»에 줄을 남기는가 (2026-09-30 · 조각 ᵈʳᵛ-ᵉᵐᵃⁱˡᵃᶜˡ).

★왜 이 시험이 필요한가★ `PATCH /api/auth/me/email`(`auth.py` `change_my_email`)은
고객 계정의 **이메일 주소를 갈아 끼우는 유일한 라우트**인데 `_log_access` 호출이
**0건**이었다. 그 자리가 남기던 것은 `logger.info` 한 줄 — 고객이 볼 수 없는 서버
로그다. 그런데 그 주소는 `password_reset.py` `_send_reset_email` 이 **비밀번호 재설정
코드를 보내는 곳**이다. 세션을 쥔 누군가가 조용히 바꿔 두면 이후의 「비밀번호 찾기」가
통째로 그 사람에게 가는데, 고객의 「내 기록 › 접속」에는 로그인·토큰 갱신만 서서
「언제 무엇이 바뀌었나」를 물을 자리가 한 곳도 없었다. 비밀번호 세 자리(조각
ᵈʳᵛ-ᵖʷᵃᶜˡᵒᵍ)·로그아웃(조각 ᵈʳᵛ-ˡᵒᵍᵒᵘᵗᵃᶜˡ)과 **같은 꼴**이다.

검증 항목:
  1. 주소가 실제로 바뀌면 `email_change` 1줄 (본인 user_id 로)
  2. 그 값이 `VALID_EVENTS` 안에 있다 — 화면이 원문 영문(`unknown`)을 찍지 않는다
  3. 기록이 터져도 200 이고 주소는 바뀐다 (best-effort)
  4. 형식 오류(400)·중복(409)은 줄을 **안 남긴다** — 안 바뀐 회다(§178)
  5. 같은 주소를 다시 저장한 회도 줄을 **안 남긴다** — 「내 이메일이 갈렸다」가 아니다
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


def _email_of(SessionLocal, uid):
    s = SessionLocal()
    try:
        u = s.query(User).filter(User.id == uid).first()
        return u.email if u else None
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

    ★진짜 DB 를 안 쓰는 까닭★ 라우트의 `_log_access` 는 **격리 세션**으로 적는다 —
    이메일 변경 트랜잭션에 개입하지 않기 위해서다. 그래서 시험용 인메모리 DB 에는
    그 행이 안 들어온다. 여기서는 «부르는가·무엇으로 부르는가» 를 못 박는다
    (행을 실제로 넣는 일은 `test_access_log.py` 가 본다).
    """
    import app.api.routes.access_logs as al
    box = []

    def _fake(request, *, event, user_id=None, username_tried=None):
        box.append({"event": event, "user_id": user_id})
        return len(box)

    monkeypatch.setattr(al, "record_access_from_request", _fake)
    return box


class TestEmailChangeLeavesAccessLog:
    def test_change_records_one_line(self, client, SessionLocal, login_as, access_box):
        """1. 주소가 바뀌면 `email_change` 1줄이 본인 user_id 로 남는다."""
        uid = _make_user(SessionLocal)
        login_as(uid)

        r = client.patch("/api/auth/me/email", json={"new_email": "new@alpha.com"})

        assert r.status_code == 200, r.text
        assert r.json() == {"ok": True, "email": "new@alpha.com"}
        assert _email_of(SessionLocal, uid) == "new@alpha.com"
        assert access_box == [{"event": "email_change", "user_id": uid}]

    def test_event_is_a_known_label(self):
        """2. 적는 값이 `VALID_EVENTS` 안에 있다.

        ★이 한 줄이 지키는 것★ `record_access` 는 모르는 값을 `unknown` 으로 갈아 적는다.
        그러면 두 기기의 `accessEventLabel('unknown')` 이 원문을 그대로 찍어, 고객이
        보안 화면에서 영문 한 낱말을 보게 된다.
        """
        assert "email_change" in VALID_EVENTS

    def test_record_failure_does_not_block_change(self, client, SessionLocal, login_as, monkeypatch):
        """3. 기록이 터져도 200 이고 주소는 바뀐다 — 기록 실패가 막을 이유가 0건이다."""
        import app.api.routes.access_logs as al

        def _boom(request, **kw):
            raise RuntimeError("기록 저장소가 죽었다")

        monkeypatch.setattr(al, "record_access_from_request", _boom)
        uid = _make_user(SessionLocal)
        login_as(uid)

        r = client.patch("/api/auth/me/email", json={"new_email": "new@alpha.com"})

        assert r.status_code == 200, r.text
        assert _email_of(SessionLocal, uid) == "new@alpha.com"

    def test_bad_format_records_nothing(self, client, SessionLocal, login_as, access_box):
        """4-ⓐ 형식 오류(400)는 한 글자도 안 바꾼 회다 — 줄을 안 남긴다(§178)."""
        uid = _make_user(SessionLocal)
        login_as(uid)

        r = client.patch("/api/auth/me/email", json={"new_email": "not-an-email"})

        assert r.status_code == 400, r.text
        assert _email_of(SessionLocal, uid) == "user@alpha.com"
        assert access_box == []

    def test_duplicate_records_nothing(self, client, SessionLocal, login_as, access_box):
        """4-ⓑ 남이 쓰는 주소(409)도 안 바뀐 회다 — 줄을 안 남긴다."""
        uid = _make_user(SessionLocal)
        _make_user(SessionLocal, username="other", email="taken@alpha.com")
        login_as(uid)

        r = client.patch("/api/auth/me/email", json={"new_email": "taken@alpha.com"})

        assert r.status_code == 409, r.text
        assert _email_of(SessionLocal, uid) == "user@alpha.com"
        assert access_box == []

    def test_same_email_records_nothing(self, client, SessionLocal, login_as, access_box):
        """5. 같은 주소를 다시 저장한 회는 줄을 **안 남긴다**.

        ★§178★ 그 줄이 서면 고객은 「내 이메일이 갈렸다」고 읽는다. 보안 화면에서 그것은
        거짓 경보다 — 대문자·앞뒤 공백만 다른 회(`.strip().lower()` 뒤 같은 값)도 같다.
        """
        uid = _make_user(SessionLocal)
        login_as(uid)

        r = client.patch("/api/auth/me/email", json={"new_email": "  USER@Alpha.com  "})

        assert r.status_code == 200, r.text
        assert r.json() == {"ok": True, "email": "user@alpha.com"}
        assert access_box == []
