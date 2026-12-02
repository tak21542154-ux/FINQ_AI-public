"""
BuyStrategy + SellStrategy 단위 테스트

커버리지:
  BuyStrategy:
    - 초기화 / set_base_price / reset_stock / get_current_round
    - check_buy_signal: 기준가 없음 / 하락폭 미달 / 1차~다회차 매수신호
    - execute_buy: 회차 업데이트 확인
    - 최대 회차 도달 시 매수 불가
    - 연속매수금지 (consecutive_buy_block)
    - AI 모드 하락폭 자동 조정
    - get_status 구조 확인

  SellStrategy:
    - 초기화 / add_position / remove_position / get_position
    - add_position 추가 매수 → 평균단가 재계산
    - check_sell_signal: 포지션 없음 / 손절 / 보유선 초과 / 목표수익
    - 분할매도: 인터벌 / 단계별 수량 / 마지막 단계
    - execute_sell: 전량매도 / 분할매도 진행 / 완료 후 포지션 제거
    - get_status 구조 확인

모든 시간 의존성은 datetime 직접 주입으로 완전 격리.
"""

import pytest
from datetime import datetime, timedelta
from unittest.mock import patch

from app.engine.buy_strategy import BuyConfig, BuySignal, BuyStrategy
from app.engine.sell_strategy import (
    HoldingPosition,
    SellConfig,
    SellSignal,
    SellStrategy,
)


# ═══════════════════════════════════════════════════════════════
#  BuyStrategy 테스트
# ═══════════════════════════════════════════════════════════════

class TestBuyStrategyInit:
    """초기화 및 기본 설정 테스트"""

    def test_default_config(self):
        """기본 설정으로 인스턴스 생성"""
        cfg = BuyConfig()
        strategy = BuyStrategy(cfg)
        assert strategy.config is cfg
        assert len(strategy._buy_rounds) == 0
        assert len(strategy._base_prices) == 0
        assert len(strategy._last_buy_time) == 0

    def test_set_base_price(self):
        """기준가 설정 후 조회"""
        strategy = BuyStrategy(BuyConfig())
        strategy.set_base_price("005930", 70_000)
        assert strategy._base_prices["005930"] == 70_000.0

    def test_get_current_round_initial(self):
        """초기 회차는 0"""
        strategy = BuyStrategy(BuyConfig())
        assert strategy.get_current_round("005930") == 0

    def test_reset_stock_clears_state(self):
        """reset_stock 호출 후 해당 종목 상태 전부 제거"""
        strategy = BuyStrategy(BuyConfig(consecutive_buy_block=False))
        strategy.set_base_price("005930", 70_000)
        strategy._buy_rounds["005930"] = 2
        strategy._last_buy_time["005930"] = datetime.now()

        strategy.reset_stock("005930")

        assert "005930" not in strategy._buy_rounds
        assert "005930" not in strategy._base_prices
        assert "005930" not in strategy._last_buy_time

    def test_reset_nonexistent_stock_no_error(self):
        """존재하지 않는 종목 reset 해도 예외 없음"""
        strategy = BuyStrategy(BuyConfig())
        strategy.reset_stock("999999")  # 예외 없이 통과


