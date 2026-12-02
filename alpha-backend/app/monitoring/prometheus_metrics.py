"""
알파시스템 Prometheus 메트릭 수집 모듈

FastAPI 미들웨어로 동작하며 다음 메트릭을 수집:
  - 요청 수 / 응답 시간 / 에러율
  - 활성 연결 수
  - 주문 체결 수
  - 전략 실행 수
  - WebSocket 연결 수
"""

import time
from typing import Callable

from fastapi import APIRouter, Request, Response
from fastapi.responses import PlainTextResponse
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.types import ASGIApp

try:
    from prometheus_client import (
        Counter,
        Gauge,
        Histogram,
        CONTENT_TYPE_LATEST,
        generate_latest,
        REGISTRY,
    )
    PROMETHEUS_AVAILABLE = True
except ImportError:
    PROMETHEUS_AVAILABLE = False


# ──────────────────────────────────────────────
# 메트릭 정의
# ──────────────────────────────────────────────

if PROMETHEUS_AVAILABLE:
    # HTTP 요청 수
    HTTP_REQUESTS_TOTAL = Counter(
        "alpha_http_requests_total",
        "Total HTTP request count",
        ["method", "endpoint", "status_code"],
    )

    # HTTP 응답 시간 (히스토그램)
    HTTP_REQUEST_DURATION_SECONDS = Histogram(
        "alpha_http_request_duration_seconds",
        "HTTP request latency in seconds",
        ["method", "endpoint"],
        buckets=[0.01, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0],
    )

    # HTTP 에러 수
    HTTP_ERRORS_TOTAL = Counter(
        "alpha_http_errors_total",
        "Total HTTP error count (4xx/5xx)",
        ["method", "endpoint", "status_code"],
    )

    # 활성 연결 수 (Gauge)
    ACTIVE_CONNECTIONS = Gauge(
        "alpha_active_connections",
        "Number of active HTTP connections",
    )

    # 주문 체결 수
    ORDERS_EXECUTED_TOTAL = Counter(
        "alpha_orders_executed_total",
        "Total number of executed orders",
        ["broker", "order_type", "status"],
    )

    # 전략 실행 수
    STRATEGY_EXECUTIONS_TOTAL = Counter(
        "alpha_strategy_executions_total",
        "Total number of strategy executions",
        ["strategy_name", "result"],
    )

    # WebSocket 연결 수
    WEBSOCKET_CONNECTIONS = Gauge(
        "alpha_websocket_connections",
        "Number of active WebSocket connections",
        ["broker"],
    )

    # WebSocket 메시지 수
    WEBSOCKET_MESSAGES_TOTAL = Counter(
        "alpha_websocket_messages_total",
        "Total WebSocket messages processed",
        ["direction", "broker"],  # direction: in/out
    )

    # 증권사 API 요청 수
    BROKER_API_REQUESTS_TOTAL = Counter(
        "alpha_broker_api_requests_total",
        "Total broker API requests",
        ["broker", "endpoint", "status"],
    )

    # 증권사 API 응답 시간
    BROKER_API_DURATION_SECONDS = Histogram(
        "alpha_broker_api_duration_seconds",
        "Broker API response time in seconds",
        ["broker", "endpoint"],
        buckets=[0.05, 0.1, 0.25, 0.5, 1.0, 2.0, 5.0],
    )

    # ── v9.2 AI 통합 메트릭 ──────────────────────────────────────────
    AUTORESEARCH_CYCLES_TOTAL = Counter(
        "alpha_autoresearch_cycles_total",
        "Autoresearch cycles executed",
        ["asset_class", "result"],  # result: kept | discarded
    )
    AUTORESEARCH_CYCLE_DURATION = Histogram(
        "alpha_autoresearch_cycle_duration_seconds",
        "Autoresearch single cycle duration",
        ["asset_class"],
        buckets=[1, 2, 5, 10, 30, 60, 120],
    )
    AUTORESEARCH_CHAMPION_SCORE = Gauge(
        "alpha_autoresearch_champion_score",
        "Current champion score per asset class",
        ["asset_class"],
    )

    PAPER_TICKS_TOTAL = Counter(
        "alpha_paper_ticks_total",
        "Paper trading ticks executed",
        ["asset_class"],
    )
    PAPER_TRADES_TOTAL = Counter(
        "alpha_paper_trades_total",
        "Paper trading virtual trades",
        ["asset_class", "side"],
    )
    PAPER_EQUITY = Gauge(
        "alpha_paper_equity",
        "Current paper trading equity",
        ["asset_class"],
    )
    PAPER_PNL_PCT = Gauge(
        "alpha_paper_pnl_pct",
        "Current paper trading P&L percentage",
        ["asset_class"],
    )

    ANTHROPIC_REQUESTS_TOTAL = Counter(
        "alpha_anthropic_requests_total",
        "Anthropic API requests",
        ["model", "result"],  # result: success | failure
    )
    ANTHROPIC_TOKENS_TOTAL = Counter(
        "alpha_anthropic_tokens_total",
        "Anthropic tokens consumed",
        ["model", "direction"],  # direction: input | output
    )

    WORKFLOW_RUNS_TOTAL = Counter(
        "alpha_workflow_runs_total",
        "AI workflow runs",
        ["workflow", "result"],  # result: completed | failed
    )

    # v14 명세서 3.2.2 — 시세 캐시 신선도 + 자동 복구 메트릭
    LIVE_PRICE_TOTAL_GAUGE = Gauge(
        "alpha_live_price_total",
        "Total symbols in live price cache",
    )
    LIVE_PRICE_FRESH_GAUGE = Gauge(
        "alpha_live_price_fresh",
        "Live price symbols with age < 5s",
    )
    LIVE_PRICE_AGING_GAUGE = Gauge(
        "alpha_live_price_aging",
        "Live price symbols with 5s <= age < 30s",
    )
    LIVE_PRICE_STALE_GAUGE = Gauge(
        "alpha_live_price_stale",
        "Live price symbols with age >= 30s (potentially stuck)",
    )
    LIVE_PRICE_OLDEST_AGE = Gauge(
        "alpha_live_price_oldest_age_seconds",
        "Age of the oldest cached price (seconds)",
    )
    LIVE_PRICE_RECOVERY_ATTEMPTS = Counter(
        "alpha_live_price_recovery_attempts_total",
        "Total resync attempts triggered by auto-recovery cron",
    )
    LIVE_PRICE_RECOVERY_SUCCESSES = Counter(
        "alpha_live_price_recovery_successes_total",
        "Total successful resync attempts",
    )

    METRICS = {
        "http_requests_total": HTTP_REQUESTS_TOTAL,
        "http_request_duration_seconds": HTTP_REQUEST_DURATION_SECONDS,
        "http_errors_total": HTTP_ERRORS_TOTAL,
        "active_connections": ACTIVE_CONNECTIONS,
        "orders_executed_total": ORDERS_EXECUTED_TOTAL,
        "strategy_executions_total": STRATEGY_EXECUTIONS_TOTAL,
        "websocket_connections": WEBSOCKET_CONNECTIONS,
        "websocket_messages_total": WEBSOCKET_MESSAGES_TOTAL,
        "broker_api_requests_total": BROKER_API_REQUESTS_TOTAL,
        "broker_api_duration_seconds": BROKER_API_DURATION_SECONDS,
        # v9.2
        "autoresearch_cycles_total": AUTORESEARCH_CYCLES_TOTAL,
        "autoresearch_cycle_duration_seconds": AUTORESEARCH_CYCLE_DURATION,
        "autoresearch_champion_score": AUTORESEARCH_CHAMPION_SCORE,
        "paper_ticks_total": PAPER_TICKS_TOTAL,
        "paper_trades_total": PAPER_TRADES_TOTAL,
        "paper_equity": PAPER_EQUITY,
        "paper_pnl_pct": PAPER_PNL_PCT,
        "anthropic_requests_total": ANTHROPIC_REQUESTS_TOTAL,
        "anthropic_tokens_total": ANTHROPIC_TOKENS_TOTAL,
        "workflow_runs_total": WORKFLOW_RUNS_TOTAL,
        # v14
        "live_price_total": LIVE_PRICE_TOTAL_GAUGE,
        "live_price_fresh": LIVE_PRICE_FRESH_GAUGE,
        "live_price_aging": LIVE_PRICE_AGING_GAUGE,
        "live_price_stale": LIVE_PRICE_STALE_GAUGE,
        "live_price_oldest_age_seconds": LIVE_PRICE_OLDEST_AGE,
        "live_price_recovery_attempts_total": LIVE_PRICE_RECOVERY_ATTEMPTS,
        "live_price_recovery_successes_total": LIVE_PRICE_RECOVERY_SUCCESSES,
    }
