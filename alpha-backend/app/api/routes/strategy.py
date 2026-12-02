import logging
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from typing import Any, Dict, List, Optional
from app.db.database import get_db
from app.api.deps import get_current_user
from app.models.models import User, Strategy
from app.schemas.schemas import StrategyCreate, StrategyUpdate, StrategyOut, StrategySettings

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/strategy", tags=["전략"])

# ── 인메모리 실행 상태 (간단 구현; 프로덕션은 Redis/DB로 교체) ──
_active_strategies: Dict[str, Any] = {}  # key: str(strategy_id)


# ─────────────────────────────────────────────────────────────
# Pydantic 요청 모델
# ─────────────────────────────────────────────────────────────
class StrategyRunRequest(BaseModel):
    stock_code: str = "005930"
    stock_name: str = "삼성전자"
    strategy_type: Optional[str] = None
    first_buy_price: Optional[int] = None
    buy_ratio: Optional[str] = None
    multiplier: Optional[str] = None
    round_count: Optional[str] = None
    stop_loss: Optional[float] = None
    repeat: Optional[str] = None
    strategy_id: Optional[int] = None  # 기존 전략 ID (없으면 신규 생성)


class StrategyPauseRequest(BaseModel):
    strategy_id: Optional[int] = None


# ─────────────────────────────────────────────────────────────
# POST /api/strategy/run — 전략 실행 시작
# ─────────────────────────────────────────────────────────────

