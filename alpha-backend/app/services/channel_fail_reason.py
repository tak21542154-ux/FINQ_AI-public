"""알림 채널 발송이 **왜** 실패했는지 — 고객이 읽고 스스로 되돌릴 수 있는 한 줄.

★없을 때 무슨 일이 있었나(2026-10-02 · BACKLOG `ᵈʳᵛ-ᵃᶜᵗˢᵗ ⑵`)★
폰 「알림 채널 관리」의 [테스트 메시지 발송] 은 실패한 채널 **이름만** 적고 그
아래에 이렇게 썼다 ::
  「실패한 까닭은 서버가 알려주지 않아 이 화면에서는 알 수 없습니다.
   잠시 후 다시 시도해주세요.」
그 줄은 **거짓은 아니었지만 막다른 길**이었다 — `alert_fanout.notify_user` 가
채널마다 ``True/False/None`` 만 돌려줘 사유를 실을 자료가 화면에 0건이었기
때문이다. 그런데 **보내는 쪽은 사유를 이미 알고 있었다** ::
  · `discord_alert.send_discord` · `slack_alert.send_slack` — 둘 다
    `resp.raise_for_status()` 로 받은 `HTTPStatusError` 를 그 자리에서 버리고
    ``False`` 하나로 뭉갰다. ★디스코드는 webhook 을 지우면 404 를 준다★ — 즉
    「이 주소는 영영 안 된다(새로 발급해야 한다)」 와 「지금 잠깐 안 된다(잠시
    후 다시)」 가 **한 값**이었다.
  · `alert_fanout` 텔레그램 갈래 — `_get_token()` 이 빈 회는 **서버에 봇이 없다**
    는 뜻이라 고객이 몇 번 눌러도 영영 안 되는데, 보내려다 실패한 회와 같은
    ``False`` 였다.
그래서 webhook 을 지운 고객은 「잠시 후 다시 시도」를 몇 번이고 되풀이했고, 그
채널로 오는 **라이선스 만료 안내**(이 통로로 실제로 오는 단 하나 —
`alert_fanout.CHANNEL_DELIVERS_NOTICE`)를 못 받은 채 이용이 끊겼다.

★짐작을 한 글자도 싣지 않는다(§178)★ 여기 있는 사유는 전부 **받은 응답에서 아는
사실**이다 — 상태 코드이거나, 네트워크를 타기도 전에 우리가 막은 회다. 모르는
회는 `None` 이고, 그러면 화면은 종전처럼 **아무 사유도 말하지 않는다.**

★예외 원문·webhook 주소·봇 토큰은 한 글자도 안 싣는다★ `upstream_error_text`
가 세워 둔 규칙 그대로다. 고객 화면에 나가는 것은 아래 표의 한국어뿐이다.
"""

from __future__ import annotations

from typing import Optional

#: 네트워크를 타기도 전에 우리가 막았다 — 등록된 주소 모양이 그 채널 것이 아니다.
REASON_BAD_URL = "bad_url"
#: 404/410 — 받는 쪽이 「그런 주소가 없다」 고 답했다. ★다시 눌러도 영영 안 된다★
REASON_GONE = "gone"
#: 401/403 — 받는 쪽이 「권한이 없다」 고 답했다. ★다시 눌러도 영영 안 된다★
REASON_FORBIDDEN = "forbidden"
#: 429 — 받는 쪽이 「요청이 너무 잦다」 고 답했다. 잠시 뒤에는 된다.
REASON_RATE_LIMITED = "rate_limited"
#: 그 밖의 HTTP 오류이거나 아예 닿지 못한 회. 무엇이 막았는지는 모른다.
REASON_UPSTREAM = "upstream"
#: 텔레그램 전용 — **서버에** 봇 토큰이 없다. 고객이 할 수 있는 일이 0개다.
REASON_NO_BOT_TOKEN = "no_bot_token"

