"""실시간 시세 캐시 조회 API (v9.4 — 공개, v14 명세서 3.2.2 헬스 추가).

KIS WebSocket / paper_trading / REST 폴링 등 다양한 소스에서 갱신되는
in-memory 시세 캐시를 조회. age_seconds + freshness (fresh/aging/stale) 표시.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import get_current_admin
from app.models.models import User
from app.services.live_price_cache import (
    get_all,
    get_price,
    get_freshness,
    get_health_summary,
    request_resync,
    _freshness,
)

router = APIRouter(prefix="/api/live-prices", tags=["실시간 시세"])


@router.get("", summary="모든 캐시된 시세")
def all_prices():
    data = get_all()
    return {"count": len(data), "prices": data}


@router.get("/health", summary="시세 캐시 헬스 (fresh/aging/stale 카운트)")
def health():
    """v14 명세서 3.2.2 — 전체 시세 캐시 신선도 요약.

    UI 에서 빨간/노란/녹색 dot 으로 상태 표시 가능.
    """
    return get_health_summary()


@router.post("/{symbol}/resync", summary="stale 종목 재동기화 트리거")
def resync(symbol: str, _admin: User = Depends(get_current_admin)):
    """KIS WS 가 살아있으면 해당 종목 재구독 신호.

    응답이 ok=False 여도 다음 cron 주기에 자동 복구 시도됨.
    무인증 호출이 KIS WebSocket 재구독을 반복 유발할 수 있어(Q-188) 어드민 전용.
    """
    ok = request_resync(symbol)
    return {"ok": ok, "symbol": symbol, "freshness": get_freshness(symbol)}


@router.get("/{symbol}", summary="특정 종목 시세")
def get_symbol(symbol: str):
    p = get_price(symbol)
    if p is None:
        raise HTTPException(404, f"{symbol} 시세 캐시 없음")
    import time
    age = time.time() - p.updated_at
    return {
        "symbol": p.symbol,
        "price": p.price,
        "volume": p.volume,
        "updated_at": p.updated_at,
        "age_seconds": round(age, 1),
        "source": p.source,
        "sequence": p.sequence,
        "freshness": _freshness(age),
    }
