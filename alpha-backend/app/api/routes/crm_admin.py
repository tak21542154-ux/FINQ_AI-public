"""어드민 CRM API — 완성형 고객관계관리 (2026-07-12).

admin_lifecycle.py(funnel/at-risk/user-detail)를 보완하는 CRM 운영 콘솔용 엔드포인트.
  - GET  /api/admin/crm/summary            CRM 핵심 지표(단계·전환·이탈·매출)
  - GET  /api/admin/crm/customers          필터·검색·서버 페이지네이션 고객목록
  - PATCH /api/admin/crm/user/{id}/stage   단계 수동 이동(+터치포인트 자동기록)
  - PATCH /api/admin/crm/user/{id}/notes   고객 메모 갱신
  - GET  /api/admin/crm/automations        자동화 룰 전체 목록
  - PATCH /api/admin/crm/automations/{id}  자동화 룰 활성/비활성 토글
  - POST /api/admin/crm/automations        신규 자동화 룰 생성(action_key 중복 409)

모두 admin JWT(get_current_admin) 필수. 신규 DB 컬럼 없음(기존 crm.py 모델로 충분).

컴플라이언스: '자동매매' 용어 미사용(시스템트레이딩). 수익보장/투자자문 단정 표현 없음.
§178 정직: 데이터 없으면 0/빈배열을 그대로 반환(가짜 수치 금지).
"""

from __future__ import annotations

from datetime import datetime, timezone, timedelta
from typing import Optional, List, Dict

from fastapi import APIRouter, Depends, Query, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy import func, or_

from app.db.database import get_db
from app.api.deps import get_current_admin
from app.models.models import User
from app.models.crm import (
    CustomerLifecycle,
    CustomerTouchpoint,
    AutomationAction,
    LifecycleStage,
)
from app.models.payment import Payment

router = APIRouter(prefix="/api/admin/crm", tags=["어드민-CRM"])

# 유효 단계 값(문자열) — LifecycleStage enum 에서 파생(중복 정의 금지).
VALID_STAGES = [s.value for s in LifecycleStage]
# '유료 전환 완료' 로 간주하는 단계(결제 이후 라이프사이클 전체).
PAID_STAGES = {
    LifecycleStage.PAID.value,
    LifecycleStage.ACTIVE.value,
    LifecycleStage.RENEW.value,
    LifecycleStage.LOYAL.value,
}
DEFAULT_STAGE = LifecycleStage.VISITOR.value


def _risk_level(score: Optional[int]) -> str:
    """churn_risk_score → high(>=60) / med(30-59) / low(<30). None=0 취급."""
    s = int(score or 0)
    if s >= 60:
        return "high"
    if s >= 30:
        return "med"
    return "low"


def _iso(dt) -> Optional[str]:
    return dt.isoformat() if dt else None


# ══════════════════════════════════════════════════════════════════════════════
# 1) SUMMARY
# ══════════════════════════════════════════════════════════════════════════════
class CrmSummary(BaseModel):
    ok: bool = True
    total_customers: int
    by_stage: Dict[str, int]
    trial_count: int
    paid_count: int
    conversion_rate: float  # trial→paid 전환율 %(0-100)
    churned_count: int
    churn_rate: float       # 이탈률 %(0-100)
    at_risk_count: int      # churn_risk_score >= 60
    avg_churn_risk: float
    total_revenue: int      # 누적 total_paid 합 (만원) — 수기입력 기반(레거시, 하위호환)
    # 결제 원장(Payment status='done') 기준 실매출 — 진실원본. Toss 자동결제 포함.
    # total_revenue(만원, 수기) 는 자동결제를 누락하므로 이 필드가 실제 매출이다(§178).
    revenue_krw: int        # 성공결제 합계 (원)
    paying_customers: int   # 성공결제 1건 이상 회원 수
    active_last_7d: int
    generated_at: str


