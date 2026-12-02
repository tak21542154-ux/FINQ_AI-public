"""휴대폰 SMS 인증번호 재설정(2단계) + 비밀번호 변경 라우트 테스트 (2026-07-11).

검증 항목:
  reset-by-phone/request (① 인증번호 요청)
    1. 아이디+휴대폰 일치 → 코드 해시 저장(평문 아님)·5분 만료·attempts=0·SMS 발송
    2. 미가입 아이디/휴대폰 불일치 → ★동일 응답★(enumeration 방지), SMS 미발송
    3. 휴대폰 하이픈 유무 정규화 매치 (010-1234-5678 == 01012345678)
    4. 재요청 쿨다운 60초 — 연속 요청 시 재발송 없음 (과금 폭탄 방지)
    5. 전용 카운터 잠금 중 → 발송 없음 (응답은 동일)
  reset-by-phone/confirm (② 인증번호 확인 + 새 비밀번호)
    6. 정상 코드 → 비밀번호 갱신 + 로그인 잠금 해제 + 코드 필드 초기화 + token_version+1
    7. 틀린 코드 → 400 동일오류 + verify/전용 카운터 증가, 비밀번호 불변
    8. 미가입 아이디 → 동일한 400 동일오류 (enumeration 방지)
    9. 만료 코드 → 400 동일오류
    10. 코드 검증시도 5회 초과 → 정답도 400 (코드 무효화)
    11. 전용 카운터 5회 누적 → 15분 잠금, ★상태코드 400 유지★ (미가입과 구분 불가)
    12. 무인증 이메일 reset-request 가 폰 쿨다운을 무력화하지 못함 (카운터 분리)
    13. 잠금 쿨다운 경과 → 재요청/재설정 가능
    14. 가입기록 없음 → 코드 미발급 (응답 동일)
    15. CRM notes 연락처 폴백 (데스크톱 가입자)
    16. 짧은 비밀번호 → 400
  reset-by-phone (구버전 단일단계)
    17. 410 Gone + 안내 메시지 (제거 아님 — 구버전 앱 호환)
  change (JWT)
    18. 현재 비밀번호 일치 → 변경 성공
    19. 현재 비밀번호 불일치 → 400, 비밀번호 불변
    20. 새 비밀번호 == 현재 → 400
    21. 짧은 새 비밀번호 → 400

SMS 발송은 monkeypatch 로 가로채 코드를 캡처한다 (실발송 없음).
실 DB(인메모리 SQLite)로 해시/정규화/만료/시도횟수 실동작을 검증한다.
"""
import pytest
from datetime import datetime, timezone, timedelta

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base, get_db
from app.api.deps import get_current_user
from app.models.models import User, TrialRegistration
from app.core.security import get_password_hash, verify_password
from app.api.routes.password_reset import (
    router,
    MAX_RESET_ATTEMPTS,
    PHONE_CODE_TTL_MINUTES,
)


# ── DB fixtures (test_password_reset.py 패턴) ────────────────────────────────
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
def sms_box(monkeypatch):
    """mock SMS 발송을 가로채 인증번호를 캡처한다 (실발송 차단)."""
    import app.api.routes.password_reset as pr
    box = {"codes": [], "phones": []}

    def _fake_send(phone, code):
        box["codes"].append(code)
        box["phones"].append(phone)
        return "mock"

    monkeypatch.setattr(pr, "_send_reset_sms", _fake_send)
    return box


def _make_user(SessionLocal, username="tester", phone="010-1234-5678",
               password="oldpass", with_registration=True):
    """유저 + (옵션) 무료체험 가입기록 생성. uid 반환."""
    s = SessionLocal()
    try:
        u = User(
            username=username,
            email=f"{username}@trial.alpha.local",
            hashed_password=get_password_hash(password),
            full_name="테스터",
        )
        s.add(u)
        s.commit()
        s.refresh(u)
        if with_registration:
            s.add(TrialRegistration(
                user_id=u.id,
                full_name="테스터",
                email=u.email,
                phone=phone,
                broker="키움증권",
            ))
            s.commit()
        return u.id
    finally:
        s.close()


def _get_user(SessionLocal, uid):
    s = SessionLocal()
    try:
        return s.query(User).filter(User.id == uid).first()
    finally:
        s.close()


