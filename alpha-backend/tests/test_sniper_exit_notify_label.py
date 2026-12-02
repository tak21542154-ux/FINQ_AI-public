"""SNIPER 청산 알림 제목이 **거래내역 카드와 같은 말**로 사유를 적는다.

★무엇이 있었나(2026-09-27 · 소스로 셌다 · 추측 0건)★ 이 봇의 청산 사유는 고객이
읽는 자리가 둘이다 ::
 · 거래내역 줄 — PC `lib/sniperExitReasonLabel.ts` · 폰 사본이 2026-09-26 부터
   `shutdown` 을 「봇 정지 시 정리」로 바꿔 적는다.
 · 폰 푸시·앱 알림함·텔레그램 제목 — `_close_position` 의 `_notify` 제목이
   `f"… 청산 {symbol} ({reason})"` 라 **내부 이름 그대로** 나갔다. 봇을 [정지] 해
   포지션이 시장가로 정리된 고객은 「💰 청산 BTC/USDT (shutdown)」을 받았다.

이 시험이 재는 것 ::
⑴ 표가 **PC 카드 표와 한 글자도 같은가**(우리가 한글을 지어내지 않았음을 못박는다).
⑵ 모르는 사유는 **원문 그대로** 나가는가(§178 — 지어낸 한글로 덮지 않는다).
⑶ 실제로 `_close_position` 을 **돌려서** 제목이 한글로 나가는가(문자열 grep 아님).
⑷ 사유가 빈 회에 「청산 BTC/USDT ()」 같은 빈 괄호가 안 나가는가.
⑸ CSV·DB·TradeLog 에 남는 값은 **내부 이름 그대로**인가(기록은 안 바꿨다).
"""

from __future__ import annotations

import asyncio
import re
from pathlib import Path

import pytest

from app.engine import wild_sniper
from app.engine.wild_sniper import (
    SniperConfig,
    SniperPosition,
    WildSniperBot,
    _EXIT_REASON_LABELS,
    _exit_reason_label,
)

_PC_TABLE = (
    Path(__file__).resolve().parents[2]
    / "alpha-desktop" / "src" / "lib" / "sniperExitReasonLabel.ts"
)


def _pc_labels() -> dict[str, str]:
    """PC 카드 표(`const EXIT_LABELS = { … }`)를 소스에서 그대로 읽는다."""
    src = _PC_TABLE.read_text(encoding="utf-8")
    body = re.search(r"const EXIT_LABELS[^{]*\{(.*?)\n\}", src, re.S)
    assert body, "PC 표를 못 찾았다 — 파일이 바뀌었으면 이 시험을 먼저 고쳐라"
    return {
        m.group(1): m.group(2)
        for m in re.finditer(r"(\w+):\s*'([^']+)'", body.group(1))
    }


def test_table_matches_pc_card_table():
    """⑴ 백엔드 표와 PC 카드 표가 **한 글자도** 같다."""
    assert _EXIT_REASON_LABELS == _pc_labels()


def test_shutdown_is_korean():
    assert _exit_reason_label("shutdown") == "봇 정지 시 정리"
    assert _exit_reason_label("timeout") == "보유시간 초과(시장가 정리)"


def test_unknown_reason_passes_through():
    """⑵ 표에 없는 사유는 원문 그대로 — 지어낸 한글로 덮지 않는다(§178)."""
    assert _exit_reason_label("liquidation_by_exchange") == "liquidation_by_exchange"
    assert _exit_reason_label("  shutdown  ") == "봇 정지 시 정리"
    assert _exit_reason_label("") == ""
    assert _exit_reason_label(None) == ""  # type: ignore[arg-type]


class _FakeExchange:
    """시장가 매도만 답하는 최소 거래소. 네트워크를 타지 않는다."""

    def create_market_sell_order(self, symbol, qty):
        return {"average": 110.0, "price": 110.0}


def _bot(tmp_path) -> WildSniperBot:
    cfg = SniperConfig(
        api_key="k", api_secret="s", is_testnet=True,
        csv_log_path=str(tmp_path / "sniper.csv"),
    )
    bot = WildSniperBot(instance_id=7777, config=cfg)
    bot.exchange = _FakeExchange()
    bot.positions["BTC/USDT"] = SniperPosition(
        symbol="BTC/USDT", entry_price=100.0, qty=0.5,
        entry_ts=0.0, high_price=110.0,
    )
    return bot


@pytest.fixture
def closed(tmp_path, monkeypatch):
    """`_close_position` 을 실제로 돌리고 제목·기록을 붙잡는다."""
    notifies: list = []
    persisted: list = []
    trade_logs: list = []

    def _run(reason: str):
        bot = _bot(tmp_path)

        async def _fake_notify(title, body, category=None):
            notifies.append(title)

        monkeypatch.setattr(bot, "_notify", _fake_notify)
        monkeypatch.setattr(bot, "_persist_trade",
                            lambda *a, **kw: persisted.append(a))
        monkeypatch.setattr(bot, "_trade_log_close",
                            lambda *a, **kw: trade_logs.append(a))
        asyncio.run(bot._close_position("BTC/USDT", reason))
        return bot

    return _run, notifies, persisted, trade_logs


def test_close_notification_title_is_korean(closed):
    """⑶ 엔진을 **실제로 돌려** 제목을 잰다."""
    run, notifies, _, _ = closed
    run("shutdown")
    assert notifies == ["💰 청산 BTC/USDT (봇 정지 시 정리)"]
    assert "shutdown" not in notifies[0]


def test_empty_reason_has_no_empty_parens(closed):
    """⑷ 사유가 비면 빈 괄호를 안 적는다."""
    run, notifies, _, _ = closed
    run("")
    assert notifies == ["💰 청산 BTC/USDT"]


def test_records_keep_internal_reason(closed, tmp_path):
    """⑸ 기록(CSV·DB·TradeLog)은 내부 이름 그대로 — 조회·집계가 안 갈린다."""
    run, _, persisted, trade_logs = closed
    run("shutdown")
    assert persisted and persisted[0][-2] == "shutdown"
    assert trade_logs and trade_logs[0][-1] == "shutdown"
    csv_text = (tmp_path / "sniper.csv").read_text(encoding="utf-8")
    assert "shutdown" in csv_text
    assert "봇 정지 시 정리" not in csv_text
