# -*- coding: utf-8 -*-
"""**청산 예약주문이 신규 진입으로 둔갑하던 문제**의 회귀 테스트.

★실측(2026-08-27, 7,000달러 3배 선물 계좌 = `MARKETS['futures']`)★

  ① 익절 매도 예약 → 주문한 적 없는 3배 숏
       롱 3개 @3,000 진입 → 익절 지정가 매도 3개 @3,500 예약
       겁이 나서 손으로 전량 청산 @2,900  (보유 {} · 예수금 6,691)
       시세가 3,600 으로 오른다 → 예약이 지정가에 닿는다
         체결 sell 3 @3,600  ·  보유 {ETH/USDT: -3, 증거금 3,600, 청산가 4,786}
       익절을 걸어뒀을 뿐인데 **강제청산 위험이 있는 숏**을 새로 떠안는다.

  ② 환매 예약 → 주문한 적 없는 3배 롱 (같은 결함의 거울상)
       숏 2개 @3,000 → 손절 지정가 매수 2개 @2,500 예약 → 손으로 먼저 환매
       시세 2,400 → 체결 buy 2 → 보유 {ETH/USDT: +2} — 롱이 열린다.

  ③ 남은 숏보다 큰 환매 예약 → 예수금이 통째로 어긋난다
       숏 2개 → 환매 2개 예약 → 손으로 1개만 환매(보유 -1 · 예수금 6,096)
       시세 2,400 → 이익 나는 환매인데 **예수금 5,294 · 실현손익 −1,703**
       (`_apply_buy` 가 1개만 닫으면서 2개치 명목을 손익에서 뺀다.)

숏이 있는 자산군에서는 같은 `side` 가 정반대 두 가지를 뜻한다 — 매도는 '롱 청산'
이거나 '숏 진입' 이고, 매수는 '숏 환매' 이거나 '롱 진입' 이다. `match_pending` 은
그것을 **체결 시점의 보유**로 판정했다. 그 사이 고객이 손으로 포지션을 닫으면
판정이 뒤집힌다. 무엇이었는지는 **주문을 낸 순간의 포지션**만이 안다.

★고정하는 것은 '값'이 아니라 '고객이 주문한 것만 일어나느냐'다★
증거금·손익 숫자를 박아두면 다음에 수수료율 하나만 손대도 테스트만 고치고
넘어간다. 여기서는 ①주문한 적 없는 포지션이 생기지 않는가 ②그렇다고 주문을
버리지는 않는가(§178) ③사유가 있는가 ④다시 진입하면 살아나는가 ⑤잡아둔 돈이
새지 않는가 를 본다.
"""
import pathlib
import sys

import pytest

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.engine.paper_account import PaperAccount  # noqa: E402
from app.engine.paper_fill import BookLevel, MarketSnapshot  # noqa: E402

CODE = "ETH/USDT"


def _snap(price: float, depth: float = 1000.0) -> MarketSnapshot:
    return MarketSnapshot(
        code=CODE, last_price=price,
        bids=(BookLevel(price=price, qty=depth),),
        asks=(BookLevel(price=price, qty=depth),),
        source="test",
    )


def _futures(cash: float = 7000.0) -> PaperAccount:
    """`paper_trading_service.MARKETS['futures']` 와 같은 설정."""
    a = PaperAccount(cash=cash)
    a.commission_rate = 0.0005
    a.sell_tax_rate = 0.0
    a.integer_qty = False
    a.min_order_amount = 5.0
    a.amount_decimals = 2
    a.leverage = 3.0
    a.maintenance_margin_rate = 0.004
    a.short_supported = True
    a.currency = "USD"
    return a


def _kr_stock(cash: float = 1_000_000.0) -> PaperAccount:
    """숏도 레버리지도 없는 국내주식 — 기존 동작이 변하면 안 된다."""
    a = PaperAccount(cash=cash)
    a.commission_rate = 0.00015
    a.sell_tax_rate = 0.0018
    a.integer_qty = True
    a.short_supported = False
    return a


def _long_with_tp() -> PaperAccount:
    """롱 3개 + 익절 매도 예약 @3,500 을 걸어둔 상태."""
    a = _futures()
    assert a.place_order(CODE, "buy", 3, _snap(3000.0), order_type="시장가")["ok"]
    r = a.place_order(CODE, "sell", 3, _snap(3000.0), order_type="지정가",
                      limit_price=3500.0, allow_resting=True)
    assert r["ok"] and len(a.pending_orders) == 1
    return a


