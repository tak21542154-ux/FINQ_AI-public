"""코인 변동성 돌파 전략 단위 테스트 (test_crypto_volatility_strategy.py)

테스트 항목:
1. VolatilityConfig / DailyCandle 데이터 모델
2. calculate_breakout_price() — K값 공식 검증
3. calculate_investment_amount() — 투자금 계산
4. check_buy_signal() — 매수 신호 조건
5. check_sell_signal() — 익절/손절 조건
6. open_position() — 포지션 오픈 & 콜백
7. close_position() — 포지션 청산 & PnL 계산
8. on_new_day() — 새 일봉 처리 & 기존 포지션 청산
9. on_price_update() — 틱 단위 가격 업데이트 흐름
10. get_status() — 상태 딕셔너리 구조 검증
"""

import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from datetime import datetime, timezone

from app.engine.crypto_volatility_strategy import (
    VolatilityConfig,
    DailyCandle,
    VolatilityPosition,
    VolatilityStats,
    VolatilityBreakoutStrategy,
)


# ═══════════════════════════════════════════════════════════════════════════
# 헬퍼
# ═══════════════════════════════════════════════════════════════════════════

def make_config(**kwargs) -> VolatilityConfig:
    defaults = dict(
        symbol="BTC/USDT",
        k_value=0.5,
        investment_ratio=0.3,
        total_capital=10_000.0,
        fee_rate=0.001,
        take_profit_pct=3.0,
        stop_loss_pct=2.0,
    )
    defaults.update(kwargs)
    return VolatilityConfig(**defaults)


def make_candle(open=43000, high=45000, low=41000, close=43500, date="2024-01-14") -> DailyCandle:
    return DailyCandle(date=date, open=open, high=high, low=low, close=close, volume=1000.0)


def make_strategy(**kwargs) -> VolatilityBreakoutStrategy:
    cfg = make_config(**kwargs)
    return VolatilityBreakoutStrategy(cfg)


# ═══════════════════════════════════════════════════════════════════════════
# 1. 데이터 모델
# ═══════════════════════════════════════════════════════════════════════════

class TestDataModels:
    def test_daily_candle_range(self):
        """고저 범위 = high - low"""
        candle = make_candle(high=45000, low=41000)
        assert candle.range == 4000.0

    def test_daily_candle_range_zero(self):
        """고가 == 저가 → range = 0"""
        candle = make_candle(high=50000, low=50000)
        assert candle.range == 0.0

    def test_volatility_config_defaults(self):
        cfg = VolatilityConfig(symbol="ETH/USDT")
        assert cfg.k_value == 0.5
        assert cfg.investment_ratio == 0.3
        assert cfg.total_capital == 10_000.0
        assert cfg.fee_rate == 0.001

    def test_volatility_stats_initial(self):
        stats = VolatilityStats()
        assert stats.total_trades == 0
        assert stats.win_trades == 0
        assert stats.total_pnl == 0.0
        assert stats.current_position is None


# ═══════════════════════════════════════════════════════════════════════════
# 2. 돌파 기준가 계산
# ═══════════════════════════════════════════════════════════════════════════

class TestCalculateBreakoutPrice:
    def test_standard_formula(self):
        """breakout = 시가 + (전일 범위 × K)"""
        strategy = make_strategy(k_value=0.5)
        prev = make_candle(high=44000, low=41000)  # range=3000
        result = strategy.calculate_breakout_price(prev, today_open=43000)
        assert result == 43000 + 3000 * 0.5  # 44500

    def test_k_value_zero(self):
        """K=0 → 돌파가 = 시가"""
        strategy = make_strategy(k_value=0.0)
        prev = make_candle(high=44000, low=41000)
        result = strategy.calculate_breakout_price(prev, today_open=43000)
        assert result == 43000.0

    def test_k_value_one(self):
        """K=1 → 돌파가 = 시가 + 전일 범위"""
        strategy = make_strategy(k_value=1.0)
        prev = make_candle(high=44000, low=41000)  # range=3000
        result = strategy.calculate_breakout_price(prev, today_open=43000)
        assert result == 46000.0

    def test_investment_amount(self):
        """투자금 = 총 자본 × 투자 비율"""
        strategy = make_strategy(total_capital=10_000.0, investment_ratio=0.3)
        assert strategy.calculate_investment_amount() == 3000.0


