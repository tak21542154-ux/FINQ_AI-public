"""일일 통계 API (v9 — 2026-05-12)

GET /api/stats/daily             — 인스턴스별 일일 거래/수익 통계
GET /api/stats/daily/summary     — 사용자 전체 합산 (공개 인증 미요)
GET /api/admin/stats/daily/all   — 어드민 전체 통계
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.api.deps import get_current_user, get_current_admin
from app.db.database import get_db
from app.models.models import (
    User,
    TradingInstance,
    Order,
    ScheduledStrategy,
    SniperBotTrade,
)

router = APIRouter(prefix="/api/stats", tags=["통계"])


@router.get("/daily/summary", summary="사용자 일일 거래 요약")
def daily_summary(
    days: int = Query(7, ge=1, le=90),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """최근 N일 동안의 거래 요약 (사용자 본인 데이터)."""
    since = datetime.now(timezone.utc) - timedelta(days=days)

    # 주식 주문 (Order)
    orders = (
        db.query(Order)
        .filter(Order.user_id == current_user.id, Order.created_at >= since)
        .all()
    )
    stock_count = len(orders)
    stock_volume = sum((o.executed_price or 0) * (o.executed_quantity or 0) for o in orders)

    # 예약 매매 (ScheduledStrategy)
    scheduled = (
        db.query(ScheduledStrategy)
        .filter(
            ScheduledStrategy.user_id == current_user.id,
            ScheduledStrategy.created_at >= since,
        )
        .all()
    )
    scheduled_total = len(scheduled)
    scheduled_active = sum(1 for s in scheduled if s.status in ("pending_entry", "entered"))
    scheduled_exited = sum(1 for s in scheduled if s.status == "exited")
    scheduled_pnl = sum(s.realized_pnl or 0 for s in scheduled if s.status == "exited")
    scheduled_win = sum(1 for s in scheduled if s.status == "exited" and (s.realized_pnl or 0) > 0)

    # SNIPER 봇 거래
    sniper_trades = (
        db.query(SniperBotTrade)
        .join(TradingInstance, SniperBotTrade.instance_id == TradingInstance.id)
        .filter(TradingInstance.user_id == current_user.id, SniperBotTrade.created_at >= since)
        .all()
    )
    sniper_count = len(sniper_trades)
    sniper_pnl = sum(t.pnl_usdt or 0 for t in sniper_trades)
    sniper_win = sum(1 for t in sniper_trades if t.is_win)

    return {
        "days": days,
        "since": since.isoformat(),
        "stock": {
            "order_count": stock_count,
            "volume_krw": stock_volume,
        },
        "scheduled_strategy": {
            "total": scheduled_total,
            "active": scheduled_active,
            "exited": scheduled_exited,
            "realized_pnl_krw": round(scheduled_pnl, 2),
            "win_count": scheduled_win,
            "win_rate": round((scheduled_win / scheduled_exited * 100) if scheduled_exited else 0, 1),
        },
        "sniper_bot": {
            "trade_count": sniper_count,
            "pnl_usdt": round(sniper_pnl, 2),
            "win_count": sniper_win,
            "win_rate": round((sniper_win / sniper_count * 100) if sniper_count else 0, 1),
        },
    }


@router.get("/daily/by-day", summary="일자별 거래 추이 (차트용)")
def daily_by_day(
    days: int = Query(30, ge=7, le=180),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """일자별 거래 수 / 손익 — 차트 표시용 (모바일 계좌 수익현황 탭)."""
    since = datetime.now(timezone.utc) - timedelta(days=days)

    # 예약 매매 청산일 기준 일별 손익
    rows = (
        db.query(
            func.date(ScheduledStrategy.exit_filled_at).label("d"),
            func.count(ScheduledStrategy.id).label("count"),
            func.sum(ScheduledStrategy.realized_pnl).label("pnl"),
        )
        .filter(
            ScheduledStrategy.user_id == current_user.id,
            ScheduledStrategy.status == "exited",
            ScheduledStrategy.exit_filled_at >= since,
        )
        .group_by(func.date(ScheduledStrategy.exit_filled_at))
        .all()
    )

    return {
        "days": days,
        "series": [
            {
                "date": str(r.d),
                "count": int(r.count or 0),
                "pnl": round(float(r.pnl or 0), 2),
            }
            for r in rows
        ],
    }


@router.get("/admin/all", summary="어드민 — 전체 사용자 일일 통계")
def admin_daily_all(
    days: int = Query(7, ge=1, le=90),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """어드민 전용 — 모든 사용자의 거래 합산."""
    since = datetime.now(timezone.utc) - timedelta(days=days)

    user_count = db.query(User).count()
    active_user_count = (
        db.query(User)
        .join(Order, Order.user_id == User.id)
        .filter(Order.created_at >= since)
        .distinct()
        .count()
    )

    total_orders = db.query(Order).filter(Order.created_at >= since).count()
    total_instances = db.query(TradingInstance).count()
    running_instances = db.query(TradingInstance).filter(TradingInstance.status == "running").count()

    total_scheduled = (
        db.query(ScheduledStrategy)
        .filter(ScheduledStrategy.created_at >= since)
        .count()
    )
    scheduled_exited = (
        db.query(ScheduledStrategy)
        .filter(
            ScheduledStrategy.status == "exited",
            ScheduledStrategy.exit_filled_at >= since,
        )
        .all()
    )
    scheduled_total_pnl = sum(s.realized_pnl or 0 for s in scheduled_exited)
    scheduled_win = sum(1 for s in scheduled_exited if (s.realized_pnl or 0) > 0)

    return {
        "days": days,
        "since": since.isoformat(),
        "users": {
            "total": user_count,
            "active": active_user_count,
        },
        "instances": {
            "total": total_instances,
            "running": running_instances,
        },
        "stock_orders": total_orders,
        "scheduled_strategy": {
            "total_created": total_scheduled,
            "exited": len(scheduled_exited),
            "total_pnl_krw": round(scheduled_total_pnl, 2),
            "win_rate": round((scheduled_win / len(scheduled_exited) * 100) if scheduled_exited else 0, 1),
        },
    }
