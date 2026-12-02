"""아침에 오는 「🌙 자정 리셋 — 일일 리포트」가 «봇이 실제로 한 일» 을 적는다.

★무엇이 있었나(2026-09-27 · 소스로 셌다 · 추측 0건)★ `_midnight_reset_loop` 의 본문은
`거래 {trades_total}회 · 승률 {win_rate}% · PnL {pnl_today} USDT` + `누적 PnL {pnl_total}`
였다. 그런데 이 봇은 v9 LEGAL 에서 주문을 한 건도 내지 않는다 — `_try_entry` 는 알림만
보내고, `_monitor_position` 은 `return` 한 줄짜리 no-op 이며, `trades_total`·`pnl_today`
를 올리는 `_close_position` 에 **닿는 길이 없다**(`self.positions` 를 채우는 자리는
`_close_position` 자신의 되돌리기 한 곳뿐이다). 그래서 돈을 낸 고객은 날마다
「거래 0회 · 승률 0.0% · PnL +0.00 USDT / 누적 PnL +0.00」 — **같은 0 넉 줄**을 받았고,
그중 「승률 0.0%」 는 「내 봇이 한 번도 못 맞혔다」로 읽히는 자리다(§178).
정작 봇이 하루 동안 한 일(「🔔 신호 포착」 알림 몇 회 · 어느 종목)은 한 글자도 없었다.

이 시험이 재는 것 ::
⑴ 아무 거래도 없던 판(=지금 모든 판)에 「승률」·「PnL」 줄이 **안 나가는가**.
⑵ 신호를 잡은 회는 **몇 회·어느 종목**을 적는가(PC·폰과 같은 규약 — 셋까지 · 외 N건).
⑶ 옛 환경에서 청산이 실제로 있었던 판은 **종전 글자를 그대로** 받는가.
⑷ 맨 아래 두 줄이 「신호 포착」 알림이 싣는 글자와 **같은가** — 새 어휘가 아니다.
⑸ 엔진을 **실제로 돌려**(`_try_entry`) 신호가 세지는가 · 쿨다운 회는 안 세는가.
⑹ 자정 루프를 **실제로 돌려** 새 본문이 나가고, 셈이 **보낸 뒤에** 비워지는가.
⑺ **0인 회에 「없었다」가 어느 구간을 두고 하는 말인지** 적는가(2026-09-27 에 더했다).
   그 셈을 비우는 길은 자정 루프 말고 **봇을 다시 시작하는 것**도 있는데, 루프는
   `while self._running` 이라 멈춘 동안 돌지 않는다 — 낮에 [정지]→[시작] 한 고객은
   그날 아침 리포트로 «다시 켠 뒤» 의 0 을 받고 그것을 «하루» 로 읽었다(§178).
"""

from __future__ import annotations

import asyncio

import pytest

from app.engine import wild_sniper
from app.engine.wild_sniper import (
    SniperConfig,
    SniperStats,
    WildSniperBot,
    _LEGAL_NO_ORDER_LINE,
    _LEGAL_SCHEDULED_LINE,
    _daily_report_body,
    _daily_signal_line,
    _signals_since_label,
)
from app.services.scheduled_place import SCHEDULED_PLACE


# ── ⑴⑵⑶⑷ 순수 함수 ────────────────────────────────────────────────────────

def test_quiet_day_says_so_and_drops_the_zero_win_rate():
    """⑴ 거래가 0인 판에는 「승률 0.0%」·「PnL +0.00」 이 아예 안 나간다(§178)."""
    body = _daily_report_body(SniperStats())
    # ★구간이 붙는다★ `SniperStats()` 는 «방금 만든 봇» 이라 셈이 그 시각부터다(⑺).
    assert body.startswith("신호 포착 0회 — ")
    assert body.splitlines()[0].endswith(" 부터 설정한 조건을 통과한 종목이 없었습니다")
    assert "승률" not in body
    assert "PnL" not in body
    assert "거래 0회" not in body


