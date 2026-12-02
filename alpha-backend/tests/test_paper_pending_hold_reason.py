# -*- coding: utf-8 -*-
"""**가격은 닿았는데 체결이 안 되는 예약주문**에 사유가 없던 문제의 회귀 테스트.

★실측(2026-08-27, 7,000달러 3배 선물 계좌 = `MARKETS['futures']`)★

    숏 @3,500 · 5.9개 예약 → 지정가 기준 증거금 6,894 를 잡아둔다
    갭 상승 — 4,500 에 체결 판정 → 필요 8,863 > 주문가능 7,000
      체결 []  ·  남은 대기 1건  ·  그 주문 dict 에 **사유가 아무것도 없다**

매도는 지정가 **이상**에서 체결된다(숏 @3,500 예약 → 4,500 체결). 그래서 지정가
기준으로 잡아둔 증거금으로는 갭에서 모자랄 수 있다. `fb34a52b` 이후로 주문을
버리지는 않지만(대기로 되돌린다), 고객 화면에는 **이유 없는 미체결**만 남는다 —
지정가에 닿는 것을 눈으로 보면서도 왜 안 되는지 알 수 없다(§178).

★고정하는 것은 '문구'가 아니라 '고객이 이유를 알 수 있느냐'다★
문구를 통째로 박아두면 다음에 누가 말을 다듬을 때 테스트만 고치고 넘어간다.
여기서는 ①사유가 생기는가 ②해소되면 사라지는가 ③저장·복원을 넘어가는가
④호출부가 저장할 줄 아는가 를 본다.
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
    a.currency = "USD"
    return a


def _kr_stock(cash: float = 1_000_000.0) -> PaperAccount:
    """레버리지도 숏도 없는 국내주식 계좌 — 기존 동작이 변하면 안 된다."""
    a = PaperAccount(cash=cash)
    a.commission_rate = 0.00015
    a.integer_qty = True
    return a


def _pending_one(acc: PaperAccount) -> dict:
    assert len(acc.pending_orders) == 1, f"대기 1건이 아니다: {acc.pending_orders}"
    return acc.pending_orders[0]


# ── 사유가 생기는가 ────────────────────────────────────────────────────────

def test_갭에서_숏이_못_채워지면_사유가_남는다():
    """★이 파일의 이유★ 수정 전에는 대기 주문에 아무 표시도 없었다."""
    acc = _futures()
    r = acc.place_order(CODE, "sell", 5.9, _snap(3000.0),
                        order_type="지정가", limit_price=3500.0, allow_resting=True)
    assert r["ok"] and r["resting"], "전제가 깨졌다 — 숏 예약 접수부터 안 된다"

    filled = acc.match_pending({CODE: _snap(4500.0)})   # 갭 상승

    assert filled == [], "전제가 깨졌다 — 갭인데 체결됐다"
    o = _pending_one(acc)
    assert o.get("hold_reason"), "가격이 닿았는데 못 채웠는데 사유가 없다"
    assert o.get("hold_at"), "사유가 언제 생긴 것인지 알 수 없다"


def test_사유에_얼마가_모자란지_들어_있다():
    """고객이 손을 쓰려면 '필요한 돈'과 '쓸 수 있는 돈'을 알아야 한다."""
    acc = _futures()
    acc.place_order(CODE, "sell", 5.9, _snap(3000.0),
                    order_type="지정가", limit_price=3500.0, allow_resting=True)

    acc.match_pending({CODE: _snap(4500.0)})

    reason = _pending_one(acc)["hold_reason"]
    assert "필요" in reason and "주문가능" in reason, f"금액 대조가 없다: {reason}"
    assert "$" in reason, f"계좌 통화로 적히지 않았다: {reason}"


def test_매수도_돈이_빠지면_사유가_남는다():
    """다른 체결로 예수금이 빠져 매수 예약을 못 채우는 경우도 같다."""
    acc = _kr_stock(cash=1_000_000.0)
    r = acc.place_order("005930", "buy", 10, _snap(70000.0, code="005930"),
                        order_type="지정가", limit_price=69000.0, allow_resting=True)
    assert r["resting"], "전제가 깨졌다 — 지정가가 대기로 걸리지 않았다"
    # 잡아둔 예수금까지 빼앗아 간다(강제청산·수수료 정산 등으로 현금이 준 상황).
    acc.cash = 100_000.0

    filled = acc.match_pending({"005930": _snap(68000.0, code="005930")})

    assert filled == [], "전제가 깨졌다 — 돈이 없는데 체결됐다"
    assert _pending_one(acc).get("hold_reason"), "매수 예약에 사유가 없다"


# ── 해소되면 사라지는가 ────────────────────────────────────────────────────

def test_가격이_다시_멀어지면_사유가_사라진다():
    """★남겨두면 이미 해소된 문제를 계속 말한다★ 고객이 없는 문제를 붙든다."""
    acc = _futures()
    acc.place_order(CODE, "sell", 5.9, _snap(3000.0),
                    order_type="지정가", limit_price=3500.0, allow_resting=True)
    acc.match_pending({CODE: _snap(4500.0)})
    assert _pending_one(acc).get("hold_reason"), "전제가 깨졌다 — 사유가 안 생겼다"

    acc.match_pending({CODE: _snap(3000.0)})            # 지정가 아래로 되돌아감

    o = _pending_one(acc)
    assert not o.get("hold_reason"), "가격이 멀어졌는데 옛 사유가 남아 있다"
    assert "hold_at" not in o, "사유는 지웠는데 시각만 남았다"


def test_돈이_채워지면_체결되고_대기에서_사라진다():
    """사유는 막다른 길이 아니다 — 고객이 시킨 대로 하면 실제로 체결돼야 한다."""
    acc = _futures()
    acc.place_order(CODE, "sell", 5.9, _snap(3000.0),
                    order_type="지정가", limit_price=3500.0, allow_resting=True)
    acc.match_pending({CODE: _snap(4500.0)})
    assert _pending_one(acc).get("hold_reason"), "전제가 깨졌다"

    acc.cash += 5_000.0                                  # 예수금을 채운다
    filled = acc.match_pending({CODE: _snap(4500.0)})

    assert len(filled) == 1, f"돈을 채웠는데도 체결되지 않았다: {filled}"
    assert acc.pending_orders == [], "체결됐는데 대기에 남아 있다"
    assert acc.holdings[CODE].is_short, "숏 포지션이 생기지 않았다"


# ── 저장·복원을 넘어가는가 ─────────────────────────────────────────────────

def test_사유는_저장_복원을_넘어간다():
    """화면은 저장된 계좌를 다시 읽어 그린다 — 여기서 없어지면 안 보인다."""
    acc = _futures()
    acc.place_order(CODE, "sell", 5.9, _snap(3000.0),
                    order_type="지정가", limit_price=3500.0, allow_resting=True)
    acc.match_pending({CODE: _snap(4500.0)})

    back = PaperAccount.from_dict(acc.to_dict())

    assert _pending_one(back).get("hold_reason") == _pending_one(acc)["hold_reason"]


def test_체결이_없어도_저장해야_한다는_신호를_준다():
    """호출부(`paper_trading_service.match_pending`)는 체결이 있을 때만 저장했다.

    사유만 바뀌었을 때 저장을 건너뛰면, 계좌를 다시 읽는 순간 사유가 사라진다.
    """
    acc = _futures()
    acc.place_order(CODE, "sell", 5.9, _snap(3000.0),
                    order_type="지정가", limit_price=3500.0, allow_resting=True)

    filled = acc.match_pending({CODE: _snap(4500.0)})

    assert filled == [], "전제가 깨졌다"
    assert acc.pending_changed is True, "사유를 적어놓고 저장하라고 알리지 않는다"


def test_아무것도_안_바뀌면_저장하라고_하지_않는다():
    """매 조회마다 계좌를 쓰면 안 된다 — 가격만 기다리는 주문은 그대로 둔다."""
    acc = _futures()
    acc.place_order(CODE, "sell", 5.9, _snap(3000.0),
                    order_type="지정가", limit_price=3500.0, allow_resting=True)

    acc.match_pending({CODE: _snap(3000.0)})             # 지정가에 안 닿음

    assert acc.pending_changed is False, "바뀐 것이 없는데 저장을 요구한다"


# ── 기존 동작이 변하지 않았는가 ────────────────────────────────────────────

def test_정상_체결에는_사유가_붙지_않는다():
    acc = _futures()
    acc.place_order(CODE, "sell", 1.0, _snap(3000.0),
                    order_type="지정가", limit_price=3500.0, allow_resting=True)

    filled = acc.match_pending({CODE: _snap(3600.0)})

    assert len(filled) == 1, "전제가 깨졌다 — 정상 체결이 안 된다"
    assert acc.pending_orders == []
    assert "hold_reason" not in filled[0], "체결 결과에 보류 사유가 섞였다"


def test_국내주식_평범한_대기_주문은_그대로다():
    """레버리지도 숏도 없는 계좌 — 사유가 붙을 일이 없어야 한다."""
    acc = _kr_stock()
    acc.place_order("005930", "buy", 10, _snap(70000.0, code="005930"),
                    order_type="지정가", limit_price=69000.0, allow_resting=True)

    acc.match_pending({"005930": _snap(70000.0, code="005930")})

    o = _pending_one(acc)
    assert not o.get("hold_reason"), "가격에 안 닿은 것뿐인데 사유가 붙었다"
    assert acc.pending_changed is False


def test_부분체결로_다시_걸린_주문에는_옛_사유가_없다():
    """일부라도 채워졌으면 '돈이 모자라다' 는 더 이상 사실이 아니다."""
    acc = _futures()
    acc.place_order(CODE, "sell", 5.9, _snap(3000.0),
                    order_type="지정가", limit_price=3500.0, allow_resting=True)
    acc.match_pending({CODE: _snap(4500.0)})
    assert _pending_one(acc).get("hold_reason"), "전제가 깨졌다"

    acc.cash += 20_000.0
    # 호가에 2개만 있다 → 2개 체결, 3.9개는 다시 대기.
    filled = acc.match_pending({CODE: _snap(4500.0, depth=2.0)})

    assert len(filled) == 1 and filled[0]["filled_qty"] == pytest.approx(2.0)
    o = _pending_one(acc)
    assert o["qty"] == pytest.approx(3.9), "남은 수량이 다시 걸리지 않았다"
    assert not o.get("hold_reason"), "일부 체결됐는데 옛 사유가 그대로다"
