"""홈페이지 무료체험 신청이 여는 모의 계좌에 **체험할 돈이 들어 있는가**.

★지어낸 문제가 아니다 — 소스로 셌다(2026-09-24 · 추측 0건)★

같은 「7일 무료체험」인데 **들어온 문에 따라 시드가 갈려 있었다** ::

    앱(폰·PC)  POST /api/auth/trial-signup → `_trial_signup_core` → `register_user()`
                                            → `Account(cash_balance=10,000,000)`
    홈페이지    POST /api/v1/trial/register (`trial.php` 신청 폼)
                                            → `Account(cash_balance=0.0)`  ← 이 자리

홈페이지로 신청한 고객은 발급받은 아이디로 앱에 들어가도 ::

    GET  /api/account/summary → 총자산 0원 · 예수금 0원 (`account.py:312`)
    POST /api/order/buy       → `order.py:60` 잔고 게이트에서 「잔고가 부족합니다」

즉 7일 동안 **체험할 것이 하나도 없다.**

여기서는 그 시드 하나만 잰다 — 라우트를 실제로 두드리고 `Account` 행을 읽는다.
"""

import pytest
from unittest.mock import patch
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.services.account_provision import SEED_CASH, ACCOUNT_NUMBER_DIGITS
from app.services import lead_spam_guard


@pytest.fixture
def client_and_session():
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
    # 요청 제한은 프로세스 전역이라 시험끼리 샌다 — 이 시험의 관심사가 아니다.
    lead_spam_guard.reset()
    yield TestClient(app), TestingSessionLocal
    app.dependency_overrides.clear()
    db_module.engine = original_engine
    db_module.SessionLocal = original_sessionlocal
    db_module.Base.metadata.drop_all(bind=test_engine)
    lead_spam_guard.reset()


PAYLOAD = {
    "full_name": "홍길동",
    "investment_amount": "500만원",
    "phone": "010-9999-1234",
    "broker": "키움증권",
}


def _register(client, **over):
    body = {**PAYLOAD, **over}
    # 텔레그램·이메일은 이 시험의 관심사가 아니다(둘 다 best-effort 갈래다).
    with patch("app.api.routes.trial.send_trial_alert"), \
         patch("app.api.routes.trial.send_welcome_notification"):
        return client.post("/api/v1/trial/register", json=body)


def _account_of(SessionLocal, username):
    from app.models.models import User, Account
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.username == username).first()
        assert user is not None, "무료체험 신청이 User 를 안 만들었다"
        return db.query(Account).filter(Account.user_id == user.id).first()
    finally:
        db.close()


def test_homepage_trial_account_has_seed_cash(client_and_session):
    """홈페이지 무료체험 신청 고객도 앱 가입 고객과 **같은 시드**를 받는다."""
    client, SessionLocal = client_and_session
    resp = _register(client)
    assert resp.status_code == 200, resp.text

    username = resp.json()["username"]
    account = _account_of(SessionLocal, username)

    assert account is not None, "무료체험 신청이 계좌 행을 안 만들었다"
    assert account.cash_balance == SEED_CASH, (
        f"홈페이지 무료체험 계좌 예수금이 {account.cash_balance} 다 — "
        f"앱 무료체험({SEED_CASH})과 갈렸다"
    )
    assert account.total_assets == SEED_CASH
    assert account.invested_amount == 0


def test_homepage_trial_account_number_is_usable(client_and_session):
    """계좌번호가 비어 있으면 5단계 검증 Step 2 에서 주문이 막힌다
    (`order_validator._step2_broker` — 「증권사 계좌번호가 등록되지 않았습니다」)."""
    client, SessionLocal = client_and_session
    resp = _register(client, phone="010-8888-1234")
    assert resp.status_code == 200, resp.text

    account = _account_of(SessionLocal, resp.json()["username"])
    assert account.account_number, "계좌번호가 비어 있다"
    assert len(account.account_number) == ACCOUNT_NUMBER_DIGITS
    assert account.account_number.isdigit()
