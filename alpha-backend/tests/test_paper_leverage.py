"""선물 모의투자 — 레버리지·증거금·청산가.

★왜 필요한가★ 선물은 배율이 핵심인데, 예전에는 현물과 똑같이 1배로만 체결했다.
명목금액 전액이 예수금에서 빠지니 레버리지가 아예 동작하지 않았고, 청산가도
보여주지 않아 고객이 자기가 얼마나 위험한 자리에 있는지 알 수 없었다.

롱·숏 양방향을 지원한다. 숏은 수량을 음수로 들고, 손익 식
(현재가 − 진입가) x 수량 이 부호까지 알아서 뒤집는다.
"""

import pytest

from app.engine.paper_account import Holding, PaperAccount
from app.engine.paper_fill import BookLevel, MarketSnapshot, no_tick
from app.services.paper_trading_service import market_config


def _snap(price=77_000.0, depth=100.0):
    return MarketSnapshot(
        code="BTC/USDT:USDT", last_price=price,
        asks=(BookLevel(price=price, qty=depth),),
        bids=(BookLevel(price=price, qty=depth),),
        source="binance_future",
    )


def _futures_acct(cash=7_000.0, leverage=None):
    """선물 계좌 — 자산군 설정을 그대로 적용한다(손으로 옮겨 적지 않는다)."""
    cfg = market_config("futures")
    a = PaperAccount(cash=cash, seed_cash=cash)
    a.commission_rate = cfg["commission_rate"]
    a.sell_tax_rate = cfg["sell_tax_rate"]
    a.tick_rule = cfg["tick_rule"]
    a.integer_qty = cfg["integer_qty"]
    a.min_order_amount = cfg["min_order_amount"]
    a.amount_decimals = cfg["amount_decimals"]
    a.leverage = leverage if leverage is not None else cfg["leverage"]
    a.maintenance_margin_rate = cfg["maintenance_margin_rate"]
    a.short_supported = cfg.get("short_supported", False)
    return a


# ── 설정 ──────────────────────────────────────────────────────────────────

class TestFuturesConfig:
    def test_futures_has_leverage(self):
        cfg = market_config("futures")
        assert cfg["leverage"] > 1.0
        assert cfg["maintenance_margin_rate"] > 0

    def test_only_futures_is_leveraged(self):
        """★현물·주식에 배율이 붙으면 안 된다★ 붙는 순간 예수금 계산이 통째로 달라진다."""
        for name in ("kr_stock", "crypto", "us_stock", "spot"):
            assert market_config(name).get("leverage", 1.0) == 1.0, name

    def test_short_supported_on_futures(self):
        """선물은 숏이 되어야 한다 — 하락장 연습이 안 되면 반쪽이다."""
        assert market_config("futures")["short_supported"] is True


# ── 증거금 ────────────────────────────────────────────────────────────────

class TestMargin:
    def test_only_margin_is_deducted(self):
        """3배면 명목의 1/3 만 예수금에서 빠져야 한다."""
        a = _futures_acct(cash=7_000.0, leverage=3.0)
        r = a.place_order("BTC/USDT:USDT", "buy", 0.1, _snap(77_000), "시장가")
        assert r["ok"] is True
        notional = 0.1 * 77_000                      # 7,700
        margin = notional / 3.0                      # 2,566.67
        spent = 7_000.0 - a.cash
        assert spent == pytest.approx(margin + r["commission"], abs=0.05)

    def test_leverage_lets_you_open_bigger_than_cash(self):
        """★레버리지의 존재 이유★ 예수금보다 큰 명목을 잡을 수 있어야 한다."""
        a = _futures_acct(cash=7_000.0, leverage=3.0)
        r = a.place_order("BTC/USDT:USDT", "buy", 0.2, _snap(77_000), "시장가")
        assert r["ok"] is True
        h = a.holdings["BTC/USDT:USDT"]
        assert h.notional > 7_000.0, "명목이 예수금보다 커야 레버리지가 동작한 것"
        assert h.margin < 7_000.0

    def test_margin_recorded_on_position(self):
        a = _futures_acct(leverage=3.0)
        a.place_order("BTC/USDT:USDT", "buy", 0.1, _snap(77_000), "시장가")
        h = a.holdings["BTC/USDT:USDT"]
        assert h.leverage == 3.0
        assert h.margin == pytest.approx(0.1 * 77_000 / 3.0, abs=0.05)

    def test_insufficient_margin_shrinks_or_rejects(self):
        """증거금이 모자라면 살 수 있는 만큼만 — 예수금이 음수가 되면 안 된다."""
        a = _futures_acct(cash=100.0, leverage=3.0)
        r = a.place_order("BTC/USDT:USDT", "buy", 1.0, _snap(77_000), "시장가")
        assert a.cash >= 0
        if r["ok"]:
            assert r["filled_qty"] < 1.0


