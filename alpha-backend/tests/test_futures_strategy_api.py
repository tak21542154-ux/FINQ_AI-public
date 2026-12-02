"""
선물 자동매매 전략 API 라우터 단위 테스트 (test_futures_strategy_api.py)

커버리지:
  POST   /api/futures/strategy          — 전략 생성 (dry_run/live)
  GET    /api/futures/strategy          — 전체 목록
  GET    /api/futures/strategy/summary  — 통합 요약
  GET    /api/futures/strategy/{id}     — 단일 스냅샷
  POST   /api/futures/strategy/{id}/stop  — 중단
  POST   /api/futures/strategy/{id}/start — 재시작
  DELETE /api/futures/strategy/{id}    — 삭제
  GET    /api/futures/strategy/{id}/logs  — 거래 로그
"""

import pytest
from fastapi.testclient import TestClient
from unittest.mock import patch, MagicMock

from main import app

client = TestClient(app)


# ── 헬퍼 ─────────────────────────────────────────────────────────────────────

def _create_payload(**overrides):
    base = {
        "name": "테스트전략",
        "strategy_type": "trend_following",
        "exchange": "tapbit",
        "symbol": "BTC/USDT:USDT",
        "leverage": 5,
        "margin_mode": "cross",
        "position_usdt": 100.0,
        "stop_loss_pct": 2.0,
        "take_profit_pct": 4.0,
        "dry_run": True,
        "ema_fast": 9,
        "ema_slow": 21,
        "rsi_period": 14,
        "rsi_ob": 70.0,
        "rsi_os": 30.0,
        "funding_threshold": 0.05,
    }
    base.update(overrides)
    return base


# ── 1. 전략 생성 ──────────────────────────────────────────────────────────────

class TestCreateStrategy:

    def test_create_dry_run_returns_201(self):
        """dry_run=True 기본 생성 → 201"""
        res = client.post("/api/futures/strategy", json=_create_payload())
        assert res.status_code == 201

    def test_create_response_has_ok(self):
        res = client.post("/api/futures/strategy", json=_create_payload())
        data = res.json()
        assert data["ok"] is True

    def test_create_response_has_strategy_id(self):
        res = client.post("/api/futures/strategy", json=_create_payload())
        data = res.json()
        assert "strategy_id" in data
        assert len(data["strategy_id"]) > 0

    def test_create_response_has_snapshot(self):
        res = client.post("/api/futures/strategy", json=_create_payload())
        data = res.json()
        assert "snapshot" in data

    def test_create_message_contains_name(self):
        res = client.post("/api/futures/strategy", json=_create_payload(name="MY전략"))
        data = res.json()
        assert "MY전략" in data["message"]

    def test_create_dry_run_message(self):
        res = client.post("/api/futures/strategy", json=_create_payload(dry_run=True))
        data = res.json()
        assert "DRY-RUN" in data["message"]

    def test_create_momentum_strategy(self):
        res = client.post("/api/futures/strategy", json=_create_payload(strategy_type="momentum"))
        assert res.status_code == 201

    def test_create_funding_arb_strategy(self):
        res = client.post("/api/futures/strategy", json=_create_payload(strategy_type="funding_arb"))
        assert res.status_code == 201

    def test_create_live_without_consent_blocked(self):
        """live 모드에서 사전동의 없으면 403 차단 (실거래 게이트)"""
        res = client.post(
            "/api/futures/strategy",
            json=_create_payload(dry_run=False, live_consent=False),
        )
        assert res.status_code == 403

    def test_create_live_with_consent_adapter_fail_no_silent_fallback(self):
        """live + 사전동의 but 실전 어댑터 초기화 실패 → 503 (조용한 dry-run 강등 금지).

        §178: 가짜 체결을 남기지 않도록 실패를 표면화한다.
        """
        with patch(
            "app.adapters.ccxt_adapter.CCXTAdapter",
            side_effect=Exception("API 키 없음"),
        ):
            res = client.post(
                "/api/futures/strategy",
                json=_create_payload(dry_run=False, live_consent=True),
            )
        assert res.status_code == 503

    def test_create_invalid_strategy_type(self):
        """알 수 없는 strategy_type → 422"""
        res = client.post("/api/futures/strategy", json=_create_payload(strategy_type="unknown_type"))
        assert res.status_code == 422

    def test_create_leverage_below_min(self):
        """레버리지 0 → 422"""
        res = client.post("/api/futures/strategy", json=_create_payload(leverage=0))
        assert res.status_code == 422

    def test_create_leverage_above_max(self):
        """레버리지 101 → 422"""
        res = client.post("/api/futures/strategy", json=_create_payload(leverage=101))
        assert res.status_code == 422

    def test_create_position_usdt_negative(self):
        """position_usdt 음수 → 422"""
        res = client.post("/api/futures/strategy", json=_create_payload(position_usdt=-10.0))
        assert res.status_code == 422

    def test_snapshot_status_is_running(self):
        """생성 직후 snapshot status는 running"""
        res = client.post("/api/futures/strategy", json=_create_payload())
        data = res.json()
        assert data["snapshot"]["status"] == "running"


