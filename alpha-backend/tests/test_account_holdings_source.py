"""
test_account_holdings_source.py — `/api/account/holdings` 가 **어느 계좌의 보유인지**
밝히는지 고정한다.

★왜 이 테스트가 필요한가★
`/api/account/holdings` 는 (1) 계좌 체결 누적(DB Holding) 과 (2) 가동중 인스턴스
broker 보유를 **한 목록으로 합쳐** 돌려준다. 인스턴스는 모의(`is_mock=True`)일 수도
실계좌일 수도 있는데 응답에 그 표시가 없어서, 고객 화면(모바일 계좌 탭 '잔고')에는
**모의 인스턴스 보유와 실제 돈이 들어간 보유가 구분 없이 한 줄씩** 놓였다.
같은 종목을 두 인스턴스에서 들고 있으면 이유도 없이 두 줄이 된다.

값은 바꾸지 않고 출처만 덧붙인 변경이므로, 기존 숫자 필드가 그대로인 것도 함께 본다.
"""

import pytest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient


class _Row:
    """DB Holding 흉내 — MagicMock 을 쓰면 없는 속성까지 만들어 내므로 쓰지 않는다.
    (새로 붙인 `source`·`is_mock` 이 **없는** 객체여야 기본값 경로를 본다.)"""

    def __init__(self, code="005930", name="삼성전자"):
        self.stock_code = code
        self.stock_name = name
        self.quantity = 10
        self.avg_price = 74000.0
        self.current_price = 75000.0
        self.eval_amount = 750000.0
        self.profit = 10000.0
        self.profit_rate = 1.35


def _instance(inst_id, name, is_mock):
    i = MagicMock()
    i.id = inst_id
    i.name = name
    i.is_mock = is_mock
    return i


def _runtime_with(rows):
    rt = MagicMock()

    async def _get_holdings():
        return rows

    rt.broker.get_holdings = _get_holdings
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


def _wire(db, holdings_rows, instances):
    """db.query(...) 를 모델별로 갈라 준다 — 라우트가 Account/Holding/TradingInstance
    셋을 차례로 묻기 때문에 한 덩어리 MagicMock 으로는 구분이 안 된다."""
    from app.models.models import Account, Holding, TradingInstance

    account = MagicMock()
    account.id = 1
    account.user_id = 1

    def _query(model):
        q = MagicMock()
        if model is Account:
            q.filter.return_value.first.return_value = account if holdings_rows is not None else None
        elif model is Holding:
            q.filter.return_value.all.return_value = holdings_rows or []
        elif model is TradingInstance:
            q.filter.return_value.all.return_value = instances
        return q

    db.query.side_effect = _query


class TestHoldingSource:
    def test_mock_instance_holding_is_marked_mock(self, client):
        """모의 인스턴스 보유는 '모의' 라고 말한다 — 실제 돈으로 읽히면 안 된다."""
        _wire(client._db, [], [_instance(7, "연습용 코인", True)])
        rt = _runtime_with([{"code": "KRW-BTC", "name": "비트코인", "qty": 1,
                             "avg_price": 100.0, "cur_price": 110.0}])
        with patch("app.services.instance_manager.instance_manager._runtime", {7: rt}):
            resp = client.get("/api/account/holdings")

        assert resp.status_code == 200
        rows = resp.json()
        assert len(rows) == 1
        assert rows[0]["source"] == "instance"
        assert rows[0]["is_mock"] is True
        assert rows[0]["instance_id"] == 7
        assert rows[0]["instance_name"] == "연습용 코인"

    def test_live_instance_holding_is_marked_live(self, client):
        """실계좌 인스턴스 보유는 '모의 아님' 이라고 말한다."""
        _wire(client._db, [], [_instance(9, "키움 실계좌", False)])
        rt = _runtime_with([{"code": "005930", "name": "삼성전자", "qty": 5,
                             "avg_price": 70000.0, "cur_price": 71000.0}])
        with patch("app.services.instance_manager.instance_manager._runtime", {9: rt}):
            resp = client.get("/api/account/holdings")

        rows = resp.json()
        assert len(rows) == 1
        assert rows[0]["is_mock"] is False
        assert rows[0]["instance_name"] == "키움 실계좌"

    def test_same_symbol_two_instances_keeps_them_apart(self, client):
        """★고객이 겪던 바로 그 화면★ 같은 종목을 모의·실계좌에서 함께 들고 있으면
        두 줄이 나온다. 지금까지는 두 줄이 **똑같아 보였다** — 어느 쪽이 실제 돈인지
        알 방법이 없었다. 이제 줄마다 출처가 다르다."""
        _wire(client._db, [], [_instance(7, "연습용", True), _instance(9, "실계좌", False)])
        runtimes = {
            7: _runtime_with([{"code": "005930", "name": "삼성전자", "qty": 10,
                               "avg_price": 70000.0, "cur_price": 71000.0}]),
            9: _runtime_with([{"code": "005930", "name": "삼성전자", "qty": 3,
                               "avg_price": 69000.0, "cur_price": 71000.0}]),
        }
        with patch("app.services.instance_manager.instance_manager._runtime", runtimes):
            resp = client.get("/api/account/holdings")

        rows = resp.json()
        assert len(rows) == 2
        assert {r["stock_code"] for r in rows} == {"005930"}
        assert sorted(r["is_mock"] for r in rows) == [False, True]
        assert {r["instance_name"] for r in rows} == {"연습용", "실계좌"}

    def test_db_accumulated_holding_does_not_claim_to_be_live(self, client):
        """★§178★ DB 체결 누적분은 어느 인스턴스의 체결인지 기록이 없다.
        실계좌라고 단정하지 않고 `is_mock=None` 으로 둔다."""
        _wire(client._db, [_Row()], [])
        with patch("app.services.instance_manager.instance_manager._runtime", {}):
            resp = client.get("/api/account/holdings")

        rows = resp.json()
        assert len(rows) == 1
        assert rows[0]["source"] == "account"
        assert rows[0]["is_mock"] is None
        assert rows[0]["instance_id"] is None

    def test_existing_number_fields_unchanged(self, client):
        """출처만 덧붙였다 — 기존 숫자 필드는 그대로여야 한다(회귀)."""
        _wire(client._db, [_Row()], [])
        with patch("app.services.instance_manager.instance_manager._runtime", {}):
            rows = client.get("/api/account/holdings").json()

        r = rows[0]
        assert r["stock_code"] == "005930"
        assert r["stock_name"] == "삼성전자"
        assert r["quantity"] == 10
        assert r["avg_price"] == 74000.0
        assert r["current_price"] == 75000.0
        assert r["eval_amount"] == 750000.0
        assert r["profit"] == 10000.0
        assert r["profit_rate"] == 1.35


