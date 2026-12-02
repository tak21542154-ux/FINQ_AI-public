"""
CounterattackStrategy 단위 테스트

반격(매대) 전략 엔진 핵심 로직 검증:
- 손절 등록/취소
- 트리거 가격 계산
- 신호 발생 조건
- 최대 반격 횟수 제한
- 다음 트리거 재계산 (allow_restop)
- 비활성화 상태
- get_status 반환
"""

import pytest
from datetime import datetime

from app.engine.counterattack_strategy import (
    CounterattackConfig,
    CounterattackStrategy,
)


# ── fixture ────────────────────────────────────────────────────────────────

@pytest.fixture
def config():
    return CounterattackConfig(
        enabled=True,
        trigger_pct=5.0,
        max_counterattacks=2,
        amount_multiplier=1.5,
        allow_restop=True,
    )


@pytest.fixture
def strategy(config):
    return CounterattackStrategy(config)


# ── 손절 등록 / 취소 ─────────────────────────────────────────────────────────

class TestRegisterStop:
    def test_register_creates_pending(self, strategy):
        strategy.register_stop("005930", "삼성전자", stop_price=70_000, base_amount=100_000)
        assert strategy.is_pending("005930")

    def test_trigger_price_calculated_correctly(self, strategy):
        """트리거 가격 = 손절가 × (1 - trigger_pct / 100)"""
        strategy.register_stop("005930", "삼성전자", stop_price=70_000, base_amount=100_000)
        record = strategy._pending["005930"]
        expected_trigger = 70_000 * (1 - 5.0 / 100)  # 66,500
        assert abs(record.trigger_price - expected_trigger) < 1

    def test_disabled_strategy_does_not_register(self):
        cfg = CounterattackConfig(enabled=False)
        s = CounterattackStrategy(cfg)
        s.register_stop("005930", "삼성전자", stop_price=70_000, base_amount=100_000)
        assert not s.is_pending("005930")

    def test_cancel_removes_pending(self, strategy):
        strategy.register_stop("005930", "삼성전자", stop_price=70_000, base_amount=100_000)
        strategy.cancel("005930")
        assert not strategy.is_pending("005930")

    def test_cancel_nonexistent_no_error(self, strategy):
        """없는 종목 취소해도 에러 없음"""
        strategy.cancel("999999")  # should not raise


# ── 신호 발생 조건 ──────────────────────────────────────────────────────────

class TestCheckSignal:
    def test_no_signal_above_trigger(self, strategy):
        """트리거 가격 위에서는 신호 없음"""
        strategy.register_stop("005930", "삼성전자", stop_price=70_000, base_amount=100_000)
        # trigger = 66,500 / 현재가 68,000 → 미달
        sig = strategy.check_signal("005930", 68_000)
        assert sig is None

    def test_signal_at_trigger_price(self, strategy):
        """트리거 가격 이하에서 신호 발생"""
        strategy.register_stop("005930", "삼성전자", stop_price=70_000, base_amount=100_000)
        # trigger = 66,500 / 현재가 66,000 → 초과
        sig = strategy.check_signal("005930", 66_000)
        assert sig is not None

    def test_signal_buy_amount_uses_multiplier(self, strategy):
        """반격 매수금액 = base_amount × amount_multiplier"""
        strategy.register_stop("005930", "삼성전자", stop_price=70_000, base_amount=100_000)
        sig = strategy.check_signal("005930", 63_000)
        assert sig is not None
        expected_amount = 100_000 * 1.5  # 150,000
        # 실제 금액은 수량 * 현재가로 조정됨 (오차 허용)
        assert sig.buy_amount <= expected_amount + 63_000  # 최대 1주 오버

    def test_signal_drop_from_stop_correct(self, strategy):
        """손절가 대비 추가 하락폭 계산"""
        strategy.register_stop("005930", "삼성전자", stop_price=70_000, base_amount=100_000)
        sig = strategy.check_signal("005930", 63_000)
        assert sig is not None
        expected_drop = (70_000 - 63_000) / 70_000 * 100  # 10.0%
        assert abs(sig.drop_from_stop - expected_drop) < 0.1

    def test_signal_on_unregistered_stock_is_none(self, strategy):
        """등록되지 않은 종목은 None"""
        sig = strategy.check_signal("000000", 50_000)
        assert sig is None

    def test_disabled_check_returns_none(self):
        cfg = CounterattackConfig(enabled=False)
        s = CounterattackStrategy(cfg)
        # 강제 등록 시도해도 pending에 안 들어감
        s.register_stop("005930", "삼성전자", stop_price=70_000, base_amount=100_000)
        sig = s.check_signal("005930", 60_000)
        assert sig is None


