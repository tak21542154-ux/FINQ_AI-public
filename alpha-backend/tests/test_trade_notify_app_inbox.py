# -*- coding: utf-8 -*-
"""주문 «체결·접수» 알림이 **앱 알림함에도** 남는다 — 텔레그램을 안 연결한 고객을 위해.

★무엇이 있었나(2026-09-19 · 소스로 셌다 · BACKLOG ˢⁿᵖ-b′³ᵇ)★
`trade_telegram_notifier.notify_trade_execution` · `notify_trade_accepted` 는
통로가 **텔레그램 하나**뿐이었다 — 첫 줄이 `_resolve_chat_id(user_id)` 이고
`User.telegram_chat_id` 가 비면 거기서 조용히 ``False`` 를 돌려주고 끝난다.
이 두 함수를 부르는 곳은 셋이다:
  ⑴ `api/routes/instances.py:1033·1046` — 앱·PC 에서 낸 주문의 접수/체결
  ⑵ `api/routes/user_settings.py:170·181` — 데스크톱 시스템 트레이딩 훅
  ⑶ `engine/order_engine.py:564` — 주문 큐 엔진의 체결(`schedule_async_notify`)
즉 텔레그램을 연결하지 않은 고객은 **자기 주문이 체결됐는지 접수됐는지 앱
어디에서도 다시 볼 수 없었다.** 코인 봇(`ˢⁿᵖ-b′` · `370d1722e`)·예약매매 엔진
(`ˢⁿᵖ-b′³` · `aaf2a840b`)이 겪던 그 병이고, 고치는 길도 같은 한 벌
(`app_inbox.save_user_inbox_message`)이다.

이 시험이 깨지면 = 매매 알림이 다시 텔레그램 한 통로로 돌아갔거나, 주인을 안
가려 남의 체결이 **전체 공지**로 새어 나가게 됐다는 뜻이다.
"""

from __future__ import annotations

import asyncio

import pytest

import app.services.app_inbox as app_inbox
import app.services.trade_telegram_notifier as notifier

APP_KNOWN_TYPES = {"execution", "target", "stop_loss", "system", "signal"}


@pytest.fixture
def channels(monkeypatch):
    """두 통로를 각각 붙잡는다. 어느 쪽도 실제 DB·네트워크를 타지 않는다."""
    inbox: list = []
    telegram: list = []

    def _save(user_id, title, content, message_type=app_inbox.BOT_ALERT_TYPE):
        inbox.append((user_id, title, content, message_type))
        return True

    monkeypatch.setattr(app_inbox, "save_user_inbox_message", _save)
    monkeypatch.setattr(notifier, "_resolve_chat_id", lambda user_id: "chat-777")
    monkeypatch.setattr(notifier, "_send_sync",
                        lambda chat_id, text: telegram.append((chat_id, text)) or True)

    async def _send_async(chat_id, text):
        telegram.append((chat_id, text))
        return True

    monkeypatch.setattr(notifier, "_send_async", _send_async)
    return inbox, telegram


def _execution(**kw):
    args = dict(user_id=7, side="매수", stock_name="삼성전자", stock_code="005930",
                qty=10, price=71_000.0)
    args.update(kw)
    return notifier.notify_trade_execution(**args)


def _accepted(**kw):
    args = dict(user_id=7, side="매도", stock_name="삼성전자", stock_code="005930",
                qty=10, price=0.0)
    args.update(kw)
    return notifier.notify_trade_accepted(**args)


class TestTelegramIsNoLongerTheOnlyWay:
    """텔레그램을 안 연결해도 앱에서 볼 수 있는가."""

    def test_체결이_텔레그램_미연결_고객에게도_알림함_한_줄로_남는다(self, monkeypatch, channels):
        inbox, telegram = channels
        monkeypatch.setattr(notifier, "_resolve_chat_id", lambda user_id: None)

        sent = _execution()

        assert telegram == []          # 종전 그대로 — 발송은 한 통도 안 는다
        assert sent is False           # 돌려주는 값의 뜻은 «텔레그램 발송» 그대로다
        assert len(inbox) == 1
        uid, title, content, mtype = inbox[0]
        assert uid == 7
        assert "체결" in title and "삼성전자" in title
        assert "005930" in content

    def test_접수도_같다(self, monkeypatch, channels):
        inbox, telegram = channels
        monkeypatch.setattr(notifier, "_resolve_chat_id", lambda user_id: None)

        assert _accepted() is False
        assert telegram == []
        assert len(inbox) == 1
        assert "접수" in inbox[0][1]

    def test_비동기_체결도_같다(self, monkeypatch, channels):
        inbox, telegram = channels
        monkeypatch.setattr(notifier, "_resolve_chat_id", lambda user_id: None)

        sent = asyncio.run(notifier.notify_trade_execution_async(
            user_id=7, side="매수", stock_name="삼성전자", stock_code="005930",
            qty=10, price=71_000.0,
        ))

        assert sent is False
        assert telegram == []
        assert len(inbox) == 1

    def test_연결한_고객은_두_통로_다_받는다(self, channels):
        inbox, telegram = channels

        assert _execution() is True
        assert len(inbox) == 1
        assert len(telegram) == 1      # ★발송은 한 통도 안 는다★ 종전과 같은 한 통


