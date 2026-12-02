from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from typing import List
from app.db.database import get_db
from app.api.deps import get_current_user
from app.models.models import User, Message
from app.schemas.schemas import MessageItem

router = APIRouter(prefix="/api/messages", tags=["메시지"])


@router.get("", response_model=List[MessageItem], summary="메시지 목록")
def get_messages(
    unread_only: bool = Query(False),
    limit: int = Query(30, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Message).filter(
        (Message.user_id == current_user.id) | (Message.user_id == None)
    )
    if unread_only:
        query = query.filter(Message.is_read == False)
    return query.order_by(Message.created_at.desc()).limit(limit).all()


@router.patch("/{message_id}/read", summary="메시지 읽음 처리")
def mark_read(
    message_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    message = db.query(Message).filter(
        Message.id == message_id,
        (Message.user_id == current_user.id) | (Message.user_id == None),
    ).first()
    if message:
        message.is_read = True
        db.commit()
    return {"message": "읽음 처리 완료"}
