"""사람이 «직접» 끈 것은 아무 데도 남지 않던 자리 (BACKLOG ⓐ-2‴ᵖᶜ⁷⁹ᵈ).

근거(2026-09-06 회차 실측 — 추측 0건, 소스로 셌다):
· 조각 26·27 이 남긴 것은 봇이 «스스로» 멈춘 사유뿐이다
  (`WildSniperBot._record_halt` → `halt_recorder` → `last_halt`).
· `stop()` 은 `_halted_reason` 을 채우지 않는다. 정지 라우트도 아무것도 남기지
  않았다. 그래서 서버가 재시작되면 화면에서 「내가 껐다」와 「한 번도 안 켰다」가
  똑같이 **아무 말 없음** 이었다.
· 더 나쁜 자리 — 정지하면서 **청산하지 못하고 남은 포지션**은 502 응답 한 번으로만
  알려 주고 그 뒤 사라졌다. 서버가 재시작되면 실자금이 거래소에 열려 있다는 사실이
  화면 어디에도 없었다.

라우트 함수를 직접 부른다 — 검증 대상은 **정지가 기록을 남기는 부분**뿐이다.
청산 로직·실주문 경로는 이 파일이 건드리지 않는다.
"""
from __future__ import annotations

import asyncio

import pytest
from fastapi import HTTPException

from app.api.routes import sniper as sniper_routes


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
    def __init__(self, row, commit_raises=False):
        self._row = row
        self.commits = 0
        self.rollbacks = 0
        self._commit_raises = commit_raises

    def query(self, *_a, **_k):
        return _FakeQuery(self._row)

    def commit(self):
        if self._commit_raises:
            raise RuntimeError("DB 가 끊겼다")
        self.commits += 1

    def rollback(self):
        self.rollbacks += 1


class _Stats:
    pnl_today = -12.5
    trades_total = 4


class _Config:
    quote_currency = "USDT"
    daily_loss_limit_usdt = 100.0
    daily_max_trades = 20
    is_testnet = True


class _Bot:
    halted_reason = None

    def __init__(self, running=True, positions=()):
        self.is_running = running
        self.positions = {s: object() for s in positions}
        self.stats = _Stats()
        self.config = _Config()


def _wire(monkeypatch, bot):
    monkeypatch.setattr(sniper_routes, "_check_ownership", lambda *_a, **_k: object())
    monkeypatch.setattr(sniper_routes.sniper_registry, "get", lambda _i: bot)

    async def _stop(_instance_id, liquidate=True):
        return True

    monkeypatch.setattr(sniper_routes.sniper_registry, "stop", _stop)


def _stop_bot(db, liquidate=True):
    return asyncio.run(
        sniper_routes.stop_bot(1, liquidate=liquidate, current_user=object(), db=db)
    )


# ── 사람이 끈 것도 남는다 ──────────────────────────────────────────────────

def test_user_stop_is_written_into_the_config_row(monkeypatch):
    row = _Row(extra={"keep_me": 1})
    db = _FakeDb(row)
    _wire(monkeypatch, _Bot(running=True))

    out = _stop_bot(db)
    assert out["ok"] is True

    rec = row.extra_settings["last_halt"]
    assert rec["halted_reason"] == "user_stopped"
    assert rec["pnl_today"] == -12.5
    assert rec["trades_total"] == 4
    assert rec["open_positions"] == []
    assert rec["config"]["quote_currency"] == "USDT"
    assert rec["config"]["is_testnet"] is True
    # 다른 설정을 지우지 않는다.
    assert row.extra_settings["keep_me"] == 1
    # 자기정지 기록과 «같은 모양» 이라 되읽기가 그대로 통해야 한다.
    assert sniper_routes._read_last_halt(row)["halted_reason"] == "user_stopped"


def test_record_survives_the_502_about_unliquidated_positions(monkeypatch):
    """★청산 못 한 포지션이야말로 잃으면 안 되는 기록이다★ 502 로 나가기 전에 남긴다."""
    row = _Row(extra={})
    db = _FakeDb(row)
    _wire(monkeypatch, _Bot(running=True, positions=("BTC/USDT", "ETH/USDT")))

    with pytest.raises(HTTPException) as ei:
        _stop_bot(db, liquidate=True)
    assert ei.value.status_code == 502

    rec = row.extra_settings["last_halt"]
    assert rec["halted_reason"] == "user_stopped"
    assert rec["open_positions"] == ["BTC/USDT", "ETH/USDT"]


def test_stopping_an_already_halted_bot_does_not_overwrite_the_real_reason(monkeypatch):
    """★사람이 끈 것으로 덮으면 거짓말이다★ 이미 멈춘 봇에는 진짜 사유가 남아 있다."""
    row = _Row(extra={"last_halt": {"halted_reason": "daily_loss_limit"}})
    db = _FakeDb(row)
    _wire(monkeypatch, _Bot(running=False))

    out = _stop_bot(db, liquidate=False)
    assert out["already_stopped"] is True
    assert row.extra_settings["last_halt"]["halted_reason"] == "daily_loss_limit"
    assert db.commits == 0


def test_recording_failure_does_not_turn_a_real_stop_into_an_error(monkeypatch):
    """★기록은 정지보다 우선하지 않는다★ 봇은 멈췄는데 「정지 실패」라 하면 거짓말이다(§178)."""
    row = _Row(extra={})
    db = _FakeDb(row, commit_raises=True)
    _wire(monkeypatch, _Bot(running=True))

    out = _stop_bot(db, liquidate=True)
    assert out["ok"] is True
    assert db.rollbacks == 1


def test_no_config_row_means_no_write(monkeypatch):
    """★행을 만들어 내지 않는다★ 설정 행은 시작이 반드시 먼저 만든다."""
    db = _FakeDb(None)
    _wire(monkeypatch, _Bot(running=True))
    out = _stop_bot(db)
    assert out["ok"] is True and db.commits == 0


def test_unknown_stats_are_left_empty_not_invented(monkeypatch):
    """★모르는 값은 지어내지 않는다(§178)★ 통계·설정이 없으면 그 칸을 비운 채 남긴다."""
    class _Bare:
        is_running = True
        positions: dict = {}
        halted_reason = None

    row = _Row(extra={})
    db = _FakeDb(row)
    _wire(monkeypatch, _Bare())

    _stop_bot(db, liquidate=False)
    rec = row.extra_settings["last_halt"]
    assert rec["halted_reason"] == "user_stopped"
    assert rec["pnl_today"] is None
    assert rec["trades_total"] is None
    assert rec["config"]["is_testnet"] is None
