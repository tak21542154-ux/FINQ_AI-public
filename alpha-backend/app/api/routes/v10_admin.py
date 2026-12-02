"""v10 관리자 — 감사 / 행동 분석 / 리스크 (2026-05-13)

- GET /api/admin/audit/actions          — 관리자 액션 감사 로그
- GET /api/admin/activity/by-event       — 이벤트 타입별 카운트
- GET /api/admin/activity/by-day         — 일별 DAU + 이벤트
- GET /api/admin/activity/top-users      — Top 활발 사용자
- GET /api/admin/activity/churn/{uid}    — 이탈 위험 스코어
- GET /api/admin/risk/snapshot/{uid}     — 사용자 리스크 스냅샷
- GET /api/admin/risk/alerts             — 리스크 알림 목록
- POST /api/admin/risk/scan              — 전체 사용자 일괄 스캔 (cron 호출)
- POST /api/admin/reports/run-daily      — 사용자 일일 다이제스트 즉시 발송
"""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin
from app.db.database import get_db
from app.models.models import RiskAlert, User
from app.services.admin_audit import list_admin_audit
from app.services.risk_monitor import compute_user_risk, list_alerts, persist_alerts
from app.services.user_activity import (
    aggregate_by_day,
    aggregate_by_event,
    churn_risk_score,
    top_users,
)

router = APIRouter(prefix="/api/admin", tags=["v10 관리자 고도화"])


# ── 감사 ──────────────────────────────────────────────────────────────────

@router.get("/audit/actions", summary="[관리자] 관리자 액션 감사 로그")
def get_admin_audit(
    limit: int = 200,
    action: Optional[str] = None,
    admin_user_id: Optional[int] = None,
    _admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    rows = list_admin_audit(db, limit=limit, action=action, admin_user_id=admin_user_id)
    return [
        {
            "id": r.id,
            "admin_user_id": r.admin_user_id,
            "admin_username": r.admin_username,
            "action": r.action,
            "target_type": r.target_type,
            "target_id": r.target_id,
            "summary": r.summary,
            "payload": r.payload,
            "client_ip": r.client_ip,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]


# ── 행동 분석 ─────────────────────────────────────────────────────────────

@router.get("/activity/by-event", summary="[관리자] 이벤트 타입별 카운트")
def get_activity_by_event(
    days: int = Query(7, ge=1, le=90),
    _admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    return aggregate_by_event(db, days=days)


@router.get("/activity/by-day", summary="[관리자] 일별 DAU + 이벤트 수")
def get_activity_by_day(
    days: int = Query(7, ge=1, le=90),
    _admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    return aggregate_by_day(db, days=days)


@router.get("/activity/top-users", summary="[관리자] Top 활발 사용자")
def get_top_users(
    days: int = Query(30, ge=1, le=180),
    limit: int = Query(20, ge=1, le=100),
    _admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    rows = top_users(db, days=days, limit=limit)
    # username 매핑
    uids = [r["user_id"] for r in rows]
    if not uids:
        return []
    users = db.query(User.id, User.username, User.email).filter(User.id.in_(uids)).all()
    umap = {u.id: {"username": u.username, "email": u.email} for u in users}
    for r in rows:
        u = umap.get(r["user_id"], {})
        r["username"] = u.get("username", "")
        r["email"] = u.get("email", "")
    return rows


@router.get("/activity/churn/{user_id}", summary="[관리자] 이탈 위험 스코어")
def get_churn_risk(
    user_id: int,
    _admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    if not db.query(User).filter(User.id == user_id).first():
        raise HTTPException(404, "사용자 없음")
    return churn_risk_score(db, user_id)


# ── 리스크 ─────────────────────────────────────────────────────────────────

@router.get("/risk/snapshot/{user_id}", summary="[관리자] 사용자 리스크 스냅샷")
def get_risk_snapshot(
    user_id: int,
    _admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    if not db.query(User).filter(User.id == user_id).first():
        raise HTTPException(404, "사용자 없음")
    return compute_user_risk(db, user_id)


@router.get("/risk/alerts", summary="[관리자] 리스크 알림 목록")
def get_risk_alerts(
    user_id: Optional[int] = None,
    severity: Optional[str] = None,
    resolved: Optional[bool] = None,
    limit: int = 200,
    _admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    rows = list_alerts(db, user_id=user_id, severity=severity, resolved=resolved, limit=limit)
    return [
        {
            "id": r.id,
            "user_id": r.user_id,
            "severity": r.severity,
            "rule": r.rule,
            "message": r.message,
            "value_observed": r.value_observed,
            "threshold": r.threshold,
            "resolved_at": r.resolved_at.isoformat() if r.resolved_at else None,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]


@router.post("/risk/alerts/{alert_id}/resolve", summary="[관리자] 리스크 알림 해소")
def resolve_alert(
    alert_id: int,
    _admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    from datetime import datetime, timezone

    a = db.query(RiskAlert).filter(RiskAlert.id == alert_id).first()
    if not a:
        raise HTTPException(404, "알림 없음")
    if a.resolved_at is not None:
        return {"status": "already_resolved"}
    a.resolved_at = datetime.now(timezone.utc)
    db.commit()
    return {"status": "resolved", "id": a.id}


@router.post("/risk/scan", summary="[관리자] 전체 활성 사용자 일괄 리스크 스캔 (cron)")
def scan_all_users(
    _admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """모든 활성 사용자의 리스크를 계산하고 임계 도달 시 RiskAlert 영속."""
    users = db.query(User).filter(User.is_active == True).all()
    total = 0
    new_alerts = 0
    for u in users:
        snap = compute_user_risk(db, u.id)
        total += 1
        if snap["alerts"]:
            new_alerts += persist_alerts(db, u.id, snap["alerts"])
    return {"scanned": total, "new_alerts": new_alerts}


# ── 리포트 ─────────────────────────────────────────────────────────────────

@router.post("/reports/run-daily", summary="[관리자] 사용자 일일 다이제스트 즉시 발송")
def run_daily_digest_now(
    _admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """sender cron 외 수동 트리거 — 테스트/긴급 발송용."""
    from app.services.user_daily_digest import run

    stats = run(db=db)
    return stats
