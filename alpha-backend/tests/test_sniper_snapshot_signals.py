"""코인 봇 패널이 «봇이 오늘 실제로 한 일» 을 볼 수 있게 `/status` 가 그것을 싣는다.

★무엇이 있었나(2026-09-27 · 소스로 셌다 · 추측 0건)★ 앞 회차(`90efa7159`)가 「🔔 신호
포착」을 세는 칸 둘(`signals_today`·`signal_symbols_today`)을 만들어 **아침 리포트에만**
실었다. 그런데 `WildSniperBot.snapshot()["stats"]` 는 종전 여섯 칸 그대로였고, 그 여섯을
그리는 봇 패널의 수치 칸 넷은 v9 LEGAL 에서 **구조적으로 영영 0** 이다 — 이 봇은 주문을
한 건도 내지 않으므로(`_try_entry` 는 알림만 보낸다) `trades_total`·`pnl_today` 가 올라갈
길이 없다. 즉 낮에 패널을 연 고객은 「오늘 거래 0회 · 오늘 PnL +0.00 · 승률 — · 누적 —」
만 보고, 어젯밤 알림을 지나쳤으면 **오늘 무엇이 잡혔는지 다시 볼 곳이 0곳**이었다.

이 시험이 재는 것 ::
⑴ `snapshot()["stats"]` 가 그 두 칸을 싣는가(종전 여섯 칸도 그대로인가).
⑵ 엔진을 **실제로 돌려**(`_try_entry`) 스냅샷의 수가 따라 오르는가.
⑶ 목록이 **사본**인가 — 자정 리셋의 `clear()` 가 이미 내보낸 응답을 비우지 못해야 한다.
⑷ 자정 루프를 실제로 돌린 뒤 스냅샷이 0 으로 돌아가는가.
⑸ 화면 두 사본(`sniperSignalsToday.ts`)이 리포트와 **같은 문장**을 쓰는가 —
   새 어휘를 짓지 않았다는 것을 소스로 못박는다.
"""

from __future__ import annotations

import asyncio
from pathlib import Path

from app.engine import wild_sniper
from app.engine.wild_sniper import (
    SniperConfig,
    WildSniperBot,
    _daily_signal_line,
)

_REPO = Path(__file__).resolve().parents[2]
_SCREEN_COPIES = (
    _REPO / "alpha-desktop" / "src" / "lib" / "sniperSignalsToday.ts",
    _REPO / "alpha-mobile" / "src" / "lib" / "sniperSignalsToday.ts",
)


def _rising_ohlcv() -> list:
    candles = []
    close = 100.0
    for i in range(24):
        close += 1.0 if i % 2 == 0 else -0.6
        vol = 300.0 if i >= 18 else 100.0
        candles.append([i, close, close, close, close, vol])
    return candles


class _FakeExchange:
    def fetch_ticker(self, symbol):
        return {"percentage": 3.21, "bid": 100.0, "ask": 102.0, "last": 101.0}

    def fetch_ohlcv(self, symbol, timeframe="1h", limit=24):
        return _rising_ohlcv()

    def fetch_balance(self):
        return {"free": {"USDT": 1000.0}}


def _bot(tmp_path, monkeypatch):
    cfg = SniperConfig(
        api_key="k", api_secret="s", is_testnet=True,
        csv_log_path=str(tmp_path / "sniper.csv"),
    )
    bot = WildSniperBot(instance_id=7781, config=cfg)
    bot.exchange = _FakeExchange()
    bodies: list = []

    async def _fake_notify(title, body, category=None):
        bodies.append(body)

    monkeypatch.setattr(bot, "_notify", _fake_notify)
    return bot, bodies


# ── ⑴ 칸이 실린다 ──────────────────────────────────────────────────────────

def test_snapshot_carries_the_signal_counters(tmp_path, monkeypatch):
    """⑴ 종전 여섯 칸을 그대로 두고 두 칸이 더 온다."""
    bot, _ = _bot(tmp_path, monkeypatch)
    stats = bot.snapshot()["stats"]
    for key in (
        "trades_total", "trades_win", "trades_loss",
        "pnl_today", "pnl_total", "win_rate",
    ):
        assert key in stats, key
    assert stats["signals_today"] == 0
    assert stats["signal_symbols_today"] == []


# ── ⑵ 엔진을 실제로 돌린다 ─────────────────────────────────────────────────

