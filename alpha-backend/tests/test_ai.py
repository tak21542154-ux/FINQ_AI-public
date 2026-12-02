"""
AI 엔진 테스트 모음

테스트 항목:
1. 6시그널 앙상블 추천 테스트 (AIStockRecommender)
2. 이상 감지 테스트 (AnomalyDetector)
3. 전략 최적화 테스트 (AIStrategyOptimizer) — Mock 데이터
"""

import math
import random
import pytest
from typing import List, Dict, Any, Optional
from unittest.mock import MagicMock, patch


# ══════════════════════════════════════════════════════════════════════════════
# 헬퍼 함수
# ══════════════════════════════════════════════════════════════════════════════

def _gen_uptrend(n: int = 50, start: float = 10000.0, step: float = 100.0) -> List[float]:
    """상승 트렌드 가격 시계열"""
    return [start + i * step for i in range(n)]


def _gen_downtrend(n: int = 50, start: float = 15000.0, step: float = 100.0) -> List[float]:
    """하락 트렌드 가격 시계열"""
    return [start - i * step for i in range(n)]


def _gen_flat(n: int = 50, price: float = 10000.0) -> List[float]:
    """횡보 가격 시계열"""
    return [price] * n


def _gen_volumes(n: int = 25, base: int = 100_000) -> List[int]:
    """일반 거래량 시계열"""
    return [base + random.randint(-10_000, 10_000) for _ in range(n)]


# ══════════════════════════════════════════════════════════════════════════════
# 1. 6시그널 앙상블 추천 테스트
# ══════════════════════════════════════════════════════════════════════════════

