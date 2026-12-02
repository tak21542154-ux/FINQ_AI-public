"""모의투자 계좌 검증 — 잔고·보유·손익.

★이 테스트가 막는 것★
    구 `MockBroker` 는 계좌 요약을 이렇게 냈다.

        total_pnl = stock_value * 0.02
        pnl_rate  = 2.0
        cur_price = base * (1 + random.uniform(-0.03, 0.03))

    즉 **모든 고객에게 언제나 "+2% 수익 중"** 이라고 보여주고, 종목별 현재가는
    난수였다. 새 계좌는 실시세로만 평가하고, 현재가가 없으면 그 종목의 평가를
    비운 뒤 그 사실을 알린다(§178).
"""

import pytest

from app.engine.paper_account import DEFAULT_SEED_CASH, PaperAccount
from app.engine.paper_fill import BookLevel, FillStatus, MarketSnapshot


def _snap(last=10_000, bids=(), asks=(), delayed=False):
    return MarketSnapshot(
        code="005930", last_price=last, bids=tuple(bids), asks=tuple(asks),
        source="kis_ws", delayed=delayed,
    )


def _book(*pairs):
    return tuple(BookLevel(price=p, qty=q) for p, q in pairs)


def _acct(**kw):
    kw.setdefault("commission_rate", 0.0)
    kw.setdefault("sell_tax_rate", 0.0)
    return PaperAccount(**kw)


# ═══════════════════════════════════════════════════════════════════════════
# 매수
# ═══════════════════════════════════════════════════════════════════════════

class TestBuy:
    def test_cash_decreases_and_holding_appears(self):
        a = _acct()
        r = a.place_order("005930", "buy", 10, _snap(10_000), order_type="시장가")
        assert r["ok"] is True
        assert a.cash == DEFAULT_SEED_CASH - 100_000
        assert a.holdings["005930"].qty == 10
        assert a.holdings["005930"].avg_price == 10_000

    def test_average_price_blends_across_buys(self):
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), order_type="시장가")
        a.place_order("005930", "buy", 10, _snap(12_000), order_type="시장가")
        assert a.holdings["005930"].qty == 20
        assert a.holdings["005930"].avg_price == pytest.approx(11_000)

    def test_commission_is_included_in_average_price(self):
        """수수료를 평균단가에 반영해야 손익이 실제와 맞는다."""
        a = PaperAccount(commission_rate=0.001, sell_tax_rate=0.0)
        a.place_order("005930", "buy", 10, _snap(10_000), order_type="시장가")
        assert a.holdings["005930"].avg_price > 10_000

    def test_insufficient_cash_is_rejected_not_negative(self):
        a = _acct(cash=1_000)
        r = a.place_order("005930", "buy", 10, _snap(10_000), order_type="시장가")
        assert r["ok"] is False
        assert "예수금" in r["reason"]
        assert a.cash == 1_000, "잔고가 마이너스로 가면 안 된다"
        assert "005930" not in a.holdings

    def test_partial_buy_within_cash(self):
        """★핵심★ 현금이 일부만 되면 그만큼만 체결하고 사실대로 알린다."""
        a = _acct(cash=35_000)
        r = a.place_order("005930", "buy", 10, _snap(10_000), order_type="시장가")
        assert r["status"] == FillStatus.PARTIAL.value
        assert r["filled_qty"] == 3
        assert r["remaining_qty"] == 7
        assert a.cash == 5_000
        assert a.holdings["005930"].qty == 3

    def test_no_market_data_leaves_account_untouched(self):
        """★핵심★ 시세 없으면 체결도 계좌 변동도 없다."""
        a = _acct()
        r = a.place_order("005930", "buy", 10, None, order_type="시장가")
        assert r["status"] == FillStatus.NO_MARKET_DATA.value
        assert a.cash == DEFAULT_SEED_CASH
        assert a.holdings == {}
        assert a.trades == []

    def test_pending_limit_does_not_move_cash(self):
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), order_type="지정가", limit_price=9_000)
        assert a.cash == DEFAULT_SEED_CASH
        assert a.trades == []


# ═══════════════════════════════════════════════════════════════════════════
# 매도
# ═══════════════════════════════════════════════════════════════════════════

