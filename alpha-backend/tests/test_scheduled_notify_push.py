"""예약매매 푸시(FCM)가 **처음으로** 고객 폰에 나간다 — 토큰 자리에 `user_id` 를 넣던 자리.

★무엇이 있었나(2026-09-19 · 소스로 셌다 · BACKLOG ˢⁿᵖ-b′³ᵃ)★
`scheduled_strategy_engine._notify` 의 FCM 갈래는
``send_push(user_id, title, body)`` 였는데 `firebase_service.send_push` 의 첫 인자는
``token: str`` **FCM 디바이스 토큰**이다(`firebase_service.py:64~70`). 정수를 토큰
자리에 넣었으니 한 통도 배달되지 않았고, Firebase 가 초기화돼 있지 않으면 예외조차
없이 ``{"success": False}`` 로 끝나 로그에도 안 남았다 — 그래서 예약 매수 체결·청산·
물타기·분할·만료·서킷브레이커 정지까지 **엔진이 하는 말 전부**가 앱을 닫아 둔 고객
에게는 한 통도 도착하지 않았다.

이제 `_notify` 는 `user_push.send_user_push` 한 벌을 쓰고, 그 함수가 `DeviceToken` 에서
그 고객의 ``is_active`` 토큰들을 읽어 `send_batch_push` 로 보낸다.

이 시험이 깨지면 = 푸시가 다시 0통으로 돌아갔거나, 남의 단말로 새어 나가게 됐거나,
고객이 끈 알림을 무시하고 보내게 됐다는 뜻이다.
"""

from __future__ import annotations

import asyncio

import pytest

import app.engine.scheduled_strategy_engine as eng
import app.services.app_inbox as app_inbox
import app.services.firebase_service as firebase_service
import app.services.telegram_alert as telegram_alert
import app.services.user_push as user_push


# ── 가짜 DB ───────────────────────────────────────────────────────────────────

class _FakeQuery:
    def __init__(self, rows):
        self._rows = rows
        self._filters = []

    def filter(self, *args):
        self._filters.extend(args)
        return self

    def all(self):
        return self._rows


class _FakeSession:
    """`DeviceToken.token` 한 칸만 돌려주는 최소 세션. 실 DB 를 타지 않는다."""

    def __init__(self, rows, seen):
        self._rows = rows
        self._seen = seen
        self.closed = False

    def query(self, *cols):
        self._seen.append(cols)
        return _FakeQuery(self._rows)

    def close(self):
        self.closed = True


def _db_factory(tokens, seen=None):
    seen = seen if seen is not None else []
    return lambda: _FakeSession([(t,) for t in tokens], seen)


# ── 통로 붙잡기 ───────────────────────────────────────────────────────────────

@pytest.fixture
def channels(monkeypatch):
    """세 통로를 각각 붙잡는다. 어느 쪽도 실제 DB·네트워크를 타지 않는다."""
    inbox: list = []
    telegram: list = []
    pushes: list = []

    monkeypatch.setattr(
        app_inbox, "save_user_inbox_message",
        lambda user_id, title, content, **kw: inbox.append((user_id, title, content)) or True,
    )
    monkeypatch.setattr(
        telegram_alert, "send_telegram_alert",
        lambda msg, **kw: telegram.append(msg) or True,
    )
    monkeypatch.setattr(
        user_push, "send_user_push",
        lambda **kw: pushes.append(kw) or {"sent": 1, "failed": 0, "devices": 1,
                                           "skipped": None, "error": None},
    )
    return inbox, telegram, pushes


class TestEngineAlertReachesThePhone:
    """앱을 닫아 둔 고객이 그 순간에 아는가."""

    def test_체결_알림이_그_고객에게_푸시된다(self, channels):
        _inbox, _tg, pushes = channels
        asyncio.run(eng._notify(
            "🎯 예약 매수 체결 — 삼성전자", "체결가 70,000 · 수량 10주", user_id=7))
        (call,) = pushes
        assert call["user_id"] == 7
        assert call["title"] == "🎯 예약 매수 체결 — 삼성전자"
        assert call["body"] == "체결가 70,000 · 수량 10주"

    def test_토큰_자리에_user_id_를_넣지_않는다(self, channels):
        """★이 시험이 그 결함 자체다★ 첫 인자가 토큰이면 정수는 한 통도 못 간다."""
        _inbox, _tg, pushes = channels
        asyncio.run(eng._notify("제목", "본문", user_id=11))
        (call,) = pushes
        assert "token" not in call
        assert call["user_id"] == 11

    def test_주인을_모르면_한_통도_안_간다(self, channels):
        """`user_id=None` 은 전체 공지다 — 남의 계좌 이야기를 모두에게 보내지 않는다."""
        _inbox, _tg, pushes = channels
        asyncio.run(eng._notify("제목", "본문"))
        assert pushes == []

    def test_세_통로가_같은_글자를_적는다(self, channels):
        inbox, telegram, pushes = channels
        asyncio.run(eng._notify("🔻 자동보유선 청산 — 카카오", "실현 -12,000", user_id=9))
        (_uid, title, body), = inbox
        (call,) = pushes
        assert call["title"] == title and call["body"] == body
        assert title in telegram[0] and body in telegram[0]

    def test_푸시가_죽어도_매매는_안_멈춘다(self, channels, monkeypatch):
        inbox, telegram, _pushes = channels

        def _boom(**kw):
            raise RuntimeError("firebase down")

        monkeypatch.setattr(user_push, "send_user_push", _boom)
        asyncio.run(eng._notify("제목", "본문", user_id=3))   # 예외가 밖으로 나오면 실패다
        assert len(inbox) == 1 and len(telegram) == 1


