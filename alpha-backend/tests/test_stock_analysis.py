"""주식 기술적 분석 서비스 + API 라우터 테스트 — 20개"""
import pytest
from unittest.mock import MagicMock, patch
from app.services.stock_analysis_service import (
    calc_sma, calc_ema, calc_moving_averages, calc_macd, calc_rsi,
    calc_stochastic, calc_bollinger, calc_ichimoku, calc_obv,
    calc_accumulation, calc_vwap, calc_exit_risk, calc_capital_flow,
    generate_summary, analyze_stock, SAMPLE_STOCKS, MarketDataUnavailable,
)


# ── 1. calc_sma ──────────────────────────────────────────────────────────────
class TestCalcSMA:
    def test_basic(self):
        prices = [10, 20, 30, 40, 50]
        assert calc_sma(prices, 3) == 40.0  # (30+40+50)/3

    def test_insufficient_data(self):
        assert calc_sma([100], 5) == 100

    def test_empty(self):
        assert calc_sma([], 5) == 0


# ── 2. calc_ema ──────────────────────────────────────────────────────────────
class TestCalcEMA:
    def test_basic(self):
        prices = list(range(1, 30))
        result = calc_ema(prices, 12)
        assert isinstance(result, float)
        assert result > 0

    def test_insufficient_data(self):
        assert calc_ema([50], 12) == 50


# ── 3. calc_moving_averages ──────────────────────────────────────────────────
class TestMovingAverages:
    def test_structure(self):
        prices = list(range(50000, 50150))
        result = calc_moving_averages(prices, 50149)
        assert "ma5" in result
        assert "ma120" in result
        for key in ["ma5", "ma10", "ma20", "ma60", "ma120"]:
            assert "value" in result[key]
            assert "signal" in result[key]
            assert result[key]["signal"] in ("매수", "매도")


# ── 4. calc_macd ─────────────────────────────────────────────────────────────
class TestMACD:
    def test_structure(self):
        prices = list(range(100, 250))
        result = calc_macd(prices)
        assert "macd" in result
        assert "signal" in result
        assert "histogram" in result
        assert result["verdict"] in ("BUY", "SELL", "HOLD")


# ── 5. calc_rsi ──────────────────────────────────────────────────────────────
class TestRSI:
    def test_uptrend(self):
        prices = list(range(100, 130))  # 계속 상승
        result = calc_rsi(prices)
        assert result["value"] > 50

    def test_insufficient_data(self):
        result = calc_rsi([100, 101])
        assert result["value"] == 50
        assert result["verdict"] == "중립"

    def test_verdict_categories(self):
        # 과매수 조건: 상승만 있는 긴 시계열
        prices = [100 + i * 5 for i in range(50)]
        result = calc_rsi(prices)
        assert result["verdict"] in ("과매수", "중립", "과매도")


# ── 6. calc_stochastic ──────────────────────────────────────────────────────
class TestStochastic:
    def test_basic(self):
        highs = [i + 2 for i in range(100, 120)]
        lows = [i - 2 for i in range(100, 120)]
        closes = list(range(100, 120))
        result = calc_stochastic(highs, lows, closes)
        assert "fast_k" in result
        assert "slow_k" in result
        assert isinstance(result["verdict"], str)

    def test_insufficient(self):
        result = calc_stochastic([1], [1], [1])
        assert result["verdict"] == "중립"


# ── 7. calc_bollinger ────────────────────────────────────────────────────────
class TestBollinger:
    def test_structure(self):
        prices = [100 + i * 0.5 for i in range(30)]
        result = calc_bollinger(prices)
        assert result["upper"] > result["middle"] > result["lower"]
        assert "bandwidth" in result
        assert "percent_b" in result

    def test_insufficient(self):
        result = calc_bollinger([100, 101, 102])
        assert result["upper"] is None
        assert result["middle"] is None
        assert result["lower"] is None
        assert result["bandwidth"] is None
        assert result["percent_b"] is None
        assert "데이터 부족" in result["verdict"]

    def test_boundary_19_days_insufficient(self):
        prices = [100 + i * 0.5 for i in range(19)]
        result = calc_bollinger(prices)
        assert result["upper"] is None
        assert "데이터 부족" in result["verdict"]

    def test_boundary_20_days_sufficient(self):
        prices = [100 + i * 0.5 for i in range(20)]
        result = calc_bollinger(prices)
        assert result["upper"] is not None
        assert result["upper"] > result["middle"] > result["lower"]


# ── 8. calc_ichimoku ────────────────────────────────────────────────────────
class TestIchimoku:
    def test_structure(self):
        n = 60
        highs = [100 + i for i in range(n)]
        lows = [90 + i for i in range(n)]
        closes = [95 + i for i in range(n)]
        result = calc_ichimoku(highs, lows, closes)
        assert "tenkan" in result
        assert "kijun" in result
        assert "cloud_status" in result