def _clear_cooldown(SessionLocal, uid):
    """재요청 60초 쿨다운을 지난 것으로 만든다 (발급시각을 과거로 이동)."""
    s = SessionLocal()
    try:
        u = s.query(User).filter(User.id == uid).first()
        if u.phone_verify_expires is not None:
            u.phone_verify_expires = (
                datetime.now(timezone.utc)
                + timedelta(minutes=PHONE_CODE_TTL_MINUTES)
                - timedelta(seconds=61)
            )
            s.commit()
    finally:
        s.close()


def _request(client, username="tester", phone="010-1234-5678"):
    return client.post("/api/auth/password/reset-by-phone/request", json={
        "username": username, "phone": phone,
    })


def _confirm(client, username="tester", phone="010-1234-5678",
             code="000000", new_password="newpass1"):
    return client.post("/api/auth/password/reset-by-phone/confirm", json={
        "username": username, "phone": phone,
        "code": code, "new_password": new_password,
    })


def _request_code(client, sms_box, username="tester", phone="010-1234-5678"):
    """request 를 호출하고 mock 발송에서 캡처된 최신 코드를 반환."""
    resp = _request(client, username=username, phone=phone)
    assert resp.status_code == 200
    assert sms_box["codes"], "인증번호가 발송되지 않았습니다"
    return sms_box["codes"][-1]


# ── ① reset-by-phone/request ─────────────────────────────────────────────────
class TestResetByPhoneRequest:
    def test_match_issues_hashed_code_and_sends_sms(self, client, SessionLocal, sms_box):
        """1. 일치 → 코드 해시 저장(평문 아님)·5분 만료·attempts=0·SMS 1건."""
        uid = _make_user(SessionLocal)
        resp = _request(client)
        assert resp.status_code == 200
        assert resp.json()["ok"] is True
        assert len(sms_box["codes"]) == 1
        code = sms_box["codes"][0]
        assert len(code) == 6 and code.isdigit()

        u = _get_user(SessionLocal, uid)
        assert u.phone_verify_code_hash is not None
        assert code not in u.phone_verify_code_hash  # 평문 저장 금지
        assert u.phone_verify_attempts == 0
        exp = u.phone_verify_expires
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        delta = exp - datetime.now(timezone.utc)
        assert timedelta(minutes=PHONE_CODE_TTL_MINUTES - 1) < delta <= timedelta(minutes=PHONE_CODE_TTL_MINUTES)

    def test_unknown_and_mismatch_same_response_no_sms(self, client, SessionLocal, sms_box):
        """2. 미가입/불일치 → ★일치와 완전히 동일한 응답★, SMS 미발송."""
        _make_user(SessionLocal)
        r_match = _request(client)                              # 일치 (발송됨)
        r_unknown = _request(client, username="ghost")          # 미가입
        r_mismatch = _request(client, phone="010-9999-9999")    # 불일치
        assert r_match.status_code == r_unknown.status_code == r_mismatch.status_code == 200
        assert r_match.json() == r_unknown.json() == r_mismatch.json()
        assert len(sms_box["codes"]) == 1  # 일치한 1건만 발송

    def test_phone_normalization(self, client, SessionLocal, sms_box):
        """3. 하이픈 유무와 무관하게 매치 (01012345678 == 010-1234-5678)."""
        uid = _make_user(SessionLocal, phone="010-1234-5678")
        _request(client, phone="01012345678")
        assert len(sms_box["codes"]) == 1
        assert _get_user(SessionLocal, uid).phone_verify_code_hash is not None

    def test_resend_cooldown_60s(self, client, SessionLocal, sms_box):
        """4. 재요청 쿨다운 — 60초 이내 연속 요청은 재발송하지 않는다(응답은 동일)."""
        uid = _make_user(SessionLocal)
        r1 = _request(client)
        r2 = _request(client)  # 즉시 재요청 → 쿨다운
        assert r1.json() == r2.json()  # 응답으로 쿨다운을 노출하지 않음
        assert len(sms_box["codes"]) == 1  # 재발송 없음

        # 쿨다운(60초) 경과 → 재발송 허용
        _clear_cooldown(SessionLocal, uid)
        _request(client)
        assert len(sms_box["codes"]) == 2

    def test_locked_user_gets_no_sms(self, client, SessionLocal, sms_box):
        """5. 전용 카운터 잠금 중 → 코드 발급/발송 없음 (응답은 동일)."""
        uid = _make_user(SessionLocal)
        s = SessionLocal()
        u = s.query(User).filter(User.id == uid).first()
        u.phone_reset_attempts = MAX_RESET_ATTEMPTS
        u.phone_reset_locked_until = datetime.now(timezone.utc) + timedelta(minutes=10)
        s.commit(); s.close()

        resp = _request(client)
        assert resp.status_code == 200  # 응답은 동일 (잠금 비노출)
        assert len(sms_box["codes"]) == 0