# ═══════════════════════════════════════════════════════════════════════════
# 3. 매수 신호
# ═══════════════════════════════════════════════════════════════════════════

class TestCheckBuySignal:
    def test_no_signal_without_breakout_target(self):
        """돌파 기준가 미설정 시 신호 없음"""
        strategy = make_strategy()
        assert strategy.check_buy_signal(50000.0) is False

    def test_no_signal_when_position_open(self):
        """포지션 보유 중 매수 신호 없음"""
        strategy = make_strategy()
        strategy._breakout_target = 44000.0
        strategy.stats.current_position = MagicMock()
        assert strategy.check_buy_signal(50000.0) is False

    def test_buy_signal_at_breakout(self):
        """현재가 == 돌파가 → 매수 신호"""
        strategy = make_strategy()
        strategy._breakout_target = 44000.0
        assert strategy.check_buy_signal(44000.0) is True

    def test_buy_signal_above_breakout(self):
        """현재가 > 돌파가 → 매수 신호"""
        strategy = make_strategy()
        strategy._breakout_target = 44000.0
        assert strategy.check_buy_signal(45000.0) is True

    def test_no_buy_signal_below_breakout(self):
        """현재가 < 돌파가 → 신호 없음"""
        strategy = make_strategy()
        strategy._breakout_target = 44000.0
        assert strategy.check_buy_signal(43000.0) is False


# ═══════════════════════════════════════════════════════════════════════════
# 4. 매도 신호
# ═══════════════════════════════════════════════════════════════════════════

class TestCheckSellSignal:
    def _make_position(self, entry_price=43000.0) -> VolatilityPosition:
        strategy = make_strategy(take_profit_pct=3.0, stop_loss_pct=2.0)
        target_price = entry_price * 1.03
        stop_price = entry_price * 0.98
        return VolatilityPosition(
            symbol="BTC/USDT",
            entry_price=entry_price,
            quantity=0.1,
            entry_at=datetime.now(timezone.utc),
            target_price=target_price,
            stop_price=stop_price,
            breakout_price=entry_price,
        )

    def test_no_signal_without_position(self):
        """포지션 없으면 매도 신호 없음"""
        strategy = make_strategy()
        should_sell, reason = strategy.check_sell_signal(50000.0)
        assert should_sell is False
        assert reason == ""

    def test_take_profit_signal(self):
        """목표가 도달 → 익절 신호"""
        strategy = make_strategy(take_profit_pct=3.0, stop_loss_pct=2.0)
        pos = self._make_position(43000.0)
        strategy.stats.current_position = pos
        # 목표가 = 43000 * 1.03 = 44290
        should_sell, reason = strategy.check_sell_signal(44290.0)
        assert should_sell is True
        assert "익절" in reason

    def test_stop_loss_signal(self):
        """손절가 도달 → 손절 신호"""
        strategy = make_strategy(take_profit_pct=3.0, stop_loss_pct=2.0)
        pos = self._make_position(43000.0)
        strategy.stats.current_position = pos
        # 손절가 = 43000 * 0.98 = 42140
        should_sell, reason = strategy.check_sell_signal(42140.0)
        assert should_sell is True
        assert "손절" in reason

    def test_no_signal_in_between(self):
        """목표/손절 범위 내 → 신호 없음"""
        strategy = make_strategy(take_profit_pct=3.0, stop_loss_pct=2.0)
        pos = self._make_position(43000.0)
        strategy.stats.current_position = pos
        should_sell, reason = strategy.check_sell_signal(43000.0)
        assert should_sell is False


# ═══════════════════════════════════════════════════════════════════════════
# 5. 포지션 오픈
# ═══════════════════════════════════════════════════════════════════════════

