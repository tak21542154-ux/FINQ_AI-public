# -*- coding: utf-8 -*-
"""도는 동안의 코인 전략 성과가 DB 에 남는가 — 고객이 「모름」만 보던 자리.

★2026-09-15 실측(BACKLOG ᵃ⁴-②′)★ `state.pnl`·`trade_count` 는 틱마다 러너
메모리에서만 올랐고 DB 에 적히는 자리는 [중지] 라우트 한 곳뿐이었다. 목록 라우트는
`runtime.pnl if runtime else settings["pnl"]` 인데(`crypto.py:909`) 운영은 워커
둘이라(`Dockerfile:35`) 요청이 러너 없는 워커로 가면 **적힌 적 없는 칸**을 읽어
`coin_pnl_measured()` 가 False 를 냈다 — 화면은 「모름」. 서버가 재시작되면 그동안의
손익은 아무 데도 안 남았다.

여기서 못박는 것 — 틱 루프가 **값이 바뀐 회차에만** 같은 두 칸에 적고,
잴 수 없는 값은 지어내지 않으며, 상태 칸(`is_active`)은 건드리지 않는다.
"""

import pytest

from app.services.coin_strategy_engine import (
    CoinStrategyManager,
    coin_performance_to_persist,
)


# ── 무엇을 적을지 고르는 규칙 ────────────────────────────────

def test_처음이면_잰_값을_적는다():
    assert coin_performance_to_persist(12345.0, 7, None) == (12345.0, 7)


def test_잰_값이_0_이어도_적는다():
    """★한 건도 거래 안 한 가동을 「모름」으로 밀면 그것도 거짓말이다(§178)★

    이 한 번의 기록 덕분에 러너 없는 워커도 「쟀는데 0」과 「잰 적 없음」을 가른다.
    """
    assert coin_performance_to_persist(0, 0, None) == (0.0, 0)


def test_직전과_같은_값이면_안_적는다():
    """거래가 없는 전략이 5초마다 DB 를 두드리지 않는다."""
    assert coin_performance_to_persist(12345.0, 7, (12345.0, 7)) is None


def test_손익만_움직여도_적는다():
    assert coin_performance_to_persist(12400.0, 7, (12345.0, 7)) == (12400.0, 7)


def test_거래횟수만_움직여도_적는다():
    assert coin_performance_to_persist(12345.0, 8, (12345.0, 7)) == (12345.0, 8)


def test_숫자가_아닌_것은_지어내지_않고_건너뛴다():
    assert coin_performance_to_persist(None, 7, None) is None
    assert coin_performance_to_persist(12345.0, None, None) is None
    assert coin_performance_to_persist("12345", 7, None) is None
    assert coin_performance_to_persist(12345.0, "7", None) is None


def test_bool_은_숫자로_받지_않는다():
    """파이썬에서 `True` 는 1 이다 — 손익 1원·거래 1건으로 적히면 거짓이 된다."""
    assert coin_performance_to_persist(True, 7, None) is None
    assert coin_performance_to_persist(12345.0, True, None) is None


def test_음수_거래횟수는_적지_않는다():
    assert coin_performance_to_persist(12345.0, -1, None) is None


# ── 실제로 적는 자리 ────────────────────────────────────────

class _FakeQuery:
    def __init__(self, row):
        self._row = row

    def filter(self, *a, **kw):
        return self

    def first(self):
        return self._row


class _FakeRow:
    def __init__(self):
        self.settings = {"market": "KRW-BTC", "pnl": 111.0}
        self.performance = {"win_rate": 0.5}
        self.is_active = True


class _FakeDB:
    def __init__(self, row):
        self._row = row
        self.committed = False
        self.closed = False

    def query(self, *a, **kw):
        return _FakeQuery(self._row)

    def commit(self):
        self.committed = True

    def close(self):
        self.closed = True


