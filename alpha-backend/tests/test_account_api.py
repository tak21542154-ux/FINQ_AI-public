"""
test_account_api.py — 계좌 API 단위 테스트 (Mock DB 완전 격리)

테스트 항목:
1. GET /api/account/summary — 계좌 있음(3개), 계좌 없음(빈 응답), DB 예외
2. GET /api/account/holdings — 보유종목 정상, 계좌 없음(빈 배열), DB 예외
3. GET /api/account/executed — 체결내역 정상, 빈 체결, DB 예외
4. GET /api/account/pending — 미체결 정상, 빈 미체결, DB 예외
5. GET /api/account/profit — 수익현황 30건 반환, 누적값 검증
"""

import pytest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient
from datetime import datetime, timedelta, timezone

# 일별 실현손익 집계의 버킷 경계 — `profit_aggregator.KST` 와 같은 값이다.
# (거기서 import 하지 않는다. 제품 코드가 경계를 UTC 로 되돌리면 이 테스트도 같이
#  따라가 버려서, 이 파일이 잡으려던 회귀를 못 잡는다.)
_KST = timezone(timedelta(hours=9))


# ─────────────────────────────────────────────────────────────────────────────
# 헬퍼
# ─────────────────────────────────────────────────────────────────────────────

def _make_account(
    account_number="12345678",
    total_assets=10_000_000,
    cash_balance=3_000_000,
    invested_amount=7_000_000,
    total_profit=500_000,
    total_profit_rate=5.0,
    daily_profit=30_000,
    daily_profit_rate=0.3,
    user_id=1,
):
    a = MagicMock()
    a.id = 1
    a.user_id = user_id
    a.account_number = account_number
    a.total_assets = total_assets
    a.cash_balance = cash_balance
    a.invested_amount = invested_amount
    a.total_profit = total_profit
    a.total_profit_rate = total_profit_rate
    a.daily_profit = daily_profit
    a.daily_profit_rate = daily_profit_rate
    return a


def _make_holding(
    account_id=1,
    stock_code="005930",
    stock_name="삼성전자",
    quantity=10,
    avg_price=74000.0,
    current_price=75000.0,
    profit=10000.0,
    profit_rate=1.35,
):
    h = MagicMock()
    h.account_id = account_id
    h.stock_code = stock_code
    h.stock_name = stock_name
    h.quantity = quantity
    h.avg_price = avg_price
    h.current_price = current_price
    h.profit = profit
    h.profit_rate = profit_rate
    return h


def _make_order(
    id=1,
    user_id=1,
    stock_code="005930",
    stock_name="삼성전자",
    order_type="BUY",
    quantity=10,
    price=75000.0,
    status="EXECUTED",
):
    o = MagicMock()
    o.id = id
    o.user_id = user_id
    o.stock_code = stock_code
    o.stock_name = stock_name
    o.order_type = order_type
    o.quantity = quantity
    o.price = price
    o.status = status
    o.executed_at = datetime.now(timezone.utc)
    o.created_at = datetime.now(timezone.utc)
    return o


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


# ─────────────────────────────────────────────────────────────────────────────
# 1. GET /api/account/summary
# ─────────────────────────────────────────────────────────────────────────────

class TestAccountSummary:
    def test_summary_with_account(self, client):
        """계좌 있을 때 전체 필드 정상 반환"""
        db = client._db
        db.query.return_value.filter.return_value.first.return_value = _make_account()

        resp = client.get("/api/account/summary")
        assert resp.status_code == 200
        data = resp.json()
        assert data["account_number"] == "12345678"
        assert data["total_assets"] == 10_000_000
        assert data["cash_balance"] == 3_000_000
        assert data["invested_amount"] == 7_000_000
        assert data["total_profit"] == 500_000
        assert data["total_profit_rate"] == 5.0
        assert data["daily_profit"] == 30_000
        assert data["daily_profit_rate"] == 0.3

    def test_summary_no_account_returns_defaults(self, client):
        """계좌 없을 때 N/A와 0값 기본값 반환"""
        db = client._db
        db.query.return_value.filter.return_value.first.return_value = None

        resp = client.get("/api/account/summary")
        assert resp.status_code == 200
        data = resp.json()
        assert data["account_number"] == "N/A"
        assert data["total_assets"] == 0
        assert data["cash_balance"] == 0
        assert data["invested_amount"] == 0
        assert data["total_profit"] == 0

    def test_summary_high_profit_rate(self, client):
        """높은 수익률 계좌 정상 반환"""
        db = client._db
        db.query.return_value.filter.return_value.first.return_value = _make_account(
            total_profit=5_000_000,
            total_profit_rate=50.0,
            daily_profit=300_000,
            daily_profit_rate=3.0,
        )

        resp = client.get("/api/account/summary")
        assert resp.status_code == 200
        data = resp.json()
        assert data["total_profit_rate"] == 50.0
        assert data["daily_profit_rate"] == 3.0

    def test_summary_db_error(self, client):
        """DB 예외 → 500 응답"""
        db = client._db
        db.query.side_effect = Exception("DB connection failed")

        resp = client.get("/api/account/summary")
        assert resp.status_code == 500
        assert "오류" in resp.json()["detail"]


# ─────────────────────────────────────────────────────────────────────────────
# 2. GET /api/account/holdings
# ─────────────────────────────────────────────────────────────────────────────

