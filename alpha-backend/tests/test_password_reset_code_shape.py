"""재설정 코드/인증번호 **꼴** 앞문 테스트 (2026-10-16).

★무엇을 지키는가★ `_new_code()` 는 언제나 ASCII 숫자 여섯 자를 낸다
(`f"{...:06d}"`). 그 꼴이 아닌 값(`12345`·`코드: 123456`·전각 `１２３４５６`·빈
칸)은 해시 대조에서 **떨어질 수밖에 없는데**, 종전에는 그 회마다 시도 카운터가
하나씩 차서 다섯이면 고객이 막혔다(휴대폰 갈래는 15분 잠금까지 걸렸다).
PC·폰 앱은 이 꼴을 앞에서 세지만 ★배포된 APK(1.0.6)·구버전 앱·직접 호출은 그
앞문을 지나지 않는다★ — 그래서 서버도 같은 수로 센다.

검증 항목:
  reset-confirm (이메일 갈래)
    1. 꼴이 어긋난 코드 → 400 + ★`reset_attempts` 0 유지★ (여섯 가지 꼴)
    2. 꼴은 맞고 값이 틀린 코드 → ★종전 그대로★ 400 + attempts 증가
    3. 정답 코드 → 종전 그대로 200 (비밀번호 갱신)
    4. 어긋난 꼴 다섯 번 뒤에도 정답이 통한다 (기회가 깎이지 않았다)
  reset-by-phone/confirm (휴대폰 갈래)
    5. 꼴이 어긋난 인증번호 → 400 + ★두 카운터 0 유지 · 잠금 없음★
    6. 꼴은 맞고 값이 틀린 인증번호 → ★종전 그대로★ 두 카운터 증가
    7. 어긋난 꼴 다섯 번 뒤에도 정답이 통한다 (잠기지 않았다)
  글자 어긋남
    8. 서버 두 문장이 PC 앱의 그 두 상수와 ★글자까지 같다★ (새 어휘 0단어)

실 DB(인메모리 SQLite)로 카운터 실동작을 검증한다. SMS 는 monkeypatch 로 가로챈다.
"""
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base, get_db
from app.models.models import User, TrialRegistration
from app.core.security import get_password_hash, verify_password
from app.api.routes.password_reset import (
    router,
    RESET_CODE_LEN,
    MAX_RESET_ATTEMPTS,
    _code_looks_issued,
    _EMAIL_CODE_SHAPE_FAULT,
    _PHONE_CODE_SHAPE_FAULT,
)


# 서버가 맞다고 할 수 없는 꼴들 — 고객이 실제로 보내던 값이다
#   (메일에서 라벨까지 긁어 붙임 · 한 자 덜 침 · 한글 입력기의 전각 숫자 · 빈 칸)
MALFORMED = ["12345", "코드: 123456", "１２３４５６", "", "1234567", "12 34 56"]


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
def sms_box(monkeypatch):
    """mock SMS 발송을 가로채 인증번호를 캡처한다 (실발송 차단)."""
    import app.api.routes.password_reset as pr
    box = {"codes": []}

    def _fake_send(phone, code):
        box["codes"].append(code)
        return "mock"

    monkeypatch.setattr(pr, "_send_reset_sms", _fake_send)
    return box


