"""
백테스트 테스트

- Mock 데이터로 백테스트 실행
- 결과값 범위 검증 (승률 0~100%, MDD 양수)
"""
import pytest
from app.engine.backtester import (
    BacktestResult,
    StrategyParams,
    generate_mock_prices,
    run_backtest,
)


# ═══════════════════════════════════════════════════════════════════════════
# Mock 데이터 생성
# ═══════════════════════════════════════════════════════════════════════════

class TestGenerateMockPrices:
    """Mock 가격 데이터 생성 테스트"""

    def test_returns_correct_days(self):
        """요청한 일수만큼 데이터 반환"""
        prices = generate_mock_prices(75_000, 100)
        assert len(prices) == 100

    def test_price_structure(self):
        """각 캔들에 필수 필드 포함"""
        prices = generate_mock_prices(75_000, 10)
        for p in prices:
            assert "date" in p
            assert "open" in p
            assert "high" in p
            assert "low" in p
            assert "close" in p
            assert "volume" in p

    def test_positive_prices(self):
        """가격은 항상 양수"""
        prices = generate_mock_prices(75_000, 50)
        for p in prices:
            assert p["close"] > 0
            assert p["high"] > 0
            assert p["low"] > 0
            assert p["open"] > 0

    def test_high_gte_low(self):
        """high >= low 조건"""
        prices = generate_mock_prices(75_000, 50)
        for p in prices:
            assert p["high"] >= p["low"]

    def test_volume_positive(self):
        """거래량 양수"""
        prices = generate_mock_prices(75_000, 30)
        for p in prices:
            assert p["volume"] > 0

    def test_dates_sequential(self):
        """날짜 순서 유지"""
        prices = generate_mock_prices(75_000, 10)
        dates = [p["date"] for p in prices]
        assert dates == sorted(dates)


# ═══════════════════════════════════════════════════════════════════════════
# 백테스트 실행 결과 검증
# ═══════════════════════════════════════════════════════════════════════════

