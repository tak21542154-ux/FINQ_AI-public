"""모의투자 시세 조달 — 실데이터만, 없으면 None (§178).

`get_snapshot()` 이 ``None`` 을 돌려주면 체결 엔진은 체결을 만들지 않는다.
그러므로 이 모듈이 조용히 기본값을 만들어내는 순간 고객은 가짜 체결을 본다.
구 MockBroker 가 정확히 그랬다 — 하드코딩 기준가 + random.uniform.
"""

import time
from unittest.mock import patch

import pytest

from app.services import paper_market as pm


class _LP:
    """live_price_cache.LivePrice 스텁."""

    def __init__(self, price, age=0.0, source="kis_ws"):
        self.price = price
        self.updated_at = time.time() - age
        self.source = source


class TestPrioritisesLiveCache:
    def test_uses_live_price_when_fresh(self):
        from app.services import live_price_cache as lpc

        with patch.object(lpc, "get_price", return_value=_LP(71_200)):
            snap = pm.get_snapshot("005930")
        assert snap is not None
        assert snap.last_price == 71_200
        assert snap.delayed is False
        assert snap.source == "kis_ws"

    def test_falls_back_to_daily_close_when_cache_stale(self):
        from app.services import live_price_cache as lpc

        with patch.object(lpc, "get_price", return_value=_LP(71_200, age=999)), \
             patch("app.services.price_history.real_quote_sync",
                   return_value={"price": 70_000, "change_pct": -1.2, "volume": 1000}):
            snap = pm.get_snapshot("005930")
        assert snap.last_price == 70_000
        assert snap.delayed is True, "일봉 종가는 실시간이 아니라고 표시해야 한다"
        assert snap.source == "fdr_daily"

    def test_falls_back_when_cache_empty(self):
        from app.services import live_price_cache as lpc

        with patch.object(lpc, "get_price", return_value=None), \
             patch("app.services.price_history.real_quote_sync",
                   return_value={"price": 70_000, "change_pct": 0.0, "volume": 0}):
            assert pm.get_snapshot("005930").last_price == 70_000


class TestNoDataMeansNone:
    def test_returns_none_when_every_source_fails(self):
        """★핵심★ 값을 지어내지 않는다."""
        from app.services import live_price_cache as lpc

        with patch.object(lpc, "get_price", return_value=None), \
             patch("app.services.price_history.real_quote_sync", return_value=None):
            assert pm.get_snapshot("999999") is None

    def test_zero_price_is_not_accepted(self):
        from app.services import live_price_cache as lpc

        with patch.object(lpc, "get_price", return_value=_LP(0)), \
             patch("app.services.price_history.real_quote_sync", return_value=None):
            assert pm.get_snapshot("005930") is None

    def test_none_snapshot_blocks_fill(self):
        """조달 실패 → 체결 엔진이 NO_MARKET_DATA 로 거절하는 데까지 이어진다."""
        from app.engine.paper_fill import FillStatus, simulate_fill
        from app.services import live_price_cache as lpc

        with patch.object(lpc, "get_price", return_value=None), \
             patch("app.services.price_history.real_quote_sync", return_value=None):
            snap = pm.get_snapshot("999999")
        assert simulate_fill("buy", 1, snap, order_type="시장가").status is FillStatus.NO_MARKET_DATA


class TestOrderBookAttachment:
    def _fresh(self):
        from app.services import live_price_cache as lpc

        return patch.object(lpc, "get_price", return_value=_LP(10_000))

    def test_real_orderbook_is_attached_and_sorted(self):
        ob = {
            "bids": [{"price": 9_900, "qty": 10}, {"price": 9_950, "qty": 5}],
            "asks": [{"price": 10_100, "qty": 7}, {"price": 10_050, "qty": 3}],
        }
        with self._fresh():
            snap = pm.get_snapshot("005930", orderbook=ob)
        assert [lv.price for lv in snap.bids] == [9_950, 9_900], "매수호가는 높은 가격부터"
        assert [lv.price for lv in snap.asks] == [10_050, 10_100], "매도호가는 낮은 가격부터"

    def test_missing_orderbook_leaves_depth_empty(self):
        with self._fresh():
            snap = pm.get_snapshot("005930")
        assert snap.has_depth is False, "호가를 지어내면 안 된다"

    def test_malformed_orderbook_is_ignored_not_guessed(self):
        with self._fresh():
            snap = pm.get_snapshot("005930", orderbook={"bids": [{"price": "x"}], "asks": []})
        assert snap.has_depth is False

    def test_zero_quantity_levels_dropped(self):
        with self._fresh():
            snap = pm.get_snapshot("005930", orderbook={"asks": [{"price": 10_050, "qty": 0}]})
        assert snap.has_depth is False


class TestSourceDescription:
    def test_none_is_named_plainly(self):
        assert pm.describe_source(None) == "실시간 시세 없음"

    def test_delayed_is_disclosed(self):
        from app.engine.paper_fill import MarketSnapshot

        s = MarketSnapshot(code="A", last_price=1, source="fdr_daily", delayed=True)
        assert "지연" in pm.describe_source(s)

    def test_no_depth_is_disclosed(self):
        from app.engine.paper_fill import MarketSnapshot

        s = MarketSnapshot(code="A", last_price=1, source="kis_ws")
        assert "호가 미연동" in pm.describe_source(s)

    def test_with_depth_says_orderbook(self):
        from app.engine.paper_fill import BookLevel, MarketSnapshot

        s = MarketSnapshot(code="A", last_price=1, asks=(BookLevel(1, 1),), source="kis_ws")
        assert "호가" in pm.describe_source(s) and "미연동" not in pm.describe_source(s)
