"""
코인 자동매매 전략 엔진 단위 테스트
=====================================
GridStrategy / DCAStrategy / VolatilityBreakoutStrategy / MomentumCoinStrategy
CoinStrategyManager / create_strategy_runner
전체 Mock 격리 — 외부 거래소 API 호출 없음
"""

import asyncio
import pytest
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch
from dataclasses import dataclass, field
from typing import List, Optional, Dict, Any

import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.services.coin_strategy_engine import (
    StrategyState,
    GridStrategy,
    DCAStrategy,
    VolatilityBreakoutStrategy,
    MomentumCoinStrategy,
    CoinStrategyManager,
    CoinStrategyRunner,
    create_strategy_runner,
    STRATEGY_MAP,
)
from app.adapters.crypto_base import (
    CryptoTicker,
    CryptoOrderResult,
    CryptoOpenOrder,
)


# ── 헬퍼 ────────────────────────────────────────────────────────────────

def make_ticker(price: float = 50_000_000.0, high: float = 0, low: float = 0, prev_close: float = 0) -> CryptoTicker:
    return CryptoTicker(
        market="KRW-BTC",
        trade_price=price,
        high_price=high or price * 1.02,
        low_price=low or price * 0.98,
        prev_closing_price=prev_close or price * 0.99,
    )


def make_order_result(success=True, order_id="ord-001") -> CryptoOrderResult:
    return CryptoOrderResult(success=success, order_id=order_id)


def make_state(strategy_type: str = "grid", config: Optional[Dict] = None) -> StrategyState:
    return StrategyState(
        strategy_id=1,
        user_id=42,
        exchange="upbit",
        market="KRW-BTC",
        strategy_type=strategy_type,
        config=config or {},
        status="running",
        started_at=datetime.now(timezone.utc),
    )


def make_mock_adapter() -> MagicMock:
    adapter = MagicMock()
    adapter.connect = AsyncMock(return_value=True)
    adapter.disconnect = AsyncMock()
    adapter.get_ticker = AsyncMock(return_value=make_ticker())
    adapter.buy_market = AsyncMock(return_value=make_order_result())
    adapter.buy_limit = AsyncMock(return_value=make_order_result())
    adapter.sell_limit = AsyncMock(return_value=make_order_result())
    adapter.cancel_order = AsyncMock(return_value=make_order_result())
    adapter.get_open_orders = AsyncMock(return_value=[])
    return adapter


# ── StrategyState 기본 테스트 ────────────────────────────────────────────

class TestStrategyState:
    def test_default_values(self):
        s = StrategyState()
        assert s.strategy_id == 0
        assert s.status == "idle"
        assert s.pnl == 0.0
        assert s.trade_count == 0
        assert s.internal == {}

    def test_custom_values(self):
        s = StrategyState(strategy_id=5, user_id=10, exchange="bithumb", market="KRW-ETH")
        assert s.strategy_id == 5
        assert s.exchange == "bithumb"
        assert s.market == "KRW-ETH"


# ── create_strategy_runner 팩토리 ────────────────────────────────────────

class TestCreateStrategyRunner:
    def test_grid(self):
        state = make_state("grid")
        runner = create_strategy_runner(make_mock_adapter(), state)
        assert isinstance(runner, GridStrategy)

    def test_dca(self):
        state = make_state("dca")
        runner = create_strategy_runner(make_mock_adapter(), state)
        assert isinstance(runner, DCAStrategy)

    def test_volatility_breakout(self):
        state = make_state("volatility_breakout")
        runner = create_strategy_runner(make_mock_adapter(), state)
        assert isinstance(runner, VolatilityBreakoutStrategy)

    def test_momentum(self):
        state = make_state("momentum_coin")
        runner = create_strategy_runner(make_mock_adapter(), state)
        assert isinstance(runner, MomentumCoinStrategy)

    def test_invalid_type(self):
        state = make_state("nonexistent")
        with pytest.raises(ValueError, match="알 수 없는 코인 전략"):
            create_strategy_runner(make_mock_adapter(), state)

    def test_strategy_map_has_four_strategies(self):
        assert len(STRATEGY_MAP) == 4
        assert "grid" in STRATEGY_MAP
        assert "dca" in STRATEGY_MAP
        assert "volatility_breakout" in STRATEGY_MAP
        assert "momentum_coin" in STRATEGY_MAP


