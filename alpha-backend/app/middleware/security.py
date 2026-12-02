"""
보안 미들웨어 — Phase 7 Security
- Rate Limiting (IP별 분당 60회, 주문 API 초당 10회)
- CORS 화이트리스트 검증
- SQL Injection 방지 (ORM only 확인용 헤더/주석)
- XSS 방지 헤더 (CSP, X-Content-Type-Options)
- HSTS 헤더
"""

import os
import time
import asyncio
from collections import defaultdict, deque
from typing import Callable, Deque, Dict, Set
from urllib.parse import urlparse
from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.types import ASGIApp

# ─── 허용 Origin 화이트리스트 ──────────────────────────────────────────────────
ALLOWED_ORIGINS = {
    "http://localhost:3000",
    "http://localhost:5173",
    "http://localhost:8081",
    "http://localhost:19006",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:8081",
    # 운영 도메인
    "https://alpha-system.io",
    "https://app.alpha-system.io",
    "https://www.alpha-system.io",
    # 홈페이지(그누보드/카페24) — 트래픽 비콘(POST /api/track) cross-origin 허용
    "https://alphakai.cafe24.com",
    "http://alphakai.cafe24.com",
    # 운영 홈페이지 도메인(한국ai투자센터.com). /api/track 은 프리픽스 예외라 통과했지만,
    # 랜딩의 '조건 확인'이 쓰는 /api/public/* 은 이 목록을 거치므로 반드시 필요하다.
    # (config.py CORS_ORIGINS 에는 이미 있었는데 여기에만 빠져 있어 403 이 날 상태였다.)
    "https://xn--ai-ro2im86dohhp4oltbovl.com",
    "https://한국ai투자센터.com",
    # 운영 도메인은 .env → CORS_ORIGINS 에서 추가
}

# ─── Rate Limit 설정 ──────────────────────────────────────────────────────────
# 일반 API: IP별 분당 120회 (2026-11-14 60→120, .env 로 조정 가능).
# 매매 화면 한 장이 계좌·성과·체결·인스턴스·알림을 각자 폴링해 60 에 닿았다.
GLOBAL_RATE_LIMIT = int(os.getenv("GLOBAL_RATE_LIMIT", "120"))
GLOBAL_WINDOW_SEC = 60

ORDER_RATE_LIMIT = 10        # 주문 API: IP별 초당 10회
ORDER_WINDOW_SEC = 1

ORDER_PATH_PREFIXES = ("/api/order", "/api/instances")

# 트래픽 비콘(공개, 인증 없음) — 다량 수집 대비 관대한 별도 한도.
# 사이트를 깨면 안 되므로 Origin 차단에서도 면제(아래 dispatch 참고).
TRACK_PATH_PREFIXES = ("/api/track",)
TRACK_RATE_LIMIT = int(os.getenv("TRACK_RATE_LIMIT", "600"))   # IP별 분당 600회 (관대)
TRACK_WINDOW_SEC = int(os.getenv("TRACK_WINDOW_SEC", "60"))

# ★공개 시세 읽기(코인 시세·호가·캔들) — 전역 60/분에서 뺀다(2026-11-14 모의투자 429)★
# 고객 화면 한 장이 호가 4초·시세 5초·목록시세 5초·차트를 동시에 폴링한다 — 이것만으로
# 분당 40회가 넘고, 모의투자 패널(계좌·성과·체결)이 같은 60회를 나눠 쓰니 몇 분 만에
# 차트·호가·시세가 전부 HTTP 429 로 끊겼다(Retry-After 60 동안 재시도가 또 창을 채움).
# 이 경로들은 인증이 없고 서버가 `quote_cache` 로 거래소 호출을 1.5~2.5초 TTL 로 합치므로
# 거래소를 더 두드리지 않는다. 남용 방지용 상한만 넉넉히 따로 둔다.
MARKET_DATA_PATH_PREFIXES = (
    "/api/crypto/ticker",      # /ticker/{market} · /tickers
    "/api/crypto/orderbook",
    "/api/crypto/candles",
    "/api/crypto/markets",
)
MARKET_DATA_RATE_LIMIT = int(os.getenv("MARKET_DATA_RATE_LIMIT", "600"))  # IP별 분당
MARKET_DATA_WINDOW_SEC = int(os.getenv("MARKET_DATA_WINDOW_SEC", "60"))