class TestPositionSide:
    """선물옵션 보유의 **진입 방향**(조각 ㋿¹⁹³′ᵃ³‴¹ᵇ¹, 2026-09-05).

    ★고치기 전★ `kis_derivatives_broker.get_holdings` 는 종목코드를 `symbol` 로만
    실었고, 라우트는 `code`/`stock_code`/`shcode` 만 읽어 그 줄을 **한 줄도 남기지
    않고 버렸다**(`if not code: continue`). 선물옵션 인스턴스를 돌리는 고객의 계좌
    화면에는 포지션이 통째로 없었다.
    ★그런데 `code` 만 실어 살려내면 더 나빴다★ 선물옵션은 **매도로도 신규 진입**한다.
    방향 칸이 없으면 숏이 롱처럼 서서, 값이 반대로 움직이는 보유를 반대로 읽는다.
    그래서 방향(`position_side`)과 함께 살려낸다.
    """

    def test_short_position_is_marked_short(self, client):
        """매도 진입(KIS `sll_buy_dvsn_cd`=01 → 어댑터 `side="sell"`)은 `short` 다."""
        rt = _runtime_with([{
            "code": "101W12", "name": "코스피200 선물", "quantity": 2,
            "side": "sell", "avg_price": 340.5, "current_price": 338.0, "pnl": 125000.0,
        }])
        _wire(client._db, None, [_instance(7, "선물 인스턴스", False)])
        with patch("app.services.instance_manager.instance_manager._runtime", {7: rt}):
            rows = client.get("/api/account/holdings").json()

        assert len(rows) == 1, "선물옵션 보유가 버려지면 안 된다"
        assert rows[0]["stock_code"] == "101W12"
        assert rows[0]["position_side"] == "short"

    def test_long_position_is_marked_long(self, client):
        rt = _runtime_with([{
            "code": "101W12", "name": "코스피200 선물", "quantity": 1,
            "side": "buy", "avg_price": 340.5, "current_price": 341.0, "pnl": 25000.0,
        }])
        _wire(client._db, None, [_instance(7, "선물 인스턴스", False)])
        with patch("app.services.instance_manager.instance_manager._runtime", {7: rt}):
            rows = client.get("/api/account/holdings").json()

        assert rows[0]["position_side"] == "long"

    def test_row_without_side_says_nothing(self, client):
        """주식·코인 현물에는 방향이라는 개념이 없다 — `'long'` 으로 채우지 않는다(§178)."""
        rt = _runtime_with([{
            "code": "005930", "name": "삼성전자", "quantity": 10,
            "avg_price": 74000.0, "current_price": 75000.0,
        }])
        _wire(client._db, None, [_instance(3, "주식 인스턴스", False)])
        with patch("app.services.instance_manager.instance_manager._runtime", {3: rt}):
            rows = client.get("/api/account/holdings").json()

        assert rows[0]["position_side"] is None

    def test_unknown_side_word_is_not_guessed(self, client):
        """모르는 말이 오면 방향을 지어내지 않는다."""
        rt = _runtime_with([{
            "code": "101W12", "name": "코스피200 선물", "quantity": 1,
            "side": "01", "avg_price": 340.5, "current_price": 341.0,
        }])
        _wire(client._db, None, [_instance(7, "선물 인스턴스", False)])
        with patch("app.services.instance_manager.instance_manager._runtime", {7: rt}):
            rows = client.get("/api/account/holdings").json()

        assert rows[0]["position_side"] is None

    def test_db_accumulated_holding_has_no_direction(self, client):
        """DB 누적 장부에는 방향 컬럼이 0개다 — 그 줄은 언제나 `None`(회귀)."""
        _wire(client._db, [_Row()], [])
        with patch("app.services.instance_manager.instance_manager._runtime", {}):
            rows = client.get("/api/account/holdings").json()

        assert rows[0]["position_side"] is None


