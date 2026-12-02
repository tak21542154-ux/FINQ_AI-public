"""
시장 API 테스트 (test_market.py)

테스트 항목:
1. GET /api/market/indices — KOSPI/KOSDAQ 지수 반환
2. GET /api/market/orderbook/{code} — 호가 10단계 반환
3. GET /api/market/chart/{code} — 캔들 데이터 반환
4. 지원하지 않는 종목코드 처리
5. 차트 period 파라미터별 캔들 개수 검증
"""

import pytest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient


# ── 공통 픽스처 ───────────────────────────────────────────────────────────────

@pytest.fixture
def client(mock_user):
    from main import app
    from app.api.deps import get_current_user
    app.dependency_overrides[get_current_user] = lambda: mock_user
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


# ════════════════════════════════════════════
# 1. 지수 조회
# ════════════════════════════════════════════

class TestMarketIndices:
    def test_indices_status_200(self, client):
        resp = client.get("/api/market/indices")
        assert resp.status_code == 200

    def test_indices_has_kospi_kosdaq(self, client):
        data = client.get("/api/market/indices").json()
        assert "kospi" in data
        assert "kosdaq" in data

    def test_kospi_fields(self, client):
        kospi = client.get("/api/market/indices").json()["kospi"]
        for field in ("name", "value", "change", "change_rate", "volume"):
            assert field in kospi, f"KOSPI 필드 누락: {field}"

    def test_kosdaq_fields(self, client):
        kosdaq = client.get("/api/market/indices").json()["kosdaq"]
        for field in ("name", "value", "change", "change_rate", "volume"):
            assert field in kosdaq, f"KOSDAQ 필드 누락: {field}"

    def test_kospi_value_positive(self, client):
        """KOSPI 지수는 실데이터(FDR) — 양수면 정상. 고정 상한 가정 금지(실데이터는 변동)."""
        value = client.get("/api/market/indices").json()["kospi"]["value"]
        assert value > 0, f"KOSPI 값 비정상: {value}"

    def test_updated_at_present(self, client):
        data = client.get("/api/market/indices").json()
        assert "updated_at" in data

    def test_updated_at_is_timezone_aware(self, client):
        """updated_at 이 오프셋 없는 naive 값이면 KST 클라이언트가 9시간 밀려 읽는다(Q-187)."""
        from datetime import datetime

        data = client.get("/api/market/indices").json()
        parsed = datetime.fromisoformat(data["updated_at"])
        assert parsed.tzinfo is not None, f"tzinfo 없음(naive): {data['updated_at']}"


# ════════════════════════════════════════════
# 2. 호가 조회
# ════════════════════════════════════════════

class TestMarketOrderbook:
    def test_orderbook_status_200(self, client):
        resp = client.get("/api/market/orderbook/005930")
        assert resp.status_code == 200

    def test_orderbook_levels_real_or_empty(self, client):
        """실시간 호가는 OCX bridge 연결 시에만 실데이터. 미연결 시 빈 배열(합성 금지 §178). 최대 10단계."""
        data = client.get("/api/market/orderbook/005930").json()
        assert isinstance(data["asks"], list) and isinstance(data["bids"], list)
        assert len(data["asks"]) <= 10 and len(data["bids"]) <= 10

    def test_orderbook_stock_code(self, client):
        data = client.get("/api/market/orderbook/005930").json()
        assert data["stock_code"] == "005930"

    def test_orderbook_ask_prices_ascending(self, client):
        """매도호가: 낮은 가격부터 높은 가격 순"""
        asks = client.get("/api/market/orderbook/005930").json()["asks"]
        prices = [a["price"] for a in asks]
        assert prices == sorted(prices), "매도호가 오름차순 정렬 필요"

    def test_orderbook_bid_prices_descending(self, client):
        """매수호가: 높은 가격부터 낮은 가격 순"""
        bids = client.get("/api/market/orderbook/005930").json()["bids"]
        prices = [b["price"] for b in bids]
        assert prices == sorted(prices, reverse=True), "매수호가 내림차순 정렬 필요"

    def test_orderbook_unknown_code_returns_503(self, client):
        """미등록 종목코드는 실데이터 없음 → 503 (가짜 호가 생성 금지 §178)"""
        resp = client.get("/api/market/orderbook/999999")
        assert resp.status_code == 503

    def test_orderbook_quantity_positive(self, client):
        """수량은 항상 양수"""
        data = client.get("/api/market/orderbook/000660").json()
        for level in data["asks"] + data["bids"]:
            assert level["quantity"] > 0


