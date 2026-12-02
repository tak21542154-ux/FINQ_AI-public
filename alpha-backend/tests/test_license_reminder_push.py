# -*- coding: utf-8 -*-
"""라이선스 «만료 예고» 가 **폰 푸시로도** 간다 — 앱을 안 열어 둔 고객을 위해.

★무엇이 있었나(2026-09-20 · 소스로 셌다 · BACKLOG ˡᶜⁿ-a³)★
앞 조각이 만료 예고를 앱 알림함에 적게 했다. 그런데 알림함은 **고객이 앱을 열어야
보이는 곳**이다 — 텔레그램·디스코드·슬랙을 하나도 연결하지 않은 고객(이 조각이
구하려던 바로 그 고객)은 앱을 안 열면 「내일부터 이용이 중단됩니다」 를 만료일까지
못 본다. 돈을 내고 쓰는 고객이 예고 없이 끊기는 자리다.

이제 같은 안내가 그 고객의 **활성 단말**로도 간다(`user_push.send_user_push` —
코인 봇·예약매매 엔진·주문 체결 알림이 쓰는 그 한 벌).

이 시험이 깨지면 = 만료 예고가 다시 «앱을 열어야 보이는 곳» 으로만 돌아갔거나,
폰이 한 사건에 두 번 울게 됐거나, 푸시가 제 카테고리를 잃어 고객이 끌 수 없게 됐다는 뜻이다.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

import app.services.app_inbox as app_inbox
import app.services.license_reminder as reminder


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
def wired(monkeypatch):
    """세 통로를 각각 붙잡는다. 어느 쪽도 실제 DB·네트워크·FCM 을 타지 않는다."""
    inbox: list = []
    fanout_calls: list = []
    pushes: list = []

    def _save(user_id, title, content, message_type=app_inbox.BOT_ALERT_TYPE):
        inbox.append((user_id, title, content, message_type))
        return True

    def _fanout(db, user_id, *, title, message, embed_fields=None):
        fanout_calls.append((user_id, title, message, embed_fields))
        # 바깥 채널을 하나도 연결하지 않은 고객 — 이 시험이 재려는 그 고객이다.
        return {"telegram": None, "discord": None, "slack": None,
                "channels_tried": [], "channels_ok": []}

    def _push(*, user_id, title, body, category, data=None):
        pushes.append({"user_id": user_id, "title": title, "body": body,
                       "category": category, "data": data})
        return {"sent": 2, "failed": 0, "devices": 2, "skipped": None, "error": None}

    monkeypatch.setattr(app_inbox, "save_user_inbox_message", _save)
    monkeypatch.setattr(reminder, "notify_user", _fanout)
    monkeypatch.setattr(reminder, "send_user_push", _push)
    monkeypatch.setattr(reminder, "_already_sent",
                        lambda db, user_id, d, lic=None: False)
    monkeypatch.setattr(reminder, "_mark_sent",
                        lambda db, user_id, d, lic: None)
    monkeypatch.setattr(reminder, "inbox_already_written",
                        lambda db, user_id, d, lic=None: False)
    monkeypatch.setattr(reminder, "mark_inbox_written",
                        lambda db, user_id, d, lic=None: True)
    return inbox, fanout_calls, pushes


def _send(wired, days_left=1, actual=None, end_offset_days=1):
    end = datetime.now(timezone.utc) + timedelta(days=end_offset_days)
    return reminder.send_one_reminder(
        db=object(),
        user=_FakeUser(),
        license_obj=_FakeLicense(end),
        days_left=days_left,
        actual_days_left=actual,
    )


class TestPushGoesOut:
    def test_push_is_sent_to_the_owner(self, wired):
        _inbox, _fan, pushes = wired
        res = _send(wired)
        assert len(pushes) == 1, "만료 예고가 폰으로 한 통도 안 갔다"
        assert pushes[0]["user_id"] == 42

    def test_result_reports_push_separately(self, wired):
        res = _send(wired)
        # ★합치지 않는다(§178)★ 알림함·바깥 채널·푸시는 각자 제 이름으로 남는다.
        assert res["push"]["sent"] == 2
        assert res["push"]["skipped"] is None
        assert "inbox" in res and "channels_ok" in res

    def test_three_channels_do_not_block_each_other(self, wired):
        inbox, fan, pushes = wired
        _send(wired)
        assert len(inbox) == 1 and len(fan) == 1 and len(pushes) == 1

    def test_inbox_failure_does_not_stop_the_push(self, wired, monkeypatch):
        _inbox, _fan, pushes = wired
        monkeypatch.setattr(reminder, "_save_license_inbox",
                            lambda *a, **k: False)
        res = _send(wired)
        assert res["inbox"] is False
        assert len(pushes) == 1, "알림함이 터졌다고 폰까지 조용하면 안 된다"


class TestCustomerCanTurnItOff:
    def test_category_is_system_not_execution(self, wired):
        _inbox, _fan, pushes = wired
        _send(wired)
        # 구독 안내는 체결이 아니다 — 「시스템 알림」 토글 아래여야 고객이 끌 수 있다.
        assert pushes[0]["category"] == reminder.LICENSE_PUSH_CATEGORY == "system"

    def test_data_type_marks_it_as_a_license_reminder(self, wired):
        _inbox, _fan, pushes = wired
        _send(wired)
        assert pushes[0]["data"] == {"type": "license_reminder"}


class TestNoNewWords:
    def test_title_is_the_same_as_the_other_channels(self, wired):
        inbox, fan, pushes = wired
        _send(wired)
        assert pushes[0]["title"] == fan[0][1] == inbox[0][1]

    def test_body_line_appears_verbatim_in_the_sent_message(self, wired):
        _inbox, fan, pushes = wired
        _send(wired)
        message = fan[0][2]
        assert pushes[0]["body"] in message, "푸시가 발송 글에 없는 말을 지어냈다"

    def test_catchup_push_says_the_real_days_left(self, wired):
        """따라잡기 발송이면 푸시도 **실제** 남은 일수를 말한다(§178)."""
        _inbox, _fan, pushes = wired
        _send(wired, days_left=3, actual=2, end_offset_days=2)
        body = pushes[0]["body"]
        assert "2일 후 만료" in body
        assert "3일 후 만료" not in body


class TestItDoesNotRingTwice:
    def test_no_push_when_the_other_path_already_announced(self, wired, monkeypatch):
        _inbox, fan, pushes = wired
        monkeypatch.setattr(reminder, "inbox_already_written",
                            lambda db, user_id, d, lic=None: True)
        res = _send(wired)
        assert pushes == [], "같은 주기·같은 임계값에 폰이 두 번 울었다"
        assert res["push"]["skipped"] == "already_announced"
        assert res["push"]["sent"] == 0
        # ★바깥 채널은 막지 않는다★ 줄어드는 것은 알림함과 푸시뿐이다.
        assert len(fan) == 1


class TestFailureIsNotDressedUpAsSuccess:
    def test_push_exception_is_reported_not_swallowed(self, wired, monkeypatch):
        def _boom(**kwargs):
            raise RuntimeError("firebase down")

        monkeypatch.setattr(reminder, "send_user_push", _boom)
        res = _send(wired)
        assert res["ok"] is True, "푸시 실패가 안내 전체를 죽이면 안 된다"
        assert res["push"]["sent"] == 0
        assert "firebase down" in (res["push"]["error"] or "")

    def test_skipped_reason_is_carried_through(self, wired, monkeypatch):
        monkeypatch.setattr(
            reminder, "send_user_push",
            lambda **k: {"sent": 0, "failed": 0, "devices": 0,
                         "skipped": "category_off", "error": None},
        )
        res = _send(wired)
        # 고객이 끈 것이지 «보냈다» 가 아니다 — 사유가 그대로 남아야 답할 수 있다.
        assert res["push"]["skipped"] == "category_off"
