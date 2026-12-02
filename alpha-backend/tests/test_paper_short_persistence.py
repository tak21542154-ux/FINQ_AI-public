"""선물 모의투자 **숏 포지션이 저장 후 복원되지 않던 문제**의 회귀 테스트.

★실제로 있었던 사고(실측 2026-08-27)★
    `PaperAccount.from_dict` 이 `if qty > 0` 으로 보유를 복원했다. 숏은
    `h.qty = -total` 로 담기므로(`Holding.is_short` = 수량이 음수) **저장은 되고
    복원은 되지 않았다.**

        7,000 달러 선물 계좌 · ETH/USDT 1개 숏 진입(3,000달러, 3배)
          메모리   보유 {ETH/USDT: qty -1.0, margin 1000} · 예수금 5,998.5
          재조회   보유 {}                                 · 예수금 5,998.5  ← 포지션만 증발

    증거금은 예수금에서 빠진 채 포지션만 사라진다. 고객은 **청산할 자리도 없이
    돈만 없어진다.** 총자산도 틀리고, 강제청산 판정 대상에서도 빠진다.
    "선물의 절반은 숏"(`paper_account` 주석)인데 그 절반이 통째로 동작하지 않았다.

★회귀를 '값'이 아니라 '왕복이 되느냐'로 고정한다★ 복원 조건을 숫자로 박으면
다음에 누가 손대도 테스트만 고치고 넘어가게 된다. 여기서는 **주문 → 저장 →
복원 → 청산**이라는 고객 경로 전체가 성립하는지를 본다.
"""
import pathlib
import sys

import pytest

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.engine.paper_account import Holding, PaperAccount  # noqa: E402
from app.engine.paper_fill import BookLevel, MarketSnapshot  # noqa: E402


def _snap(code: str, price: float, depth: float = 1000.0) -> MarketSnapshot:
    return MarketSnapshot(
        code=code, last_price=price,
        bids=(BookLevel(price=price, qty=depth),),
        asks=(BookLevel(price=price, qty=depth),),
        source="test",
    )


def _futures_acct(cash: float = 7_000.0) -> PaperAccount:
    """선물 계좌 설정을 그대로 적용한다 — 손으로 옮겨 적지 않는다."""
    from app.services.paper_trading_service import market_config
    cfg = market_config("futures")
    acc = PaperAccount(cash=cash, seed_cash=cash)
    acc.currency = cfg.get("currency", "KRW")
    acc.commission_rate = cfg["commission_rate"]
    acc.sell_tax_rate = cfg["sell_tax_rate"]
    acc.tick_rule = cfg["tick_rule"]
    acc.integer_qty = cfg["integer_qty"]
    acc.min_order_amount = cfg["min_order_amount"]
    acc.amount_decimals = int(cfg.get("amount_decimals", 0))
    acc.leverage = float(cfg.get("leverage", 1.0))
    acc.maintenance_margin_rate = float(cfg.get("maintenance_margin_rate", 0.0))
    acc.short_supported = bool(cfg.get("short_supported", False))
    return acc


class TestShortSurvivesRoundTrip:
    def test_short_holding_is_restored(self):
        acc = PaperAccount()
        acc.holdings["ETH/USDT"] = Holding(
            code="ETH/USDT", qty=-2.0, avg_price=3_000.0, leverage=3.0, margin=2_000.0)
        back = PaperAccount.from_dict(acc.to_dict())
        assert "ETH/USDT" in back.holdings, "숏이 복원되지 않으면 청산할 자리가 사라진다"
        h = back.holdings["ETH/USDT"]
        assert h.qty == -2.0
        assert h.is_short is True
        assert h.leverage == 3.0
        assert h.margin == 2_000.0, "증거금이 빠지면 청산 때 돌려줄 돈을 모른다"

    def test_long_holding_still_restored(self):
        """롱은 종전과 똑같아야 한다."""
        acc = PaperAccount()
        acc.holdings["005930"] = Holding(code="005930", qty=10, avg_price=70_000.0)
        back = PaperAccount.from_dict(acc.to_dict())
        assert back.holdings["005930"].qty == 10
        assert back.holdings["005930"].avg_price == 70_000.0

    def test_zero_qty_is_still_dropped(self):
        """청산된 자리는 보유가 아니다 — 0 은 여전히 걸러져야 한다."""
        acc = PaperAccount()
        acc.holdings["005930"] = Holding(code="005930", qty=0, avg_price=70_000.0)
        assert PaperAccount.from_dict(acc.to_dict()).holdings == {}

    def test_fractional_short_survives(self):
        """코인은 소수 수량이다 — 음수 소수도 잘리면 안 된다."""
        acc = PaperAccount()
        acc.holdings["BTC/USDT"] = Holding(
            code="BTC/USDT", qty=-0.001, avg_price=90_000.0, leverage=3.0, margin=30.0)
        back = PaperAccount.from_dict(acc.to_dict())
        assert back.holdings["BTC/USDT"].qty == pytest.approx(-0.001)


class TestCustomerPathAfterReload:
    """고객이 실제로 밟는 경로 — 숏 진입 → (다음 조회) → 평가 → 환매."""

    def test_enter_reload_value_and_close(self):
        acc = _futures_acct()
        acc.place_order("ETH/USDT", "sell", 1.0, _snap("ETH/USDT", 3_000.0),
                        order_type="시장가")
        assert acc.holdings["ETH/USDT"].is_short, "숏 진입 자체가 안 되면 앞이 틀렸다"
        cash_after_entry = acc.cash
        assert cash_after_entry < 7_000.0, "숏도 증거금이 든다"

        # 다음 조회 — 화면 새로고침 한 번이면 여기를 지난다.
        back = PaperAccount.from_dict(acc.to_dict())
        back.short_supported = acc.short_supported
        back.leverage = acc.leverage
        back.maintenance_margin_rate = acc.maintenance_margin_rate
        back.commission_rate = acc.commission_rate
        back.sell_tax_rate = acc.sell_tax_rate
        back.tick_rule = acc.tick_rule
        back.integer_qty = acc.integer_qty
        back.min_order_amount = acc.min_order_amount

        assert "ETH/USDT" in back.holdings, (
            "재조회에서 사라지면 증거금만 빠진 채 포지션이 없어진다")
        assert back.cash == pytest.approx(cash_after_entry)

        # 하락하면 숏은 이익이다 — 평가가 실제로 그렇게 나와야 한다.
        v = back.valuation({"ETH/USDT": 2_800.0})
        assert v["unrealized_pnl"] > 0
        assert v["total_asset"] > cash_after_entry

        # 그리고 되사서 갚을 수 있어야 한다.
        back.place_order("ETH/USDT", "buy", 1.0, _snap("ETH/USDT", 2_800.0),
                         order_type="시장가")
        assert "ETH/USDT" not in back.holdings, "환매하면 자리가 비어야 한다"
        assert back.realized_pnl > 0, "이익 난 숏을 갚았는데 실현손익이 없다"

    def test_liquidation_price_available_after_reload(self):
        """★강제청산 판정 대상에서 빠지면 안 된다★ 복원된 숏도 청산가가 나와야 한다."""
        acc = _futures_acct()
        acc.place_order("ETH/USDT", "sell", 1.0, _snap("ETH/USDT", 3_000.0),
                        order_type="시장가")
        back = PaperAccount.from_dict(acc.to_dict())
        h = back.holdings["ETH/USDT"]
        lp = h.liquidation_price(acc.maintenance_margin_rate)
        assert lp is not None
        assert lp > h.avg_price, "숏은 오를수록 죽는다 — 청산가가 진입가 위에 있어야 한다"