# ── 손익 ──────────────────────────────────────────────────────────────────

class TestLeveragedPnL:
    def test_profit_is_amplified(self):
        """★핵심★ 명목 기준으로 손익이 난다 — 증거금 대비 수익률이 배율만큼 커진다."""
        a = _futures_acct(cash=7_000.0, leverage=3.0)
        a.place_order("BTC/USDT:USDT", "buy", 0.1, _snap(77_000), "시장가")
        margin = a.holdings["BTC/USDT:USDT"].margin
        a.place_order("BTC/USDT:USDT", "sell", 0.1, _snap(80_000), "시장가")
        gain = 0.1 * (80_000 - 77_000)               # 명목 기준 +300
        assert a.realized_pnl == pytest.approx(gain, abs=10)
        # 증거금(약 2,567) 대비 약 11.7% — 명목 대비 3.9% 의 3배
        assert a.realized_pnl / margin > 0.10

    def test_margin_returns_to_cash_on_close(self):
        a = _futures_acct(cash=7_000.0, leverage=3.0)
        a.place_order("BTC/USDT:USDT", "buy", 0.1, _snap(77_000), "시장가")
        a.place_order("BTC/USDT:USDT", "sell", 0.1, _snap(77_000), "시장가")
        assert "BTC/USDT:USDT" not in a.holdings
        # 같은 가격 왕복 → 수수료만큼만 줄어야 한다(증거금은 전부 돌아온다)
        assert a.cash == pytest.approx(7_000.0, abs=10)

    def test_loss_is_amplified(self):
        a = _futures_acct(cash=7_000.0, leverage=3.0)
        a.place_order("BTC/USDT:USDT", "buy", 0.1, _snap(77_000), "시장가")
        a.place_order("BTC/USDT:USDT", "sell", 0.1, _snap(74_000), "시장가")
        assert a.realized_pnl < 0
        assert a.realized_pnl == pytest.approx(-0.1 * 3_000, abs=10)


# ── 청산가 ────────────────────────────────────────────────────────────────

class TestLiquidationPrice:
    def test_spot_has_no_liquidation(self):
        """1배는 청산 개념이 없다 — 없는 값을 숫자로 지어내면 안 된다."""
        h = Holding(code="X", qty=1, avg_price=100.0, leverage=1.0)
        assert h.liquidation_price(0.004) is None

    @pytest.mark.parametrize("lev,expect_pct", [(2.0, 0.504), (3.0, 0.671), (10.0, 0.904)])
    def test_liquidation_price_by_leverage(self, lev, expect_pct):
        """배율이 높을수록 청산가가 진입가에 붙는다 — 10배면 10%만 빠져도 끝난다."""
        h = Holding(code="X", qty=1, avg_price=100.0, leverage=lev)
        liq = h.liquidation_price(0.004)
        assert liq == pytest.approx(100.0 * expect_pct, abs=0.5)

    def test_portfolio_exposes_liquidation(self):
        """★화면에 반드시 나가야 한다★ 배율만 보여주고 청산가를 숨기면 위험하다."""
        a = _futures_acct(leverage=3.0)
        a.place_order("BTC/USDT:USDT", "buy", 0.05, _snap(77_000), "시장가")
        v = a.valuation({"BTC/USDT:USDT": 77_000.0})
        row = v["holdings"][0]
        assert row["leverage"] == 3.0
        assert row["margin"] > 0
        assert row["liquidation_price"] is not None
        assert row["liquidation_gap_pct"] is not None
        assert row["liquidation_price"] < row["avg_price"], "롱 청산가는 진입가보다 아래"