# ── 9. calc_obv ──────────────────────────────────────────────────────────────
class TestOBV:
    def test_rising(self):
        prices = [10, 11, 12, 13, 14]
        volumes = [100, 200, 300, 400, 500]
        obv = calc_obv(prices, volumes)
        assert len(obv) == 5
        assert obv[-1] > 0  # 계속 상승이면 OBV도 양수


# ── 10. calc_accumulation ────────────────────────────────────────────────────
class TestAccumulation:
    def test_structure(self):
        prices = [100 + i * 0.1 for i in range(30)]
        volumes = [1000000] * 30
        result = calc_accumulation(prices, volumes)
        assert result["max_score"] == 6
        assert 0 <= result["score"] <= 6
        assert len(result["checks"]) == 6


# ── 11. calc_vwap ────────────────────────────────────────────────────────────
class TestVWAP:
    def test_structure(self):
        n = 130
        prices = [100 + i * 0.1 for i in range(n)]
        highs = [p + 1 for p in prices]
        lows = [p - 1 for p in prices]
        volumes = [1000000] * n
        result = calc_vwap(prices, volumes, highs, lows)
        assert "vwap_20" in result
        assert "vwap_60" in result
        assert "estimated_cost" in result


# ── 12. calc_exit_risk ───────────────────────────────────────────────────────
class TestExitRisk:
    def test_structure(self):
        prices = [100 + i for i in range(30)]
        volumes = [1000000] * 30
        result = calc_exit_risk(prices, volumes)
        assert result["max_score"] == 7
        assert len(result["checks"]) == 7
        assert result["verdict"] in ("안전", "경계", "주의", "매우 위험")


# ── 13. calc_capital_flow ────────────────────────────────────────────────────
class TestCapitalFlow:
    def test_reports_unavailable_instead_of_random_amounts(self):
        """★§178★ 과거엔 `random.randint(-200,300)*1e9` 로 조 단위 외국인·기관
        수급과 '상승 확률 %'를 지어내 공개 API 로 내보냈다. 이제 미연동을 밝힌다."""
        result = calc_capital_flow()
        assert result["available"] is False
        assert result["reason"]
        assert result["foreign"] is None
        assert result["institution"] is None
        assert result["individual"] is None
        assert result["probability"] is None


# ── 14. generate_summary ────────────────────────────────────────────────────
class TestGenerateSummary:
    def test_verdict(self):
        ma = {f"ma{p}": {"signal": "매수"} for p in [5, 10, 20, 60, 120]}
        macd = {"verdict": "BUY"}
        rsi = {"value": 45}
        stoch = {"slow_k": 40}
        bb = {"verdict": "밴드 중심부"}
        ichimoku = {"cloud_status": "구름대 위 - 상승 추세"}
        accum = {"score": 4, "max_score": 6}
        exit_risk = {"score": 1, "max_score": 7}
        result = generate_summary(ma, macd, rsi, stoch, bb, ichimoku, accum, exit_risk)
        assert "buy_pct" in result
        assert result["verdict"] in ("적극 매수", "매수", "중립", "매도", "적극 매도")
        assert "radar" in result


# ── 15. analyze_stock ────────────────────────────────────────────────────────
def _fake_ohlcv(n: int = 300, base: float = 70000.0) -> dict:
    """결정적 일봉 스텁 — 실데이터 조회를 대신한다(네트워크 의존 제거)."""
    closes = [base + (i % 20) * 100 for i in range(n)]
    return {
        "closes": closes,
        "opens": [c - 50 for c in closes],
        "highs": [c + 200 for c in closes],
        "lows": [c - 200 for c in closes],
        "volumes": [1_000_000.0 + i for i in range(n)],
    }


class TestAnalyzeStock:
    def test_samsung(self):
        with patch(
            "app.services.stock_analysis_service.real_ohlcv_sync",
            return_value=_fake_ohlcv(),
        ):
            result = analyze_stock("005930")
        assert result is not None
        assert result["name"] == "삼성전자"
        assert "summary" in result
        assert "moving_averages" in result
        assert "macd" in result
        assert "rsi" in result

    def test_invalid_code(self):
        assert analyze_stock("999999") is None

    def test_all_sample_stocks(self):
        with patch(
            "app.services.stock_analysis_service.real_ohlcv_sync",
            return_value=_fake_ohlcv(),
        ):
            for code in SAMPLE_STOCKS:
                result = analyze_stock(code)
                assert result is not None
                assert result["code"] == code