# ── 반격 횟수 제한 ──────────────────────────────────────────────────────────

class TestMaxCounterattacks:
    def test_max_1_exhausted_after_execute(self):
        """최대 1회 설정 시, 1회 실행 후 더 이상 신호 없음"""
        cfg = CounterattackConfig(enabled=True, trigger_pct=5.0, max_counterattacks=1, amount_multiplier=1.0)
        s = CounterattackStrategy(cfg)
        s.register_stop("005930", "삼성전자", stop_price=70_000, base_amount=100_000)

        sig = s.check_signal("005930", 63_000)
        assert sig is not None
        s.execute_counterattack(sig)

        # 대기 해제됨 → 더 이상 신호 없음
        assert not s.is_pending("005930")

    def test_max_2_allows_second_counterattack(self, strategy):
        """최대 2회 설정 시, 1회 실행 후 2회차도 가능"""
        strategy.register_stop("005930", "삼성전자", stop_price=70_000, base_amount=100_000)

        sig1 = strategy.check_signal("005930", 63_000)
        assert sig1 is not None
        assert sig1.counterattack_no == 1
        strategy.execute_counterattack(sig1)

        # 1회 후 pending 유지 (allow_restop=True 이므로 트리거 재계산)
        assert strategy.is_pending("005930")

    def test_second_signal_counterattack_no_is_2(self, strategy):
        """2회차 신호는 counterattack_no=2"""
        strategy.register_stop("005930", "삼성전자", stop_price=70_000, base_amount=100_000)

        sig1 = strategy.check_signal("005930", 63_000)
        strategy.execute_counterattack(sig1)

        # 재계산된 트리거 아래로 또 하락
        record = strategy._pending["005930"]
        below_trigger = record.trigger_price - 1_000
        sig2 = strategy.check_signal("005930", below_trigger)
        assert sig2 is not None
        assert sig2.counterattack_no == 2


# ── allow_restop 트리거 재계산 ──────────────────────────────────────────────

class TestAllowRestop:
    def test_restop_disabled_no_trigger_update(self):
        cfg = CounterattackConfig(
            enabled=True,
            trigger_pct=5.0,
            max_counterattacks=3,
            allow_restop=False,
        )
        s = CounterattackStrategy(cfg)
        s.register_stop("005930", "삼성전자", stop_price=70_000, base_amount=100_000)
        original_trigger = s._pending["005930"].trigger_price  # 66,500

        sig = s.check_signal("005930", 63_000)
        s.execute_counterattack(sig)

        # allow_restop=False이면 트리거 그대로
        assert abs(s._pending["005930"].trigger_price - original_trigger) < 1

    def test_restop_enabled_updates_trigger(self, strategy):
        """allow_restop=True이면 1회 실행 후 트리거 재계산"""
        strategy.register_stop("005930", "삼성전자", stop_price=70_000, base_amount=100_000)
        original_trigger = strategy._pending["005930"].trigger_price  # 66,500

        sig = strategy.check_signal("005930", 63_000)
        strategy.execute_counterattack(sig)

        # 신규 트리거 = 반격 매수가 * (1 - 5%)
        new_trigger = strategy._pending["005930"].trigger_price
        assert new_trigger < original_trigger  # 더 낮아야 함


# ── get_status ──────────────────────────────────────────────────────────────

class TestGetStatus:
    def test_empty_status(self, strategy):
        status = strategy.get_status()
        assert status["pending"] == {}
        assert status["config"]["enabled"] is True

    def test_status_includes_registered_stock(self, strategy):
        strategy.register_stop("005930", "삼성전자", stop_price=70_000, base_amount=100_000)
        status = strategy.get_status()
        assert "005930" in status["pending"]
        entry = status["pending"]["005930"]
        assert entry["stock_name"] == "삼성전자"
        assert entry["stop_loss_price"] == 70_000
        assert "trigger_price" in entry
        assert "counterattack_count" in entry
        assert "stop_time" in entry

    def test_config_reflected_in_status(self, strategy):
        status = strategy.get_status()
        cfg = status["config"]
        assert cfg["trigger_pct"] == 5.0
        assert cfg["max_counterattacks"] == 2
        assert cfg["amount_multiplier"] == 1.5
        assert cfg["allow_restop"] is True
