"""슬랙 webhook 알림 (v12 — 2026-05-19).

Slack incoming webhook 으로 메시지 발송.
외부 API 키 불필요 — webhook URL 자체가 인증.
"""
from __future__ import annotations

import logging
from typing import Optional, Tuple

import httpx

from app.services.channel_fail_reason import (
    REASON_BAD_URL,
    classify_http_failure,
    status_code_of,
)

logger = logging.getLogger(__name__)


def send_slack(
    webhook_url: str,
    text: str,
    *,
    title: Optional[str] = None,
    color: str = "#FF231F",  # ALPHA-LABEL 빨강
    fields: Optional[list[dict]] = None,
) -> bool:
    """슬랙 webhook 으로 메시지 발송 (best-effort, 동기).

    Args:
        webhook_url: https://hooks.slack.com/services/T.../B.../...
        text: 일반 텍스트 (Slack mrkdwn 지원: *bold* _italic_ `code`)
        title: attachment 제목 (있으면 attachment 박스 형태로 렌더)
        color: attachment 좌측 띠 색상
        fields: [{"title": "라벨", "value": "값", "short": True}, ...]

    Returns:
        True: 발송 성공 / False: 실패

    ★사유가 필요하면 `send_slack_detailed` 를 부른다★ 이 함수는 종전 그대로
    ``bool`` 만 돌려준다 — 부르는 자리를 한 곳도 고치지 않기 위해 남겨 둔 얼굴이다.
    """
    ok, _reason = send_slack_detailed(
        webhook_url, text, title=title, color=color, fields=fields
    )
    return ok


def send_slack_detailed(
    webhook_url: str,
    text: str,
    *,
    title: Optional[str] = None,
    color: str = "#FF231F",
    fields: Optional[list[dict]] = None,
) -> Tuple[bool, Optional[str]]:
    """`send_slack` 과 **같은 발송**인데 실패 사유까지 돌려준다.

    ★왜 갈라 뒀나★ 디스코드 쪽과 **같은 까닭**이다
    (`discord_alert.send_discord_detailed` 머리말 · BACKLOG `ᵈʳᵛ-ᵃᶜᵗˢᵗ ⑵`) —
    종전에는 `HTTPStatusError` 를 버려 「영영 안 되는 주소」와 「지금 잠깐 안 되는
    회」가 ``False`` 한 값으로 뭉개졌다.

    ★사유를 가리는 자리는 한 벌이다★ 상태 코드 → 사유는 `classify_http_failure`
    하나를 쓰고, 예외에서 코드를 꺼내는 것도 `channel_fail_reason.status_code_of`
    **같은 함수**다 — 두 채널이 같은 404 를 서로 다르게 읽으면 고객이 같은 고장을
    두 가지로 읽는다.

    Returns:
        ``(성공했는가, 사유 코드 또는 None)``.
        ★예외 원문·webhook 주소는 한 글자도 돌려주지 않는다★ — 로그에만 남는다.
    """
    if not webhook_url or not webhook_url.startswith("https://hooks.slack.com/"):
        logger.debug("[Slack] webhook URL 미설정 또는 무효 — 스킵")
        return False, REASON_BAD_URL

    payload: dict = {"text": text[:3000]}

    if title or fields:
        attachment: dict = {"color": color, "fallback": text[:200]}
        if title:
            attachment["title"] = title[:200]
        if fields:
            attachment["fields"] = fields[:10]
        payload["attachments"] = [attachment]

    try:
        resp = httpx.post(webhook_url, json=payload, timeout=8)
        resp.raise_for_status()
        return True, None
    except Exception as e:  # noqa: BLE001
        logger.warning("[Slack] 발송 실패: %s", e)
        return False, classify_http_failure(status_code_of(e))
