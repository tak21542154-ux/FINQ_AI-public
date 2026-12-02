"""무료체험 환영 알림이 **실제로 나가는지** 잰다.

Why(2026-09-19 · 근거 있는 시험이다):
`tests/test_trial.py` 는 여덟 자리에서 `send_welcome_notification` 을 통째로
`patch` 한다. 그래서 그 호출이 **함수 안으로 들어가지도 못하고** 있던 것을
아무도 못 봤다 — 호출부가 `investment_amount=`(그 함수에 없는 인자)를 넘기고
필수 인자 `email=` 을 빠뜨려 매번 `TypeError` 로 끝났고, 바로 아래
`except Exception: pass` 가 그것을 삼켰다. 결과는 환영 메일(라이센스 키)·푸시
**0통**, `TrialRegistration.welcome_sent` 영영 False.

그래서 이 파일은 `send_welcome_notification` 을 **패치하지 않는다.** 대신 그
함수가 마지막으로 두드리는 바깥(SendGrid·FCM)만 막고, 거기까지 **닿았는지**를
잰다.
"""

import pytest
from unittest.mock import patch, MagicMock
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool


@pytest.fixture
def client_and_session():
    """격리된 in-memory DB 를 쓰는 테스트 클라이언트 + 같은 DB 를 보는 세션 팩토리."""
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
    # engine 뿐 아니라 SessionLocal 도 복원한다(test_trial.py 픽스처와 같은 이유).
    db_module.engine = original_engine
    db_module.SessionLocal = original_sessionlocal
    db_module.Base.metadata.drop_all(bind=test_engine)


PAYLOAD = {
    "full_name": "홍길동",
    "investment_amount": "500만원",
    "phone": "010-7777-0101",
    "broker": "키움증권",
    "email": "trial-welcome@example.com",
}


def _register(client, **overrides):
    with patch("app.api.routes.trial.send_trial_alert"), patch(
        "app.services.notification_service._sendgrid_send", return_value=True
    ) as sendgrid, patch(
        "app.services.notification_service._fcm_push", return_value=1
    ) as fcm:
        resp = client.post("/api/v1/trial/register", json=dict(PAYLOAD, **overrides))
    return resp, sendgrid, fcm


class TestTrialWelcomeNotificationActuallyFires:
    def test_welcome_email_is_attempted_with_the_signup_email(self, client_and_session):
        client, _ = client_and_session
        resp, sendgrid, _ = _register(client)

        assert resp.status_code == 200, resp.text
        assert sendgrid.call_count == 1, "환영 메일이 한 통도 시도되지 않았다"
        to_email, subject, html = sendgrid.call_args.args
        assert to_email == PAYLOAD["email"]
        assert "핀큐AI" in subject
        # 고객이 이 메일에서 받아야 하는 것 — 라이센스 키.
        assert resp.json()["license_key"] in html

    def test_welcome_push_is_attempted_for_that_user(self, client_and_session):
        client, _ = client_and_session
        resp, _, fcm = _register(client, phone="010-7777-0102")

        assert resp.status_code == 200, resp.text
        assert fcm.call_count == 1, "환영 푸시가 한 통도 시도되지 않았다"
        user_id, title, body, _db = fcm.call_args.args
        assert user_id == resp.json()["user_id"]
        assert "핀큐AI" in title
        assert resp.json()["license_key"] in body

    def test_welcome_sent_is_recorded(self, client_and_session):
        client, SessionLocal = client_and_session
        resp, _, _ = _register(client, phone="010-7777-0103")
        assert resp.status_code == 200, resp.text

        from app.models.models import TrialRegistration

        db = SessionLocal()
        try:
            reg = (
                db.query(TrialRegistration)
                .filter(TrialRegistration.user_id == resp.json()["user_id"])
                .first()
            )
            assert reg is not None
            assert reg.welcome_sent is True
        finally:
            db.close()

    def test_registration_still_succeeds_when_the_mail_provider_fails(
        self, client_and_session
    ):
        """바깥이 죽어도 등록은 성공한다 — 종전 best-effort 규약 그대로."""
        client, _ = client_and_session
        with patch("app.api.routes.trial.send_trial_alert"), patch(
            "app.services.notification_service._sendgrid_send",
            side_effect=RuntimeError("sendgrid down"),
        ), patch("app.services.notification_service._fcm_push", return_value=0):
            resp = client.post(
                "/api/v1/trial/register", json=dict(PAYLOAD, phone="010-7777-0104")
            )
        assert resp.status_code == 200, resp.text
        assert "license_key" in resp.json()

    def test_email_is_the_dummy_address_when_the_form_omits_it(self, client_and_session):
        """이메일을 안 적은 신청도 «지어내지 않고» 그 계정의 주소 그대로 보낸다."""
        client, _ = client_and_session
        payload = {k: v for k, v in PAYLOAD.items() if k != "email"}
        payload["phone"] = "010-7777-0105"
        with patch("app.api.routes.trial.send_trial_alert"), patch(
            "app.services.notification_service._sendgrid_send", return_value=False
        ) as sendgrid, patch(
            "app.services.notification_service._fcm_push", return_value=0
        ):
            resp = client.post("/api/v1/trial/register", json=payload)

        assert resp.status_code == 200, resp.text
        assert sendgrid.call_count == 1
        assert sendgrid.call_args.args[0] == "01077770105@trial.alpha.local"


def test_call_site_binds_to_the_real_signature():
    """호출부가 넘기는 이름이 함수 시그니처에 실제로 있는지 — 패치 없이 못질한다."""
    import inspect

    from app.services.notification_service import send_welcome_notification

    params = inspect.signature(send_welcome_notification).parameters
    assert "email" in params, "환영 메일 수신자 인자가 사라졌다"
    assert "investment_amount" not in params

    mock_db = MagicMock()
    # 호출부(`trial.py`)가 쓰는 이름 그대로 — 어긋나면 여기서 TypeError 가 난다.
    inspect.signature(send_welcome_notification).bind(
        db=mock_db,
        user_id=1,
        full_name="홍길동",
        email="a@b.c",
        license_key="ALPHA-TEST",
        broker="키움증권",
        trial_end="2026-09-26 00:00",
    )