# ── ② reset-by-phone/confirm ─────────────────────────────────────────────────
class TestResetByPhoneConfirm:
    def test_valid_code_resets_password_and_unlocks(self, client, SessionLocal, sms_box):
        """6. 정상 코드 → 비밀번호 갱신 + 로그인 잠금 해제 + 코드 필드 초기화
        + token_version+1 (기존 세션 폐기)."""
        uid = _make_user(SessionLocal)
        # 로그인 실패 잠금 상태를 흉내
        s = SessionLocal()
        u = s.query(User).filter(User.id == uid).first()
        u.login_fail_count = 3
        u.locked_until = datetime.now(timezone.utc) + timedelta(minutes=10)
        tv_before = u.token_version or 0
        s.commit(); s.close()

        code = _request_code(client, sms_box)
        resp = _confirm(client, code=code)
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

        u = _get_user(SessionLocal, uid)
        assert verify_password("newpass1", u.hashed_password)
        assert u.login_fail_count == 0
        assert u.locked_until is None
        # 인증번호 필드 초기화 (코드 재사용 차단)
        assert u.phone_verify_code_hash is None
        assert u.phone_verify_expires is None
        assert u.phone_verify_attempts == 0
        assert u.phone_reset_attempts == 0
        assert (u.token_version or 0) == tv_before + 1
        assert (u.reset_attempts or 0) == 0  # 이메일 카운터는 건드리지 않음(분리)

    def test_code_not_reusable_after_success(self, client, SessionLocal, sms_box):
        """6b. 성공 후 동일 코드 재사용 → 400 (필드 초기화 확인)."""
        _make_user(SessionLocal)
        code = _request_code(client, sms_box)
        assert _confirm(client, code=code).status_code == 200
        assert _confirm(client, code=code, new_password="hijack1").status_code == 400

    def test_wrong_code_generic_error_and_counters(self, client, SessionLocal, sms_box):
        """7. 틀린 코드 → 400 동일오류 + verify/전용 카운터 증가, 비밀번호 불변."""
        uid = _make_user(SessionLocal)
        code = _request_code(client, sms_box)
        wrong = "000000" if code != "000000" else "111111"
        resp = _confirm(client, code=wrong)
        assert resp.status_code == 400
        u = _get_user(SessionLocal, uid)
        assert verify_password("oldpass", u.hashed_password)  # 불변
        assert u.phone_verify_attempts == 1
        assert u.phone_reset_attempts == 1
        assert (u.reset_attempts or 0) == 0  # 이메일 카운터 분리

    def test_unknown_username_same_error(self, client, SessionLocal, sms_box):
        """8. 미가입 아이디 → 오답과 동일한 400 동일오류 (enumeration 방지)."""
        _make_user(SessionLocal)
        code = _request_code(client, sms_box)
        wrong = "000000" if code != "000000" else "111111"
        r_unknown = _confirm(client, username="ghost", code=code)
        r_wrong = _confirm(client, code=wrong)
        assert r_unknown.status_code == r_wrong.status_code == 400
        assert r_unknown.json()["detail"] == r_wrong.json()["detail"]

    def test_expired_code_rejected(self, client, SessionLocal, sms_box):
        """9. 만료 코드 → 400 동일오류 (만료 여부도 구분 비노출)."""
        uid = _make_user(SessionLocal)
        code = _request_code(client, sms_box)
        s = SessionLocal()
        u = s.query(User).filter(User.id == uid).first()
        u.phone_verify_expires = datetime.now(timezone.utc) - timedelta(minutes=1)
        s.commit(); s.close()

        resp = _confirm(client, code=code)  # 정답이지만 만료
        assert resp.status_code == 400
        u = _get_user(SessionLocal, uid)
        assert verify_password("oldpass", u.hashed_password)

    def test_verify_attempts_limit_kills_code(self, client, SessionLocal, sms_box):
        """10. 코드 검증시도 5회 도달 → 정답도 400 (코드 무효 — 재요청 필요)."""
        uid = _make_user(SessionLocal)
        code = _request_code(client, sms_box)
        s = SessionLocal()
        u = s.query(User).filter(User.id == uid).first()
        u.phone_verify_attempts = MAX_RESET_ATTEMPTS
        s.commit(); s.close()

        resp = _confirm(client, code=code)  # 정답이지만 시도초과
        assert resp.status_code == 400
        assert verify_password("oldpass", _get_user(SessionLocal, uid).hashed_password)

    def test_lockout_after_max_attempts_status_400(self, client, SessionLocal, sms_box):
        """11. 전용 카운터 5회 누적 → 15분 잠금. ★상태코드 400 유지★ —
        잠긴 계정과 미가입 아이디를 구분할 수 없다 (enumeration 방지)."""
        uid = _make_user(SessionLocal)
        code = _request_code(client, sms_box)
        wrong = "000000" if code != "000000" else "111111"
        for _ in range(MAX_RESET_ATTEMPTS):
            assert _confirm(client, code=wrong).status_code == 400

        u = _get_user(SessionLocal, uid)
        assert u.phone_reset_attempts >= MAX_RESET_ATTEMPTS
        assert u.phone_reset_locked_until is not None

        r_locked = _confirm(client, code=code)      # 실존이지만 잠김 (정답)
        r_unknown = _confirm(client, username="ghost", code=code)  # 미가입
        assert r_locked.status_code == r_unknown.status_code == 400
        assert r_locked.json()["detail"] == r_unknown.json()["detail"]

    def test_email_reset_request_does_not_clear_phone_lock(self, client, SessionLocal, sms_box):
        """12. ★rate-limit 우회 차단★ — 무인증 이메일 reset-request 가 폰 잠금을
        무력화하지 못한다 (전용 카운터 분리)."""
        uid = _make_user(SessionLocal)
        code = _request_code(client, sms_box)
        wrong = "000000" if code != "000000" else "111111"
        for _ in range(MAX_RESET_ATTEMPTS):
            _confirm(client, code=wrong)
        # 공격자가 이메일 reset-request 로 카운터 리셋 시도
        email = _get_user(SessionLocal, uid).email
        client.post("/api/auth/password/reset-request", json={"email": email})
        # 여전히 잠겨 있어야 함 (정답도 400)
        assert _confirm(client, code=code).status_code == 400
        assert (_get_user(SessionLocal, uid).phone_reset_attempts or 0) >= MAX_RESET_ATTEMPTS

    def test_lock_expiry_allows_new_request_and_reset(self, client, SessionLocal, sms_box):
        """13. 잠금 쿨다운 경과 → 새 인증번호 요청 + 재설정 성공."""
        uid = _make_user(SessionLocal)
        code = _request_code(client, sms_box)
        wrong = "000000" if code != "000000" else "111111"
        for _ in range(MAX_RESET_ATTEMPTS):
            _confirm(client, code=wrong)
        # 전용 잠금을 과거로 되돌리고 재요청 쿨다운도 해제
        s = SessionLocal()
        u = s.query(User).filter(User.id == uid).first()
        u.phone_reset_locked_until = datetime.now(timezone.utc) - timedelta(minutes=1)
        s.commit(); s.close()
        _clear_cooldown(SessionLocal, uid)

        new_code = _request_code(client, sms_box)
        resp = _confirm(client, code=new_code)
        assert resp.status_code == 200
        assert verify_password("newpass1", _get_user(SessionLocal, uid).hashed_password)

    def test_no_registration_no_code(self, client, SessionLocal, sms_box):
        """14. 가입기록 없음 → 코드 미발급(응답 동일), confirm 도 400."""
        uid = _make_user(SessionLocal, with_registration=False)
        resp = _request(client)
        assert resp.status_code == 200  # 응답 동일
        assert len(sms_box["codes"]) == 0
        assert _confirm(client, code="123456").status_code == 400
        assert verify_password("oldpass", _get_user(SessionLocal, uid).hashed_password)

    def test_crm_notes_fallback(self, client, SessionLocal, sms_box):
        """15. 가입기록 없이 CRM notes 연락처만 있는 회원(tak2154 등 데스크톱
        가입자) → notes 파싱 폴백으로 인증번호 발급 + 재설정 성공."""
        from app.models.crm import CustomerLifecycle
        uid = _make_user(SessionLocal, with_registration=False)
        s = SessionLocal()
        s.add(CustomerLifecycle(
            user_id=uid, current_stage="trial",
            notes="이름:테스터 / 연락처:01012345678 / 무료체험(데스크톱)",
        ))
        s.commit(); s.close()

        code = _request_code(client, sms_box, phone="010-1234-5678")
        resp = _confirm(client, code=code)
        assert resp.status_code == 200
        assert verify_password("newpass1", _get_user(SessionLocal, uid).hashed_password)

    def test_short_password_rejected(self, client, SessionLocal, sms_box):
        """16. 짧은 비밀번호 → 400."""
        _make_user(SessionLocal)
        code = _request_code(client, sms_box)
        resp = _confirm(client, code=code, new_password="abc")
        assert resp.status_code == 400


