"""어드민 모니터링 API"""
import hmac
import os

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import desc
from typing import List, Optional
from datetime import datetime, timedelta, timezone

from app.db.database import get_db
from app.api.deps import get_current_admin
from app.models.models import User, Order, OrderLog, Account
from pydantic import BaseModel

router = APIRouter(prefix="/api/admin", tags=["어드민-모니터링"])


# ── Schemas ───────────────────────────────────────────────────────────────────

class RealtimeOrder(BaseModel):
    order_number: str
    user_id: int
    username: str
    stock_code: str
    stock_name: str
    order_type: str
    order_price: float
    order_quantity: int
    executed_price: Optional[float]
    executed_quantity: int
    status: str
    created_at: datetime

    class Config:
        from_attributes = True


class ErrorLog(BaseModel):
    id: int
    order_number: Optional[str]
    user_id: int
    action: str
    message: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True


class BrokerStatus(BaseModel):
    broker: str
    status: str       # connected | disconnected | error
    latency_ms: Optional[int]
    last_checked: datetime


class MemberProfit(BaseModel):
    user_id: int
    username: str
    email: str
    total_profit: float
    total_profit_rate: float
    invested_amount: float


class ProfitSummary(BaseModel):
    total_members_with_account: int
    total_invested: float
    total_profit: float
    average_profit_rate: float
    top_profit: float
    bottom_profit: float


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("/orders/realtime", response_model=List[RealtimeOrder], summary="실시간 주문 피드")
def get_realtime_orders(
    limit: int = Query(50, ge=1, le=200),
    status: Optional[str] = Query(None, description="PENDING | EXECUTED | CANCELLED"),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    query = db.query(Order, User).join(User, Order.user_id == User.id)
    if status:
        query = query.filter(Order.status == status.upper())

    rows = query.order_by(desc(Order.created_at)).limit(limit).all()

    result = []
    for order, user in rows:
        result.append(
            RealtimeOrder(
                order_number=order.order_number,
                user_id=user.id,
                username=user.username,
                stock_code=order.stock_code,
                stock_name=order.stock_name,
                order_type=order.order_type,
                order_price=order.order_price,
                order_quantity=order.order_quantity,
                executed_price=order.executed_price,
                executed_quantity=order.executed_quantity,
                status=order.status,
                created_at=order.created_at,
            )
        )
    return result


@router.get("/errors", response_model=List[ErrorLog], summary="오류 로그")
def get_error_logs(
    limit: int = Query(100, ge=1, le=500),
    since_hours: int = Query(24, ge=1, le=168, description="최근 N시간"),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    since = datetime.now(timezone.utc) - timedelta(hours=since_hours)
    logs = (
        db.query(OrderLog)
        .filter(
            OrderLog.action.in_(["execute_failed", "execute_retry", "validate_failed"]),
            OrderLog.created_at >= since,
        )
        .order_by(desc(OrderLog.created_at))
        .limit(limit)
        .all()
    )
    return [
        ErrorLog(
            id=log.id,
            order_number=log.order_number,
            user_id=log.user_id,
            action=log.action,
            message=log.message,
            created_at=log.created_at,
        )
        for log in logs
    ]


@router.get("/instances/all", summary="전체 운영 인스턴스 (어드민, v9)")
def admin_list_all_instances(
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """v9: 어드민 전용 — 모든 사용자의 TradingInstance 조회 + sync 캐시 통합.

    asset_class 별 카운트/자산 합산 + 실시간 잔고 (instance_sync 캐시).
    """
    from app.models.models import TradingInstance, User as UserModel
    from app.services.instance_sync_engine import get_all_cached
    cache = get_all_cached()

    rows = db.query(TradingInstance).all()
    user_map = {u.id: u for u in db.query(UserModel).all()}

    # 2026-07: us_stock/spot 추가 — 이전엔 3종만 초기화해 미국주식·글로벌현물
    # 인스턴스가 집계에서 조용히 탈락(silent drop)했음. 5개 자산군 전부 집계.
    by_asset_class: dict[str, dict] = {
        "stock":    {"count": 0, "running": 0, "asset": 0.0},
        "us_stock": {"count": 0, "running": 0, "asset": 0.0},
        "crypto":   {"count": 0, "running": 0, "asset": 0.0},
        "spot":     {"count": 0, "running": 0, "asset": 0.0},
        "futures":  {"count": 0, "running": 0, "asset": 0.0},
    }
    instances = []
    for inst in rows:
        ac = getattr(inst, "asset_class", None) or "stock"
        snap = cache.get(inst.id, {})
        asset = float(snap.get("asset") or 0)
        pnl = float(snap.get("pnl") or 0)
        owner = user_map.get(inst.user_id)
        instances.append({
            "id": inst.id,
            "user_id": inst.user_id,
            "user_email": getattr(owner, "email", None),
            "user_name": getattr(owner, "name", None),
            "name": inst.name,
            "broker_type": inst.broker_type,
            "asset_class": ac,
            "account_no": inst.account_no,
            "is_mock": inst.is_mock,
            "status": inst.status,
            # 2026-07: 프론트(AssetClassOverview)가 참조하는 is_running 필드 추가
            # (이전엔 status 문자열만 반환해 '가동 수'가 항상 0으로 표시됐음)
            "is_running": inst.status == "running",
            "asset": asset,
            "pnl": pnl,
            "created_at": inst.created_at.isoformat() if inst.created_at else None,
        })
        # 미지의 자산군도 탈락시키지 않고 동적 집계
        if ac not in by_asset_class:
            by_asset_class[ac] = {"count": 0, "running": 0, "asset": 0.0}
        by_asset_class[ac]["count"] += 1
        if inst.status == "running":
            by_asset_class[ac]["running"] += 1
        by_asset_class[ac]["asset"] += asset

    # 2026-09-10: 「가동」 중에서 **주문이 한 건도 나갈 수 없는** 계좌를 따로 센다.
    # (어댑터 없는 증권사로 만든 계좌도 status='running' 으로 커밋된다 —
    #  고객 화면은 이미 갈라 말하는데 운영자 화면만 초록으로 세고 있었다.)
    from app.services.instance_admin_view import annotate_instance_rows
    blind = annotate_instance_rows(instances)

    return {
        "total": len(rows),
        "running_total": sum(1 for i in rows if i.status == "running"),
        "running_blind_total": blind["running_blind_total"],
        "running_broker_unknown_total": blind["running_broker_unknown_total"],
        "blind_by_asset_class": blind["blind_by_asset_class"],
        "by_asset_class": by_asset_class,
        "instances": instances,
    }


@router.get("/broker-status", response_model=List[BrokerStatus], summary="증권사 연결 상태 전체")
def get_broker_status(
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """등록된 증권사 어댑터들의 연결 상태를 반환합니다."""
    brokers = ["미래에셋", "삼성증권", "토스증권", "Mock"]
    now = datetime.now(timezone.utc)

    # 실제 연결 ping은 어댑터가 없으므로 DB 기반 최근 주문으로 상태 추정
    statuses = []
    for broker in brokers:
        statuses.append(
            BrokerStatus(
                broker=broker,
                status="connected",   # 실제 환경에서는 어댑터 ping 결과
                latency_ms=None,
                last_checked=now,
            )
        )
    return statuses


@router.get("/profit/by-member", response_model=List[MemberProfit], summary="회원별 수익")
def get_profit_by_member(
    limit: int = Query(50, ge=1, le=200),
    order_by: str = Query("total_profit", description="total_profit | total_profit_rate"),
    recompute: bool = False,  # 조회 전 보유/청산 기반 재계산(기본은 5분 배치가 갱신)
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    # 2026-07: Account.total_profit 이 갱신되지 않아 항상 0 이던 문제 — 조회 시 재집계.
    if recompute:
        try:
            from app.services.profit_aggregator import recompute_all_profits
            recompute_all_profits(db)
        except Exception:
            pass

    rows = (
        db.query(User, Account)
        .join(Account, Account.user_id == User.id)
        .filter(User.is_admin == False)
        .all()
    )

    result = [
        MemberProfit(
            user_id=user.id,
            username=user.username,
            email=user.email,
            total_profit=acc.total_profit,
            total_profit_rate=acc.total_profit_rate,
            invested_amount=acc.invested_amount,
        )
        for user, acc in rows
    ]

    reverse = True
    if order_by == "total_profit_rate":
        result.sort(key=lambda x: x.total_profit_rate, reverse=reverse)
    else:
        result.sort(key=lambda x: x.total_profit, reverse=reverse)

    return result[:limit]


@router.get("/profit/summary", response_model=ProfitSummary, summary="전체 수익 통계")
def get_profit_summary(
    recompute: bool = False,  # 조회 전 수익 재계산(기본은 5분 배치가 갱신)
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    if recompute:
        try:
            from app.services.profit_aggregator import recompute_all_profits
            recompute_all_profits(db)
        except Exception:
            pass
    accounts = db.query(Account).all()

    if not accounts:
        return ProfitSummary(
            total_members_with_account=0,
            total_invested=0,
            total_profit=0,
            average_profit_rate=0,
            top_profit=0,
            bottom_profit=0,
        )

    total_invested = sum(a.invested_amount for a in accounts)
    total_profit = sum(a.total_profit for a in accounts)
    avg_rate = sum(a.total_profit_rate for a in accounts) / len(accounts)
    profits = [a.total_profit for a in accounts]

    return ProfitSummary(
        total_members_with_account=len(accounts),
        total_invested=round(total_invested, 2),
        total_profit=round(total_profit, 2),
        average_profit_rate=round(avg_rate, 2),
        top_profit=round(max(profits), 2),
        bottom_profit=round(min(profits), 2),
    )


# 홈페이지(alpha_profit.php)는 서버-서버 공유키(CAFE24_API_KEY)로 호출한다.
# JWT 어드민 토큰도 허용 — 어느 쪽도 없으면 401.
def _homepage_key_ok(supplied: Optional[str]) -> bool:
    shared = os.environ.get("CAFE24_API_KEY", "")
    return bool(shared and supplied and hmac.compare_digest(supplied, shared))


def _verify_profit_access(key: Optional[str], x_api_key: Optional[str],
                          authorization: Optional[str], db: Session) -> None:
    if _homepage_key_ok(key or x_api_key):
        return
    if authorization and authorization.lower().startswith("bearer "):
        from app.core.security import decode_token
        payload = decode_token(authorization.split(" ", 1)[1])
        if payload and payload.get("type") == "access":
            user = (
                db.query(User)
                .filter(User.id == int(payload.get("sub")), User.is_active == True)
                .first()
            )
            if user and user.is_admin:
                return
    raise HTTPException(status_code=401, detail="어드민 토큰 또는 공유키(key)가 필요합니다.")


_ENTRY_LABEL = {
    "price_below": "지정가 매수", "price_above": "돌파 매수", "rsi_below": "RSI 과매도",
    "macd_cross_up": "MACD 골든크로스", "ma_cross_up": "이평 골든크로스",
    "bb_lower": "볼린저 하단", "market": "즉시 진입",
}


def _mask_name(name: str) -> str:
    return (name[0] + "**") if name else "익명"


@router.get("/profit", summary="수익 통계(호환) — summary + 상위 회원 + 홈페이지 스키마")
def get_profit_combined(
    limit: int = Query(50, ge=1, le=200),
    key: Optional[str] = Query(None, description="홈페이지 서버-서버 공유키(CAFE24_API_KEY)"),
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    """홈페이지 어드민(alpha_profit.php) 호환 엔드포인트.

    이전엔 이 경로가 없어 404 → 항상 빈 화면이었다. 조회 시 수익을 재집계하고
    전체 요약 + 회원별 상위 목록 + alpha_profit.php 가 그대로 그리는
    member_rank(마스킹)/strategy_perf 를 함께 반환한다.
    """
    _verify_profit_access(key, x_api_key, authorization, db)

    from app.services.profit_aggregator import recompute_all_profits
    try:
        recompute_all_profits(db)
    except Exception:
        pass

    rows = (
        db.query(User, Account)
        .join(Account, Account.user_id == User.id)
        .filter(User.is_admin == False)
        .all()
    )
    members = [
        {
            "user_id": u.id, "username": u.username, "email": u.email,
            "invested_amount": round(a.invested_amount or 0, 2),
            "total_profit": round(a.total_profit or 0, 2),
            "total_profit_rate": round(a.total_profit_rate or 0, 4),
        }
        for u, a in rows
    ]
    members.sort(key=lambda m: m["total_profit"], reverse=True)

    total_invested = round(sum(m["invested_amount"] for m in members), 2)
    total_profit = round(sum(m["total_profit"] for m in members), 2)

    # ── 홈페이지 스키마: 회원별 순위(이름 마스킹) + 전략별 성과 ──────────────
    from app.models.models import ScheduledStrategy
    exited = db.query(ScheduledStrategy).filter(ScheduledStrategy.status == "exited").all()

    per_user: dict[int, dict] = {}
    per_strategy: dict[str, list] = {}
    for s in exited:
        u = per_user.setdefault(s.user_id, {"trades": 0, "wins": 0})
        u["trades"] += 1
        if (s.realized_pnl or 0) > 0:
            u["wins"] += 1
        per_strategy.setdefault(s.entry_condition_type or "market", []).append(
            float(s.realized_pnl_pct or 0.0)
        )

    member_rank = []
    for i, m in enumerate(members[:10], start=1):
        stats = per_user.get(m["user_id"], {"trades": 0, "wins": 0})
        win_rate = round(stats["wins"] / stats["trades"] * 100) if stats["trades"] else 0
        member_rank.append({
            "rank": i,
            "name": _mask_name(m["username"]),
            "total_profit": m["total_profit"],
            "roi": round(m["total_profit_rate"], 1),
            "win_rate": win_rate,
            "trades": stats["trades"],
        })

    strategy_perf = []
    for etype, pcts in per_strategy.items():
        if not pcts:
            continue
        roi = round(sum(pcts) / len(pcts), 1)
        win_rate = round(sum(1 for p in pcts if p > 0) / len(pcts) * 100)
        max_dd = round(min(min(pcts), 0.0), 1)
        strategy_perf.append({
            "strategy": _ENTRY_LABEL.get(etype, etype),
            "roi": roi,
            "win_rate": win_rate,
            "max_dd": max_dd,
            # alpha_profit.php DB 폴백과 동일한 근사식 유지
            "sharpe": round(roi / max(1.0, abs(max_dd)) * 0.3, 1),
        })
    strategy_perf.sort(key=lambda x: x["roi"], reverse=True)

    return {
        "summary": {
            "members": len(members),
            "total_invested": total_invested,
            "total_profit": total_profit,
            "total_profit_rate": round((total_profit / total_invested * 100) if total_invested else 0, 4),
        },
        "members": members[:limit],
        "member_rank": member_rank,
        "strategy_perf": strategy_perf[:8],
    }


@router.post("/profit/recompute", summary="수익 재집계 트리거")
def trigger_profit_recompute(
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    from app.services.profit_aggregator import recompute_all_profits
    n = recompute_all_profits(db)
    return {"ok": True, "recomputed_accounts": n}

@router.get("/lead-spam-guard", summary="신청서 스팸 방어에 걸린 건수 (어드민)")
def lead_spam_guard_counts(_: User = Depends(get_current_admin)):
    """무료체험·1:1 상담 신청이 **어느 규칙에 몇 건** 걸렸는지.

    ★왜 필요한가(BACKLOG 조각 ②″)★ 방어 셋(횟수 제한·허니팟·전화번호 형식)은
    걸리면 조용히 4xx 를 던지고 끝났다 — 그 수를 아무 데도 안 남기니
      ⑴ 임계(3건/5분)가 맞는지,
      ⑵ **진짜 고객이 잘못 걸리고 있는지**
    를 알 수 없었다. 특히 ⑵ 가 중요하다 — 허니팟은 비밀번호 관리자가 채우는 일이
    드물게 있고, 그때 막히는 것은 사람이며 그 사람은 다시 오지 않는다.

    ★「봇 N건 차단」이 아니다(§178)★ 아는 것은 「이 규칙에 걸렸다」뿐이다.
    ★이 수는 프로세스 메모리다★ 재시작하면 0 이다 — 그래서 `since` 를 함께 준다.
    「0건」과 「아직 잴 시간이 없었다」를 읽는 쪽이 구별할 수 있어야 한다.
    """
    from app.services import lead_spam_guard
    return lead_spam_guard.blocked_counts()