class TestAccountHoldings:
    def test_holdings_no_account(self, client):
        """계좌 없을 때 빈 배열 반환"""
        db = client._db
        db.query.return_value.filter.return_value.first.return_value = None

        resp = client.get("/api/account/holdings")
        assert resp.status_code == 200
        assert resp.json() == []

    def test_holdings_keeps_fractional_quantity(self, client):
        """★0.5 BTC 보유가 목록에서 통째로 사라지던 것을 막는다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴)★

        고치기 전 라우트는 `qty = int(...)` 로 0.5 를 **0** 으로 깎고, 바로 다음 줄
        `if not code or qty <= 0: continue` 로 그 줄을 **버렸다.** 화면에 아예
        안 떴다 — 고객은 자기 코인 보유가 없어진 줄 안다.
        broker 가 문자열 `"1.25"` 를 주면 `int("1.25")` 는 ValueError 라 라우트
        전체가 500 이었다.
        """
        from app.models.models import Account, Holding
        from types import SimpleNamespace
        from unittest.mock import AsyncMock

        acc_q = MagicMock()
        acc_q.filter.return_value.first.return_value = None   # DB 갈래 0줄
        hold_q = MagicMock()
        hold_q.filter.return_value.all.return_value = []
        inst = SimpleNamespace(id=11, name="코인#11", is_mock=True, asset_class="crypto")
        inst_q = MagicMock()
        inst_q.filter.return_value.all.return_value = [inst]

        def _q(model):
            if model is Account:
                return acc_q
            if model is Holding:
                return hold_q
            return inst_q
        client._db.query.side_effect = _q

        broker = SimpleNamespace(get_holdings=AsyncMock(return_value=[
            {"code": "KRW-BTC", "name": "비트코인", "qty": 0.5,
             "avg_price": 90_000_000.0, "cur_price": 92_000_000.0},
            {"code": "KRW-XRP", "name": "리플", "qty": "1.25",
             "avg_price": 800.0, "cur_price": 810.0},
            # 수량이 숫자가 아닌 줄은 수를 지어내지 않고 건너뛴다(§178).
            {"code": "KRW-ETH", "name": "이더리움", "qty": "알수없음",
             "avg_price": 5_000_000.0, "cur_price": 5_100_000.0},
        ]))

        from app.services.instance_manager import instance_manager
        with patch.object(instance_manager, "_runtime", {11: SimpleNamespace(broker=broker)}):
            resp = client.get("/api/account/holdings")

        assert resp.status_code == 200
        rows = {r["stock_code"]: r for r in resp.json()}
        assert "KRW-BTC" in rows, "0.5 BTC 보유가 목록에서 통째로 사라졌다"
        assert rows["KRW-BTC"]["quantity"] == 0.5
        assert rows["KRW-BTC"]["asset_class"] == "crypto"
        assert rows["KRW-XRP"]["quantity"] == 1.25, "문자열 소수에서 500 이 났다"
        assert "KRW-ETH" not in rows, "숫자가 아닌 수량을 지어냈다"

    def test_holdings_carries_instance_asset_class(self, client):
        """★수량 단위(주·개·계약)가 갈릴 자산군을 싣는다★

        `stock_code` 로는 못 가른다 — `005930`·`KRW-BTC`·`AAPL`·`101W9000` 이
        한 칸에 섞인다. broker 가 줄에 직접 적어 둔 값이 있으면 그것이 더 참이다.
        정수 국내주식 줄은 값이 한 자도 바뀌지 않는다.
        """
        from app.models.models import Account, Holding
        from types import SimpleNamespace
        from unittest.mock import AsyncMock

        acc_q = MagicMock()
        acc_q.filter.return_value.first.return_value = None
        hold_q = MagicMock()
        hold_q.filter.return_value.all.return_value = []
        inst = SimpleNamespace(id=12, name="선물#12", is_mock=False, asset_class="stock")
        inst_q = MagicMock()
        inst_q.filter.return_value.all.return_value = [inst]

        def _q(model):
            if model is Account:
                return acc_q
            if model is Holding:
                return hold_q
            return inst_q
        client._db.query.side_effect = _q

        broker = SimpleNamespace(get_holdings=AsyncMock(return_value=[
            {"code": "005930", "name": "삼성전자", "qty": 10,
             "avg_price": 74_000.0, "cur_price": 75_000.0},
            {"code": "101W9000", "name": "코스피200선물", "qty": 2,
             "avg_price": 385.0, "cur_price": 386.0, "asset_class": "kr_futures"},
        ]))

        from app.services.instance_manager import instance_manager
        with patch.object(instance_manager, "_runtime", {12: SimpleNamespace(broker=broker)}):
            resp = client.get("/api/account/holdings")

        assert resp.status_code == 200
        rows = {r["stock_code"]: r for r in resp.json()}
        assert rows["005930"]["quantity"] == 10
        assert rows["005930"]["asset_class"] == "stock"
        assert rows["101W9000"]["asset_class"] == "kr_futures"

    def test_holdings_carries_orderable_quantity(self, client):
        """★[전량]·매도 화면이 팔 수 있는 수를 알 수 있게, 묶이지 않은 몫을 싣는다★

        조각 ㋿¹⁹³′ᵃ³‴ — `quantity` 는 총 보유다. 미체결 매도가 걸린 종목은 그만큼이
        이미 묶여 있어 팔 수 없는데, 화면의 [전량] 이 총 보유를 채우면 증권사가
        그때서야 거절한다. broker 가 그 칸을 준 줄에만 값이 있고, 안 주면 `None`
        이다 — `quantity` 로 대신 채우면 「전량 팔 수 있다」는 거짓이 된다(§178).
        """
        from app.models.models import Account, Holding
        from types import SimpleNamespace
        from unittest.mock import AsyncMock

        acc_q = MagicMock()
        acc_q.filter.return_value.first.return_value = None
        hold_q = MagicMock()
        hold_q.filter.return_value.all.return_value = []
        inst = SimpleNamespace(id=21, name="국내#21", is_mock=False, asset_class="stock")
        inst_q = MagicMock()
        inst_q.filter.return_value.all.return_value = [inst]

        def _q(model):
            if model is Account:
                return acc_q
            if model is Holding:
                return hold_q
            return inst_q
        client._db.query.side_effect = _q

        broker = SimpleNamespace(get_holdings=AsyncMock(return_value=[
            # 미체결 매도 6주가 걸린 줄.
            {"code": "005930", "name": "삼성전자", "qty": 10, "available": 4,
             "avg_price": 74_000.0, "cur_price": 75_000.0},
            # 그 칸을 아예 안 주는 어댑터의 줄 — 모른다고 둔다.
            {"code": "000660", "name": "SK하이닉스", "qty": 5,
             "avg_price": 180_000.0, "cur_price": 181_000.0},
            # 전부 묶인 줄. 0 은 실제로 잰 값이라 그대로 싣는다(None 이 아니다).
            {"code": "035420", "name": "NAVER", "qty": 3, "available": 0,
             "avg_price": 200_000.0, "cur_price": 201_000.0},
            # 숫자가 아닌 값은 읽지 않는다 — 지어내지 않는다.
            {"code": "051910", "name": "LG화학", "qty": 2, "available": "알수없음",
             "avg_price": 400_000.0, "cur_price": 401_000.0},
        ]))

        from app.services.instance_manager import instance_manager
        with patch.object(instance_manager, "_runtime", {21: SimpleNamespace(broker=broker)}):
            resp = client.get("/api/account/holdings")

        assert resp.status_code == 200
        rows = {r["stock_code"]: r for r in resp.json()}
        assert rows["005930"]["quantity"] == 10
        assert rows["005930"]["orderable_quantity"] == 4, "묶인 수량을 뺀 몫이 안 실렸다"
        assert rows["000660"]["orderable_quantity"] is None, "안 준 칸을 지어냈다"
        assert rows["035420"]["orderable_quantity"] == 0, "잰 0 을 모른다로 뭉갰다"
        assert rows["051910"]["orderable_quantity"] is None, "숫자가 아닌 값을 읽었다"

    def test_holdings_keeps_kiwoom_bridge_rows(self, client):
        """★키움 브리지 보유가 통째로 사라지던 것을 막는다(조각 ㋿¹⁹³′ᵃ³‴¹)★

        브리지는 종목코드를 `shcode`, 종목명을 `hname` 으로 싣는다
        (`broker_bridge/bridge_server.py` opw00018 보유목록). 어댑터
        (`kiwoom_bridge_broker.get_holdings`)는 그 줄을 그대로 넘기는데, 라우트가
        `code`/`stock_code` 만 보아 `code` 가 빈 문자열이 되고 `if not code` 가
        **한 줄도 남기지 않고 버렸다.** 고객 화면에는 보유가 아예 없는 것으로 보였다.
        그 줄이 이미 싣고 오던 `sellable_qty`(매매가능수량)도 함께 버려졌다.
        """
        from app.models.models import Account, Holding
        from types import SimpleNamespace
        from unittest.mock import AsyncMock

        acc_q = MagicMock()
        acc_q.filter.return_value.first.return_value = None
        hold_q = MagicMock()
        hold_q.filter.return_value.all.return_value = []
        inst = SimpleNamespace(id=31, name="키움브리지#31", is_mock=False, asset_class="stock")
        inst_q = MagicMock()
        inst_q.filter.return_value.all.return_value = [inst]

        def _q(model):
            if model is Account:
                return acc_q
            if model is Holding:
                return hold_q
            return inst_q
        client._db.query.side_effect = _q

        # `broker_bridge/bridge_server.py` 가 실제로 만드는 줄 모양 그대로다.
        broker = SimpleNamespace(get_holdings=AsyncMock(return_value=[
            {"shcode": "005930", "hname": "삼성전자", "qty": 10, "sellable_qty": 4,
             "avg_price": 74_000, "current_price": 75_000,
             "profit": 10_000, "profit_rate": 1.35, "eval_amount": 750_000},
            # 브리지가 그 칸을 못 읽으면 키를 아예 안 싣는다 — 모른다고 둔다.
            {"shcode": "000660", "hname": "SK하이닉스", "qty": 5,
             "avg_price": 180_000, "current_price": 181_000,
             "profit": 5_000, "profit_rate": 0.55, "eval_amount": 905_000},
        ]))

        from app.services.instance_manager import instance_manager
        with patch.object(instance_manager, "_runtime", {31: SimpleNamespace(broker=broker)}):
            resp = client.get("/api/account/holdings")

        assert resp.status_code == 200
        rows = {r["stock_code"]: r for r in resp.json()}
        assert set(rows) == {"005930", "000660"}, "키움 브리지 보유가 버려졌다"
        assert rows["005930"]["stock_name"] == "삼성전자", "종목명(`hname`)을 못 읽었다"
        assert rows["005930"]["quantity"] == 10
        assert rows["005930"]["eval_amount"] == 750_000
        assert rows["005930"]["orderable_quantity"] == 4, "매매가능수량이 안 실렸다"
        assert rows["000660"]["orderable_quantity"] is None, "안 준 칸을 지어냈다"

    def test_holdings_db_rows_have_no_orderable_quantity(self, client):
        """DB 누적 장부 줄에는 그 칸이 아예 없다 — `quantity` 로 채우지 않는다."""
        from types import SimpleNamespace
        from app.models.models import Account, Holding

        real_holding = SimpleNamespace(
            account_id=1, stock_code="005930", stock_name="삼성전자",
            quantity=10, avg_price=74_000.0, current_price=75_000.0,
            eval_amount=750_000.0, profit=10_000.0, profit_rate=1.35,
        )
        acc = _make_account()
        acc_q = MagicMock()
        acc_q.filter.return_value.first.return_value = acc
        hold_q = MagicMock()
        hold_q.filter.return_value.all.return_value = [real_holding]
        inst_q = MagicMock()
        inst_q.filter.return_value.all.return_value = []

        def _q(model):
            if model is Account:
                return acc_q
            if model is Holding:
                return hold_q
            return inst_q
        client._db.query.side_effect = _q

        resp = client.get("/api/account/holdings")
        assert resp.status_code == 200
        assert resp.json()[0]["orderable_quantity"] is None

    def test_holdings_db_rows_do_not_guess_asset_class(self, client):
        """★DB 장부 줄은 자산군을 모른다 — 지어내지 않는다(§178)★

        `Holding` 모델에는 `asset_class` 컬럼이 없다. `'stock'` 으로 채우면
        코인 보유에 「주」가 붙던 그 거짓이 서버 쪽에서 되살아난다.

        ★`_make_holding()`(MagicMock)을 쓰지 않는다★ MagicMock 은 없는 속성도
        자동으로 만들어 내서 **컬럼이 0개인 상태를 흉내내지 못한다.** 여기서 보려는
        것이 바로 그 '컬럼이 없다' 이므로 실제 컬럼만 가진 객체를 쓴다.
        """
        from types import SimpleNamespace
        from app.models.models import Account, Holding

        real_holding = SimpleNamespace(
            account_id=1, stock_code="005930", stock_name="삼성전자",
            quantity=10, avg_price=74_000.0, current_price=75_000.0,
            eval_amount=750_000.0, profit=10_000.0, profit_rate=1.35,
        )
        acc = _make_account()
        acc_q = MagicMock()
        acc_q.filter.return_value.first.return_value = acc
        hold_q = MagicMock()
        hold_q.filter.return_value.all.return_value = [real_holding]
        inst_q = MagicMock()
        inst_q.filter.return_value.all.return_value = []

        def _q(model):
            if model is Account:
                return acc_q
            if model is Holding:
                return hold_q
            return inst_q
        client._db.query.side_effect = _q

        resp = client.get("/api/account/holdings")
        assert resp.status_code == 200
        rows = resp.json()
        assert len(rows) == 1
        assert rows[0]["asset_class"] is None
        assert rows[0]["source"] == "account"
        # 정수 줄은 값이 한 자도 바뀌지 않는다.
        assert rows[0]["quantity"] == 10

    def test_holdings_db_error(self, client):
        """DB 예외 → 500 응답"""
        db = client._db
        db.query.side_effect = Exception("DB error")

        resp = client.get("/api/account/holdings")
        assert resp.status_code == 500
        assert "오류" in resp.json()["detail"]


