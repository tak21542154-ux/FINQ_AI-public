"""휴대폰 재설정 요청의 **번호 꼴** 앞문 테스트 (2026-10-16 · 조각 ᵈʳᵛ-ʳˢᵗᵖʰˢʰᵖ).

★무엇을 지키는가★ `POST /api/auth/password/reset-by-phone/request` 는 user
enumeration 방지로 ★찾든 못 찾든 같은 200★ 을 낸다. 그래서 종전에는 `010`·`1`·
빈 칸처럼 ⟪아홉 자리도 안 되는⟫ 번호가 들어와도 라우트가 조용히
`len(phone_in) >= 9` 를 빗겨 나가 「등록된 정보와 일치하면 인증번호를
발송했습니다」 를 냈다 ⇒ **고객은 영영 오지 않는 SMS 를 기다리며 인증번호 칸 앞에
앉았다.** 이 창이 열리는 ★기본 탭이 휴대폰★ 이고(`PasswordResetModal` 은
`useState<Method>('phone')`), 무료체험 가입은 이메일이 선택이라 ⟪이메일 탭이 없는
고객⟫ 에게는 이 문이 ★돌아올 유일한 문★ 이다.
PC·폰 앱은 2026-10-03 부터 이 자릿수를 앞에서 세지만 ★배포된 APK(1.0.6)·구버전
PC·직접 호출은 그 앞문을 지나지 않는다★ — 그래서 서버도 같은 수로 센다.

검증 항목:
  1. 아홉 자리 미만 번호 → 400 + ★SMS 0건 · 코드 0건 심기지 않음★ (다섯 가지 꼴)
  2. 빈 아이디 → 400 (아이디 칸 문장) · 번호가 멀쩡해도 그렇다
  3. 꼴이 멀쩡한 번호는 ★종전 그대로★ — 일치하면 200 + 코드 발급,
     불일치·미가입도 ★같은 200 · 같은 문장★ (enumeration 0줄)
  4. 하이픈·공백은 자릿수로 세지 않는다 (`010-1234-5678` 은 통과)
  5. 꼴 오류는 계정을 ★0번 본다★ — 미가입 아이디에도 같은 400 이 난다
  6. ★자릿수를 조이지 않았다★ 아홉 자리 번호로 박힌 옛 회원은 여전히 통과한다
  7. 글자·자릿수가 PC·폰 앱의 그 상수들과 ★같다★ (새 어휘 0단어)

실 DB(인메모리 SQLite)로 검증한다. SMS 는 monkeypatch 로 가로챈다.
"""
import re
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base, get_db
from app.models.models import User, TrialRegistration
from app.core.security import get_password_hash
from app.api.routes.password_reset import (
    router,
    RESET_PHONE_MIN_DIGITS,
    _GENERIC_PHONE_REQUEST_MESSAGE,
    _RESET_PHONE_FAULT,
    _RESET_ID_BLANK_NOTE,
    _reset_phone_fault,
)


# 서버가 들여다볼 수조차 없는 번호 꼴 — 고객이 실제로 보내던 값이다
#   (앞 세 자만 침 · 한 자 · 하이픈만 · 빈 칸 · 여덟 자리에서 멈춤)
MALFORMED_PHONES = ["010", "1", "---", "", "0101234"]


# ── DB fixtures (test_password_reset_code_shape.py 패턴) ─────────────────────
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
    """mock SMS 발송을 가로채 ⟪실제로 나간 건수⟫ 를 센다 (실발송 차단)."""
    import app.api.routes.password_reset as pr
    box = {"codes": []}

    def _fake_send(phone, code):
        box["codes"].append(code)
        return "mock"

    monkeypatch.setattr(pr, "_send_reset_sms", _fake_send)
    return box


def _make_user(SessionLocal, username="tester", email="a@alpha.com",
               phone="010-1234-5678", password="oldpass"):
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


def _request(client, username="tester", phone="010-1234-5678"):
    return client.post("/api/auth/password/reset-by-phone/request", json={
        "username": username, "phone": phone,
    })


# ── 순수 판정 ────────────────────────────────────────────────────────────────
class TestPhoneShape:
    @pytest.mark.parametrize("bad", MALFORMED_PHONES)
    def test_malformed_phone_has_a_fault(self, bad):
        assert _reset_phone_fault("tester", bad) == _RESET_PHONE_FAULT

    def test_blank_id_is_counted_first(self):
        """아이디 칸이 먼저다 — PC `passwordResetPhoneFault` 와 같은 순서."""
        assert _reset_phone_fault("", "010") == _RESET_ID_BLANK_NOTE
        assert _reset_phone_fault("   ", "01012345678") == _RESET_ID_BLANK_NOTE

    def test_wellformed_phone_passes(self):
        """하이픈·공백은 자릿수로 세지 않는다 · 아홉 자리도 통과한다."""
        assert _reset_phone_fault("tester", "010-1234-5678") is None
        assert _reset_phone_fault("tester", "01012345678") is None
        assert _reset_phone_fault("tester", "010 1234 5678") is None
        assert _reset_phone_fault("tester", "0" * RESET_PHONE_MIN_DIGITS) is None

    def test_format_is_not_judged(self):
        """★형식(011·016·02)은 보지 않는다★ — 자릿수만 센다(§178)."""
        assert _reset_phone_fault("tester", "0161234567") is None
        assert _reset_phone_fault("tester", "021234567") is None


