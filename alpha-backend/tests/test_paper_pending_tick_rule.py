# -*- coding: utf-8 -*-
"""예약주문은 **접수될 때와 같은 규칙**으로 체결된다.

★고쳐진 것★
`PaperAccount.place_order` 는 계좌의 `tick_rule`(호가단위)·`amount_decimals`
(금액 최소단위)를 `simulate_fill` 에 넘긴다. 그런데 `match_pending` 안의
세 호출은 그것을 빠뜨려 **기본값**으로 판정하고 있었다 —
`round_to_tick`(KRX 호가표)와 `0`(원화 1원 단위)이다.

즉 같은 주문이 **접수될 때와 체결될 때 다른 규칙**을 탔다. 실측(수정 전):

  ① 저가 코인(1원 미만) 예약이 **영원히 체결되지 않는다**
     KRW-PEPE 보유 100만개 · 익절 지정가 0.012 예약 → 시세가 0.020 까지
     올라도 체결 0건 · 대기 1건 그대로. `round_to_tick(0.012,'sell')` 이
     `1` 을 내는 것이 아니라, 매수 쪽은 `0` 이 되어 "호가단위에 맞는 주문
     가격이 아닙니다" 로 거절되고, 매도 쪽은 지정가가 1원으로 튀어 시세가
     닿을 수 없게 된다. 고객은 익절을 걸어두고 기다렸는데 값이 지나갔다.
  ② 달러 계좌 예약의 지정가가 **KRX 호가로 몰래 바뀐다**
     AAPL 익절 매도 $350.55 → 내부적으로 $351(올림). 시세 $350.60·$350.80·
     $350.99 에서 전부 체결 0건. 매수도 같다 — $350.55 → $350(내림)이라
     시세 $350.50·$350.10 에서 체결 0건. 화면의 예약 목록은 계속 $350.55 다.
  ③ 달러 계좌 예약 체결의 **비용이 틀린다**
     MSFT 1주 @ $299 예약 체결 수수료 **$1.00** · 순차감 **$300.00**.
     같은 주문을 즉시 체결로 내면 $0.75 · $299.75 다. 33% 더 뗐다.
     (`amount_decimals` 를 넣은 것은 이미 `paper_fill._money` 의 주석이
      설명하는 그 문제다 — 즉시 체결에만 적용돼 있었다.)

★이 파일이 고정하는 것★
'어떤 숫자가 나오는가' 가 아니라 **고객이 건 지정가가 그대로 지켜지는가**,
그리고 **예약 체결과 즉시 체결의 비용이 같은가** 다.
"""

import pytest

from app.engine.paper_account import PaperAccount
from app.engine.paper_fill import MarketSnapshot, no_tick, round_to_tick


def _snap(code: str, price: float) -> MarketSnapshot:
    return MarketSnapshot(code=code, last_price=price, source="test")


def _coin(cash: float = 10_000_000.0) -> PaperAccount:
    """업비트 원화마켓 설정(소수 수량 · 호가단위 없음)."""
    a = PaperAccount(cash=cash, seed_cash=cash)
    a.integer_qty = False
    a.min_order_amount = 5_000.0
    a.tick_rule = no_tick
    a.commission_rate = 0.0005
    a.currency = "KRW"
    a.amount_decimals = 0
    return a


def _usd(cash: float = 100_000.0) -> PaperAccount:
    """해외주식(미국) 설정 — 달러·센트 단위·호가단위 없음."""
    a = PaperAccount(cash=cash, seed_cash=cash)
    a.integer_qty = True
    a.min_order_amount = 0.0
    a.tick_rule = no_tick
    a.commission_rate = 0.0025
    a.sell_tax_rate = 0.0
    a.currency = "USD"
    a.amount_decimals = 2
    return a


def _kr() -> PaperAccount:
    """국내주식 설정 — KRX 호가표를 실제로 쓰는 유일한 자산군."""
    a = PaperAccount(cash=10_000_000.0, seed_cash=10_000_000.0)
    a.integer_qty = True
    a.tick_rule = round_to_tick
    a.commission_rate = 0.00015
    a.sell_tax_rate = 0.0015
    a.currency = "KRW"
    a.amount_decimals = 0
    return a


# ── ① 1원 미만 코인 예약이 체결된다 ────────────────────────────────────────

def test_저가코인_익절예약이_지정가에_닿으면_체결된다():
    a = _coin()
    code = "KRW-PEPE"
    a.place_order(code, "buy", 1_000_000, order_type="시장가", snapshot=_snap(code, 0.010))
    a.place_order(code, "sell", 1_000_000, order_type="지정가", limit_price=0.012,
                  allow_resting=True, snapshot=_snap(code, 0.010))
    assert len(a.pending_orders) == 1

    filled = a.match_pending({code: _snap(code, 0.020)})

    assert len(filled) == 1, "지정가 0.012 를 훌쩍 넘은 0.020 에서 체결되어야 한다"
    assert a.pending_orders == []
    assert a.realized_pnl > 0


