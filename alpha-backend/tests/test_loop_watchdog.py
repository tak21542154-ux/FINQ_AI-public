"""루프 감시견 — 표식이 안 돌아오면 멎음 처리, 돌아오면 조용 (2026-10-28 운영 멎음 사고)."""
import asyncio

from app.core.loop_watchdog import LoopWatchdog


def test_live_loop_is_not_flagged():
    async def run():
        loop = asyncio.get_running_loop()
        hits = []
        wd = LoopWatchdog(loop, stall_sec=1.0, on_stall=lambda age: hits.append(age))
        for _ in range(5):
            assert wd.check_once() is False
            await asyncio.sleep(0.05)   # 루프가 돌아 표식이 돌아온다
        assert hits == []
    asyncio.run(run())


def test_stalled_loop_triggers_on_stall():
    """루프가 돌지 않으면(=표식 콜백이 실행되지 않으면) 가짜 시계가 한도를 넘긴 순간 on_stall 이 불린다."""
    loop = asyncio.new_event_loop()
    try:
        now = [0.0]
        hits = []
        wd = LoopWatchdog(loop, stall_sec=10.0, clock=lambda: now[0], on_stall=lambda age: hits.append(age))
        assert wd.check_once() is False          # 0초
        now[0] = 5.0
        assert wd.check_once() is False          # 아직 한도 안
        now[0] = 11.0
        assert wd.check_once() is True           # 루프가 콜백을 한 번도 못 돌렸다
        assert hits and hits[0] >= 10.0
    finally:
        loop.close()


def test_closed_loop_is_ignored():
    loop = asyncio.new_event_loop(); loop.close()
    wd = LoopWatchdog(loop, stall_sec=0.0, clock=lambda: 999.0, on_stall=lambda a: (_ for _ in ()).throw(AssertionError("called")))
    assert wd.check_once() is False


def test_disabled_by_env(monkeypatch):
    from app.core import loop_watchdog as m
    monkeypatch.setenv("ALPHA_LOOP_WATCHDOG", "0")
    assert m.start_if_enabled(asyncio.new_event_loop()) is None
