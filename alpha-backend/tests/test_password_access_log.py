"""비밀번호가 바뀐 세 자리가 «접속 기록»에 줄을 남기는가 (2026-09-30 · 조각 ᵈʳᵛ-ᵖʷᵃᶜˡᵒᵍ).

★왜 이 시험이 필요한가★ 「내 기록 › 접속」은 **보안 화면**이고, 그 화면이 고객에게
직접 시키는 일이 「모르는 기기나 「로그인 실패」가 이어진다면 비밀번호를 바꾸세요」다
(`accessLogView.ACCESS_LOG_INTRO_LINES` · 그 자리에 [비밀번호 변경] 손잡이까지 있다).
그런데 **그 일을 한 기록이 한 줄도 안 남았다** — 비밀번호를 실제로 갈아 끼우는 세 자리
(`reset_confirm` · `reset_by_phone_confirm` · `change_password`) 전부 `record_access`
호출이 0건이었다. 그래서 탈취자가 이메일 코드·SMS 로 비밀번호를 **재설정해 버려도**
고객의 접속 기록에는 흔적이 0건이었다.

검증 항목:
  1. reset-confirm(이메일 코드) 성공 → `password_reset` 1줄
  2. reset-by-phone/confirm(SMS) 성공 → `password_reset` 1줄
  3. change(로그인 사용자) 성공 → `password_change` 1줄 — ★재설정과 다른 값★
  4. 실패한 회는 줄을 안 남긴다 (틀린 코드 / 틀린 현재 비밀번호)
  5. 기록이 터져도 비밀번호 변경 자체는 성공한다 (best-effort — 흐름을 막지 않는다)
  6. 세 자리가 적는 값이 전부 `VALID_EVENTS` 안에 있다 (화면이 원문 영문을 찍지 않는다)

★2026-09-30 · 조각 ᵈʳᵛ-ᵖʷʳᵛᵉᑫ★ 이제 «코드를 보내 달라» 는 요청 자리 둘
(`reset_request`·`reset_by_phone_request`)도 `password_reset_request` 를 적는다.
그래서 아래 세 시험의 단정을 **«정확히 이 한 줄»** 에서 **«보려는 사건만 걸러 센다»**
로 고쳤다 — 규칙을 무르게 한 것이 아니다. 「재설정 성공 회에 `password_reset` 이
남는다」·「코드가 틀린 회에는 `password_reset` 이 안 남는다」는 그대로 못 박히고,
코드를 발급받는 준비 단계가 내는 줄만 셈에서 뺀다(그 줄은 전용 시험
`test_password_reset_request_access_log.py` 가 따로 못 박는다).
"""
import pytest

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_current_user
from app.db.database import Base, get_db
from app.models.models import User, TrialRegistration
from app.core.security import get_password_hash, verify_password
from app.api.routes.access_logs import VALID_EVENTS
from app.api.routes.password_reset import router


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
def access_box(monkeypatch):
    """`record_access_from_request` 를 가로채 (event, user_id) 를 모은다.

    ★진짜 DB 를 안 쓰는 까닭★ 라우트의 `_log_access` 는 **격리 세션**(자체 SessionLocal)
    으로 적는다 — 재설정 트랜잭션에 개입하지 않기 위해서다(auth.py 와 같은 규칙).
    그래서 시험용 인메모리 DB 에는 그 행이 안 들어온다. 여기서는 «부르는가·무엇으로
    부르는가» 를 못 박는다(행을 실제로 넣는 일은 access_logs 쪽 시험이 본다).
    """
    import app.api.routes.access_logs as al
    box = []

    def _fake(request, *, event, user_id=None, username_tried=None):
        box.append({"event": event, "user_id": user_id})
        return len(box)

    monkeypatch.setattr(al, "record_access_from_request", _fake)
    return box


