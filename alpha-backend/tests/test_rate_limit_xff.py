"""
test_rate_limit_xff.py — 로그인 rate-limit + X-Forwarded-For 스푸핑 방지 (D27)

- 신뢰 프록시가 아닌 직접 peer 는 XFF 를 무시하고 소켓 peer IP 사용 (스푸핑 차단)
- 신뢰 프록시에서 온 경우에만 XFF 를 신뢰, 그리고 '맨 앞 무조건'이 아니라
  오른쪽부터 신뢰 프록시가 아닌 첫 IP 채택
- 로그인 rate limiter 존재/동작
"""
import pytest
from unittest.mock import MagicMock


def _req(peer, xff=None):
    req = MagicMock()
    req.client = MagicMock()
    req.client.host = peer
    headers = {}
    if xff is not None:
        headers["X-Forwarded-For"] = xff
    req.headers = headers
    return req


class TestGetClientIpSpoofing:
    def test_untrusted_peer_ignores_xff(self, monkeypatch):
        """직접 연결 peer 가 신뢰 프록시가 아니면 XFF(스푸핑)를 무시."""
        import app.middleware.security as sec
        monkeypatch.setattr(sec, "TRUSTED_PROXIES", set())
        ip = sec._get_client_ip(_req("203.0.113.9", xff="1.2.3.4"))
        assert ip == "203.0.113.9"  # peer, not spoofed XFF

    def test_trusted_proxy_uses_xff_client(self, monkeypatch):
        """신뢰 프록시에서 오면 XFF 의 실제 클라이언트를 사용."""
        import app.middleware.security as sec
        monkeypatch.setattr(sec, "TRUSTED_PROXIES", {"10.0.0.1"})
        ip = sec._get_client_ip(_req("10.0.0.1", xff="198.51.100.7"))
        assert ip == "198.51.100.7"

    def test_trusted_proxy_picks_rightmost_untrusted(self, monkeypatch):
        """XFF 에 프록시 체인이 섞여도 신뢰 프록시가 아닌 최우측 IP 채택 (맨 앞 무조건 신뢰 금지)."""
        import app.middleware.security as sec
        monkeypatch.setattr(sec, "TRUSTED_PROXIES", {"10.0.0.1", "10.0.0.2"})
        # 형식: client, proxy1, proxy2(=우리 프록시). 공격자가 맨 앞에 가짜 삽입 가능.
        ip = sec._get_client_ip(_req("10.0.0.2", xff="1.1.1.1, 198.51.100.7, 10.0.0.2"))
        assert ip == "198.51.100.7"  # 맨 앞 1.1.1.1(스푸핑 가능)이 아님

    def test_no_client_returns_unknown(self, monkeypatch):
        import app.middleware.security as sec
        monkeypatch.setattr(sec, "TRUSTED_PROXIES", set())
        req = MagicMock()
        req.client = None
        req.headers = {}
        assert sec._get_client_ip(req) == "unknown"


class TestAuthRateLimiter:
    def test_auth_bucket_exists_and_limits(self):
        import asyncio
        import app.middleware.security as sec

        async def run():
            bucket = sec._TokenBucket(3, 60)
            return [await bucket.is_allowed("ip1") for _ in range(4)]

        results = asyncio.run(run())
        assert results[:3] == [True, True, True]
        assert results[3] is False  # 4번째 차단

    def test_auth_prefixes_cover_login(self):
        import app.middleware.security as sec
        assert any(p == "/api/auth/login" for p in sec.AUTH_PATH_PREFIXES)

    def test_password_reset_paths_are_rate_limited(self):
        """★보안★ 비밀번호 재설정 경로도 IP 레벨 한도에 포함돼야 한다.

        앱 레벨 계정별 제한(5회 잠금)만으로는 **계정을 바꿔가며** 코드를 대조하는
        분산 브루트포스와, 대량 재설정 요청으로 인한 메일/SMS 폭탄(=SMS 발송비)
        을 막지 못한다.
        """
        import app.middleware.security as sec

        for path in (
            "/api/auth/password/reset-request",
            "/api/auth/password/reset-confirm",
            "/api/auth/password/reset-by-phone/request",
            "/api/auth/password/reset-by-phone/confirm",
        ):
            assert any(path.startswith(p) for p in sec.AUTH_PATH_PREFIXES), (
                f"{path} 가 인증 rate limit 대상에서 빠져 있다"
            )
        assert sec._auth_bucket is not None