# ── 하위호환 ──────────────────────────────────────────────────────────────

class TestBackwardCompatible:
    def test_spot_account_unchanged(self):
        """★현물 계좌 동작은 한 톨도 바뀌면 안 된다★ 명목 전액이 빠져야 한다."""
        a = PaperAccount(cash=10_000.0, seed_cash=10_000.0)
        a.commission_rate = 0.0
        a.tick_rule = no_tick
        a.integer_qty = False
        r = a.place_order("X", "buy", 0.1, _snap(1_000), "시장가")
        assert r["ok"] is True
        assert a.cash == pytest.approx(10_000.0 - 100.0, abs=0.01)

    def test_old_holding_data_loads_as_spot(self):
        """예전 저장 데이터에는 leverage 키가 없다 — 1배 현물로 복원돼야 한다."""
        acc = PaperAccount.from_dict({
            "cash": 1000.0, "seed_cash": 1000.0,
            "holdings": {"X": {"code": "X", "qty": 1, "avg_price": 100.0}},
        })
        assert acc.holdings["X"].leverage == 1.0
        assert acc.holdings["X"].margin == 0.0

    def test_leveraged_holding_survives_roundtrip(self):
        a = _futures_acct(leverage=3.0)
        a.place_order("BTC/USDT:USDT", "buy", 0.05, _snap(77_000), "시장가")
        restored = PaperAccount.from_dict(a.to_dict())
        h = restored.holdings["BTC/USDT:USDT"]
        assert h.leverage == 3.0
        assert h.margin == pytest.approx(a.holdings["BTC/USDT:USDT"].margin, abs=0.01)


# ── 강제청산 ──────────────────────────────────────────────────────────────

