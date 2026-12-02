# -*- coding: utf-8 -*-
"""예수금을 넘긴 **숏 주문**도 롱과 똑같이 '낼 수 있는 만큼' 체결된다.

★수정 전에 실제로 있었던 것(실측 2026-08-27 · 7,000달러 선물 계좌 · ETH 3,000)★

매수는 예수금을 넘으면 거절하지 않고 `_affordable_qty` 로 줄여 체결하는데,
**숏 진입만 통째로 거절**됐다. 같은 계좌·같은 수량인데 방향만 바꾸면 주문이
사라진다.

  배율   여력      롱                   숏
   1배   2.332개   2.332개 체결         거절 (현금 7,000 그대로)
   2배   4.664개   4.662개 체결         거절
   3배   6.997개   6.990개 체결         거절   ← 운영 `MARKETS['futures']`
  10배  23.322개  23.194개 체결         거절

"선물의 절반은 숏" 이라 열어둔 자산군에서, 하락에 걸려는 순간에만 문이 닫혔다.
고객은 거절 문구의 '필요/주문가능' 을 보고 수량을 손으로 되계산해야 했다.

★고정하는 것은 '값'이 아니라 '숏이 롱과 같은 대접을 받느냐'다★
수량을 박아두면 다음에 누가 숏만 거절로 되돌려도 테스트만 고치고 넘어간다.
그래서 여기서는 **같은 계좌에서 롱과 숏의 체결 수량이 같은가**, 배율을 올리면
숏도 그만큼 늘어나는가, 줄인 뒤에도 현금이 음수가 되지 않는가를 본다.
"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import pytest  # noqa: E402

from app.engine.paper_account import PaperAccount  # noqa: E402
from app.engine.paper_fill import BookLevel, MarketSnapshot  # noqa: E402

CODE = "ETH/USDT"
CASH = 7000.0
PRICE = 3000.0
RATE = 0.0005


def _snap(price: float = PRICE, depth: float = 100_000.0) -> MarketSnapshot:
    return MarketSnapshot(
        code=CODE, last_price=price,
        bids=(BookLevel(price=price, qty=depth),),
        asks=(BookLevel(price=price, qty=depth),),
        source="test",
    )


def _futures(leverage: float = 3.0, cash: float = CASH) -> PaperAccount:
    """`paper_trading_service.MARKETS['futures']` 설정에 배율만 갈아끼운 계좌."""
    a = PaperAccount(cash=cash)
    a.commission_rate = RATE
    a.sell_tax_rate = 0.0
    a.integer_qty = False
    a.min_order_amount = 5.0
    a.amount_decimals = 2
    a.currency = "USD"
    a.leverage = leverage
    a.maintenance_margin_rate = 0.004
    a.short_supported = True
    return a


def _power(leverage: float, cash: float = CASH) -> float:
    """증거금 전액을 쓸 때 낼 수 있는 수량 — 고객이 기대하는 상한."""
    return cash * leverage / PRICE / (1 + RATE)


def _maxed(side: str, leverage: float):
    """여력을 넘는 시장가 주문 — 수량을 줄이는 경로로 반드시 들어간다."""
    acc = _futures(leverage)
    want = _power(leverage) * 1.5
    res = acc.place_order(CODE, side, want, snapshot=_snap(), order_type="시장가")
    return acc, res, want


@pytest.mark.parametrize("leverage", [1.0, 2.0, 3.0, 10.0])
def test_여력을_넘긴_숏도_체결된다(leverage):
    """수정 전에는 넷 다 '숏 진입 증거금이 부족합니다' 로 거절됐다."""
    acc, res, want = _maxed("sell", leverage)
    assert res["ok"], res.get("reason")
    assert res["filled_qty"] > 0
    assert res["filled_qty"] < want, "줄이는 경로를 타야 이 테스트가 의미가 있다"
    assert acc.holdings[CODE].qty < 0, "숏 포지션이 열려야 한다"


@pytest.mark.parametrize("leverage", [1.0, 2.0, 3.0, 10.0])
def test_숏은_롱과_같은_수량으로_잘린다(leverage):
    """방향만 바꿨다고 주문이 사라지지 않는다 — 같은 계좌, 같은 상한."""
    _, long_res, _ = _maxed("buy", leverage)
    _, short_res, _ = _maxed("sell", leverage)
    assert short_res["ok"] and long_res["ok"]
    assert short_res["filled_qty"] == pytest.approx(long_res["filled_qty"], rel=1e-9)


@pytest.mark.parametrize("leverage", [2.0, 3.0, 10.0])
def test_숏도_배율만큼_낼_수_있다(leverage):
    """1배 계좌 수량에 갇혀 있으면 레버리지가 숏에서 동작하지 않는 것이다."""
    _, res, _ = _maxed("sell", leverage)
    one_x = _power(1.0)
    assert res["filled_qty"] > one_x * 1.5, (
        f"{leverage:g}배인데 1배 수량({one_x:.3f}) 언저리에 갇혔다: {res['filled_qty']}"
    )
    assert res["filled_qty"] == pytest.approx(_power(leverage), rel=0.01)


@pytest.mark.parametrize("leverage", [1.0, 2.0, 3.0, 10.0])
def test_줄여_체결해도_현금이_음수가_되지_않는다(leverage):
    """마이너스 잔고는 만들지 않는다 — 줄이는 것은 안전을 지키기 위한 것이다."""
    acc, res, _ = _maxed("sell", leverage)
    assert res["ok"]
    assert acc.cash >= 0, f"현금이 음수: {acc.cash}"


def test_증거금이_최소주문금액도_못_채우면_여전히_거절한다():
    """줄이는 길이 열렸다고 아무 주문이나 통과시키지 않는다."""
    acc = _futures(leverage=3.0, cash=1.0)     # 증거금 1달러 → 명목 3달러 < 최소 5
    res = acc.place_order(CODE, "sell", 1.0, snapshot=_snap(), order_type="시장가")
    assert not res["ok"]
    assert acc.cash == 1.0, "거절인데 현금이 움직이면 안 된다"
    assert CODE not in acc.holdings


def test_여력_안의_숏은_전량_체결된다():
    """줄이는 경로를 건드렸다고 멀쩡한 주문이 잘리면 안 된다(전후 동일)."""
    acc = _futures()
    qty = _power(3.0) * 0.5
    res = acc.place_order(CODE, "sell", qty, snapshot=_snap(), order_type="시장가")
    assert res["ok"]
    assert res["filled_qty"] == pytest.approx(qty, rel=1e-9)
    assert res["status"] != "partial"


def test_숏_환매는_줄이는_경로를_타지_않는다():
    """닫는 쪽은 증거금이 풀리는 방향이다 — 예전과 같이 전량 환매된다."""
    acc = _futures()
    opened = acc.place_order(CODE, "sell", 6.0, snapshot=_snap(), order_type="시장가")
    assert opened["ok"] and acc.holdings[CODE].qty == -6.0
    assert acc.available_cash < 1000, "환매가 돈이 드는 주문이었다면 여기서 잘렸어야 한다"
    back = acc.place_order(CODE, "buy", 6.0, snapshot=_snap(), order_type="시장가")
    assert back["ok"]
    assert back["filled_qty"] == pytest.approx(6.0)
    assert CODE not in acc.holdings


def test_국내주식_1배_계좌는_한_주도_바뀌지_않는다():
    """롱 경로 회귀 — 이 회차는 화면상 주식 계좌를 건드리지 않는다."""
    a = PaperAccount(cash=1_000_000.0)
    a.commission_rate = 0.00015
    a.sell_tax_rate = 0.0015
    a.integer_qty = True
    a.amount_decimals = 0
    snap = MarketSnapshot(
        code="005930", last_price=80_000.0,
        bids=(BookLevel(price=80_000.0, qty=100_000),),
        asks=(BookLevel(price=80_000.0, qty=100_000),),
        source="test",
    )
    res = a.place_order("005930", "buy", 100, snapshot=snap, order_type="시장가")
    assert res["ok"]
    assert res["filled_qty"] == 12
    assert a.cash == pytest.approx(39_856.0)
    assert "예수금 범위에서" in (res.get("reason") or "")
