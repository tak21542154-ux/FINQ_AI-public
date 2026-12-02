"""돌파·모멘텀 전략은 «자기가 산 수량만» 판다 (2026-11-06).

★근거★ 종전에는 익절·손절·종가청산·[중지] 청산 때 그 코인 **잔고 전체**를 시장가로
팔았다. 고객이 원래 0.5 BTC 를 들고 있고 전략이 0.001 BTC 를 샀다면, 손절 한 번에
0.501 BTC 가 팔렸다(고객이 맡기지 않은 자산의 실주문).

고정하는 계약:
  · 매수 직후 잔고 증가분을 `held_qty` 로 재 두고, 팔 때는 min(현재 잔고, held_qty).
  · 고객이 일부를 직접 팔아 잔고가 held_qty 보다 적으면 남은 만큼만 판다.
  · 산 수량을 모르면(업그레이드 전 포지션) 종전대로 잔고 기준 — 동작 후퇴 없음.
  · 잔고 반영이 늦으면 주문금액/가격 추정치로 상한을 둔다. 추정치는 매매일지 qty 칸에 쓰지 않는다(§178).
  · 재시작 재개 때 매매일지 BUY 줄의 qty(실측)로 held_qty 를 되살린다.
"""
import asyncio
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from app.services import coin_strategy_resume as R
from app.services.coin_strategy_engine import (
    CoinStrategyManager, CoinStrategyRunner, MomentumCoinStrategy, VolatilityBreakoutStrategy,
)

TODAY = datetime.now(timezone.utc).strftime("%Y-%m-%d")


class _Adapter:
    """매수하면 코인 잔고가 `bought` 만큼 는다 — `lag` 번의 조회 동안은 반영이 늦는다."""

    def __init__(self, coin=0.0, bought=0.001, lag=0):
        self.coin = coin
        self.bought = bought
        self.lag = lag
        self.calls = []

    async def connect(self, *_a):
        return True

    async def buy_market(self, market, amount):
        self.calls.append(("buy_market", market, amount))
        self._pending = self.bought
        return SimpleNamespace(success=True, order_id="B1", message="")

    async def sell_market(self, market, volume):
        self.calls.append(("sell_market", market, volume))
        self.coin -= volume
        return SimpleNamespace(success=True, order_id="S1", message="")

    async def get_balance(self, currency=None):
        if currency == "KRW":
            return [SimpleNamespace(currency="KRW", balance=1_000_000)]
        if getattr(self, "_pending", 0):
            if self.lag > 0:
                self.lag -= 1
            else:
                self.coin += self._pending
                self._pending = 0
        return [SimpleNamespace(currency=currency, balance=self.coin)]


@pytest.fixture(autouse=True)
def _fast_settle():
    with patch.object(CoinStrategyRunner, "_BALANCE_SETTLE_SEC", 0.0):
        yield


def _start(stype, adapter, restore=None, config=None):
    mgr = CoinStrategyManager()
    with patch("app.services.coin_strategy_engine.get_crypto_exchange", return_value=adapter), \
         patch.object(CoinStrategyManager, "_tick_loop", new=lambda self, sid: asyncio.sleep(0)):
        asyncio.run(mgr.start_strategy(
            strategy_id=1, user_id=1, exchange="upbit", market="KRW-BTC", strategy_type=stype,
            config=config or {}, access_key="a", secret_key="s", restore_internal=restore))
    return mgr._runners[1]


def _ticker(price, high=None, low=None, prev=None):
    return SimpleNamespace(trade_price=price, high_price=high or price * 1.01,
                           low_price=low or price * 0.99, prev_closing_price=prev or price * 0.98)


VB_CFG = {"vb_stop_loss": 2.0, "vb_take_profit": 3.0, "vb_sell_at_close": False, "vb_invest_ratio": 0.1}


def _sells(ad):
    return [c[2] for c in ad.calls if c[0] == "sell_market"]


def test_vb_stop_loss_sells_only_what_it_bought_not_the_customers_coins():
    ad = _Adapter(coin=0.5, bought=0.001)
    runner = _start("volatility_breakout", ad, config=VB_CFG)
    with patch("app.services.trade_log_service.record_trade", return_value=1) as rec:
        asyncio.run(runner.run_cycle(_ticker(100, high=110, low=90, prev=90)))  # 목표가 98 돌파 → 매수
        assert runner.state.internal["position"] is True
        assert runner.state.internal["held_qty"] == pytest.approx(0.001)
        asyncio.run(runner.run_cycle(_ticker(97, high=110, low=90, prev=90)))  # -3% → 손절
    assert _sells(ad) == [pytest.approx(0.001)]
    assert ad.coin == pytest.approx(0.5)  # 고객 원래 보유는 그대로
    buy_rows = [c.kwargs for c in rec.call_args_list if c.kwargs.get("side") == "BUY"]
    assert buy_rows and buy_rows[0]["qty"] == pytest.approx(0.001)
    assert buy_rows[0]["meta"]["held_qty_source"] == "balance_delta"
    assert runner.state.internal["held_qty"] is None  # 청산 뒤 비운다


