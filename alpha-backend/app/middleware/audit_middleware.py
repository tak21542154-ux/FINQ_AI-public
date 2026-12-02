"""
감사(Audit) 미들웨어 — Phase 7 Security
- 모든 주문 API 호출 로그 기록
- IP, 세션(user_id), 타임스탬프, 요청/응답 기록
- 관리자 API 접근 로그
"""

import time
import json
import logging
from typing import Callable, Optional

from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.types import ASGIApp

from app.core.security import decode_token  # JWT 파싱

# ─── 로거 설정 ─────────────────────────────────────────────────────────────────
audit_logger = logging.getLogger("audit")
if not audit_logger.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(
        logging.Formatter(
            "%(asctime)s [AUDIT] %(message)s",
            datefmt="%Y-%m-%dT%H:%M:%S",
        )
    )
    audit_logger.addHandler(handler)
    audit_logger.setLevel(logging.INFO)
    audit_logger.propagate = False

# ─── 감사 대상 경로 ────────────────────────────────────────────────────────────
AUDIT_PREFIXES = (
    "/api/order",         # 주문 API
    "/api/admin",         # 관리자 API
    "/api/instances",     # 인스턴스(시스템 트레이딩) API
    "/api/auth/login",    # 로그인
    "/api/auth/register", # 회원가입
)

# 응답 body 최대 길이 (너무 크면 잘라서 저장)
MAX_BODY_LOG = 2048


def _get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client:
        return request.client.host
    return "unknown"


def _extract_user_id(request: Request) -> Optional[str]:
    """Authorization 헤더 JWT에서 user_id 추출 (실패 시 None)."""
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        return None
    token = auth[len("Bearer "):]
    payload = decode_token(token)
    if payload:
        return payload.get("sub")
    return None


class AuditMiddleware(BaseHTTPMiddleware):
    """
    주문 / 관리자 API 감사 로그 미들웨어.
    FastAPI app에 add_middleware(AuditMiddleware) 로 등록.
    """

    def __init__(self, app: ASGIApp):
        super().__init__(app)

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        path = request.url.path

        # 감사 대상 경로 필터
        if not any(path.startswith(p) for p in AUDIT_PREFIXES):
            return await call_next(request)

        ip = _get_client_ip(request)
        user_id = _extract_user_id(request)
        method = request.method
        query_string = str(request.url.query) or "-"

        # 요청 body 읽기 (스트리밍 소비 후 재주입)
        body_bytes = await request.body()
        req_body_str = _safe_body(body_bytes)

        # 스트리밍 body 재주입 (미들웨어가 소비 후 라우터로 전달)
        async def receive():
            return {"type": "http.request", "body": body_bytes}

        request = Request(request.scope, receive)

        start = time.monotonic()
        response: Response = await call_next(request)
        elapsed_ms = int((time.monotonic() - start) * 1000)

        status_code = response.status_code

        # 응답 body 캡처 (streaming)
        resp_body_str = await _read_response_body(response)

        _log_audit(
            ip=ip,
            user_id=user_id,
            method=method,
            path=path,
            query=query_string,
            req_body=req_body_str,
            status_code=status_code,
            resp_body=resp_body_str,
            elapsed_ms=elapsed_ms,
        )

        return response


# ─── 헬퍼 ──────────────────────────────────────────────────────────────────────
def _safe_body(data: bytes) -> str:
    """body bytes → 안전한 로그 문자열 (민감 필드 마스킹)."""
    if not data:
        return "-"
    try:
        parsed = json.loads(data)
        # 비밀번호, API 키 마스킹
        for field in ("password", "api_key", "api_secret", "refresh_token"):
            if field in parsed:
                parsed[field] = "***"
        text = json.dumps(parsed, ensure_ascii=False)
    except Exception:
        text = data.decode(errors="replace")
    return text[:MAX_BODY_LOG] if len(text) > MAX_BODY_LOG else text


async def _read_response_body(response: Response) -> str:
    """응답 body를 읽어 문자열로 반환 (스트리밍 보존)."""
    body_chunks = []
    async for chunk in response.body_iterator:
        body_chunks.append(chunk)

    body_bytes = b"".join(body_chunks)
    body_str = body_bytes.decode(errors="replace")
    if len(body_str) > MAX_BODY_LOG:
        body_str = body_str[:MAX_BODY_LOG] + "...[truncated]"

    # body_iterator 복원
    async def _iter():
        yield body_bytes

    response.body_iterator = _iter()
    return body_str


def _log_audit(
    *,
    ip: str,
    user_id: Optional[str],
    method: str,
    path: str,
    query: str,
    req_body: str,
    status_code: int,
    resp_body: str,
    elapsed_ms: int,
) -> None:
    category = "ADMIN" if path.startswith("/api/admin") else "ORDER"
    audit_logger.info(
        json.dumps(
            {
                "category": category,
                "ip": ip,
                "user_id": user_id or "anonymous",
                "method": method,
                "path": path,
                "query": query,
                "req_body": req_body,
                "status_code": status_code,
                "resp_body": resp_body,
                "elapsed_ms": elapsed_ms,
            },
            ensure_ascii=False,
        )
    )