def test_snapshot_follows_a_signal_that_actually_went_out(tmp_path, monkeypatch):
    """⑵ 알림이 나간 회만 스냅샷에 오른다 — 쿨다운 회는 안 오른다."""
    bot, bodies = _bot(tmp_path, monkeypatch)
    asyncio.run(bot._try_entry("BTC/USDT"))
    assert len(bodies) == 1
    stats = bot.snapshot()["stats"]
    assert stats["signals_today"] == 1
    assert stats["signal_symbols_today"] == ["BTC/USDT"]

    # 같은 종목은 1시간 쿨다운 — 알림도 스냅샷도 안 늘어난다.
    asyncio.run(bot._try_entry("BTC/USDT"))
    assert bot.snapshot()["stats"]["signals_today"] == 1

    asyncio.run(bot._try_entry("ETH/USDT"))
    stats = bot.snapshot()["stats"]
    assert stats["signals_today"] == 2
    assert stats["signal_symbols_today"] == ["BTC/USDT", "ETH/USDT"]


# ── ⑶ 목록은 사본이다 ──────────────────────────────────────────────────────

def test_snapshot_symbol_list_is_a_copy(tmp_path, monkeypatch):
    """⑶ 자정 리셋의 `clear()` 가 이미 낸 응답을 비우지 못한다."""
    bot, _ = _bot(tmp_path, monkeypatch)
    bot.stats.signals_today = 2
    bot.stats.signal_symbols_today = ["BTC/USDT", "ETH/USDT"]
    snap = bot.snapshot()
    assert snap["stats"]["signal_symbols_today"] == ["BTC/USDT", "ETH/USDT"]
    bot.stats.signal_symbols_today.clear()
    assert snap["stats"]["signal_symbols_today"] == ["BTC/USDT", "ETH/USDT"]


# ── ⑷ 자정 뒤에는 0 이다 ───────────────────────────────────────────────────

def test_snapshot_goes_back_to_zero_after_the_midnight_loop(tmp_path, monkeypatch):
    """⑷ 자정 루프를 실제로 돌린다 — 리포트가 나간 뒤 스냅샷도 0 이다."""
    bot, _ = _bot(tmp_path, monkeypatch)
    bot.stats.signals_today = 4
    bot.stats.signal_symbols_today = ["BTC/USDT", "ETH/USDT"]
    bot._running = True

    async def _no_sleep(_sec):
        return None

    monkeypatch.setattr(wild_sniper.asyncio, "sleep", _no_sleep)

    sent: list = []

    async def _capture(title, body, category=None):
        sent.append(body)
        bot._running = False  # 한 바퀴만

    monkeypatch.setattr(bot, "_notify", _capture)
    asyncio.run(bot._midnight_reset_loop())

    assert len(sent) == 1, sent
    assert sent[0].startswith("신호 포착 4회 (BTC/USDT, ETH/USDT)")
    stats = bot.snapshot()["stats"]
    assert stats["signals_today"] == 0
    assert stats["signal_symbols_today"] == []


# ── ⑸ 화면 두 사본이 리포트와 같은 말을 쓴다 ───────────────────────────────

def test_both_screen_copies_exist_and_reuse_the_report_sentence():
    """⑸ 새 어휘를 0줄 지었다 — 화면 소스를 읽어 같은 글자인지 못박는다."""
    zero_note = _daily_signal_line(0, [])
    assert zero_note == "신호 포착 0회 — 설정한 조건을 통과한 종목이 없었습니다"
    for path in _SCREEN_COPIES:
        assert path.exists(), path
        src = path.read_text(encoding="utf-8")
        # 0인 회의 사유 · 회수 꼴 · 종목 셋 뒤의 ` 외 N건` — 리포트와 같은 규약이다.
        assert "설정한 조건을 통과한 종목이 없었습니다" in src, path
        assert "신호 포착 0회 — ${NO_SIGNAL_NOTE}" in src, path
        assert "신호 포착 ${n}회" in src, path
        assert "외 ${syms.length - 3}건" in src, path
        # ★모르는 회에 0 이라고 말하지 않는다(§178)★ 칸이 없으면 줄을 안 그린다.
        assert "if (typeof count !== 'number' || !Number.isFinite(count)) return null" in src, path
        # 컴플라이언스 — '자동매매'·수익보장 표현이 새로 들어오지 않았다.
        assert "자동매매" not in src, path


def test_report_and_screen_agree_on_the_two_symbol_shapes():
    """⑸ 리포트가 만드는 두 꼴을 못박는다 — 화면 사본이 같은 규칙을 적어 둔 그 꼴이다."""
    assert _daily_signal_line(2, ["BTC/USDT", "ETH/USDT"]) == "신호 포착 2회 (BTC/USDT, ETH/USDT)"
    assert (
        _daily_signal_line(5, ["BTC/USDT", "ETH/USDT", "SOL/USDT", "XRP/USDT", "DOGE/USDT"])
        == "신호 포착 5회 (BTC/USDT, ETH/USDT, SOL/USDT 외 2건)"
    )


