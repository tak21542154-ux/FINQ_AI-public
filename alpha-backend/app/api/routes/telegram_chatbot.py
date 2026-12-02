"""텔레그램 챗봇 webhook (v10.4 — 2026-05-14).

- POST /api/telegram/webhook                       텔레그램 → 백엔드
- POST /api/admin/telegram/webhook/process-test    어드민 — 수동 테스트

보안: 텔레그램이 호출하는 webhook 은 path 에 secret 토큰을 포함하는 것이 표준.
환경변수 `TELEGRAM_WEBHOOK_SECRET` 를 path 비교.
"""
from __future__ import annotations

import logging
import os
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Request

from app.api.deps import get_current_admin
from app.models.models import User
from app.services.telegram_chatbot import process_update, try_emergency_stop_async

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/telegram", tags=["텔레그램 챗봇"])
admin_router = APIRouter(prefix="/api/admin/telegram", tags=["텔레그램 챗봇 (관리자)"])


@router.post("/webhook", summary="텔레그램 webhook 진입점")
async def webhook(
    request: Request,
    x_telegram_bot_api_secret_token: str | None = Header(None, alias="X-Telegram-Bot-Api-Secret-Token"),
):
    """텔레그램이 호출. secret 토큰 검증.

    텔레그램 setWebhook 시 `secret_token` 파라미터를 등록하면, 텔레그램이
    매 요청마다 X-Telegram-Bot-Api-Secret-Token 헤더로 보내옴.
    """
    expected = os.getenv("TELEGRAM_WEBHOOK_SECRET", "")
    if not expected:
        # fail-closed: secret 미설정 시 검증 불가 → webhook 거부
        logger.error("TELEGRAM_WEBHOOK_SECRET 미설정 — webhook 거부 (fail-closed)")
        raise HTTPException(403, "webhook secret 미설정")
    if x_telegram_bot_api_secret_token != expected:
        raise HTTPException(403, "잘못된 webhook secret")

    payload = await request.json()
    # ★긴급정지는 이 루프 위에서 처리한다★ (2026-09-14) 매매 엔진 task 는 여기 이
    #   루프에 붙어 있다 — 워커 스레드(`process_update`)로 넘기면 남의 루프에서
    #   취소를 걸게 되어 실제로는 안 멈춘다. 해당 명령이 아니면 `None` 이다.
    handled = await try_emergency_stop_async(payload)
    if handled is not None:
        return handled
    result = process_update(payload)
    return result


@admin_router.post("/process-test", summary="[관리자] webhook 수동 테스트")
def process_test(
    payload: dict[str, Any],
    _admin: User = Depends(get_current_admin),
):
    """관리자가 수동으로 chat update payload 를 보내 봇 동작 검증."""
    return process_update(payload)
