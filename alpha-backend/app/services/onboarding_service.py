"""온보딩 진행률 + 활성화 funnel (v11 — 2026-05-19)

신규 사용자가 가입 → 첫 매매까지 도달하는 단계를 정의 + 측정한다.
저장은 별도 테이블 없이 `UserActivityEvent` 만 사용 (단계는 event_type 으로 표현).

단계 (canonical):
    1. signup           — 가입 완료 (자동)
    2. broker_added     — 첫 트레이딩 인스턴스 생성
    3. paper_run        — 첫 모의투자(또는 페이퍼) 실행
    4. ai_used          — AI 기능(코파일럿/연구실/시그널) 1회 이상 사용
    5. real_run         — 첫 실주문(ScheduledStrategy 또는 즉시매매) 발생

사용 패턴:
    from app.services.onboarding_service import record_step, ONBOARDING_STEPS
    record_step(db, user_id=42, step="broker_added", metadata={"asset_class": "stock"})
"""
from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.models import UserActivityEvent, User
from app.services.user_activity import record_activity

logger = logging.getLogger(__name__)


ONBOARDING_STEPS: tuple[str, ...] = (
    "signup",
    "broker_added",
    "paper_run",
    "ai_used",
    "real_run",
)

STEP_LABELS_KO: dict[str, str] = {
    "signup": "가입 완료",
    "broker_added": "증권사·거래소 연결",
    "paper_run": "모의투자 체험",
    "ai_used": "AI 기능 사용",
    "real_run": "첫 실거래 신호",
}


def record_step(
    db: Session,
    user_id: int,
    step: str,
    feature: str = "",
    metadata: Optional[dict[str, Any]] = None,
) -> bool:
    """온보딩 단계 기록 — idempotent (이미 있으면 skip).

    Returns:
        True: 새로 기록됨 / False: 이미 완료한 단계
    """
    if step not in ONBOARDING_STEPS:
        logger.warning("[onboarding] 알 수 없는 step: %s", step)
        return False

    event_type = f"onboarding_{step}"
    existing = (
        db.query(UserActivityEvent.id)
        .filter(
            UserActivityEvent.user_id == user_id,
            UserActivityEvent.event_type == event_type,
        )
        .first()
    )
    if existing:
        return False

    record_activity(
        db,
        user_id=user_id,
        event_type=event_type,
        feature=feature or step,
        metadata=metadata,
    )
    return True


def get_user_progress(db: Session, user_id: int) -> dict[str, Any]:
    """본인 온보딩 진행 상태 반환.

    Returns:
        {
            "user_id": 42,
            "completed": ["signup", "broker_added"],
            "next_step": "paper_run",
            "percent": 40,
            "steps": [
                {"key": "signup", "label": "가입 완료", "done": True, "at": "..."},
                ...
            ]
        }
    """
    event_types = [f"onboarding_{s}" for s in ONBOARDING_STEPS]
    rows = (
        db.query(UserActivityEvent.event_type, UserActivityEvent.occurred_at)
        .filter(
            UserActivityEvent.user_id == user_id,
            UserActivityEvent.event_type.in_(event_types),
        )
        .all()
    )
    done_map = {r[0]: r[1] for r in rows}

    steps = []
    completed = []
    next_step: Optional[str] = None
    for s in ONBOARDING_STEPS:
        key = f"onboarding_{s}"
        at = done_map.get(key)
        done = at is not None
        steps.append(
            {
                "key": s,
                "label": STEP_LABELS_KO.get(s, s),
                "done": done,
                "at": at.isoformat() if at else None,
            }
        )
        if done:
            completed.append(s)
        elif next_step is None:
            next_step = s

    total = len(ONBOARDING_STEPS)
    percent = int(round(len(completed) / total * 100)) if total else 0
    return {
        "user_id": user_id,
        "completed": completed,
        "next_step": next_step,
        "percent": percent,
        "total_steps": total,
        "steps": steps,
    }


