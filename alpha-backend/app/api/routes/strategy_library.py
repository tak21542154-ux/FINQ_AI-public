"""시스템 트레이딩 전략 라이브러리 API (v18 — 2026-05-22).

사용자 "OK" 한 마디로 활성화 가능하도록 미리 준비. 라우터를 main.py 에
include_router(strategy_library_router) 만 추가하면 동작.

엔드포인트:
- GET  /api/strategies/library            전체 전략 목록 + 메타데이터
- GET  /api/strategies/library/{name}     단일 전략 상세
- POST /api/strategies/library/{name}/backtest  백테스트 실행 (사용자 사전 등록 캔들)
- POST /api/strategies/library/{name}/evaluate  현재 시점 신호 평가

⚠ 한국 자본시장법 §6 가드: backtest/evaluate 는 신호만 반환. 주문 실행은
별도 ScheduledStrategy 등록 + 사용자 사전 동의 필요.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, Field

from app.strategies.library import (
    list_strategies as _list,
    get_strategy as _get,
    has_strategy,
)
from app.api.deps import get_current_user
from app.models.models import User


router = APIRouter(
    prefix="/api/strategies/library",
    tags=["시스템 트레이딩 전략 라이브러리"],
)


class CandleInput(BaseModel):
    """캔들 단건. 길이가 N 일 때 list[CandleInput] 로 전달."""
    ts: Optional[str] = Field(None, description="ISO 8601 또는 yyyy-mm-dd")
    open: float
    high: float
    low: float
    close: float
    volume: float = 0.0


class StrategyParamsInput(BaseModel):
    """전략 파라미터 (각 전략마다 다름). dict 그대로 전달."""
    params: Optional[Dict[str, Any]] = None


class EvaluateRequest(BaseModel):
    symbol: str = Field(..., description="종목 코드. 예: 005930 / BTC/USDT")
    candles: List[CandleInput]
    params: Optional[Dict[str, Any]] = None


class BacktestRequest(BaseModel):
    candles: List[CandleInput]
    params: Optional[Dict[str, Any]] = None


def _candles_to_df(candles: List[CandleInput]):
    """pydantic 입력을 pandas DataFrame 으로 변환 (전략 함수 호환)."""
    import pandas as pd
    return pd.DataFrame([c.model_dump() for c in candles])


@router.get("", summary="시스템 트레이딩 전략 목록")
def list_library() -> Dict[str, Any]:
    """등록된 모든 전략 메타데이터 (name / category / description / params 등)."""
    return {"ok": True, "strategies": _list()}


@router.get("/{name}", summary="단일 전략 상세")
def get_one(name: str) -> Dict[str, Any]:
    if not has_strategy(name):
        raise HTTPException(404, f"전략 '{name}' 를 찾을 수 없습니다.")
    mod = _get(name)
    return {
        "ok": True,
        "name": mod.name,
        "category": mod.category,
        "description": mod.description,
        "params_schema": mod.params_schema,
        "asset_classes": mod.asset_classes,
        "requires_user_consent": mod.requires_user_consent,
    }


@router.post("/{name}/backtest", summary="전략 백테스트")
def run_backtest(
    name: str,
    body: BacktestRequest,
    user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """전략 백테스트. 캔들 시리즈 + 파라미터 전달 → 거래내역/수익률/MDD 반환.

    사용자 사전 동의 가드: 인증된 사용자만 호출 가능.
    """
    if not has_strategy(name):
        raise HTTPException(404, f"전략 '{name}' 를 찾을 수 없습니다.")
    if len(body.candles) < 30:
        raise HTTPException(400, "캔들 최소 30개 필요 (안정적 백테스트를 위해)")
    mod = _get(name)
    df = _candles_to_df(body.candles)
    try:
        result = mod.backtest(df, body.params or {})
    except Exception as e:
        raise HTTPException(500, f"백테스트 실행 오류: {e}")
    return {
        "ok": True,
        "strategy": name,
        "result": {
            "trades": result.trades,
            "trade_count": result.trade_count,
            "total_return_pct": result.total_return_pct,
            "win_rate": result.win_rate,
            "max_drawdown_pct": result.max_drawdown_pct,
            "sharpe": result.sharpe,
            "final_equity": result.final_equity,
            "initial_equity": result.initial_equity,
        },
    }


@router.post("/{name}/evaluate", summary="현재 시점 신호 평가")
def run_evaluate(
    name: str,
    body: EvaluateRequest,
    user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """캔들 시리즈 마지막 시점에서의 매수/매도/보유 신호 1개 반환.

    실제 주문 실행 X — Signal 만 반환. 주문은 ScheduledStrategy 등록 후
    엔진이 사용자 사전 동의 조건 도달 시 실행 (자본시장법 §6 가드).
    """
    if not has_strategy(name):
        raise HTTPException(404, f"전략 '{name}' 를 찾을 수 없습니다.")
    if len(body.candles) < 20:
        raise HTTPException(400, "캔들 최소 20개 필요")
    mod = _get(name)
    df = _candles_to_df(body.candles)
    try:
        signal = mod.evaluate(body.symbol, df, body.params or {})
    except Exception as e:
        raise HTTPException(500, f"신호 평가 오류: {e}")
    return {
        "ok": True,
        "strategy": name,
        "symbol": body.symbol,
        "signal": {
            "action": signal.action,
            "price": signal.price,
            "qty": signal.qty,
            "reason": signal.reason,
            "confidence": signal.confidence,
            "meta": signal.meta,
        },
        "disclaimer": "신호는 참고용. 실제 주문은 사용자 사전 등록한 ScheduledStrategy 만 실행됩니다.",
    }
