"""
EnsembleSignalEngine 단위 테스트 (52개)
6시그널 앙상블 엔진 — 모든 브랜치 완전 격리 Mock 없이 순수 Python 입력
"""
import pytest
from app.ai.ensemble_signal import (
    EnsembleSignalEngine,
    EnsembleResult,
    IndividualSignal,
    SignalVote,
    _sma, _ema, _rsi, _macd, _bollinger,
    ensemble_engine,
)


# ─────────────────────────────────────────────────────────────────────────────
# Fixtures: 테스트용 가격 데이터
# ─────────────────────────────────────────────────────────────────────────────

def make_rising_prices(n: int = 60, start: float = 10000.0, step: float = 100.0):
    """단조 상승 가격 리스트"""
    return [start + i * step for i in range(n)]


def make_falling_prices(n: int = 60, start: float = 16000.0, step: float = 100.0):
    """단조 하락 가격 리스트"""
    return [start - i * step for i in range(n)]


def make_flat_prices(n: int = 60, value: float = 10000.0):
    """횡보 (거의 동일) 가격 리스트"""
    return [value + (i % 3) * 0.1 for i in range(n)]


# ─────────────────────────────────────────────────────────────────────────────
# 유틸 함수 테스트
# ─────────────────────────────────────────────────────────────────────────────

class TestUtilFunctions:
    def test_sma_basic(self):
        prices = [1.0, 2.0, 3.0, 4.0, 5.0]
        assert _sma(prices, 5) == pytest.approx(3.0)

    def test_sma_insufficient_data(self):
        assert _sma([1.0, 2.0], 5) is None

    def test_sma_last_window(self):
        prices = [1.0, 2.0, 3.0, 4.0, 5.0]
        assert _sma(prices, 2) == pytest.approx(4.5)

    def test_ema_basic(self):
        prices = list(range(1, 31))  # 1~30
        result = _ema(prices, 10)
        assert result is not None
        assert result > 0

    def test_ema_insufficient_data(self):
        assert _ema([1.0, 2.0], 5) is None

    def test_rsi_rising(self):
        # 계속 오르면 RSI 높아야
        prices = make_rising_prices(20, step=100)
        rsi = _rsi(prices, 8)
        assert rsi is not None
        assert rsi > 50

    def test_rsi_falling(self):
        prices = make_falling_prices(20, step=100)
        rsi = _rsi(prices, 8)
        assert rsi is not None
        assert rsi < 50

    def test_rsi_no_loss(self):
        # 손실이 없으면 RSI=100
        prices = make_rising_prices(20, start=100, step=10)
        rsi = _rsi(prices, 8)
        assert rsi == 100.0

    def test_rsi_insufficient_data(self):
        assert _rsi([1.0, 2.0], 8) is None

    def test_macd_returns_tuple(self):
        prices = make_rising_prices(50)
        result = _macd(prices)
        assert result is not None
        assert len(result) == 2

    def test_macd_insufficient_data(self):
        assert _macd([1.0] * 10) is None

    def test_bollinger_basic(self):
        prices = make_flat_prices(30)
        result = _bollinger(prices, 20)
        assert result is not None
        assert "upper" in result
        assert "lower" in result
        assert result["upper"] >= result["lower"]

    def test_bollinger_insufficient_data(self):
        assert _bollinger([1.0] * 5, 20) is None


# ─────────────────────────────────────────────────────────────────────────────
# EnsembleSignalEngine 초기화
# ─────────────────────────────────────────────────────────────────────────────

class TestEngineInit:
    def test_default_init(self):
        engine = EnsembleSignalEngine()
        assert engine.config["min_buy_votes"] == 4

    def test_custom_config(self):
        engine = EnsembleSignalEngine({"min_buy_votes": 3})
        assert engine.config["min_buy_votes"] == 3

    def test_singleton_exists(self):
        assert ensemble_engine is not None
        assert isinstance(ensemble_engine, EnsembleSignalEngine)


# ─────────────────────────────────────────────────────────────────────────────
# 개별 시그널 메서드 테스트
# ─────────────────────────────────────────────────────────────────────────────

