"""비밀번호 재설정 라우트 테스트 (2026-07).

검증 항목:
  reset-request
    1. 존재 이메일 → 코드 해시 저장(평문 아님)·15분 만료·attempts=0·동일 응답
    2. 미등록 이메일 → 동일 응답(enumeration 방지), DB 변화 없음
    3. 발송 수단 정직 로깅 (mock — 자격증명 없음)
  reset-confirm
    4. 정상 코드 → 비밀번호 갱신(bcrypt) + reset 필드 초기화
    5. 틀린 코드 → 400 + attempts 증가, 비밀번호 불변
    6. 5회 초과 → 429 잠금
    7. 만료 코드 → 400
    8. 짧은 비밀번호 → 400 (최소 길이)
    9. 미발급 상태 확정 시도 → 400 (enumeration 방지 일반 오류)

실 DB(인메모리 SQLite)로 해시/만료/시도횟수 실동작을 검증한다.
"""
import pytest
from datetime import datetime, timezone, timedelta

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base, get_db
from app.models.models import User
from app.core.security import get_password_hash, verify_password
from app.api.routes.password_reset import router, RESET_CODE_TTL_MINUTES, MAX_RESET_ATTEMPTS


# ── DB fixtures (인메모리 SQLite — test_s1_order_reservation.py 패턴) ────────────
@pytest.fixture
def db_engine():
    # StaticPool: 모든 커넥션이 하나의 인메모리 DB 를 공유 (다중 세션 필수)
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
def client(db_engine, SessionLocal):
    app = FastAPI()
    app.include_router(router)

    def _get_db():
        s = SessionLocal()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = _get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def _make_user(SessionLocal, email="user@alpha.com", password="oldpass"):
    s = SessionLocal()
    try:
        u = User(
            username="tester",
            email=email,
            hashed_password=get_password_hash(password),
            full_name="테스터",
        )
        s.add(u)
        s.commit()
        s.refresh(u)
        return u.id
    finally:
        s.close()


def _get_user(SessionLocal, uid):
    s = SessionLocal()
    try:
        return s.query(User).filter(User.id == uid).first()
    finally:
        s.close()


# ── reset-request ──────────────────────────────────────────────────────────────
class TestResetRequest:
    def test_existing_email_stores_hashed_code(self, client, SessionLocal):
        """존재 이메일 → 코드 해시 저장(평문 아님)·15분 만료·attempts=0."""
        uid = _make_user(SessionLocal, email="a@alpha.com")
        resp = client.post("/api/auth/password/reset-request", json={"email": "a@alpha.com"})
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

        u = _get_user(SessionLocal, uid)
        assert u.reset_code_hash is not None
        # 평문 6자리가 그대로 저장되지 않았는지 (해시여야 함)
        assert not u.reset_code_hash.isdigit()
        assert len(u.reset_code_hash) > 20
        assert u.reset_attempts == 0
        # 만료가 대략 15분 뒤
        exp = u.reset_code_expires
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        delta = exp - datetime.now(timezone.utc)
        assert timedelta(minutes=RESET_CODE_TTL_MINUTES - 1) < delta <= timedelta(minutes=RESET_CODE_TTL_MINUTES)

    def test_unknown_email_same_response(self, client, SessionLocal):
        """미등록 이메일 → 동일 응답(enumeration 방지)."""
        resp = client.post("/api/auth/password/reset-request", json={"email": "nobody@alpha.com"})
        assert resp.status_code == 200
        assert resp.json()["ok"] is True
        # 동일 메시지
        r2 = client.post("/api/auth/password/reset-request", json={"email": "nobody2@alpha.com"})
        assert r2.json()["message"] == resp.json()["message"]

    def test_request_response_identical_for_exist_and_missing(self, client, SessionLocal):
        """존재/미존재 응답 본문이 완전히 동일한지."""
        _make_user(SessionLocal, email="exist@alpha.com")
        r_exist = client.post("/api/auth/password/reset-request", json={"email": "exist@alpha.com"})
        r_missing = client.post("/api/auth/password/reset-request", json={"email": "ghost@alpha.com"})
        assert r_exist.json() == r_missing.json()


# ── reset-confirm ────────────────────────────────────────────────────────────
def _issue_code(SessionLocal, uid, code="123456", minutes=RESET_CODE_TTL_MINUTES, attempts=0):
    """테스트용: 알려진 코드로 reset 상태를 직접 세팅."""
    s = SessionLocal()
    try:
        u = s.query(User).filter(User.id == uid).first()
        u.reset_code_hash = get_password_hash(code)
        u.reset_code_expires = datetime.now(timezone.utc) + timedelta(minutes=minutes)
        u.reset_attempts = attempts
        s.commit()
    finally:
        s.close()