# 로그인/인증 민감 엔드포인트: 브루트포스 방지용 강한 제한 (IP별)
# 값은 .env(AUTH_RATE_LIMIT/AUTH_WINDOW_SEC)로 조정 가능.
AUTH_RATE_LIMIT = int(os.getenv("AUTH_RATE_LIMIT", "10"))
AUTH_WINDOW_SEC = int(os.getenv("AUTH_WINDOW_SEC", "60"))

# credential 로 인증을 시도하는 경로만 대상 (OAuth 시작 redirect 제외).
AUTH_PATH_PREFIXES = (
    "/api/auth/login",
    "/api/auth/refresh",
    "/api/auth/register",
    "/api/auth/trial-signup",
    "/api/auth/kakao/callback",
    "/api/auth/naver/callback",
    "/api/auth/google/callback",
    # ★비밀번호 재설정★ — 코드 대조/재요청 전 경로.
    #   앱 레벨에는 계정별 시도 제한(5회 잠금)·SMS 쿨다운이 이미 있지만,
    #   그건 **한 계정** 기준이다. IP 레벨 한도가 없으면
    #     · 계정을 바꿔가며 코드 대조를 뿌리는 분산 브루트포스
    #     · 대량 재설정 요청으로 메일/SMS 폭탄 + **SMS 발송비 유발**
    #   을 막지 못한다. 두 층을 함께 둔다.
    "/api/auth/password/",
)

# 공개 리드 수집 엔드포인트(무료체험·상담) — 스팸/남용 방지 전용 한도.
# 정상 리드는 1회 제출이므로 여유롭게(기본 10/분) 두되 전역(60/분)보다 엄격.
LEAD_PATH_PREFIXES = (
    "/api/v1/consult/submit",
    "/api/v1/trial/register",
)
LEAD_RATE_LIMIT = int(os.getenv("LEAD_RATE_LIMIT", "10"))
LEAD_WINDOW_SEC = int(os.getenv("LEAD_WINDOW_SEC", "60"))


def _parse_trusted_proxies() -> Set[str]:
    """XFF(X-Forwarded-For) 를 신뢰할 리버스 프록시 IP 목록.

    .env 의 TRUSTED_PROXY_IPS (콤마 구분) 로 추가 지정. 그 밖의 peer 가 보낸 XFF 는
    전면 무시하고 직접 소켓 peer IP 만 사용(스푸핑 원천 차단).

    ★루프백은 기본으로 신뢰한다(2026-11-14)★ 운영은 같은 서버의 nginx 가
    127.0.0.1 에서 넘겨준다(`aws-setup-server.sh`). 이 값이 비어 있으면 모든 고객의
    peer 가 127.0.0.1 로 보여 **전 고객이 IP 버킷 하나(분당 한도)를 나눠 쓴다** —
    한 사람의 폴링이 다른 고객의 화면까지 429 로 끊는다. 루프백 peer 는 같은 기계의
    프로세스뿐이라 외부가 XFF 를 위조해 들어올 길이 아니고, nginx 의
    `$proxy_add_x_forwarded_for` 는 실제 peer 를 오른쪽에 덧붙이므로 아래
    「오른쪽부터 첫 비신뢰 IP」 규칙이 위조된 왼쪽 값을 집지 않는다.
    """
    raw = os.getenv("TRUSTED_PROXY_IPS", "")
    ips = {ip.strip() for ip in raw.split(",") if ip.strip()}
    return ips | {"127.0.0.1", "::1"}


TRUSTED_PROXIES: Set[str] = _parse_trusted_proxies()


