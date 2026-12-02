"""미체결(대기) 지정가 주문 — 실제 계좌처럼 걸어두고 나중에 체결한다.

★고친 문제★
    예전에는 지정가가 시장가와 만나지 않으면 `pending` 결과만 돌려주고 **끝**이었다.
    사용자 입장에서는 주문을 넣었는데 **소리 없이 사라지는** 것이라, 매매 연습이
    되지 않았다(지정가로 걸어두고 기다리는 것이 실전의 절반이다).

★대기 등록은 명시적으로 켠다★
    `place_order(..., allow_resting=True)`. 기본값은 False —
    어댑터 경로(`MockBroker`)는 즉시 체결/미체결이 확정되는 계약이라, 거기서
    대기 주문을 만들면 `ok=True` 인데 `filled_qty=0` 인 결과가 나가 호출부가
    체결로 오인한다(실제로 fill_model 키가 없어 KeyError 까지 났다).

★함께 지켜야 하는 것★
    · 대기 매수는 예수금을 **잡아둔다**. 안 그러면 같은 돈으로 여러 건을 걸어두고
      전부 체결시켜 마이너스 잔고를 만들 수 있다.
    · 대기 매도는 수량을 잡아둔다. 같은 주식을 두 번 팔 수 없다.
    · 시세를 못 가져온 종목의 대기 주문은 **건드리지 않는다**(§178).
"""

import pytest

from app.engine.paper_account import DEFAULT_SEED_CASH, PaperAccount
from app.engine.paper_fill import BookLevel, FillStatus, MarketSnapshot


def _snap(last=10_000, bids=(), asks=()):
    return MarketSnapshot(
        code="005930", last_price=last,
        bids=tuple(BookLevel(price=p, qty=q) for p, q in bids),
        asks=tuple(BookLevel(price=p, qty=q) for p, q in asks),
        source="test",
    )


def _acct(**kw):
    kw.setdefault("commission_rate", 0.0)
    kw.setdefault("sell_tax_rate", 0.0)
    return PaperAccount(**kw)


class TestOrderRests:
    def test_unreached_limit_buy_is_kept(self):
        """★핵심★ 미체결 주문이 사라지지 않는다."""
        a = _acct()
        r = a.place_order("005930", "buy", 10, _snap(10_000), "지정가", 9_000, allow_resting=True)
        assert r["status"] == FillStatus.PENDING.value
        assert r["resting"] is True
        assert r["order_no"]
        assert len(a.pending_orders) == 1

    def test_unreached_limit_sell_is_kept(self):
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), "시장가")
        a.place_order("005930", "sell", 10, _snap(10_000), "지정가", 12_000, allow_resting=True)
        assert len(a.pending_orders) == 1

    def test_market_order_never_rests(self):
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), "시장가")
        assert a.pending_orders == []

    def test_no_market_data_does_not_rest(self):
        """시세를 못 가져온 것과 '가격이 안 닿은 것'은 다르다."""
        a = _acct()
        r = a.place_order("005930", "buy", 10, None, "지정가", 9_000, allow_resting=True)
        assert r["status"] == FillStatus.NO_MARKET_DATA.value
        assert a.pending_orders == []


class TestCashReservation:
    def test_pending_buy_reserves_cash(self):
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), "지정가", 9_000, allow_resting=True)
        assert a.reserved_cash == pytest.approx(90_000)
        assert a.available_cash == DEFAULT_SEED_CASH - 90_000
        assert a.cash == DEFAULT_SEED_CASH, "실제 출금은 체결 시점에만 일어난다"

    def test_cannot_double_spend_reserved_cash(self):
        """★핵심★ 같은 돈으로 두 건을 걸어 마이너스 잔고를 만들 수 없다.

        ★두 번째 주문이 '거절' 이 아니라 '줄어서 접수' 로 바뀌었다★ 지키는 것은
        같다 — 첫 건이 잡아둔 돈은 두 번째가 못 쓴다. 통째로 버리는 대신 남은
        돈만큼만 걸어 준다(`tests/test_paper_resting_affordable.py`).
        """
        a = _acct(cash=100_000, seed_cash=100_000)
        first = a.place_order("005930", "buy", 10, _snap(10_000), "지정가", 9_000, allow_resting=True)
        assert first["ok"] is True
        second = a.place_order("000660", "buy", 10, _snap(10_000), "지정가", 9_000, allow_resting=True)
        assert second["remaining_qty"] < 10, "첫 건이 잡아둔 돈을 다시 쓰면 안 된다"
        assert "예수금" in second["reason"]
        assert a.reserved_cash <= a.cash
        assert a.available_cash >= 0

    def test_market_order_cannot_use_reserved_cash(self):
        a = _acct(cash=100_000, seed_cash=100_000)
        a.place_order("005930", "buy", 10, _snap(10_000), "지정가", 9_000, allow_resting=True)  # 90,000 예약
        r = a.place_order("000660", "buy", 10, _snap(10_000), "시장가")
        assert r["filled_qty"] == 1, "남은 10,000원으로 1주만"

    def test_cancel_releases_cash(self):
        a = _acct()
        r = a.place_order("005930", "buy", 10, _snap(10_000), "지정가", 9_000, allow_resting=True)
        assert a.cancel_pending(r["order_no"])["ok"] is True
        assert a.reserved_cash == 0
        assert a.available_cash == DEFAULT_SEED_CASH
        assert a.pending_orders == []

    def test_cancel_unknown_order(self):
        a = _acct()
        out = a.cancel_pending("P00000000")
        assert out["ok"] is False
        assert "찾을 수 없" in out["message"]


