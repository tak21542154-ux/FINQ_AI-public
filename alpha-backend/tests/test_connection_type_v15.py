"""v15 (2026-05-20) — 하이브리드 연결 정책 테스트.

검증:
- TradingInstance.connection_type 컬럼 (default 'openapi')
- InstanceCreateRequest 의 connection_type 필드
- create_instance 가 connection_type 받아서 저장
- 자산군별 ocx 허용/거부 (stock 만 ocx 가능)
- UnifiedRegistry.get_adapter 가 connection_type 따라 분기
"""
import os
import sys
import uuid

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import main  # noqa: E402
from app.db.database import SessionLocal  # noqa: E402
from app.models.models import User, TradingInstance  # noqa: E402
from app.services import instance_manager  # noqa: E402
from app.adapters.unified_registry import UnifiedRegistry  # noqa: E402

client = TestClient(main.app)


@pytest.fixture
def db_user():
    db = SessionLocal()
    suffix = uuid.uuid4().hex[:8]
    u = User(
        username=f"v15_{suffix}",
        email=f"v15_{suffix}@test.com",
        hashed_password="x",
        full_name=f"v15 Test {suffix}",
        is_active=True,
        is_admin=False,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    yield db, u
    db.query(TradingInstance).filter(TradingInstance.user_id == u.id).delete()
    db.query(User).filter(User.id == u.id).delete()
    db.commit()
    db.close()


# ─── 모델 컬럼 default ──────────────────────────────────────────


def test_connection_type_default_openapi(db_user):
    """create_instance 호출 시 connection_type 미지정 → 'openapi' 기본값."""
    db, u = db_user
    inst = instance_manager.instance_manager.create_instance(
        db=db,
        user_id=u.id,
        name="test-default",
        broker_type="mock",
        account_no=f"acc-{u.id}-1",
        api_key="",
        api_secret="",
        is_mock=True,
    )
    db.refresh(inst)
    assert inst.connection_type == "openapi"


def test_create_instance_with_ocx(db_user):
    """국내주식 + ocx 명시 → 'ocx' 저장."""
    db, u = db_user
    inst = instance_manager.instance_manager.create_instance(
        db=db,
        user_id=u.id,
        name="test-ocx",
        broker_type="kiwoom",
        account_no=f"acc-{u.id}-ocx",
        api_key="",
        api_secret="",
        is_mock=True,
        connection_type="ocx",
    )
    db.refresh(inst)
    assert inst.connection_type == "ocx"


# ─── UnifiedRegistry 어댑터 분기 ─────────────────────────────────


def test_unified_registry_ocx_returns_bridge_adapter(db_user):
    """connection_type='ocx' → KiwoomBridgeBroker 반환."""
    from app.adapters.kiwoom_bridge_broker import KiwoomBridgeBroker
    db, u = db_user
    adapter = UnifiedRegistry.get_adapter(
        user_id=u.id,
        broker_type="kiwoom",
        account_no=f"acc-{u.id}-ocx",
        is_mock=True,
        connection_type="ocx",
    )
    assert adapter is not None
    assert isinstance(adapter, KiwoomBridgeBroker)


def test_unified_registry_openapi_returns_rest_adapter(db_user):
    """connection_type='openapi' → KiwoomBridgeBroker 아닌 REST 어댑터.

    mock 인스턴스에 대해서는 brokerage REST adapter 반환 (kiwoom_broker.py 등).
    """
    from app.adapters.kiwoom_bridge_broker import KiwoomBridgeBroker
    db, u = db_user
    adapter = UnifiedRegistry.get_adapter(
        user_id=u.id,
        broker_type="kiwoom",
        account_no=f"acc-{u.id}-api",
        is_mock=True,
        connection_type="openapi",
    )
    # mock 모드일 때 REST 어댑터 또는 broker_registry adapter — Bridge 가 아니어야 함
    assert adapter is None or not isinstance(adapter, KiwoomBridgeBroker)


def test_unified_registry_mock_broker_ignores_connection_type(db_user):
    """broker='mock' 은 connection_type 무시하고 MockBroker."""
    from app.adapters.mock_broker import MockBroker
    db, u = db_user
    a1 = UnifiedRegistry.get_adapter(
        user_id=u.id, broker_type="mock", account_no=f"mk-{u.id}-1",
        is_mock=True, connection_type="ocx",
    )
    a2 = UnifiedRegistry.get_adapter(
        user_id=u.id, broker_type="mock", account_no=f"mk-{u.id}-2",
        is_mock=True, connection_type="openapi",
    )
    assert isinstance(a1, MockBroker)
    assert isinstance(a2, MockBroker)


# ─── API 검증 (인증 게이트 통과 후 시나리오는 통합 라이브로) ──


def test_api_create_instance_requires_auth():
    r = client.post("/api/instances", json={
        "name": "x", "broker_type": "kiwoom", "account_no": "1",
        "connection_type": "ocx",
    })
    assert r.status_code in (401, 403)


@pytest.mark.real_auth
def test_api_rejects_invalid_connection_type_unauthenticated():
    """인증 게이트가 먼저 작동 — 401/403.

    real_auth 마커로 conftest override_auth 를 끈다(실제 미인증). 그렇지 않으면
    테스트가 자동 인증돼 라우트 본문의 connection_type 수동검증(400)까지 도달해버려
    '인증 게이트 우선' 이라는 테스트 의도가 무력화된다. get_current_user 의존성이
    본문 실행 전에 401 을 낸다.
    """
    r = client.post("/api/instances", json={
        "name": "x", "broker_type": "kiwoom", "account_no": "1",
        "connection_type": "invalid_value",
    })
    assert r.status_code in (401, 403)


# ─── 자산군별 ocx 제약 ──────────────────────────────────────────


def test_create_instance_us_stock_with_ocx_rejected(db_user, monkeypatch):
    """해외주식(us_stock) 에 ocx 시도 → 거부 (API 레벨)."""
    # 직접 instance_manager 는 자산군 검증 안 함 (라우트가 함).
    # 라우트는 인증 필요하므로 라우트 함수 직접 호출.
    from app.api.routes.instances import create_instance, InstanceCreateRequest
    from fastapi import HTTPException
    db, u = db_user
    body = InstanceCreateRequest(
        name="us-ocx-bad",
        broker_type="alpaca",
        account_no="ap-1",
        api_key="k",
        api_secret="s",
        is_mock=False,
        asset_class="us_stock",
        connection_type="ocx",
    )
    with pytest.raises(HTTPException) as exc:
        create_instance(body, current_user=u, db=db)
    assert exc.value.status_code == 400
    assert "OCX" in exc.value.detail or "ocx" in exc.value.detail.lower()
