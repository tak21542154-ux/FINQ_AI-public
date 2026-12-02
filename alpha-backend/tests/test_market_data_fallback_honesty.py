"""시세 조회 실패 시 '난수로 메우기' 금지 — 회귀 고정 (§178 · 실자금).

두 곳에서 **시세를 못 가져오면 조용히 난수를 대신 썼다.** 둘 다 그 값이
매매 판단이나 고객이 보는 성과로 흘러갔다.

① `app/engine/futures_strategy_engine.FuturesStrategyRunner._fetch_market`
   실거래(어댑터 보유) 중에도 `get_ticker` 예외를 `except Exception: pass` 로
   삼키고 **랜덤 워크 가격**으로 폴백했다. 그 가격이 `_price_history` 에 쌓여
   진입 신호·손절·익절 판정에 쓰였고, 그 판정은
   `adapter.futures_order()` / `adapter.close_position()` 으로 **실제 선물
   주문**을 낸다. 거래소 일시 장애 한 번이면 난수 시세로 실주문이 나갈 수 있었다.
   `ticker["last"]` 가 없을 때 직전 mock 가격을 쓰던 것도 같은 문제.

② `app/ai/autoresearch/data_source.load_series`
   실데이터 조회 실패 시 아무 표시 없이 `generate_synthetic_series`
   (기하 브라운 운동 난수)로 폴백했다. 호출부는 그것이 삼성전자의 실제 과거인지
   합성인지 알 수 없었고, 그 시계열이 **'실전 모의투자'(가동 중인
   `run_paper_scheduler_loop`)의 체결·손익 산출**에 그대로 쓰였다.
"""

import asyncio
from unittest.mock import AsyncMock, MagicMock, patch

import pytest


# ── ① 선물 엔진 ──────────────────────────────────────────────────────────────

def _runner(adapter):
    from app.engine.futures_strategy_engine import (
        FuturesStrategyRunner, FuturesStrategyConfig,
    )

    return FuturesStrategyRunner(FuturesStrategyConfig(), adapter)


class TestFuturesFetchMarket:
    def test_returns_none_when_ticker_raises_in_live_mode(self):
        """★핵심★ 실거래 중 시세 조회 실패 → 난수 폴백 금지, None."""
        adapter = MagicMock()
        adapter.get_ticker = AsyncMock(side_effect=RuntimeError("거래소 오류"))
        assert asyncio.run(_runner(adapter)._fetch_market()) is None

    def test_returns_none_when_last_price_missing(self):
        adapter = MagicMock()
        adapter.get_ticker = AsyncMock(return_value={"fundingRate": 0.0001})
        assert asyncio.run(_runner(adapter)._fetch_market()) is None

    def test_returns_none_when_last_price_not_positive(self):
        adapter = MagicMock()
        adapter.get_ticker = AsyncMock(return_value={"last": 0})
        assert asyncio.run(_runner(adapter)._fetch_market()) is None

    def test_returns_real_price_when_available(self):
        adapter = MagicMock()
        adapter.get_ticker = AsyncMock(
            return_value={"last": 61234.5, "fundingRate": 0.0002}
        )
        price, funding = asyncio.run(_runner(adapter)._fetch_market())
        assert price == 61234.5
        assert funding == pytest.approx(0.02)

    def test_missing_funding_rate_is_zero_not_invented(self):
        adapter = MagicMock()
        adapter.get_ticker = AsyncMock(return_value={"last": 100.0})
        _, funding = asyncio.run(_runner(adapter)._fetch_market())
        assert funding == 0.0

    def test_dry_run_without_adapter_still_simulates(self):
        """어댑터 없는 dry_run 은 실주문 경로가 아니므로 시뮬레이션 유지."""
        out = asyncio.run(_runner(None)._fetch_market())
        assert out is not None
        assert out[0] > 0

    def test_failed_tick_does_not_reach_decision_logic(self):
        """시세 없으면 진입/청산 판단 자체를 하지 않는다."""
        import app.engine.futures_strategy_engine as mod

        adapter = MagicMock()
        adapter.get_ticker = AsyncMock(side_effect=RuntimeError("장애"))
        runner = _runner(adapter)
        runner.status = mod.StrategyStatus.RUNNING
        runner._check_entry_signal = AsyncMock()
        runner._update_position = AsyncMock()

        async def _one_pass():
            # 한 틱만 돌리고 루프를 멈춘다.
            async def _stop(*a, **k):
                runner.status = mod.StrategyStatus.STOPPED

            with patch.object(mod.asyncio, "sleep", _stop):
                await runner._run_loop()

        asyncio.run(_one_pass())

        runner._check_entry_signal.assert_not_called()
        runner._update_position.assert_not_called()
        assert runner._price_history == [], "난수 가격이 히스토리에 쌓이면 안 된다"


