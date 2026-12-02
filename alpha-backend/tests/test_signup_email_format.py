# -*- coding: utf-8 -*-
"""회원가입이 «닿지 않는 이메일» 을 받아 계정에 박지 않는가 — 조각 ᵈʳᵛ-ʳᵉᵍᵉᵐᵃˡᶠ (2026-10-01).

★고친 결함(소스로 셌다 · 추측 0건)★ 앞 조각(`706bdc636`)은 **홈페이지 무료체험**
(`POST /api/v1/trial/register`) 한 경로만 막았다. 같은 구멍이 **가입 경로 둘**에 그대로
남아 있었다 — 그 조각이 BACKLOG 에 「★근거 있는 별도 조각이다★」로 적어 둔 것이다 ::
  · `POST /api/auth/register` (일반 회원가입) — `UserRegister.email` 은 그냥 `str` 이고
    검사가 **0줄**이다.
  · `POST /api/auth/trial-signup` (앱·PC 프로그램의 7일 무료체험) — 같은 `register_user()`
    를 지나므로 같은 구멍이었다.
그래서 `hong.gmail.com`(`@` 빠뜨림)·`hong@gmail`(도메인 덜 침)·앞뒤 공백이 붙은 주소가
**그대로 `User.email`** 이 됐다. 그 칸은 `unique·nullable=False` 라 **영구**다.

★고객이 무엇을 잃었나 — 무료체험과 다르다★ 이 두 경로의 고객은 아이디와 비밀번호를
**직접 정한다**. 그러니 «지금»은 들어올 수 있다. **잊은 뒤**가 문제다 ::
  · 비밀번호 재설정 메일이 이 주소로만 간다 → 안 닿으면 재설정이 불가능하다.
  · 이메일 인증(`issue_verification`)도 이 주소로 간다 → 영원히 미인증이다.
  · 이메일 로그인(`resolve_login_user`)은 입력에 `@` 가 있을 때만 이메일로 찾으므로
    `@` 없이 저장된 주소는 못 찾는다.
  → **비밀번호를 잊은 순간 돌아올 길이 0개**다.

★한 자리에서 막는다 — 새 라우트 0개 · 새 정책 0벌★ 두 경로가 **둘 다** 지나는
`auth_service.register_user()` 에서, 무료체험이 이미 쓰는 같은 판정
(`lead_spam_guard.enforce_email`)을 부른다. 이유 한 줄만 가입용으로 바꾼다.

★새로 막히는 «멀쩡한 가입» 이 0건이다 — 세고 나서 적는다★
  · 배달 가능성을 판정하지 않는다. 오타 도메인(`gmail.con`)은 **일부러 통과**한다.
  · 앱 무료체험에서 **이메일을 비우고** 가입하는 길은 종전 그대로다(서버가 더미를 짓는다).
  · 그 더미가 새 검사에 걸리지 않는다 — 아이디에 공백·`@` 가 있어도 통과한다
    (`auth.py` 가 그 회에 휴대폰 숫자로 짓는다. `trial.py:440` 과 같은 방식).
"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.models.models import User
from app.services import lead_spam_guard


@pytest.fixture
def client_and_session():
    import main  # noqa: F401  (모든 모델이 Base.metadata 에 등록되게)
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
    yield TestClient(app), TestingSessionLocal
    app.dependency_overrides.clear()
    db_module.engine = original_engine
    db_module.SessionLocal = original_sessionlocal
    db_module.Base.metadata.drop_all(bind=test_engine)


def _emails(SessionLocal):
    db = SessionLocal()
    try:
        return [u.email for u in db.query(User).all()]
    finally:
        db.close()


# ── 일반 회원가입 (`POST /api/auth/register`) ──────────────────────────────
class Test일반가입:
    """★고객이 직접 적은 주소가 닿지 않는 글자면 계정을 만들지 않는가★"""

    @pytest.mark.parametrize("value", [
        "hong.gmail.com",      # @ 를 빠뜨렸다 — 가장 흔하다
        "hong@gmail",          # 도메인을 덜 쳤다
        "hong@gmail.",         # 점으로 끝났다
        "@gmail.com",          # 앞이 비었다
        "hong@@gmail.com",     # @ 가 둘이다
        "hong gil@gmail.com",  # 가운데 공백
        "hong@gmail.c",        # 끝이 한 글자
        "그냥이름",              # @ 가 없다
    ])
    def test_닿지_않는_주소는_422_고_계정이_안_생긴다(self, client_and_session, value):
        client, SessionLocal = client_and_session
        resp = client.post("/api/auth/register", json={
            "username": "hong1234", "email": value, "password": "pw1234",
            "full_name": "홍길동",
        })
        assert resp.status_code == 422, resp.text
        # ★계정이 «반쯤» 생기지 않는다 — 판정이 첫 줄이다★
        assert _emails(SessionLocal) == []

    def test_422_는_이유와_쓰임새를_함께_적는다(self, client_and_session):
        client, _ = client_and_session
        resp = client.post("/api/auth/register", json={
            "username": "hong1234", "email": "hong.gmail.com", "password": "pw1234",
        })
        detail = resp.json()["detail"]
        assert lead_spam_guard.EMAIL_FORMAT_NOTICE in detail
        # ★가입은 «아이디 안내 메일» 이 아니라 «비밀번호 찾기» 가 이유다★
        assert lead_spam_guard.EMAIL_WHY_SIGNUP_NOTICE in detail
        assert "비밀번호" in detail

    def test_100자를_넘으면_서버오류가_아니라_이유를_받는다(self, client_and_session):
        client, SessionLocal = client_and_session
        long_email = "h" * 95 + "@gmail.com"   # 105자 — User.email 은 String(100)
        assert len(long_email) > lead_spam_guard.EMAIL_MAX_LEN
        resp = client.post("/api/auth/register", json={
            "username": "hong1234", "email": long_email, "password": "pw1234",
        })
        assert resp.status_code == 422, resp.text
        assert lead_spam_guard.EMAIL_TOO_LONG_NOTICE in resp.json()["detail"]
        assert _emails(SessionLocal) == []

    @pytest.mark.parametrize("value", [
        "hong@gmail.com",
        "Hong@Example.co.kr",
        "hong.gil.dong+finq@naver.com",
        "hong_123@my-domain.example.com",
        "hong@gmail.con",      # ★오타 도메인은 일부러 통과시킨다★
    ])
    def test_멀쩡한_주소는_종전처럼_가입된다(self, client_and_session, value):
        client, SessionLocal = client_and_session
        resp = client.post("/api/auth/register", json={
            "username": "hong1234", "email": value, "password": "pw1234",
            "full_name": "홍길동",
        })
        assert resp.status_code == 200, resp.text
        assert resp.json()["access_token"]
        assert _emails(SessionLocal) == [value]

    def test_앞뒤_공백은_털어서_저장한다(self, client_and_session):
        """★왜 — 공백째 저장되면 나중에 같은 주소를 공백 없이 쳐도 이메일 로그인이
        못 찾는다(`resolve_login_user` 는 적힌 그대로 → 소문자 순이다)★"""
        client, SessionLocal = client_and_session
        resp = client.post("/api/auth/register", json={
            "username": "hong1234", "email": "  hong@gmail.com  ", "password": "pw1234",
        })
        assert resp.status_code == 200, resp.text
        assert _emails(SessionLocal) == ["hong@gmail.com"]

    def test_공백_차이로_한_사람에게_계정이_둘_생기지_않는다(self, client_and_session):
        client, SessionLocal = client_and_session
        first = client.post("/api/auth/register", json={
            "username": "hong1234", "email": "hong@gmail.com", "password": "pw1234",
        })
        assert first.status_code == 200, first.text
        second = client.post("/api/auth/register", json={
            "username": "hong5678", "email": " hong@gmail.com ", "password": "pw1234",
        })
        assert second.status_code == 400, second.text
        assert "이메일" in second.json()["detail"]
        assert _emails(SessionLocal) == ["hong@gmail.com"]


# ── 앱·PC 프로그램의 7일 무료체험 (`POST /api/auth/trial-signup`) ───────────
TRIAL = {
    "full_name": "홍길동",
    "phone": "010-7777-0303",
    "username": "hong1234",
    "password": "pw1234",
    "consent": True,
}


class Test앱무료체험가입:
    """★같은 `register_user()` 를 지나므로 같은 한 벌이 여기도 걸린다★"""

    def test_닿지_않는_주소는_422_고_계정이_안_생긴다(self, client_and_session):
        client, SessionLocal = client_and_session
        resp = client.post("/api/auth/trial-signup",
                           json=dict(TRIAL, email="hong.gmail.com"))
        assert resp.status_code == 422, resp.text
        assert lead_spam_guard.EMAIL_WHY_SIGNUP_NOTICE in resp.json()["detail"]
        assert _emails(SessionLocal) == []

    def test_이메일을_비우고_가입하는_길은_종전_그대로다(self, client_and_session):
        """★이 칸은 선택이다 — 422 로 나무라지 않는다★"""
        client, SessionLocal = client_and_session
        resp = client.post("/api/auth/trial-signup", json=dict(TRIAL))
        assert resp.status_code == 200, resp.text
        assert _emails(SessionLocal) == ["hong1234@trial.alpha-system.local"]

    @pytest.mark.parametrize("blank", ["", "   "])
    def test_공백만_친_이메일도_더미로_간다(self, client_and_session, blank):
        client, SessionLocal = client_and_session
        resp = client.post("/api/auth/trial-signup", json=dict(TRIAL, email=blank))
        assert resp.status_code == 200, resp.text
        assert _emails(SessionLocal) == ["hong1234@trial.alpha-system.local"]

    def test_아이디에_공백이_있어도_종전처럼_가입된다(self, client_and_session):
        """★새로 막히는 가입 0건 — 아이디 글자 제약은 「4자 이상」 한 줄뿐이다★
        종전에는 `hong gil@trial.alpha-system.local` 이 그대로 저장됐다. 그 글자는
        새 검사에 걸리므로, 그 회에는 휴대폰 숫자로 짓는다."""
        client, SessionLocal = client_and_session
        resp = client.post("/api/auth/trial-signup",
                           json=dict(TRIAL, username="hong gil"))
        assert resp.status_code == 200, resp.text
        assert _emails(SessionLocal) == ["01077770303@trial.alpha-system.local"]

    def test_고객이_적은_멀쩡한_주소는_그대로_저장된다(self, client_and_session):
        client, SessionLocal = client_and_session
        resp = client.post("/api/auth/trial-signup",
                           json=dict(TRIAL, email="  hong@gmail.com "))
        assert resp.status_code == 200, resp.text
        assert _emails(SessionLocal) == ["hong@gmail.com"]


# ── 서버가 짓는 더미 주소는 무엇이든 이 검사를 통과해야 한다 ─────────────────
class Test서버가_짓는_더미:
    @pytest.mark.parametrize("value", [
        "hong1234@trial.alpha-system.local",   # auth.py (앱 무료체험)
        "01012345678@trial.alpha.local",       # trial.py (홈페이지 무료체험)
        "01012345678_홍길동12345@trial.alpha.local",
    ])
    def test_더미도_통과한다(self, value):
        assert lead_spam_guard.email_ok(value) is True
