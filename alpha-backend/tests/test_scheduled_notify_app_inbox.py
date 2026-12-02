"""예약매매 엔진 알림이 **앱 알림함에도** 남는다 — 여태 고객 쪽 통로가 0개였다.

★무엇이 있었나(2026-09-19 · 소스로 셌다 · BACKLOG ˢⁿᵖ-b′³)★
`scheduled_strategy_engine._notify` 는 통로를 둘 갖고 있었는데 **어느 쪽도 고객에게
닿지 않았다**:

⑴ `telegram_alert.send_telegram_alert(msg)` — 이것은 **운영자 채널** 한 통이다
   (`TELEGRAM_CHAT_ID` 환경변수). 고객의 `User.telegram_chat_id` 로 가는
   `trade_telegram_notifier.notify_market_alert` 가 아니다.
⑵ `firebase_service.send_push(user_id, title, body)` — 그 함수의 첫 인자는
   `token: str` **FCM 디바이스 토큰**이다(`firebase_service.py:64~70`). 같은
   저장소의 바른 사용례는 `order_engine.py:705` 의 `token=dt.token` 이다.
   정수 `user_id` 를 토큰 자리에 넣었으니 이 갈래는 한 통도 배달되지 않는다.

즉 예약 매수 체결·청산·물타기·분할·만료·서킷브레이커 정지까지 엔진이 하는 말
**전부**가 고객 쪽에는 한 줄도 남지 않았다.

이제 `_notify` 는 같은 문구를 `Message(user_id=그 고객)` 으로 먼저 남긴다.
`/api/notifications`·`/api/messages` 가 `user_id == 나` 이거나 ``NULL`` 인 행을
읽으므로 앱 알림함에 뜬다.

이 시험이 깨지면 = 예약매매 알림이 다시 고객에게 0줄로 돌아갔거나, 주인을 안 가려
남의 계좌 이야기가 **전체 공지**로 새어 나가게 됐다는 뜻이다.
"""

from __future__ import annotations

import ast
import asyncio
import inspect
import pathlib

import pytest

import app.services.app_inbox as app_inbox
import app.services.telegram_alert as telegram_alert
import app.engine.scheduled_strategy_engine as eng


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
        telegram_alert, "send_telegram_alert",
        lambda msg, **kw: telegram.append(msg) or True,
    )
    return inbox, telegram


class TestEngineAlertReachesTheApp:
    """텔레그램·푸시가 없어도 앱에서 볼 수 있는가."""

    def test_알림함에_그_고객_행으로_남는다(self, channels):
        inbox, telegram = channels
        asyncio.run(eng._notify(
            "🎯 예약 매수 체결 — 삼성전자", "체결가 70,000 · 수량 10주", user_id=7))
        assert inbox == [(7, "🎯 예약 매수 체결 — 삼성전자", "체결가 70,000 · 수량 10주")]

    def test_두_통로가_같은_글자를_적는다(self, channels):
        """채널마다 다른 말을 하면 고객이 같은 사건을 두 가지로 읽는다."""
        inbox, telegram = channels
        asyncio.run(eng._notify("🔻 자동보유선 청산 — 카카오", "실현 -12,000", user_id=9))
        (_uid, title, body), = inbox
        assert len(telegram) == 1
        assert title in telegram[0] and body in telegram[0]

    def test_주인을_모르면_한_줄도_안_적는다(self, channels):
        """§178 — 알림함의 `user_id=None` 은 **전체 공지**다. 남의 손익이 새어 나간다."""
        inbox, telegram = channels
        asyncio.run(eng._notify("🛑 서킷브레이커 정지", "연속 거절 3회"))
        assert inbox == []
        assert len(telegram) == 1  # 운영자 채널은 종전 그대로 나간다


class TestChannelsDoNotBlockEachOther:
    """한 통로가 터져도 나머지는 간다 — 그래서 알림함이 먼저다."""

    def test_알림함이_터져도_텔레그램은_나간다(self, monkeypatch, channels):
        inbox, telegram = channels

        def boom(*a, **kw):
            raise RuntimeError("db down")

        monkeypatch.setattr(app_inbox, "save_user_inbox_message", boom)
        asyncio.run(eng._notify("⏰ 예약 매매 만료", "기간이 끝났습니다", user_id=3))
        assert len(telegram) == 1

    def test_텔레그램이_터져도_알림함_행은_이미_있다(self, monkeypatch, channels):
        inbox, telegram = channels

        def boom(*a, **kw):
            raise RuntimeError("net")

        monkeypatch.setattr(telegram_alert, "send_telegram_alert", boom)
        asyncio.run(eng._notify("🧩 분할 매도 2/3회 — LG", "청산가 80,000", user_id=5))
        assert [u for u, _t, _b in inbox] == [5]

    def test_어느_쪽이_터져도_매매_흐름으로_예외가_안_샌다(self, monkeypatch, channels):
        def boom(*a, **kw):
            raise RuntimeError("both down")

        monkeypatch.setattr(app_inbox, "save_user_inbox_message", boom)
        monkeypatch.setattr(telegram_alert, "send_telegram_alert", boom)
        asyncio.run(eng._notify("➕ 물타기 2차 체결", "평단 69,000", user_id=5))  # 예외 없으면 통과