def test_같은_두_칸에_적고_다른_칸은_그대로_둔다(monkeypatch):
    import app.db.database as dbmod

    row = _FakeRow()
    db = _FakeDB(row)
    monkeypatch.setattr(dbmod, "SessionLocal", lambda: db)

    assert CoinStrategyManager._write_performance(1, 9900.0, 3) is True
    assert row.settings["pnl"] == 9900.0
    assert row.settings["trade_count"] == 3
    assert row.performance["pnl"] == 9900.0
    assert row.performance["trade_count"] == 3
    # 원래 있던 칸은 살아 있다
    assert row.settings["market"] == "KRW-BTC"
    assert row.performance["win_rate"] == 0.5
    assert db.committed is True
    assert db.closed is True


def test_상태_칸은_건드리지_않는다(monkeypatch):
    """★여기서 `is_active` 를 적으면 중지 브레이크(ᵃ⁴)를 스스로 지운다★"""
    import app.db.database as dbmod

    row = _FakeRow()
    monkeypatch.setattr(dbmod, "SessionLocal", lambda: _FakeDB(row))

    CoinStrategyManager._write_performance(1, 1.0, 1)
    assert row.is_active is True
    assert "status" not in row.settings
    assert "stopped_at" not in row.settings


def test_행이_지워졌으면_되살리지_않는다(monkeypatch):
    import app.db.database as dbmod

    db = _FakeDB(None)
    monkeypatch.setattr(dbmod, "SessionLocal", lambda: db)

    assert CoinStrategyManager._write_performance(1, 1.0, 1) is False
    assert db.committed is False
    assert db.closed is True


def test_DB가_터져도_예외가_새지_않는다(monkeypatch):
    """못 적은 것이 매매를 멈출 이유는 아니다 — False 만 돌려준다."""
    import app.db.database as dbmod

    def boom():
        raise RuntimeError("DB down")

    monkeypatch.setattr(dbmod, "SessionLocal", boom)
    assert CoinStrategyManager._write_performance(1, 1.0, 1) is False


# ── 틱 루프가 실제로 그것을 부르는가 ─────────────────────────

@pytest.mark.asyncio
async def test_틱_루프가_성과를_적고_실패한_회차는_다시_적어_본다(monkeypatch):
    """★적혔다고 믿지 않는다★ 쓰기가 실패하면 `last_written` 을 올리지 않으므로
    같은 값이라도 다음 틱이 한 번 더 적어 본다.
    """
    import app.services.coin_strategy_engine as mod

    calls = []

    def fake_write(strategy_id, pnl, trade_count):
        calls.append((strategy_id, pnl, trade_count))
        return len(calls) != 1  # 첫 회차만 실패시킨다

    monkeypatch.setattr(mod.CoinStrategyManager, "_write_performance",
                        staticmethod(fake_write))
    monkeypatch.setattr(mod.asyncio, "sleep", _noop_sleep)

    class FakeAdapter:
        async def get_ticker(self, market):
            return None

    class FakeRunner:
        def __init__(self):
            self.adapter = FakeAdapter()
            self.state = mod.StrategyState(strategy_id=7, status="running")
            self._ticks = 0

        async def run_cycle(self, ticker):
            self._ticks += 1
            self.state.pnl = 100.0
            self.state.trade_count = 1
            if self._ticks >= 3:
                self.state.status = "stopped"

    mgr = mod.CoinStrategyManager()
    runner = FakeRunner()
    mgr._runners[7] = runner
    # DB 조회는 「켜져 있다」로 고정 — 이 테스트는 성과 기록만 본다.
    monkeypatch.setattr(mod.CoinStrategyManager, "_read_is_active",
                        staticmethod(lambda sid: (True, False)))

    await mgr._tick_loop(7)

    # 1회차 실패 → 2회차가 같은 값을 다시 적는다 → 3회차는 값이 그대로라 안 적는다
    assert calls == [(7, 100.0, 1), (7, 100.0, 1)]


async def _noop_sleep(_seconds):
    return None