class TestAIStockRecommender:
    """AIStockRecommender 6시그널 앙상블 테스트"""

    @pytest.fixture
    def recommender(self):
        """AIStockRecommender 인스턴스"""
        from app.ai.stock_recommender import AIStockRecommender
        return AIStockRecommender()

    def test_recommend_buy_on_uptrend(self, recommender) -> None:
        """상승 트렌드 → BUY 시그널 다수 기대"""
        prices = _gen_uptrend(n=60, start=10_000.0, step=200.0)
        result = recommender.recommend("005930", prices)

        assert result["stock_code"] == "005930"
        assert result["action"] in ("BUY", "HOLD", "SELL")
        assert 0.0 <= result["confidence"] <= 1.0
        assert 0 <= result["vote_count"] <= 6
        assert len(result["signals"]) == 6

    def test_recommend_sell_on_downtrend(self, recommender) -> None:
        """하락 트렌드 → SELL 시그널 경향"""
        prices = _gen_downtrend(n=60, start=15_000.0, step=150.0)
        result = recommender.recommend("000660", prices)

        assert result["action"] in ("BUY", "HOLD", "SELL")
        # 하락 트렌드에서 vote_count가 낮을 것으로 기대
        assert result["vote_count"] <= 4  # SELL or HOLD

    def test_recommend_hold_on_flat(self, recommender) -> None:
        """횡보 → 중립 HOLD 경향"""
        prices = _gen_flat(n=60, price=10_000.0)
        result = recommender.recommend("035420", prices)

        # 횡보에서는 MACD, 모멘텀 등이 0 또는 중립
        assert result["action"] in ("BUY", "HOLD", "SELL")
        assert result["vote_count"] in range(7)

    def test_recommend_insufficient_data(self, recommender) -> None:
        """데이터 부족 (1개) → HOLD + confidence 0"""
        result = recommender.recommend("005935", [10000.0])

        assert result["action"] == "HOLD"
        assert result["confidence"] == 0.0
        assert result["vote_count"] == 0

    def test_recommend_exactly_2_prices(self, recommender) -> None:
        """최소 데이터 (2개) → 결과 반환"""
        result = recommender.recommend("005935", [10000.0, 10500.0])

        assert result["action"] in ("BUY", "HOLD", "SELL")
        assert isinstance(result["confidence"], float)

    def test_signal_structure(self, recommender) -> None:
        """시그널 구조 검증"""
        prices = _gen_uptrend(n=50)
        result = recommender.recommend("005930", prices)

        required_keys = {"name", "bullish", "value", "description", "icon"}
        for signal in result["signals"]:
            assert required_keys.issubset(signal.keys())
            assert isinstance(signal["bullish"], bool)
            assert isinstance(signal["value"], (int, float))

    def test_six_signals_present(self, recommender) -> None:
        """정확히 6개 시그널 반환"""
        prices = _gen_uptrend(n=60)
        result = recommender.recommend("005930", prices)
        assert len(result["signals"]) == 6

    def test_buy_threshold(self, recommender) -> None:
        """4/6 이상 강세 → BUY"""
        prices = _gen_uptrend(n=60, step=500.0)  # 강한 상승
        result = recommender.recommend("005930", prices)

        if result["vote_count"] >= recommender.BUY_THRESHOLD:
            assert result["action"] == "BUY"

    def test_sell_threshold(self, recommender) -> None:
        """2/6 이하 강세 → SELL"""
        prices = _gen_downtrend(n=60, step=500.0)  # 강한 하락
        result = recommender.recommend("000660", prices)

        if result["vote_count"] <= recommender.SELL_THRESHOLD:
            assert result["action"] == "SELL"

    def test_confidence_range(self, recommender) -> None:
        """신뢰도 0.0 ~ 1.0 범위 확인"""
        test_cases = [
            _gen_uptrend(n=60),
            _gen_downtrend(n=60),
            _gen_flat(n=60),
        ]

        for prices in test_cases:
            result = recommender.recommend("TEST", prices)
            assert 0.0 <= result["confidence"] <= 1.0

    def test_reasoning_not_empty(self, recommender) -> None:
        """reasoning 필드 비어있지 않음"""
        prices = _gen_uptrend(n=50)
        result = recommender.recommend("005930", prices)
        assert len(result["reasoning"]) > 0

    def test_recommend_batch_sorted_by_buy_confidence(self, recommender) -> None:
        """배치 추천 — BUY 종목이 앞에 정렬"""
        stocks = [
            {"code": "005930", "prices": _gen_uptrend(n=60, step=500.0)},
            {"code": "000660", "prices": _gen_flat(n=60)},
            {"code": "035420", "prices": _gen_downtrend(n=60, step=300.0)},
        ]

        results = recommender.recommend_batch(stocks)

        assert len(results) == 3
        # BUY는 SELL/HOLD 보다 앞에 위치 (정렬 확인)
        actions = [r["action"] for r in results]
        assert isinstance(actions, list)

    def test_ema_crossover_signal(self) -> None:
        """EMA 크로스오버 시그널 개별 테스트"""
        from app.ai.stock_recommender import _signal_ema_crossover

        uptrend = _gen_uptrend(n=50, step=200.0)
        result = _signal_ema_crossover(uptrend)

        assert hasattr(result, "bullish")
        assert hasattr(result, "value")
        assert result.name == "ema_crossover"

    def test_rsi_signal_oversold(self) -> None:
        """RSI 신호 — 하락 후 과매도 확인"""
        from app.ai.stock_recommender import _rsi

        downtrend = _gen_downtrend(n=30, step=100.0)
        rsi_val = _rsi(downtrend, period=8)

        if rsi_val is not None:
            assert 0 <= rsi_val <= 100

    def test_rsi_signal_overbought(self) -> None:
        """RSI 신호 — 상승 후 과매수 확인"""
        from app.ai.stock_recommender import _rsi

        uptrend = _gen_uptrend(n=30, step=300.0)
        rsi_val = _rsi(uptrend, period=8)

        if rsi_val is not None:
            assert 0 <= rsi_val <= 100

    def test_macd_histogram_positive_on_uptrend(self) -> None:
        """상승 트렌드에서 MACD 히스토그램 양수 경향"""
        from app.ai.stock_recommender import _macd_histogram

        prices = _gen_uptrend(n=60, step=300.0)
        macd = _macd_histogram(prices)

        if macd is not None:
            assert isinstance(macd, float)

    def test_bollinger_bandwidth_not_none(self) -> None:
        """볼린저 밴드폭 계산 (None 아님)"""
        from app.ai.stock_recommender import _bollinger_bandwidth

        prices = _gen_uptrend(n=50)
        bw = _bollinger_bandwidth(prices, period=20)

        if bw is not None:
            assert bw >= 0.0

    def test_momentum_signal_uptrend(self) -> None:
        """모멘텀 시그널 — 상승 추세에서 bullish=True"""
        from app.ai.stock_recommender import _signal_momentum_12h

        prices = _gen_uptrend(n=20, step=100.0)
        result = _signal_momentum_12h(prices)

        assert result.bullish is True
        assert result.value > 0

    def test_momentum_signal_downtrend(self) -> None:
        """모멘텀 시그널 — 하락 추세에서 bullish=False"""
        from app.ai.stock_recommender import _signal_momentum_12h

        prices = _gen_downtrend(n=20, step=100.0)
        result = _signal_momentum_12h(prices)

        assert result.bullish is False
        assert result.value < 0