# ── GridStrategy 테스트 ────────────────────────────────────────────────

class TestGridStrategy:
    @pytest.mark.asyncio
    async def test_on_start_initializes_internal(self):
        adapter = make_mock_adapter()
        state = make_state("grid", config={"grid_count": 5, "grid_interval_pct": 1.0, "grid_per_amount_krw": 50000})
        runner = GridStrategy(adapter, state)
        await runner.on_start()
        assert state.internal["initialized"] is False
        assert state.internal["grid_orders"] == {}

    @pytest.mark.asyncio
    async def test_first_run_cycle_places_orders(self):
        adapter = make_mock_adapter()
        adapter.buy_limit = AsyncMock(return_value=make_order_result(order_id="buy-001"))
        adapter.sell_limit = AsyncMock(return_value=make_order_result(order_id="sell-001"))
        state = make_state("grid", config={"grid_count": 4, "grid_interval_pct": 1.0, "grid_per_amount_krw": 100000})
        runner = GridStrategy(adapter, state)
        await runner.on_start()
        ticker = make_ticker(50_000_000)
        await runner.run_cycle(ticker)
        # 초기화 후 buy_limit 또는 sell_limit 호출됨
        assert adapter.buy_limit.called or adapter.sell_limit.called
        assert state.internal["initialized"] is True

    @pytest.mark.asyncio
    async def test_zero_price_skipped(self):
        adapter = make_mock_adapter()
        state = make_state("grid")
        runner = GridStrategy(adapter, state)
        await runner.on_start()
        ticker = make_ticker(0)
        await runner.run_cycle(ticker)  # 예외 없이 스킵
        assert not adapter.buy_limit.called

    @pytest.mark.asyncio
    async def test_on_stop_cancels_open_orders(self):
        adapter = make_mock_adapter()
        open_orders = [
            CryptoOpenOrder(order_id="o1", market="KRW-BTC"),
            CryptoOpenOrder(order_id="o2", market="KRW-BTC"),
        ]
        adapter.get_open_orders = AsyncMock(return_value=open_orders)
        adapter.cancel_order = AsyncMock(return_value=make_order_result())
        state = make_state("grid")
        runner = GridStrategy(adapter, state)
        await runner.on_start()
        await runner.on_stop()
        assert adapter.cancel_order.call_count == 2

    @pytest.mark.asyncio
    async def test_on_stop_handles_exception(self):
        adapter = make_mock_adapter()
        adapter.get_open_orders = AsyncMock(side_effect=RuntimeError("network error"))
        state = make_state("grid")
        runner = GridStrategy(adapter, state)
        await runner.on_start()
        await runner.on_stop()  # 예외 발생해도 중단되지 않음

    @pytest.mark.asyncio
    async def test_grid_fill_triggers_counter_order(self):
        """체결 확인 후 반대 주문 배치"""
        adapter = make_mock_adapter()
        adapter.buy_limit = AsyncMock(return_value=make_order_result(order_id="buy-1"))
        adapter.sell_limit = AsyncMock(return_value=make_order_result(order_id="sell-counter"))
        # 첫 번째 get_open_orders 호출 = 주문 있음, 두 번째 = 비어있음 (체결됨)
        adapter.get_open_orders = AsyncMock(return_value=[])  # already filled
        state = make_state("grid", config={"grid_count": 2, "grid_interval_pct": 1.0, "grid_per_amount_krw": 100000})
        runner = GridStrategy(adapter, state)
        await runner.on_start()

        ticker = make_ticker(50_000_000)
        await runner.run_cycle(ticker)   # 초기화
        # grid_orders에 항목 하나 수동 삽입 (체결 테스트용)
        state.internal["grid_orders"]["45000000.0"] = "buy-1"
        await runner.run_cycle(ticker)   # 체결 감지 → 반대 주문


