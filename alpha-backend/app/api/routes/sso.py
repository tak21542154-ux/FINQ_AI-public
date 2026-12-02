"""
SSO (Single Sign-On) 라우터

그누보드 세션 ↔ 알파시스템 JWT 연동

Endpoints:
    POST /api/sso/gnuboard-login  — 그누보드 세션 검증 → 알파시스템 JWT 발급
    GET  /api/sso/verify          — JWT 검증 + 사용자 정보 반환
    POST /api/sso/logout          — JWT 쿠키 무효화
"""

import hashlib
import hmac
import logging
import os
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Request, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.security import create_access_token, decode_token
from app.models.models import User
from app.services.account_provision import ensure_user_account
from app.services.gnuboard_sso import homepage_email, synthetic_homepage_email

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/sso", tags=["SSO"])

# ─── 그누보드 SSO 설정 ────────────────────────────────────────────────────────
# 그누보드 config.php의 $g5['secret_key'] 와 동일한 값을 환경변수로 주입
GNUBOARD_SECRET_KEY = os.environ.get("GNUBOARD_SECRET_KEY", "")
SSO_COOKIE_NAME = "alpha_sso_token"
SSO_COOKIE_DOMAIN = os.environ.get("SSO_COOKIE_DOMAIN", "")  # e.g. ".alpha-system.kr"
SSO_COOKIE_MAX_AGE = 60 * 60 * 24  # 24시간


# ─── 스키마 ───────────────────────────────────────────────────────────────────
class GnuboardSSORequest(BaseModel):
    """그누보드 로그인 시 홈페이지에서 보내는 SSO 요청"""
    mb_id: str
    mb_email: Optional[str] = None
    mb_name: Optional[str] = None
    timestamp: int  # Unix timestamp (초)
    signature: str  # HMAC-SHA256(mb_id + timestamp, GNUBOARD_SECRET_KEY)


class SSOTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: int
    username: str
    email: str
    is_new_user: bool


class SSOVerifyResponse(BaseModel):
    valid: bool
    user_id: Optional[int] = None
    username: Optional[str] = None
    email: Optional[str] = None
    is_admin: Optional[bool] = None
    created_at: Optional[str] = None


# ─── 서명 검증 ────────────────────────────────────────────────────────────────
def _verify_gnuboard_signature(mb_id: str, timestamp: int, signature: str) -> bool:
    """그누보드 측에서 HMAC-SHA256으로 서명한 요청을 검증한다."""
    if not GNUBOARD_SECRET_KEY:
        # fail-closed: 시크릿 미설정 시 서명 검증 불가 → 인증 거부
        logger.error("GNUBOARD_SECRET_KEY 미설정 — SSO 서명 검증 불가, 요청 거부 (fail-closed)")
        return False

    # 타임스탬프 유효성 (±5분 허용)
    now = int(datetime.now(timezone.utc).timestamp())
    if abs(now - timestamp) > 300:
        logger.warning(f"SSO 타임스탬프 만료: mb_id={mb_id}, diff={abs(now - timestamp)}s")
        return False

    expected = hmac.new(
        GNUBOARD_SECRET_KEY.encode(),
        f"{mb_id}{timestamp}".encode(),
        hashlib.sha256,
    ).hexdigest()

    return hmac.compare_digest(expected, signature)


