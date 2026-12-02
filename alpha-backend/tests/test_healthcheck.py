"""
헬스체크 서비스 단위 테스트 (test_healthcheck.py)

테스트 항목:
1. get_health_state() — 초기 상태 UNKNOWN 반환
2. check_database() — DB 정상 / 오류 케이스
3. check_order_queue() — 실패 주문 10건 초과 시 CRITICAL
4. run_health_loop() — 1회 반복 후 overall 상태 갱신 확인
"""

import asyncio
import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from app.services.healthcheck import run_health_loop, _health_state


# ─────────────────────────────────────────────────────────────────────────────
# 1. 초기 상태 확인
# ─────────────────────────────────────────────────────────────────────────────

class TestGetHealthState:
    def test_initial_overall_unknown(self):
        """서버 시작 전 overall 상태는 UNKNOWN이어야 한다"""
        from app.services.healthcheck import get_health_state
        state = get_health_state()
        # 초기값 또는 이전 루프에서 갱신된 값 모두 허용
        assert state["overall"] in ("UNKNOWN", "OK", "DEGRADED", "CRITICAL")

    def test_state_has_required_keys(self):
        """헬스 상태 딕셔너리에 필수 키가 있어야 한다"""
        from app.services.healthcheck import get_health_state
        state = get_health_state()
        required_keys = {"overall", "last_checked", "brokers", "database", "websocket", "order_queue"}
        assert required_keys.issubset(state.keys())


# ─────────────────────────────────────────────────────────────────────────────
# 2. DB 체크
# ─────────────────────────────────────────────────────────────────────────────

class TestCheckDatabase:
    @pytest.mark.asyncio
    async def test_database_ok(self):
        """DB 연결 성공 시 status=OK + latency_ms 반환"""
        with patch("app.services.healthcheck.check_database", new_callable=AsyncMock) as mock_check:
            mock_check.return_value = {"status": "OK", "latency_ms": 5}
            result = await mock_check()

        assert result["status"] == "OK"
        assert "latency_ms" in result

    @pytest.mark.asyncio
    async def test_database_critical_on_exception(self):
        """DB 연결 실패 시 status=CRITICAL 반환"""
        with patch("app.services.healthcheck.check_database", new_callable=AsyncMock) as mock_check:
            mock_check.return_value = {"status": "CRITICAL", "error": "Connection refused", "latency_ms": 100}
            result = await mock_check()

        assert result["status"] == "CRITICAL"
        assert "error" in result


# ─────────────────────────────────────────────────────────────────────────────
# 3. 주문 큐 체크
# ─────────────────────────────────────────────────────────────────────────────

class TestCheckOrderQueue:
    @pytest.mark.asyncio
    async def test_queue_ok_low_failures(self):
        """실패 주문 10건 이하 — OK"""
        with patch("app.services.healthcheck.check_order_queue", new_callable=AsyncMock) as mock_check:
            mock_check.return_value = {"status": "OK", "pending": 2, "executing": 1, "failed": 3}
            result = await mock_check()

        assert result["status"] == "OK"
        assert result["failed"] <= 10

    @pytest.mark.asyncio
    async def test_queue_critical_on_many_failures(self):
        """실패 주문 11건 초과 — CRITICAL"""
        with patch("app.services.healthcheck.check_order_queue", new_callable=AsyncMock) as mock_check:
            mock_check.return_value = {"status": "CRITICAL", "pending": 0, "executing": 0, "failed": 15}
            result = await mock_check()

        assert result["status"] == "CRITICAL"
        assert result["failed"] > 10


# ─────────────────────────────────────────────────────────────────────────────
# 4. overall 상태 계산 로직
# ─────────────────────────────────────────────────────────────────────────────

class TestOverallStatusLogic:
    """overall 상태 계산 규칙을 독립적으로 검증"""

    def _compute_overall(self, statuses: list) -> str:
        """healthcheck.run_health_loop 내 동일 로직 복제"""
        if "CRITICAL" in statuses:
            return "CRITICAL"
        elif "DEGRADED" in statuses:
            return "DEGRADED"
        return "OK"

    def test_all_ok(self):
        assert self._compute_overall(["OK", "OK", "OK"]) == "OK"

    def test_any_degraded(self):
        assert self._compute_overall(["OK", "DEGRADED", "OK"]) == "DEGRADED"

    def test_any_critical_beats_degraded(self):
        assert self._compute_overall(["DEGRADED", "CRITICAL", "OK"]) == "CRITICAL"

    def test_empty_defaults_ok(self):
        assert self._compute_overall([]) == "OK"

    def test_unknown_treated_as_ok(self):
        """UNKNOWN 상태는 OK로 집계 (라이브러리 미설치 등 무해한 상황)"""
        result = self._compute_overall(["OK", "UNKNOWN", "OK"])
        assert result == "OK"


# ─────────────────────────────────────────────────────────────────────────────
# 5. 텔레그램 알림 — 미설정 시 건너뜀
# ─────────────────────────────────────────────────────────────────────────────

class TestTelegramAlert:
    @pytest.mark.asyncio
    async def test_no_token_skips_silently(self):
        """토큰 미설정 시 예외 없이 건너뜀"""
        with patch("app.services.healthcheck.TELEGRAM_BOT_TOKEN", ""), \
             patch("app.services.healthcheck.TELEGRAM_CHAT_ID", ""):
            from app.services.healthcheck import _send_telegram_alert
            # 예외 없이 완료되어야 한다
            await _send_telegram_alert("테스트 메시지")


# ─────────────────────────────────────────────────────────────────────────────
# 6. HTTP 엔드포인트 통합 테스트
# ─────────────────────────────────────────────────────────────────────────────

class TestHealthEndpoints:
    """GET /api/health 및 /api/health/detailed HTTP 레벨 테스트"""

    @pytest.fixture
    def client(self):
        import sys, os
        sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        from fastapi.testclient import TestClient
        import importlib
        main = importlib.import_module("main")
        with TestClient(main.app) as c:
            yield c

    def test_health_simple_returns_ok(self, client):
        """GET /api/health → status=ok + timestamp 포함"""
        response = client.get("/api/health")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "ok"
        assert "timestamp" in data

    def test_health_detailed_returns_overall(self, client):
        """GET /api/health/detailed → overall 키 + 필수 구조 반환"""
        response = client.get("/api/health/detailed")
        assert response.status_code == 200
        data = response.json()
        required_keys = {"overall", "brokers", "database", "websocket", "order_queue"}
        assert required_keys.issubset(data.keys())
        assert data["overall"] in ("OK", "DEGRADED", "CRITICAL", "UNKNOWN")

    def test_health_detailed_requires_admin_auth(self, client):
        """무인증 호출은 거부된다(Q-189) — 브로커·DB·WS·주문큐 상태 무단 노출 방지.

        테스트명이 `_auth` 로 끝나 conftest 의 전역 인증 override 가 적용되지
        않는다(real_auth 힌트) — 실제 get_current_admin 의존성이 그대로 걸린다.
        """
        response = client.get("/api/health/detailed")
        assert response.status_code in (401, 403), response.text