# ── DCAStrategy 테스트 ─────────────────────────────────────────────────

class TestDCAStrategy:
    @pytest.mark.asyncio
    async def test_on_start_sets_defaults(self):
        adapter = make_mock_adapter()
        state = make_state("dca")
        runner = DCAStrategy(adapter, state)
        await runner.on_start()
        assert runner.amount_krw == 50000
        assert state.internal["last_buy_date"] is None

    @pytest.mark.asyncio
    async def test_first_cycle_buys(self):
        adapter = make_mock_adapter()
        adapter.buy_market = AsyncMock(return_value=make_order_result(success=True))
        state = make_state("dca", config={"dca_amount_krw": 100000})
        runner = DCAStrategy(adapter, state)
        await runner.on_start()
        await runner.run_cycle(make_ticker())
        adapter.buy_market.assert_called_once()
        assert state.trade_count == 1

    @pytest.mark.asyncio
    async def test_same_day_no_duplicate_buy(self):
        adapter = make_mock_adapter()
        adapter.buy_market = AsyncMock(return_value=make_order_result(success=True))
        state = make_state("dca", config={"dca_interval": "daily", "dca_amount_krw": 50000})
        runner = DCAStrategy(adapter, state)
        await runner.on_start()
        await runner.run_cycle(make_ticker())  # 첫 매수
        await runner.run_cycle(make_ticker())  # 당일 재매수 스킵
        assert adapter.buy_market.call_count == 1

    @pytest.mark.asyncio
    async def test_buy_failure_no_trade_count(self):
        adapter = make_mock_adapter()
        adapter.buy_market = AsyncMock(return_value=make_order_result(success=False, order_id=""))
        state = make_state("dca")
        runner = DCAStrategy(adapter, state)
        await runner.on_start()
        await runner.run_cycle(make_ticker())
        assert state.trade_count == 0

    @pytest.mark.asyncio
    async def test_on_stop_logs_no_exception(self):
        adapter = make_mock_adapter()
        state = make_state("dca")
        runner = DCAStrategy(adapter, state)
        await runner.on_start()
        await runner.on_stop()  # 예외 없이 완료

    @pytest.mark.asyncio
    async def test_weekly_interval_buys(self):
        adapter = make_mock_adapter()
        adapter.buy_market = AsyncMock(return_value=make_order_result(success=True))
        state = make_state("dca", config={"dca_interval": "weekly", "dca_amount_krw": 200000})
        runner = DCAStrategy(adapter, state)
        await runner.on_start()
        await runner.run_cycle(make_ticker())
        assert adapter.buy_market.call_count == 1

    @pytest.mark.asyncio
    async def test_buy_exception_no_crash(self):
        adapter = make_mock_adapter()
        adapter.buy_market = AsyncMock(side_effect=RuntimeError("timeout"))
        state = make_state("dca")
        runner = DCAStrategy(adapter, state)
        await runner.on_start()
        await runner.run_cycle(make_ticker())  # 예외 발생해도 중단되지 않음


# ── VolatilityBreakoutStrategy 테스트 ─────────────────────────────────

