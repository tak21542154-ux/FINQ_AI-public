"""
telegram_alert.py — 텔레그램 알림 서비스
알파시스템 무료체험/상담 신청 시 토니에게 즉시 알림 발송
"""
import os
import httpx
import logging
from datetime import datetime, timezone

logger = logging.getLogger(__name__)


def _utc_now_iso() -> str:
    """tz-aware(UTC) ISO8601 타임스탬프."""
    return datetime.now(timezone.utc).isoformat()

# 토큰은 함수 호출 시점에 읽음 (모듈 import 시점에 .env 로딩 전일 수 있음)
DEFAULT_CHAT_ID = "545308521"  # 토니

# 후방 호환 — 일부 테스트가 모듈 변수로 직접 접근. 함수형이 정식.
TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")
TELEGRAM_CHAT_ID = os.getenv("TELEGRAM_ALERT_CHAT_ID", DEFAULT_CHAT_ID)

_DIVIDER = "─" * 28


def _get_token() -> str:
    return TELEGRAM_BOT_TOKEN or os.getenv("TELEGRAM_BOT_TOKEN", "")


def _get_chat_id() -> str:
    return os.getenv("TELEGRAM_ALERT_CHAT_ID", DEFAULT_CHAT_ID)


def send_telegram_alert(message: str) -> bool:
    """텍스트 알림 발송 (동기, best-effort)"""
    token = _get_token()
    chat_id = _get_chat_id()
    if not token:
        logger.warning("[Telegram] BOT_TOKEN 미설정 — 알림 스킵")
        return False

    url = f"https://api.telegram.org/bot{token}/sendMessage"
    payload = {
        "chat_id": chat_id,
        "text": message,
        "parse_mode": "HTML",
        "disable_web_page_preview": True,
    }
    try:
        resp = httpx.post(url, json=payload, timeout=8)
        resp.raise_for_status()
        return True
    except Exception as e:
        logger.error(f"[Telegram] 발송 실패: {e}")
        return False


def send_trial_alert(name: str, phone: str, broker: str, investment: str = "", investment_amount: str = "") -> bool:
    """무료체험 신청 알림.

    investment 또는 investment_amount 둘 다 받음 (호출부 호환).
    """
    inv = investment or investment_amount or "—"
    message = (
        f"🎉 <b>무료체험 신청 접수!</b>\n"
        f"{_DIVIDER}\n"
        f"👤 이름: <b>{name}</b>\n"
        f"📱 연락처: <code>{phone}</code>\n"
        f"📧 총투자금: <code>{inv}</code>\n"
        f"🏦 증권사: {broker}\n"
        f"{_DIVIDER}\n"
        f"⚡ 알파시스템 백엔드 자동 계정 생성 완료"
    )
    return send_telegram_alert(message)


# ─── 채널 우선순위 · 폴백 ─────────────────────────────────────────────────────
# 한 채널이 실패하면 다음 채널로 폴백한다(예: 텔레그램 실패 → 이메일).
# 정직 규칙(§178): 각 채널의 실제 결과만 기록하고, 성공을 위조하지 않는다.
#   미설정 채널은 각 sender 가 False 를 반환하므로 자연히 다음 채널로 넘어간다.

DEFAULT_CHANNEL_PRIORITY = ("telegram", "email")


def _default_channel_senders() -> dict:
    """채널명 → sender(message, **ctx)->bool 매핑. 미설정 채널은 False 반환."""

    def _telegram(message: str, **_ctx) -> bool:
        return send_telegram_alert(message)

    def _email(message: str, **ctx) -> bool:
        email = ctx.get("email")
        if not email:
            return False
        try:
            from app.services.automation_dispatcher import send_email
            return send_email(email, ctx.get("subject", "[핀큐AI] 알림"), message)
        except Exception as exc:  # noqa: BLE001
            logger.error("[Fallback] 이메일 발송 예외: %s", exc)
            return False

    def _sms(message: str, **ctx) -> bool:
        phone = ctx.get("phone")
        if not phone:
            return False
        try:
            from app.services.automation_dispatcher import send_sms
            return send_sms(phone, message)
        except Exception as exc:  # noqa: BLE001
            logger.error("[Fallback] SMS 발송 예외: %s", exc)
            return False

    return {"telegram": _telegram, "email": _email, "sms": _sms}


