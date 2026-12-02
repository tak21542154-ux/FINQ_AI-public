"""코인 봇 알림이 **앱 알림함에도** 남는다 — 텔레그램을 안 연결한 고객을 위해.

★무엇이 있었나(2026-09-19 · 소스로 셌다 · BACKLOG ˢⁿᵖ-b)★ 앞 회차(`06e6aab17`)가
`WildSniperBot._notify` 의 죽은 import 를 고쳐 텔레그램 통로를 살렸다. 그런데 그
통로는 **하나뿐**이다 — `trade_telegram_notifier.notify_market_alert` 는
`_resolve_chat_id(user_id)` 가 비면 조용히 ``False`` 를 돌려주고 끝난다. 즉
`User.telegram_chat_id` 가 비어 있는 고객은 봇이 신호를 포착하든 청산하든 일일
손실한도로 스스로 멈추든 **앱 어디에서도 볼 수 없었다.**

이제 `_notify` 는 같은 문구를 `Message(user_id=그 고객)` 으로 남긴다.
`/api/notifications`·`/api/messages` 가 `user_id == 나` 인 행을 읽으므로 앱
알림함에 뜬다.

이 시험이 깨지면 = 봇 알림이 다시 텔레그램 한 통로로 돌아갔거나, 주인을 안 가려
남의 계좌 이야기가 **전체 공지**로 새어 나가게 됐다는 뜻이다.
"""

from __future__ import annotations

import pytest

import app.services.app_inbox as app_inbox
import app.services.trade_telegram_notifier as notifier
from app.engine.wild_sniper import SniperConfig, WildSniperBot


def _make_bot(tmp_path) -> WildSniperBot:
    cfg = SniperConfig(
        api_key="test",
        api_secret="test",
        is_testnet=True,
        csv_log_path=str(tmp_path / "sniper.csv"),
    )
    return WildSniperBot(instance_id=4242, config=cfg)


@pytest.fixture
def channels(monkeypatch):
    """두 통로를 각각 붙잡는다. 어느 쪽도 실제 DB·네트워크를 타지 않는다."""
    inbox: list = []
    telegram: list = []
    monkeypatch.setattr(
        app_inbox, "save_user_inbox_message",
        lambda user_id, title, content, **kw: inbox.append((user_id, title, content)) or True,
    )
    monkeypatch.setattr(
        notifier, "notify_market_alert",
        lambda user_id, title, body: telegram.append((user_id, title, body)) or True,
    )
    return inbox, telegram


class TestBotAlertReachesTheApp:
    """텔레그램을 안 연결해도 앱에서 볼 수 있는가."""

    @pytest.mark.asyncio
    async def test_알림함에_그_고객_행으로_남는다(self, tmp_path, monkeypatch, channels):
        inbox, telegram = channels
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 7)

        await bot._notify("🔔 신호 포착 — BTC/USDT", "설정한 조건을 통과했습니다")

        # ★종전 코드는 여기서 0 건이었다★ 텔레그램 한 통로뿐이었다.
        assert inbox == [(7, "🔔 신호 포착 — BTC/USDT", "설정한 조건을 통과했습니다")]

    @pytest.mark.asyncio
    async def test_텔레그램도_종전_그대로_나간다(self, tmp_path, monkeypatch, channels):
        """알림함을 더한 것이지 텔레그램을 대신한 것이 아니다."""
        inbox, telegram = channels
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 7)

        await bot._notify("💰 청산 BTC/USDT", "PnL +1.20 USDT")

        assert telegram == [(7, "💰 청산 BTC/USDT", "PnL +1.20 USDT")]

    @pytest.mark.asyncio
    async def test_두_통로가_같은_문구를_받는다(self, tmp_path, monkeypatch, channels):
        """§178 — 채널마다 다른 말을 하면 같은 사건을 두 가지로 읽는다."""
        inbox, telegram = channels
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 11)

        await bot._notify("🛑 일일 손실 한도 도달", "PnL -30.00 USDT — 자동 정지")

        assert inbox == telegram

    @pytest.mark.asyncio
    async def test_주인을_못_찾으면_알림함에도_안_적는다(self, tmp_path, monkeypatch, channels):
        """★§178★ `user_id=None` 행은 **전체 공지**다 — 남의 계좌 손익이 모두에게 보인다."""
        inbox, telegram = channels
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: None)

        await bot._notify("💰 청산 BTC/USDT", "PnL +1.20 USDT")

        assert inbox == []
        assert telegram == []


class TestOneChannelFailingDoesNotTakeTheOther:
    """두 통로는 서로를 막지 않는다."""

    @pytest.mark.asyncio
    async def test_알림함이_터져도_텔레그램은_나간다(self, tmp_path, monkeypatch, channels):
        inbox, telegram = channels
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 7)

        def _boom(*a, **kw):
            raise RuntimeError("DB down")
        monkeypatch.setattr(app_inbox, "save_user_inbox_message", _boom)

        await bot._notify("⏹ WILD_SNIPER 정지", "오늘 거래: 3건")

        assert telegram == [(7, "⏹ WILD_SNIPER 정지", "오늘 거래: 3건")]

    @pytest.mark.asyncio
    async def test_텔레그램이_터져도_알림함은_남는다(self, tmp_path, monkeypatch, channels):
        """★이 순서가 중요하다★ 알림함을 먼저 적는다 — 텔레그램이 죽어도 앱에는 남는다."""
        inbox, telegram = channels
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 7)

        def _boom(*a, **kw):
            raise RuntimeError("telegram down")
        monkeypatch.setattr(notifier, "notify_market_alert", _boom)

        await bot._notify("⏹ WILD_SNIPER 정지", "오늘 거래: 3건")

        assert inbox == [(7, "⏹ WILD_SNIPER 정지", "오늘 거래: 3건")]


