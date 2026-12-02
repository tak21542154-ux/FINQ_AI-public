"""비밀번호 재설정 — ★재설정도 로그인과 같은 눈으로 고객을 찾는다★
(조각 ᵈʳᵛ-ᵖʷʳˢᵗᵉᵐᵃⁱˡ · 2026-10-01)

왜 이 파일이 있나
    앞 조각(`eff8c4297`)이 **로그인**을 고쳐 이메일로도 들어올 수 있게 했다.
    그런데 **비밀번호 재설정**은 두 곳에서 종전 눈 그대로였다 ::

    ㈎ `reset-request`·`reset-confirm` — `User.email == email` **글자까지 똑같이**
       대조했다. 로그인은 이미 대소문자를 무시하므로 ★로그인은 되는 주소로
       재설정은 안 되는★ 비대칭이었다. 게다가 이 라우트는 enumeration 방지로
       **못 찾은 회에도 「보냈습니다」** 를 돌려준다 — 고객은 안 오는 메일을
       하염없이 기다렸다. 실패를 알 방법이 0개다.

    ㈏ `reset-by-phone/request`·`/confirm` — `User.username` 한 칸만 봤다.
       홈페이지로 무료체험을 신청한 고객은 **아이디를 고른 적이 없다**
       (`trial.py:_generate_username` 이 `홍길동12345` 처럼 짓는다). 그런데
       이 SMS 재설정이 그 고객이 돌아올 **유일한 문**인데, 본인도 모르는
       아이디를 요구했다.

이 시험이 못 박는 것
    ⑴ 이메일 재설정이 **대소문자를 가리지 않는다** (요청·확정 둘 다).
    ⑵ ★이미 되던 요청이 한 줄도 안 바뀐다★ — 적힌 그대로의 조회가 **먼저**다.
    ⑶ SMS 재설정의 `username` 칸이 **이메일도 받는다** (요청·확정 둘 다).
    ⑷ ★잃는 것이 0건이다★ — 휴대폰 일치·인증번호·시도제한·잠금 **전부 그대로**.
    ⑸ enumeration 이 안 늘어난다 — 없는 이메일·불일치는 **종전과 같은 응답**.
"""
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.api.routes.password_reset as pr
from app.api.routes.password_reset import (
    MAX_RESET_ATTEMPTS,
    PHONE_CODE_TTL_MINUTES,
    PHONE_LOCK_MINUTES,
    router,
)
from app.core.security import get_password_hash, verify_password
from app.db.database import Base, get_db
from app.models.models import TrialRegistration, User
from app.services.auth_service import resolve_user_by_email


# ── fixtures (test_password_phone_change.py 패턴) ─────────────────────────────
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


@pytest.fixture
def mail_box(monkeypatch):
    """이메일 발송을 가로채 코드를 잡아 둔다 (실제 발송 0통)."""
    box = {"codes": [], "to": []}

    def _fake(to_email, name, code):
        box["to"].append(to_email)
        box["codes"].append(code)
        return "mock"

    monkeypatch.setattr(pr, "_send_reset_email", _fake)
    return box


@pytest.fixture
def sms_box(monkeypatch):
    box = {"codes": [], "phones": []}

    def _fake(phone, code):
        box["phones"].append(phone)
        box["codes"].append(code)
        return "mock"

    monkeypatch.setattr(pr, "_send_reset_sms", _fake)
    return box


def _mk(SessionLocal, *, username="홍길동12345", email="Hong@Example.com",
        phone="010-1234-5678", password="oldpass", with_registration=True):
    s = SessionLocal()
    try:
        u = User(
            username=username,
            email=email,
            hashed_password=get_password_hash(password),
            full_name="홍길동",
        )
        s.add(u)
        s.commit()
        s.refresh(u)
        if with_registration:
            s.add(TrialRegistration(
                user_id=u.id, full_name="홍길동", email=email,
                phone=phone, broker="키움증권",
            ))
            s.commit()
        return u.id
    finally:
        s.close()


def _get(SessionLocal, uid):
    s = SessionLocal()
    try:
        return s.query(User).filter(User.id == uid).first()
    finally:
        s.close()


def _set(SessionLocal, uid, **kw):
    s = SessionLocal()
    try:
        u = s.query(User).filter(User.id == uid).first()
        for k, v in kw.items():
            setattr(u, k, v)
        s.commit()
    finally:
        s.close()


