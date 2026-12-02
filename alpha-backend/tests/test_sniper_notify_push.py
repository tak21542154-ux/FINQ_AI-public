"""코인 봇 알림이 **폰 잠금화면에도** 뜬다 — 앱을 안 열어 둔 고객을 위해.

★무엇이 있었나(2026-09-19 · 소스로 셌다 · BACKLOG ˢⁿᵖ-c)★ 앞 회차들이
`WildSniperBot._notify` 에 텔레그램(`06e6aab17`)과 앱 알림함(`ˢⁿᵖ-b′`)을 이었다.
그런데 그 둘은 **고객이 보러 와야** 보이는 통로다 — 텔레그램을 연결하지 않았고
앱도 안 열어 둔 고객은 봇이 청산을 하든 손실한도로 스스로 멈추든 **그 순간에
모른다.** 함수 주석이 스스로 「★푸시(FCM)는 보내지 않는다★」 라고 적어 두고 있었다.

이제 같은 문구가 그 고객의 활성 단말로도 나간다(`user_push.send_user_push` —
예약매매·주문 체결이 이미 쓰는 그 한 벌).

★이 시험이 재는 것★
⑴ 세 통로가 **같은 문구**를 받는가(§178 — 채널마다 다른 말을 하지 않는다).
⑵ 사건마다 **제 카테고리**로 가는가 — 체결이 아닌 것을 「체결 알림」 토글 아래
   숨기면 고객이 끈 것이 끈 대로 안 된다.
⑶ 주인을 못 찾은 회는 **어느 통로로도** 안 나가는가(남의 계좌 이야기가 새지 않게).
⑷ 한 통로가 터져도 나머지가 나가는가.
"""

from __future__ import annotations

import pytest

import app.services.app_inbox as app_inbox
import app.services.trade_telegram_notifier as notifier
import app.services.user_push as user_push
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
    """세 통로를 각각 붙잡는다. 어느 쪽도 실제 DB·네트워크·Firebase 를 타지 않는다."""
    inbox: list = []
    telegram: list = []
    pushes: list = []

    monkeypatch.setattr(
        app_inbox, "save_user_inbox_message",
        lambda user_id, title, content, **kw: inbox.append((user_id, title, content)) or True,
    )
    monkeypatch.setattr(
        notifier, "notify_market_alert",
        lambda user_id, title, body: telegram.append((user_id, title, body)) or True,
    )

    def _fake_push(*, user_id, title, body, category=user_push.CATEGORY_EXECUTION,
                   data=None, db_factory=None):
        pushes.append({"user_id": user_id, "title": title, "body": body,
                       "category": category, "data": data})
        return {"sent": 1, "failed": 0, "devices": 1, "skipped": None, "error": None}

    monkeypatch.setattr(user_push, "send_user_push", _fake_push)
    return inbox, telegram, pushes


class TestBotAlertReachesThePhone:
    """앱을 안 열어 둔 고객에게 닿는가."""

    @pytest.mark.asyncio
    async def test_그_고객의_단말로_나간다(self, tmp_path, monkeypatch, channels):
        _, _, pushes = channels
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 7)

        await bot._notify("💰 청산 BTC/USDT", "PnL +1.20 USDT")

        # ★종전 코드는 여기서 0 건이었다★ 알림함·텔레그램 둘뿐이었다.
        assert len(pushes) == 1
        assert pushes[0]["user_id"] == 7

    @pytest.mark.asyncio
    async def test_세_통로가_같은_문구를_받는다(self, tmp_path, monkeypatch, channels):
        """§178 — 채널마다 다른 말을 하면 같은 사건을 세 가지로 읽는다."""
        inbox, telegram, pushes = channels
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 11)

        await bot._notify("🛑 일일 손실 한도 도달", "PnL -30.00 USDT — 자동 정지")

        assert inbox == telegram
        assert (pushes[0]["user_id"], pushes[0]["title"], pushes[0]["body"]) == inbox[0]

    @pytest.mark.asyncio
    async def test_주인을_못_찾으면_푸시도_안_나간다(self, tmp_path, monkeypatch, channels):
        """주인을 모르는 회에 아무 단말로나 보내면 남의 계좌 손익이 새어 나간다."""
        inbox, telegram, pushes = channels
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: None)

        await bot._notify("💰 청산 BTC/USDT", "PnL +1.20 USDT")

        assert (inbox, telegram, pushes) == ([], [], [])

    @pytest.mark.asyncio
    async def test_푸시가_터져도_앞_두_통로는_나간다(self, tmp_path, monkeypatch, channels):
        inbox, telegram, _ = channels
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 7)

        def _boom(**kw):
            raise RuntimeError("firebase down")
        monkeypatch.setattr(user_push, "send_user_push", _boom)

        await bot._notify("💰 청산 BTC/USDT", "PnL +1.20 USDT")

        assert len(inbox) == 1 and len(telegram) == 1

    @pytest.mark.asyncio
    async def test_텔레그램이_터져도_푸시는_나간다(self, tmp_path, monkeypatch, channels):
        _, _, pushes = channels
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 7)

        def _boom(user_id, title, body):
            raise RuntimeError("telegram down")
        monkeypatch.setattr(notifier, "notify_market_alert", _boom)

        await bot._notify("💰 청산 BTC/USDT", "PnL +1.20 USDT")

        assert len(pushes) == 1


