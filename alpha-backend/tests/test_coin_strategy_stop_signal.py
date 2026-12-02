# -*- coding: utf-8 -*-
"""워커가 둘일 때 [중지] 가 «다른 워커» 로 가도 주문 루프가 멈추는가.

★2026-09-10 실측(BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ¹²ᵃ⁴)★ 러너는 프로세스별 메모리
(`CoinStrategyManager._runners`)에만 살고 운영은 `--workers 2` 다. [중지] 가
러너 없는 워커로 가면 라우트는 `is_active=False` 만 적고 **200 「중지 완료」**를
주는데, [시작] 을 받은 워커의 `_tick_loop` 는 제 프로세스의
`runner.state.status` 만 보고 계속 돌며 `run_cycle()` 로 실주문을 냈다.

여기서 못박는 것 — 「고객이 껐다」가 **증명될 때만** 멈춘다. 모르면 안 멈춘다.
"""

from datetime import datetime, timedelta, timezone

import pytest

from app.services.coin_strategy_engine import (
    COIN_STOP_SIGNAL_GRACE_SEC,
    CoinStrategyManager,
    coin_should_stop_from_db,
)

NOW = datetime(2026, 9, 10, 12, 0, 0, tzinfo=timezone.utc)
LONG_AGO = NOW - timedelta(seconds=COIN_STOP_SIGNAL_GRACE_SEC + 60)


def test_고객이_껐다고_DB가_답하면_멈춘다():
    assert coin_should_stop_from_db(False, LONG_AGO, NOW) is True


def test_켜져_있으면_계속_돈다():
    assert coin_should_stop_from_db(True, LONG_AGO, NOW) is False


def test_DB를_못_읽었으면_멈추지_않는다():
    """`None` 은 «모른다» 이지 «꺼졌다» 가 아니다 — 반대쪽 거짓말 금지(§178)."""
    assert coin_should_stop_from_db(None, LONG_AGO, NOW) is False


def test_방금_시작한_전략은_유예_안에서_안_멈춘다():
    """시작 라우트가 `is_active=True` 를 커밋하기 전 첫 틱이 도는 구간."""
    just_started = NOW - timedelta(seconds=COIN_STOP_SIGNAL_GRACE_SEC - 1)
    assert coin_should_stop_from_db(False, just_started, NOW) is False


def test_시작시각을_모르면_유예를_못_재므로_안_멈춘다():
    assert coin_should_stop_from_db(False, None, NOW) is False


def test_시작시각에_시간대가_없어도_UTC로_재고_멈춘다():
    naive = LONG_AGO.replace(tzinfo=None)
    assert coin_should_stop_from_db(False, naive, NOW) is True


def test_DB가_터져도_None을_돌려줄_뿐_예외가_새지_않는다(monkeypatch):
    """틱 루프 안에서 도는 자리라 예외가 새면 루프가 죽는다."""
    import app.db.database as dbmod

    def boom():
        raise RuntimeError("DB down")

    monkeypatch.setattr(dbmod, "SessionLocal", boom)
    assert CoinStrategyManager._read_is_active(1) == (None, False)


# ── 고객이 [삭제] 를 눌러 행이 사라진 경우 (BACKLOG ᵃ⁴-①) ─────────────


def test_행이_지워졌으면_멈춘다():
    """[삭제] 는 `is_active` 를 남기지 않는다 — 행 자체가 사라진다.

    `DELETE /api/crypto/strategy/{id}` 는 제 워커의 러너만 끄고 행을 지운다.
    다른 워커의 러너는 그때부터 «없는 전략» 으로 실주문을 계속 냈다.
    """
    assert coin_should_stop_from_db(None, LONG_AGO, NOW, row_missing=True) is True


def test_행이_지워져도_유예_안이면_안_멈춘다():
    just_started = NOW - timedelta(seconds=1)
    assert (
        coin_should_stop_from_db(None, just_started, NOW, row_missing=True) is False
    )


def test_DB를_못_읽은_것은_지워진_것과_다르다():
    """예외로 못 읽은 회차는 `row_missing=False` 다 — 돌던 전략을 죽이지 않는다."""
    assert coin_should_stop_from_db(None, LONG_AGO, NOW, row_missing=False) is False


def test_행이_있으면_지워진_것으로_보지_않는다(monkeypatch):
    """`_read_is_active` 가 «켜짐/꺼짐/없음/못읽음» 을 갈라 돌려주는가."""
    import app.db.database as dbmod

    class FakeQuery:
        def __init__(self, row):
            self._row = row

        def filter(self, *a, **kw):
            return self

        def first(self):
            return self._row

    class FakeDB:
        def __init__(self, row):
            self._row = row

        def query(self, *a, **kw):
            return FakeQuery(self._row)

        def close(self):
            pass

    for row, expected in [((True,), (True, False)),
                          ((False,), (False, False)),
                          (None, (None, True))]:
        monkeypatch.setattr(dbmod, "SessionLocal", lambda row=row: FakeDB(row))
        assert CoinStrategyManager._read_is_active(1) == expected


@pytest.mark.asyncio
async def test_다른_워커가_받은_중지가_이_프로세스에도_반영된다():
    """`_stop_from_stop_signal` — 자기 자신인 태스크를 cancel 하지 않고 정리한다."""

    class FakeRunner:
        def __init__(self):
            self.state = type("S", (), {"status": "running"})()
            self.stopped = False

        async def on_stop(self):
            self.stopped = True

    mgr = CoinStrategyManager()
    runner = FakeRunner()
    mgr._runners[7] = runner
    mgr._tasks[7] = object()  # 실제로는 자기 자신인 태스크

    await mgr._stop_from_stop_signal(7)

    assert runner.state.status == "stopped"
    assert runner.stopped is True
    assert 7 not in mgr._runners
    assert 7 not in mgr._tasks


@pytest.mark.asyncio
async def test_on_stop_이_터져도_러너는_치운다():
    class BadRunner:
        def __init__(self):
            self.state = type("S", (), {"status": "running"})()

        async def on_stop(self):
            raise RuntimeError("거래소 응답 없음")

    mgr = CoinStrategyManager()
    mgr._runners[9] = BadRunner()
    await mgr._stop_from_stop_signal(9)
    assert 9 not in mgr._runners
