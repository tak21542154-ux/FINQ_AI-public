"""AI Autoresearch API (v9.2 — 2026-05-12)

엔드포인트:
  GET  /api/ai/autoresearch/best         — 현재 챔피언 전략
  GET  /api/ai/autoresearch/experiments  — 실험 이력 (최대 100)
  GET  /api/ai/autoresearch/signals      — 챔피언 전략으로 스캔한 현재 신호 (스캐폴드)
  POST /api/admin/ai/autoresearch/seed   — 어드민: 베이스라인 시드 등록
  POST /api/admin/ai/autoresearch/run    — 어드민: 1 사이클 실행 (Phase 2)
"""
from __future__ import annotations

import time
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query

from app.api.deps import get_current_admin
from app.db.database import get_db
from app.models.models import User

# autoresearch run 은 비싼 작업 (백테스트 + LLM 호출) — 사용자당 1분에 1회 제한
_RUN_RATE_LIMIT: dict[int, float] = {}
RUN_COOLDOWN_SECONDS = 60


def _check_run_rate_limit(user_id: int) -> None:
    now = time.time()
    last = _RUN_RATE_LIMIT.get(user_id, 0)
    if now - last < RUN_COOLDOWN_SECONDS:
        wait = int(RUN_COOLDOWN_SECONDS - (now - last))
        raise HTTPException(429, f"너무 잦은 요청 — {wait}초 후 재시도")
    _RUN_RATE_LIMIT[user_id] = now
from app.ai.autoresearch import (
    get_champion,
    list_experiments,
    seed_baseline,
    grade,
    run_one_cycle,
    MUTABLE_PARAMS,
)
from app.ai.autoresearch.strategy_template import CHAMPION_PARAMS

router = APIRouter(prefix="/api/ai/autoresearch", tags=["AI 자동연구"])
admin_router = APIRouter(prefix="/api/admin/ai/autoresearch", tags=["AI 자동연구(어드민)"])


@router.get("/best", summary="현재 챔피언 전략")
def best(asset_class: str = Query("kospi", pattern="^(kospi|crypto)$")):
    champ = get_champion(asset_class) or seed_baseline(asset_class)
    return {
        "asset_class": asset_class,
        "champion": champ,
        "grade": grade(champ.get("score", -999)),
        "current_params": CHAMPION_PARAMS,
        "disclaimer": "본 정보는 백테스트 결과이며 투자자문·매수추천이 아닙니다. 실거래는 사용자 사전 동의(ScheduledStrategy)를 통해서만 가능합니다.",
    }


@router.get("/experiments", summary="실험 이력")
def experiments(
    limit: int = Query(100, ge=1, le=500),
    asset_class: Optional[str] = Query(None, pattern="^(kospi|crypto)$"),
):
    items = list_experiments(limit=limit, asset_class=asset_class)
    return {
        "count": len(items),
        "items": items,
    }


@router.get("/signals", summary="현재 라이브 신호 (챔피언 전략 → 최신 바)")
def signals(asset_class: str = Query("kospi", pattern="^(kospi|crypto)$")):
    """챔피언 전략을 최신 바에 적용한 살아있는 매매 신호.

    - 5분 캐시 (cache_ttl_seconds 반환)
    - 각 신호: 종목 + 방향(long/short) + 투표수 + 등급(S/A/B) + 진입가 + 손절가
    - paper-trading 의 가상 포지션과 별개로 순수 신호만 생성
    """
    from app.ai.autoresearch.live_scanner import scan_live_signals
    champ = get_champion(asset_class) or seed_baseline(asset_class)
    try:
        result = scan_live_signals(asset_class=asset_class)
    except Exception as e:
        result = {
            "asset_class": asset_class,
            "scanned_at": None,
            "signal_count": 0,
            "live_signals": [],
            "note": f"스캔 실패: {e}",
        }
    return {
        **result,
        "champion_branch": champ.get("branch"),
        "disclaimer": "신호는 정보 제공이며 자동 매매가 아닙니다. 실거래는 ScheduledStrategy 통해 사용자 사전 동의 후 실행됩니다.",
    }


