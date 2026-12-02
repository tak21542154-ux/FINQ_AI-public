# -*- coding: utf-8 -*-
"""숏 **지정가 예약주문이 증거금을 잡아두지 않던 문제**의 회귀 테스트.

★실측(2026-08-27, 7,000달러 3배 선물 계좌 = `MARKETS['futures']`)★

    숏 @3,500 를 1개씩 5건 예약 (필요 증거금 합 5,842)
      1건  주문가능 7,000  ← 그대로
      …
      5건  주문가능 7,000  ← **끝까지 그대로**
    그 '주문가능 7,000' 을 보고 6,900달러 롱을 시장가로 또 넣는다 → 전량 체결
    시세가 3,600 에 닿는다 → 숏 5건 중 **3건만 체결**, 2건은 이유 없이 대기

`_rest_order` 의 예약 로직이 `if side == "buy"` 뿐이었다. 매도는 늘 돈이 들어오는
줄 알았지만, 숏 지원 자산군에서 보유 없는(또는 이미 숏인) 매도는 **숏 진입**이고
`_apply_sell` 이 `명목/배율 + 수수료` 를 예수금에서 뺀다. 잡아두지 않은 돈은
결국 다른 주문이 먼저 써 버린다.

고객이 겪던 것: 화면의 '주문가능'이 **실제보다 크다.** 그 숫자를 믿고 다음 주문을
넣으면, 나중에 걸어둔 숏 예약 중 일부가 이유 없이 체결되지 않는다. 예약을 다
걸어뒀다고 믿고 짜둔 하락 시나리오가 절반만 실행된다.

★고정하는 것은 '값'이 아니라 '보이는 돈과 쓸 수 있는 돈이 같으냐'다★
증거금 숫자를 박아두면 다음에 누가 손대도 테스트만 고치고 넘어간다. 여기서는
**예약 → 주문가능 감소 → 전건 체결**이 끝까지 이어지는지, 그리고 취소·만료 때
잡아둔 돈이 **정확히** 돌아오는지를 본다.
"""
import pathlib
import sys

import pytest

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


def _futures(cash: float = 7000.0) -> PaperAccount:
    """`paper_trading_service.MARKETS['futures']` 와 같은 설정의 선물 계좌."""
    a = PaperAccount(cash=cash)
    a.commission_rate = 0.0005
    a.sell_tax_rate = 0.0
    a.integer_qty = False
    a.min_order_amount = 5.0
    a.amount_decimals = 2
    a.leverage = 3.0
    a.maintenance_margin_rate = 0.004
    a.short_supported = True
    return a


def _kr_stock() -> PaperAccount:
    """레버리지도 숏도 없는 국내주식 계좌 — 기존 동작이 변하면 안 된다."""
    a = PaperAccount(cash=1_000_000.0)
    a.commission_rate = 0.00015
    a.integer_qty = True
    return a


def _short_limit(acc: PaperAccount, qty: float, limit: float = 3500.0) -> dict:
    return acc.place_order(CODE, "sell", qty, _snap(3000.0),
                           order_type="지정가", limit_price=limit, allow_resting=True)


# ── 잡아두느냐 ──────────────────────────────────────────────────────────────

def test_숏_예약을_걸면_주문가능이_그만큼_줄어든다():
    """화면의 '주문가능'은 `available_cash` 다 — 여기가 안 줄면 고객이 속는다."""
    acc = _futures()
    before = acc.available_cash

    r = _short_limit(acc, 1.0)

    assert r["ok"] and r["resting"], "전제가 깨졌다 — 예약 접수부터 안 된다"
    assert acc.available_cash < before, "숏 예약을 걸었는데 주문가능이 그대로다"
    assert acc.cash == pytest.approx(before), "체결도 안 됐는데 예수금이 나갔다"


def test_잡아두는_금액은_체결이_실제로_쓰는_증거금과_같다():
    """★두 셈이 어긋나면 둘 중 하나는 반드시 틀린다★

    예약이 더 많이 잡으면 쓸 수 있는 돈이 부당하게 줄고, 덜 잡으면 이 결함이
    그대로 되살아난다. 그래서 **같은 지정가에 그대로 체결됐을 때** 실제로
    빠져나간 예수금과 잡아둔 금액을 맞춘다(숫자를 박지 않는다).
    """
    limit = 3500.0
    reserved_side = _futures()
    _short_limit(reserved_side, 1.0, limit)
    held_back = reserved_side.reserved_cash

    filled_side = _futures()
    r = filled_side.place_order(CODE, "sell", 1.0, _snap(limit), order_type="시장가")
    assert r["ok"], "전제가 깨졌다 — 시장가 숏부터 안 되면 비교할 수 없다"
    actually_spent = 7000.0 - filled_side.cash

    assert held_back == pytest.approx(actually_spent), \
        "예약이 잡는 돈과 체결이 쓰는 돈이 다르다 — 둘 중 하나는 고객을 속인다"