# ── 2. 전략 목록 ──────────────────────────────────────────────────────────────

class TestListStrategies:

    def test_list_returns_200(self):
        res = client.get("/api/futures/strategy")
        assert res.status_code == 200

    def test_list_has_total_and_strategies(self):
        res = client.get("/api/futures/strategy")
        data = res.json()
        assert "total" in data
        assert "strategies" in data
        assert isinstance(data["strategies"], list)

    def test_list_after_create_increases_count(self):
        before = client.get("/api/futures/strategy").json()["total"]
        client.post("/api/futures/strategy", json=_create_payload())
        after = client.get("/api/futures/strategy").json()["total"]
        assert after >= before + 1

    def test_list_has_active_field(self):
        res = client.get("/api/futures/strategy")
        data = res.json()
        assert "active" in data


# ── 3. 통합 요약 ──────────────────────────────────────────────────────────────

class TestStrategySummary:

    def test_summary_returns_200(self):
        res = client.get("/api/futures/strategy/summary")
        assert res.status_code == 200

    def test_summary_has_required_keys(self):
        res = client.get("/api/futures/strategy/summary")
        data = res.json()
        for key in ["strategy_count", "active_count", "total_pnl", "total_trades", "win_rate", "strategies"]:
            assert key in data, f"'{key}' 누락"

    def test_summary_strategies_is_list(self):
        res = client.get("/api/futures/strategy/summary")
        data = res.json()
        assert isinstance(data["strategies"], list)

    def test_summary_win_rate_between_0_and_100(self):
        # 전략을 하나 만들고 요약 조회
        client.post("/api/futures/strategy", json=_create_payload())
        res = client.get("/api/futures/strategy/summary")
        data = res.json()
        assert 0.0 <= data["win_rate"] <= 100.0

    def test_summary_strategy_items_have_id_and_pnl(self):
        client.post("/api/futures/strategy", json=_create_payload())
        res = client.get("/api/futures/strategy/summary")
        data = res.json()
        if data["strategies"]:
            item = data["strategies"][0]
            assert "id" in item
            assert "pnl" in item


# ── 4. 단일 전략 조회 ─────────────────────────────────────────────────────────

class TestGetStrategy:

    def test_get_existing_returns_200(self):
        create_res = client.post("/api/futures/strategy", json=_create_payload())
        sid = create_res.json()["strategy_id"]
        res = client.get(f"/api/futures/strategy/{sid}")
        assert res.status_code == 200

    def test_get_snapshot_has_strategy_id(self):
        create_res = client.post("/api/futures/strategy", json=_create_payload())
        sid = create_res.json()["strategy_id"]
        res = client.get(f"/api/futures/strategy/{sid}")
        data = res.json()
        assert data["strategy_id"] == sid

    def test_get_nonexistent_returns_404(self):
        res = client.get("/api/futures/strategy/not-exist-id")
        assert res.status_code == 404

    def test_get_snapshot_has_status(self):
        create_res = client.post("/api/futures/strategy", json=_create_payload())
        sid = create_res.json()["strategy_id"]
        res = client.get(f"/api/futures/strategy/{sid}")
        data = res.json()
        assert "status" in data


# ── 5. 전략 중단 ──────────────────────────────────────────────────────────────