def activation_funnel(db: Session, days: int = 30) -> dict[str, Any]:
    """전체 사용자 대상 활성화 funnel — 단계별 사용자 수 + 전환율.

    Args:
        days: 가입 후 N일 이내 사용자만 집계 (0이면 전체).

    Returns:
        {
            "days": 30,
            "total_signups": 120,
            "stages": [
                {"key": "signup", "label": "가입", "users": 120, "conv_from_prev": 100.0},
                {"key": "broker_added", "label": "증권사 연결", "users": 70, "conv_from_prev": 58.3},
                ...
            ]
        }
    """
    now = datetime.now(timezone.utc)
    user_q = db.query(User.id)
    if days and days > 0:
        since = now - timedelta(days=days)
        user_q = user_q.filter(User.created_at >= since)
    user_ids = [u.id for u in user_q.all()]
    total_signups = len(user_ids)

    stages = []
    prev_users = total_signups or 0
    for s in ONBOARDING_STEPS:
        if s == "signup":
            users = total_signups
        else:
            event_type = f"onboarding_{s}"
            q = db.query(func.count(func.distinct(UserActivityEvent.user_id))).filter(
                UserActivityEvent.event_type == event_type,
            )
            if user_ids:
                q = q.filter(UserActivityEvent.user_id.in_(user_ids))
            users = int(q.scalar() or 0)

        conv = (users / prev_users * 100.0) if prev_users else 0.0
        stages.append(
            {
                "key": s,
                "label": STEP_LABELS_KO.get(s, s),
                "users": users,
                "conv_from_prev": round(conv, 1),
            }
        )
        prev_users = users

    return {
        "days": days,
        "total_signups": total_signups,
        "stages": stages,
    }


def time_to_first_real_trade(db: Session, days: int = 30) -> dict[str, Any]:
    """가입 → 첫 실거래까지의 평균 시간 (시간 단위).

    real_run 도달한 사용자만 대상.
    """
    now = datetime.now(timezone.utc)
    since = now - timedelta(days=days) if days else None

    # signup + real_run 양쪽 이벤트가 있는 사용자
    sub_signup = (
        db.query(
            UserActivityEvent.user_id.label("uid"),
            func.min(UserActivityEvent.occurred_at).label("signup_at"),
        )
        .filter(UserActivityEvent.event_type == "onboarding_signup")
        .group_by(UserActivityEvent.user_id)
        .subquery()
    )
    sub_real = (
        db.query(
            UserActivityEvent.user_id.label("uid"),
            func.min(UserActivityEvent.occurred_at).label("real_at"),
        )
        .filter(UserActivityEvent.event_type == "onboarding_real_run")
        .group_by(UserActivityEvent.user_id)
        .subquery()
    )

    rows = (
        db.query(sub_signup.c.uid, sub_signup.c.signup_at, sub_real.c.real_at)
        .join(sub_real, sub_signup.c.uid == sub_real.c.uid)
        .all()
    )

    def _aware(dt):
        if dt is None:
            return None
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)

    if since:
        rows = [r for r in rows if r[1] and _aware(r[1]) >= since]

    if not rows:
        return {"days": days, "users_reached": 0, "avg_hours": None, "median_hours": None}

    durations_hours: list[float] = []
    for _, signup_at, real_at in rows:
        s = _aware(signup_at)
        r = _aware(real_at)
        if s and r and r > s:
            delta = r - s
            durations_hours.append(delta.total_seconds() / 3600.0)

    if not durations_hours:
        return {"days": days, "users_reached": 0, "avg_hours": None, "median_hours": None}

    avg = sum(durations_hours) / len(durations_hours)
    sorted_d = sorted(durations_hours)
    mid = len(sorted_d) // 2
    median = sorted_d[mid] if len(sorted_d) % 2 == 1 else (sorted_d[mid - 1] + sorted_d[mid]) / 2

    return {
        "days": days,
        "users_reached": len(durations_hours),
        "avg_hours": round(avg, 1),
        "median_hours": round(median, 1),
    }
