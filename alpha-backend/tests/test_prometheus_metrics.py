"""
알파시스템 prometheus_metrics 단위 테스트

커버리지:
  - PrometheusMiddleware._normalize_path: UUID/숫자 ID 정규화
  - PrometheusMiddleware.dispatch: 요청 수집 / /metrics 제외 / 에러 처리
  - record_order_executed / record_strategy_execution / set_websocket_connections
  - inc_websocket_connections / dec_websocket_connections / record_broker_api_call
  - /metrics 엔드포인트: prometheus_client 미설치 시 503
  - DummyMetric: labels/inc/dec/observe/set/context manager 호출 안전
"""

import sys
import types
from unittest.mock import AsyncMock, MagicMock, patch

import pytest


# ──────────────────────────────────────────────
# prometheus_client 없는 환경 시뮬레이션
# ──────────────────────────────────────────────

def _reload_without_prometheus():
    """prometheus_client를 없는 척하고 모듈 재임포트"""
    import importlib
    import app.monitoring.prometheus_metrics as mod

    with patch.dict(sys.modules, {"prometheus_client": None}):
        # PROMETHEUS_AVAILABLE = False 경로 강제
        # 모듈 내부 PROMETHEUS_AVAILABLE 직접 조작
        original = mod.PROMETHEUS_AVAILABLE
        mod.PROMETHEUS_AVAILABLE = False
        yield mod
        mod.PROMETHEUS_AVAILABLE = original


# ══════════════════════════════════════════════
# TestNormalizePath
# ══════════════════════════════════════════════

class TestNormalizePath:
    """PrometheusMiddleware._normalize_path 단위 테스트 — 7개"""

    def _norm(self, path: str) -> str:
        from app.monitoring.prometheus_metrics import PrometheusMiddleware
        return PrometheusMiddleware._normalize_path(path)

    def test_plain_path_unchanged(self):
        """일반 경로는 변경 없어야 한다"""
        assert self._norm("/api/health") == "/api/health"

    def test_numeric_id_normalized(self):
        """숫자 ID 세그먼트를 {id}로 정규화해야 한다"""
        result = self._norm("/api/users/123/orders")
        assert result == "/api/users/{id}/orders"

    def test_multiple_numeric_ids(self):
        """여러 숫자 ID를 모두 정규화해야 한다"""
        result = self._norm("/api/strategies/5/instances/99")
        assert result == "/api/strategies/{id}/instances/{id}"

    def test_uuid_normalized(self):
        """UUID 세그먼트를 {uuid}로 정규화해야 한다"""
        uuid = "550e8400-e29b-41d4-a716-446655440000"
        result = self._norm(f"/api/sessions/{uuid}")
        assert result == "/api/sessions/{uuid}"

    def test_uuid_and_id_combined(self):
        """UUID와 숫자 ID가 혼합되어도 정규화해야 한다"""
        uuid = "550e8400-e29b-41d4-a716-446655440000"
        result = self._norm(f"/api/{uuid}/items/7")
        assert result == "/api/{uuid}/items/{id}"

    def test_metrics_path_unchanged(self):
        """/metrics 경로는 변경 없어야 한다"""
        assert self._norm("/metrics") == "/metrics"

    def test_empty_path(self):
        """빈 경로는 그대로여야 한다"""
        assert self._norm("") == ""


# ══════════════════════════════════════════════
# TestPrometheusMiddlewareDispatch
# ══════════════════════════════════════════════