class TestStopStrategy:

    def test_stop_existing_returns_200(self):
        create_res = client.post("/api/futures/strategy", json=_create_payload())
        sid = create_res.json()["strategy_id"]
        res = client.post(f"/api/futures/strategy/{sid}/stop")
        assert res.status_code == 200

    def test_stop_response_has_ok(self):
        create_res = client.post("/api/futures/strategy", json=_create_payload())
        sid = create_res.json()["strategy_id"]
        res = client.post(f"/api/futures/strategy/{sid}/stop")
        data = res.json()
        assert data["ok"] is True

    def test_stop_snapshot_status_is_stopped(self):
        create_res = client.post("/api/futures/strategy", json=_create_payload())
        sid = create_res.json()["strategy_id"]
        res = client.post(f"/api/futures/strategy/{sid}/stop")
        data = res.json()
        assert data["snapshot"]["status"] == "stopped"

    def test_stop_nonexistent_returns_404(self):
        res = client.post("/api/futures/strategy/nonexistent/stop")
        assert res.status_code == 404


# ── 6. 전략 재시작 ────────────────────────────────────────────────────────────

class TestRestartStrategy:

    def test_restart_after_stop_returns_200(self):
        create_res = client.post("/api/futures/strategy", json=_create_payload())
        sid = create_res.json()["strategy_id"]
        client.post(f"/api/futures/strategy/{sid}/stop")
        res = client.post(f"/api/futures/strategy/{sid}/start")
        assert res.status_code == 200

    def test_restart_snapshot_status_is_running(self):
        create_res = client.post("/api/futures/strategy", json=_create_payload())
        sid = create_res.json()["strategy_id"]
        client.post(f"/api/futures/strategy/{sid}/stop")
        res = client.post(f"/api/futures/strategy/{sid}/start")
        data = res.json()
        assert data["snapshot"]["status"] == "running"

    def test_restart_nonexistent_returns_404(self):
        res = client.post("/api/futures/strategy/nonexistent/start")
        assert res.status_code == 404


# ── 7. 전략 삭제 ──────────────────────────────────────────────────────────────

class TestDeleteStrategy:

    def test_delete_existing_returns_200(self):
        create_res = client.post("/api/futures/strategy", json=_create_payload())
        sid = create_res.json()["strategy_id"]
        res = client.delete(f"/api/futures/strategy/{sid}")
        assert res.status_code == 200

    def test_delete_response_has_ok(self):
        create_res = client.post("/api/futures/strategy", json=_create_payload())
        sid = create_res.json()["strategy_id"]
        res = client.delete(f"/api/futures/strategy/{sid}")
        data = res.json()
        assert data["ok"] is True

    def test_delete_then_get_returns_404(self):
        create_res = client.post("/api/futures/strategy", json=_create_payload())
        sid = create_res.json()["strategy_id"]
        client.delete(f"/api/futures/strategy/{sid}")
        res = client.get(f"/api/futures/strategy/{sid}")
        assert res.status_code == 404

    def test_delete_nonexistent_returns_404(self):
        res = client.delete("/api/futures/strategy/nonexistent")
        assert res.status_code == 404

    def test_delete_reduces_total_count(self):
        create_res = client.post("/api/futures/strategy", json=_create_payload())
        sid = create_res.json()["strategy_id"]
        before = client.get("/api/futures/strategy").json()["total"]
        client.delete(f"/api/futures/strategy/{sid}")
        after = client.get("/api/futures/strategy").json()["total"]
        assert after == before - 1


# ── 8. 거래 로그 ──────────────────────────────────────────────────────────────

