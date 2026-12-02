"""
cs_telegram_bot.py — 통합 CS 텔레그램 봇
- 텔레그램에서 고객 상담 메시지 수신/발송
- 어드민 통합 CS와 양방향 연동
- /broadcast 명령으로 전체 톡 발송
"""
import os
import json
import time
import httpx
import logging
from datetime import datetime
from pathlib import Path

logger = logging.getLogger(__name__)

# 2026-07 보안 리팩터: 토큰 하드코딩 폴백 제거 — env 로만 (미설정 시 발송 스킵)
BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")
ADMIN_CHAT_ID = os.getenv("TELEGRAM_ALERT_CHAT_ID", "")  # 토니

# 고객 DB (파일 기반 — 실서버에서는 SQLite/PostgreSQL)
CS_DATA_DIR = Path(__file__).parent.parent.parent / "data" / "cs"
CS_DATA_DIR.mkdir(parents=True, exist_ok=True)
CUSTOMERS_FILE = CS_DATA_DIR / "customers.json"
MESSAGES_FILE = CS_DATA_DIR / "messages.json"


def _load_json(path: Path) -> list:
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return []


def _save_json(path: Path, data: list):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def save_customer(user_id: str, name: str, channel: str = "telegram"):
    """고객 정보 저장/업데이트"""
    customers = _load_json(CUSTOMERS_FILE)
    existing = next((c for c in customers if c["id"] == user_id), None)
    if existing:
        existing["name"] = name
        existing["lastTime"] = datetime.now().strftime("%H:%M")
    else:
        customers.append({
            "id": user_id,
            "name": name,
            "channel": channel,
            "lastMessage": "",
            "lastTime": datetime.now().strftime("%H:%M"),
            "unread": 0,
            "createdAt": datetime.now().isoformat(),
        })
    _save_json(CUSTOMERS_FILE, customers)
    return customers


def save_message(user_id: str, user_name: str, content: str,
                 channel: str = "telegram", is_from_customer: bool = True):
    """메시지 저장"""
    messages = _load_json(MESSAGES_FILE)
    msg = {
        "id": str(len(messages) + 1),
        "channel": channel,
        "userId": user_id,
        "userName": user_name,
        "content": content,
        "timestamp": datetime.now().strftime("%H:%M"),
        "isFromCustomer": is_from_customer,
        "read": not is_from_customer,
        "createdAt": datetime.now().isoformat(),
    }
    messages.append(msg)
    _save_json(MESSAGES_FILE, messages)

    # 고객 lastMessage 업데이트
    customers = _load_json(CUSTOMERS_FILE)
    for c in customers:
        if c["id"] == user_id:
            c["lastMessage"] = content[:50]
            c["lastTime"] = msg["timestamp"]
            if is_from_customer:
                c["unread"] = c.get("unread", 0) + 1
    _save_json(CUSTOMERS_FILE, customers)

    return msg


def send_telegram_message(chat_id: str, text: str, parse_mode: str = "HTML") -> bool:
    """텔레그램 메시지 발송"""
    if not BOT_TOKEN or not chat_id:
        logger.warning("[CS Bot] TELEGRAM_BOT_TOKEN/chat_id 미설정 — 발송 스킵")
        return False
    url = f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage"
    payload = {
        "chat_id": chat_id,
        "text": text,
        "parse_mode": parse_mode,
        "disable_web_page_preview": True,
    }
    try:
        resp = httpx.post(url, json=payload, timeout=10)
        return resp.status_code == 200
    except Exception as e:
        logger.error(f"[CS Bot] 발송 실패: {e}")
        return False


def reply_to_customer(user_id: str, message: str) -> bool:
    """어드민에서 고객에게 답장"""
    # 메시지 저장
    save_message(user_id, "관리자", message, "telegram", is_from_customer=False)
    # 텔레그램 발송
    return send_telegram_message(user_id, message)