class TestSell:
    def _with_holding(self, qty=10, price=10_000):
        a = _acct()
        a.place_order("005930", "buy", qty, _snap(price), order_type="시장가")
        return a

    def test_sell_returns_cash_and_reduces_holding(self):
        a = self._with_holding()
        r = a.place_order("005930", "sell", 4, _snap(11_000), order_type="시장가")
        assert r["ok"] is True
        assert a.holdings["005930"].qty == 6
        assert a.cash == DEFAULT_SEED_CASH - 100_000 + 44_000

    def test_full_sell_removes_holding(self):
        a = self._with_holding()
        a.place_order("005930", "sell", 10, _snap(11_000), order_type="시장가")
        assert "005930" not in a.holdings

    def test_realized_pnl_recorded(self):
        a = self._with_holding()
        a.place_order("005930", "sell", 10, _snap(11_000), order_type="시장가")
        assert a.realized_pnl == pytest.approx(10_000)

    def test_realized_loss_is_negative_not_hidden(self):
        """§178: 손실도 그대로 보여준다."""
        a = self._with_holding()
        a.place_order("005930", "sell", 10, _snap(9_000), order_type="시장가")
        assert a.realized_pnl == pytest.approx(-10_000)

    def test_sell_tax_reduces_proceeds(self):
        a = PaperAccount(commission_rate=0.0, sell_tax_rate=0.0015)
        a.place_order("005930", "buy", 10, _snap(10_000), order_type="시장가")
        before = a.cash
        a.place_order("005930", "sell", 10, _snap(10_000), order_type="시장가")
        assert a.cash == pytest.approx(before + 100_000 - 150)

    def test_selling_more_than_held_fills_what_is_held(self):
        """보유를 넘긴 매도는 **있는 만큼** 팔린다 — 통째로 거절하지 않는다.

        예전에는 전량 거절이라, 코인처럼 보유가 0.0299xx 로 끝나는 계좌에서
        고객이 소수 8자리를 손으로 맞출 때까지 계속 거절당했다. 매수는 이미
        예수금에 맞춰 줄여 체결하고(`_fit_to_cash`), 대기 지정가 매도도
        `match_pending` 이 줄여 체결한다 — 손으로 넣는 매도만 달랐다.
        """
        a = self._with_holding(qty=5)
        r = a.place_order("005930", "sell", 10, _snap(11_000), order_type="시장가")
        assert r["ok"] is True
        assert r["requested_qty"] == 10          # 고객이 넣은 수량은 그대로 남는다
        assert r["filled_qty"] == 5
        assert r["remaining_qty"] == 5
        assert "보유 범위에서 5주만" in r["reason"]
        # ★없는 물건을 판 것이 아니다★ 보유가 음수로 내려가지 않는다.
        assert a.holdings.get("005930") is None or a.holdings["005930"].qty == 0

    def test_cannot_sell_when_nothing_is_held(self):
        """줄일 것이 0 이면 그대로 거절한다 — 0 을 체결시키지 않는다."""
        a = self._with_holding(qty=5)
        a.place_order("005930", "sell", 5, _snap(11_000), order_type="시장가")
        r = a.place_order("005930", "sell", 1, _snap(11_000), order_type="시장가")
        assert r["ok"] is False
        assert "보유 수량" in r["reason"]

    def test_cannot_sell_unheld_code(self):
        a = _acct()
        r = a.place_order("000660", "sell", 1, _snap(11_000), order_type="시장가")
        assert r["ok"] is False

    def test_shortage_checked_before_market_data(self):
        """보유 부족은 시세가 없어도 그 사유로 거절돼야 한다."""
        a = _acct()
        r = a.place_order("000660", "sell", 1, None, order_type="시장가")
        assert "보유 수량" in r["reason"]


# ═══════════════════════════════════════════════════════════════════════════
# ★핵심★ 평가 — 실시세 없으면 손익을 지어내지 않는다
# ═══════════════════════════════════════════════════════════════════════════

