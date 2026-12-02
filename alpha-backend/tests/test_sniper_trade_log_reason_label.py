"""「📒 매매일지」 표의 「사유」 칸이 **스나이퍼 청산 줄**에서 `reason=shutdown` 이라 적지 않는다.

★무엇이 있었나(2026-10-02 · 소스로 셌다 · 추측 0건)★ 이 봇의 청산 사유를 고객이 읽는
자리는 **셋**이다 ::
 · 거래내역 카드 — PC `lib/sniperExitReasonLabel.ts` · 폰 사본. 한글이다.
 · 폰 푸시·앱 알림함·텔레그램 제목 — `_close_position` 의 `_notify`. 2026-09-27 에
   한글이 됐다(`test_sniper_exit_notify_label.py`).
 · ★「📒 매매일지」 표의 「사유」 칸★ — `_trade_log_close` 의 `message` 가
   `f"reason={reason}"` 라 **내부 이름 그대로** 올라갔다. 표 머리글은 글자 그대로
   「사유」 고(`MyLogsPanel.tsx:553` 의 `columns`), 그 칸은 `tradeLogReason(it)` =
   `it.message` 를 **가공 없이** 그린다(`tradeLogView.ts` 의 `tradeLogReason`).
   그래서 봇을 [정지] 해 포지션이 정리된 고객은 **같은 한 번의 청산**을 카드에서는
   「봇 정지 시 정리」, 알림함에서는 「🔻 청산 BTC/USDT (봇 정지 시 정리)」,
   매매일지에서는 `reason=shutdown` 으로 읽었다.

이 시험이 재는 것 ::
⑴ `_trade_log_close` 를 **실제로 돌려** `message` 가 카드·알림과 같은 말인가
   (문자열 grep 아님 — `record_trade` 에 닿은 인자를 붙잡는다).
⑵ 모르는 사유는 **원문 그대로**인가(§178 — 지어낸 한글로 덮지 않는다).
⑶ 사유가 비면 **빈 칸**인가(`reason=` 도, 빈 문자열도 아니다 — `None`).
⑷ 기계가 읽는 칸 `meta["reason"]` 은 **내부 코드 그대로**인가(집계·대사가 쓴다).
⑸ `event`·`source`·`side`·`status`·`qty`·`price`·`filled_price`·`asset_class`·
   `broker`·`is_mock`·`instance_id` 가 한 글자도 안 바뀌었는가.
⑹ `_close_position` 을 통째로 돌려도 같은가(엔진 끝에서 끝까지) · CSV 는 그대로인가.
⑺ 소스에 `message=f"reason=` 가 **0건**인가(되돌아오는 것을 막는다).
"""

from __future__ import annotations

import asyncio
from pathlib import Path

import pytest

from app.engine.wild_sniper import (
    SniperConfig,
    SniperPosition,
    WildSniperBot,
    _EXIT_REASON_LABELS,
)

_SRC = Path(__file__).resolve().parents[1] / "app" / "engine" / "wild_sniper.py"


class _FakeInstance:
    def __init__(self, user_id: int = 4242):
        self.user_id = user_id
        self.id = 7777


class _FakeQuery:
    def __init__(self, inst):
        self._inst = inst

    def filter(self, *a, **kw):
        return self

    def first(self):
        return self._inst


class _FakeSession:
    def __init__(self, inst):
        self._inst = inst
        self.closed = False

    def query(self, *a, **kw):
        return _FakeQuery(self._inst)

    def close(self):
        self.closed = True


class _FakeExchange:
    """시장가 매도만 답하는 최소 거래소. 네트워크를 타지 않는다."""

    def create_market_sell_order(self, symbol, qty):
        return {"average": 110.0, "price": 110.0}


def _bot(tmp_path, is_testnet: bool = True) -> WildSniperBot:
    cfg = SniperConfig(
        api_key="k", api_secret="s", is_testnet=is_testnet,
        csv_log_path=str(tmp_path / "sniper.csv"),
    )
    bot = WildSniperBot(instance_id=7777, config=cfg)
    bot.exchange = _FakeExchange()
    return bot