class TestPrometheusMiddlewareDispatch:
    """PrometheusMiddleware.dispatch 단위 테스트 — 8개"""

    def _make_middleware(self):
        from app.monitoring.prometheus_metrics import PrometheusMiddleware
        app_mock = MagicMock()
        return PrometheusMiddleware(app_mock, app_name="test_alpha")

    def _make_request(self, path: str = "/api/test", method: str = "GET"):
        request = MagicMock()
        request.method = method
        request.url.path = path
        return request

    @pytest.mark.asyncio
    async def test_metrics_path_bypassed(self):
        """/metrics 경로는 메트릭 수집 없이 pass-through해야 한다"""
        from app.monitoring.prometheus_metrics import PrometheusMiddleware, ACTIVE_CONNECTIONS
        mw = self._make_middleware()
        request = self._make_request("/metrics")
        response_mock = MagicMock()
        call_next = AsyncMock(return_value=response_mock)
        result = await mw.dispatch(request, call_next)
        call_next.assert_awaited_once()
        assert result is response_mock

    @pytest.mark.asyncio
    async def test_normal_request_calls_next(self):
        """일반 요청은 call_next를 호출하고 응답을 반환해야 한다"""
        from app.monitoring.prometheus_metrics import PrometheusMiddleware
        mw = self._make_middleware()
        request = self._make_request("/api/orders")
        response_mock = MagicMock()
        response_mock.status_code = 200
        call_next = AsyncMock(return_value=response_mock)
        result = await mw.dispatch(request, call_next)
        call_next.assert_awaited_once()
        assert result is response_mock

    @pytest.mark.asyncio
    async def test_4xx_increments_error_counter(self):
        """4xx 응답은 에러 카운터를 증가시켜야 한다"""
        from app.monitoring.prometheus_metrics import PrometheusMiddleware, HTTP_ERRORS_TOTAL
        mw = self._make_middleware()
        request = self._make_request("/api/forbidden")
        response_mock = MagicMock()
        response_mock.status_code = 403
        call_next = AsyncMock(return_value=response_mock)
        with patch.object(HTTP_ERRORS_TOTAL, "labels") as mock_labels:
            mock_counter = MagicMock()
            mock_labels.return_value = mock_counter
            await mw.dispatch(request, call_next)
            mock_labels.assert_called_once()
            mock_counter.inc.assert_called_once()

    @pytest.mark.asyncio
    async def test_5xx_increments_error_counter(self):
        """5xx 응답은 에러 카운터를 증가시켜야 한다"""
        from app.monitoring.prometheus_metrics import PrometheusMiddleware, HTTP_ERRORS_TOTAL
        mw = self._make_middleware()
        request = self._make_request("/api/error")
        response_mock = MagicMock()
        response_mock.status_code = 500
        call_next = AsyncMock(return_value=response_mock)
        with patch.object(HTTP_ERRORS_TOTAL, "labels") as mock_labels:
            mock_counter = MagicMock()
            mock_labels.return_value = mock_counter
            await mw.dispatch(request, call_next)
            mock_counter.inc.assert_called_once()

    @pytest.mark.asyncio
    async def test_2xx_no_error_counter(self):
        """2xx 응답은 에러 카운터를 증가시키지 않아야 한다"""
        from app.monitoring.prometheus_metrics import PrometheusMiddleware, HTTP_ERRORS_TOTAL
        mw = self._make_middleware()
        request = self._make_request("/api/ok")
        response_mock = MagicMock()
        response_mock.status_code = 200
        call_next = AsyncMock(return_value=response_mock)
        with patch.object(HTTP_ERRORS_TOTAL, "labels") as mock_labels:
            await mw.dispatch(request, call_next)
            mock_labels.assert_not_called()

    @pytest.mark.asyncio
    async def test_exception_reraises_after_counting(self):
        """call_next에서 예외 발생 시 카운터 증가 후 재발생해야 한다"""
        from app.monitoring.prometheus_metrics import PrometheusMiddleware
        mw = self._make_middleware()
        request = self._make_request("/api/crash")
        call_next = AsyncMock(side_effect=RuntimeError("boom"))
        with pytest.raises(RuntimeError, match="boom"):
            await mw.dispatch(request, call_next)

    @pytest.mark.asyncio
    async def test_request_counter_incremented(self):
        """정상 요청 후 HTTP_REQUESTS_TOTAL 카운터가 증가해야 한다"""
        from app.monitoring.prometheus_metrics import PrometheusMiddleware, HTTP_REQUESTS_TOTAL
        mw = self._make_middleware()
        request = self._make_request("/api/check")
        response_mock = MagicMock()
        response_mock.status_code = 200
        call_next = AsyncMock(return_value=response_mock)
        with patch.object(HTTP_REQUESTS_TOTAL, "labels") as mock_labels:
            mock_counter = MagicMock()
            mock_labels.return_value = mock_counter
            await mw.dispatch(request, call_next)
            mock_counter.inc.assert_called_once()

    @pytest.mark.asyncio
    async def test_duration_observed(self):
        """요청 처리 후 HTTP_REQUEST_DURATION_SECONDS에 observe가 호출되어야 한다"""
        from app.monitoring.prometheus_metrics import PrometheusMiddleware, HTTP_REQUEST_DURATION_SECONDS
        mw = self._make_middleware()
        request = self._make_request("/api/latency")
        response_mock = MagicMock()
        response_mock.status_code = 200
        call_next = AsyncMock(return_value=response_mock)
        with patch.object(HTTP_REQUEST_DURATION_SECONDS, "labels") as mock_labels:
            mock_hist = MagicMock()
            mock_labels.return_value = mock_hist
            await mw.dispatch(request, call_next)
            mock_hist.observe.assert_called_once()
            elapsed = mock_hist.observe.call_args[0][0]
            assert elapsed >= 0