class TestShortPositionProfitSign:
    """매도 진입(숏)의 **손익 부호**(조각 ㋿¹⁹³′ᵃ³‴¹ᵇ¹ᶜ, 2026-09-05).

    ★고치기 전★ 라우트의 손익 폴백은 `(cur - avg) * qty` — **롱 기준** 하나뿐이었다.
    선물옵션은 매도로도 신규 진입하므로, 값이 **내려서 이익**인 포지션이 계좌 화면에
    **손실**로 찍혔다(부호가 통째로 반대다).
    ★닿는 자리인가 — 세어 봤다★ `kis_derivatives_broker.get_holdings` 는
    `"pnl": float(r.get("evlu_pfls_amt") or 0)` 이라 그 칸이 없거나 빈 문자열이면
    **0.0** 을 싣는다. 라우트의 `row.get("pnl") or row.get("profit") or …` 는
    0.0 을 '없다' 로 읽어 폴백으로 떨어진다 — KIS 실응답을 가정하지 않고도 닿는다.
    """

    def test_short_gain_is_not_shown_as_a_loss(self, client):
        """숏 2계약 340.5 → 338.0. 값이 내렸으니 **이익**이다."""
        rt = _runtime_with([{
            "code": "101W12", "name": "코스피200 선물", "quantity": 2,
            "side": "sell", "avg_price": 340.5, "current_price": 338.0,
        }])
        _wire(client._db, None, [_instance(7, "선물 인스턴스", False)])
        with patch("app.services.instance_manager.instance_manager._runtime", {7: rt}):
            rows = client.get("/api/account/holdings").json()

        assert rows[0]["position_side"] == "short"
        assert rows[0]["profit"] == pytest.approx(5.0), "숏이 이익인데 손실로 찍혔다"
        assert rows[0]["profit_rate"] > 0

    def test_short_loss_stays_a_loss(self, client):
        """숏 2계약 340.5 → 343.0. 값이 올랐으니 **손실**이다."""
        rt = _runtime_with([{
            "code": "101W12", "name": "코스피200 선물", "quantity": 2,
            "side": "sell", "avg_price": 340.5, "current_price": 343.0,
        }])
        _wire(client._db, None, [_instance(7, "선물 인스턴스", False)])
        with patch("app.services.instance_manager.instance_manager._runtime", {7: rt}):
            rows = client.get("/api/account/holdings").json()

        assert rows[0]["profit"] == pytest.approx(-5.0)
        assert rows[0]["profit_rate"] < 0

    def test_pnl_from_broker_is_used_as_is(self, client):
        """broker 가 `pnl` 을 실어 준 줄은 폴백을 타지 않는다 — 값이 그대로다(회귀)."""
        rt = _runtime_with([{
            "code": "101W12", "name": "코스피200 선물", "quantity": 2,
            "side": "sell", "avg_price": 340.5, "current_price": 338.0, "pnl": 125000.0,
        }])
        _wire(client._db, None, [_instance(7, "선물 인스턴스", False)])
        with patch("app.services.instance_manager.instance_manager._runtime", {7: rt}):
            rows = client.get("/api/account/holdings").json()

        assert rows[0]["profit"] == 125000.0

    def test_long_row_is_unchanged(self, client):
        """방향이 `long` 인 줄의 폴백은 종전 그대로다(회귀)."""
        rt = _runtime_with([{
            "code": "101W12", "name": "코스피200 선물", "quantity": 2,
            "side": "buy", "avg_price": 340.5, "current_price": 343.0,
        }])
        _wire(client._db, None, [_instance(7, "선물 인스턴스", False)])
        with patch("app.services.instance_manager.instance_manager._runtime", {7: rt}):
            rows = client.get("/api/account/holdings").json()

        assert rows[0]["profit"] == pytest.approx(5.0)

    def test_row_without_direction_is_unchanged(self, client):
        """방향을 안 싣는 줄(주식·코인 현물)은 한 자도 안 바뀐다(회귀).

        10주 74,000 → 75,000 이면 종전과 같이 +10,000 이다.
        """
        rt = _runtime_with([{
            "code": "005930", "name": "삼성전자", "quantity": 10,
            "avg_price": 74000.0, "current_price": 75000.0,
        }])
        _wire(client._db, None, [_instance(3, "주식 인스턴스", False)])
        with patch("app.services.instance_manager.instance_manager._runtime", {3: rt}):
            rows = client.get("/api/account/holdings").json()

        assert rows[0]["position_side"] is None
        assert rows[0]["profit"] == pytest.approx(10000.0)


