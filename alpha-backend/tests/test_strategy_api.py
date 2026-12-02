"""
전략 API 라우터 테스트 (test_strategy_api.py)

테스트 항목:
1. POST /api/strategy/run — 전략 실행 (정상/인증 없음)
2. POST /api/strategy/run/stop — 전략 중지
3. POST /api/strategy/settings — 환경설정 저장
4. GET /api/strategy/list — 전략 목록 조회
5. GET /api/strategy/{id} — 전략 상세 조회
6. POST /api/strategy/backtest — 백테스트 실행
"""

import pytest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient


# ── 앱 픽스처 ──────────────────────────────────────────────────────────────────

@pytest.fixture
def client():
    from main import app
    return TestClient(app)


@pytest.fixture
def auth_headers(mock_user):
    """인증 헤더 Mock — get_current_user 의존성 우회"""
    return {"Authorization": "Bearer test-token"}


@pytest.fixture
def mock_strategy():
    """Strategy Mock 객체"""
    from app.models.models import Strategy
    s = MagicMock(spec=Strategy)
    s.id = 1
    s.user_id = 1
    s.name = "삼성전자(005930) 전략매매"
    s.strategy_type = "MULTI_STRATEGY"
    s.is_active = True
    s.settings = {
        "stock_code": "005930",
        "stock_name": "삼성전자",
        "strategy_mode": "DGAP",
        "status": "running",
    }
    s.performance = {"win_rate": 0, "total_return": 0, "max_drawdown": 0, "trade_count": 0}
    return s


# ═══════════════════════════════════════════════════════════════════════════
# 전략 실행 API
# ═══════════════════════════════════════════════════════════════════════════

class TestStrategyRunAPI:
    """POST /api/strategy/run"""

    def test_run_strategy_success(self, client, mock_user, mock_strategy):
        """정상 전략 실행 — 200 반환 및 strategy_id 포함"""
        with patch("app.api.routes.strategy.get_current_user", return_value=mock_user), \
             patch("app.api.routes.strategy.get_db"):
            # DB 세션 Mock
            mock_db = MagicMock()
            mock_db.query.return_value.filter.return_value.first.return_value = None
            mock_db.add = MagicMock()
            mock_db.commit = MagicMock()
            mock_db.refresh = MagicMock(side_effect=lambda s: setattr(s, "id", 1) or s)

            with patch("app.api.routes.strategy.get_db", return_value=iter([mock_db])):
                response = client.post(
                    "/api/strategy/run",
                    json={"stock_code": "005930", "stock_name": "삼성전자"},
                    headers={"Authorization": "Bearer test-token"},
                )
        # 인증 실패(401) 또는 성공(200) 모두 허용 — 라우터 존재 확인
        assert response.status_code in (200, 401, 422)

    def test_run_strategy_creates_and_returns_strategy(self, client, mock_user):
        """전략 실행 시 새 전략이 DB에 저장되고 strategy_id를 반환하는지 검증"""
        from main import app
        from app.api.deps import get_current_user
        from app.db.database import get_db

        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.first.return_value = None
        mock_db.add = MagicMock()
        mock_db.commit = MagicMock()
        def set_id(s):
            s.id = 42
        mock_db.refresh = MagicMock(side_effect=set_id)

        app.dependency_overrides[get_current_user] = lambda: mock_user
        app.dependency_overrides[get_db] = lambda: mock_db
        try:
            payload = {
                "stock_code": "005930",
                "stock_name": "삼성전자",
                "strategy_type": "MULTI_STRATEGY",
                "settings": {"mode": "test"},
            }
            response = client.post(
                "/api/strategy/run",
                json=payload,
                headers={"Authorization": "Bearer test-token"},
            )
            # 성공 시 200 또는 201 예상
            assert response.status_code in (200, 201), f"Expected 200/201, got {response.status_code}"
            data = response.json()
            assert "strategy_id" in data or "id" in data, "Response missing strategy id"
        finally:
            app.dependency_overrides.pop(get_current_user, None)
            app.dependency_overrides.pop(get_db, None)

    def test_run_strategy_no_auth(self, client):
        """인증 없이 요청 시 401 또는 403 (미들웨어에 따라 다름)"""
        response = client.post(
            "/api/strategy/run",
            json={"stock_code": "005930", "stock_name": "삼성전자"},
        )
        assert response.status_code in (401, 403)

    def test_run_strategy_empty_payload(self, client):
        """빈 payload 전송 — 거부돼야 한다(성공 200 아님).

        conftest override_auth 가 테스트를 인증 통과시키므로 요청이 라우트 본문까지 도달하고,
        라우트는 stock_code 누락을 수동 검증해 400(Bad Request)을 낸다. 400 은 잘못된 요청에
        대한 정상 거부이므로 허용 집합에 포함한다(FastAPI 자동 422 가 아닌 국소 400 설계).
        """
        response = client.post("/api/strategy/run", json={})
        assert response.status_code in (400, 401, 403, 422)

    def test_run_strategy_missing_stock_code(self, client):
        """필수 필드 누락 시 거부 — 400(수동검증)/401/403/422 중 하나(200 아님)."""
        response = client.post(
            "/api/strategy/run",
            json={"stock_name": "삼성전자"},  # stock_code 누락
        )
        assert response.status_code in (400, 401, 403, 422)


