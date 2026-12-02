"""
보조지표 테스트

- RSI 범위 0~100
- SMA 계산 정확성
- MACD 부호 검증
"""
import pytest
import math


# ═══════════════════════════════════════════════════════════════════════════
# RSI
# ═══════════════════════════════════════════════════════════════════════════

class TestRSI:
    """RSI (Relative Strength Index) 테스트"""

    def test_rsi_range_0_to_100(self):
        """RSI 값은 0~100 사이"""
        from app.engine.indicators import rsi
        prices = [100 + i * 1.5 for i in range(50)]
        result = rsi(prices, period=14)
        valid = [v for v in result if v is not None]
        assert len(valid) > 0
        for v in valid:
            assert 0.0 <= v <= 100.0, f"RSI 범위 초과: {v}"

    def test_rsi_all_up_near_100(self):
        """계속 상승 시 RSI ≈ 100"""
        from app.engine.indicators import rsi
        prices = [float(100 + i * 10) for i in range(30)]
        result = rsi(prices, period=14)
        valid = [v for v in result if v is not None]
        assert len(valid) > 0
        assert valid[-1] > 80, f"상승 트렌드에서 RSI가 낮음: {valid[-1]}"

    def test_rsi_all_down_near_0(self):
        """계속 하락 시 RSI ≈ 0"""
        from app.engine.indicators import rsi
        prices = [float(200 - i * 5) for i in range(30)]
        result = rsi(prices, period=14)
        valid = [v for v in result if v is not None]
        assert len(valid) > 0
        assert valid[-1] < 20, f"하락 트렌드에서 RSI가 높음: {valid[-1]}"

    def test_rsi_none_padding(self):
        """초기 period개 값은 None"""
        from app.engine.indicators import rsi
        prices = [float(i * 5 + 100) for i in range(30)]
        result = rsi(prices, period=14)
        # 처음 14개는 None
        none_count = sum(1 for v in result if v is None)
        assert none_count == 14

    def test_rsi_returns_correct_length(self):
        """반환 길이 == 입력 길이"""
        from app.engine.indicators import rsi
        prices = [float(i) for i in range(100, 150)]
        result = rsi(prices, period=14)
        assert len(result) == len(prices)

    def test_rsi_flat_prices(self):
        """가격 변화 없을 때 RSI = 100 (avg_loss=0)"""
        from app.engine.indicators import rsi
        prices = [100.0] * 30
        result = rsi(prices, period=14)
        valid = [v for v in result if v is not None]
        # avg_loss = 0이면 RSI = 100
        assert all(v == 100.0 for v in valid)


# ═══════════════════════════════════════════════════════════════════════════
# SMA
# ═══════════════════════════════════════════════════════════════════════════

class TestSMA:
    """SMA (Simple Moving Average) 테스트"""

    def test_sma_basic_calculation(self):
        """기본 SMA 계산 정확성"""
        from app.engine.indicators import sma
        prices = [10.0, 20.0, 30.0, 40.0, 50.0]
        result = sma(prices, period=3)
        # 인덱스 2: (10+20+30)/3 = 20.0
        assert result[2] == 20.0
        # 인덱스 3: (20+30+40)/3 = 30.0
        assert result[3] == 30.0
        # 인덱스 4: (30+40+50)/3 = 40.0
        assert result[4] == 40.0

    def test_sma_none_padding(self):
        """period-1개 앞은 None"""
        from app.engine.indicators import sma
        prices = [10.0, 20.0, 30.0, 40.0, 50.0]
        result = sma(prices, period=3)
        assert result[0] is None
        assert result[1] is None
        assert result[2] is not None

    def test_sma_returns_correct_length(self):
        """반환 길이 == 입력 길이"""
        from app.engine.indicators import sma
        prices = [float(i) for i in range(1, 31)]
        result = sma(prices, period=5)
        assert len(result) == 30

    def test_sma_period_1(self):
        """period=1이면 SMA = 원본 가격"""
        from app.engine.indicators import sma
        prices = [10.0, 20.0, 30.0]
        result = sma(prices, period=1)
        assert result[0] == 10.0
        assert result[1] == 20.0
        assert result[2] == 30.0

    def test_sma_all_same_prices(self):
        """모든 가격이 같으면 SMA = 그 가격"""
        from app.engine.indicators import sma
        prices = [50.0] * 20
        result = sma(prices, period=5)
        valid = [v for v in result if v is not None]
        assert all(v == 50.0 for v in valid)

    def test_sma_period_equal_to_length(self):
        """period = 데이터 길이"""
        from app.engine.indicators import sma
        prices = [10.0, 20.0, 30.0, 40.0, 50.0]
        result = sma(prices, period=5)
        assert result[4] == 30.0  # (10+20+30+40+50)/5

    def test_sma_arithmetic_accuracy(self):
        """부동소수점 정확도"""
        from app.engine.indicators import sma
        prices = [1.1, 2.2, 3.3, 4.4, 5.5]
        result = sma(prices, period=3)
        # (1.1+2.2+3.3)/3 = 2.2
        assert abs(result[2] - 2.2) < 1e-9

    def test_ma20_vs_manual(self):
        """MA20 수동 계산과 비교"""
        from app.engine.indicators import sma
        prices = [float(i * 500 + 50000) for i in range(30)]
        result = sma(prices, period=20)
        # 인덱스 19: prices[0..19]의 평균
        expected = sum(prices[0:20]) / 20
        assert abs(result[19] - expected) < 1e-6


