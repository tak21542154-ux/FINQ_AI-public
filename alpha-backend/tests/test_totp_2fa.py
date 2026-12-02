"""2FA TOTP 테스트 (v10.4 — 2026-05-14).

- pyotp 없이 표준 라이브러리로 구현된 TOTP 모듈 검증
- 코드 발급 + 검증 + 윈도우 허용
- API 엔드포인트 인증 가드
"""
import time
import pytest
from fastapi.testclient import TestClient

import main
from app.services.totp import (
    generate_secret,
    now_code,
    provisioning_uri,
    verify as verify_totp,
)

client = TestClient(main.app)


def test_generate_secret_length():
    s = generate_secret()
    # base32 (no padding) — 20 bytes → 32 chars
    assert 30 <= len(s) <= 40
    assert all(c.isalnum() for c in s)


def test_now_code_matches_verify():
    s = generate_secret()
    code = now_code(s)
    assert len(code) == 6 and code.isdigit()
    assert verify_totp(s, code)


def test_verify_window_allows_adjacent_steps():
    """앞뒤 1개 윈도우 허용 — 클라이언트 시계 오차 대응."""
    s = generate_secret()
    # 30초 이전 코드
    t = int(time.time()) - 30
    prev = now_code(s, t=t)
    assert verify_totp(s, prev, window=1)


def test_verify_rejects_wrong_code():
    s = generate_secret()
    assert not verify_totp(s, "000000")
    assert not verify_totp(s, "abcdef")
    assert not verify_totp(s, "12345")  # 5자리


def test_provisioning_uri_format():
    s = generate_secret()
    uri = provisioning_uri(s, "test@example.com", issuer="Alpha")
    assert uri.startswith("otpauth://totp/")
    assert "secret=" + s in uri
    assert "issuer=Alpha" in uri


# ── API 가드 ──────────────────────────────────────────────────────────────


def test_setup_start_requires_auth():
    r = client.post("/api/auth/2fa/setup-start")
    assert r.status_code in (401, 403)


def test_setup_verify_requires_auth():
    r = client.post("/api/auth/2fa/setup-verify", json={"code": "123456"})
    assert r.status_code in (401, 403)


def test_disable_requires_auth():
    r = client.post("/api/auth/2fa/disable", json={"code": "123456"})
    assert r.status_code in (401, 403)


def test_verify_requires_auth():
    r = client.post("/api/auth/2fa/verify", json={"code": "123456"})
    assert r.status_code in (401, 403)


def test_status_requires_auth():
    r = client.get("/api/auth/2fa/status")
    assert r.status_code in (401, 403)