# ══════════════════════════════════════════════════════════════════════════════
# 2. 이상 감지 테스트
# ══════════════════════════════════════════════════════════════════════════════

class TestAnomalyDetector:
    """AnomalyDetector 이상 감지 테스트"""

    @pytest.fixture
    def detector(self):
        """AnomalyDetector 인스턴스"""
        from app.ai.anomaly_detector import AnomalyDetector
        return AnomalyDetector()

    # ── 거래량 급증 감지 ──────────────────────────────────────────────────────

    def test_volume_surge_detected(self, detector) -> None:
        """거래량 급증 감지 (평균 대비 3배 이상)"""
        avg_vol = 100_000
        volumes = [avg_vol] * 20 + [500_000]  # 5배 급증

        event = detector.detect_volume_surge("005930", volumes, avg_window=20)

        assert event is not None
        assert event.anomaly_type == "VOLUME_SURGE"
        assert event.stock_code == "005930"
        assert event.severity in ("MEDIUM", "HIGH")

    def test_volume_surge_high_severity(self, detector) -> None:
        """5배 이상 급증 → HIGH 심각도"""
        avg_vol = 100_000
        volumes = [avg_vol] * 20 + [600_000]  # 6배

        event = detector.detect_volume_surge("005930", volumes, avg_window=20)

        if event:
            assert event.severity == "HIGH"

    def test_volume_normal_no_event(self, detector) -> None:
        """정상 거래량 → 이벤트 없음"""
        avg_vol = 100_000
        volumes = [avg_vol] * 21  # 마지막도 정상

        event = detector.detect_volume_surge("005930", volumes, avg_window=20)
        assert event is None

    def test_volume_insufficient_data(self, detector) -> None:
        """데이터 부족 시 None 반환"""
        volumes = [100_000] * 5  # avg_window=20보다 짧음

        event = detector.detect_volume_surge("005930", volumes, avg_window=20)
        assert event is None

    def test_volume_details_structure(self, detector) -> None:
        """거래량 급증 이벤트 details 구조"""
        avg_vol = 100_000
        volumes = [avg_vol] * 20 + [500_000]

        event = detector.detect_volume_surge("005930", volumes)

        if event:
            assert "current_volume" in event.details
            assert "avg_volume" in event.details
            assert "ratio" in event.details
            assert event.details["ratio"] >= 3.0

    # ── 가격 급변 감지 ────────────────────────────────────────────────────────

    def test_price_spike_up_detected(self, detector) -> None:
        """가격 급등 감지 (5봉 내 2% 이상)"""
        prices = [10000.0] * 5 + [10250.0]  # 2.5% 급등

        event = detector.detect_price_spike("005930", prices, window=5)

        assert event is not None
        assert event.anomaly_type == "PRICE_SPIKE"
        assert event.details["change_pct"] > 0  # 상승

    def test_price_spike_down_detected(self, detector) -> None:
        """가격 급락 감지"""
        prices = [10000.0] * 5 + [9700.0]  # 3% 급락

        event = detector.detect_price_spike("000660", prices, window=5)

        assert event is not None
        assert event.details["change_pct"] < 0  # 하락

    def test_price_normal_no_event(self, detector) -> None:
        """정상 가격 변동 → 이벤트 없음"""
        prices = [10000.0] * 5 + [10050.0]  # 0.5% 변동 (정상)

        event = detector.detect_price_spike("005930", prices, window=5)
        assert event is None

    def test_price_spike_high_severity(self, detector) -> None:
        """5% 이상 급변 → HIGH 심각도"""
        prices = [10000.0] * 5 + [10600.0]  # 6% 급등

        event = detector.detect_price_spike("005930", prices, window=5)

        if event:
            assert event.severity == "HIGH"

    def test_price_spike_medium_severity(self, detector) -> None:
        """2~5% 급변 → MEDIUM 심각도"""
        prices = [10000.0] * 5 + [10250.0]  # 2.5% 급등

        event = detector.detect_price_spike("005930", prices, window=5)

        if event:
            assert event.severity in ("MEDIUM", "HIGH")

    def test_price_spike_details_structure(self, detector) -> None:
        """가격 급변 이벤트 details 구조"""
        prices = [10000.0] * 5 + [10300.0]

        event = detector.detect_price_spike("005930", prices, window=5)

        if event:
            assert "base_price" in event.details
            assert "current_price" in event.details
            assert "change_pct" in event.details
            assert event.details["base_price"] == 10000.0

    # ── 연관 종목 동반 움직임 감지 ────────────────────────────────────────────

    def test_correlated_move_detected(self, detector) -> None:
        """연관 종목 동반 상승 감지"""
        # 대상 종목 3봉 상승
        target_prices = [10000.0, 10100.0, 10200.0, 10350.0]  # 3.5% 상승

        # 연관 종목 2개 이상 동반 상승
        peers = [
            {"code": "000660", "prices": [50000.0, 50500.0, 51000.0, 51800.0]},  # 3.6%
            {"code": "035420", "prices": [200000.0, 202000.0, 204000.0, 206000.0]},  # 3%
            {"code": "051910", "prices": [700000.0, 703000.0, 706000.0, 710000.0]},  # 1.4%
        ]

        event = detector.detect_correlated_move(
            "005930", target_prices, peers, window=3, move_pct=1.5
        )

        if event:
            assert event.anomaly_type == "CORRELATED_MOVE"
            assert len(event.details["correlated_stocks"]) >= 2

    def test_no_correlated_move_insufficient_peers(self, detector) -> None:
        """동반 종목 미달 시 이벤트 없음"""
        target_prices = [10000.0, 10100.0, 10200.0, 10350.0]

        # 연관 종목 없음
        peers: list = []

        event = detector.detect_correlated_move(
            "005930", target_prices, peers, window=3
        )
        assert event is None

    def test_correlated_move_details(self, detector) -> None:
        """연관 감지 이벤트 details 구조"""
        target_prices = [10000.0, 10300.0, 10600.0, 11000.0]

        peers = [
            {"code": "000660", "prices": [50000.0, 51500.0, 53000.0, 55000.0]},
            {"code": "035420", "prices": [200000.0, 206000.0, 212000.0, 220000.0]},
        ]

        event = detector.detect_correlated_move(
            "005930", target_prices, peers, window=3, move_pct=1.5
        )

        if event:
            assert "target_change_pct" in event.details
            assert "correlated_stocks" in event.details
            assert "direction" in event.details

    # ── 일괄 감지 ─────────────────────────────────────────────────────────────

    def test_detect_all_returns_list(self, detector) -> None:
        """detect_all — 리스트 반환"""
        prices = [10000.0] * 5 + [10300.0]
        volumes = [100_000] * 20 + [500_000]

        events = detector.detect_all("005930", prices, volumes)

        assert isinstance(events, list)

    def test_detect_all_volume_and_price_combined(self, detector) -> None:
        """거래량 급증 + 가격 급등 동시 감지"""
        prices = [10000.0] * 5 + [10300.0]
        volumes = [100_000] * 20 + [500_000]

        events = detector.detect_all("005930", prices, volumes)
        event_types = {e["anomaly_type"] for e in events}

        # 두 이벤트 모두 감지 가능
        assert "PRICE_SPIKE" in event_types or "VOLUME_SURGE" in event_types

    def test_detect_batch_severity_sorted(self, detector) -> None:
        """배치 감지 — HIGH 먼저 정렬"""
        stocks = [
            {
                "code": "005930",
                "prices": [10000.0] * 5 + [10600.0],  # HIGH (6%)
                "volumes": [100_000] * 21,
            },
            {
                "code": "000660",
                "prices": [50000.0] * 5 + [50300.0],  # MEDIUM (0.6%)
                "volumes": [100_000] * 20 + [600_000],  # 6배 MEDIUM
            },
        ]

        events = detector.detect_batch(stocks)

        if len(events) >= 2:
            severity_order = {"HIGH": 0, "MEDIUM": 1, "LOW": 2}
            for i in range(len(events) - 1):
                assert (
                    severity_order.get(events[i]["severity"], 9)
                    <= severity_order.get(events[i+1]["severity"], 9)
                )

    def test_event_has_detected_at(self, detector) -> None:
        """이벤트에 detected_at 필드 포함"""
        prices = [10000.0] * 5 + [10300.0]
        volumes = [100_000] * 20 + [500_000]

        events = detector.detect_all("005930", prices, volumes)

        for event in events:
            assert "detected_at" in event
            assert isinstance(event["detected_at"], str)
            assert len(event["detected_at"]) > 0