# ── 구버전 단일단계 엔드포인트 (410 Gone) ─────────────────────────────────────
class TestLegacyResetByPhone:
    def test_legacy_endpoint_410_gone(self, client, SessionLocal):
        """17. 구 단일단계 → 410 Gone + 안내 (구버전 앱 호환 — 제거 아님)."""
        uid = _make_user(SessionLocal)
        resp = client.post("/api/auth/password/reset-by-phone", json={
            "username": "tester", "phone": "010-1234-5678", "new_password": "hacked1",
        })
        assert resp.status_code == 410
        assert "인증번호" in resp.json()["detail"]
        # 아이디+휴대폰만으로는 더 이상 재설정되지 않는다
        assert verify_password("oldpass", _get_user(SessionLocal, uid).hashed_password)


# ── change (JWT) ──────────────────────────────────────────────────────────────
@pytest.fixture
def auth_client(app, SessionLocal):
    """get_current_user 를 고정 사용자로 오버라이드한 클라이언트 + uid."""
    uid = _make_user(SessionLocal, username="changer", password="current1")

    def _fake_current_user():
        s = SessionLocal()
        try:
            return s.query(User).filter(User.id == uid).first()
        finally:
            s.close()

    app.dependency_overrides[get_current_user] = _fake_current_user
    with TestClient(app) as c:
        yield c, uid


