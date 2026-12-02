"""WILD_SNIPER 법적 합법성 회귀 방지 테스트 (v9.5 — 2026-05-13)

한국 자본시장법 §6 — 무인가 일임매매 금지.
WildSniperBot 은 추천 알림만 발사, 자동 주문은 절대 발생하지 않아야 함.

이 테스트가 깨지면 = 누군가 _try_entry 에 create_order 호출을 다시 넣었다는 뜻.
"""
from __future__ import annotations

import asyncio
import time
from unittest.mock import MagicMock

import pytest

from app.engine.wild_sniper import SniperConfig, WildSniperBot


def _make_bot(tmp_path) -> WildSniperBot:
    """ccxt exchange 가 mock 된 봇 인스턴스. _try_entry 만 단위 테스트."""
    cfg = SniperConfig(
        api_key="test",
        api_secret="test",
        is_testnet=True,
        csv_log_path=str(tmp_path / "sniper.csv"),
        min_volatility_pct=0.0,
        min_volume_ratio=0.0,
        rsi_min=0,
        rsi_max=100,
    )
    bot = WildSniperBot(instance_id=999, config=cfg)

    # exchange mock — 어떤 주문 메서드도 호출되면 실패
    bot.exchange = MagicMock()
    bot.exchange.fetch_ticker.return_value = {
        "bid": 100.0,
        "ask": 100.1,
        "last": 100.05,
        "percentage": 1.0,
    }
    bot.exchange.fetch_balance.return_value = {"USDT": {"free": 1000.0}}
    return bot


@pytest.mark.asyncio
async def test_try_entry_no_real_orders(tmp_path, monkeypatch):
    """_try_entry 가 실주문(create_*_order) 을 호출하지 않음."""
    bot = _make_bot(tmp_path)

    # 필터를 강제로 통과시킴 (재 평가 없이 추천 알림 경로만 검증)
    monkeypatch.setattr(bot, "_evaluate_filters", lambda symbol: (True, "test"))
    # _notify 가 호출되었는지 추적
    notifications = []

    async def fake_notify(title: str, body: str):
        notifications.append((title, body))

    bot._notify = fake_notify

    await bot._try_entry("BTC/USDT")

    # 신호 알림은 정확히 1번
    assert len(notifications) == 1, "신호 알림이 정확히 1번 발사되어야 함"
    title, body = notifications[0]
    # ★2026-09-19★ 종전엔 `"추천" in title` 이었다. 이 알림은 여태 채널이 죽어
    #   아무에게도 안 갔는데(`_notify` 주석), 채널을 살리면서 CLAUDE.md 가 금하는
    #   투자자문 표현('추천')을 「신호 포착」으로 바꿨다. 이 시험이 지키려던 것은
    #   «알림만 나가고 주문은 안 나간다» 이지 낱말이 아니다.
    assert "신호" in title
    assert "BTC/USDT" in title
    assert "실주문 ✗" in body or "예약 매매" in body, "법적 안내 문구 포함 필수"

    # ❌ 절대 호출되면 안 되는 주문 메서드들
    forbidden = [
        "create_order",
        "create_market_buy_order",
        "create_market_sell_order",
        "create_limit_buy_order",
        "create_limit_sell_order",
    ]
    for method in forbidden:
        mock_method = getattr(bot.exchange, method)
        assert not mock_method.called, (
            f"법적 위반: WildSniperBot._try_entry 가 exchange.{method} 호출함 — "
            "한국 자본시장법 §6 무인가 일임매매 금지"
        )

    # positions 가 비어있음 — 봇은 포지션을 만들지 않음
    assert bot.positions == {}, "WILD_SNIPER 가 자체적으로 포지션을 만들면 안 됨"


@pytest.mark.asyncio
async def test_try_entry_cooldown(tmp_path, monkeypatch):
    """동일 종목 1시간 cooldown — 텔레그램 스팸 방지."""
    bot = _make_bot(tmp_path)
    monkeypatch.setattr(bot, "_evaluate_filters", lambda symbol: (True, "test"))

    notifications = []

    async def fake_notify(title: str, body: str):
        notifications.append((title, body))

    bot._notify = fake_notify

    # 첫 호출 → 추천
    await bot._try_entry("BTC/USDT")
    # 즉시 두 번째 호출 → cooldown 으로 스킵
    await bot._try_entry("BTC/USDT")

    assert len(notifications) == 1, "cooldown 내 동일 종목은 한 번만 추천"


def test_default_execution_mode_signal_only():
    """SniperConfig 기본값이 signal_only — 사용자 명시 변경 없으면 안전 모드."""
    cfg = SniperConfig()
    assert cfg.execution_mode == "signal_only"