# ════════════════════════════════════════════
# 3. 차트 데이터
# ════════════════════════════════════════════

class TestMarketChart:
    def test_chart_status_200(self, client):
        resp = client.get("/api/market/chart/005930")
        assert resp.status_code == 200

    def test_chart_returns_list(self, client):
        data = client.get("/api/market/chart/005930").json()
        assert isinstance(data, list)

    def test_chart_candle_fields(self, client):
        candles = client.get("/api/market/chart/005930").json()
        assert len(candles) > 0
        candle = candles[0]
        for field in ("date", "open", "high", "low", "close", "volume"):
            assert field in candle, f"캔들 필드 누락: {field}"

    def test_chart_high_gte_low(self, client):
        """고가 >= 저가 항상 성립"""
        candles = client.get("/api/market/chart/005930").json()
        for c in candles:
            assert c["high"] >= c["low"], f"고가<저가 오류: {c}"

    def test_chart_volume_positive(self, client):
        candles = client.get("/api/market/chart/005930").json()
        for c in candles:
            assert c["volume"] > 0

    def test_chart_period_1w(self, client):
        """1W 기간: 최대 7 거래일 이하"""
        candles = client.get("/api/market/chart/005930?period=1W").json()
        assert len(candles) <= 7

    def test_chart_period_1m(self, client):
        """1M 기간: 최대 30 거래일 이하"""
        candles = client.get("/api/market/chart/005930?period=1M").json()
        assert len(candles) <= 30

    def test_chart_period_3m(self, client):
        """3M 기간: 최대 90 거래일 이하"""
        candles = client.get("/api/market/chart/005930?period=3M").json()
        assert len(candles) <= 90

    def test_chart_dates_ascending(self, client):
        """날짜 오름차순 정렬"""
        candles = client.get("/api/market/chart/005930?period=1M").json()
        dates = [c["date"] for c in candles]
        assert dates == sorted(dates), "차트 날짜 오름차순 정렬 필요"

    def test_chart_period_1y(self, client):
        """1Y 기간: 최대 252 거래일 이하 (주말 제외)"""
        candles = client.get("/api/market/chart/005930?period=1Y").json()
        assert len(candles) <= 252, f"1Y 캔들 개수 초과: {len(candles)}"

    def test_chart_unknown_code_returns_candles(self, client):
        """알 수 없는 종목코드도 기본값으로 캔들 반환"""
        resp = client.get("/api/market/chart/999999?period=1W")
        assert resp.status_code == 200
        candles = resp.json()
        assert isinstance(candles, list)

    def test_orderbook_unknown_code_no_synthetic(self, client):
        """알 수 없는 종목코드는 실데이터 없음 → 503 (기본/가짜 호가 금지 §178)"""
        resp = client.get("/api/market/orderbook/999999")
        assert resp.status_code == 503

    def test_indices_updated_at_iso_format(self, client):
        """updated_at 필드가 유효한 ISO 8601 형식인지 확인"""
        data = client.get("/api/market/indices").json()
        updated_at = data.get("updated_at", "")
        assert len(updated_at) > 0, "updated_at 값 없음"
        # ISO 형식: YYYY-MM-DDTHH:MM:SS... 포함 확인
        assert "T" in updated_at or "-" in updated_at, f"ISO 형식 아님: {updated_at}"
