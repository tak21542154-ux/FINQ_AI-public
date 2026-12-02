"""코인 선물 ScheduledStrategy E2E 테스트 (v10 — 2026-05-13)

이전 버그: scheduled_strategy_engine 가 async CCXT 어댑터 메서드를 to_thread 로
호출하여 coroutine 객체가 반환되고 실제 주문이 발생하지 않았음.

이 테스트가 깨지면 = futures 경로에서 async/sync 분기가 다시 깨졌다는 뜻.
"""
from __future__ import annotations

import asyncio
import pytest

from app.engine.scheduled_strategy_engine import (
    _call,
    _get_current_price,
    _check_entry_condition,
    _check_exit_condition,
)


class FakeAsyncCCXT:
    """CCXT 어댑터 모방 — 모든 메서드가 async."""

    def __init__(self):
        self.calls: list[tuple] = []

    async def get_ticker(self, symbol: str):
        self.calls.append(("get_ticker", symbol))
        return {"symbol": symbol, "last": 50000.0, "bid": 49995, "ask": 50005}

    async def create_order(self, symbol, side, amount, price=None, order_type="limit"):
        self.calls.append(("create_order", symbol, side, amount, price, order_type))
        return {
            "id": f"mock-{side}-{symbol}",
            "symbol": symbol,
            "side": side,
            "amount": amount,
            "price": price,
            "status": "closed",
        }


class FakeSyncStock:
    """주식 broker 모방 — 모든 메서드가 sync."""

    def __init__(self):
        self.calls: list[tuple] = []

    def get_quote(self, code: str):
        self.calls.append(("get_quote", code))

        class Q:
            current_price = 75000

        return Q()

    def buy(self, code, qty, price, order_type):
        self.calls.append(("buy", code, qty, price, order_type))

        class R:
            success = True

        return R()


@pytest.mark.asyncio
async def test_call_dispatches_async():
    """_call 이 async 함수를 await 함."""
    fake = FakeAsyncCCXT()
    t = await _call(fake.get_ticker, "BTC/USDT")
    assert t["last"] == 50000.0
    assert ("get_ticker", "BTC/USDT") in fake.calls


@pytest.mark.asyncio
async def test_call_dispatches_sync():
    """_call 이 sync 함수를 to_thread 로 실행."""
    fake = FakeSyncStock()
    q = await _call(fake.get_quote, "005930")
    assert q.current_price == 75000
    assert ("get_quote", "005930") in fake.calls


@pytest.mark.asyncio
async def test_get_current_price_futures_async():
    """futures(=async CCXT) 경로에서 가격 정확히 추출 — 버그 회귀 방지."""
    fake = FakeAsyncCCXT()
    price = await _get_current_price(fake, "futures", "BTC/USDT")
    assert price == 50000.0, "async CCXT 어댑터에서 price 추출이 0이면 버그"


@pytest.mark.asyncio
async def test_get_current_price_crypto_async():
    """crypto 경로도 동일하게 async 안전."""
    fake = FakeAsyncCCXT()
    price = await _get_current_price(fake, "crypto", "ETH/USDT")
    assert price == 50000.0


@pytest.mark.asyncio
async def test_get_current_price_stock_sync():
    """stock 경로는 sync 함수 안전."""
    fake = FakeSyncStock()
    price = await _get_current_price(fake, "stock", "005930")
    assert price == 75000


def test_entry_condition_price_below():
    """진입 조건 — price_below: 현재가가 임계 이하면 통과."""

    class S:
        entry_condition_type = "price_below"
        entry_value = 50_000.0

    assert _check_entry_condition(S(), 49_500.0) is True
    assert _check_entry_condition(S(), 50_001.0) is False


def test_exit_condition_take_profit():
    """매도 조건 — TP 도달."""

    class S:
        entry_fill_price = 100.0
        take_profit_pct = 2.0
        stop_loss_pct = 1.5
        trailing_arm_pct = None
        trailing_distance_pct = None

    # +2% 도달
    assert _check_exit_condition(S(), 102.5, 102.5) == "take_profit"
    # -1.5% 도달
    assert _check_exit_condition(S(), 98.0, 100.0) == "stop_loss"
    # 중간
    assert _check_exit_condition(S(), 100.5, 100.5) is None


def test_exit_condition_trailing_stop():
    """트레일링 스탑 — armed 후 고점 대비 distance% 하락 시."""

    class S:
        entry_fill_price = 100.0
        take_profit_pct = 999.0
        stop_loss_pct = 999.0
        trailing_arm_pct = 1.0
        trailing_distance_pct = 0.5

    # 고가 101.5 (armed), 현재 100.9 — 고점 대비 -0.59% > 0.5% → trail
    assert _check_exit_condition(S(), 100.9, 101.5) == "trailing_stop"
    # 고가 101.5, 현재 101.2 — 고점 대비 -0.3% < 0.5% → 대기
    assert _check_exit_condition(S(), 101.2, 101.5) is None
