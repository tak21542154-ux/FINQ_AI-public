"""
멀티 알림 시스템 - Discord/Slack/Kakao 통합
2026-05-25

기능:
1. 통합 알림 발송 (텔레그램, 디스코드, 슬랙, 카카오)
2. 채널별 우선순위 라우팅
3. 알림 템플릿 시스템
4. 발송 이력 및 재시도
"""
import os
import aiohttp
import json
from typing import Dict, List, Optional
from enum import Enum
from dataclasses import dataclass
import logging
from datetime import datetime, timezone

logger = logging.getLogger(__name__)


def _utcnow() -> datetime:
    """tz-aware(UTC) 현재시각 — 절대규칙 5(datetime tz-aware)."""
    return datetime.now(timezone.utc)


class NotificationChannel(str, Enum):
    """알림 채널"""
    TELEGRAM = "telegram"
    DISCORD = "discord"
    SLACK = "slack"
    KAKAO = "kakao"
    EMAIL = "email"
    SMS = "sms"


class NotificationPriority(str, Enum):
    """알림 우선순위"""
    LOW = "low"
    NORMAL = "normal"
    HIGH = "high"
    URGENT = "urgent"


@dataclass
class NotificationConfig:
    """알림 설정"""
    # API 키들
    telegram_bot_token: str = os.getenv("TELEGRAM_BOT_TOKEN", "")
    discord_webhook_url: str = os.getenv("DISCORD_WEBHOOK_URL", "")
    slack_webhook_url: str = os.getenv("SLACK_WEBHOOK_URL", "")
    kakao_api_key: str = os.getenv("KAKAO_API_KEY", "")
    
    # 재시도 설정
    max_retries: int = 3
    retry_delay: int = 5  # 초


