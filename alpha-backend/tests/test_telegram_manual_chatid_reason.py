"""PUT /api/user/telegram — chat_id 직접 입력이 막힐 때 고객이 읽는 사유.

★고객이 겪던 일★ PC 앱 [Telegram 연동 · 알림] 창은 chat_id 를 손으로 입력하라고
안내한다(「② @userinfobot 으로 본인 chat_id 조회 → ③ 아래에 chat_id 입력」).
그런데 서버는 그 저장을 **항상 거절한다**(보안: 남의 chat_id 가로채기 방지).
거절 사유는 화면에 그대로 옮겨진다 — `TelegramModal.handleSave` 가
`apiErrorText(e, …)` 로 서버 `detail` 을 꺼내 빨간 줄에 적는다.

종전 사유는 「POST /api/user/telegram/link-code 로 코드를 받아 …」였다.
고객은 HTTP 요청을 보낼 수 없으므로 **할 수 있는 일이 하나도 안 적힌** 막다른
길이었다. 이 시험은 그 막다른 길이 다시 생기지 못하게 고정한다.

여기서는 라우트 함수를 직접 부른다 — 이 갈래는 DB 에 닿기 «전에» 끊기므로
앱 전체를 띄울 이유가 없다(회차 20분 규칙).
"""

from __future__ import annotations

import pytest
from fastapi import HTTPException

from app.api.routes.user_settings import TelegramSettings, update_telegram_settings


class _StubUser:
    """`current_user` 자리 — 이 갈래가 읽는 것은 `telegram_chat_id` 뿐이다."""

    def __init__(self, chat_id=None):
        self.id = 1
        self.telegram_chat_id = chat_id
        self.telegram_alerts_enabled = True


class _ExplodingDB:
    """이 갈래가 DB 를 만지면 시험이 깨지게 둔다(거절은 커밋 전에 나야 한다)."""

    def __getattr__(self, name):  # pragma: no cover - 닿으면 실패가 목적
        raise AssertionError(f"거절 갈래가 DB 를 만졌다: {name}")


def _reject(current=None, typed="123456789"):
    with pytest.raises(HTTPException) as ei:
        update_telegram_settings(
            payload=TelegramSettings(telegram_chat_id=typed, telegram_alerts_enabled=True),
            current_user=_StubUser(current),
            db=_ExplodingDB(),
        )
    return ei.value


class TestManualChatIdRejectionReason:
    def test_still_rejects(self):
        """보안 동작은 그대로다 — 문구만 바꾼다."""
        err = _reject()
        assert err.status_code == 400

    def test_no_api_path_in_reason(self):
        """고객이 읽는 문장에 HTTP 경로·메서드를 적지 않는다."""
        detail = str(_reject().detail)
        assert "/api/" not in detail
        assert "POST" not in detail
        assert "GET" not in detail
        assert "http" not in detail.lower()

    def test_tells_what_the_customer_can_press(self):
        """막기만 하지 않고 «앱에서 할 수 있는 일»을 적는다."""
        detail = str(_reject().detail)
        assert "연동 코드 받기" in detail
        assert "코드" in detail

    def test_says_why(self):
        """왜 막는지 한 마디 — 고장으로 오해하고 고객센터를 찾지 않게."""
        detail = str(_reject().detail)
        assert "다른 사람" in detail

    def test_reason_is_not_a_bare_verdict(self):
        """「불가」 한 낱말로 끝내지 않는다 — 다음 걸음이 있어야 한다."""
        detail = str(_reject().detail)
        assert len(detail) > 40

    def test_no_forbidden_terms(self):
        """컴플라이언스 — '자동매매' 금지(→ '시스템 트레이딩')."""
        detail = str(_reject().detail)
        assert "자동매매" not in detail

    def test_reject_also_when_account_already_linked(self):
        """이미 연결된 고객이 «다른» chat_id 를 적어 넣는 갈래도 같은 사유를 준다."""
        detail = str(_reject(current="111", typed="222").detail)
        assert "연동 코드 받기" in detail
        assert "/api/" not in detail

    def test_same_chat_id_is_not_rejected(self):
        """★막지 «않는» 자리★ 지금 값과 같으면 통과해야 한다(알림 on/off 만 바뀌는 길).

        여기서는 DB 커밋까지 가므로 커밋·리프레시를 받아 주는 최소 스텁을 쓴다.
        """

        class _OkDB:
            def __init__(self):
                self.committed = False

            def commit(self):
                self.committed = True

            def refresh(self, _obj):
                pass

        user = _StubUser("555")
        db = _OkDB()
        out = update_telegram_settings(
            payload=TelegramSettings(telegram_chat_id="555", telegram_alerts_enabled=False),
            current_user=user,
            db=db,
        )
        assert db.committed is True
        assert out.telegram_chat_id == "555"
        assert out.telegram_alerts_enabled is False

    def test_unlink_is_not_rejected(self):
        """★막지 «않는» 자리★ 빈 값 = 연결 해제는 종전대로 허용된다."""

        class _OkDB:
            def commit(self):
                pass

            def refresh(self, _obj):
                pass

        user = _StubUser("555")
        out = update_telegram_settings(
            payload=TelegramSettings(telegram_chat_id="", telegram_alerts_enabled=True),
            current_user=user,
            db=_OkDB(),
        )
        assert out.telegram_chat_id is None

    def test_non_numeric_reason_unchanged(self):
        """숫자 검사 갈래의 사유는 손대지 않았다(경로가 없던 문장이다)."""
        err = _reject(typed="abc")
        assert err.status_code == 400
        assert "숫자" in str(err.detail)
        assert "/api/" not in str(err.detail)
