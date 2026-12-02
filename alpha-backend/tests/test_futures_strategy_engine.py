"""
선물 전략 엔진 단위 테스트 (test_futures_strategy_engine.py)

FuturesStrategyEngine / FuturesStrategyRunner의 핵심 로직을
API 호출 없이 검증한다.

작성일: 2026-03-25
"""
from __future__ import annotations

import pytest

from app.engine.futures_strategy_engine import (
    FuturesStrategyConfig,
    FuturesStrategyRunner,
    StrategyType,
    StrategyStatus,
    MAX_STRATEGY_LEVERAGE,
    MAX_NOTIONAL_USDT,
    validate_risk,
    _ema,
    _rsi,
    _macd,
)


# ═════════════════════════════════════════════════════════════════════════════
# 보조 함수 테스트
# ═════════════════════════════════════════════════════════════════════════════

class TestEma:

    def test_single_price_returns_itself(self):
        """가격 1개 → 그 자체 반환"""
        assert _ema([100.0], 1) == 100.0

    def test_period_gt_len_returns_last(self):
        """데이터 부족 시 마지막 가격 반환"""
        assert _ema([50.0, 60.0], 10) == 60.0

    def test_ema_converges(self):
        """EMA는 일정 가격에서 수렴해야 한다"""
        prices = [100.0] * 50
        result = _ema(prices, 9)
        assert abs(result - 100.0) < 0.01

    def test_ema_rising_trend(self):
        """상승 추세에서 EMA는 초기보다 높아야 한다"""
        prices = list(range(1, 31))  # 1 ~ 30
        fast = _ema(prices, 5)
        slow = _ema(prices, 20)
        assert fast > slow  # 단기 EMA > 장기 EMA (상승 추세)


class TestRsi:

    def test_insufficient_data_returns_50(self):
        """데이터 부족 시 중립값 50 반환"""
        assert _rsi([100.0, 101.0], 14) == 50.0

    def test_all_gains_returns_100(self):
        """계속 상승 → RSI ≈ 100"""
        prices = [float(i) for i in range(1, 30)]
        result = _rsi(prices, 14)
        assert result == 100.0

    def test_all_losses_returns_0(self):
        """계속 하락 → RSI = 0"""
        prices = [float(30 - i) for i in range(30)]
        result = _rsi(prices, 14)
        assert result == 0.0

    def test_rsi_range(self):
        """RSI는 항상 0~100 범위 내"""
        import random
        random.seed(42)
        prices = [50.0 + random.uniform(-5, 5) for _ in range(30)]
        result = _rsi(prices, 14)
        assert 0.0 <= result <= 100.0


class TestMacd:

    def test_insufficient_data_returns_zeros(self):
        """데이터 부족 → (0.0, 0.0) 반환"""
        prices = [100.0] * 10
        macd_line, signal = _macd(prices)
        assert macd_line == 0.0
        assert signal == 0.0

    def test_macd_returns_tuple(self):
        """정상 데이터 → 튜플 반환"""
        prices = [float(i) for i in range(1, 40)]
        result = _macd(prices)
        assert isinstance(result, tuple)
        assert len(result) == 2


# ═════════════════════════════════════════════════════════════════════════════
# FuturesStrategyConfig 테스트
# ═════════════════════════════════════════════════════════════════════════════

class TestFuturesStrategyConfig:

    def test_default_values(self):
        """기본값 확인"""
        cfg = FuturesStrategyConfig()
        assert cfg.symbol == "BTC/USDT:USDT"
        assert cfg.leverage == 5
        assert cfg.dry_run is True
        assert cfg.stop_loss_pct == 2.0
        assert cfg.take_profit_pct == 4.0

    def test_custom_values(self):
        """커스텀 설정"""
        cfg = FuturesStrategyConfig(
            name="내전략",
            exchange="bybit",
            leverage=10,
            dry_run=False,
        )
        assert cfg.name == "내전략"
        assert cfg.exchange == "bybit"
        assert cfg.leverage == 10
        assert cfg.dry_run is False

    def test_strategy_id_auto_generated(self):
        """strategy_id 자동 생성"""
        cfg1 = FuturesStrategyConfig()
        cfg2 = FuturesStrategyConfig()
        assert cfg1.strategy_id != cfg2.strategy_id

    def test_strategy_type_enum(self):
        """StrategyType Enum 값 검증"""
        assert StrategyType.TREND_FOLLOWING == "trend_following"
        assert StrategyType.MOMENTUM == "momentum"
        assert StrategyType.FUNDING_ARB == "funding_arb"

    def test_user_id_default_none(self):
        """user_id 기본값 None (미지정)"""
        assert FuturesStrategyConfig().user_id is None

    def test_user_id_set(self):
        """user_id 부여 가능 (사용자별 소유권)"""
        assert FuturesStrategyConfig(user_id=42).user_id == 42

    def test_live_consent_default_false(self):
        """live_consent 기본값 False (실거래 사전동의 없음)"""
        assert FuturesStrategyConfig().live_consent is False