class TestTheTwoChannelsSayTheSameThing:
    """★문구를 여기서 새로 짓지 않는다(§178)★ 두 통로가 다른 말을 하면 안 된다."""

    def test_본문의_모든_줄이_발송된_글에도_있다(self, channels):
        inbox, telegram = channels
        _execution()
        _, text = telegram[0]
        plain_sent = notifier._plain_text(text)

        for line in inbox[0][2].split("\n"):
            assert line in plain_sent

    def test_알림함은_평문이다(self, channels):
        """폰 알림 화면은 HTML 을 그리지 않는다 — `<b>` 가 글자로 보인다."""
        inbox, _ = channels
        _execution()
        _, title, content, _t = inbox[0]
        for chunk in ("<b>", "</b>", "<code>", "</code>"):
            assert chunk not in title
            assert chunk not in content

    def test_구분선_줄은_안_적는다(self, channels):
        inbox, _ = channels
        _execution()
        assert all(set(ln.strip()) - {"─"} for ln in inbox[0][2].split("\n"))

    def test_체결단가를_못_잰_회도_그대로_적는다(self, channels):
        """★0원이라고 적지 않는다★ 텔레그램이 「체결단가 미확인」 이면 앱도 그렇다."""
        inbox, telegram = channels
        _execution(price=None)
        assert "체결단가 미확인" in inbox[0][2]
        assert "체결단가 미확인" in notifier._plain_text(telegram[0][1])


class TestAcceptedIsNotAFill:
    """★접수는 체결이 아니다(§178)★ 목록에서 둘이 구별돼야 한다."""

    def test_타입이_서로_다르다(self, channels):
        inbox, _ = channels
        _execution()
        _accepted()
        assert inbox[0][3] == notifier.TRADE_EXECUTION_TYPE
        assert inbox[1][3] == notifier.TRADE_ACCEPTED_TYPE
        assert inbox[0][3] != inbox[1][3]

    def test_접수_본문은_체결이_아니라고_말한다(self, channels):
        inbox, _ = channels
        _accepted()
        assert "체결이 아닙니다" in inbox[0][2]

    def test_두_타입_다_앱이_아는_다섯_안에_떨어진다(self):
        """모르는 타입이면 폰 알림 화면의 아이콘이 빈다."""
        from app.api.routes.notifications import _MESSAGE_TYPE_MAP

        for t in (notifier.TRADE_EXECUTION_TYPE, notifier.TRADE_ACCEPTED_TYPE):
            assert t in _MESSAGE_TYPE_MAP, t
            assert _MESSAGE_TYPE_MAP[t] in APP_KNOWN_TYPES
        assert _MESSAGE_TYPE_MAP[notifier.TRADE_EXECUTION_TYPE] == "execution"


class TestOneChannelFailingDoesNotTakeTheOther:
    """두 통로는 서로를 막지 않는다."""

    def test_알림함이_터져도_텔레그램은_나간다(self, monkeypatch, channels):
        _, telegram = channels

        def _boom(*a, **kw):
            raise RuntimeError("DB down")
        monkeypatch.setattr(app_inbox, "save_user_inbox_message", _boom)

        assert _execution() is True
        assert len(telegram) == 1

    def test_텔레그램이_터져도_알림함은_남는다(self, monkeypatch, channels):
        """★이 순서가 중요하다★ 알림함을 먼저 적는다 — 텔레그램이 죽어도 앱에는 남는다."""
        inbox, _ = channels

        def _boom(chat_id, text):
            raise RuntimeError("telegram down")
        monkeypatch.setattr(notifier, "_send_sync", _boom)

        with pytest.raises(RuntimeError):
            _execution()
        assert len(inbox) == 1