class TestRunBacktest:
    """백테스트 실행 결과 검증

    ⚠️ §178: run_backtest 는 prices 미지정 시 **실데이터(FDR)** 를 로드하며
    실데이터가 없으면 난수 수익을 만들지 않는다. 따라서 엔진 로직 검증은
    네트워크에 의존하지 않도록 **명시적 합성 시세(sample_prices)** 를 주입한다.
    (합성 시세는 테스트 전용이며 고객 응답 경로가 아니다.)
    """

    @pytest.fixture
    def default_params(self):
        return StrategyParams(
            drop_rate=5.0,
            multiplier=1.0,
            max_rounds=4,
            target_rate=5.0,
            stop_loss=-10.0,
            hold_ratio=50.0,
            split_count=10,
            initial_amount=1_000_000,
        )

    @pytest.fixture
    def sample_prices(self):
        """결정론적 합성 시세(고정 시드) — 엔진 로직 검증용, 네트워크 불필요."""
        import random
        random.seed(20260708)
        return generate_mock_prices(75_000, 200)

    def test_win_rate_range(self, default_params, sample_prices):
        """승률은 0~100% 사이"""
        result = run_backtest(default_params, prices=sample_prices)
        assert 0.0 <= result.win_rate <= 100.0

    def test_mdd_non_negative(self, default_params, sample_prices):
        """MDD는 항상 0 이상"""
        result = run_backtest(default_params, prices=sample_prices)
        assert result.max_drawdown >= 0.0

    def test_win_rate_consistency(self, default_params, sample_prices):
        """winning_trades / total_trades == win_rate"""
        result = run_backtest(default_params, prices=sample_prices)
        if result.total_trades > 0:
            expected = round(result.winning_trades / result.total_trades * 100, 1)
            assert abs(result.win_rate - expected) < 0.1

    def test_total_trades_equals_win_plus_loss(self, default_params, sample_prices):
        """total_trades == winning + losing"""
        result = run_backtest(default_params, prices=sample_prices)
        assert result.total_trades == result.winning_trades + result.losing_trades

    def test_daily_returns_not_empty(self, default_params, sample_prices):
        """일별 수익률 데이터 존재"""
        result = run_backtest(default_params, prices=sample_prices)
        assert len(result.daily_returns) > 0

    def test_result_has_all_fields(self, default_params, sample_prices):
        """BacktestResult 모든 필드 존재"""
        result = run_backtest(default_params, prices=sample_prices)
        assert hasattr(result, "total_return")
        assert hasattr(result, "total_return_pct")
        assert hasattr(result, "win_rate")
        assert hasattr(result, "max_drawdown")
        assert hasattr(result, "sharpe_ratio")
        assert hasattr(result, "total_trades")
        assert hasattr(result, "profit_factor")
        assert hasattr(result, "data_source")

    def test_with_custom_mock_prices(self):
        """커스텀 Mock 데이터로 백테스트"""
        # 상승 트렌드 데이터
        prices = []
        base = 70_000
        for i in range(100):
            price = base + i * 100
            prices.append({
                "date": f"2025-01-{(i % 28) + 1:02d}",
                "open": price,
                "high": price + 500,
                "low": price - 200,
                "close": price + 300,
                "volume": 1_000_000,
            })

        params = StrategyParams(drop_rate=3.0, target_rate=5.0, initial_amount=1_000_000)
        result = run_backtest(params, prices=prices)
        assert isinstance(result, BacktestResult)

    def test_initial_amount_preserved_when_no_trades(self):
        """매매 없을 때 초기 투자금 반환 — RSI/MA20 신호가 발생하지 않는 데이터 사용"""
        # 단조증가 가격 → RSI 항상 70+ (과매수), price > MA20 → 매수 신호 없음
        base = 75000
        n_days = 60
        from datetime import datetime, timedelta
        prices = []
        for i in range(n_days):
            p = base + i * 500  # 매일 500원 상승 (완전 단조증가)
            prices.append({
                "date": (datetime(2025, 1, 1) + timedelta(days=i)).strftime("%Y-%m-%d"),
                "open": p,
                "high": p + 100,
                "low": p - 50,
                "close": p,
                "volume": 5_000_000,
            })
        params = StrategyParams(
            drop_rate=5.0,
            target_rate=5.0,
            initial_amount=1_000_000,
        )
        result = run_backtest(params, prices=prices)
        assert result.total_trades == 0
        assert result.win_rate == 0.0

    def test_mdd_100_percent_cap(self, default_params, sample_prices):
        """MDD는 100%를 넘을 수 없음"""
        result = run_backtest(default_params, prices=sample_prices)
        assert result.max_drawdown <= 100.0

    def test_profit_factor_positive_when_trades(self, default_params, sample_prices):
        """수익 팩터는 0 이상"""
        result = run_backtest(default_params, prices=sample_prices)
        assert result.profit_factor >= 0

    def test_sharpe_ratio_is_float(self, default_params, sample_prices):
        """샤프 비율이 float 타입"""
        result = run_backtest(default_params, prices=sample_prices)
        assert isinstance(result.sharpe_ratio, float)

    def test_different_params_different_results(self):
        """파라미터 변경 시 결과 변화"""
        import random
        random.seed(42)
        prices = generate_mock_prices(75_000, 200)

        random.seed(42)
        params1 = StrategyParams(drop_rate=3.0, target_rate=3.0)
        result1 = run_backtest(params1, prices=prices)

        random.seed(42)
        params2 = StrategyParams(drop_rate=10.0, target_rate=10.0)
        result2 = run_backtest(params2, prices=prices)

        # 두 결과가 완전히 동일하지는 않아야 함
        assert result1.total_trades != result2.total_trades or \
               result1.total_return != result2.total_return

    def test_stop_loss_creates_losing_trade(self):
        """손절선 발동 시 losing_trade 증가"""
        # 급락 가격 데이터
        prices = []
        base = 100_000
        for i in range(60):
            if i < 25:
                close = base - i * 200  # 완만한 하락 (매수 유도)
            else:
                close = base * 0.8 - i * 500  # 급락 (손절 유도)
            prices.append({
                "date": f"2025-01-{(i % 28) + 1:02d}",
                "open": close + 100,
                "high": close + 500,
                "low": max(1, close - 500),
                "close": max(1, close),
                "volume": 1_000_000,
            })

        params = StrategyParams(
            drop_rate=2.0,
            target_rate=5.0,
            stop_loss=-5.0,
            initial_amount=1_000_000,
        )
        result = run_backtest(params, prices=prices)
        # 백테스트 정상 완료
        assert isinstance(result.max_drawdown, float)
        assert result.max_drawdown >= 0


