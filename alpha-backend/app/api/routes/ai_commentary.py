"""무료 AI 시황 코멘트 API (2026-07, Fable5)

- GET  /api/ai/commentary          최신 코멘트 (앱/홈페이지 노출용, 공개)
- GET  /api/ai/commentary/providers 공급자 상태 (어드민)
- POST /api/ai/commentary/run       즉시 생성+발송 (어드민)
"""
from __future__ import annotations

from fastapi import APIRouter, Depends

from app.api.deps import get_current_admin
from app.services import market_ai_agent
from app.ai.llm_router import available_providers

router = APIRouter(prefix="/api/ai/commentary", tags=["AI-시황"])


@router.get("", summary="최신 AI 시황 코멘트")
def get_latest():
    c = market_ai_agent.latest_commentary()
    if not c.get("text"):
        return {"available": False, "message": "아직 생성된 코멘트가 없습니다."}
    return {"available": True, **c}


@router.get("/providers", summary="AI 공급자 상태(어드민)")
def get_providers(_admin=Depends(get_current_admin)):
    return available_providers()


@router.post("/run", summary="AI 시황 즉시 생성+발송(어드민)")
async def run_now(_admin=Depends(get_current_admin)):
    return await market_ai_agent.post_daily_commentary()
