"""키움 bridge → alpha-backend internal push endpoint (v18.2 — 2026-05-22).

WSL2 ↔ Windows host 통신 한계 우회:
- bridge (Windows Python 32bit) 가 localhost:8000 (WSL backend) 으로 HTTP POST 가능
- 단 그 반대 (WSL → Windows host) 는 Windows firewall 차단
- 따라서 bridge 가 client 로 매 quote/orderbook/chejan 을 push

인증: X-Bridge-Token (env BRIDGE_INTERNAL_TOKEN).
      미설정 시 fail-closed — 엔드포인트 비활성(403). public 기본 토큰 없음.
"""
from __future__ import annotations

import logging
import os
import time
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Request, HTTPException
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/internal", tags=["internal-bridge"])

# 디버깅: 마지막 수신 통계
_stats = {
    "last_msg_at": None,
    "total_received": 0,
    "by_type": {},
    "last_error": None,
}


def get_bridge_push_stats() -> Dict[str, Any]:
    return dict(_stats)


class BridgePushItem(BaseModel):
    """bridge 가 push 하는 단일 메시지. type 별 data 구조 동일하게 forward."""
    type: str = Field(..., description="quote / orderbook / chejan / market_status / connection")
    code: Optional[str] = None
    data: Any = None
    ts: Optional[float] = None


class BridgePushBatch(BaseModel):
    """배치 push (네트워크 효율). 단건도 list 로 보냄."""
    items: List[BridgePushItem]


def _check_token(request: Request) -> None:
    expected = os.environ.get("BRIDGE_INTERNAL_TOKEN", "").strip()
    if not expected:
        # fail-closed: 토큰 미설정 시 내부 push 엔드포인트 비활성
        logger.error("BRIDGE_INTERNAL_TOKEN 미설정 — bridge push 비활성 (fail-closed)")
        raise HTTPException(403, "bridge endpoint disabled (no token configured)")
    token = request.headers.get("X-Bridge-Token", "")
    if token != expected:
        raise HTTPException(401, "invalid bridge token")


@router.post("/bridge-push", summary="키움 bridge → backend 메시지 batch push")
async def bridge_push(body: BridgePushBatch, request: Request) -> Dict[str, Any]:
    _check_token(request)
    from app.ws.realtime import manager as ws_manager
    from app.ws.bridge_push_scope import route_bridge_push

    _stats["total_received"] += len(body.items)
    _stats["last_msg_at"] = time.time()

    forwarded = 0
    dropped = 0
    errors = []
    for item in body.items:
        msg = item.model_dump()
        msg.setdefault("source", "kiwoom_bridge")
        # type 별 카운트
        _stats["by_type"][item.type] = _stats["by_type"].get(item.type, 0) + 1
        try:
            # ★전체 방송이 아니다★ `chejan`·`balance` 는 한 고객의 주문번호·종목·
            #   수량·단가·보유라 주인의 인증 연결로만 간다(`ws/bridge_push_scope`).
            #   이 엔드포인트는 주인을 싣지 않으므로 그 둘은 «아무에게도» 안 간다.
            outcome = await route_bridge_push(msg, ws_manager)
            if outcome == "dropped_no_owner":
                dropped += 1
            else:
                forwarded += 1
        except Exception as e:
            errors.append(f"{item.type}: {type(e).__name__}")

    if errors:
        _stats["last_error"] = "; ".join(errors[:3])

    # ★`dropped` 는 실패가 아니다★ — 주인을 몰라 «전원에게 뿌리지 않은» 건수다(§178).
    return {"ok": True, "received": len(body.items), "forwarded": forwarded,
            "dropped_no_owner": dropped, "errors": errors[:3]}


@router.get("/bridge-push/stats", summary="bridge push 수신 통계")
def stats() -> Dict[str, Any]:
    """인증 없이 디버깅용 — 양 시스템 통신 살았는지 즉시 확인."""
    s = dict(_stats)
    age = (time.time() - s["last_msg_at"]) if s["last_msg_at"] else None
    s["last_msg_age_sec"] = age
    s["alive"] = age is not None and age < 60
    return s