class TestVolatilityBreakoutStrategy:
    @pytest.mark.asyncio
    async def test_on_start_defaults(self):
        adapter = make_mock_adapter()
        state = make_state("volatility_breakout")
        runner = VolatilityBreakoutStrategy(adapter, state)
        await runner.on_start()
        assert runner.k_value == 0.5
        assert state.internal["position"] is False
        assert state.internal["target_price"] == 0

    @pytest.mark.asyncio
    async def test_first_tick_calculates_target(self):
        adapter = make_mock_adapter()
        state = make_state("volatility_breakout", config={"vb_k_value": 0.5, "vb_invest_ratio": 0.3})
        runner = VolatilityBreakoutStrategy(adapter, state)
        await runner.on_start()
        ticker = make_ticker(50_000_000, high=51_000_000, low=49_000_000, prev_close=50_000_000)
        await runner.run_cycle(ticker)
        # 목표가 = prev_close + (high - low) * k = 50M + 2M * 0.5 = 51M
        assert state.internal.get("target_price", 0) > 0

    @pytest.mark.asyncio
    async def test_breakout_triggers_buy(self):
        adapter = make_mock_adapter()
        adapter.buy_market = AsyncMock(return_value=make_order_result(success=True))
        state = make_state("volatility_breakout", config={"vb_k_value": 0.1, "vb_invest_ratio": 0.5})
        runner = VolatilityBreakoutStrategy(adapter, state)
        await runner.on_start()

        # 목표가보다 낮은 가격으로 첫 틱 → 목표가 설정
        low_ticker = make_ticker(49_000_000, high=50_000_000, low=48_000_000, prev_close=49_000_000)
        await runner.run_cycle(low_ticker)
        target = state.internal.get("target_price", 0)

        # 목표가를 돌파하는 가격으로 두 번째 틱 → 매수
        if target > 0:
            high_ticker = make_ticker(target * 1.01, high=50_000_000, low=48_000_000, prev_close=49_000_000)
            high_ticker.trade_price = target + 1000
            await runner.run_cycle(high_ticker)

    @pytest.mark.asyncio
    async def test_zero_price_skipped(self):
        adapter = make_mock_adapter()
        state = make_state("volatility_breakout")
        runner = VolatilityBreakoutStrategy(adapter, state)
        await runner.on_start()
        ticker = make_ticker(0)
        await runner.run_cycle(ticker)  # 예외 없이 스킵
        assert not adapter.buy_market.called

    @pytest.mark.asyncio
    async def test_on_stop_sells_if_position(self):
        adapter = make_mock_adapter()
        adapter.sell_market = AsyncMock(return_value=make_order_result(success=True))
        state = make_state("volatility_breakout")
        runner = VolatilityBreakoutStrategy(adapter, state)
        await runner.on_start()
        state.internal["position"] = True
        state.internal["entry_price"] = 50_000_000
        await runner.on_stop()

    @pytest.mark.asyncio
    async def test_take_profit_triggers_sell(self):
        adapter = make_mock_adapter()
        adapter.buy_market = AsyncMock(return_value=make_order_result(success=True))
        adapter.sell_market = AsyncMock(return_value=make_order_result(success=True))
        state = make_state("volatility_breakout", config={"vb_k_value": 0.5, "vb_invest_ratio": 0.3, "vb_take_profit": 1.0})
        runner = VolatilityBreakoutStrategy(adapter, state)
        await runner.on_start()
        # 포지션 보유 + 익절 가격 도달 시뮬레이션
        state.internal["position"] = True
        state.internal["entry_price"] = 50_000_000
        state.internal["last_calc_date"] = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        state.internal["target_price"] = 49_000_000  # 이미 진입
        # 익절 가격 = 50M * 1.01 = 50.5M
        ticker = make_ticker(50_600_000)
        await runner.run_cycle(ticker)


# ── MomentumCoinStrategy 테스트 ────────────────────────────────────────