# ─── 사용자 조회 또는 자동 생성 ───────────────────────────────────────────────
def _get_or_create_user(mb_id: str, mb_email: Optional[str], mb_name: Optional[str], db: Session):
    """그누보드 mb_id로 알파시스템 사용자를 조회하거나 신규 생성한다."""
    username = mb_id.lower()[:45]

    user = db.query(User).filter(User.username == username).first()
    is_new = False

    if not user:
        # 신규 사용자 자동 생성 (SSO 최초 로그인)
        #
        # ★이 칸을 다듬는다 — 조각 `ᵈʳᵛ-ᵍⁿᵇˢˢᵒᵉᵐ`(2026-10-01)★ 종전에는 `mb_email` 을
        # **길이도 형식도 안 보고** 그대로 박았다. `users.email` 은 `String(100)`
        # (`models.py:23`) 이고 그누보드 `mb_email` 은 `varchar(255)` 다 — 게다가 이
        # 문의 `mb_email` 은 HMAC 서명 **밖**이라(`_verify_gnuboard_signature` 는
        # `f"{mb_id}{timestamp}"` 만 덮는다) 브라우저가 부르는 아무 글자나 온다.
        # 그래서 100자를 넘는 주소를 쓰는 홈페이지 회원은 저장 단계에서 Postgres 가
        # 터져 로그인 버튼을 눌러도 **서버 오류만** 봤고, `hong@gmail` 처럼 닿지 않는
        # 글자는 계정에 **영구히** 박혀 비밀번호 재설정·이메일 로그인이 0개가 됐다.
        # 문 ①②(`gnuboard_sso`·`gnuboard_ingest`)가 `292600b40` 에서 쓰기 시작한
        # **같은 함수**를 부른다 — 규칙을 한 벌 더 만들지 않는다.
        email = homepage_email(mb_id, mb_email)

        # ★충돌을 소문자 순으로 견준다★ 종전 `==` 는 글자 단위라 `Hong@Gmail.com` 이
        # 이미 있는 `hong@gmail.com` 과 **충돌로 잡히지 않았다**. `unique` 도 글자
        # 단위라 그대로 저장돼, 그때부터 `func.lower` 로 찾는 이메일 로그인
        # (`auth_service.resolve_login_user`)·비밀번호 재설정은 **둘 중 아무거나**
        # 집었다 — 새로 들어온 사람이 아니라 **이미 쓰던 사람**이 당한다.
        # ★여기서 계정을 합치지는 않는다★ 이 문의 `mb_email` 은 서명 밖이라, 남의
        # 주소를 적어 보내면 남의 계정이 열린다. 합칠지는 사람이 정할 몫이다
        # (BACKLOG `ᵈʳᵛ-ᵍⁿᵇᵉᵐᵃˡᶠ¹` ㈏). 충돌이면 종전처럼 합성 주소로 비켜선다.
        if db.query(User).filter(func.lower(User.email) == email.lower()).first():
            email = synthetic_homepage_email(mb_id, f"_{int(datetime.now().timestamp())}")

        import secrets
        from app.core.security import get_password_hash

        user = User(
            username=username,
            email=email,
            hashed_password=get_password_hash(secrets.token_urlsafe(32)),
            full_name=(mb_name or mb_id)[:100],
            is_active=True,
            is_admin=False,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        is_new = True
        logger.info(f"SSO 자동 회원 생성: {username} (email={email})")

    return user, is_new


# ─── 엔드포인트 ───────────────────────────────────────────────────────────────
@router.post("/gnuboard-login", response_model=SSOTokenResponse, summary="그누보드 SSO 로그인")
async def gnuboard_sso_login(
    payload: GnuboardSSORequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """
    그누보드 홈페이지에서 로그인 완료 후 호출.
    HMAC 서명을 검증하고 알파시스템 JWT를 발급한다.

    클라이언트(alpha-sso.js)가 이 엔드포인트를 호출해야 한다.
    """
    if not _verify_gnuboard_signature(payload.mb_id, payload.timestamp, payload.signature):
        logger.warning(
            f"SSO 서명 검증 실패: mb_id={payload.mb_id} ip={request.client.host if request.client else 'unknown'}"
        )
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid SSO signature")

    user, is_new = _get_or_create_user(
        mb_id=payload.mb_id,
        mb_email=payload.mb_email,
        mb_name=payload.mb_name,
        db=db,
    )

    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Inactive user")

    # ★계좌 행을 여기서 보장한다★ (2026-09-24 · 조각 `ᵈʳᵛ-h⁴ᵐ³²`)
    #   위 `_get_or_create_user` 는 `User` 만 짓고 `Account` 를 한 줄도 안 만들었다
    #   (`grep Account app/api/routes/sso.py` → 0건). 이 문으로 들어온 홈페이지
    #   고객은 계좌 없이 토큰을 받아, `POST /api/orders` 가 `order.py:57` 의
    #   `account.cash_balance` 에서 **AttributeError → 500 · 평문
    #   `Internal Server Error`** 로 터졌다(조각 `ᵈʳᵛ-h⁴ᵐ³` 가 소셜 고객에게서 잰
    #   것과 같은 갈래다).
    #   ★이미 가입해 둔 고객도 메운다★ 신규 갈래에만 붙이면 그 전에 들어온 고객은
    #   영영 계좌가 없다 — 이미 있으면 한 칸도 안 건드린다(`ensure_user_account`).
    #   ★막힌 계정에는 안 만든다★ 위 `is_active` 검사 **뒤**에 둔 까닭이다.
    ensure_user_account(db, user.id)
    db.commit()

    access_token = create_access_token(
        data={"sub": str(user.id), "username": user.username, "sso": "gnuboard"}
    )

    response = JSONResponse(
        content={
            "access_token": access_token,
            "token_type": "bearer",
            "user_id": user.id,
            "username": user.username,
            "email": user.email,
            "is_new_user": is_new,
        }
    )

    # JWT를 HttpOnly 쿠키로도 설정 (보안 강화)
    cookie_kwargs = dict(
        key=SSO_COOKIE_NAME,
        value=access_token,
        httponly=True,
        secure=not os.environ.get("DEBUG", "true").lower() == "true",
        samesite="lax",
        max_age=SSO_COOKIE_MAX_AGE,
        path="/",
    )
    if SSO_COOKIE_DOMAIN:
        cookie_kwargs["domain"] = SSO_COOKIE_DOMAIN

    response.set_cookie(**cookie_kwargs)
    logger.info(f"SSO 로그인 성공: {user.username} (new={is_new})")
    return response


@router.get("/verify", response_model=SSOVerifyResponse, summary="JWT 검증 + 사용자 정보")
async def sso_verify(
    authorization: Optional[str] = Header(None),
    alpha_sso_token: Optional[str] = Cookie(None),
    db: Session = Depends(get_db),
):
    """
    Bearer 헤더 또는 HttpOnly 쿠키의 JWT를 검증하고 사용자 정보를 반환한다.
    홈페이지/앱에서 로그인 상태를 확인할 때 사용.
    """
    token = None

    # 1) Authorization: Bearer 헤더
    if authorization and authorization.startswith("Bearer "):
        token = authorization.split(" ", 1)[1]

    # 2) HttpOnly 쿠키 폴백
    if not token and alpha_sso_token:
        token = alpha_sso_token

    if not token:
        return SSOVerifyResponse(valid=False)

    payload = decode_token(token)
    if not payload:
        return SSOVerifyResponse(valid=False)

    user_id = payload.get("sub")
    if not user_id:
        return SSOVerifyResponse(valid=False)

    user = db.query(User).filter(User.id == int(user_id)).first()
    if not user or not user.is_active:
        return SSOVerifyResponse(valid=False)

    return SSOVerifyResponse(
        valid=True,
        user_id=user.id,
        username=user.username,
        email=user.email,
        is_admin=user.is_admin,
        created_at=user.created_at.isoformat() if user.created_at else None,
    )


@router.post("/logout", summary="SSO 로그아웃 (쿠키 삭제)")
async def sso_logout():
    """JWT 쿠키를 삭제한다."""
    response = JSONResponse(content={"message": "로그아웃 완료"})
    response.delete_cookie(key=SSO_COOKIE_NAME, path="/")
    return response