class TestForcedLiquidation:
    """청산가를 계산해 보여주기만 하고 도달해도 그대로 두면, 고객은 이미 증거금이
    다 날아간 자리에서 '아직 살아 있다' 고 착각한 채 연습하게 된다."""

    def _opened(self, leverage=3.0, entry=77_000.0, qty=0.05):
        a = _futures_acct(cash=7_000.0, leverage=leverage)
        a.place_order("BTC/USDT:USDT", "buy", qty, _snap(entry), "시장가")
        return a

    def test_liquidates_when_price_hits(self):
        a = self._opened(leverage=3.0, entry=77_000.0)
        liq = a.holdings["BTC/USDT:USDT"].liquidation_price(a.maintenance_margin_rate)
        done = a.check_liquidations({"BTC/USDT:USDT": liq - 1})
        assert len(done) == 1
        assert "BTC/USDT:USDT" not in a.holdings, "청산됐으면 포지션이 사라져야 한다"
        assert done[0]["lost_margin"] > 0

    def test_margin_is_lost_not_returned(self):
        """★청산은 증거금을 모두 잃는 사건★ 돌려주면 연습이 거짓이 된다."""
        a = self._opened()
        margin = a.holdings["BTC/USDT:USDT"].margin
        cash_before = a.cash
        liq = a.holdings["BTC/USDT:USDT"].liquidation_price(a.maintenance_margin_rate)
        a.check_liquidations({"BTC/USDT:USDT": liq - 1})
        assert a.cash == pytest.approx(cash_before), "청산으로 현금이 늘면 안 된다"
        assert a.realized_pnl == pytest.approx(-margin, abs=0.01)

    def test_not_liquidated_above_price(self):
        a = self._opened()
        assert a.check_liquidations({"BTC/USDT:USDT": 76_000.0}) == []
        assert "BTC/USDT:USDT" in a.holdings

    def test_missing_price_does_not_liquidate(self):
        """★시세를 모르는데 청산부터 하면 멀쩡한 포지션이 사라진다★(§178)"""
        a = self._opened()
        assert a.check_liquidations({}) == []
        assert a.check_liquidations({"BTC/USDT:USDT": 0}) == []
        assert "BTC/USDT:USDT" in a.holdings

    def test_spot_never_liquidates(self):
        """1배 현물은 청산 개념이 없다 — 가격이 아무리 빠져도 포지션은 남는다."""
        a = PaperAccount(cash=10_000.0, seed_cash=10_000.0)
        a.commission_rate = 0.0
        a.tick_rule = no_tick
        a.integer_qty = False
        a.place_order("X", "buy", 1.0, _snap(1_000), "시장가")
        assert a.check_liquidations({"X": 1.0}) == []
        assert "X" in a.holdings

    def test_liquidation_recorded_in_trades(self):
        """고객이 나중에 '왜 사라졌지' 할 때 근거가 남아야 한다."""
        a = self._opened()
        liq = a.holdings["BTC/USDT:USDT"].liquidation_price(a.maintenance_margin_rate)
        a.check_liquidations({"BTC/USDT:USDT": liq - 1})
        last = a.trades[-1]
        assert last["side"] == "liquidation"
        assert last["realized_pnl"] < 0
        assert last["fill_model"] == "liquidation"

    def test_reason_explains_what_happened(self):
        a = self._opened()
        liq = a.holdings["BTC/USDT:USDT"].liquidation_price(a.maintenance_margin_rate)
        done = a.check_liquidations({"BTC/USDT:USDT": liq - 1})
        assert "강제청산" in done[0]["reason"]
        assert "증거금 전액 손실" in done[0]["reason"]

    def test_higher_leverage_liquidates_sooner(self):
        """★배율의 대가★ 10배는 3배보다 훨씬 얕은 하락에서 죽는다.

        진입 77,000 기준 청산가:
            3배  → 77,000 x (1 - 1/3  + 0.004) = 약 51,600  (-33% 여야 죽음)
            10배 → 77,000 x (1 - 1/10 + 0.004) = 약 69,600  (-9.6% 면 죽음)
        그 사이 가격(69,000)에서는 10배만 청산된다.
        """
        a3, a10 = self._opened(leverage=3.0), self._opened(leverage=10.0)
        liq3 = a3.holdings["BTC/USDT:USDT"].liquidation_price(0.004)
        liq10 = a10.holdings["BTC/USDT:USDT"].liquidation_price(0.004)
        assert liq10 > liq3, "10배 청산가가 진입가에 더 가까워야 한다"

        between = 69_000.0
        assert liq3 < between < liq10, "두 청산가 사이 가격이어야 대비가 된다"
        assert a10.check_liquidations({"BTC/USDT:USDT": between}), "10배는 청산"
        assert a3.check_liquidations({"BTC/USDT:USDT": between}) == [], "3배는 생존"


# ── 숏(공매도) 포지션 ─────────────────────────────────────────────────────

