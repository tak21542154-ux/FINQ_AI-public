"""알림 관리 API — 푸시 발송 / 발송 이력 / 템플릿"""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import desc
from typing import List, Optional, Dict, Any
from datetime import datetime
import logging

from app.db.database import get_db
from app.api.deps import get_current_admin
from app.models.models import User, DeviceToken, Message
from pydantic import BaseModel

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/admin/notification", tags=["어드민-알림관리"])

# 인메모리 템플릿 저장소 (운영 환경에서는 DB 테이블로 분리 권장)
_templates: Dict[str, Dict[str, str]] = {}


# ── Schemas ───────────────────────────────────────────────────────────────────

class PushSendRequest(BaseModel):
    title: str
    body: str
    user_ids: Optional[List[int]] = None  # None이면 전체 발송
    data: Optional[Dict[str, Any]] = {}


class PushSendResponse(BaseModel):
    sent: int
    failed: int
    total_targets: int
    message: str


class NotificationHistoryItem(BaseModel):
    id: int
    user_id: Optional[int]
    title: str
    content: str
    message_type: str
    is_read: bool
    created_at: datetime

    class Config:
        from_attributes = True


class NotificationHistoryResponse(BaseModel):
    items: List[NotificationHistoryItem]
    total: int


class TemplateRequest(BaseModel):
    key: str       # 템플릿 식별 키 (e.g. "trial_welcome", "expiry_warning")
    title: str
    body: str


class TemplateResponse(BaseModel):
    key: str
    title: str
    body: str


# ── Helpers ───────────────────────────────────────────────────────────────────

def _send_fcm(token: str, title: str, body: str, data: dict) -> bool:
    try:
        from firebase_admin import messaging
        msg = messaging.Message(
            notification=messaging.Notification(title=title, body=body),
            token=token,
            data={k: str(v) for k, v in (data or {}).items()},
        )
        messaging.send(msg)
        return True
    except Exception as e:
        logger.warning(f"[FCM] token={token[:20]}... err={e}")
        return False


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.post("/send", response_model=PushSendResponse, summary="푸시 알림 발송")
def send_push_notification(
    body: PushSendRequest,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    # 대상 유저 결정
    if body.user_ids:
        user_ids = body.user_ids
    else:
        user_ids = [u.id for u in db.query(User.id).filter(User.is_active == True).all()]

    tokens = (
        db.query(DeviceToken)
        .filter(DeviceToken.user_id.in_(user_ids), DeviceToken.is_active == True)
        .all()
    )

    sent = 0
    failed = 0
    for device in tokens:
        ok = _send_fcm(device.token, body.title, body.body, body.data or {})
        if ok:
            sent += 1
        else:
            failed += 1
            if failed > 0:
                # 비활성 처리는 나중에 배치로
                pass

    # 발송 이력 저장 (Message 테이블 활용)
    for uid in user_ids:
        db.add(Message(
            user_id=uid,
            message_type="PUSH",
            title=body.title,
            content=body.body,
        ))
    db.commit()

    return PushSendResponse(
        sent=sent,
        failed=failed,
        total_targets=len(tokens),
        message=f"{sent}건 발송 완료, {failed}건 실패",
    )


@router.get("/history", response_model=NotificationHistoryResponse, summary="발송 이력")
def get_notification_history(
    user_id: Optional[int] = Query(None, description="특정 회원 필터"),
    message_type: Optional[str] = Query(None, description="PUSH | SYSTEM | ALERT"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    query = db.query(Message)
    if user_id:
        query = query.filter(Message.user_id == user_id)
    if message_type:
        query = query.filter(Message.message_type == message_type.upper())

    total = query.count()
    items = (
        query.order_by(desc(Message.created_at))
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    return NotificationHistoryResponse(
        items=[
            NotificationHistoryItem(
                id=m.id,
                user_id=m.user_id,
                title=m.title,
                content=m.content,
                message_type=m.message_type,
                is_read=m.is_read,
                created_at=m.created_at,
            )
            for m in items
        ],
        total=total,
    )


@router.post("/template", response_model=TemplateResponse, summary="알림 템플릿 저장")
def save_notification_template(
    body: TemplateRequest,
    _: User = Depends(get_current_admin),
):
    _templates[body.key] = {"title": body.title, "body": body.body}
    return TemplateResponse(key=body.key, title=body.title, body=body.body)


@router.get("/template", response_model=List[TemplateResponse], summary="알림 템플릿 목록")
def list_notification_templates(
    _: User = Depends(get_current_admin),
):
    return [TemplateResponse(key=k, title=v["title"], body=v["body"]) for k, v in _templates.items()]
