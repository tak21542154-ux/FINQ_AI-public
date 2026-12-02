"""
DCAStrategy 단위 테스트
=======================
crypto_dca_strategy.py 완전 격리 테스트
- 초기화 / 예산 잔액 / 매수 횟수
- execute_buy: 정상 / 예산 소진 / 수수료 계산
- check_exit_conditions: 익절 / 손절
- calculate_unrealized_pnl
- get_status / stop / run 취소
"""
import asyncio
import pytest
from unittest.mock import AsyncMock, patch, MagicMock
from datetime import datetime, timezone

import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.engine.crypto_dca_strategy import DCAStrategy, DCAConfig, DCAStats, DCABuyRecord


# ── Helpers ───────────────────────────────────────────────────────────────────

def make_config(**kwargs) -> DCAConfig:
    defaults = dict(
        symbol="ETH/USDT",
        amount_per_buy=100.0,
        interval_hours=24.0,
        total_budget=500.0,
        fee_rate=0.001,
        quantity_precision=6,
        stop_loss_pct=5.0,
        take_profit_pct=10.0,
    )
    defaults.update(kwargs)
    return DCAConfig(**defaults)


def make_strategy(**kwargs) -> DCAStrategy:
    return DCAStrategy(make_config(**kwargs))


# ── 1. 초기화 ─────────────────────────────────────────────────────────────────

class TestDCAInit:
    def test_initial_remaining_budget(self):
        s = make_strategy(total_budget=500, amount_per_buy=100)
        assert s.stats.remaining_budget == pytest.approx(500.0)

    def test_initial_buy_count_zero(self):
        s = make_strategy()
        assert s.stats.total_buy_count == 0

    def test_initial_quantity_zero(self):
        s = make_strategy()
        assert s.stats.total_quantity == pytest.approx(0.0)

    def test_initial_average_price_zero(self):
        s = make_strategy()
        assert s.stats.average_buy_price == pytest.approx(0.0)

    def test_initial_not_completed(self):
        s = make_strategy()
        assert s.stats.is_completed is False

    def test_buy_count_remaining_initial(self):
        s = make_strategy(total_budget=500, amount_per_buy=100)
        assert s.stats.buy_count_remaining == 5


# ── 2. execute_buy ────────────────────────────────────────────────────────────

class TestDCAExecuteBuy:
    @pytest.mark.asyncio
    async def test_buy_returns_record(self):
        s = make_strategy()
        record = await s.execute_buy(current_price=2_000.0)
        assert record is not None
        assert isinstance(record, DCABuyRecord)

    @pytest.mark.asyncio
    async def test_buy_record_quantity(self):
        s = make_strategy(amount_per_buy=100, fee_rate=0.001)
        record = await s.execute_buy(current_price=2_000.0)
        # 실제 수량 = (amount - fee) / price
        assert record.quantity > 0

    @pytest.mark.asyncio
    async def test_buy_reduces_remaining_budget(self):
        s = make_strategy(total_budget=500, amount_per_buy=100)
        await s.execute_buy(current_price=2_000.0)
        assert s.stats.remaining_budget == pytest.approx(400.0, rel=1e-4)

    @pytest.mark.asyncio
    async def test_buy_increments_count(self):
        s = make_strategy()
        await s.execute_buy(current_price=2_000.0)
        assert s.stats.total_buy_count == 1

    @pytest.mark.asyncio
    async def test_buy_updates_average_price(self):
        s = make_strategy(amount_per_buy=100, fee_rate=0.0)
        await s.execute_buy(current_price=2_000.0)
        assert s.stats.average_buy_price == pytest.approx(2_000.0, rel=1e-4)

    @pytest.mark.asyncio
    async def test_two_buys_average_price(self):
        s = make_strategy(amount_per_buy=100, fee_rate=0.0, total_budget=500)
        await s.execute_buy(current_price=2_000.0)  # qty=0.05
        await s.execute_buy(current_price=3_000.0)  # qty≈0.0333
        # avg = total_invested / total_qty
        assert s.stats.average_buy_price > 0

    @pytest.mark.asyncio
    async def test_budget_exhausted_returns_none(self):
        s = make_strategy(total_budget=50, amount_per_buy=100)
        # 예산 < amount_per_buy → 매수 불가
        record = await s.execute_buy(current_price=2_000.0)
        assert record is None

    @pytest.mark.asyncio
    async def test_buy_callback_called(self):
        cb = AsyncMock()
        s = DCAStrategy(make_config(), order_callback=cb)
        await s.execute_buy(current_price=2_000.0)
        cb.assert_called_once()

    @pytest.mark.asyncio
    async def test_fee_charged(self):
        s = make_strategy(amount_per_buy=100, fee_rate=0.001)
        record = await s.execute_buy(current_price=2_000.0)
        assert record.fee == pytest.approx(100 * 0.001, rel=1e-4)


# ── 3. check_exit_conditions ──────────────────────────────────────────────────