def broadcast_message(message: str, channel: str = "all") -> dict:
    """전체 고객에게 메시지 발송"""
    customers = _load_json(CUSTOMERS_FILE)
    if channel != "all":
        customers = [c for c in customers if c["channel"] == channel]

    sent = 0
    failed = 0
    for c in customers:
        if c["channel"] == "telegram":
            ok = send_telegram_message(c["id"], message)
            if ok:
                sent += 1
                save_message(c["id"], "관리자", message, "telegram", is_from_customer=False)
            else:
                failed += 1
        elif c["channel"] == "navertalk":
            ok = send_navertalk_message(c["id"], message)
            if ok:
                sent += 1
                save_message(c["id"], "관리자", message, "navertalk", is_from_customer=False)
            else:
                failed += 1

    return {"sent": sent, "failed": failed, "total": len(customers)}


def send_navertalk_message(user_id: str, text: str) -> bool:
    """네이버 톡톡 메시지 발송"""
    try:
        secrets_path = Path(__file__).parent.parent.parent.parent / ".secrets" / "naver_talk.json"
        if not secrets_path.exists():
            logger.warning("[CS Bot] 네이버 톡톡 설정 없음")
            return False

        config = json.loads(secrets_path.read_text())
        auth_key = config.get("authorization", "")
        if not auth_key:
            return False

        url = "https://gw.talk.naver.com/chatbot/v1/event"
        headers = {
            "Content-Type": "application/json",
            "Authorization": auth_key,
        }
        payload = {
            "event": "send",
            "user": user_id,
            "textContent": {"text": text},
        }
        resp = httpx.post(url, json=payload, headers=headers, timeout=10)
        return resp.status_code == 200
    except Exception as e:
        logger.error(f"[CS Bot] 톡톡 발송 실패: {e}")
        return False


def notify_admin_new_message(user_name: str, content: str, channel: str):
    """새 고객 메시지 → 토니에게 알림"""
    channel_icon = {"navertalk": "💚", "telegram": "✈️", "web": "💬"}.get(channel, "📩")
    msg = (
        f"📨 <b>새 고객 상담</b>\n"
        f"{'─' * 20}\n"
        f"{channel_icon} 채널: {channel}\n"
        f"👤 고객: {user_name}\n"
        f"💬 내용: {content}\n"
        f"{'─' * 20}\n"
        f"어드민 → 💬 통합 CS에서 답장하세요"
    )
    send_telegram_message(ADMIN_CHAT_ID, msg)


# API 엔드포인트용 함수들
def get_customers() -> list:
    return _load_json(CUSTOMERS_FILE)


def get_messages(user_id: str = None) -> list:
    messages = _load_json(MESSAGES_FILE)
    if user_id:
        messages = [m for m in messages if m["userId"] == user_id]
    return messages


def mark_read(user_id: str):
    """읽음 처리"""
    customers = _load_json(CUSTOMERS_FILE)
    for c in customers:
        if c["id"] == user_id:
            c["unread"] = 0
    _save_json(CUSTOMERS_FILE, customers)

    messages = _load_json(MESSAGES_FILE)
    for m in messages:
        if m["userId"] == user_id:
            m["read"] = True
    _save_json(MESSAGES_FILE, messages)


# ─────────────────────────────────────────────
# 하루 1회 환영 메시지 체크
# ─────────────────────────────────────────────
GREETED_FILE = CS_DATA_DIR / "greeted_today.json"

def has_greeted_today(user_id: str) -> bool:
    """오늘 이미 환영 메시지 보냈는지 확인"""
    today = datetime.now().strftime("%Y-%m-%d")
    data = {}
    if GREETED_FILE.exists():
        data = json.loads(GREETED_FILE.read_text())
    return data.get(user_id) == today

def mark_greeted(user_id: str):
    """환영 메시지 발송 기록"""
    today = datetime.now().strftime("%Y-%m-%d")
    data = {}
    if GREETED_FILE.exists():
        data = json.loads(GREETED_FILE.read_text())
    data[user_id] = today
    GREETED_FILE.write_text(json.dumps(data, ensure_ascii=False))