class TestOpenPosition:
    @pytest.mark.asyncio
    async def test_open_position_sets_current_position(self):
        """open_position() 후 current_position 설정됨"""
        strategy = make_strategy(total_capital=10000.0, investment_ratio=0.3, fee_rate=0.001)
        strategy._breakout_target = 44000.0
        strategy._current_date = "2024-01-15"
        await strategy.open_position(44000.0)
        assert strategy.stats.current_position is not None
        assert strategy.stats.current_position.entry_price == 44000.0

    @pytest.mark.asyncio
    async def test_open_position_calculates_quantity(self):
        """수량 = (투자금 - 수수료) / 진입가"""
        strategy = make_strategy(total_capital=10000.0, investment_ratio=0.3, fee_rate=0.001)
        strategy._breakout_target = 40000.0
        await strategy.open_position(40000.0)
        pos = strategy.stats.current_position
        # 투자금=3000, 수수료=3, 순투자=2997, 수량=2997/40000
        expected_qty = round(2997.0 / 40000.0, 8)
        assert abs(pos.quantity - expected_qty) < 1e-6

    @pytest.mark.asyncio
    async def test_open_position_sets_target_and_stop(self):
        """목표가/손절가 설정 확인"""
        strategy = make_strategy(take_profit_pct=3.0, stop_loss_pct=2.0)
        strategy._breakout_target = 43000.0
        await strategy.open_position(43000.0)
        pos = strategy.stats.current_position
        assert pos.target_price == pytest.approx(43000.0 * 1.03, rel=1e-4)
        assert pos.stop_price == pytest.approx(43000.0 * 0.98, rel=1e-4)

    @pytest.mark.asyncio
    async def test_open_position_calls_callback(self):
        """order_callback 호출 확인"""
        callback = AsyncMock()
        cfg = make_config()
        strategy = VolatilityBreakoutStrategy(cfg, order_callback=callback)
        strategy._breakout_target = 43000.0
        await strategy.open_position(43000.0)
        callback.assert_called_once()
        args = callback.call_args[0][0]
        assert args["side"] == "BUY"


# ═══════════════════════════════════════════════════════════════════════════
# 6. 포지션 청산
# ═══════════════════════════════════════════════════════════════════════════

class TestClosePosition:
    @pytest.mark.asyncio
    async def test_close_without_position_returns_none(self):
        """포지션 없으면 None 반환"""
        strategy = make_strategy()
        result = await strategy.close_position(44000.0, "test")
        assert result is None

    @pytest.mark.asyncio
    async def test_close_position_clears_position(self):
        """청산 후 current_position = None"""
        strategy = make_strategy()
        strategy._breakout_target = 43000.0
        await strategy.open_position(43000.0)
        assert strategy.stats.current_position is not None
        await strategy.close_position(44000.0, "익절")
        assert strategy.stats.current_position is None

    @pytest.mark.asyncio
    async def test_close_position_increments_trade_count(self):
        """거래 카운트 증가"""
        strategy = make_strategy()
        strategy._breakout_target = 43000.0
        await strategy.open_position(43000.0)
        await strategy.close_position(44000.0, "익절")
        assert strategy.stats.total_trades == 1

    @pytest.mark.asyncio
    async def test_win_trade_counted(self):
        """수익 거래 → win_trades 증가"""
        strategy = make_strategy(fee_rate=0.0)  # 수수료 0으로 단순화
        strategy._breakout_target = 40000.0
        await strategy.open_position(40000.0)
        pnl = await strategy.close_position(45000.0, "익절")
        assert strategy.stats.win_trades == 1
        assert strategy.stats.loss_trades == 0
        assert pnl is not None
        assert pnl > 0

    @pytest.mark.asyncio
    async def test_loss_trade_counted(self):
        """손실 거래 → loss_trades 증가"""
        strategy = make_strategy(fee_rate=0.0)
        strategy._breakout_target = 40000.0
        await strategy.open_position(40000.0)
        pnl = await strategy.close_position(35000.0, "손절")
        assert strategy.stats.loss_trades == 1
        assert pnl is not None
        assert pnl < 0


# ═══════════════════════════════════════════════════════════════════════════
# 7. 새 일봉 처리
# ═══════════════════════════════════════════════════════════════════════════

