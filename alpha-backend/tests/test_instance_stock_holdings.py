"""주식 인스턴스 보유 종목 READ-ONLY 라우트 (Q-180 잔여, 2026-10-28)."""
import uuid
from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.services import instance_manager as im_mod
from main import app

client = TestClient(app)


def _create(**extra):
    body = {"name": f"h-{uuid.uuid4().hex[:6]}", "broker_type": "mock",
            "account_no": f"m-{uuid.uuid4().hex[:6]}", "api_key": "", "api_secret": "",
            "is_mock": True, "asset_class": "stock"}
    body.update(extra)
    r = client.post("/api/instances", json=body)
    assert r.status_code in (200, 201), r.text
    return r.json()["id"]


def _with_broker(iid, broker, monkeypatch):
    monkeypatch.setitem(im_mod.instance_manager._runtime, iid, SimpleNamespace(broker=broker))


def test_not_running_says_so():
    iid = _create()
    r = client.get(f"/api/instances/{iid}/stock-holdings").json()
    assert r["items"] is None and r["reason"] == "not_running"


def test_kis_shape_is_normalized(monkeypatch):
    iid = _create()
    class B:
        async def get_holdings(self):
            return [{"symbol": "005930", "code": "005930", "name": "삼성전자", "qty": 10,
                     "avg_price": 70000.0, "cur_price": 71000.0, "available": 7.0},
                    {"code": "000660", "qty": 0}]          # 0주는 뺀다
    _with_broker(iid, B(), monkeypatch)
    r = client.get(f"/api/instances/{iid}/stock-holdings").json()
    assert r["reason"] is None
    assert r["items"] == [{"code": "005930", "name": "삼성전자", "qty": 10.0, "sellable_qty": 7.0,
                           "avg_price": 70000.0, "cur_price": 71000.0}]


def test_unknown_sellable_stays_none(monkeypatch):
    iid = _create()
    class B:
        async def get_holdings(self):
            return [{"code": "005930", "qty": 3, "avg_price": 1}]
    _with_broker(iid, B(), monkeypatch)
    item = client.get(f"/api/instances/{iid}/stock-holdings").json()["items"][0]
    assert item["sellable_qty"] is None


def test_unreadable_is_not_empty(monkeypatch):
    iid = _create()
    class B:
        async def get_holdings(self):
            return None
    _with_broker(iid, B(), monkeypatch)
    r = client.get(f"/api/instances/{iid}/stock-holdings").json()
    assert r["items"] is None and r["reason"] == "unreadable_holdings"


def test_crypto_points_elsewhere():
    # 계좌번호를 비우면 영속 테스트DB 의 "upbit + 빈 계좌번호" 행이 다음 실행에서도 남아
    # 중복계좌 400 으로 이 테스트가 한 번 통과한 뒤 영원히 실패한다(Q-184).
    # 크립토 분기는 계좌번호 값과 무관하게 use_crypto_balance 를 돌려주므로 고유값이면 충분하다.
    iid = _create(broker_type="upbit", asset_class="crypto",
                  account_no=f"c-{uuid.uuid4().hex[:6]}")
    r = client.get(f"/api/instances/{iid}/stock-holdings").json()
    assert r["reason"] == "use_crypto_balance"


def test_other_users_instance_404():
    r = client.get("/api/instances/99999999/stock-holdings")
    assert r.status_code == 404