class TestStrategyLogs:

    def test_logs_existing_returns_200(self):
        create_res = client.post("/api/futures/strategy", json=_create_payload())
        sid = create_res.json()["strategy_id"]
        res = client.get(f"/api/futures/strategy/{sid}/logs")
        assert res.status_code == 200

    def test_logs_has_strategy_id(self):
        create_res = client.post("/api/futures/strategy", json=_create_payload())
        sid = create_res.json()["strategy_id"]
        res = client.get(f"/api/futures/strategy/{sid}/logs")
        data = res.json()
        assert data["strategy_id"] == sid

    def test_logs_has_total_logs(self):
        create_res = client.post("/api/futures/strategy", json=_create_payload())
        sid = create_res.json()["strategy_id"]
        res = client.get(f"/api/futures/strategy/{sid}/logs")
        data = res.json()
        assert "total_logs" in data

    def test_logs_initial_empty(self):
        create_res = client.post("/api/futures/strategy", json=_create_payload())
        sid = create_res.json()["strategy_id"]
        res = client.get(f"/api/futures/strategy/{sid}/logs")
        data = res.json()
        assert isinstance(data["logs"], list)
        # 초기 생성 직후엔 로그 0개 또는 소수
        assert data["total_logs"] >= 0

    def test_logs_nonexistent_returns_404(self):
        res = client.get("/api/futures/strategy/nonexistent/logs")
        assert res.status_code == 404

    def test_logs_limit_param(self):
        create_res = client.post("/api/futures/strategy", json=_create_payload())
        sid = create_res.json()["strategy_id"]
        res = client.get(f"/api/futures/strategy/{sid}/logs?limit=10")
        assert res.status_code == 200


# ── 9. 파생 리스크 가드 (레버리지/명목가) ─────────────────────────────────────────

class TestRiskGuard:

    def test_leverage_over_strategy_cap_rejected(self):
        """전략 레버리지 상한(25x) 초과 → 400 거절"""
        res = client.post("/api/futures/strategy", json=_create_payload(leverage=50))
        assert res.status_code == 400
        assert "리스크" in res.json()["detail"]

    def test_leverage_at_cap_allowed(self):
        """상한(25x) 이내 → 201"""
        res = client.post("/api/futures/strategy", json=_create_payload(leverage=25))
        assert res.status_code == 201

    def test_notional_over_cap_rejected(self):
        """명목가(투자금×레버리지) 상한 초과 → 400 거절.

        position_usdt=100000 × leverage=20 = 2,000,000 USDT > 1,000,000 상한.
        """
        res = client.post(
            "/api/futures/strategy",
            json=_create_payload(position_usdt=100_000.0, leverage=20),
        )
        assert res.status_code == 400
        assert "명목가" in res.json()["detail"]


# ── 10. 사용자별 소유권/격리 ──────────────────────────────────────────────────────

class TestOwnershipIsolation:
    """A 사용자가 만든 전략에 B 사용자가 접근 불가."""

    def _as(self, uid: int):
        from main import app
        from app.api.deps import get_current_user
        from app.models.models import User

        u = User()
        u.id = uid
        u.username = f"user{uid}"
        u.email = f"user{uid}@example.com"
        u.is_active = True
        u.is_admin = False
        app.dependency_overrides[get_current_user] = lambda: u

    def test_user_b_cannot_access_user_a_strategy(self):
        # A(id=90101) 전략 생성
        self._as(90101)
        sid = client.post("/api/futures/strategy", json=_create_payload()).json()["strategy_id"]

        # B(id=90202) 접근 시도 → 전부 404
        self._as(90202)
        assert client.get(f"/api/futures/strategy/{sid}").status_code == 404
        assert client.post(f"/api/futures/strategy/{sid}/stop").status_code == 404
        assert client.post(f"/api/futures/strategy/{sid}/start").status_code == 404
        assert client.get(f"/api/futures/strategy/{sid}/logs").status_code == 404
        assert client.delete(f"/api/futures/strategy/{sid}").status_code == 404

        # B 목록엔 A 전략이 안 보임
        b_list = client.get("/api/futures/strategy").json()
        assert all(s["strategy_id"] != sid for s in b_list["strategies"])

        # A 는 여전히 접근 가능
        self._as(90101)
        assert client.get(f"/api/futures/strategy/{sid}").status_code == 200
        a_list = client.get("/api/futures/strategy").json()
        assert any(s["strategy_id"] == sid for s in a_list["strategies"])

    def test_list_isolated_between_users(self):
        self._as(91001)
        sid_a = client.post("/api/futures/strategy", json=_create_payload()).json()["strategy_id"]
        self._as(91002)
        sid_b = client.post("/api/futures/strategy", json=_create_payload()).json()["strategy_id"]

        # B 목록엔 B 것만
        b_ids = {s["strategy_id"] for s in client.get("/api/futures/strategy").json()["strategies"]}
        assert sid_b in b_ids
        assert sid_a not in b_ids