# ── 라우트 (실 DB) ───────────────────────────────────────────────────────────
class TestRequestRejectsMalformedPhone:
    @pytest.mark.parametrize("bad", MALFORMED_PHONES)
    def test_malformed_phone_is_not_told_it_was_sent(
        self, client, SessionLocal, sms_box, bad
    ):
        """★⟪발송했습니다⟫ 가 안 뜬다★ — SMS 0건 · 코드도 안 심긴다."""
        uid = _make_user(SessionLocal)
        r = _request(client, phone=bad)
        assert r.status_code == 400
        assert r.json()["detail"] == _RESET_PHONE_FAULT
        assert _GENERIC_PHONE_REQUEST_MESSAGE not in r.text
        assert sms_box["codes"] == []
        assert _get_user(SessionLocal, uid).phone_verify_code_hash is None

    def test_blank_id_is_rejected_with_the_id_sentence(
        self, client, SessionLocal, sms_box
    ):
        _make_user(SessionLocal)
        r = _request(client, username="", phone="010-1234-5678")
        assert r.status_code == 400
        assert r.json()["detail"] == _RESET_ID_BLANK_NOTE
        assert sms_box["codes"] == []

    def test_shape_fault_looks_at_no_account(self, client, SessionLocal, sms_box):
        """★enumeration 0줄★ — 미가입 아이디에도 같은 꼴 오류가 난다."""
        r = _request(client, username="nobody", phone="010")
        assert r.status_code == 400
        assert r.json()["detail"] == _RESET_PHONE_FAULT
        assert sms_box["codes"] == []


class TestWellformedPhoneUnchanged:
    def test_match_still_sends(self, client, SessionLocal, sms_box):
        """꼴이 멀쩡하고 일치하는 회는 ★종전 그대로★ 200 + 코드 발급."""
        uid = _make_user(SessionLocal)
        r = _request(client)
        assert r.status_code == 200
        assert r.json()["message"] == _GENERIC_PHONE_REQUEST_MESSAGE
        assert len(sms_box["codes"]) == 1
        assert _get_user(SessionLocal, uid).phone_verify_code_hash is not None

    def test_mismatch_and_unknown_look_the_same(self, client, SessionLocal, sms_box):
        """★불일치·미가입은 종전의 그 같은 200★ — 한 글자도 안 바뀌었다."""
        _make_user(SessionLocal)
        r_mismatch = _request(client, phone="010-9999-0000")
        r_unknown = _request(client, username="nobody", phone="010-1234-5678")
        assert r_mismatch.status_code == r_unknown.status_code == 200
        assert (
            r_mismatch.json()["message"]
            == r_unknown.json()["message"]
            == _GENERIC_PHONE_REQUEST_MESSAGE
        )
        assert sms_box["codes"] == []

    def test_nine_digit_legacy_member_still_gets_in(
        self, client, SessionLocal, sms_box
    ):
        """★자릿수를 조이지 않았다★ 아홉 자리로 박힌 옛 회원의 문이 그대로다."""
        nine = "0" * RESET_PHONE_MIN_DIGITS
        uid = _make_user(SessionLocal, phone=nine)
        r = _request(client, phone=nine)
        assert r.status_code == 200
        assert len(sms_box["codes"]) == 1
        assert _get_user(SessionLocal, uid).phone_verify_code_hash is not None


# ── 글자 어긋남 (PC·폰 앱 소스를 읽어 견준다) ────────────────────────────────
_ROOT = Path(__file__).resolve().parents[2]
_PC_RULE = _ROOT / "alpha-desktop" / "src" / "lib" / "passwordResetPhoneRule.ts"
_PC_ID = _ROOT / "alpha-desktop" / "src" / "lib" / "loginIdInput.ts"
_PHONE_RULE = _ROOT / "alpha-mobile" / "src" / "lib" / "passwordResetForm.ts"