# ── ⑴ 이메일 재설정이 대소문자를 가리지 않는다 ────────────────────────────────
class TestEmailCaseInsensitive:
    def test_lowercase_typed_for_mixedcase_account_now_sends(
        self, client, SessionLocal, mail_box
    ):
        """★이것이 고객이 겪던 실패다★ 저장된 주소는 `Hong@Example.com` 인데
        고객이 소문자로 친다 — 종전에는 코드가 **0통**이면서 「보냈습니다」였다."""
        uid = _mk(SessionLocal, email="Hong@Example.com")
        r = client.post("/api/auth/password/reset-request",
                        json={"email": "hong@example.com"})
        assert r.status_code == 200
        assert mail_box["codes"], "대소문자만 다른데 코드가 안 나갔다"
        # 코드는 **저장된 주소**로 간다 — 고객이 친 글자가 아니라 DB 의 주소다.
        assert mail_box["to"][-1] == "Hong@Example.com"
        assert _get(SessionLocal, uid).reset_code_hash is not None

    def test_uppercase_typed_for_lowercase_account_now_sends(
        self, client, SessionLocal, mail_box
    ):
        _mk(SessionLocal, email="park@example.com")
        r = client.post("/api/auth/password/reset-request",
                        json={"email": "PARK@EXAMPLE.COM"})
        assert r.status_code == 200
        assert mail_box["codes"]

    def test_confirm_accepts_other_case_end_to_end(
        self, client, SessionLocal, mail_box
    ):
        """①요청과 ②확정이 **같은 눈**이어야 한다 — 코드를 받고도 못 바꾸면 헛일이다."""
        uid = _mk(SessionLocal, email="Hong@Example.com", password="oldpass")
        client.post("/api/auth/password/reset-request",
                    json={"email": "hong@example.com"})
        code = mail_box["codes"][-1]
        r = client.post("/api/auth/password/reset-confirm", json={
            "email": "hong@example.com", "code": code, "new_password": "newpass1",
        })
        assert r.status_code == 200, r.text
        assert verify_password("newpass1", _get(SessionLocal, uid).hashed_password)

    def test_surrounding_spaces_still_stripped(self, client, SessionLocal, mail_box):
        _mk(SessionLocal, email="kim@example.com")
        r = client.post("/api/auth/password/reset-request",
                        json={"email": "  KIM@example.com  "})
        assert r.status_code == 200
        assert mail_box["codes"]


# ── ⑵ 이미 되던 요청이 한 줄도 안 바뀐다 ──────────────────────────────────────
class TestEmailUnchanged:
    def test_exact_match_still_works(self, client, SessionLocal, mail_box):
        uid = _mk(SessionLocal, email="exact@alpha.com")
        r = client.post("/api/auth/password/reset-request",
                        json={"email": "exact@alpha.com"})
        assert r.status_code == 200
        assert mail_box["codes"]
        assert _get(SessionLocal, uid).reset_code_hash is not None

    def test_exact_match_wins_over_case_fallback(self, SessionLocal):
        """★대소문자만 다른 두 행이 있어도 종전에 찾히던 쪽이 계속 이긴다★
        (DB 유일성은 대소문자를 가린다 — 그래서 있을 수 있는 상태다.)"""
        lower = _mk(SessionLocal, username="a1", email="dup@example.com")
        _mk(SessionLocal, username="a2", email="DUP@example.com",
            with_registration=False)
        s = SessionLocal()
        try:
            assert resolve_user_by_email(s, "dup@example.com").id == lower
        finally:
            s.close()

    def test_unknown_email_same_response_and_no_mail(
        self, client, SessionLocal, mail_box
    ):
        _mk(SessionLocal, email="real@alpha.com")
        r_ok = client.post("/api/auth/password/reset-request",
                           json={"email": "real@alpha.com"})
        r_no = client.post("/api/auth/password/reset-request",
                           json={"email": "ghost@alpha.com"})
        assert r_ok.status_code == r_no.status_code == 200
        assert r_ok.json() == r_no.json()          # enumeration 0 증가
        assert len(mail_box["codes"]) == 1          # 없는 주소로는 0통

    def test_empty_email_is_no_user(self, client, SessionLocal, mail_box):
        """★빈 칸의 응답이 2026-10-16 에 200 → 400 으로 갈렸다 (조각 `ᵈʳᵛ-ʳˢᵗᵉᵐˢʰᵖ`)★
        종전에는 「등록된 이메일이면 재설정 코드를 보냈습니다」 가 떠서 ★한 글자도
        안 적은 회에도 고객이 코드 칸 앞에 앉았다★ — 빈 칸은 ⟪찾을 수조차 없는 꼴⟫
        이라 서버가 그 말을 되돌린다(`_reset_email_fault`). 이 시험이 지키려던 것
        (★메일 0통★ · `resolve_user_by_email` 이 빈 값에 `None`)은 그대로다.
        꼴 앞문 자체는 `test_password_reset_email_shape.py` 가 전수로 못 박는다."""
        _mk(SessionLocal, email="x@alpha.com")
        r = client.post("/api/auth/password/reset-request", json={"email": ""})
        assert r.status_code == 400
        assert mail_box["codes"] == []
        s = SessionLocal()
        try:
            assert resolve_user_by_email(s, "") is None
            assert resolve_user_by_email(s, "   ") is None
            assert resolve_user_by_email(s, None) is None
        finally:
            s.close()


