"""정지 3종 — 매매정지·매수정지·매도정지 (토니 결정 2026-10-28).

  all  = 매매정지: 매수·매도 모두 막힌다. 손절도 안 나간다.
  buy  = 매수정지: 신규 매수(진입·물타기)만 막힌다. 손절선에 닿으면 손절은 진행된다.
  sell = 매도정지: 매도만 막힌다.
기존 단일 스위치(`halt_mode` 없음)는 all 과 같아야 한다(회귀 0).
"""
import asyncio
from unittest.mock import AsyncMock, patch

import pytest

from app.db.database import SessionLocal
from app.services.platform_halt import (
    is_halted_for, mode_blocks, normalize_mode, set_platform_halt,
)

_HALT = "app.services.platform_halt.is_halted_for"


# ── 판정 표 ────────────────────────────────────────────────────────────────

@pytest.mark.parametrize("mode,side,blocked", [
    ("all", "buy", True), ("all", "sell", True), ("all", "cancel", True),
    ("buy", "buy", True), ("buy", "sell", False), ("buy", "cancel", False),
    ("sell", "buy", False), ("sell", "sell", True), ("sell", "cancel", False),
    # 방향을 모르면 정지 중에는 막는다(통과시키지 않는다).
    ("buy", None, True), ("sell", None, True), ("buy", "weird", True),
])
def test_mode_blocks_table(mode, side, blocked):
    assert mode_blocks(mode, side) is blocked


def test_unknown_or_missing_mode_reads_as_all():
    for raw in (None, "", "  ", "BUY ", "nonsense"):
        expect = "buy" if raw == "BUY " else "all"
        assert normalize_mode(raw) == expect


# ── DB 행 기준 판정 ─────────────────────────────────────────────────────────

@pytest.fixture()
def db():
    s = SessionLocal()
    try:
        yield s
    finally:
        set_platform_halt(s, halted=False)
        s.close()


def test_default_halt_is_all_mode_and_old_text_unchanged(db):
    set_platform_halt(db, halted=True, reason="점검")
    halted, note = is_halted_for(db, "stock", "sell")
    assert halted
    assert note == "플랫폼 긴급 정지 중(전체 자산군) — 점검"   # 예전 문구 그대로


def test_buy_halt_blocks_buy_but_lets_stop_loss_sell_through(db):
    set_platform_halt(db, halted=True, mode="buy")
    assert is_halted_for(db, "stock", "buy")[0] is True
    assert is_halted_for(db, "stock", "sell") == (False, "")


def test_sell_halt_blocks_sell_but_not_buy(db):
    set_platform_halt(db, halted=True, mode="sell")
    assert is_halted_for(db, "crypto", "sell")[0] is True
    assert is_halted_for(db, "crypto", "buy") == (False, "")


def test_note_names_the_mode_for_partial_halts(db):
    set_platform_halt(db, halted=True, mode="buy")
    _, note = is_halted_for(db, "stock", "buy")
    assert "매수정지" in note and note.startswith("플랫폼 긴급 정지 중")


def test_turning_off_resets_mode(db):
    set_platform_halt(db, halted=True, mode="sell")
    row = set_platform_halt(db, halted=False, mode="sell")
    assert row.halt_mode == "all"
    assert is_halted_for(db, "stock", "sell") == (False, "")


def test_asset_class_filter_still_applies_in_partial_mode(db):
    set_platform_halt(db, halted=True, mode="buy", asset_classes=["crypto"])
    assert is_halted_for(db, "crypto", "buy")[0] is True
    assert is_halted_for(db, "stock", "buy") == (False, "")


# ── 어드민 라우트 ───────────────────────────────────────────────────────────

def test_admin_route_rejects_unknown_mode():
    from fastapi.testclient import TestClient
    from main import app
    from app.api.routes.admin import get_current_admin

    class _Admin:
        id = 1
        email = "a@b.c"

    app.dependency_overrides[get_current_admin] = lambda: _Admin()
    try:
        c = TestClient(app)
        bad = c.post("/api/admin/platform/halt", json={"halted": True, "mode": "weird"})
        assert bad.status_code == 422
        ok = c.post("/api/admin/platform/halt", json={"halted": True, "mode": "buy"})
        assert ok.status_code == 200 and ok.json()["halt_mode"] == "buy"
        st = c.get("/api/admin/platform/status").json()
        assert st["halt_mode"] == "buy" and st["trading_halted"] is True
    finally:
        c.post("/api/admin/platform/halt", json={"halted": False})
        app.dependency_overrides.pop(get_current_admin, None)


# ── 코인 전략 러너: 어댑터 문지기 ──────────────────────────────────────────

def _coin_runner():
    from app.services.coin_strategy_engine import CoinStrategyRunner, StrategyState

    class _R(CoinStrategyRunner):
        async def on_start(self): ...
        async def on_stop(self): ...
        async def run_cycle(self, ticker): ...

    inner = AsyncMock()
    inner.buy_market = AsyncMock(return_value="BOUGHT")
    inner.sell_market = AsyncMock(return_value="SOLD")
    state = StrategyState.__new__(StrategyState)
    return _R(inner, state), inner