def _make_user(SessionLocal, username="tester", email="a@alpha.com",
               phone="010-1234-5678", password="oldpass", with_registration=False):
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
        if with_registration:
            s.add(TrialRegistration(
                user_id=u.id, full_name="테스터", email=email,
                phone=phone, broker="키움증권",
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


def _plant_email_code(SessionLocal, uid, code="123456"):
    """발급된 이메일 코드를 ★정해진 값★ 으로 심는다 (정답/오답을 가린다)."""
    s = SessionLocal()
    try:
        u = s.query(User).filter(User.id == uid).first()
        u.reset_code_hash = get_password_hash(code)
        u.reset_code_expires = datetime.now(timezone.utc) + timedelta(minutes=10)
        u.reset_attempts = 0
        s.commit()
    finally:
        s.close()


def _confirm_email(client, code, email="a@alpha.com", new_password="brandnew"):
    return client.post("/api/auth/password/reset-confirm", json={
        "email": email, "code": code, "new_password": new_password,
    })


def _confirm_phone(client, code, username="tester", phone="010-1234-5678",
                   new_password="brandnew"):
    return client.post("/api/auth/password/reset-by-phone/confirm", json={
        "username": username, "phone": phone,
        "code": code, "new_password": new_password,
    })


# ── 순수 판정 ────────────────────────────────────────────────────────────────
class TestCodeShape:
    def test_issued_shape_passes(self):
        """`_new_code()` 가 내는 꼴은 전부 통과한다 (앞자리 0 포함)."""
        assert _code_looks_issued("123456")
        assert _code_looks_issued("000000")
        assert _code_looks_issued(" 123456 ")  # 앱이 `trim` 해 보내던 그 꼴

    @pytest.mark.parametrize("bad", MALFORMED)
    def test_malformed_shape_rejected(self, bad):
        assert not _code_looks_issued(bad)

    def test_fullwidth_digits_rejected(self):
        """★`isdigit()` 로 세면 True 라 통과했을 값★ — ASCII 로만 센다."""
        assert "１２３４５６".isdigit()
        assert not _code_looks_issued("１２３４５６")

    def test_len_matches_generator(self):
        """자릿수는 `_new_code()` 의 그 수다 — 두 벌이 되지 않는다."""
        import app.api.routes.password_reset as pr
        assert RESET_CODE_LEN == len(pr._new_code())


# ── 이메일 갈래 ──────────────────────────────────────────────────────────────
class TestEmailPath:
    @pytest.mark.parametrize("bad", MALFORMED)
    def test_malformed_code_does_not_burn_attempt(self, client, SessionLocal, bad):
        uid = _make_user(SessionLocal)
        _plant_email_code(SessionLocal, uid)
        r = _confirm_email(client, bad)
        assert r.status_code == 400
        assert r.json()["detail"] == _EMAIL_CODE_SHAPE_FAULT
        u = _get_user(SessionLocal, uid)
        assert (u.reset_attempts or 0) == 0          # ★기회가 깎이지 않았다★
        assert u.reset_code_hash is not None         # 코드도 살아 있다
        assert verify_password("oldpass", u.hashed_password)

    def test_wellformed_wrong_code_still_burns(self, client, SessionLocal):
        """★종전 그대로★ — 여섯 자 숫자인 오답은 한 글자도 안 달라졌다."""
        uid = _make_user(SessionLocal)
        _plant_email_code(SessionLocal, uid, code="123456")
        r = _confirm_email(client, "654321")
        assert r.status_code == 400
        assert r.json()["detail"] == "재설정 코드가 올바르지 않습니다."
        assert (_get_user(SessionLocal, uid).reset_attempts or 0) == 1

    def test_valid_code_still_resets(self, client, SessionLocal):
        uid = _make_user(SessionLocal)
        _plant_email_code(SessionLocal, uid, code="123456")
        r = _confirm_email(client, "123456")
        assert r.status_code == 200, r.text
        u = _get_user(SessionLocal, uid)
        assert verify_password("brandnew", u.hashed_password)
        assert u.reset_code_hash is None

    def test_five_malformed_then_valid_succeeds(self, client, SessionLocal):
        """★고객이 겪던 그 일★ — 어긋난 꼴을 다섯 번 보낸 뒤에도 정답이 통한다."""
        uid = _make_user(SessionLocal)
        _plant_email_code(SessionLocal, uid, code="123456")
        for _ in range(MAX_RESET_ATTEMPTS):
            assert _confirm_email(client, "코드: 123456").status_code == 400
        assert (_get_user(SessionLocal, uid).reset_attempts or 0) == 0
        assert _confirm_email(client, "123456").status_code == 200

    def test_short_password_still_checked_first(self, client, SessionLocal):
        """비밀번호 길이 앞문이 ★종전 순서 그대로★ 먼저 답한다."""
        uid = _make_user(SessionLocal)
        _plant_email_code(SessionLocal, uid)
        r = _confirm_email(client, "12345", new_password="a")
        assert r.status_code == 400
        assert "비밀번호는" in r.json()["detail"]


# ── 휴대폰 갈래 ──────────────────────────────────────────────────────────────
class TestPhonePath:
    @pytest.mark.parametrize("bad", ["12345", "인증번호 123456", "１２３４５６", ""])
    def test_malformed_code_does_not_burn_attempt(self, client, SessionLocal, sms_box, bad):
        uid = _make_user(SessionLocal, with_registration=True)
        r0 = client.post("/api/auth/password/reset-by-phone/request", json={
            "username": "tester", "phone": "010-1234-5678",
        })
        assert r0.status_code == 200 and sms_box["codes"]
        r = _confirm_phone(client, bad)
        assert r.status_code == 400
        assert r.json()["detail"] == _PHONE_CODE_SHAPE_FAULT
        u = _get_user(SessionLocal, uid)
        assert (u.phone_reset_attempts or 0) == 0    # ★누적 카운터 0★
        assert (u.phone_verify_attempts or 0) == 0   # ★코드별 카운터 0★
        assert u.phone_reset_locked_until is None    # ★15분 잠금도 없다★
        assert verify_password("oldpass", u.hashed_password)

    def test_wellformed_wrong_code_still_burns(self, client, SessionLocal, sms_box):
        """★종전 그대로★ — 여섯 자 숫자인 오답은 두 카운터를 올린다."""
        uid = _make_user(SessionLocal, with_registration=True)
        client.post("/api/auth/password/reset-by-phone/request", json={
            "username": "tester", "phone": "010-1234-5678",
        })
        issued = sms_box["codes"][-1]
        wrong = "000000" if issued != "000000" else "111111"
        r = _confirm_phone(client, wrong)
        assert r.status_code == 400
        u = _get_user(SessionLocal, uid)
        assert (u.phone_verify_attempts or 0) == 1
        assert (u.phone_reset_attempts or 0) == 1

    def test_five_malformed_then_valid_succeeds(self, client, SessionLocal, sms_box):
        """★고객이 겪던 그 일★ — 어긋난 꼴 다섯 번 뒤에도 잠기지 않고 통한다."""
        _make_user(SessionLocal, with_registration=True)
        client.post("/api/auth/password/reset-by-phone/request", json={
            "username": "tester", "phone": "010-1234-5678",
        })
        issued = sms_box["codes"][-1]
        for _ in range(MAX_RESET_ATTEMPTS):
            assert _confirm_phone(client, "12345").status_code == 400
        r = _confirm_phone(client, issued)
        assert r.status_code == 200, r.text

    def test_unknown_user_gets_same_shape_error(self, client, SessionLocal):
        """★enumeration 0줄★ — 미가입 아이디에도 같은 꼴 오류가 난다(계정을 0번 본다)."""
        r = _confirm_phone(client, "12345", username="nobody")
        assert r.status_code == 400
        assert r.json()["detail"] == _PHONE_CODE_SHAPE_FAULT


# ── 글자 어긋남 (PC 앱 소스를 읽어 견준다) ───────────────────────────────────
_PC_RULE = (
    Path(__file__).resolve().parents[2]
    / "alpha-desktop" / "src" / "lib" / "passwordResetCodeRule.ts"
)


class TestWordingMatchesApp:
    def test_pc_rule_source_exists(self):
        assert _PC_RULE.exists(), f"PC 한 벌이 없다: {_PC_RULE}"

    def test_email_sentence_is_the_app_sentence(self):
        """★새 어휘 0단어★ — PC `RESET_CODE_SHAPE_NOTICE` 와 글자까지 같다."""
        src = _PC_RULE.read_text(encoding="utf-8")
        m = re.search(r"RESET_CODE_SHAPE_NOTICE\s*=\s*\n?\s*`([^`]+)`", src)
        assert m, "PC 한 벌에서 그 상수를 못 찾았다"
        expected = m.group(1).replace("${RESET_CODE_LEN}", str(RESET_CODE_LEN))
        assert _EMAIL_CODE_SHAPE_FAULT == expected

    def test_phone_sentence_is_the_app_sentence(self):
        """★새 어휘 0단어★ — PC `SMS_CODE_FAULT` 와 글자까지 같다."""
        src = _PC_RULE.read_text(encoding="utf-8")
        m = re.search(r"SMS_CODE_FAULT\s*=\s*`([^`]+)`", src)
        assert m, "PC 한 벌에서 그 상수를 못 찾았다"
        expected = m.group(1).replace("${RESET_CODE_LEN}", str(RESET_CODE_LEN))
        assert _PHONE_CODE_SHAPE_FAULT == expected

    def test_pc_len_matches_server_len(self):
        """자릿수가 두 기기에서 같다 — 한쪽만 낡으면 깨진다."""
        src = _PC_RULE.read_text(encoding="utf-8")
        m = re.search(r"RESET_CODE_LEN\s*=\s*(\d+)", src)
        assert m and int(m.group(1)) == RESET_CODE_LEN