class TestCheckBuySignal:
    """check_buy_signal 로직 테스트"""

    def _make_strategy(self, **kwargs) -> BuyStrategy:
        defaults = dict(
            drop_rates=[3.0, 5.0, 7.0, 10.0, 13.0],
            multipliers=[1.0, 1.5, 2.0, 3.0, 5.0],
            max_rounds=5,
            base_amount=100_000,
            ai_mode=False,
            consecutive_buy_block=False,
        )
        defaults.update(kwargs)
        cfg = BuyConfig(**defaults)
        return BuyStrategy(cfg)

    def test_no_base_price_returns_none(self):
        """기준가 없으면 None 반환"""
        strategy = self._make_strategy()
        result = strategy.check_buy_signal("005930", "삼성전자", 68_000)
        assert result is None

    def test_drop_below_threshold_returns_none(self):
        """하락폭이 임계값 미달이면 None"""
        strategy = self._make_strategy()
        strategy.set_base_price("005930", 70_000)
        # 1차 임계값 3.0% → 현재가 68,200 (하락폭 ~2.57%)
        result = strategy.check_buy_signal("005930", "삼성전자", 68_200)
        assert result is None

    def test_drop_meets_threshold_returns_signal(self):
        """하락폭 임계값 충족 시 BuySignal 반환"""
        strategy = self._make_strategy()
        strategy.set_base_price("005930", 70_000)
        # 현재가 67_800 → 하락폭 ~3.14% (1차 임계 3%)
        signal = strategy.check_buy_signal("005930", "삼성전자", 67_800)
        assert signal is not None
        assert isinstance(signal, BuySignal)
        assert signal.stock_code == "005930"
        assert signal.round_no == 1

    def test_buy_quantity_gt_zero(self):
        """매수 수량은 1 이상"""
        strategy = self._make_strategy()
        strategy.set_base_price("005930", 70_000)
        signal = strategy.check_buy_signal("005930", "삼성전자", 67_800)
        assert signal is not None
        assert signal.buy_quantity >= 1

    def test_buy_amount_matches_quantity_x_price(self):
        """매수 금액 = 수량 × 현재가"""
        strategy = self._make_strategy()
        strategy.set_base_price("005930", 70_000)
        signal = strategy.check_buy_signal("005930", "삼성전자", 67_800)
        assert signal is not None
        assert abs(signal.buy_amount - signal.buy_quantity * signal.current_price) < 1

    def test_second_round_higher_threshold(self):
        """2차 매수는 더 높은 하락폭이 필요"""
        strategy = self._make_strategy()
        strategy.set_base_price("005930", 70_000)
        signal1 = strategy.check_buy_signal("005930", "삼성전자", 67_800)
        strategy.execute_buy(signal1)  # 1차 완료

        # 2차 임계값 5.0% → 하락폭 ~3.14%는 미달
        result = strategy.check_buy_signal("005930", "삼성전자", 67_800)
        assert result is None

    def test_second_round_when_threshold_met(self):
        """2차 임계값 충족 시 2차 신호 반환"""
        strategy = self._make_strategy()
        strategy.set_base_price("005930", 70_000)
        signal1 = strategy.check_buy_signal("005930", "삼성전자", 67_800)
        strategy.execute_buy(signal1)

        # 5% 이상 하락
        signal2 = strategy.check_buy_signal("005930", "삼성전자", 66_200)
        assert signal2 is not None
        assert signal2.round_no == 2

    def test_second_round_multiplier_applied(self):
        """2차 매수금액 = base_amount × multipliers[1]"""
        strategy = self._make_strategy(base_amount=100_000, multipliers=[1.0, 1.5, 2.0, 3.0, 5.0])
        strategy.set_base_price("005930", 70_000)
        s1 = strategy.check_buy_signal("005930", "삼성전자", 67_800)
        strategy.execute_buy(s1)
        s2 = strategy.check_buy_signal("005930", "삼성전자", 66_200)
        assert s2 is not None
        # 2차 배수 1.5 → expected ~150,000원 (수량 기준으로 허용 오차 있음)
        expected_approx = 100_000 * 1.5
        assert abs(s2.buy_amount - expected_approx) < 50_000  # 너무 엄격하지 않게

    def test_max_rounds_blocks_further_buy(self):
        """max_rounds 도달 후 매수 불가"""
        strategy = self._make_strategy(max_rounds=2)
        strategy.set_base_price("005930", 70_000)

        prices = [67_800, 66_200]
        for price in prices:
            sig = strategy.check_buy_signal("005930", "삼성전자", price)
            if sig:
                strategy.execute_buy(sig)

        # 이제 max_rounds=2 도달 → None
        result = strategy.check_buy_signal("005930", "삼성전자", 62_000)
        assert result is None

    def test_drop_rate_recorded_in_signal(self):
        """신호에 실제 하락폭이 기록된다"""
        strategy = self._make_strategy()
        strategy.set_base_price("005930", 70_000)
        signal = strategy.check_buy_signal("005930", "삼성전자", 67_800)
        assert signal is not None
        # 하락폭 = (70000 - 67800) / 70000 * 100 ≈ 3.14
        assert abs(signal.drop_rate - 3.14) < 0.1

    def test_ai_mode_adjusts_threshold_down(self):
        """AI 모드에서 변동성이 높으면 임계값이 낮아진다 (더 일찍 매수)"""
        strategy_normal = self._make_strategy(ai_mode=False)
        strategy_ai = self._make_strategy(ai_mode=True)

        strategy_normal.set_base_price("005930", 70_000)
        strategy_ai.set_base_price("005930", 70_000)

        # 변동성 0.9 (높음) → AI 모드: 임계값 낮아짐 → 2.5% 하락에도 신호 발생 가능
        price = 68_230  # ~2.53% 하락 (정상 모드 3% 임계 미달)

        normal_sig = strategy_normal.check_buy_signal("005930", "삼성전자", price, volatility=0.9)
        ai_sig = strategy_ai.check_buy_signal("005930", "삼성전자", price, volatility=0.9)

        # AI 모드에서 더 낮은 가격이면 신호 발생
        assert normal_sig is None  # 정상 모드에서는 미달
        assert ai_sig is not None  # AI 모드에서 임계값 조정으로 통과


