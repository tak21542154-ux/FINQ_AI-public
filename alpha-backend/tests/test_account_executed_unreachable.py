"""test_account_executed_unreachable.py — `/api/account/executed` 가 **못 물어본 계좌**를
조용히 빼지 않는지 고정한다 (조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ³ · §178).

★왜 이 테스트가 필요한가★
이 라우트는 DB `Order` 장부와 **가동 중인 인스턴스의 broker 장부**를 합쳐 최신 50건을
낸다. 그런데 DB 는 'running' 인데 런타임이 안 붙어 있는 인스턴스는 `continue` 한 줄로
**그 계좌의 체결을 통째로 버렸다** — 옆 `/holdings` 는 같은 자리에서 적어도 서버 로그는
남기는데 이쪽은 그것도 없었다. 응답이 `List[ExecutedOrder]` 라 그 사실을 실을 칸이
본문에 없어서, 폰 「체결」 탭은 남은 목록을 «전부» 로 읽었고 0건이면 「체결 내역이
없습니다」라고 단정했다.

값(본문)은 한 줄도 바꾸지 않고 **헤더만** 덧붙인 변경이므로, 물어본 회에는 헤더가
아예 안 붙는 것도 함께 본다(할 말이 없으면 아무 말도 안 한다).
"""

import pytest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient

HEADER = "X-Executed-Unreachable"


def _instance(inst_id, name, is_mock):
    i = MagicMock()
    i.id = inst_id
    i.name = name
    i.is_mock = is_mock
    i.asset_class = "stock"
    return i


def _runtime_with(orders):
    """broker 장부가 메모리에 붙어 있는 인스턴스 — 물어본 회다."""
    rt = MagicMock()
    rt.broker = MagicMock(spec=["orders"])
    rt.broker.orders = orders
    return rt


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


def _wire(db, instances):
    """`db.query(...)` 를 모델별로 갈라 준다 — 라우트가 `Order` 와 `TradingInstance`
    둘을 차례로 묻기 때문에 한 덩어리 MagicMock 으로는 구분이 안 된다.

    DB 장부는 **늘 비어 있게** 둔다. 이 시험이 보는 것은 «인스턴스 장부를 물었는가»
    한 갈래뿐이고, DB 줄을 섞으면 `merge_executed_orders` 의 정렬까지 같이 재게 된다."""
    from app.models.models import Order, TradingInstance

    def _query(model):
        q = MagicMock()
        if model is Order:
            q.filter.return_value.order_by.return_value.limit.return_value.all.return_value = []
        elif model is TradingInstance:
            q.filter.return_value.all.return_value = instances
        else:
            q.filter.return_value.all.return_value = []
        return q

    db.query.side_effect = _query


class TestUnreachableAccountsAreSaid:
    def test_missing_runtime_is_counted(self, client):
        """DB 는 'running' 인데 런타임이 안 붙어 있는 회는 「체결이 없다」가 아니다."""
        _wire(client._db, [_instance(9, "실계좌", False)])
        with patch("app.services.instance_manager.instance_manager._runtime", {}):
            resp = client.get("/api/account/executed")

        assert resp.status_code == 200
        assert resp.json() == []              # 값은 종전 그대로 — 지어내지 않는다
        assert resp.headers.get(HEADER) == "1"  # 그리고 못 물어본 하나를 말한다

    def test_two_unreachable_accounts_are_both_counted(self, client):
        _wire(client._db, [_instance(7, "가", True), _instance(9, "나", False)])
        with patch("app.services.instance_manager.instance_manager._runtime", {}):
            resp = client.get("/api/account/executed")

        assert resp.headers.get(HEADER) == "2"

    def test_reachable_account_is_not_counted(self, client):
        """한 계좌가 못 물어본 것이어도 나머지 줄은 종전 그대로 실린다."""
        _wire(client._db, [_instance(7, "연습용", True), _instance(9, "실계좌", False)])
        rt = _runtime_with([
            {"order_no": "A1", "code": "005930", "name": "삼성전자", "type": "매수",
             "price": 70000, "qty": 10, "status": "체결", "ts": "2026-09-24T09:00:00"},
        ])
        with patch("app.services.instance_manager.instance_manager._runtime", {7: rt}):
            resp = client.get("/api/account/executed")

        rows = resp.json()
        assert len(rows) == 1
        assert rows[0]["order_number"] == "A1"
        assert resp.headers.get(HEADER) == "1"

    def test_no_header_when_everything_was_asked(self, client):
        """★할 말이 없으면 아무 말도 안 한다★ 헤더가 서 있으면 화면이 괜한 경고를 낸다."""
        _wire(client._db, [_instance(7, "연습용", True)])
        rt = _runtime_with([])
        with patch("app.services.instance_manager.instance_manager._runtime", {7: rt}):
            resp = client.get("/api/account/executed")

        assert resp.json() == []
        assert HEADER not in resp.headers

    def test_no_running_instance_says_nothing(self, client):
        """가동 중인 인스턴스가 0개면 물어볼 것도 0개다 — 헤더가 안 붙는다."""
        _wire(client._db, [])
        with patch("app.services.instance_manager.instance_manager._runtime", {}):
            resp = client.get("/api/account/executed")

        assert HEADER not in resp.headers