def test_vb_stop_button_exit_sells_only_held_qty():
    ad = _Adapter(coin=0.5, bought=0.002)
    runner = _start("volatility_breakout", ad, config=VB_CFG)
    with patch("app.services.trade_log_service.record_trade", return_value=1):
        asyncio.run(runner.run_cycle(_ticker(100, high=110, low=90, prev=90)))
        asyncio.run(runner.on_stop())
    assert _sells(ad) == [pytest.approx(0.002)]
    assert runner.state.internal["stop_exit"]["volume"] == pytest.approx(0.002)


def test_momentum_exit_sells_only_held_qty():
    ad = _Adapter(coin=1.0, bought=0.003)
    runner = _start("momentum_coin", ad)
    with patch("app.services.trade_log_service.record_trade", return_value=1):
        res = asyncio.run(runner._buy_and_track(300_000, 100_000_000))
        assert res.success
        runner.state.internal["position"] = True
        asyncio.run(runner.on_stop())
    assert _sells(ad) == [pytest.approx(0.003)]
    assert ad.coin == pytest.approx(1.0)


def test_customer_sold_part_manually_sells_only_what_remains():
    ad = _Adapter(coin=0.0, bought=0.004)
    runner = _start("volatility_breakout", ad, config=VB_CFG)
    with patch("app.services.trade_log_service.record_trade", return_value=1):
        asyncio.run(runner.run_cycle(_ticker(100, high=110, low=90, prev=90)))
        ad.coin = 0.001  # 고객이 앱에서 0.003 을 직접 팔았다
        asyncio.run(runner.run_cycle(_ticker(97, high=110, low=90, prev=90)))
    assert _sells(ad) == [pytest.approx(0.001)]


def test_unknown_held_qty_keeps_legacy_full_balance_behaviour():
    """업그레이드 전 포지션(산 수량 기록 없음) — 종전 동작 그대로(후퇴 없음)."""
    ad = _Adapter(coin=0.01)
    restore, _ = R.plan_restore("volatility_breakout", None,
                                {"side": "BUY", "price": 100.0, "date": TODAY}, None)
    assert "held_qty" not in restore
    runner = _start("volatility_breakout", ad, restore, VB_CFG)
    with patch("app.services.trade_log_service.record_trade", return_value=1):
        asyncio.run(runner.run_cycle(_ticker(97)))
    assert _sells(ad) == [pytest.approx(0.01)]


def test_balance_lag_falls_back_to_estimate_and_journal_qty_stays_empty():
    ad = _Adapter(coin=0.5, bought=0.001, lag=5)  # 두 번 다시 읽어도 아직 반영 안 됨
    runner = _start("volatility_breakout", ad, config=VB_CFG)
    with patch("app.services.trade_log_service.record_trade", return_value=1) as rec:
        asyncio.run(runner.run_cycle(_ticker(100, high=110, low=90, prev=90)))
    amount = [c[2] for c in ad.calls if c[0] == "buy_market"][0]
    assert runner.state.internal["held_qty_source"] == "estimate"
    assert runner.state.internal["held_qty"] == pytest.approx(amount / 100)
    buy = [c.kwargs for c in rec.call_args_list if c.kwargs.get("side") == "BUY"][0]
    assert buy["qty"] is None  # §178 — 추정치를 체결 수량 칸에 쓰지 않는다
    assert buy["meta"]["qty_estimate"] == pytest.approx(amount / 100)


def test_balance_read_failure_before_buy_uses_estimate_not_full_balance():
    ad = _Adapter(coin=0.5, bought=0.001)
    runner = _start("volatility_breakout", ad, config=VB_CFG)
    orig = ad.get_balance
    state = {"n": 0}

    async def flaky(currency=None):
        if currency != "KRW":
            state["n"] += 1
            if state["n"] == 1:
                raise RuntimeError("timeout")
        return await orig(currency)

    ad.get_balance = flaky
    with patch("app.services.trade_log_service.record_trade", return_value=1):
        asyncio.run(runner.run_cycle(_ticker(100, high=110, low=90, prev=90)))
    assert runner.state.internal["held_qty_source"] == "estimate"


# ── 재시작 재개 ──────────────────────────────────────────────────────

