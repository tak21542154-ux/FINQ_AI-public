# -*- coding: utf-8 -*-
"""강제청산이 **그 포지션의 청산 예약을 함께 끝내는지** 고정한다.

★수정 전에 실제로 있었던 것(실측 2026-08-27, 7,000달러 3배 선물)★

  ETH/USDT 롱 6개 @3,000 (증거금 6,000 · 청산가 2,012) 에 익절 예약 @3,600.
  가격이 2,011 로 내려가 **강제청산** → 보유는 사라진다.
  그런데 익절 예약은 **그대로 남았다.** 이후 가격이 3,600 에 닿을 때마다

    "지정가에 도달했지만 청산할 롱 포지션이 이미 없어 체결하지 않았습니다.
     … 다시 롱에 진입하면 그대로 체결되고, 필요 없으면 취소해 주세요."

  가 붙은 채 영원히 보류된다(`86766a69` 이후 신규 진입으로 둔갑하지는 않는다).
  이 문구는 **고객이 자기 손으로 닫았을 때**를 위한 말이다. 청산당한 고객은
  아무것도 닫지 않았는데 "이미 없다" 는 말을 듣고, 손대지 않은 종목의 예약을
  직접 취소해야 했다. 돈이 새지는 않지만(청산 예약은 잡아둔 예수금이 0),
  청산된 종목에 살아 있는 예약이 남는다.

★고정하는 것은 '값'이 아니라 '청산 뒤에 고객이 무엇을 보느냐'다★
"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.engine.paper_account import PaperAccount  # noqa: E402
from app.engine.paper_fill import BookLevel, MarketSnapshot  # noqa: E402

CODE = "ETH/USDT"


def _snap(price: float, code: str = CODE, depth: float = 1000.0) -> MarketSnapshot:
    return MarketSnapshot(
        code=code, last_price=price,
        bids=(BookLevel(price=price, qty=depth),),
        asks=(BookLevel(price=price, qty=depth),),
        source="test",
    )


def _futures() -> PaperAccount:
    """`paper_trading_service.MARKETS['futures']` 와 같은 설정의 선물 계좌."""
    a = PaperAccount(cash=7000.0)
    a.commission_rate = 0.0005
    a.sell_tax_rate = 0.0
    a.integer_qty = False
    a.min_order_amount = 5.0
    a.amount_decimals = 2
    a.leverage = 3.0
    a.maintenance_margin_rate = 0.004
    a.short_supported = True
    return a


def _long_with_take_profit() -> tuple:
    """롱 6개 + 익절 예약 @3,600 을 만들고 (계좌, 청산가) 를 준다."""
    a = _futures()
    a.place_order(CODE, "buy", 6.0, snapshot=_snap(3000.0), order_type="시장가")
    liq = a.holdings[CODE].liquidation_price(a.maintenance_margin_rate)
    r = a.place_order(CODE, "sell", 6.0, snapshot=_snap(3000.0),
                      order_type="지정가", limit_price=3600.0, allow_resting=True)
    assert r["ok"] and a.pending_orders, "익절 예약이 걸려야 시작할 수 있다"
    assert a.pending_orders[0]["reduce_only"] is True
    return a, liq


def _short_with_stop() -> tuple:
    """숏 6개 + 환매 예약 @2,500 을 만들고 (계좌, 청산가) 를 준다."""
    a = _futures()
    a.place_order(CODE, "sell", 6.0, snapshot=_snap(3000.0), order_type="시장가")
    liq = a.holdings[CODE].liquidation_price(a.maintenance_margin_rate)
    r = a.place_order(CODE, "buy", 6.0, snapshot=_snap(3000.0),
                      order_type="지정가", limit_price=2500.0, allow_resting=True)
    assert r["ok"] and a.pending_orders, "환매 예약이 걸려야 시작할 수 있다"
    assert a.pending_orders[0]["reduce_only"] is True
    return a, liq


class TestClosingOrdersDieWithThePosition:
    """청산된 포지션의 익절·손절 예약은 화면에 남지 않는다."""

    def test_롱_청산이_익절_예약을_함께_취소한다(self):
        a, liq = _long_with_take_profit()

        done = a.check_liquidations({CODE: liq - 1})

        assert len(done) == 1, "청산이 일어나야 한다"
        assert a.pending_orders == [], "청산된 종목에 예약이 남으면 안 된다"

    def test_숏_청산도_환매_예약을_함께_취소한다(self):
        a, liq = _short_with_stop()

        done = a.check_liquidations({CODE: liq + 1})

        assert len(done) == 1, "숏은 청산가 위로 가면 죽는다"
        assert a.pending_orders == []

    def test_취소한_것을_고객에게_알린다(self):
        """조용히 없애면 §178 위반이다 — 무엇이 없어졌는지 말해야 한다."""
        a, liq = _long_with_take_profit()

        done = a.check_liquidations({CODE: liq - 1})

        cancelled = done[0].get("cancelled_orders") or []
        assert len(cancelled) == 1, "취소한 주문을 응답에 실어야 화면이 알린다"
        assert cancelled[0]["limit_price"] == 3600.0
        assert "강제청산" in cancelled[0]["reason"]
        assert "청산 예약 1건" in done[0]["reason"], "청산 사유에도 함께 적는다"

    def test_청산_뒤_가격이_돌아와도_유령_보류가_없다(self):
        """수정 전에는 여기서 '청산할 롱 포지션이 이미 없어…' 가 붙었다."""
        a, liq = _long_with_take_profit()
        a.check_liquidations({CODE: liq - 1})

        filled = a.match_pending({CODE: _snap(3600.0)})

        assert filled == [], "닫을 것이 없으니 체결도 없다"
        assert a.pending_orders == [], "보류 사유가 붙은 예약이 남으면 안 된다"
        assert a.holdings == {}, "청산 예약이 새 포지션을 열어서도 안 된다"


class TestWhatMustSurvive:
    """청산을 빌미로 고객이 주문한 것을 지우지 않는다."""

    def test_신규_진입_예약은_남고_잡아둔_돈도_그대로다(self):
        """롱이 청산돼도 '더 싸지면 사겠다'는 예약은 고객의 주문 그대로다."""
        a = _futures()
        a.place_order(CODE, "buy", 4.0, snapshot=_snap(3000.0), order_type="시장가")
        liq = a.holdings[CODE].liquidation_price(a.maintenance_margin_rate)
        a.place_order(CODE, "buy", 0.1, snapshot=_snap(3000.0),
                      order_type="지정가", limit_price=2100.0, allow_resting=True)
        pending = a.pending_orders[0]
        assert pending["reduce_only"] is False, "추가매수는 청산 예약이 아니다"
        reserved_before = a.reserved_cash
        assert reserved_before > 0, "매수 예약은 예수금을 잡는다"

        done = a.check_liquidations({CODE: liq - 1})

        assert len(done) == 1
        assert done[0].get("cancelled_orders") is None, "취소한 것이 없다"
        assert len(a.pending_orders) == 1, "고객의 진입 예약은 살아 있어야 한다"
        assert a.reserved_cash == reserved_before, "잡아둔 돈도 그대로"

    def test_다른_종목의_예약은_건드리지_않는다(self):
        a = _futures()
        a.place_order(CODE, "buy", 4.0, snapshot=_snap(3000.0), order_type="시장가")
        liq = a.holdings[CODE].liquidation_price(a.maintenance_margin_rate)
        a.place_order("BTC/USDT", "sell", 1.0, snapshot=_snap(100.0, code="BTC/USDT"),
                      order_type="지정가", limit_price=200.0, allow_resting=True)

        done = a.check_liquidations({CODE: liq - 1})

        assert len(done) == 1
        assert [o["code"] for o in a.pending_orders] == ["BTC/USDT"]

    def test_청산이_없으면_아무_예약도_취소되지_않는다(self):
        a, liq = _long_with_take_profit()

        assert a.check_liquidations({CODE: liq + 500}) == []
        assert len(a.pending_orders) == 1


class TestReservedCashStaysHonest:
    """잡아둔 돈이 새거나 겹치지 않는다."""

    def test_옛_주문이_잡아둔_돈은_취소하면서_돌려준다(self):
        """`f1a9120f` 이전에 저장된 환매 예약에는 `reserved` 가 남아 있다.

        지금 걸면 0 이지만, 그때 걸어 저장된 주문은 여전히 예수금을 물고 있다.
        취소하면서 안 돌려주면 **청산 뒤에 돈이 묶인 채 사라진다.**
        """
        a, liq = _short_with_stop()
        a.pending_orders[0]["reserved"] = 500.0
        a.reserved_cash = 500.0

        a.check_liquidations({CODE: liq + 1})

        assert a.pending_orders == []
        assert a.reserved_cash == 0.0, "잡아둔 돈을 돌려줘야 한다"

    def test_플래그가_없는_옛_주문도_방향으로_판정한다(self):
        """`reduce_only` 도입(`86766a69`) 전에 저장된 주문에는 키가 없다.

        그대로 두면 청산 뒤 지정가에 닿는 순간 **주문한 적 없는 반대 포지션**을
        연다. 취소하고 알리는 쪽이 낫다.
        """
        a, liq = _long_with_take_profit()
        a.pending_orders[0].pop("reduce_only")

        done = a.check_liquidations({CODE: liq - 1})

        assert a.pending_orders == []
        assert len(done[0].get("cancelled_orders") or []) == 1
