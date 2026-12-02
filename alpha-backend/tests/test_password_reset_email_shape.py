"""비밀번호 재설정 **이메일 주소 꼴** 앞문 테스트 (2026-10-16).

★무엇을 지키는가 — 이 창은 「못 찾았다」를 영원히 말할 수 없는 창이다★
`POST /api/auth/password/reset-request` 는 user enumeration 방지로 ★찾든 못 찾든
같은 200★ 을 낸다. 그래서 종전에는 `hong@gmail..com`·`hong@gmail.c0m`·101자
주소처럼 ⟪DB 에 있을 수조차 없는 꼴⟫ 이 들어와도 「등록된 이메일이면 재설정 코드를
보냈습니다」 가 떠서 ★고객은 영영 오지 않는 메일을 기다리며 코드 칸 앞에 앉았다★.
PC·폰 앱은 2026-10-03 부터 이 꼴을 앞에서 세지만 ★배포된 APK(1.0.6)·구버전 앱·
직접 호출은 그 앞문을 지나지 않는다★ — 그래서 서버도 같은 잣대로 센다.

검증 항목:
  1. 꼴이 어긋난 주소 → 400 + ★메일 0통★ (다섯 가지 꼴)
  2. 빈 칸·공백만 → 400 + 종전 앱 문장(「올바른 이메일 주소를 입력해주세요.」)
  3. 101자 주소 → 400 + 「100자까지」 문장 (`users.email` 은 `String(100)`)
  4. 멀쩡한 주소는 ★종전 그대로★ — 등록/미등록이 같은 200·같은 본문 (enumeration 0 증가)
  5. 오타 도메인(`gmail.con`)·자리채움(`…@trial.alpha.local`)은 ★통과한다★
  6. 꼴이 어긋난 회는 ★`reset_code_hash` 를 0번 건드린다★ (진행 중인 코드가 안 지워진다)
  7. 판정 잣대가 제품 한 벌이다 — `lead_spam_guard.email_ok` 와 ★전수 일치★
  8. 서버 두 문장이 PC 앱의 그 두 상수와 ★글자까지 같다★ (새 어휘 0단어)

실 DB(인메모리 SQLite)로 검증한다. 메일 발송은 monkeypatch 로 가로챈다.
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
from app.models.models import User
from app.core.security import get_password_hash
from app.services import lead_spam_guard
from app.api.routes.password_reset import (
    router,
    _reset_email_fault,
    _RESET_EMAIL_WHY_NOTICE,
    _RESET_EMAIL_BLANK_FAULT,
    _EMAIL_CODE_SHAPE_FAULT,
    MAX_RESET_ATTEMPTS,
)


# 서버가 ⟪찾을 수조차 없는⟫ 꼴 — 넷은 종전 PC 정규식이 통과시켰던 값이다
#   (조각 `ᵈʳᵛ-ᵖʷʳᵉᵐʳᵘˡᵉ` 가 node 로 재서 적어 둔 그 넷)
MALFORMED = [
    "hong@gmail..com",
    "hong@gmail.c",
    "hong@gmail.c0m",
    "hong@-gmail.com",
    "hong",
]

# 꼴은 맞다 — ★막지 않는다★ (닿는지는 보내 봐야 안다 · 자리채움 주소는 제품이 짓는다)
WELL_FORMED = [
    "hong@gmail.con",
    "trial-7@trial.alpha.local",
    "a@alpha.com",
]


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
def mail_box(monkeypatch):
    """mock 메일 발송을 가로채 코드를 캡처한다 (실발송 차단)."""
    import app.api.routes.password_reset as pr
    box = {"codes": []}

    def _fake_send(to_email, name, code):
        box["codes"].append(code)
        return "mock"

    monkeypatch.setattr(pr, "_send_reset_email", _fake_send)
    return box


def _mk(SessionLocal, username="tester", email="a@alpha.com", password="oldpass"):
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
        return u.id
    finally:
        s.close()


def _request(client, email):
    return client.post("/api/auth/password/reset-request", json={"email": email})


# ── 1. 꼴이 어긋난 주소는 400 · 메일 0통 ─────────────────────────────────────
class TestMalformedBlocked:
    @pytest.mark.parametrize("bad", MALFORMED)
    def test_malformed_email_is_400_and_no_mail(self, client, SessionLocal, mail_box, bad):
        _mk(SessionLocal)
        r = _request(client, bad)
        assert r.status_code == 400, f"{bad!r} 가 통과했다 — 고객은 안 오는 메일을 기다린다"
        detail = r.json()["detail"]
        assert lead_spam_guard.EMAIL_FORMAT_NOTICE in detail
        assert _RESET_EMAIL_WHY_NOTICE in detail
        assert mail_box["codes"] == []

    def test_blank_is_the_app_sentence(self, client, SessionLocal, mail_box):
        """★빈 칸 문장은 앱이 쓰는 그 글자다★ (새 어휘 0단어)"""
        _mk(SessionLocal)
        for blank in ("", "   "):
            r = _request(client, blank)
            assert r.status_code == 400
            assert r.json()["detail"] == _RESET_EMAIL_BLANK_FAULT
        assert mail_box["codes"] == []

    def test_too_long_says_the_limit(self, client, SessionLocal, mail_box):
        """101자 주소는 `users.email`(String(100)) 에 ★존재할 수 없다★."""
        _mk(SessionLocal)
        long_email = "h" * (lead_spam_guard.EMAIL_MAX_LEN - 9) + "@alpha.com"
        assert len(long_email) > lead_spam_guard.EMAIL_MAX_LEN
        r = _request(client, long_email)
        assert r.status_code == 400
        detail = r.json()["detail"]
        assert lead_spam_guard.EMAIL_TOO_LONG_NOTICE in detail
        assert _RESET_EMAIL_WHY_NOTICE in detail
        assert mail_box["codes"] == []

    def test_malformed_does_not_wipe_a_live_code(self, client, SessionLocal, mail_box):
        """★진행 중인 코드를 0번 건드린다★ — 앞문이 DB 조회 전에 선다."""
        uid = _mk(SessionLocal)
        s = SessionLocal()
        try:
            u = s.query(User).filter(User.id == uid).first()
            u.reset_code_hash = get_password_hash("123456")
            u.reset_code_expires = datetime.now(timezone.utc) + timedelta(minutes=10)
            s.commit()
            before = u.reset_code_hash
        finally:
            s.close()

        assert _request(client, "hong@gmail..com").status_code == 400

        s = SessionLocal()
        try:
            u = s.query(User).filter(User.id == uid).first()
            assert u.reset_code_hash == before
        finally:
            s.close()


# ── 2. 멀쩡한 주소는 종전 그대로 (enumeration 0 증가) ────────────────────────
class TestWellFormedUnchanged:
    def test_registered_and_unknown_are_identical(self, client, SessionLocal, mail_box):
        _mk(SessionLocal, email="real@alpha.com")
        r_ok = _request(client, "real@alpha.com")
        r_no = _request(client, "ghost@alpha.com")
        assert r_ok.status_code == r_no.status_code == 200
        assert r_ok.json() == r_no.json()        # enumeration 0 증가
        assert len(mail_box["codes"]) == 1        # 없는 주소로는 0통

    @pytest.mark.parametrize("good", WELL_FORMED)
    def test_well_formed_passes(self, client, SessionLocal, mail_box, good):
        """오타 도메인·자리채움 주소는 ★막지 않는다★ — 형식은 맞다(§178)."""
        _mk(SessionLocal)
        assert _request(client, good).status_code == 200

    def test_case_and_space_still_find_the_user(self, client, SessionLocal, mail_box):
        """대소문자·앞뒤 공백은 종전 그대로 찾는다 (조각 ᵈʳᵛ-ᵖʷʳˢᵗᵉᵐᵃⁱˡ)."""
        _mk(SessionLocal, email="Hong@Alpha.com")
        r = _request(client, "  hong@alpha.com  ")
        assert r.status_code == 200
        assert len(mail_box["codes"]) == 1


# ── 3. 잣대가 한 벌이다 ──────────────────────────────────────────────────────
class TestOneRule:
    @pytest.mark.parametrize("value", MALFORMED + WELL_FORMED)
    def test_verdict_matches_product_rule(self, value):
        """★두 벌이 되는 것을 막는다★ — 판정은 `lead_spam_guard.email_ok` 하나다."""
        assert (_reset_email_fault(value) is None) is lead_spam_guard.email_ok(value)

    def test_blank_is_a_fault_not_a_pass(self):
        for blank in ("", "   ", None):
            assert _reset_email_fault(blank) == _RESET_EMAIL_BLANK_FAULT


# ── 4. 글자 어긋남 (PC 앱 소스를 읽어 견준다) ───────────────────────────────
_PC_RULE = (
    Path(__file__).resolve().parents[2]
    / "alpha-desktop" / "src" / "lib" / "passwordResetEmailRule.ts"
)


class TestWordingMatchesApp:
    def test_pc_rule_source_exists(self):
        assert _PC_RULE.exists(), f"PC 한 벌이 없다: {_PC_RULE}"

    def test_why_sentence_is_the_app_sentence(self):
        """★새 어휘 0단어★ — PC `RESET_EMAIL_WHY_NOTICE` 와 글자까지 같다."""
        src = _PC_RULE.read_text(encoding="utf-8")
        m = re.search(r"RESET_EMAIL_WHY_NOTICE\s*=\s*'([^']+)'", src)
        assert m, "PC 한 벌에서 그 상수를 못 찾았다"
        assert _RESET_EMAIL_WHY_NOTICE == m.group(1)

    def test_blank_sentence_is_the_app_sentence(self):
        """★새 어휘 0단어★ — PC `RESET_EMAIL_BLANK_FAULT` 와 글자까지 같다."""
        src = _PC_RULE.read_text(encoding="utf-8")
        m = re.search(r"RESET_EMAIL_BLANK_FAULT\s*=\s*'([^']+)'", src)
        assert m, "PC 한 벌에서 그 상수를 못 찾았다"
        assert _RESET_EMAIL_BLANK_FAULT == m.group(1)


# ── 5. ★②확정에도 같은 앞문이 섰다 (2026-10-17 · 조각 `ᵈʳᵛ-ʳˢᵗᵉᵐᶜᶠᵐ`)★ ─────────
#   ①요청은 2026-10-16 부터 이 앞문을 갖는데 ②확정은 ★그 문이 0개★ 였다 —
#   `hong@gmail..com` 이 들어오면 조용히 `resolve_user_by_email` 로 가
#   `user is None` 으로 떨어져 「재설정 코드가 올바르지 않거나 만료되었습니다」 를
#   냈다. ⟪주소를 한 글자 잘못 쳤을 뿐⟫ 인 고객은 그 말을 「코드가 잘못 왔다」 로
#   읽고 코드를 다시 요청하기를 되풀이한다 — 그 길로는 ★영영 못 바꾼다★.
#   (휴대폰 ②확인의 같은 병은 `6bbfe9012` 가 같은 모양으로 꿰맸다.)
_GENERIC_CONFIRM_FAIL = "재설정 코드가 올바르지 않거나 만료되었습니다."


def _confirm(client, email, code="123456", new_password="brandnew"):
    return client.post(
        "/api/auth/password/reset-confirm",
        json={"email": email, "code": code, "new_password": new_password},
    )


def _issue(SessionLocal, uid, code="654321", minutes=10, attempts=0):
    s = SessionLocal()
    try:
        u = s.query(User).filter(User.id == uid).first()
        u.reset_code_hash = get_password_hash(code)
        u.reset_code_expires = datetime.now(timezone.utc) + timedelta(minutes=minutes)
        u.reset_attempts = attempts
        s.commit()
    finally:
        s.close()


class TestConfirmMalformedBlocked:
    @pytest.mark.parametrize("bad", MALFORMED)
    def test_malformed_email_gets_the_shape_sentence(self, client, SessionLocal, bad):
        """★종전엔 「코드가 올바르지 않거나 만료」 였다★ — 주소 탓이라고 말한다."""
        _mk(SessionLocal)
        r = _confirm(client, bad)
        assert r.status_code == 400
        detail = r.json()["detail"]
        assert lead_spam_guard.EMAIL_FORMAT_NOTICE in detail, (
            f"{bad!r} 가 아직 ⟪코드 탓⟫ 으로 돌아온다: {detail!r}"
        )
        assert _RESET_EMAIL_WHY_NOTICE in detail
        assert detail != _GENERIC_CONFIRM_FAIL

    def test_blank_is_the_app_sentence(self, client, SessionLocal):
        _mk(SessionLocal)
        for blank in ("", "   "):
            r = _confirm(client, blank)
            assert r.status_code == 400
            assert r.json()["detail"] == _RESET_EMAIL_BLANK_FAULT

    def test_too_long_says_the_limit(self, client, SessionLocal):
        """101자 주소는 `users.email`(String(100)) 에 ★존재할 수 없다★."""
        _mk(SessionLocal)
        long_email = "h" * (lead_spam_guard.EMAIL_MAX_LEN - 9) + "@alpha.com"
        assert len(long_email) > lead_spam_guard.EMAIL_MAX_LEN
        r = _confirm(client, long_email)
        assert r.status_code == 400
        detail = r.json()["detail"]
        assert lead_spam_guard.EMAIL_TOO_LONG_NOTICE in detail
        assert _RESET_EMAIL_WHY_NOTICE in detail

    def test_code_shape_gate_still_comes_first(self, client, SessionLocal):
        """★차례를 안 바꿨다★ 꼴이 어긋난 코드는 종전 그대로 코드 문장이다."""
        _mk(SessionLocal)
        r = _confirm(client, "hong@gmail..com", code="12")
        assert r.status_code == 400
        assert r.json()["detail"] == _EMAIL_CODE_SHAPE_FAULT


class TestConfirmEnumerationUnchanged:
    """★막는 것은 ⟪꼴⟫ 뿐이다 — 등록 여부는 여전히 말하지 않는다★"""

    @pytest.mark.parametrize("good", WELL_FORMED)
    def test_well_formed_unregistered_is_the_old_sentence(self, client, SessionLocal, good):
        _mk(SessionLocal, email="a@alpha.com")
        r = _confirm(client, good if good != "a@alpha.com" else "ghost@alpha.com")
        assert r.status_code == 400
        assert r.json()["detail"] == _GENERIC_CONFIRM_FAIL, (
            "꼴이 멀쩡한 주소의 문장이 바뀌면 ⟪등록 여부⟫ 가 새는 쪽으로 간다"
        )

    def test_registered_without_a_code_is_the_same_sentence(self, client, SessionLocal):
        """등록된 주소 · 발급 0건 ⇒ 미등록과 ★같은 400·같은 문장★ (종전 그대로)."""
        _mk(SessionLocal, email="np@alpha.com")
        r = _confirm(client, "np@alpha.com")
        assert r.status_code == 400
        assert r.json()["detail"] == _GENERIC_CONFIRM_FAIL


class TestConfirmCostsNothing:
    """★남은 기회를 깎지 않고 진행 중인 코드를 0번 건드린다★"""

    def test_malformed_does_not_burn_an_attempt(self, client, SessionLocal):
        uid = _mk(SessionLocal, email="live@alpha.com")
        _issue(SessionLocal, uid, code="654321")
        for bad in MALFORMED:
            assert _confirm(client, bad).status_code == 400
        s = SessionLocal()
        try:
            u = s.query(User).filter(User.id == uid).first()
            assert (u.reset_attempts or 0) == 0, "꼴 탓인 회가 남은 기회를 깎았다"
            assert u.reset_code_hash is not None, "진행 중인 코드가 지워졌다"
        finally:
            s.close()

    def test_well_formed_code_still_changes_the_password(self, client, SessionLocal):
        """★꼴이 멀쩡한 회는 한 글자도 안 바뀐다★ — 정상 확정은 종전처럼 통과한다."""
        from app.core.security import verify_password

        uid = _mk(SessionLocal, email="ok@alpha.com", password="oldpass")
        _issue(SessionLocal, uid, code="654321")
        r = _confirm(client, "ok@alpha.com", code="654321", new_password="brandnew")
        assert r.status_code == 200, r.text
        s = SessionLocal()
        try:
            u = s.query(User).filter(User.id == uid).first()
            assert verify_password("brandnew", u.hashed_password)
            assert u.reset_code_hash is None
            assert (u.reset_attempts or 0) == 0
        finally:
            s.close()

    def test_wrong_code_on_a_good_address_still_burns_one(self, client, SessionLocal):
        """★추측은 종전과 같이 깎인다★ (이 앞문이 지키는 것은 꼴뿐이다)."""
        uid = _mk(SessionLocal, email="guess@alpha.com")
        _issue(SessionLocal, uid, code="654321")
        assert _confirm(client, "guess@alpha.com", code="999999").status_code == 400
        s = SessionLocal()
        try:
            u = s.query(User).filter(User.id == uid).first()
            assert u.reset_attempts == 1
        finally:
            s.close()


class TestConfirmSharesTheOneRule:
    """★새 잣대 0개 — ①요청과 ⟪같은 한 벌⟫ 을 부른다★"""

    def test_route_source_calls_the_same_helper(self):
        src = (
            Path(__file__).resolve().parents[1]
            / "app" / "api" / "routes" / "password_reset.py"
        ).read_text(encoding="utf-8")
        m = re.search(
            r"def reset_confirm\(.*?\n(?=@router)", src, re.S
        )
        assert m, "`reset_confirm` 본문을 못 찾았다"
        body = m.group(0)
        assert "_reset_email_fault(email)" in body, (
            "②확정이 ①요청의 한 벌을 안 부른다 — 사본이 생기면 두 창이 갈라진다"
        )
        # 앞문은 `resolve_user_by_email` ★앞★ 이어야 한다 — 계정을 0번 본다(enumeration).
        assert body.index("_reset_email_fault(email)") < body.index(
            "resolve_user_by_email(db, email)"
        ), "앞문이 DB 조회 뒤로 내려갔다 — 계정을 보고 나서 거절한다"

    def test_max_attempts_is_still_five(self):
        """이 조각은 잠금 수를 0개 바꿨다."""
        assert MAX_RESET_ATTEMPTS == 5