def test_signal_line_lists_up_to_three_symbols_then_counts_the_rest():
    """⑵ 종목을 늘어놓는 꼴은 PC·폰 코인 봇 규약 그대로다(셋까지 · ` 외 N건`)."""
    assert _daily_signal_line(0, []) == "신호 포착 0회 — 설정한 조건을 통과한 종목이 없었습니다"
    assert _daily_signal_line(2, ["BTC/USDT", "ETH/USDT"]) == "신호 포착 2회 (BTC/USDT, ETH/USDT)"
    assert (
        _daily_signal_line(9, ["BTC/USDT", "ETH/USDT", "SOL/USDT", "XRP/USDT", "DOGE/USDT"])
        == "신호 포착 9회 (BTC/USDT, ETH/USDT, SOL/USDT 외 2건)"
    )


# ── ⑺ 0인 회는 «어느 구간» 을 두고 하는 말인지 적는다 ──────────────────────

def test_zero_signal_line_says_which_window_it_counted():
    """⑺ 구간을 읽었으면 문장 앞에 KST 로 적는다 — 화면 한 벌과 같은 꼴·같은 말."""
    assert (
        _daily_signal_line(0, [], "2026-09-27T05:32:00+00:00")
        == "신호 포착 0회 — 09/27 14:32 KST 부터 설정한 조건을 통과한 종목이 없었습니다"
    )


def test_zero_signal_line_keeps_the_old_sentence_when_the_window_is_unknown():
    """⑺ 못 읽은 회(옛 판·빈 값·날짜 아님)는 **종전 한 줄 그대로**다 — 지어내지 않는다."""
    old = "신호 포착 0회 — 설정한 조건을 통과한 종목이 없었습니다"
    assert _daily_signal_line(0, []) == old
    assert _daily_signal_line(0, [], None) == old
    assert _daily_signal_line(0, [], "") == old
    assert _daily_signal_line(0, [], "   ") == old
    assert _daily_signal_line(0, [], "어제") == old
    assert _daily_signal_line(0, [], 12345) == old  # type: ignore[arg-type]


def test_zero_signal_line_reads_a_naive_timestamp_as_utc():
    """⑺ 시간대가 안 붙은 값을 현지시각으로 오해하지 않는다 — 9시간 어긋난 시각 금지."""
    naive = _daily_signal_line(0, [], "2026-09-27T05:32:00")
    assert "09/27 14:32 KST" in naive
    # 공백으로 구분된 꼴(`YYYY-MM-DD HH:MM:SS`)도 같은 시각을 낸다.
    assert "09/27 14:32 KST" in _daily_signal_line(0, [], "2026-09-27 05:32:00")


def test_caught_signals_keep_every_character():
    """⑺ «잡은 것이 있는 회» 는 구간을 안 붙인다 — «없었다» 고 단언하는 자리가 아니다."""
    assert (
        _daily_signal_line(2, ["BTC/USDT", "ETH/USDT"], "2026-09-27T05:32:00+00:00")
        == "신호 포착 2회 (BTC/USDT, ETH/USDT)"
    )
    assert _daily_signal_line(3, [], "2026-09-27T05:32:00+00:00") == "신호 포착 3회"


def test_report_body_carries_the_window_from_the_stats_row():
    """⑺ 리포트 본문이 `signals_since` 를 **실제로** 싣는다(화면만 아는 칸이 아니다)."""
    body = _daily_report_body(SniperStats(signals_since="2026-09-27T05:32:00+00:00"))
    assert body.startswith(
        "신호 포착 0회 — 09/27 14:32 KST 부터 설정한 조건을 통과한 종목이 없었습니다"
    )


def test_signal_line_counts_without_symbols():
    """⑵ 종목 이름이 비어 있으면 회수만 적는다 — 빈 괄호를 안 내보낸다(§178)."""
    assert _daily_signal_line(3, []) == "신호 포착 3회"
    assert _daily_signal_line(3, ["", "  "]) == "신호 포착 3회"


def test_legacy_trades_keep_the_previous_wording():
    """⑶ 청산이 실제로 있었던 판은 종전 글자를 그대로 받는다."""
    body = _daily_report_body(SniperStats(
        signals_today=2, signal_symbols_today=["BTC/USDT", "ETH/USDT"],
        trades_total=3, trades_win=2, trades_loss=1,
        pnl_today=12.5, pnl_total=30.0,
    ))
    assert "거래 3회 · 승률 66.7% · PnL +12.50 USDT" in body
    assert "누적 PnL +30.00" in body