# ── ⑶ SMS 재설정의 `username` 칸이 이메일도 받는다 ────────────────────────────
class TestPhoneFlowAcceptsEmail:
    def test_email_identifier_sends_code(self, client, SessionLocal, sms_box):
        """★이것이 홈페이지 고객이 겪던 실패다★ 서버가 지은 아이디를 모른다."""
        _mk(SessionLocal, username="홍길동12345", email="hong@example.com")
        r = client.post("/api/auth/password/reset-by-phone/request", json={
            "username": "hong@example.com", "phone": "010-1234-5678",
        })
        assert r.status_code == 200
        assert sms_box["codes"], "이메일로는 인증번호가 안 나갔다"

    def test_email_identifier_case_insensitive(self, client, SessionLocal, sms_box):
        _mk(SessionLocal, username="홍길동12345", email="Hong@Example.com")
        r = client.post("/api/auth/password/reset-by-phone/request", json={
            "username": "hong@example.com", "phone": "01012345678",
        })
        assert r.status_code == 200
        assert sms_box["codes"]

    def test_email_identifier_completes_reset(self, client, SessionLocal, sms_box):
        uid = _mk(SessionLocal, username="홍길동12345", email="hong@example.com")
        client.post("/api/auth/password/reset-by-phone/request", json={
            "username": "hong@example.com", "phone": "010-1234-5678",
        })
        code = sms_box["codes"][-1]
        r = client.post("/api/auth/password/reset-by-phone/confirm", json={
            "username": "hong@example.com", "phone": "010-1234-5678",
            "code": code, "new_password": "newpass1",
        })
        assert r.status_code == 200, r.text
        u = _get(SessionLocal, uid)
        assert verify_password("newpass1", u.hashed_password)
        assert u.token_version == 1        # 기존 세션 폐기 — 종전 그대로

    def test_username_identifier_unchanged(self, client, SessionLocal, sms_box):
        """★이미 되던 아이디 요청이 한 줄도 안 바뀐다★"""
        _mk(SessionLocal, username="tester", email="t@example.com")
        r = client.post("/api/auth/password/reset-by-phone/request", json={
            "username": "tester", "phone": "010-1234-5678",
        })
        assert r.status_code == 200
        assert sms_box["codes"]

    def test_username_wins_when_it_looks_like_someones_email(
        self, client, SessionLocal, sms_box
    ):
        """누군가의 **아이디**가 다른 사람의 **이메일 모양**이어도 아이디가 이긴다
        (`resolve_login_user` 와 같은 순서 — 아이디 조회가 먼저다)."""
        owner = _mk(SessionLocal, username="shared@example.com",
                    email="owner@example.com", phone="010-1111-1111")
        _mk(SessionLocal, username="other9", email="shared@example.com",
            phone="010-2222-2222")
        # 아이디 쪽 계정의 휴대폰으로만 통한다 = 아이디가 이겼다는 증거
        r = client.post("/api/auth/password/reset-by-phone/request", json={
            "username": "shared@example.com", "phone": "010-1111-1111",
        })
        assert r.status_code == 200
        assert sms_box["codes"], "아이디 쪽 계정이 안 잡혔다"
        assert _get(SessionLocal, owner).phone_verify_code_hash is not None


