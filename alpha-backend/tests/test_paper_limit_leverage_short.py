"""선물 모의투자 **지정가 예약주문이 레버리지·숏을 모르던 문제**의 회귀 테스트.

★실제로 있었던 두 가지(실측 2026-08-27, 7,000달러 3배 선물 계좌)★

  ① 시장가로는 되는 주문이 **지정가로는 거절**됐다.
        시장가 3개 (명목 9,000 · 증거금 3,000) → 체결. 예수금 7,000 → 3,995.5
        지정가 3개 @2,500 (명목 7,500 · 증거금 2,500)
          → "예수금이 부족합니다 (필요 7,504원 / 주문가능 7,000원)" 거절
     체결 판정은 `required_cash` 로 레버리지를 나누는데, **대기 등록만 명목
     전액**을 요구했다. 더 작은 주문이 더 크다는 이유로 거절된 셈이다.

  ② 지정가 **숏 진입 예약이 가격에 닿는 순간 조용히 사라졌다.**
        숏 1개 @3,500 접수(pending) → 시세 3,600 → `match_pending`
          체결결과 []  ·  남은 대기 0  ·  보유 {}  ·  예수금 7,000 (그대로)
     `match_pending` 의 매도 갈래가 "보유가 없으면 팔 것이 없어진 것" 으로
     단정해 주문을 버렸다. 숏 지원 자산군에서 보유 없는 매도는 **숏 진입**이고,
     보유가 이미 숏이면 `qty < 0` 이라 옛 조건 `qty <= 0` 에 걸려 **숏 증액
     예약도 함께** 없어졌다. 체결도 사유도 없이 주문만 증발한다(§178).

두 결함 모두 `_rest_order`·`match_pending` 이 레버리지·숏이 생기기 전에 쓰인
것이고, 선물 자산군을 열 때 함께 고쳐지지 않았다 — `1ca535fb`(`qty > 0`)와
같은 계보다.

★고정하는 것은 '값'이 아니라 '경로가 성립하느냐'다★ 증거금 숫자를 박아두면
다음에 누가 손대도 테스트만 고치고 넘어간다. 여기서는 **접수 → 대기 → 체결 →
포지션**이 끝까지 이어지는지, 그리고 잡아둔 돈이 정확히 돌아오는지를 본다.
"""
import pathlib
import sys

import pytest

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.engine.paper_account import PaperAccount  # noqa: E402
from app.engine.paper_fill import BookLevel, MarketSnapshot, simulate_fill  # noqa: E402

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


def _kr_stock() -> PaperAccount:
    """레버리지도 숏도 없는 국내주식 계좌 — 기존 동작이 변하면 안 된다."""
    a = PaperAccount(cash=1_000_000.0)
    a.commission_rate = 0.00015
    a.integer_qty = True
    return a


# ── ① 지정가 매수가 레버리지를 무시하던 문제 ────────────────────────────────

def test_시장가로_되는_주문은_지정가로도_접수된다():
    """같은 계좌·같은 수량인데 지정가만 거절되면 고객은 이유를 알 수 없다."""
    market = _futures()
    filled = market.place_order(CODE, "buy", 3.0, _snap(3000.0), order_type="시장가")
    assert filled["ok"], "전제가 깨졌다 — 시장가부터 안 되면 이 테스트는 의미가 없다"

    # 지정가 2,500 은 명목 7,500 으로 위 시장가(9,000)보다 **작다**.
    limit = _futures()
    r = limit.place_order(CODE, "buy", 3.0, _snap(3000.0),
                          order_type="지정가", limit_price=2500.0, allow_resting=True)
    assert r["ok"], r.get("reason")
    assert r["status"] == "pending"
    assert len(limit.pending_orders) == 1


def test_잡아두는_금액이_체결에_필요한_금액과_같다():
    """대기 등록과 체결 판정이 다른 셈을 쓰면 둘 중 하나는 반드시 틀린다."""
    acc = _futures()
    acc.place_order(CODE, "buy", 3.0, _snap(3000.0),
                    order_type="지정가", limit_price=2500.0, allow_resting=True)
    # 지정가에 그대로 체결됐다면 들었을 금액.
    would_cost = acc.required_cash(simulate_fill(
        side="buy", qty=3.0, snapshot=_snap(2500.0),
        order_type="지정가", limit_price=2500.0,
        commission_rate=acc.commission_rate, sell_tax_rate=acc.sell_tax_rate,
        # ★계좌 설정 그대로★ 빠뜨리면 수수료가 원 단위로 반올림돼(3.75 → 4.0)
        #   달러 계좌에서 있지도 않은 차이가 난다.
        tick_rule=acc.tick_rule, amount_decimals=acc.amount_decimals,
    ))
    assert acc.reserved_cash == pytest.approx(would_cost, rel=1e-9)
    assert acc.available_cash == pytest.approx(7000.0 - would_cost, rel=1e-9)


