# -*- coding: utf-8 -*-
"""무료체험 신청이 «닿지 않는 이메일» 을 받아 주지 않는가 — 조각 ᵈʳᵛ-ᵗʳˡᵉᵐᵃˡᶠ (2026-10-01).

★고친 결함(소스로 셌다 · 추측 0건)★ `POST /api/v1/trial/register` 의 `email` 은
`Optional[str]` 이었고 **검사가 한 줄도 없었다**. 저장소 전체에 `EmailStr` 도 이메일
정규식도 **0곳**이었다(`grep -rn "EmailStr|email_regex|is_valid_email" alpha-backend/app`).
그래서 고객이 `@` 를 빠뜨리거나(`hong.gmail.com`) 도메인을 덜 치면(`hong@gmail`)
**그 글자가 그대로 계정의 이메일**이 됐다. 그 계정은 ::
  · 아이디를 알려 주는 환영 메일이 **없는 주소로** 나간다(`send_welcome_notification`).
    무료체험 고객은 아이디를 고른 적이 없다 — `_generate_username` 이 지어 준다.
    그 편지가 아이디를 볼 **유일한 자리**다.
  · 이메일 로그인(`eff8c4297` · `resolve_login_user`)은 입력에 `@` 가 있을 때만 이메일로
    찾으므로, `@` 없이 저장된 주소는 **영원히 못 찾는다**.
  · 이메일로 비밀번호 재설정(`da233ea78`)도 같은 이유로 안 닿는다.
  → 즉 **돌아올 길이 0개**인 계정이다. 앞 조각(`4a3e28695`)이 「고객이 적은 주소를
    삼키지 않는다」를 지켰는데, 그 주소가 애초에 닿지 않으면 결과가 같다.

★화면도 못 막았다★ `alpha-web-trading/src/components/FreeTrialForm.tsx` 에는
`<form>` 이 **0개**다(제출이 `<button onClick>`). 브라우저는 폼 제출 때만
`<input type="email">` 을 보므로 그 검사는 **한 번도 돌지 않았다**.

★새로 막히는 «멀쩡한 주소» 가 0건이다★ 배달 가능성을 판정하지 않는다 — 오타 도메인
(`gmail.con`)은 통과한다. `@` 가 하나이고 앞뒤가 비어 있지 않고 도메인에 점이 있고
끝이 글자 두 자 이상인가, 그리고 `User.email` 컬럼(`String(100)`)에 들어가는가만 본다.
비워 두고 신청하는 길도 종전 그대로다.
"""
from unittest.mock import patch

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


PAYLOAD = {
    "full_name": "홍길동",
    "investment_amount": "500만원",
    "phone": "010-7777-0303",
    "broker": "키움증권",
}


def _register(client, **overrides):
    """신청 한 번. 바깥으로 나가는 것(텔레그램·메일·푸시)은 전부 막는다."""
    body = dict(PAYLOAD, **overrides)
    with patch("app.api.routes.trial.send_trial_alert"), patch(
        "app.services.notification_service._sendgrid_send", return_value=True
    ) as sendgrid, patch(
        "app.services.notification_service._fcm_push", return_value=1
    ):
        resp = client.post("/api/v1/trial/register", json=body)
    return resp, sendgrid