def send_with_fallback(
    message: str,
    *,
    channels=None,
    senders=None,
    **context,
) -> dict:
    """우선순위 채널로 순차 발송하고, 첫 성공에서 멈춘다(폴백).

    Args:
        message: 발송 본문.
        channels: 우선순위 채널명 튜플(기본 DEFAULT_CHANNEL_PRIORITY).
        senders: 채널명→sender 매핑 주입(테스트). 미지정 시 기본 매핑.
        **context: sender 에 전달할 부가정보(email, phone, subject 등).

    Returns:
        {delivered: bool, channel: 성공채널|None,
         attempts: [{channel, ok}...], ts}
    """
    order = channels or DEFAULT_CHANNEL_PRIORITY
    resolved = senders or _default_channel_senders()

    attempts = []
    winner = None
    for name in order:
        sender = resolved.get(name)
        if sender is None:
            logger.warning("[Fallback] 알 수 없는 채널: %s — 건너뜀", name)
            attempts.append({"channel": name, "ok": False})
            continue
        try:
            ok = bool(sender(message, **context))
        except Exception as exc:  # noqa: BLE001
            logger.error("[Fallback] 채널 %s 발송 예외: %s", name, exc)
            ok = False
        attempts.append({"channel": name, "ok": ok})
        if ok:
            winner = name
            break

    return {
        "delivered": winner is not None,
        "channel": winner,
        "attempts": attempts,
        "ts": _utc_now_iso(),
    }


def send_consult_alert(name: str, phone: str, message: str) -> bool:
    """상담 신청 알림"""
    short_msg = message[:200] + ("..." if len(message) > 200 else "")
    text = (
        f"💬 <b>1:1 상담 신청!</b>\n"
        f"{_DIVIDER}\n"
        f"👤 이름: <b>{name}</b>\n"
        f"📱 연락처: <code>{phone}</code>\n"
        f"{_DIVIDER}\n"
        f"📝 문의 내용:\n{short_msg}\n"
        f"{_DIVIDER}\n"
        f"📞 빠른 연락 부탁드립니다 🙏"
    )
    return send_telegram_alert(text)


# ─── 앱 안 오류신고·건의 게시판 ────────────────────────────────────────────────
# ★아무도 안 보는 게시판은 게시판이 아니다★ 고객이 앱에서 글을 남겨도 운영자가
# 그것을 알 방법이 DB 를 들여다보는 것뿐이면, 고객 입장에서는 홈페이지 폼에 적고
# 답을 못 받던 것과 똑같다. 그래서 글이 들어오는 즉시 알린다.

#: 알림에 실을 본문 길이. 전문은 게시판에 있다 — 여기서는 무슨 일인지 알 만큼만.
SUPPORT_CONTENT_PREVIEW = 300


def _esc(v: object) -> str:
    """HTML parse_mode 로 보내므로 고객이 쓴 글자를 그대로 넣으면 안 된다.

    ★이건 미관 문제가 아니다★ 오류 제보에는 `<class 'KeyError'>` 같은 꺾쇠가
    흔히 들어간다. 그대로 실어 보내면 텔레그램이 400 으로 거절하고 **그 신고만
    조용히 사라진다** — 하필 가장 중요한 제보가 안 온다.
    """
    import html
    return html.escape(str(v or ""), quote=False)


def _clip(text: str, limit: int) -> str:
    t = str(text or "").strip()
    return t if len(t) <= limit else t[:limit] + "…"


def send_support_post_alert(
    *,
    post_id,
    kind_label: str,
    title: str,
    content: str = "",
    app_version: str = "",
    platform: str = "",
    user_id=None,
    is_followup: bool = False,
) -> bool:
    """고객 게시판 새 글 / 고객이 덧붙인 추가 설명 알림.

    ★개인정보 최소화★ 이름·이메일·전화를 담지 않는다. 누구인지는 `user_id` 로
    찾는다 — 알림 한 줄에 연락처를 흘리지 않기 위해서다(게시판 정책과 같다).
    """
    head = ("💬 <b>고객 게시판 — 추가 설명</b>" if is_followup
            else "🛟 <b>고객 게시판 — 새 글</b>")
    lines = [head, _DIVIDER, f"🆔 #{post_id} · {_esc(kind_label)}", f"📌 {_esc(title)}"]
    env = " · ".join([x for x in (str(platform or "").strip(), str(app_version or "").strip()) if x])
    if env:
        lines.append(f"📱 {_esc(env)}")
    if user_id is not None:
        lines.append(f"👤 user_id: <code>{_esc(user_id)}</code>")
    body = _clip(content, SUPPORT_CONTENT_PREVIEW)
    if body:
        lines += [_DIVIDER, _esc(body)]
    return send_telegram_alert("\n".join(lines))
