"""「마지막으로 살아 있던 시각」을 남기는 자리 (BACKLOG 조각 30 남은 조각 ⓐ-3).

근거(실측 — 추측 0건, 소스로 셌다):
· 조각 29·30 이 남긴 것은 `running_since.at` — **켠 시각** 하나뿐이다.
· 봇이 사흘 전에 켜졌고 어제 서버가 내려갔다면, 화면은 「사흘 전부터 켜져
  있었습니다」라고만 말한다. 고객은 그 포지션이 **언제부터 손절 없이 방치됐는지**
  를 알 길이 없다 — 지금 얼마나 급한지를 정하는 값인데.
· 내려가는 순간 청산은 일어나지 않는다. 그때 열려 있던 포지션은 거래소에
  실자금으로 남는다.

라우트 함수를 직접 부른다 — 검증 대상은 **표식을 덧쓰는 부분과 그 조임**뿐이다.
"""
from __future__ import annotations

from app.api.routes import sniper as sniper_routes
from app.engine import wild_sniper as wild_sniper_engine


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
        self.rollbacks = 0
        self.closed = 0

    def query(self, *_a, **_k):
        return _FakeQuery(self._row)

    def commit(self):
        self.commits += 1

    def rollback(self):
        self.rollbacks += 1

    def close(self):
        self.closed += 1


def _patch_session(monkeypatch, db):
    monkeypatch.setattr(sniper_routes, "SessionLocal", lambda: db)


def _running_mark(process=None, at="2026-09-08T01:00:00+00:00"):
    return {"at": at, "process": process if process is not None else sniper_routes._PROCESS_TOKEN}


def _clear_throttle():
    sniper_routes._alive_last_write.clear()


# ── 남긴다 ────────────────────────────────────────────────────────────────

def test_alive_stamps_seen_at_on_this_process_mark(monkeypatch):
    _clear_throttle()
    row = _Row(extra={"keep_me": 1, "running_since": _running_mark()})
    db = _FakeDb(row)
    _patch_session(monkeypatch, db)

    assert sniper_routes._record_alive_to_db(1) is True
    mark = row.extra_settings["running_since"]
    assert isinstance(mark["seen_at"], str) and mark["seen_at"]
    # 켠 시각은 건드리지 않는다 — 다른 사실이다.
    assert mark["at"] == "2026-09-08T01:00:00+00:00"
    assert row.extra_settings["keep_me"] == 1
    assert db.commits == 1
    assert db.closed == 1


def test_alive_is_throttled_per_instance(monkeypatch):
    """도는 봇 하나당 분당 UPDATE 1건을 넘지 않는다 — 운영 DB 부하 상한이다."""
    _clear_throttle()
    row = _Row(extra={"running_since": _running_mark()})
    db = _FakeDb(row)
    _patch_session(monkeypatch, db)

    assert sniper_routes._record_alive_to_db(1, now=1000.0) is True
    assert sniper_routes._record_alive_to_db(1, now=1000.0 + 5) is False
    assert db.commits == 1
    # 최소 간격을 넘기면 다시 쓴다.
    assert sniper_routes._record_alive_to_db(
        1, now=1000.0 + sniper_routes._ALIVE_MIN_INTERVAL_SEC
    ) is True
    assert db.commits == 2


def test_throttle_is_not_shared_between_instances(monkeypatch):
    _clear_throttle()
    row = _Row(extra={"running_since": _running_mark()})
    db = _FakeDb(row)
    _patch_session(monkeypatch, db)

    assert sniper_routes._record_alive_to_db(1, now=1000.0) is True
    assert sniper_routes._record_alive_to_db(2, now=1000.0) is True


def test_restart_clears_throttle_so_first_heartbeat_is_not_delayed(monkeypatch):
    _clear_throttle()
    row = _Row(extra={"running_since": _running_mark()})
    db = _FakeDb(row)
    _patch_session(monkeypatch, db)

    assert sniper_routes._record_alive_to_db(1, now=1000.0) is True
    sniper_routes._mark_running(db, row)
    assert sniper_routes._record_alive_to_db(1, now=1000.0 + 1) is True


# ── 지어내지 않는다 ────────────────────────────────────────────────────────

def test_alive_does_not_create_a_mark_that_is_not_there(monkeypatch):
    """정지 기록이 이미 표식을 걷어 간 자리다 — 되살리면 사유를 덮는 거짓말이다."""
    _clear_throttle()
    row = _Row(extra={"last_halt": {"halted_reason": "daily_loss_limit"}})
    db = _FakeDb(row)
    _patch_session(monkeypatch, db)

    assert sniper_routes._record_alive_to_db(1) is False
    assert "running_since" not in row.extra_settings
    assert row.extra_settings["last_halt"]["halted_reason"] == "daily_loss_limit"
    assert db.commits == 0