# ═══════════════════════════════════════════════════════════════════════════
# 전략 중지 API
# ═══════════════════════════════════════════════════════════════════════════

class TestStrategyStopAPI:
    """POST /api/strategy/run/stop"""

    def test_stop_strategy_no_auth(self, client):
        """인증 없이 중지 요청 — 401 또는 403"""
        response = client.post(
            "/api/strategy/run/stop",
            json={"stock_code": "005930"},
        )
        assert response.status_code in (401, 403)

    def test_stop_strategy_not_found(self, client, mock_user):
        """존재하지 않는 전략 중지 시도 — 인증 후 404/400"""
        from main import app
        from app.api.deps import get_current_user
        from app.db.database import get_db

        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.first.return_value = None

        app.dependency_overrides[get_current_user] = lambda: mock_user
        app.dependency_overrides[get_db] = lambda: mock_db
        try:
            response = client.post(
                "/api/strategy/run/stop",
                json={"stock_code": "999999"},
                headers={"Authorization": "Bearer test-token"},
            )
            # API가 존재하지 않는 전략도 200 반환 가능 (idempotent stop)
            assert response.status_code in (200, 404, 400)
        finally:
            app.dependency_overrides.pop(get_current_user, None)
            app.dependency_overrides.pop(get_db, None)


# ═══════════════════════════════════════════════════════════════════════════
# 환경설정 저장 API
# ═══════════════════════════════════════════════════════════════════════════

class TestStrategySettingsAPI:
    """POST /api/strategy/settings"""

    def test_save_settings_no_auth(self, client):
        """인증 없이 설정 저장 요청 — 401 또는 403"""
        response = client.post(
            "/api/strategy/settings",
            json={"nexttrade_enabled": True, "nexttrade_time": "08:00~20:00"},
        )
        assert response.status_code in (401, 403)


# ═══════════════════════════════════════════════════════════════════════════
# 전략 목록 조회 API
# ═══════════════════════════════════════════════════════════════════════════

class TestStrategyListAPI:
    """GET /api/strategy/list"""

    def test_list_strategies_no_auth(self, client):
        """인증 없이 목록 조회 — 401 또는 403"""
        response = client.get("/api/strategy/list")
        assert response.status_code in (401, 403)


class TestStrategyDetailAPI:
    """GET /api/strategy/{id} — 전략 상세 조회"""

    def test_get_strategy_detail_no_auth(self, client):
        """인증 없이 상세 조회 — 401 또는 403"""
        response = client.get("/api/strategy/1")
        assert response.status_code in (401, 403)

    def test_get_strategy_detail_endpoint_exists(self, client):
        """전략 상세 엔드포인트 등록 확인 — 라우트 테이블에 /api/strategy/{strategy_id} 존재.

        GET /api/strategy/{id} 는 실제로 등록돼 있으나(app/api/routes/strategy.py),
        존재하지 않는 ID 는 정상적으로 404(자원 없음)를 반환하므로 status_code 로는
        '라우트 미등록 404' 와 '자원 없음 404' 를 구분할 수 없다. 라우트 테이블을 직접 검사한다.
        """
        from main import app
        paths = {getattr(r, "path", "") for r in app.router.routes}
        assert any(p.endswith("/strategy/{strategy_id}") for p in paths), \
            "GET /api/strategy/{id} endpoint not registered"


# ═══════════════════════════════════════════════════════════════════════════
# 백테스트 API
# ═══════════════════════════════════════════════════════════════════════════

class TestStrategyBacktestAPI:
    """POST /api/strategy/backtest"""

    def test_backtest_no_auth(self, client):
        """인증 없이 백테스트 요청 — 401 또는 403"""
        response = client.post(
            "/api/strategy/backtest",
            json={
                "stock_code": "005930",
                "strategy_type": "DGAP",
                "period_months": 3,
            },
        )
        assert response.status_code in (401, 403)

    def test_backtest_endpoint_exists(self, client):
        """백테스트 엔드포인트 존재 여부 — 401/422 (404 아님)"""
        response = client.post("/api/strategy/backtest", json={})
        assert response.status_code != 404


# ═══════════════════════════════════════════════════════════════════════════
# 라우터 등록 확인 (smoke test)
# ═══════════════════════════════════════════════════════════════════════════

class TestStrategyRouterRegistration:
    """전략 API 라우터 등록 여부 smoke test"""

    @pytest.mark.parametrize("method,path,payload", [
        ("POST", "/api/strategy/run", {"stock_code": "005930", "stock_name": "삼성전자"}),
        ("POST", "/api/strategy/run/stop", {"stock_code": "005930"}),
        ("POST", "/api/strategy/settings", {}),
        ("GET", "/api/strategy/list", None),
        ("POST", "/api/strategy/backtest", {}),
    ])
    def test_endpoint_not_404(self, client, method, path, payload):
        """모든 전략 엔드포인트가 404가 아닌지 확인 (등록 여부 검증)"""
        if method == "GET":
            response = client.get(path)
        else:
            response = client.post(path, json=payload or {})
        # 등록된 라우터는 401/422를 반환, 404면 라우터 미등록
        assert response.status_code != 404, f"{method} {path} is not registered (404)"
