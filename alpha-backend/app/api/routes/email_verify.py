"""이메일 인증 라우트 (v17 — 2026-05-21).

엔드포인트:
    POST /api/auth/verify-email/resend         — 인증 메일 재발송 (인증 필요)
    GET  /api/auth/verify-email/{token}        — 토큰 검증 (공개, 이메일 링크에서 호출)
    GET  /api/auth/verify-email/status         — 본인 인증 상태 (인증 필요)
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.models import User
from app.services.email_verification import (
    issue_verification,
    verify_token,
    is_email_verified,
)

router = APIRouter(prefix="/api/auth/verify-email", tags=["이메일 인증"])


@router.get("/status", summary="본인 이메일 인증 상태")
def status(
    current_user: User = Depends(get_current_user),
):
    return {
        "ok": True,
        "verified": is_email_verified(current_user),
        "email": current_user.email,
        "verified_at": current_user.email_verified_at.isoformat() if current_user.email_verified_at else None,
    }


@router.post("/resend", summary="인증 메일 재발송")
def resend(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if is_email_verified(current_user):
        raise HTTPException(400, "이미 인증된 이메일입니다.")
    result = issue_verification(db, current_user)
    # 토큰은 응답에서 마스킹 (보안)
    return {
        "ok": True,
        "send_method": result["send_method"],
        "expires_at": result["expires_at"],
        "message": (
            "이메일 발송 완료" if result["send_method"] in ("sendgrid", "smtp")
            else "이메일 발송 미설정 (mock) — 콘솔 로그에 인증 URL 출력됨"
        ),
    }


@router.get("/{token}", summary="토큰 검증 (이메일 링크)", response_class=HTMLResponse)
def verify(token: str, db: Session = Depends(get_db)):
    ok, message = verify_token(db, token)
    color = "#10B981" if ok else "#EF4444"
    icon = "✅" if ok else "❌"
    return HTMLResponse(f"""
<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <title>핀큐AI 이메일 인증</title>
  <style>
    body {{ font-family: Arial, sans-serif; background: #1a1a2e; color: #fff; }}
    .card {{ max-width: 480px; margin: 100px auto; background: #2a2a4a; padding: 40px; border-radius: 12px; text-align: center; }}
    .icon {{ font-size: 64px; }}
    .msg {{ color: {color}; font-size: 18px; font-weight: bold; margin: 16px 0; }}
    .hint {{ color: #aaa; font-size: 13px; margin-top: 20px; }}
    a {{ color: #FF231F; }}
  </style>
</head>
<body>
  <div class="card">
    <div class="icon">{icon}</div>
    <div class="msg">{message}</div>
    <div class="hint">
      핀큐AI 앱으로 돌아가서 다시 로그인하세요.<br>
      문의: <a href="https://한국ai투자센터.com/">한국ai투자센터.com</a>
    </div>
  </div>
</body>
</html>
""")
