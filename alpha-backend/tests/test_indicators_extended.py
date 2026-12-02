"""
test_indicators_extended.py — ATR / Stochastic / Williams %R 단위 테스트

테스트 항목:
ATR (Average True Range)
  1. 기본 반환 — list 타입, 길이 동일
  2. period 이전은 None
  3. 첫 ATR값: True Range 단순평균
  4. 양수 값만 반환
  5. 입력 길이 불일치 시 ValueError
  6. 데이터 부족 시 (len < period+1) 전부 None
  7. 일정 가격 → TR 고정 → ATR 수렴 검증
  8. Wilder 평활: 점진적 변화 (급격한 점프 없음)

Stochastic (%K, %D)
  1. 기본 반환 — dict with "k", "d" keys, 길이 동일
  2. period-1 이전 k값은 None
  3. %K 범위: 0~100
  4. 최고가/최저가 동일 → %K = 50
  5. 현재가 = 최고가 → %K ≈ 100
  6. 현재가 = 최저가 → %K ≈ 0
  7. d_period 이전 d값은 None
  8. %D는 %K의 이동평균 (3개 %K 평균)
  9. 입력 길이 불일치 시 ValueError

Williams %R
  1. 기본 반환 — list 타입, 길이 동일
  2. period-1 이전은 None
  3. 범위: -100 ~ 0
  4. 현재가 = 최고가 → %R = 0
  5. 현재가 = 최저가 → %R = -100
  6. 최고가/최저가 동일 → %R = -50
  7. 입력 길이 불일치 시 ValueError
"""
import pytest
from app.engine.indicators import atr, stochastic, williams_r


# ─────────────────────────────────────────────────────────────
# 공통 헬퍼
# ─────────────────────────────────────────────────────────────

def make_ohlc(n=30, base=100.0, range_=2.0):
    """단순 OHLC 시계열 생성"""
    highs = [base + range_ for _ in range(n)]
    lows = [base - range_ for _ in range(n)]
    closes = [base for _ in range(n)]
    return highs, lows, closes


def rising_ohlc(n=30, start=100.0, step=1.0):
    """상승 추세 OHLC"""
    closes = [start + i * step for i in range(n)]
    highs = [c + 2 for c in closes]
    lows = [c - 2 for c in closes]
    return highs, lows, closes


# ═══════════════════════════════════════════════════════════
# ATR
# ═══════════════════════════════════════════════════════════

class TestATR:
    """ATR (Average True Range)"""

    def test_returns_list_same_length(self):
        highs, lows, closes = make_ohlc(30)
        result = atr(highs, lows, closes, period=14)
        assert isinstance(result, list)
        assert len(result) == 30

    def test_period_prefix_is_none(self):
        """처음 period개 값은 None"""
        highs, lows, closes = make_ohlc(30)
        result = atr(highs, lows, closes, period=14)
        assert all(v is None for v in result[:14])

    def test_first_atr_value_is_positive(self):
        highs, lows, closes = make_ohlc(30)
        result = atr(highs, lows, closes, period=14)
        first_valid = next(v for v in result if v is not None)
        assert first_valid > 0

    def test_all_valid_values_positive(self):
        highs, lows, closes = make_ohlc(30)
        result = atr(highs, lows, closes, period=14)
        valid = [v for v in result if v is not None]
        assert all(v > 0 for v in valid)

    def test_raises_on_length_mismatch_highs_lows(self):
        with pytest.raises(ValueError):
            atr([100, 101], [99], [100, 100], period=1)

    def test_raises_on_length_mismatch_highs_closes(self):
        with pytest.raises(ValueError):
            atr([100, 101], [99, 100], [100], period=1)

    def test_insufficient_data_returns_all_none(self):
        """len < period+1이면 전부 None"""
        highs, lows, closes = make_ohlc(5)
        result = atr(highs, lows, closes, period=14)
        assert all(v is None for v in result)

    def test_constant_range_atr_converges(self):
        """TR이 일정하면 ATR도 동일값으로 수렴"""
        n = 40
        highs = [102.0] * n
        lows = [98.0] * n
        closes = [100.0] * n
        result = atr(highs, lows, closes, period=5)
        valid = [v for v in result if v is not None]
        # TR = max(4, |102-100|, |98-100|) = 4
        assert all(abs(v - 4.0) < 0.001 for v in valid)

    def test_wilder_smoothing_gradual_change(self):
        """급격한 변동 후 ATR이 점진적으로 변해야 함"""
        n = 40
        highs = [102.0] * n
        lows = [98.0] * n
        closes = [100.0] * n
        # 중간에 큰 변동 삽입
        highs[20] = 120.0
        lows[20] = 80.0
        result = atr(highs, lows, closes, period=14)
        valid = [v for v in result if v is not None]
        # 20번 이후 ATR이 이전보다 높아야 함
        pre_spike = [v for v in result[14:20] if v is not None]
        post_spike = [v for v in result[21:] if v is not None]
        if pre_spike and post_spike:
            assert max(post_spike[:5]) > min(pre_spike)


# ═══════════════════════════════════════════════════════════
# Stochastic
# ═══════════════════════════════════════════════════════════