class TestShortPosition:
    """선물의 절반은 숏이다. 하락에 베팅하는 연습이 안 되면 선물 모의투자는 반쪽이다.

    롱과 대칭이라 **수량을 음수로** 들고, 손익 식 (현재가 − 진입가) x 수량 이
    부호까지 알아서 뒤집는다.
    """

    def _shorted(self, cash=7_000.0, entry=77_000.0, qty=0.1, leverage=3.0):
        a = _futures_acct(cash=cash, leverage=leverage)
        a.place_order("BTC/USDT:USDT", "sell", qty, _snap(entry), "시장가")
        return a

    def test_sell_without_holding_opens_short(self):
        a = self._shorted()
        h = a.holdings["BTC/USDT:USDT"]
        assert h.qty < 0, "숏은 수량이 음수"
        assert h.is_short is True
        assert h.margin > 0, "숏도 증거금이 묶인다"

    def test_short_profits_when_price_falls(self):
        """★핵심★ 하락에서 이익이 나야 숏이다."""
        a = self._shorted(entry=77_000.0)
        v = a.valuation({"BTC/USDT:USDT": 74_000.0})
        assert v["unrealized_pnl"] == pytest.approx(0.1 * 3_000, abs=1)

    def test_short_loses_when_price_rises(self):
        a = self._shorted(entry=77_000.0)
        v = a.valuation({"BTC/USDT:USDT": 80_000.0})
        assert v["unrealized_pnl"] == pytest.approx(-0.1 * 3_000, abs=1)

    def test_liquidation_price_is_above_entry(self):
        """숏은 **오르면** 죽는다 — 청산가가 진입가 위에 있어야 한다."""
        a = self._shorted(entry=77_000.0)
        liq = a.holdings["BTC/USDT:USDT"].liquidation_price(a.maintenance_margin_rate)
        assert liq > 77_000.0

    def test_short_liquidates_on_rise(self):
        a = self._shorted()
        liq = a.holdings["BTC/USDT:USDT"].liquidation_price(a.maintenance_margin_rate)
        assert a.check_liquidations({"BTC/USDT:USDT": liq - 1}) == [], "아직 안 죽는다"
        assert a.check_liquidations({"BTC/USDT:USDT": liq + 1}), "청산가를 넘으면 죽는다"
        assert "BTC/USDT:USDT" not in a.holdings

    def test_cover_realizes_profit(self):
        """환매(매수)로 숏을 닫으면 이익이 확정된다."""
        a = self._shorted(entry=77_000.0)
        a.place_order("BTC/USDT:USDT", "buy", 0.1, _snap(74_000.0), "시장가")
        assert "BTC/USDT:USDT" not in a.holdings
        assert a.realized_pnl > 0
        assert a.cash > 7_000.0, "이익만큼 현금이 늘어야 한다"

    def test_short_entry_needs_margin(self):
        """★매도라고 현금이 들어오는 게 아니다★ 담보만큼만 낼 수 있다.

        ★2026-08-27 계약 변경★ 예전에는 담보가 모자라면 **통째로 거절**했다.
        지금은 매수와 같이 낼 수 있는 만큼 줄여 체결한다 — 담보를 안 잡는 것이
        아니라, 담보에 맞춰 수량을 줄인다. 현금은 여전히 음수가 되지 않는다.
        """
        a = _futures_acct(cash=100.0, leverage=3.0)
        r = a.place_order("BTC/USDT:USDT", "sell", 1.0, _snap(77_000.0), "시장가")
        assert r["ok"] is True, r.get("reason")
        assert r["filled_qty"] < 1.0, "담보(100달러)로 1개(77,000달러)를 낼 수는 없다"
        assert a.cash >= 0, "현금이 음수가 되면 안 된다"
        assert a.cash < 100.0, "증거금이 잡히지 않았다면 담보를 안 건 것이다"

    def test_short_entry_rejected_when_no_free_margin(self):
        """쓸 수 있는 담보가 아예 없으면 여전히 거절한다(줄일 수량이 없다)."""
        a = _futures_acct(cash=100.0, leverage=3.0)
        a.reserved_cash = 100.0          # 대기 주문이 전액을 잡아둔 상태
        r = a.place_order("BTC/USDT:USDT", "sell", 1.0, _snap(77_000.0), "시장가")
        assert r["ok"] is False
        assert "증거금" in r["reason"]
        assert "BTC/USDT:USDT" not in a.holdings
        assert a.cash == 100.0, "거절인데 현금이 움직이면 안 된다"

    def test_spot_still_rejects_naked_sell(self):
        """★현물·주식에서는 없는 물건을 팔 수 없다★ 숏 지원은 선물 전용이다."""
        a = PaperAccount(cash=10_000.0, seed_cash=10_000.0)
        a.commission_rate = 0.0
        a.tick_rule = no_tick
        a.integer_qty = False
        r = a.place_order("X", "sell", 1.0, _snap(1_000), "시장가")
        assert r["ok"] is False
        assert "보유 수량이 부족" in r["reason"]

    def test_short_config_enabled_for_futures_only(self):
        assert market_config("futures")["short_supported"] is True
        for name in ("kr_stock", "crypto", "us_stock", "spot"):
            assert market_config(name).get("short_supported", False) is False, name


