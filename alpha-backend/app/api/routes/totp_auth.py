"""2FA TOTP 인증 (v10.4 — 2026-05-14)

엔드포인트:
- POST /api/auth/2fa/setup-start    secret 생성 + 임시 저장 (verify 전까지 비활성)
- POST /api/auth/2fa/setup-verify   사용자 코드 검증 + 활성화
- POST /api/auth/2fa/disable        비활성 (현재 코드 필요)
- POST /api/auth/2fa/verify         로그인 후 2FA 검증 — 별도 토큰 발급
- GET  /api/auth/2fa/status         내 2FA 상태

흐름:
1. /setup-start → secret + QR URL 반환
2. 사용자가 Google Authenticator 에 등록
3. /setup-verify { code } → 활성화
4. 다음 로그인: /api/auth/login → "2fa_required: true" → /verify { code } → access_token
"""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.models import User
from app.services.totp import (
    generate_secret,
    now_code,
    provisioning_uri,
    verify as verify_totp,
)

router = APIRouter(prefix="/api/auth/2fa", tags=["2FA (TOTP)"])


class CodeBody(BaseModel):
    code: str = Field(..., min_length=6, max_length=6)


class SetupStartOut(BaseModel):
    secret: str
    uri: str
    issuer: str
    account: str
    instructions: str


@router.get("/status", summary="내 2FA 상태")
def status(current_user: User = Depends(get_current_user)):
    return {
        "enabled": bool(current_user.totp_enabled),
        "has_secret": bool(current_user.totp_secret),
        "verified_at": current_user.totp_verified_at.isoformat()
        if current_user.totp_verified_at
        else None,
    }


@router.post("/setup-start", response_model=SetupStartOut, summary="2FA 설정 시작 (QR)")
def setup_start(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """secret 발급 — Google Authenticator 등록용 QR.

    이 시점에는 totp_enabled = False. 사용자가 다음 단계(setup-verify)에서
    실제 코드를 입력해 검증해야 활성화됨.
    """
    secret = generate_secret()
    current_user.totp_secret = secret
    current_user.totp_enabled = False
    db.commit()
    uri = provisioning_uri(secret, current_user.email or current_user.username, issuer="AlphaSystem")
    return SetupStartOut(
        secret=secret,
        uri=uri,
        issuer="AlphaSystem",
        account=current_user.email or current_user.username,
        instructions=(
            "1) Google Authenticator / Authy 에서 QR 스캔 또는 secret 수동 입력\n"
            "2) 앱이 보여주는 6자리 코드를 /setup-verify 에 입력해 활성화"
        ),
    )


@router.post("/setup-verify", summary="2FA 활성화 — 코드 검증")
def setup_verify(
    body: CodeBody,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not current_user.totp_secret:
        raise HTTPException(400, "setup-start 를 먼저 호출하세요.")
    if not verify_totp(current_user.totp_secret, body.code):
        raise HTTPException(400, "코드가 일치하지 않습니다. (시간 동기화 확인)")
    current_user.totp_enabled = True
    current_user.totp_verified_at = datetime.now(timezone.utc)
    db.commit()
    return {"enabled": True, "verified_at": current_user.totp_verified_at.isoformat()}


@router.post("/disable", summary="2FA 비활성 (현재 코드 필요)")
def disable(
    body: CodeBody,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """2FA 해제. 현재 코드를 다시 입력하여 본인 확인."""
    if not current_user.totp_enabled or not current_user.totp_secret:
        raise HTTPException(400, "2FA 가 활성화되어 있지 않습니다.")
    if not verify_totp(current_user.totp_secret, body.code):
        raise HTTPException(400, "코드 불일치 — 비활성화 거부.")
    current_user.totp_enabled = False
    current_user.totp_secret = None
    current_user.totp_verified_at = None
    db.commit()
    return {"enabled": False}


@router.post("/verify", summary="로그인 직후 2FA 검증")
def verify_code(
    body: CodeBody,
    current_user: User = Depends(get_current_user),
):
    """로그인 후 호출 — 2FA 가 활성이면 코드 검증 필요.

    실패 시 클라이언트는 access_token 을 폐기해야 함.
    """
    if not current_user.totp_enabled:
        return {"verified": True, "reason": "2FA disabled"}
    if not current_user.totp_secret:
        return {"verified": True, "reason": "no secret"}
    ok = verify_totp(current_user.totp_secret, body.code)
    if not ok:
        raise HTTPException(401, "2FA 코드 불일치")
    return {"verified": True}