# ─────────────────────────────────────────────────────────────────────────────
# 3. GET /api/account/executed
# ─────────────────────────────────────────────────────────────────────────────

class TestExecutedOrders:
    def test_executed_empty(self, client):
        """체결내역 없을 때 빈 배열"""
        db = client._db
        (db.query.return_value
         .filter.return_value
         .order_by.return_value
         .limit.return_value
         .all.return_value) = []

        resp = client.get("/api/account/executed")
        assert resp.status_code == 200
        assert resp.json() == []

    def test_executed_db_error(self, client):
        """DB 예외 → 500 응답"""
        db = client._db
        db.query.side_effect = Exception("DB error")

        resp = client.get("/api/account/executed")
        assert resp.status_code == 500
        assert "오류" in resp.json()["detail"]


# ─────────────────────────────────────────────────────────────────────────────
# 3-1. 체결 내역 — 두 장부 합치기 (조각 ㋿¹⁹⁵ᵈ¹ᵃ²)
#
# 고치기 전: DB 최신 50건을 담고 → 인스턴스 체결을 **뒤에** 붙이고 → `[:50]`.
# DB 체결이 50건이면 가동 중인 인스턴스 체결이 **한 건도** 안 실렸다.
# ─────────────────────────────────────────────────────────────────────────────

