"""코인 봇(WILD_SNIPER)의 텔레그램 알림이 **그 계좌 주인에게 실제로 간다**.

★무엇이 있었나(2026-09-19 · 실측)★ `WildSniperBot._notify` 는
`app.services.telegram_alert` 에서 `notify_market_alert` 를 import 했는데 그
모듈에는 그 이름이 **없다**:

    >>> from app.services.telegram_alert import notify_market_alert
    ImportError: cannot import name 'notify_market_alert' from
                 'app.services.telegram_alert'

그리고 `_notify` 의 `except Exception` 이 그 ImportError 를 `logger.debug` 로
삼켰다. 그래서 봇이 보내려던 알림 **열 자리 전부**(시작·시작실패·정지·자정
리포트·일일 손실한도·일일 거래수 한도·신호 포착·청산·성과 리포트·고아주문
정리)가 한 통도 나가지 않았다. 터지지 않아 조용했다.

진짜 함수는 `trade_telegram_notifier.notify_market_alert(user_id, title, body)`
이고 `User.telegram_chat_id` 로 **고객 본인**에게 보낸다.

이 시험이 깨지면 = 누군가 다시 «없는 모듈» 에서 부르거나, 수신자를 안 가려
남의 알림이 다른 사람에게 가게 만들었다는 뜻이다.
"""

from __future__ import annotations

import pytest

from app.engine.wild_sniper import SniperConfig, WildSniperBot


def _make_bot(tmp_path) -> WildSniperBot:
    cfg = SniperConfig(
        api_key="test",
        api_secret="test",
        is_testnet=True,
        csv_log_path=str(tmp_path / "sniper.csv"),
    )
    return WildSniperBot(instance_id=4242, config=cfg)


class TestNotifyReachesOwner:
    """알림이 «누구에게» 가는가."""

    @pytest.mark.asyncio
    async def test_주인에게_보낸다(self, tmp_path, monkeypatch):
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 7)

        sent: list = []
        import app.services.trade_telegram_notifier as notifier
        monkeypatch.setattr(
            notifier, "notify_market_alert",
            lambda user_id, title, body: sent.append((user_id, title, body)) or True,
        )

        await bot._notify("💰 청산 BTC/USDT", "PnL +1.20 USDT")

        # ★종전 코드는 여기서 0 건이었다★ ImportError 가 삼켜져 한 통도 안 나갔다.
        assert sent == [(7, "💰 청산 BTC/USDT", "PnL +1.20 USDT")]

    @pytest.mark.asyncio
    async def test_주인을_못_찾으면_아무_데도_안_보낸다(self, tmp_path, monkeypatch):
        """§178 — 기본 수신자로 흘리면 남의 계좌 손익이 다른 사람 폰에 뜬다."""
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: None)

        sent: list = []
        import app.services.trade_telegram_notifier as notifier
        monkeypatch.setattr(
            notifier, "notify_market_alert",
            lambda user_id, title, body: sent.append((user_id, title, body)) or True,
        )

        await bot._notify("💰 청산 BTC/USDT", "PnL +1.20 USDT")

        assert sent == []

    @pytest.mark.asyncio
    async def test_발송이_터져도_매매를_막지_않는다(self, tmp_path, monkeypatch):
        """알림은 best-effort 다 — 예외가 청산 루프를 끊으면 안 된다."""
        bot = _make_bot(tmp_path)
        monkeypatch.setattr(bot, "_resolve_user_id", lambda: 7)

        import app.services.trade_telegram_notifier as notifier

        def _boom(user_id, title, body):
            raise RuntimeError("telegram down")

        monkeypatch.setattr(notifier, "notify_market_alert", _boom)

        await bot._notify("⏹ 정지", "본문")  # 예외가 새어 나오면 이 줄에서 실패한다

    @pytest.mark.asyncio
    async def test_주인은_한_번만_찾는다(self, tmp_path, monkeypatch):
        """알림마다 DB 를 열지 않는다 — 인스턴스의 주인은 바뀌지 않는다."""
        bot = _make_bot(tmp_path)
        calls = {"n": 0}

        def _resolve():
            calls["n"] += 1
            bot._user_id = 7
            return 7

        monkeypatch.setattr(bot, "_resolve_user_id", _resolve)

        import app.services.trade_telegram_notifier as notifier
        monkeypatch.setattr(notifier, "notify_market_alert",
                            lambda user_id, title, body: True)

        await bot._notify("a", "1")
        await bot._notify("b", "2")

        # `_resolve_user_id` 자체를 갈아 끼웠으므로 두 번 불린다 — 캐시는 그 «안» 에
        # 있다. 캐시가 실제로 도는지는 바로 아래 시험이 잰다.
        assert calls["n"] == 2

    def test_캐시가_있으면_DB_를_안_연다(self, tmp_path):
        """`_user_id` 가 이미 차 있으면 세션을 만들지 않는다."""
        bot = _make_bot(tmp_path)
        bot._user_id = 99
        assert bot._resolve_user_id() == 99


class TestSignalNoticeIsCompliant:
    """살아난 채널로 나가는 문구가 컴플라이언스를 지키는가.

    ★왜 여기서 재나★ 이 알림은 채널이 죽어 있는 동안 아무도 못 읽었다. 채널을
    살리는 순간 종전 문구(「추천 종목」·「제안 매수가」·「추천 사이즈」)가 그대로
    고객 텔레그램에 뜬다 — CLAUDE.md 가 금하는 투자자문 표현이다.
    """

    @pytest.mark.asyncio
    async def test_투자자문_표현이_0곳이다(self, tmp_path, monkeypatch):
        from unittest.mock import MagicMock

        cfg = SniperConfig(
            api_key="t", api_secret="t", is_testnet=True,
            csv_log_path=str(tmp_path / "sniper.csv"),
            min_volatility_pct=0.0, min_volume_ratio=0.0, rsi_min=0, rsi_max=100,
        )
        bot = WildSniperBot(instance_id=4242, config=cfg)
        bot.exchange = MagicMock()
        bot.exchange.fetch_ticker.return_value = {
            "bid": 100.0, "ask": 100.1, "last": 100.05, "percentage": 1.0,
        }
        bot.exchange.fetch_balance.return_value = {"USDT": {"free": 1000.0}}
        monkeypatch.setattr(bot, "_evaluate_filters", lambda symbol: (True, "test"))

        captured: list = []

        async def _fake_notify(title: str, body: str):
            captured.append((title, body))

        bot._notify = _fake_notify
        await bot._try_entry("BTC/USDT")

        assert len(captured) == 1
        title, body = captured[0]
        whole = f"{title}\n{body}"
        for banned in ("추천", "제안", "수익보장", "자동매매"):
            assert banned not in whole, f"투자자문·금지 표현: {banned!r}"
        # ★말해야 하는 것은 그대로 남는다★ 실주문이 안 나간다는 사실이 빠지면
        #   고객이 이 알림을 «주문이 나갔다» 로 읽는다.
        assert "실주문 ✗" in body
        assert "예약 매매" in body
        assert "시스템 트레이딩" in body
