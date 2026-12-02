"""public_api.py(외부 개발자용 REST API) 정직성 회귀 테스트.

이 라우터는 아직 main.py 에 등록되지 않은 준비 단계 코드이지만(§178),
연동 전 상태에서 실제 자산/시세/체결이 있는 것처럼 지어낸 수치를 반환해서는 안 된다.
- portfolio/trades/market quote: 미연동 시 `implemented: false` + null 값을 정직하게 반환.
- trade 생성(POST /trades): 실제 주문 실행 로직 미연동 상태에서는 501 로 명확히 거부하고
  가짜 trade_id/status(pending)를 반환하지 않는다(주문이 접수된 것처럼 오인시키지 않음).
- usage 조회: APIUsageLog 실데이터를 집계한다(가짜 today_requests/remaining 금지).
- 컴플라이언스: '자동매매' 표현이 남아있지 않아야 한다(→ '시스템 트레이딩').

전부 결정적(in-memory SQLite, 네트워크 ✗, 시간 의존 ✗).
"""
from datetime import datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base, get_db
from app.api import public_api as public_api_module
from app.api.public_api import router as public_api_router, APIKey, APIUsageLog


@pytest.fixture()
def api_ctx():
    """격리 FastAPI 앱 + in-memory SQLite + 활성 API 키 1개."""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    session = TestSession()
    key = APIKey(
        user_id=1,
        key="testkey_" + "a" * 40,
        name="Test Key",
        scopes=["read:portfolio", "read:trades", "write:trades", "read:market"],
        rate_limit=1000,
    )
    session.add(key)
    session.commit()
    session.refresh(key)

    app = FastAPI()
    app.include_router(public_api_router)

    def _get_db():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _get_db

    client = TestClient(app)
    yield {"client": client, "key": key, "Session": TestSession}
    session.close()


def _headers(ctx):
    return {"X-API-Key": ctx["key"].key}


def test_portfolio_not_implemented_returns_honest_stub(api_ctx):
    """연동 전 포트폴리오 조회는 가짜 자산 수치가 아니라 정직한 미구현 상태를 반환한다."""
    resp = api_ctx["client"].get("/api/v1/portfolio", headers=_headers(api_ctx))
    assert resp.status_code == 200
    body = resp.json()
    assert body["implemented"] is False
    assert body["total_value"] is None
    assert body["cash"] is None
    assert body["positions"] == []


def test_trades_list_not_implemented_returns_honest_stub(api_ctx):
    resp = api_ctx["client"].get("/api/v1/trades", headers=_headers(api_ctx))
    assert resp.status_code == 200
    body = resp.json()
    assert body["implemented"] is False
    assert body["total"] == 0
    assert body["trades"] == []


def test_create_trade_not_implemented_rejects_with_501(api_ctx):
    """실제 주문 실행 로직 미연동 — 가짜 trade_id/pending 상태를 접수된 것처럼 반환하지 않는다."""
    resp = api_ctx["client"].post(
        "/api/v1/trades",
        headers=_headers(api_ctx),
        json={"stock_code": "005930", "action": "BUY", "quantity": 10, "price_type": "market"},
    )
    assert resp.status_code == 501
    body = resp.json()
    assert "trade_id" not in body
    assert "구현" in body["detail"] or "미구현" in body["detail"]


def test_market_quote_not_implemented_returns_honest_stub(api_ctx):
    resp = api_ctx["client"].get("/api/v1/market/quote/005930", headers=_headers(api_ctx))
    assert resp.status_code == 200
    body = resp.json()
    assert body["implemented"] is False
    assert body["current_price"] is None
    assert body["stock_code"] == "005930"


def test_usage_reflects_real_usage_log_not_hardcoded(api_ctx):
    """today_requests/remaining 은 APIUsageLog 실데이터 기준이어야 한다(§178)."""
    session = api_ctx["Session"]()
    try:
        key_id = api_ctx["key"].id
        for _ in range(3):
            session.add(APIUsageLog(
                api_key_id=key_id, endpoint="/api/v1/portfolio", method="GET",
                status_code=200, response_time_ms=10,
            ))
        session.commit()
    finally:
        session.close()

    resp = api_ctx["client"].get("/api/v1/usage", headers=_headers(api_ctx))
    assert resp.status_code == 200
    body = resp.json()
    assert body["today_requests"] == 3
    assert body["remaining"] == api_ctx["key"].rate_limit - 3


def test_no_forbidden_autotrading_term_in_source():
    """컴플라이언스: '자동매매' 표현이 소스에 남아있지 않아야 한다(→ '시스템 트레이딩')."""
    import inspect
    src = inspect.getsource(public_api_module)
    assert "자동매매" not in src
