"""서버 재시작 뒤 코인 전략 자동 재개 — 이중주문이 나지 않는가 (coin_strategy_resume).

고정하는 계약:
  · DCA: 오늘 이미 산 전략은 재개 뒤 같은 날 다시 사지 않는다.
  · 돌파·모멘텀: 매수 체결이 마지막이면 «보유 중» 으로 재개 — 또 사지 않고 익절·손절을 이어 간다.
    매도가 마지막이면 미보유. 보유인데 진입가를 모르면 켜지 않는다.
  · 그리드: 주문표 스냅숏이 있어야만 켠다. 재개 뒤 첫 틱은 새 그리드를 깔지 않는다.
  · 틱 루프는 그리드 주문표가 바뀌면 DB 에 저장한다.
  · 워커가 여럿이어도 한 프로세스만 재개한다.
"""
import asyncio
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from app.services import coin_strategy_resume as R
from app.services.coin_strategy_engine import (
    CoinStrategyManager, DCAStrategy, GridStrategy, StrategyState, VolatilityBreakoutStrategy,
)

TODAY = datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _fill(side, price=100.0, date=TODAY):
    return {"side": side, "price": price, "date": date}


# ── plan_restore (순수) ──────────────────────────────────────────────

class TestPlanRestore:
    def test_dca_bought_today_keeps_last_buy_date(self):
        r, why = R.plan_restore("dca", None, _fill("BUY"), _fill("BUY"))
        assert why == "" and r["last_buy_date"] == TODAY

    def test_dca_takes_the_later_of_snapshot_and_journal(self):
        r, _ = R.plan_restore("dca", {"last_buy_date": "2026-11-01"}, None, _fill("BUY", date="2026-11-05"))
        assert r["last_buy_date"] == "2026-11-05"

    def test_dca_never_bought(self):
        r, _ = R.plan_restore("dca", None, None, None)
        assert r == {"last_buy_date": None}

    @pytest.mark.parametrize("stype", ["volatility_breakout", "momentum_coin"])
    def test_last_buy_means_holding_with_entry(self, stype):
        r, why = R.plan_restore(stype, None, _fill("BUY", 103_000_000), _fill("BUY", 103_000_000))
        assert why == "" and r["position"] is True and r["entry_price"] == 103_000_000

    @pytest.mark.parametrize("stype", ["volatility_breakout", "momentum_coin"])
    def test_last_sell_means_flat(self, stype):
        r, _ = R.plan_restore(stype, None, _fill("SELL"), _fill("BUY"))
        assert r["position"] is False

    @pytest.mark.parametrize("stype", ["volatility_breakout", "momentum_coin"])
    def test_holding_without_entry_price_is_not_resumed(self, stype):
        r, why = R.plan_restore(stype, None, _fill("BUY", None), None)
        assert r is None and why == R.NOTE_NO_ENTRY_PRICE

    def test_vb_holding_marks_todays_target_as_done(self):
        """VB 는 날이 바뀐 첫 틱에 position 을 False 로 되돌린다 — 오늘 산 보유를 잊지 않게."""
        r, _ = R.plan_restore("volatility_breakout", None, _fill("BUY"), _fill("BUY"))
        assert r["last_calc_date"] == TODAY

    def test_grid_without_snapshot_is_not_resumed(self):
        r, why = R.plan_restore("grid", None, None, None)
        assert r is None and why == R.NOTE_GRID_NO_SNAPSHOT

    def test_grid_with_snapshot_restores_orders(self):
        snap = {"initialized": True, "grid_orders": {"100.0": "o1", "120.0": "o2"}, "grid_levels": [100.0, 120.0]}
        r, _ = R.plan_restore("grid", snap, None, None)
        assert r["initialized"] is True and r["grid_orders"] == {"100.0": "o1", "120.0": "o2"}

    def test_unknown_type(self):
        assert R.plan_restore("nope", None, None, None)[0] is None


# ── 러너 동작: 복원된 상태로 이중주문이 안 나는가 ────────────────────────

class _Adapter:
    def __init__(self, coin=0.0):
        self.calls = []
        self.coin = coin

    async def connect(self, *_a):
        return True

    async def buy_market(self, market, amount):
        self.calls.append(("buy_market", market, amount))
        return SimpleNamespace(success=True, order_id="B1", message="")

    async def sell_market(self, market, volume):
        self.calls.append(("sell_market", market, volume))
        return SimpleNamespace(success=True, order_id="S1", message="")

    async def buy_limit(self, market, price, volume):
        self.calls.append(("buy_limit", price))
        return SimpleNamespace(success=True, order_id=f"L{price}", message="")

    sell_limit = buy_limit

    async def get_open_orders(self, market):
        return [SimpleNamespace(order_id="o1"), SimpleNamespace(order_id="o2")]

    async def get_balance(self, currency=None):
        if currency == "KRW":
            return [SimpleNamespace(currency="KRW", balance=1_000_000)]
        return [SimpleNamespace(currency=currency, balance=self.coin)]


