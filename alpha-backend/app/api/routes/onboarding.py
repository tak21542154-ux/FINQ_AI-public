"""온보딩 진행률 + 활성화 funnel API (v11 — 2026-05-19)

신규 사용자가 가입 → 첫 매매까지 도달하는 진행률 표시 + 어드민 funnel 측정.

엔드포인트:
    GET  /api/onboarding/progress           — 본인 진행률 (인증)
    POST /api/onboarding/mark               — 본인이 특정 step 수동 완료 (e.g. ai_used)
    GET  /api/admin/onboarding/funnel       — 전체 활성화 funnel (어드민)
    GET  /api/admin/onboarding/time-to-trade — 가입 → 첫 실거래 평균 시간 (어드민)
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional, Tuple

from fastapi import APIRouter, Depends, Query, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_current_admin
from app.db.database import get_db
from app.models.models import (
    User,
    Strategy,
    ScheduledStrategy,
    InstanceStrategy,
    TradingInstance,
    OrderExecution,
    CommunityPost,
    CommunityComment,
    License,
)
from app.models.broker_credential import BrokerCredential
from app.models.exchange_credential import ExchangeCredential
from app.services.onboarding_service import (
    ONBOARDING_STEPS,
    get_user_progress,
    record_step,
    activation_funnel,
    time_to_first_real_trade,
)

router = APIRouter(prefix="/api/onboarding", tags=["온보딩"])
admin_router = APIRouter(prefix="/api/admin/onboarding", tags=["온보딩(어드민)"])

# ══════════════════════════════════════════════════════════════════════════════
# B3 — 온보딩 활성화 상태(status) 유도 헬퍼 + 승격 넛지
#
# 각 step 신호는 "가장 권위 있는 실제 테이블"에서만 유도한다(§178 정직).
#   strategy_created    ← Strategy | ScheduledStrategy | InstanceStrategy(→TradingInstance)
#   mock_executed       ← OrderExecution(주문·체결 진실원장) → ScheduledStrategy → TradingInstance.is_mock=True
#   telegram_linked     ← users.telegram_chat_id 존재
#   community_engaged   ← community_posts | community_comments (본인 user_id)
#   real_account_linked ← broker_credentials(trading_mode='real', active) | exchange_credentials(active)
#
# 시각(first_*_at)은 created_at 이 있는 테이블에서만 유도한다.
#   InstanceStrategy 는 created_at 컬럼이 없어 '시각' 유도 불가 → first_strategy_at 후보에서 제외.
# 컴플라이언스: '자동매매' 미사용(시스템 트레이딩). 수익보장/투자자문/일임 뉘앙스 금지.
# ══════════════════════════════════════════════════════════════════════════════

# 승격 넛지 임계값 — 표본 최소치와 승률 하한(사실 통계 기반, 권유·보장 표현 아님).
PROMO_MIN_SAMPLE = 5       # 모의 실현(청산) 거래 최소 표본 수
PROMO_MIN_WINRATE = 55.0   # 승률 하한(%)


def _parse_dt(s: str) -> Optional[datetime]:
    """SQLite 문자열 datetime 방어 파서(aggregate 결과가 str 로 오는 경우 대비)."""
    try:
        return datetime.fromisoformat(s)
    except (ValueError, TypeError):
        try:
            return datetime.strptime(str(s)[:19], "%Y-%m-%d %H:%M:%S")
        except (ValueError, TypeError):
            return None


def _as_utc(dt) -> Optional[datetime]:
    """naive(=UTC 저장) / aware / SQLite str → aware UTC. None 은 그대로 None.

    SQLite 의 DateTime(timezone=True) 는 naive 로 저장되고, func.min() 같은
    aggregate 는 타입 소실로 str 을 돌려줄 수 있어 양쪽을 모두 흡수한다.
    """
    if dt is None:
        return None
    if isinstance(dt, str):
        dt = _parse_dt(dt)
        if dt is None:
            return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def has_strategy(db: Session, user_id: int) -> bool:
    """전략 1개 이상 보유 — Strategy / ScheduledStrategy / InstanceStrategy 중 하나라도."""
    if db.query(Strategy.id).filter(Strategy.user_id == user_id).first():
        return True
    if db.query(ScheduledStrategy.id).filter(ScheduledStrategy.user_id == user_id).first():
        return True
    # InstanceStrategy 에는 user_id 가 없어 인스턴스(TradingInstance.user_id) 경유로 판단.
    linked = (
        db.query(InstanceStrategy.id)
        .join(TradingInstance, TradingInstance.id == InstanceStrategy.instance_id)
        .filter(TradingInstance.user_id == user_id)
        .first()
    )
    return linked is not None


def first_strategy_at(db: Session, user_id: int) -> Optional[datetime]:
    """첫 전략 생성 시각 — Strategy/ScheduledStrategy.created_at 중 최소값.

    InstanceStrategy 는 created_at 컬럼이 없어 시각을 알 수 없으므로 후보에서 제외한다.
    두 테이블 모두 없으면 None(조작 금지).
    """
    candidates = []
    s_min = db.query(func.min(Strategy.created_at)).filter(Strategy.user_id == user_id).scalar()
    ss_min = (
        db.query(func.min(ScheduledStrategy.created_at))
        .filter(ScheduledStrategy.user_id == user_id)
        .scalar()
    )
    for m in (s_min, ss_min):
        u = _as_utc(m)
        if u is not None:
            candidates.append(u)
    return min(candidates) if candidates else None


def mock_executed(db: Session, user_id: int) -> bool:
    """모의(mock) 인스턴스에서 발생한 주문/체결 1건 이상.

    OrderExecution(주문 단위 진실원장) → ScheduledStrategy → TradingInstance.is_mock=True.
    실주문·모의주문 구분은 TradingInstance.is_mock 실제 컬럼으로만 판단한다.
    """
    row = (
        db.query(OrderExecution.id)
        .join(ScheduledStrategy, ScheduledStrategy.id == OrderExecution.strategy_id)
        .join(TradingInstance, TradingInstance.id == ScheduledStrategy.instance_id)
        .filter(OrderExecution.user_id == user_id, TradingInstance.is_mock.is_(True))
        .first()
    )
    return row is not None


def first_execution_at(db: Session, user_id: int) -> Optional[datetime]:
    """첫 실행(주문) 시각 — OrderExecution.created_at 최소값(모의·실 무관). 없으면 None."""
    m = db.query(func.min(OrderExecution.created_at)).filter(OrderExecution.user_id == user_id).scalar()
    return _as_utc(m)


def real_account_linked(db: Session, user_id: int) -> bool:
    """실계좌 연동 여부.

    - 증권사: BrokerCredential.trading_mode == 'real' 이고 활성(모의='paper' 는 제외).
    - 코인 거래소: ExchangeCredential 활성(업비트/빗썸 등은 모의 개념이 없는 실거래소).
    """
    if (
        db.query(BrokerCredential.id)
        .filter(
            BrokerCredential.user_id == user_id,
            BrokerCredential.is_active.is_(True),
            BrokerCredential.trading_mode == "real",
        )
        .first()
    ):
        return True
    if (
        db.query(ExchangeCredential.id)
        .filter(
            ExchangeCredential.user_id == user_id,
            ExchangeCredential.is_active.is_(True),
        )
        .first()
    ):
        return True
    return False


def telegram_linked(user: User) -> bool:
    """텔레그램 알림 연동 여부 — users.telegram_chat_id 존재로 판단."""
    return bool(getattr(user, "telegram_chat_id", None))


def community_engaged(db: Session, user_id: int) -> bool:
    """커뮤니티 참여 — 본인이 작성한 글 또는 댓글 1건 이상(AI 글 제외)."""
    if (
        db.query(CommunityPost.id)
        .filter(CommunityPost.user_id == user_id, CommunityPost.is_ai.isnot(True))
        .first()
    ):
        return True
    if (
        db.query(CommunityComment.id)
        .filter(CommunityComment.user_id == user_id, CommunityComment.is_ai.isnot(True))
        .first()
    ):
        return True
    return False


def mock_win_stats(db: Session, user_id: int) -> Tuple[int, Optional[float]]:
    """모의 인스턴스의 실현(청산) 거래 표본 수 n 과 승률(0~100).

    실현 거래 = ScheduledStrategy(status='exited') on TradingInstance.is_mock=True.
    승리 = realized_pnl > 0. 표본 없으면 (0, None) — 조작 금지.
    """
    rows = (
        db.query(ScheduledStrategy.realized_pnl)
        .join(TradingInstance, TradingInstance.id == ScheduledStrategy.instance_id)
        .filter(
            ScheduledStrategy.user_id == user_id,
            ScheduledStrategy.status == "exited",
            TradingInstance.is_mock.is_(True),
        )
        .all()
    )
    n = len(rows)
    if n == 0:
        return 0, None
    wins = sum(1 for (pnl,) in rows if (pnl or 0) > 0)
    return n, round(wins / n * 100.0, 1)


def _trial_days_left(db: Session, user_id: int,
                     now: Optional[datetime] = None) -> Optional[int]:
    """무료체험 남은 일수 — type='trial' 최신 라이센스의 end_date 기준.

    end_date 없거나 trial 라이센스 없으면 None(시각 조작 금지). 만료면 0.

    ★2026-08-26: 올림(ceil) 을 쓰다가 `license_service.days_left_kst`(KST 달력) 로
    바꿨다★ 올림은 만료 시각이 늦은 라이선스에서 하루 더 세어 보였다 —
    만료 KST 09-25 23:00 · 지금 KST 09-24 09:00 이면 여기는 "2일 남음",
    같은 시각 텔레그램은 "🔴 내일 만료" 였다.
    """
    lic = (
        db.query(License)
        .filter(License.user_id == user_id, License.type == "trial")
        .order_by(License.id.desc())
        .first()
    )
    if not lic or lic.end_date is None:
        return None
    from app.services.license_service import days_left_kst
    left = days_left_kst(_as_utc(lic.end_date), now)
    if left is None:
        return None
    return max(0, left)


def build_onboarding_status(db: Session, user: User) -> dict:
    """GET /api/onboarding/status 응답 구성(계약 shape 고정)."""
    uid = user.id
    steps = {
        "strategy_created": has_strategy(db, uid),
        "mock_executed": mock_executed(db, uid),
        "telegram_linked": telegram_linked(user),
        "community_engaged": community_engaged(db, uid),
        "real_account_linked": real_account_linked(db, uid),
    }
    completed_count = sum(1 for v in steps.values() if v)

    fsa = first_strategy_at(db, uid)
    fea = first_execution_at(db, uid)

    # 승격 넛지(B2): 실계좌 미연동 + 모의 표본 충분 + 승률 양호일 때만 eligible.
    n, win_rate = mock_win_stats(db, uid)
    sample_ok = n >= PROMO_MIN_SAMPLE
    promo_win_rate = win_rate if sample_ok else None  # 표본 부족이면 win_rate=null
    eligible = (
        (not steps["real_account_linked"])
        and sample_ok
        and promo_win_rate is not None
        and promo_win_rate >= PROMO_MIN_WINRATE
    )
    # reason 은 사실 통계만(수익보장/추천/권유 문구 금지).
    reason = f"최근 모의 거래 승률 {promo_win_rate:g}% (n={n})" if eligible else None

    return {
        "steps": steps,
        "completed_count": completed_count,
        "total": 5,
        "trial_days_left": _trial_days_left(db, uid),
        "first_strategy_at": fsa.isoformat() if fsa else None,
        "first_execution_at": fea.isoformat() if fea else None,
        "promotion": {
            "eligible": eligible,
            "reason": reason,
            "win_rate": promo_win_rate,
        },
    }


@router.get("/progress", summary="본인 온보딩 진행률")
def my_progress(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """본인 5단계 온보딩 진행 상태 (signup ~ real_run)."""
    return get_user_progress(db, current_user.id)


@router.get("/status", summary="본인 온보딩 활성화 상태(B3)")
def my_status(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """본인 온보딩 5개 step 활성화 상태 + 무료체험 잔여일 + 승격 넛지.

    각 step 은 실제 테이블에서만 유도(가짜 true 금지). 데스크톱 에이전트가 동일 계약을 소비.
    """
    return build_onboarding_status(db, current_user)


class MarkStepRequest(BaseModel):
    step: str = Field(..., description="onboarding step key")
    feature: str = Field(default="", description="step 관련 컨텍스트 (자유 텍스트)")


@router.post("/mark", summary="본인 온보딩 단계 표시")
def mark_step(
    body: MarkStepRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """ai_used 등 클라이언트가 수동 트리거하는 step 기록.

    signup/broker_added/real_run 같은 단계는 서버 측 hook 에서 자동 기록되므로
    이 엔드포인트는 주로 `ai_used` `paper_run` 같은 사용자 행동 기반 단계용.
    """
    if body.step not in ONBOARDING_STEPS:
        raise HTTPException(status_code=400, detail=f"unknown step: {body.step}")
    created = record_step(db, current_user.id, body.step, feature=body.feature)
    progress = get_user_progress(db, current_user.id)
    return {"ok": True, "newly_recorded": created, "progress": progress}


@admin_router.get("/funnel", summary="활성화 funnel KPI")
def funnel(
    days: int = Query(30, ge=0, le=365, description="가입 후 N일 이내 (0=전체)"),
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """5단계 funnel — 단계별 사용자 수 + 직전 단계 대비 전환율."""
    return activation_funnel(db, days=days)


@admin_router.get("/time-to-trade", summary="가입 → 첫 실거래 평균 시간")
def time_to_trade(
    days: int = Query(30, ge=0, le=365),
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """real_run 도달한 사용자의 평균/중앙값 시간 (시간 단위)."""
    return time_to_first_real_trade(db, days=days)