@pytest.fixture
def logged(tmp_path, monkeypatch):
    """`_trade_log_close` 를 실제로 돌리고 `record_trade` 에 닿은 인자를 붙잡는다."""
    calls: list[dict] = []

    import app.db.database as database
    import app.services.trade_log_service as tls

    monkeypatch.setattr(database, "SessionLocal",
                        lambda: _FakeSession(_FakeInstance()))

    def _fake_record_trade(*a, **kw):
        calls.append(kw)
        return 1

    monkeypatch.setattr(tls, "record_trade", _fake_record_trade)

    def _run(reason, *, is_testnet: bool = True):
        bot = _bot(tmp_path, is_testnet=is_testnet)
        bot._trade_log_close("BTC/USDT", 0.5, 110.0, 5.0, reason)
        return calls[-1] if calls else None

    return _run, calls


# ── ⑴ 고객이 읽는 칸 ─────────────────────────────────────────────────────────

def test_message_is_the_card_label(logged):
    run, _ = logged
    kw = run("shutdown")
    assert kw["message"] == "봇 정지 시 정리"
    assert "shutdown" not in str(kw["message"])
    assert "reason=" not in str(kw["message"])


@pytest.mark.parametrize("code,label", sorted(_EXIT_REASON_LABELS.items()))
def test_every_known_reason_is_korean(logged, code, label):
    """표에 있는 다섯 사유 전부 — 카드 표와 한 글자도 같다."""
    run, _ = logged
    kw = run(code)
    assert kw["message"] == label
    assert "reason=" not in str(kw["message"])


# ── ⑵ 모르는 사유는 원문 그대로(§178) ────────────────────────────────────────

@pytest.mark.parametrize("code", [
    "liquidation_by_exchange", "manual", "margin_call", "WEIRD_CODE_1",
])
def test_unknown_reason_passes_through(logged, code):
    run, _ = logged
    kw = run(code)
    assert kw["message"] == code


def test_unknown_reason_is_not_dressed_up(logged):
    """지어낸 한글로 덮지 않는다 — 고객이 거래소에 물을 근거를 남긴다."""
    run, _ = logged
    kw = run("liquidation_by_exchange")
    assert kw["message"] == "liquidation_by_exchange"
    assert kw["meta"]["reason"] == "liquidation_by_exchange"


# ── ⑶ 사유가 비면 빈 칸이다 ──────────────────────────────────────────────────

@pytest.mark.parametrize("empty", ["", "   ", None])
def test_empty_reason_is_blank_not_reason_equals(logged, empty):
    run, _ = logged
    kw = run(empty)
    assert kw["message"] is None, "빈 사유에 `reason=` 도, 빈 문자열도 적지 않는다"


def test_whitespace_reason_is_trimmed(logged):
    run, _ = logged
    kw = run("  shutdown  ")
    assert kw["message"] == "봇 정지 시 정리"


# ── ⑷ 기계가 읽는 칸은 안 바뀐다 ─────────────────────────────────────────────

def test_meta_reason_stays_internal(logged):
    run, _ = logged
    kw = run("take_profit")
    assert kw["meta"]["reason"] == "take_profit"
    assert kw["meta"]["pnl_usdt"] == 5.0


@pytest.mark.parametrize("code", sorted(_EXIT_REASON_LABELS))
def test_meta_reason_internal_for_every_code(logged, code):
    run, _ = logged
    kw = run(code)
    assert kw["meta"]["reason"] == code


def test_meta_keys_unchanged(logged):
    run, _ = logged
    kw = run("stop_loss")
    assert set(kw["meta"]) == {"pnl_usdt", "reason"}


# ── ⑸ 나머지 칸이 한 글자도 안 바뀌었다 ──────────────────────────────────────

def test_other_fields_unchanged(logged):
    run, _ = logged
    kw = run("timeout")
    assert kw["event"] == "exit"
    assert kw["source"] == "sniper"
    assert kw["side"] == "SELL"
    assert kw["status"] == "SUCCESS"
    assert kw["symbol"] == "BTC/USDT"
    assert kw["qty"] == 0.5
    assert kw["price"] == 110.0
    assert kw["filled_qty"] == 0.5
    assert kw["filled_price"] == 110.0
    assert kw["asset_class"] == "futures"
    assert kw["broker"] == "binance"
    assert kw["instance_id"] == 7777
    assert kw["user_id"] == 4242