class TestCategoryMatchesTheEvent:
    """체결이 아닌 것을 「체결 알림」 토글 아래에 숨기지 않는다."""

    def test_체결은_execution_이다(self, channels):
        _i, _t, pushes = channels
        asyncio.run(eng._notify("🎯 예약 매수 체결", "본문", user_id=1))
        assert pushes[0]["category"] == user_push.CATEGORY_EXECUTION

    def test_서킷브레이커_정지는_system_이다(self, channels):
        _i, _t, pushes = channels
        asyncio.run(eng._cb_notify_safe("⛔ 자동 정지", "연속 실패", 5))
        assert pushes[0]["category"] == user_push.CATEGORY_SYSTEM


class TestSendUserPushIsHonest:
    """보내지 않은 것을 보냈다고 하지 않는다(§178)."""

    def test_그_고객_토큰들로만_보낸다(self, monkeypatch):
        seen: list = []
        sent: list = []
        monkeypatch.setattr(user_push, "_category_enabled", lambda uid, cat: True)
        monkeypatch.setattr(
            firebase_service, "send_batch_push",
            lambda **kw: sent.append(kw) or {"success_count": 2, "failure_count": 0},
        )
        out = user_push.send_user_push(
            user_id=4, title="제목", body="본문",
            db_factory=_db_factory(["tok-a", "tok-b"], seen),
        )
        assert sent[0]["tokens"] == ["tok-a", "tok-b"]
        assert out["sent"] == 2 and out["devices"] == 2 and out["skipped"] is None

    def test_단말이_없으면_no_device(self, monkeypatch):
        monkeypatch.setattr(user_push, "_category_enabled", lambda uid, cat: True)
        monkeypatch.setattr(
            firebase_service, "send_batch_push",
            lambda **kw: pytest.fail("단말이 없는데 발송을 시도했다"),
        )
        out = user_push.send_user_push(
            user_id=4, title="제목", body="본문", db_factory=_db_factory([]))
        assert out == {"sent": 0, "failed": 0, "devices": 0,
                       "skipped": "no_device", "error": None}

    def test_고객이_껐으면_안_보낸다(self, monkeypatch):
        monkeypatch.setattr(user_push, "_category_enabled", lambda uid, cat: False)
        monkeypatch.setattr(
            firebase_service, "send_batch_push",
            lambda **kw: pytest.fail("고객이 끈 알림을 보냈다"),
        )
        out = user_push.send_user_push(
            user_id=4, title="제목", body="본문", db_factory=_db_factory(["tok"]))
        assert out["skipped"] == "category_off" and out["sent"] == 0

    def test_주인을_모르면_no_user(self, monkeypatch):
        monkeypatch.setattr(
            firebase_service, "send_batch_push",
            lambda **kw: pytest.fail("주인 없는 푸시를 보냈다"),
        )
        out = user_push.send_user_push(user_id=None, title="제목", body="본문")
        assert out["skipped"] == "no_user"

    def test_0건_발송을_성공이라_하지_않는다(self, monkeypatch):
        monkeypatch.setattr(user_push, "_category_enabled", lambda uid, cat: True)
        monkeypatch.setattr(
            firebase_service, "send_batch_push",
            lambda **kw: {"success_count": 0, "failure_count": 1, "error": "Firebase 미초기화"},
        )
        out = user_push.send_user_push(
            user_id=4, title="제목", body="본문", db_factory=_db_factory(["tok"]))
        assert out["sent"] == 0 and out["error"] == "Firebase 미초기화"

    def test_예외는_실패로_적고_삼키지_않는다(self, monkeypatch):
        monkeypatch.setattr(user_push, "_category_enabled", lambda uid, cat: True)

        def _boom(**kw):
            raise RuntimeError("network down")

        monkeypatch.setattr(firebase_service, "send_batch_push", _boom)
        out = user_push.send_user_push(
            user_id=4, title="제목", body="본문", db_factory=_db_factory(["tok"]))
        assert out["sent"] == 0 and out["failed"] == 1 and "network down" in out["error"]

    def test_세션은_반드시_닫는다(self, monkeypatch):
        seen: list = []
        sessions: list = []
        monkeypatch.setattr(user_push, "_category_enabled", lambda uid, cat: True)
        monkeypatch.setattr(
            firebase_service, "send_batch_push",
            lambda **kw: {"success_count": 1, "failure_count": 0},
        )

        def _factory():
            s = _FakeSession([("tok",)], seen)
            sessions.append(s)
            return s

        user_push.send_user_push(user_id=4, title="제목", body="본문", db_factory=_factory)
        assert sessions[0].closed is True


class TestNoOtherCallerStillPassesUserIdAsToken:
    """같은 실수가 다시 들어오지 않게 못질한다."""

    def test_엔진에_send_push_직접호출이_없다(self):
        import inspect
        src = inspect.getsource(eng)
        assert "from app.services.firebase_service import send_push" not in src
        assert "send_push, user_id" not in src
