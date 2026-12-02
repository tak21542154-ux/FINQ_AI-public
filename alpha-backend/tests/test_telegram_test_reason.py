"""POST /api/user/telegram/test — [연동 테스트] 가 실패한 회에 고객이 읽는 사유.

★고객이 겪던 일★ PC 「Telegram 연동 · 알림」 창에서 [연동 테스트] 를 누르면
실패한 회에 「전송 실패」 넉 자만 떴다. 그 창은 테스트 직전에 화면의
「알림 활성화」 토글을 그대로 저장하고, 서버는 그 칸이 꺼져 있으면 발송을
**시도조차 안 한다**(`trade_telegram_notifier._resolve_chat_id`). 그래서 토글을
꺼 둔 고객은 연동 코드를 몇 번이고 다시 받아도 영영 같은 넉 자를 봤다 — 막은 것은
자기 화면의 토글인데 화면이 그것을 한 글자도 말하지 않았다.

이 시험은 ⑴ 갈래마다 사유가 실리는지 ⑵ 성공 갈래가 한 글자도 안 바뀌는지
⑶ 예외 원문·chat_id 가 새지 않는지 ⑷ **그 칸을 읽는 화면이 실제로 있는지**를 잰다.

여기서는 라우트 함수를 직접 부른다 — 앱 전체를 띄울 이유가 없다(회차 20분 규칙).
"""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi import HTTPException

from app.api.routes import user_settings as mod
from app.api.routes.user_settings import send_test_message
from app.services.telegram_test_text import (
    ALERTS_OFF_MESSAGE,
    SEND_FAILED_MESSAGE,
    telegram_test_failure_message,
)

_PC_MODAL = (
    Path(__file__).resolve().parents[2]
    / "alpha-desktop" / "src" / "components" / "modals" / "TelegramModal.tsx"
)


class _StubUser:
    def __init__(self, chat_id="123456789", alerts_enabled=True):
        self.id = 1
        self.telegram_chat_id = chat_id
        self.telegram_alerts_enabled = alerts_enabled


@pytest.fixture
def sent(monkeypatch):
    """`notify_market_alert` 를 가로챈다 — 부른 횟수와 돌려줄 값을 쥔다."""
    calls = []

    def _fake(user_id, title, body):
        calls.append({"user_id": user_id, "title": title, "body": body})
        return _fake.result

    _fake.result = True
    monkeypatch.setattr(mod, "notify_market_alert", _fake)
    return _fake, calls


class TestAlertsOffBranch:
    """토글이 꺼진 회 — 「보내지 않았다」고 적고, 발송을 시도하지 않는다."""

    def test_says_the_toggle_is_off(self, sent):
        res = send_test_message(current_user=_StubUser(alerts_enabled=False))
        assert res["ok"] is False
        assert res["message"] == ALERTS_OFF_MESSAGE

    def test_does_not_even_try_to_send(self, sent):
        _fake, calls = sent
        send_test_message(current_user=_StubUser(alerts_enabled=False))
        assert calls == []

    def test_message_points_at_a_control_that_exists(self):
        """가리키는 손잡이가 그 창에 **실제로** 있어야 한다(없는 길 금지)."""
        src = _PC_MODAL.read_text(encoding="utf-8")
        assert "알림 활성화" in src

    def test_message_names_the_cause_not_a_generic_failure(self):
        assert "전송 실패" != ALERTS_OFF_MESSAGE
        assert "알림 활성화" in ALERTS_OFF_MESSAGE


class TestSendFailedBranch:
    """보내려다 실패한 회 — 단정하지 않되 다시 시도할 길은 적는다."""

    def test_carries_a_reason(self, sent):
        _fake, _ = sent
        _fake.result = False
        res = send_test_message(current_user=_StubUser())
        assert res["ok"] is False
        assert res["message"] == SEND_FAILED_MESSAGE

    def test_does_not_assert_the_cause(self):
        """무엇이 막았는지는 이 자리에서 모른다 — 「…일 수 있습니다」까지다(§178)."""
        assert "수 있습니다" in SEND_FAILED_MESSAGE

    def test_two_failures_do_not_say_the_same_thing(self):
        assert ALERTS_OFF_MESSAGE != SEND_FAILED_MESSAGE


class TestSuccessBranchUnchanged:
    """성공 갈래는 한 글자도 안 바뀐다 — 화면 종전 문구가 그대로 선다."""

    def test_ok_true_and_no_message(self, sent):
        res = send_test_message(current_user=_StubUser())
        assert res == {"ok": True}

    def test_body_and_title_unchanged(self, sent):
        _fake, calls = sent
        send_test_message(current_user=_StubUser())
        assert calls[0]["title"] == "핀큐AI 텔레그램 연동 테스트"
        assert "정상 동작합니다" in calls[0]["body"]


class TestUnlinkedBranchUnchanged:
    """chat_id 가 없는 회는 종전 그대로 400 이다(화면이 그 사유를 이미 적는다)."""

    def test_still_400(self, sent):
        with pytest.raises(HTTPException) as ei:
            send_test_message(current_user=_StubUser(chat_id=None))
        assert ei.value.status_code == 400

    def test_unlinked_checked_before_the_toggle(self, sent):
        """연동 안 된 회에 「알림 활성화를 켜라」고 시키지 않는다 — 켜도 안 된다."""
        with pytest.raises(HTTPException) as ei:
            send_test_message(current_user=_StubUser(chat_id=None, alerts_enabled=False))
        assert "알림 활성화" not in str(ei.value.detail)


class TestNoSecretLeaks:
    """§178 · 크리덴셜 위생 — 두 문장에 새는 것이 0글자여야 한다."""

    @pytest.mark.parametrize("msg", [ALERTS_OFF_MESSAGE, SEND_FAILED_MESSAGE])
    def test_no_internals(self, msg):
        for bad in ("chat_id", "token", "TOKEN", "Exception", "http", "/api/", "None"):
            assert bad not in msg

    def test_does_not_echo_the_chat_id(self, sent):
        _fake, _ = sent
        _fake.result = False
        res = send_test_message(current_user=_StubUser(chat_id="987654321"))
        assert "987654321" not in res["message"]


class TestTheScreenActuallyReadsThisField:
    """★전제를 잰다★ 화면이 `message` 를 안 읽으면 이 조각은 0픽셀이다."""

    def test_pc_modal_reads_message(self):
        src = _PC_MODAL.read_text(encoding="utf-8")
        assert "r.message" in src

    def test_pc_modal_still_has_the_old_fallbacks(self):
        """종전 문구는 그대로 남는다 — 사유가 없는 회의 말이다."""
        src = _PC_MODAL.read_text(encoding="utf-8")
        assert "테스트 메시지 전송됨" in src
        assert "전송 실패" in src


class TestVerdictIsOneCopy:
    def test_function_matches_the_constants(self):
        assert telegram_test_failure_message(False) == ALERTS_OFF_MESSAGE
        assert telegram_test_failure_message(True) == SEND_FAILED_MESSAGE
