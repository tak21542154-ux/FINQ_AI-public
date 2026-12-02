"""
멀티 인스턴스 HTTP API 단위 테스트 (test_instance_dashboard.py)

테스트 항목:
1. GET  /api/instances            — 인스턴스 목록 (빈 목록)
2. GET  /api/instances            — 인스턴스 목록 (1건 반환)
3. POST /api/instances            — 인스턴스 생성 (mock 브로커, 201)
4. POST /api/instances            — 인스턴스 생성 실패 (ValueError → 400)
5. GET  /api/instances/dashboard  — 대시보드 조회 200
6. GET  /api/instances/{id}       — 상세 조회 (존재)
7. GET  /api/instances/{id}       — 상세 조회 (미존재 → 404)
8. PUT  /api/instances/{id}       — 이름 수정
9. PUT  /api/instances/{id}       — 미존재 인스턴스 수정 → 404
10. DELETE /api/instances/{id}    — 삭제 204
11. DELETE /api/instances/{id}    — 미존재 삭제 → 404
12. POST /api/instances/{id}/start  — 시작 성공
13. POST /api/instances/{id}/start  — 시작 실패 (ValueError → 400)
14. POST /api/instances/{id}/stop   — 중지 성공
15. POST /api/instances/{id}/stop   — 중지 실패 → 400
16. POST /api/instances/{id}/pause  — 일시정지 성공
17. POST /api/instances/{id}/strategies — 전략 할당 (201)
18. POST /api/instances/{id}/strategies — 중복 전략 할당 → 400
19. POST /api/instances/{id}/strategies — 미존재 인스턴스 → 404
20. 인증 없이 목록 조회 → 401
"""
import pytest
from unittest.mock import MagicMock, AsyncMock, patch
from fastapi.testclient import TestClient
from datetime import datetime, timezone


# ──────────────────────────────────────────────────────────────────────────────
# 헬퍼 함수
# ──────────────────────────────────────────────────────────────────────────────

def _make_instance(
    db_id: int = 1,
    user_id: int = 1,
    name: str = "테스트 인스턴스",
    broker_type: str = "mock",
    account_no: str = "123456789012",
    is_mock: bool = True,
    status: str = "stopped",
    config: dict | None = None,
):
    inst = MagicMock()
    inst.id = db_id
    inst.user_id = user_id
    inst.name = name
    inst.broker_type = broker_type
    inst.account_no = account_no
    inst.is_mock = is_mock
    inst.status = status
    inst.config = config or {}
    inst.created_at = datetime(2026, 3, 29, 0, 0, 0, tzinfo=timezone.utc)
    inst.instance_strategies = []
    return inst


def _client_with_user(mock_user):
    """TestClient — get_current_user 오버라이드, DB는 Mock"""
    from main import app
    from app.api.deps import get_current_user, get_db

    db_mock = MagicMock()
    db_mock.query.return_value.filter.return_value.order_by.return_value.all.return_value = []
    db_mock.query.return_value.filter.return_value.first.return_value = None

    app.dependency_overrides[get_current_user] = lambda: mock_user
    app.dependency_overrides[get_db] = lambda: db_mock

    client = TestClient(app)
    return client, db_mock, app


# ──────────────────────────────────────────────────────────────────────────────
# 1–2. GET /api/instances — 목록 조회
# ──────────────────────────────────────────────────────────────────────────────

class TestListInstances:
    def test_empty_list(self, mock_user):
        from main import app
        from app.api.deps import get_current_user, get_db

        db = MagicMock()
        db.query.return_value.filter.return_value.order_by.return_value.all.return_value = []

        app.dependency_overrides[get_current_user] = lambda: mock_user
        app.dependency_overrides[get_db] = lambda: db

        with TestClient(app) as client:
            resp = client.get("/api/instances")

        app.dependency_overrides.clear()
        assert resp.status_code == 200
        assert resp.json() == []

    def test_returns_instances(self, mock_user):
        from main import app
        from app.api.deps import get_current_user, get_db

        inst = _make_instance()
        db = MagicMock()
        db.query.return_value.filter.return_value.order_by.return_value.all.return_value = [inst]

        with patch("app.services.instance_manager.instance_manager.get_runtime_status", return_value="stopped"):
            app.dependency_overrides[get_current_user] = lambda: mock_user
            app.dependency_overrides[get_db] = lambda: db

            with TestClient(app) as client:
                resp = client.get("/api/instances")

        app.dependency_overrides.clear()
        assert resp.status_code == 200
        data = resp.json()
        assert len(data) == 1
        assert data[0]["id"] == 1
        assert data[0]["broker_type"] == "mock"


