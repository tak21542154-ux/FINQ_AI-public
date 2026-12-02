"""이메일 인증 토큰 발급/검증 (v17 — 2026-05-21).

회원가입 후 자동으로 토큰 생성 + 이메일 발송 (SendGrid 또는 SMTP, 미설정 시 mock).
사용자가 토큰 클릭 → verify_email() 호출 → User.email_verified_at 갱신.

토큰 수명: 24시간.
"""
from __future__ import annotations

import os
import secrets
import logging
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy.orm import Session

from app.models.models import User, EmailVerification

logger = logging.getLogger(__name__)

TOKEN_TTL_HOURS = 24
APP_BASE_URL = os.getenv("APP_BASE_URL", "http://localhost:8000")


def _new_token() -> str:
    """URL-safe 토큰 생성 (32바이트 = 43자)."""
    return secrets.token_urlsafe(32)


def issue_verification(db: Session, user: User) -> dict:
    """신규 인증 토큰 발급 + 이메일 발송.

    Returns:
        {
            "ok": bool,
            "token": str,            # 발송 성공 여부와 무관, DB 저장된 값
            "send_method": str,      # sendgrid | smtp | mock
            "verify_url": str,
            "expires_at": ISO
        }
    """
    # 기존 미사용 토큰 있으면 만료시키지 않음 (사용자가 이전 메일 클릭 가능)
    token = _new_token()
    expires = datetime.now(timezone.utc) + timedelta(hours=TOKEN_TTL_HOURS)

    rec = EmailVerification(
        user_id=user.id,
        token=token,
        email=user.email,
        expires_at=expires,
        send_method="mock",  # _send 호출 후 갱신
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)

    verify_url = f"{APP_BASE_URL}/api/auth/verify-email/{token}"

    # 발송 시도
    method = _send_email(user.email, user.full_name or user.username, verify_url)
    rec.send_method = method
    db.commit()

    return {
        "ok": True,
        "token": token,
        "send_method": method,
        "verify_url": verify_url,
        "expires_at": expires.isoformat(),
    }


def _send_email(to_email: str, name: str, verify_url: str) -> str:
    """SendGrid → SMTP → mock 순서로 시도."""
    # SendGrid 시도
    sg_key = os.getenv("SENDGRID_API_KEY", "")
    if sg_key:
        try:
            from app.services.notification_service import _sendgrid_send
            subject = "[핀큐AI] 이메일 인증 안내"
            html = _verification_email_html(name, verify_url)
            if _sendgrid_send(to_email, subject, html):
                logger.info("[email-verify] sendgrid 발송 성공 → %s", to_email)
                return "sendgrid"
        except Exception as e:  # noqa: BLE001
            logger.warning("[email-verify] sendgrid 실패: %s", e)

    # SMTP fallback
    smtp_host = os.getenv("SMTP_HOST", "")
    if smtp_host:
        try:
            import smtplib
            from email.mime.text import MIMEText
            msg = MIMEText(_verification_email_html(name, verify_url), "html", "utf-8")
            msg["Subject"] = "[핀큐AI] 이메일 인증 안내"
            msg["From"] = os.getenv("SMTP_FROM", "noreply@alphasystem.kr")
            msg["To"] = to_email
            with smtplib.SMTP(smtp_host, int(os.getenv("SMTP_PORT", "587"))) as srv:
                srv.starttls()
                user = os.getenv("SMTP_USER", "")
                if user:
                    srv.login(user, os.getenv("SMTP_PASSWORD", ""))
                srv.send_message(msg)
            logger.info("[email-verify] smtp 발송 성공 → %s", to_email)
            return "smtp"
        except Exception as e:  # noqa: BLE001
            logger.warning("[email-verify] smtp 실패: %s", e)

    # Mock — 콘솔에 토큰 URL 표시
    logger.info("[email-verify] MOCK — %s 에게 발송할 이메일:", to_email)
    logger.info("[email-verify] → 인증 URL: %s", verify_url)
    return "mock"


def _verification_email_html(name: str, verify_url: str) -> str:
    return f"""
<html>
<body style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;">
  <h2 style="color:#FF231F;">핀큐AI 이메일 인증</h2>
  <p>{name} 님, 핀큐AI 가입을 환영합니다 🎉</p>
  <p>아래 버튼을 클릭하여 이메일 인증을 완료해주세요. (유효시간 24시간)</p>
  <p style="text-align:center;margin:30px 0;">
    <a href="{verify_url}"
       style="background:#FF231F;color:#fff;padding:12px 32px;text-decoration:none;border-radius:6px;font-weight:bold;">
      이메일 인증하기
    </a>
  </p>
  <p style="font-size:12px;color:#888;">
    버튼이 작동하지 않으면 아래 URL 을 브라우저에 복사해 붙여넣으세요:<br/>
    <code>{verify_url}</code>
  </p>
  <hr style="border:0;border-top:1px solid #eee;margin:30px 0;">
  <p style="font-size:11px;color:#aaa;">
    본인이 가입하지 않았다면 이 메일을 무시하세요. 24시간 후 토큰이 자동 만료됩니다.
  </p>
</body>
</html>
"""


def verify_token(db: Session, token: str) -> tuple[bool, str]:
    """토큰 검증 → User.email_verified_at 갱신.

    Returns:
        (success, message)
    """
    rec = (
        db.query(EmailVerification)
        .filter(EmailVerification.token == token)
        .first()
    )
    if not rec:
        return False, "토큰을 찾을 수 없습니다."

    if rec.verified_at is not None:
        return False, "이미 인증된 토큰입니다."

    now = datetime.now(timezone.utc)
    exp = rec.expires_at
    if exp and exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp and now > exp:
        return False, "토큰이 만료되었습니다. 인증 메일을 다시 받아주세요."

    user = db.query(User).filter(User.id == rec.user_id).first()
    if not user:
        return False, "사용자를 찾을 수 없습니다."

    user.email_verified_at = now
    rec.verified_at = now
    db.commit()
    logger.info("[email-verify] verified: user_id=%s, email=%s", user.id, user.email)
    return True, "이메일 인증 완료"


def is_email_verified(user: User) -> bool:
    return getattr(user, "email_verified_at", None) is not None