class MultiChannelNotifier:
    """멀티 채널 알림 발송기"""
    
    def __init__(self, config: NotificationConfig = None):
        self.config = config or NotificationConfig()
    
    async def send(
        self, 
        channels: List[NotificationChannel],
        recipient: str,  # 사용자 ID, 채널 ID, 이메일 등
        message: str,
        title: Optional[str] = None,
        priority: NotificationPriority = NotificationPriority.NORMAL,
        metadata: Optional[Dict] = None
    ) -> Dict[NotificationChannel, bool]:
        """
        멀티 채널 알림 발송
        
        Args:
            channels: 발송할 채널 리스트
            recipient: 수신자 (채널별로 다름)
            message: 메시지 내용
            title: 제목 (선택)
            priority: 우선순위
            metadata: 추가 정보 (버튼, 이미지 등)
        
        Returns:
            {TELEGRAM: True, DISCORD: False, ...}
        """
        results = {}
        
        for channel in channels:
            try:
                if channel == NotificationChannel.TELEGRAM:
                    success = await self._send_telegram(recipient, message, title, metadata)
                elif channel == NotificationChannel.DISCORD:
                    success = await self._send_discord(recipient, message, title, metadata)
                elif channel == NotificationChannel.SLACK:
                    success = await self._send_slack(recipient, message, title, metadata)
                elif channel == NotificationChannel.KAKAO:
                    success = await self._send_kakao(recipient, message, title, metadata)
                else:
                    success = False
                
                results[channel] = success
                
                if success:
                    logger.info(f"알림 발송 성공: {channel.value} → {recipient}")
                else:
                    logger.warning(f"알림 발송 실패: {channel.value} → {recipient}")
            
            except Exception as e:
                logger.error(f"알림 발송 오류: {channel.value}, error={e}")
                results[channel] = False
        
        return results
    
    async def _send_telegram(self, chat_id: str, message: str, title: str, metadata: Dict) -> bool:
        """텔레그램 발송"""
        if not self.config.telegram_bot_token:
            logger.warning("Telegram bot token 미설정")
            return False
        
        url = f"https://api.telegram.org/bot{self.config.telegram_bot_token}/sendMessage"
        
        # 마크다운 포맷
        if title:
            full_message = f"**{title}**\n\n{message}"
        else:
            full_message = message
        
        payload = {
            "chat_id": chat_id,
            "text": full_message,
            "parse_mode": "Markdown"
        }
        
        # 인라인 버튼 추가
        if metadata and "buttons" in metadata:
            keyboard = {
                "inline_keyboard": [
                    [{"text": btn["text"], "url": btn["url"]} for btn in metadata["buttons"]]
                ]
            }
            payload["reply_markup"] = json.dumps(keyboard)
        
        async with aiohttp.ClientSession() as session:
            async with session.post(url, json=payload) as resp:
                return resp.status == 200
    
    async def _send_discord(self, webhook_url: str, message: str, title: str, metadata: Dict) -> bool:
        """디스코드 발송"""
        if not webhook_url and not self.config.discord_webhook_url:
            logger.warning("Discord webhook URL 미설정")
            return False
        
        url = webhook_url or self.config.discord_webhook_url
        
        # Embed 포맷
        embed = {
            "description": message,
            "color": 3447003,  # 파란색
            "timestamp": datetime.now().isoformat()
        }
        
        if title:
            embed["title"] = title
        
        if metadata:
            if "image_url" in metadata:
                embed["image"] = {"url": metadata["image_url"]}
            if "thumbnail_url" in metadata:
                embed["thumbnail"] = {"url": metadata["thumbnail_url"]}
        
        payload = {
            "embeds": [embed]
        }
        
        async with aiohttp.ClientSession() as session:
            async with session.post(url, json=payload) as resp:
                return resp.status in [200, 204]
    
    async def _send_slack(self, channel: str, message: str, title: str, metadata: Dict) -> bool:
        """슬랙 발송"""
        if not self.config.slack_webhook_url:
            logger.warning("Slack webhook URL 미설정")
            return False
        
        # Block Kit 포맷
        blocks = []
        
        if title:
            blocks.append({
                "type": "header",
                "text": {
                    "type": "plain_text",
                    "text": title
                }
            })
        
        blocks.append({
            "type": "section",
            "text": {
                "type": "mrkdwn",
                "text": message
            }
        })
        
        # 버튼 추가
        if metadata and "buttons" in metadata:
            actions = {
                "type": "actions",
                "elements": [
                    {
                        "type": "button",
                        "text": {"type": "plain_text", "text": btn["text"]},
                        "url": btn["url"]
                    }
                    for btn in metadata["buttons"]
                ]
            }
            blocks.append(actions)
        
        payload = {
            "channel": channel,
            "blocks": blocks
        }
        
        async with aiohttp.ClientSession() as session:
            async with session.post(self.config.slack_webhook_url, json=payload) as resp:
                return resp.status == 200
    
    async def _send_kakao(self, user_id: str, message: str, title: str, metadata: Dict) -> bool:
        """카카오톡 발송 (비즈니스 API)"""
        if not self.config.kakao_api_key:
            logger.warning("Kakao API key 미설정")
            return False
        
        # TODO: 카카오 비즈니스 메시지 API 연동
        # https://developers.kakao.com/docs/latest/ko/message/rest-api
        
        logger.info(f"카카오톡 발송: {user_id} → {message[:50]}")
        return False  # 구현 필요


