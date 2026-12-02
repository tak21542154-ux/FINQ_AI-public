"""
코인 포트폴리오 대시보드 API 테스트 (test_coin_portfolio.py)

테스트 항목:
1. GET /api/crypto/portfolio/summary — 포트폴리오 요약 KPI
2. GET /api/crypto/portfolio/holdings — 보유 코인 목록
3. GET /api/crypto/portfolio/performance — 전략 성과 목록
"""

import pytest
from unittest.mock import AsyncMock, patch, MagicMock
from fastapi.testclient import TestClient


# ── 공통 픽스처 ───────────────────────────────────────────────────────────────

@pytest.fixture
def client():
    from main import app
    return TestClient(app)


@pytest.fixture
def auth_headers(client):
    """테스트용 JWT 토큰 획득"""
    resp = client.post("/api/auth/login", json={"username": "admin", "password": "admin1234"})
    if resp.status_code == 200:
        token = resp.json().get("access_token", "")
        return {"Authorization": f"Bearer {token}"}
    return {"Authorization": "Bearer test_token"}


# ══════════════════════════════════════════════════════════════════════════════
# 1. GET /api/crypto/portfolio/summary
# ══════════════════════════════════════════════════════════════════════════════

class TestPortfolioSummary:

    def test_summary_requires_auth(self, client):
        """인증 없이 요청 시 401 또는 403 반환"""
        resp = client.get("/api/crypto/portfolio/summary")
        assert resp.status_code in (401, 403)

    def test_summary_returns_200_with_auth(self, client, auth_headers):
        """인증된 요청 시 200 반환"""
        resp = client.get("/api/crypto/portfolio/summary", headers=auth_headers)
        assert resp.status_code == 200

    def test_summary_has_total_balance(self, client, auth_headers):
        """total_balance_krw 필드 존재"""
        resp = client.get("/api/crypto/portfolio/summary", headers=auth_headers)
        data = resp.json()
        assert "total_balance_krw" in data

    def test_summary_has_active_strategies(self, client, auth_headers):
        """active_strategies 필드 존재"""
        resp = client.get("/api/crypto/portfolio/summary", headers=auth_headers)
        data = resp.json()
        assert "active_strategies" in data

    def test_summary_active_strategies_non_negative(self, client, auth_headers):
        """active_strategies 는 0 이상"""
        resp = client.get("/api/crypto/portfolio/summary", headers=auth_headers)
        data = resp.json()
        assert data["active_strategies"] >= 0

    def test_summary_has_total_trades(self, client, auth_headers):
        """total_trades 필드 존재"""
        resp = client.get("/api/crypto/portfolio/summary", headers=auth_headers)
        data = resp.json()
        assert "total_trades" in data

    def test_summary_has_exchanges_list(self, client, auth_headers):
        """exchanges 배열 필드 존재"""
        resp = client.get("/api/crypto/portfolio/summary", headers=auth_headers)
        data = resp.json()
        assert "exchanges" in data
        assert isinstance(data["exchanges"], list)


# ══════════════════════════════════════════════════════════════════════════════
# 2. GET /api/crypto/portfolio/holdings
# ══════════════════════════════════════════════════════════════════════════════

class TestPortfolioHoldings:

    def test_holdings_requires_auth(self, client):
        """인증 없이 요청 시 401 또는 403 반환"""
        resp = client.get("/api/crypto/portfolio/holdings")
        assert resp.status_code in (401, 403)

    def test_holdings_returns_200_with_auth(self, client, auth_headers):
        """인증된 요청 시 200 반환"""
        resp = client.get("/api/crypto/portfolio/holdings", headers=auth_headers)
        assert resp.status_code == 200

    def test_holdings_returns_list(self, client, auth_headers):
        """응답에 보유 목록 + 빈 상태 사유가 함께 온다(§178).

        예전에는 배열만 돌려줬는데, 그러면 '키가 없어서 못 불러온 것' 과
        '정말 보유가 없는 것' 이 화면에서 구분되지 않는다.
        코인 잔고(`/api/crypto/balance`)와 같은 계약으로 맞췄다.
        """
        resp = client.get("/api/crypto/portfolio/holdings", headers=auth_headers)
        data = resp.json()
        assert isinstance(data, dict)
        assert isinstance(data["holdings"], list)
        assert isinstance(data["linked"], bool)

    def test_holdings_item_has_symbol(self, client, auth_headers):
        """보유 항목에 symbol 필드 존재 (데이터가 있을 경우)"""
        resp = client.get("/api/crypto/portfolio/holdings", headers=auth_headers)
        holdings = resp.json()["holdings"]
        if holdings:
            assert "symbol" in holdings[0]

    def test_holdings_item_has_pnl_pct(self, client, auth_headers):
        """보유 항목에 pnl_pct(수익률%) 필드 존재 (데이터가 있을 경우)"""
        resp = client.get("/api/crypto/portfolio/holdings", headers=auth_headers)
        holdings = resp.json()["holdings"]
        if holdings:
            assert "pnl_pct" in holdings[0]


# ══════════════════════════════════════════════════════════════════════════════
# 3. GET /api/crypto/portfolio/performance
# ══════════════════════════════════════════════════════════════════════════════

class TestPortfolioPerformance:

    def test_performance_requires_auth(self, client):
        """인증 없이 요청 시 401 또는 403 반환"""
        resp = client.get("/api/crypto/portfolio/performance")
        assert resp.status_code in (401, 403)

    def test_performance_returns_200_with_auth(self, client, auth_headers):
        """인증된 요청 시 200 반환"""
        resp = client.get("/api/crypto/portfolio/performance", headers=auth_headers)
        assert resp.status_code == 200

    def test_performance_returns_list(self, client, auth_headers):
        """응답이 배열 형태"""
        resp = client.get("/api/crypto/portfolio/performance", headers=auth_headers)
        data = resp.json()
        assert isinstance(data, list)

    def test_performance_item_has_id(self, client, auth_headers):
        """전략 성과 항목에 id 필드 존재 (데이터가 있을 경우)"""
        resp = client.get("/api/crypto/portfolio/performance", headers=auth_headers)
        data = resp.json()
        if data:
            assert "id" in data[0]

    def test_performance_item_has_pnl_pct(self, client, auth_headers):
        """전략 성과 항목에 pnl_pct 필드 존재 (데이터가 있을 경우)"""
        resp = client.get("/api/crypto/portfolio/performance", headers=auth_headers)
        data = resp.json()
        if data:
            assert "pnl_pct" in data[0]

    def test_performance_item_win_rate_range(self, client, auth_headers):
        """win_rate 은 0~100 범위 (데이터가 있을 경우)"""
        resp = client.get("/api/crypto/portfolio/performance", headers=auth_headers)
        data = resp.json()
        if data:
            for item in data:
                assert 0 <= item.get("win_rate", 50) <= 100
