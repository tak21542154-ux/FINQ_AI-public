"""예약매매 차수 물타기(DCA)+절반매도+보유선+종가매도 로직 단위 테스트 (Fable5 구버전 이식)."""
from types import SimpleNamespace

from app.engine.scheduled_strategy_engine import (
    _dca_should_add, _weighted_avg, _check_exit_condition, _is_past_close_kst,
)


def _strat(**kw):
    """ScheduledStrategy 유사 객체 (필요 속성만)."""
    base = dict(
        id=1, dca_max_tiers=1, dca_drop_pct=0.0, dca_multiplier=1.0,
        dca_current_tier=1, dca_last_fill_price=0.0, entry_fill_price=0.0,
        take_profit_pct=999, stop_loss_pct=999, hold_line_pct=None,
        trailing_arm_pct=None, trailing_distance_pct=None,
    )
    base.update(kw)
    return SimpleNamespace(**base)


class TestHoldLine:
    def test_hold_line_replaces_stop_loss(self):
        # 보유선 -10% 설정: -5% 에서는 손절 안 함(버팀)
        s = _strat(entry_fill_price=10000, stop_loss_pct=3, hold_line_pct=10)
        assert _check_exit_condition(s, 9500, 10000) is None    # -5% → 보유
        # -10% 이하 → 하드 스탑
        assert _check_exit_condition(s, 9000, 10000) == "hold_line_stop"

    def test_stop_loss_when_no_hold_line(self):
        s = _strat(entry_fill_price=10000, stop_loss_pct=3, hold_line_pct=None)
        assert _check_exit_condition(s, 9600, 10000) == "stop_loss"   # -4% → 손절

    def test_take_profit_priority(self):
        s = _strat(entry_fill_price=10000, take_profit_pct=2, stop_loss_pct=3, hold_line_pct=10)
        assert _check_exit_condition(s, 10300, 10300) == "take_profit"


class TestCloseTime:
    def test_bad_format_returns_false(self):
        assert _is_past_close_kst("notatime") is False

    def test_returns_bool(self):
        assert isinstance(_is_past_close_kst("15:20"), bool)


class TestDcaShouldAdd:
    def test_disabled_when_single_tier(self):
        s = _strat(dca_max_tiers=1, dca_drop_pct=5, dca_last_fill_price=10000)
        assert _dca_should_add(s, 9000) is False

    def test_disabled_when_drop_pct_zero(self):
        s = _strat(dca_max_tiers=3, dca_drop_pct=0, dca_last_fill_price=10000)
        assert _dca_should_add(s, 8000) is False

    def test_triggers_on_drop(self):
        # 기준가 10000, 5% 하락 트리거 → 9500 이하에서 진입
        s = _strat(dca_max_tiers=3, dca_drop_pct=5, dca_current_tier=1, dca_last_fill_price=10000)
        assert _dca_should_add(s, 9500) is True
        assert _dca_should_add(s, 9600) is False

    def test_respects_max_tiers(self):
        # 이미 최대 차수 도달 → 추가 없음
        s = _strat(dca_max_tiers=3, dca_drop_pct=5, dca_current_tier=3, dca_last_fill_price=10000)
        assert _dca_should_add(s, 8000) is False

    def test_uses_entry_fill_price_when_no_last(self):
        s = _strat(dca_max_tiers=2, dca_drop_pct=10, dca_current_tier=1,
                   dca_last_fill_price=0, entry_fill_price=20000)
        assert _dca_should_add(s, 18000) is True   # 20000*0.9=18000
        assert _dca_should_add(s, 18100) is False


class TestWeightedAvg:
    def test_first_fill(self):
        assert _weighted_avg(0, 0, 10000, 5) == 10000

    def test_average_down(self):
        # 1차: 10주@10000, 2차: 10주@8000 → 평단 9000
        assert _weighted_avg(10000, 10, 8000, 10) == 9000

    def test_weighted_by_qty(self):
        # 1차: 10주@10000, 2차: 30주@6000 → (100000+180000)/40 = 7000
        assert _weighted_avg(10000, 10, 6000, 30) == 7000

    def test_multiplier_scenario(self):
        # 배수 2 시나리오: 1차 base@10000, 2차 2×base@9000 (수량 2배)
        # 1주@10000 + 2주@9000 → 28000/3 ≈ 9333.33
        avg = _weighted_avg(10000, 1, 9000, 2)
        assert abs(avg - 9333.333) < 0.01