class TestOwnerlessRowsNeverLeak:
    """★주인을 모르면 한 줄도 안 적는다(§178)★ `user_id=None` 은 **전체 공지**다."""

    def test_주인이_없으면_DB_를_열지도_않는다(self, monkeypatch):
        opened: list = []
        import app.db.database as database
        monkeypatch.setattr(database, "SessionLocal",
                            lambda: opened.append(1) or (_ for _ in ()).throw(AssertionError()))
        monkeypatch.setattr(notifier, "_resolve_chat_id", lambda user_id: None)

        for bad in (None, 0, -1, True, "7"):
            assert notifier._save_trade_inbox(
                bad, "🟢 매수 체결", "삼성전자", "005930",
                notifier.TRADE_EXECUTION_TYPE) is False
        assert opened == []


class TestTheRowIsActuallyReadable:
    """★모의로만 재지 않는다(§178)★ 진짜 세션에 적고, 라우터와 **같은 조건**으로 읽는다."""

    @pytest.fixture
    def real_session(self, monkeypatch):
        from sqlalchemy import create_engine
        from sqlalchemy.orm import sessionmaker
        from sqlalchemy.pool import StaticPool

        import app.db.database as database
        from app.models.models import Message

        engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Message.__table__.create(bind=engine)
        Session = sessionmaker(bind=engine)
        monkeypatch.setattr(database, "SessionLocal", Session)
        return Session

    def test_체결_한_줄이_그_고객에게만_보인다(self, real_session, monkeypatch):
        """`notify_trade_execution` 부터 끝까지 — 중간에 모의를 두지 않는다(텔레그램만 막는다)."""
        from app.api.routes.notifications import _message_to_notification
        from app.models.models import Message

        monkeypatch.setattr(notifier, "_resolve_chat_id", lambda user_id: None)

        assert _execution() is False   # 텔레그램 미연결 고객

        db = real_session()
        try:
            mine = db.query(Message).filter(
                (Message.user_id == 7) | (Message.user_id.is_(None))).all()
            assert len(mine) == 1
            assert _message_to_notification(mine[0])["type"] == "execution"

            others = db.query(Message).filter(
                (Message.user_id == 99) | (Message.user_id.is_(None))).all()
            assert others == []
        finally:
            db.close()


class TestTheRouteActuallyShowsIt:
    """★BACKLOG ˢⁿᵖ-b′³ᵇ¹ 의 남은 조각★ 위 시험은 라우터의 되읽기 함수
    (`_message_to_notification`)를 직접 불렀다 — 진짜 벽은 '폰 화면에서 눈으로
    못 봤다'였지만, 그 사이에 있는 FastAPI 라우트(인증·조회조건·정렬·직렬화)는
    아직 한 번도 안 거쳤다. 여기서는 `GET /api/notifications` 를 그대로 쳐서
    고객이 실제로 받는 JSON 에 체결이 `execution` 아이콘으로 서는지 본다."""

    @pytest.fixture
    def real_session(self, monkeypatch):
        from sqlalchemy import create_engine
        from sqlalchemy.orm import sessionmaker
        from sqlalchemy.pool import StaticPool

        import app.db.database as database
        from app.models.models import Message

        engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Message.__table__.create(bind=engine)
        Session = sessionmaker(bind=engine)
        monkeypatch.setattr(database, "SessionLocal", Session)
        return Session

    def test_체결_알림이_실제_라우트_응답에_execution_아이콘으로_뜬다(self, real_session, monkeypatch):
        from unittest.mock import MagicMock, patch

        from fastapi import FastAPI
        from fastapi.testclient import TestClient

        from app.api import deps
        from app.api.routes.notifications import router as notifications_router
        from app.db.database import get_db

        monkeypatch.setattr(notifier, "_resolve_chat_id", lambda user_id: None)
        assert _execution() is False   # 텔레그램 미연결 — 앱 알림함에만 남는다

        session = real_session()
        try:
            user = MagicMock()
            user.id = 7

            app = FastAPI()
            app.dependency_overrides[deps.get_current_user] = lambda: user
            app.dependency_overrides[get_db] = lambda: session
            app.include_router(notifications_router)

            with patch(
                "app.api.routes.notifications.get_audit_logs", return_value=[]
            ):
                body = TestClient(app).get("/api/notifications").json()

            exec_items = [i for i in body["items"] if i["type"] == "execution"]
            assert len(exec_items) == 1
            assert "삼성전자" in exec_items[0]["title"] + exec_items[0]["message"]
        finally:
            session.close()