class TestConsecutiveBuyBlock:
    """연속매수금지 테스트"""

    def test_consecutive_buy_blocked_within_interval(self):
        """연속매수금지 활성 상태에서 인터벌 내 재매수 불가"""
        cfg = BuyConfig(
            drop_rates=[3.0, 5.0],
            multipliers=[1.0, 1.5],
            max_rounds=5,
            base_amount=100_000,
            ai_mode=False,
            consecutive_buy_block=True,
            consecutive_buy_interval=60,
        )
        strategy = BuyStrategy(cfg)
        strategy.set_base_price("005930", 70_000)

        sig1 = strategy.check_buy_signal("005930", "삼성전자", 67_800)
        assert sig1 is not None
        strategy.execute_buy(sig1)  # 1차 완료 (현재 시각 기록)

        # 즉시 2차 시도 → 인터벌 60초 미충족 → None
        sig2 = strategy.check_buy_signal("005930", "삼성전자", 66_000)
        assert sig2 is None

    def test_consecutive_buy_allowed_after_interval(self):
        """인터벌 경과 후 매수 허용"""
        cfg = BuyConfig(
            drop_rates=[3.0, 5.0],
            multipliers=[1.0, 1.5],
            max_rounds=5,
            base_amount=100_000,
            ai_mode=False,
            consecutive_buy_block=True,
            consecutive_buy_interval=60,
        )
        strategy = BuyStrategy(cfg)
        strategy.set_base_price("005930", 70_000)

        sig1 = strategy.check_buy_signal("005930", "삼성전자", 67_800)
        strategy.execute_buy(sig1)

        # 마지막 매수 시각을 61초 전으로 수동 조정
        strategy._last_buy_time["005930"] = datetime.now() - timedelta(seconds=61)

        sig2 = strategy.check_buy_signal("005930", "삼성전자", 66_000)
        assert sig2 is not None


class TestExecuteBuy:
    """execute_buy 테스트"""

    def test_execute_buy_increments_round(self):
        """execute_buy 후 회차가 1 증가"""
        strategy = BuyStrategy(BuyConfig(consecutive_buy_block=False))
        strategy.set_base_price("005930", 70_000)
        sig = strategy.check_buy_signal("005930", "삼성전자", 67_800)
        strategy.execute_buy(sig)
        assert strategy.get_current_round("005930") == 1

    def test_execute_buy_records_time(self):
        """execute_buy 후 마지막 매수 시각이 기록됨"""
        strategy = BuyStrategy(BuyConfig(consecutive_buy_block=False))
        strategy.set_base_price("005930", 70_000)
        sig = strategy.check_buy_signal("005930", "삼성전자", 67_800)
        strategy.execute_buy(sig)
        assert "005930" in strategy._last_buy_time

    def test_execute_buy_returns_true(self):
        """execute_buy는 True를 반환"""
        strategy = BuyStrategy(BuyConfig(consecutive_buy_block=False))
        strategy.set_base_price("005930", 70_000)
        sig = strategy.check_buy_signal("005930", "삼성전자", 67_800)
        result = strategy.execute_buy(sig)
        assert result is True


