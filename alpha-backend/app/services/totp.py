"""TOTP 2FA 서비스 — RFC 6238 (v10.4 — 2026-05-14)

외부 라이브러리 없이 표준 라이브러리 (hmac/hashlib/base64) 로 구현.
Google Authenticator / Authy 호환.

핵심:
- generate_secret() — base32 비밀 키 생성
- now_code(secret) — 현재 30초 윈도우 6자리 코드
- verify(secret, code, window=1) — 코드 검증 (앞뒤 1윈도우 허용 — 시간 오차)
- provisioning_uri(secret, account, issuer) — Google Authenticator QR URL
"""
from __future__ import annotations

import base64
import hmac
import hashlib
import os
import secrets
import struct
import time
from urllib.parse import quote


def generate_secret(length_bytes: int = 20) -> str:
    """base32 인코딩된 secret (20 bytes = 160 bits, RFC 권장)."""
    raw = secrets.token_bytes(length_bytes)
    return base64.b32encode(raw).decode("ascii").rstrip("=")


def _decode_secret(secret: str) -> bytes:
    pad = "=" * ((8 - len(secret) % 8) % 8)
    return base64.b32decode(secret + pad, casefold=True)


def _hotp(key: bytes, counter: int, digits: int = 6) -> str:
    msg = struct.pack(">Q", counter)
    h = hmac.new(key, msg, hashlib.sha1).digest()
    o = h[-1] & 0x0F
    code = (
        ((h[o] & 0x7F) << 24)
        | ((h[o + 1] & 0xFF) << 16)
        | ((h[o + 2] & 0xFF) << 8)
        | (h[o + 3] & 0xFF)
    )
    return str(code % (10 ** digits)).zfill(digits)


def now_code(secret: str, step: int = 30, digits: int = 6, t: int | None = None) -> str:
    """현재 시각의 TOTP 코드."""
    if t is None:
        t = int(time.time())
    return _hotp(_decode_secret(secret), t // step, digits)


def verify(secret: str, code: str, step: int = 30, window: int = 1, digits: int = 6) -> bool:
    """앞뒤 window 개 step 까지 허용 (시간 오차 대응)."""
    if not secret or not code:
        return False
    code = code.strip()
    if not code.isdigit() or len(code) != digits:
        return False
    t = int(time.time())
    key = _decode_secret(secret)
    for offset in range(-window, window + 1):
        c = (t // step) + offset
        if _hotp(key, c, digits) == code:
            return True
    return False


def provisioning_uri(secret: str, account: str, issuer: str = "AlphaSystem") -> str:
    """otpauth:// URL — QR 코드 변환용. Google Authenticator / Authy 호환."""
    label = f"{issuer}:{account}"
    params = (
        f"secret={secret}"
        f"&issuer={quote(issuer)}"
        f"&algorithm=SHA1"
        f"&digits=6"
        f"&period=30"
    )
    return f"otpauth://totp/{quote(label)}?{params}"
