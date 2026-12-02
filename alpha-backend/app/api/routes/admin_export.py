"""어드민 CSV 내보내기 (v17 — 2026-05-21, 유저 플로우 갭).

엔드포인트:
    GET /api/admin/export/audit-orders.csv     — 주문 감사 로그 CSV
    GET /api/admin/export/users.csv             — 회원 목록 CSV
    GET /api/admin/export/instances.csv         — 인스턴스 목록 CSV
    GET /api/admin/export/activity.csv          — UserActivityEvent CSV

모든 라우트 어드민 인증 필요. Excel 호환 (BOM utf-8-sig + Korean column header).
"""
from __future__ import annotations

import csv
import io
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin
from app.db.database import get_db
from app.models.models import User, TradingInstance, UserActivityEvent
from app.services.audit_service import get_audit_logs

router = APIRouter(prefix="/api/admin/export", tags=["어드민-CSV 내보내기"])


def _csv_stream(rows: list[list], header: list[str], filename: str) -> StreamingResponse:
    """rows + header → CSV StreamingResponse (BOM 포함, Excel 호환)."""
    buf = io.StringIO()
    buf.write("﻿")  # BOM — Excel 한글 정상 표시
    writer = csv.writer(buf)
    writer.writerow(header)
    for r in rows:
        writer.writerow(r)
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
        },
    )


@router.get("/audit-orders.csv", summary="주문 감사 로그 CSV")
def export_audit_orders(
    days: int = Query(7, ge=1, le=365),
    action: Optional[str] = Query(None, pattern="^(BUY|SELL|CANCEL)$"),
    user_id: Optional[int] = Query(None),
    _: User = Depends(get_current_admin),
):
    items = get_audit_logs(days=days, action=action, user_id=user_id, limit=10000)
    header = ["timestamp", "action", "user_id", "symbol", "quantity", "price", "order_no", "broker", "meta"]
    rows = []
    for r in items:
        rows.append([
            r.get("timestamp", ""),
            r.get("action", ""),
            r.get("user_id", ""),
            r.get("symbol", ""),
            r.get("quantity", ""),
            r.get("price", ""),
            r.get("order_no", ""),
            r.get("broker", ""),
            str(r.get("meta", {})),
        ])
    today = datetime.now(timezone.utc).strftime("%Y%m%d")
    return _csv_stream(rows, header, f"alpha_audit_orders_{today}_d{days}.csv")


@router.get("/users.csv", summary="회원 목록 CSV")
def export_users(
    active_only: bool = Query(True),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    q = db.query(User)
    if active_only:
        q = q.filter(User.is_active == True)  # noqa: E712
    users = q.order_by(User.created_at.desc()).limit(20000).all()
    header = ["id", "username", "email", "full_name", "is_active", "is_admin", "telegram_chat_id", "totp_enabled", "created_at"]
    rows = []
    for u in users:
        rows.append([
            u.id,
            u.username,
            u.email,
            u.full_name or "",
            "Y" if u.is_active else "N",
            "Y" if u.is_admin else "N",
            u.telegram_chat_id or "",
            "Y" if getattr(u, "totp_enabled", False) else "N",
            u.created_at.isoformat() if u.created_at else "",
        ])
    today = datetime.now(timezone.utc).strftime("%Y%m%d")
    return _csv_stream(rows, header, f"alpha_users_{today}.csv")


@router.get("/instances.csv", summary="인스턴스 목록 CSV")
def export_instances(
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    rows_db = db.query(TradingInstance).order_by(TradingInstance.created_at.desc()).limit(20000).all()
    header = [
        "id", "user_id", "name", "broker_type", "asset_class", "connection_type",
        "auto_start", "account_no", "is_mock", "status", "created_at",
    ]
    rows = []
    for i in rows_db:
        rows.append([
            i.id,
            i.user_id,
            i.name,
            i.broker_type,
            getattr(i, "asset_class", "") or "",
            getattr(i, "connection_type", "openapi") or "openapi",
            "Y" if getattr(i, "auto_start", False) else "N",
            i.account_no or "",
            "Y" if i.is_mock else "N",
            i.status,
            i.created_at.isoformat() if i.created_at else "",
        ])
    today = datetime.now(timezone.utc).strftime("%Y%m%d")
    return _csv_stream(rows, header, f"alpha_instances_{today}.csv")


@router.get("/activity.csv", summary="사용자 활동 이벤트 CSV (UserActivityEvent)")
def export_activity(
    days: int = Query(7, ge=1, le=365),
    event_type: Optional[str] = Query(None),
    user_id: Optional[int] = Query(None),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    since = datetime.now(timezone.utc) - timedelta(days=days)
    q = db.query(UserActivityEvent).filter(UserActivityEvent.occurred_at >= since)
    if event_type:
        q = q.filter(UserActivityEvent.event_type == event_type)
    if user_id:
        q = q.filter(UserActivityEvent.user_id == user_id)
    events = q.order_by(UserActivityEvent.occurred_at.desc()).limit(50000).all()
    header = ["occurred_at", "user_id", "event_type", "feature", "client_ip", "user_agent", "metadata_json"]
    rows = []
    for ev in events:
        rows.append([
            ev.occurred_at.isoformat() if ev.occurred_at else "",
            ev.user_id,
            ev.event_type,
            ev.feature or "",
            ev.client_ip or "",
            (ev.user_agent or "")[:60],
            ev.metadata_json or "",
        ])
    today = datetime.now(timezone.utc).strftime("%Y%m%d")
    return _csv_stream(rows, header, f"alpha_activity_{today}_d{days}.csv")