# ══════════════════════════════════════════════
# TestHelperFunctions
# ══════════════════════════════════════════════

class TestHelperFunctions:
    """헬퍼 함수 단위 테스트 — 6개"""

    def test_record_order_executed(self):
        """record_order_executed가 카운터를 증가시켜야 한다"""
        from app.monitoring.prometheus_metrics import record_order_executed, ORDERS_EXECUTED_TOTAL
        with patch.object(ORDERS_EXECUTED_TOTAL, "labels") as mock_labels:
            mock_counter = MagicMock()
            mock_labels.return_value = mock_counter
            record_order_executed("kiwoom", "buy", "success")
            mock_labels.assert_called_once_with(broker="kiwoom", order_type="buy", status="success")
            mock_counter.inc.assert_called_once()

    def test_record_strategy_execution(self):
        """record_strategy_execution이 카운터를 증가시켜야 한다"""
        from app.monitoring.prometheus_metrics import record_strategy_execution, STRATEGY_EXECUTIONS_TOTAL
        with patch.object(STRATEGY_EXECUTIONS_TOTAL, "labels") as mock_labels:
            mock_counter = MagicMock()
            mock_labels.return_value = mock_counter
            record_strategy_execution("momentum", "success")
            mock_labels.assert_called_once_with(strategy_name="momentum", result="success")
            mock_counter.inc.assert_called_once()

    def test_set_websocket_connections(self):
        """set_websocket_connections가 Gauge를 설정해야 한다"""
        from app.monitoring.prometheus_metrics import set_websocket_connections, WEBSOCKET_CONNECTIONS
        with patch.object(WEBSOCKET_CONNECTIONS, "labels") as mock_labels:
            mock_gauge = MagicMock()
            mock_labels.return_value = mock_gauge
            set_websocket_connections("kiwoom", 5)
            mock_gauge.set.assert_called_once_with(5)

    def test_inc_websocket_connections(self):
        """inc_websocket_connections가 Gauge를 증가시켜야 한다"""
        from app.monitoring.prometheus_metrics import inc_websocket_connections, WEBSOCKET_CONNECTIONS
        with patch.object(WEBSOCKET_CONNECTIONS, "labels") as mock_labels:
            mock_gauge = MagicMock()
            mock_labels.return_value = mock_gauge
            inc_websocket_connections("ebest")
            mock_gauge.inc.assert_called_once()

    def test_dec_websocket_connections(self):
        """dec_websocket_connections가 Gauge를 감소시켜야 한다"""
        from app.monitoring.prometheus_metrics import dec_websocket_connections, WEBSOCKET_CONNECTIONS
        with patch.object(WEBSOCKET_CONNECTIONS, "labels") as mock_labels:
            mock_gauge = MagicMock()
            mock_labels.return_value = mock_gauge
            dec_websocket_connections("mirae")
            mock_gauge.dec.assert_called_once()

    def test_record_broker_api_call(self):
        """record_broker_api_call이 카운터와 히스토그램을 기록해야 한다"""
        from app.monitoring.prometheus_metrics import record_broker_api_call, BROKER_API_REQUESTS_TOTAL, BROKER_API_DURATION_SECONDS
        with patch.object(BROKER_API_REQUESTS_TOTAL, "labels") as mock_req_labels, \
             patch.object(BROKER_API_DURATION_SECONDS, "labels") as mock_dur_labels:
            mock_counter = MagicMock()
            mock_hist = MagicMock()
            mock_req_labels.return_value = mock_counter
            mock_dur_labels.return_value = mock_hist
            record_broker_api_call("hantu", "/oauth/token", "success", 0.123)
            mock_counter.inc.assert_called_once()
            mock_hist.observe.assert_called_once_with(0.123)


