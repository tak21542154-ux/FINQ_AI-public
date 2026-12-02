"""재설정 «코드 요청»이 접속 기록에 줄을 남기는가 (2026-09-30 · 조각 ᵈʳᵛ-ᵖʷʳᵛᵉᑫ).

★왜 이 시험이 필요한가★ 「내 기록 › 접속」에 서던 「비밀번호 재설정」은
`reset_confirm`·`reset_by_phone_confirm` 이 적는 것이라 **코드를 맞혀 비밀번호가
실제로 바뀐 회**만이다. 즉 탈취자가 코드를 요청해 놓고 **못 맞히면** 고객의 보안
화면에는 **한 줄도 안 남았다**(요청 자리 둘의 `_log_access` 호출이 0건 — 남긴 것은
고객이 볼 수 없는 `logger.info` 뿐). 그런데 「누군가 내 비밀번호를 되찾으려 한다」는
계정 탈취의 **가장 이른 신호**다 — 바뀐 뒤에는 이미 늦다.

검증 항목:
  1. 이메일 코드가 실제로 나간 회 → `password_reset_request` 1줄
  2. SMS 인증번호가 실제로 나간 회 → `password_reset_request` 1줄
  3. ★§178★ 미등록 이메일 → 0줄 (없는 계정의 기록을 지어내지 않는다)
  4. ★§178★ 휴대폰 불일치 → 0줄 (인증번호가 안 나간 회다)
  5. ★§178★ SMS 재요청 쿨다운으로 넘어간 회 → 줄이 **안 늘어난다** (안 보낸 것을
     보냈다고 적지 않는다)
  6. enumeration 방지가 그대로다 — 줄을 남기든 안 남기든 응답 본문이 같다
  7. 기록이 터져도 코드 발급 자체는 성공한다 (best-effort — 흐름을 안 막는다)
  8. 적는 값이 `VALID_EVENTS` 안에 있다 (화면이 「unknown」을 찍지 않는다)
"""
import pytest

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base, get_db
from app.models.models import User, TrialRegistration
from app.core.security import get_password_hash
from app.api.routes.access_logs import VALID_EVENTS
from app.api.routes.password_reset import router