# ── ② autoresearch 데이터 소스 ───────────────────────────────────────────────

class TestAutoresearchDataSource:
    def test_real_series_is_stamped(self):
        import pandas as pd

        from app.ai.autoresearch import data_source as ds

        df = pd.DataFrame({"close": [1.0] * 150})
        with patch.object(ds, "_try_load_kospi", return_value=df):
            out = ds.load_series("005930", asset_class="kospi")
        assert out.attrs["data_source"] == "real"

    def test_synthetic_series_is_stamped(self):
        """합성이면 합성이라고 표시해야 한다 — 호출부가 구분할 수 있게."""
        from app.ai.autoresearch import data_source as ds

        with patch.object(ds, "_try_load_kospi", return_value=None):
            out = ds.load_series("005930", n_bars=300, asset_class="kospi")
        assert out.attrs["data_source"] == "synthetic"

    def test_returns_none_when_synthetic_not_allowed(self):
        """★핵심★ 고객 성과 경로는 합성을 거부할 수 있어야 한다."""
        from app.ai.autoresearch import data_source as ds

        with patch.object(ds, "_try_load_kospi", return_value=None):
            out = ds.load_series(
                "005930", n_bars=300, asset_class="kospi", allow_synthetic=False
            )
        assert out is None

    def test_universe_omits_symbols_without_real_data(self):
        import pandas as pd

        from app.ai.autoresearch import data_source as ds

        good = pd.DataFrame({"close": [1.0] * 150})

        def _fake(symbol, n_bars):
            return good if symbol == "005930" else None

        with patch.object(ds, "_try_load_kospi", _fake):
            out = ds.load_universe(
                ["005930", "000660"], n_bars=300,
                asset_class="kospi", allow_synthetic=False,
            )
        assert set(out) == {"005930"}


class TestPaperTradingRefusesSynthetic:
    def test_tick_skipped_when_no_real_data(self):
        """★핵심★ 실전 모의투자는 합성 시세로 '체결'을 만들지 않는다."""
        from app.ai.autoresearch import paper_trading as pt

        with patch.object(pt, "load_universe", return_value={}):
            out = pt.run_one_tick("kospi", universe=["005930", "000660"])

        assert out["ok"] is False
        assert out["skipped"] is True
        assert "실데이터" in out["reason"]
        assert out["trades_done"] == 0
        assert set(out["excluded"]) == {"005930", "000660"}

    def test_skip_result_matches_normal_shape(self):
        """★호출부 호환★ paper_scheduler 가 r['trades_done']·r['equity']·
        r['pnl_pct'] 를 바로 읽는다. 건너뛴 결과에 이 키가 없으면 KeyError 가
        나서 '틱 실패'로 잘못 기록된다(실제로는 정상 스킵)."""
        from app.ai.autoresearch import paper_trading as pt

        with patch.object(pt, "load_universe", return_value={}):
            out = pt.run_one_tick("kospi", universe=["005930"])

        for k in ("trades_done", "equity", "cash", "pnl_abs", "pnl_pct", "ticked_at"):
            assert k in out, f"'{k}' 누락 — 호출부가 KeyError 를 낸다"

    def test_requests_real_data_only(self):
        """load_universe 를 allow_synthetic=False 로 부르는지 고정."""
        from app.ai.autoresearch import paper_trading as pt

        captured = {}

        def _spy(syms, **kw):
            captured.update(kw)
            return {}

        with patch.object(pt, "load_universe", _spy):
            pt.run_one_tick("kospi", universe=["005930"])

        assert captured.get("allow_synthetic") is False