class TestWordingMatchesApps:
    def test_app_sources_exist(self):
        for p in (_PC_RULE, _PC_ID, _PHONE_RULE):
            assert p.exists(), f"앱 한 벌이 없다: {p}"

    def test_phone_sentence_is_the_app_sentence(self):
        """★새 어휘 0단어★ — PC·폰 `RESET_PHONE_FAULT` 와 글자까지 같다."""
        for p in (_PC_RULE, _PHONE_RULE):
            src = p.read_text(encoding="utf-8")
            m = re.search(r"RESET_PHONE_FAULT\s*=\s*'([^']+)'", src)
            assert m, f"{p.name} 에서 그 상수를 못 찾았다"
            assert _RESET_PHONE_FAULT == m.group(1)

    def test_id_blank_sentence_is_the_app_sentence(self):
        """★새 어휘 0단어★ — PC `RESET_ID_BLANK_NOTE` 와 글자까지 같다."""
        src = _PC_ID.read_text(encoding="utf-8")
        m = re.search(r"RESET_ID_BLANK_NOTE\s*=\s*'([^']+)'", src)
        assert m, "PC 한 벌에서 그 상수를 못 찾았다"
        assert _RESET_ID_BLANK_NOTE == m.group(1)

    def test_min_digits_matches_both_apps(self):
        """자릿수가 세 기기에서 같다 — 한쪽만 낡으면 깨진다."""
        pc = re.search(
            r"RESET_PHONE_MIN_DIGITS\s*=\s*(\d+)",
            _PC_RULE.read_text(encoding="utf-8"),
        )
        phone = re.search(
            r"PHONE_MIN_DIGITS\s*=\s*(\d+)",
            _PHONE_RULE.read_text(encoding="utf-8"),
        )
        assert pc and int(pc.group(1)) == RESET_PHONE_MIN_DIGITS
        assert phone and int(phone.group(1)) == RESET_PHONE_MIN_DIGITS


# ─────────────────────────────────────────────────────────────────────────────
# ②확인 라우트 — ★같은 병이 한 라우트 뒤에 남아 있었다★ (2026-10-17 · 조각 ᵈʳᵛ-ʳˢᵗᵖʰᶜᶠᵐ)
#
# ①요청은 2026-10-16 부터 `_reset_phone_fault` 를 갖는데 ②확인은 ★그 문이 0개★
# 였다 — `010`·빈 아이디가 들어오면 조용히 `if user is not None and len(phone_in)
# >= 9` 를 빗겨 나가 「입력하신 정보 또는 인증번호가 올바르지 않거나 만료되었습니다」
# 를 냈다. 거짓은 아니지만 ⟪번호를 덜 적었을 뿐⟫ 인 고객은 그 말을 「내 계정은 다른
# 번호로 돼 있나」 로 읽고 돌아선다 — 그리고 무료체험 고객(이메일 선택)에게 이 문은
# ★돌아올 유일한 문★ 이다.
# ★달라지는 것은 문장 하나뿐이다★ 이 가름이 잡는 회는 종전에도 전부 400
# `_GENERIC_PHONE_FAIL` 이었다(아래 시험이 ⟪남은 기회 0회 깎임⟫·⟪비밀번호 그대로⟫·
# ⟪코드 살아 있음⟫ 셋을 같이 센다).
# ─────────────────────────────────────────────────────────────────────────────
from datetime import datetime, timedelta, timezone  # noqa: E402

from app.core.security import verify_password  # noqa: E402
from app.api.routes.password_reset import (  # noqa: E402
    _GENERIC_PHONE_FAIL,
    _PHONE_CODE_SHAPE_FAULT,
)


def _plant_phone_code(SessionLocal, uid, code="123456"):
    """발급된 SMS 인증번호를 ★정해진 값★ 으로 심는다 (정답/오답을 가린다)."""
    s = SessionLocal()
    try:
        u = s.query(User).filter(User.id == uid).first()
        u.phone_verify_code_hash = get_password_hash(code)
        u.phone_verify_expires = datetime.now(timezone.utc) + timedelta(minutes=4)
        u.phone_verify_attempts = 0
        u.phone_reset_attempts = 0
        s.commit()
    finally:
        s.close()


def _confirm(client, username="tester", phone="010-1234-5678",
             code="123456", new_password="brandnew"):
    return client.post("/api/auth/password/reset-by-phone/confirm", json={
        "username": username, "phone": phone,
        "code": code, "new_password": new_password,
    })


