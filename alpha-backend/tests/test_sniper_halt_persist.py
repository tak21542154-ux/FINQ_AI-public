"""봇이 스스로 멈춘 사유가 «서버 재시작» 과 함께 사라지던 자리 (BACKLOG ⓐ-2‴ᵖᶜ⁷⁹).

근거(2026-09-06 회차 실측 — 추측 0건, 소스로 셌다):
· 사유는 `WildSniperBot._halted_reason` — **프로세스 메모리**다(`wild_sniper.py`).
  DB 에 남기는 자리가 한 곳도 없었다(`SniperBotConfig` 에 그런 칼럼이 없다).
· `sniper_registry._bots` 도 메모리다. 서버가 재시작되면(Render 프리티어 슬립·
  배포·크래시) 비어서 `GET /status` 가 `snapshot: null` 을 준다.
· 화면의 `sniperHaltNotice(snap)` 은 스냅샷에서 사유를 읽는다 — `null` 이면
  **아무 말도 못 한다.** 고객은 일일 손실 한도에 닿아 멈춘 봇을 사유도 모른 채
  다시 켜고, 재시작은 오늘 집계를 0 으로 되돌려 한도를 그만큼 다시 연다.

라우트 함수를 직접 부른다 — 검증 대상은 **사유를 남기고 되읽는 부분**뿐이다.
"""
from __future__ import annotations

import pytest

from app.api.routes import sniper as sniper_routes
from app.engine import wild_sniper as wild_sniper_mod


class _Row:
    def __init__(self, instance_id=1, extra=None):
        self.instance_id = instance_id
        self.extra_settings = extra


class _FakeQuery:
    def __init__(self, row):
        self._row = row

    def filter(self, *_a, **_k):
        return self

    def first(self):
        return self._row


class _FakeDb:
    def __init__(self, row):
        self._row = row
        self.commits = 0
        self.closed = False

    def query(self, *_a, **_k):
        return _FakeQuery(self._row)

    def commit(self):
        self.commits += 1

    def rollback(self):
        pass

    def close(self):
        self.closed = True


DETAIL = {
    "at": "2026-09-06T05:03:00+00:00",
    "pnl_today": -101.2,
    "trades_total": 12,
    "open_positions": ["BTC/USDT"],
    "is_testnet": True,
    "quote_currency": "USDT",
    "daily_loss_limit_usdt": 100.0,
    "daily_max_trades": 50,
}


# ── 엔진 훅 ────────────────────────────────────────────────────────────────

def test_engine_calls_recorder_when_bot_halts_itself():
    """엔진은 DB 를 모른다 — 훅으로만 밖에 알린다. 훅이 실제로 불려야 한다."""
    seen = []
    cfg = wild_sniper_mod.SniperConfig()
    bot = wild_sniper_mod.WildSniperBot(7, cfg)
    old = wild_sniper_mod.halt_recorder
    wild_sniper_mod.halt_recorder = lambda iid, reason, detail: seen.append((iid, reason, detail))
    try:
        bot._record_halt("daily_loss_limit")
    finally:
        wild_sniper_mod.halt_recorder = old
    assert len(seen) == 1
    iid, reason, detail = seen[0]
    assert (iid, reason) == (7, "daily_loss_limit")
    # 그때 «봇이 돌던» 한도를 실어 보낸다 — 나중에 바뀐 설정을 사실인 척 적지 않기 위해서다.
    assert detail["daily_loss_limit_usdt"] == cfg.daily_loss_limit_usdt
    assert detail["is_testnet"] is cfg.is_testnet


def test_recorder_failure_does_not_break_the_bot():
    """★기록 실패가 정지 처리를 막지 않는다★ 사유를 못 남기는 것보다 나쁜 건 봇이 터지는 것이다."""
    cfg = wild_sniper_mod.SniperConfig()
    bot = wild_sniper_mod.WildSniperBot(7, cfg)
    old = wild_sniper_mod.halt_recorder

    def _boom(*_a, **_k):
        raise RuntimeError("db down")

    wild_sniper_mod.halt_recorder = _boom
    try:
        bot._record_halt("daily_loss_limit")  # 예외가 밖으로 나오면 실패
    finally:
        wild_sniper_mod.halt_recorder = old


def test_engine_without_hook_does_nothing():
    """훅이 없으면(단독 실행·테스트) 아무 일도 일어나지 않는다."""
    bot = wild_sniper_mod.WildSniperBot(7, wild_sniper_mod.SniperConfig())
    old = wild_sniper_mod.halt_recorder
    wild_sniper_mod.halt_recorder = None
    try:
        bot._record_halt("daily_max_trades")
    finally:
        wild_sniper_mod.halt_recorder = old


