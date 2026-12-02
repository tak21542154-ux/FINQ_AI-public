"""모의투자 전략매매 엔진·API (Phase 1) — 진입/DCA/절반매도/전량청산/반복매매/만료.

거래시간은 `tests/conftest.py` 의 autouse `_assume_market_open` 이 전역으로
'장중'으로 고정해 준다(이 파일은 그 전제를 믿고 따로 패치하지 않는다) — 실측
확인: 이 파일을 작성하며 `market_hours.is_open("kr_stock")` 을 직접 호출해
보니 지금 실제 시각은 장 마감 이후라 `False` 였는데, `pytest` 로 돌리는
`test_market_buy_fills` 류는 시각과 무관하게 통과한다. conftest 를 읽어
`_assume_market_open` 이 `market_hours.session/is_open/trading_date` 를
monkeypatch 하는 autouse 픽스처라는 것을 확인했다(`@pytest.mark.real_market_hours`
로만 빠져나간다). 이 파일은 그 우회를 새로 만들지 않고 그대로 믿는다.

★계약 테스트(identity)★ — 이 엔진이 실전 엔진의 순수 판단 함수를 "복제"가
아니라 "재사용"하고 있다는 것을 코드로 고정한다. 누군가 나중에 편의상 복사해
붙이면 이 테스트가 즉시 깨진다.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

import main
from app.db.database import SessionLocal
from app.engine import paper_strategy_engine as pse
from app.engine import scheduled_strategy_engine as sse
from app.engine.paper_fill import MarketSnapshot
from app.models.paper_strategy import PaperScheduledStrategy
from app.services import paper_trading_service as svc

API = "/api/paper-trading/strategy"
TEST_USER_ID = 1   # conftest.override_auth 의 테스트 유저 id 와 같다.


# ── 환경 ─────────────────────────────────────────────────────────────────────

@pytest.fixture(autouse=True)
def _clean_slate():
    """모든 테스트가 같은 (user_id=1, kr_stock) 계좌를 쓰므로 매번 깨끗하게 되돌린다."""
    db = SessionLocal()
    try:
        db.query(PaperScheduledStrategy).filter(
            PaperScheduledStrategy.user_id == TEST_USER_ID
        ).delete()
        db.commit()
        svc.reset_account(db, TEST_USER_ID, market="kr_stock")
    finally:
        db.close()
    yield
    db = SessionLocal()
    try:
        db.query(PaperScheduledStrategy).filter(
            PaperScheduledStrategy.user_id == TEST_USER_ID
        ).delete()
        db.commit()
    finally:
        db.close()


@pytest.fixture
def price():
    """국내주식 모의 시세를 테스트가 통제한다 — 실네트워크 차단."""
    state = {"value": 70_000.0}

    def _snap(code, orderbook=None):
        return MarketSnapshot(code=code, last_price=state["value"], source="test_stub")

    with patch("app.services.paper_market.get_snapshot", _snap):
        yield state


@pytest.fixture
def client():
    with TestClient(main.app) as c:
        yield c


def _portfolio(client, market="kr_stock"):
    r = client.get("/api/paper-trading/portfolio", params={"market": market})
    assert r.status_code == 200, r.text
    return r.json()


def _register(client, **overrides) -> dict:
    body = {
        "market": "kr_stock",
        "symbol": "005930",
        "symbol_name": "삼성전자",
        "entry_condition_type": "price_below",
        "entry_value": 70_000.0,
        "entry_size_type": "krw",
        "entry_size_value": 700_000.0,
        "take_profit_pct": 999.0,
        "stop_loss_pct": 999.0,
        "recursive": False,
        "expires_in_days": 5,
    }
    body.update(overrides)
    r = client.post(f"{API}/register", json=body)
    assert r.status_code == 200, r.text
    return r.json()


def _row(strategy_id: int) -> PaperScheduledStrategy:
    db = SessionLocal()
    try:
        return (
            db.query(PaperScheduledStrategy)
            .filter(PaperScheduledStrategy.id == strategy_id)
            .first()
        )
    finally:
        db.close()


# ── 계약 테스트 — 재사용(복제 아님)을 코드로 고정 ───────────────────────────────

class TestReuseContract:
    """실전 엔진의 순수 판단 함수를 그대로 import 해서 쓰고 있는지 identity 로 고정."""

    def test_entry_and_exit_judgement_is_the_same_object(self):
        assert pse._entry_met is sse._entry_met
        assert pse._dca_should_add is sse._dca_should_add
        assert pse._check_exit_condition is sse._check_exit_condition
        assert pse._weighted_avg is sse._weighted_avg
        assert pse._blend_exit_pct is sse._blend_exit_pct
        assert pse._exit_reason_label is sse._exit_reason_label
        assert pse._strategy_status_label is sse._strategy_status_label

    def test_dca_same_input_same_judgement(self):
        """같은 입력 → 같은 판단(실전 duck-typing 과 모의 모델 둘 다에서)."""
        real = SimpleNamespace(
            dca_max_tiers=3, dca_drop_pct=5, dca_current_tier=1,
            dca_last_fill_price=10_000, entry_fill_price=0,
        )
        paper = PaperScheduledStrategy(
            dca_max_tiers=3, dca_drop_pct=5, dca_current_tier=1,
            dca_last_fill_price=10_000, entry_fill_price=0,
        )
        for price in (9_600.0, 9_500.0, 9_000.0):
            assert sse._dca_should_add(real, price) == pse._dca_should_add(paper, price)

    def test_exit_same_input_same_judgement(self):
        real = SimpleNamespace(
            entry_fill_price=10_000, take_profit_pct=5, stop_loss_pct=3,
            hold_line_pct=None, trailing_arm_pct=None, trailing_distance_pct=None,
        )
        paper = PaperScheduledStrategy(
            entry_fill_price=10_000, take_profit_pct=5, stop_loss_pct=3,
            hold_line_pct=None, trailing_arm_pct=None, trailing_distance_pct=None,
        )
        for price in (10_500.0, 9_700.0, 10_100.0):
            assert sse._check_exit_condition(real, price, price) == pse._check_exit_condition(paper, price, price)


class TestQtyFormulaParity:
    """`_calc_entry_qty`(복제) 가 실전 `_calc_qty` 와 숫자까지 같은 값을 내는지."""

    class _FakeBroker:
        def __init__(self, cash: float):
            self._cash = cash

        def get_balance(self):
            return SimpleNamespace(available_cash=self._cash)

    class _FakeAcc:
        def __init__(self, cash: float, integer_qty: bool = True):
            self._cash = cash
            self.integer_qty = integer_qty

        def available_cash(self) -> float:
            return self._cash

    @pytest.mark.asyncio
    async def test_krw_and_usdt(self):
        strat = SimpleNamespace(entry_size_type="krw", _qty_zero_reason="")
        real_qty = await sse._calc_qty(strat, self._FakeBroker(0), "stock", 70_000.0, 700_000.0)
        paper_qty, reason = pse._calc_entry_qty(strat, self._FakeAcc(0), 70_000.0, 700_000.0)
        assert real_qty == paper_qty == 10.0
        assert reason == ""

    @pytest.mark.asyncio
    async def test_shares(self):
        strat = SimpleNamespace(entry_size_type="shares", _qty_zero_reason="")
        real_qty = await sse._calc_qty(strat, self._FakeBroker(0), "stock", 70_000.0, 7.0)
        paper_qty, _ = pse._calc_entry_qty(strat, self._FakeAcc(0), 70_000.0, 7.0)
        assert real_qty == paper_qty == 7.0

    @pytest.mark.asyncio
    async def test_percent_balance(self):
        strat = SimpleNamespace(entry_size_type="percent_balance", _qty_zero_reason="")
        real_qty = await sse._calc_qty(strat, self._FakeBroker(10_000_000.0), "stock", 70_000.0, 50.0)
        paper_qty, _ = pse._calc_entry_qty(strat, self._FakeAcc(10_000_000.0), 70_000.0, 50.0)
        assert real_qty == paper_qty
        assert real_qty == pytest.approx(71.0)  # int(5_000_000/70_000) = int(71.428..) = 71

    @pytest.mark.asyncio
    async def test_percent_balance_zero_cash(self):
        strat = SimpleNamespace(entry_size_type="percent_balance", _qty_zero_reason="", id=1)
        real_qty = await sse._calc_qty(strat, self._FakeBroker(0.0), "stock", 70_000.0, 50.0)
        paper_qty, reason = pse._calc_entry_qty(strat, self._FakeAcc(0.0), 70_000.0, 50.0)
        assert real_qty == paper_qty == 0.0
        assert "0" in reason

    @pytest.mark.asyncio
    async def test_integer_qty_floors_fraction(self):
        """소수 수량이 나와도 주식류(integer_qty=True)는 내림한다 — 둘 다 같은 값."""
        strat = SimpleNamespace(entry_size_type="krw", _qty_zero_reason="")
        real_qty = await sse._calc_qty(strat, self._FakeBroker(0), "stock", 69_000.0, 700_000.0)
        paper_qty, _ = pse._calc_entry_qty(strat, self._FakeAcc(0), 69_000.0, 700_000.0)
        assert real_qty == paper_qty == 10.0  # int(700000/69000) = int(10.14...) = 10


# ── End-to-end: 등록 → 평가 → 체결 (전부 실제 PaperAccount·체결엔진을 탄다) ──────

class TestEntry:
    def test_market_condition_enters_immediately(self, client, price):
        out = _register(client, entry_condition_type="market", entry_value=0.0)
        assert out["status"] == "pending_entry"
        price["value"] = 70_000.0
        port = _portfolio(client)
        s = _row(out["id"])
        assert s.status == "entered"
        assert s.entry_fill_price == 70_000.0
        assert s.entry_fill_qty == 10.0   # 700,000 / 70,000
        # 실제로 계좌에 체결됐다 — 포트폴리오를 다시 불러 보유를 직접 확인한다
        # (위 `port` 는 체결 *전* 조회이므로 다시 호출해야 한다).
        port2 = _portfolio(client)
        holding = next((h for h in port2["holdings"] if h["code"] == "005930"), None)
        assert holding is not None
        assert holding["qty"] == 10.0
        assert port2["cash"] == pytest.approx(10_000_000.0 - 700_000.0 - 700_000.0 * 0.00015)

    def test_price_below_waits_until_triggered(self, client, price):
        out = _register(client, entry_condition_type="price_below", entry_value=70_000.0)
        price["value"] = 75_000.0
        _portfolio(client)
        s = _row(out["id"])
        assert s.status == "pending_entry"
        assert "대기" in s.last_check_note

        price["value"] = 70_000.0
        _portfolio(client)
        s = _row(out["id"])
        assert s.status == "entered"
        assert s.entry_fill_price == 70_000.0
        assert s.entry_fill_qty == 10.0
        assert s.dca_current_tier == 1
        assert s.dca_last_fill_price == 70_000.0


class TestDca:
    def test_tier_progresses_on_drop_and_averages_down(self, client, price):
        out = _register(
            client, entry_condition_type="price_below", entry_value=70_000.0,
            dca_max_tiers=2, dca_drop_pct=10.0, dca_multiplier=2.0,
        )
        price["value"] = 70_000.0
        _portfolio(client)
        s = _row(out["id"])
        assert s.status == "entered"
        assert s.entry_fill_qty == 10.0
        assert s.dca_current_tier == 1

        # 10% 하락(=63,000) 이하에서 2차 진입. 2차 크기 = entry_size*multiplier^1 = 1,400,000.
        price["value"] = 63_000.0
        _portfolio(client)
        s = _row(out["id"])
        assert s.dca_current_tier == 2
        assert s.dca_last_fill_price == 63_000.0
        expected_qty = 10.0 + int(1_400_000.0 / 63_000.0)
        assert s.entry_fill_qty == expected_qty
        expected_avg = (70_000.0 * 10.0 + 63_000.0 * (expected_qty - 10.0)) / expected_qty
        assert s.entry_fill_price == pytest.approx(expected_avg)

        # 최대 차수(2) 도달 — 더 떨어져도 3차는 없다.
        price["value"] = 50_000.0
        _portfolio(client)
        s = _row(out["id"])
        assert s.dca_current_tier == 2


class TestHalfSellAndFullExit:
    def test_half_sell_then_take_profit_on_remainder(self, client, price):
        out = _register(
            client, entry_condition_type="market", entry_value=0.0,
            half_sell_pct=5.0, take_profit_pct=2.0, stop_loss_pct=99.0,
        )
        price["value"] = 70_000.0
        _portfolio(client)   # 진입
        s = _row(out["id"])
        assert s.status == "entered"
        assert s.entry_fill_qty == 10.0

        price["value"] = 73_500.0   # +5% — 절반매도 트리거
        _portfolio(client)
        s = _row(out["id"])
        assert s.half_sold is True
        assert s.entry_fill_qty == 5.0
        assert s.realized_pnl == pytest.approx((73_500.0 - 70_000.0) * 5.0)
        assert s.status == "entered"   # 잔여 보유 계속

        # 같은(또는 더 오른) 가격에서 다음 조회 — 이번엔 익절(+2% 이상)이 남은 절반에 체결.
        _portfolio(client)
        s = _row(out["id"])
        assert s.status == "exited"
        assert s.exit_reason == "take_profit"
        half_pnl = (73_500.0 - 70_000.0) * 5.0
        full_pnl = half_pnl + (73_500.0 - 70_000.0) * 5.0
        assert s.realized_pnl == pytest.approx(full_pnl)
        assert s.exit_fill_qty == 5.0

    def test_stop_loss_exits_full_position(self, client, price):
        out = _register(
            client, entry_condition_type="market", entry_value=0.0,
            take_profit_pct=99.0, stop_loss_pct=3.0,
        )
        price["value"] = 70_000.0
        _portfolio(client)
        s = _row(out["id"])
        assert s.status == "entered"

        price["value"] = 67_000.0   # -4.28% — 손절 트리거
        _portfolio(client)
        s = _row(out["id"])
        assert s.status == "exited"
        assert s.exit_reason == "stop_loss"
        assert s.entry_fill_qty == 0.0
        assert s.realized_pnl == pytest.approx((67_000.0 - 70_000.0) * 10.0)
        # 계좌에 실제로 반영됐는지 — 전량 매도 후 보유가 사라진다.
        port = _portfolio(client)
        assert not any(h["code"] == "005930" for h in port.get("holdings") or [])


class TestRecursive:
    def test_restarts_until_max_cycles(self, client, price):
        out = _register(
            client, entry_condition_type="market", entry_value=0.0,
            take_profit_pct=2.0, stop_loss_pct=99.0,
            recursive=True, recursive_max_cycles=2,
        )
        price["value"] = 70_000.0
        _portfolio(client)   # 1번째 진입
        s = _row(out["id"])
        assert s.status == "entered"

        price["value"] = 71_400.0   # +2% — 익절 → 재무장(사이클 1)
        _portfolio(client)
        s = _row(out["id"])
        assert s.status == "pending_entry"
        assert s.cycle_count == 1
        assert s.dca_current_tier == 0
        assert s.half_sold is False

        _portfolio(client)   # market 조건 — 즉시 2번째 진입(같은 가격 71,400)
        s = _row(out["id"])
        assert s.status == "entered"
        assert s.entry_fill_price == 71_400.0

        price["value"] = 72_828.0   # 71,400 의 +2% — 두 번째 익절 → 사이클 2 = 한도 도달
        _portfolio(client)
        s = _row(out["id"])
        assert s.status == "exited"   # 한도 도달 — 더 이상 재무장하지 않는다
        assert s.cycle_count == 2


class TestExpiry:
    def test_pending_entry_expires_past_deadline(self, client, price):
        out = _register(client, entry_condition_type="price_below", entry_value=1.0)  # 절대 안 걸림
        db = SessionLocal()
        try:
            row = db.query(PaperScheduledStrategy).filter(PaperScheduledStrategy.id == out["id"]).first()
            row.expires_at = datetime.now(timezone.utc) - timedelta(days=1)
            db.commit()
        finally:
            db.close()

        price["value"] = 70_000.0
        _portfolio(client)
        s = _row(out["id"])
        assert s.status == "expired"


class TestCancel:
    def test_cancelled_strategy_is_no_longer_evaluated(self, client, price):
        out = _register(client, entry_condition_type="market", entry_value=0.0)
        r = client.delete(f"{API}/{out['id']}")
        assert r.status_code == 200
        assert r.json()["status"] == "cancelled"

        price["value"] = 70_000.0
        _portfolio(client)
        s = _row(out["id"])
        assert s.status == "cancelled"
        assert s.entry_fill_qty == 0.0   # 평가 자체가 건너뛰어졌다 — 진입이 일어나지 않았다.


class TestRegisterListApi:
    def test_register_then_list_and_get(self, client, price):
        out = _register(client)
        assert out["status"] == "pending_entry"
        assert out["market"] == "kr_stock"
        assert out["symbol"] == "005930"
        assert set(["entry_fill_confirmed", "entry_fill_source", "live_order_supported"]) <= out.keys()

        lst = client.get(f"{API}/list", params={"market": "kr_stock"}).json()
        assert any(item["id"] == out["id"] for item in lst["strategies"])

        one = client.get(f"{API}/{out['id']}").json()
        assert one["id"] == out["id"]

    def test_get_missing_is_404(self, client):
        r = client.get(f"{API}/999999999")
        assert r.status_code == 404