@router.get("/summary", response_model=CrmSummary, summary="CRM 핵심 지표")
def crm_summary(
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """CustomerLifecycle 집계 기반 CRM 대시보드 지표.

    전환율 정의: 유료전환(paid 이후 단계) / (체험중 + 유료전환) × 100.
      → 스냅샷 기준 0-100 범위로 정직하게 계산(모수 0이면 0.0).
    """
    rows = (
        db.query(CustomerLifecycle.current_stage, func.count(CustomerLifecycle.user_id))
        .group_by(CustomerLifecycle.current_stage)
        .all()
    )
    counts = {stage: int(cnt) for stage, cnt in rows}
    # 안정적 계약: 9개 단계 전부 노출(없으면 0).
    by_stage = {s: int(counts.get(s, 0)) for s in VALID_STAGES}

    total_customers = sum(by_stage.values())
    trial_count = by_stage.get(LifecycleStage.TRIAL.value, 0)
    paid_count = sum(by_stage.get(s, 0) for s in PAID_STAGES)
    churned_count = by_stage.get(LifecycleStage.CHURNED.value, 0)

    conversion_base = trial_count + paid_count
    conversion_rate = round(paid_count / conversion_base * 100, 1) if conversion_base else 0.0
    churn_rate = round(churned_count / total_customers * 100, 1) if total_customers else 0.0

    at_risk_count = (
        db.query(func.count(CustomerLifecycle.user_id))
        .filter(CustomerLifecycle.churn_risk_score >= 60)
        .scalar()
    ) or 0

    avg_churn = db.query(func.avg(CustomerLifecycle.churn_risk_score)).scalar()
    avg_churn_risk = round(float(avg_churn), 1) if avg_churn is not None else 0.0

    total_rev = db.query(func.sum(CustomerLifecycle.total_paid)).scalar()
    total_revenue = int(total_rev) if total_rev is not None else 0

    # 결제 원장 기준 실매출(원) — 성공결제(status='done')만. 데이터 없으면 0(§178).
    rev_krw = (
        db.query(func.coalesce(func.sum(Payment.amount), 0))
        .filter(Payment.status == "done")
        .scalar()
    ) or 0
    paying_customers = (
        db.query(func.count(func.distinct(Payment.user_id)))
        .filter(Payment.status == "done")
        .scalar()
    ) or 0

    # naive UTC cutoff — SQLite DateTime(timezone=True) 는 naive 로 저장되므로 tz 혼용 회피.
    cutoff = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=7)
    active_last_7d = (
        db.query(func.count(CustomerLifecycle.user_id))
        .filter(
            CustomerLifecycle.last_login_at.isnot(None),
            CustomerLifecycle.last_login_at >= cutoff,
        )
        .scalar()
    ) or 0

    return CrmSummary(
        total_customers=total_customers,
        by_stage=by_stage,
        trial_count=trial_count,
        paid_count=paid_count,
        conversion_rate=conversion_rate,
        churned_count=churned_count,
        churn_rate=churn_rate,
        at_risk_count=int(at_risk_count),
        avg_churn_risk=avg_churn_risk,
        total_revenue=total_revenue,
        revenue_krw=int(rev_krw),
        paying_customers=int(paying_customers),
        active_last_7d=int(active_last_7d),
        generated_at=datetime.now(timezone.utc).isoformat(),
    )


# ══════════════════════════════════════════════════════════════════════════════
# 2) CUSTOMERS (필터·검색·페이지네이션)
# ══════════════════════════════════════════════════════════════════════════════
class CustomerItem(BaseModel):
    user_id: int
    username: str
    full_name: Optional[str] = None
    email: Optional[str] = None
    stage: str
    churn_risk_score: int
    risk_level: str
    total_paid: int
    total_orders: int
    last_login_at: Optional[str] = None
    plan: Optional[str] = None
    license_expires_at: Optional[str] = None
    created_at: Optional[str] = None


class CustomerListResponse(BaseModel):
    ok: bool = True
    total: int
    page: int
    page_size: int
    items: List[CustomerItem]


