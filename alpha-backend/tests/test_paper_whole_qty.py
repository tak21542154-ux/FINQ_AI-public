"""모의투자 — ★주식은 1주 단위다★ 소수 수량이 그대로 체결되던 것을 막는다.

★고친 문제(소스·실측으로 확인했다 · 추측 0건)★
    `PaperAccount.integer_qty` 는 여태 **깎을 수량을 고를 때만** 쓰였다
    (`_affordable_qty`·`_max_qty_for_limit`·표기 `format_qty`). 고객이 넣은
    수량 자체는 어디서도 안 잘려서, 국내주식 모의 계좌에 `qty=1.9` 를 넣으면

        시장가 → filled_qty=1.9 · 보유 {'005930': 1.9}
        지정가 → filled_qty=1.9 · 보유 {'005930': 1.9}

    **삼성전자 1.9주**가 체결돼 보유로 남았다. 실전 증권사가 받지 않는 수량이라
    모의로 익힌 수량 감각과 성과가 실전과 어긋난다(모의투자의 존재 이유가 그것이다).
    `api/routes/paper_trading.py` 의 주석은 「서비스가 integer_qty 로 잘라낸다」
    였는데 **사실이 아니었다.**

    데스크톱 입력칸은 `parseInt` 로 막고 있었지만 폰과 API 는 그대로 통과했다 —
    막는 자리를 엔진 한 곳으로 옮겼다(두 앱은 `paperQtyInput` 으로 같은 말을 한다).
"""

import pytest

from app.engine.paper_account import PaperAccount
from app.engine.paper_fill import BookLevel, FillStatus, MarketSnapshot
from app.services.paper_trading_service import market_config


def _acct(market: str, cash: float) -> PaperAccount:
    """자산군 설정을 빠짐없이 옮긴 계좌 — 손으로 적으면 규칙이 늘 때 어긋난다."""
    cfg = market_config(market)
    acc = PaperAccount(cash=cash, seed_cash=cash)
    acc.commission_rate = cfg["commission_rate"]
    acc.sell_tax_rate = cfg["sell_tax_rate"]
    acc.tick_rule = cfg["tick_rule"]
    acc.integer_qty = cfg["integer_qty"]
    acc.min_order_amount = cfg["min_order_amount"]
    acc.currency = cfg.get("currency", "KRW")
    return acc


def _snap(code: str, last: float) -> MarketSnapshot:
    return MarketSnapshot(
        code=code, last_price=last,
        bids=(BookLevel(price=last * 0.999, qty=1_000),),
        asks=(BookLevel(price=last, qty=1_000),),
        source="test",
    )


class TestStockRejectsFractionalQty:
    @pytest.mark.parametrize("order_type,limit", [("시장가", None), ("지정가", 70_000.0)])
    def test_fractional_stock_order_is_rejected_not_filled(self, order_type, limit):
        """★이것이 회귀 그 자체다★ 1.9주가 체결돼 보유로 남으면 안 된다."""
        acc = _acct("kr_stock", 10_000_000.0)
        r = acc.place_order(
            code="005930", side="buy", qty=1.9, snapshot=_snap("005930", 70_000.0),
            order_type=order_type, limit_price=limit, allow_resting=True,
        )
        assert r["ok"] is False
        assert r["status"] == FillStatus.REJECTED.value
        assert r["filled_qty"] == 0
        assert acc.holdings == {}
        # 고객이 넣은 수량은 버리지 않는다 — 무엇이 거절됐는지 화면이 말해야 한다.
        assert r["requested_qty"] == 1.9
        assert "1주" in r["reason"] and "1.9" in r["reason"]

    def test_below_one_share_is_rejected(self):
        """0.5주는 «잘라서 0 주» 로 보내지 않는다 — 조용히 사라지면 안 된다."""
        acc = _acct("kr_stock", 10_000_000.0)
        r = acc.place_order(
            code="005930", side="buy", qty=0.5, snapshot=_snap("005930", 70_000.0),
            order_type="시장가", allow_resting=True,
        )
        assert r["ok"] is False and r["filled_qty"] == 0
        assert acc.holdings == {}

    def test_zero_qty_is_rejected(self):
        acc = _acct("kr_stock", 10_000_000.0)
        r = acc.place_order(
            code="005930", side="buy", qty=0, snapshot=_snap("005930", 70_000.0),
            order_type="시장가", allow_resting=True,
        )
        assert r["ok"] is False and acc.holdings == {}

    def test_whole_qty_still_fills(self):
        acc = _acct("kr_stock", 10_000_000.0)
        r = acc.place_order(
            code="005930", side="buy", qty=2, snapshot=_snap("005930", 70_000.0),
            order_type="시장가", allow_resting=True,
        )
        assert r["ok"] is True and r["filled_qty"] == 2
        assert acc.holdings["005930"].qty == 2

    def test_float_noise_is_treated_as_whole(self):
        """★자동 전략을 멈추게 하지 않는다★ 분할·역산을 거친 수량은
        3.0000000001 로 오는 일이 있다. 그것까지 거절하면 모의 전략이 선다."""
        acc = _acct("kr_stock", 10_000_000.0)
        r = acc.place_order(
            code="005930", side="buy", qty=3.0000000001,
            snapshot=_snap("005930", 70_000.0), order_type="시장가", allow_resting=True,
        )
        assert r["ok"] is True and r["filled_qty"] == 3

    def test_us_stock_is_also_whole_units(self):
        """해외주식도 1주 단위로 통일돼 있다(설정 `integer_qty=True`)."""
        assert market_config("us_stock")["integer_qty"] is True
        acc = _acct("us_stock", 7_000.0)
        r = acc.place_order(
            code="AAPL", side="buy", qty=1.5, snapshot=_snap("AAPL", 200.0),
            order_type="시장가", allow_resting=True,
        )
        assert r["ok"] is False and acc.holdings == {}


class TestFractionalMarketsUnaffected:
    @pytest.mark.parametrize("market,code,last,qty", [
        ("crypto", "KRW-BTC", 89_000_000.0, 0.001),
        ("spot", "BTC/USDT", 65_000.0, 0.01),
        ("futures", "BTC/USDT", 65_000.0, 0.01),
    ])
    def test_fractional_qty_still_allowed(self, market, code, last, qty):
        """코인·글로벌은 0.001 이 정상이다 — 막으면 그 자산군이 통째로 죽는다."""
        assert market_config(market)["integer_qty"] is False
        acc = _acct(market, 10_000_000.0)
        r = acc.place_order(
            code=code, side="buy", qty=qty, snapshot=_snap(code, last),
            order_type="시장가", allow_resting=True,
        )
        assert r["ok"] is True
        assert r["filled_qty"] == pytest.approx(qty)
