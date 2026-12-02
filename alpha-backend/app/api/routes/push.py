"""
FCM 푸시 알림 API 라우터
- POST /api/push/register  — 디바이스 토큰 등록
- POST /api/push/send      — 관리자 푸시 발송
- POST /api/push/topic     — 토픽 구독/해제
"""
import logging

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional

from app.db.database import get_db
from app.api.deps import get_current_user, get_current_admin
from app.models.models import User, DeviceToken, PushPreference
from app.services import firebase_service

router = APIRouter(prefix="/api/push", tags=["푸시 알림"])

logger = logging.getLogger(__name__)


# ── v9.4: 카테고리 토글 ───────────────────────────────────────────────────
# 2026-09-19: 종전에는 아래 `_user_prefs`(프로세스 메모리)뿐이라, 배포·재시작 뒤
# 고객이 «끈» 알림이 말없이 다시 켜졌다. 이제 `push_preferences` 표가 정본이고
# `_user_prefs` 는 그 앞의 사본이다(DB 를 못 읽는 회에 종전 동작으로 물러난다).
DEFAULT_PREFS = {
    "execution": True,
    "target": True,
    "stop_loss": True,
    "system": True,
    "signal": True,
}
_user_prefs: dict[int, dict] = {}


def _load_prefs_from_db(user_id: int, db: Optional[Session] = None) -> Optional[dict]:
    """저장된 토글. 행이 없으면 `{}`, **읽지 못했으면 `None`**(빈 것과 구분한다)."""
    own = db is None
    session = db
    try:
        if own:
            from app.db.database import SessionLocal
            session = SessionLocal()
        rows = (
            session.query(PushPreference.category, PushPreference.enabled)
            .filter(PushPreference.user_id == user_id)
            .all()
        )
        return {c: bool(e) for (c, e) in rows if c in DEFAULT_PREFS}
    except Exception as exc:  # noqa: BLE001 — 설정을 못 읽는다고 알림을 죽이지 않는다
        logger.warning("[push] 토글 조회 실패(메모리 사본으로 물러난다) user=%s: %s", user_id, exc)
        if not own and session is not None:
            try:  # 빌려 쓴 세션을 깨진 채로 돌려주지 않는다
                session.rollback()
            except Exception:  # noqa: BLE001
                pass
        return None
    finally:
        if own and session is not None:
            try:
                session.close()
            except Exception:  # noqa: BLE001
                pass


def get_user_push_prefs(user_id: int, db: Optional[Session] = None) -> dict:
    """그 고객의 카테고리 토글. 저장된 것이 없으면 이 프로세스의 사본 → 기본값 순."""
    stored = _load_prefs_from_db(user_id, db)
    if not stored:  # 행이 없거나(=끈 적 없음) 못 읽었다 — 종전 자리로 물러난다
        return dict(_user_prefs.get(user_id, DEFAULT_PREFS))
    prefs = dict(DEFAULT_PREFS)
    prefs.update(stored)
    return prefs


def save_user_push_prefs(user_id: int, prefs: dict, db: Session) -> None:
    """토글을 표에 적는다. **실패하면 올린다** — 안 적힌 것을 「저장됨」 이라 하지 않는다."""
    rows = {
        r.category: r
        for r in db.query(PushPreference).filter(PushPreference.user_id == user_id).all()
    }
    for category, enabled in prefs.items():
        if category not in DEFAULT_PREFS:
            continue
        row = rows.get(category)
        if row is None:
            db.add(PushPreference(user_id=user_id, category=category, enabled=bool(enabled)))
        elif bool(row.enabled) != bool(enabled):
            row.enabled = bool(enabled)
    db.commit()
    _user_prefs[user_id] = dict(prefs)  # 앞의 사본도 같이 맞춘다


def is_category_enabled(user_id: int, category: str, db: Optional[Session] = None) -> bool:
    """`db` 를 주면 그 세션으로 읽는다(없으면 새로 연다)."""
    return get_user_push_prefs(user_id, db).get(category, True)