def _make_user(SessionLocal, username="tester", email="user@alpha.com",
               password="oldpass", phone=None):
    """유저 + (phone 을 주면) 무료체험 가입기록 생성. uid 반환.

    휴대폰 번호는 `User` 가 아니라 `TrialRegistration` 에 있다 — SMS 재설정이
    대조하는 자리가 거기다(`_registered_phone`).
    """
    s = SessionLocal()
    try:
        u = User(
            username=username,
            email=email,
            hashed_password=get_password_hash(password),
            full_name="테스터",
        )
        s.add(u)
        s.commit()
        s.refresh(u)
        if phone:
            s.add(TrialRegistration(
                user_id=u.id, full_name="테스터", email=u.email,
                phone=phone, broker="키움증권",
            ))
            s.commit()
        return u.id
    finally:
        s.close()


def _reset_rows(box):
    """`password_reset` 줄만 골라 낸다 — 코드 발급 준비 단계가 내는
    `password_reset_request` 를 셈에서 뺀다(조각 ᵈʳᵛ-ᵖʷʳᵛᵉᑫ)."""
    return [r for r in box if r["event"] == "password_reset"]


def _get_user(SessionLocal, uid):
    s = SessionLocal()
    try:
        return s.query(User).filter(User.id == uid).first()
    finally:
        s.close()


# ── ① 이메일 코드 재설정 ───────────────────────────────────────────────────────
class TestEmailResetLeavesAccessLog:
    def _issue(self, client, monkeypatch, email):
        import app.api.routes.password_reset as pr
        captured = {}

        def _fake_send(to_email, name, code):
            captured["code"] = code
            return "mock"

        monkeypatch.setattr(pr, "_send_reset_email", _fake_send)
        r = client.post("/api/auth/password/reset-request", json={"email": email})
        assert r.status_code == 200
        return captured["code"]

    def test_success_records_password_reset(self, client, SessionLocal, monkeypatch, access_box):
        """1. 이메일 코드로 재설정하면 접속 기록에 `password_reset` 1줄이 남는다."""
        uid = _make_user(SessionLocal, email="a@alpha.com")
        code = self._issue(client, monkeypatch, "a@alpha.com")

        r = client.post("/api/auth/password/reset-confirm", json={
            "email": "a@alpha.com", "code": code, "new_password": "freshpw",
        })
        assert r.status_code == 200
        assert verify_password("freshpw", _get_user(SessionLocal, uid).hashed_password)

        assert _reset_rows(access_box) == [{"event": "password_reset", "user_id": uid}]
        # 준비 단계(코드 발급)가 내는 줄은 **같은 계정**의 것이어야 한다.
        assert [r["user_id"] for r in access_box] == [uid, uid]

    def test_wrong_code_records_nothing(self, client, SessionLocal, monkeypatch, access_box):
        """4-a. 코드가 틀린 회는 «비밀번호가 안 바뀌었으니» 줄도 안 남긴다."""
        _make_user(SessionLocal, email="b@alpha.com")
        self._issue(client, monkeypatch, "b@alpha.com")

        r = client.post("/api/auth/password/reset-confirm", json={
            "email": "b@alpha.com", "code": "999999", "new_password": "freshpw",
        })
        assert r.status_code == 400
        # ★비밀번호가 안 바뀌었으니 `password_reset` 은 0줄★ — 남은 한 줄은 코드를
        #  발급받은 준비 단계의 것이고, 그것은 «누군가 되찾으려 했다» 는 참인 사실이다.
        assert _reset_rows(access_box) == []
        assert [r["event"] for r in access_box] == ["password_reset_request"]

    def test_logging_failure_does_not_break_reset(self, client, SessionLocal, monkeypatch):
        """5-a. 기록이 터져도 재설정 자체는 성공한다(best-effort — 흐름을 안 막는다)."""
        uid = _make_user(SessionLocal, email="c@alpha.com")
        code = self._issue(client, monkeypatch, "c@alpha.com")

        import app.api.routes.access_logs as al

        def _boom(request, **kw):
            raise RuntimeError("access log down")

        monkeypatch.setattr(al, "record_access_from_request", _boom)

        r = client.post("/api/auth/password/reset-confirm", json={
            "email": "c@alpha.com", "code": code, "new_password": "freshpw",
        })
        assert r.status_code == 200
        assert verify_password("freshpw", _get_user(SessionLocal, uid).hashed_password)