@router.get("/customers", response_model=CustomerListResponse, summary="고객 목록(필터·검색·페이지)")
def crm_customers(
    stage: Optional[str] = Query(None, description="단계 필터(visitor..churned)"),
    risk: Optional[str] = Query(None, pattern="^(high|med|low)$", description="high>=60 / med 30-59 / low<30"),
    q: Optional[str] = Query(None, description="username/full_name/email 부분검색"),
    plan: Optional[str] = Query(None, description="License.type (trial/starter/pro/vip 등)"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=200),
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """User LEFT JOIN CustomerLifecycle LEFT JOIN (최신)License.

    lifecycle 없는 유저도 stage=visitor 기본으로 포함. License 는 유저별 최신 1건만
    조인(id 최대 = 최근 발급) → 다중 라이센스로 인한 행 중복 방지(N+1 회피).
    서버 페이지네이션(offset/limit)으로 대량 회원도 안전.
    """
    from app.models.models import License

    # 유저별 최신 라이센스 id (서브쿼리) — 한 유저 한 행 보장.
    latest_lic = (
        db.query(License.user_id.label("uid"), func.max(License.id).label("lic_id"))
        .group_by(License.user_id)
        .subquery()
    )

    risk_score = func.coalesce(CustomerLifecycle.churn_risk_score, 0)

    query = (
        db.query(User, CustomerLifecycle, License)
        .outerjoin(CustomerLifecycle, CustomerLifecycle.user_id == User.id)
        .outerjoin(latest_lic, latest_lic.c.uid == User.id)
        .outerjoin(License, License.id == latest_lic.c.lic_id)
    )

    # 단계 필터 — visitor 는 lifecycle 미존재 유저(NULL)도 포함.
    if stage:
        if stage == DEFAULT_STAGE:
            query = query.filter(
                or_(
                    CustomerLifecycle.current_stage == DEFAULT_STAGE,
                    CustomerLifecycle.user_id.is_(None),
                )
            )
        else:
            query = query.filter(CustomerLifecycle.current_stage == stage)

    # 위험도 필터 — NULL(=0)은 low.
    if risk == "high":
        query = query.filter(risk_score >= 60)
    elif risk == "med":
        query = query.filter(risk_score >= 30, risk_score < 60)
    elif risk == "low":
        query = query.filter(risk_score < 30)

    # 검색어 — username/full_name/email 부분일치.
    if q:
        like = f"%{q}%"
        query = query.filter(
            or_(
                User.username.ilike(like),
                User.full_name.ilike(like),
                User.email.ilike(like),
            )
        )

    # 플랜 필터 — 최신 라이센스 type.
    if plan:
        query = query.filter(License.type == plan)

    total = query.count()

    offset = (page - 1) * page_size
    rows = (
        query.order_by(risk_score.desc(), User.id.asc())
        .offset(offset)
        .limit(page_size)
        .all()
    )

    items: List[CustomerItem] = []
    for user, lc, lic in rows:
        score = int(lc.churn_risk_score or 0) if lc else 0
        items.append(CustomerItem(
            user_id=user.id,
            username=user.username,
            full_name=user.full_name,
            email=user.email,
            stage=(lc.current_stage if lc else DEFAULT_STAGE),
            churn_risk_score=score,
            risk_level=_risk_level(score),
            total_paid=int(lc.total_paid or 0) if lc else 0,
            total_orders=int(lc.total_orders or 0) if lc else 0,
            last_login_at=_iso(lc.last_login_at) if lc else None,
            plan=(lic.type if lic else None),
            license_expires_at=_iso(lic.end_date) if lic else None,
            created_at=_iso(getattr(user, "created_at", None)),
        ))

    return CustomerListResponse(
        total=int(total),
        page=page,
        page_size=page_size,
        items=items,
    )


# ══════════════════════════════════════════════════════════════════════════════
# 3) STAGE 수동 이동
# ══════════════════════════════════════════════════════════════════════════════
class StageUpdate(BaseModel):
    stage: str = Field(..., description="이동할 단계(visitor..churned)")


@router.patch("/user/{user_id}/stage", summary="고객 단계 수동 이동(+터치포인트 기록)")
def update_stage(
    user_id: int,
    payload: StageUpdate,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """단계 유효성 검증 → current_stage/stage_started_at 갱신 → manual 터치포인트 자동 기록.

    lifecycle 없으면 생성. 터치포인트: channel=manual, direction=out,
    content='단계 변경: {old}→{new}', created_by=관리자 username.
    """
    new_stage = (payload.stage or "").strip()
    if new_stage not in VALID_STAGES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"유효하지 않은 단계입니다. 허용: {', '.join(VALID_STAGES)}",
        )

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="사용자를 찾을 수 없습니다.")

    now = datetime.now(timezone.utc)
    lc = db.query(CustomerLifecycle).filter(CustomerLifecycle.user_id == user_id).first()
    if lc:
        old_stage = lc.current_stage or DEFAULT_STAGE
    else:
        old_stage = DEFAULT_STAGE
        lc = CustomerLifecycle(user_id=user_id)
        db.add(lc)

    lc.current_stage = new_stage
    lc.stage_started_at = now

    tp = CustomerTouchpoint(
        user_id=user_id,
        lifecycle_id=user_id,
        channel="manual",
        direction="out",
        content=f"단계 변경: {old_stage}→{new_stage}",
        created_by=admin.username,
    )
    db.add(tp)
    db.commit()
    db.refresh(tp)

    return {
        "ok": True,
        "user_id": user_id,
        "old_stage": old_stage,
        "new_stage": new_stage,
        "touchpoint_id": tp.id,
        "stage_started_at": _iso(lc.stage_started_at),
    }