class NotificationTemplates:
    """알림 템플릿"""
    
    @staticmethod
    def license_expiring(days_left: int, username: str) -> Dict:
        """라이센스 만료 임박"""
        urgency = "🔴" if days_left <= 1 else "🟡" if days_left <= 3 else "🟢"
        
        return {
            "title": f"{urgency} 라이센스 만료 알림",
            "message": f"{username}님의 핀큐AI 라이센스가 **{days_left}일** 후 만료됩니다.\n\n지금 연장하시면 특별 혜택을 드립니다!",
            "metadata": {
                "buttons": [
                    {"text": "📱 지금 연장하기", "url": "https://alphasystem.kr/renew"},
                    {"text": "💬 상담 문의", "url": "https://t.me/alphasystem_support"}
                ]
            }
        }
    
    @staticmethod
    def trade_signal(stock_name: str, action: str, reason: str) -> Dict:
        """매매 신호"""
        emoji = "🟢" if action == "BUY" else "🔴"
        action_kr = "매수" if action == "BUY" else "매도"
        
        return {
            "title": f"{emoji} {stock_name} {action_kr} 신호",
            "message": f"**종목**: {stock_name}\n**액션**: {action_kr}\n**근거**: {reason}",
            "metadata": {
                "buttons": [
                    {"text": "📊 차트 보기", "url": f"https://finance.naver.com/item/main.naver?code={stock_name}"}
                ]
            }
        }
    
    @staticmethod
    def daily_report(total_profit: int, win_rate: float, today_trades: int) -> Dict:
        """일일 매매 리포트"""
        profit_emoji = "📈" if total_profit > 0 else "📉" if total_profit < 0 else "➡️"
        
        return {
            "title": f"{profit_emoji} 오늘의 매매 결과",
            "message": f"**총 손익**: {total_profit:+,}원\n**승률**: {win_rate:.1f}%\n**거래 건수**: {today_trades}건",
            "metadata": {
                "buttons": [
                    {"text": "📊 상세 보기", "url": "https://alphasystem.kr/dashboard"}
                ]
            }
        }
    
    @staticmethod
    def market_alert(alert_type: str, content: str) -> Dict:
        """시장 알림"""
        emoji_map = {
            "news": "📰",
            "volatility": "⚠️",
            "opportunity": "💡"
        }
        
        return {
            "title": f"{emoji_map.get(alert_type, '🔔')} 시장 알림",
            "message": content,
            "metadata": {}
        }


# FastAPI 엔드포인트 예시
"""
from fastapi import APIRouter, BackgroundTasks
from app.services.multi_notification import MultiChannelNotifier, NotificationChannel, NotificationTemplates

router = APIRouter(prefix="/notify", tags=["Notifications"])

@router.post("/send")
async def send_notification(
    user_id: int,
    template: str,  # "license_expiring", "trade_signal", etc.
    channels: List[str],
    background_tasks: BackgroundTasks
):
    notifier = MultiChannelNotifier()
    
    # 템플릿에 따라 메시지 생성
    if template == "license_expiring":
        content = NotificationTemplates.license_expiring(days_left=3, username="김철수")
    else:
        content = {"title": "알림", "message": "테스트 메시지"}
    
    # 백그라운드로 발송
    background_tasks.add_task(
        notifier.send,
        channels=[NotificationChannel(ch) for ch in channels],
        recipient="123456789",  # TODO: user_id로 조회
        message=content["message"],
        title=content.get("title"),
        metadata=content.get("metadata")
    )
    
    return {"status": "queued"}
"""


# ==================== 발송 이력 DB ====================

from sqlalchemy import Column, Integer, String, Text, DateTime, Boolean, JSON
from app.db.database import Base


class NotificationLog(Base):
    """알림 발송 이력"""
    __tablename__ = "notification_logs"
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, nullable=False, index=True)
    
    channel = Column(String(20), nullable=False)  # telegram, discord, slack, kakao
    recipient = Column(String(200), nullable=False)  # 채널별 ID
    
    title = Column(String(200), nullable=True)
    message = Column(Text, nullable=False)
    extra_data = Column(JSON, nullable=True)  # metadata는 SQLAlchemy 예약어
    
    status = Column(String(20), default="pending")  # pending, sent, failed
    error_message = Column(Text, nullable=True)
    retry_count = Column(Integer, default=0)
    
    sent_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.now)


