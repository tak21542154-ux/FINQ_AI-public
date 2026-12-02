"""
test_account_executed_source.py — `/api/account/executed` 가 **어느 계좌의 체결인지**
밝히는지 고정한다(조각 ⓐ-3ᵖ³⁸).

★왜 이 테스트가 필요한가★
`/api/account/executed` 는 (1) DB `Order` 장부와 (2) 가동중 인스턴스의
`broker.orders` 를 **한 표로 합쳐** 돌려준다. 인스턴스는 모의(`is_mock=True`)일 수도
실계좌일 수도 있는데 응답에 그 표시가 **한 칸도 없어서**, 고객 화면(폰 계좌 탭 '체결')
에는 모의 인스턴스가 낸 체결과 **실제 돈이 나간 체결이 구분 없이 나란히** 놓였다.
바로 옆 탭인 '잔고' 는 v18 부터 이미 출처를 내고 있었다
(`test_account_holdings_source.py`) — 체결만 빠져 있었다.

값은 바꾸지 않고 출처만 덧붙인 변경이므로, 기존 숫자·상태 필드가 그대로인 것도 함께 본다.
"""

import pytest
from unittest.mock import MagicMock, patch
from datetime import datetime, timezone
from fastapi.testclient import TestClient


class _DbOrder:
    """DB `Order` 흉내 — MagicMock 을 쓰면 없는 속성까지 만들어 내므로 쓰지 않는다.
    (새로 붙인 `source`·`is_mock` 이 **없는** 객체여야 기본값 경로를 본다.)"""

    def __init__(self, no="A0001"):
        self.order_number = no
        self.stock_code = "005930"
        self.stock_name = "삼성전자"
        self.order_type = "매수"
        self.order_price = 70000.0
        self.order_quantity = 10
        self.executed_price = 70100.0
        self.executed_quantity = 10
        self.status = "EXECUTED"
        self.created_at = datetime(2026, 9, 5, 1, 0, tzinfo=timezone.utc)
        self.executed_at = datetime(2026, 9, 5, 1, 0, tzinfo=timezone.utc)
        self.asset_class = None


def _instance(inst_id, name, is_mock, asset_class="crypto"):
    i = MagicMock()
    i.id = inst_id
    i.name = name
    i.is_mock = is_mock
    i.asset_class = asset_class
    return i


def _runtime_with(orders):
    rt = MagicMock()
    rt.broker.orders = orders
    return rt


def _broker_fill(no="B0001", code="KRW-BTC", ts="2026-09-06T02:00:00+00:00"):
    return {
        "order_no": no,
        "code": code,
        "name": "비트코인",
        "type": "매수",
        "price": 100.0,
        "qty": 0.5,
        "order_qty": 0.5,
        "status": "체결",
        "ts": ts,
    }


@pytest.fixture
def mock_user():
    u = MagicMock()
    u.id = 1
    u.email = "test@alphasystem.kr"
    u.is_active = True
    return u


@pytest.fixture
def client(mock_user):
    from main import app
    from app.api.deps import get_current_user
    from app.db.database import get_db

    db = MagicMock()
    app.dependency_overrides[get_current_user] = lambda: mock_user
    app.dependency_overrides[get_db] = lambda: db
    with TestClient(app) as c:
        c._db = db
        yield c
    app.dependency_overrides.clear()


def _wire(db, db_orders, instances):
    """db.query(...) 를 모델별로 갈라 준다 — 라우트가 Order 와 TradingInstance 를
    차례로 묻기 때문에 한 덩어리 MagicMock 으로는 구분이 안 된다."""
    from app.models.models import Order, TradingInstance

    def _query(model):
        q = MagicMock()
        if model is Order:
            q.filter.return_value.order_by.return_value.limit.return_value.all.return_value = db_orders
        elif model is TradingInstance:
            q.filter.return_value.all.return_value = instances
        return q

    db.query.side_effect = _query


