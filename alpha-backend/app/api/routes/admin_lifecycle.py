"""어드민 CRM API — 영업 funnel + 이탈위험 + 고객 상세."""

from __future__ import annotations

from datetime import datetime, timezone, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.db.database import get_db
from app.api.deps import get_current_admin
from app.models.models import User, CustomerLifecycle, CustomerTouchpoint, Order
from app.models.payment import Payment

router = APIRouter(prefix="/api/admin/lifecycle", tags=["어드민-CRM"])


@router.get("/funnel", summary="영업 funnel KPI")
def funnel_kpi(
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """단계별 회원 수 + 전환율 + LTV.

    단계: lead/consult/trial/paid/active/renew/loyal/churned
    """
    # 단계별 카운트
    rows = (
        db.query(CustomerLifecycle.current_stage, func.count(CustomerLifecycle.user_id))
        .group_by(CustomerLifecycle.current_stage)
        .all()
    )
    stage_counts = {stage: count for stage, count in rows}

    # 전환율
    lead_count = stage_counts.get("lead", 0)
    trial_count = stage_counts.get("trial", 0) + stage_counts.get("paid", 0) + stage_counts.get("active", 0) + stage_counts.get("renew", 0) + stage_counts.get("loyal", 0)
    paid_count = stage_counts.get("paid", 0) + stage_counts.get("active", 0) + stage_counts.get("renew", 0) + stage_counts.get("loyal", 0)
    loyal_count = stage_counts.get("loyal", 0)
    churned_count = stage_counts.get("churned", 0)
    total = sum(stage_counts.values())

    # LTV
    avg_paid = (
        db.query(func.avg(CustomerLifecycle.total_paid))
        .filter(CustomerLifecycle.total_paid > 0)
        .scalar()
    ) or 0

    # 평균 churn risk
    avg_churn = (
        db.query(func.avg(CustomerLifecycle.churn_risk_score))
        .scalar()
    ) or 0

    # 결제 원장 기준 실 LTV(원) — 성공결제만. Toss 자동결제 포함(total_paid 는 수기라 누락).
    rev_krw = (
        db.query(func.coalesce(func.sum(Payment.amount), 0))
        .filter(Payment.status == "done")
        .scalar()
    ) or 0
    payers = (
        db.query(func.count(func.distinct(Payment.user_id)))
        .filter(Payment.status == "done")
        .scalar()
    ) or 0
    avg_ltv_krw = round(float(rev_krw) / payers, 0) if payers else 0.0

    return {
        "ok": True,
        "total": total,
        "stages": stage_counts,
        "conversions": {
            "lead_to_trial": round(trial_count / lead_count * 100, 1) if lead_count else 0,
            "trial_to_paid": round(paid_count / trial_count * 100, 1) if trial_count else 0,
            "loyal_rate": round(loyal_count / paid_count * 100, 1) if paid_count else 0,
            "churn_rate": round(churned_count / total * 100, 1) if total else 0,
        },
        "ltv": {
            "avg_paid_amount": round(float(avg_paid), 1),  # 만원(레거시 total_paid 기반)
            "avg_churn_risk": round(float(avg_churn), 1),  # 0-100
            # 결제 원장 기준 실매출/실LTV(원) — 진실원본(§178).
            "revenue_krw": int(rev_krw),
            "paying_customers": int(payers),
            "avg_ltv_krw": avg_ltv_krw,
        },
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/at-risk", summary="이탈 위험 회원 목록")
def at_risk_users(
    threshold: int = Query(70, ge=0, le=100, description="churn_risk_score 임계값"),
    limit: int = Query(50, ge=1, le=500),
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """churn_risk_score >= threshold 인 활성 회원."""
    rows = (
        db.query(CustomerLifecycle, User)
        .join(User, User.id == CustomerLifecycle.user_id)
        .filter(
            CustomerLifecycle.churn_risk_score >= threshold,
            CustomerLifecycle.current_stage != "churned",
            User.is_active == True,
        )
        .order_by(CustomerLifecycle.churn_risk_score.desc())
        .limit(limit)
        .all()
    )

    items = []
    for lc, user in rows:
        items.append({
            "user_id": user.id,
            "username": user.username,
            "full_name": user.full_name or user.username,
            "email": user.email,
            "stage": lc.current_stage,
            "stage_started_at": lc.stage_started_at.isoformat() if lc.stage_started_at else None,
            "total_paid": lc.total_paid,
            "total_orders": lc.total_orders,
            "last_trade_at": lc.last_trade_at.isoformat() if lc.last_trade_at else None,
            "churn_risk_score": lc.churn_risk_score,
            "next_action": lc.next_action,
            "next_action_at": lc.next_action_at.isoformat() if lc.next_action_at else None,
        })

    return {"ok": True, "threshold": threshold, "count": len(items), "items": items}


@router.get("/user/{user_id}", summary="고객 상세 (lifecycle + touchpoints)")
def user_detail(
    user_id: int,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        return {"ok": False, "error": "user not found"}

    lc = db.query(CustomerLifecycle).filter(CustomerLifecycle.user_id == user_id).first()
    touchpoints = (
        db.query(CustomerTouchpoint)
        .filter(CustomerTouchpoint.user_id == user_id)
        .order_by(CustomerTouchpoint.occurred_at.desc())
        .limit(50)
        .all()
    )
    orders = (
        db.query(Order)
        .filter(Order.user_id == user_id)
        .order_by(Order.created_at.desc())
        .limit(20)
        .all()
    )

    return {
        "ok": True,
        "user": {
            "id": user.id,
            "username": user.username,
            "full_name": user.full_name,
            "email": user.email,
            "is_active": user.is_active,
            "is_admin": getattr(user, "is_admin", False),
            "created_at": user.created_at.isoformat() if getattr(user, "created_at", None) else None,
        },
        "lifecycle": {
            "stage": lc.current_stage,
            "stage_started_at": lc.stage_started_at.isoformat() if lc.stage_started_at else None,
            "total_paid": lc.total_paid,
            "total_orders": lc.total_orders,
            "total_profit": lc.total_profit,
            "last_login_at": lc.last_login_at.isoformat() if lc.last_login_at else None,
            "last_trade_at": lc.last_trade_at.isoformat() if lc.last_trade_at else None,
            "churn_risk_score": lc.churn_risk_score,
            "next_action": lc.next_action,
            "next_action_at": lc.next_action_at.isoformat() if lc.next_action_at else None,
            "notes": lc.notes,
        } if lc else None,
        "touchpoints": [
            {
                "id": t.id,
                "channel": t.channel,
                "direction": t.direction,
                "content": t.content,
                "occurred_at": t.occurred_at.isoformat() if t.occurred_at else None,
                "created_by": t.created_by,
            } for t in touchpoints
        ],
        "orders": [
            {
                "id": o.id,
                "code": getattr(o, "code", None) or getattr(o, "stock_code", ""),
                "type": getattr(o, "type", None) or getattr(o, "side", ""),
                "qty": getattr(o, "qty", None) or getattr(o, "quantity", 0),
                "price": getattr(o, "price", 0),
                "status": getattr(o, "status", ""),
                "created_at": o.created_at.isoformat() if o.created_at else None,
            } for o in orders
        ],
    }


from pydantic import BaseModel


class TouchpointCreate(BaseModel):
    channel: str  # telegram/sms/email/call/kakao/manual
    direction: str = "out"
    content: str


@router.post("/user/{user_id}/touchpoint", summary="수동 접점 기록 추가")
def add_touchpoint(
    user_id: int,
    payload: TouchpointCreate,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    tp = CustomerTouchpoint(
        user_id=user_id,
        channel=payload.channel,
        direction=payload.direction,
        content=payload.content,
        created_by=f"admin:{admin.username}",
    )
    db.add(tp)
    db.commit()
    db.refresh(tp)
    return {
        "ok": True,
        "id": tp.id,
        "occurred_at": tp.occurred_at.isoformat() if tp.occurred_at else None,
    }