class TestEachEventUsesItsOwnToggle:
    """고객이 끈 것이 끈 대로 되려면 사건마다 제 카테고리여야 한다."""

    @pytest.mark.asyncio
    async def test_청산은_체결_토글이다(self, tmp_path, monkeypatch, channels):
        _, _, pushes = channels
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 7)

        await bot._notify("💰 청산 BTC/USDT", "PnL +1.20 USDT",
                          category=user_push.CATEGORY_EXECUTION)

        assert pushes[0]["category"] == "execution"

    @pytest.mark.asyncio
    async def test_신호_포착은_기본값이_signal_이다(self, tmp_path, monkeypatch, channels):
        """주문이 나가기 전 사건을 「체결 알림」 아래 숨기지 않는다."""
        _, _, pushes = channels
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 7)

        await bot._notify("🔔 신호 포착 — BTC/USDT", "설정한 조건을 통과했습니다")

        assert pushes[0]["category"] == "signal"

    @pytest.mark.asyncio
    async def test_정지_한도_리포트는_시스템이다(self, tmp_path, monkeypatch, channels):
        _, _, pushes = channels
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 7)

        await bot._notify("🛑 일일 손실 한도 도달", "자동 정지",
                          category=user_push.CATEGORY_SYSTEM)

        assert pushes[0]["category"] == "system"

    def test_다섯_토글_밖의_카테고리를_쓰지_않는다(self):
        """폰 설정에 없는 이름으로 보내면 고객이 **끌 수 없는** 알림이 된다.

        `DEFAULT_PREFS` 밖의 문자열은 `is_category_enabled` 가 못 찾아 늘 켜진
        것으로 본다 — 끄는 화면에 그 줄이 아예 없으므로 고객은 손쓸 방법이 없다.
        """
        import re
        from app.api.routes.push import DEFAULT_PREFS

        src = open("app/engine/wild_sniper.py", encoding="utf-8").read()
        used = set(re.findall(r"category=user_push\.(CATEGORY_\w+)", src))
        # 기본값(신호 포착)까지 포함해서 센다
        used.add("CATEGORY_SIGNAL")
        for name in used:
            assert getattr(user_push, name) in DEFAULT_PREFS, name


class TestNoOneElseGetsIt:
    """★이 봇의 알림은 «그 계좌 주인» 한 사람 것이다★"""

    @pytest.mark.asyncio
    async def test_전체발송_함수를_쓰지_않는다(self, tmp_path, monkeypatch, channels):
        """`send_user_push` 는 user_id 를 받는다 — 전체 토큰 배치가 아니다."""
        _, _, pushes = channels
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 99)

        await bot._notify("💰 청산 BTC/USDT", "PnL +1.20 USDT")

        assert [p["user_id"] for p in pushes] == [99]
        assert pushes[0]["data"]["instance_id"] == "4242"