def test_cumulative_line_survives_a_no_trade_day():
    """⑶ 오늘 거래가 0이어도 누적이 0이 아니면 그 줄은 남는다 — 값을 감추지 않는다."""
    body = _daily_report_body(SniperStats(pnl_total=-8.25))
    assert "누적 PnL -8.25" in body
    assert "승률" not in body


def test_compliance_tail_is_the_same_words_the_signal_alert_uses():
    """⑷ 맨 아래 두 줄은 「신호 포착」 알림이 싣는 그 글자다 — 새로 짓지 않았다."""
    body = _daily_report_body(SniperStats())
    assert body.endswith(f"{_LEGAL_NO_ORDER_LINE}\n{_LEGAL_SCHEDULED_LINE}")
    assert _LEGAL_NO_ORDER_LINE == "⚠️ 시스템 트레이딩 (법적): 실주문 ✗"
    # ★맺는 말은 한 글자도 안 바꿨다 — 바뀐 것은 «어디» 한 토막뿐이다★
    #  (2026-10-01 · 조각 ᵈʳᵛ-ˢᶜʰᵈᵖˡᶜ) 종전에는 「[예약 매매] 메뉴」 라고만 적었는데
    #  폰 하단 탭에 그 이름이 0건이라(「시스템」 탭 안이다) 고객이 등록할 자리를
    #  못 찾았다. 이 줄은 «직접 등록해야 실행된다» 는 컴플라이언스 문장이다.
    assert _LEGAL_SCHEDULED_LINE.endswith("에서 회원님이 직접 등록해야 실행됩니다.")
    assert _LEGAL_SCHEDULED_LINE.startswith(SCHEDULED_PLACE)
    assert "[예약 매매] 메뉴" not in _LEGAL_SCHEDULED_LINE
    # 컴플라이언스 — '자동매매'·수익보장 표현이 새로 들어오지 않았다.
    assert "자동매매" not in body
    assert "수익" not in body


# ── ⑸⑹ 엔진을 실제로 돌린다 ────────────────────────────────────────────────

_TICKER = {"percentage": 3.21, "bid": 100.0, "ask": 102.0, "last": 101.0}


def _rising_ohlcv() -> list:
    """RSI 가 [35, 70] 안에 들고 최근 6시간 거래량이 평균의 1.5배를 넘는 24개 캔들."""
    candles = []
    close = 100.0
    for i in range(24):
        close += 1.0 if i % 2 == 0 else -0.6
        vol = 300.0 if i >= 18 else 100.0
        candles.append([i, close, close, close, close, vol])
    return candles


class _FakeExchange:
    def fetch_ticker(self, symbol):
        return dict(_TICKER)

    def fetch_ohlcv(self, symbol, timeframe="1h", limit=24):
        return _rising_ohlcv()

    def fetch_balance(self):
        return {"free": {"USDT": 1000.0}}


def _bot(tmp_path, monkeypatch):
    cfg = SniperConfig(
        api_key="k", api_secret="s", is_testnet=True,
        csv_log_path=str(tmp_path / "sniper.csv"),
    )
    bot = WildSniperBot(instance_id=7779, config=cfg)
    bot.exchange = _FakeExchange()
    bodies: list = []

    async def _fake_notify(title, body, category=None):
        bodies.append(body)

    monkeypatch.setattr(bot, "_notify", _fake_notify)
    return bot, bodies


def test_engine_counts_a_signal_that_actually_went_out(tmp_path, monkeypatch):
    """⑸ 알림이 나간 회만 센다 — 쿨다운으로 되돌아간 회는 안 센다."""
    bot, bodies = _bot(tmp_path, monkeypatch)
    asyncio.run(bot._try_entry("BTC/USDT"))
    assert len(bodies) == 1
    assert bot.stats.signals_today == 1
    assert bot.stats.signal_symbols_today == ["BTC/USDT"]
    # 같은 종목은 1시간 쿨다운이라 알림도 셈도 안 늘어난다.
    asyncio.run(bot._try_entry("BTC/USDT"))
    assert len(bodies) == 1
    assert bot.stats.signals_today == 1
    # 다른 종목은 센다(이름은 한 번만 적힌다).
    asyncio.run(bot._try_entry("ETH/USDT"))
    assert bot.stats.signals_today == 2
    assert bot.stats.signal_symbols_today == ["BTC/USDT", "ETH/USDT"]


