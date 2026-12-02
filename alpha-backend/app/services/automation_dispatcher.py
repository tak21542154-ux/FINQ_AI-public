"""
CRM 자동화 디스패처
2026-05-25

주기적으로 실행되어:
1. lifecycle_engine에서 pending 액션 조회
2. 채널별로 메시지 발송
3. 터치포인트 기록
"""
from datetime import datetime, timezone
from app.services.lifecycle_engine import LifecycleEngine, _now, _aware
from app.services.license_service import days_left_kst
from app.models.crm import TouchpointChannel, TouchpointDirection, CustomerLifecycle
from app.db.database import SessionLocal
from jinja2 import Template
from typing import Optional
import logging
import os
import requests

logger = logging.getLogger(__name__)

# 텔레그램 봇 토큰
TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")


def send_telegram_message(chat_id: str, text: str) -> bool:
    """텔레그램 메시지 발송"""
    if not TELEGRAM_BOT_TOKEN:
        logger.warning("TELEGRAM_BOT_TOKEN not set")
        return False
    
    url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage"
    payload = {
        "chat_id": chat_id,
        "text": text,
        "parse_mode": "Markdown"
    }
    
    try:
        resp = requests.post(url, json=payload, timeout=10)
        resp.raise_for_status()
        return True
    except Exception as e:
        logger.error(f"Telegram send failed: {e}")
        return False


def send_sms(phone: str, message: str, *, dry_run: Optional[bool] = None) -> bool:
    """SMS 발송 — 알리고(Aligo) API. 미설정/ dry-run 시 False(성공 위장 금지).

    실제 전송 및 dry-run 판정은 multi_notification.send_sms_message 로 위임한다.
    반환은 하위호환을 위해 bool — status=="sent" 만 True(§178: planned 는 성공 아님).
    ENV: ALIGO_API_KEY, ALIGO_USER_ID, ALIGO_SENDER (발신번호).
    """
    from app.services.multi_notification import send_sms_message, DeliveryStatus
    res = send_sms_message(phone, message, dry_run=dry_run)
    if res["status"] != DeliveryStatus.SENT.value:
        logger.info("[SMS] 미발송 status=%s reason=%s (phone=%s)",
                    res["status"], res.get("reason"), phone)
    return res["status"] == DeliveryStatus.SENT.value


def send_email(email: str, subject: str, body: str, *, dry_run: Optional[bool] = None) -> bool:
    """이메일 발송 — SendGrid. 미설정/ dry-run 시 False(성공 위장 금지).

    multi_notification.send_email_message 로 위임. status=="sent" 만 True.
    """
    from app.services.multi_notification import send_email_message, DeliveryStatus
    html = (body or "").replace("\n", "<br>")
    res = send_email_message(email, subject, html, dry_run=dry_run)
    if res["status"] != DeliveryStatus.SENT.value:
        logger.info("[EMAIL] 미발송 status=%s reason=%s (email=%s)",
                    res["status"], res.get("reason"), email)
    return res["status"] == DeliveryStatus.SENT.value


# 템플릿 정의
TEMPLATES = {
    "renew_d7_sms": """
[핀큐AI] 라이센스가 {{days_left}}일 후 만료됩니다.
갱신 시 10% 할인 혜택을 놓치지 마세요!
👉 {{ renew_link }}
""",
    "renew_d3_telegram": """
🚨 **라이센스 만료 임박!**

{{name}}님의 라이센스가 **{{days_left}}일 후** 만료됩니다.

✅ 지금 갱신 시 혜택:
- 10% 조기갱신 할인
- 무료 1개월 연장

👉 [갱신하기]({{ renew_link }})
""",
    "renew_d1_call": """
내일 라이센스가 만료됩니다. 상담 전화 필요.
""",
    "churn_d7_comeback": """
[핀큐AI] {{name}}님, 그동안 잘 지내셨나요?
다시 돌아오신다면 특별 혜택을 준비했습니다.
👉 {{ comeback_link }}
""",
    "trial_d3_survey": """
{{name}}님, 3일간의 체험은 어떠셨나요?
간단한 설문에 참여하시면 추가 혜택을 드립니다.
👉 {{ survey_link }}
"""
}