class TestBuyStrategyGetStatus:
    """get_status 테스트"""

    def test_get_status_structure(self):
        """get_status 딕셔너리 구조 확인"""
        strategy = BuyStrategy(BuyConfig(consecutive_buy_block=False))
        strategy.set_base_price("005930", 70_000)
        status = strategy.get_status()
        assert "config" in status
        assert "active_stocks" in status
        assert "max_rounds" in status["config"]
        assert "drop_rates" in status["config"]

    def test_get_status_includes_stock(self):
        """기준가 설정한 종목이 active_stocks에 포함됨"""
        strategy = BuyStrategy(BuyConfig(consecutive_buy_block=False))
        strategy.set_base_price("005930", 70_000)
        status = strategy.get_status()
        assert "005930" in status["active_stocks"]
        assert status["active_stocks"]["005930"]["base_price"] == 70_000


# ═══════════════════════════════════════════════════════════════
#  SellStrategy 테스트
# ═══════════════════════════════════════════════════════════════

class TestSellStrategyInit:
    """SellStrategy 초기화 테스트"""

    def test_initial_empty_state(self):
        """초기 상태는 포지션/분할/시각 모두 비어있음"""
        strategy = SellStrategy(SellConfig())
        assert len(strategy._positions) == 0
        assert len(strategy._split_progress) == 0
        assert len(strategy._last_split_sell) == 0

    def test_default_config_values(self):
        """기본 설정값 확인"""
        cfg = SellConfig()
        assert cfg.target_profit_pct == 2.0
        assert cfg.max_hold_minutes == 120
        assert cfg.stop_loss_pct == 5.0
        assert cfg.split_sell_count == 3


class TestAddPosition:
    """add_position 테스트"""

    def test_new_position_added(self):
        """신규 포지션 추가"""
        strategy = SellStrategy(SellConfig())
        strategy.add_position("005930", "삼성전자", 70_000, 10, 700_000, round_no=1)
        pos = strategy.get_position("005930")
        assert pos is not None
        assert pos.stock_code == "005930"
        assert pos.avg_price == 70_000
        assert pos.quantity == 10
        assert pos.total_cost == 700_000

    def test_add_position_recalculates_avg_price(self):
        """추가 매수 시 평균단가 재계산"""
        strategy = SellStrategy(SellConfig())
        strategy.add_position("005930", "삼성전자", 70_000, 10, 700_000)
        strategy.add_position("005930", "삼성전자", 66_000, 10, 660_000)  # 추가 매수

        pos = strategy.get_position("005930")
        # 평균단가 = (700,000 + 660,000) / 20 = 68,000
        assert pos.avg_price == pytest.approx(68_000.0, abs=1)
        assert pos.quantity == 20
        assert pos.total_cost == pytest.approx(1_360_000.0, abs=1)

    def test_get_position_none_for_unknown_code(self):
        """없는 종목코드는 None 반환"""
        strategy = SellStrategy(SellConfig())
        assert strategy.get_position("999999") is None

    def test_remove_position(self):
        """remove_position 후 포지션 삭제"""
        strategy = SellStrategy(SellConfig())
        strategy.add_position("005930", "삼성전자", 70_000, 10, 700_000)
        strategy.remove_position("005930")
        assert strategy.get_position("005930") is None