def test_대기주문을_취소하면_잡아둔_돈이_정확히_돌아온다():
    acc = _futures()
    r = acc.place_order(CODE, "buy", 3.0, _snap(3000.0),
                        order_type="지정가", limit_price=2500.0, allow_resting=True)
    assert acc.reserved_cash > 0
    assert acc.cancel_pending(r["order_no"])["ok"]
    assert acc.reserved_cash == pytest.approx(0.0)
    assert acc.available_cash == pytest.approx(7000.0)


def test_만료된_대기주문도_잡아둔_돈이_정확히_돌아온다():
    acc = _futures()
    acc.place_order(CODE, "buy", 3.0, _snap(3000.0),
                    order_type="지정가", limit_price=2500.0, allow_resting=True,
                    valid_date="2026-08-26")
    assert acc.expire_orders("2026-08-27")
    assert acc.reserved_cash == pytest.approx(0.0)
    assert acc.available_cash == pytest.approx(7000.0)


def test_레버리지_없는_계좌는_잡아두는_금액이_그대로다():
    """회귀 — 국내주식은 명목 전액 + 수수료를 잡아둬야 한다(기존 동작)."""
    acc = _kr_stock()
    acc.place_order("005930", "buy", 10, _snap(80_000.0, code="005930"),
                    order_type="지정가", limit_price=70_000.0, allow_resting=True)
    assert acc.reserved_cash == pytest.approx(70_000 * 10 * (1 + acc.commission_rate))


def test_예수금을_넘는_지정가_매수는_낼_수_있는_만큼만_걸린다():
    """회귀 — 레버리지를 반영했다고 무한정 걸 수 있는 것은 아니다.

    ★이 테스트는 원래 '거절된다' 였다★ 지키려던 것은 '통째로 버린다' 가 아니라
    **잡아둔 돈이 가진 돈을 넘지 못한다** 였고, 그 성질은 그대로다. 시장가는
    낼 수 있는 만큼 줄여 체결하는데 대기로 갈 주문만 거절하는 것은 같은 주문이
    '지금 닿았느냐' 로 갈리는 것이라, 지금은 대기 주문도 줄여서 건다
    (`tests/test_paper_resting_affordable.py`).
    """
    acc = _futures()
    r = acc.place_order(CODE, "buy", 10.0, _snap(3000.0),
                        order_type="지정가", limit_price=2500.0, allow_resting=True)
    assert r["ok"]
    assert r["remaining_qty"] < 10.0, "주문한 10개가 그대로 걸리면 안 된다"
    assert "예수금" in r["reason"], "줄였다는 사실을 말해야 한다"
    assert len(acc.pending_orders) == 1
    assert acc.reserved_cash <= acc.cash
    assert acc.available_cash >= 0.0


# ── ② 숏 진입 예약이 조용히 사라지던 문제 ──────────────────────────────────

def test_숏_진입_예약이_가격에_닿으면_체결된다():
    """접수 → 대기 → 체결 → 숏 포지션. 중간에 사라지면 안 된다."""
    acc = _futures()
    r = acc.place_order(CODE, "sell", 1.0, _snap(3000.0),
                        order_type="지정가", limit_price=3500.0, allow_resting=True)
    assert r["ok"] and r["status"] == "pending"

    filled = acc.match_pending({CODE: _snap(3600.0)})

    assert len(filled) == 1, "예약한 숏이 체결도 대기도 아닌 채 사라졌다"
    assert filled[0]["ok"] and filled[0]["side"] == "sell"
    held = acc.holdings.get(CODE)
    assert held is not None and held.is_short
    assert held.qty == pytest.approx(-1.0)
    assert acc.cash < 7000.0, "숏 진입 증거금이 잡히지 않았다"


def test_숏_증액_예약도_사라지지_않는다():
    """이미 숏을 들고 있으면 보유 수량이 음수라 옛 조건에 함께 걸렸다."""
    acc = _futures()
    assert acc.place_order(CODE, "sell", 1.0, _snap(3000.0), order_type="시장가")["ok"]
    assert acc.holdings[CODE].is_short

    acc.place_order(CODE, "sell", 0.5, _snap(3000.0),
                    order_type="지정가", limit_price=3500.0, allow_resting=True)
    filled = acc.match_pending({CODE: _snap(3600.0)})

    assert len(filled) == 1
    assert acc.holdings[CODE].qty == pytest.approx(-1.5)


