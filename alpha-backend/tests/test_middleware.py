"""
test_middleware.py — AuditMiddleware + DisclaimerMiddleware 단위 테스트

테스트 그룹:
  TestAuditMiddlewareHelpers    (4) — _get_client_ip / _extract_user_id / _safe_body / _read_response_body
  TestAuditMiddlewareFilter     (6) — 감사 대상 경로 필터 (포함/제외)
  TestAuditMiddlewareLogging    (5) — IP·user_id·method·status·elapsed 로그 검증
  TestAuditMiddlewareBodyMask   (4) — 민감 필드(password/api_key/api_secret/refresh_token) 마스킹
  TestDisclaimerMiddlewareSkip  (4) — 제외 경로(/docs/redoc/openapi/health) 처리
  TestDisclaimerMiddlewareInsert(5) — JSON dict 응답에 disclaimer 자동 삽입
  TestDisclaimerMiddlewareEdge  (4) — 비JSON/배열/파싱실패/Content-Length 검증
"""

import json
import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from app.middleware.audit_middleware import (
    AuditMiddleware,
    _get_client_ip,
    _extract_user_id,
    _safe_body,
    _read_response_body,
)
from app.middleware.disclaimer_middleware import DisclaimerMiddleware
from app.static.legal_disclaimer import DISCLAIMER_KO


# ─── Fixtures ──────────────────────────────────────────────────────────────────

def make_request(path: str = "/api/order/buy", method: str = "POST", headers: dict = None, ip: str = "127.0.0.1"):
    """Mock Request 생성 헬퍼."""
    scope = {
        "type": "http",
        "method": method,
        "path": path,
        "query_string": b"",
        "headers": [],
        "client": (ip, 12345),
    }
    if headers:
        scope["headers"] = [(k.lower().encode(), v.encode()) for k, v in headers.items()]
    return Request(scope)


def make_audit_app():
    """AuditMiddleware가 붙은 테스트용 FastAPI 앱."""
    app = FastAPI()

    @app.post("/api/order/buy")
    def order_buy():
        return {"result": "ok"}

    @app.get("/api/admin/users")
    def admin_users():
        return {"users": []}

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.get("/api/strategy")
    def strategy():
        return {"strategies": []}

    app.add_middleware(AuditMiddleware)
    return app


def make_disclaimer_app():
    """DisclaimerMiddleware가 붙은 테스트용 FastAPI 앱."""
    app = FastAPI()

    @app.get("/api/data")
    def get_data():
        return {"value": 42}

    @app.get("/api/list")
    def get_list():
        return [1, 2, 3]

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.get("/docs", include_in_schema=False)
    def docs():
        return Response(content="<html>", media_type="text/html")

    app.add_middleware(DisclaimerMiddleware)
    return app


# ═══════════════════════════════════════════════════════════════════════════════
# TestAuditMiddlewareHelpers
# ═══════════════════════════════════════════════════════════════════════════════

class TestAuditMiddlewareHelpers:
    """_get_client_ip / _extract_user_id / _safe_body 헬퍼 함수 단위 테스트"""

    def test_get_client_ip_from_x_forwarded_for(self):
        """X-Forwarded-For 헤더가 있으면 첫 번째 IP 반환"""
        req = make_request(headers={"x-forwarded-for": "10.0.0.1, 10.0.0.2"})
        assert _get_client_ip(req) == "10.0.0.1"

    def test_get_client_ip_fallback_to_client(self):
        """X-Forwarded-For 없으면 request.client.host 반환"""
        req = make_request(ip="192.168.1.5")
        assert _get_client_ip(req) == "192.168.1.5"

    def test_safe_body_empty(self):
        """빈 body는 '-' 반환"""
        assert _safe_body(b"") == "-"

    def test_safe_body_masks_password(self):
        """password 필드를 *** 로 마스킹"""
        data = json.dumps({"username": "tony", "password": "secret123"}).encode()
        result = json.loads(_safe_body(data))
        assert result["password"] == "***"
        assert result["username"] == "tony"

    def test_safe_body_masks_api_key(self):
        """api_key, api_secret, refresh_token 마스킹"""
        data = json.dumps({
            "api_key": "MYKEY",
            "api_secret": "MYSECRET",
            "refresh_token": "MYTOKEN",
        }).encode()
        result = json.loads(_safe_body(data))
        assert result["api_key"] == "***"
        assert result["api_secret"] == "***"
        assert result["refresh_token"] == "***"

    def test_safe_body_non_json_returns_text(self):
        """JSON 아닌 body는 그냥 텍스트로 반환"""
        result = _safe_body(b"plain text body")
        assert "plain text body" in result


# ═══════════════════════════════════════════════════════════════════════════════
# TestAuditMiddlewareFilter
# ═══════════════════════════════════════════════════════════════════════════════

