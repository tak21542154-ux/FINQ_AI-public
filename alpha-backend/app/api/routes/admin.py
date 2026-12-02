from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import func
from typing import List
from app.db.database import get_db
from app.api.deps import get_current_admin
from app.models.models import User, Order, Strategy, TrialRegistration, License, SupportPost
from app.models.payment import Payment, SettlebankPayment
from app.schemas.schemas import UserOut, AdminStats
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timedelta, timezone


class TrialRegistrationOut(BaseModel):
    id: int
    user_id: int
    full_name: str
    email: str
    phone: str
    broker: str
    investment_amount: Optional[str] = None
    # 랜딩에서 만들어 본 규칙·확인 맥락(JSON 문자열, 없으면 None).
    # 상담원이 "이 분이 무엇을 보고 왔는지" 를 알고 전화하기 위한 값이다.
    rule_context: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True

router = APIRouter(prefix="/api/admin", tags=["어드민"])


@router.get("/trials/list", response_model=List[TrialRegistrationOut], summary="무료체험 신청 목록")
def list_trial_registrations(
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """체험 신청자의 브로커 / 전화번호 / 투자금액 상세 목록"""
    return db.query(TrialRegistration).order_by(TrialRegistration.created_at.desc()).all()


# ══════════════════════════════════════════════════════════════════════════════
# "무엇을 보고 신청했나" — 신청서에 딸려 온 규칙 맥락 집계
#
#   랜딩에서 만든 규칙을 신청마다 저장하게 만들어 놓고도, 모아 볼 방법이 없었다.
#   상담원은 한 건씩 볼 수 있지만 "요즘 어떤 조건을 보고 오는가" 는 아무도 답할 수 없다.
#   그 답이 있어야 랜딩의 기본값·프리셋·상담 스크립트를 근거로 정할 수 있다.
#
#   ★없으면 없다고 한다★ 규칙을 담아 온 신청이 하나도 없으면 빈 그래프를 그리지 않고
#   사유를 돌려준다(§178). 숫자 자체는 랜딩이 보내 준 사실만 쓴다 — 추정하지 않는다.
# ══════════════════════════════════════════════════════════════════════════════

class RuleSummaryOut(BaseModel):
    days: int
    total_trials: int          # 기간 내 신청 전체
    with_rule: int             # 그중 규칙을 담아 온 신청
    with_check: int            # 그중 실제 시세로 확인까지 한 신청
    scan_count: int            # 여러 종목까지 훑어본 신청
    avg_scan_markets: Optional[float] = None   # 훑어본 종목 수 평균(있을 때만)
    by_entry: List[dict] = []
    by_asset: List[dict] = []
    by_bar: List[dict] = []
    by_strict: List[dict] = []
    by_from: List[dict] = []
    by_days: List[dict] = []
    top_markets: List[dict] = []
    reason: str = ""


@router.get("/trials/rule-summary", response_model=RuleSummaryOut,
            summary="무료체험 신청이 어떤 규칙을 보고 왔나")
def trial_rule_summary(
    days: int = Query(90, ge=1, le=365, description="최근 N일"),
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    import json as _json
    from collections import Counter
    from datetime import timedelta, timezone

    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = (db.query(TrialRegistration)
            .filter(TrialRegistration.created_at >= since)
            .all())
    total = len(rows)

    ctxs = []
    for r in rows:
        raw = getattr(r, "rule_context", None)
        if not raw:
            continue
        try:
            o = _json.loads(raw)
        except Exception:
            continue          # 깨진 값은 없는 것으로 — 억지로 세지 않는다
        if isinstance(o, dict) and o:
            ctxs.append(o)

    if not ctxs:
        return RuleSummaryOut(
            days=days, total_trials=total, with_rule=0, with_check=0, scan_count=0,
            reason=("기간 내 신청이 없습니다." if total == 0
                    else "규칙을 담아 온 신청이 아직 없습니다 — 랜딩에서 규칙을 만들지 않고 "
                         "바로 신청하면 담기지 않습니다."),
        )

    def tally(key):
        c = Counter(str(o[key]) for o in ctxs if o.get(key) is not None)
        return [{"value": v, "count": n} for v, n in c.most_common()]

    with_check = sum(1 for o in ctxs if o.get("market"))
    scans = [int(o["scan"]) for o in ctxs if isinstance(o.get("scan"), int)]

    mk = Counter(str(o["market"]) for o in ctxs if o.get("market"))
    # 이름은 랜딩이 함께 보내 준 것을 우선 쓰고, 없으면 코드만 — 지어내지 않는다.
    names = {}
    for o in ctxs:
        if o.get("market") and o.get("market_name"):
            names.setdefault(str(o["market"]), str(o["market_name"]))

    return RuleSummaryOut(
        days=days,
        total_trials=total,
        with_rule=len(ctxs),
        with_check=with_check,
        scan_count=len(scans),
        avg_scan_markets=(round(sum(scans) / len(scans), 1) if scans else None),
        by_entry=tally("entry"),
        by_asset=tally("asset"),
        by_bar=tally("bar"),
        by_strict=tally("strict"),
        by_from=tally("from"),
        by_days=tally("days"),
        top_markets=[{"value": v, "count": n, "name": names.get(v)}
                     for v, n in mk.most_common(15)],
        reason="",
    )


@router.get("/users", response_model=List[UserOut], summary="전체 사용자 목록")
def list_users(
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    return db.query(User).order_by(User.created_at.desc()).all()


@router.get("/stats", response_model=AdminStats, summary="시스템 통계")
def get_stats(
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    total_users = db.query(User).count()
    active_users = db.query(User).filter(User.is_active == True).count()
    total_orders = db.query(Order).count()
    total_strategies = db.query(Strategy).filter(Strategy.strategy_type != "GLOBAL_SETTINGS").count()

    executed_orders = db.query(Order).filter(Order.status.in_(["EXECUTED", "PARTIAL"])).all()
    total_volume = sum(
        (o.executed_price or 0) * (o.executed_quantity or 0) for o in executed_orders
    )

    return AdminStats(
        total_users=total_users,
        active_users=active_users,
        total_orders=total_orders,
        total_strategies=total_strategies,
        total_trade_volume=total_volume,
    )


# ══════════════════════════════════════════════════════════════════════════════
# 플랫폼 전역 킬스위치 (2026-10-18 · 토니 승인 "진행해")
#
#   `emergency_stop_all` 은 사용자 한 명만 세운다. 사고가 났을 때 전체 고객을
#   한 번에 세울 스위치가 여태 없었다 — 아래 두 라우트가 그 토글이다.
#   판정은 `app/services/platform_halt.py` 한 벌만 본다(세 주문 진입점이
#   전부 이것을 부른다) — 여기서 새 판정을 짓지 않는다.
# ══════════════════════════════════════════════════════════════════════════════

class PlatformHaltRequest(BaseModel):
    halted: bool
    # 비우면(또는 None) "전체 자산군" 정지. 값을 주면 그 자산군만 막는다.
    asset_classes: Optional[List[str]] = None
    reason: Optional[str] = None
    # 정지 3종 — all(매매정지) | buy(매수정지: 손절은 진행) | sell(매도정지). 기본 all.
    mode: str = "all"


class PlatformStatusOut(BaseModel):
    trading_halted: bool
    halt_mode: str = "all"
    halted_asset_classes: List[str] = []
    halted_reason: Optional[str] = None
    halted_at: Optional[datetime] = None
    halted_by: Optional[str] = None


@router.get("/platform/status", response_model=PlatformStatusOut, summary="플랫폼 킬스위치 상태")
def get_platform_status(
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    from app.services.platform_halt import get_platform_settings

    row = get_platform_settings(db)
    return PlatformStatusOut(
        trading_halted=bool(row.trading_halted),
        halt_mode=row.halt_mode or "all",
        halted_asset_classes=list(row.halted_asset_classes or []),
        halted_reason=row.halted_reason,
        halted_at=row.halted_at,
        halted_by=row.halted_by,
    )


@router.post("/platform/halt", response_model=PlatformStatusOut, summary="플랫폼 킬스위치 on/off")
def set_platform_halt_route(
    req: PlatformHaltRequest,
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    from fastapi import HTTPException
    from app.services.platform_halt import HALT_MODES, set_platform_halt

    if (req.mode or "all").strip().lower() not in HALT_MODES:
        raise HTTPException(422, "mode 는 all(매매정지) | buy(매수정지) | sell(매도정지) 중 하나여야 합니다.")
    row = set_platform_halt(
        db,
        halted=req.halted,
        asset_classes=req.asset_classes,
        reason=req.reason,
        admin_label=current_admin.email or str(current_admin.id),
        mode=req.mode,
    )
    return PlatformStatusOut(
        trading_halted=bool(row.trading_halted),
        halt_mode=row.halt_mode or "all",
        halted_asset_classes=list(row.halted_asset_classes or []),
        halted_reason=row.halted_reason,
        halted_at=row.halted_at,
        halted_by=row.halted_by,
    )


# ══════════════════════════════════════════════════════════════════════════════
# alpha-admin-mobile 전용 — 누락 라우트 5개 (2026-10-18)
#
#   앱(`alpha-admin-mobile/src/api.ts`)이 호출하지만 백엔드에 없던 자리다.
#   이미 동작하는 `alpha-admin-web`이 쓰는 실제 테이블(License/Payment/
#   SettlebankPayment/TrialRegistration)을 그대로 조회한다 — §178: 결제 테이블이
#   비어 있으면 매출은 0으로 나온다(실제로 결제가 없다는 뜻이다. 지어내지 않는다).
# ══════════════════════════════════════════════════════════════════════════════

class MobileTrialOut(BaseModel):
    """모바일 Trial 타입. TrialRegistration 에는 status/memo 칸이 없어서,
    status 는 그 신청자의 최신 License.status 를 그대로 쓰고, memo 는 저장된
    값이 없으므로 빈 문자열을 돌려준다(지어내지 않는다)."""
    id: int
    name: str
    phone: str
    status: str
    createdAt: datetime
    memo: str = ""


def _trial_to_mobile(t: TrialRegistration, db: Session) -> MobileTrialOut:
    lic = (
        db.query(License)
        .filter(License.user_id == t.user_id)
        .order_by(License.created_at.desc())
        .first()
    )
    return MobileTrialOut(
        id=t.id,
        name=t.full_name,
        phone=t.phone,
        status=lic.status if lic else "unknown",
        createdAt=t.created_at,
        memo="",
    )


def _month_window(base: datetime, months_ago: int) -> tuple[datetime, datetime]:
    """base 가 속한 달로부터 months_ago 개월 전 1일 ~ 다음달 1일(UTC, tz-aware)."""
    y, m = base.year, base.month - months_ago
    while m <= 0:
        m += 12
        y -= 1
    start = datetime(y, m, 1, tzinfo=timezone.utc)
    ny, nm = (y, m + 1) if m < 12 else (y + 1, 1)
    end = datetime(ny, nm, 1, tzinfo=timezone.utc)
    return start, end


def _revenue_in_window(db: Session, start: datetime, end: datetime) -> float:
    """실결제(카드 정기결제 done + 계좌이체 license_extended) 합계."""
    card = (
        db.query(func.coalesce(func.sum(Payment.amount), 0))
        .filter(Payment.status == "done", Payment.paid_at >= start, Payment.paid_at < end)
        .scalar() or 0
    )
    bank = (
        db.query(func.coalesce(func.sum(SettlebankPayment.amount), 0))
        .filter(SettlebankPayment.status == "license_extended",
                SettlebankPayment.created_at >= start, SettlebankPayment.created_at < end)
        .scalar() or 0
    )
    return float(card) + float(bank)


# ── 1) GET /api/admin/dashboard ────────────────────────────────────────────

class SignupTrendPoint(BaseModel):
    date: str
    count: int


class DashboardOut(BaseModel):
    todaySignups: int
    trialRequests: int
    monthlyMrr: float
    activeCustomers: int
    signupTrend: List[SignupTrendPoint]
    recentTrials: List[MobileTrialOut]


@router.get("/dashboard", response_model=DashboardOut, summary="[앱] 관리자 대시보드 요약")
def get_admin_dashboard_mobile(
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)

    today_signups = db.query(User).filter(
        User.is_admin == False, User.created_at >= today_start
    ).count()
    trial_requests = db.query(TrialRegistration).filter(
        TrialRegistration.created_at >= today_start
    ).count()
    # 유료 등급(체험 제외) 라이센스가 active 상태인 회원 — 실제로 돈을 내고 쓰는 고객 수.
    active_customers = db.query(License).filter(
        License.status == "active", License.type != "trial"
    ).count()

    month_start, month_end = _month_window(now, 0)
    monthly_mrr = _revenue_in_window(db, month_start, month_end)

    signup_trend = []
    for i in range(6, -1, -1):
        day = today_start - timedelta(days=i)
        next_day = day + timedelta(days=1)
        cnt = db.query(User).filter(
            User.is_admin == False, User.created_at >= day, User.created_at < next_day
        ).count()
        signup_trend.append(SignupTrendPoint(date=day.strftime("%Y-%m-%d"), count=cnt))

    recent_rows = (
        db.query(TrialRegistration)
        .order_by(TrialRegistration.created_at.desc())
        .limit(10)
        .all()
    )
    recent_trials = [_trial_to_mobile(t, db) for t in recent_rows]

    return DashboardOut(
        todaySignups=today_signups,
        trialRequests=trial_requests,
        monthlyMrr=monthly_mrr,
        activeCustomers=active_customers,
        signupTrend=signup_trend,
        recentTrials=recent_trials,
    )


# ── 2) GET /api/admin/licenses ──────────────────────────────────────────────

class MobileLicenseOut(BaseModel):
    id: str
    customerId: str
    customerName: str
    grade: str
    startDate: datetime
    endDate: Optional[datetime] = None
    dDay: int
    status: str


class MobileLicenseListOut(BaseModel):
    licenses: List[MobileLicenseOut]
    total: int


@router.get("/licenses", response_model=MobileLicenseListOut, summary="[앱] 라이센스 목록")
def get_admin_licenses_mobile(
    status: Optional[str] = Query(None, description="active | expired | locked | cancelled (생략 시 전체)"),
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    q = db.query(License, User).join(User, User.id == License.user_id)
    if status:
        q = q.filter(License.status == status)
    rows = q.order_by(License.created_at.desc()).all()

    now = datetime.now(timezone.utc)
    items: List[MobileLicenseOut] = []
    for lic, user in rows:
        end = lic.end_date
        d_day = 0
        if end is not None:
            end_aware = end if end.tzinfo else end.replace(tzinfo=timezone.utc)
            d_day = (end_aware.date() - now.date()).days
        items.append(MobileLicenseOut(
            id=str(lic.id),
            customerId=str(user.id),
            customerName=user.full_name or user.username,
            grade=lic.type,
            startDate=lic.start_date,
            endDate=lic.end_date,
            dDay=d_day,
            status=lic.status,
        ))
    return MobileLicenseListOut(licenses=items, total=len(items))


# ── 3) GET /api/admin/revenue ───────────────────────────────────────────────

class RevenueMonthPoint(BaseModel):
    month: str
    amount: float


class RevenueGradePoint(BaseModel):
    grade: str
    amount: float
    ratio: float


class MobileRevenueOut(BaseModel):
    mrr: float
    monthlyRevenue: List[RevenueMonthPoint]
    gradeBreakdown: List[RevenueGradePoint]


@router.get("/revenue", response_model=MobileRevenueOut, summary="[앱] 매출 요약")
def get_admin_revenue_mobile(
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    month_start, month_end = _month_window(now, 0)
    mrr = _revenue_in_window(db, month_start, month_end)

    monthly_revenue = []
    for i in range(5, -1, -1):
        start, end = _month_window(now, i)
        monthly_revenue.append(
            RevenueMonthPoint(month=start.strftime("%Y-%m"), amount=_revenue_in_window(db, start, end))
        )

    from collections import defaultdict

    totals: dict = defaultdict(float)
    card_rows = (
        db.query(Payment.plan_type, func.coalesce(func.sum(Payment.amount), 0))
        .filter(Payment.status == "done", Payment.paid_at >= month_start, Payment.paid_at < month_end)
        .group_by(Payment.plan_type)
        .all()
    )
    for grade, amt in card_rows:
        totals[grade] += float(amt or 0)

    bank_rows = (
        db.query(SettlebankPayment.grade, func.coalesce(func.sum(SettlebankPayment.amount), 0))
        .filter(SettlebankPayment.status == "license_extended",
                SettlebankPayment.created_at >= month_start, SettlebankPayment.created_at < month_end)
        .group_by(SettlebankPayment.grade)
        .all()
    )
    for grade, amt in bank_rows:
        totals[grade or "미지정"] += float(amt or 0)

    grand_total = sum(totals.values())
    grade_breakdown = [
        RevenueGradePoint(
            grade=g,
            amount=a,
            ratio=round((a / grand_total * 100), 1) if grand_total > 0 else 0.0,
        )
        for g, a in sorted(totals.items(), key=lambda kv: kv[1], reverse=True)
    ]

    return MobileRevenueOut(mrr=mrr, monthlyRevenue=monthly_revenue, gradeBreakdown=grade_breakdown)


# ── 4) POST /api/admin/push — 기존 /api/admin/notification/send 로 위임 ─────

class MobilePushRequest(BaseModel):
    type: str  # telegram | fcm — 실제 발송 경로는 FCM(디바이스 토큰)뿐이다.
    title: str
    message: str
    target: str  # all | grade | individual
    targetValue: Optional[str] = None


@router.post("/push", summary="[앱] 푸시 발송 (notification.send_push_notification 위임)")
def send_admin_push_mobile(
    body: MobilePushRequest,
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    from app.api.routes.notification import PushSendRequest, send_push_notification

    user_ids: Optional[List[int]] = None
    if body.target == "individual" and body.targetValue:
        try:
            user_ids = [int(body.targetValue)]
        except ValueError:
            user_ids = []
    elif body.target == "grade" and body.targetValue:
        rows = (
            db.query(User.id)
            .join(License, License.user_id == User.id)
            .filter(License.type == body.targetValue)
            .all()
        )
        user_ids = [r[0] for r in rows]
    # target == "all" 이면 user_ids=None → send_push_notification 이 전체 활성 유저로 해석한다.

    inner = PushSendRequest(title=body.title, body=body.message, user_ids=user_ids, data={"type": body.type})
    return send_push_notification(body=inner, _=current_admin, db=db)


# ── 5) GET /api/admin/trials — 기존 /api/admin/trials/list 를 앱 스키마로 포장 ─

@router.get("/trials", response_model=List[MobileTrialOut], summary="[앱] 체험 신청 목록 (trials/list 위임)")
def get_admin_trials_mobile(
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    rows = db.query(TrialRegistration).order_by(TrialRegistration.created_at.desc()).all()
    return [_trial_to_mobile(t, db) for t in rows]


# ══════════════════════════════════════════════════════════════════════════════
# 6) 고객 불만·환불요청 추적 — GET /api/admin/feedback · PATCH /api/admin/feedback/{id}
#
#   (2026-10-18 · 페퍼 포츠 요원 — 출시 전 필수 지적) "고객이 뭐라고 말했는지" 를
#   모아 보고 처리 상태를 추적하는 자리가 어디에도 없었다. `ConsultLead`(영업
#   상담 신청)·`cs.py`(텔레그램/네이버톡톡 실시간 채팅)는 목적이 다르다 — 둘 다
#   "불만이 접수됐다가 처리완료로 넘어가는 이력"을 추적하지 않는다.
#
#   ★새 표를 만들지 않았다★ `support.py`(앱 안 오류신고·건의 게시판)가 이미
#   "본인 글 목록 · 운영자 답변 왕복 · 상태(접수/처리중/완료) 변경"을 갖추고 있고,
#   거기 쓰는 `SupportPost.kind` 에 `complaint`(불만)·`refund`(환불요청) 두
#   유형만 추가했다(이 파일 상단 import, `support.py` 참조). 여기 이 섹션은 그
#   같은 표를 **운영자 업무 화면(어드민)에서 보기 쉽게** 노출하는 조회·처리
#   엔드포인트다 — 저장소를 둘로 가르지 않는다.
#
#   ★`admin_note` 는 답글과 다르다★ `POST /api/support/posts/{id}/replies` 는
#   고객도 보는 공개 왕복이다. 이 메모는 운영자끼리만 보는 비공개 처리 경위다.
#   둘을 섞으면 "결재 사유"가 고객 화면에 새 나간다.
#
#   ★§178 — 시드 데이터 없음★ 접수된 글이 없으면 빈 목록을 그대로 돌려준다.
# ══════════════════════════════════════════════════════════════════════════════

from app.api.routes.support import KIND_LABELS as _FEEDBACK_KIND_LABELS
from app.api.routes.support import STATUS_LABELS as _FEEDBACK_STATUS_LABELS


class FeedbackOut(BaseModel):
    id: int
    user_id: int
    kind: str
    kind_label: str
    title: str
    content: str
    status: str
    status_label: str
    admin_note: Optional[str] = None
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class FeedbackListOut(BaseModel):
    total: int
    items: List[FeedbackOut]


class FeedbackUpdateRequest(BaseModel):
    status: Optional[str] = None
    admin_note: Optional[str] = None


def _feedback_dto(p: SupportPost) -> FeedbackOut:
    return FeedbackOut(
        id=p.id,
        user_id=p.user_id,
        kind=p.kind or "other",
        kind_label=_FEEDBACK_KIND_LABELS.get(p.kind or "", p.kind or ""),
        title=p.title or "",
        content=p.content or "",
        status=p.status or "received",
        status_label=_FEEDBACK_STATUS_LABELS.get(p.status or "", p.status or ""),
        admin_note=p.admin_note,
        created_at=p.created_at.isoformat() if p.created_at else None,
        updated_at=p.updated_at.isoformat() if p.updated_at else None,
    )


@router.get("/feedback", response_model=FeedbackListOut, summary="고객 불만·환불요청·오류신고 목록(운영자)")
def list_customer_feedback(
    status: Optional[str] = Query(None, description="received|in_progress|done — 안 주면 전체"),
    kind: Optional[str] = Query(None, description="complaint|refund|bug|suggestion|other — 안 주면 전체"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """접수된 고객 불만·환불요청·오류신고·건의를 최신순으로 돌려준다(운영자 전용).

    ★무엇을 담는가★ `SupportPost`(`app/api/routes/support.py` 게시판)의 모든
    유형(불만·환불요청·오류신고·건의·기타)을 한 화면에서 볼 수 있게 한다 —
    고객용 `/api/support/posts?scope=all` 과 같은 원본을 읽되, 운영자 처리
    메모(`admin_note`)까지 함께 내려준다.
    """
    if status is not None and status not in _FEEDBACK_STATUS_LABELS:
        from fastapi import HTTPException
        raise HTTPException(status_code=400, detail=f"알 수 없는 상태: {status}")
    if kind is not None and kind not in _FEEDBACK_KIND_LABELS:
        from fastapi import HTTPException
        raise HTTPException(status_code=400, detail=f"알 수 없는 유형: {kind}")

    q = db.query(SupportPost)
    if status:
        q = q.filter(SupportPost.status == status)
    if kind:
        q = q.filter(SupportPost.kind == kind)
    q = q.order_by(SupportPost.id.desc())
    total = q.count()
    rows = q.offset(offset).limit(limit).all()
    return FeedbackListOut(total=total, items=[_feedback_dto(p) for p in rows])


@router.patch("/feedback/{feedback_id}", response_model=FeedbackOut, summary="고객 불만·환불요청 처리(상태 변경 + 메모)")
def update_customer_feedback(
    feedback_id: int,
    body: FeedbackUpdateRequest,
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """운영자가 처리 상태를 바꾸거나(접수→처리중→완료) 비공개 처리 메모를 남긴다.

    ★둘 다 선택이다★ 상태만 바꾸거나 메모만 남기는 것도 허용한다 — 둘 다
    비어 있으면 아무것도 바뀌지 않았다는 뜻이라 400 으로 알린다(§178, 아무
    일도 안 했는데 200 을 돌려주지 않는다).
    """
    from fastapi import HTTPException

    if body.status is None and body.admin_note is None:
        raise HTTPException(status_code=400, detail="status 또는 admin_note 중 하나는 있어야 합니다.")
    if body.status is not None and body.status not in _FEEDBACK_STATUS_LABELS:
        raise HTTPException(status_code=400, detail=f"알 수 없는 상태: {body.status}")

    p = db.query(SupportPost).filter(SupportPost.id == feedback_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="글을 찾을 수 없습니다")

    if body.status is not None:
        p.status = body.status
    if body.admin_note is not None:
        p.admin_note = body.admin_note
    db.commit()
    db.refresh(p)
    return _feedback_dto(p)