class _TokenBucket:
    """슬라이딩-윈도우 방식 요청 카운터."""

    def __init__(self, max_calls: int, window_sec: float):
        self.max_calls = max_calls
        self.window_sec = window_sec
        self._lock = asyncio.Lock()
        self._calls: Dict[str, Deque[float]] = defaultdict(deque)

    async def is_allowed(self, key: str) -> bool:
        async with self._lock:
            now = time.monotonic()
            q = self._calls[key]
            cutoff = now - self.window_sec
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= self.max_calls:
                return False
            q.append(now)
            return True


_global_bucket = _TokenBucket(GLOBAL_RATE_LIMIT, GLOBAL_WINDOW_SEC)
_order_bucket = _TokenBucket(ORDER_RATE_LIMIT, ORDER_WINDOW_SEC)
_auth_bucket = _TokenBucket(AUTH_RATE_LIMIT, AUTH_WINDOW_SEC)
_lead_bucket = _TokenBucket(LEAD_RATE_LIMIT, LEAD_WINDOW_SEC)
_track_bucket = _TokenBucket(TRACK_RATE_LIMIT, TRACK_WINDOW_SEC)
_market_bucket = _TokenBucket(MARKET_DATA_RATE_LIMIT, MARKET_DATA_WINDOW_SEC)


def _get_client_ip(request: Request) -> str:
    """실제 클라이언트 IP.

    ★스푸핑 방지★ — X-Forwarded-For 는 *신뢰 프록시*(TRUSTED_PROXY_IPS)에서
    직접 연결된 경우에만 신뢰한다. 직접 소켓 peer 가 신뢰 프록시가 아니면
    XFF 헤더는 클라이언트가 임의로 넣은 값이므로 전면 무시하고 peer IP 사용.
    신뢰 프록시일 때는 오른쪽(프록시가 덧붙인 쪽)부터 신뢰 프록시가 아닌
    첫 IP 를 실제 클라이언트로 채택한다. '맨 앞 IP 무조건 신뢰'는 하지 않는다.
    """
    peer = request.client.host if request.client else "unknown"

    if peer in TRUSTED_PROXIES:
        forwarded = request.headers.get("X-Forwarded-For")
        if forwarded:
            parts = [p.strip() for p in forwarded.split(",") if p.strip()]
            for candidate in reversed(parts):
                if candidate not in TRUSTED_PROXIES:
                    return candidate
            # 전부 신뢰 프록시면 최좌측(원 클라이언트) 사용
            if parts:
                return parts[0]
    return peer