# ─────────────────────────────────────────────────────────────
# POST /api/strategy/pause — 일시정지
# ─────────────────────────────────────────────────────────────
@router.post("/pause", summary="전략 일시정지")
def pause_strategy(
    data: StrategyPauseRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        strategy_id = data.strategy_id

        # DB 업데이트
        if strategy_id:
            strategy = db.query(Strategy).filter(
                Strategy.id == strategy_id,
                Strategy.user_id == current_user.id,
            ).first()
            if strategy:
                strategy.settings = {
                    **(strategy.settings or {}),
                    "status": "paused",
                    "paused_at": datetime.now(timezone.utc).isoformat(),
                }
                db.commit()

        # 인메모리 상태 갱신
        key = str(strategy_id) if strategy_id else None
        if key and key in _active_strategies:
            _active_strategies[key]["status"] = "paused"
        else:
            # 해당 유저의 running 전략 모두 pause
            for k, v in _active_strategies.items():
                if v.get("user_id") == current_user.id and v.get("status") == "running":
                    v["status"] = "paused"

        logger.info(f"[Strategy] PAUSE id={strategy_id} user={current_user.id}")
        return {"ok": True, "status": "paused", "message": "전략 일시정지"}

    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"[Strategy] PAUSE 실패 user={current_user.id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="전략 일시정지 중 오류가 발생했습니다.")


# ─────────────────────────────────────────────────────────────
# GET /api/strategy/active — 실행 중인 전략 목록
# ─────────────────────────────────────────────────────────────
@router.get("/active", summary="실행 중인 전략 목록")
def list_active_strategies(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        # DB에서 is_active=True + status=running
        db_strategies = db.query(Strategy).filter(
            Strategy.user_id == current_user.id,
            Strategy.is_active == True,
        ).all()

        result = []
        for s in db_strategies:
            settings = s.settings or {}
            if settings.get("status") in ("running", "paused"):
                result.append({
                    "id": s.id,
                    "name": s.name,
                    "stock_code": settings.get("stock_code"),
                    "stock_name": settings.get("stock_name"),
                    "status": settings.get("status", "unknown"),
                    "started_at": settings.get("started_at"),
                })

        # 인메모리에만 있는 항목 보완
        for k, v in _active_strategies.items():
            if v.get("user_id") == current_user.id:
                if not any(r["id"] == v["id"] for r in result):
                    result.append(v)

        return {"ok": True, "total": len(result), "strategies": result}

    except Exception as e:
        logger.error(f"[Strategy] ACTIVE 목록 실패 user={current_user.id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="실행 중인 전략 목록 조회 실패")


@router.get("", response_model=List[StrategyOut], summary="전략 목록")
def list_strategies(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return db.query(Strategy).filter(Strategy.user_id == current_user.id).all()
    except Exception as e:
        logger.error(f"[Strategy] 전략 목록 조회 실패 user={current_user.id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="전략 목록을 불러오는 중 오류가 발생했습니다.")


@router.post("", response_model=StrategyOut, summary="전략 생성")
def create_strategy(
    data: StrategyCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        strategy = Strategy(
            user_id=current_user.id,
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
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"[Strategy] 전략 생성 실패 user={current_user.id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="전략 생성 중 오류가 발생했습니다.")


@router.put("/{strategy_id}", response_model=StrategyOut, summary="전략 수정")
def update_strategy(
    strategy_id: int,
    data: StrategyUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        strategy = db.query(Strategy).filter(
            Strategy.id == strategy_id, Strategy.user_id == current_user.id
        ).first()
        if not strategy:
            raise HTTPException(status_code=404, detail="전략을 찾을 수 없습니다.")

        if data.name is not None:
            strategy.name = data.name
        if data.description is not None:
            strategy.description = data.description
        if data.is_active is not None:
            strategy.is_active = data.is_active
        if data.settings is not None:
            strategy.settings = data.settings

        db.commit()
        db.refresh(strategy)
        return strategy
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(
            f"[Strategy] 전략 수정 실패 user={current_user.id} strategy_id={strategy_id}: {e}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="전략 수정 중 오류가 발생했습니다.")


@router.get("/list", summary="전략 목록 (설정창용)")
def list_strategies_for_panel(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """StrategyPanel 전략 목록 — 간략 정보 반환"""
    try:
        strategies = db.query(Strategy).filter(
            Strategy.user_id == current_user.id
        ).order_by(Strategy.id.desc()).all()

        result = []
        for s in strategies:
            settings = s.settings or {}
            result.append({
                "id": s.id,
                "name": s.name,
                "strategy_type": s.strategy_type,
                "stock_code": settings.get("stock_code") or settings.get("stockCode"),
                "stock_name": settings.get("stock_name") or settings.get("stockName"),
                "status": settings.get("status", "idle"),
                "is_active": s.is_active,
                "settings": settings,
                "created_at": s.created_at.isoformat() if hasattr(s, "created_at") and s.created_at else None,
            })

        return {"ok": True, "total": len(result), "strategies": result}
    except Exception as e:
        logger.error(f"[Strategy] LIST 실패 user={current_user.id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="전략 목록 조회 중 오류가 발생했습니다.")


@router.get("/{strategy_id}", response_model=StrategyOut, summary="전략 상세 조회")
def get_strategy(
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """전략 상세 정보 조회 — StrategyPanel에서 기존 전략 수정 시 데이터 로드용"""
    try:
        strategy = db.query(Strategy).filter(
            Strategy.id == strategy_id, Strategy.user_id == current_user.id
        ).first()
        if not strategy:
            raise HTTPException(status_code=404, detail="전략을 찾을 수 없습니다.")
        return strategy
    except HTTPException:
        raise
    except Exception as e:
        logger.error(
            f"[Strategy] 상세 조회 실패 user={current_user.id} strategy_id={strategy_id}: {e}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="전략 조회 중 오류가 발생했습니다.")


@router.delete("/{strategy_id}", summary="전략 삭제")
def delete_strategy(
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        strategy = db.query(Strategy).filter(
            Strategy.id == strategy_id, Strategy.user_id == current_user.id
        ).first()
        if not strategy:
            raise HTTPException(status_code=404, detail="전략을 찾을 수 없습니다.")
        db.delete(strategy)
        db.commit()
        # 인메모리 상태도 제거
        _active_strategies.pop(str(strategy_id), None)
        logger.info(f"[Strategy] DELETE id={strategy_id} user={current_user.id}")
        return {"ok": True, "message": "전략이 삭제되었습니다.", "strategy_id": strategy_id}
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"[Strategy] DELETE 실패 id={strategy_id} user={current_user.id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="전략 삭제 중 오류가 발생했습니다.")


@router.post("/backtest", summary="백테스트 실행")
def run_backtest(
    data: dict,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """백테스트 — 설정창 [백테스트] 버튼에서 호출.

    ⚠️ 정직 원칙(§178): **FDR 과거 일봉 실데이터**로 실제 백테스트 엔진
       (`app.engine.backtester.run_backtest`)을 돌린다.

       과거에는 `random.gauss(target_profit*0.4, target_profit*1.2)` 로 30건의
       가상 매매 손익을 만들어 승률·총수익률·MDD 를 계산해 반환했다. 즉
       **목표수익률을 높게 설정할수록 백테스트 성적이 좋아 보이는** 구조였고
       (난수 평균이 목표의 0.4배), 종목코드는 난수 시드로만 쓰여 실제 그 종목의
       과거와는 아무 관계가 없었다. 'ok: true'로 반환돼 성공한 백테스트처럼 보였다.
       실데이터가 없으면 엔진이 거래 0건·`data_source='none'` 을 돌려주며,
       그 사실을 그대로 노출한다.
    """
    try:
        stock_code = (data.get("stock_code") or "").strip()
        settings   = data.get("settings", {})

        if not stock_code:
            raise HTTPException(status_code=400, detail="종목코드를 입력하세요.")

        target_profit  = float(settings.get("targetProfit",  settings.get("target_profit",  3.0)))
        stop_loss      = float(settings.get("stopLoss",      settings.get("stop_loss",       5.0)))
        once_amount    = float(settings.get("onceAmount",    settings.get("once_amount", 1000000)))
        split_count    = int(settings.get("splitCount",      settings.get("split_count",      3)))

        from app.engine.backtester import StrategyParams, run_backtest as _engine_backtest

        params = StrategyParams(
            drop_rate=float(settings.get("dropRate", settings.get("drop_rate", 5.0))),
            multiplier=float(settings.get("multiplier", 1.0)),
            max_rounds=int(settings.get("maxRounds", settings.get("max_rounds", 4))),
            target_rate=target_profit,
            # 엔진의 stop_loss 는 음수 규약(-5.0 = -5%)이다. 설정창은 양수로 받는다.
            stop_loss=-abs(stop_loss),
            hold_ratio=float(settings.get("holdRatio", settings.get("hold_ratio", 50.0))),
            split_count=split_count,
            initial_amount=once_amount * max(split_count, 1),
        )
        r = _engine_backtest(params, stock_code=stock_code, days=365)

        available = r.data_source == "real" and r.total_trades > 0
        logger.info(
            "[Strategy] BACKTEST stock=%s user=%s source=%s trades=%s",
            stock_code, current_user.id, r.data_source, r.total_trades,
        )
        return {
            "ok": True,
            "available": available,
            "stock_code": stock_code,
            "data_source": r.data_source,
            # 실행되지 않았으면 0 이 아니라 null — 0% 는 '성과 없음'으로 오해된다.
            "win_rate": r.win_rate if available else None,
            "total_return": r.total_return_pct if available else None,
            "max_drawdown": r.max_drawdown if available else None,
            "avg_return": r.avg_profit if available else None,
            "trade_count": r.total_trades,
            "note": r.note or (
                "FinanceDataReader 과거 일봉 실데이터 기반 백테스트입니다. "
                "과거 성과는 미래 수익을 보장하지 않습니다."
            ),
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[Strategy] BACKTEST 실패 user={current_user.id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="백테스트 중 오류가 발생했습니다.")


@router.post("/run", summary="전략 실행")
def run_strategy(
    data: dict,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """전략매매 실행 — StrategyPanel [전략실행] 버튼에서 호출"""
    try:
        stock_code   = data.get("stock_code", "")
        stock_name   = data.get("stock_name", "")
        strategy_mode = data.get("strategy_mode", "실행중")
        buy_limit     = data.get("buy_limit", 0)
        strategy_type = data.get("strategy_type", "1차 매")
        first_buy_price = data.get("first_buy_price", 0)
        buy_ratio     = data.get("buy_ratio", "-5%")
        multiplier    = data.get("multiplier", "4배수")
        round_count   = data.get("round_count", "4차")
        stop_loss     = data.get("stop_loss", -7.0)
        repeat        = data.get("repeat", "사용안함")

        if not stock_code:
            raise HTTPException(status_code=400, detail="종목 코드가 필요합니다.")

        # 기존 전략 조회 또는 신규 생성
        strategy = db.query(Strategy).filter(
            Strategy.user_id == current_user.id,
            Strategy.strategy_type == "MULTI_STRATEGY",
            Strategy.name == f"{stock_name}({stock_code})",
        ).first()

        strategy_settings = {
            "stock_code": stock_code,
            "stock_name": stock_name,
            "strategy_mode": strategy_mode,
            "buy_limit": buy_limit,
            "strategy_type": strategy_type,
            "first_buy_price": first_buy_price,
            "buy_ratio": buy_ratio,
            "multiplier": multiplier,
            "round_count": round_count,
            "stop_loss": stop_loss,
            "repeat": repeat,
            "status": "running",
        }

        if strategy:
            strategy.settings = {**(strategy.settings or {}), **strategy_settings}
            strategy.is_active = True
        else:
            strategy = Strategy(
                user_id=current_user.id,
                name=f"{stock_name}({stock_code})",
                description=f"{stock_name} 전략매매 자동 실행",
                strategy_type="MULTI_STRATEGY",
                is_active=True,
                settings=strategy_settings,
                performance={"win_rate": 0, "total_return": 0, "max_drawdown": 0, "trade_count": 0},
            )
            db.add(strategy)

        db.commit()
        db.refresh(strategy)

        logger.info(
            f"[Strategy] 전략 실행 user={current_user.id} stock={stock_code} mode={strategy_mode}"
        )

        return {
            "success": True,
            "message": f"{stock_name}({stock_code}) 전략매매가 실행되었습니다.",
            "strategy_id": strategy.id,
            "status": "running",
            "settings": strategy_settings,
        }
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(
            f"[Strategy] 전략 실행 실패 user={current_user.id}: {e}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="전략 실행 중 오류가 발생했습니다.")


@router.post("/run/stop", summary="전략 중지")
def stop_strategy(
    data: dict,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """전략매매 중지"""
    try:
        stock_code = data.get("stock_code", "")
        strategy = db.query(Strategy).filter(
            Strategy.user_id == current_user.id,
            Strategy.strategy_type == "MULTI_STRATEGY",
        ).filter(
            Strategy.settings["stock_code"].as_string() == stock_code
        ).first()

        if strategy:
            strategy.is_active = False
            s = dict(strategy.settings or {})
            s["status"] = "stopped"
            strategy.settings = s
            db.commit()

        return {"success": True, "message": "전략이 중지되었습니다.", "stock_code": stock_code}
    except Exception as e:
        db.rollback()
        logger.error(f"[Strategy] 전략 중지 실패: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="전략 중지 중 오류가 발생했습니다.")


@router.post("/settings", summary="환경설정 저장")
def save_settings(
    data: StrategySettings,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        settings_strategy = db.query(Strategy).filter(
            Strategy.user_id == current_user.id,
            Strategy.strategy_type == "GLOBAL_SETTINGS"
        ).first()

        settings_dict = data.model_dump(exclude_none=True)

        if settings_strategy:
            settings_strategy.settings = {**(settings_strategy.settings or {}), **settings_dict}
        else:
            settings_strategy = Strategy(
                user_id=current_user.id,
                name="환경설정",
                strategy_type="GLOBAL_SETTINGS",
                settings=settings_dict,
                performance={},
            )
            db.add(settings_strategy)

        db.commit()
        return {"message": "환경설정이 저장되었습니다.", "settings": settings_dict}
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(
            f"[Strategy] 환경설정 저장 실패 user={current_user.id}: {e}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="환경설정 저장 중 오류가 발생했습니다.")
