"""
반격(매대) 전략 단위 테스트
test_counterattack_strategy.py
"""

import pytest
from datetime import datetime
from app.engine.counterattack_strategy import (
    CounterattackConfig,
    CounterattackRecord,
    CounterattackSignal,
    CounterattackStrategy,
)


# ── CounterattackConfig 테스트 ────────────────────────────────────────────────


class TestCounterattackConfig:
    def test_default_values(self):
        cfg = CounterattackConfig()
        assert cfg.enabled is False
        assert cfg.trigger_pct == 5.0
        assert cfg.max_counterattacks == 1
        assert cfg.amount_multiplier == 1.0
        assert cfg.allow_restop is True

    def test_custom_values(self):
        cfg = CounterattackConfig(
            enabled=True,
            trigger_pct=3.5,
            max_counterattacks=2,
            amount_multiplier=1.5,
            allow_restop=False,
        )
        assert cfg.enabled is True
        assert cfg.trigger_pct == 3.5
        assert cfg.max_counterattacks == 2
        assert cfg.amount_multiplier == 1.5
        assert cfg.allow_restop is False

    def test_unlimited_max(self):
        """max_counterattacks=0 이면 무제한"""
        cfg = CounterattackConfig(enabled=True, max_counterattacks=0)
        assert cfg.max_counterattacks == 0


# ── 비활성화 상태 테스트 ─────────────────────────────────────────────────────


class TestDisabled:
    def setup_method(self):
        self.cfg = CounterattackConfig(enabled=False)
        self.strategy = CounterattackStrategy(self.cfg)

    def test_register_stop_does_nothing_when_disabled(self):
        self.strategy.register_stop("005930", "삼성전자", 67_000, 100_000)
        assert not self.strategy.is_pending("005930")

    def test_check_signal_returns_none_when_disabled(self):
        self.strategy._pending["005930"] = CounterattackRecord(
            stock_code="005930",
            stock_name="삼성전자",
            stop_loss_price=67_000,
            trigger_price=63_650,
            base_amount=100_000,
            stop_time=datetime.now(),
        )
        sig = self.strategy.check_signal("005930", 60_000)
        assert sig is None


# ── register_stop 테스트 ──────────────────────────────────────────────────────


class TestRegisterStop:
    def setup_method(self):
        self.cfg = CounterattackConfig(enabled=True, trigger_pct=5.0)
        self.strategy = CounterattackStrategy(self.cfg)

    def test_register_creates_pending_record(self):
        self.strategy.register_stop("005930", "삼성전자", 70_000, 100_000)
        assert self.strategy.is_pending("005930")

    def test_trigger_price_calculation(self):
        """trigger_price = stop_price * (1 - trigger_pct/100)"""
        self.strategy.register_stop("005930", "삼성전자", 100_000, 100_000)
        record = self.strategy._pending["005930"]
        expected_trigger = 100_000 * (1 - 5.0 / 100)
        assert record.trigger_price == pytest.approx(expected_trigger)

    def test_record_fields(self):
        self.strategy.register_stop("000660", "SK하이닉스", 50_000, 200_000)
        record = self.strategy._pending["000660"]
        assert record.stock_code == "000660"
        assert record.stock_name == "SK하이닉스"
        assert record.stop_loss_price == 50_000
        assert record.base_amount == 200_000
        assert record.counterattack_count == 0

    def test_multiple_stocks(self):
        self.strategy.register_stop("005930", "삼성전자", 70_000, 100_000)
        self.strategy.register_stop("000660", "SK하이닉스", 50_000, 200_000)
        assert self.strategy.is_pending("005930")
        assert self.strategy.is_pending("000660")


# ── check_signal 테스트 ───────────────────────────────────────────────────────


