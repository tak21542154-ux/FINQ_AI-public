"""사용자 행동 이벤트 추적 (v10 — 2026-05-13)

UserActivityEvent 로 가입/로그인/예약매매 등록 등 기록.
어드민 행동 분석 대시보드의 데이터 소스.

사용 패턴:
    from app.services.user_activity import record_activity
    record_activity(db, user_id, "scheduled_register", feature="BTC/USDT", request=req)
"""
from __future__ import annotations

import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import Request
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.models import UserActivityEvent

logger = logging.getLogger(__name__)


def record_activity(
    db: Session,
    user_id: int,
    event_type: str,
    feature: str = "",
    metadata: Optional[dict[str, Any]] = None,
    request: Optional[Request] = None,
) -> Optional[UserActivityEvent]:
    """행동 이벤트 영속 — 실패 시 silent (메인 흐름 영향 X)."""
    try:
        client_ip = None
        ua = None
        if request:
            if request.client:
                client_ip = request.client.host
            ua = (request.headers.get("user-agent") or "")[:255] or None

        evt = UserActivityEvent(
            user_id=user_id,
            event_type=event_type,
            feature=feature[:80] if feature else None,
            metadata_json=json.dumps(metadata, ensure_ascii=False, default=str) if metadata else None,
            client_ip=client_ip,
            user_agent=ua,
        )
        db.add(evt)
        db.commit()
        return evt
    except Exception as exc:  # noqa: BLE001
        logger.debug("activity event 기록 실패 (silent): %s", exc)
        try:
            db.rollback()
        except Exception:
            pass
        return None


def aggregate_by_event(db: Session, days: int = 7) -> list[dict]:
    """최근 N일 이벤트 타입별 카운트."""
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = (
        db.query(UserActivityEvent.event_type, func.count(UserActivityEvent.id))
        .filter(UserActivityEvent.occurred_at >= since)
        .group_by(UserActivityEvent.event_type)
        .all()
    )
    return [{"event_type": r[0], "count": int(r[1])} for r in rows]


def aggregate_by_day(db: Session, days: int = 7) -> list[dict]:
    """최근 N일 일별 활성 사용자 + 이벤트 수."""
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = (
        db.query(
            func.date(UserActivityEvent.occurred_at).label("d"),
            func.count(func.distinct(UserActivityEvent.user_id)).label("dau"),
            func.count(UserActivityEvent.id).label("events"),
        )
        .filter(UserActivityEvent.occurred_at >= since)
        .group_by("d")
        .order_by("d")
        .all()
    )
    return [{"date": str(r[0]), "dau": int(r[1]), "events": int(r[2])} for r in rows]


def top_users(db: Session, days: int = 30, limit: int = 20) -> list[dict]:
    """가장 활발한 사용자 Top N."""
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = (
        db.query(
            UserActivityEvent.user_id,
            func.count(UserActivityEvent.id).label("events"),
        )
        .filter(UserActivityEvent.occurred_at >= since)
        .group_by(UserActivityEvent.user_id)
        .order_by(func.count(UserActivityEvent.id).desc())
        .limit(limit)
        .all()
    )
    return [{"user_id": int(r[0]), "events": int(r[1])} for r in rows]


def churn_risk_score(db: Session, user_id: int) -> dict:
    """간단 이탈 위험 스코어 (0-100, 높을수록 위험).

    - 최근 7일 활동 0 → 50점
    - 최근 30일 활동 0 → +30점
    - 가입 후 30일 경과 + 0회 주문 → +20점
    """
    now = datetime.now(timezone.utc)
    last7 = now - timedelta(days=7)
    last30 = now - timedelta(days=30)

    events_7d = (
        db.query(func.count(UserActivityEvent.id))
        .filter(UserActivityEvent.user_id == user_id, UserActivityEvent.occurred_at >= last7)
        .scalar()
        or 0
    )
    events_30d = (
        db.query(func.count(UserActivityEvent.id))
        .filter(UserActivityEvent.user_id == user_id, UserActivityEvent.occurred_at >= last30)
        .scalar()
        or 0
    )
    orders_30d = (
        db.query(func.count(UserActivityEvent.id))
        .filter(
            UserActivityEvent.user_id == user_id,
            UserActivityEvent.event_type.in_(["order", "scheduled_register"]),
            UserActivityEvent.occurred_at >= last30,
        )
        .scalar()
        or 0
    )

    score = 0
    if events_7d == 0:
        score += 50
    if events_30d == 0:
        score += 30
    if orders_30d == 0:
        score += 20
    return {
        "user_id": user_id,
        "score": min(score, 100),
        "events_7d": int(events_7d),
        "events_30d": int(events_30d),
        "orders_30d": int(orders_30d),
    }