# ═══════════════════════════════════════════════════════════════════════════
# MACD
# ═══════════════════════════════════════════════════════════════════════════

class TestMACD:
    """MACD (Moving Average Convergence Divergence) 테스트"""

    def test_macd_returns_correct_keys(self):
        """macd, signal, histogram 키 반환"""
        from app.engine.indicators import macd
        prices = [float(i * 100 + 50000) for i in range(50)]
        result = macd(prices)
        assert "macd" in result
        assert "signal" in result
        assert "histogram" in result

    def test_macd_length(self):
        """반환 길이 == 입력 길이"""
        from app.engine.indicators import macd
        prices = [float(i * 50 + 70000) for i in range(60)]
        result = macd(prices)
        assert len(result["macd"]) == 60
        assert len(result["signal"]) == 60
        assert len(result["histogram"]) == 60

    def test_macd_uptrend_positive(self):
        """상승 트렌드: MACD > 0 (단기 EMA > 장기 EMA)"""
        from app.engine.indicators import macd
        # 강한 상승
        prices = [float(50000 + i * 1000) for i in range(60)]
        result = macd(prices)
        valid = [(i, v) for i, v in enumerate(result["macd"]) if v is not None]
        # 마지막 값은 양수여야 함
        assert valid[-1][1] > 0, f"상승 트렌드에서 MACD 음수: {valid[-1][1]}"

    def test_macd_downtrend_negative(self):
        """하락 트렌드: MACD < 0 (단기 EMA < 장기 EMA)"""
        from app.engine.indicators import macd
        # 강한 하락
        prices = [float(100000 - i * 1000) for i in range(60)]
        result = macd(prices)
        valid = [(i, v) for i, v in enumerate(result["macd"]) if v is not None]
        assert valid[-1][1] < 0, f"하락 트렌드에서 MACD 양수: {valid[-1][1]}"

    def test_histogram_equals_macd_minus_signal(self):
        """histogram = round(MACD - signal, 2) — round() 처리 허용"""
        from app.engine.indicators import macd
        prices = [float(50000 + i * 200 + (i % 5) * 100) for i in range(60)]
        result = macd(prices)
        for i in range(len(prices)):
            m = result["macd"][i]
            s = result["signal"][i]
            h = result["histogram"][i]
            if m is not None and s is not None and h is not None:
                # 엔진이 round(..., 2) 처리하므로 0.01 오차 허용
                assert abs(h - (m - s)) < 0.02, f"인덱스 {i}: histogram 불일치 h={h} m-s={m-s}"

    def test_macd_none_before_slow_period(self):
        """slow(26) 이전 MACD는 None"""
        from app.engine.indicators import macd
        prices = [float(70000 + i * 100) for i in range(40)]
        result = macd(prices)
        # slow=26 → 첫 25개는 None
        none_count = sum(1 for v in result["macd"] if v is None)
        assert none_count == 25  # 26-1

    def test_macd_flat_prices_near_zero(self):
        """가격 변화 없을 때 MACD ≈ 0"""
        from app.engine.indicators import macd
        prices = [100.0] * 60
        result = macd(prices)
        valid = [v for v in result["macd"] if v is not None]
        for v in valid:
            assert abs(v) < 1e-6, f"횡보 시 MACD 0 아님: {v}"


# ═══════════════════════════════════════════════════════════════════════════
# EMA
# ═══════════════════════════════════════════════════════════════════════════

class TestEMA:
    """EMA (Exponential Moving Average) 기본 검증"""

    def test_ema_returns_correct_length(self):
        """반환 길이 == 입력 길이"""
        from app.engine.indicators import ema
        prices = [float(i + 100) for i in range(30)]
        result = ema(prices, period=10)
        assert len(result) == 30

    def test_ema_first_value_equals_sma(self):
        """첫 EMA 값 = 첫 period개의 단순 평균"""
        from app.engine.indicators import ema
        prices = [float(i * 10 + 100) for i in range(20)]
        period = 5
        result = ema(prices, period=period)
        expected = sum(prices[:period]) / period
        # 인덱스 4 (period-1) 가 첫 유효값
        assert abs(result[period - 1] - expected) < 1e-6

    def test_ema_smoothing_factor(self):
        """EMA가 최근 가격에 더 민감"""
        from app.engine.indicators import ema
        # 상승 후 급락
        prices = [100.0] * 20 + [50.0] * 10
        result = ema(prices, period=5)
        valid = [v for v in result if v is not None]
        # 급락 후 EMA는 이전 SMA보다 빠르게 내려가야 함
        assert valid[-1] < 80.0


