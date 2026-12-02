"""디스코드 webhook 알림 (v12 — 2026-05-19).

사용자가 자기 디스코드 채널의 incoming webhook URL 을 등록하면
**라이선스 만료 안내**가 해당 채널로 전송된다.
★체결·일일리포트는 이 채널로 0건이다★ — 셈은 `alert_fanout.CHANNEL_DELIVERS_NOTICE`
머리말에 있다(2026-10-02).

외부 API 키 불필요 — webhook URL 자체가 인증 토큰 역할.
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


def send_discord(
    webhook_url: str,
    content: str,
    *,
    username: Optional[str] = "알파시스템",
    embed_title: Optional[str] = None,
    embed_color: int = 0xFF231F,  # ALPHA-LABEL 빨강
    embed_fields: Optional[list[dict]] = None,
) -> bool:
    """디스코드 webhook 으로 메시지 발송 (best-effort, 동기).

    Args:
        webhook_url: https://discord.com/api/webhooks/{id}/{token}
        content: 일반 텍스트 (markdown 일부 지원)
        username: 봇 표시 이름
        embed_title: embed 박스 제목 (있으면 content 위에 embed 표시)
        embed_color: embed 좌측 띠 색상 (16진수)
        embed_fields: [{"name": "라벨", "value": "값", "inline": True}, ...]

    Returns:
        True: 발송 성공 (HTTP 2xx) / False: 실패

    ★사유가 필요하면 `send_discord_detailed` 를 부른다★ 이 함수는 종전 그대로
    ``bool`` 만 돌려준다 — 부르는 자리를 한 곳도 고치지 않기 위해 남겨 둔 얼굴이다.
    """
    ok, _reason = send_discord_detailed(
        webhook_url,
        content,
        username=username,
        embed_title=embed_title,
        embed_color=embed_color,
        embed_fields=embed_fields,
    )
    return ok


def send_discord_detailed(
    webhook_url: str,
    content: str,
    *,
    username: Optional[str] = "알파시스템",
    embed_title: Optional[str] = None,
    embed_color: int = 0xFF231F,
    embed_fields: Optional[list[dict]] = None,
) -> Tuple[bool, Optional[str]]:
    """`send_discord` 와 **같은 발송**인데 실패 사유까지 돌려준다.

    ★왜 갈라 뒀나(2026-10-02 · BACKLOG `ᵈʳᵛ-ᵃᶜᵗˢᵗ ⑵`)★ 종전에는 이 함수 본문이
    `HTTPStatusError` 를 그 자리에서 버려 ``False`` 하나로 뭉갰다. ★디스코드는
    webhook 을 지우면 404 를 준다★ — 「영영 안 되는 주소」와 「지금 잠깐 안 되는
    회」가 한 값이어서, 고객 화면은 「잠시 후 다시 시도해주세요」만 되풀이할 수밖에
    없었다. 사유를 아는 자리는 여기 하나다.

    Returns:
        ``(성공했는가, 사유 코드 또는 None)``. 성공한 회의 사유는 ``None`` 이고,
        실패한 회의 사유는 `channel_fail_reason.REASON_*` 중 하나다.
        ★예외 원문·webhook 주소는 한 글자도 돌려주지 않는다★ — 로그에만 남는다.
    """
    if not webhook_url or not webhook_url.startswith("https://discord.com/api/webhooks/"):
        logger.debug("[Discord] webhook URL 미설정 또는 무효 — 스킵")
        return False, REASON_BAD_URL

    payload: dict = {"content": content[:2000], "username": username or "알파시스템"}

    if embed_title or embed_fields:
        embed: dict = {"color": embed_color}
        if embed_title:
            embed["title"] = embed_title[:256]
        if embed_fields:
            embed["fields"] = embed_fields[:25]
        payload["embeds"] = [embed]

    try:
        resp = httpx.post(webhook_url, json=payload, timeout=8)
        resp.raise_for_status()
        return True, None
    except Exception as e:  # noqa: BLE001
        logger.warning("[Discord] 발송 실패: %s", e)
        return False, classify_http_failure(status_code_of(e))
