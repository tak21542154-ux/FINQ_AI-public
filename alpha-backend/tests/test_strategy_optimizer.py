"""
AI 전략 최적화기 단위 테스트

- OptimParams 기본값 검증
- BacktestScore 구조 검증
- 실 가격 데이터 없을 때 채점 거부(§178)
- _real_backtest 기본 동작
- AIStrategyOptimizer.optimize — 개선/롤백 케이스
- get_history 조회
"""
import os
import json
import tempfile
import pytest

from app.ai.strategy_optimizer import (
    OptimParams,
    BacktestScore,
    AIStrategyOptimizer,
    _simulate_backtest,
    _real_backtest,
    PARAM_GRID,
    PARAM_RANDOM_RANGES,
)


# ══════════════════════════════════════════════════════════════════════
# 데이터클래스 기본값 검증
# ══════════════════════════════════════════════════════════════════════

class TestOptimParams:
    def test_defaults(self):
        p = OptimParams()
        assert p.drop_rate == 5.0
        assert p.multiplier == 1.0
        assert p.max_rounds == 4
        assert p.target_rate == 5.0
        assert p.stop_loss == -20.0
        assert p.hold_ratio == 50.0
        assert p.split_count == 10

    def test_custom_values(self):
        p = OptimParams(drop_rate=3.0, target_rate=7.0, stop_loss=-15.0)
        assert p.drop_rate == 3.0
        assert p.target_rate == 7.0
        assert p.stop_loss == -15.0


class TestBacktestScore:
    def test_defaults(self):
        s = BacktestScore()
        assert s.sharpe_ratio == 0.0
        assert s.total_return_pct == 0.0
        assert s.win_rate == 0.0
        assert s.max_drawdown == 0.0
        assert s.total_trades == 0


# ══════════════════════════════════════════════════════════════════════
# §178 — 실 가격 데이터 없이는 점수를 만들지 않는다
# ══════════════════════════════════════════════════════════════════════

def _price_series(count: int = 60, base: float = 50000.0):
    """결정적 하락-반등 가격 시퀀스."""
    prices, price = [], base
    for i in range(count):
        if i % 10 == 5:
            price *= 0.94   # 6% 하락
        elif i % 10 in (6, 7, 8):
            price *= 1.02
        prices.append({"close": price})
    return prices


class TestNoFabricatedScores:
    """과거엔 `_heuristic_score` 가 실행된 적 없는 매매의 샤프·승률·수익률을
    `random.gauss` 로 만들어냈고, 그 값이 최적화 로그에 저장돼
    `/api/ai/optimization/history` 로 서빙되고 22:00 텔레그램으로 보고됐다."""

    def test_heuristic_score_is_gone(self):
        import app.ai.strategy_optimizer as mod

        assert not hasattr(mod, "_heuristic_score")

    def test_no_score_without_price_data(self):
        assert _simulate_backtest(OptimParams(), None) is None

    def test_no_score_for_empty_price_data(self):
        assert _real_backtest(OptimParams(), []) is None

    def test_no_score_when_close_field_missing(self):
        data = [{"open": 50000} for _ in range(10)]
        assert _real_backtest(OptimParams(), data) is None

    def test_scoring_is_deterministic(self):
        """난수였다면 같은 입력에도 값이 달라졌다."""
        a = _real_backtest(OptimParams(), _price_series())
        b = _real_backtest(OptimParams(), _price_series())
        assert a == b


# ══════════════════════════════════════════════════════════════════════
# _real_backtest — 가격 데이터 기반
# ══════════════════════════════════════════════════════════════════════

class TestRealBacktest:
    def _make_prices(self, count: int = 60, base: float = 50000.0):
        """단순 하락-반등 가격 시퀀스 생성"""
        prices = []
        price = base
        for i in range(count):
            # 3번마다 하락, 나머지는 소폭 상승
            if i % 10 == 5:
                price *= 0.94   # 6% 하락
            elif i % 10 in (6, 7, 8):
                price *= 1.02
            prices.append({"close": price})
        return prices

    def test_returns_backtest_score(self):
        p = OptimParams(drop_rate=5.0, target_rate=5.0, stop_loss=-15.0)
        data = self._make_prices()
        s = _real_backtest(p, data)
        assert isinstance(s, BacktestScore)



# ══════════════════════════════════════════════════════════════════════
# _simulate_backtest — 분기 검증
# ══════════════════════════════════════════════════════════════════════