# ── 순수 판정 ─────────────────────────────────────────────────────────────
class Test판정:
    """★서버가 «보낼 수 있는 주소» 와 «없는 주소» 를 가르는가★"""

    @pytest.mark.parametrize("value", [
        "hong@gmail.com",
        "Hong@Example.co.kr",
        "a@b.io",
        "hong.gil.dong+finq@naver.com",
        "hong_123@my-domain.example.com",
        "  hong@gmail.com  ",          # 앞뒤 공백은 털어서 받는다
        "01012345678@trial.alpha.local",  # 서버가 짓는 더미 주소도 통과해야 한다
        "hong@gmail.con",              # ★오타 도메인은 일부러 통과시킨다★
    ])
    def test_멀쩡한_주소는_통과한다(self, value):
        assert lead_spam_guard.email_ok(value) is True

    @pytest.mark.parametrize("value", [
        "hong.gmail.com",   # @ 를 빠뜨림 — 이메일 로그인이 영원히 못 찾는 모양
        "hong@",            # 도메인 없음
        "hong@gmail",       # 점이 없음
        "@gmail.com",       # 로컬부 없음
        "hong @gmail.com",  # 공백
        "hong@gmail..com",
        "hong@-gmail.com",
        "hong@gmail.c",     # TLD 한 글자
        "hong@@gmail.com",
        "",
        "   ",
        None,
        12345,
    ])
    def test_닿지_않는_글자는_막는다(self, value):
        assert lead_spam_guard.email_ok(value) is False

    def test_컬럼_길이를_넘으면_막는다(self):
        # `User.email` 은 String(100) — 넘으면 저장 단계에서 DB 가 터진다.
        assert lead_spam_guard.EMAIL_MAX_LEN == 100
        exact = "x" * (lead_spam_guard.EMAIL_MAX_LEN - 7) + "@ab.com"
        assert len(exact) == lead_spam_guard.EMAIL_MAX_LEN
        assert lead_spam_guard.email_ok(exact) is True
        assert lead_spam_guard.email_ok("x" + exact) is False


# ── 라우트 ────────────────────────────────────────────────────────────────
class Test신청:
    """★이 클래스가 못박는 것 — «돌아올 길 0개» 인 계정이 만들어지지 않는다★"""

    def test_이메일에_골뱅이가_없으면_거절하고_이유를_말한다(self, client_and_session):
        client, SessionLocal = client_and_session

        resp, sendgrid = _register(client, email="hong.gmail.com")

        assert resp.status_code == 422, resp.text
        detail = resp.json()["detail"]
        assert "example@email.com" in detail            # 무엇을 적어야 하는지
        assert "로그인" in detail and "비밀번호 찾기" in detail  # 왜 중요한지
        assert sendgrid.call_count == 0

    def test_거절한_회에_계정이_만들어지지_않는다(self, client_and_session):
        client, SessionLocal = client_and_session

        _register(client, email="hong@gmail")

        db = SessionLocal()
        try:
            assert db.query(User).count() == 0, "거절했는데 계정이 생겼다"
        finally:
            db.close()

    def test_너무_긴_주소는_서버오류가_아니라_읽을_수_있는_말로_돌려준다(self, client_and_session):
        client, _ = client_and_session

        resp, _sendgrid = _register(client, email="x" * 200 + "@example.com")

        assert resp.status_code == 422, resp.text
        assert "100자" in resp.json()["detail"]

    def test_멀쩡한_주소는_종전처럼_접수되고_그대로_저장된다(self, client_and_session):
        client, SessionLocal = client_and_session

        resp, _sendgrid = _register(client, email="  Hong@Example.com  ")

        assert resp.status_code == 200, resp.text
        db = SessionLocal()
        try:
            user = db.query(User).filter(User.id == resp.json()["user_id"]).one()
            # ★앞뒤 공백을 턴 한 벌★ 공백째 저장되면 나중에 고객이 같은 주소를
            #  공백 없이 쳐도 이메일 로그인이 못 찾는다.
            assert user.email == "Hong@Example.com"
        finally:
            db.close()

    def test_비워_두고_신청하는_길은_종전_그대로다(self, client_and_session):
        client, SessionLocal = client_and_session

        resp, _sendgrid = _register(client)  # email 칸 자체가 없다

        assert resp.status_code == 200, resp.text
        db = SessionLocal()
        try:
            user = db.query(User).filter(User.id == resp.json()["user_id"]).one()
            assert user.email.endswith("@trial.alpha.local")
        finally:
            db.close()

    def test_공백만_친_회도_비운_것으로_본다(self, client_and_session):
        # 랜딩 모달은 `form.email || undefined` 라 공백을 턴 적이 없다 —
        # 그 회를 422 로 나무라지 않고 종전처럼 더미 주소 길로 보낸다.
        client, SessionLocal = client_and_session

        resp, _sendgrid = _register(client, email="   ")

        assert resp.status_code == 200, resp.text
        db = SessionLocal()
        try:
            user = db.query(User).filter(User.id == resp.json()["user_id"]).one()
            assert user.email.endswith("@trial.alpha.local")
        finally:
            db.close()