class TestCheckSignal:
    def setup_method(self):
        self.cfg = CounterattackConfig(enabled=True, trigger_pct=5.0)
        self.strategy = CounterattackStrategy(self.cfg)
        self.strategy.register_stop("005930", "삼성전자", 100_000, 100_000)

    def test_no_signal_when_above_trigger(self):
        """현재가 > 트리거가 → None"""
        sig = self.strategy.check_signal("005930", 99_000)
        assert sig is None

    def test_signal_at_trigger_price(self):
        """현재가 = 트리거가 정확히 → current_price > trigger_price 조건 False → 신호 발생"""
        trigger = 100_000 * 0.95  # 95000
        sig = self.strategy.check_signal("005930", trigger)
        # 코드: if current_price > record.trigger_price: return None
        # current_price == trigger_price → 조건 False → 신호 반환
        assert sig is not None

    def test_signal_below_trigger(self):
        """현재가 < 트리거가 → 신호 반환"""
        sig = self.strategy.check_signal("005930", 93_000)
        assert sig is not None
        assert isinstance(sig, CounterattackSignal)
        assert sig.stock_code == "005930"
        assert sig.current_price == 93_000

    def test_signal_fields(self):
        sig = self.strategy.check_signal("005930", 90_000)
        assert sig.stock_code == "005930"
        assert sig.stock_name == "삼성전자"
        assert sig.buy_price == 90_000
        assert sig.stop_loss_price == 100_000
        assert sig.counterattack_no == 1
        assert sig.drop_from_stop == pytest.approx(10.0)

    def test_buy_quantity_calculation(self):
        """buy_quantity = max(1, int(buy_amount / current_price))"""
        sig = self.strategy.check_signal("005930", 90_000)
        # base_amount=100_000, multiplier=1.0 → buy_amount=100_000
        expected_qty = max(1, int(100_000 / 90_000))
        assert sig.buy_quantity == expected_qty

    def test_amount_multiplier(self):
        cfg = CounterattackConfig(enabled=True, trigger_pct=5.0, amount_multiplier=2.0)
        strategy = CounterattackStrategy(cfg)
        strategy.register_stop("005930", "삼성전자", 100_000, 50_000)
        sig = strategy.check_signal("005930", 90_000)
        # buy_amount = 50_000 * 2.0 = 100_000
        qty = max(1, int(100_000 / 90_000))
        assert sig.buy_quantity == qty

    def test_no_pending_stock(self):
        """대기 없는 종목은 None"""
        sig = self.strategy.check_signal("999999", 50_000)
        assert sig is None

    def test_max_counterattacks_exceeded(self):
        """최대 반격 횟수 초과 시 None"""
        cfg = CounterattackConfig(enabled=True, trigger_pct=5.0, max_counterattacks=1)
        strategy = CounterattackStrategy(cfg)
        strategy.register_stop("005930", "삼성전자", 100_000, 100_000)
        strategy._pending["005930"].counterattack_count = 1
        sig = strategy.check_signal("005930", 90_000)
        assert sig is None

    def test_unlimited_max_counterattacks(self):
        """max_counterattacks=0 → 무제한, 여러 번 신호 가능"""
        cfg = CounterattackConfig(enabled=True, trigger_pct=5.0, max_counterattacks=0)
        strategy = CounterattackStrategy(cfg)
        strategy.register_stop("005930", "삼성전자", 100_000, 100_000)
        strategy._pending["005930"].counterattack_count = 999
        sig = strategy.check_signal("005930", 90_000)
        assert sig is not None


# ── execute_counterattack 테스트 ─────────────────────────────────────────────