# ═══════════════════════════════════════════════════════════════════════════
# 볼린저 밴드
# ═══════════════════════════════════════════════════════════════════════════

class TestBollingerBands:
    """볼린저 밴드 기본 검증"""

    def test_upper_gt_middle_gt_lower(self):
        """upper > middle > lower"""
        from app.engine.indicators import bollinger_bands
        prices = [float(50000 + i * 100 + (i % 10) * 200) for i in range(30)]
        result = bollinger_bands(prices, period=20)
        for i in range(len(prices)):
            u = result["upper"][i]
            m = result["middle"][i]
            lo = result["lower"][i]
            if u is not None and m is not None and lo is not None:
                assert u >= m >= lo, f"인덱스 {i}: 밴드 순서 오류 u={u} m={m} l={lo}"

    def test_flat_prices_narrow_band(self):
        """가격 횡보 시 밴드 폭 좁음"""
        from app.engine.indicators import bollinger_bands
        prices = [100.0] * 30
        result = bollinger_bands(prices, period=20)
        valid_u = [v for v in result["upper"] if v is not None]
        valid_l = [v for v in result["lower"] if v is not None]
        # 표준편차=0이므로 upper=lower=middle
        for u, lo in zip(valid_u, valid_l):
            assert abs(u - lo) < 1e-6


# ─────────────────────────────────────────────────────────────
# 저가 종목 반올림 회귀 — 고정 2자리가 밴드·MACD 를 0 으로 뭉개던 문제
# ─────────────────────────────────────────────────────────────
class TestLowPriceRounding:
    """★값이 아니라 '신호가 나오느냐' 를 고정한다★

    MACD·볼린저를 소수점 2자리로 고정 반올림하던 동안, 1 미만 종목은 두 지표가
    전부 ``0.0`` 이었다. 그러면 골든크로스(``0.0 > 0.0``)도 하단밴드 터치
    (``price <= 0.0``)도 **영원히 거짓**이 되어, 그 조건을 건 예약매매 전략이
    발동하지 않는다(`app/engine/scheduled_strategy_engine._entry_met`).
    """

    @staticmethod
    def _shape():
        v = [1.0 + 0.004 * i for i in range(40)]
        for i in range(8):
            v.append(v[-1] * (1 - 0.03 * (i + 1)))
        for i in range(12):
            v.append(v[-1] * (1 + 0.01 * (i + 1)))
        return v

    def test_sub_cent_bands_are_not_collapsed_to_zero(self):
        from app.engine.indicators import bollinger_bands
        prices = [v * 1.19e-5 for v in self._shape()]
        band = bollinger_bands(prices, period=20)
        valid = [i for i, v in enumerate(band["lower"]) if v is not None]
        assert valid, "밴드가 하나도 계산되지 않았다"
        for i in valid:
            assert band["lower"][i] > 0, f"인덱스 {i}: 하단밴드가 0 으로 뭉개졌다"
            assert band["upper"][i] > band["lower"][i]

    def test_sub_cent_macd_is_not_collapsed_to_zero(self):
        from app.engine.indicators import macd
        prices = [v * 1.19e-5 for v in self._shape()]
        m = macd(prices)
        valid = [v for v in m["macd"] if v is not None]
        assert any(abs(v) > 0 for v in valid), "MACD 선이 전부 0 이다"

    def test_signals_are_scale_invariant(self):
        """같은 모양이면 가격대가 달라도 같은 봉에서 신호가 난다."""
        from app.engine.indicators import bollinger_bands, macd
        shape = self._shape()

        def signals(scale):
            prices = [v * scale for v in shape]
            low = bollinger_bands(prices, 20, 2.0)["lower"]
            touch = [i for i, v in enumerate(low)
                     if v is not None and v > 0 and prices[i] <= v]
            m = macd(prices)
            line, sig = m["macd"], m["signal"]
            cross = [i for i in range(1, len(prices))
                     if None not in (line[i - 1], sig[i - 1], line[i], sig[i])
                     and line[i - 1] <= sig[i - 1] and line[i] > sig[i]]
            return touch, cross

        big = signals(100.0)
        assert big[0] and big[1], "기준 가격대에서 신호가 없다 — 시계열을 고쳐라"
        assert signals(1.19e-5) == big     # 저가 페어
        assert signals(0.2) == big         # 1 미만이지만 센트 단위

    def test_normal_prices_keep_two_decimals(self):
        """1 이상 종목의 계산값은 종전과 같다 — 기존 화면·전략이 바뀌지 않는다."""
        from app.engine.indicators import bollinger_bands, macd
        prices = [float(50000 + i * 100 + (i % 10) * 200) for i in range(40)]
        for v in bollinger_bands(prices, period=20)["lower"]:
            if v is not None:
                assert round(v, 2) == v
        for v in macd(prices)["macd"]:
            if v is not None:
                assert round(v, 2) == v