def test_숏_예약이_잡아둔_돈은_다른_주문이_못_쓴다():
    """실측 재현 — 숏 5건을 걸어둔 채 그 돈으로 롱을 또 사던 문제.

    ★수량을 박지 않는다★ 다른 종목으로 '남은 주문가능 전부'를 시장가로 사고,
    그 뒤 예약 5건이 **전부** 체결되는지를 본다. 잡아두지 않았다면 롱이 더 크게
    체결되고 숏 일부는 체결되지 못한다.

    ★지정가 그대로 체결시킨다★ 예약금은 **지정가** 기준이라, 그보다 높은 값에
    체결되면 차액만큼 더 든다(갭 상승은 위 파일의 별도 테스트가 본다). 여기서
    보려는 것은 "잡아둔 돈이 이 주문 몫으로 남아 있었는가" 하나다.
    """
    acc = _futures()
    for _ in range(5):
        assert _short_limit(acc, 1.0)["ok"]
    assert len(acc.pending_orders) == 5

    other = "BTC/USDT"
    room = acc.available_cash
    acc.place_order(other, "buy", 3.0,
                    _snap(room * acc.leverage / 3.0 * 0.9, code=other, depth=100.0),
                    order_type="시장가")

    filled = acc.match_pending({CODE: _snap(3500.0)})

    assert len(filled) == 5, "잡아두지 않은 돈을 다른 주문이 써서 숏 예약이 남았다"
    assert acc.pending_orders == []
    assert acc.holdings[CODE].qty == pytest.approx(-5.0)
    assert acc.cash >= 0, "마이너스 잔고 — 같은 돈을 두 번 썼다"


# ── 돌려주느냐 ──────────────────────────────────────────────────────────────

def test_숏_예약을_취소하면_잡아둔_돈이_그대로_돌아온다():
    """잡기만 하고 못 돌려주면 취소해도 돈이 묶인다 — 더 나쁘다."""
    acc = _futures()
    before = acc.available_cash
    r = _short_limit(acc, 1.0)

    out = acc.cancel_pending(r["order_no"])

    assert out["ok"]
    assert acc.reserved_cash == pytest.approx(0.0)
    assert acc.available_cash == pytest.approx(before)


def test_숏_예약이_만료되면_잡아둔_돈이_그대로_돌아온다():
    acc = _futures()
    before = acc.available_cash
    acc.place_order(CODE, "sell", 1.0, _snap(3000.0), order_type="지정가",
                    limit_price=3500.0, allow_resting=True, valid_date="2026-08-26")

    expired = acc.expire_orders("2026-08-27")

    assert len(expired) == 1
    assert acc.reserved_cash == pytest.approx(0.0)
    assert acc.available_cash == pytest.approx(before)


def test_숏_예약이_체결되면_잡아둔_돈이_이중으로_빠지지_않는다():
    """풀고 쓰는 순서가 어긋나면 증거금을 두 번 빼거나 영영 묶어둔다."""
    acc = _futures()
    _short_limit(acc, 1.0)

    filled = acc.match_pending({CODE: _snap(3600.0)})

    assert len(filled) == 1
    assert acc.reserved_cash == pytest.approx(0.0), "체결됐는데 예약금이 묶인 채 남았다"
    assert acc.available_cash == pytest.approx(acc.cash)
    assert acc.holdings[CODE].qty == pytest.approx(-1.0)


# ── 잡으면 안 되는 것 (회귀 가드) ───────────────────────────────────────────

def test_롱_청산_예약은_돈을_잡아두지_않는다():
    """★파는 쪽은 돈이 들어온다★ 여기서 잡으면 고객이 쓸 수 있는 돈이 줄어든다."""
    acc = _futures()
    assert acc.place_order(CODE, "buy", 1.0, _snap(3000.0), order_type="시장가")["ok"]
    after_buy = acc.available_cash

    r = acc.place_order(CODE, "sell", 1.0, _snap(3000.0),
                        order_type="지정가", limit_price=3500.0, allow_resting=True)

    assert r["ok"] and r["resting"]
    assert acc.reserved_cash == pytest.approx(0.0)
    assert acc.available_cash == pytest.approx(after_buy)


def test_숏_미지원_계좌의_매도_예약은_예전처럼_돈을_잡지_않는다():
    """회귀 — 국내주식 매도 예약은 증거금 개념이 없다. 동작이 변하면 안 된다."""
    acc = _kr_stock()
    snap = _snap(80_000.0, code="005930")
    assert acc.place_order("005930", "buy", 10, snap, order_type="시장가")["ok"]
    after_buy = acc.available_cash

    r = acc.place_order("005930", "sell", 10, snap,
                        order_type="지정가", limit_price=90_000.0, allow_resting=True)

    assert r["ok"] and r["resting"]
    assert acc.reserved_cash == pytest.approx(0.0)
    assert acc.available_cash == pytest.approx(after_buy)


def test_국내주식_매수_예약금액은_예전과_같다():
    """회귀 — 레버리지 없는 계좌의 예약금은 명목 전액 + 수수료 그대로."""
    acc = _kr_stock()
    acc.place_order("005930", "buy", 10, _snap(80_000.0, code="005930"),
                    order_type="지정가", limit_price=70_000.0, allow_resting=True)

    expected = 70_000.0 * 10 * (1 + acc.commission_rate)
    assert acc.reserved_cash == pytest.approx(expected)