class TestOnNewDay:
    @pytest.mark.asyncio
    async def test_on_new_day_sets_breakout_target(self):
        """새 일봉 → 돌파 기준가 갱신"""
        strategy = make_strategy(k_value=0.5)
        prev = make_candle(high=44000, low=41000)  # range=3000
        await strategy.on_new_day(today_candle_open=43000.0, prev_candle=prev)
        # 43000 + 3000 * 0.5 = 44500
        assert strategy._breakout_target == 44500.0

    @pytest.mark.asyncio
    async def test_on_new_day_closes_existing_position(self):
        """기존 포지션 → 새 일봉 시가에 청산"""
        strategy = make_strategy()
        strategy._breakout_target = 43000.0
        await strategy.open_position(43000.0)
        assert strategy.stats.current_position is not None

        prev = make_candle(high=44000, low=41000)
        await strategy.on_new_day(today_candle_open=43500.0, prev_candle=prev)
        assert strategy.stats.current_position is None
        assert strategy.stats.total_trades == 1

    @pytest.mark.asyncio
    async def test_on_new_day_no_position_no_close(self):
        """포지션 없으면 청산 없음"""
        strategy = make_strategy()
        prev = make_candle(high=44000, low=41000)
        await strategy.on_new_day(today_candle_open=43500.0, prev_candle=prev)
        assert strategy.stats.total_trades == 0

    @pytest.mark.asyncio
    async def test_on_new_day_stores_prev_candle(self):
        """전일 캔들 저장 확인"""
        strategy = make_strategy()
        prev = make_candle(high=44000, low=41000, date="2024-01-14")
        await strategy.on_new_day(today_candle_open=43000.0, prev_candle=prev)
        assert strategy._prev_candle is prev
        assert strategy._today_open == 43000.0


# ═══════════════════════════════════════════════════════════════════════════
# 8. 가격 업데이트 흐름
# ═══════════════════════════════════════════════════════════════════════════

class TestOnPriceUpdate:
    @pytest.mark.asyncio
    async def test_no_action_without_breakout_target(self):
        """돌파 기준가 없으면 아무 동작 없음"""
        strategy = make_strategy()
        await strategy.on_price_update(50000.0)
        assert strategy.stats.total_trades == 0
        assert strategy.stats.current_position is None

    @pytest.mark.asyncio
    async def test_buys_on_breakout(self):
        """돌파 시 포지션 오픈"""
        strategy = make_strategy()
        strategy._breakout_target = 44000.0
        strategy._current_date = "2024-01-15"
        await strategy.on_price_update(44500.0)
        assert strategy.stats.current_position is not None

    @pytest.mark.asyncio
    async def test_sells_on_take_profit(self):
        """익절 조건 달성 시 포지션 청산"""
        strategy = make_strategy(take_profit_pct=3.0, stop_loss_pct=2.0, fee_rate=0.0)
        strategy._breakout_target = 43000.0
        strategy._current_date = "2024-01-15"
        # 먼저 포지션 오픈
        await strategy.on_price_update(43000.0)
        assert strategy.stats.current_position is not None
        # 익절 가격 도달
        tp = strategy.stats.current_position.target_price
        await strategy.on_price_update(tp + 1)
        assert strategy.stats.current_position is None
        assert strategy.stats.win_trades == 1


# ═══════════════════════════════════════════════════════════════════════════
# 9. 상태 조회
# ═══════════════════════════════════════════════════════════════════════════

class TestGetStatus:
    def test_status_has_required_keys(self):
        """get_status() 필수 키 확인"""
        strategy = make_strategy()
        status = strategy.get_status()
        assert "symbol" in status
        assert "running" in status
        assert "config" in status
        assert "today" in status
        assert "position" in status
        assert "stats" in status

    def test_status_symbol_matches_config(self):
        strategy = make_strategy()
        assert strategy.get_status()["symbol"] == "BTC/USDT"

    def test_status_running_false_initially(self):
        strategy = make_strategy()
        assert strategy.get_status()["running"] is False

    def test_status_position_inactive_initially(self):
        strategy = make_strategy()
        status = strategy.get_status()
        assert status["position"]["active"] is False

    @pytest.mark.asyncio
    async def test_status_after_open_position(self):
        """포지션 오픈 후 active=True"""
        strategy = make_strategy()
        strategy._breakout_target = 43000.0
        await strategy.open_position(43000.0)
        status = strategy.get_status()
        assert status["position"]["active"] is True
        assert status["position"]["entry_price"] == 43000.0

    def test_stats_win_rate_zero_initially(self):
        strategy = make_strategy()
        status = strategy.get_status()
        assert status["stats"]["win_rate_pct"] == 0.0

    @pytest.mark.asyncio
    async def test_stats_win_rate_after_win(self):
        """1승 후 승률 100%"""
        strategy = make_strategy(fee_rate=0.0)
        strategy._breakout_target = 40000.0
        await strategy.open_position(40000.0)
        await strategy.close_position(45000.0, "익절")
        status = strategy.get_status()
        assert status["stats"]["total_trades"] == 1
        assert status["stats"]["win_rate_pct"] == 100.0
