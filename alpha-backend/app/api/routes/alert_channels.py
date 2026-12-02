"""사용자 알림 채널 관리 API (v12 — 2026-05-19).

엔드포인트:
    GET  /api/user/alert-channels             — 본인 채널 설정 조회
    PUT  /api/user/alert-channels             — 본인 채널 설정 수정 (URL + enable)
    POST /api/user/alert-channels/test        — 활성화된 모든 채널로 테스트 발송
"""
from __future__ import annotations

from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.models import User
from app.services.alert_fanout import send_test_to_user

router = APIRouter(prefix="/api/user/alert-channels", tags=["알림 채널"])


class AlertChannelsOut(BaseModel):
    telegram: dict
    discord: dict
    slack: dict


def _serialize(user: User) -> dict:
    return {
        "telegram": {
            "enabled": bool(user.telegram_alerts_enabled),
            "chat_id_set": bool(user.telegram_chat_id),
        },
        "discord": {
            "enabled": bool(user.discord_alerts_enabled),
            "webhook_set": bool(user.discord_webhook_url),
            "webhook_preview": _mask(user.discord_webhook_url) if user.discord_webhook_url else None,
        },
        "slack": {
            "enabled": bool(user.slack_alerts_enabled),
            "webhook_set": bool(user.slack_webhook_url),
            "webhook_preview": _mask(user.slack_webhook_url) if user.slack_webhook_url else None,
        },
    }


def _mask(url: str) -> str:
    """webhook URL 의 끝 6자만 표시 (UI 확인용, 민감정보 보호)."""
    if len(url) <= 12:
        return "***"
    return f"{url[:24]}...{url[-6:]}"


@router.get("", summary="본인 알림 채널 상태")
def get_channels(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _serialize(current_user)


class AlertChannelsUpdate(BaseModel):
    telegram_enabled: Optional[bool] = None
    discord_enabled: Optional[bool] = None
    discord_webhook_url: Optional[str] = Field(None, max_length=255)
    slack_enabled: Optional[bool] = None
    slack_webhook_url: Optional[str] = Field(None, max_length=255)

    @field_validator("discord_webhook_url")
    @classmethod
    def _validate_discord(cls, v):
        if v is None or v == "":
            return v
        if not v.startswith("https://discord.com/api/webhooks/"):
            raise ValueError("디스코드 webhook URL은 https://discord.com/api/webhooks/ 로 시작해야 합니다.")
        return v

    @field_validator("slack_webhook_url")
    @classmethod
    def _validate_slack(cls, v):
        if v is None or v == "":
            return v
        if not v.startswith("https://hooks.slack.com/"):
            raise ValueError("슬랙 webhook URL은 https://hooks.slack.com/ 로 시작해야 합니다.")
        return v


@router.put("", summary="알림 채널 설정 수정")
def update_channels(
    body: AlertChannelsUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """webhook URL 등록 + 채널별 enable 토글.

    빈 문자열 ""을 webhook URL 로 보내면 등록 해제 + 자동 비활성화.
    """
    changed = False
    if body.telegram_enabled is not None:
        current_user.telegram_alerts_enabled = body.telegram_enabled
        changed = True

    if body.discord_webhook_url is not None:
        url = body.discord_webhook_url.strip() or None
        current_user.discord_webhook_url = url
        if url is None:
            current_user.discord_alerts_enabled = False
        changed = True
    if body.discord_enabled is not None:
        current_user.discord_alerts_enabled = body.discord_enabled
        changed = True

    if body.slack_webhook_url is not None:
        url = body.slack_webhook_url.strip() or None
        current_user.slack_webhook_url = url
        if url is None:
            current_user.slack_alerts_enabled = False
        changed = True
    if body.slack_enabled is not None:
        current_user.slack_alerts_enabled = body.slack_enabled
        changed = True

    if changed:
        db.commit()
        db.refresh(current_user)

    return {"ok": True, "channels": _serialize(current_user)}


@router.post("/test", summary="활성화된 모든 채널로 테스트 발송")
def test_channels(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """각 채널이 정상 작동하는지 즉시 검증.

    어드민 키 불필요 — 본인 채널만 테스트.
    """
    result = send_test_to_user(db, current_user.id)
    return {"ok": True, "result": result}