def _ticker(price, high=None, low=None, prev=None):
    return SimpleNamespace(trade_price=price, high_price=high or price * 1.01,
                           low_price=low or price * 0.99, prev_closing_price=prev or price * 0.98)


def _start(stype, adapter, restore, config=None):
    mgr = CoinStrategyManager()
    with patch("app.services.coin_strategy_engine.get_crypto_exchange", return_value=adapter), \
         patch.object(CoinStrategyManager, "_tick_loop", new=lambda self, sid: asyncio.sleep(0)):
        asyncio.run(mgr.start_strategy(
            strategy_id=1, user_id=1, exchange="upbit", market="KRW-BTC", strategy_type=stype,
            config=config or {}, access_key="a", secret_key="s", restore_internal=restore))
    return mgr._runners[1]


def _no_journal():
    return patch("app.services.trade_log_service.record_trade", return_value=1)


def test_dca_resumed_after_todays_buy_does_not_buy_again():
    ad = _Adapter()
    restore, _ = R.plan_restore("dca", None, _fill("BUY"), _fill("BUY"))
    runner = _start("dca", ad, restore)
    with _no_journal():
        asyncio.run(runner.run_cycle(_ticker(100)))
    assert ad.calls == []


def test_dca_without_restore_would_buy_again_the_regression_we_prevent():
    ad = _Adapter()
    runner = _start("dca", ad, None)
    with _no_journal():
        asyncio.run(runner.run_cycle(_ticker(100)))
    assert ad.calls and ad.calls[0][0] == "buy_market"


def test_vb_resumed_while_holding_does_not_buy_again_and_still_stops_loss():
    ad = _Adapter(coin=0.01)
    restore, _ = R.plan_restore("volatility_breakout", None, _fill("BUY", 100.0), _fill("BUY", 100.0))
    runner = _start("volatility_breakout", ad, restore,
                    {"vb_stop_loss": 2.0, "vb_take_profit": 3.0, "vb_sell_at_close": False})
    with _no_journal():
        asyncio.run(runner.run_cycle(_ticker(101, high=200, low=10, prev=10)))  # 돌파 조건이어도
    assert not any(c[0] == "buy_market" for c in ad.calls)
    with _no_journal():
        asyncio.run(runner.run_cycle(_ticker(97)))  # -3% → 손절
    assert ("sell_market", "KRW-BTC", 0.01) in ad.calls


def test_grid_resumed_does_not_lay_a_second_grid():
    ad = _Adapter()
    snap = {"initialized": True, "grid_orders": {"100.0": "o1", "120.0": "o2"}, "grid_levels": [100.0, 120.0]}
    restore, _ = R.plan_restore("grid", snap, None, None)
    runner = _start("grid", ad, restore, {"grid_count": 2, "grid_interval_pct": 10})
    with _no_journal():
        asyncio.run(runner.run_cycle(_ticker(110)))
    assert ad.calls == []  # 두 주문 모두 미체결로 살아 있다 → 아무것도 안 낸다


def test_grid_resumed_places_counter_order_for_filled_level():
    ad = _Adapter()
    ad.get_open_orders = lambda m: asyncio.sleep(0, result=[SimpleNamespace(order_id="o2")])
    snap = {"initialized": True, "grid_orders": {"100.0": "o1", "120.0": "o2"}, "grid_levels": [100.0, 120.0]}
    restore, _ = R.plan_restore("grid", snap, None, None)
    runner = _start("grid", ad, restore, {"grid_count": 2, "grid_interval_pct": 10})
    with _no_journal():
        asyncio.run(runner.run_cycle(_ticker(110)))
    assert len(ad.calls) == 1  # 100 매수가 체결된 칸 하나에만 반대편 매도


# ── 틱 루프의 스냅숏 저장 ───────────────────────────────────────────

def test_snapshot_only_keeps_resume_keys():
    snap = R.snapshot_internal("grid", {"grid_orders": {"1": "a"}, "grid_levels": [1], "initialized": True,
                                        "grid_fills": [1, 2], "stop_cancel": {}})
    assert set(snap) == {"grid_orders", "grid_levels", "initialized"}
    assert "prices" not in (R.snapshot_internal("momentum_coin", {"prices": [1, 2]}) or {})


