"""관리자 액션 감사 (v10 — 2026-05-13)

모든 어드민 액션을 AdminAuditLog 에 기록.
사용 패턴:
    from app.services.admin_audit import record_admin_action
    record_admin_action(db, admin_user, request, "force_cancel_scheduled",
                       target_type="scheduled", target_id=str(strategy_id),
                       summary="ScheduledStrategy #123 강제 취소")
"""
from __future__ import annotations

import json
import logging
from typing import Any, Optional

from fastapi import Request
from sqlalchemy.orm import Session

from app.models.models import AdminAuditLog, User

logger = logging.getLogger(__name__)


def record_admin_action(
    db: Session,
    admin: User,
    request: Optional[Request],
    action: str,
    target_type: str = "",
    target_id: str = "",
    summary: str = "",
    payload: Optional[dict[str, Any]] = None,
) -> AdminAuditLog:
    """관리자 액션 감사 기록 + DB 저장."""
    client_ip = None
    if request and request.client:
        client_ip = request.client.host
    try:
        log = AdminAuditLog(
            admin_user_id=admin.id,
            admin_username=admin.username,
            action=action,
            target_type=target_type or None,
            target_id=target_id or None,
            summary=summary[:255] if summary else None,
            payload=json.dumps(payload, ensure_ascii=False, default=str) if payload else None,
            client_ip=client_ip,
        )
        db.add(log)
        db.commit()
        db.refresh(log)
        return log
    except Exception as exc:  # noqa: BLE001
        logger.warning("admin audit 기록 실패: %s", exc)
        db.rollback()
        raise


def list_admin_audit(
    db: Session,
    limit: int = 200,
    action: Optional[str] = None,
    admin_user_id: Optional[int] = None,
) -> list[AdminAuditLog]:
    q = db.query(AdminAuditLog)
    if action:
        q = q.filter(AdminAuditLog.action == action)
    if admin_user_id is not None:
        q = q.filter(AdminAuditLog.admin_user_id == admin_user_id)
    return q.order_by(AdminAuditLog.created_at.desc()).limit(min(limit, 1000)).all()