# ─── Security Middleware ──────────────────────────────────────────────────────
class SecurityMiddleware(BaseHTTPMiddleware):
    """
    단일 미들웨어로 보안 헤더 + Rate Limiting 처리.
    FastAPI app에 add_middleware(SecurityMiddleware) 로 등록.
    """

    def __init__(self, app: ASGIApp):
        super().__init__(app)

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        ip = _get_client_ip(request)
        path = request.url.path

        # ── 0) 트래픽 비콘(/api/track) — 관대한 별도 한도. 초과해도 사이트를
        #      깨지 않도록 200 {"ok": true} 로 삼킨다(라우트 계약과 동일).
        is_track = any(path.startswith(p) for p in TRACK_PATH_PREFIXES)
        if is_track:
            if not await _track_bucket.is_allowed(ip):
                return JSONResponse(status_code=200, content={"ok": True})
            response = await call_next(request)
            _apply_security_headers(response, request.headers.get("origin", ""))
            return response

        # ── 1) 주문 API Rate Limit (초당 10회) ──────────────────────────────
        if any(path.startswith(p) for p in ORDER_PATH_PREFIXES):
            if not await _order_bucket.is_allowed(ip):
                return JSONResponse(
                    status_code=429,
                    content={"detail": "주문 API 요청이 너무 많습니다. 잠시 후 다시 시도하세요."},
                    headers={"Retry-After": "1"},
                )

        # ── 1.5) 로그인/인증 민감 엔드포인트 Rate Limit (브루트포스 방지) ────
        if any(path.startswith(p) for p in AUTH_PATH_PREFIXES):
            if not await _auth_bucket.is_allowed(ip):
                return JSONResponse(
                    status_code=429,
                    content={"detail": "로그인 시도가 너무 많습니다. 잠시 후 다시 시도하세요."},
                    headers={"Retry-After": str(AUTH_WINDOW_SEC)},
                )

        # ── 1.7) 공개 리드 수집(무료체험·상담) Rate Limit (스팸/남용 방지) ──
        if any(path.startswith(p) for p in LEAD_PATH_PREFIXES):
            if not await _lead_bucket.is_allowed(ip):
                return JSONResponse(
                    status_code=429,
                    content={"detail": "요청이 너무 많습니다. 잠시 후 다시 시도해주세요."},
                    headers={"Retry-After": str(LEAD_WINDOW_SEC)},
                )

        # ── 2) 전체 API Rate Limit (분당 60회) ───────────────────────────────
        #      공개 시세 읽기는 자기 버킷만 쓴다(위 MARKET_DATA_PATH_PREFIXES 주석).
        is_market_data = any(path.startswith(p) for p in MARKET_DATA_PATH_PREFIXES)
        if is_market_data:
            if not await _market_bucket.is_allowed(ip):
                return JSONResponse(
                    status_code=429,
                    content={"detail": "시세 요청이 너무 많습니다. 잠시 후 다시 시도하세요."},
                    headers={"Retry-After": "5"},
                )
        elif not await _global_bucket.is_allowed(ip):
            return JSONResponse(
                status_code=429,
                content={"detail": "요청이 너무 많습니다. 잠시 후 다시 시도하세요."},
                headers={"Retry-After": "60"},
            )

        # ── 3) CORS Origin 검증 (OPTIONS preflight 포함) ──────────────────
        origin = request.headers.get("origin", "")
        # 같은 오리진(사이트 자신)의 요청은 CORS 차단 대상이 아니다.
        # 백엔드에 어드민 SPA가 /admin 으로 정적 탑재되어 있어, 브라우저가 crossorigin
        # 자산(<script crossorigin>) 및 로그인 POST 에 Origin 헤더를 붙여 보낸다.
        # 그 Origin 은 백엔드 자기 자신(Host)과 동일하므로 허용해야 한다.
        origin_host = urlparse(origin).netloc if origin else ""
        is_same_origin = bool(origin_host) and origin_host == request.headers.get("host", "")
        if origin and not is_same_origin and origin not in ALLOWED_ORIGINS:
            # 정적/문서 경로는 패스
            if not path.startswith(("/docs", "/redoc", "/openapi", "/admin")):
                return JSONResponse(
                    status_code=403,
                    content={"detail": f"허용되지 않은 Origin: {origin}"},
                )

        response: Response = await call_next(request)

        # ── 4) 보안 헤더 주입 ────────────────────────────────────────────────
        _apply_security_headers(response, origin)

        return response


def _apply_security_headers(response: Response, origin: str = "") -> None:
    """XSS, Clickjacking, HSTS, CSP 등 보안 응답 헤더."""

    # HSTS (HTTPS 강제 — 프로덕션 리버스 프록시 앞단에서 활성화)
    response.headers["Strict-Transport-Security"] = (
        "max-age=31536000; includeSubDomains; preload"
    )

    # X-Content-Type-Options: MIME 스니핑 방지
    response.headers["X-Content-Type-Options"] = "nosniff"

    # X-Frame-Options: Clickjacking 방지
    response.headers["X-Frame-Options"] = "DENY"

    # X-XSS-Protection (레거시 브라우저 대응)
    response.headers["X-XSS-Protection"] = "1; mode=block"

    # Referrer-Policy
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"

    # Permissions-Policy: 불필요한 브라우저 API 차단
    response.headers["Permissions-Policy"] = (
        "geolocation=(), microphone=(), camera=(), payment=()"
    )

    # Content-Security-Policy
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        "script-src 'self' 'unsafe-inline'; "  # 필요 시 hash로 교체
        "style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data: https:; "
        "connect-src 'self'; "
        "frame-ancestors 'none';"
    )

    # Cache-Control: 민감 API 응답 캐시 방지
    if "Authorization" in response.headers.get("Vary", ""):
        response.headers["Cache-Control"] = "no-store"