# ======================================================================
# D18: SendGrid 이메일 + 알리고 SMS 발송부 (dry-run → 키 오면 실발송)
# ----------------------------------------------------------------------
# 절대규칙 준수:
#  - §178 정직: 키 미설정 또는 dry_run 이면 실제 전송하지 않고 status="planned"
#    를 반환한다. planned 는 '성공'이 아니다(가짜 성공 위조 금지).
#  - 규칙6: 발신키(SendGrid/알리고)는 env 에서 읽고, 미설정 시 dry-run 처리.
#  - 규칙5: 모든 타임스탬프 tz-aware(UTC).
# ======================================================================


class DeliveryStatus(str, Enum):
    """발송 결과 상태.

    - SENT    : 실제 전송되어 게이트웨이가 성공 응답.
    - PLANNED : dry-run 또는 발신키 미설정 — 전송하지 않음(성공 아님).
    - FAILED  : 실제 전송을 시도했으나 실패.
    - SKIPPED : 수신자 정보(이메일/전화)가 없어 전송 불가.
    """
    SENT = "sent"
    PLANNED = "planned"
    FAILED = "failed"
    SKIPPED = "skipped"


def _dry_run_default() -> bool:
    """전역 dry-run 플래그. NOTIFY_DRY_RUN=1/true/yes 이면 모든 실발송 차단."""
    return os.getenv("NOTIFY_DRY_RUN", "").strip().lower() in ("1", "true", "yes", "on")


def _result(channel: str, status: DeliveryStatus, *, to: str = "",
            subject: str = "", reason: str = "") -> Dict:
    """발송 결과 표준 dict (tz-aware 타임스탬프 포함)."""
    return {
        "channel": channel,
        "status": status.value,
        "to": to,
        "subject": subject,
        "reason": reason,
        "at": _utcnow().isoformat(),
    }


def send_email_message(
    to_email: str,
    subject: str,
    html_content: str,
    *,
    dry_run: Optional[bool] = None,
) -> Dict:
    """SendGrid 이메일 발송 (dry-run 지원).

    키(SENDGRID_API_KEY) 미설정 또는 dry_run=True 이면 실제 전송하지 않고
    status="planned" 반환(§178 — 가짜 성공 금지). 수신자 없으면 "skipped".

    Returns: _result() 표준 dict.
    """
    if dry_run is None:
        dry_run = _dry_run_default()

    if not to_email:
        return _result("email", DeliveryStatus.SKIPPED, subject=subject, reason="수신 이메일 없음")

    api_key = os.getenv("SENDGRID_API_KEY", "").strip()
    if dry_run or not api_key:
        reason = "dry_run" if dry_run else "SENDGRID_API_KEY 미설정"
        logger.info("[email] planned(%s) → %s / %s", reason, to_email, subject)
        return _result("email", DeliveryStatus.PLANNED, to=to_email, subject=subject, reason=reason)

    # 실발송 — 기존 notification_service._sendgrid_send 재사용(지연 import: 순환 회피).
    try:
        from app.services.notification_service import _sendgrid_send
        ok = _sendgrid_send(to_email, subject, html_content)
    except Exception as exc:  # noqa: BLE001
        logger.error("[email] 발송 예외: %s", exc)
        return _result("email", DeliveryStatus.FAILED, to=to_email, subject=subject, reason=str(exc)[:200])

    status = DeliveryStatus.SENT if ok else DeliveryStatus.FAILED
    return _result("email", status, to=to_email, subject=subject)