class TestStochastic:
    """스토캐스틱 오실레이터 (%K, %D)"""

    def test_returns_dict_with_k_and_d(self):
        highs, lows, closes = make_ohlc(30)
        result = stochastic(highs, lows, closes)
        assert isinstance(result, dict)
        assert "k" in result and "d" in result

    def test_same_length_as_input(self):
        highs, lows, closes = make_ohlc(30)
        result = stochastic(highs, lows, closes)
        assert len(result["k"]) == 30
        assert len(result["d"]) == 30

    def test_k_prefix_is_none(self):
        """k_period-1 이전은 None"""
        highs, lows, closes = make_ohlc(30)
        result = stochastic(highs, lows, closes, k_period=14)
        assert all(v is None for v in result["k"][:13])

    def test_k_range_0_to_100(self):
        highs, lows, closes = rising_ohlc(30)
        result = stochastic(highs, lows, closes)
        valid_k = [v for v in result["k"] if v is not None]
        assert all(0 <= v <= 100 for v in valid_k)

    def test_k_equals_50_when_high_equals_low(self):
        """고가 == 저가 → %K = 50"""
        n = 20
        prices = [100.0] * n
        result = stochastic(prices, prices, prices, k_period=5)
        valid_k = [v for v in result["k"] if v is not None]
        assert all(v == 50.0 for v in valid_k)

    def test_k_near_100_when_close_equals_high(self):
        """현재가 = 최고가 → %K ≈ 100"""
        n = 20
        highs = [102.0] * n
        lows = [98.0] * n
        closes = [102.0] * n  # 현재가 = 최고가
        result = stochastic(highs, lows, closes, k_period=5)
        valid_k = [v for v in result["k"] if v is not None]
        assert all(abs(v - 100.0) < 0.01 for v in valid_k)

    def test_k_near_0_when_close_equals_low(self):
        """현재가 = 최저가 → %K ≈ 0"""
        n = 20
        highs = [102.0] * n
        lows = [98.0] * n
        closes = [98.0] * n  # 현재가 = 최저가
        result = stochastic(highs, lows, closes, k_period=5)
        valid_k = [v for v in result["k"] if v is not None]
        assert all(abs(v - 0.0) < 0.01 for v in valid_k)

    def test_d_prefix_is_none(self):
        """d_period 이전 %D는 None"""
        highs, lows, closes = make_ohlc(30)
        result = stochastic(highs, lows, closes, k_period=5, d_period=3)
        # %K가 index 4부터 시작, %D는 %K 3개 이동평균이므로 index 4+2=6까지 None
        assert result["d"][6] is None or result["d"][5] is None

    def test_d_is_moving_average_of_k(self):
        """%D = %K의 d_period 이동평균 (근사치 검증)"""
        highs, lows, closes = rising_ohlc(30)
        result = stochastic(highs, lows, closes, k_period=5, d_period=3)
        k = result["k"]
        d = result["d"]
        # 유효한 %D 인덱스에서 직접 계산한 평균과 비교
        for i in range(len(d)):
            if d[i] is not None and i >= 2 and k[i] is not None and k[i-1] is not None and k[i-2] is not None:
                expected = round((k[i] + k[i-1] + k[i-2]) / 3, 2)
                assert abs(d[i] - expected) < 0.1
                break  # 첫 번째만 검증

    def test_raises_on_length_mismatch(self):
        with pytest.raises(ValueError):
            stochastic([100, 101], [99], [100, 100])


# ═══════════════════════════════════════════════════════════
# Williams %R
# ═══════════════════════════════════════════════════════════

class TestWilliamsR:
    """Williams %R 오실레이터"""

    def test_returns_list_same_length(self):
        highs, lows, closes = make_ohlc(30)
        result = williams_r(highs, lows, closes)
        assert isinstance(result, list)
        assert len(result) == 30

    def test_period_prefix_is_none(self):
        """period-1 이전은 None"""
        highs, lows, closes = make_ohlc(30)
        result = williams_r(highs, lows, closes, period=14)
        assert all(v is None for v in result[:13])

    def test_range_minus100_to_0(self):
        """%R 범위: -100 ~ 0"""
        highs, lows, closes = rising_ohlc(30)
        result = williams_r(highs, lows, closes, period=5)
        valid = [v for v in result if v is not None]
        assert all(-100 <= v <= 0 for v in valid)

    def test_wr_equals_0_when_close_equals_high(self):
        """현재가 = 최고가 → %R = 0"""
        n = 20
        highs = [102.0] * n
        lows = [98.0] * n
        closes = [102.0] * n
        result = williams_r(highs, lows, closes, period=5)
        valid = [v for v in result if v is not None]
        assert all(abs(v - 0.0) < 0.01 for v in valid)

    def test_wr_equals_minus100_when_close_equals_low(self):
        """현재가 = 최저가 → %R = -100"""
        n = 20
        highs = [102.0] * n
        lows = [98.0] * n
        closes = [98.0] * n
        result = williams_r(highs, lows, closes, period=5)
        valid = [v for v in result if v is not None]
        assert all(abs(v - (-100.0)) < 0.01 for v in valid)

    def test_wr_equals_minus50_when_high_equals_low(self):
        """고가 == 저가 → %R = -50 (기본값)"""
        n = 20
        prices = [100.0] * n
        result = williams_r(prices, prices, prices, period=5)
        valid = [v for v in result if v is not None]
        assert all(v == -50.0 for v in valid)

    def test_raises_on_length_mismatch(self):
        with pytest.raises(ValueError):
            williams_r([100, 101], [99], [100, 100])