class TestMergeExecutedOrders:
    @staticmethod
    def _ex(order_number, at):
        from app.schemas.schemas import ExecutedOrder
        return ExecutedOrder(
            order_number=order_number,
            stock_code="005930",
            stock_name="삼성전자",
            order_type="매수",
            executed_price=75000.0,
            executed_quantity=1,
            status="EXECUTED",
            created_at=at or datetime.now(timezone.utc),
            executed_at=at,
        )

    def test_instance_fill_survives_a_full_db_ledger(self):
        """DB 체결이 상한(50)만큼 있어도 **더 최신인** 인스턴스 체결은 실린다."""
        from app.api.routes.account import merge_executed_orders, EXECUTED_LIMIT

        base = datetime(2026, 9, 5, 1, 0, tzinfo=timezone.utc)
        db_items = [
            TestMergeExecutedOrders._ex(f"db{i}", base - timedelta(minutes=i))
            for i in range(EXECUTED_LIMIT)
        ]
        inst = TestMergeExecutedOrders._ex("inst1", base + timedelta(minutes=1))

        out = merge_executed_orders(db_items, [inst])

        assert len(out) == EXECUTED_LIMIT
        assert out[0].order_number == "inst1"
        # 밀려난 것은 **가장 오래된** DB 줄 하나뿐이다.
        assert "db49" not in [o.order_number for o in out]
        assert "db0" in [o.order_number for o in out]

    def test_sorted_newest_first_across_both_ledgers(self):
        """두 장부가 섞여도 체결 시각 순서 하나로 줄을 세운다."""
        from app.api.routes.account import merge_executed_orders

        base = datetime(2026, 9, 5, 1, 0, tzinfo=timezone.utc)
        db_items = [
            TestMergeExecutedOrders._ex("db_new", base),
            TestMergeExecutedOrders._ex("db_old", base - timedelta(hours=2)),
        ]
        inst_items = [TestMergeExecutedOrders._ex("inst_mid", base - timedelta(hours=1))]

        out = merge_executed_orders(db_items, inst_items)

        assert [o.order_number for o in out] == ["db_new", "inst_mid", "db_old"]

    def test_unknown_time_goes_last_not_first(self):
        """★시각을 모르는 줄을 '가장 최근' 이라고 말하지 않는다(§178).★"""
        from app.api.routes.account import merge_executed_orders

        base = datetime(2026, 9, 5, 1, 0, tzinfo=timezone.utc)
        known = TestMergeExecutedOrders._ex("known", base - timedelta(days=3))
        unknown = TestMergeExecutedOrders._ex("unknown", None)

        out = merge_executed_orders([known], [unknown])

        assert [o.order_number for o in out] == ["known", "unknown"]

    def test_naive_and_aware_times_do_not_crash(self):
        """DB 드라이버가 tz 를 떼고 줘도 정렬이 죽지 않는다.

        죽으면 체결 내역이 통째로 500 이 된다 — 고객 화면은 '조회 실패' 다.
        """
        from app.api.routes.account import merge_executed_orders

        naive = TestMergeExecutedOrders._ex("naive_old", datetime(2026, 9, 4, 1, 0))
        aware = TestMergeExecutedOrders._ex(
            "aware_new", datetime(2026, 9, 5, 1, 0, tzinfo=timezone.utc)
        )

        out = merge_executed_orders([naive], [aware])

        assert [o.order_number for o in out] == ["aware_new", "naive_old"]

    def test_limit_is_the_number_the_phone_knows(self):
        """폰의 잘림 고지(`executedList.ts` `EXECUTED_SERVER_CAP`)와 같은 값이어야 한다."""
        from app.api.routes.account import EXECUTED_LIMIT

        assert EXECUTED_LIMIT == 50


class TestParseBrokerTs:
    """broker.orders 의 `ts`(`adapters/mock_broker.py:232`)를 읽는다."""

    def test_reads_the_iso_string_the_broker_actually_writes(self):
        from app.api.routes.account import _parse_broker_ts

        got = _parse_broker_ts("2026-09-04T07:30:00+00:00")
        assert got == datetime(2026, 9, 4, 7, 30, tzinfo=timezone.utc)

    def test_reads_z_suffix(self):
        from app.api.routes.account import _parse_broker_ts

        assert _parse_broker_ts("2026-09-04T07:30:00Z") == datetime(
            2026, 9, 4, 7, 30, tzinfo=timezone.utc
        )

    def test_naive_iso_is_read_as_utc(self):
        from app.api.routes.account import _parse_broker_ts

        assert _parse_broker_ts("2026-09-04T07:30:00") == datetime(
            2026, 9, 4, 7, 30, tzinfo=timezone.utc
        )

    @pytest.mark.parametrize("raw", [None, "", "어제", 12345, {"ts": 1}])
    def test_unreadable_is_none_not_now(self, raw):
        """★모르는 시각을 '지금' 으로 채우지 않는다★ 채우면 맨 위로 올라간다."""
        from app.api.routes.account import _parse_broker_ts

        assert _parse_broker_ts(raw) is None


class TestExecutedStatusOf:
    """broker.orders 의 `status` 를 응답 어휘로 옮긴다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′).

    ★고치기 전에 있던 일★ 거르는 줄이 `("체결", "EXECUTED", "PARTIAL")` 이었는데
    broker 가 실제로 적는 말은 `"부분체결"`(`adapters/mock_broker.py:230`)이라
    **일부만 체결된 주문이 체결 내역에서 통째로 사라졌다.**
    """

    def test_the_word_the_broker_actually_writes_is_carried(self):
        """★이 한 줄이 고객이 잃던 것이다★ `"부분체결"` 이 실린다."""
        from app.api.routes.account import executed_status_of

        assert executed_status_of("부분체결") == "PARTIAL"

    def test_full_fill_is_still_executed(self):
        from app.api.routes.account import executed_status_of

        assert executed_status_of("체결") == "EXECUTED"

    @pytest.mark.parametrize("raw,expected", [
        ("EXECUTED", "EXECUTED"),
        ("PARTIAL", "PARTIAL"),
    ])
    def test_db_vocabulary_passes_through(self, raw, expected):
        """★어휘는 한 벌이다★ DB `Order.status` 가 쓰는 값 그대로 나간다."""
        from app.api.routes.account import executed_status_of

        assert executed_status_of(raw) == expected

    def test_partial_is_not_called_a_full_fill(self):
        """부분체결을 '전량 체결' 이라 부르면 그것이 새 거짓말이다(§178)."""
        from app.api.routes.account import executed_status_of

        assert executed_status_of("부분체결") != "EXECUTED"

    @pytest.mark.parametrize("raw", [
        None, "", "접수", "거부", "취소", "미체결", "filled", 1, {"status": "체결"},
    ])
    def test_unknown_words_are_not_fills(self, raw):
        """★모르는 말을 체결로 치지 않는다(§178)★ 오가지 않은 돈이 오간 것이 된다."""
        from app.api.routes.account import executed_status_of

        assert executed_status_of(raw) is None

    def test_surrounding_spaces_do_not_drop_a_fill(self):
        from app.api.routes.account import executed_status_of

        assert executed_status_of(" 부분체결 ") == "PARTIAL"


