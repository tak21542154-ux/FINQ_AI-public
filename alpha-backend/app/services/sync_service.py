"""PC ↔ 모바일 동기화 서비스 & 라우터"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List, Optional, Any, Dict
from datetime import datetime, timezone
import logging

from app.db.database import get_db
from app.api.deps import get_current_user
from app.models.models import User, Strategy, Watchlist
# StrategyOut — reserved for future use
from pydantic import BaseModel

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/sync", tags=["동기화"])


# ── Schemas ───────────────────────────────────────────────────────────────────

class SyncStrategyItem(BaseModel):
    id: int
    name: str
    strategy_type: str
    is_active: bool
    settings: Optional[Dict[str, Any]]
    updated_at: Optional[datetime]

    class Config:
        from_attributes = True


class SyncStrategiesResponse(BaseModel):
    user_id: int
    synced_at: datetime
    strategies: List[SyncStrategyItem]


class WatchlistItem(BaseModel):
    id: int
    stock_code: str
    stock_name: str
    added_at: datetime

    class Config:
        from_attributes = True


class SyncWatchlistResponse(BaseModel):
    user_id: int
    synced_at: datetime
    watchlist: List[WatchlistItem]


class SyncPushRequest(BaseModel):
    type: str   # "strategy" | "watchlist"
    payload: Dict[str, Any]


class SyncPushResponse(BaseModel):
    type: str
    applied: bool
    message: str
    synced_at: datetime


# 모바일 클라이언트가 본문에 실어 본는 형태(형식 판정은 클라이언트 몫 — 여기서는 자릿수·필수값만 본다).
class MobileStrategyItem(BaseModel):
    id: str
    name: str
    enabled: bool
    maxBuyAmount: float
    stopLossRate: float
    targetProfitRate: float
    updatedAt: Optional[datetime] = None


class SyncStrategiesPushRequest(BaseModel):
    strategies: List[MobileStrategyItem]


class MobileWatchlistItem(BaseModel):
    code: str
    name: str
    addedAt: Optional[datetime] = None


class SyncWatchlistPushRequest(BaseModel):
    watchlist: List[MobileWatchlistItem]


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("/strategies", response_model=SyncStrategiesResponse, summary="전략 동기화 (PC↔모바일)")
def sync_strategies(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """현재 사용자의 전략 목록을 반환합니다. 모바일/PC 양쪽에서 동일한 데이터를 유지합니다."""
    strategies = (
        db.query(Strategy)
        .filter(Strategy.user_id == current_user.id, Strategy.strategy_type != "GLOBAL_SETTINGS")
        .all()
    )
    return SyncStrategiesResponse(
        user_id=current_user.id,
        synced_at=datetime.now(timezone.utc),
        strategies=[
            SyncStrategyItem(
                id=s.id,
                name=s.name,
                strategy_type=s.strategy_type,
                is_active=s.is_active,
                settings=s.settings,
                updated_at=s.updated_at,
            )
            for s in strategies
        ],
    )


@router.get("/watchlist", response_model=SyncWatchlistResponse, summary="관심종목 동기화 (PC↔모바일)")
def sync_watchlist(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """현재 사용자의 관심종목을 반환합니다."""
    items = (
        db.query(Watchlist)
        .filter(Watchlist.user_id == current_user.id)
        .order_by(Watchlist.added_at.desc())
        .all()
    )
    return SyncWatchlistResponse(
        user_id=current_user.id,
        synced_at=datetime.now(timezone.utc),
        watchlist=[
            WatchlistItem(
                id=w.id,
                stock_code=w.stock_code,
                stock_name=w.stock_name,
                added_at=w.added_at,
            )
            for w in items
        ],
    )


@router.post("/strategies", response_model=SyncPushResponse, summary="전략 목록 동기화 (모바일 → 서버)")
def sync_strategies_push(
    body: SyncStrategiesPushRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """모바일 클라이언트가 본문에 실어 본 전략 목록을 사용자 계정에 반영합니다."""
    now = datetime.now(timezone.utc)
    existing = {
        s.id: s
        for s in db.query(Strategy)
        .filter(Strategy.user_id == current_user.id, Strategy.strategy_type != "GLOBAL_SETTINGS")
        .all()
    }

    seen_ids = set()
    for item in body.strategies:
        try:
            strategy_id = int(item.id)
        except (TypeError, ValueError):
            logger.warning("[sync] 무시된 전략 id: %s", item.id)
            continue

        settings = {
            "max_buy_amount": item.maxBuyAmount,
            "stop_loss_rate": item.stopLossRate,
            "target_profit_rate": item.targetProfitRate,
        }
        if strategy_id in existing:
            strategy = existing[strategy_id]
            strategy.name = item.name
            strategy.is_active = item.enabled
            strategy.settings = settings
            strategy.updated_at = item.updatedAt or now
        else:
            strategy = Strategy(
                user_id=current_user.id,
                id=strategy_id,
                name=item.name,
                strategy_type="CUSTOM",
                is_active=item.enabled,
                settings=settings,
                performance={},
                updated_at=item.updatedAt or now,
            )
            db.add(strategy)
        seen_ids.add(strategy_id)

    db.commit()
    count = len(seen_ids)
    return SyncPushResponse(
        type="strategy",
        applied=True,
        message=f"전략 {count}건 동기화 완료",
        synced_at=now,
    )


@router.post("/watchlist", response_model=SyncPushResponse, summary="관심종목 목록 동기화 (모바일 → 서버)")
def sync_watchlist_push(
    body: SyncWatchlistPushRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """모바일 클라이언트가 본문에 실어 본 관심종목 목록으로 사용자 관심종목을 교체합니다."""
    now = datetime.now(timezone.utc)
    db.query(Watchlist).filter(Watchlist.user_id == current_user.id).delete()
    for item in body.watchlist:
        if not item.code:
            continue
        db.add(Watchlist(
            user_id=current_user.id,
            stock_code=item.code,
            stock_name=item.name,
            added_at=item.addedAt or now,
        ))
    db.commit()
    return SyncPushResponse(
        type="watchlist",
        applied=True,
        message=f"관심종목 {len(body.watchlist)}건 동기화 완료",
        synced_at=now,
    )


@router.post("/push", response_model=SyncPushResponse, summary="변경사항 푸시 (클라이언트 → 서버)")


def sync_push(
    body: SyncPushRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    모바일/PC에서 변경된 데이터를 서버에 반영합니다.
    type: "strategy" | "watchlist"
    payload: 변경된 항목의 dict
    """
    now = datetime.now(timezone.utc)

    if body.type == "strategy":
        strategy_id = body.payload.get("id")
        if strategy_id:
            strategy = db.query(Strategy).filter(
                Strategy.id == strategy_id, Strategy.user_id == current_user.id
            ).first()
            if not strategy:
                raise HTTPException(status_code=404, detail="전략을 찾을 수 없습니다.")
            for field in ("name", "is_active", "settings"):
                if field in body.payload:
                    setattr(strategy, field, body.payload[field])
            db.commit()
            return SyncPushResponse(type=body.type, applied=True, message="전략 동기화 완료", synced_at=now)
        else:
            # 신규 전략 생성
            strategy = Strategy(
                user_id=current_user.id,
                name=body.payload.get("name", "Untitled"),
                strategy_type=body.payload.get("strategy_type", "CUSTOM"),
                settings=body.payload.get("settings", {}),
                performance={},
            )
            db.add(strategy)
            db.commit()
            return SyncPushResponse(type=body.type, applied=True, message="전략 신규 등록 완료", synced_at=now)

    elif body.type == "watchlist":
        action = body.payload.get("action", "add")
        stock_code = body.payload.get("stock_code")
        stock_name = body.payload.get("stock_name", "")

        if not stock_code:
            raise HTTPException(status_code=400, detail="stock_code는 필수입니다.")

        if action == "remove":
            db.query(Watchlist).filter(
                Watchlist.user_id == current_user.id,
                Watchlist.stock_code == stock_code,
            ).delete()
            db.commit()
            return SyncPushResponse(type=body.type, applied=True, message="관심종목 삭제 완료", synced_at=now)
        else:
            existing = db.query(Watchlist).filter(
                Watchlist.user_id == current_user.id,
                Watchlist.stock_code == stock_code,
            ).first()
            if not existing:
                db.add(Watchlist(
                    user_id=current_user.id,
                    stock_code=stock_code,
                    stock_name=stock_name,
                ))
                db.commit()
            return SyncPushResponse(type=body.type, applied=True, message="관심종목 추가 완료", synced_at=now)

    else:
        raise HTTPException(status_code=400, detail=f"지원하지 않는 type: {body.type}. (strategy | watchlist)")
