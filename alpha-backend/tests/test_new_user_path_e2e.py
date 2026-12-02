"""신규 유저 경로 e2e 고정 — 가입 → 체험 신청 → 라이선스 발급 → 환영 알림.

출시 체크리스트 #13(`docs/출시_체크리스트_이번주.md`)이 말하는 4단계는 이 제품에서
**API 호출 하나**(`POST /api/v1/trial/register`)로 일어난다 — 홈페이지 신청서가
가입과 체험 신청을 분리하지 않는다(`app/api/routes/trial.py`의 `_log_access` 주석
참고). 그래서 이 파일은 그 한 호출 뒤에 남는 네 가지 흔적을 **한 테스트에서 순서대로**
잰다: ① 계정이 생겼는가 ② 체험 신청이 DB에 남았는가 ③ 라이선스가 active로 발급됐는가
④ 환영 알림이 실제로 바깥(SendGrid/FCM)까지 닿았는가.

`send_welcome_notification`을 통째로 patch하면 `test_trial.py`가 겪었던 것처럼
함수 안의 TypeError가 `except Exception: pass`에 삼켜져도 테스트가 계속 통과한다
(`test_trial_welcome_notification.py` 참고). 그래서 여기도 그 함수는 건드리지 않고
마지막으로 두드리는 바깥(`_sendgrid_send`·`_fcm_push`)만 막는다.

운영 실측(실제 배포 환경에서 이 경로가 도는지)은 이 테스트의 범위가 아니다 — 인증
계정이 필요한 구간은 배포 뒤 `prod-smoke` 계열 감시 레인이 잰다.
"""

from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool


@pytest.fixture
def client_and_session():
    """격리된 in-memory DB를 쓰는 테스트 클라이언트 + 같은 DB를 보는 세션 팩토리."""
    import main  # noqa: F401  (모든 모델이 Base.metadata에 등록되게)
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


SIGNUP_PAYLOAD = {
    "full_name": "신규유저테스트",
    "investment_amount": "500만원",
    "phone": "010-5555-2026",
    "broker": "키움증권",
    "email": "new-user-path@example.com",
}


def test_new_user_path_signup_to_welcome_notification_chained(client_and_session):
    client, SessionLocal = client_and_session

    # ── ① 가입 + 체험 신청 — 한 번의 POST가 둘 다 한다 ─────────────────────
    with patch("app.api.routes.trial.send_trial_alert"), patch(
        "app.services.notification_service._sendgrid_send", return_value=True
    ) as sendgrid, patch(
        "app.services.notification_service._fcm_push", return_value=1
    ) as fcm:
        resp = client.post("/api/v1/trial/register", json=SIGNUP_PAYLOAD)

    assert resp.status_code == 200, f"가입/체험 신청 실패: {resp.text}"
    body = resp.json()
    user_id = body.get("user_id")
    license_key = body.get("license_key")
    assert user_id, f"user_id 없음 — 계정이 생기지 않았다: {body.keys()}"
    assert body.get("access_token"), "access_token 없음 — 로그인 길이 안 열렸다"

    db = SessionLocal()
    try:
        from app.models.models import User, TrialRegistration, License

        # ── ① 가입 — 계정이 실제로 생겼는가 ─────────────────────────────
        user = db.query(User).filter(User.id == user_id).first()
        assert user is not None, "가입 — User 행이 생기지 않았다"

        # ── ② 체험 신청 — 신청 내용이 DB에 남았는가 ─────────────────────
        reg = (
            db.query(TrialRegistration)
            .filter(TrialRegistration.user_id == user_id)
            .first()
        )
        assert reg is not None, "체험 신청 — TrialRegistration 행이 생기지 않았다"
        assert reg.full_name == SIGNUP_PAYLOAD["full_name"]
        assert reg.email == SIGNUP_PAYLOAD["email"]
        assert reg.broker == SIGNUP_PAYLOAD["broker"]

        # ── ③ 라이선스 발급 — active 라이선스가 실제로 발급됐는가 ─────────
        assert license_key and license_key.startswith("ALPHA-"), (
            f"라이선스 발급 — 키 형식 오류: {license_key!r}"
        )
        lic = db.query(License).filter(License.license_key == license_key).first()
        assert lic is not None, "라이선스 발급 — License 행이 생기지 않았다"
        assert lic.user_id == user_id
        assert lic.status == "active", f"라이선스 발급 — 상태가 active 가 아니다: {lic.status}"

        # ── ④ 환영 알림 — 실제로 바깥(SendGrid/FCM)까지 닿았는가 ──────────
        assert sendgrid.call_count == 1, "환영 알림 — 환영 메일이 시도되지 않았다"
        to_email, subject, html = sendgrid.call_args.args
        assert to_email == SIGNUP_PAYLOAD["email"]
        assert "핀큐AI" in subject
        assert license_key in html, "환영 알림 — 메일 본문에 발급된 라이선스 키가 없다"

        assert fcm.call_count == 1, "환영 알림 — 환영 푸시가 시도되지 않았다"
        push_user_id, push_title, push_body, _db = fcm.call_args.args
        assert push_user_id == user_id
        assert license_key in push_body

        reg_after = (
            db.query(TrialRegistration)
            .filter(TrialRegistration.user_id == user_id)
            .first()
        )
        assert reg_after.welcome_sent is True, "환영 알림 — welcome_sent 표식이 안 남았다"
    finally:
        db.close()