def test_체결시점에_증거금이_모자라면_사라지지_않고_대기로_남는다():
    """§178 — 못 채운 주문을 없애는 것과 기다리게 하는 것은 다르다.

    ★접수 때 잡아둔 돈만으로는 부족할 수 있다★ 예약 증거금은 **지정가** 기준인데,
    매도는 지정가 **이상**에서 체결된다. 갭 상승이 크면 체결 명목이 훨씬 커져
    잡아둔 것보다 많은 증거금이 필요해진다 — 그때도 버리지 않고 기다린다.
      숏 5.9개 @3,500 예약(잡아둔 돈 6,894) → 시세 4,500 (명목 26,550,
      필요 증거금 8,863) → 예수금 7,000 으로는 못 연다.
    """
    acc = _futures()
    rest = acc.place_order(CODE, "sell", 5.9, _snap(3000.0),
                           order_type="지정가", limit_price=3500.0, allow_resting=True)
    assert rest["ok"] and rest["resting"], "전제가 깨졌다 — 접수부터 안 되면 의미가 없다"
    held_back = acc.reserved_cash
    assert held_back > 0, "숏 예약이 증거금을 잡아두지 않았다"

    filled = acc.match_pending({CODE: _snap(4500.0)})

    assert filled == []
    assert len(acc.pending_orders) == 1, "체결 못 한 주문을 버렸다"
    assert acc.holdings.get(CODE) is None
    assert acc.cash == pytest.approx(7000.0)
    assert acc.reserved_cash == pytest.approx(held_back),         "대기로 되돌렸는데 잡아둔 돈이 풀려 있으면 그 돈을 또 쓸 수 있다"


def test_체결될_수_없는_숏_예약은_접수_때_사유와_함께_거절된다():
    """예수금 7,000 으로 증거금 23,000 짜리 숏을 걸어두게 두면 안 된다.

    예전에는 접수는 되고(매도라서 예약금 계산을 안 했다) 가격이 닿아도 못 채워
    대기에만 남았다. 고객은 왜 안 되는지 알 방법이 없다 — **접수 시점에**
    증거금을 계산해 말해 준다.

    ★이 테스트는 원래 '거절된다' 였다★ 채우지 못할 예약을 남기지 않는 것이
    목적이었고, 그 목적은 '낼 수 있는 크기로 줄여서 건다' 로도 그대로 이뤄진다
    (줄인 예약은 가격이 닿으면 실제로 전량 체결된다 —
    `tests/test_paper_resting_affordable.py`). 통째로 버리면 고객이 수량을 손으로
    되계산해야 했다.
    """
    acc = _futures()
    r = acc.place_order(CODE, "sell", 20.0, _snap(3000.0),
                        order_type="지정가", limit_price=3500.0, allow_resting=True)

    assert r["ok"]
    assert r["remaining_qty"] < 20.0, "증거금 23,000짜리 숏이 그대로 걸리면 안 된다"
    assert "증거금" in r["reason"]
    assert len(acc.pending_orders) == 1
    assert acc.reserved_cash <= acc.cash


# ── 숏을 지원하지 않는 자산군의 기존 동작 ──────────────────────────────────

def test_숏_미지원_계좌는_보유가_없어진_매도_예약이_그대로_소멸한다():
    """회귀 — 국내주식에서 보유 없는 매도는 숏이 아니라 무효다.

    ★보유를 직접 지운다★ 정상 경로로는 이 상태를 만들 수 없다 — 대기 매도가
    수량을 잡아두므로(`_reserved_qty`) 같은 수량을 다시 팔 수 없다. 그래도
    보유가 사라진 채 대기 매도만 남은 상태에서 **숏 지원 계좌와 다르게**
    동작해야 하므로 상태를 직접 만들어 고정한다.
    """
    acc = _kr_stock()
    snap = _snap(80_000.0, code="005930")
    assert acc.place_order("005930", "buy", 10, snap, order_type="시장가")["ok"]
    acc.place_order("005930", "sell", 10, snap,
                    order_type="지정가", limit_price=90_000.0, allow_resting=True)
    assert acc.pending_orders
    acc.holdings.pop("005930")

    filled = acc.match_pending({"005930": _snap(95_000.0, code="005930")})

    assert filled == []
    assert acc.pending_orders == []


def test_롱_청산_예약은_보유만큼만_체결된다():
    """회귀 — 보유를 넘겨 팔면 포지션이 뒤집힌다. 숏 지원 계좌에서도 막아야 한다."""
    acc = _futures()
    assert acc.place_order(CODE, "buy", 1.0, _snap(3000.0), order_type="시장가")["ok"]
    acc.place_order(CODE, "sell", 1.0, _snap(3000.0),
                    order_type="지정가", limit_price=3500.0, allow_resting=True)
    # 그 사이 절반을 시장가로 팔았다.
    assert acc.place_order(CODE, "sell", 0.5, _snap(3000.0), order_type="시장가")["ok"]

    filled = acc.match_pending({CODE: _snap(3600.0)})

    assert len(filled) == 1
    assert filled[0]["filled_qty"] == pytest.approx(0.5)
    assert acc.holdings.get(CODE) is None, "롱이 청산되지 않았거나 숏으로 뒤집혔다"