def _short_with_cover() -> PaperAccount:
    """숏 2개 + 환매 매수 예약 @2,500 을 걸어둔 상태."""
    a = _futures()
    assert a.place_order(CODE, "sell", 2, _snap(3000.0), order_type="시장가")["ok"]
    r = a.place_order(CODE, "buy", 2, _snap(3000.0), order_type="지정가",
                      limit_price=2500.0, allow_resting=True)
    assert r["ok"] and len(a.pending_orders) == 1
    return a


# ── ① 익절 매도 예약이 숏을 열지 않는다 ──────────────────────────────────

def test_익절_예약은_롱이_없어지면_숏을_열지_않는다():
    a = _long_with_tp()
    a.place_order(CODE, "sell", 3, _snap(2900.0), order_type="시장가")  # 손으로 청산
    assert a.holdings == {}
    cash_before = a.cash

    filled = a.match_pending({CODE: _snap(3600.0)})   # 지정가에 닿는다

    assert filled == [], "고객이 주문한 적 없는 숏이 체결되면 안 된다"
    assert a.holdings == {}, "청산 예약이 신규 포지션을 열면 안 된다"
    assert a.cash == pytest.approx(cash_before), "예수금이 움직이면 안 된다"


def test_롱이_없어진_익절_예약은_버리지_않고_사유를_남긴다():
    a = _long_with_tp()
    a.place_order(CODE, "sell", 3, _snap(2900.0), order_type="시장가")
    a.match_pending({CODE: _snap(3600.0)})

    assert len(a.pending_orders) == 1, "조용히 사라지면 고객은 이유를 모른다(§178)"
    o = a.pending_orders[0]
    assert o.get("hold_reason"), "왜 안 됐는지가 있어야 고객이 손을 쓸 수 있다"
    assert o.get("hold_at")
    assert a.pending_changed is True, "호출부가 저장할 줄 알아야 화면에 남는다"


def test_롱에_다시_진입하면_익절_예약이_그대로_체결된다():
    a = _long_with_tp()
    a.place_order(CODE, "sell", 3, _snap(2900.0), order_type="시장가")
    a.match_pending({CODE: _snap(3600.0)})            # 보류
    a.place_order(CODE, "buy", 3, _snap(3000.0), order_type="시장가")   # 재진입

    filled = a.match_pending({CODE: _snap(3600.0)})

    assert len(filled) == 1 and filled[0]["side"] == "sell"
    assert a.holdings == {}, "익절이 롱을 닫아야 한다"
    assert a.pending_orders == []


# ── ② 환매 예약이 롱을 열지 않는다 ───────────────────────────────────────

def test_환매_예약은_숏이_없어지면_롱을_열지_않는다():
    a = _short_with_cover()
    a.place_order(CODE, "buy", 2, _snap(3100.0), order_type="시장가")   # 손으로 환매
    assert a.holdings == {}
    cash_before = a.cash

    filled = a.match_pending({CODE: _snap(2400.0)})

    assert filled == []
    assert a.holdings == {}, "환매 예약이 신규 롱을 열면 안 된다"
    assert a.cash == pytest.approx(cash_before)


def test_숏이_없어진_환매_예약은_잡아둔_돈을_그대로_유지한다():
    """★`reserved > 0` 을 더 이상 전제하지 않는다★ 이 테스트를 쓸 당시 환매 예약은
    신규 롱처럼 예수금을 잡아뒀는데, 그것 자체가 결함이었다 — 증거금이 포지션에
    묶인 계좌가 **자기 숏에 익절·손절을 걸 수 없었다**
    (`tests/test_paper_short_cover.py`). 지금 환매 예약의 `reserved` 는 0 이다.
    이 테스트가 보는 것은 금액이 아니라 **잡아둔 돈이 새거나 겹치지 않는가**이므로,
    0 이든 아니든 `match_pending` 전후가 같아야 한다는 주장은 그대로 성립한다.
    """
    a = _short_with_cover()
    reserved = a.pending_orders[0]["reserved"]
    a.place_order(CODE, "buy", 2, _snap(3100.0), order_type="시장가")
    before = a.available_cash

    a.match_pending({CODE: _snap(2400.0)})

    assert a.reserved_cash == pytest.approx(reserved), "잡아둔 돈이 새거나 겹치면 안 된다"
    assert a.available_cash == pytest.approx(before)
    assert a.pending_orders[0].get("hold_reason")


# ── ③ 남은 숏보다 큰 환매는 있는 만큼만 ──────────────────────────────────

