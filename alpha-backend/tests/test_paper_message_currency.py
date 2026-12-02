"""주문 거부·부분체결 문구가 계좌 통화를 따르는가.

★무엇이 틀렸나★ 거부 사유가 '원' 을 하드코딩했다. 달러 계좌의 주문가능
$6,921.07 이 "6,921원" 으로 나왔다 — 금액도 단위도 틀린 안내다.
숏 증거금 문구는 아예 단위가 없어 얼마인지 알 수 없었다.

★수량도 같았다★ 코인 소수 수량이 '9.998500224966255e-05개' 처럼 지수 표기로
나가 고객이 읽을 수 없었다.

이 파일은 '원화 기준값이 달러 경로에 그대로 쓰이는' 패턴의 회귀다. 오늘만
수수료 반올림·시드 금액·시드 하한에서 같은 뿌리가 나왔다.
"""
from __future__ import annotations

import pytest

from app.engine.paper_account import PaperAccount
from app.engine.paper_fill import MarketSnapshot


def _acc(currency: str, integer_qty: bool = True, cash: float = 100.0) -> PaperAccount:
    return PaperAccount(
        cash=cash, seed_cash=cash, currency=currency,
        amount_decimals=2 if currency == "USD" else 0,
        integer_qty=integer_qty, min_order_amount=0.0,
    )


SNAP = MarketSnapshot(code="X", last_price=500.0, source="t")


class TestCurrencyUnit:
    def test_usd_account_says_dollars(self):
        r = _acc("USD").place_order(code="X", side="buy", qty=1,
                                    snapshot=SNAP, order_type="시장가")
        assert r["ok"] is False
        assert "$" in r["reason"], r["reason"]
        assert "원" not in r["reason"], "달러 계좌인데 '원' 이라고 안내한다"

    def test_krw_account_says_won(self):
        r = _acc("KRW").place_order(code="X", side="buy", qty=1,
                                    snapshot=SNAP, order_type="시장가")
        assert r["ok"] is False
        assert "원" in r["reason"]
        assert "$" not in r["reason"]

    def test_usd_keeps_cents(self):
        """★센트를 버리면 안 된다★ :,.0f 로 찍으면 $500.07 이 '500' 이 된다."""
        r = _acc("USD").place_order(code="X", side="buy", qty=1,
                                    snapshot=SNAP, order_type="시장가")
        assert ".07" in r["reason"] or ".0" in r["reason"], r["reason"]

    def test_short_margin_message_has_unit(self):
        """숏 증거금 문구는 단위가 아예 없어 얼마인지 알 수 없었다.

        ★2026-08-27★ 담보가 남아 있으면 이제 줄여서 체결하므로, 거절 문구를
        보려면 **쓸 수 있는 담보가 0** 이어야 한다(대기 주문이 전액을 잡아둔 상태).
        """
        acc = PaperAccount(cash=10.0, seed_cash=10.0, currency="USD",
                           amount_decimals=2, integer_qty=False,
                           short_supported=True, leverage=3.0, min_order_amount=0.0)
        acc.reserved_cash = 10.0
        snap = MarketSnapshot(code="X", last_price=100_000.0, source="t")
        r = acc.place_order(code="X", side="sell", qty=1.0, snapshot=snap,
                            order_type="시장가")
        assert r["ok"] is False
        assert "증거금" in r["reason"]
        assert "$" in r["reason"], f"단위가 없다: {r['reason']}"

    def test_short_partial_message_has_quantity(self):
        """줄여 체결한 숏도 **몇 개** 체결됐는지 말해야 한다(§178)."""
        acc = PaperAccount(cash=10.0, seed_cash=10.0, currency="USD",
                           amount_decimals=2, integer_qty=False,
                           short_supported=True, leverage=3.0, min_order_amount=0.0)
        snap = MarketSnapshot(code="X", last_price=100_000.0, source="t")
        r = acc.place_order(code="X", side="sell", qty=1.0, snapshot=snap,
                            order_type="시장가")
        assert r["ok"] is True, r.get("reason")
        assert "증거금 범위에서" in r["reason"]
        assert "e-" not in r["reason"], f"지수 표기가 남았다: {r['reason']}"


class TestQuantityFormatting:
    def test_small_fraction_is_not_scientific(self):
        """'9.998500224966255e-05개' 가 그대로 나가던 자리."""
        acc = _acc("KRW", integer_qty=False)
        snap = MarketSnapshot(code="X", last_price=1_000_000.0, source="t")
        r = acc.place_order(code="X", side="buy", qty=1.0, snapshot=snap,
                            order_type="시장가")
        assert "e-" not in r["reason"], f"지수 표기가 남았다: {r['reason']}"
        assert "0.0000" in r["reason"]

    def test_integer_market_shows_integer(self):
        acc = PaperAccount(cash=1_500.0, seed_cash=1_500.0, currency="KRW",
                           integer_qty=True, min_order_amount=0.0)
        snap = MarketSnapshot(code="X", last_price=500.0, source="t")
        r = acc.place_order(code="X", side="buy", qty=10, snapshot=snap,
                            order_type="시장가")
        assert r["ok"] is True
        # 문장 끝 마침표를 소수점으로 오해하지 않도록 수량 표기만 본다.
        assert "2주" in r["reason"], r["reason"]
        assert "2.0주" not in r["reason"] and "2.00주" not in r["reason"]

    @pytest.mark.parametrize("v,expected", [
        (0.001, "0.001"), (1.0, "1"), (0.00009999, "0.00009999"),
    ])
    def test_qty_helper_trims_zeros(self, v, expected):
        assert _acc("KRW", integer_qty=False)._qty(v) == expected