@admin_router.post("/seed", summary="베이스라인 시드 (어드민)")
def admin_seed(_: User = Depends(get_current_admin)):
    return {"seeded": seed_baseline()}


@admin_router.get("/mutable-params", summary="변형 가능 파라미터 + 허용 범위 (어드민)")
def admin_mutable_params(_: User = Depends(get_current_admin)):
    return {"params": MUTABLE_PARAMS}


@admin_router.get("/anthropic-status", summary="Anthropic API 키 상태 확인 (어드민)")
def admin_anthropic_status(_: User = Depends(get_current_admin)):
    from app.ai import anthropic_client
    return {
        "available": anthropic_client.is_available(),
        "model": anthropic_client.DEFAULT_MODEL,
        "note": "키가 'available: false' 이면 ANTHROPIC_API_KEY 환경변수 등록 필요.",
    }


@admin_router.get("/anthropic-usage/today", summary="오늘 Anthropic 사용량 (어드민)")
def admin_anthropic_usage_today(_: User = Depends(get_current_admin)):
    from app.ai.anthropic_usage import today_usage
    return today_usage()


@admin_router.get("/anthropic-usage/daily", summary="일별 Anthropic 사용량 집계 (어드민)")
def admin_anthropic_usage_daily(
    days: int = Query(30, ge=1, le=180),
    _: User = Depends(get_current_admin),
):
    from app.ai.anthropic_usage import daily_summary
    return {"days": days, "items": daily_summary(days=days)}


@admin_router.get("/anthropic-usage/log", summary="최근 호출 로그 (어드민)")
def admin_anthropic_usage_log(
    days: int = Query(3, ge=1, le=30),
    model: Optional[str] = Query(None),
    _: User = Depends(get_current_admin),
):
    from app.ai.anthropic_usage import list_usage
    return {"items": list_usage(days=days, model_filter=model)}


@admin_router.post("/anthropic-test", summary="Anthropic API 호출 테스트 (어드민)")
async def admin_anthropic_test(
    prompt: str = Query("안녕 — 한국어로 한 줄만 답해줘.", description="테스트 프롬프트"),
    _: User = Depends(get_current_admin),
):
    from app.ai import anthropic_client
    if not anthropic_client.is_available():
        raise HTTPException(400, "ANTHROPIC_API_KEY 미설정")
    result = await anthropic_client.complete(prompt, max_tokens=200)
    if result is None:
        raise HTTPException(500, "Anthropic 호출 실패 (로그 확인)")
    return {
        "model": result["model"],
        "tokens_in": result["tokens_in"],
        "tokens_out": result["tokens_out"],
        "text": result["text"],
    }


@admin_router.post("/run", summary="1 사이클 실행 — propose → backtest → keep/revert (어드민)")
def admin_run(
    asset_class: str = Query("kospi", pattern="^(kospi|crypto|auto)$", description="자산군"),
    n_bars: int = Query(800, ge=200, le=5000, description="백테스트 바 수 (KOSPI=일봉, crypto=시봉)"),
    admin: User = Depends(get_current_admin),
):
    """LLM 키 설정 시 Claude 가 변형 제안, 미설정 시 랜덤 변형 fallback.
    챔피언 점수보다 높으면 자동 채택 + ledger 기록.

    Rate limit: 사용자당 60초 1회 (비싼 작업).
    데이터 소스:
      kospi  → FinanceDataReader (한국 주식 일봉)
      crypto → ccxt 설치 시 Binance 시봉, 아니면 합성
    """
    _check_run_rate_limit(admin.id)
    # 일일 예산 한도 확인 (LLM 호출 전)
    try:
        from app.ai.anthropic_usage import check_budget, BudgetExceeded
        check_budget()
    except BudgetExceeded as e:
        raise HTTPException(429, str(e))
    except Exception:
        pass   # usage 모듈 오류는 차단 사유 ✗
    try:
        return run_one_cycle(asset_class=asset_class, n_bars=n_bars)
    except Exception as e:
        raise HTTPException(500, f"사이클 실행 실패: {e}")
