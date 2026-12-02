"""라이선스 만료 알림 어드민 API (v13 — 2026-05-19).

엔드포인트:
    POST /api/admin/license/run-reminders     — 일일 reminder 즉시 실행
    POST /api/admin/license/bulk-remind        — type 필터 + D-day 지정 일괄 발송
    GET  /api/admin/license/reminder-stats     — 최근 N일 발송 통계
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin
from app.db.database import get_db
from app.models.models import User, UserActivityEvent
from app.services.license_reminder import (
    REMIND_DAYS,
    run_daily_reminders,
    run_bulk_remind,
)

router = APIRouter(prefix="/api/admin/license", tags=["라이선스 알림(어드민)"])


@router.post("/run-reminders", summary="일일 만료 알림 즉시 실행")
def run_reminders(
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """cron 대기 없이 지금 바로 reminder 한 번 실행 — 어드민 수동 트리거."""
    result = run_daily_reminders(db)
    return {"ok": True, **result}


@router.post("/bulk-remind", summary="type + D-day 지정 일괄 발송")
def bulk_remind(
    days_left: int = Query(..., description="D-7, D-3, D-1, D0, D-3 중 하나"),
    license_type: Optional[str] = Query(None, pattern="^(trial|starter|pro|vip)$"),
    admin: User = Depends(get_current_admin),
):
    """고른 임계값에 **이미 도달한** 고객에게만 발송한다.

    문구는 임계값이 아니라 **그 고객의 실제 남은 일수**로 쓰인다 — D-7 로 눌러도
    이틀 남은 고객에게는 "2일 후 만료됩니다" 가 간다(§178). 아직 그 시점에
    오지 않은 고객은 `not_due` 로 세고 보내지 않는다.
    """
    if days_left not in REMIND_DAYS:
        raise HTTPException(
            status_code=400,
            detail=f"days_left 는 {list(REMIND_DAYS)} 중 하나여야 합니다.",
        )
    result = run_bulk_remind(grade=license_type, days_left=days_left)
    return {"ok": True, **result}


@router.get("/reminder-stats", summary="최근 N일 알림 발송 통계")
def reminder_stats(
    days: int = Query(30, ge=1, le=365),
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """event_type=`license_remind_d{N}` 카운트 집계.

    Returns:
        {
            "days": 30,
            "by_d_day": {"d7": 12, "d3": 8, "d1": 5, "d0": 3, "d-3": 2},
            "total": 30
        }
    """
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = (
        db.query(UserActivityEvent.event_type, func.count(UserActivityEvent.id))
        .filter(
            UserActivityEvent.event_type.like("license_remind_d%"),
            UserActivityEvent.occurred_at >= since,
        )
        .group_by(UserActivityEvent.event_type)
        .all()
    )
    by_d_day: dict[str, int] = {}
    total = 0
    for event_type, cnt in rows:
        suffix = event_type.replace("license_remind_d", "d")
        by_d_day[suffix] = int(cnt)
        total += int(cnt)
    return {"days": days, "by_d_day": by_d_day, "total": total}