def _change(client, current="current1", new="newpass2"):
    return client.post("/api/auth/password/change", json={
        "current_password": current, "new_password": new,
    })


class TestPasswordChange:
    def test_correct_current_changes_password(self, auth_client, SessionLocal):
        """18. 현재 비밀번호 일치 → 변경 성공."""
        client, uid = auth_client
        resp = _change(client)
        assert resp.status_code == 200
        assert resp.json()["ok"] is True
        u = _get_user(SessionLocal, uid)
        assert verify_password("newpass2", u.hashed_password)

    def test_wrong_current_rejected(self, auth_client, SessionLocal):
        """19. 현재 비밀번호 불일치 → 400, 비밀번호 불변."""
        client, uid = auth_client
        resp = _change(client, current="wrongpass")
        assert resp.status_code == 400
        u = _get_user(SessionLocal, uid)
        assert verify_password("current1", u.hashed_password)

    def test_same_as_current_rejected(self, auth_client, SessionLocal):
        """20. 새 비밀번호 == 현재 → 400."""
        client, _ = auth_client
        resp = _change(client, new="current1")
        assert resp.status_code == 400
        assert "같습니다" in resp.json()["detail"]

    def test_short_new_password_rejected(self, auth_client, SessionLocal):
        """21. 짧은 새 비밀번호 → 400."""
        client, _ = auth_client
        resp = _change(client, new="ab")
        assert resp.status_code == 400
