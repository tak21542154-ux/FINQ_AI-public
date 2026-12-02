# -*- coding: utf-8 -*-
"""장 마감으로 엔진이 스스로 끝난 것을 「서버가 재시작됐다」고 말하던 문제 (2026-09-16).

★고객이 겪던 일(운영 실측 23:28~23:30 KST)★ 저녁에 앱을 열어 [시작] 을 누르면
200 OK · `{"status":"started"}` 가 온다. 그런데 다음 화면 조회에서 **이미 '중지'**
이고 「고객님이 멈춘 것이 아닙니다 — **서버가 재시작되면서** 실행이 사라진 것을 …
그 전략이 **주문을 냈을 수 있으니 체결 내역을 확인**해 주세요」가 붙는다.
서버는 재시작하지 않았고(프로세스 7시간째 무중단) 주문도 한 건 없었다(틱 0회).

★원인★ `scheduler.run()` 은 AFTER_CLOSE·CLOSED 에서 `break` 한다. task 가 done 이
되니 `is_runtime_alive` 가 죽은 것으로 잡고, `reconcile_dead_runtimes` 가 **서버
재시작 하나만 가정한** 표시를 붙였다.

★가르는 근거는 짐작이 아니다★ `_runtime` 은 프로세스 메모리다.
  · 런타임 객체가 없다        → 재시작(메모리와 함께 사라졌다)
  · 객체가 있고 task 만 done  → 이 프로세스 안에서 루프가 스스로 끝났다
그 사유를 스케줄러가 직접 적는다.
"""

import pytest

from app.engine.scheduler import MarketState, TradingScheduler
from app.services.instance_manager import (
    SYSTEM_STOP_FROM_KEY,
    SYSTEM_STOP_MARKET_CLOSED,
    SYSTEM_STOP_PAUSED_KEY,
    SYSTEM_STOP_REASON_KEY,
    SYSTEM_STOP_RUNTIME_LOST,
    clear_system_stop,
    instance_manager,
    system_stop_notice,
)


class _Inst:
    def __init__(self, iid=1, status="running", config=None):
        self.id = iid
        self.status = status
        self.config = config


class _DB:
    def __init__(self):
        self.commits = 0

    def commit(self):
        self.commits += 1


class _DeadRT:
    """루프가 끝난 런타임 — task 는 done 이지만 객체는 이 프로세스에 남아 있다."""

    class _T:
        @staticmethod
        def done():
            return True

    def __init__(self, exit_reason=None):
        self._task = self._T()
        self.exit_reason = exit_reason


@pytest.fixture
def mgr():
    saved = dict(instance_manager._runtime)
    instance_manager._runtime.clear()
    yield instance_manager
    instance_manager._runtime.clear()
    instance_manager._runtime.update(saved)


# ── 스케줄러가 사유를 남긴다 ────────────────────────────────────────────────

class TestSchedulerRecordsWhyItEnded:
    def test_fresh_scheduler_knows_no_reason(self):
        """아직 끝나지 않았으면 사유가 없다 — 모르는 것을 말하지 않는다(§178)."""
        assert TradingScheduler().exit_reason is None

    @pytest.mark.parametrize("state", [MarketState.AFTER_CLOSE, MarketState.CLOSED])
    @pytest.mark.asyncio
    async def test_market_close_break_is_recorded(self, state):
        """장 마감·휴무일에 루프가 끝나면 그 사유가 밖에서 읽혀야 한다."""
        sch = TradingScheduler(tick_interval=0.01)
        sch.get_market_state = lambda now=None: state
        await sch.run()
        assert sch.exit_reason == TradingScheduler.EXIT_MARKET_CLOSED

    @pytest.mark.asyncio
    async def test_customer_stop_is_not_called_market_closed(self):
        """고객이 [중지] 를 눌러 끝난 것에 장 마감 사유를 붙이면 그것도 거짓이다."""
        sch = TradingScheduler(tick_interval=0.01)
        sch.get_market_state = lambda now=None: MarketState.TRADING

        def _tick(now, count):
            sch.stop()

        sch._on_tick = _tick
        await sch.run()
        assert sch.exit_reason is None

    @pytest.mark.asyncio
    async def test_rerun_does_not_carry_last_reason(self):
        """다시 도는 동안 지난 회의 사유가 남아 있으면 살아 있는 것을 죽었다고 읽는다."""
        sch = TradingScheduler(tick_interval=0.01)
        sch.get_market_state = lambda now=None: MarketState.CLOSED
        await sch.run()
        assert sch.exit_reason == TradingScheduler.EXIT_MARKET_CLOSED

        sch.get_market_state = lambda now=None: MarketState.TRADING
        sch._on_tick = lambda now, count: sch.stop()
        await sch.run()
        assert sch.exit_reason is None


