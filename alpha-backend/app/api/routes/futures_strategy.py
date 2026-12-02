"""선물 시스템 트레이딩 전략 API 라우터 v1

엔드포인트:
  POST   /api/futures/strategy          — 전략 생성 + 시작
  GET    /api/futures/strategy          — 전체 전략 목록
  GET    /api/futures/strategy/{id}     — 단일 전략 스냅샷
  POST   /api/futures/strategy/{id}/stop  — 전략 중단
  DELETE /api/futures/strategy/{id}    — 전략 삭제
  GET    /api/futures/strategy/{id}/logs  — 거래 로그
  GET    /api/futures/strategy/summary  — 통합 요약
"""
from __future__ import annotations

import logging
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.models import User
from app.services.audit_service import log_order_audit
from app.engine.futures_strategy_engine import (
    FuturesStrategyConfig,
    StrategyType,
    registry,
    validate_risk,
)

router = APIRouter(prefix="/api/futures/strategy", tags=["Futures Strategy"])
logger = logging.getLogger(__name__)


# ── 요청/응답 모델 ────────────────────────────────────────────────────────────

class StrategyCreateRequest(BaseModel):
    name: str = Field("선물전략", description="전략 이름")
    strategy_type: StrategyType = Field(StrategyType.TREND_FOLLOWING)
    exchange: str = Field("tapbit")
    symbol: str = Field("BTC/USDT:USDT")
    leverage: int = Field(5, ge=1, le=100)
    margin_mode: str = Field("cross")
    position_usdt: float = Field(100.0, gt=0, description="포지션당 투자금액(USDT)")
    stop_loss_pct: float = Field(2.0, gt=0, le=50)
    take_profit_pct: float = Field(4.0, gt=0, le=100)
    dry_run: bool = Field(True, description="True=시뮬레이션, False=실거래")
    live_consent: bool = Field(
        False,
        description="실거래(dry_run=False) 사전동의. 실거래는 이 플래그 없이는 차단된다.",
    )
    # 전략별 파라미터
    ema_fast: int = Field(9, ge=3, le=50)
    ema_slow: int = Field(21, ge=5, le=200)
    rsi_period: int = Field(14, ge=5, le=50)
    rsi_ob: float = Field(70.0)
    rsi_os: float = Field(30.0)
    funding_threshold: float = Field(0.05, description="펀딩비 임계값 %")


# ── 엔드포인트 ────────────────────────────────────────────────────────────────