def test_midnight_loop_reports_the_signals_then_clears_them(tmp_path, monkeypatch):
    """⑹ 자정 루프를 실제로 돌린다 — 본문에 신호가 서고, 셈은 «보낸 뒤에» 비워진다."""
    bot, bodies = _bot(tmp_path, monkeypatch)
    asyncio.run(bot._try_entry("BTC/USDT"))
    bodies.clear()
    bot.stats.signals_today = 4
    bot.stats.signal_symbols_today = ["BTC/USDT", "ETH/USDT"]
    bot._running = True

    async def _no_sleep(_sec):
        return None

    monkeypatch.setattr(wild_sniper.asyncio, "sleep", _no_sleep)

    async def _capture(title, body, category=None):
        bodies.append((title, body))
        bot._running = False  # 한 바퀴만 돌린다

    monkeypatch.setattr(bot, "_notify", _capture)
    asyncio.run(bot._midnight_reset_loop())

    assert len(bodies) == 1, bodies
    title, body = bodies[0]
    assert title == "🌙 자정 리셋 — 일일 리포트"
    assert body.startswith("신호 포착 4회 (BTC/USDT, ETH/USDT)")
    assert "승률" not in body
    # 보낸 뒤에 비운다 — 다음 날 셈이 0에서 시작한다.
    assert bot.stats.signals_today == 0
    assert bot.stats.signal_symbols_today == []


def test_midnight_loop_says_which_window_a_quiet_day_counted(tmp_path, monkeypatch):
    """⑺ 자정 루프를 **실제로 돌린다** — 낮에 다시 켠 봇의 리포트가 그 시각을 말한다.

    이것이 고객이 받는 그 알림이다. 낮에 [정지]→[시작] 한 봇은 `SniperStats()` 를 새로
    만들어 `signals_since` 가 그 시각이고, 그날 아침 리포트는 종전에 「0회 — 설정한
    조건을 통과한 종목이 없었습니다」라고만 적어 그 앞의 신호를 «없었던 일» 로 만들었다.
    """
    bot, bodies = _bot(tmp_path, monkeypatch)
    bot.stats.signals_today = 0
    bot.stats.signal_symbols_today = []
    bot.stats.signals_since = "2026-09-27T05:32:00+00:00"
    bot._running = True

    async def _no_sleep(_sec):
        return None

    monkeypatch.setattr(wild_sniper.asyncio, "sleep", _no_sleep)

    async def _capture(title, body, category=None):
        bodies.append((title, body))
        bot._running = False  # 한 바퀴만 돌린다

    monkeypatch.setattr(bot, "_notify", _capture)
    asyncio.run(bot._midnight_reset_loop())

    assert len(bodies) == 1, bodies
    _title, body = bodies[0]
    assert body.startswith(
        "신호 포착 0회 — 09/27 14:32 KST 부터 설정한 조건을 통과한 종목이 없었습니다"
    )
    # ★보낸 뒤에 새 구간을 찍는다★ 다음 날 리포트가 어제 시각을 가리키면 또 거짓이다.
    assert bot.stats.signals_since != "2026-09-27T05:32:00+00:00"
    assert _signals_since_label(bot.stats.signals_since) != ""


def test_signal_alert_still_carries_the_same_two_compliance_lines(tmp_path, monkeypatch):
    """⑷ 「신호 포착」 알림 쪽 글자를 한 글자도 안 바꿨다 — 엔진을 돌려 잰다."""
    bot, bodies = _bot(tmp_path, monkeypatch)
    asyncio.run(bot._try_entry("BTC/USDT"))
    assert len(bodies) == 1
    assert _LEGAL_NO_ORDER_LINE in bodies[0]
    assert _LEGAL_SCHEDULED_LINE in bodies[0]