# ── ⑹ 「0회」가 «어느 구간» 을 두고 하는 말인지 같이 싣는다 ─────────────────
#
# ★무엇이 있었나(2026-09-27 · 소스로 따라갔다 · 추측 0건)★ 위 ⑷ 가 못박듯 이 셈은
# 비워진다. 그런데 비우는 길이 **둘**이다 — 자정 루프 하나, 그리고 **봇을 다시 시작**
# 하는 것(`SniperRegistry.start()` 가 가동 중이 아니면 `WildSniperBot` 을 새로 만들고
# 새 봇의 `stats` 는 전부 0 이다). 자정 루프는 `while self._running` 이라 멈춘 동안
# 돌지 않으므로, 낮에 [정지]→[시작] 한 고객의 스냅샷은 **오늘 잡힌 신호를 세지 않은
# 0** 을 낸다. 그 0 을 화면이 「설정한 조건을 통과한 종목이 없었습니다」로 적으면
# «못 센 것» 을 «없었던 일» 로 바꿔 말하는 꼴이다(§178).

def test_snapshot_says_when_the_signal_count_started(tmp_path, monkeypatch):
    """⑹ 셈의 시작 시각이 실린다 — 새 봇은 «지금» 부터다."""
    from datetime import datetime, timezone

    before = datetime.now(timezone.utc)
    bot, _ = _bot(tmp_path, monkeypatch)
    since = bot.snapshot()["stats"]["signals_since"]
    assert isinstance(since, str) and since, since
    # 지어낸 값이 아니라 실제로 이 봇이 만들어진 시각이다.
    parsed = datetime.fromisoformat(since)
    assert parsed.tzinfo is not None, since
    assert before.replace(microsecond=0) <= parsed <= datetime.now(timezone.utc)
    # ★화면이 읽을 수 있는 꼴이어야 한다★ 초까지만 · 시간대가 붙어 있다.
    #   마이크로초가 붙으면 폰(Hermes)의 `new Date()` 파싱에 기대게 된다.
    assert "." not in since, since
    assert since.endswith("+00:00"), since


def test_a_restarted_bot_says_a_later_start_than_the_first_one(tmp_path, monkeypatch):
    """⑹ 봇을 다시 만들면 그 시각이 **뒤로** 간다 — 화면이 그 구간을 적을 수 있다."""
    from datetime import datetime

    first, _ = _bot(tmp_path, monkeypatch)
    asyncio.run(first._try_entry("BTC/USDT"))
    assert first.snapshot()["stats"]["signals_today"] == 1
    first_since = first.snapshot()["stats"]["signals_since"]

    # ★[정지]→[시작] 이 하는 일 그대로★ 레지스트리가 새 봇을 만든다.
    second, _ = _bot(tmp_path, monkeypatch)
    second_stats = second.snapshot()["stats"]
    # 셈은 0 으로 돌아갔고 — 그것만 보면 「오늘 아무것도 없었다」로 읽힌다.
    assert second_stats["signals_today"] == 0
    # 그런데 시작 시각이 함께 오므로 화면이 구간을 적을 수 있다.
    assert datetime.fromisoformat(second_stats["signals_since"]) >= datetime.fromisoformat(first_since)


def test_midnight_loop_moves_the_start_to_the_moment_it_cleared(tmp_path, monkeypatch):
    """⑹ 자정 리셋도 그 시각을 새로 찍는다 — 어제 시각을 가리키면 안 된다."""
    from datetime import datetime

    bot, _ = _bot(tmp_path, monkeypatch)
    bot.stats.signals_since = "2020-01-01T00:00:00+00:00"
    bot.stats.signals_today = 3
    bot._running = True

    async def _no_sleep(_sec):
        return None

    monkeypatch.setattr(wild_sniper.asyncio, "sleep", _no_sleep)

    async def _capture(title, body, category=None):
        bot._running = False

    monkeypatch.setattr(bot, "_notify", _capture)
    asyncio.run(bot._midnight_reset_loop())

    since = bot.snapshot()["stats"]["signals_since"]
    assert datetime.fromisoformat(since).year >= 2026, since


def test_both_screen_copies_read_the_start_and_stay_silent_without_it():
    """⑹ 화면 두 사본이 그 칸을 실제로 읽고, 없으면 종전 문장 그대로다."""
    for path in _SCREEN_COPIES:
        src = path.read_text(encoding="utf-8")
        assert "signals_since" in src, path
        # 구간이 읽히면 그 구간을 적는다 · 안 읽히면 종전 한 줄 그대로 돌려준다.
        assert "부터 ${NO_SIGNAL_NOTE}" in src, path
        assert "신호 포착 0회 — ${NO_SIGNAL_NOTE}" in src, path
        # ★지어낸 구간을 적지 않는다(§178)★ 시각 산술은 기기마다 있던 한 벌을 부른다.
        assert ("scheduledFailAtLabel" in src) or ("kstDayTimeLabel" in src), path