# ──────────────────────────────────────────────────────────────────────────────
# 3–4. POST /api/instances — 인스턴스 생성
# ──────────────────────────────────────────────────────────────────────────────

class TestCreateInstance:
    def test_create_success_201(self, mock_user):
        from main import app
        from app.api.deps import get_current_user, get_db

        inst = _make_instance()
        db = MagicMock()

        with patch("app.services.instance_manager.instance_manager.create_instance", return_value=inst), \
             patch("app.services.instance_manager.instance_manager.get_runtime_status", return_value="stopped"):
            app.dependency_overrides[get_current_user] = lambda: mock_user
            app.dependency_overrides[get_db] = lambda: db

            with TestClient(app) as client:
                resp = client.post("/api/instances", json={
                    "name": "테스트 인스턴스",
                    "broker_type": "mock",
                    "account_no": "123456789012",
                    "is_mock": True,
                })

        app.dependency_overrides.clear()
        assert resp.status_code == 201
        assert resp.json()["name"] == "테스트 인스턴스"

    def test_create_valueerror_returns_400(self, mock_user):
        from main import app
        from app.api.deps import get_current_user, get_db

        db = MagicMock()

        with patch(
            "app.services.instance_manager.instance_manager.create_instance",
            side_effect=ValueError("인스턴스 한도 초과"),
        ):
            app.dependency_overrides[get_current_user] = lambda: mock_user
            app.dependency_overrides[get_db] = lambda: db

            with TestClient(app) as client:
                resp = client.post("/api/instances", json={
                    "name": "테스트",
                    "broker_type": "mock",
                    "account_no": "000",
                })

        app.dependency_overrides.clear()
        assert resp.status_code == 400
        assert "인스턴스 한도 초과" in resp.json()["detail"]


# ──────────────────────────────────────────────────────────────────────────────
# 5. GET /api/instances/dashboard
# ──────────────────────────────────────────────────────────────────────────────

class TestDashboard:
    def test_dashboard_200(self, mock_user):
        from main import app
        from app.api.deps import get_current_user, get_db

        dashboard_data = {
            "total_instances": 2,
            "running": 1,
            "stopped": 1,
            "total_assets": 10_000_000,
            "total_profit": 500_000,
        }

        db = MagicMock()

        with patch(
            "app.services.instance_manager.instance_manager.get_dashboard",
            new=AsyncMock(return_value=dashboard_data),
        ):
            app.dependency_overrides[get_current_user] = lambda: mock_user
            app.dependency_overrides[get_db] = lambda: db

            with TestClient(app) as client:
                resp = client.get("/api/instances/dashboard")

        app.dependency_overrides.clear()
        assert resp.status_code == 200
        assert resp.json()["total_instances"] == 2


# ──────────────────────────────────────────────────────────────────────────────
# 6–7. GET /api/instances/{id} — 상세 조회
# ──────────────────────────────────────────────────────────────────────────────

class TestGetInstance:
    def test_get_existing(self, mock_user):
        from main import app
        from app.api.deps import get_current_user, get_db

        inst = _make_instance(db_id=5)
        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = inst

        with patch("app.services.instance_manager.instance_manager.get_runtime_status", return_value="stopped"):
            app.dependency_overrides[get_current_user] = lambda: mock_user
            app.dependency_overrides[get_db] = lambda: db

            with TestClient(app) as client:
                resp = client.get("/api/instances/5")

        app.dependency_overrides.clear()
        assert resp.status_code == 200
        assert resp.json()["id"] == 5

    def test_get_nonexistent_returns_404(self, mock_user):
        from main import app
        from app.api.deps import get_current_user, get_db

        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = None

        app.dependency_overrides[get_current_user] = lambda: mock_user
        app.dependency_overrides[get_db] = lambda: db

        with TestClient(app) as client:
            resp = client.get("/api/instances/999")

        app.dependency_overrides.clear()
        assert resp.status_code == 404


# ──────────────────────────────────────────────────────────────────────────────
# 8–9. PUT /api/instances/{id} — 수정
# ──────────────────────────────────────────────────────────────────────────────