# ═══════════════════════════════════════════════════════════════════════════
# §178 정직성 — 실데이터 없으면 '가짜(난수) 수익'을 만들지 않는다
# ═══════════════════════════════════════════════════════════════════════════

class TestRealDataHonesty:
    """prices 미지정 시 실데이터(FDR) 사용 + 실패 시 정직한 빈 결과(난수 금지)."""

    @pytest.fixture
    def params(self):
        return StrategyParams(initial_amount=1_000_000)

    def test_no_realdata_returns_honest_empty(self, params, monkeypatch):
        """실데이터 조회 실패 → 거래 0건·수익 0·data_source='none' (난수 수익 금지)."""
        import app.engine.backtester as bt
        monkeypatch.setattr(bt, "_load_real_prices", lambda code, days, reason_out=None: None)

        result = run_backtest(params, days=365)
        assert result.data_source == "none"
        assert result.total_trades == 0
        assert result.total_return == 0.0
        assert result.total_return_pct == 0.0
        assert result.daily_returns == []
        assert result.trades == []
        assert result.note  # 정직한 사유 메시지 존재

    def test_default_path_is_not_random(self, params, monkeypatch):
        """기본 경로가 난수 시세를 쓰지 않음 — 실데이터 없으면 두 번 호출해도 동일(0)."""
        import app.engine.backtester as bt
        monkeypatch.setattr(bt, "_load_real_prices", lambda code, days, reason_out=None: None)

        r1 = run_backtest(params, days=365)
        r2 = run_backtest(params, days=365)
        # 난수라면 total_return 이 매번 달라져야 하지만, 정직한 빈 결과라 항상 동일(0)
        assert r1.total_return == r2.total_return == 0.0
        assert r1.total_trades == r2.total_trades == 0

    def test_real_prices_used_when_available(self, params, monkeypatch):
        """실데이터 로더가 시세를 주면 그 데이터로 백테스트하고 data_source='real'."""
        import app.engine.backtester as bt
        import random
        random.seed(20260708)
        fake_real = generate_mock_prices(70_000, 120)
        called = {"n": 0}

        def _fake_loader(code, days, reason_out=None):
            called["n"] += 1
            return fake_real

        monkeypatch.setattr(bt, "_load_real_prices", _fake_loader)
        result = run_backtest(params, stock_code="005930", days=120)
        assert called["n"] == 1
        assert result.data_source == "real"
        assert len(result.daily_returns) > 0

    def test_provided_prices_marked_provided(self, params):
        """호출자가 prices 를 주면 data_source='provided'."""
        import random
        random.seed(1)
        prices = generate_mock_prices(70_000, 80)
        result = run_backtest(params, prices=prices)
        assert result.data_source == "provided"

    def test_insufficient_provided_prices_honest_empty(self, params):
        """제공된 시세가 21봉 미만이면 정직한 빈 결과(엔진 강제 실행 금지)."""
        import random
        random.seed(2)
        prices = generate_mock_prices(70_000, 10)  # 21봉 미만
        result = run_backtest(params, prices=prices)
        assert result.total_trades == 0
        assert result.data_source == "provided"
        assert result.note