class TestEveryEngineAlertHasAnOwner:
    """★알림함을 이어 놓고 호출부가 주인을 안 넘기면 도로 0줄이다★

    이 엔진의 `_notify` 호출부를 **AST 로 전수**로 훑어 `user_id` 를 넘기는지 센다
    (눈으로 세면 다음에 늘어난 호출부를 놓친다). 안 넘기는 자리가 생기면 그 알림은
    고객 알림함에 **안 뜬다** — 여기서 잡는다.
    """

    def _calls(self):
        src = pathlib.Path(inspect.getfile(eng)).read_text(encoding="utf-8")
        return [
            node for node in ast.walk(ast.parse(src))
            if isinstance(node, ast.Call)
            and isinstance(node.func, ast.Name) and node.func.id == "_notify"
        ]

    def test_모든_호출부가_user_id_를_넘긴다(self):
        missing = [
            node.lineno for node in self._calls()
            if not any(kw.arg == "user_id" for kw in node.keywords)
        ]
        assert missing == [], f"user_id 없이 부르는 _notify 호출부: {missing}"

    def test_훑개가_헛돌지_않는다(self):
        """위 시험이 «실제로 호출부를 보고 있는가» — 0건을 세고 통과하면 안 된다."""
        calls = self._calls()
        assert len(calls) >= 10, f"호출부를 {len(calls)}건밖에 못 셌다 — 훑개가 고장났다"


class TestRowIsReadableByTheCustomer:
    """모의로만 재지 않는다 — 진짜 세션에 적고 라우터와 같은 조건으로 되읽는다."""

    @pytest.fixture
    def real_session(self, monkeypatch):
        from sqlalchemy import create_engine
        from sqlalchemy.orm import sessionmaker
        from sqlalchemy.pool import StaticPool

        import app.db.database as database
        from app.models.models import Message

        # ★한 연결을 모든 스레드가 함께 쓴다★ `_notify` 는 `asyncio.to_thread` 로
        #   저장을 부른다. 기본 풀이면 그 스레드가 **다른 빈 메모리 DB** 를 열어
        #   「no such table」 이 나고, 저장 실패가 조용히 False 로 삼켜진다.
        engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Message.__table__.create(bind=engine)
        Session = sessionmaker(bind=engine)
        monkeypatch.setattr(database, "SessionLocal", Session)
        return Session

    def test_엔진이_적은_행을_그_고객이_읽는다(self, monkeypatch, real_session):
        from app.models.models import Message

        monkeypatch.setattr(telegram_alert, "send_telegram_alert", lambda *a, **kw: True)
        asyncio.run(eng._notify(
            "🔔 종가 청산 — 삼성전자", "청산가 70,100 · 실현 +3,000", user_id=7))

        db = real_session()
        try:
            mine = db.query(Message).filter(
                (Message.user_id == 7) | (Message.user_id.is_(None))).all()
            # ★`"ALERT"` 였다(2026-09-30 · 조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ 가 고쳤다)★ 카테고리를
            #   안 넘기는 자리는 `CATEGORY_EXECUTION` 이 기본이고, 그래야 폰 알림함이
            #   이 줄에 체결 아이콘(`swap-horizontal`)을 단다. 종전에는 기본값
            #   `BOT_ALERT_TYPE` 로 적혀 파란 종(`signal`)이 섰다.
            assert [(m.user_id, m.title, m.content, m.message_type) for m in mine] == [
                (7, "🔔 종가 청산 — 삼성전자", "청산가 70,100 · 실현 +3,000", "EXECUTION")
            ]
        finally:
            db.close()

    def test_남의_알림함에는_안_뜬다(self, monkeypatch, real_session):
        """예약매매 알림은 그 계좌 주인의 돈 이야기다 — 전체 공지로 새면 안 된다."""
        from app.models.models import Message

        monkeypatch.setattr(telegram_alert, "send_telegram_alert", lambda *a, **kw: True)
        asyncio.run(eng._notify("🎯 예약 매수 체결 — SK하이닉스", "체결가 200,000", user_id=7))

        db = real_session()
        try:
            others = db.query(Message).filter(
                (Message.user_id == 8) | (Message.user_id.is_(None))).all()
            assert others == []
        finally:
            db.close()

    def test_앱_아이콘_표_안에_드는_타입이다(self, monkeypatch, real_session):
        """★서버가 지어낸 타입은 폰 아이콘 표에 없어 `system` 으로 떨어진다★

        표를 베껴 적지 않고 **라우터의 표를 직접 읽어** 잰다.
        """
        from app.api.routes.notifications import _MESSAGE_TYPE_MAP
        from app.models.models import Message

        from app.services.user_push import CATEGORY_SYSTEM

        monkeypatch.setattr(telegram_alert, "send_telegram_alert", lambda *a, **kw: True)
        # ★실제 호출부와 같은 카테고리로 부른다★ 서킷브레이커 정지는
        #   `scheduled_strategy_engine:4145` 가 `CATEGORY_SYSTEM` 으로 부른다.
        asyncio.run(eng._notify("🛑 서킷브레이커 정지 — 네이버", "연속 거절 3회",
                                user_id=7, category=CATEGORY_SYSTEM))

        db = real_session()
        try:
            row = db.query(Message).filter(Message.user_id == 7).one()
        finally:
            db.close()
        # ★`signal` 이었다(2026-09-30 · 조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ)★ 종전에는 카테고리가
        #   알림함에 안 넘어가 정지·체결·손절이 모두 파란 종 하나였다.
        kind = _MESSAGE_TYPE_MAP.get((row.message_type or "").upper())
        assert kind in {"execution", "target", "stop_loss", "system", "signal"}
        assert kind == "system"