class TestValuation:
    def _with_holding(self):
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), order_type="시장가")
        return a

    def test_uses_real_price(self):
        a = self._with_holding()
        v = a.valuation({"005930": 11_000})
        assert v["stock_value"] == 110_000
        assert v["unrealized_pnl"] == 10_000
        assert v["unrealized_pnl_rate"] == 10.0
        assert v["partial"] is False

    def test_loss_is_reported_as_loss(self):
        a = self._with_holding()
        v = a.valuation({"005930": 9_000})
        assert v["unrealized_pnl"] == -10_000
        assert v["holdings"][0]["pnl_rate"] == -10.0

    def test_never_shows_fixed_two_percent(self):
        """★핵심★ 구 MockBroker 의 '무조건 +2%' 가 재발하지 않는지."""
        a = self._with_holding()
        for price in (10_000, 9_500, 12_345):
            v = a.valuation({"005930": price})
            expected = (price - 10_000) * 10
            assert v["unrealized_pnl"] == pytest.approx(expected)
        assert a.valuation({"005930": 10_000})["unrealized_pnl_rate"] == 0.0

    def test_missing_price_is_not_valued(self):
        """★핵심★ 현재가가 없으면 평가를 비우고 사유를 남긴다."""
        a = self._with_holding()
        v = a.valuation({})
        row = v["holdings"][0]
        assert row["valuation_available"] is False
        assert row["cur_price"] is None
        assert row["pnl"] is None
        assert row["eval_amount"] is None
        assert row["reason"]

    def test_missing_price_does_not_pretend_zero_pnl(self):
        """평균단가를 현재가처럼 쓰면 손익 0 으로 보인다 — 그것도 거짓말이다."""
        a = self._with_holding()
        v = a.valuation({})
        assert v["stock_value"] == 0.0
        assert v["partial"] is True
        assert "005930" in v["unpriced_codes"]
        assert v["notice"]

    def test_total_asset_excludes_unpriced_but_says_so(self):
        a = self._with_holding()
        v = a.valuation({})
        assert v["total_asset"] == v["cash"]
        assert v["partial"] is True, "총자산을 단정하면 안 된다"

    def test_mixed_priced_and_unpriced(self):
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), order_type="시장가")
        a.place_order("000660", "buy", 5, _snap(20_000), order_type="시장가")
        v = a.valuation({"005930": 11_000})
        assert v["stock_value"] == 110_000
        assert v["partial"] is True
        assert v["unpriced_codes"] == ["000660"]

    def test_empty_account_is_clean(self):
        v = _acct().valuation({})
        assert v["partial"] is False
        assert v["notice"] == ""
        assert v["total_asset"] == DEFAULT_SEED_CASH


# ═══════════════════════════════════════════════════════════════════════════
# 거래내역 — 체결 근거를 남긴다
# ═══════════════════════════════════════════════════════════════════════════

class TestTradeLog:
    def test_records_fill_model_and_source(self):
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), order_type="시장가")
        t = a.trades[-1]
        assert t["fill_model"] == "last_price"
        assert t["price_source"] == "kis_ws"
        assert t["delayed"] is False

    def test_orderbook_fill_is_labelled(self):
        a = _acct()
        a.place_order("005930", "buy", 5,
                      _snap(10_000, asks=_book((10_000, 100))), order_type="시장가")
        assert a.trades[-1]["fill_model"] == "order_book"

    def test_delayed_source_is_recorded(self):
        a = _acct()
        a.place_order("005930", "buy", 1, _snap(10_000, delayed=True), order_type="시장가")
        assert a.trades[-1]["delayed"] is True

    def test_trades_are_capped(self):
        from app.engine.paper_account import MAX_TRADES

        a = _acct(cash=10**12)
        for _ in range(MAX_TRADES + 20):
            a.place_order("005930", "buy", 1, _snap(10_000), order_type="시장가")
        assert len(a.trades) == MAX_TRADES


# ═══════════════════════════════════════════════════════════════════════════
# 직렬화 — 재시작해도 계좌가 살아 있어야 한다
# ═══════════════════════════════════════════════════════════════════════════

class TestSerialization:
    def test_roundtrip_preserves_state(self):
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), order_type="시장가")
        a.place_order("005930", "sell", 4, _snap(11_000), order_type="시장가")

        b = PaperAccount.from_dict(a.to_dict())
        assert b.cash == a.cash
        assert b.realized_pnl == a.realized_pnl
        assert b.holdings["005930"].qty == 6
        assert b.holdings["005930"].avg_price == pytest.approx(a.holdings["005930"].avg_price)
        assert len(b.trades) == len(a.trades)

    @pytest.mark.parametrize("bad", [None, "", 123, [], {"cash": "abc"}])
    def test_broken_state_falls_back_to_fresh_account(self, bad):
        acc = PaperAccount.from_dict(bad)
        assert acc.cash == DEFAULT_SEED_CASH
        assert acc.holdings == {}

    def test_zero_quantity_holdings_dropped(self):
        acc = PaperAccount.from_dict({
            "cash": 1.0,
            "holdings": {"005930": {"qty": 0, "avg_price": 100}},
        })
        assert acc.holdings == {}