class TestExecutedEndpointMergesBothLedgers:
    """라우트를 실제로 두드려 본다 — 위 순수함수가 배선까지 닿는지."""

    def test_running_instance_fill_is_returned_even_with_50_db_fills(self, client):
        """★고객이 겪던 일★ DB 체결이 50건이면 자동매매 체결이 한 건도 안 보였다."""
        from app.models.models import Order
        from types import SimpleNamespace

        base = datetime(2026, 9, 5, 1, 0, tzinfo=timezone.utc)

        def _db_order(i):
            return SimpleNamespace(
                order_number=f"db{i}",
                stock_code="005930",
                stock_name="삼성전자",
                order_type="매수",
                executed_price=75000.0,
                executed_quantity=1,
                status="EXECUTED",
                created_at=base - timedelta(minutes=i),
                executed_at=base - timedelta(minutes=i),
            )

        order_q = MagicMock()
        (order_q.filter.return_value
         .order_by.return_value
         .limit.return_value
         .all.return_value) = [_db_order(i) for i in range(50)]

        inst = SimpleNamespace(id=7, name="자동매매#7", is_mock=True)
        inst_q = MagicMock()
        inst_q.filter.return_value.all.return_value = [inst]

        client._db.query.side_effect = lambda model: order_q if model is Order else inst_q

        broker = SimpleNamespace(orders=[{
            "order_no": "M-1",
            "type": "매수",
            "code": "000660",
            "qty": 3,
            "price": 180000.0,
            "status": "체결",
            "ts": (base + timedelta(minutes=1)).isoformat(timespec="seconds"),
        }])
        runtime = {7: SimpleNamespace(broker=broker)}

        from app.services.instance_manager import instance_manager
        with patch.object(instance_manager, "_runtime", runtime):
            resp = client.get("/api/account/executed")

        assert resp.status_code == 200
        rows = resp.json()
        assert len(rows) == 50
        numbers = [r["order_number"] for r in rows]
        assert "M-1" in numbers, "가동 중인 인스턴스 체결이 통째로 잘려 나갔다"
        assert numbers[0] == "M-1"
        # 체결 시각은 broker 가 적어 둔 것 그대로 — '지금' 으로 찍지 않는다.
        assert rows[0]["executed_at"].startswith("2026-09-05T01:01:00")

    def test_partial_fill_is_returned_and_named_partial(self, client):
        """★고객이 겪던 일★ 일부만 체결된 주문이 체결 내역에서 통째로 사라졌다.

        그리고 실리는 줄은 전부 `EXECUTED` 하드코딩이었다 — 통과만 시키고 두면
        부분체결을 '전량 체결' 이라 부르게 된다.
        """
        from app.models.models import Order
        from types import SimpleNamespace

        base = datetime(2026, 9, 5, 1, 0, tzinfo=timezone.utc)

        order_q = MagicMock()
        (order_q.filter.return_value
         .order_by.return_value
         .limit.return_value
         .all.return_value) = []

        inst = SimpleNamespace(id=7, name="자동매매#7", is_mock=True)
        inst_q = MagicMock()
        inst_q.filter.return_value.all.return_value = [inst]

        client._db.query.side_effect = lambda model: order_q if model is Order else inst_q

        broker = SimpleNamespace(orders=[
            {
                "order_no": "M-부분", "type": "매수", "code": "000660",
                "qty": 3, "price": 180000.0, "status": "부분체결",
                "ts": base.isoformat(timespec="seconds"),
            },
            {
                "order_no": "M-거부", "type": "매수", "code": "000660",
                "qty": 0, "price": 0.0, "status": "거부",
                "ts": base.isoformat(timespec="seconds"),
            },
        ])
        runtime = {7: SimpleNamespace(broker=broker)}

        from app.services.instance_manager import instance_manager
        with patch.object(instance_manager, "_runtime", runtime):
            resp = client.get("/api/account/executed")

        assert resp.status_code == 200
        rows = resp.json()
        numbers = [r["order_number"] for r in rows]
        assert "M-부분" in numbers, "부분체결이 체결 내역에서 통째로 빠졌다"
        assert "M-거부" not in numbers, "체결이 아닌 줄이 체결 내역에 실렸다"
        partial = next(r for r in rows if r["order_number"] == "M-부분")
        assert partial["status"] == "PARTIAL"
        # 수량은 broker 가 적어 둔 **실제 체결 수량** 그대로다.
        assert partial["executed_quantity"] == 3

    def test_executed_carries_instance_asset_class(self, client):
        """★수량 단위가 갈릴 자산군을 싣는다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹)★

        폰의 「최근 체결」은 「주」를 하드코딩하고 있었다. 앞 조각이 소수를 열어 준
        직후라 코인 0.5 체결이 **`0.5주`** 로 나왔다 — 수는 참인데 단위가 거짓이다.
        `stock_code` 로는 못 가른다(`005930`·`KRW-BTC`·`AAPL` 이 한 칸에 섞인다).
        그래서 인스턴스 갈래가 `TradingInstance.asset_class` 를 그대로 싣는다.
        """
        from app.models.models import Order
        from types import SimpleNamespace

        base = datetime(2026, 9, 5, 1, 0, tzinfo=timezone.utc)

        order_q = MagicMock()
        (order_q.filter.return_value
         .order_by.return_value
         .limit.return_value
         .all.return_value) = []

        inst = SimpleNamespace(id=9, name="코인#9", is_mock=True, asset_class="crypto")
        inst_q = MagicMock()
        inst_q.filter.return_value.all.return_value = [inst]
        client._db.query.side_effect = lambda model: order_q if model is Order else inst_q

        broker = SimpleNamespace(orders=[
            {
                "order_no": "C-1", "type": "매수", "code": "KRW-BTC",
                "qty": 0.5, "price": 90_000_000.0, "status": "체결",
                "ts": base.isoformat(timespec="seconds"),
            },
            # ★broker 가 직접 적어 둔 값이 있으면 그것이 더 참이다★ 한 인스턴스가
            #   여러 자산군을 담는 어댑터라면 인스턴스 설정보다 그 줄이 맞다.
            {
                "order_no": "C-2", "type": "매도", "code": "101W9000",
                "qty": 2, "price": 385.2, "status": "체결",
                "asset_class": "kr_futures",
                "ts": base.isoformat(timespec="seconds"),
            },
        ])

        from app.services.instance_manager import instance_manager
        with patch.object(instance_manager, "_runtime", {9: SimpleNamespace(broker=broker)}):
            resp = client.get("/api/account/executed")

        assert resp.status_code == 200
        rows = {r["order_number"]: r for r in resp.json()}
        assert rows["C-1"]["asset_class"] == "crypto"
        assert rows["C-1"]["executed_quantity"] == 0.5
        assert rows["C-2"]["asset_class"] == "kr_futures"

    def test_executed_db_rows_do_not_guess_asset_class(self, client):
        """★DB 장부 줄은 자산군을 모른다 — 지어내지 않는다(§178)★

        `Order` 모델에는 `asset_class` 컬럼이 없다. `'stock'` 으로 채우면 코인
        체결에 「주」가 붙던 그 거짓이 이번엔 서버 쪽에서 되살아난다.
        """
        from app.models.models import Order
        from types import SimpleNamespace

        base = datetime(2026, 9, 5, 1, 0, tzinfo=timezone.utc)
        order_q = MagicMock()
        (order_q.filter.return_value
         .order_by.return_value
         .limit.return_value
         .all.return_value) = [
            Order(
                order_number="D-1", stock_code="005930", stock_name="삼성전자",
                order_type="BUY", order_price=75000.0, order_quantity=3,
                executed_price=75000.0, executed_quantity=3,
                status="EXECUTED", created_at=base, executed_at=base,
            )
        ]
        inst_q = MagicMock()
        inst_q.filter.return_value.all.return_value = []
        client._db.query.side_effect = lambda model: order_q if model is Order else inst_q

        resp = client.get("/api/account/executed")
        assert resp.status_code == 200
        rows = resp.json()
        assert len(rows) == 1
        assert rows[0]["asset_class"] is None, "모르는 자산군을 채웠다"
        # 수량 칸은 종전 그대로다 — 이 조각은 단위만 다룬다.
        assert rows[0]["executed_quantity"] == 3