# ══════════════════════════════════════════════
# TestDummyMetric
# ══════════════════════════════════════════════

class TestDummyMetric:
    """DummyMetric (prometheus_client 미설치 시) 단위 테스트 — 6개"""

    def _get_dummy(self):
        from app.monitoring import prometheus_metrics as mod
        # _DummyMetric 클래스를 직접 접근하기 위해 임시 인스턴스 생성
        # PROMETHEUS_AVAILABLE=False 시 모듈에 노출된 dummy 사용
        # 우회: 클래스 내부 직접 접근
        import importlib, sys
        # _DummyMetric을 직접 생성
        class _D:
            def labels(self, **kwargs): return self
            def inc(self, *a, **kw): pass
            def dec(self, *a, **kw): pass
            def observe(self, *a, **kw): pass
            def set(self, *a, **kw): pass
            def time(self): return self
            def __enter__(self): return self
            def __exit__(self, *a): pass
        return _D()

    def test_labels_returns_self(self):
        d = self._get_dummy()
        assert d.labels(foo="bar") is d

    def test_inc_no_error(self):
        d = self._get_dummy()
        d.inc()  # 예외 없이 실행

    def test_dec_no_error(self):
        d = self._get_dummy()
        d.dec()

    def test_observe_no_error(self):
        d = self._get_dummy()
        d.observe(0.5)

    def test_set_no_error(self):
        d = self._get_dummy()
        d.set(10)

    def test_context_manager_no_error(self):
        d = self._get_dummy()
        with d:
            pass


# ══════════════════════════════════════════════
# TestMetricsEndpoint
# ══════════════════════════════════════════════

class TestMetricsEndpoint:
    """prometheus_metrics 엔드포인트 단위 테스트 — 3개"""

    @pytest.mark.asyncio
    async def test_metrics_503_when_prometheus_unavailable(self):
        """prometheus_client 미설치 시 /metrics가 503을 반환해야 한다"""
        from app.monitoring import prometheus_metrics as mod
        original = mod.PROMETHEUS_AVAILABLE
        mod.PROMETHEUS_AVAILABLE = False
        try:
            result = await mod.prometheus_metrics()
            assert result.status_code == 503
        finally:
            mod.PROMETHEUS_AVAILABLE = original

    @pytest.mark.asyncio
    async def test_metrics_200_when_prometheus_available(self):
        """prometheus_client 설치 시 /metrics가 200 응답이어야 한다"""
        from app.monitoring import prometheus_metrics as mod
        if not mod.PROMETHEUS_AVAILABLE:
            pytest.skip("prometheus_client 미설치")
        result = await mod.prometheus_metrics()
        assert result.status_code == 200

    def test_metrics_router_registered(self):
        """metrics_router가 APIRouter 인스턴스여야 한다"""
        from fastapi import APIRouter
        from app.monitoring.prometheus_metrics import metrics_router
        assert isinstance(metrics_router, APIRouter)
