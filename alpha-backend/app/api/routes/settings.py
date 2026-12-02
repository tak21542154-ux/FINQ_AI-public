"""
사용자 환경설정 API 라우터

GET  /api/settings  — 현재 설정 조회
PUT  /api/settings  — 설정 저장 (전체 교체)
"""
import json
import logging
from typing import Any, Dict, Optional

from fastapi import APIRouter, Body, Depends, HTTPException
from pydantic import BaseModel, field_validator
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.models import User, UserSettings

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/settings", tags=["환경설정"])


class SettingsPayload(BaseModel):
    """환경설정 전체 페이로드 (프론트에서 보내는 그대로 저장)"""
    maxBuyTotal: Optional[str] = ""
    maxBuyPerStock: Optional[str] = ""
    maxBuyCount: Optional[str] = ""
    defaultBuyRatio: Optional[str] = "-5%"
    defaultMultiplier: Optional[str] = "4배수"
    defaultRound: Optional[str] = "4차"
    consecutiveBuyBlock: Optional[bool] = False
    consecutiveBlockCount: Optional[str] = "2"
    aiMode: Optional[str] = "정지"
    recommendLimit: Optional[str] = "10"
    strategyMode: Optional[str] = "정지"
    autoStart: Optional[bool] = True
    autoPause: Optional[bool] = False
    logEnabled: Optional[bool] = True
    alarmSound: Optional[str] = "소리"
    orderConfirm: Optional[bool] = True
    roundSettings: Optional[list] = None
    theme: Optional[str] = "다크"
    lang: Optional[str] = "한국어"
    fontMode: Optional[str] = "선명"
    autoSave: Optional[bool] = True
    nextTradeEnabled: Optional[bool] = False
    nextTradeHours: Optional[str] = "08:00~20:00"

    stopLoss: Optional[float] = None

    @field_validator("stopLoss")
    @classmethod
    def stop_loss_must_be_non_negative(cls, v):
        """손절선은 0 이상이어야 한다."""
        if v is not None and v < 0:
            raise ValueError("손절선(stopLoss)은 0 이상이어야 합니다.")
        return v

    class Config:
        extra = "allow"


# ──────────────────────────────────────────────────────────────────────────────
# `roundSettings` — ★한 칸짜리 덮어쓰기가 다른 기기의 회차를 지우던 자리★
#
# 이 레코드 하나를 PC(`alpha-desktop`)·폰(`alpha-mobile`)·웹(`alpha-web-trading`)
# 셋이 같이 쓴다. 그런데 셋이 아는 범위가 다르다 ::
#   · 폰·PC : `roundSettings` 의 ★1차 한 칸만★ 보낸다
#     (`alpha-mobile/src/lib/settingsSync.ts` `toServerCommon` ·
#      `alpha-desktop/src/lib/settingsSync.ts` 의 같은 함수 — 둘 다
#      `{ '1차': {…여섯 칸} }` 한 개를 만든다)
#   · 웹    : 1차~10차 열 칸을 보내고, 그 안에 PC·폰이 모르는 네 칸
#     (`holdQtyPct`·`holdLine`·`complete`·`repeatMode`)을 같이 싣는다
#     (`alpha-web-trading/src/lib/settingsBridge.ts` `roundsToServer`)
# PATCH 가 ⟪맨 위 한 깊이⟫ 만 병합하면 폰이 한 번 저장할 때마다 `roundSettings`
# 칸이 통째로 `{ '1차': … }` 로 바뀌어 ★웹이 맞춰 둔 2차~10차가 사라지고★,
# 1차 안의 웹 전용 네 칸도 같이 사라졌다. 그래서 이 칸만 ★두 깊이★ 로 병합한다
# — 회차 키(`N차`)끼리 얹고, 같은 회차 안에서는 칸 이름끼리 얹는다.
# ★보낸 칸은 언제나 이긴다★ — 병합은 ⟪안 보낸 칸을 지키는 것⟫ 까지만 한다.