class TestResetConfirm:
    def test_valid_code_updates_password(self, client, SessionLocal):
        """정상 코드 → 비밀번호 갱신 + reset 필드 초기화."""
        uid = _make_user(SessionLocal, email="c@alpha.com", password="oldpass")
        _issue_code(SessionLocal, uid, code="654321")
        resp = client.post("/api/auth/password/reset-confirm", json={
            "email": "c@alpha.com", "code": "654321", "new_password": "brandnew",
        })
        assert resp.status_code == 200
        u = _get_user(SessionLocal, uid)
        assert verify_password("brandnew", u.hashed_password)
        assert not verify_password("oldpass", u.hashed_password)
        assert u.reset_code_hash is None
        assert u.reset_code_expires is None
        assert u.reset_attempts == 0

    def test_wrong_code_increments_attempts(self, client, SessionLocal):
        """틀린 코드 → 400 + attempts 증가, 비밀번호 불변."""
        uid = _make_user(SessionLocal, email="w@alpha.com", password="oldpass")
        _issue_code(SessionLocal, uid, code="111111")
        resp = client.post("/api/auth/password/reset-confirm", json={
            "email": "w@alpha.com", "code": "999999", "new_password": "brandnew",
        })
        assert resp.status_code == 400
        u = _get_user(SessionLocal, uid)
        assert u.reset_attempts == 1
        assert verify_password("oldpass", u.hashed_password)  # 불변
        assert u.reset_code_hash is not None  # 유지

    def test_too_many_attempts_locks(self, client, SessionLocal):
        """5회 초과 → 429 잠금."""
        uid = _make_user(SessionLocal, email="lock@alpha.com")
        _issue_code(SessionLocal, uid, code="222222", attempts=MAX_RESET_ATTEMPTS)
        resp = client.post("/api/auth/password/reset-confirm", json={
            "email": "lock@alpha.com", "code": "222222", "new_password": "brandnew",
        })
        assert resp.status_code == 429

    def test_expired_code_rejected(self, client, SessionLocal):
        """만료 코드 → 400."""
        uid = _make_user(SessionLocal, email="exp@alpha.com")
        _issue_code(SessionLocal, uid, code="333333", minutes=-1)  # 이미 만료
        resp = client.post("/api/auth/password/reset-confirm", json={
            "email": "exp@alpha.com", "code": "333333", "new_password": "brandnew",
        })
        assert resp.status_code == 400
        assert "만료" in resp.json()["detail"]

    def test_short_password_rejected(self, client, SessionLocal):
        """짧은 비밀번호 → 400."""
        uid = _make_user(SessionLocal, email="sp@alpha.com")
        _issue_code(SessionLocal, uid, code="444444")
        resp = client.post("/api/auth/password/reset-confirm", json={
            "email": "sp@alpha.com", "code": "444444", "new_password": "ab",
        })
        assert resp.status_code == 400

    def test_no_pending_reset_generic_error(self, client, SessionLocal):
        """미발급 상태 확정 시도 → 400 (enumeration 방지 일반 오류)."""
        _make_user(SessionLocal, email="np@alpha.com")
        resp = client.post("/api/auth/password/reset-confirm", json={
            "email": "np@alpha.com", "code": "555555", "new_password": "brandnew",
        })
        assert resp.status_code == 400

    def test_unknown_email_confirm_generic_error(self, client, SessionLocal):
        """미등록 이메일 확정 → 400 (사용자 유무 노출 안 함)."""
        resp = client.post("/api/auth/password/reset-confirm", json={
            "email": "ghost@alpha.com", "code": "123456", "new_password": "brandnew",
        })
        assert resp.status_code == 400

    def test_full_flow_request_then_confirm(self, client, SessionLocal, monkeypatch):
        """request → (mock 발송 코드 캡처) → confirm 전체 흐름."""
        uid = _make_user(SessionLocal, email="flow@alpha.com", password="oldpass")

        captured = {}
        import app.api.routes.password_reset as pr

        def _fake_send(to_email, name, code):
            captured["code"] = code
            return "mock"

        monkeypatch.setattr(pr, "_send_reset_email", _fake_send)

        r1 = client.post("/api/auth/password/reset-request", json={"email": "flow@alpha.com"})
        assert r1.status_code == 200
        assert "code" in captured and len(captured["code"]) == 6

        r2 = client.post("/api/auth/password/reset-confirm", json={
            "email": "flow@alpha.com", "code": captured["code"], "new_password": "freshpw",
        })
        assert r2.status_code == 200
        u = _get_user(SessionLocal, uid)
        assert verify_password("freshpw", u.hashed_password)