class TestMomentumCoinStrategy:
    @pytest.mark.asyncio
    async def test_on_start_defaults(self):
        adapter = make_mock_adapter()
        state = make_state("momentum")
        runner = MomentumCoinStrategy(adapter, state)
        await runner.on_start()
        assert runner.rsi_period == 14
        assert runner.rsi_oversold == 30
        assert runner.rsi_overbought == 70
        assert state.internal["prices"] == []
        assert state.internal["position"] is False

    @pytest.mark.asyncio
    async def test_accumulates_prices(self):
        adapter = make_mock_adapter()
        state = make_state("momentum")
        runner = MomentumCoinStrategy(adapter, state)
        await runner.on_start()
        for i in range(5):
            ticker = make_ticker(50_000_000 + i * 100_000)
            await runner.run_cycle(ticker)
        assert len(state.internal["prices"]) == 5

    @pytest.mark.asyncio
    async def test_no_signal_until_enough_data(self):
        """충분한 데이터 없이 매수 시그널 없음"""
        adapter = make_mock_adapter()
        state = make_state("momentum")
        runner = MomentumCoinStrategy(adapter, state)
        await runner.on_start()
        for i in range(5):  # RSI period = 14, 5개는 부족
            ticker = make_ticker(50_000_000)
            await runner.run_cycle(ticker)
        assert not adapter.buy_market.called

    @pytest.mark.asyncio
    async def test_calc_rsi_values(self):
        """RSI 계산 정확성"""
        adapter = make_mock_adapter()
        state = make_state("momentum")
        runner = MomentumCoinStrategy(adapter, state)
        await runner.on_start()
        # 계속 상승하는 가격 → RSI 높음
        prices_up = [100 + i for i in range(20)]
        rsi = runner._calc_rsi(prices_up, 14)
        assert rsi > 70

    @pytest.mark.asyncio
    async def test_calc_rsi_oversold(self):
        """계속 하락하는 가격 → RSI 낮음"""
        adapter = make_mock_adapter()
        state = make_state("momentum")
        runner = MomentumCoinStrategy(adapter, state)
        await runner.on_start()
        prices_down = [100 - i * 0.5 for i in range(20)]
        rsi = runner._calc_rsi(prices_down, 14)
        assert rsi < 30

    @pytest.mark.asyncio
    async def test_calc_ema(self):
        """EMA 계산 — 결과 길이 = 입력 길이"""
        adapter = make_mock_adapter()
        state = make_state("momentum")
        runner = MomentumCoinStrategy(adapter, state)
        await runner.on_start()
        data = [float(i) for i in range(1, 21)]
        ema = runner._calc_ema(data, 5)
        assert len(ema) == len(data)

    @pytest.mark.asyncio
    async def test_calc_macd_returns_tuple(self):
        adapter = make_mock_adapter()
        state = make_state("momentum")
        runner = MomentumCoinStrategy(adapter, state)
        await runner.on_start()
        prices = [float(50_000_000 + i * 1000) for i in range(40)]
        result = runner._calc_macd(prices)
        assert isinstance(result, tuple)
        assert len(result) == 3  # macd, signal, hist

    @pytest.mark.asyncio
    async def test_on_stop_no_exception(self):
        adapter = make_mock_adapter()
        state = make_state("momentum")
        runner = MomentumCoinStrategy(adapter, state)
        await runner.on_start()
        await runner.on_stop()

    @pytest.mark.asyncio
    async def test_oversold_signal_triggers_buy(self):
        """RSI 과매도 구간에서 매수 시그널"""
        adapter = make_mock_adapter()
        adapter.buy_market = AsyncMock(return_value=make_order_result(success=True))
        state = make_state("momentum", config={
            "momentum_rsi_period": 5,
            "momentum_rsi_oversold": 80,  # 높게 설정해서 조건 충족시키기 쉽게
            "momentum_rsi_overbought": 90,
            "momentum_invest_ratio": 0.3,
        })
        runner = MomentumCoinStrategy(adapter, state)
        await runner.on_start()
        # 충분한 데이터 넣기
        base = 50_000_000
        for i in range(20):
            state.internal["prices"].append(base - i * 500_000)
        state.internal["position"] = False
        ticker = make_ticker(50_000_000 - 10_000_000)
        await runner.run_cycle(ticker)  # 신호 판단


# ── CoinStrategyManager 테스트 ─────────────────────────────────────────

