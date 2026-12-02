"""Claude(자동 작업) 진척 보고 전용 텔레그램 봇.

기존 봇:
- TELEGRAM_BOT_TOKEN — 운영자(토니) 알림 + 고객별 매매 체결 알림

새 봇 (이 모듈):
- TELEGRAM_BOT_TOKEN_CLAUDE — Claude 가 자동으로 돌리는 cron 작업 진척 보고 전용
  - 알파시스템 리뉴얼 작업 진행 상황
  - 사고 발생 시 즉시 알림
  - 일일 요약

두 봇은 완전히 분리. 메시지 발신자(봇 이름)와 chat 도 분리되므로 사용자가 채널 분리해서 받을 수 있음.
"""

from __future__ import annotations

import logging
import os
from typing import Optional

import httpx

logger = logging.getLogger(__name__)

# ── 별도 환경변수에서 읽음 — 기존 봇과 절대 섞이지 않도록 ──
TELEGRAM_BOT_TOKEN_CLAUDE = os.getenv("TELEGRAM_BOT_TOKEN_CLAUDE", "")
TELEGRAM_CLAUDE_CHAT_ID = os.getenv("TELEGRAM_CLAUDE_CHAT_ID", "")

_DIVIDER = "─" * 28


def send_claude_alert(message: str, chat_id: Optional[str] = None) -> bool:
    """Claude 작업 진척 / 사고 / 알림 발송 — 동기, best-effort.

    chat_id 미지정 시 TELEGRAM_CLAUDE_CHAT_ID 사용.
    토큰/chat_id 둘 다 없으면 silent skip (False).
    """
    if not TELEGRAM_BOT_TOKEN_CLAUDE:
        logger.warning("[ClaudeBot] TELEGRAM_BOT_TOKEN_CLAUDE 미설정 — 알림 스킵")
        return False
    target = chat_id or TELEGRAM_CLAUDE_CHAT_ID
    if not target:
        logger.warning("[ClaudeBot] chat_id 미지정 — 알림 스킵")
        return False

    url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN_CLAUDE}/sendMessage"
    payload = {
        "chat_id": target,
        "text": message,
        "parse_mode": "HTML",
        "disable_web_page_preview": True,
    }
    try:
        with httpx.Client(timeout=8) as client:
            resp = client.post(url, json=payload)
            resp.raise_for_status()
        return True
    except Exception as exc:  # noqa: BLE001
        logger.error("[ClaudeBot] 발송 실패: %s", exc)
        return False


def send_progress_update(
    title: str,
    body: str,
    files_changed: Optional[list[str]] = None,
    next_step: Optional[str] = None,
) -> bool:
    """Cron / 자동 작업 진척 보고 포맷."""
    msg = f"🤖 <b>{title}</b>\n{_DIVIDER}\n{body}"
    if files_changed:
        msg += f"\n\n📝 <b>변경 파일</b>\n" + "\n".join(f"• <code>{f}</code>" for f in files_changed[:8])
        if len(files_changed) > 8:
            msg += f"\n• ...외 {len(files_changed) - 8}개"
    if next_step:
        msg += f"\n\n⏭️ <b>다음 단계</b>\n{next_step}"
    return send_claude_alert(msg)


def send_incident_alert(title: str, error: str, recovery_hint: Optional[str] = None) -> bool:
    """사고 발생 시 즉시 알림 — Kiwoom 핸들 손실, 빌드 실패, OCX 에러 등."""
    msg = f"🚨 <b>{title}</b>\n{_DIVIDER}\n{error}"
    if recovery_hint:
        msg += f"\n\n💡 <b>복구 힌트</b>\n{recovery_hint}"
    return send_claude_alert(msg)


def send_daily_summary(date: str, items: list[dict]) -> bool:
    """일일 요약 — 그날 처리한 항목 리스트.

    items 형식: [{title, count, status}, ...]
    """
    msg = f"📊 <b>{date} 일일 요약</b>\n{_DIVIDER}"
    for item in items:
        title = item.get("title", "")
        count = item.get("count", 0)
        status = item.get("status", "")
        msg += f"\n• {title}: <b>{count}</b> ({status})"
    return send_claude_alert(msg)
