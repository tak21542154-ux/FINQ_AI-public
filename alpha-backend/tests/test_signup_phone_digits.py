r"""가입이 ⟪인증번호조차 받을 수 없는 번호⟫ 로 계정을 만들지 않는지
(2026-10-16 · 조각 ᵈʳᵛ-ˢᵘᵖʰᵈᵍᵗ ⑵ — 「백엔드 0파일」 로 남아 있던 자리).

★왜 이 시험이 필요한가★ `POST /api/auth/trial-signup` 의 번호 앞문은
`if not re.sub(r"\D", "", data.phone)` 한 줄이었다 — ⟪숫자 한 글자⟫ 면 지나갔다.
그렇게 들어온 「010」 세 글자는 그대로

  · `TrialRegistration.phone` ← SMS 비밀번호 재설정(`reset-by-phone`)의 ★대조원★
  · CRM `notes`·터치포인트의 연락처

에 박힌다. 그런데 ★같은 서버★ 의 `POST /api/auth/phone-verify/request` 는 그 번호를
`len < 10` 으로 400 거절한다. 즉 가입은 받아 주고 인증·복구는 영원히 거절하는
번호로 계정이 만들어졌고, 이 경로에서 이메일은 ★선택★ 이라 자리채움 주소
(`placeholder_email`)가 박히는 고객에게는 ★돌아올 문이 0개★ 였다.

폰(`72e31e779`)·PC(`88e6f6765`) 가입 창은 이미 10자리를 요구한다 — ★서버만 0회
세고 있었다★. 구버전 앱·직접 호출은 종전 구멍을 그대로 쓸 수 있었다.

★무엇을 ⟪안⟫ 바꿨는지도 센다(§178)★
  · 빈 칸 문장은 0글자 바뀜(「연락처를 입력해주세요.」)
  · 10자리 이상은 종전과 똑같이 통과 — ★형식은 판정하지 않는다★(011·016·02 그대로).
    형식 판정(`lead_spam_guard.enforce_phone` = `010-XXXX-XXXX` 강제)을 이 칸에
    들이면 하이픈 없이 치는 고객 전원이 막히므로 ★사람이 정할 몫★ 으로 둔다.
"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.routes import auth as auth_mod
from app.services import signup_idempotency as idem

PATH = "/api/auth/trial-signup"
VERIFY_PATH = "/api/auth/phone-verify/request"


@pytest.fixture
def client_and_session():
    """테스트마다 격리된 in-memory DB (test_trial_access_log.py 와 같은 틀)."""
    import main  # noqa: F401
    from main import app
    import app.db.database as db_module

    original_engine = db_module.engine
    original_sessionlocal = db_module.SessionLocal

    test_engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

    db_module.engine = test_engine
    db_module.SessionLocal = TestingSessionLocal
    db_module.Base.metadata.create_all(bind=test_engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    from app.db.database import get_db
    app.dependency_overrides[get_db] = override_get_db
    idem.reset()
    yield TestClient(app), TestingSessionLocal
    app.dependency_overrides.clear()
    idem.reset()
    db_module.engine = original_engine
    db_module.SessionLocal = original_sessionlocal
    db_module.Base.metadata.drop_all(bind=test_engine)


def _signup(client, phone, username):
    return client.post(PATH, json={
        "full_name": "홍길동", "phone": phone,
        "username": username, "password": "pw1234", "consent": True,
    })


def _user_count(SessionLocal):
    from app.models.models import User
    db = SessionLocal()
    try:
        return db.query(User).count()
    finally:
        db.close()


# ── ① 토막 번호는 막힌다 · ★계정이 안 생긴다★ ────────────────────────────────
@pytest.mark.parametrize("phone", [
    "0",            # 종전엔 지나갔다
    "010",          # 조각 제목의 그 세 글자
    "0101234",
    "010-123",
    "010-1234-56",   # 9자리 — 10자리에서 한 자 모자라다
])
def test_열자리_미만은_가입이_막히고_계정이_안_생긴다(client_and_session, phone):
    client, SessionLocal = client_and_session
    before = _user_count(SessionLocal)
    r = _signup(client, phone, "shorty01")
    assert r.status_code == 400, f"{phone!r} 가 그대로 가입됐다: {r.text}"
    assert r.json()["detail"] == auth_mod._PHONE_INVALID_DETAIL
    assert _user_count(SessionLocal) == before, (
        f"{phone!r} 로 거절했는데 User 행이 남았다 — 토막 번호 계정이 생긴다"
    )


# ── ② 10자리 이상은 ★종전 그대로★ 통과한다(형식은 보지 않는다) ──────────────
@pytest.mark.parametrize("phone,username", [
    ("01012345678", "okplain1"),       # 하이픈 없는 11자리
    ("010-1234-5678", "okhyphen1"),    # 하이픈 11자리
    ("0111234567", "okold011"),        # ★011 옛 번호 10자리★ — 막지 않는다
    ("0161234567", "okold016"),        # ★016★
    ("021234567890", "oklong12"),      # 12자리 — 자릿수 상한은 두지 않았다
])
def test_열자리_이상은_종전대로_가입된다(client_and_session, phone, username):
    client, _ = client_and_session
    r = _signup(client, phone, username)
    assert r.status_code == 200, f"{phone!r} 가 새로 막혔다: {r.text}"
    assert r.json().get("access_token")


def test_가입된_번호는_숫자만_남아_저장된다(client_and_session):
    """저장되는 값은 ★0글자 바뀜★ — 종전처럼 숫자만 남는다(SMS 재설정의 대조원)."""
    client, SessionLocal = client_and_session
    assert _signup(client, "010-1234-5678", "normstore").status_code == 200

    from app.models.models import TrialRegistration
    db = SessionLocal()
    try:
        reg = db.query(TrialRegistration).first()
        assert reg is not None, "가입이 TrialRegistration 을 안 남겼다"
        assert reg.phone == "01012345678"
    finally:
        db.close()


# ── ③ 빈 칸은 ★종전 문장 그대로★ ─────────────────────────────────────────────
@pytest.mark.parametrize("phone", ["", "   ", "---", "번호없음"])
def test_숫자가_0개인_칸은_종전_문장을_그대로_낸다(client_and_session, phone):
    client, _ = client_and_session
    r = _signup(client, phone, "emptyph1")
    assert r.status_code == 400
    assert r.json()["detail"] == "연락처를 입력해주세요.", (
        "빈 칸 문장이 바뀌었다 — 폰·PC 가 이 문장을 그대로 띄운다"
    )


# ── ④ 가입과 인증 발송이 ★같은 한 벌★ 을 쓴다 ───────────────────────────────
def test_두_경로의_잣대가_한_벌이다(client_and_session):
    """가입이 받는 번호 ⊆ 인증번호를 받을 수 있는 번호 — 갈리면 또 같은 구멍이 난다."""
    client, _ = client_and_session
    short = "010123"
    r_verify = client.post(VERIFY_PATH, json={"phone": short})
    r_signup = _signup(client, short, "samebar1")
    assert r_verify.status_code == 400 and r_signup.status_code == 400
    assert r_verify.json()["detail"] == r_signup.json()["detail"], (
        "같은 번호를 두 경로가 다른 문장으로 거절한다"
    )


def test_잣대값이_소스에_두_번_박혀_있지_않다():
    """숫자 `10` 이 두 자리에 박히면 한쪽만 고쳐져 또 갈린다 — 상수 한 벌만 센다."""
    import inspect
    src = inspect.getsource(auth_mod)
    assert auth_mod._PHONE_MIN_DIGITS == 10
    assert "len(phone) < 10" not in src, "인증 발송이 숫자를 다시 박아 두었다"
    assert src.count("_PHONE_MIN_DIGITS") >= 3, (
        "가입·인증 두 자리가 같은 상수를 부르는지 확인할 수 없다"
    )