EVENT = "password_reset_request"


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

    라우트의 `_log_access` 는 격리 세션으로 적으므로 인메모리 DB 에 행이 안 들어온다
    (`test_password_access_log.py` 와 같은 까닭). 여기서는 «부르는가·무엇으로
    부르는가» 를 못 박는다.
    """
    import app.api.routes.access_logs as al
    box = []

    def _fake(request, *, event, user_id=None, username_tried=None):
        box.append({"event": event, "user_id": user_id})
        return len(box)

    monkeypatch.setattr(al, "record_access_from_request", _fake)
    return box


@pytest.fixture
def mail_box(monkeypatch):
    import app.api.routes.password_reset as pr
    box = []

    def _fake_send(to_email, name, code):
        box.append(code)
        return "mock"

    monkeypatch.setattr(pr, "_send_reset_email", _fake_send)
    return box


@pytest.fixture
def sms_box(monkeypatch):
    import app.api.routes.password_reset as pr
    box = []

    def _fake_sms(phone, code):
        box.append(code)
        return "mock"

    monkeypatch.setattr(pr, "_send_reset_sms", _fake_sms)
    return box


def _make_user(SessionLocal, username="tester", email="user@alpha.com", phone=None):
    s = SessionLocal()
    try:
        u = User(
            username=username,
            email=email,
            hashed_password=get_password_hash("oldpass"),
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


# ── ① 이메일 코드 요청 ─────────────────────────────────────────────────────────
class TestEmailRequestLeavesAccessLog:
    def test_code_sent_records_request(self, client, SessionLocal, access_box, mail_box):
        """1. 코드가 실제로 나간 회 → `password_reset_request` 1줄."""
        uid = _make_user(SessionLocal, email="a@alpha.com")
        r = client.post("/api/auth/password/reset-request", json={"email": "a@alpha.com"})
        assert r.status_code == 200
        assert mail_box, "코드가 발송되지 않았습니다"
        assert access_box == [{"event": EVENT, "user_id": uid}]

    def test_unknown_email_records_nothing(self, client, SessionLocal, access_box, mail_box):
        """3. ★§178★ 미등록 이메일은 적을 대상이 없다 — 없는 계정의 기록을 짓지 않는다."""
        _make_user(SessionLocal, email="a@alpha.com")
        r = client.post("/api/auth/password/reset-request", json={"email": "nobody@alpha.com"})
        assert r.status_code == 200
        assert mail_box == []
        assert access_box == []

    def test_response_is_identical(self, client, SessionLocal, access_box, mail_box):
        """6. ★enumeration 방지★ 줄을 남긴 회와 안 남긴 회의 응답이 한 글자도 안 다르다.

        줄이 서는 곳은 **그 계정 본인의** 기록이고 요청자는 그것을 볼 수 없다.
        """
        _make_user(SessionLocal, email="a@alpha.com")
        hit = client.post("/api/auth/password/reset-request", json={"email": "a@alpha.com"})
        miss = client.post("/api/auth/password/reset-request", json={"email": "nobody@alpha.com"})
        assert hit.status_code == miss.status_code == 200
        assert hit.json() == miss.json()
        # 그런데도 기록은 갈렸다 — 본인만 보는 자리라 새는 것이 0이다.
        assert [r["event"] for r in access_box] == [EVENT]

    def test_logging_failure_does_not_break_request(
        self, client, SessionLocal, monkeypatch, mail_box,
    ):
        """7. 기록이 터져도 코드 발급은 성공한다(best-effort)."""
        _make_user(SessionLocal, email="a@alpha.com")
        import app.api.routes.access_logs as al

        def _boom(request, **kw):
            raise RuntimeError("access log down")

        monkeypatch.setattr(al, "record_access_from_request", _boom)
        r = client.post("/api/auth/password/reset-request", json={"email": "a@alpha.com"})
        assert r.status_code == 200
        assert mail_box, "기록 실패가 코드 발송을 막았다"


# ── ② SMS 인증번호 요청 ────────────────────────────────────────────────────────
class TestPhoneRequestLeavesAccessLog:
    PHONE = "010-1234-5678"

    def _request(self, client, phone=None):
        return client.post("/api/auth/password/reset-by-phone/request", json={
            "username": "phoner", "phone": phone or self.PHONE,
        })

    def test_code_sent_records_request(self, client, SessionLocal, access_box, sms_box):
        """2. 인증번호가 실제로 나간 회 → `password_reset_request` 1줄."""
        uid = _make_user(
            SessionLocal, username="phoner", email="p@alpha.com", phone=self.PHONE,
        )
        r = self._request(client)
        assert r.status_code == 200, r.text
        assert sms_box, "인증번호가 발송되지 않았습니다"
        assert access_box == [{"event": EVENT, "user_id": uid}]

    def test_phone_mismatch_records_nothing(self, client, SessionLocal, access_box, sms_box):
        """4. ★§178★ 휴대폰이 안 맞는 회는 인증번호가 안 나갔다 — 줄도 안 남긴다."""
        _make_user(SessionLocal, username="phoner", email="p@alpha.com", phone=self.PHONE)
        r = self._request(client, phone="010-9999-0000")
        assert r.status_code == 200, r.text
        assert sms_box == []
        assert access_box == []

    def test_cooldown_does_not_add_a_row(self, client, SessionLocal, access_box, sms_box):
        """5. ★§178★ 쿨다운으로 넘어간 회는 새 코드를 한 건도 안 보냈다 — 줄이 안 늘어난다.

        여기서 줄을 늘리면 고객은 「두 번 요청됐다」 고 읽는다. 보안 화면에서 그것은
        거짓이다 — 실제로 나간 인증번호는 한 건이다.
        """
        _make_user(SessionLocal, username="phoner", email="p@alpha.com", phone=self.PHONE)
        assert self._request(client).status_code == 200
        assert len(sms_box) == 1 and len(access_box) == 1
        # 60초 쿨다운 안에 곧바로 한 번 더 — 응답은 같지만 발송도 기록도 안 늘어난다.
        assert self._request(client).status_code == 200
        assert len(sms_box) == 1, "쿨다운인데 SMS 가 또 나갔다"
        assert len(access_box) == 1, "안 보낸 회인데 접속 기록이 늘었다"


# ── ⑧ 화면이 원문 영문을 찍지 않는다 ───────────────────────────────────────────
def test_event_is_valid():
    """8. 밖이면 `record_access` 가 `'unknown'` 으로 바꿔 저장해 화면에 「unknown」이 선다."""
    assert EVENT in VALID_EVENTS
    # 재설정 «성공» 과 **다른 값**이어야 한다 — 보안 화면에서 그 둘은 다른 사건이다.
    assert EVENT != "password_reset"
    assert "password_reset" in VALID_EVENTS
