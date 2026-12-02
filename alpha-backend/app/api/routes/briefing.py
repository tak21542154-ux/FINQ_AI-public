"""시장 브리핑 API (v9.1 — 2026-05-12)

GET  /api/briefing/latest     — 가장 최근 브리핑 (공개)
GET  /api/briefing/today      — 오늘 morning + evening 둘 다
POST /api/admin/briefing/regenerate — 어드민 수동 재생성

AI Scan Lab 스타일 시장 브리핑 (06:00 / 18:00 KST 자동 갱신).
"""
from __future__ import annotations

from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin
from app.db.database import get_db
from app.models.models import User
from app.services.market_briefing import (
    generate_briefing,
    get_latest_briefing,
    get_today_briefings,
)

router = APIRouter(prefix="/api/briefing", tags=["시장 브리핑"])
admin_router = APIRouter(prefix="/api/admin/briefing", tags=["시장 브리핑(어드민)"])


@router.get("/latest", summary="최신 시장 브리핑")
def latest():
    """가장 최근 생성된 브리핑 1건 (공개 — 인증 불요)."""
    b = get_latest_briefing()
    if not b:
        return {"available": False, "message": "아직 브리핑이 생성되지 않았습니다 (첫 슬롯 대기 중)."}
    return {"available": True, **b}


@router.get("/today", summary="오늘 오전·오후 브리핑")
def today():
    """오늘 morning(06:00) + evening(18:00) 둘 다 반환."""
    return get_today_briefings()


@admin_router.post("/regenerate", summary="브리핑 수동 재생성")
def regenerate(
    slot: Optional[str] = Query(None, pattern="^(morning|evening)$"),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """어드민 수동 트리거 — slot 지정 가능 (없으면 현재 시각 기준)."""
    try:
        b = generate_briefing(db, slot=slot)
        return {"ok": True, "briefing": b}
    except Exception as e:
        raise HTTPException(500, f"생성 실패: {e}")