# ── ② SMS 재설정 ──────────────────────────────────────────────────────────────
class TestPhoneResetLeavesAccessLog:
    def test_success_records_password_reset(self, client, SessionLocal, monkeypatch, access_box):
        """2. SMS 인증번호로 재설정하면 접속 기록에 `password_reset` 1줄이 남는다."""
        import app.api.routes.password_reset as pr
        uid = _make_user(SessionLocal, username="phoner", email="p@alpha.com",
                         phone="010-1234-5678")
        box = {"codes": []}

        def _fake_sms(phone, code):
            box["codes"].append(code)
            return "mock"

        monkeypatch.setattr(pr, "_send_reset_sms", _fake_sms)

        r1 = client.post("/api/auth/password/reset-by-phone/request", json={
            "username": "phoner", "phone": "010-1234-5678",
        })
        assert r1.status_code == 200, r1.text
        assert box["codes"], "인증번호가 발송되지 않았습니다"

        r2 = client.post("/api/auth/password/reset-by-phone/confirm", json={
            "username": "phoner", "phone": "010-1234-5678",
            "code": box["codes"][-1], "new_password": "smspass1",
        })
        assert r2.status_code == 200, r2.text
        assert verify_password("smspass1", _get_user(SessionLocal, uid).hashed_password)

        assert _reset_rows(access_box) == [{"event": "password_reset", "user_id": uid}]
        assert [r["event"] for r in access_box] == [
            "password_reset_request", "password_reset",
        ]


# ── ③ 로그인 상태 변경 ─────────────────────────────────────────────────────────
@pytest.fixture
def auth_client(app, SessionLocal):
    uid = _make_user(SessionLocal, username="changer", email="ch@alpha.com",
                     password="current1")

    def _fake_current_user():
        s = SessionLocal()
        try:
            return s.query(User).filter(User.id == uid).first()
        finally:
            s.close()

    app.dependency_overrides[get_current_user] = _fake_current_user
    with TestClient(app) as c:
        yield c, uid


class TestChangeLeavesAccessLog:
    def test_success_records_password_change(self, auth_client, SessionLocal, access_box):
        """3. 로그인 상태 변경은 `password_change` 로 남는다 — ★재설정과 다른 값★.

        재설정은 «현재 비밀번호를 모르는» 사람도 할 수 있고 변경은 아는 사람만 한다.
        보안 화면에서 그 둘을 한 이름으로 뭉개면 고객이 «내가 한 것인지» 를 못 가른다.
        """
        client, uid = auth_client
        r = client.post("/api/auth/password/change", json={
            "current_password": "current1", "new_password": "newpass2",
        })
        assert r.status_code == 200, r.text
        assert verify_password("newpass2", _get_user(SessionLocal, uid).hashed_password)

        assert access_box == [{"event": "password_change", "user_id": uid}]
        assert access_box[0]["event"] != "password_reset"

    def test_wrong_current_records_nothing(self, auth_client, access_box):
        """4-b. 현재 비밀번호가 틀린 회는 줄을 안 남긴다."""
        client, _uid = auth_client
        r = client.post("/api/auth/password/change", json={
            "current_password": "nope", "new_password": "newpass2",
        })
        assert r.status_code == 400
        assert access_box == []

    def test_logging_failure_does_not_break_change(self, auth_client, SessionLocal, monkeypatch):
        """5-b. 기록이 터져도 변경 자체는 성공한다."""
        client, uid = auth_client
        import app.api.routes.access_logs as al

        def _boom(request, **kw):
            raise RuntimeError("access log down")

        monkeypatch.setattr(al, "record_access_from_request", _boom)

        r = client.post("/api/auth/password/change", json={
            "current_password": "current1", "new_password": "newpass2",
        })
        assert r.status_code == 200, r.text
        assert verify_password("newpass2", _get_user(SessionLocal, uid).hashed_password)


# ── ⑥ 화면이 원문 영문을 찍지 않는다 ───────────────────────────────────────────
def test_events_are_valid():
    """6. 세 자리가 적는 값은 `VALID_EVENTS` 안에 있어야 한다.

    밖이면 `record_access` 가 `'unknown'` 으로 바꿔 저장해 화면에 「unknown」이 선다.
    """
    assert "password_reset" in VALID_EVENTS
    assert "password_change" in VALID_EVENTS
