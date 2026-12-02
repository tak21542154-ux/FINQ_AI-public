"""코인 봇 알림이 폰 알림함에서 **사건마다 다른 아이콘**을 단다 (조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ¹).

★무엇이 있었나(2026-09-30 · 소스로 셌다 · 추측 0건)★
`WildSniperBot._notify(title, body, category=...)` 는 제 docstring 에
「사건마다 제 카테고리로 보낸다 — 신호 포착은 `signal`, 청산(체결)은 `execution`,
가동·정지·한도·리포트는 `system`」 이라고 **적어 두었고 실제로 쥐고 있었다.**
호출부 열 자리를 셌다 :: `system` 여덟(`:562` 시작 · `:580` 시작실패 · `:602` 정지 ·
`:865` 자정 리포트 · `:913` 일일 손실한도 · `:926` 일일 거래수 한도 · `:1141`
성과 리포트 · `:1227` 고아 주문 정리) · `execution` 하나(`:1131` 청산) ·
기본값 `signal` 하나(`:987` 신호 포착).

그 값을 `send_user_push(category=...)` 로는 넘기면서 `save_user_inbox_message`
에는 **한 글자도 안 넘겼다** — 기본값 `BOT_ALERT_TYPE`(`"ALERT"`) 로 적혀
`_MESSAGE_TYPE_MAP` 이 **전부 `signal`** 로 돌려주었다. 예약매매 엔진이 가졌던
그 결함과 **같은 한 줄**이다(`4f4cff66c` 가 저쪽을 닫았다).

★그래서 고객 화면이 이랬다★ 폰 알림함(`alpha-mobile/app/notifications.tsx`)은
타입마다 아이콘·색을 다르게 그린다 :: `execution`=`swap-horizontal` ·
`system`=`settings` · `signal`=`notifications`(파란 종). 코인 봇이 낸 줄은
**신호 포착이든 청산이든 자동 정지든 파란 종 하나**였다.

이 시험이 깨지면 = 코인 봇 알림이 다시 한 갈래로 뭉개졌거나, 봇이 폰 아이콘 표
밖의 카테고리를 쓰기 시작했다는 뜻이다(그 회는 파란 종으로 떨어져 또 뭉개진다).
"""

from __future__ import annotations

import pathlib
import re

import pytest

import app.services.app_inbox as app_inbox
import app.services.trade_telegram_notifier as notifier
import app.services.user_push as user_push
from app.api.routes.notifications import _MESSAGE_TYPE_MAP
from app.engine.wild_sniper import SniperConfig, WildSniperBot

#: 폰이 아이콘·색을 아는 다섯 — 표를 베껴 적지 않고 라우터 표의 «값» 으로 잰다.
PHONE_KINDS = {"execution", "target", "stop_loss", "system", "signal"}


def _make_bot(tmp_path) -> WildSniperBot:
    cfg = SniperConfig(
        api_key="test",
        api_secret="test",
        is_testnet=True,
        csv_log_path=str(tmp_path / "sniper.csv"),
    )
    return WildSniperBot(instance_id=4242, config=cfg)


@pytest.fixture
def written(monkeypatch):
    """알림함에 적히는 `(주인, 제목, message_type)` 을 붙잡는다. DB·네트워크 0회."""
    rows: list = []
    monkeypatch.setattr(
        app_inbox, "save_user_inbox_message",
        lambda user_id, title, content, **kw: rows.append(
            (user_id, title, kw.get("message_type"))) or True,
    )
    monkeypatch.setattr(notifier, "notify_market_alert",
                        lambda user_id, title, body: True)
    monkeypatch.setattr(user_push, "send_user_push", lambda **kw: {"sent": 1})
    return rows


class TestBotWiring:
    """봇이 제가 쥔 카테고리를 **실제로** 알림함 행에 넘기는가."""

    @pytest.mark.asyncio
    async def test_신호_포착은_종전_그대로_파란_종이다(self, tmp_path, monkeypatch, written):
        """★안 바뀌는 갈래를 먼저 못 박는다★ 기본값(`signal`)은 `ALERT` 그대로다."""
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 7)

        await bot._notify("🔔 신호 포착 — BTC/USDT", "설정한 조건을 통과했습니다")

        assert written == [(7, "🔔 신호 포착 — BTC/USDT", app_inbox.BOT_ALERT_TYPE)]
        assert _MESSAGE_TYPE_MAP[written[0][2]] == "signal"

    @pytest.mark.asyncio
    async def test_청산은_체결_갈래로_적힌다(self, tmp_path, monkeypatch, written):
        """종전에는 이 줄도 파란 종이었다 — 이제 `swap-horizontal` 이 선다."""
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 7)

        await bot._notify("💰 청산 BTC/USDT", "PnL +1.20 USDT",
                          category=user_push.CATEGORY_EXECUTION)

        assert written[0][2] == "EXECUTION"
        assert _MESSAGE_TYPE_MAP[written[0][2]] == "execution"

    @pytest.mark.asyncio
    async def test_자동_정지는_시스템_갈래로_적힌다(self, tmp_path, monkeypatch, written):
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 7)

        await bot._notify("🛑 일일 손실 한도 도달", "PnL -30.00 USDT — 자동 정지",
                          category=user_push.CATEGORY_SYSTEM)

        assert written[0][2] == "SYSTEM"
        assert _MESSAGE_TYPE_MAP[written[0][2]] == "system"

    @pytest.mark.asyncio
    async def test_세_갈래가_서로_다르다(self, tmp_path, monkeypatch, written):
        """★이것이 이 조각이 없애는 그 결함이다★ 종전에는 셋이 같은 값이었다."""
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 7)

        for title, category in (
            ("🔔 신호 포착 — BTC/USDT", user_push.CATEGORY_SIGNAL),
            ("💰 청산 BTC/USDT", user_push.CATEGORY_EXECUTION),
            ("⏹ WILD_SNIPER 정지", user_push.CATEGORY_SYSTEM),
        ):
            await bot._notify(title, "본문", category=category)

        kinds = [_MESSAGE_TYPE_MAP[t] for (_, _, t) in written]
        assert kinds == ["signal", "execution", "system"]

    @pytest.mark.asyncio
    async def test_주인을_모르면_한_줄도_안_적는다(self, tmp_path, monkeypatch, written):
        """★§178★ 갈래를 나눈 것이 이 문을 넓히지 않았음을 못 박는다."""
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: None)

        await bot._notify("🛑 일일 손실 한도 도달", "PnL -30.00 USDT",
                          category=user_push.CATEGORY_SYSTEM)

        assert written == []