# ── 총자산 계산 (2026-08-24 회귀) ─────────────────────────────────────────

class TestLeveragedEquity:
    """★실제로 있었던 사고★ 레버리지 포지션의 자산 기여를 '명목' 으로 계산해
    총자산이 명목−증거금 만큼 부풀려졌다. 7,000 달러 계좌가 12,129 로 보였다 —
    73% 과대. 고객이 자기 자산을 실제의 1.7배로 보는 것이라 §178 위반이다.
    """

    def test_equity_equals_cash_plus_margin_at_entry(self):
        a = _futures_acct(cash=7_000.0, leverage=3.0)
        a.place_order("BTC/USDT:USDT", "buy", 0.1, _snap(77_000), "시장가")
        v = a.valuation({"BTC/USDT:USDT": 77_000.0})
        h = a.holdings["BTC/USDT:USDT"]
        assert v["total_asset"] == pytest.approx(a.cash + h.margin, abs=0.01)
        assert v["total_asset"] < 7_100, "시드보다 크게 늘면 명목을 더한 것"

    def test_equity_tracks_pnl(self):
        a = _futures_acct(cash=7_000.0, leverage=3.0)
        a.place_order("BTC/USDT:USDT", "buy", 0.1, _snap(77_000), "시장가")
        base = a.valuation({"BTC/USDT:USDT": 77_000.0})["total_asset"]
        up = a.valuation({"BTC/USDT:USDT": 80_000.0})["total_asset"]
        assert up - base == pytest.approx(0.1 * 3_000, abs=1)

    def test_return_rate_is_on_margin(self):
        """★레버리지 효과가 수익률에 드러나야 한다★ 명목 3.9% 변동이
        증거금 대비 약 11.7%(3배)로 보여야 배율을 체감한다."""
        a = _futures_acct(cash=7_000.0, leverage=3.0)
        a.place_order("BTC/USDT:USDT", "buy", 0.1, _snap(77_000), "시장가")
        v = a.valuation({"BTC/USDT:USDT": 80_000.0})
        assert v["unrealized_pnl_rate"] == pytest.approx(11.7, abs=0.6)

    def test_spot_equity_unchanged(self):
        """현물 계좌의 총자산 계산은 예전 그대로 — 명목 전액이다."""
        a = PaperAccount(cash=10_000.0, seed_cash=10_000.0)
        a.commission_rate = 0.0
        a.tick_rule = no_tick
        a.integer_qty = False
        a.place_order("X", "buy", 1.0, _snap(1_000), "시장가")
        v = a.valuation({"X": 1_000.0})
        assert v["total_asset"] == pytest.approx(10_000.0, abs=0.01)


# ── 포지션 뒤집기 차단 (2026-08-24 회귀) ─────────────────────────────────