def _merge_round_settings(existing: Any, incoming: Any) -> Any:
    """`roundSettings` 를 회차 키·칸 이름 두 깊이로 병합한다.

    꼴이 병합할 수 없는 값(`None`·문자열·수 등)이면 보낸 값을 그대로 쓴다 —
    서버가 꼴을 지어내 고치지 않는다(§178).
    """
    if not isinstance(incoming, dict):
        return incoming

    # 옛 웹이 `PUT` 으로 적어 둔 ★배열★ 레코드도 같은 회차를 가리킨다 —
    # 웹 자신이 쓰는 대응(`settingsBridge.roundsFromServer`: 인덱스 i → `{i+1}차`)
    # 그대로 키를 붙여 읽는다. 지어낸 대응이 아니다.
    if isinstance(existing, list):
        existing = {
            f"{i + 1}차": item for i, item in enumerate(existing) if isinstance(item, dict)
        }
    if not isinstance(existing, dict):
        return incoming

    merged: Dict[str, Any] = dict(existing)
    for round_key, round_value in incoming.items():
        previous = merged.get(round_key)
        if isinstance(previous, dict) and isinstance(round_value, dict):
            nested = dict(previous)
            nested.update(round_value)
            merged[round_key] = nested
        else:
            merged[round_key] = round_value
    return merged


@router.get("", summary="환경설정 조회")
def get_settings(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """현재 사용자의 환경설정을 조회한다. 설정이 없으면 빈 dict를 반환한다."""
    user_settings = db.query(UserSettings).filter(
        UserSettings.user_id == current_user.id
    ).first()

    if not user_settings or not user_settings.data:
        return {}

    try:
        return json.loads(user_settings.data) if isinstance(user_settings.data, str) else user_settings.data
    except (json.JSONDecodeError, TypeError):
        return {}


@router.patch("", summary="환경설정 부분 업데이트")
def patch_settings(
    payload: Dict[str, Any] = Body(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """환경설정을 부분 업데이트한다. 전달된 필드만 변경하고 나머지는 유지한다."""
    user_settings = db.query(UserSettings).filter(
        UserSettings.user_id == current_user.id
    ).first()

    # 기존 설정 로드
    if user_settings and user_settings.data:
        try:
            existing = json.loads(user_settings.data) if isinstance(user_settings.data, str) else user_settings.data
        except (json.JSONDecodeError, TypeError):
            existing = {}
    else:
        existing = {}

    # stopLoss 음수 검증 (PATCH도 동일 규칙 적용)
    if "stopLoss" in payload and payload["stopLoss"] is not None and payload["stopLoss"] < 0:
        raise HTTPException(status_code=422, detail="손절선(stopLoss)은 0 이상이어야 합니다.")

    # 부분 병합 — `roundSettings` 만 두 깊이로 얹는다(위 주석 참고).
    incoming = dict(payload)
    if "roundSettings" in incoming:
        incoming["roundSettings"] = _merge_round_settings(
            existing.get("roundSettings"), incoming["roundSettings"]
        )
    existing.update(incoming)
    data_json = json.dumps(existing, ensure_ascii=False)

    if user_settings:
        user_settings.data = data_json
    else:
        user_settings = UserSettings(user_id=current_user.id, data=data_json)
        db.add(user_settings)

    db.commit()
    logger.info(f"[Settings] 사용자 #{current_user.id} 환경설정 부분 업데이트 완료 — 키: {list(payload.keys())}")
    return {"status": "ok", "message": "설정이 업데이트되었습니다."}


@router.put("", summary="환경설정 저장")
def save_settings(
    payload: SettingsPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """환경설정을 전체 교체 방식으로 저장한다."""
    # Pydantic v2: model_dump()은 선언된 필드만 반환하므로 extra 필드를 별도 병합
    data_dict = {**payload.model_dump(), **(payload.model_extra or {})}
    data_json = json.dumps(data_dict, ensure_ascii=False)

    user_settings = db.query(UserSettings).filter(
        UserSettings.user_id == current_user.id
    ).first()

    if user_settings:
        user_settings.data = data_json
    else:
        user_settings = UserSettings(
            user_id=current_user.id,
            data=data_json,
        )
        db.add(user_settings)

    db.commit()
    logger.info(f"[Settings] 사용자 #{current_user.id} 환경설정 저장 완료")
    return {"status": "ok", "message": "설정이 저장되었습니다."}