def test_저가코인_매수예약도_거절되지_않는다():
    a = _coin()
    code = "KRW-DOGE"
    a.place_order(code, "buy", 10_000_000, order_type="지정가", limit_price=0.5,
                  allow_resting=True, snapshot=_snap(code, 0.9))
    assert len(a.pending_orders) == 1
    ordered = a.pending_orders[0]["qty"]   # 예수금 범위에서 접수된 수량

    filled = a.match_pending({code: _snap(code, 0.4)})

    assert len(filled) == 1, "지정가 0.5 이하인 0.4 에서 매수 체결되어야 한다"
    assert a.holdings[code].qty == pytest.approx(ordered)


# ── ② 고객이 건 지정가가 그대로 지켜진다 ───────────────────────────────────

@pytest.mark.parametrize("touch", [350.60, 350.56, 355.00])
def test_달러_익절예약은_지정가_이상이면_팔린다(touch):
    a = _usd()
    code = "AAPL"
    a.place_order(code, "buy", 10, order_type="시장가", snapshot=_snap(code, 300.0))
    a.place_order(code, "sell", 10, order_type="지정가", limit_price=350.55,
                  allow_resting=True, snapshot=_snap(code, 300.0))

    filled = a.match_pending({code: _snap(code, touch)})

    assert len(filled) == 1, f"지정가 $350.55 이상인 ${touch} 에서 팔려야 한다"


@pytest.mark.parametrize("touch", [350.50, 350.10, 340.00])
def test_달러_매수예약은_지정가_이하면_사진다(touch):
    a = _usd()
    code = "AAPL"
    a.place_order(code, "buy", 10, order_type="지정가", limit_price=350.55,
                  allow_resting=True, snapshot=_snap(code, 360.0))

    filled = a.match_pending({code: _snap(code, touch)})

    assert len(filled) == 1, f"지정가 $350.55 이하인 ${touch} 에서 사져야 한다"


@pytest.mark.parametrize("touch", [350.56, 351.00])
def test_달러_매수예약은_지정가를_넘으면_그대로_대기한다(touch):
    """반대쪽도 고정한다 — 지정가를 넘겨 사주는 일은 없어야 한다."""
    a = _usd()
    code = "AAPL"
    a.place_order(code, "buy", 10, order_type="지정가", limit_price=350.55,
                  allow_resting=True, snapshot=_snap(code, 360.0))

    filled = a.match_pending({code: _snap(code, touch)})

    assert filled == []
    assert len(a.pending_orders) == 1


def test_예약목록의_지정가와_체결기준이_같다():
    """화면이 보여주는 예약가와 실제 판정 기준이 어긋나지 않는다."""
    a = _usd()
    code = "AAPL"
    a.place_order(code, "buy", 10, order_type="지정가", limit_price=350.55,
                  allow_resting=True, snapshot=_snap(code, 360.0))
    shown = a.pending_orders[0]["limit_price"]
    assert shown == pytest.approx(350.55)

    # 화면에 적힌 그 가격에 정확히 닿으면 체결된다.
    filled = a.match_pending({code: _snap(code, shown)})
    assert len(filled) == 1


# ── ③ 예약 체결과 즉시 체결의 비용이 같다 ──────────────────────────────────

def test_달러_예약체결의_수수료가_즉시체결과_같다():
    code = "MSFT"

    pending_acc = _usd()
    pending_acc.place_order(code, "buy", 1, order_type="지정가", limit_price=300.0,
                            allow_resting=True, snapshot=_snap(code, 320.0))
    (by_pending,) = pending_acc.match_pending({code: _snap(code, 299.0)})

    now_acc = _usd()
    by_now = now_acc.place_order(code, "buy", 1, order_type="지정가", limit_price=300.0,
                                 snapshot=_snap(code, 299.0))

    assert by_pending["commission"] == pytest.approx(by_now["commission"])
    assert by_pending["net_amount"] == pytest.approx(by_now["net_amount"])
    # 센트가 사라지지 않는다 — 0.25% × $299 = $0.7475 → $0.75
    assert by_pending["commission"] == pytest.approx(0.75)
    assert pending_acc.cash == pytest.approx(now_acc.cash)


# ── 국내주식은 전후가 같아야 한다(회귀 방지) ───────────────────────────────

def test_국내주식_예약은_KRX_호가표를_그대로_쓴다():
    """이 고침은 계좌 설정을 넘긴 것뿐이다 — 국내주식은 원래 설정이 기본값과
    같아 동작이 바뀌지 않아야 한다."""
    a = _kr()
    code = "005930"
    # 60,000원대 호가단위는 100원. 매수 지정가 60,050 → 60,000 으로 내림.
    a.place_order(code, "buy", 10, order_type="지정가", limit_price=60_050,
                  allow_resting=True, snapshot=_snap(code, 61_000))

    assert a.match_pending({code: _snap(code, 60_020)}) == []   # 60,000 미만이 아니다
    (f,) = a.match_pending({code: _snap(code, 59_900)})
    assert f["filled_qty"] == 10
    # 원화는 1원 단위 — 수수료에 소수점이 붙지 않는다.
    assert f["commission"] == pytest.approx(round(f["commission"]))