# ─────────────────────────────────────────────────────────────────────────────
# 4. GET /api/account/pending
# ─────────────────────────────────────────────────────────────────────────────

class TestPendingOrders:
    def test_pending_empty(self, client):
        """미체결 없을 때 빈 배열"""
        db = client._db
        (db.query.return_value
         .filter.return_value
         .order_by.return_value
         .all.return_value) = []

        resp = client.get("/api/account/pending")
        assert resp.status_code == 200
        assert resp.json() == []

    # ── 부분체결 실측치(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ³) ──────────────────────────────
    #
    # `order_engine._record_partial_fill` 은 증권사 체결조회로 잰 부분체결을
    # `OrderQueue.filled_qty` 에만 적고 `Order` 행은 그대로 둔다. 이 라우트가
    # `Order` 만 읽던 동안, 폰 「미체결」 열(`주문량 - 체결량`)은 6주가 이미
    # 체결된 주문을 「10」 이라고 단정했다(§178).

    @staticmethod
    def _pending_row(order_number="ORD000000000001", ordered=10, executed=0):
        o = MagicMock()
        o.order_number = order_number
        o.stock_code = "005930"
        o.stock_name = "삼성전자"
        o.order_type = "BUY"
        o.order_price = 70000.0
        o.order_quantity = ordered
        o.executed_quantity = executed
        o.status = "PENDING"
        o.created_at = datetime.now(timezone.utc)
        return o

    @staticmethod
    def _queue_row(order_number="ORD000000000001", filled_qty=6):
        q = MagicMock()
        q.order_number = order_number
        q.filled_qty = filled_qty
        return q

    @staticmethod
    def _wire(db, orders, queue_rows=None, queue_raises=False):
        """`db.query(Order)` 와 `db.query(OrderQueue)` 를 갈라 물린다."""
        from app.models.models import OrderQueue

        def _query(model, *args, **kwargs):
            m = MagicMock()
            if model is OrderQueue:
                if queue_raises:
                    raise Exception("queue down")
                m.filter.return_value.all.return_value = queue_rows or []
            else:
                m.filter.return_value.order_by.return_value.all.return_value = orders
            return m

        db.query.side_effect = _query

    def test_pending_carries_measured_partial_fill(self, client):
        """실측 부분체결 6/10 → 체결수량 6 (미체결 열이 4 가 된다)"""
        db = client._db
        self._wire(db, [self._pending_row()], [self._queue_row(filled_qty=6)])

        resp = client.get("/api/account/pending")
        assert resp.status_code == 200
        rows = resp.json()
        assert len(rows) == 1
        assert rows[0]["executed_quantity"] == 6, "실측 부분체결을 안 실었다"
        assert rows[0]["order_quantity"] == 10, "주문량은 건드리지 않는다"

    def test_pending_full_fill_is_carried_but_not_promoted(self, client):
        """실측이 주문량과 같으면 **그대로 싣되** 상태는 올리지 않는다.

        ★조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴‴″ 가 뒤집은 단언★ 예전에는 `0` 을 실었다.
        그러면 표의 「미체결」 열(`주문량 - 체결량`)이 **10** 이 되어, 잰 적 있는
        전량체결을 「한 주도 안 붙었다」로 뒤집어 말한다(§178). 싣는 것과
        `EXECUTED` 로 승격시키는 것은 다른 일이고, 승격은 여전히 엔진의 몫이라
        `status` 는 `PENDING` 그대로 나간다.
        """
        db = client._db
        self._wire(db, [self._pending_row()], [self._queue_row(filled_qty=10)])

        resp = client.get("/api/account/pending")
        assert resp.status_code == 200
        row = resp.json()[0]
        assert row["executed_quantity"] == 10
        assert row["status"] == "PENDING", "승격 판정은 엔진의 몫이다"

    def test_pending_after_shrink_to_filled_shows_no_remaining(self, client):
        """정정으로 주문량을 체결량까지 깎은 줄 — 「미체결」 열이 0 이 된다.

        고객이 실제로 밟는 길이다(앞 조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴‴′ 가 통과시킨 정정).
        여기서 체결수량을 0 으로 내면 표는 「6주가 아직 안 붙었다」고 말한다.
        """
        db = client._db
        self._wire(
            db,
            [self._pending_row(ordered=6)],
            [self._queue_row(filled_qty=6)],
        )

        resp = client.get("/api/account/pending")
        assert resp.status_code == 200
        row = resp.json()[0]
        assert row["order_quantity"] == 6
        assert row["executed_quantity"] == 6
        assert row["order_quantity"] - row["executed_quantity"] == 0

    def test_pending_overfilled_row_never_shows_negative_remaining(self, client):
        """실측이 주문량을 넘어도 잔량이 음수가 되지 않는다 — 주문량으로 깎는다."""
        db = client._db
        self._wire(
            db,
            [self._pending_row(ordered=6)],
            [self._queue_row(filled_qty=9)],
        )

        resp = client.get("/api/account/pending")
        assert resp.status_code == 200
        row = resp.json()[0]
        assert row["executed_quantity"] == 6
        assert row["order_quantity"] - row["executed_quantity"] == 0

    def test_pending_ledger_value_wins(self, client):
        """장부가 이미 말한 체결수량은 실측치로 덮지 않는다"""
        db = client._db
        self._wire(
            db,
            [self._pending_row(executed=3)],
            [self._queue_row(filled_qty=6)],
        )

        resp = client.get("/api/account/pending")
        assert resp.status_code == 200
        assert resp.json()[0]["executed_quantity"] == 3

    def test_pending_zero_fill_is_not_partial(self, client):
        """실측 0 은 부분체결이 아니다 — 장부값 그대로"""
        db = client._db
        self._wire(db, [self._pending_row()], [self._queue_row(filled_qty=0)])

        resp = client.get("/api/account/pending")
        assert resp.status_code == 200
        assert resp.json()[0]["executed_quantity"] == 0

    def test_pending_survives_queue_lookup_failure(self, client):
        """실측 조회가 죽어도 미체결 목록 전체를 잃지 않는다(장부값 유지)"""
        db = client._db
        self._wire(db, [self._pending_row()], queue_raises=True)

        resp = client.get("/api/account/pending")
        assert resp.status_code == 200
        rows = resp.json()
        assert len(rows) == 1
        assert rows[0]["executed_quantity"] == 0

    def test_pending_db_error(self, client):
        """DB 예외 → 500 응답"""
        db = client._db
        db.query.side_effect = Exception("DB error")

        resp = client.get("/api/account/pending")
        assert resp.status_code == 500
        assert "오류" in resp.json()["detail"]