# ── 스키마 ────────────────────────────────────────────────────────────────────

class TokenRegisterRequest(BaseModel):
    token: str
    platform: Optional[str] = "unknown"  # ios / android / web


class TokenRegisterResponse(BaseModel):
    success: bool
    message: str


class PushSendRequest(BaseModel):
    """관리자: 특정 유저 또는 토큰 직접 지정 발송"""
    token: Optional[str] = None          # 직접 토큰 지정
    user_id: Optional[int] = None        # 특정 유저에게 발송
    broadcast: Optional[bool] = False    # 전체 발송 (토픽 all_users 사용)
    title: str
    body: str
    data: Optional[dict] = None
    image_url: Optional[str] = None


class PushSendResponse(BaseModel):
    success: bool
    sent: int
    failed: int
    detail: Optional[str] = None


class TopicRequest(BaseModel):
    topic: str                           # 예: "strategy_alert", "kospi_update"
    action: str = "subscribe"            # subscribe | unsubscribe


class TopicResponse(BaseModel):
    success: bool
    topic: str
    action: str
    message: str


# ── 엔드포인트 ────────────────────────────────────────────────────────────────

@router.post("/register", response_model=TokenRegisterResponse, summary="디바이스 토큰 등록")
def register_device_token(
    data: TokenRegisterRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    현재 로그인 사용자의 FCM 디바이스 토큰을 등록합니다.
    이미 등록된 토큰이면 플랫폼 정보를 갱신하고 활성화합니다.
    """
    existing = db.query(DeviceToken).filter(DeviceToken.token == data.token).first()

    if existing:
        # 다른 사용자의 토큰이면 재귀속
        existing.user_id = current_user.id
        existing.platform = data.platform
        existing.is_active = True
        db.commit()
        return {"success": True, "message": "토큰이 갱신되었습니다."}

    new_token = DeviceToken(
        user_id=current_user.id,
        token=data.token,
        platform=data.platform,
        is_active=True,
    )
    db.add(new_token)
    db.commit()
    return {"success": True, "message": "디바이스 토큰이 등록되었습니다."}


@router.post("/send", response_model=PushSendResponse, summary="관리자 푸시 발송")
def send_push_notification(
    data: PushSendRequest,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    """
    관리자 전용: 푸시 알림 발송

    - `token` 지정: 해당 토큰으로 단건 발송
    - `user_id` 지정: 해당 유저의 모든 활성 토큰에 발송
    - `broadcast=true`: 전체 사용자(all_users 토픽)에 발송
    """
    # 1. 직접 토큰 발송
    if data.token:
        result = firebase_service.send_push(
            token=data.token,
            title=data.title,
            body=data.body,
            data=data.data,
            image_url=data.image_url,
        )
        return PushSendResponse(
            success=result["success"],
            sent=1 if result["success"] else 0,
            failed=0 if result["success"] else 1,
            detail=result.get("error"),
        )

    # 2. 전체 브로드캐스트 (토픽)
    if data.broadcast:
        result = firebase_service.send_topic_push(
            topic="all_users",
            title=data.title,
            body=data.body,
            data=data.data,
            image_url=data.image_url,
        )
        return PushSendResponse(
            success=result["success"],
            sent=1 if result["success"] else 0,
            failed=0,
            detail=result.get("error"),
        )

    # 3. 특정 유저 발송
    if data.user_id:
        device_tokens = (
            db.query(DeviceToken)
            .filter(
                DeviceToken.user_id == data.user_id,
                DeviceToken.is_active == True,
            )
            .all()
        )
        if not device_tokens:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="해당 유저의 등록된 디바이스 토큰이 없습니다.",
            )
        tokens = [dt.token for dt in device_tokens]
        result = firebase_service.send_batch_push(
            tokens=tokens,
            title=data.title,
            body=data.body,
            data=data.data,
            image_url=data.image_url,
        )
        return PushSendResponse(
            success=result["success_count"] > 0,
            sent=result["success_count"],
            failed=result["failure_count"],
            detail=result.get("error"),
        )

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="token, user_id, 또는 broadcast=true 중 하나를 지정해야 합니다.",
    )


@router.post("/topic", response_model=TopicResponse, summary="토픽 구독/해제")
def manage_topic_subscription(
    data: TopicRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    현재 사용자의 모든 활성 디바이스를 특정 토픽에 구독 또는 해제합니다.

    - action: "subscribe" | "unsubscribe"
    - 예시 토픽: strategy_alert, kospi_update, all_users
    """
    device_tokens = (
        db.query(DeviceToken)
        .filter(
            DeviceToken.user_id == current_user.id,
            DeviceToken.is_active == True,
        )
        .all()
    )

    if not device_tokens:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="등록된 디바이스 토큰이 없습니다. 먼저 /api/push/register로 토큰을 등록하세요.",
        )

    tokens = [dt.token for dt in device_tokens]

    if data.action == "subscribe":
        result = firebase_service.subscribe_to_topic(tokens, data.topic)
        message = f"토픽 '{data.topic}' 구독 완료 (성공: {result.get('success_count', 0)})"
    elif data.action == "unsubscribe":
        result = firebase_service.unsubscribe_from_topic(tokens, data.topic)
        message = f"토픽 '{data.topic}' 구독 해제 완료 (성공: {result.get('success_count', 0)})"
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="action은 'subscribe' 또는 'unsubscribe'이어야 합니다.",
        )

    if not result.get("success"):
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=result.get("error", "토픽 처리 실패"),
        )

    return TopicResponse(
        success=True,
        topic=data.topic,
        action=data.action,
        message=message,
    )


