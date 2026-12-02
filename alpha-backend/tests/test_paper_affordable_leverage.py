# -*- coding: utf-8 -*-
"""예수금이 모자라 수량을 줄일 때 **고객의 배율을 지킨다.**

★수정 전에 실제로 있었던 것(실측 2026-08-27, 예수금 7,000달러 · ETH 3,000)★

시장가 매수가 예수금을 넘으면 `place_order` 는 거절하지 않고 `_affordable_qty`
로 **살 수 있는 만큼 줄여** 체결한다. 그런데 그 예산이 명목금액 전액 기준이라
배율을 한 번도 나누지 않았다 — 체결 가부를 보는 `required_cash` 는 나누는데.

  배율   실제 매수여력   체결      남은 현금
    2배     4.664개     2.332개    3,498   ← 여력의 50%
    3배     6.997개     2.332개    4,664   ← 여력의 33% (운영 `futures` 계좌)
   10배    23.322개     2.332개    6,297   ← 여력의 10%

배율과 무관하게 **1배 계좌와 똑같은 수량**에서 잘렸다. 정확히 여력의 `1/L` 이다.
즉 가진 돈을 다 쓰려는 고객에게 레버리지가 **아예 동작하지 않았다.**
게다가 예수금 7,000 중 4,664 가 그대로 남아 있는데 화면에는

  "예수금 범위에서 2.33216725개만 체결되었습니다."

가 떴다 — 고객 계좌에 대한 거짓 진술이다(§178). 예수금 범위는 6.99개다.

★고정하는 것은 '값'이 아니라 '고객이 자기 배율만큼 살 수 있느냐'다★
수량을 박아두면 다음에 누가 명목 기준으로 되돌려도 테스트만 고치고 넘어간다.
그래서 여기서는 **배율을 올리면 체결 수량도 그만큼 늘고, 줄인 뒤에도 예수금이
거의 남지 않는가**를 본다. 그리고 1배 계좌는 **한 주도 바뀌지 않는가**를 본다.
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


def _snap(price: float = PRICE, depth: float = 100_000.0) -> MarketSnapshot:
    return MarketSnapshot(
        code=CODE, last_price=price,
        bids=(BookLevel(price=price, qty=depth),),
        asks=(BookLevel(price=price, qty=depth),),
        source="test",
    )


def _futures(leverage: float) -> PaperAccount:
    """`paper_trading_service.MARKETS['futures']` 설정에 배율만 갈아끼운 계좌."""
    a = PaperAccount(cash=CASH)
    a.commission_rate = 0.0005
    a.sell_tax_rate = 0.0
    a.integer_qty = False
    a.min_order_amount = 5.0
    a.amount_decimals = 2
    a.leverage = leverage
    a.maintenance_margin_rate = 0.004
    a.short_supported = True
    return a


def _buying_power(leverage: float) -> float:
    """증거금 전액을 쓸 때 살 수 있는 수량 — 고객이 기대하는 상한."""
    return CASH * leverage / PRICE / (1 + 0.0005)


def _maxed_out(leverage: float):
    """여력을 넘는 시장가 매수 — 수량을 줄이는 경로로 반드시 들어간다."""
    acc = _futures(leverage)
    want = _buying_power(leverage) * 1.5
    res = acc.place_order(CODE, "buy", want, snapshot=_snap(), order_type="시장가")
    assert res["ok"], res["reason"]
    assert res["filled_qty"] < want, "줄이는 경로를 타야 이 테스트가 의미가 있다"
    return acc, res


@pytest.mark.parametrize("leverage", [2.0, 3.0, 5.0, 10.0])
def test_레버리지_계좌는_배율만큼_산다(leverage):
    """수정 전에는 전부 1배 수량(여력의 1/L)에서 잘렸다 — 넷 다 실패했다."""
    _, res = _maxed_out(leverage)
    got = res["filled_qty"]
    afford = _buying_power(leverage)

    # 1배 계좌가 살 수 있는 양은 배율과 무관하게 늘 같다. 여기에 갇혀 있었다.
    one_x = _buying_power(1.0)
    assert got > one_x * 1.5, (
        f"{leverage:g}배인데 1배 수량({one_x:.3f}개) 언저리에서 잘렸다 — "
        f"체결 {got:.3f}개. 레버리지가 동작하지 않는다."
    )
    # 자기 여력의 대부분을 실제로 쓸 수 있어야 한다(수수료·호가 반올림만큼만 손해).
    assert got >= afford * 0.99, f"여력 {afford:.3f}개 중 {got:.3f}개만 샀다"
    assert got <= afford, f"여력 {afford:.3f}개를 넘겨 {got:.3f}개를 샀다 — 초과 매수"


@pytest.mark.parametrize("leverage", [2.0, 3.0, 5.0, 10.0])
def test_줄여서_체결한_뒤_예수금이_놀지_않는다(leverage):
    """§178: "예수금 범위에서 N개만" 이라고 말했으면 예수금이 실제로 비어야 한다.

    수정 전 3배 계좌는 7,000 중 **4,664 를 남긴 채** 그 문구를 띄웠다.
    """
    acc, res = _maxed_out(leverage)
    assert acc.cash >= 0, "마이너스 잔고는 어떤 경우에도 안 된다"
    assert acc.cash <= CASH * 0.01, (
        f"{leverage:g}배: 예수금 {CASH:,.0f} 중 {acc.cash:,.2f} 가 남았는데 "
        f"'{res['reason']}' 라고 말한다"
    )


@pytest.mark.parametrize("leverage", [2.0, 3.0, 5.0, 10.0])
def test_배율이_높을수록_더_많이_산다(leverage):
    """배율은 매수여력이다 — 올렸는데 수량이 같으면 고객은 속은 것이다."""
    _, base = _maxed_out(2.0)
    if leverage == 2.0:
        pytest.skip("기준선")
    _, res = _maxed_out(leverage)
    assert res["filled_qty"] > base["filled_qty"] * (leverage / 2.0) * 0.98, (
        f"2배 {base['filled_qty']:.3f}개 → {leverage:g}배 {res['filled_qty']:.3f}개. "
        f"배율만큼 늘지 않았다"
    )


def test_1배_계좌는_한_주도_바뀌지_않는다():
    """★현물·주식 화면은 그대로다★ 1배에서 새 식은 예전 식과 완전히 같다.

    `cash / (1/1 + rate)` == `cash / (1 + rate)`.
    """
    acc = PaperAccount(cash=1_000_000.0)
    acc.commission_rate = 0.00015
    acc.sell_tax_rate = 0.0018
    acc.integer_qty = True
    snap = MarketSnapshot(
        code="005930", last_price=80_000.0,
        bids=(BookLevel(price=80_000.0, qty=100_000),),
        asks=(BookLevel(price=80_000.0, qty=100_000),),
        source="test",
    )
    res = acc.place_order("005930", "buy", 100, snapshot=snap, order_type="시장가")
    # 예수금 100만 / 8만 = 12주 + 수수료. 수정 전후 모두 이 값이다.
    assert res["filled_qty"] == 12
    assert acc.holdings["005930"].qty == 12
    assert acc.cash >= 0


def test_숏_진입도_롱과_같이_줄여_체결한다():
    """★2026-08-27 계약 변경★ 예전에는 숏만 통째로 거절됐다.

    같은 계좌·같은 수량인데 방향만 바꾸면 주문이 사라지는 자리였다. 지금은
    매수와 같은 경로(`_fit_to_cash`)를 지나 낼 수 있는 만큼 체결된다.
    자세한 회귀는 `tests/test_paper_short_affordable.py` 에 있다.
    """
    acc = _futures(3.0)
    res = acc.place_order(CODE, "sell", 10.0, snapshot=_snap(), order_type="시장가")
    assert res["ok"], res.get("reason")
    assert 0 < res["filled_qty"] < 10.0
    assert acc.holdings[CODE].qty < 0
    assert acc.cash >= 0, "줄여 체결해도 현금이 음수가 되면 안 된다"
