# -*- coding: utf-8 -*-
"""무료체험 신청이 «고객이 적은 이메일» 을 지키는가 — 조각 ᵈʳᵛ-ᵗʳˡᵉᵐᵈᵘᵖ (2026-10-01).

★고친 결함(소스로 셌다 · 추측 0건)★ `POST /api/v1/trial/register` 는 이메일이 부딪힌
회에 **무조건** 주소를 `…@trial.alpha.local` 로 바꿔 계정을 만들었다
(종전 `trial.py` — `if db.query(User).filter(User.email == email).first():`).
그 분기는 **전화번호로 지은 더미 주소**를 위해 쓴 것인데(그건 잃을 것이 없다),
고객이 **직접 타이핑한 진짜 주소**까지 같이 삼켰다. 그러면 ::
  · 환영 메일이 **닿지 않는 주소**로 나간다(`send_welcome_notification(email=email)`).
    그 편지는 `ᵈʳᵛ-ᵗʳˡⁱᵈ` 가 **서버가 지어 준 아이디를 알려 주려고** 만든 것이다.
  · 이메일 로그인(`eff8c4297`)도 못 구한다 — 고객의 진짜 주소는 **먼저 있던 계정**을
    가리킨다. 새 계정에는 닿지 않는다.
  · 이메일 비밀번호 재설정(`da233ea78`)도 같은 이유로 새 계정에 닿지 않는다.
  → 즉 그 고객은 **돌아올 길이 0개**인 계정을 받았다.

★새 정책을 짓지 않았다★ 「이미 사용 중인 이메일」 거절은 일반 회원가입이 이미 하는
일이고(`auth_service.register_user`), 이 라우트도 같은 사람의 두 번째 신청을
**전화번호로 이미 거절한다**. 그 규율을 이메일에도 **같은 눈**으로 적용했을 뿐이다.

★대소문자★ 종전 `User.email == email` 은 글자까지 같아야 걸렸다. 그래서
`Hong@Example.com` 이 있는데 `hong@example.com` 으로 신청하면 중복을 **못 보고**
계정이 둘로 갈렸고, 그 뒤 이메일 로그인·재설정은 둘 중 **아무 쪽이나** 집었다.
이제 `resolve_user_by_email`(로그인·재설정과 한 벌)로 센다.
"""
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.models.models import User
from app.core.security import get_password_hash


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
    "phone": "010-7777-0202",
    "broker": "키움증권",
    "email": "dup-trial@example.com",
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


def _seed_user(SessionLocal, *, username, email):
    db = SessionLocal()
    try:
        db.add(User(
            username=username,
            email=email,
            hashed_password=get_password_hash("pw123456"),
            full_name="먼저 있던 사람",
            is_active=True,
            is_admin=False,
        ))
        db.commit()
    finally:
        db.close()


class Test고객이_적은_주소가_바꿔치기되지_않는다:
    """★이 클래스가 못박는 것 — 진짜 주소는 «조용히» 버려지지 않는다★"""

    def test_이미_쓰는_이메일로_신청하면_거절하고_이유를_말한다(self, client_and_session):
        client, SessionLocal = client_and_session
        _seed_user(SessionLocal, username="firstone", email=PAYLOAD["email"])

        resp, sendgrid = _register(client)

        assert resp.status_code == 400, resp.text
        detail = resp.json()["detail"]
        # 고객이 «다음에 무엇을 할지» 를 읽을 수 있어야 한다.
        assert "이미" in detail and "이메일" in detail
        assert "로그인" in detail
        assert "비밀번호 찾기" in detail
        # 닿지 않는 주소로 메일을 보내지 않는다.
        assert sendgrid.call_count == 0

    def test_거절한_회에_계정이_만들어지지_않는다(self, client_and_session):
        client, SessionLocal = client_and_session
        _seed_user(SessionLocal, username="firstone", email=PAYLOAD["email"])

        _register(client)

        db = SessionLocal()
        try:
            assert db.query(User).count() == 1, "거절했는데 계정이 늘었다"
        finally:
            db.close()

    def test_대소문자만_달라도_같은_주소로_본다(self, client_and_session):
        """★종전에는 여기서 계정이 둘로 갈렸다★ 그 뒤 이메일 로그인은 아무 쪽이나 집었다."""
        client, SessionLocal = client_and_session
        _seed_user(SessionLocal, username="firstone", email="Hong@Example.com")

        resp, _ = _register(client, email="hong@example.com")

        assert resp.status_code == 400, resp.text
        db = SessionLocal()
        try:
            assert db.query(User).count() == 1
        finally:
            db.close()

    def test_어떤_회에도_진짜_주소가_trial_alpha_local_로_바뀌지_않는다(self, client_and_session):
        """★종전 결함의 핵심★ 신청이 성공하면 적은 주소가 **그대로** 저장된다."""
        client, SessionLocal = client_and_session

        resp, sendgrid = _register(client)

        assert resp.status_code == 200, resp.text
        db = SessionLocal()
        try:
            user = db.query(User).filter(User.email == PAYLOAD["email"]).first()
            assert user is not None, "고객이 적은 주소로 저장되지 않았다"
            assert not user.email.endswith("@trial.alpha.local")
        finally:
            db.close()
        # 환영 메일도 그 주소로 간다(아이디를 알려 주는 편지다).
        assert sendgrid.call_count == 1
        assert sendgrid.call_args.args[0] == PAYLOAD["email"]


class Test더미주소_갈래는_종전대로다:
    """★잃는 것이 0건임을 못박는다★ 이메일을 안 적은 신청은 한 줄도 안 바뀐다."""

    def test_이메일을_안_적으면_전화번호로_지은_주소로_만들어진다(self, client_and_session):
        client, SessionLocal = client_and_session

        resp, _ = _register(client, email=None)

        assert resp.status_code == 200, resp.text
        db = SessionLocal()
        try:
            user = db.query(User).filter(User.username.isnot(None)).first()
            assert user.email == "01077770202@trial.alpha.local"
        finally:
            db.close()

    def test_더미주소가_부딪히면_종전대로_비켜_준다(self, client_and_session):
        """더미끼리 부딪힌 회는 **거절하지 않는다** — 잃을 진짜 주소가 없다."""
        client, SessionLocal = client_and_session
        _seed_user(SessionLocal, username="firstone", email="01077770202@trial.alpha.local")

        resp, _ = _register(client, email=None)

        assert resp.status_code == 200, resp.text
        db = SessionLocal()
        try:
            made = db.query(User).filter(User.username != "firstone").first()
            assert made is not None, "더미 충돌인데 신청이 거절됐다"
            assert made.email.endswith("@trial.alpha.local")
            assert made.email != "01077770202@trial.alpha.local"
        finally:
            db.close()