class TestConfirmRejectsMalformedPhone:
    @pytest.mark.parametrize("bad", MALFORMED_PHONES)
    def test_malformed_phone_gets_the_digit_sentence(
        self, client, SessionLocal, bad
    ):
        """★⟪정보가 틀렸다⟫ 가 아니라 ⟪번호를 정확히⟫ 를 읽는다★"""
        uid = _make_user(SessionLocal)
        _plant_phone_code(SessionLocal, uid)
        r = _confirm(client, phone=bad)
        assert r.status_code == 400
        assert r.json()["detail"] == _RESET_PHONE_FAULT
        assert _GENERIC_PHONE_FAIL not in r.text

    @pytest.mark.parametrize("bad", MALFORMED_PHONES)
    def test_malformed_phone_burns_nothing(self, client, SessionLocal, bad):
        """★남은 기회를 깎지 않는다★ — 종전 성질(0회 증가)을 그대로 지킨다.

        비밀번호도 안 바뀌고, 심어 둔 인증번호도 살아 있어야 한다 —
        고객이 번호를 바로잡아 다시 누르면 ⟪그 코드로⟫ 끝낼 수 있어야 한다.
        """
        uid = _make_user(SessionLocal)
        _plant_phone_code(SessionLocal, uid)
        _confirm(client, phone=bad)
        u = _get_user(SessionLocal, uid)
        assert (u.phone_verify_attempts or 0) == 0
        assert (u.phone_reset_attempts or 0) == 0
        assert u.phone_reset_locked_until is None
        assert u.phone_verify_code_hash is not None
        assert verify_password("oldpass", u.hashed_password)

    def test_blank_id_gets_the_id_sentence(self, client, SessionLocal):
        uid = _make_user(SessionLocal)
        _plant_phone_code(SessionLocal, uid)
        r = _confirm(client, username="")
        assert r.status_code == 400
        assert r.json()["detail"] == _RESET_ID_BLANK_NOTE
        assert (_get_user(SessionLocal, uid).phone_reset_attempts or 0) == 0

    def test_shape_fault_looks_at_no_account(self, client, SessionLocal):
        """★enumeration 0줄★ — 미가입 아이디에도 ⟪같은 꼴 오류⟫ 가 난다."""
        _make_user(SessionLocal)
        r_known = _confirm(client, username="tester", phone="010")
        r_unknown = _confirm(client, username="nobody", phone="010")
        assert r_known.status_code == r_unknown.status_code == 400
        assert (
            r_known.json()["detail"]
            == r_unknown.json()["detail"]
            == _RESET_PHONE_FAULT
        )

    def test_code_shape_still_speaks_first(self, client, SessionLocal):
        """★인증번호 꼴 문이 여전히 먼저다★ — 고객이 ②에서 ⟪지금 친 칸⟫ 을 듣는다."""
        uid = _make_user(SessionLocal)
        _plant_phone_code(SessionLocal, uid)
        r = _confirm(client, phone="010", code="12")
        assert r.status_code == 400
        assert r.json()["detail"] == _PHONE_CODE_SHAPE_FAULT


class TestConfirmWellformedUnchanged:
    def test_right_code_still_resets(self, client, SessionLocal):
        """꼴이 멀쩡하고 코드가 맞는 회는 ★종전 그대로★ 비밀번호가 바뀐다."""
        uid = _make_user(SessionLocal)
        _plant_phone_code(SessionLocal, uid)
        r = _confirm(client)
        assert r.status_code == 200, r.text
        u = _get_user(SessionLocal, uid)
        assert verify_password("brandnew", u.hashed_password)
        assert u.phone_verify_code_hash is None

    def test_wrong_code_still_burns_an_attempt(self, client, SessionLocal):
        """★추측은 종전과 같이 깎인다★ — 꼴이 멀쩡한 오답의 처리는 안 바뀌었다."""
        uid = _make_user(SessionLocal)
        _plant_phone_code(SessionLocal, uid)
        r = _confirm(client, code="999999")
        assert r.status_code == 400
        assert r.json()["detail"] == _GENERIC_PHONE_FAIL
        u = _get_user(SessionLocal, uid)
        assert (u.phone_verify_attempts or 0) == 1
        assert (u.phone_reset_attempts or 0) == 1
        assert verify_password("oldpass", u.hashed_password)

    def test_mismatched_phone_is_still_the_generic_fail(self, client, SessionLocal):
        """★불일치는 종전의 그 같은 400★ — 꼴이 멀쩡하면 아무것도 안 바뀐다."""
        uid = _make_user(SessionLocal)
        _plant_phone_code(SessionLocal, uid)
        r = _confirm(client, phone="010-9999-0000")
        assert r.status_code == 400
        assert r.json()["detail"] == _GENERIC_PHONE_FAIL
        assert verify_password("oldpass", _get_user(SessionLocal, uid).hashed_password)

    def test_nine_digit_legacy_member_still_gets_through(self, client, SessionLocal):
        """★자릿수를 조이지 않았다★ 아홉 자리로 박힌 옛 회원이 ②를 통과한다."""
        nine = "0" * RESET_PHONE_MIN_DIGITS
        uid = _make_user(SessionLocal, phone=nine)
        _plant_phone_code(SessionLocal, uid)
        r = _confirm(client, phone=nine)
        assert r.status_code == 200, r.text
        assert verify_password("brandnew", _get_user(SessionLocal, uid).hashed_password)
