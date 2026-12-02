# -*- coding: utf-8 -*-
"""라이선스 «만료 예고» 가 **앱 알림함에도** 남는다 — 바깥 채널을 안 쓰는 고객을 위해.

★무엇이 있었나(2026-09-19 · 소스로 셌다)★
`license_reminder.send_one_reminder` 의 통로는 `alert_fanout.notify_user`
**하나**뿐이고, 그 함수가 보는 것은 텔레그램·디스코드·슬랙 **셋뿐**이다
(`alert_fanout.py:68~130`). 셋 다 `user.<채널>_alerts_enabled` 와 주소가 **둘 다**
있어야 시도조차 한다. 즉 어느 것도 연결하지 않은 고객에게 D-7·D-3·D-1·D-day·D+3
안내는 **0줄**이었다 — 돈을 내고 쓰는 고객이 「내일부터 이용이 중단됩니다」 를
어디에서도 못 보고 끊겼다.

코인 봇(`ˢⁿᵖ-b′`)·예약매매 엔진(`ˢⁿᵖ-b′³`)·주문 체결 알림(`ˢⁿᵖ-b′³ᵇ`)이 겪던
그 병이고, 고치는 길도 같은 한 벌(`app_inbox.save_user_inbox_message`)이다.

이 시험이 깨지면 = 만료 예고가 다시 바깥 채널 한 통로로 돌아갔거나, 주인을 안
가려 **남의 만료일이 전체 공지로** 새어 나가게 됐다는 뜻이다.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

import app.services.app_inbox as app_inbox
import app.services.license_reminder as reminder

#: 폰 알림 화면이 아는 아이콘 다섯(`alpha-mobile/app/notifications.tsx`).
#: 서버는 `_MESSAGE_TYPE_MAP` 으로 이 다섯 안에 넣는다.
APP_KNOWN_TYPES = {"execution", "target", "stop_loss", "system", "signal"}

KST = timezone(timedelta(hours=9))


class _FakeUser:
    def __init__(self, uid: int = 42):
        self.id = uid
        self.full_name = "홍길동"
        self.username = "hong"
        self.is_active = True


class _FakeLicense:
    def __init__(self, end_date: datetime, type_: str = "pro"):
        self.id = 7
        self.user_id = 42
        self.type = type_
        self.status = "active"
        self.end_date = end_date


@pytest.fixture
def channels(monkeypatch):
    """두 통로를 각각 붙잡는다. 어느 쪽도 실제 DB·네트워크를 타지 않는다.

    ★기본은 «바깥 채널이 하나도 없는 고객»★ 이 시험이 재려는 바로 그 고객이다.
    """
    inbox: list = []
    fanout_calls: list = []

    def _save(user_id, title, content, message_type=app_inbox.BOT_ALERT_TYPE):
        inbox.append((user_id, title, content, message_type))
        return True

    def _fanout(db, user_id, *, title, message, embed_fields=None):
        fanout_calls.append((user_id, title, message, embed_fields))
        # 아무 채널도 연결돼 있지 않은 고객 — 종전 그대로 0통이다.
        return {"telegram": None, "discord": None, "slack": None,
                "channels_tried": [], "channels_ok": []}

    monkeypatch.setattr(app_inbox, "save_user_inbox_message", _save)
    monkeypatch.setattr(reminder, "notify_user", _fanout)
    # idempotency 기록·조회는 DB 를 탄다 — 이 시험의 관심사가 아니므로 비운다.
    monkeypatch.setattr(reminder, "_already_sent",
                        lambda db, user_id, d, lic=None: False)
    monkeypatch.setattr(reminder, "_mark_sent",
                        lambda db, user_id, d, lic: None)
    return inbox, fanout_calls


def _send(monkeypatch, channels, days_left=3, actual=None, end_offset_days=3):
    end = datetime.now(timezone.utc) + timedelta(days=end_offset_days)
    return reminder.send_one_reminder(
        db=object(),
        user=_FakeUser(),
        license_obj=_FakeLicense(end),
        days_left=days_left,
        actual_days_left=actual,
    )


class TestOutsideChannelsAreNoLongerTheOnlyWay:
    """바깥 채널을 하나도 안 연결해도 앱에서 볼 수 있는가."""

    def test_한_통도_못_나가는_고객에게도_알림함_한_줄이_남는다(self, monkeypatch, channels):
        inbox, fanout_calls = channels

        result = _send(monkeypatch, channels, days_left=1, actual=1)

        assert result["ok"] is True
        assert result["channels_ok"] == []      # 종전 그대로 — 발송은 0통이다
        assert result["inbox"] is True
        assert len(inbox) == 1
        uid, title, content, mtype = inbox[0]
        assert uid == 42
        assert "라이선스" in title
        assert "내일 라이선스가 만료됩니다" in content

    def test_발송은_한_통도_안_는다(self, monkeypatch, channels):
        """알림함은 DB 한 줄이다 — 바깥 채널 호출 횟수는 종전 그대로 한 번."""
        inbox, fanout_calls = channels

        _send(monkeypatch, channels)

        assert len(fanout_calls) == 1

    def test_주인을_모르면_한_줄도_안_적는다(self, monkeypatch, channels):
        """★§178★ `user_id` 가 없으면 전체 공지로 떨어져 남의 만료일이 새어 나간다.

        판정은 `app_inbox` 한 벌이 한다 — 여기서는 그 함수에 **그 고객의 id 가
        그대로** 넘어가는지만 본다(판정을 두 곳에서 하면 갈린다).
        """
        inbox, _ = channels

        _send(monkeypatch, channels)

        assert inbox[0][0] == 42

    def test_아이콘이_비지_않는다(self, monkeypatch, channels):
        """앱이 아는 다섯 밖으로 나가면 목록에서 아이콘이 빈다."""
        from app.api.routes.notifications import _MESSAGE_TYPE_MAP

        inbox, _ = channels
        _send(monkeypatch, channels)

        mapped = _MESSAGE_TYPE_MAP.get(inbox[0][3].upper())
        assert mapped in APP_KNOWN_TYPES

    def test_구독_안내는_매매_신호_아이콘을_달지_않는다(self, monkeypatch, channels):
        """`signal` 을 달면 목록에서 포착·체결 알림과 구별되지 않는다."""
        from app.api.routes.notifications import _MESSAGE_TYPE_MAP

        inbox, _ = channels
        _send(monkeypatch, channels)

        assert _MESSAGE_TYPE_MAP[inbox[0][3].upper()] == "system"


class TestTheAppSaysTheSameThing:
    """두 통로가 다른 말을 하면 고객이 한 사건을 두 가지로 읽는다(§178)."""

    def test_발송된_글의_모든_줄이_알림함_본문에도_있다(self, monkeypatch, channels):
        inbox, fanout_calls = channels

        _send(monkeypatch, channels, days_left=7, actual=7)

        _, sent_title, sent_message, _fields = fanout_calls[0]
        _, inbox_title, inbox_content, _ = inbox[0]
        assert inbox_title == sent_title
        for line in sent_message.split("\n"):
            if line.strip():
                assert line in inbox_content

    def test_디스코드만_받던_칸_셋이_앱에도_적힌다(self, monkeypatch, channels):
        """등급·만료일·남은 일수는 `embed_fields` 라 앱으로는 0줄이었다."""
        inbox, fanout_calls = channels

        _send(monkeypatch, channels, days_left=3, actual=3)

        _, _, _, fields = fanout_calls[0]
        content = inbox[0][2]
        for f in fields:
            assert f["name"] in content
            assert str(f["value"]) in content

    def test_따라잡기_발송이면_실제_남은_일수로_적는다(self, monkeypatch, channels):
        """★§178★ D-2 에 「3일 후 만료」 를 적으면 거짓 안내다.

        본문도 「남은 일수」 칸도 **실제 일수**를 말해야 한다 — 한 통 안에서
        본문과 칸이 어긋나던 것이 2026-08-26 에 고친 그 결함이다.
        """
        inbox, _ = channels

        _send(monkeypatch, channels, days_left=3, actual=2)

        content = inbox[0][2]
        assert "2일 후 만료됩니다" in content
        # ★D-day 부호는 한국어 관례다★ 2일 **남았으면** `D-2` 다 — 폰 배지
        #   (`licenseHeadNotice.licenseDaysBadgeText`)가 쓰는 그 글자다. 종전에는
        #   이 자리가 `D+2` 라 본문(「2일 후 만료」)과 거꾸로 말했다.
        assert "남은 일수: D-2" in content
        assert "D+2" not in content
        assert "3일 후 만료" not in content


class TestInboxFailureDoesNotSwallowTheSend:
    """알림함이 안 되는 날에도 바깥 채널은 종전 그대로 나가야 한다."""

    def test_알림함이_터져도_발송은_그대로_시도한다(self, monkeypatch, channels):
        inbox, fanout_calls = channels

        def _boom(*a, **kw):
            raise RuntimeError("DB down")

        monkeypatch.setattr(app_inbox, "save_user_inbox_message", _boom)

        result = _send(monkeypatch, channels)

        assert result["ok"] is True
        assert result["inbox"] is False      # 실패를 성공으로 위장하지 않는다
        assert len(fanout_calls) == 1

    def test_알림함_실패는_거짓으로_적힌다(self, monkeypatch, channels):
        """저장 함수가 `False` 를 돌려주면 결과도 `False` 여야 한다."""
        monkeypatch.setattr(app_inbox, "save_user_inbox_message",
                            lambda *a, **kw: False)

        result = _send(monkeypatch, channels)

        assert result["inbox"] is False


class TestNothingElseMoved:
    """이 회차가 **안 건드린** 것을 못질한다."""

    def test_이미_보낸_회는_알림함에도_안_적는다(self, monkeypatch, channels):
        """idempotency 는 종전 그대로 — 알림함이 그 게이트를 우회하면 안 된다."""
        inbox, fanout_calls = channels
        monkeypatch.setattr(reminder, "_already_sent",
                            lambda db, user_id, d, lic=None: True)

        result = _send(monkeypatch, channels)

        assert result["ok"] is False
        assert result["reason"] == "already_sent"
        assert inbox == []
        assert fanout_calls == []

    def test_모르는_임계값은_종전_그대로_거절한다(self, monkeypatch, channels):
        inbox, fanout_calls = channels

        result = _send(monkeypatch, channels, days_left=99)

        assert result["ok"] is False
        assert result["reason"] == "unknown_days_left"
        assert inbox == []
        assert fanout_calls == []