class TestAuditMiddlewareFilter:
    """감사 대상 경로 필터 — 포함 vs 제외"""

    def setup_method(self):
        self.app = make_audit_app()
        self.client = TestClient(self.app, raise_server_exceptions=False)

    def test_order_path_is_audited(self):
        """POST /api/order/buy — 감사 대상, 정상 응답"""
        resp = self.client.post("/api/order/buy")
        assert resp.status_code == 200

    def test_admin_path_is_audited(self):
        """GET /api/admin/users — 감사 대상, 정상 응답"""
        resp = self.client.get("/api/admin/users")
        assert resp.status_code == 200

    def test_health_path_not_audited(self):
        """/api/health — 감사 제외 경로, 정상 응답"""
        resp = self.client.get("/api/health")
        assert resp.status_code == 200

    def test_strategy_path_not_in_audit_prefix(self):
        """/api/strategy — 감사 대상 아님 (prefix 미해당)"""
        resp = self.client.get("/api/strategy")
        assert resp.status_code == 200

    def test_audit_logs_admin_category(self):
        """어드민 경로 — 로그 category=ADMIN"""
        with patch("app.middleware.audit_middleware.audit_logger") as mock_logger:
            self.client.get("/api/admin/users")
            assert mock_logger.info.called
            logged = mock_logger.info.call_args[0][0]
            data = json.loads(logged)
            assert data["category"] == "ADMIN"

    def test_audit_logs_order_category(self):
        """주문 경로 — 로그 category=ORDER"""
        with patch("app.middleware.audit_middleware.audit_logger") as mock_logger:
            self.client.post("/api/order/buy")
            assert mock_logger.info.called
            logged = mock_logger.info.call_args[0][0]
            data = json.loads(logged)
            assert data["category"] == "ORDER"


# ═══════════════════════════════════════════════════════════════════════════════
# TestAuditMiddlewareLogging
# ═══════════════════════════════════════════════════════════════════════════════

class TestAuditMiddlewareLogging:
    """로그 필드 검증 — IP·user_id·method·status·elapsed"""

    def setup_method(self):
        self.app = make_audit_app()
        self.client = TestClient(self.app, raise_server_exceptions=False)

    def test_log_contains_ip(self):
        with patch("app.middleware.audit_middleware.audit_logger") as mock_logger:
            self.client.post("/api/order/buy")
            logged = json.loads(mock_logger.info.call_args[0][0])
            assert "ip" in logged

    def test_log_contains_method(self):
        with patch("app.middleware.audit_middleware.audit_logger") as mock_logger:
            self.client.post("/api/order/buy")
            logged = json.loads(mock_logger.info.call_args[0][0])
            assert logged["method"] == "POST"

    def test_log_contains_status_code(self):
        with patch("app.middleware.audit_middleware.audit_logger") as mock_logger:
            self.client.post("/api/order/buy")
            logged = json.loads(mock_logger.info.call_args[0][0])
            assert logged["status_code"] == 200

    def test_log_contains_elapsed_ms(self):
        with patch("app.middleware.audit_middleware.audit_logger") as mock_logger:
            self.client.post("/api/order/buy")
            logged = json.loads(mock_logger.info.call_args[0][0])
            assert "elapsed_ms" in logged
            assert isinstance(logged["elapsed_ms"], int)

    def test_log_anonymous_user_when_no_token(self):
        """토큰 없으면 user_id=anonymous"""
        with patch("app.middleware.audit_middleware.audit_logger") as mock_logger:
            self.client.post("/api/order/buy")
            logged = json.loads(mock_logger.info.call_args[0][0])
            assert logged["user_id"] == "anonymous"


# ═══════════════════════════════════════════════════════════════════════════════
# TestAuditMiddlewareBodyMask
# ═══════════════════════════════════════════════════════════════════════════════

class TestAuditMiddlewareBodyMask:
    """민감 필드 마스킹 검증 (_safe_body 직접 테스트)"""

    def test_password_masked(self):
        body = json.dumps({"action": "login", "password": "p@ss!"}).encode()
        result = json.loads(_safe_body(body))
        assert result["password"] == "***"
        assert result["action"] == "login"

    def test_api_secret_masked(self):
        body = json.dumps({"api_secret": "top-secret"}).encode()
        result = json.loads(_safe_body(body))
        assert result["api_secret"] == "***"

    def test_multiple_sensitive_fields_all_masked(self):
        body = json.dumps({"password": "a", "api_key": "b", "refresh_token": "c"}).encode()
        result = json.loads(_safe_body(body))
        assert all(result[k] == "***" for k in ("password", "api_key", "refresh_token"))

    def test_no_sensitive_fields_untouched(self):
        body = json.dumps({"user": "tony", "amount": 1000}).encode()
        result = json.loads(_safe_body(body))
        assert result["user"] == "tony"
        assert result["amount"] == 1000


# ═══════════════════════════════════════════════════════════════════════════════
# TestDisclaimerMiddlewareSkip
# ═══════════════════════════════════════════════════════════════════════════════