@pytest.mark.parametrize("stype", ["volatility_breakout", "momentum_coin"])
def test_resume_restores_held_qty_from_journal_first(stype):
    r, _ = R.plan_restore(stype, {"held_qty": 9.0},
                          {"side": "BUY", "price": 100.0, "qty": 0.002, "date": TODAY}, None)
    assert r["held_qty"] == 0.002 and r["held_qty_source"] == "journal"


@pytest.mark.parametrize("stype", ["volatility_breakout", "momentum_coin"])
def test_resume_falls_back_to_snapshot_held_qty(stype):
    r, _ = R.plan_restore(stype, {"held_qty": 0.003, "held_qty_source": "estimate"},
                          {"side": "BUY", "price": 100.0, "qty": None, "date": TODAY}, None)
    assert r["held_qty"] == 0.003 and r["held_qty_source"] == "estimate"


def test_flat_resume_does_not_carry_held_qty():
    r, _ = R.plan_restore("momentum_coin", {"held_qty": 0.003},
                          {"side": "SELL", "price": 100.0, "qty": 0.003, "date": TODAY}, None)
    assert "held_qty" not in r


def test_resumed_vb_with_customer_coins_sells_only_journal_qty():
    ad = _Adapter(coin=0.5 + 0.002)
    restore, _ = R.plan_restore("volatility_breakout", None,
                                {"side": "BUY", "price": 100.0, "qty": 0.002, "date": TODAY}, None)
    runner = _start("volatility_breakout", ad, restore, VB_CFG)
    with patch("app.services.trade_log_service.record_trade", return_value=1):
        asyncio.run(runner.run_cycle(_ticker(97)))
    assert _sells(ad) == [pytest.approx(0.002)]


def test_snapshot_keeps_held_qty_for_both():
    for stype in ("volatility_breakout", "momentum_coin"):
        snap = R.snapshot_internal(stype, {"held_qty": 0.1, "held_qty_source": "balance_delta", "prices": [1]})
        assert snap["held_qty"] == 0.1 and "prices" not in snap


def test_fill_row_carries_qty():
    row = SimpleNamespace(side="buy", filled_price=None, price=100.0, filled_qty=None, qty=0.002,
                          created_at=datetime.now(timezone.utc))
    assert R._fill_row(row)["qty"] == 0.002


# ── 주문 산정은 «가용» 으로 (코인원·빗썸 balance=총 보유) ─────────────────

from app.adapters.crypto_base import CryptoBalance, available_amount  # noqa: E402


def test_available_amount_per_exchange_shape():
    # 코인원·빗썸: balance 가 총 보유, total 미설정
    assert available_amount(CryptoBalance(currency="KRW", balance=1_000_000, locked=600_000)) == 400_000
    # 업비트: balance 가 이미 가용, total 이 총 보유
    assert available_amount(CryptoBalance(currency="KRW", balance=400_000, locked=600_000, total=1_000_000)) == 400_000
    # 테스트 더미(locked 없음)·이상값
    assert available_amount(SimpleNamespace(balance=5.0)) == 5.0
    assert available_amount(CryptoBalance(balance=1.0, locked=2.0)) == 0.0


class _CoinoneShaped(_Adapter):
    """코인원처럼 balance=총 보유, locked 별도 — KRW 60만원이 미체결 주문에 묶여 있다."""

    async def get_balance(self, currency=None):
        if currency == "KRW":
            return [CryptoBalance(currency="KRW", balance=1_000_000, locked=600_000)]
        rows = await super().get_balance(currency)
        return [CryptoBalance(currency=currency, balance=rows[0].balance + 0.2, locked=0.2)]


def test_vb_buy_amount_excludes_locked_krw_on_coinone_shape():
    ad = _CoinoneShaped(coin=0.0, bought=0.001)
    runner = _start("volatility_breakout", ad, config={**VB_CFG, "vb_invest_ratio": 0.5})
    with patch("app.services.trade_log_service.record_trade", return_value=1):
        asyncio.run(runner.run_cycle(_ticker(100, high=110, low=90, prev=90)))
    amounts = [c[2] for c in ad.calls if c[0] == "buy_market"]
    assert amounts == [pytest.approx(200_000)]  # (100만 − 묶인 60만) × 0.5 — 종전엔 50만


def test_legacy_sell_never_includes_locked_coin_on_coinone_shape():
    ad = _CoinoneShaped(coin=0.01)
    restore, _ = R.plan_restore("volatility_breakout", None,
                                {"side": "BUY", "price": 100.0, "date": TODAY}, None)
    runner = _start("volatility_breakout", ad, restore, VB_CFG)
    with patch("app.services.trade_log_service.record_trade", return_value=1):
        asyncio.run(runner.run_cycle(_ticker(97)))
    assert _sells(ad) == [pytest.approx(0.01)]  # 묶인 0.2 는 팔 수 없다 — 넣으면 거래소 거절