else:
    # prometheus_client 미설치 시 더미 객체
    class _DummyMetric:
        def labels(self, **kwargs): return self
        def inc(self, *a, **kw): pass
        def dec(self, *a, **kw): pass
        def observe(self, *a, **kw): pass
        def set(self, *a, **kw): pass
        def time(self): return self
        def __enter__(self): return self
        def __exit__(self, *a): pass

    _dummy = _DummyMetric()
    HTTP_REQUESTS_TOTAL = _dummy
    HTTP_REQUEST_DURATION_SECONDS = _dummy
    HTTP_ERRORS_TOTAL = _dummy
    ACTIVE_CONNECTIONS = _dummy
    ORDERS_EXECUTED_TOTAL = _dummy
    STRATEGY_EXECUTIONS_TOTAL = _dummy
    WEBSOCKET_CONNECTIONS = _dummy
    WEBSOCKET_MESSAGES_TOTAL = _dummy
    BROKER_API_REQUESTS_TOTAL = _dummy
    BROKER_API_DURATION_SECONDS = _dummy
    # v9.2
    AUTORESEARCH_CYCLES_TOTAL = _dummy
    AUTORESEARCH_CYCLE_DURATION = _dummy
    AUTORESEARCH_CHAMPION_SCORE = _dummy
    PAPER_TICKS_TOTAL = _dummy
    PAPER_TRADES_TOTAL = _dummy
    PAPER_EQUITY = _dummy
    PAPER_PNL_PCT = _dummy
    ANTHROPIC_REQUESTS_TOTAL = _dummy
    ANTHROPIC_TOKENS_TOTAL = _dummy
    WORKFLOW_RUNS_TOTAL = _dummy
    # v14
    LIVE_PRICE_TOTAL_GAUGE = _dummy
    LIVE_PRICE_FRESH_GAUGE = _dummy
    LIVE_PRICE_AGING_GAUGE = _dummy
    LIVE_PRICE_STALE_GAUGE = _dummy
    LIVE_PRICE_OLDEST_AGE = _dummy
    LIVE_PRICE_RECOVERY_ATTEMPTS = _dummy
    LIVE_PRICE_RECOVERY_SUCCESSES = _dummy
    METRICS = {}


