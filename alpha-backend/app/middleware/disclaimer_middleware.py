"""
면책 조항 미들웨어 (Disclaimer Middleware)
- 모든 JSON API 응답에 disclaimer 필드 자동 추가
- /docs, /redoc, /openapi.json, /health 등 비즈니스 경로 제외
"""

import json
import logging
from typing import Callable

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from app.static.legal_disclaimer import DISCLAIMER_KO

logger = logging.getLogger(__name__)

# disclaimer 삽입 제외 경로
EXCLUDE_PATHS = (
    "/docs",
    "/redoc",
    "/openapi.json",
    "/api/health",
    "/metrics",
    "/favicon.ico",
)


class DisclaimerMiddleware(BaseHTTPMiddleware):
    """
    모든 JSON API 응답 body에 'disclaimer' 필드를 자동으로 추가하는 미들웨어.
    응답이 JSON 객체일 경우에만 추가합니다.
    """

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        response = await call_next(request)

        # 제외 경로 스킵
        if request.url.path.startswith(EXCLUDE_PATHS):
            return response

        # Content-Type이 application/json인 경우만 처리
        content_type = response.headers.get("content-type", "")
        if "application/json" not in content_type:
            return response

        # 응답 body 읽기
        body_chunks = []
        async for chunk in response.body_iterator:
            body_chunks.append(chunk)
        body_bytes = b"".join(body_chunks)

        # JSON 파싱 및 disclaimer 삽입
        try:
            data = json.loads(body_bytes)
            if isinstance(data, dict):
                data["disclaimer"] = DISCLAIMER_KO
                new_body = json.dumps(data, ensure_ascii=False).encode("utf-8")
            else:
                new_body = body_bytes
        except (json.JSONDecodeError, Exception):
            new_body = body_bytes

        # 새 응답 반환
        async def _body_iter():
            yield new_body

        response.body_iterator = _body_iter()

        # Content-Length 업데이트
        response.headers["content-length"] = str(len(new_body))
        return response