# ── ⑷ 잃는 것이 0건이다 — 휴대폰·잠금·시도제한 전부 그대로 ────────────────────
class TestPhoneGuardsIntact:
    def test_email_identifier_still_needs_matching_phone(
        self, client, SessionLocal, sms_box
    ):
        """★이메일을 받아도 휴대폰이 틀리면 인증번호는 0통★ — 문이 안 넓어졌다."""
        uid = _mk(SessionLocal, username="홍길동12345", email="hong@example.com",
                  phone="010-1234-5678")
        r = client.post("/api/auth/password/reset-by-phone/request", json={
            "username": "hong@example.com", "phone": "010-9999-0000",
        })
        assert r.status_code == 200                       # 동일 응답
        assert sms_box["codes"] == []                     # 그러나 0통
        assert _get(SessionLocal, uid).phone_verify_code_hash is None

    def test_email_identifier_still_needs_the_code(self, client, SessionLocal, sms_box):
        uid = _mk(SessionLocal, username="홍길동12345", email="hong@example.com")
        client.post("/api/auth/password/reset-by-phone/request", json={
            "username": "hong@example.com", "phone": "010-1234-5678",
        })
        r = client.post("/api/auth/password/reset-by-phone/confirm", json={
            "username": "hong@example.com", "phone": "010-1234-5678",
            "code": "000000", "new_password": "newpass1",
        })
        assert r.status_code == 400
        u = _get(SessionLocal, uid)
        assert verify_password("oldpass", u.hashed_password)   # 비번 그대로
        assert (u.phone_reset_attempts or 0) == 1              # 카운터는 쌓인다

    def test_email_identifier_is_not_a_lock_bypass(self, client, SessionLocal, sms_box):
        """★잠금 우회로가 되지 않는다★ 아이디로 잠긴 계정은 이메일로도 잠겼다."""
        uid = _mk(SessionLocal, username="홍길동12345", email="hong@example.com")
        _set(SessionLocal, uid,
             phone_reset_attempts=MAX_RESET_ATTEMPTS,
             phone_reset_locked_until=datetime.now(timezone.utc)
             + timedelta(minutes=PHONE_LOCK_MINUTES))
        r = client.post("/api/auth/password/reset-by-phone/request", json={
            "username": "hong@example.com", "phone": "010-1234-5678",
        })
        assert r.status_code == 200
        assert sms_box["codes"] == []       # 잠금 중 — 새 인증번호 0통

    def test_email_identifier_shares_the_same_cooldown(
        self, client, SessionLocal, sms_box
    ):
        """아이디로 받은 직후 이메일로 또 요청해도 **같은 계정의 쿨다운**에 걸린다
        — SMS 과금 폭탄 경로가 하나 안 생긴다."""
        _mk(SessionLocal, username="tester", email="t@example.com")
        client.post("/api/auth/password/reset-by-phone/request", json={
            "username": "tester", "phone": "010-1234-5678",
        })
        assert len(sms_box["codes"]) == 1
        client.post("/api/auth/password/reset-by-phone/request", json={
            "username": "t@example.com", "phone": "010-1234-5678",
        })
        assert len(sms_box["codes"]) == 1, "쿨다운이 이메일 갈래에서 풀렸다"

    def test_unknown_identifier_same_response(self, client, SessionLocal, sms_box):
        _mk(SessionLocal, username="tester", email="t@example.com")
        r_no_at = client.post("/api/auth/password/reset-by-phone/request", json={
            "username": "nosuchuser", "phone": "010-1234-5678",
        })
        r_at = client.post("/api/auth/password/reset-by-phone/request", json={
            "username": "nobody@example.com", "phone": "010-1234-5678",
        })
        assert r_no_at.status_code == r_at.status_code == 200
        assert r_no_at.json() == r_at.json()
        assert sms_box["codes"] == []

    def test_short_password_still_rejected_with_email(self, client, SessionLocal):
        _mk(SessionLocal, username="홍길동12345", email="hong@example.com")
        r = client.post("/api/auth/password/reset-by-phone/confirm", json={
            "username": "hong@example.com", "phone": "010-1234-5678",
            "code": "000000", "new_password": "a",
        })
        assert r.status_code == 400
        assert "4자 이상" in r.text


# ── ⑸ 평문이 어디에도 안 새어 나간다 (보안 원칙 — 종전 그대로) ────────────────
def test_no_plaintext_code_in_responses(client, SessionLocal, sms_box, mail_box):
    _mk(SessionLocal, username="홍길동12345", email="hong@example.com")
    r1 = client.post("/api/auth/password/reset-request",
                     json={"email": "hong@example.com"})
    r2 = client.post("/api/auth/password/reset-by-phone/request", json={
        "username": "hong@example.com", "phone": "010-1234-5678",
    })
    for code in mail_box["codes"] + sms_box["codes"]:
        assert code not in r1.text
        assert code not in r2.text