# ══════════════════════════════════════════════════════════════════════════════
# 4) NOTES 갱신
# ══════════════════════════════════════════════════════════════════════════════
class NotesUpdate(BaseModel):
    notes: str = Field("", description="고객 메모(전체 대체)")


@router.patch("/user/{user_id}/notes", summary="고객 메모 갱신")
def update_notes(
    user_id: int,
    payload: NotesUpdate,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """CustomerLifecycle.notes 갱신(없으면 생성)."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="사용자를 찾을 수 없습니다.")

    lc = db.query(CustomerLifecycle).filter(CustomerLifecycle.user_id == user_id).first()
    if not lc:
        lc = CustomerLifecycle(user_id=user_id)
        db.add(lc)

    lc.notes = payload.notes
    db.commit()

    return {"ok": True, "user_id": user_id, "notes": lc.notes}


# ══════════════════════════════════════════════════════════════════════════════
# 5~7) AUTOMATIONS
# ══════════════════════════════════════════════════════════════════════════════
class AutomationItem(BaseModel):
    id: int
    action_key: str
    trigger_stage: str
    trigger_offset_hours: int
    channel: str
    template: str
    is_active: bool
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class AutomationListResponse(BaseModel):
    ok: bool = True
    total: int
    items: List[AutomationItem]


class AutomationToggle(BaseModel):
    is_active: bool


class AutomationCreate(BaseModel):
    action_key: str
    trigger_stage: str
    trigger_offset_hours: int = 0
    channel: str
    template: str
    is_active: bool = True


def _automation_item(a: AutomationAction) -> AutomationItem:
    return AutomationItem(
        id=a.id,
        action_key=a.action_key,
        trigger_stage=a.trigger_stage,
        trigger_offset_hours=int(a.trigger_offset_hours or 0),
        channel=a.channel,
        template=a.template,
        is_active=bool(a.is_active),
        created_at=_iso(getattr(a, "created_at", None)),
        updated_at=_iso(getattr(a, "updated_at", None)),
    )


@router.get("/automations", response_model=AutomationListResponse, summary="자동화 룰 전체 목록")
def list_automations(
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    rows = db.query(AutomationAction).order_by(AutomationAction.id.asc()).all()
    return AutomationListResponse(total=len(rows), items=[_automation_item(a) for a in rows])


@router.patch("/automations/{automation_id}", response_model=AutomationItem, summary="자동화 룰 활성/비활성 토글")
def toggle_automation(
    automation_id: int,
    payload: AutomationToggle,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    a = db.query(AutomationAction).filter(AutomationAction.id == automation_id).first()
    if not a:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="자동화 룰을 찾을 수 없습니다.")
    a.is_active = 1 if payload.is_active else 0
    db.commit()
    db.refresh(a)
    return _automation_item(a)


@router.post(
    "/automations",
    response_model=AutomationItem,
    status_code=status.HTTP_201_CREATED,
    summary="신규 자동화 룰 생성(action_key 중복 409)",
)
def create_automation(
    payload: AutomationCreate,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """action_key 유니크. trigger_stage 는 유효 단계여야 함."""
    action_key = (payload.action_key or "").strip()
    if not action_key:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="action_key 는 필수입니다.")

    if (payload.trigger_stage or "").strip() not in VALID_STAGES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"유효하지 않은 trigger_stage 입니다. 허용: {', '.join(VALID_STAGES)}",
        )

    exists = db.query(AutomationAction).filter(AutomationAction.action_key == action_key).first()
    if exists:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"이미 존재하는 action_key 입니다: {action_key}",
        )

    a = AutomationAction(
        action_key=action_key,
        trigger_stage=payload.trigger_stage.strip(),
        trigger_offset_hours=int(payload.trigger_offset_hours or 0),
        channel=payload.channel,
        template=payload.template,
        is_active=1 if payload.is_active else 0,
    )
    db.add(a)
    db.commit()
    db.refresh(a)
    return _automation_item(a)


# ══════════════════════════════════════════════════════════════════════════════
# 8) ACTIVATION — 온보딩 활성화 집계(B3)
#
# 가입 → 첫 전략 → 모의 체결 → 실계좌 퍼널 인원 + 첫 전략/체결까지 중앙값(분) + 최근 가입 활성화.
# step 유도 로직은 onboarding.py 의 권위 헬퍼(실 테이블 기반)를 재사용한다(중복 정의 금지).
# §178: 표본 없으면 median=null, funnel=0(가짜 수치 금지). '자동매매' 미사용.
# ══════════════════════════════════════════════════════════════════════════════
@router.get("/activation", summary="온보딩 활성화 집계(퍼널·중앙값·최근가입)")
def crm_activation(
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """활성화 퍼널(가입→전략→모의체결→실계좌) + 첫 전략/첫 체결까지 중앙값(분) + 최근 가입 20명."""
    import statistics
    from app.models.models import (
        Strategy,
        ScheduledStrategy,
        InstanceStrategy,
        TradingInstance,
        OrderExecution,
    )
    from app.models.broker_credential import BrokerCredential
    from app.models.exchange_credential import ExchangeCredential
    from app.api.routes.onboarding import _as_utc

    # ── 가입 시각 맵 + 가입자 수 ────────────────────────────────────────────
    signup_rows = db.query(User.id, User.created_at).all()
    signup_map: Dict[int, Optional[datetime]] = {uid: _as_utc(ca) for uid, ca in signup_rows}
    signed_up = len(signup_rows)

    # ── strategy_created 유저(distinct) — Strategy | ScheduledStrategy | InstanceStrategy ──
    strat_users: set = set()
    for (uid,) in db.query(Strategy.user_id).filter(Strategy.user_id.isnot(None)).distinct():
        strat_users.add(uid)
    for (uid,) in db.query(ScheduledStrategy.user_id).filter(ScheduledStrategy.user_id.isnot(None)).distinct():
        strat_users.add(uid)
    for (uid,) in (
        db.query(TradingInstance.user_id)
        .join(InstanceStrategy, InstanceStrategy.instance_id == TradingInstance.id)
        .filter(TradingInstance.user_id.isnot(None))
        .distinct()
    ):
        strat_users.add(uid)

    # ── mock_executed 유저(distinct) — OrderExecution on mock 인스턴스 ──
    mock_users = {
        uid
        for (uid,) in (
            db.query(OrderExecution.user_id)
            .join(ScheduledStrategy, ScheduledStrategy.id == OrderExecution.strategy_id)
            .join(TradingInstance, TradingInstance.id == ScheduledStrategy.instance_id)
            .filter(TradingInstance.is_mock.is_(True))
            .distinct()
        )
    }

    # ── real_linked 유저(distinct) — 실 증권사키(real) 또는 코인 거래소키(active) ──
    real_users: set = set()
    for (uid,) in (
        db.query(BrokerCredential.user_id)
        .filter(BrokerCredential.is_active.is_(True), BrokerCredential.trading_mode == "real")
        .distinct()
    ):
        real_users.add(uid)
    for (uid,) in (
        db.query(ExchangeCredential.user_id).filter(ExchangeCredential.is_active.is_(True)).distinct()
    ):
        real_users.add(uid)

    # ── 유저별 첫 전략/첫 체결 시각(min created_at) ──
    first_strat: Dict[int, datetime] = {}
    for uid, m in db.query(Strategy.user_id, func.min(Strategy.created_at)).group_by(Strategy.user_id):
        mu = _as_utc(m)
        if uid is not None and mu is not None:
            first_strat[uid] = mu
    for uid, m in (
        db.query(ScheduledStrategy.user_id, func.min(ScheduledStrategy.created_at))
        .group_by(ScheduledStrategy.user_id)
    ):
        mu = _as_utc(m)
        if uid is None or mu is None:
            continue
        if uid not in first_strat or mu < first_strat[uid]:
            first_strat[uid] = mu

    first_exec: Dict[int, datetime] = {}
    for uid, m in (
        db.query(OrderExecution.user_id, func.min(OrderExecution.created_at))
        .group_by(OrderExecution.user_id)
    ):
        mu = _as_utc(m)
        if uid is not None and mu is not None:
            first_exec[uid] = mu

    # ── 중앙값(분) — 가입 시각 대비 경과. 표본 없으면 None ──
    def _median_minutes(first_map: Dict[int, datetime]) -> Optional[float]:
        vals = []
        for uid, ts in first_map.items():
            su = signup_map.get(uid)
            if su is None or ts is None:
                continue
            delta_min = (ts - su).total_seconds() / 60.0
            if delta_min >= 0:  # 음수(데이터 이상)는 제외
                vals.append(delta_min)
        return round(statistics.median(vals), 1) if vals else None

    median_to_strategy = _median_minutes(first_strat)
    median_to_execution = _median_minutes(first_exec)

    # ── 최근 가입 20명 ──
    lifecycle_map = {
        uid: stage
        for uid, stage in db.query(CustomerLifecycle.user_id, CustomerLifecycle.current_stage).all()
    }
    recent_users = db.query(User).order_by(User.id.desc()).limit(20).all()
    recent = [
        {
            "user_id": u.id,
            "name": u.full_name,
            "signed_up_at": _iso(_as_utc(u.created_at)),
            "first_strategy_at": _iso(first_strat.get(u.id)),
            "first_execution_at": _iso(first_exec.get(u.id)),
            "stage": lifecycle_map.get(u.id),
        }
        for u in recent_users
    ]

    return {
        "median_minutes_to_first_strategy": median_to_strategy,
        "median_minutes_to_first_execution": median_to_execution,
        "activation_funnel": {
            "signed_up": signed_up,
            "strategy_created": len(strat_users),
            "mock_executed": len(mock_users),
            "real_linked": len(real_users),
        },
        "recent": recent,
    }