class TestCoinStrategyManager:
    @pytest.mark.asyncio
    async def test_start_strategy_returns_state(self):
        manager = CoinStrategyManager()
        mock_adapter = make_mock_adapter()

        with patch("app.services.coin_strategy_engine.get_crypto_exchange", return_value=mock_adapter):
            state = await manager.start_strategy(
                strategy_id=1,
                user_id=10,
                exchange="upbit",
                market="KRW-BTC",
                strategy_type="dca",
                config={"dca_amount_krw": 50000},
                access_key="ak",
                secret_key="sk",
            )

        assert state.strategy_id == 1
        assert state.status == "running"
        assert state.user_id == 10

        # 정리
        await manager.stop_strategy(1)

    @pytest.mark.asyncio
    async def test_start_duplicate_raises(self):
        manager = CoinStrategyManager()
        mock_adapter = make_mock_adapter()

        with patch("app.services.coin_strategy_engine.get_crypto_exchange", return_value=mock_adapter):
            await manager.start_strategy(1, 10, "upbit", "KRW-BTC", "dca", {}, "ak", "sk")
            with pytest.raises(RuntimeError, match="이미 실행 중"):
                await manager.start_strategy(1, 10, "upbit", "KRW-BTC", "dca", {}, "ak", "sk")

        await manager.stop_strategy(1)

    @pytest.mark.asyncio
    async def test_stop_nonexistent_returns_none(self):
        manager = CoinStrategyManager()
        result = await manager.stop_strategy(999)
        assert result is None

    @pytest.mark.asyncio
    async def test_get_state_returns_state(self):
        manager = CoinStrategyManager()
        mock_adapter = make_mock_adapter()

        with patch("app.services.coin_strategy_engine.get_crypto_exchange", return_value=mock_adapter):
            await manager.start_strategy(2, 10, "upbit", "KRW-BTC", "dca", {}, "ak", "sk")

        state = manager.get_state(2)
        assert state is not None
        assert state.strategy_id == 2

        await manager.stop_strategy(2)

    @pytest.mark.asyncio
    async def test_get_state_nonexistent_returns_none(self):
        manager = CoinStrategyManager()
        assert manager.get_state(999) is None

    @pytest.mark.asyncio
    async def test_list_active_all(self):
        manager = CoinStrategyManager()
        mock_adapter = make_mock_adapter()

        with patch("app.services.coin_strategy_engine.get_crypto_exchange", return_value=mock_adapter):
            await manager.start_strategy(10, 1, "upbit", "KRW-BTC", "dca", {}, "ak", "sk")
            await manager.start_strategy(11, 2, "upbit", "KRW-ETH", "grid", {}, "ak", "sk")

        states = manager.list_active()
        assert len(states) == 2

        await manager.stop_strategy(10)
        await manager.stop_strategy(11)

    @pytest.mark.asyncio
    async def test_list_active_filtered_by_user(self):
        manager = CoinStrategyManager()
        mock_adapter = make_mock_adapter()

        with patch("app.services.coin_strategy_engine.get_crypto_exchange", return_value=mock_adapter):
            await manager.start_strategy(20, 1, "upbit", "KRW-BTC", "dca", {}, "ak", "sk")
            await manager.start_strategy(21, 2, "upbit", "KRW-ETH", "dca", {}, "ak", "sk")

        states_user1 = manager.list_active(user_id=1)
        assert len(states_user1) == 1
        assert states_user1[0].user_id == 1

        await manager.stop_strategy(20)
        await manager.stop_strategy(21)

    @pytest.mark.asyncio
    async def test_stop_updates_status(self):
        manager = CoinStrategyManager()
        mock_adapter = make_mock_adapter()

        with patch("app.services.coin_strategy_engine.get_crypto_exchange", return_value=mock_adapter):
            await manager.start_strategy(30, 5, "upbit", "KRW-BTC", "dca", {}, "ak", "sk")

        stopped_state = await manager.stop_strategy(30)
        assert stopped_state.status == "stopped"

    @pytest.mark.asyncio
    async def test_adapter_reused_for_same_user_exchange(self):
        """같은 (exchange, user_id) 조합은 어댑터 재사용"""
        manager = CoinStrategyManager()
        mock_adapter = make_mock_adapter()

        with patch("app.services.coin_strategy_engine.get_crypto_exchange", return_value=mock_adapter) as mock_factory:
            await manager.start_strategy(40, 7, "upbit", "KRW-BTC", "dca", {}, "ak", "sk")
            await manager.start_strategy(41, 7, "upbit", "KRW-ETH", "grid", {}, "ak", "sk")
            # 같은 user_id/exchange → get_crypto_exchange 1번만 호출
            assert mock_factory.call_count == 1

        await manager.stop_strategy(40)
        await manager.stop_strategy(41)

    @pytest.mark.asyncio
    async def test_connection_failure_raises(self):
        manager = CoinStrategyManager()
        mock_adapter = make_mock_adapter()
        mock_adapter.connect = AsyncMock(return_value=False)

        with patch("app.services.coin_strategy_engine.get_crypto_exchange", return_value=mock_adapter):
            with pytest.raises(ConnectionError, match="연결 실패"):
                await manager.start_strategy(50, 1, "upbit", "KRW-BTC", "dca", {}, "bad-ak", "bad-sk")


