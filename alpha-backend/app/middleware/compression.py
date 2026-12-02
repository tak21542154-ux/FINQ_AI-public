"""응답 gzip 압축 (Q-191 — nginx·백엔드 둘 다 압축이 없어 일봉 응답이 무압축으로 나가던 문제).

`/download`(APK 직배포, `FileResponse`)는 이미 압축된 바이너리라 재압축 대상에서 뺀다
— 압축해도 거의 줄지 않고 CPU 만 쓴다. 그 외 모든 HTTP 응답은 표준 `GZipMiddleware` 그대로
(WebSocket 은 `GZipMiddleware` 가 `scope["type"] == "http"` 일 때만 동작해 원래부터 영향 없음).
"""
from __future__ import annotations

from starlette.middleware.gzip import GZipMiddleware
from starlette.types import Receive, Scope, Send

_EXCLUDED_PATHS = frozenset({"/download"})


class SelectiveGZipMiddleware(GZipMiddleware):
    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope.get("path") in _EXCLUDED_PATHS:
            await self.app(scope, receive, send)
            return
        await super().__call__(scope, receive, send)
