"""trial/convert·renew 는 어드민 전용 (WO-B3, 2026-10-28).

★왜★ 종전엔 «본인이면 누구나» 통과해 로그인한 고객이 `{"plan":"vip"}` 한 번으로
결제 없이 365일 VIP 를 받을 수 있었다. 결제는 수기(어드민 등록)라 고객 호출 경로가 0곳.
"""
from fastapi.testclient import TestClient

from app.api.deps import get_current_admin, get_current_user
from app.models.models import User
from main import app


def _customer():
    u = User()
    u.id = 777
    u.username = "customer"
    u.email = "c@example.com"
    u.is_active = True
    u.is_admin = False
    return u


def test_customer_cannot_convert_self_admin_only():
    """이름에 admin_only → conftest 가 어드민 override 를 걸지 않는다. 비어드민 로그인만 꽂는다."""
    cust = _customer()
    app.dependency_overrides[get_current_user] = lambda: cust
    app.dependency_overrides.pop(get_current_admin, None)
    try:
        c = TestClient(app)
        r = c.post("/api/v1/trial/convert", json={"user_id": 777, "plan": "vip"})
        assert r.status_code == 403, r.text
        r2 = c.post("/api/v1/trial/renew", json={})
        assert r2.status_code == 403, r2.text
    finally:
        app.dependency_overrides.pop(get_current_user, None)


def test_route_declares_admin_dependency_admin_only():
    import inspect
    from app.api.routes import trial
    src = inspect.getsource(trial.convert_to_paid)
    assert "get_current_admin" in src
    src2 = inspect.getsource(trial.renew_current_license)
    assert "get_current_admin" in src2