def test_is_mock_follows_testnet(logged):
    run, _ = logged
    assert run("shutdown", is_testnet=True)["is_mock"] is True
    assert run("shutdown", is_testnet=False)["is_mock"] is False


def test_logging_failure_never_raises(tmp_path, monkeypatch):
    """로깅 실패가 매매를 막지 않는다 — best-effort 규약은 그대로다."""
    import app.db.database as database

    def _boom():
        raise RuntimeError("DB down")

    monkeypatch.setattr(database, "SessionLocal", _boom)
    bot = _bot(tmp_path)
    bot._trade_log_close("BTC/USDT", 0.5, 110.0, 5.0, "shutdown")  # 예외가 안 난다


def test_missing_instance_logs_nothing(tmp_path, monkeypatch):
    import app.db.database as database
    import app.services.trade_log_service as tls

    calls: list = []
    monkeypatch.setattr(database, "SessionLocal", lambda: _FakeSession(None))
    monkeypatch.setattr(tls, "record_trade", lambda *a, **kw: calls.append(kw))
    bot = _bot(tmp_path)
    bot._trade_log_close("BTC/USDT", 0.5, 110.0, 5.0, "shutdown")
    assert calls == []


# ── ⑹ 엔진을 끝에서 끝까지 돌려도 같다 ───────────────────────────────────────

def test_close_position_end_to_end(tmp_path, monkeypatch):
    calls: list[dict] = []

    import app.db.database as database
    import app.services.trade_log_service as tls

    monkeypatch.setattr(database, "SessionLocal",
                        lambda: _FakeSession(_FakeInstance()))

    def _rec(*a, **kw):
        calls.append(kw)
        return 1

    monkeypatch.setattr(tls, "record_trade", _rec)

    bot = _bot(tmp_path)
    bot.positions["BTC/USDT"] = SniperPosition(
        symbol="BTC/USDT", entry_price=100.0, qty=0.5,
        entry_ts=0.0, high_price=110.0,
    )
    notifies: list = []

    async def _fake_notify(title, body, category=None):
        notifies.append(title)

    monkeypatch.setattr(bot, "_notify", _fake_notify)
    monkeypatch.setattr(bot, "_persist_trade", lambda *a, **kw: None)
    asyncio.run(bot._close_position("BTC/USDT", "shutdown"))

    assert calls, "청산 한 번에 매매일지 줄이 한 줄 쌓인다"
    assert calls[0]["message"] == "봇 정지 시 정리"
    assert calls[0]["meta"]["reason"] == "shutdown"
    # 같은 청산을 알림함도 같은 말로 부른다 — 세 자리가 한 벌이 됐다.
    assert notifies == ["💰 청산 BTC/USDT (봇 정지 시 정리)"]


def test_csv_still_keeps_internal_reason(tmp_path, monkeypatch):
    """CSV(운영 추적)는 내부 이름 그대로 — 조회·집계가 안 갈린다."""
    import app.db.database as database
    import app.services.trade_log_service as tls

    monkeypatch.setattr(database, "SessionLocal",
                        lambda: _FakeSession(_FakeInstance()))
    monkeypatch.setattr(tls, "record_trade", lambda *a, **kw: 1)

    bot = _bot(tmp_path)
    bot.positions["BTC/USDT"] = SniperPosition(
        symbol="BTC/USDT", entry_price=100.0, qty=0.5,
        entry_ts=0.0, high_price=110.0,
    )

    async def _fake_notify(title, body, category=None):
        return None

    monkeypatch.setattr(bot, "_notify", _fake_notify)
    monkeypatch.setattr(bot, "_persist_trade", lambda *a, **kw: None)
    asyncio.run(bot._close_position("BTC/USDT", "shutdown"))

    csv_text = (tmp_path / "sniper.csv").read_text(encoding="utf-8")
    assert "shutdown" in csv_text
    assert "봇 정지 시 정리" not in csv_text


# ── ⑺ 되돌아오는 것을 막는다 ─────────────────────────────────────────────────

def test_source_has_no_reason_equals_message():
    src = _SRC.read_text(encoding="utf-8")
    assert 'message=f"reason=' not in src
    assert "message=(_exit_reason_label(reason) or None)" in src, \
        "「사유」 칸은 카드 표 한 벌을 쓴다 — 바꾸려면 이 시험을 먼저 고쳐라"