# ─────────────────────────────────────────────────────────────────────────────
# 5. GET /api/account/profit
# ─────────────────────────────────────────────────────────────────────────────

def _make_exit(exit_at, realized_pnl):
    """(exit_filled_at, realized_pnl) 튜플 — ScheduledStrategy 청산 행 모사."""
    return (exit_at, float(realized_pnl))


def _setup_profit_db(client, invested_amount=7_000_000, exits=None):
    """profit 엔드포인트용 mock 구성.

    compute_user_daily_profit 이:
      db.query(Account).filter(...).first()  → 계좌(invested 기준)
      db.query(SS.exit_filled_at, SS.realized_pnl).filter(...).all()  → 청산 행
    을 호출한다. 둘 다 query().filter() 체인을 거치므로 아래처럼 세팅한다.
    """
    db = client._db
    filt = db.query.return_value.filter
    filt.return_value.first.return_value = _make_account(invested_amount=invested_amount)
    filt.return_value.all.return_value = exits if exits is not None else []
    return db


class TestProfitHistory:
    def test_profit_returns_30_records(self, client):
        """수익현황 30일치 데이터 반환 (실데이터 없어도 30건 골격은 유지)"""
        _setup_profit_db(client, exits=[])
        resp = client.get("/api/account/profit")
        assert resp.status_code == 200
        data = resp.json()
        assert len(data) == 30

    def test_profit_record_fields(self, client):
        """각 레코드에 필수 필드 포함"""
        _setup_profit_db(client, exits=[])
        resp = client.get("/api/account/profit")
        assert resp.status_code == 200
        data = resp.json()
        assert len(data) > 0
        first = data[0]
        assert "date" in first
        assert "profit" in first
        assert "profit_rate" in first
        assert "cumulative" in first

    def test_profit_no_data_is_honest_zero(self, client):
        """§178 — 청산 내역이 없으면 랜덤이 아니라 정직한 0(빈 상태)을 반환한다."""
        _setup_profit_db(client, exits=[])
        resp = client.get("/api/account/profit")
        assert resp.status_code == 200
        data = resp.json()
        assert all(r["profit"] == 0 for r in data)
        assert all(r["profit_rate"] == 0 for r in data)
        assert all(r["cumulative"] == 0 for r in data)

    def test_profit_reflects_real_realized_pnl(self, client):
        """실데이터: 청산 realized_pnl 이 해당 청산일에 반영된다(랜덤 아님)."""
        # 3일 전 청산 +200,000 / 5일 전 청산 -50,000
        now = datetime.now(timezone.utc)
        exits = [
            _make_exit(now - timedelta(days=3), 200_000),
            _make_exit(now - timedelta(days=5), -50_000),
        ]
        _setup_profit_db(client, invested_amount=10_000_000, exits=exits)
        resp = client.get("/api/account/profit")
        assert resp.status_code == 200
        data = resp.json()
        by_date = {r["date"]: r for r in data}
        # ★기대 날짜는 KST 로 뽑는다 — 제품 코드가 맞다★
        # `compute_user_daily_profit` 은 청산 시각을 KST 로 바꿔 버킷한다(고객의 '하루'는
        # 한국 날짜다). 여기서 UTC 날짜를 기대하면 **KST 00:00~09:00 에만** 두 날짜가
        # 하루 어긋나 이 테스트가 깨졌다 — 안전망이 시각에 따라 다른 말을 했다.
        d3 = (now - timedelta(days=3)).astimezone(_KST).date().isoformat()
        d5 = (now - timedelta(days=5)).astimezone(_KST).date().isoformat()
        assert by_date[d3]["profit"] == 200_000
        assert by_date[d5]["profit"] == -50_000
        # rate = profit / invested * 100
        assert by_date[d3]["profit_rate"] == 2.0
        # 최종 누적 = 200,000 - 50,000
        assert data[-1]["cumulative"] == 150_000
        # 청산 없는 날은 정직한 0
        untouched = [r for r in data if r["date"] not in (d3, d5)]
        assert all(r["profit"] == 0 for r in untouched)

    def test_profit_dates_are_ordered(self, client):
        """날짜가 오름차순 정렬됨"""
        _setup_profit_db(client, exits=[])
        resp = client.get("/api/account/profit")
        assert resp.status_code == 200
        data = resp.json()
        dates = [r["date"] for r in data]
        assert dates == sorted(dates)


