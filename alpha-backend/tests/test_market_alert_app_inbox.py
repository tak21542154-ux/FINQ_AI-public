"""보유종목 도달 알림이 **앱 알림함에도** 남는다 — 텔레그램을 안 연결한 고객을 위해.

★무엇이 있었나(2026-09-23 · 소스로 셌다 · BACKLOG ᵈʳᵛ-h⁴ᵐ¹ᵉ³)★
PC 는 보유종목이 평균단가 대비 ±2/5/10% 에 닿으면
`POST /api/user/telegram/market-alert` 를 부른다. 그 경로의 통로는 텔레그램
**하나뿐**이었다 — `notify_market_alert` 는 `telegram_chat_id` 가 비어 있거나
알림을 꺼 둔 고객에게 조용히 ``False`` 를 돌려주고 끝난다. 즉 텔레그램을 연결하지
않은 고객은 그 도달을 **폰·PC 어디에서도** 볼 수 없었다(앱 「알림」 화면은
`Message` 표를 읽는데 이 경로는 거기에 한 줄도 안 적었다).

이 시험이 깨지면 = 도달 알림이 다시 텔레그램 한 통로로 돌아갔거나(텔레그램 없는
고객이 다시 깜깜이가 된다), 재시도 세 번이 알림함에 세 줄로 서게 됐다는 뜻이다.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

import app.services.app_inbox as app_inbox
import app.api.routes.user_settings as user_settings


class _User:
    def __init__(self, uid: int) -> None:
        self.id = uid
        self.telegram_chat_id = None


@pytest.fixture
def channels(monkeypatch):
    """두 통로를 각각 붙잡는다. 어느 쪽도 실제 DB·네트워크를 타지 않는다."""
    inbox: list = []
    telegram: list = []
    monkeypatch.setattr(
        user_settings, "save_user_inbox_message",
        lambda user_id, title, content, **kw: inbox.append((user_id, title, content, kw)) or True,
    )
    monkeypatch.setattr(
        user_settings, "notify_market_alert",
        lambda user_id, title, body: telegram.append((user_id, title, body)) or False,
    )
    return inbox, telegram


def _call(payload_title: str = "📉 삼성전자 평단 대비 10% 손실",
          payload_body: str = "평가손익 -1,200,000원"):
    payload = user_settings.MarketAlertPayload(title=payload_title, body=payload_body)
    return user_settings.send_market_alert_endpoint(payload, current_user=_User(7))


class TestDohalAlertReachesTheApp:
    """텔레그램을 안 연결해도 앱에서 볼 수 있는가."""

    def test_알림함에_그_고객_행으로_남는다(self, channels):
        inbox, _ = channels
        _call()
        # ★종전 코드는 여기서 0 건이었다★ 텔레그램 한 통로뿐이었다.
        assert len(inbox) == 1
        uid, title, content, _kw = inbox[0]
        assert (uid, title, content) == (7, "📉 삼성전자 평단 대비 10% 손실", "평가손익 -1,200,000원")

    def test_문구를_새로_짓지_않는다(self, channels):
        """알림함과 텔레그램이 **같은 말**을 한다 — 한쪽만 고치면 고객이 한 사건을 둘로 읽는다."""
        inbox, telegram = channels
        _call()
        assert (inbox[0][1], inbox[0][2]) == (telegram[0][1], telegram[0][2])

    def test_텔레그램도_종전_그대로_나간다(self, channels):
        """알림함을 더한 것이지 텔레그램을 대신한 것이 아니다."""
        _inbox, telegram = channels
        _call()
        assert telegram == [(7, "📉 삼성전자 평단 대비 10% 손실", "평가손익 -1,200,000원")]

    def test_알림함에_적혔다고_보냈다고_말하지_않는다(self, channels):
        """`ok` 는 **텔레그램 발송** 여부다 — PC 가 그 값으로 재시도·쿨다운을 판정한다(§178)."""
        res = _call()
        assert res["ok"] is False   # 텔레그램은 실패했다(위 fixture 가 False 를 준다)
        assert res["saved"] is True  # 알림함에는 남았다 — 다른 사실이다

    def test_재시도_세_번이_세_줄이_되지_않게_창을_준다(self, channels):
        inbox, _ = channels
        _call()
        assert inbox[0][3].get("dedupe_sec") == user_settings._MARKET_ALERT_DEDUPE_SEC
        assert user_settings._MARKET_ALERT_DEDUPE_SEC > 0


class _FakeQuery:
    def __init__(self, rows): self._rows = rows
    def filter(self, *a, **k): return self
    def order_by(self, *a, **k): return self
    def first(self): return self._rows[0] if self._rows else None


class _FakeRow:
    def __init__(self, created_at): self.created_at = created_at


class _FakeSession:
    def __init__(self, existing): self.existing = existing; self.added = []
    def query(self, *a, **k): return _FakeQuery(self.existing)
    def add(self, obj): self.added.append(obj)
    def commit(self): pass
    def rollback(self): pass
    def close(self): pass


class TestDedupeWindow:
    """같은 도달이 알림함에 여러 줄로 서지 않는가."""

    def _run(self, monkeypatch, existing, dedupe_sec):
        import app.db.database as database
        session = _FakeSession(existing)
        monkeypatch.setattr(database, "SessionLocal", lambda: session)
        ok = app_inbox.save_user_inbox_message(7, "제목", "본문", dedupe_sec=dedupe_sec)
        return ok, session.added

    def test_창_안에_같은_줄이_있으면_다시_안_적는다(self, monkeypatch):
        recent = _FakeRow(datetime.now(timezone.utc) - timedelta(seconds=30))
        ok, added = self._run(monkeypatch, [recent], 600)
        assert ok is True     # 「그 줄이 알림함에 있다」는 뜻이다
        assert added == []    # 없던 줄을 만들지는 않았다

    def test_창_밖의_옛_줄은_막지_않는다(self, monkeypatch):
        """한 시간 쿨다운 뒤의 재도달은 **새 사건**이다 — 그것까지 삼키면 고객이 못 본다."""
        old = _FakeRow(datetime.now(timezone.utc) - timedelta(seconds=3600))
        ok, added = self._run(monkeypatch, [old], 600)
        assert ok is True
        assert len(added) == 1

    def test_창을_안_주면_종전처럼_묻지도_않고_적는다(self, monkeypatch):
        recent = _FakeRow(datetime.now(timezone.utc))
        ok, added = self._run(monkeypatch, [recent], None)
        assert ok is True
        assert len(added) == 1

    def test_시각을_모르는_행은_방금_적힌_것으로_본다(self, monkeypatch):
        """DB 가 시각을 안 실어 준 회에 「오래됐다」로 보면 같은 말이 두 줄 선다."""
        ok, added = self._run(monkeypatch, [_FakeRow(None)], 600)
        assert ok is True
        assert added == []

    def test_tz_없는_시각도_UTC_로_읽는다(self, monkeypatch):
        """SQLite 는 tz 를 안 싣는다 — 그 회에 비교가 터지면 알림함이 통째로 막힌다."""
        naive = _FakeRow(datetime.now(timezone.utc).replace(tzinfo=None))
        ok, added = self._run(monkeypatch, [naive], 600)
        assert ok is True
        assert added == []