def dispatch_automation_actions():
    """
    자동화 액션 배치 실행
    - 매 시간 실행 권장 (크론)
    """
    db = SessionLocal()
    engine = LifecycleEngine(db)
    
    try:
        pending = engine.get_pending_actions(limit=100)
        logger.info(f"Found {len(pending)} pending actions")
        
        for action_data in pending:
            user_id = action_data["user_id"]
            action_key = action_data["action"]
            
            # User 정보 조회
            from app.models.models import User, License
            user = db.query(User).filter(User.id == user_id).first()
            if not user:
                continue
            
            # 라이센스 정보
            license = db.query(License).filter(
                License.user_id == user_id
            ).order_by(License.end_date.desc()).first()
            
            # 템플릿 렌더링
            template_str = TEMPLATES.get(action_key, "")
            if not template_str:
                logger.warning(f"Template not found: {action_key}")
                continue
            
            # 템플릿이 "{{days_left}}일 후 만료" 로 고객에게 나간다 — 남은 일수는
            # `days_left_kst` 하나로만 센다(리마인더·앱 화면과 같은 자).
            days_left = days_left_kst(license.end_date) if (license and license.end_date) else 0
            template = Template(template_str)
            context = {
                "name": user.full_name or user.username,
                "days_left": days_left,
                "renew_link": "https://alphasystem.co.kr/renew",
                "comeback_link": "https://alphasystem.co.kr/comeback",
                "survey_link": "https://alphasystem.co.kr/survey"
            }
            message = template.render(**context)

            # 채널별 발송 — 실제 발송 결과만 success 로 기록(성공 위장 금지).
            success = False
            channel = TouchpointChannel.SYSTEM

            if "sms" in action_key:
                channel = TouchpointChannel.SMS
                # User엔 phone 이 없어 TrialRegistration 에서 조회
                phone = None
                try:
                    from app.models.models import TrialRegistration
                    tr = db.query(TrialRegistration).filter(
                        TrialRegistration.user_id == user_id
                    ).order_by(TrialRegistration.id.desc()).first()
                    phone = getattr(tr, "phone", None) if tr else None
                except Exception:
                    phone = None
                success = send_sms(phone, message)
                # SMS 미연동/전화번호 없으면 이메일로 폴백
                if not success and user.email:
                    channel = TouchpointChannel.EMAIL
                    success = send_email(user.email, "[핀큐AI] 라이센스 안내", message)

            elif "telegram" in action_key:
                if user.telegram_chat_id:
                    channel = TouchpointChannel.TELEGRAM
                    success = send_telegram_message(user.telegram_chat_id, message)
                elif user.email:  # 텔레그램 미등록 시 이메일 폴백
                    channel = TouchpointChannel.EMAIL
                    success = send_email(user.email, "[핀큐AI] 라이센스 안내", message)

            elif "call" in action_key:
                # 전화는 사람이 해야 하는 액션 — 관리자 텔레그램으로 '전화 필요' 알림.
                channel = TouchpointChannel.CALL
                admin_chat = os.getenv("TELEGRAM_ALERT_CHAT_ID", "")
                if admin_chat:
                    success = send_telegram_message(
                        admin_chat, f"📞 전화 상담 필요: user #{user_id} ({user.full_name or user.username})\n{message}"
                    )

            # 터치포인트 기록 — 발송 성공 시에만 '발송됨'으로 기록하고 next_action 클리어.
            lifecycle = db.query(CustomerLifecycle).filter(
                CustomerLifecycle.user_id == user_id
            ).first()
            if success:
                engine.log_touchpoint(
                    user_id=user_id,
                    channel=channel,
                    direction=TouchpointDirection.OUT,
                    content=message,
                    created_by="dispatcher",
                    metadata=f'{{"action_key": "{action_key}"}}'
                )
                if lifecycle:
                    lifecycle.next_action = None
                    lifecycle.next_action_at = None
                    db.commit()
            else:
                # 미발송 — 무한 재시도/로그 폭주 방지를 위해 다음 실행에서 재평가되도록
                # next_action_at 을 미래로 미룸(1일). 채널 미연동 상태를 정직하게 남김.
                logger.warning("[dispatch] user #%s action=%s 미발송(채널 미연동) — 24h 후 재시도", user_id, action_key)
                if lifecycle and lifecycle.next_action_at is not None:
                    from datetime import timedelta
                    lifecycle.next_action_at = _now() + timedelta(days=1)
                    db.commit()
        
        logger.info(f"Dispatch completed: {len(pending)} actions processed")
        return len(pending)

    except Exception as e:
        logger.error(f"Dispatch failed: {e}")
        return 0

    finally:
        db.close()


if __name__ == "__main__":
    # 테스트 실행 (datetime / CustomerLifecycle 는 모듈 상단에서 import 됨)
    dispatch_automation_actions()