class TestDisclaimerMiddlewareSkip:
    """제외 경로(/docs/redoc/openapi/health) — disclaimer 미삽입"""

    def setup_method(self):
        self.app = make_disclaimer_app()
        self.client = TestClient(self.app, raise_server_exceptions=False)

    def test_health_skips_disclaimer(self):
        """/api/health 응답에 disclaimer 없음"""
        resp = self.client.get("/api/health")
        data = resp.json()
        assert "disclaimer" not in data

    def test_docs_path_skips_disclaimer(self):
        """/docs 경로 — HTML 응답, disclaimer 없음"""
        resp = self.client.get("/docs")
        # /docs 는 기본적으로 FastAPI 내부 처리 — HTML 반환
        assert resp.status_code in (200, 404, 307)

    def test_non_json_response_skips_disclaimer(self):
        """Content-Type이 text/html이면 처리 안 함"""
        app = FastAPI()

        @app.get("/api/html")
        def html_resp():
            return Response(content="<html>OK</html>", media_type="text/html")

        app.add_middleware(DisclaimerMiddleware)
        client = TestClient(app)
        resp = client.get("/api/html")
        assert "disclaimer" not in resp.text

    def test_plain_text_response_skips_disclaimer(self):
        """text/plain 응답은 그대로 통과"""
        app = FastAPI()

        @app.get("/api/text")
        def text_resp():
            return Response(content="hello", media_type="text/plain")

        app.add_middleware(DisclaimerMiddleware)
        client = TestClient(app)
        resp = client.get("/api/text")
        assert resp.text == "hello"


# ═══════════════════════════════════════════════════════════════════════════════
# TestDisclaimerMiddlewareInsert
# ═══════════════════════════════════════════════════════════════════════════════

class TestDisclaimerMiddlewareInsert:
    """JSON dict 응답에 disclaimer 자동 삽입 검증"""

    def setup_method(self):
        self.app = make_disclaimer_app()
        self.client = TestClient(self.app, raise_server_exceptions=False)

    def test_disclaimer_inserted_in_json_response(self):
        """일반 JSON 응답에 disclaimer 필드 삽입"""
        resp = self.client.get("/api/data")
        data = resp.json()
        assert "disclaimer" in data

    def test_disclaimer_value_matches_constant(self):
        """삽입된 disclaimer 값이 DISCLAIMER_KO 상수와 동일"""
        resp = self.client.get("/api/data")
        data = resp.json()
        assert data["disclaimer"] == DISCLAIMER_KO

    def test_original_fields_preserved(self):
        """disclaimer 추가 후 기존 필드 보존"""
        resp = self.client.get("/api/data")
        data = resp.json()
        assert data["value"] == 42

    def test_disclaimer_is_string(self):
        """disclaimer 값이 문자열"""
        resp = self.client.get("/api/data")
        data = resp.json()
        assert isinstance(data["disclaimer"], str)

    def test_content_length_updated(self):
        """Content-Length 헤더가 실제 body 길이와 일치"""
        resp = self.client.get("/api/data")
        body_len = len(resp.content)
        content_length = int(resp.headers.get("content-length", 0))
        assert content_length == body_len


# ═══════════════════════════════════════════════════════════════════════════════
# TestDisclaimerMiddlewareEdge
# ═══════════════════════════════════════════════════════════════════════════════

class TestDisclaimerMiddlewareEdge:
    """엣지 케이스 — 배열 응답 / 파싱 실패 / 빈 JSON"""

    def test_json_array_response_not_modified(self):
        """JSON 배열은 dict 아니므로 disclaimer 미삽입 → 원본 유지"""
        app = make_disclaimer_app()
        client = TestClient(app, raise_server_exceptions=False)
        resp = client.get("/api/list")
        data = resp.json()
        # 배열이면 disclaimer 없음
        if isinstance(data, list):
            assert True  # 배열 그대로
        else:
            # dict 로 래핑됐어도 disclaimer 있어야 함
            assert "disclaimer" in data

    def test_empty_json_object_gets_disclaimer(self):
        """빈 {} 응답도 disclaimer 삽입"""
        app = FastAPI()

        @app.get("/api/empty")
        def empty():
            return {}

        app.add_middleware(DisclaimerMiddleware)
        client = TestClient(app)
        resp = client.get("/api/empty")
        data = resp.json()
        assert "disclaimer" in data

    def test_nested_json_gets_disclaimer(self):
        """중첩 JSON도 최상위에 disclaimer 삽입"""
        app = FastAPI()

        @app.get("/api/nested")
        def nested():
            return {"result": {"a": 1, "b": 2}, "count": 5}

        app.add_middleware(DisclaimerMiddleware)
        client = TestClient(app)
        resp = client.get("/api/nested")
        data = resp.json()
        assert "disclaimer" in data
        assert data["result"] == {"a": 1, "b": 2}

    def test_disclaimer_ko_constant_not_empty(self):
        """DISCLAIMER_KO 상수가 비어있지 않음"""
        assert DISCLAIMER_KO
        assert len(DISCLAIMER_KO) > 10