# ─────────────────────────────────────────────────────────────────────────────
# 6. GET /api/account/profit/lifetime — 전 기간 누적 실현손익
# ─────────────────────────────────────────────────────────────────────────────
class TestLifetimeRealized:
    """`/profit` 의 `cumulative` 는 **받은 창 안의 누계**라 전 기간이 아니다.
    화면이 그걸 '누적' 이라 부르던 자리가 실제로 있었다(§178) — 이 경로가 그
    전 기간 합계를 낸다. 집계 규칙 자체는 `test_profit_lifetime.py` 가 잠근다.
    """

    def test_route_is_not_swallowed_by_profit(self, client):
        """`/profit` 과 별개 경로로 잡힌다 — 리스트가 아니라 객체가 온다."""
        _setup_profit_db(client, exits=[])
        resp = client.get("/api/account/profit/lifetime")
        assert resp.status_code == 200
        body = resp.json()
        assert isinstance(body, dict)
        assert set(body) >= {
            "realized", "exit_count", "first_exit_date",
            "last_exit_date", "undated_count", "fx_usd_krw",
        }

    def test_no_exits_is_a_blank_state(self, client):
        """청산이 없으면 건수 0 — 화면이 '0원 벌었다' 로 읽지 않게."""
        _setup_profit_db(client, exits=[])
        body = client.get("/api/account/profit/lifetime").json()
        assert body["exit_count"] == 0
        assert body["realized"] == 0
        assert body["first_exit_date"] is None
        assert body["fx_usd_krw"] is None

    def test_sums_exits_far_outside_the_30_day_window(self, client):
        """400일 전 청산도 합계에 들어간다 — 같은 데이터로 `/profit` 은 못 본다."""
        now = datetime.now(timezone.utc)
        exits = [
            _make_exit(now - timedelta(days=400), 3_000_000),
            _make_exit(now - timedelta(days=1), 50_000),
        ]
        _setup_profit_db(client, exits=exits)
        body = client.get("/api/account/profit/lifetime").json()
        assert body["realized"] == 3_050_000
        assert body["exit_count"] == 2

        _setup_profit_db(client, exits=exits)
        window = client.get("/api/account/profit").json()
        assert window[-1]["cumulative"] == 50_000


class TestExecutedOrderQuantity:
    """broker.orders 의 `order_qty`(고객이 낸 주문 수량)를 응답 칸으로 옮긴다
    (조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³).

    ★고치기 전에 있던 일★ `paper_account._as_dict` 가 `requested_qty` 를 돌려주는데
    `mock_broker._order` 는 체결 수량만 적었고 스키마에 칸도 없었다. 그래서 부분체결
    줄만 놓고 보면 3주 주문이 3주 체결된 것과 10주 주문이 3주만 체결된 것이
    **똑같아 보였다** — 안 나간 7주를 다시 낼지 말지를 그 위에서 정하게 된다.
    """

    def test_the_number_the_adapter_wrote_is_carried(self):
        """★이 한 줄이 고객이 잃던 것이다★ 낸 주문 수량이 실린다."""
        from app.api.routes.account import executed_order_quantity

        assert executed_order_quantity(10) == 10

    @pytest.mark.parametrize("raw", [None, 0, -3, "10", True, False, {"qty": 10}])
    def test_unknown_quantities_stay_unknown(self, raw):
        """★모르면 `None` 이다(§178)★ 0 을 채우면 '주문 0주 중 3주 체결' 이 되고,
        폰이 그 차이로 없는 잔량을 만들어 낸다."""
        from app.api.routes.account import executed_order_quantity

        assert executed_order_quantity(raw) is None

    def test_fractional_quantities_are_carried_now(self):
        """★소수도 그대로 싣는다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ)★ 종전에는 침묵했다 — 응답 칸이
        옆 칸과 같은 `int` 라 0.5 를 실으면 체결(0.5)보다 작은 주문(0) 이 됐기
        때문이다. 두 칸을 함께 열었으므로 침묵할 이유가 없다."""
        from app.api.routes.account import executed_order_quantity

        assert executed_order_quantity(0.5) == 0.5
        assert executed_order_quantity(10.0) == 10
        assert executed_order_quantity(6.99451991) == 6.99451991

    @pytest.mark.parametrize("raw", [float("nan"), float("inf"), float("-inf")])
    def test_not_a_number_is_unknown(self, raw):
        """NaN·inf 를 실으면 폰이 그 값으로 잔량을 빼서 NaN 을 그린다."""
        from app.api.routes.account import executed_order_quantity

        assert executed_order_quantity(raw) is None


class TestExecutedFilledQuantity:
    """★고객이 잃던 것이 이 한 칸이다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ)★

    라우트가 `int(o.get("qty") or 0)` 로 깎던 자리다. `qty` 는 `paper_account` 의
    `filled_qty` 라 코인·선물에서 실수다(같은 파일 실측 주석: 「10개 주문 →
    6.99451991개 체결」). 그것이 **6** 으로, 0.5 짜리 체결이 **0** 으로 나갔다.
    0 은 '체결되지 않았다' 는 없는 사실이라 고객이 같은 주문을 한 번 더 낸다.
    """

    def test_fractional_fill_is_not_truncated(self):
        from app.api.routes.account import executed_filled_quantity

        assert executed_filled_quantity(6.99451991) == 6.99451991
        assert executed_filled_quantity(0.5) == 0.5
        assert executed_filled_quantity(0.0001) == 0.0001

    def test_whole_numbers_are_unchanged(self):
        """★정수 자산군(국내주식)은 한 자도 안 바뀐다★"""
        from app.api.routes.account import executed_filled_quantity

        assert executed_filled_quantity(3) == 3
        assert executed_filled_quantity(1200) == 1200

    @pytest.mark.parametrize("raw", [None, True, False, "", "abc", {"qty": 3},
                                     float("nan"), float("inf")])
    def test_unusable_values_stay_zero(self, raw):
        """★칸의 필수 여부는 이 조각이 바꾸지 않는다★ `None` 을 내면 구버전 장부
        줄이 통째로 500 이 된다 — 종전과 같이 `0.0` 이다."""
        from app.api.routes.account import executed_filled_quantity

        assert executed_filled_quantity(raw) == 0.0

    def test_schema_accepts_a_fractional_fill(self):
        """스키마가 정수로 되돌리면 라우트가 아무리 안 깎아도 소용없다."""
        from datetime import datetime, timezone
        from app.schemas.schemas import ExecutedOrder

        o = ExecutedOrder(
            order_number="C1", stock_code="BTC", stock_name="비트코인",
            order_type="매수", executed_price=90_000_000.0,
            executed_quantity=0.5, order_quantity=1.25,
            status="PARTIAL", created_at=datetime.now(timezone.utc), executed_at=None,
        )
        assert o.executed_quantity == 0.5
        assert o.order_quantity == 1.25

    def test_the_adapter_actually_writes_it(self):
        """★배선이 실제로 이어졌는지 본다★ 어댑터가 안 적으면 라우트가 실을 것이 없다."""
        import inspect
        from app.adapters import mock_broker

        src = inspect.getsource(mock_broker.MockBroker._order)
        assert '"order_qty": r.get("requested_qty")' in src

    def test_schema_has_the_column_and_defaults_to_unknown(self):
        """구버전 broker 장부에는 이 값이 없다 — 칸이 필수면 체결 내역이 통째로 500 이 된다."""
        from datetime import datetime, timezone
        from app.schemas.schemas import ExecutedOrder

        o = ExecutedOrder(
            order_number="A1", stock_code="005930", stock_name="삼성전자",
            order_type="매수", executed_price=75000.0, executed_quantity=3,
            status="PARTIAL", created_at=datetime.now(timezone.utc), executed_at=None,
        )
        assert o.order_quantity is None