class TestSimulateBacktest:
    def test_no_data_returns_none(self):
        assert _simulate_backtest(OptimParams(), None) is None

    def test_with_data_uses_real(self):
        p = OptimParams()
        data = [{"close": 50000 - i * 100} for i in range(30)]
        s = _simulate_backtest(p, data)
        assert isinstance(s, BacktestScore)


# ══════════════════════════════════════════════════════════════════════
# AIStrategyOptimizer — 핵심 기능
# ══════════════════════════════════════════════════════════════════════

@pytest.fixture
def optimizer(tmp_path):
    return AIStrategyOptimizer(log_dir=str(tmp_path / "optimizer_logs"))


class TestAIStrategyOptimizer:
    """★§178★ optimize() 는 이제 실 가격 데이터를 **요구**한다.
    없으면 백테스트를 수행하지 않고 available=False + 사유를 돌려주며,
    최적화 로그도 남기지 않는다(로그가 남으면 '수행됐다'는 인상을 준다)."""

    def test_refuses_without_price_data(self, optimizer):
        result = optimizer.optimize("no_data", {"drop_rate": 5.0})
        assert result["available"] is False
        assert "실 가격 데이터 없음" in result["reason"]
        assert result["improved"] is False

    def test_no_log_written_without_price_data(self, optimizer):
        optimizer.optimize("no_data", {}, grid_iter=3, random_iter=3)
        assert optimizer.get_history("no_data") == []

    def test_optimize_returns_dict(self, optimizer):
        result = optimizer.optimize(
            strategy_id="test_strat",
            current_params={"drop_rate": 5.0, "target_rate": 5.0},
            price_data=_price_series(),
        )
        assert result["available"] is True
        for k in ("improved", "params_before", "params_after",
                  "score_before", "score_after", "delta_sharpe", "method"):
            assert k in result

    def test_method_is_valid(self, optimizer):
        result = optimizer.optimize("s1", {}, price_data=_price_series())
        assert result["method"] in ("grid_search", "random_search")

    def test_params_before_contains_defaults(self, optimizer):
        result = optimizer.optimize("s1", {}, price_data=_price_series())
        pb = result["params_before"]
        assert "drop_rate" in pb
        assert "stop_loss" in pb

    def test_log_file_created(self, optimizer):
        result = optimizer.optimize(
            "log_test", {}, price_data=_price_series(), grid_iter=5, random_iter=5
        )
        assert result["log_path"]
        assert os.path.exists(result["log_path"])
        with open(result["log_path"], encoding="utf-8") as f:
            data = json.load(f)
        assert data["strategy_id"] == "log_test"

    def test_rollback_when_no_improvement(self, optimizer, monkeypatch):
        """개선 없을 때 params_after == params_before"""
        import app.ai.strategy_optimizer as mod

        def always_low(params, price_data=None):
            return BacktestScore(sharpe_ratio=0.01)

        monkeypatch.setattr(mod, "_simulate_backtest", always_low)
        cur = {"drop_rate": 5.0, "target_rate": 5.0}
        result = optimizer.optimize(
            "rollback_test", cur, price_data=_price_series(), grid_iter=5, random_iter=5
        )
        assert result["improved"] is False

    def test_get_history_empty(self, optimizer):
        assert optimizer.get_history() == []

    def test_get_history_after_optimize(self, optimizer):
        optimizer.optimize(
            "hist_strat", {}, price_data=_price_series(), grid_iter=5, random_iter=5
        )
        history = optimizer.get_history("hist_strat")
        assert len(history) >= 1
        assert history[0]["strategy_id"] == "hist_strat"

    def test_get_history_limit(self, optimizer):
        for i in range(5):
            optimizer.optimize(
                f"multi_{i}", {}, price_data=_price_series(), grid_iter=3, random_iter=3
            )
        assert len(optimizer.get_history(limit=2)) <= 2


# ══════════════════════════════════════════════════════════════════════
# PARAM_GRID / PARAM_RANDOM_RANGES 구조 검증
# ══════════════════════════════════════════════════════════════════════

class TestParamConstants:
    def test_param_grid_keys(self):
        expected = {"drop_rate", "multiplier", "max_rounds", "target_rate",
                    "stop_loss", "hold_ratio", "split_count"}
        assert set(PARAM_GRID.keys()) == expected

    def test_param_grid_values_nonempty(self):
        for key, vals in PARAM_GRID.items():
            assert len(vals) > 0, f"{key} 그리드 비어있음"

    def test_random_ranges_two_elements(self):
        for key, rng in PARAM_RANDOM_RANGES.items():
            assert len(rng) == 2, f"{key} 범위 길이 오류"
            assert rng[0] < rng[1], f"{key} 범위 역전"