class TestQuantityReservation:
    def test_pending_sell_reserves_quantity(self):
        """같은 주식을 두 번 팔 수 없다."""
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), "시장가")
        a.place_order("005930", "sell", 10, _snap(10_000), "지정가", 12_000, allow_resting=True)
        r = a.place_order("005930", "sell", 10, _snap(10_000), "시장가")
        assert r["ok"] is False
        # 대기 매도가 잡아둔 수량을 사유에 밝힌다 — 왜 막혔는지 알 수 있게.
        assert "보유 수량이 부족합니다" in r["reason"]
        assert "대기 매도 10주" in r["reason"]

    def test_partial_remaining_is_sellable(self):
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), "시장가")
        a.place_order("005930", "sell", 4, _snap(10_000), "지정가", 12_000, allow_resting=True)
        r = a.place_order("005930", "sell", 6, _snap(10_000), "시장가")
        assert r["ok"] is True


class TestMatching:
    def test_fills_when_price_reaches(self):
        """★핵심★ 가격이 닿으면 대기 주문이 체결된다."""
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), "지정가", 9_000, allow_resting=True)

        filled = a.match_pending({"005930": _snap(8_900)})
        assert len(filled) == 1
        assert filled[0]["filled_qty"] == 10
        assert filled[0]["was_pending"] is True
        assert a.holdings["005930"].qty == 10
        assert a.pending_orders == []
        assert a.reserved_cash == 0

    def test_stays_pending_when_price_not_reached(self):
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), "지정가", 9_000, allow_resting=True)
        assert a.match_pending({"005930": _snap(9_500)}) == []
        assert len(a.pending_orders) == 1
        assert a.reserved_cash == pytest.approx(90_000), "예약금이 풀려선 안 된다"

    def test_missing_quote_leaves_order_untouched(self):
        """★§178★ 시세가 없으면 체결도 취소도 하지 않는다."""
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), "지정가", 9_000, allow_resting=True)
        assert a.match_pending({"005930": None}) == []
        assert len(a.pending_orders) == 1
        assert a.reserved_cash == pytest.approx(90_000)

    def test_sell_fills_when_price_rises(self):
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), "시장가")
        a.place_order("005930", "sell", 10, _snap(10_000), "지정가", 12_000, allow_resting=True)

        filled = a.match_pending({"005930": _snap(12_500)})
        assert len(filled) == 1
        assert "005930" not in a.holdings
        assert a.realized_pnl == pytest.approx(25_000)

    def test_sell_order_dies_if_holding_gone(self):
        """대기 매도 중에 보유가 사라졌으면 체결하지 않는다."""
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), "시장가")
        a.place_order("005930", "sell", 10, _snap(10_000), "지정가", 12_000, allow_resting=True)
        a.holdings.clear()   # 외부 요인으로 보유 소멸

        assert a.match_pending({"005930": _snap(12_500)}) == []
        assert a.pending_orders == []

    def test_partial_fill_keeps_remainder_pending(self):
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), "지정가", 9_000, allow_resting=True)

        # 호가 잔량이 3주뿐 → 3주만 체결, 7주는 계속 대기
        filled = a.match_pending({"005930": _snap(8_900, asks=((8_900, 3),))})
        assert filled[0]["filled_qty"] == 3
        assert len(a.pending_orders) == 1
        assert a.pending_orders[0]["qty"] == 7
        assert a.reserved_cash == pytest.approx(9_000 * 7)

    def test_multiple_orders_matched_independently(self):
        a = _acct()
        a.place_order("005930", "buy", 5, _snap(10_000), "지정가", 9_000, allow_resting=True)
        a.place_order("000660", "buy", 5, _snap(20_000), "지정가", 19_000, allow_resting=True)

        filled = a.match_pending({"005930": _snap(8_900), "000660": _snap(20_000)})
        assert len(filled) == 1
        assert filled[0]["code"] == "005930"
        assert [o["code"] for o in a.pending_orders] == ["000660"]


class TestValuationAndPersistence:
    def test_valuation_exposes_available_cash(self):
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), "지정가", 9_000, allow_resting=True)
        v = a.valuation({})
        assert v["reserved_cash"] == pytest.approx(90_000)
        assert v["available_cash"] == DEFAULT_SEED_CASH - 90_000
        assert len(v["pending_orders"]) == 1

    def test_roundtrip_preserves_pending(self):
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), "지정가", 9_000, allow_resting=True)

        b = PaperAccount.from_dict(a.to_dict())
        assert len(b.pending_orders) == 1
        assert b.reserved_cash == pytest.approx(90_000)
        assert b.available_cash == a.available_cash

    def test_restored_pending_still_matches(self):
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), "지정가", 9_000, allow_resting=True)
        b = PaperAccount.from_dict(a.to_dict())
        assert len(b.match_pending({"005930": _snap(8_900)})) == 1

    def test_orphan_reservation_is_cleared(self):
        """대기 주문 없이 예약금만 남은 상태는 정합성이 깨진 것 — 풀어준다."""
        acc = PaperAccount.from_dict({"cash": 1_000_000, "reserved_cash": 500_000})
        assert acc.reserved_cash == 0
        assert acc.available_cash == 1_000_000

    def test_broken_pending_entries_dropped(self):
        acc = PaperAccount.from_dict({
            "cash": 1_000_000,
            "pending_orders": [{"code": "005930", "qty": 1}, "쓰레기", {"qty": 5}],
        })
        assert len(acc.pending_orders) == 1