class TestCheckSellSignal:
    """check_sell_signal 로직 테스트"""

    def _make_strategy(self, **kwargs) -> SellStrategy:
        defaults = dict(
            target_profit_pct=2.0,
            max_hold_minutes=120,
            split_sell_interval=30,
            split_sell_count=3,
            stop_loss_pct=5.0,
        )
        defaults.update(kwargs)
        return SellStrategy(SellConfig(**defaults))

    def test_no_position_returns_none(self):
        """포지션 없으면 None"""
        strategy = self._make_strategy()
        result = strategy.check_sell_signal("005930", 68_000)
        assert result is None

    def test_stop_loss_triggered(self):
        """손절선(-5%) 초과 시 손절 신호"""
        strategy = self._make_strategy(stop_loss_pct=5.0)
        strategy.add_position("005930", "삼성전자", 70_000, 10, 700_000)
        # 현재가 66,400 → 손실 -5.14% (임계 -5.0% 초과)
        signal = strategy.check_sell_signal("005930", 66_400)
        assert signal is not None
        assert "손절" in signal.sell_reason
        assert signal.profit_pct < 0

    def test_hold_time_exceeded(self):
        """보유선 초과 시 강제 매도 신호"""
        strategy = self._make_strategy(max_hold_minutes=60)
        strategy.add_position("005930", "삼성전자", 70_000, 10, 700_000)
        # buy_time을 61분 전으로 수동 조정
        strategy._positions["005930"].buy_time = datetime.now() - timedelta(minutes=61)
        signal = strategy.check_sell_signal("005930", 70_000)
        assert signal is not None
        assert "보유선" in signal.sell_reason

    def test_target_profit_reached(self):
        """목표수익률 도달 시 분할매도 신호"""
        strategy = self._make_strategy(target_profit_pct=2.0, split_sell_interval=0)
        strategy.add_position("005930", "삼성전자", 70_000, 10, 700_000)
        # 현재가 71,400 → 수익률 +2.0%
        signal = strategy.check_sell_signal("005930", 71_400)
        assert signal is not None
        assert signal.is_split is True
        assert signal.split_step == 1

    def test_no_signal_when_below_all_thresholds(self):
        """모든 임계값 미달 → None"""
        strategy = self._make_strategy(
            target_profit_pct=2.0,
            max_hold_minutes=120,
            stop_loss_pct=5.0,
        )
        strategy.add_position("005930", "삼성전자", 70_000, 10, 700_000)
        # 현재가 70,500 → 수익률 +0.71% (임계 2% 미달)
        signal = strategy.check_sell_signal("005930", 70_500)
        assert signal is None

    def test_stop_loss_priority_over_hold_time(self):
        """손절이 보유선보다 우선 (손절 사유 반환)"""
        strategy = self._make_strategy(max_hold_minutes=1, stop_loss_pct=5.0)
        strategy.add_position("005930", "삼성전자", 70_000, 10, 700_000)
        strategy._positions["005930"].buy_time = datetime.now() - timedelta(minutes=5)
        # 현재가 66_400 → 손실 -5.14% + 보유선 초과 동시
        signal = strategy.check_sell_signal("005930", 66_400)
        assert signal is not None
        assert "손절" in signal.sell_reason  # 손절이 최우선

    def test_split_sell_interval_blocks_second_step(self):
        """분할매도 인터벌 내 재호출 → None"""
        strategy = self._make_strategy(target_profit_pct=2.0, split_sell_interval=30)
        strategy.add_position("005930", "삼성전자", 70_000, 10, 700_000)

        now = datetime.now()
        sig1 = strategy.check_sell_signal("005930", 71_400, now=now)
        assert sig1 is not None
        strategy.execute_sell(sig1)

        # 즉시 재호출 (인터벌 30초 미경과)
        sig2 = strategy.check_sell_signal("005930", 71_400, now=now + timedelta(seconds=5))
        assert sig2 is None

    def test_split_sell_allowed_after_interval(self):
        """인터벌 경과 후 다음 분할매도 허용"""
        strategy = self._make_strategy(target_profit_pct=2.0, split_sell_interval=30)
        strategy.add_position("005930", "삼성전자", 70_000, 12, 840_000)

        now = datetime.now()
        sig1 = strategy.check_sell_signal("005930", 71_400, now=now)
        strategy.execute_sell(sig1)

        sig2 = strategy.check_sell_signal("005930", 71_400, now=now + timedelta(seconds=31))
        assert sig2 is not None
        assert sig2.split_step == 2