def test_alive_does_not_touch_a_foreign_process_mark(monkeypatch):
    """지난 서버가 남긴 «내려간 흔적» 에 지금 시각을 적으면 통째로 틀린 값이 된다."""
    _clear_throttle()
    row = _Row(extra={"running_since": _running_mark(process="other-process-token")})
    db = _FakeDb(row)
    _patch_session(monkeypatch, db)

    assert sniper_routes._record_alive_to_db(1) is False
    assert "seen_at" not in row.extra_settings["running_since"]
    assert db.commits == 0


def test_alive_on_missing_row_is_silent(monkeypatch):
    _clear_throttle()
    db = _FakeDb(None)
    _patch_session(monkeypatch, db)
    assert sniper_routes._record_alive_to_db(9999) is False
    assert db.commits == 0
    assert db.closed == 1


def test_alive_failure_does_not_raise(monkeypatch):
    """기록 실패로 매매가 멈추면 안 된다."""
    _clear_throttle()
    row = _Row(extra={"running_since": _running_mark()})
    db = _FakeDb(row)

    def _boom():
        raise RuntimeError("db down")

    db.commit = _boom  # type: ignore[method-assign]
    _patch_session(monkeypatch, db)
    assert sniper_routes._record_alive_to_db(1) is False
    assert db.rollbacks == 1
    assert db.closed == 1


# ── 되읽는다 ──────────────────────────────────────────────────────────────

def test_lost_run_reports_last_seen_at():
    rec = sniper_routes._read_lost_run(
        {"running_since": {"at": "2026-09-08T01:00:00+00:00",
                           "process": "old-token",
                           "seen_at": "2026-09-09T22:14:00+00:00"}}
    )
    assert rec is not None
    assert rec["started_at"] == "2026-09-08T01:00:00+00:00"
    assert rec["last_seen_at"] == "2026-09-09T22:14:00+00:00"
    # ★멈춘 시각이라고 말하지 않는다★ 그 뒤 언제 내려갔는지는 여전히 모른다.
    assert rec["at"] is None


def test_lost_run_without_heartbeat_says_nothing():
    """켠 직후 내려가면 하트비트를 한 번도 못 남긴다 — 없는 값을 지어내지 않는다."""
    rec = sniper_routes._read_lost_run(
        {"running_since": {"at": "2026-09-08T01:00:00+00:00", "process": "old-token"}}
    )
    assert rec is not None
    assert rec["last_seen_at"] is None


def test_lost_run_ignores_non_string_seen_at():
    rec = sniper_routes._read_lost_run(
        {"running_since": {"at": "2026-09-08T01:00:00+00:00",
                           "process": "old-token", "seen_at": 12345}}
    )
    assert rec is not None
    assert rec["last_seen_at"] is None


# ── 엔진 쪽 ───────────────────────────────────────────────────────────────

def test_engine_hook_is_wired_to_the_route_recorder():
    assert wild_sniper_engine.alive_recorder is sniper_routes._record_alive_to_db


def test_engine_record_alive_swallows_recorder_failure(monkeypatch):
    """엔진은 기록 실패로 스캐너 루프를 깨뜨리지 않는다."""
    calls = []

    def _boom(_instance_id):
        calls.append(_instance_id)
        raise RuntimeError("db down")

    monkeypatch.setattr(wild_sniper_engine, "alive_recorder", _boom)
    bot = wild_sniper_engine.WildSniperBot.__new__(wild_sniper_engine.WildSniperBot)
    bot.instance_id = 7
    bot._record_alive()  # 예외가 밖으로 나오면 실패
    assert calls == [7]


def test_engine_record_alive_without_hook_is_noop(monkeypatch):
    monkeypatch.setattr(wild_sniper_engine, "alive_recorder", None)
    bot = wild_sniper_engine.WildSniperBot.__new__(wild_sniper_engine.WildSniperBot)
    bot.instance_id = 7
    bot._record_alive()


# ── 어느 루프에서 남기는가 (조각 ⓐ-3′) ────────────────────────────────────
# 화면이 이 값으로 하는 말은 「그 시각까지는 손절·익절이 동작하고 있었다」다.
# 손절·익절을 실제로 보는 것은 스캐너가 아니라 종목별 매매 루프다 —
# 스캐너만 거래소 조회에 붙들려도 표식이 멈추면 화면이 틀린 말을 한다.
import asyncio

import pytest


