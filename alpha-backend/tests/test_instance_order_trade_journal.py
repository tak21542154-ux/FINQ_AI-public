"""앱 수동 주문이 매매일지(TradeLog, source='manual')에 남는다 — `POST /api/instances/{id}/order`.

2026-11-06 운영 E2E 실측: 데스크톱 `placeInstanceOrder`·폰 `client.ts:828` 의 수동 주문은
전부 이 라우트로 오는데, 매매일지는 `/api/orders`(주문 엔진)에서만 쓰였다. 코인 모의
시장가 매수·매도가 체결됐는데 `/api/trade-logs` 에 BTC 기록 0건이었다.
"""
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.adapters.broker_base import OrderResult
from app.services.instance_manager import _encrypt, instance_manager


class _Broker:
    def __init__(self, result=None, exc=None):
        self.result, self.exc = result, exc

    async def buy(self, code, qty, price, order_type="지정가", credit=False):
        if self.exc:
            raise self.exc
        return self.result

    sell = buy


@pytest.fixture()
def env():
    from main import app
    from app.db.database import get_db
    from app.models.models import PlatformSettings, TradingInstance

    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    TradingInstance.__table__.create(engine)
    PlatformSettings.__table__.create(engine)
    Session = sessionmaker(bind=engine, autoflush=False)

    def _get_db():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _get_db
    runtime: dict = {}
    calls: list[dict] = []

    def make(broker):
        db = Session()
        inst = TradingInstance(
            user_id=1, name="t", broker_type="hantu", asset_class="stock",
            account_no="8101234501", is_mock=True, status="running", connection_type="openapi",
            api_key_enc=_encrypt("k"), api_secret_enc=_encrypt("s"), config={},
        )
        db.add(inst)
        db.commit()
        iid = inst.id
        db.close()
        runtime[iid] = SimpleNamespace(broker=broker)
        return iid

    def fake_record(*_a, **kw):
        calls.append(kw)
        return 1

    with patch.object(instance_manager, "_runtime", runtime), \
         patch("app.services.trade_log_service.record_trade", side_effect=fake_record), \
         TestClient(app) as client:
        yield SimpleNamespace(client=client, make=make, calls=calls)
    app.dependency_overrides.pop(get_db, None)


def _order(env, iid, side="buy", qty=10):
    return env.client.post(f"/api/instances/{iid}/order", json={
        "side": side, "symbol": "005930", "quantity": qty, "price": 70000, "order_type": "limit"})


def test_full_fill_is_journaled_as_fill(env):
    iid = env.make(_Broker(OrderResult(success=True, order_no="A1", filled_qty=10, filled_price=70000)))
    r = _order(env, iid)
    assert r.status_code == 200 and r.json()["ok"] is True
    assert len(env.calls) == 1
    c = env.calls[0]
    assert c["event"] == "fill" and c["source"] == "manual"
    assert c["instance_id"] == iid and c["user_id"] == 1 and c["is_mock"] is True
    assert c["symbol"] == "005930" and c["side"] == "buy" and c["order_no"] == "A1"
    assert c["filled_qty"] == 10 and c["filled_price"] == 70000
    assert c["asset_class"] == "stock"


def test_partial_fill(env):
    iid = env.make(_Broker(OrderResult(success=True, order_no="A2", filled_qty=4, filled_price=70000)))
    _order(env, iid)
    assert env.calls[0]["event"] == "partial_fill"


def test_accepted_not_filled_is_submit(env):
    iid = env.make(_Broker(OrderResult(success=True, order_no="A3", filled_qty=0)))
    _order(env, iid)
    assert env.calls[0]["event"] == "submit" and env.calls[0]["message"] is None


def test_broker_rejection_is_journaled_with_reason(env):
    iid = env.make(_Broker(OrderResult(success=False, message="주문가능금액을 초과 했습니다")))
    r = _order(env, iid)
    assert r.json()["ok"] is False
    c = env.calls[0]
    assert c["event"] == "reject" and "주문가능금액" in (c["message"] or "")


def test_server_exception_is_journaled_as_fail_and_response_unchanged(env):
    iid = env.make(_Broker(exc=RuntimeError("boom")))
    r = _order(env, iid)
    assert r.status_code == 500
    c = env.calls[0]
    assert c["event"] == "fail" and "RuntimeError" in c["message"]
    assert "boom" not in c["message"]  # 원문 예외는 서버 로그에만


def test_journal_failure_never_breaks_the_order_response(env):
    iid = env.make(_Broker(OrderResult(success=True, order_no="A4", filled_qty=10, filled_price=70000)))
    with patch("app.services.trade_log_service.record_trade", side_effect=RuntimeError("db down")):
        r = _order(env, iid)
    assert r.status_code == 200 and r.json()["ok"] is True and r.json()["order_id"] == "A4"


def test_journal_runs_off_the_event_loop():
    """동기 DB 기록을 루프 스레드에서 하지 않는다(2026-10-27 서버 멎음 사고와 같은 꼴 금지)."""
    import inspect
    from app.api.routes import instances as route_mod
    src = inspect.getsource(route_mod._journal_manual_order)
    assert "asyncio.to_thread(" in src and "record_trade" in src