def _runtime_that_raises():
    """`get_holdings()` 가 터지는 인스턴스 — 브로커가 끊겼거나 세션이 만료된 회."""
    rt = MagicMock()

    async def _boom():
        raise RuntimeError("bridge disconnected")

    rt.broker.get_holdings = _boom
    return rt


class TestUnreachableAccountsAreSaid:
    """★못 물어본 계좌를 조용히 빼지 않는다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ · §178)★

    종전에는 `broker.get_holdings()` 가 터지거나 런타임이 안 붙어 있으면 `continue`
    로 **그 계좌의 보유를 통째로 버리고** 서버 로그에만 적었다. 응답은
    `List[HoldingItem]` 이라 그 사실을 실을 칸이 없어서, 폰 잔고 탭은 남은 목록을
    «전부» 로 읽었다 — 0건이면 「아직 체결된 종목이 없습니다」라고까지 단정했다.
    이제 못 물어본 계좌 수를 헤더로 싣는다.
    """

    HEADER = "X-Holdings-Unreachable"

    def test_broker_error_is_counted_not_swallowed(self, client):
        """한 계좌가 터져도 나머지는 보여 주되, 터진 사실을 함께 말한다."""
        _wire(client._db, [], [_instance(7, "연습용", True), _instance(9, "실계좌", False)])
        runtimes = {
            7: _runtime_with([{"code": "005930", "name": "삼성전자", "qty": 10,
                               "avg_price": 70000.0, "cur_price": 71000.0}]),
            9: _runtime_that_raises(),
        }
        with patch("app.services.instance_manager.instance_manager._runtime", runtimes):
            resp = client.get("/api/account/holdings")

        assert resp.status_code == 200
        assert len(resp.json()) == 1                 # 값은 종전 그대로 — 살아 있는 것만 싣는다
        assert resp.headers.get(self.HEADER) == "1"  # 그리고 못 물어본 하나를 말한다

    def test_missing_runtime_is_counted(self, client):
        """DB 는 'running' 인데 런타임이 안 붙어 있는 회도 「못 물었다」다."""
        _wire(client._db, [], [_instance(9, "실계좌", False)])
        with patch("app.services.instance_manager.instance_manager._runtime", {}):
            resp = client.get("/api/account/holdings")

        assert resp.json() == []
        assert resp.headers.get(self.HEADER) == "1"

    def test_two_unreachable_accounts_are_both_counted(self, client):
        _wire(client._db, [], [_instance(7, "가", True), _instance(9, "나", False)])
        with patch("app.services.instance_manager.instance_manager._runtime",
                   {7: _runtime_that_raises()}):
            resp = client.get("/api/account/holdings")

        assert resp.headers.get(self.HEADER) == "2"

    def test_no_header_when_everything_was_asked(self, client):
        """★할 말이 없으면 아무 말도 안 한다★ 헤더가 서 있으면 화면이 괜한 경고를 낸다."""
        _wire(client._db, [], [_instance(7, "연습용", True)])
        rt = _runtime_with([{"code": "005930", "name": "삼성전자", "qty": 1,
                             "avg_price": 70000.0, "cur_price": 71000.0}])
        with patch("app.services.instance_manager.instance_manager._runtime", {7: rt}):
            resp = client.get("/api/account/holdings")

        assert self.HEADER not in resp.headers

    def test_db_only_holdings_say_nothing(self, client):
        """가동 중인 인스턴스가 0개면 물어볼 것도 0개다 — 헤더가 안 붙는다."""
        _wire(client._db, [_Row()], [])
        with patch("app.services.instance_manager.instance_manager._runtime", {}):
            resp = client.get("/api/account/holdings")

        assert len(resp.json()) == 1
        assert self.HEADER not in resp.headers