def _bare_bot(instance_id=7):
    bot = wild_sniper_engine.WildSniperBot.__new__(wild_sniper_engine.WildSniperBot)
    bot.instance_id = instance_id
    bot._alive_last_touch = None
    return bot


def _count_calls(monkeypatch):
    calls = []
    monkeypatch.setattr(wild_sniper_engine, "alive_recorder", lambda iid: calls.append(iid))
    return calls


def test_trade_symbol_loop_marks_alive_even_if_scanner_is_stuck(monkeypatch):
    """종목별 매매 루프 한 바퀴가 「살아 있음」을 남긴다 — 이 루프가 손절·익절이다."""
    calls = _count_calls(monkeypatch)
    bot = _bare_bot()

    asyncio.run(bot._touch_alive())
    assert calls == [7]


def test_touch_alive_is_gated_so_symbol_count_does_not_multiply_writes(monkeypatch):
    """매매 루프는 기본 1초마다 돈다 — 게이트가 없으면 종목 수만큼 초당 스레드다.

    (`time.monotonic` 은 **패치하지 않는다** — asyncio 자신이 그것을 쓴다.
    대신 게이트에 적힌 시각을 직접 옮겨 「얼마나 지났나」를 만든다.)
    """
    calls = _count_calls(monkeypatch)
    bot = _bare_bot()

    async def _run():
        await bot._touch_alive()          # 첫 회차 — 남긴다
        for _ in range(20):               # 1초짜리 회차가 스무 번 지나가도
            await bot._touch_alive()      # 게이트에 막힌다
        assert calls == [7]
        # 최소 간격이 지난 것으로 만든다
        bot._alive_last_touch -= wild_sniper_engine._ALIVE_TOUCH_MIN_INTERVAL_SEC
        await bot._touch_alive()

    asyncio.run(_run())
    assert calls == [7, 7]


def test_touch_alive_does_not_let_concurrent_symbol_tasks_through_together(monkeypatch):
    """같은 회차에 종목 태스크 여럿이 닿아도 넘어가는 것은 하나다.

    게이트를 읽고 쓰는 사이에 `await` 이 없어야 성립한다.
    """
    calls = _count_calls(monkeypatch)
    bot = _bare_bot()

    async def _run():
        await asyncio.gather(*(bot._touch_alive() for _ in range(8)))

    asyncio.run(_run())
    assert calls == [7]


def test_engine_gate_is_smaller_than_the_db_write_interval():
    """조임의 «주인» 은 라우터다 — 엔진 게이트가 더 크면 DB 간격을 엔진이 정하게 된다."""
    assert (
        wild_sniper_engine._ALIVE_TOUCH_MIN_INTERVAL_SEC
        < sniper_routes._ALIVE_MIN_INTERVAL_SEC
    )


def test_touch_alive_swallows_recorder_failure(monkeypatch):
    """기록 실패로 매매 루프가 깨지면 안 된다."""
    def _boom(_iid):
        raise RuntimeError("db down")

    monkeypatch.setattr(wild_sniper_engine, "alive_recorder", _boom)
    bot = _bare_bot()
    asyncio.run(bot._touch_alive())  # 예외가 밖으로 나오면 실패


def test_restarting_the_same_bot_does_not_delay_the_first_mark(monkeypatch):
    """껐다 곧바로 켜면 객체가 재사용된다 — 지난 가동의 게이트를 물려주지 않는다."""
    calls = _count_calls(monkeypatch)
    bot = _bare_bot()

    asyncio.run(bot._touch_alive())
    assert calls == [7]
    # 같은 시각에 다시 닿으면 막힌다.
    asyncio.run(bot._touch_alive())
    assert calls == [7]
    # 재가동이 게이트를 비우면 곧바로 남긴다.
    bot._alive_last_touch = None
    asyncio.run(bot._touch_alive())
    assert calls == [7, 7]


@pytest.mark.parametrize("loop_name", ["_scanner_loop", "_trade_symbol"])
def test_both_loops_go_through_the_gate(loop_name):
    """★두 루프 모두★ 이 자리를 지나야 표식의 뜻이 화면의 말과 맞는다."""
    import inspect

    src = inspect.getsource(getattr(wild_sniper_engine.WildSniperBot, loop_name))
    assert "_touch_alive()" in src


def test_start_clears_the_gate_so_a_restarted_bot_marks_alive_at_once():
    """`stop()` 뒤 같은 객체로 다시 켜는 길이 있다 — `start()` 가 게이트를 비운다."""
    import inspect

    src = inspect.getsource(wild_sniper_engine.WildSniperBot.start)
    assert "self._alive_last_touch = None" in src
