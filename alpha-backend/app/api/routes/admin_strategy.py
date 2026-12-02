"""어드민 전략 관리 API"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import Optional, Dict, Any

from app.db.database import get_db
from app.api.deps import get_current_admin
from app.models.models import User, Strategy
from app.schemas.schemas import StrategyOut
from pydantic import BaseModel

router = APIRouter(prefix="/api/admin/strategy", tags=["어드민-전략관리"])


# ── Schemas ───────────────────────────────────────────────────────────────────

class AdminStrategyCreate(BaseModel):
    name: str
    description: Optional[str] = None
    strategy_type: str
    settings: Optional[Dict[str, Any]] = {}
    user_id: Optional[int] = None  # 특정 회원에 배정, None이면 글로벌(공용)


class AdminStrategyUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    strategy_type: Optional[str] = None
    is_active: Optional[bool] = None
    settings: Optional[Dict[str, Any]] = None


class ParamBatchSet(BaseModel):
    params: Dict[str, Any]


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.post("/engine/dry-run", summary="엔진 dry_run 토글 (v9)")
def toggle_dry_run(
    enabled: bool = True,
    admin: User = Depends(get_current_admin),
):
    """가동 중인 모든 StrategyEngine 의 dry_run 모드 토글.

    True: 시뮬레이션 (실 주문 X)
    False: 실전 (BrokerAdapter 호출)
    """
    try:
        from app.engine.strategy_engine import StrategyEngine
        from app.services import strategy_engine_singleton  # 가동 중인 엔진들 추적
        # singleton manager 가 없을 수 있음 — 안전 처리
        engines = getattr(strategy_engine_singleton, "ACTIVE_ENGINES", [])
    except Exception:
        engines = []

    changed = 0
    for eng in engines:
        try:
            eng.set_dry_run(enabled)
            changed += 1
        except Exception:
            pass

    return {"ok": True, "engines_changed": changed, "dry_run": enabled}


@router.get("/asset-classes", summary="지원 자산군 + 브로커 목록 (v9)")
def supported_asset_classes(
    admin: User = Depends(get_current_admin),
):
    """국내주식 / 코인 / 선물 — 각 자산군별 지원 브로커 목록."""
    from app.adapters.unified_registry import UnifiedRegistry
    return {
        "ok": True,
        "asset_classes": UnifiedRegistry.supported_brokers(),
        "labels": {
            "stock": "국내주식",
            "crypto": "코인 (현물)",
            "futures": "코인 (선물)",
        },
    }


@router.get("", summary="전략 목록 (어드민)")
def admin_list_strategies(
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """모든 전략 (글로벌 + 사용자별) 반환."""
    rows = db.query(Strategy).order_by(Strategy.id.desc()).all()
    return [
        {
            "id": s.id,
            "name": s.name,
            "description": getattr(s, "description", None),
            "strategy_type": getattr(s, "strategy_type", "default"),
            "user_id": getattr(s, "user_id", None),
            "is_active": getattr(s, "is_active", True),
            "settings": getattr(s, "settings", {}),
            "created_at": s.created_at.isoformat() if getattr(s, "created_at", None) else None,
        }
        for s in rows
    ]


@router.post("", response_model=StrategyOut, summary="전략 등록 (어드민)")
def admin_create_strategy(
    data: AdminStrategyCreate,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    user_id = data.user_id if data.user_id else admin.id
    strategy = Strategy(
        user_id=user_id,
        name=data.name,
        description=data.description,
        strategy_type=data.strategy_type,
        settings=data.settings or {},
        performance={"win_rate": 0, "total_return": 0, "max_drawdown": 0, "trade_count": 0},
    )
    db.add(strategy)
    db.commit()
    db.refresh(strategy)
    return strategy


@router.put("/{strategy_id}", response_model=StrategyOut, summary="전략 수정 (어드민)")
def admin_update_strategy(
    strategy_id: int,
    data: AdminStrategyUpdate,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    strategy = db.query(Strategy).filter(Strategy.id == strategy_id).first()
    if not strategy:
        raise HTTPException(status_code=404, detail="전략을 찾을 수 없습니다.")

    if data.name is not None:
        strategy.name = data.name
    if data.description is not None:
        strategy.description = data.description
    if data.strategy_type is not None:
        strategy.strategy_type = data.strategy_type
    if data.is_active is not None:
        strategy.is_active = data.is_active
    if data.settings is not None:
        strategy.settings = data.settings

    db.commit()
    db.refresh(strategy)
    return strategy


@router.delete("/{strategy_id}", summary="전략 삭제 (어드민)")
def admin_delete_strategy(
    strategy_id: int,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    strategy = db.query(Strategy).filter(Strategy.id == strategy_id).first()
    if not strategy:
        raise HTTPException(status_code=404, detail="전략을 찾을 수 없습니다.")
    db.delete(strategy)
    db.commit()
    return {"message": "전략이 삭제되었습니다.", "strategy_id": strategy_id}


@router.post("/{strategy_id}/params", summary="파라미터 일괄 설정")
def admin_set_strategy_params(
    strategy_id: int,
    body: ParamBatchSet,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    strategy = db.query(Strategy).filter(Strategy.id == strategy_id).first()
    if not strategy:
        raise HTTPException(status_code=404, detail="전략을 찾을 수 없습니다.")

    merged = {**(strategy.settings or {}), **body.params}
    strategy.settings = merged
    db.commit()
    db.refresh(strategy)
    return {"message": "파라미터가 일괄 적용되었습니다.", "strategy_id": strategy_id, "settings": strategy.settings}