def send_sms_message(
    phone: str,
    message: str,
    *,
    dry_run: Optional[bool] = None,
) -> Dict:
    """알리고(Aligo) SMS/LMS 발송 (dry-run 지원).

    ENV: ALIGO_API_KEY, ALIGO_USER_ID, ALIGO_SENDER(발신번호).
    키 미설정 또는 dry_run=True 이면 실제 전송하지 않고 status="planned" 반환.
    수신 전화번호 없으면 "skipped".

    Returns: _result() 표준 dict.
    """
    if dry_run is None:
        dry_run = _dry_run_default()

    if not phone:
        return _result("sms", DeliveryStatus.SKIPPED, reason="수신 전화번호 없음")

    api_key = os.getenv("ALIGO_API_KEY", "").strip()
    user_id = os.getenv("ALIGO_USER_ID", "").strip()
    sender = os.getenv("ALIGO_SENDER", "").strip()

    if dry_run or not (api_key and user_id and sender):
        reason = "dry_run" if dry_run else "ALIGO_* 미설정"
        logger.info("[sms] planned(%s) → %s", reason, phone)
        return _result("sms", DeliveryStatus.PLANNED, to=phone, reason=reason)

    # 실발송 — 알리고 REST API.
    try:
        import requests
        resp = requests.post(
            "https://apis.aligo.in/send/",
            data={
                "key": api_key, "user_id": user_id,
                "sender": sender, "receiver": phone,
                "msg": message, "msg_type": "LMS",
            },
            timeout=10,
        )
        ok = resp.status_code == 200 and str(resp.json().get("result_code")) == "1"
        if not ok:
            logger.error("[sms] 발송 실패: %s", resp.text[:200])
            return _result("sms", DeliveryStatus.FAILED, to=phone, reason=resp.text[:200])
    except Exception as exc:  # noqa: BLE001
        logger.error("[sms] 발송 예외: %s", exc)
        return _result("sms", DeliveryStatus.FAILED, to=phone, reason=str(exc)[:200])

    return _result("sms", DeliveryStatus.SENT, to=phone)


# ──────────────────────────────────────────────────────────
# 이벤트 템플릿 (가입환영 / 만료임박 / 체결) — 이메일 + SMS 공용
# 이메일 HTML 은 notification_service 템플릿을 재사용(중복 방지),
# SMS 는 길이 제약을 고려한 단문.
# ──────────────────────────────────────────────────────────

def tpl_signup_welcome(full_name: str, license_key: str = "",
                       broker: str = "", trial_end: str = "") -> Dict:
    """가입환영 템플릿."""
    from app.services.notification_service import _welcome_template
    html = _welcome_template(full_name or "고객", license_key, broker, trial_end)
    from app.services.customer_links import DOWNLOAD_URL
    sms = (
        f"[핀큐AI] {full_name or '고객'}님, 가입을 환영합니다! "
        f"라이센스: {license_key}. 앱: {DOWNLOAD_URL}"
    )
    return {"subject": "🎉 핀큐AI 무료체험이 시작되었습니다!", "html": html, "sms": sms}


def tpl_expiry_warning(full_name: str, days_left: int, license_key: str = "",
                       license_type: str = "trial") -> Dict:
    """만료임박 템플릿.

    ★등급을 받는다★ 유료 고객에게 「체험 종료」라고 말하면 자기 얘기가 아니라고
    여겨 갱신을 놓친다. 제목·본문은 `notification_service` 와 **한 벌**을 쓴다.
    """
    from app.services.notification_service import (
        _expiry_warning_template,
        _expiry_warning_subject,
        _is_trial_license,
    )
    html = _expiry_warning_template(full_name or "고객", days_left, license_key, license_type)
    from app.services.customer_links import RENEW_URL, UPGRADE_URL
    # 체험 고객은 «정식 구독»(가격 문의), 유료 고객은 «갱신»(결제 문의) 자리로 보낸다.
    renew_url = UPGRADE_URL if _is_trial_license(license_type) else RENEW_URL
    sms = (
        f"[핀큐AI] {full_name or '고객'}님, 라이센스가 {days_left}일 후 만료됩니다. "
        f"연장: {renew_url}"
    )
    return {"subject": _expiry_warning_subject(days_left, license_type), "html": html, "sms": sms}