def get_naver_nickname(user_id: str) -> str:
    """네이버 톡톡 사용자 닉네임 조회"""
    try:
        secrets_path = Path(__file__).parent.parent.parent.parent / ".secrets" / "naver_talk.json"
        if not secrets_path.exists():
            return f"톡톡_{user_id[:6]}"
        config = json.loads(secrets_path.read_text())
        auth_key = config.get("authorization", "")
        if not auth_key:
            return f"톡톡_{user_id[:6]}"

        url = "https://gw.talk.naver.com/chatbot/v1/user/profile"
        headers = {"Authorization": auth_key, "Content-Type": "application/json"}
        res = httpx.post(url, json={"user": user_id}, headers=headers, timeout=5)
        if res.status_code == 200:
            data = res.json()
            nickname = data.get("nickname", "")
            if nickname:
                return nickname
    except Exception:
        pass
    return f"톡톡_{user_id[:6]}"


# ── 카카오톡 개인 메시지 발송 (1:1 대화방) ──────────────────────────

def send_kakao_personal_message(user_id: str, text: str) -> bool:
    """카카오톡 1:1 대화방 개인 메시지 발송
    
    알림톡이 불가하므로 카카오 채널 메시지 API를 사용.
    사람이 보내는 것처럼 개인톡 발송.
    
    필요: .secrets/kakao.json에 access_token 설정
    """
    try:
        secrets_path = Path(__file__).parent.parent.parent.parent / ".secrets" / "kakao.json"
        if not secrets_path.exists():
            logger.warning("[CS Bot] 카카오 설정 없음 — .secrets/kakao.json 필요")
            return False

        config = json.loads(secrets_path.read_text())
        access_token = config.get("access_token", "")
        if not access_token:
            logger.warning("[CS Bot] 카카오 access_token 없음")
            return False

        # 카카오 채널 1:1 메시지 발송 API
        url = "https://kapi.kakao.com/v1/api/talk/channels/message"
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {access_token}",
        }
        payload = {
            "receiver_uuids": json.dumps([user_id]),
            "template_object": json.dumps({
                "object_type": "text",
                "text": text,
                "link": {
                    "web_url": "https://한국ai투자센터.com",
                    "mobile_web_url": "https://한국ai투자센터.com",
                },
                "button_title": "자세히 보기",
            }),
        }
        resp = httpx.post(url, json=payload, headers=headers, timeout=10)
        if resp.status_code == 200:
            logger.info(f"[CS Bot] 카카오 개인톡 발송 성공: {user_id}")
            return True
        else:
            logger.warning(f"[CS Bot] 카카오 발송 실패: {resp.status_code} {resp.text}")
            return False
    except Exception as e:
        logger.error(f"[CS Bot] 카카오 발송 오류: {e}")
        return False


def send_kakao_channel_message(text: str, user_ids: list = None) -> dict:
    """카카오 채널 1:1 대화방 일괄 메시지 발송
    
    user_ids가 None이면 전체 카카오 고객에게 발송.
    사람이 보내는 것처럼 1명씩 순차 발송 (스팸 차단 방지).
    """
    if user_ids is None:
        customers = _load_json(CUSTOMERS_FILE)
        user_ids = [c["id"] for c in customers if c.get("channel") == "kakao"]

    sent = 0
    failed = 0
    for uid in user_ids:
        ok = send_kakao_personal_message(uid, text)
        if ok:
            sent += 1
            save_message(uid, "관리자", text, "kakao", is_from_customer=False)
        else:
            failed += 1
        # 스팸 방지: 1명당 2초 간격 (사람이 보내는 것처럼)
        time.sleep(2)

    return {"sent": sent, "failed": failed, "total": len(user_ids)}


def send_navertalk_broadcast(text: str, user_ids: list = None) -> dict:
    """네이버 톡톡 일괄 선톡 발송
    
    기존 대화한 고객에게 일괄 메시지 발송.
    1명당 1초 간격 (스팸 방지).
    """
    if user_ids is None:
        customers = _load_json(CUSTOMERS_FILE)
        user_ids = [c["id"] for c in customers if c.get("channel") == "navertalk"]

    sent = 0
    failed = 0
    for uid in user_ids:
        ok = send_navertalk_message(uid, text)
        if ok:
            sent += 1
            save_message(uid, "관리자", text, "navertalk", is_from_customer=False)
        else:
            failed += 1
        time.sleep(1)

    return {"sent": sent, "failed": failed, "total": len(user_ids)}
