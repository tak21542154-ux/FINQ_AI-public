"""[연동 테스트] 가 실패한 회에 **고객 화면이 읽을 사유** 한 벌.

★없을 때 무슨 일이 있었나(2026-09-27 · BACKLOG ᵈʳᵛ-ᵗᵗˢᵗ)★
`POST /api/user/telegram/test` 는 `{"ok": ok}` 만 돌려줬다. 그런데 PC
「Telegram 연동 · 알림」 창은 **이미 그 응답의 `message` 를 읽고 있었다**
(`alpha-desktop/src/components/modals/TelegramModal.tsx` —
`r.message || (r.ok ? '테스트 메시지 전송됨' : '전송 실패')`). 백엔드가 그 칸을
**한 번도 채우지 않아** 실패한 회에 고객이 읽는 것은 「전송 실패」 넉 자였다.

★그 넉 자가 고객을 막다른 길로 보내는 회가 있다★ `notify_market_alert` 는
`trade_telegram_notifier._resolve_chat_id` 를 타는데, 그 함수는
`telegram_alerts_enabled` 가 꺼져 있으면 chat_id 가 멀쩡히 있어도 `None` 을
돌려준다 — 즉 **발송을 시도조차 하지 않는다.** 그리고 그 창은 테스트를 누르기
직전에 화면의 토글을 **그대로 저장한다**(`updateTelegramSettings({ …,
telegram_alerts_enabled: enabled })`). 그래서 「알림 활성화」를 꺼 둔 고객은
[연동 테스트] 를 누를 때마다 「전송 실패」만 받고, 연동 코드를 몇 번이고 다시
받아도 영영 같은 넉 자를 본다 — 막은 것은 **자기 화면의 토글**인데 화면이 그것을
한 글자도 말하지 않았다.

★단정하지 않는다(§178)★ 꺼져 있던 회는 「보내지 않았습니다」라고 적는다(발송을
시도하지 않은 것은 **아는 사실**이다). 보내려다 실패한 회는 무엇이 막았는지 이
자리에서 모르므로 「…일 수 있습니다」로만 적고, 예외 원문·봇 토큰·chat_id 는
**한 글자도** 싣지 않는다(`upstream_error_text` 가 세워 둔 그 규칙 그대로다).

★새 어휘를 안 지었다★ 「알림 활성화」는 그 창에 실제로 서 있는 토글 라벨이다.
없는 손잡이를 가리키지 않는다.
"""

from __future__ import annotations

#: 「알림 활성화」가 꺼져 있어 **보내지 않은** 회. 실패가 아니라 «안 한 것»이다.
ALERTS_OFF_MESSAGE = (
    "「알림 활성화」가 꺼져 있어 보내지 않았습니다 — 이 창의 「알림 활성화」를 켜고 "
    "저장한 뒤 다시 시도해주세요."
)

#: 보내려다 실패한 회. 무엇이 막았는지는 이 자리에서 모른다(§178).
SEND_FAILED_MESSAGE = (
    "텔레그램으로 보내지 못했습니다 — 봇을 차단했거나 텔레그램에 닿지 못한 회일 수 "
    "있습니다. 잠시 후 다시 시도해주세요."
)


def telegram_test_failure_message(alerts_enabled: bool) -> str:
    """[연동 테스트] 가 실패한 회에 화면 빨간 줄에 적을 **한 줄**.

    Args:
        alerts_enabled: 그 계정의 `telegram_alerts_enabled`. 꺼져 있으면 발송을
            시도조차 안 한 회다.

    Returns:
        고객이 읽을 한국어 한 줄. 예외 원문은 한 글자도 들어가지 않는다.
    """
    return SEND_FAILED_MESSAGE if alerts_enabled else ALERTS_OFF_MESSAGE