# ── 16. 실데이터 규약 (§178) ────────────────────────────────────────────────
class TestRealDataOnly:
    def test_price_fabricator_is_gone(self):
        """난수 OHLCV 생성기가 모듈에 남아있으면 안 된다."""
        import app.services.stock_analysis_service as svc

        assert not hasattr(svc, "_generate_price_history")

    def test_no_random_calls_in_executable_code(self):
        import ast
        import inspect

        import app.services.stock_analysis_service as svc

        tree = ast.parse(inspect.getsource(svc))
        offenders = [
            ast.unparse(n.func)
            for n in ast.walk(tree)
            if isinstance(n, ast.Call)
            and isinstance(n.func, ast.Attribute)
            and ast.unparse(n.func).startswith("random.")
        ]
        assert offenders == [], f"난수 호출 잔존: {offenders}"

    def test_raises_when_real_data_missing(self):
        """★핵심★ 실데이터가 없으면 분석을 지어내지 않고 예외를 올린다."""
        with patch(
            "app.services.stock_analysis_service.real_ohlcv_sync", return_value=None
        ):
            with pytest.raises(MarketDataUnavailable):
                analyze_stock("005930")

    def test_basic_info_comes_from_real_series_not_hardcoded(self):
        """옛 하드코딩 시세(삼성전자 72,400원)를 그대로 돌려주지 않는다."""
        with patch(
            "app.services.stock_analysis_service.real_ohlcv_sync",
            return_value=_fake_ohlcv(base=88888.0),
        ):
            result = analyze_stock("005930")
        info = result["basic_info"]
        assert info["price"] != SAMPLE_STOCKS["005930"]["price"]
        assert info["price"] == _fake_ohlcv(base=88888.0)["closes"][-1]
        # 재무지표는 산출 불가 — 옛 값을 되살리지 않는다.
        assert info["fundamentals_available"] is False
        assert info["per"] is None and info["pbr"] is None and info["roe"] is None

    def test_response_declares_source_and_disclaimer(self):
        with patch(
            "app.services.stock_analysis_service.real_ohlcv_sync",
            return_value=_fake_ohlcv(),
        ):
            result = analyze_stock("005930")
        assert result["source"] == "fdr"
        assert "수익보장이 아니" in result["notice"]


# ── 17. SAMPLE_STOCKS ───────────────────────────────────────────────────────
class TestSampleStocks:
    def test_required_fields(self):
        for code, stock in SAMPLE_STOCKS.items():
            assert "name" in stock
            assert "price" in stock
            assert stock["price"] > 0

    def test_count(self):
        assert len(SAMPLE_STOCKS) == 5


# ── 18. API 라우터 (FastAPI TestClient) ──────────────────────────────────────
class TestStockAnalysisAPI:
    @pytest.fixture(autouse=True)
    def setup_client(self):
        """테스트용 FastAPI 앱 생성"""
        from fastapi import FastAPI
        from fastapi.testclient import TestClient
        from app.api.routes.stock_analysis import router, public_router
        test_app = FastAPI()
        test_app.include_router(router)
        test_app.include_router(public_router)
        self.client = TestClient(test_app)

    @pytest.fixture(autouse=True)
    def stub_market_data(self):
        """라우터는 이제 FDR 실데이터를 조회한다 — 네트워크 의존을 끊는다.

        "데이터 없으면 503" 규약은 `test_returns_503_when_data_unavailable` 에서
        별도로 고정한다.
        """
        from app.api.routes import stock_analysis as sa

        sa._cache.clear()
        with patch(
            "app.services.stock_analysis_service.real_ohlcv_sync",
            return_value=_fake_ohlcv(),
        ):
            yield

    def test_get_analysis(self):
        resp = self.client.get("/api/stocks/005930/analysis")
        assert resp.status_code == 200
        data = resp.json()
        assert data["name"] == "삼성전자"

    def test_get_analysis_404(self):
        resp = self.client.get("/api/stocks/999999/analysis")
        assert resp.status_code == 404

    def test_list_stocks(self):
        resp = self.client.get("/api/stocks/list")
        assert resp.status_code == 200
        data = resp.json()
        assert len(data) == 5

    def test_public_analysis(self):
        resp = self.client.get("/api/public/stocks/005930/analysis")
        assert resp.status_code == 200

    def test_returns_503_when_data_unavailable(self):
        """★§178★ 실데이터가 없으면 200 으로 가짜 분석을 주지 않는다.

        '종목을 찾을 수 없음(404)' 으로 뭉뚱그리지도 않는다 — 종목은 존재하고
        데이터만 없는 상황이므로 503 + 사유가 정확한 응답이다.
        """
        with patch(
            "app.services.stock_analysis_service.real_ohlcv_sync", return_value=None
        ):
            resp = self.client.get("/api/stocks/005930/analysis")
        assert resp.status_code == 503
        assert "추정치로 분석하지 않습니다" in resp.json()["detail"]

    def test_public_list(self):
        resp = self.client.get("/api/public/stocks/list")
        assert resp.status_code == 200

    def test_public_rate_limit(self):
        """IP당 5회 제한 테스트"""
        from app.api.routes.stock_analysis import _ip_counter
        _ip_counter.clear()
        for i in range(5):
            resp = self.client.get("/api/public/stocks/005930/analysis")
            assert resp.status_code == 200
        resp = self.client.get("/api/public/stocks/005930/analysis")
        assert resp.status_code == 429