#: 사유 코드 → 고객이 읽을 한 줄. `{name}` 은 그 화면 카드 제목 글자가 들어간다
#: (「텔레그램」·「디스코드」·「슬랙」 — `alertChannelTestNote.ALERT_CHANNEL_LABEL`).
#:
#: ★새 어휘를 최소로 지었다★ 「webhook」 은 그 화면이 이미 쓰는 글자다
#: (`alert-channels.tsx` 의 「등록된 webhook: …」). 「고객센터」도 이미 있는 창구다.
_TEXT = {
    REASON_BAD_URL: (
        "등록된 주소가 「{name}」 주소 모양이 아니어서 보내지 않았습니다 — "
        "주소를 지우고 다시 등록해주세요."
    ),
    REASON_GONE: (
        "받는 쪽이 「그런 주소가 없다」 고 답했습니다 — webhook 을 지운 뒤 주소만 "
        "남은 회입니다. 「{name}」 에서 webhook 을 새로 만들어 다시 등록해주세요."
    ),
    REASON_FORBIDDEN: (
        "받는 쪽이 「권한이 없다」 고 답했습니다 — 「{name}」 에서 webhook 을 새로 "
        "만들어 다시 등록해주세요."
    ),
    REASON_RATE_LIMITED: (
        "받는 쪽이 「요청이 너무 잦다」 고 답했습니다 — 잠시 후 다시 시도해주세요."
    ),
    REASON_UPSTREAM: (
        "「{name}」 에 닿지 못했습니다 — 잠시 후 다시 시도해주세요."
    ),
    REASON_NO_BOT_TOKEN: (
        "서버에 텔레그램 봇이 설정되어 있지 않아 보내지 못했습니다 — 회원님 설정 "
        "문제가 아닙니다. 고객센터로 문의해주세요."
    ),
}

#: 「다시 눌러도 영영 안 되는」 사유. 화면이 「잠시 후 다시」 를 덧붙이면 안 되는 회다.
PERMANENT_REASONS = frozenset({REASON_BAD_URL, REASON_GONE, REASON_FORBIDDEN,
                               REASON_NO_BOT_TOKEN})


def classify_http_failure(status_code: Optional[int]) -> str:
    """받은 상태 코드 → 사유 코드. **순수 함수다** (네트워크·DB를 모른다).

    Args:
        status_code: 받는 쪽이 준 HTTP 상태 코드. 아예 닿지 못한 회는 ``None``.

    Returns:
        위 ``REASON_*`` 중 하나. ★모르는 코드는 지어내지 않고 `REASON_UPSTREAM`★
        — 「닿지 못했다 · 잠시 후 다시」 는 어느 실패에도 거짓이 아닌 한 줄이다.
    """
    if status_code is None:
        return REASON_UPSTREAM
    if status_code in (404, 410):
        return REASON_GONE
    if status_code in (401, 403):
        return REASON_FORBIDDEN
    if status_code == 429:
        return REASON_RATE_LIMITED
    return REASON_UPSTREAM


def channel_fail_text(channel_label: str, reason: Optional[str]) -> Optional[str]:
    """사유 코드 → 고객이 읽을 한 줄. ★모르면 ``None``★ (아무 말도 안 한다).

    Args:
        channel_label: 그 화면에 **실제로 그려지는** 채널 이름(「디스코드」 등).
        reason: ``REASON_*`` 또는 ``None``.

    Returns:
        한국어 한 줄. 사유를 모르는 회(``None``)이거나 표에 없는 코드면 ``None`` —
        그 회의 화면은 종전과 똑같이 사유를 **한 글자도** 말하지 않는다(§178).
    """
    if not reason:
        return None
    template = _TEXT.get(reason)
    if template is None:
        return None
    return template.format(name=channel_label)


def status_code_of(exc: Exception) -> Optional[int]:
    """예외에서 **받는 쪽이 준 상태 코드** 만 꺼낸다. 없으면 ``None``.

    ★아예 닿지 못한 회(타임아웃·DNS)는 상태 코드가 0건이다★ 그 회에 숫자를
    지어내지 않는다 — ``None`` 이면 `classify_http_failure` 가 「닿지 못했다」로
    읽는다(§178).

    ★`httpx` 를 import 하지 않는다★ 이 모듈은 네트워크를 모른 채로 둔다 —
    `HTTPStatusError` 는 `.response.status_code` 를 들고 있고, 그 모양이 아닌
    예외는 조용히 ``None`` 이 된다(덕 타이핑 한 벌로 디스코드·슬랙이 같은 404 를
    같게 읽는다).
    """
    resp = getattr(exc, "response", None)
    code = getattr(resp, "status_code", None)
    return code if isinstance(code, int) else None