# ── v9.4 카테고리 선호도 + 활성 토큰 조회 ───────────────────────────────

@router.get("/preferences", summary="본인 푸시 카테고리 토글 조회")
def get_push_preferences(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return {
        "categories": get_user_push_prefs(current_user.id, db),
        "available": list(DEFAULT_PREFS.keys()),
    }


class PrefsRequest(BaseModel):
    categories: dict


@router.put("/preferences", summary="본인 푸시 카테고리 토글 저장")
def set_push_preferences(
    data: PrefsRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """카테고리: execution / target / stop_loss / system / signal

    ★재시작해도 남는다★ 표(`push_preferences`)에 적는다 — 여태 프로세스 메모리뿐이라
    배포·재시작 뒤 고객이 끈 알림이 말없이 다시 켜졌다.
    """
    prefs = dict(DEFAULT_PREFS)
    for k, v in data.categories.items():
        if k in DEFAULT_PREFS:
            prefs[k] = bool(v)
    try:
        save_user_push_prefs(current_user.id, prefs, db)
    except Exception as exc:  # noqa: BLE001 — §178: 안 적힌 것을 「저장됨」 이라 하지 않는다
        try:
            db.rollback()
        except Exception:  # noqa: BLE001
            pass
        logger.error("[push] 토글 저장 실패 user=%s: %s", current_user.id, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="알림 설정을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.",
        )
    return {"saved": True, "categories": prefs}


@router.get("/my-tokens", summary="본인 등록된 디바이스 토큰 (마스킹)")
def list_my_tokens(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = (
        db.query(DeviceToken)
        .filter(DeviceToken.user_id == current_user.id, DeviceToken.is_active == True)
        .all()
    )
    return {
        "count": len(rows),
        "tokens": [
            {
                "id": dt.id,
                "platform": dt.platform,
                "token_masked": (dt.token[:20] + "..." + dt.token[-6:]) if len(dt.token) > 30 else dt.token,
                "is_active": dt.is_active,
                "created_at": dt.created_at.isoformat() if dt.created_at else None,
            }
            for dt in rows
        ],
    }