def test_hook_is_wired_to_the_db_recorder():
    """라우터를 import 하면 훅이 꽂혀 있어야 한다 — 안 꽂히면 아무것도 안 남는다."""
    assert wild_sniper_mod.halt_recorder is sniper_routes._record_halt_to_db


# ── DB 기록 ────────────────────────────────────────────────────────────────

def _record(monkeypatch, row):
    db = _FakeDb(row)
    monkeypatch.setattr(sniper_routes, "SessionLocal", lambda: db)
    sniper_routes._record_halt_to_db(1, "daily_loss_limit", DETAIL)
    return db


def test_halt_is_written_into_existing_extra_settings(monkeypatch):
    row = _Row(extra={"keep_me": 1})
    db = _record(monkeypatch, row)
    assert db.commits == 1 and db.closed is True
    # 기존 값을 지우지 않는다.
    assert row.extra_settings["keep_me"] == 1
    rec = row.extra_settings["last_halt"]
    assert rec["halted_reason"] == "daily_loss_limit"
    assert rec["pnl_today"] == -101.2
    assert rec["trades_total"] == 12
    assert rec["open_positions"] == ["BTC/USDT"]
    assert rec["config"]["daily_loss_limit_usdt"] == 100.0
    assert rec["config"]["is_testnet"] is True


def test_no_config_row_means_no_write(monkeypatch):
    """★행을 만들어 내지 않는다★ 설정 행은 시작이 반드시 먼저 만든다."""
    db = _record(monkeypatch, None)
    assert db.commits == 0 and db.closed is True


# ── 되읽기 ─────────────────────────────────────────────────────────────────

def test_read_last_halt_returns_none_when_nothing_known():
    assert sniper_routes._read_last_halt(None) is None
    assert sniper_routes._read_last_halt(_Row(extra=None)) is None
    assert sniper_routes._read_last_halt(_Row(extra={})) is None
    assert sniper_routes._read_last_halt(_Row(extra="notadict")) is None
    # 사유가 문자열이 아니면 «무엇이 있었다» 고도 말하지 않는다(§178).
    assert sniper_routes._read_last_halt(_Row(extra={"last_halt": {"halted_reason": None}})) is None
    assert sniper_routes._read_last_halt(_Row(extra={"last_halt": {"halted_reason": "  "}})) is None
    assert sniper_routes._read_last_halt(_Row(extra={"last_halt": "x"})) is None


def test_read_last_halt_round_trips(monkeypatch):
    row = _Row(extra={})
    _record(monkeypatch, row)
    rec = sniper_routes._read_last_halt(row)
    assert rec is not None and rec["halted_reason"] == "daily_loss_limit"


def test_start_clears_only_the_halt_record(monkeypatch):
    """다시 시작했으면 지난 사유는 «지금» 상태가 아니다 — 지우되 다른 설정은 둔다."""
    row = _Row(extra={"keep_me": 1})
    _record(monkeypatch, row)
    db = _FakeDb(row)
    sniper_routes._mark_running(db, row)
    assert "last_halt" not in row.extra_settings
    assert row.extra_settings["keep_me"] == 1
    assert db.commits == 1


# ── status 라우트 ──────────────────────────────────────────────────────────

def test_status_without_bot_carries_the_last_halt(monkeypatch):
    """★서버 재시작 뒤★ 봇은 없어도 사유는 남는다."""
    row = _Row(extra={"last_halt": {"halted_reason": "daily_max_trades"}})
    monkeypatch.setattr(sniper_routes, "_check_ownership", lambda *_a, **_k: object())
    monkeypatch.setattr(sniper_routes.sniper_registry, "get", lambda _i: None)
    out = sniper_routes.status_bot(1, current_user=object(), db=_FakeDb(row))
    assert out["running"] is False and out["snapshot"] is None
    assert out["last_halt"]["halted_reason"] == "daily_max_trades"


def test_status_with_a_live_bot_is_unchanged(monkeypatch):
    """가동 중인 봇의 지금 상태는 스냅샷이 말한다 — 지난 기록을 겹쳐 보내지 않는다."""
    class _Bot:
        is_running = True

        def snapshot(self):
            return {"running": True, "halted_reason": None}

    monkeypatch.setattr(sniper_routes, "_check_ownership", lambda *_a, **_k: object())
    monkeypatch.setattr(sniper_routes.sniper_registry, "get", lambda _i: _Bot())
    out = sniper_routes.status_bot(1, current_user=object(), db=_FakeDb(None))
    assert out["snapshot"]["running"] is True
    assert "last_halt" not in out