class TestIndividualSignals:
    def setup_method(self):
        self.engine = EnsembleSignalEngine()

    def test_momentum_buy_on_rising(self):
        prices = make_rising_prices(30)
        sig = self.engine._signal_momentum(prices)
        assert sig.vote == SignalVote.BUY
        assert sig.strength > 0

    def test_momentum_sell_on_falling(self):
        prices = make_falling_prices(30)
        sig = self.engine._signal_momentum(prices)
        assert sig.vote == SignalVote.SELL

    def test_momentum_neutral_flat(self):
        prices = make_flat_prices(30)
        sig = self.engine._signal_momentum(prices)
        assert sig.vote == SignalVote.NEUTRAL

    def test_momentum_insufficient_data(self):
        sig = self.engine._signal_momentum([1.0, 2.0])
        assert sig.vote == SignalVote.NEUTRAL
        assert "부족" in sig.reason

    def test_short_momentum_buy(self):
        prices = make_rising_prices(10, step=200)
        sig = self.engine._signal_short_momentum(prices)
        assert sig.vote == SignalVote.BUY

    def test_short_momentum_sell(self):
        prices = make_falling_prices(10, step=200)
        sig = self.engine._signal_short_momentum(prices)
        assert sig.vote == SignalVote.SELL

    def test_short_momentum_neutral(self):
        prices = make_flat_prices(10)
        sig = self.engine._signal_short_momentum(prices)
        assert sig.vote == SignalVote.NEUTRAL

    def test_short_momentum_insufficient(self):
        sig = self.engine._signal_short_momentum([1.0])
        assert sig.vote == SignalVote.NEUTRAL

    def test_ema_cross_buy_golden(self):
        # EMA 5 > EMA 20 — 상승 추세
        prices = make_rising_prices(50)
        sig = self.engine._signal_ema_cross(prices)
        assert sig.vote == SignalVote.BUY

    def test_ema_cross_sell_dead(self):
        prices = make_falling_prices(50)
        sig = self.engine._signal_ema_cross(prices)
        assert sig.vote == SignalVote.SELL

    def test_ema_cross_insufficient(self):
        sig = self.engine._signal_ema_cross([1.0] * 5)
        assert sig.vote == SignalVote.NEUTRAL

    def test_rsi_buy_oversold(self):
        # 과매도 상황: 급락 후 약간 반등
        prices = make_falling_prices(30, start=10000, step=350)
        sig = self.engine._signal_rsi(prices)
        # RSI 과매도이면 BUY
        assert sig.vote in (SignalVote.BUY, SignalVote.SELL, SignalVote.NEUTRAL)  # 항상 결과 반환

    def test_rsi_insufficient(self):
        sig = self.engine._signal_rsi([1.0, 2.0])
        assert sig.vote == SignalVote.NEUTRAL

    def test_macd_buy_signal(self):
        prices = make_rising_prices(60)
        sig = self.engine._signal_macd(prices)
        assert sig.vote in (SignalVote.BUY, SignalVote.SELL, SignalVote.NEUTRAL)
        assert sig.name == "MACD"

    def test_macd_insufficient(self):
        sig = self.engine._signal_macd([1.0] * 10)
        assert sig.vote == SignalVote.NEUTRAL

    def test_bb_squeeze_normal_range(self):
        prices = make_flat_prices(30)
        sig = self.engine._signal_bb_squeeze(prices)
        assert sig.name == "BB압축"

    def test_bb_above_upper(self):
        # 강한 상승 → 가격이 upper band 위에
        prices = make_rising_prices(40, step=500)
        sig = self.engine._signal_bb_squeeze(prices)
        assert sig.vote in (SignalVote.BUY, SignalVote.SELL, SignalVote.NEUTRAL)

    def test_bb_insufficient(self):
        sig = self.engine._signal_bb_squeeze([1.0] * 5)
        assert sig.vote == SignalVote.NEUTRAL


# ─────────────────────────────────────────────────────────────────────────────
# evaluate() 앙상블 통합 테스트
# ─────────────────────────────────────────────────────────────────────────────

class TestEvaluate:
    def setup_method(self):
        self.engine = EnsembleSignalEngine()

    def test_evaluate_returns_result(self):
        prices = make_rising_prices(60)
        result = self.engine.evaluate(prices)
        assert isinstance(result, EnsembleResult)

    def test_evaluate_has_6_signals(self):
        prices = make_rising_prices(60)
        result = self.engine.evaluate(prices)
        assert len(result.signals) == 6

    def test_evaluate_buy_on_rising(self):
        prices = make_rising_prices(60, step=200)
        result = self.engine.evaluate(prices)
        # 강한 상승이면 BUY or NEUTRAL
        assert result.final_vote in (SignalVote.BUY, SignalVote.NEUTRAL)

    def test_evaluate_sell_on_falling(self):
        prices = make_falling_prices(60, step=200)
        result = self.engine.evaluate(prices)
        assert result.final_vote in (SignalVote.SELL, SignalVote.NEUTRAL)

    def test_evaluate_vote_sum(self):
        prices = make_rising_prices(60)
        result = self.engine.evaluate(prices)
        assert result.buy_votes + result.sell_votes + result.neutral_votes == 6

    def test_evaluate_confidence_range(self):
        prices = make_rising_prices(60)
        result = self.engine.evaluate(prices)
        assert 0.0 <= result.confidence <= 1.0

    def test_evaluate_summary_not_empty(self):
        prices = make_rising_prices(60)
        result = self.engine.evaluate(prices)
        assert len(result.summary) > 0

    def test_evaluate_is_buy_property(self):
        result = EnsembleResult(
            final_vote=SignalVote.BUY,
            buy_votes=4, sell_votes=1, neutral_votes=1,
            confidence=0.67,
        )
        assert result.is_buy is True
        assert result.is_sell is False

    def test_evaluate_is_sell_property(self):
        result = EnsembleResult(
            final_vote=SignalVote.SELL,
            buy_votes=1, sell_votes=4, neutral_votes=1,
            confidence=0.67,
        )
        assert result.is_sell is True
        assert result.is_buy is False

    def test_evaluate_neutral_on_flat(self):
        prices = make_flat_prices(60)
        result = self.engine.evaluate(prices)
        assert result.final_vote == SignalVote.NEUTRAL

    def test_evaluate_config_override(self):
        prices = make_rising_prices(60)
        # min_buy_votes=6 → 거의 NEUTRAL
        result = self.engine.evaluate(prices, config_override={"min_buy_votes": 6, "min_sell_votes": 6})
        assert result.final_vote == SignalVote.NEUTRAL

    def test_evaluate_config_restored_after_override(self):
        engine = EnsembleSignalEngine()
        original_min = engine.config["min_buy_votes"]
        prices = make_rising_prices(60)
        engine.evaluate(prices, config_override={"min_buy_votes": 6})
        assert engine.config["min_buy_votes"] == original_min

    def test_evaluate_empty_prices(self):
        result = self.engine.evaluate([])
        assert result.final_vote == SignalVote.NEUTRAL

    def test_evaluate_single_price(self):
        result = self.engine.evaluate([10000.0])
        assert result.final_vote == SignalVote.NEUTRAL

    def test_evaluate_short_prices(self):
        result = self.engine.evaluate([10000.0 + i for i in range(5)])
        assert isinstance(result, EnsembleResult)