class TestExecuteSell:
    """execute_sell 테스트"""

    def _make_strategy_with_position(self, qty: int = 10) -> SellStrategy:
        strategy = SellStrategy(SellConfig(
            target_profit_pct=2.0,
            split_sell_count=3,
            split_sell_interval=0,
            stop_loss_pct=5.0,
        ))
        strategy.add_position("005930", "삼성전자", 70_000, qty, 70_000 * qty)
        return strategy

    def test_stop_loss_removes_position(self):
        """손절 매도 후 포지션 제거"""
        strategy = self._make_strategy_with_position()
        sig = strategy.check_sell_signal("005930", 66_400)
        result = strategy.execute_sell(sig)
        assert result is True
        assert strategy.get_position("005930") is None

    def test_split_sell_reduces_quantity(self):
        """분할매도 후 보유 수량 감소"""
        strategy = self._make_strategy_with_position(qty=12)
        now = datetime.now()
        sig = strategy.check_sell_signal("005930", 71_400, now=now)
        strategy.execute_sell(sig)
        pos = strategy.get_position("005930")
        assert pos is not None
        assert pos.quantity < 12  # 일부 매도됨

    def test_split_sell_records_progress(self):
        """분할매도 진행 상태 기록"""
        strategy = self._make_strategy_with_position(qty=12)
        now = datetime.now()
        sig = strategy.check_sell_signal("005930", 71_400, now=now)
        strategy.execute_sell(sig)
        assert strategy._split_progress.get("005930", 0) == 1

    def test_full_split_sell_removes_position(self):
        """마지막 분할매도 완료 → 포지션 제거"""
        strategy = SellStrategy(SellConfig(
            target_profit_pct=2.0,
            split_sell_count=2,
            split_sell_interval=0,
            stop_loss_pct=5.0,
        ))
        strategy.add_position("005930", "삼성전자", 70_000, 4, 280_000)

        now = datetime.now()
        # 1차
        sig1 = strategy.check_sell_signal("005930", 71_400, now=now)
        strategy.execute_sell(sig1)
        # 2차 (즉시 허용)
        sig2 = strategy.check_sell_signal("005930", 71_400, now=now)
        if sig2 is None:
            # 강제로 last_split_sell 시간 당기기
            strategy._last_split_sell["005930"] = now - timedelta(seconds=1)
            sig2 = strategy.check_sell_signal("005930", 71_400, now=now)
        if sig2:
            strategy.execute_sell(sig2)
        # 포지션 제거 또는 수량 0
        pos = strategy.get_position("005930")
        assert pos is None or pos.quantity == 0

    def test_execute_sell_nonexistent_position_returns_false(self):
        """포지션 없는 종목 execute_sell → False"""
        strategy = SellStrategy(SellConfig())
        fake_signal = SellSignal(
            stock_code="999999",
            stock_name="없음",
            current_price=1000,
            avg_price=1000,
            quantity=1,
            profit_pct=0.0,
            sell_reason="테스트",
            is_split=False,
            split_step=1,
            split_total=1,
            sell_quantity=1,
        )
        result = strategy.execute_sell(fake_signal)
        assert result is False


class TestSellStrategyGetStatus:
    """get_status 테스트"""

    def test_get_status_structure(self):
        """get_status 구조 확인"""
        strategy = SellStrategy(SellConfig())
        strategy.add_position("005930", "삼성전자", 70_000, 10, 700_000)
        status = strategy.get_status()
        assert "positions" in status
        assert "config" in status
        assert "005930" in status["positions"]
        assert "target_profit_pct" in status["config"]

    def test_get_status_empty_positions(self):
        """포지션 없으면 positions 빈 딕셔너리"""
        strategy = SellStrategy(SellConfig())
        status = strategy.get_status()
        assert status["positions"] == {}

    def test_get_status_hold_minutes_non_negative(self):
        """보유시간은 0 이상"""
        strategy = SellStrategy(SellConfig())
        strategy.add_position("005930", "삼성전자", 70_000, 5, 350_000)
        status = strategy.get_status()
        assert status["positions"]["005930"]["hold_minutes"] >= 0