# ═════════════════════════════════════════════════════════════════════════════
# 파생 리스크 가드 (validate_risk)
# ═════════════════════════════════════════════════════════════════════════════

class TestValidateRisk:

    def test_normal_within_limits_returns_none(self):
        """정상 범위 → None"""
        assert validate_risk(leverage=5, position_usdt=100.0) is None

    def test_leverage_at_cap_ok(self):
        """상한 정확히 → 허용(None)"""
        assert validate_risk(leverage=MAX_STRATEGY_LEVERAGE, position_usdt=10.0) is None

    def test_leverage_over_cap_rejected(self):
        """레버리지 상한 초과 → 사유 문자열"""
        err = validate_risk(leverage=MAX_STRATEGY_LEVERAGE + 1, position_usdt=10.0)
        assert err is not None
        assert "레버리지" in err

    def test_leverage_below_one_rejected(self):
        """레버리지 < 1 → 거절"""
        assert validate_risk(leverage=0, position_usdt=100.0) is not None

    def test_notional_over_cap_rejected(self):
        """명목가(투자금×레버리지) 초과 → 거절"""
        # position_usdt × leverage > MAX_NOTIONAL_USDT
        pos = MAX_NOTIONAL_USDT / 10 + 1.0
        err = validate_risk(leverage=10, position_usdt=pos)
        assert err is not None
        assert "명목가" in err

    def test_zero_position_rejected(self):
        """포지션 금액 0 이하 → 거절"""
        assert validate_risk(leverage=5, position_usdt=0.0) is not None


# ═════════════════════════════════════════════════════════════════════════════
# FuturesStrategyRunner 테스트
# ═════════════════════════════════════════════════════════════════════════════

class TestFuturesStrategyRunner:

    def _make_runner(self, **kwargs) -> FuturesStrategyRunner:
        cfg = FuturesStrategyConfig(**kwargs)
        return FuturesStrategyRunner(cfg, adapter=None)

    def test_initial_status_idle(self):
        """초기 상태는 IDLE"""
        runner = self._make_runner()
        assert runner.status == StrategyStatus.IDLE

    def test_initial_no_position(self):
        """초기 포지션 없음"""
        runner = self._make_runner()
        assert runner.position is None

    def test_initial_pnl_zero(self):
        """초기 총 PnL = 0"""
        runner = self._make_runner()
        assert runner.total_pnl == 0.0

    def test_initial_trade_count_zero(self):
        """초기 거래 횟수 = 0"""
        runner = self._make_runner()
        assert runner.trade_count == 0

    def test_snapshot_structure(self):
        """snapshot() 딕셔너리 필드 검증"""
        runner = self._make_runner()
        snap = runner.snapshot()
        assert "strategy_id" in snap
        assert "status" in snap
        assert "symbol" in snap
        assert "position" in snap
        assert "total_pnl" in snap
        assert "trade_count" in snap

    def test_snapshot_no_position(self):
        """포지션 없을 때 snapshot position == None"""
        runner = self._make_runner()
        snap = runner.snapshot()
        assert snap["position"] is None

    def test_stop_sets_stopped_status(self):
        """stop() 호출 → STOPPED 상태"""
        runner = self._make_runner()
        runner.status = StrategyStatus.RUNNING
        runner.stop()
        assert runner.status == StrategyStatus.STOPPED

    def test_logs_empty_initially(self):
        """초기 로그 비어 있음"""
        runner = self._make_runner()
        assert runner.logs == []

    def test_win_rate_no_trades(self):
        """거래 없을 때 snapshot win_rate 존재 여부"""
        runner = self._make_runner()
        snap = runner.snapshot()
        # win_rate 또는 win_count 키 중 하나는 있어야 함
        has_win_info = "win_rate" in snap or "win_count" in snap
        assert has_win_info