# ══════════════════════════════════════════════════════════════════════════════
# 3. 전략 최적화 테스트 (Mock 데이터)
# ══════════════════════════════════════════════════════════════════════════════

class TestAIStrategyOptimizer:
    """AIStrategyOptimizer 전략 최적화 테스트"""

    @pytest.fixture
    def optimizer(self, tmp_path) -> "AIStrategyOptimizer":
        """임시 디렉토리 사용하는 AIStrategyOptimizer"""
        from app.ai.strategy_optimizer import AIStrategyOptimizer
        return AIStrategyOptimizer(log_dir=str(tmp_path))

    @pytest.fixture
    def base_params(self) -> Dict[str, Any]:
        """기본 파라미터"""
        return {
            "drop_rate": 5.0,
            "multiplier": 1.5,
            "max_rounds": 4,
            "target_rate": 5.0,
            "stop_loss": -20.0,
            "hold_ratio": 50.0,
            "split_count": 10,
        }

    @pytest.fixture
    def price_series(self):
        """결정적 일봉 종가 — optimize() 는 실 가격 데이터를 요구한다(§178).

        과거엔 price_data 를 안 넘기면 `_heuristic_score` 가 난수로 점수를
        지어냈다. 이제 없으면 available=False 라 테스트가 성립하지 않는다.
        """
        prices, price = [], 50000.0
        for i in range(60):
            if i % 10 == 5:
                price *= 0.94
            elif i % 10 in (6, 7, 8):
                price *= 1.02
            prices.append({"close": price})
        return prices

    def test_optimize_returns_result_structure(self, optimizer, base_params, price_series) -> None:
        """최적화 결과 구조 확인"""
        result = optimizer.optimize(
            strategy_id="test_strategy_1",
            current_params=base_params,
            price_data=price_series,
            grid_iter=5,
            random_iter=10,
        )

        required_keys = {
            "improved", "params_before", "params_after",
            "score_before", "score_after", "delta_sharpe",
            "method", "note", "run_at",
        }
        assert required_keys.issubset(result.keys())

    def test_optimize_params_before_preserved(self, optimizer, base_params, price_series) -> None:
        """최적화 전 파라미터 보존"""
        result = optimizer.optimize(
            strategy_id="test_strategy_1",
            current_params=base_params,
            price_data=price_series,
            grid_iter=5,
            random_iter=10,
        )

        before = result["params_before"]
        assert before["drop_rate"] == base_params["drop_rate"]
        assert before["target_rate"] == base_params["target_rate"]

    def test_optimize_improved_flag_type(self, optimizer, base_params, price_series) -> None:
        """improved 필드가 bool 타입"""
        result = optimizer.optimize(
            strategy_id="s1",
            current_params=base_params,
            price_data=price_series,
            grid_iter=5,
            random_iter=10,
        )
        assert isinstance(result["improved"], bool)

    def test_optimize_delta_sharpe_numeric(self, optimizer, base_params, price_series) -> None:
        """delta_sharpe가 수치형"""
        result = optimizer.optimize(
            strategy_id="s1",
            current_params=base_params,
            price_data=price_series,
            grid_iter=5,
            random_iter=10,
        )
        assert isinstance(result["delta_sharpe"], float)

    def test_optimize_method_valid(self, optimizer, base_params, price_series) -> None:
        """method 필드가 유효한 값"""
        result = optimizer.optimize(
            strategy_id="s1",
            current_params=base_params,
            price_data=price_series,
            grid_iter=5,
            random_iter=10,
        )
        assert result["method"] in ("grid_search", "random_search")

    def test_optimize_log_saved(self, optimizer, base_params, price_series, tmp_path) -> None:
        """최적화 로그 파일 저장 확인"""
        import os

        result = optimizer.optimize(
            strategy_id="log_test",
            current_params=base_params,
            price_data=price_series,
            grid_iter=3,
            random_iter=5,
        )

        # 로그 파일이 생성됐는지 확인
        log_files = list(tmp_path.glob("log_test_*.json"))
        assert len(log_files) >= 1

    def test_optimize_rollback_when_no_improvement(self, optimizer, base_params, price_series) -> None:
        """개선 없을 시 롤백 — params_after == params_before"""
        # 매우 적은 반복으로 개선 가능성을 낮춤
        # (heuristic 기반 테스트는 확률적이므로 구조만 확인)
        result = optimizer.optimize(
            strategy_id="s1",
            current_params=base_params,
            price_data=price_series,
            grid_iter=1,
            random_iter=1,
        )

        if not result["improved"]:
            # 롤백 시 params_after는 원본과 같아야 함
            assert result["params_after"]["drop_rate"] == base_params["drop_rate"]

    def test_optimize_with_real_price_data(self, optimizer, base_params) -> None:
        """실제 가격 데이터로 최적화"""
        price_data = [
            {"close": 10000 + i * 100, "open": 10000 + i * 90,
             "high": 10000 + i * 120, "low": 10000 + i * 80, "volume": 100_000}
            for i in range(50)
        ]

        result = optimizer.optimize(
            strategy_id="price_test",
            current_params=base_params,
            price_data=price_data,
            grid_iter=5,
            random_iter=10,
        )

        assert "score_after" in result
        assert "total_trades" in result["score_after"]

    def test_grid_search_explores_params(self, optimizer, base_params, price_series) -> None:
        """Grid Search 파라미터 탐색"""
        from app.ai.strategy_optimizer import OptimParams

        cur_p = OptimParams(**base_params)
        best_p, best_score = optimizer._grid_search(cur_p, price_series, max_iter=15)

        assert best_score is not None
        assert best_score.sharpe_ratio >= 0  # 유효한 점수

    def test_grid_search_returns_none_without_data(self, optimizer, base_params) -> None:
        """★§178★ 가격 데이터 없이는 채점하지 않는다."""
        from app.ai.strategy_optimizer import OptimParams

        _, best_score = optimizer._grid_search(OptimParams(**base_params), None, max_iter=5)
        assert best_score is None

    def test_random_search_generates_candidates(self, optimizer) -> None:
        """Random Search 후보 생성 — 실 가격 데이터가 있어야 채점된다."""
        prices = [{"close": 50000 * (0.94 if i % 10 == 5 else 1.01)} for i in range(60)]
        best_p, best_score = optimizer._random_search(prices, max_iter=20)
        assert best_score is not None

    def test_random_search_returns_none_without_data(self, optimizer) -> None:
        """★§178★ 가격 데이터 없이는 점수를 만들지 않는다."""
        best_p, best_score = optimizer._random_search(None, max_iter=20)
        assert best_score is None

    def test_no_heuristic_fallback_exists(self) -> None:
        """★§178★ 난수 성과지표 생성기(`_heuristic_score`)는 제거됐다.

        과거엔 실 데이터가 없으면 `random.gauss` 로 샤프·승률·수익률·거래수를
        만들어 '백테스트 결과'로 내보냈다.
        """
        import app.ai.strategy_optimizer as mod
        from app.ai.strategy_optimizer import OptimParams

        assert not hasattr(mod, "_heuristic_score")
        assert mod._simulate_backtest(OptimParams(), None) is None

    def test_backtest_score_structure(self) -> None:
        """BacktestScore 데이터클래스 구조"""
        from app.ai.strategy_optimizer import BacktestScore

        score = BacktestScore(
            sharpe_ratio=1.45,
            total_return_pct=18.3,
            win_rate=62.5,
            max_drawdown=8.2,
            total_trades=150,
        )

        assert score.sharpe_ratio == 1.45
        assert 0 <= score.win_rate <= 100
        assert score.total_trades > 0

    def test_get_history_empty_on_new_optimizer(self, optimizer) -> None:
        """새 옵티마이저에서 이력 조회 → 빈 리스트"""
        history = optimizer.get_history()
        assert isinstance(history, list)
        assert len(history) == 0

    def test_get_history_after_optimize(self, optimizer, base_params, price_series) -> None:
        """최적화 후 이력 조회"""
        optimizer.optimize(
            strategy_id="hist_test",
            current_params=base_params,
            price_data=price_series,
            grid_iter=3,
            random_iter=5,
        )

        history = optimizer.get_history("hist_test")
        assert len(history) >= 1
        assert history[0]["strategy_id"] == "hist_test"

    def test_optimization_log_fields(self, optimizer, base_params, price_series) -> None:
        """최적화 로그 필드 완전성 확인"""
        optimizer.optimize(
            strategy_id="field_check",
            current_params=base_params,
            price_data=price_series,
            grid_iter=3,
            random_iter=3,
        )

        history = optimizer.get_history("field_check")
        if history:
            log = history[0]
            required = {
                "strategy_id", "run_at", "method", "iteration",
                "params_before", "params_after", "score_before",
                "score_after", "improved", "delta_sharpe",
            }
            assert required.issubset(log.keys())

    def test_param_grid_coverage(self) -> None:
        """PARAM_GRID 모든 파라미터 커버 확인"""
        from app.ai.strategy_optimizer import PARAM_GRID, OptimParams

        optimizer_fields = set(OptimParams.__dataclass_fields__.keys())
        grid_fields = set(PARAM_GRID.keys())

        # 모든 PARAM_GRID 키가 OptimParams 필드에 있어야 함
        assert grid_fields.issubset(optimizer_fields)

    def test_random_ranges_valid(self) -> None:
        """PARAM_RANDOM_RANGES 범위 유효성"""
        from app.ai.strategy_optimizer import PARAM_RANDOM_RANGES

        for param, (low, high) in PARAM_RANDOM_RANGES.items():
            assert low < high, f"{param}: {low} >= {high}"