def test_tick_loop_persists_grid_snapshot_after_cycle():
    ad = _Adapter()
    mgr = CoinStrategyManager()
    written = []
    state = StrategyState(strategy_id=7, user_id=1, exchange="upbit", market="KRW-BTC",
                          strategy_type="grid", config={"grid_count": 2, "grid_interval_pct": 10},
                          status="running", started_at=datetime.now(timezone.utc))
    runner = GridStrategy(ad, state)
    asyncio.run(runner.on_start())
    mgr._runners[7] = runner

    async def ticker(_m):
        return _ticker(110)

    ad.get_ticker = ticker

    def fake_write_internal(sid, stype, snap):
        written.append((sid, stype, snap))
        state.status = "stopped"  # 한 바퀴만
        return True

    with _no_journal(), \
         patch.object(CoinStrategyManager, "_read_halt_blocks", staticmethod(lambda: {})), \
         patch.object(CoinStrategyManager, "_write_internal", staticmethod(fake_write_internal)), \
         patch.object(CoinStrategyManager, "_write_performance", staticmethod(lambda *a: True)), \
         patch.object(CoinStrategyManager, "_read_is_active", staticmethod(lambda sid: (True, False))), \
         patch("app.services.coin_strategy_engine.asyncio.sleep", new=lambda s, _real=asyncio.sleep: _real(0)):
        # 저장이 빠지면 루프가 안 끝난다 — 멈추지 말고 실패로 끝나게 상한을 둔다.
        async def _bounded():
            try:
                await asyncio.wait_for(mgr._tick_loop(7), timeout=3)
            except asyncio.TimeoutError:
                state.status = "stopped"
        asyncio.run(_bounded())
    assert written and written[0][0] == 7 and written[0][2]["initialized"] is True
    assert written[0][2]["grid_orders"]


# ── 워커 여럿 ──────────────────────────────────────────────────────

def test_process_lock_is_idempotent_within_a_process(tmp_path, monkeypatch):
    monkeypatch.setattr(R, "_LOCK_HANDLE", None)
    monkeypatch.setenv("ALPHA_COIN_RESUME_LOCK", str(tmp_path / "lock"))
    assert R._acquire_process_lock() is True
    assert R._acquire_process_lock() is True
    R._LOCK_HANDLE.close()
    monkeypatch.setattr(R, "_LOCK_HANDLE", None)


def test_resume_disabled_by_env(monkeypatch):
    monkeypatch.setenv("ALPHA_COIN_RESUME", "0")
    assert asyncio.run(R.resume_coin_strategies(delay_sec=0)) == {"resumed": 0, "not_resumed": 0, "errors": 0}


def test_resume_end_to_end_with_fake_db(monkeypatch):
    """대상 2건: DCA(오늘 매수함 → 켠다), 그리드(스냅숏 없음 → 안 켠다·사유 기록)."""
    monkeypatch.setenv("ALPHA_COIN_RESUME", "1")
    monkeypatch.setattr(R, "_acquire_process_lock", lambda: True)
    targets = [
        {"id": 11, "user_id": 1, "name": "d", "type": "dca", "exchange": "upbit", "market": "KRW-BTC",
         "settings": {}, "snapshot": None, "last_fill": _fill("BUY"), "last_buy": _fill("BUY")},
        {"id": 12, "user_id": 1, "name": "g", "type": "grid", "exchange": "upbit", "market": "KRW-BTC",
         "settings": {}, "snapshot": None, "last_fill": None, "last_buy": None},
    ]
    notes = []
    monkeypatch.setattr(R, "_load_targets", lambda: targets)
    monkeypatch.setattr(R, "_keys_and_gate", lambda uid, ex: (("a", "s"), None))
    monkeypatch.setattr(R, "_write_note", lambda sid, note, resumed: notes.append((sid, resumed, note)))

    from app.services import coin_strategy_engine as E
    mgr = CoinStrategyManager()
    monkeypatch.setattr(E, "coin_strategy_manager", mgr)
    ad = _Adapter()
    with patch("app.services.coin_strategy_engine.get_crypto_exchange", return_value=ad), \
         patch.object(CoinStrategyManager, "_tick_loop", new=lambda self, sid: asyncio.sleep(0)), \
         _no_journal():
        stats = asyncio.run(R.resume_coin_strategies(delay_sec=0))
    assert stats == {"resumed": 1, "not_resumed": 1, "errors": 0}
    assert 11 in mgr._runners and 12 not in mgr._runners
    assert mgr._runners[11].state.internal["last_buy_date"] == TODAY
    assert (11, True, R.NOTE_RESUMED) in notes
    assert (12, False, R.NOTE_GRID_NO_SNAPSHOT) in notes