# ── 정정이 두 갈래를 가른다 ─────────────────────────────────────────────────

class TestReconcileTellsThemApart:
    def test_market_closed_runtime_gets_its_own_reason(self, mgr):
        mgr._runtime[1] = _DeadRT(TradingScheduler.EXIT_MARKET_CLOSED)
        inst = _Inst(status="running")
        mgr.reconcile_dead_runtimes(_DB(), [inst])
        assert inst.status == "stopped"
        assert inst.config[SYSTEM_STOP_REASON_KEY] == SYSTEM_STOP_MARKET_CLOSED
        assert inst.config[SYSTEM_STOP_FROM_KEY] == "running"

    def test_missing_runtime_is_still_a_restart(self, mgr):
        """★종전 판정을 흔들지 않는다★ 객체가 통째로 없으면 재시작이 맞다."""
        inst = _Inst(status="running")
        mgr.reconcile_dead_runtimes(_DB(), [inst])
        assert inst.config[SYSTEM_STOP_REASON_KEY] == SYSTEM_STOP_RUNTIME_LOST

    def test_runtime_that_ended_for_unknown_reason_is_not_guessed(self, mgr):
        """엔진 오류로 끝난 것에 '장 마감' 을 붙이면 방향만 바꾼 같은 거짓말이다."""
        mgr._runtime[1] = _DeadRT(None)
        inst = _Inst(status="running")
        mgr.reconcile_dead_runtimes(_DB(), [inst])
        assert inst.config[SYSTEM_STOP_REASON_KEY] == SYSTEM_STOP_RUNTIME_LOST

    def test_customer_settings_survive(self, mgr):
        mgr._runtime[1] = _DeadRT(TradingScheduler.EXIT_MARKET_CLOSED)
        inst = _Inst(status="running", config={"max_position": 3})
        mgr.reconcile_dead_runtimes(_DB(), [inst])
        assert inst.config["max_position"] == 3


# ── 고객이 읽는 한 줄 ───────────────────────────────────────────────────────

class TestNoticeStopsLying:
    def _closed(self, prev="running", paused=None):
        inst = _Inst(status=prev, config={"max_position": 3})
        instance_manager._runtime.pop(inst.id, None)
        from app.services.instance_manager import _mark_system_stop

        _mark_system_stop(inst, prev, paused, reason=SYSTEM_STOP_MARKET_CLOSED)
        inst.status = "stopped"
        return inst

    def test_notice_does_not_claim_a_restart(self):
        """★이 회차가 고치는 거짓말★ 서버는 재시작하지 않았다."""
        notice = system_stop_notice(self._closed())
        assert "재시작" not in notice
        assert "장이 마감" in notice
        assert "멈춘 것이 아닙니다" in notice

    def test_notice_does_not_hedge_a_time_the_server_knows(self):
        """이 프로세스가 살아서 루프의 끝을 본 것이다 — '앞설 수 있습니다' 는 거짓."""
        assert "앞설 수" not in system_stop_notice(self._closed())

    def test_notice_does_not_send_customer_to_check_fills(self):
        """★없는 위험을 만들지 않는다(§178)★ 재시작 갈래의 공백이 여기엔 없다."""
        notice = system_stop_notice(self._closed(paused=1))
        assert "체결 내역" not in notice
        assert "주문을 냈을 수" not in notice

    def test_paused_strategies_are_counted_truthfully(self):
        notice = system_stop_notice(self._closed(paused=2))
        assert "2건" in notice and "일시정지" in notice

    def test_zero_is_said_but_unknown_is_not(self):
        assert "없었습니다" in system_stop_notice(self._closed(paused=0))
        assert "예약매매" not in system_stop_notice(self._closed(paused=None))
        assert SYSTEM_STOP_PAUSED_KEY not in self._closed(paused=None).config

    def test_previous_status_is_told_as_it_was(self):
        assert "일시정지" in system_stop_notice(self._closed(prev="paused"))

    def test_notice_points_at_next_open_not_now(self):
        """지금 다시 눌러도 같은 자리에서 또 꺼진다 — '다음 개장' 이라고 말해야 한다."""
        assert "다음 개장" in system_stop_notice(self._closed())

    def test_clear_removes_the_reason_too(self):
        inst = self._closed(paused=2)
        assert clear_system_stop(inst) is True
        assert SYSTEM_STOP_REASON_KEY not in inst.config
        assert system_stop_notice(inst) == ""
