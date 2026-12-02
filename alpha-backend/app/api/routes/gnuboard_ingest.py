"""홈페이지(그누보드) → 백엔드 CRM 유입 엔드포인트 (2026-07, Fable5).

문제(감사): 홈페이지 가입이 g5_member 에만 저장되고 백엔드로 유입되는 경로가 없어
CRM lifecycle 이 홈페이지 고객을 인지하지 못했다(수동 배치 스냅샷에 의존).

해결: 그누보드 회원가입/문의/결제 훅이 서버-투-서버로 호출하는 ingestion 엔드포인트.
백엔드 User 를 (email/mb_id 기준) upsert 하고 CustomerLifecycle 단계를 갱신 + 터치포인트 기록.

인증: X-Admin-Server-Token == ALPHA_ADMIN_SERVER_TOKEN (미설정 시 fail-closed 로 거부 —
admin_config 의 fail-open 실수를 반복하지 않는다).
"""
from __future__ import annotations

import os
import secrets
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models.models import User
from app.core.security import get_password_hash
from app.services.auth_service import resolve_user_by_email
from app.services.gnuboard_sso import homepage_email

router = APIRouter(prefix="/api/gnuboard/ingest", tags=["홈페이지-CRM 유입"])


def _verify_server_token(x_admin_server_token: Optional[str] = Header(default=None)) -> None:
    """서버-투-서버 토큰 검증. 토큰 미설정이면 거부(fail-closed)."""
    expected = os.getenv("ALPHA_ADMIN_SERVER_TOKEN", "")
    if not expected:
        raise HTTPException(status_code=503, detail="ingestion 비활성 — ALPHA_ADMIN_SERVER_TOKEN 미설정")
    if not x_admin_server_token or not secrets.compare_digest(x_admin_server_token, expected):
        raise HTTPException(status_code=401, detail="유효하지 않은 서버 토큰")


class SignupIn(BaseModel):
    mb_id: str                      # 그누보드 회원 아이디
    email: str
    full_name: Optional[str] = None
    event: str = "signup"           # signup | inquiry | payment
    stage_hint: Optional[str] = None  # lead | trial | paid (선택)


@router.post("/signup", summary="홈페이지 가입/활동 → CRM 유입")
def ingest_signup(
    body: SignupIn,
    db: Session = Depends(get_db),
    _=Depends(_verify_server_token),
):
    # ★그누보드가 준 주소를 «저장·대조에 쓸 한 벌의 글자»로 먼저 다듬는다★
    # (조각 `ᵈʳᵛ-ᵍⁿᵇᵉᵐᵃˡᶠ` · 2026-10-01) `mb_email` 은 `varchar(255)` 인데
    # `users.email` 은 `String(100)`(모델 23행) 이다. 길이도 형식도 안 보고 그대로
    # 넣었으므로, 넘거나 닿지 않는 주소를 가진 회원은 저장 단계에서 DB 가 터져
    # **CRM 에 아예 안 보였다** — 홈페이지 가입은 이미 끝났는데 우리 쪽만 모른다.
    # 판정은 SSO 폴백과 **한 자리**를 쓴다(규칙을 한 벌 더 만들지 않는다).
    email = homepage_email(body.mb_id, body.email)

    # User upsert (email 우선, 없으면 username=mb_id)
    #
    # ★대조를 소문자 순으로 한다 — 여기만 글자까지 견주고 있었다★
    # 무료체험·가입은 고객이 적은 대로 저장하고(`Hong@Gmail.com`), 로그인·비밀번호
    # 찾기·소셜은 `func.lower(User.email)` 로 찾는다(`auth_service:152`·`:174`).
    # 이 한 자리만 `==` 라서 그누보드가 대소문자를 다르게 준 회에 매칭이 빗나갔고,
    # `unique` 는 글자 단위라 충돌도 안 나 **같은 사람에게 계정이 둘** 생겼다.
    # 그 뒤로 이 고객의 무료체험·결제·상담 기록은 **다른 계정**에 붙었다.
    # ★고르는 «순서»를 한 자리로 모은다 (조각 ᵈʳᵛ-ᵉᵐʳˢˡᵛᵒʳᵈ · 2026-10-01)★
    # 소문자 대조는 이미 맞춰져 있었다. 그러나 ★이미 갈라진 두 행★ 앞에서는
    # `ORDER BY` 가 없어 **아무 행**이나 집었고, 비밀번호 재설정만
    # `resolve_user_by_email` 로 「적힌 그대로 먼저」 골랐다 — 문 마다 답이 달랐다.
    # 같은 함수를 쓴다: 적힌 그대로 → 없으면 소문자 중 가장 오래된 행.
    user = (
        resolve_user_by_email(db, email)
        or db.query(User).filter(User.username == body.mb_id).first()
    )
    created = False
    if not user:
        user = User(
            username=body.mb_id,
            email=email,
            full_name=body.full_name or body.mb_id,
            # 홈페이지 가입자는 백엔드 비번 미보유 → 임의 비번(로그인은 그누보드 SSO 사용)
            hashed_password=get_password_hash(secrets.token_urlsafe(16)),
            is_active=True,
            is_admin=False,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        created = True

    # CRM lifecycle 동기화 + 터치포인트
    try:
        from app.services.lifecycle_engine import LifecycleEngine
        from app.models.crm import TouchpointChannel, TouchpointDirection
        engine = LifecycleEngine(db)
        engine.sync_user_stage(user.id)
        engine.log_touchpoint(
            user_id=user.id,
            channel=TouchpointChannel.SYSTEM,
            direction=TouchpointDirection.IN,
            content=f"홈페이지 {body.event} (mb_id={body.mb_id})",
            created_by="gnuboard_ingest",
        )
    except Exception as e:  # noqa: BLE001
        # CRM 실패가 유입 실패로 이어지지 않게 — User 는 이미 생성됨
        _notify_admin_signup(body, user.id, created)
        return {"ok": True, "user_id": user.id, "created": created, "crm": f"warn: {e}"}

    _notify_admin_signup(body, user.id, created)
    return {"ok": True, "user_id": user.id, "created": created, "crm": "synced"}


def _notify_admin_signup(body: "SignupIn", user_id: int, created: bool) -> None:
    """신규 홈페이지 유입 시 관리자 텔레그램 실시간 알림 (best-effort).

    - 신규 User 생성(created) 또는 결제 이벤트일 때만 발송 → 중복 동기화 스팸 방지.
    - 토큰 미설정(테스트/로컬)이면 send_telegram_alert 가 스스로 스킵.
    - 컴플라이언스: 수익/자문 표현 없이 유입 사실만 통지.
    """
    if not (created or body.event == "payment"):
        return
    try:
        from app.services.telegram_alert import send_telegram_alert
        label = {"signup": "신규 가입", "inquiry": "문의", "payment": "결제"}.get(body.event, body.event)
        msg = (
            f"🟢 <b>홈페이지 {label}</b>\n"
            f"• 이름: {body.full_name or body.mb_id}\n"
            f"• 아이디: {body.mb_id}\n"
            f"• 이메일: {body.email}\n"
            f"• user_id: {user_id} ({'신규' if created else '기존'})"
        )
        send_telegram_alert(msg)
    except Exception:  # noqa: BLE001
        pass