def test_coin_gate_blocks_buy_only_under_buy_halt():
    runner, inner = _coin_runner()
    runner.halt_blocks = {"buy": "매수정지", "sell": None}
    r = asyncio.run(runner.adapter.buy_market("KRW-BTC", 10000))
    assert r.success is False and "매수정지" in r.message
    inner.buy_market.assert_not_called()
    assert asyncio.run(runner.adapter.sell_market("KRW-BTC", 1)) == "SOLD"


def test_coin_gate_blocks_sell_only_under_sell_halt():
    runner, inner = _coin_runner()
    runner.halt_blocks = {"buy": None, "sell": "매도정지"}
    r = asyncio.run(runner.adapter.sell_market("KRW-BTC", 1))
    assert r.success is False
    inner.sell_market.assert_not_called()
    assert asyncio.run(runner.adapter.buy_market("KRW-BTC", 10000)) == "BOUGHT"


def test_coin_gate_passes_everything_when_not_halted():
    runner, inner = _coin_runner()
    assert asyncio.run(runner.adapter.buy_market("KRW-BTC", 1)) == "BOUGHT"
    assert asyncio.run(runner.adapter.sell_market("KRW-BTC", 1)) == "SOLD"


def test_coin_read_failure_blocks_buy_but_not_sell():
    from app.services.coin_strategy_engine import CoinStrategyManager
    with patch(_HALT, side_effect=RuntimeError("db down")):
        blocks = CoinStrategyManager._read_halt_blocks()
    assert blocks["buy"] and blocks["sell"] is None


# ── 예약매매 러너: 실행 함수 문지기 ────────────────────────────────────────

def test_scheduled_gate_reads_per_side_flags():
    from types import SimpleNamespace
    from app.engine import scheduled_strategy_engine as eng

    st = SimpleNamespace(id=1, _halt_blocks={"buy": "매수정지", "sell": None})
    with patch.object(eng, "_record_check") as rc:
        assert eng._halt_gate(st, "buy") == "매수정지"
        assert eng._halt_gate(st, "sell") is None
    rc.assert_called_once()            # 막힌 쪽만 사유를 남긴다


def test_scheduled_stop_loss_exit_places_no_order_only_under_sell_or_all():
    from types import SimpleNamespace
    from app.engine import scheduled_strategy_engine as eng

    broker = AsyncMock()
    st = SimpleNamespace(id=1, _halt_blocks={"buy": None, "sell": "매도정지"})
    with patch.object(eng, "_record_check"):
        ok = asyncio.run(eng._execute_exit(st, broker, 100.0, "stop_loss"))
    assert ok is False
    assert not broker.method_calls        # 주문도 조회도 없다


def test_scheduled_entry_blocked_under_buy_halt_without_state_change():
    from types import SimpleNamespace
    from app.engine import scheduled_strategy_engine as eng

    broker = AsyncMock()
    st = SimpleNamespace(id=1, _halt_blocks={"buy": "매수정지", "sell": None}, status="pending_entry")
    with patch.object(eng, "_record_check"):
        assert asyncio.run(eng._execute_entry(st, broker, 100.0)) is False
        assert asyncio.run(eng._execute_dca_add(st, broker, 100.0)) is False
    assert st.status == "pending_entry"
    assert not broker.method_calls


# ── 선물 러너 ───────────────────────────────────────────────────────────────

def _futures_runner():
    from app.engine.futures_strategy_engine import FuturesStrategyConfig, FuturesStrategyRunner, Side
    adapter = AsyncMock()
    cfg = FuturesStrategyConfig(dry_run=False, live_consent=True, user_id=1)
    return FuturesStrategyRunner(cfg, adapter=adapter), adapter, Side


def _only(side_blocked):
    return lambda db, ac, side=None: (side == side_blocked, "정지") if side_blocked else (False, "")


def test_futures_buy_halt_blocks_entry_but_closes_position():
    runner, adapter, Side = _futures_runner()
    with patch(_HALT, side_effect=_only("buy")):
        asyncio.run(runner._open_position(50000.0, Side.LONG))
    adapter.futures_order.assert_not_called()

    runner, adapter, Side = _futures_runner()
    with patch(_HALT, side_effect=_only(None)):
        asyncio.run(runner._open_position(50000.0, Side.LONG))
    assert runner.position is not None
    with patch(_HALT, side_effect=_only("buy")):          # 매수정지 중 손절 청산
        asyncio.run(runner._close_position(49000.0, "STOP_LOSS"))
    adapter.close_position.assert_awaited_once()
    assert runner.position is None


def test_futures_sell_or_all_halt_blocks_close_and_keeps_position():
    runner, adapter, Side = _futures_runner()
    with patch(_HALT, side_effect=_only(None)):
        asyncio.run(runner._open_position(50000.0, Side.LONG))
    with patch(_HALT, side_effect=_only("sell")):
        asyncio.run(runner._close_position(49000.0, "STOP_LOSS"))
    adapter.close_position.assert_not_called()
    assert runner.position is not None            # 포지션·집계를 건드리지 않는다
    assert runner.trade_count == 0


def test_futures_close_not_blocked_when_halt_unreadable():
    runner, adapter, Side = _futures_runner()
    with patch(_HALT, side_effect=_only(None)):
        asyncio.run(runner._open_position(50000.0, Side.LONG))
    with patch(_HALT, side_effect=RuntimeError("db down")):
        asyncio.run(runner._close_position(49000.0, "STOP_LOSS"))
    adapter.close_position.assert_awaited_once()