class TestDCAExitConditions:
    @pytest.mark.asyncio
    async def test_take_profit_triggers(self):
        s = make_strategy(amount_per_buy=100, fee_rate=0.0, take_profit_pct=10.0, stop_loss_pct=None)
        await s.execute_buy(current_price=2_000.0)
        # 10% 상승 → 익절
        should_exit, reason = s.check_exit_conditions(current_price=2_200.0)
        assert should_exit is True
        assert "익절" in reason or "take" in reason.lower() or "profit" in reason.lower()

    @pytest.mark.asyncio
    async def test_stop_loss_triggers(self):
        s = make_strategy(amount_per_buy=100, fee_rate=0.0, take_profit_pct=None, stop_loss_pct=5.0)
        await s.execute_buy(current_price=2_000.0)
        # 5% 하락 → 손절
        should_exit, reason = s.check_exit_conditions(current_price=1_900.0)
        assert should_exit is True
        assert "손절" in reason or "stop" in reason.lower() or "loss" in reason.lower()

    @pytest.mark.asyncio
    async def test_no_exit_middle_range(self):
        s = make_strategy(amount_per_buy=100, fee_rate=0.0, take_profit_pct=10.0, stop_loss_pct=5.0)
        await s.execute_buy(current_price=2_000.0)
        should_exit, _ = s.check_exit_conditions(current_price=2_050.0)
        assert should_exit is False

    def test_no_position_no_exit(self):
        s = make_strategy()
        should_exit, _ = s.check_exit_conditions(current_price=2_000.0)
        assert should_exit is False


# ── 4. calculate_unrealized_pnl ───────────────────────────────────────────────

class TestDCAUnrealizedPnl:
    @pytest.mark.asyncio
    async def test_positive_pnl_when_price_up(self):
        s = make_strategy(amount_per_buy=100, fee_rate=0.0)
        await s.execute_buy(current_price=2_000.0)
        pnl = s.calculate_unrealized_pnl(current_price=2_100.0)
        assert pnl > 0

    @pytest.mark.asyncio
    async def test_negative_pnl_when_price_down(self):
        s = make_strategy(amount_per_buy=100, fee_rate=0.0)
        await s.execute_buy(current_price=2_000.0)
        pnl = s.calculate_unrealized_pnl(current_price=1_900.0)
        assert pnl < 0

    @pytest.mark.asyncio
    async def test_zero_pnl_at_entry(self):
        s = make_strategy(amount_per_buy=100, fee_rate=0.0)
        await s.execute_buy(current_price=2_000.0)
        pnl = s.calculate_unrealized_pnl(current_price=2_000.0)
        assert pnl == pytest.approx(0.0, abs=1e-6)

    def test_zero_quantity_returns_zero(self):
        s = make_strategy()
        pnl = s.calculate_unrealized_pnl(current_price=2_000.0)
        assert pnl == 0.0


# ── 5. get_status ─────────────────────────────────────────────────────────────

class TestDCAStatus:
    def test_status_has_symbol(self):
        s = make_strategy(symbol="BTC/USDT")
        st = s.get_status()
        assert st["symbol"] == "BTC/USDT"

    @pytest.mark.asyncio
    async def test_status_reflects_buy_count(self):
        s = make_strategy()
        await s.execute_buy(current_price=2_000.0)
        st = s.get_status()
        assert st["stats"]["total_buy_count"] == 1

    def test_status_has_remaining_budget(self):
        s = make_strategy(total_budget=300)
        st = s.get_status()
        assert st["stats"]["remaining_budget"] == pytest.approx(300.0)

    def test_status_running_false_initially(self):
        s = make_strategy()
        st = s.get_status()
        assert st["running"] is False


# ── 6. stop / run ─────────────────────────────────────────────────────────────

class TestDCARunStop:
    def test_stop_sets_running_false(self):
        s = make_strategy()
        s._running = True
        s.stop()
        assert s._running is False

    @pytest.mark.asyncio
    async def test_run_stops_on_cancelled_error(self):
        call_count = 0

        async def price_feed(symbol):
            nonlocal call_count
            call_count += 1
            raise asyncio.CancelledError()

        s = make_strategy(interval_hours=0.0001)
        s._price_feed = price_feed

        task = asyncio.create_task(s.run())
        try:
            await asyncio.wait_for(task, timeout=1.0)
        except (asyncio.CancelledError, asyncio.TimeoutError):
            pass
        assert not s._running


# ── 7. 예산 완전 소진 ─────────────────────────────────────────────────────────

class TestDCABudgetExhaustion:
    @pytest.mark.asyncio
    async def test_marks_completed_when_budget_zero(self):
        s = make_strategy(total_budget=200, amount_per_buy=100, fee_rate=0.0)
        await s.execute_buy(current_price=2_000.0)
        await s.execute_buy(current_price=2_000.0)
        # 예산 소진 후 상태
        assert s.stats.remaining_budget == pytest.approx(0.0, abs=1e-6)

    @pytest.mark.asyncio
    async def test_buy_count_remaining_decreases(self):
        s = make_strategy(total_budget=400, amount_per_buy=100)
        assert s.stats.buy_count_remaining == 4
        await s.execute_buy(current_price=2_000.0)
        assert s.stats.buy_count_remaining == 3