class TestUpdateInstance:
    def test_update_name(self, mock_user):
        from main import app
        from app.api.deps import get_current_user, get_db

        inst = _make_instance(db_id=3)
        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = inst
        db.refresh = MagicMock()

        with patch("app.services.instance_manager.instance_manager.get_runtime_status", return_value="stopped"):
            app.dependency_overrides[get_current_user] = lambda: mock_user
            app.dependency_overrides[get_db] = lambda: db

            with TestClient(app) as client:
                resp = client.put("/api/instances/3", json={"name": "새 이름"})

        app.dependency_overrides.clear()
        assert resp.status_code == 200
        assert inst.name == "새 이름"

    def test_update_nonexistent_returns_404(self, mock_user):
        from main import app
        from app.api.deps import get_current_user, get_db

        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = None

        app.dependency_overrides[get_current_user] = lambda: mock_user
        app.dependency_overrides[get_db] = lambda: db

        with TestClient(app) as client:
            resp = client.put("/api/instances/999", json={"name": "없는 인스턴스"})

        app.dependency_overrides.clear()
        assert resp.status_code == 404


# ──────────────────────────────────────────────────────────────────────────────
# 10–11. DELETE /api/instances/{id}
# ──────────────────────────────────────────────────────────────────────────────

class TestDeleteInstance:
    def test_delete_204(self, mock_user):
        from main import app
        from app.api.deps import get_current_user, get_db

        inst = _make_instance(db_id=7, status="stopped")
        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = inst

        app.dependency_overrides[get_current_user] = lambda: mock_user
        app.dependency_overrides[get_db] = lambda: db

        with TestClient(app) as client:
            resp = client.delete("/api/instances/7")

        app.dependency_overrides.clear()
        assert resp.status_code == 204
        db.delete.assert_called_once_with(inst)
        db.commit.assert_called()

    def test_delete_nonexistent_returns_404(self, mock_user):
        from main import app
        from app.api.deps import get_current_user, get_db

        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = None

        app.dependency_overrides[get_current_user] = lambda: mock_user
        app.dependency_overrides[get_db] = lambda: db

        with TestClient(app) as client:
            resp = client.delete("/api/instances/999")

        app.dependency_overrides.clear()
        assert resp.status_code == 404


# ──────────────────────────────────────────────────────────────────────────────
# 12–16. 인스턴스 제어 (start / stop / pause)
# ──────────────────────────────────────────────────────────────────────────────

class TestInstanceControl:
    def test_start_success(self, mock_user):
        from main import app
        from app.api.deps import get_current_user, get_db

        db = MagicMock()

        with patch(
            "app.services.instance_manager.instance_manager.start_instance",
            new=AsyncMock(return_value={"status": "running", "instance_id": 1}),
        ):
            app.dependency_overrides[get_current_user] = lambda: mock_user
            app.dependency_overrides[get_db] = lambda: db

            with TestClient(app) as client:
                resp = client.post("/api/instances/1/start")

        app.dependency_overrides.clear()
        assert resp.status_code == 200
        assert resp.json()["status"] == "running"

    def test_start_valueerror_returns_400(self, mock_user):
        from main import app
        from app.api.deps import get_current_user, get_db

        db = MagicMock()

        with patch(
            "app.services.instance_manager.instance_manager.start_instance",
            new=AsyncMock(side_effect=ValueError("이미 실행 중")),
        ):
            app.dependency_overrides[get_current_user] = lambda: mock_user
            app.dependency_overrides[get_db] = lambda: db

            with TestClient(app) as client:
                resp = client.post("/api/instances/1/start")

        app.dependency_overrides.clear()
        assert resp.status_code == 400

    def test_stop_success(self, mock_user):
        from main import app
        from app.api.deps import get_current_user, get_db

        db = MagicMock()

        with patch(
            "app.services.instance_manager.instance_manager.stop_instance",
            new=AsyncMock(return_value={"status": "stopped", "instance_id": 2}),
        ):
            app.dependency_overrides[get_current_user] = lambda: mock_user
            app.dependency_overrides[get_db] = lambda: db

            with TestClient(app) as client:
                resp = client.post("/api/instances/2/stop")

        app.dependency_overrides.clear()
        assert resp.status_code == 200
        assert resp.json()["status"] == "stopped"

    def test_stop_valueerror_returns_400(self, mock_user):
        from main import app
        from app.api.deps import get_current_user, get_db

        db = MagicMock()

        with patch(
            "app.services.instance_manager.instance_manager.stop_instance",
            new=AsyncMock(side_effect=ValueError("이미 중지됨")),
        ):
            app.dependency_overrides[get_current_user] = lambda: mock_user
            app.dependency_overrides[get_db] = lambda: db

            with TestClient(app) as client:
                resp = client.post("/api/instances/2/stop")

        app.dependency_overrides.clear()
        assert resp.status_code == 400

    def test_pause_success(self, mock_user):
        from main import app
        from app.api.deps import get_current_user, get_db

        db = MagicMock()

        with patch(
            "app.services.instance_manager.instance_manager.pause_instance",
            new=AsyncMock(return_value={"status": "paused", "instance_id": 3}),
        ):
            app.dependency_overrides[get_current_user] = lambda: mock_user
            app.dependency_overrides[get_db] = lambda: db

            with TestClient(app) as client:
                resp = client.post("/api/instances/3/pause")

        app.dependency_overrides.clear()
        assert resp.status_code == 200
        assert resp.json()["status"] == "paused"


