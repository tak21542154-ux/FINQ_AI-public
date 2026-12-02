"""실전 모의투자(Paper Trading) API (v9.2 — 2026-05-12)

엔드포인트:
  GET   /api/ai/paper/summary?asset_class=kospi   — 현재 포트폴리오 상태
  GET   /api/ai/paper/trades?asset_class=kospi    — 최근 거래 로그
  POST  /api/admin/ai/paper/tick                  — 어드민: 1 틱 강제 실행
  POST  /api/admin/ai/paper/reset                 — 어드민: 포트폴리오 초기화
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query

from app.api.deps import get_current_admin
from app.models.models import User
from app.ai.autoresearch.paper_trading import (
    run_one_tick, summary, reset_portfolio, list_trades, list_equity_history, INITIAL_CAPITAL,
)
from app.ai.autoresearch.paper_stats import get_full_stats

router = APIRouter(prefix="/api/ai/paper", tags=["AI 모의투자"])
admin_router = APIRouter(prefix="/api/admin/ai/paper", tags=["AI 모의투자(어드민)"])


@router.get("/summary", summary="실전 모의투자 포트폴리오 현황")
def get_summary(asset_class: str = Query("kospi", pattern="^(kospi|crypto)$")):
    return summary(asset_class)


@router.get("/trades", summary="모의투자 거래 로그")
def get_trades(
    asset_class: str = Query("kospi", pattern="^(kospi|crypto)$"),
    limit: int = Query(100, ge=1, le=500),
):
    return {"trades": list_trades(asset_class, limit=limit)}


@router.get("/equity-history", summary="자산 추이 (차트용)")
def get_equity_history(
    asset_class: str = Query("kospi", pattern="^(kospi|crypto)$"),
    limit: int = Query(200, ge=2, le=1000),
):
    """매 틱마다 기록된 (timestamp, equity, cash, positions) 시계열."""
    return {"series": list_equity_history(asset_class, limit=limit)}


@router.get("/stats", summary="모의투자 통계 (일별 손익 + 종목 기여도 + 누적 Sharpe)")
def get_stats(
    asset_class: str = Query("kospi", pattern="^(kospi|crypto)$"),
    days: int = Query(30, ge=7, le=180),
):
    return get_full_stats(asset_class, days=days)


@router.get("/accuracy", summary="신호 정확도 — paper 거래 페어별 손익 분석")
def get_signal_accuracy(asset_class: str = Query("kospi", pattern="^(kospi|crypto)$")):
    """BUY→SELL 매칭 후 페어별 손익%, 승률, Sharpe proxy 산출."""
    from app.ai.autoresearch.signal_accuracy import analyze_accuracy
    return analyze_accuracy(asset_class)


@admin_router.post("/tick", summary="1 틱 강제 실행 (어드민)")
def admin_tick(
    asset_class: str = Query("kospi", pattern="^(kospi|crypto)$"),
    _: User = Depends(get_current_admin),
):
    try:
        return run_one_tick(asset_class)
    except Exception as e:
        raise HTTPException(500, f"틱 실행 실패: {e}")


@admin_router.post("/reset", summary="포트폴리오 초기화 (어드민)")
def admin_reset(
    asset_class: str = Query("kospi", pattern="^(kospi|crypto)$"),
    capital: float = Query(INITIAL_CAPITAL, ge=100_000, le=1_000_000_000),
    _: User = Depends(get_current_admin),
):
    pf = reset_portfolio(asset_class, capital=capital)
    return {"reset": True, "asset_class": asset_class, "initial_capital": pf.initial_capital}