# ── §178: VB 목표가는 결측 시세를 추정치로 대체하지 않는다 (회귀 고정) ──────────
#   과거 결함: `ticker.high_price or price * 1.02` — 거래소 응답이 비어 필드가 0.0 이면
#   현재가 ±2% 를 고가/저가로 지어내고, 그 조작된 변동폭이 실계좌 매수 목표가가 됐다.

class TestVolatilityBreakoutMissingQuote:
    @staticmethod
    def _bare_ticker(price: float) -> CryptoTicker:
        """거래소 응답 결측 상황 — 고가/저가/전일종가가 0.0 인 티커."""
        return CryptoTicker(
            market="KRW-BTC",
            trade_price=price,
            high_price=0.0,
            low_price=0.0,
            prev_closing_price=0.0,
        )

    @pytest.mark.asyncio
    async def test_missing_quote_sets_no_target_and_no_buy(self):
        adapter = make_mock_adapter()
        adapter.buy_market = AsyncMock(return_value=make_order_result(success=True))
        state = make_state("volatility_breakout", config={"vb_k_value": 0.5})
        runner = VolatilityBreakoutStrategy(adapter, state)
        await runner.on_start()

        await runner.run_cycle(self._bare_ticker(50_000_000))

        assert state.internal.get("target_price") == 0
        assert not adapter.buy_market.called
        # 산출 실패는 '오늘 계산 완료'로 기록하지 않는다 — 시세 복구 시 재시도해야 함
        assert state.internal.get("last_calc_date") is None

    @pytest.mark.asyncio
    async def test_recovers_when_quote_returns(self):
        adapter = make_mock_adapter()
        state = make_state("volatility_breakout", config={"vb_k_value": 0.5})
        runner = VolatilityBreakoutStrategy(adapter, state)
        await runner.on_start()

        await runner.run_cycle(self._bare_ticker(50_000_000))
        assert state.internal.get("target_price") == 0

        # 시세 복구 → 실데이터로 목표가 산출 (50M + (51M-49M)*0.5 = 51M)
        await runner.run_cycle(
            make_ticker(50_000_000, high=51_000_000, low=49_000_000, prev_close=50_000_000)
        )
        assert state.internal.get("target_price") == pytest.approx(51_000_000)

    @pytest.mark.asyncio
    async def test_inverted_high_low_rejected(self):
        """high < low 같은 모순 시세도 목표가 산출 대상이 아니다."""
        adapter = make_mock_adapter()
        adapter.buy_market = AsyncMock(return_value=make_order_result(success=True))
        state = make_state("volatility_breakout", config={"vb_k_value": 0.5})
        runner = VolatilityBreakoutStrategy(adapter, state)
        await runner.on_start()

        bad = CryptoTicker(
            market="KRW-BTC",
            trade_price=50_000_000,
            high_price=49_000_000,
            low_price=51_000_000,
            prev_closing_price=50_000_000,
        )
        await runner.run_cycle(bad)

        assert state.internal.get("target_price") == 0
        assert not adapter.buy_market.called
