"""
CS 라우터 — 통합 고객 상담 API
어드민 웹 + 텔레그램 봇 + 네이버 톡톡 연동
"""
from fastapi import APIRouter, Body, Depends
from pydantic import BaseModel
from app.api.deps import get_current_admin
from app.models.models import User
from app.services.cs_telegram_bot import (
    get_customers, get_messages, reply_to_customer,
    broadcast_message, mark_read, save_customer, save_message,
    notify_admin_new_message
)

router = APIRouter(prefix="/api/cs", tags=["Customer Service"])


class ReplyRequest(BaseModel):
    user_id: str
    message: str


class BroadcastRequest(BaseModel):
    message: str
    channel: str = "all"


@router.get("/customers")
def list_customers(_admin: User = Depends(get_current_admin)):
    return get_customers()


@router.get("/messages")
def list_messages(user_id: str = None, _admin: User = Depends(get_current_admin)):
    return get_messages(user_id)


@router.post("/reply")
def send_reply(req: ReplyRequest, _admin: User = Depends(get_current_admin)):
    ok = reply_to_customer(req.user_id, req.message)
    return {"ok": ok}


@router.post("/broadcast")
def send_broadcast(req: BroadcastRequest, _admin: User = Depends(get_current_admin)):
    result = broadcast_message(req.message, req.channel)
    return result


@router.post("/read/{user_id}")
def read_messages(user_id: str, _admin: User = Depends(get_current_admin)):
    mark_read(user_id)
    return {"ok": True}


@router.post("/webhook/telegram")
def telegram_webhook(update: dict = Body(...)):
    msg = update.get("message", {})
    if not msg:
        return {"ok": True}
    user = msg.get("from", {})
    user_id = str(user.get("id", ""))
    user_name = (user.get("first_name", "") + " " + user.get("last_name", "")).strip() or f"User_{user_id}"
    text = msg.get("text", "")
    if not text or not user_id:
        return {"ok": True}
    save_customer(user_id, user_name, "telegram")
    save_message(user_id, user_name, text, "telegram", is_from_customer=True)
    notify_admin_new_message(user_name, text, "telegram")
    return {"ok": True}


@router.post("/webhook/navertalk")
def navertalk_webhook(event: dict = Body(...)):
    from app.services.cs_telegram_bot import (
        has_greeted_today, mark_greeted, get_naver_nickname
    )
    event_type = event.get("event", "")
    user_id = event.get("user", "")

    if event_type == "send":
        text = event.get("textContent", {}).get("text", "")
        if text and user_id:
            # 닉네임 조회
            nickname = get_naver_nickname(user_id)
            save_customer(user_id, nickname, "navertalk")
            save_message(user_id, nickname, text, "navertalk", is_from_customer=True)
            notify_admin_new_message(nickname, text, "navertalk")

            # 하루 1회만 환영 메시지 (첫 메시지에만)
            if not has_greeted_today(user_id):
                mark_greeted(user_id)
                return {
                    "event": "send",
                    "textContent": {
                        "text": f"안녕하세요, {nickname}님! 핀큐AI입니다.\n담당자가 곧 답변드리겠습니다. 😊"
                    }
                }

    elif event_type == "open" and user_id:
        nickname = get_naver_nickname(user_id)
        save_customer(user_id, nickname, "navertalk")

    # 이미 인사했거나 open 이벤트 → 자동 응답 없음
    return {"result": "success"}


@router.post("/broadcast")
def broadcast_to_customers(
    body: dict = Body(...),
    _admin: User = Depends(get_current_admin),
):
    """어드민에서 전체/채널별 일괄 메시지 발송
    
    body: {
        "message": "발송할 메시지",
        "channel": "all" | "telegram" | "navertalk" | "kakao",
        "user_ids": ["id1", "id2"]  # 선택 — 없으면 전체
    }
    """
    from ..services.cs_telegram_bot import (
        broadcast_message, send_navertalk_broadcast
    )

    message = body.get("message", "")
    channel = body.get("channel", "all")
    user_ids = body.get("user_ids")

    if not message:
        return {"error": "메시지를 입력하세요"}

    if channel == "navertalk":
        result = send_navertalk_broadcast(message, user_ids)
    elif channel == "kakao":
        from ..services.kakao_sender import send_kakao_sync
        result = send_kakao_sync(message, max_users=50)
    else:
        result = broadcast_message(message, channel)

    return {"ok": True, "channel": channel, **result}


# ── AI 리포트 저장/조회 ──

_ai_reports = {}  # 메모리 캐시

@router.post("/ai/report")
def save_ai_report(body: dict = Body(...)):
    """AI 리포트 저장 (ai_stock_reporter.py에서 호출)"""
    date = body.get("date", "")
    _ai_reports[date] = body
    _ai_reports["latest"] = body
    return {"ok": True, "date": date}


@router.get("/ai/report")
def get_ai_report():
    """최신 AI 리포트 조회"""
    if "latest" in _ai_reports:
        return _ai_reports["latest"]
    return {"signals": [], "market": {}, "updated": "대기 중"}