class TestExecuteCounterattack:
    def setup_method(self):
        self.cfg = CounterattackConfig(
            enabled=True, trigger_pct=5.0, max_counterattacks=2, allow_restop=True
        )
        self.strategy = CounterattackStrategy(self.cfg)
        self.strategy.register_stop("005930", "삼성전자", 100_000, 100_000)

    def _make_signal(self, buy_price=90_000, no=1):
        return CounterattackSignal(
            stock_code="005930",
            stock_name="삼성전자",
            current_price=buy_price,
            buy_price=buy_price,
            buy_amount=buy_price,
            buy_quantity=1,
            stop_loss_price=100_000,
            drop_from_stop=10.0,
            counterattack_no=no,
        )

    def test_returns_true_on_success(self):
        sig = self._make_signal()
        result = self.strategy.execute_counterattack(sig)
        assert result is True

    def test_returns_false_when_no_record(self):
        sig = CounterattackSignal(
            stock_code="999999",
            stock_name="없는종목",
            current_price=50_000,
            buy_price=50_000,
            buy_amount=50_000,
            buy_quantity=1,
            stop_loss_price=60_000,
            drop_from_stop=5.0,
            counterattack_no=1,
        )
        result = self.strategy.execute_counterattack(sig)
        assert result is False

    def test_counterattack_count_increments(self):
        sig = self._make_signal()
        self.strategy.execute_counterattack(sig)
        assert self.strategy._pending["005930"].counterattack_count == 1

    def test_max_reached_removes_pending(self):
        """max=2 도달 시 pending 제거"""
        cfg = CounterattackConfig(enabled=True, trigger_pct=5.0, max_counterattacks=1)
        strategy = CounterattackStrategy(cfg)
        strategy.register_stop("005930", "삼성전자", 100_000, 100_000)
        sig = self._make_signal()
        strategy.execute_counterattack(sig)
        assert not strategy.is_pending("005930")

    def test_allow_restop_recalculates_trigger(self):
        """allow_restop=True → 다음 반격 트리거 재계산"""
        sig = self._make_signal(buy_price=90_000)
        self.strategy.execute_counterattack(sig)
        record = self.strategy._pending["005930"]
        expected_trigger = 90_000 * (1 - 5.0 / 100)
        assert record.trigger_price == pytest.approx(expected_trigger)
        assert record.stop_loss_price == 90_000

    def test_no_restop_does_not_recalculate(self):
        """allow_restop=False → 트리거 재계산 없음"""
        cfg = CounterattackConfig(
            enabled=True, trigger_pct=5.0, max_counterattacks=2, allow_restop=False
        )
        strategy = CounterattackStrategy(cfg)
        strategy.register_stop("005930", "삼성전자", 100_000, 100_000)
        original_trigger = strategy._pending["005930"].trigger_price

        sig = self._make_signal(buy_price=90_000)
        strategy.execute_counterattack(sig)
        # allow_restop=False 이므로 trigger_price 변경 없음
        assert strategy._pending["005930"].trigger_price == pytest.approx(original_trigger)


# ── cancel / is_pending 테스트 ────────────────────────────────────────────────


class TestCancelAndIsPending:
    def setup_method(self):
        cfg = CounterattackConfig(enabled=True)
        self.strategy = CounterattackStrategy(cfg)
        self.strategy.register_stop("005930", "삼성전자", 100_000, 100_000)

    def test_is_pending_true_after_register(self):
        assert self.strategy.is_pending("005930") is True

    def test_is_pending_false_for_unknown_stock(self):
        assert self.strategy.is_pending("999999") is False

    def test_cancel_removes_pending(self):
        self.strategy.cancel("005930")
        assert not self.strategy.is_pending("005930")

    def test_cancel_nonexistent_no_error(self):
        """없는 종목 cancel → 예외 없이 무시"""
        self.strategy.cancel("999999")  # no error

    def test_is_pending_false_after_cancel(self):
        self.strategy.cancel("005930")
        assert self.strategy.is_pending("005930") is False


# ── get_status 테스트 ────────────────────────────────────────────────────────


class TestGetStatus:
    def test_empty_status(self):
        cfg = CounterattackConfig(enabled=True, trigger_pct=3.0)
        strategy = CounterattackStrategy(cfg)
        status = strategy.get_status()
        assert status["config"]["enabled"] is True
        assert status["config"]["trigger_pct"] == 3.0
        assert status["pending"] == {}

    def test_status_with_pending(self):
        cfg = CounterattackConfig(enabled=True)
        strategy = CounterattackStrategy(cfg)
        strategy.register_stop("005930", "삼성전자", 70_000, 100_000)
        status = strategy.get_status()
        assert "005930" in status["pending"]
        rec = status["pending"]["005930"]
        assert rec["stock_name"] == "삼성전자"
        assert rec["stop_loss_price"] == 70_000
        assert rec["counterattack_count"] == 0
        assert "trigger_price" in rec
        assert "stop_time" in rec

    def test_status_config_fields(self):
        cfg = CounterattackConfig(
            enabled=True,
            trigger_pct=4.5,
            max_counterattacks=3,
            amount_multiplier=2.0,
            allow_restop=False,
        )
        strategy = CounterattackStrategy(cfg)
        status = strategy.get_status()
        c = status["config"]
        assert c["trigger_pct"] == 4.5
        assert c["max_counterattacks"] == 3
        assert c["amount_multiplier"] == 2.0
        assert c["allow_restop"] is False

    def test_status_multiple_stocks(self):
        cfg = CounterattackConfig(enabled=True)
        strategy = CounterattackStrategy(cfg)
        strategy.register_stop("005930", "삼성전자", 70_000, 100_000)
        strategy.register_stop("000660", "SK하이닉스", 50_000, 200_000)
        status = strategy.get_status()
        assert len(status["pending"]) == 2
        assert "005930" in status["pending"]
        assert "000660" in status["pending"]