def test_남은_숏보다_큰_환매_예약은_있는_만큼만_체결된다():
    a = _short_with_cover()
    a.place_order(CODE, "buy", 1, _snap(2900.0), order_type="시장가")   # 절반만 환매
    assert a.holdings[CODE].qty == -1
    cash_before = a.cash

    filled = a.match_pending({CODE: _snap(2400.0)})     # 진입가보다 싸다 = 이익

    assert len(filled) == 1
    assert filled[0]["filled_qty"] == pytest.approx(1), "남은 숏만큼만 닫아야 한다"
    assert a.holdings == {}, "숏이 닫혀야 한다"
    assert a.cash > cash_before, (
        "진입가보다 싸게 되사는데 예수금이 줄면 손익 계산이 어긋난 것이다"
    )
    assert a.realized_pnl > 0


# ── 회귀 가드 — 진짜 신규 진입 예약은 그대로 체결돼야 한다 ────────────────

def test_보유없이_건_숏_진입_예약은_여전히_체결된다():
    a = _futures()
    r = a.place_order(CODE, "sell", 1, _snap(3000.0), order_type="지정가",
                      limit_price=3500.0, allow_resting=True)
    assert r["ok"]

    filled = a.match_pending({CODE: _snap(3600.0)})

    assert len(filled) == 1
    assert a.holdings[CODE].is_short, "이건 고객이 주문한 숏 진입이다"


def test_보유없이_건_롱_진입_예약은_여전히_체결된다():
    a = _futures()
    r = a.place_order(CODE, "buy", 1, _snap(3000.0), order_type="지정가",
                      limit_price=2500.0, allow_resting=True)
    assert r["ok"]

    filled = a.match_pending({CODE: _snap(2400.0)})

    assert len(filled) == 1
    assert a.holdings[CODE].qty > 0


def test_국내주식_익절_예약은_예전과_똑같이_동작한다():
    """숏이 없는 자산군은 이번 변경과 무관해야 한다.

    국내주식은 대기 매도가 수량을 이미 잡고 있어(`_reserved_qty`) 손으로
    또 팔 수 없다 — 애초에 '청산할 것이 없어진 매도' 가 생기지 않는다.
    그 가드도, 그 뒤 정상 체결도 그대로여야 한다.
    """
    a = _kr_stock()
    a.place_order("005930", "buy", 10, _snap(70000.0), order_type="시장가")
    a.place_order("005930", "sell", 10, _snap(70000.0), order_type="지정가",
                  limit_price=80000.0, allow_resting=True)
    assert a.pending_orders[0].get("reduce_only") is False, "숏 미지원 계좌에는 의도 구분이 없다"

    dup = a.place_order("005930", "sell", 10, _snap(69000.0), order_type="시장가")
    assert dup["ok"] is False, "대기 매도가 잡아둔 수량은 다시 팔 수 없다"

    snap = MarketSnapshot(
        code="005930", last_price=81000.0,
        bids=(BookLevel(price=81000.0, qty=1000),),
        asks=(BookLevel(price=81000.0, qty=1000),), source="test",
    )
    filled = a.match_pending({"005930": snap})

    assert len(filled) == 1 and a.holdings == {}
    assert a.pending_orders == []


def test_청산_의도는_저장과_복원을_넘어간다():
    a = _long_with_tp()
    assert a.pending_orders[0]["reduce_only"] is True

    b = PaperAccount.from_dict(a.to_dict())

    assert b.pending_orders[0].get("reduce_only") is True
    b.place_order(CODE, "sell", 3, _snap(2900.0), order_type="시장가")
    b.match_pending({CODE: _snap(3600.0)})
    assert b.holdings == {}, "복원된 뒤에도 청산 예약은 숏을 열지 않는다"


def test_신규_진입_예약에는_청산_의도가_붙지_않는다():
    a = _futures()
    a.place_order(CODE, "sell", 1, _snap(3000.0), order_type="지정가",
                  limit_price=3500.0, allow_resting=True)
    assert a.pending_orders[0]["reduce_only"] is False


def test_보류_사유는_가격이_멀어지면_지워진다():
    """이미 해소된 이유를 계속 말하면 고객은 없는 문제를 붙든다."""
    a = _long_with_tp()
    a.place_order(CODE, "sell", 3, _snap(2900.0), order_type="시장가")
    a.match_pending({CODE: _snap(3600.0)})
    assert a.pending_orders[0].get("hold_reason")

    a.match_pending({CODE: _snap(3000.0)})            # 지정가에 못 미친다

    assert a.pending_orders[0].get("hold_reason") is None