class TestNoPositionFlip:
    """보유를 넘겨 반대편으로 넘어가는 주문은 체결 **전에** 막는다.

    ★실제로 터졌던 것★ 이 검증이 _apply_* 안에 있어서 이미 늦었다:
      · 롱 초과매도 → _apply_sell 이 조용히 return 하는데 applied=True 로 보고돼,
        **체결되지 않은 주문이 체결됐다고** 화면에 떴다.
      · 숏 초과매수 → 전량 비용을 청구하고 일부만 청산해서 **예수금이 음수**가
        되고 나머지 수량은 사라졌다(숏 0.05 에 0.15 매수 → 현금 -707).
    """

    def _acct(self, cash=7_000.0):
        return _futures_acct(cash=cash, leverage=3.0)

    def test_over_sell_on_long_is_rejected(self):
        a = self._acct()
        a.place_order("BTC/USDT:USDT", "buy", 0.05, _snap(77_000), "시장가")
        cash_before, qty_before = a.cash, a.holdings["BTC/USDT:USDT"].qty

        r = a.place_order("BTC/USDT:USDT", "sell", 0.15, _snap(77_000), "시장가")
        assert r["ok"] is False
        assert "뒤집" in r["reason"]
        assert r["filled_qty"] == 0, "체결되지 않았는데 체결됐다고 보고하면 안 된다"
        assert a.cash == pytest.approx(cash_before), "거부인데 현금이 바뀌면 안 된다"
        assert a.holdings["BTC/USDT:USDT"].qty == qty_before

    def test_over_buy_on_short_is_rejected(self):
        a = self._acct()
        a.place_order("BTC/USDT:USDT", "sell", 0.05, _snap(77_000), "시장가")
        cash_before, qty_before = a.cash, a.holdings["BTC/USDT:USDT"].qty

        r = a.place_order("BTC/USDT:USDT", "buy", 0.15, _snap(77_000), "시장가")
        assert r["ok"] is False
        assert "뒤집" in r["reason"]
        assert r["filled_qty"] == 0
        assert a.cash == pytest.approx(cash_before)
        assert a.cash >= 0, "★예수금이 음수가 되면 안 된다★"
        assert a.holdings["BTC/USDT:USDT"].qty == qty_before

    def test_exact_close_is_allowed(self):
        """딱 맞게 청산하는 것은 뒤집기가 아니다 — 막으면 안 된다."""
        a = self._acct()
        a.place_order("BTC/USDT:USDT", "buy", 0.05, _snap(77_000), "시장가")
        r = a.place_order("BTC/USDT:USDT", "sell", 0.05, _snap(77_000), "시장가")
        assert r["ok"] is True
        assert "BTC/USDT:USDT" not in a.holdings

    def test_partial_close_is_allowed(self):
        """부분 청산도 정상 — 보유보다 적게 파는 것은 뒤집기가 아니다."""
        a = self._acct()
        a.place_order("BTC/USDT:USDT", "buy", 0.06, _snap(77_000), "시장가")
        r = a.place_order("BTC/USDT:USDT", "sell", 0.02, _snap(77_000), "시장가")
        assert r["ok"] is True
        assert a.holdings["BTC/USDT:USDT"].qty == pytest.approx(0.04)

    def test_partial_cover_on_short_is_allowed(self):
        a = self._acct()
        a.place_order("BTC/USDT:USDT", "sell", 0.06, _snap(77_000), "시장가")
        r = a.place_order("BTC/USDT:USDT", "buy", 0.02, _snap(77_000), "시장가")
        assert r["ok"] is True
        assert a.holdings["BTC/USDT:USDT"].qty == pytest.approx(-0.04)

    def test_spot_never_flips_to_short(self):
        """숏 미지원 자산군은 보유를 넘겨 팔아도 **숏이 되지 않는다.**

        거부 대신 보유만큼 줄여 체결하도록 바뀌었지만(고객이 팔려던 것은
        팔린다), 지켜야 할 것은 그대로다 — 수량이 음수로 내려가면 그건
        현물 계좌가 없는 물건을 판 것이다.
        """
        a = PaperAccount(cash=10_000.0, seed_cash=10_000.0)
        a.commission_rate = 0.0
        a.tick_rule = no_tick
        a.integer_qty = False
        a.place_order("X", "buy", 1.0, _snap(1_000), "시장가")
        r = a.place_order("X", "sell", 3.0, _snap(1_000), "시장가")
        assert r["ok"] is True
        assert r["filled_qty"] == pytest.approx(1.0)
        assert "보유 범위에서 1개만" in r["reason"]
        h = a.holdings.get("X")
        assert h is None or h.qty >= 0