class TestNothingIsAssumed:
    """★표를 베껴 적지 않는다(§178) — 정본을 열어 잰다★"""

    def test_봇이_실제로_쓰는_카테고리가_전부_표_안이다(self):
        """★열 자리를 손으로 세지 않고 소스를 훑는다★

        `wild_sniper.py` 의 `_notify` 호출부가 넘기는 `user_push.CATEGORY_*` 를
        전부 모아, 알림함 표(`INBOX_TYPE_BY_CATEGORY`)가 그 값을 아는지 본다.
        봇이 여섯째 카테고리를 쓰기 시작하는 날 이 시험이 먼저 빨강이 되어 그
        회차가 표에 한 줄을 더하게 한다 — 안 더하면 그 사건은 폰에서 파란 종으로
        떨어져 **또 뭉개진다.**
        """
        src = (pathlib.Path(__file__).resolve().parents[1]
               / "app" / "engine" / "wild_sniper.py").read_text(encoding="utf-8")
        names = set(re.findall(r"category=user_push\.(CATEGORY_[A-Z_]+)", src))
        assert names, "훑개가 헛돌았다 — 호출부의 category= 를 못 찾았다"
        for name in sorted(names):
            value = getattr(user_push, name)
            assert value in app_inbox.INBOX_TYPE_BY_CATEGORY, name
            assert _MESSAGE_TYPE_MAP.get(
                app_inbox.inbox_type_for_category(value).upper()) in PHONE_KINDS

    def test_폰_아이콘_표에_그_갈래들이_실제로_서_있다(self):
        """★서버만 갈라도 폰이 그 키를 모르면 아이콘이 빈다★"""
        tsx = (pathlib.Path(__file__).resolve().parents[2]
               / "alpha-mobile" / "app" / "notifications.tsx")
        assert tsx.exists(), f"폰 알림 화면을 못 찾았다: {tsx}"
        src = tsx.read_text(encoding="utf-8")
        for line in ("execution: 'swap-horizontal'", "system: 'settings'",
                     "signal: 'notifications'"):
            assert line in src, line

    @pytest.mark.parametrize("category, expected", [
        ("signal", "signal"),
        ("execution", "execution"),
        ("system", "system"),
    ])
    def test_실제_DB_행으로_적히고_그_갈래로_읽힌다(self, tmp_path, monkeypatch,
                                                  category, expected):
        """★위 시험들은 저장을 가로챈다 — 여기서는 «진짜 표에» 적어 본다★

        `message_type` 은 `Message.message_type` = `String(20)` 이다. 넘치면 조용히
        잘려 `_MESSAGE_TYPE_MAP` 이 못 찾고 `system` 으로 떨어진다.
        """
        import asyncio

        from sqlalchemy import create_engine
        from sqlalchemy.orm import sessionmaker
        from sqlalchemy.pool import StaticPool

        import app.db.database as database
        from app.models.models import Message

        # ★한 연결을 모든 스레드가 함께 쓴다★ `_notify` 는 `asyncio.to_thread` 로
        #   저장을 부른다 — 기본 풀이면 그 스레드가 **다른 빈 메모리 DB** 를 열어
        #   「no such table」 이 나고, 실패가 조용히 False 로 삼켜진다.
        engine = create_engine("sqlite://",
                               connect_args={"check_same_thread": False},
                               poolclass=StaticPool)
        Message.__table__.create(bind=engine)
        Session = sessionmaker(bind=engine)
        monkeypatch.setattr(database, "SessionLocal", Session)
        monkeypatch.setattr(notifier, "notify_market_alert",
                            lambda user_id, title, body: False)  # 텔레그램 미연결 고객
        monkeypatch.setattr(user_push, "send_user_push", lambda **kw: {"sent": 0})

        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 7)
        asyncio.run(bot._notify("🔻 청산 BTC/USDT", "PnL -1.20 USDT",
                                category=category))

        db = Session()
        try:
            row = db.query(Message).filter(Message.user_id == 7).one()
        finally:
            db.close()
        assert len(row.message_type) <= 20, row.message_type
        assert _MESSAGE_TYPE_MAP.get((row.message_type or "").upper()) == expected
