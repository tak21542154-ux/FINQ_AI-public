"""거래소(Venue) 정보 API — KRX + NXT(넥스트레이드) 메타.

GET  /api/venues       — 사용 가능 거래소 + 시장시간 + 수수료
GET  /api/venues/{id}/status   — 특정 거래소 현재 개장 여부
"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.core.venues import list_venues, get_venue, is_market_open, NXT_MEMBER_BROKERS

router = APIRouter(prefix="/api/venues", tags=["거래소"])


@router.get("", summary="사용 가능 거래소 목록")
def venues():
    return {
        "venues": list_venues(),
        "nxt_member_brokers": NXT_MEMBER_BROKERS,
    }


@router.get("/{venue_id}/status", summary="거래소 개장 상태")
def venue_status(venue_id: str):
    v = get_venue(venue_id)
    if v.id != venue_id:
        raise HTTPException(404, f"venue '{venue_id}' 미지원")
    return {
        "id": v.id,
        "name": v.name,
        "open": is_market_open(venue_id),
        "closed_reason": v.closed_reason(),
        "holidays_known": v.holidays_known(),
        "open_time": v.open_time.strftime("%H:%M"),
        "close_time": v.close_time.strftime("%H:%M"),
        # 그 날만 다른 시간표(수능 등) — 평소와 같으면 None. 목록 API 와 같은 칸이다.
        "hours_today": v.hours_today(),
        # 평일인데 하루 내내 휴장인 날의 사유 — 아니면 None. 목록 API 와 같은 칸이다.
        "day_closed_reason": v.day_closed_reason(),
    }