# ──────────────────────────────────────────────
# 미들웨어
# ──────────────────────────────────────────────

class PrometheusMiddleware(BaseHTTPMiddleware):
    """HTTP 요청/응답 메트릭 자동 수집 미들웨어"""

    def __init__(self, app: ASGIApp, app_name: str = "alpha_system"):
        super().__init__(app)
        self.app_name = app_name

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        # /metrics 엔드포인트는 수집 제외
        if request.url.path == "/metrics":
            return await call_next(request)

        method = request.method
        path = self._normalize_path(request.url.path)

        ACTIVE_CONNECTIONS.inc()
        start_time = time.perf_counter()

        try:
            response = await call_next(request)
            status_code = response.status_code
        except Exception as exc:
            status_code = 500
            ACTIVE_CONNECTIONS.dec()
            HTTP_REQUESTS_TOTAL.labels(
                method=method, endpoint=path, status_code=str(status_code)
            ).inc()
            HTTP_ERRORS_TOTAL.labels(
                method=method, endpoint=path, status_code=str(status_code)
            ).inc()
            raise exc
        finally:
            elapsed = time.perf_counter() - start_time
            ACTIVE_CONNECTIONS.dec()

        HTTP_REQUESTS_TOTAL.labels(
            method=method, endpoint=path, status_code=str(status_code)
        ).inc()

        HTTP_REQUEST_DURATION_SECONDS.labels(
            method=method, endpoint=path
        ).observe(elapsed)

        if status_code >= 400:
            HTTP_ERRORS_TOTAL.labels(
                method=method, endpoint=path, status_code=str(status_code)
            ).inc()

        return response

    @staticmethod
    def _normalize_path(path: str) -> str:
        """경로에서 동적 세그먼트를 정규화하여 카디널리티 폭발 방지"""
        import re
        # UUID 정규화
        path = re.sub(r"/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", "/{uuid}", path)
        # 숫자 ID 정규화
        path = re.sub(r"/\d+", "/{id}", path)
        return path


# 미들웨어 인스턴스 팩토리 (main.py에서 add_middleware 시 사용)
def metrics_middleware(app: ASGIApp) -> PrometheusMiddleware:
    return PrometheusMiddleware(app)


# ──────────────────────────────────────────────
# /metrics 라우터
# ──────────────────────────────────────────────

metrics_router = APIRouter(tags=["Monitoring"])


@metrics_router.get("/metrics", include_in_schema=False)
async def prometheus_metrics():
    """Prometheus 스크레이핑 엔드포인트"""
    if not PROMETHEUS_AVAILABLE:
        return PlainTextResponse(
            "# prometheus_client not installed\n",
            status_code=503,
        )
    data = generate_latest(REGISTRY)
    return Response(
        content=data,
        media_type=CONTENT_TYPE_LATEST,
    )


# ──────────────────────────────────────────────
# 헬퍼 함수 (다른 모듈에서 임포트하여 사용)
# ──────────────────────────────────────────────

def record_order_executed(broker: str, order_type: str, status: str = "success"):
    """주문 체결 메트릭 기록"""
    ORDERS_EXECUTED_TOTAL.labels(
        broker=broker, order_type=order_type, status=status
    ).inc()


def record_strategy_execution(strategy_name: str, result: str = "success"):
    """전략 실행 메트릭 기록"""
    STRATEGY_EXECUTIONS_TOTAL.labels(
        strategy_name=strategy_name, result=result
    ).inc()


def set_websocket_connections(broker: str, count: int):
    """WebSocket 연결 수 설정"""
    WEBSOCKET_CONNECTIONS.labels(broker=broker).set(count)


def inc_websocket_connections(broker: str):
    """WebSocket 연결 수 증가"""
    WEBSOCKET_CONNECTIONS.labels(broker=broker).inc()


def dec_websocket_connections(broker: str):
    """WebSocket 연결 수 감소"""
    WEBSOCKET_CONNECTIONS.labels(broker=broker).dec()


def record_broker_api_call(broker: str, endpoint: str, status: str, duration: float):
    """증권사 API 호출 메트릭 기록"""
    BROKER_API_REQUESTS_TOTAL.labels(
        broker=broker, endpoint=endpoint, status=status
    ).inc()
    BROKER_API_DURATION_SECONDS.labels(
        broker=broker, endpoint=endpoint
    ).observe(duration)