@router.post("", status_code=201)
async def create_strategy(
    req: StrategyCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """선물 시스템 트레이딩 전략 생성 및 즉시 시작

    - 파생 리스크 가드: 레버리지 상한 / 명목가 상한 초과 시 400 거절.
    - 실거래(dry_run=False): 사전동의(live_consent) 필수 + 감사로그 기록.
      동의가 없으면 403 차단. 실전 어댑터 초기화 실패 시 조용히 dry-run 으로
      강등하지 않고 503 으로 실패를 표면화한다(가짜 체결 방지).
    """
    # 1) 파생 리스크 가드 — 레버리지/명목가 검증 (초과 시 거절)
    risk_err = validate_risk(req.leverage, req.position_usdt)
    if risk_err:
        raise HTTPException(status_code=400, detail=f"리스크 가드 위반: {risk_err}")

    config = FuturesStrategyConfig(
        user_id=current_user.id,
        name=req.name,
        strategy_type=req.strategy_type,
        exchange=req.exchange,
        symbol=req.symbol,
        leverage=req.leverage,
        margin_mode=req.margin_mode,
        position_usdt=req.position_usdt,
        stop_loss_pct=req.stop_loss_pct,
        take_profit_pct=req.take_profit_pct,
        dry_run=req.dry_run,
        live_consent=req.live_consent,
        ema_fast=req.ema_fast,
        ema_slow=req.ema_slow,
        rsi_period=req.rsi_period,
        rsi_ob=req.rsi_ob,
        rsi_os=req.rsi_os,
        funding_threshold=req.funding_threshold,
    )

    # 2) 실거래 게이트 (dry_run=False)
    adapter = None
    if not req.dry_run:
        # 사전동의 없으면 차단 (자본시장법 §6 — 사용자 사전동의 필수)
        if not req.live_consent:
            raise HTTPException(
                status_code=403,
                detail="실거래(dry_run=false)는 사전동의(live_consent=true)가 필요합니다.",
            )
        # 감사 로그 (사전동의 + 실거래 전략 생성 기록 — append-only)
        try:
            log_order_audit(
                user_id=current_user.id,
                action="FUTURES_STRATEGY_LIVE_CONSENT",
                symbol=req.symbol,
                qty=0,
                price=0.0,
                result="CONSENT",
                strategy=f"{req.strategy_type.value}:{config.strategy_id}",
                db=db,
            )
        except Exception as e:  # 감사 실패해도 흐름은 계속(파일 append-only 우선)
            logger.error(f"[FuturesStrategy] 실거래 감사로그 실패: {e}")

        # 실전 어댑터 — 조용한 mock 폴백 금지(가짜 체결 사고 차단)
        try:
            from app.adapters.ccxt_adapter import CCXTAdapter
            adapter = CCXTAdapter(exchange_id=req.exchange, is_mock=False)
        except Exception as e:
            logger.error(f"[FuturesStrategy] 실거래 어댑터 초기화 실패: {e}")
            raise HTTPException(
                status_code=503,
                detail=f"실거래 어댑터 초기화 실패 — 실거래 불가(API 키/거래소 확인): {e}",
            )

    runner = registry.create(config, adapter)
    runner.start()

    return {
        "ok": True,
        "strategy_id": config.strategy_id,
        "message": f"전략 '{req.name}' 시작됨 ({'DRY-RUN' if req.dry_run else 'LIVE'})",
        "snapshot": runner.snapshot(),
    }


@router.get("")
async def list_strategies(
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """본인 소유 전략 목록"""
    strategies = registry.list_all(current_user.id)
    return {
        "total": len(strategies),
        "active": registry.active_count_for(current_user.id),
        "strategies": strategies,
    }


@router.get("/summary")
async def strategy_summary(
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """통합 요약: 본인 소유 전략의 PnL, 승률, 전략 수"""
    strategies = registry.list_all(current_user.id)
    total_pnl = sum(s["total_pnl"] for s in strategies)
    total_trades = sum(s["trade_count"] for s in strategies)
    total_wins = sum(
        int(s["trade_count"] * s["win_rate"] / 100)
        for s in strategies if s["trade_count"] > 0
    )
    win_rate = round(total_wins / total_trades * 100, 1) if total_trades else 0

    return {
        "strategy_count": len(strategies),
        "active_count": registry.active_count_for(current_user.id),
        "total_pnl": round(total_pnl, 4),
        "total_trades": total_trades,
        "win_rate": win_rate,
        "strategies": [
            {
                "id": s["strategy_id"],
                "name": s["name"],
                "type": s["type"],
                "symbol": s["symbol"],
                "status": s["status"],
                "pnl": s["total_pnl"],
                "trades": s["trade_count"],
                "win_rate": s["win_rate"],
            }
            for s in strategies
        ],
    }


@router.get("/{strategy_id}")
async def get_strategy(
    strategy_id: str,
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """단일 전략 스냅샷 (본인 소유만)"""
    runner = registry.get(strategy_id, current_user.id)
    if not runner:
        raise HTTPException(status_code=404, detail=f"전략 '{strategy_id}' 없음")
    return runner.snapshot()


@router.post("/{strategy_id}/stop")
async def stop_strategy(
    strategy_id: str,
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """전략 중단 (포지션 유지, 신호만 멈춤) — 본인 소유만"""
    runner = registry.get(strategy_id, current_user.id)
    if not runner:
        raise HTTPException(status_code=404, detail=f"전략 '{strategy_id}' 없음")
    runner.stop()
    return {"ok": True, "message": f"전략 '{strategy_id}' 중단됨", "snapshot": runner.snapshot()}


@router.post("/{strategy_id}/start")
async def restart_strategy(
    strategy_id: str,
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """중단된 전략 재시작 — 본인 소유만"""
    runner = registry.get(strategy_id, current_user.id)
    if not runner:
        raise HTTPException(status_code=404, detail=f"전략 '{strategy_id}' 없음")
    runner.start()
    return {"ok": True, "message": f"전략 '{strategy_id}' 재시작됨", "snapshot": runner.snapshot()}


@router.delete("/{strategy_id}")
async def delete_strategy(
    strategy_id: str,
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """전략 삭제 (중단 + 레지스트리에서 제거) — 본인 소유만"""
    deleted = registry.delete(strategy_id, current_user.id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"전략 '{strategy_id}' 없음")
    return {"ok": True, "message": f"전략 '{strategy_id}' 삭제됨"}


@router.get("/{strategy_id}/logs")
async def get_strategy_logs(
    strategy_id: str,
    limit: int = 50,
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """전략 거래 로그 조회 — 본인 소유만"""
    runner = registry.get(strategy_id, current_user.id)
    if not runner:
        raise HTTPException(status_code=404, detail=f"전략 '{strategy_id}' 없음")
    logs = runner.logs[-limit:]
    return {
        "strategy_id": strategy_id,
        "total_logs": len(runner.logs),
        "logs": [
            {
                "ts": l.ts,
                "action": l.action,
                "symbol": l.symbol,
                "price": l.price,
                "amount": l.amount,
                "pnl": l.pnl,
                "note": l.note,
            }
            for l in logs
        ],
    }