# ──────────────────────────────────────────────────────────────────────────────
# 17–19. POST /api/instances/{id}/strategies — 전략 할당
# ──────────────────────────────────────────────────────────────────────────────

class TestAssignStrategy:
    def test_assign_strategy_201(self, mock_user):
        from main import app
        from app.api.deps import get_current_user, get_db
        from app.models.models import InstanceStrategy as InstanceStrategyModel

        inst = _make_instance(db_id=10)
        db = MagicMock()

        # 인스턴스 조회 → 존재
        # 중복 체크 → 없음
        call_count = [0]

        def _query_side(*args, **kwargs):
            call_count[0] += 1
            m = MagicMock()
            if call_count[0] == 1:
                # 첫 번째 query: TradingInstance
                m.filter.return_value.first.return_value = inst
            else:
                # 두 번째 query: InstanceStrategy (중복 없음)
                m.filter.return_value.first.return_value = None
            return m

        db.query.side_effect = _query_side

        is_obj = MagicMock()
        is_obj.id = 1
        is_obj.instance_id = 10
        is_obj.strategy_id = 42
        is_obj.status = "active"
        db.refresh = MagicMock()

        with patch("app.api.routes.instances.InstanceStrategyModel", return_value=is_obj):
            app.dependency_overrides[get_current_user] = lambda: mock_user
            app.dependency_overrides[get_db] = lambda: db

            with TestClient(app) as client:
                resp = client.post("/api/instances/10/strategies", json={"strategy_id": 42})

        app.dependency_overrides.clear()
        assert resp.status_code == 201

    def test_assign_strategy_duplicate_returns_400(self, mock_user):
        from main import app
        from app.api.deps import get_current_user, get_db

        inst = _make_instance(db_id=10)
        db = MagicMock()

        call_count = [0]

        def _query_side(*args, **kwargs):
            call_count[0] += 1
            m = MagicMock()
            if call_count[0] == 1:
                m.filter.return_value.first.return_value = inst
            else:
                existing = MagicMock()
                existing.id = 99
                m.filter.return_value.first.return_value = existing
            return m

        db.query.side_effect = _query_side

        app.dependency_overrides[get_current_user] = lambda: mock_user
        app.dependency_overrides[get_db] = lambda: db

        with TestClient(app) as client:
            resp = client.post("/api/instances/10/strategies", json={"strategy_id": 42})

        app.dependency_overrides.clear()
        assert resp.status_code == 400
        assert "이미 할당된" in resp.json()["detail"]

    def test_assign_strategy_instance_not_found_404(self, mock_user):
        from main import app
        from app.api.deps import get_current_user, get_db

        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = None

        app.dependency_overrides[get_current_user] = lambda: mock_user
        app.dependency_overrides[get_db] = lambda: db

        with TestClient(app) as client:
            resp = client.post("/api/instances/999/strategies", json={"strategy_id": 1})

        app.dependency_overrides.clear()
        assert resp.status_code == 404


# ──────────────────────────────────────────────────────────────────────────────
# 20. 인증 없이 접근 → 401
# ──────────────────────────────────────────────────────────────────────────────

class TestAuthentication:
    def test_unauthenticated_returns_4xx(self):
        """인증 없이 접근 시 4xx (401 또는 403) 반환"""
        from main import app
        from app.api.deps import get_current_user

        # override 제거 → 실제 인증 흐름
        app.dependency_overrides.pop(get_current_user, None)

        with TestClient(app) as client:
            resp = client.get("/api/instances")

        assert resp.status_code in (401, 403)