def tpl_trade_fill(full_name: str, symbol: str, side: str,
                   qty: int, price: float) -> Dict:
    """체결 알림 템플릿.

    용어규칙(규칙3): '자동매매' 금지 → '시스템트레이딩'. 매수/매도 체결 사실만 통지.
    """
    from app.services.customer_links import support_line_html
    side_kr = "매수" if str(side).upper() in ("BUY", "매수", "B") else "매도"
    try:
        price_str = f"{int(round(float(price))):,}원"
    except (TypeError, ValueError):
        price_str = f"{price}원"
    subject = f"[핀큐AI] 체결 알림 — {symbol} {side_kr}"
    html = f"""
<!DOCTYPE html>
<html lang="ko">
<head><meta charset="UTF-8"><title>체결 알림</title></head>
<body style="font-family: sans-serif; background:#f5f5f5; padding:40px;">
  <div style="max-width:600px;margin:auto;background:#fff;border-radius:12px;padding:40px;">
    <h1 style="color:#1a73e8;">📈 체결 알림</h1>
    <p style="font-size:16px;color:#333;">안녕하세요, <b>{full_name or '고객'}</b>님!</p>
    <p>시스템트레이딩 신호에 따른 주문이 체결되었습니다.</p>
    <table style="width:100%;border-collapse:collapse;margin:20px 0;">
      <tr><td style="padding:10px;background:#f0f4ff;font-weight:bold;">종목</td>
          <td style="padding:10px;">{symbol}</td></tr>
      <tr><td style="padding:10px;background:#f0f4ff;font-weight:bold;">구분</td>
          <td style="padding:10px;">{side_kr}</td></tr>
      <tr><td style="padding:10px;background:#f0f4ff;font-weight:bold;">수량</td>
          <td style="padding:10px;">{qty}주</td></tr>
      <tr><td style="padding:10px;background:#f0f4ff;font-weight:bold;">체결가</td>
          <td style="padding:10px;">{price_str}</td></tr>
    </table>
    <hr style="margin:30px 0;border:none;border-top:1px solid #eee;">
    <p style="font-size:12px;color:#999;">{support_line_html()}</p>
  </div>
</body>
</html>
"""
    sms = f"[핀큐AI] 체결 알림: {symbol} {side_kr} {qty}주 @ {price_str}"
    return {"subject": subject, "html": html, "sms": sms}


_EVENT_TEMPLATES = {
    "signup": tpl_signup_welcome,
    "expiry": tpl_expiry_warning,
    "trade_fill": tpl_trade_fill,
}


def dispatch_notification_event(
    event: str,
    *,
    email: str = "",
    phone: str = "",
    context: Optional[Dict] = None,
    channels: Optional[List[str]] = None,
    dry_run: Optional[bool] = None,
) -> Dict:
    """이벤트 트리거 → 템플릿 렌더 → 이메일/SMS 발송(또는 dry-run).

    Args:
        event: "signup" | "expiry" | "trade_fill"
        email/phone: 수신자. 빈 값이면 해당 채널 skipped.
        context: 템플릿 인자(dict). 예) trade_fill → {symbol, side, qty, price}
        channels: 발송 채널(기본 ["email", "sms"]).
        dry_run: None 이면 NOTIFY_DRY_RUN env 로 결정.

    Returns:
        {"event", "results": [ _result(...), ... ]}
    """
    if dry_run is None:
        dry_run = _dry_run_default()
    context = context or {}
    channels = channels or ["email", "sms"]

    tpl_fn = _EVENT_TEMPLATES.get(event)
    if not tpl_fn:
        raise ValueError(f"알 수 없는 이벤트: {event}")

    tpl = tpl_fn(**context)
    results: List[Dict] = []

    if "email" in channels:
        results.append(send_email_message(email, tpl["subject"], tpl["html"], dry_run=dry_run))
    if "sms" in channels:
        results.append(send_sms_message(phone, tpl["sms"], dry_run=dry_run))

    return {"event": event, "results": results}