class TestInboxWriterItself:
    """`save_user_inbox_message` 가 «누구만» 보는 행을 적는가."""

    def test_주인이_없으면_안_적는다(self, monkeypatch):
        """0·None·음수는 전체 공지로 떨어질 값이다 — DB 를 열지도 않는다."""
        opened: list = []
        import app.db.database as database
        monkeypatch.setattr(database, "SessionLocal",
                            lambda: opened.append(1) or (_ for _ in ()).throw(AssertionError()))

        for bad in (None, 0, -1, True, "7"):
            assert app_inbox.save_user_inbox_message(bad, "제목", "본문") is False
        assert opened == []

    def test_타입은_앱이_아는_다섯_안에_떨어진다(self):
        """모르는 타입이면 폰 알림 화면의 아이콘이 빈다."""
        from app.api.routes.notifications import _MESSAGE_TYPE_MAP
        assert app_inbox.BOT_ALERT_TYPE in _MESSAGE_TYPE_MAP
        assert _MESSAGE_TYPE_MAP[app_inbox.BOT_ALERT_TYPE] in {
            "execution", "target", "stop_loss", "system", "signal",
        }


class TestTheRowIsActuallyReadable:
    """★모의로만 재지 않는다(§178)★ 진짜 세션에 적고, 라우터와 **같은 조건**으로 읽는다.

    통로를 이어 놓고 「적었다」 고만 하면 그 행이 고객 알림함에 뜨는지는 아무도
    모른다. 여기서는 sqlite 에 실제로 적고, `/api/notifications`·`/api/messages` 가
    쓰는 필터(`user_id == 나` 이거나 ``NULL``)로 되읽는다.
    """

    @pytest.fixture
    def real_session(self, monkeypatch):
        from sqlalchemy import create_engine
        from sqlalchemy.orm import sessionmaker
        from sqlalchemy.pool import StaticPool

        import app.db.database as database
        from app.models.models import Message

        # ★한 연결을 모든 스레드가 함께 쓴다★ `_notify` 는 `asyncio.to_thread` 로
        #   저장을 부른다. 기본 풀이면 그 스레드가 **다른 빈 메모리 DB** 를 열어
        #   「no such table」 이 나고, 저장 실패가 조용히 False 로 삼켜져 시험이
        #   «통로가 끊긴 것» 을 못 본다.
        engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Message.__table__.create(bind=engine)
        Session = sessionmaker(bind=engine)
        monkeypatch.setattr(database, "SessionLocal", Session)
        return Session

    def test_적은_행을_그_고객이_읽는다(self, real_session):
        from app.models.models import Message

        assert app_inbox.save_user_inbox_message(
            7, "🔔 신호 포착 — BTC/USDT", "설정한 조건을 통과했습니다") is True

        db = real_session()
        try:
            mine = db.query(Message).filter(
                (Message.user_id == 7) | (Message.user_id.is_(None))).all()
            assert [(m.user_id, m.title, m.content, m.message_type) for m in mine] == [
                (7, "🔔 신호 포착 — BTC/USDT", "설정한 조건을 통과했습니다", "ALERT")
            ]
        finally:
            db.close()

    def test_남의_알림함에는_안_뜬다(self, real_session):
        """봇 알림은 그 계좌 주인의 돈 이야기다 — 전체 공지로 새면 안 된다."""
        from app.models.models import Message

        app_inbox.save_user_inbox_message(7, "💰 청산 BTC/USDT", "PnL +1.20 USDT")

        db = real_session()
        try:
            others = db.query(Message).filter(
                (Message.user_id == 99) | (Message.user_id.is_(None))).all()
            assert others == []
        finally:
            db.close()

    def test_봇이_부른_그_길로도_행이_남는다(self, real_session, tmp_path, monkeypatch):
        """`_notify` 부터 끝까지 — 중간에 모의를 두지 않는다(텔레그램만 막는다)."""
        import asyncio

        from app.models.models import Message

        monkeypatch.setattr(notifier, "notify_market_alert",
                            lambda user_id, title, body: False)  # 텔레그램 미연결 고객
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 7)

        asyncio.run(bot._notify("🛑 일일 손실 한도 도달", "PnL -30.00 USDT — 자동 정지"))

        db = real_session()
        try:
            rows = db.query(Message).filter(Message.user_id == 7).all()
            # ★텔레그램이 False 를 돌려준 회다★ 종전에는 여기서 고객이 볼 것이 0 건이었다.
            assert [(r.title, r.content) for r in rows] == [
                ("🛑 일일 손실 한도 도달", "PnL -30.00 USDT — 자동 정지")
            ]
        finally:
            db.close()
