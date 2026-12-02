# -*- coding: utf-8 -*-
"""청산까지 남은 여유(`liquidation_gap_pct`)를 **롱·숏 같은 뜻으로** 고정한다.

★수정 전에 실제로 있었던 것(실측 2026-08-27, 7,000달러 3배 선물)★

  ETH/USDT 숏 6개 @3,000 → 청산가 3,988(진입가 **위**). 여기서 평가하면

    시세 3,000 (여유 32.9%) → gap -32.93   ← 갓 진입, 가장 안전한 자리
    시세 3,900 (여유  2.3%) → gap  -2.26
    시세 3,970 (여유  0.5%) → gap  -0.45   ← 죽기 직전

  `liq_gap` 이 롱 식 `(현재가 − 청산가)` 하나뿐이라, 숏은 **멀쩡할수록 크게
  음수**가 됐다. 데스크톱은 `gap < 10` 을 붉은 위험 강조로 쓰므로 위 셋이
  **전부 같은 빨강**이 된다 — 숏에서는 경고색이 아무것도 구분하지 못했다.
  롱은 같은 자리에서 주황(보통)이었다. 즉 선물의 절반인 숏 고객만 계기판이
  고장난 채 연습했다.

★고정하는 것은 '값'이 아니라 '고객이 위험을 구분할 수 있느냐'다★
숫자를 박아두면 다음에 누가 롱 식으로 되돌려도 테스트만 고치고 넘어간다.
그래서 여기서는 **여유가 줄면 값도 줄고, 안전한 자리와 위험한 자리가 경고
임계를 사이에 두고 갈라지는가**를 본다.
"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.engine.paper_account import PaperAccount  # noqa: E402
from app.engine.paper_fill import BookLevel, MarketSnapshot  # noqa: E402

CODE = "ETH/USDT"

#: 데스크톱이 붉은 위험 강조에 쓰는 임계(`src/lib/liquidationRisk.ts`).
DANGER_PCT = 10


def _snap(price: float, depth: float = 1000.0) -> MarketSnapshot:
    return MarketSnapshot(
        code=CODE, last_price=price,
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


def _gap(acc: PaperAccount, price: float):
    row = acc.valuation({CODE: price})["holdings"][0]
    return row["liquidation_gap_pct"], row


def _short() -> tuple:
    a = _futures()
    a.place_order(CODE, "sell", 6.0, snapshot=_snap(3000.0), order_type="시장가")
    h = a.holdings[CODE]
    assert h.is_short, "숏이 잡혀야 시작할 수 있다"
    return a, h.liquidation_price(a.maintenance_margin_rate)


def _long() -> tuple:
    a = _futures()
    a.place_order(CODE, "buy", 1.0, snapshot=_snap(3000.0), order_type="시장가")
    h = a.holdings[CODE]
    assert not h.is_short
    return a, h.liquidation_price(a.maintenance_margin_rate)


class TestShortSeesItsOwnRoom:
    """숏 고객이 '아직 얼마나 버틸 수 있는가' 를 읽을 수 있어야 한다."""

    def test_갓_진입한_숏은_여유가_양수다(self):
        """수정 전 -32.93 — 가장 안전한 자리가 가장 큰 음수였다."""
        a, liq = _short()
        gap, row = _gap(a, 3000.0)
        assert row["liquidation_price"] == round(liq, 2)
        assert gap > 0, f"진입가에서 청산가({liq:,.2f})까지 아직 멀다: {gap}"

    def test_숏은_가격이_오를수록_여유가_준다(self):
        """숏은 **올라야** 죽는다 — 오를수록 값이 작아져야 계기판이 맞다."""
        a, _ = _short()
        gaps = [_gap(a, p)[0] for p in (3000.0, 3600.0, 3900.0, 3970.0)]
        assert gaps == sorted(gaps, reverse=True), gaps
        assert all(g > 0 for g in gaps), gaps

    def test_안전한_숏과_위험한_숏이_경고_임계로_갈린다(self):
        """수정 전에는 둘 다 `gap < 10` 이라 **같은 빨강**이었다."""
        a, _ = _short()
        safe, _ = _gap(a, 3000.0)
        risky, _ = _gap(a, 3970.0)
        assert safe >= DANGER_PCT, f"갓 진입한 숏이 위험으로 강조된다: {safe}"
        assert risky < DANGER_PCT, f"죽기 직전 숏이 강조되지 않는다: {risky}"

    def test_청산가를_지나친_숏은_음수로_알린다(self):
        """잔고 조회는 청산 판정과 별개라 이 순간이 실제로 화면에 뜬다.

        수정 전에는 이때만 **양수**(+2.73)가 돼, 가장 위험한 자리가 가장
        안전해 보였다.
        """
        a, liq = _short()
        gap, _ = _gap(a, liq + 100.0)
        assert gap < 0, gap


class TestLongIsUnchanged:
    """롱 쪽 동작은 한 줄도 바뀌면 안 된다 — 기존 화면의 기준값이다."""

    def test_갓_진입한_롱은_여전히_양수고_강조되지_않는다(self):
        a, _ = _long()
        gap, _ = _gap(a, 3000.0)
        assert gap > 0 and gap >= DANGER_PCT, gap

    def test_롱은_가격이_내릴수록_여유가_준다(self):
        a, _ = _long()
        gaps = [_gap(a, p)[0] for p in (3000.0, 2400.0, 2100.0, 2030.0)]
        assert gaps == sorted(gaps, reverse=True), gaps
        assert gaps[-1] < DANGER_PCT, gaps

    def test_청산가를_지나친_롱은_음수다(self):
        a, liq = _long()
        gap, _ = _gap(a, liq - 100.0)
        assert gap < 0, gap


class TestNoRoomWhereThereIsNoLiquidation:
    """청산 개념이 없는 자리에서 숫자를 지어내지 않는다(§178)."""

    def test_현재가를_못_가져오면_여유도_None_이다(self):
        a, _ = _short()
        row = a.valuation({})["holdings"][0]
        assert row["valuation_available"] is False
        assert row["liquidation_gap_pct"] is None
        assert row["liquidation_price"] is None