class TestExecutedSource:
    def test_mock_instance_fill_is_marked_mock(self, client):
        """모의 인스턴스 체결은 '모의' 라고 말한다 — 실제 돈으로 읽히면 안 된다."""
        _wire(client._db, [], [_instance(7, "연습용 코인", True)])
        with patch("app.services.instance_manager.instance_manager._runtime", {7: _runtime_with([_broker_fill()])}):
            resp = client.get("/api/account/executed")

        assert resp.status_code == 200
        rows = resp.json()
        assert len(rows) == 1
        assert rows[0]["source"] == "instance"
        assert rows[0]["is_mock"] is True
        assert rows[0]["instance_id"] == 7
        assert rows[0]["instance_name"] == "연습용 코인"

    def test_live_instance_fill_is_marked_live(self, client):
        """실계좌 인스턴스 체결은 '모의 아님' 이라고 말한다."""
        _wire(client._db, [], [_instance(9, "업비트 실계좌", False)])
        with patch("app.services.instance_manager.instance_manager._runtime", {9: _runtime_with([_broker_fill()])}):
            resp = client.get("/api/account/executed")

        rows = resp.json()
        assert len(rows) == 1
        assert rows[0]["is_mock"] is False
        assert rows[0]["instance_name"] == "업비트 실계좌"

    def test_mock_and_live_fills_stay_apart_in_one_table(self, client):
        """★고객이 겪던 바로 그 화면★ 모의 계좌와 실계좌를 둘 다 두면 체결이 한 표에
        섞여 들어온다. 지금까지는 두 줄이 **똑같아 보였다** — 어느 쪽에 실제 돈이
        나갔는지 알 방법이 없었다. 이제 줄마다 출처가 다르다."""
        _wire(client._db, [], [_instance(7, "연습용", True), _instance(9, "실계좌", False)])
        runtimes = {
            7: _runtime_with([_broker_fill("B7", ts="2026-09-06T02:00:00+00:00")]),
            9: _runtime_with([_broker_fill("B9", ts="2026-09-06T03:00:00+00:00")]),
        }
        with patch("app.services.instance_manager.instance_manager._runtime", runtimes):
            resp = client.get("/api/account/executed")

        rows = resp.json()
        assert len(rows) == 2
        assert sorted(r["is_mock"] for r in rows) == [False, True]
        assert {r["instance_name"] for r in rows} == {"연습용", "실계좌"}

    def test_db_ledger_fill_does_not_claim_to_be_live(self, client):
        """★§178★ DB 장부 줄은 어느 인스턴스의 체결인지 기록이 없다.
        실계좌라고 단정하지 않고 `is_mock=None` 으로 둔다."""
        _wire(client._db, [_DbOrder()], [])
        with patch("app.services.instance_manager.instance_manager._runtime", {}):
            resp = client.get("/api/account/executed")

        rows = resp.json()
        assert len(rows) == 1
        assert rows[0]["source"] == "account"
        assert rows[0]["is_mock"] is None
        assert rows[0]["instance_id"] is None
        assert rows[0]["instance_name"] is None

    def test_instance_with_unknown_is_mock_stays_unknown(self, client):
        """`TradingInstance.is_mock` 이 NULL 인 옛 행은 **모른다**로 둔다.
        False 로 떨어뜨리면 '실제 돈이 나갔다' 는 없는 사실이 된다."""
        _wire(client._db, [], [_instance(3, "옛 계좌", None)])
        with patch("app.services.instance_manager.instance_manager._runtime", {3: _runtime_with([_broker_fill()])}):
            resp = client.get("/api/account/executed")

        rows = resp.json()
        assert len(rows) == 1
        assert rows[0]["source"] == "instance"
        assert rows[0]["is_mock"] is None
        assert rows[0]["instance_name"] == "옛 계좌"

    def test_numbers_are_untouched(self, client):
        """출처만 덧붙인 변경이다 — 수량·가격·상태·시각은 한 칸도 바뀌지 않는다."""
        _wire(client._db, [_DbOrder()], [_instance(7, "연습용", True)])
        with patch("app.services.instance_manager.instance_manager._runtime", {7: _runtime_with([_broker_fill()])}):
            resp = client.get("/api/account/executed")

        rows = {r["order_number"]: r for r in resp.json()}
        assert rows["A0001"]["executed_quantity"] == 10
        assert rows["A0001"]["executed_price"] == 70100.0
        assert rows["A0001"]["status"] == "EXECUTED"
        assert rows["B0001"]["executed_quantity"] == 0.5
        assert rows["B0001"]["asset_class"] == "crypto"
        assert rows["B0001"]["status"] == "EXECUTED"
