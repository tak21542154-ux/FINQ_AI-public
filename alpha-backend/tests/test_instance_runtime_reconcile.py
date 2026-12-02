"""백엔드 재시작 뒤 '가동중' 이라고 거짓말하지 않는지 (2026-08-27).

근거(실측): `instance_manager._runtime` 은 **프로세스 메모리**다. 배포·크래시·
Render 슬립으로 백엔드가 재시작하면 통째로 비는데, `trading_instances.status`
는 DB 라서 'running' 으로 남는다. 그 뒤 고객 화면은

  · 대시보드 — '가동중' 인데 자산 0원 · 수익 0
  · 잔고 / 조건검색 '내 보유종목' — 0종목 (`/api/account/holdings` 가
    running 인스턴스의 broker 를 훑는데 런타임이 없어 통째로 건너뛴다)

를 보여 준다. 유료 고객이 **자기 시스템이 매매 중이라고 믿는** 상태다(§178).
게다가 `start_instance` 가 DB 상태만 보고 `already_running` 으로 거절해
**다시 켤 수도 없었다.**

여기서 고정하는 것은 값이 아니라 **고객이 사실을 보는가 · 다시 켤 수 있는가** 다.
"""

import pytest
from unittest.mock import MagicMock, AsyncMock, patch


class _FakeInst:
    def __init__(self, iid, status="running"):
        self.id = iid
        self.status = status


class _FakeDB:
    def __init__(self):
        self.commits = 0

    def commit(self):
        self.commits += 1


@pytest.fixture
def mgr():
    from app.services.instance_manager import instance_manager
    saved = dict(instance_manager._runtime)
    instance_manager._runtime.clear()
    yield instance_manager
    instance_manager._runtime.clear()
    instance_manager._runtime.update(saved)


# ── is_runtime_alive ────────────────────────────────────────────────────────

class TestIsRuntimeAlive:
    def test_no_runtime_is_not_alive(self, mgr):
        """재시작 직후 — 런타임 자체가 없다."""
        assert mgr.is_runtime_alive(999) is False

    def test_runtime_without_task_is_not_alive(self, mgr):
        rt = MagicMock()
        rt._task = None
        mgr._runtime[1] = rt
        assert mgr.is_runtime_alive(1) is False

    def test_finished_task_is_not_alive(self, mgr):
        """`_run_loop` 이 예외로 끝난 인스턴스도 죽은 것으로 잡혀야 한다."""
        rt = MagicMock()
        rt._task = MagicMock()
        rt._task.done.return_value = True
        mgr._runtime[1] = rt
        assert mgr.is_runtime_alive(1) is False

    def test_live_task_is_alive(self, mgr):
        rt = MagicMock()
        rt._task = MagicMock()
        rt._task.done.return_value = False
        mgr._runtime[1] = rt
        assert mgr.is_runtime_alive(1) is True


# ── reconcile_dead_runtimes ─────────────────────────────────────────────────

class TestReconcile:
    def test_running_without_runtime_becomes_stopped(self, mgr):
        db, inst = _FakeDB(), _FakeInst(7, "running")
        assert mgr.reconcile_dead_runtimes(db, [inst]) == [7]
        assert inst.status == "stopped"
        assert db.commits == 1

    def test_paused_without_runtime_becomes_stopped(self, mgr):
        """재시작하면 '일시정지' 도 남아 있지 않다 — 그냥 죽은 것이다."""
        db, inst = _FakeDB(), _FakeInst(8, "paused")
        assert mgr.reconcile_dead_runtimes(db, [inst]) == [8]
        assert inst.status == "stopped"

    def test_live_instance_is_left_alone(self, mgr):
        """진짜 도는 인스턴스를 멈춰 세우면 안 된다."""
        rt = MagicMock()
        rt._task = MagicMock()
        rt._task.done.return_value = False
        mgr._runtime[9] = rt
        db, inst = _FakeDB(), _FakeInst(9, "running")
        assert mgr.reconcile_dead_runtimes(db, [inst]) == []
        assert inst.status == "running"
        assert db.commits == 0

    def test_paused_with_live_task_stays_paused(self, mgr):
        """`pause_instance` 는 task 를 살려 둔다 — 일시정지를 정지로 바꾸지 않는다."""
        rt = MagicMock()
        rt._task = MagicMock()
        rt._task.done.return_value = False
        mgr._runtime[10] = rt
        db, inst = _FakeDB(), _FakeInst(10, "paused")
        assert mgr.reconcile_dead_runtimes(db, [inst]) == []
        assert inst.status == "paused"

    def test_already_stopped_is_untouched(self, mgr):
        db, inst = _FakeDB(), _FakeInst(11, "stopped")
        assert mgr.reconcile_dead_runtimes(db, [inst]) == []
        assert inst.status == "stopped"
        assert db.commits == 0

    def test_error_status_is_untouched(self, mgr):
        """'error' 는 이미 고객에게 사실을 말하고 있다 — 사유를 지우지 않는다."""
        db, inst = _FakeDB(), _FakeInst(12, "error")
        assert mgr.reconcile_dead_runtimes(db, [inst]) == []
        assert inst.status == "error"

    def test_stale_runtime_entry_is_dropped(self, mgr):
        """죽은 task 찌꺼기를 남겨 두면 다음 판정이 또 헷갈린다."""
        rt = MagicMock()
        rt._task = MagicMock()
        rt._task.done.return_value = True
        mgr._runtime[13] = rt
        db, inst = _FakeDB(), _FakeInst(13, "running")
        assert mgr.reconcile_dead_runtimes(db, [inst]) == [13]
        assert 13 not in mgr._runtime

    def test_commits_once_for_many(self, mgr):
        db = _FakeDB()
        insts = [_FakeInst(i, "running") for i in (21, 22, 23)]
        assert mgr.reconcile_dead_runtimes(db, insts) == [21, 22, 23]
        assert db.commits == 1


# ── start_instance — 다시 켤 수 있는가 ───────────────────────────────────────

class TestStartAfterBackendRestart:
    async def _start(self, mgr, inst_db):
        with patch.object(mgr, "_get_owned", return_value=inst_db),              patch("asyncio.create_task") as ct:
            ct.side_effect = lambda coro, name=None: (coro.close(), MagicMock())[1]
            return await mgr.start_instance(_FakeDB(), inst_db.id, 1)

    @pytest.mark.asyncio
    async def test_running_but_dead_can_be_started(self, mgr):
        """★이 회차의 핵심★ DB 는 running 인데 도는 것이 없다 — 켜져야 한다."""
        inst_db = MagicMock()
        inst_db.id = 31
        inst_db.status = "running"
        inst_db.user_id = 1
        inst_db.api_key_enc = None
        inst_db.api_secret_enc = None
        inst_db.config = {}
        with patch("app.services.instance_manager.RuntimeInstance") as RI:
            rt = MagicMock()
            rt._init_broker = AsyncMock()
            RI.return_value = rt
            res = await self._start(mgr, inst_db)
        assert res["status"] == "started"
        assert inst_db.status == "running"

    @pytest.mark.asyncio
    async def test_live_instance_is_not_started_twice(self, mgr):
        """살아 있으면 여전히 거절한다 — 같은 인스턴스를 두 번 돌리지 않는다."""
        rt = MagicMock()
        rt._task = MagicMock()
        rt._task.done.return_value = False
        mgr._runtime[32] = rt
        inst_db = MagicMock()
        inst_db.id = 32
        inst_db.status = "running"
        with patch.object(mgr, "_get_owned", return_value=inst_db):
            res = await mgr.start_instance(_FakeDB(), 32, 1)
        assert res["status"] == "already_running"


# ── 상태만 되돌리고 전략은 계속 주문하던 자리 (2026-09-06) ──────────────────

class TestReconcilePausesStrategies:
    """★화면이 '중지' 인데 실계좌에서는 주문이 계속 나가던 자리★

    근거(실측): 재시작으로 사라지는 것은 인스턴스 런타임(`_runtime`)뿐이다.
    예약매매 엔진은 `run_scheduled_strategy_loop` 라는 **별개의 루프**로 main.py 가
    재시작마다 다시 띄우고, `ScheduledStrategy.status` 만 보고 돌며
    `TradingInstance.status` 는 **어디서도 보지 않는다**(0곳). 브로커도 인스턴스에
    저장된 키로 `_evaluate_one` 이 직접 만든다 — 런타임이 없어도 실주문이 나간다.
    그래서 여기서 상태만 'stopped' 로 정정하면 고객 화면만 조용해지고 매매는 계속됐다.
    """

    def _patch(self, ret=None, side_effect=None):
        return patch(
            "app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
            side_effect=side_effect,
            **({} if side_effect else {"return_value": ret if ret is not None else []}),
        )

    def test_dead_instance_strategies_are_paused(self, mgr):
        db, inst = _FakeDB(), _FakeInst(41, "running")
        with self._patch([101, 102]) as p:
            assert mgr.reconcile_dead_runtimes(db, [inst]) == [41]
        p.assert_called_once()
        assert p.call_args[0][1] == 41          # 그 인스턴스의 전략만

    def test_live_instance_strategies_are_left_alone(self, mgr):
        """도는 인스턴스의 전략을 멈추면 잘 돌던 고객 매매를 죽인다."""
        rt = MagicMock()
        rt._task = MagicMock()
        rt._task.done.return_value = False
        mgr._runtime[42] = rt
        with self._patch([1]) as p:
            assert mgr.reconcile_dead_runtimes(_FakeDB(), [_FakeInst(42, "running")]) == []
        p.assert_not_called()

    def test_never_started_instance_is_not_touched(self, mgr):
        """한 번도 시작하지 않은 인스턴스('stopped')의 전략은 건드리지 않는다."""
        with self._patch([1]) as p:
            mgr.reconcile_dead_runtimes(_FakeDB(), [_FakeInst(43, "stopped")])
        p.assert_not_called()

    def test_count_is_recorded_for_the_customer(self, mgr):
        from app.services.instance_manager import SYSTEM_STOP_PAUSED_KEY

        inst = _FakeInst(44, "running")
        with self._patch([101, 102]):
            mgr.reconcile_dead_runtimes(_FakeDB(), [inst])
        assert inst.config[SYSTEM_STOP_PAUSED_KEY] == 2

    def test_zero_is_recorded_as_zero_not_missing(self, mgr):
        """'멈출 것이 없었다' 와 '세어 본 적 없다' 는 다른 사실이다(§178)."""
        from app.services.instance_manager import SYSTEM_STOP_PAUSED_KEY

        inst = _FakeInst(45, "running")
        with self._patch([]):
            mgr.reconcile_dead_runtimes(_FakeDB(), [inst])
        assert inst.config[SYSTEM_STOP_PAUSED_KEY] == 0

    def test_status_is_still_corrected_when_pausing_blows_up(self, mgr):
        """전략 정지가 실패해도 상태 정정(이 함수의 본래 일)은 끝나야 한다."""
        from app.services.instance_manager import SYSTEM_STOP_PAUSED_KEY

        inst = _FakeInst(46, "running")
        with self._patch(side_effect=RuntimeError("DB 끊김")):
            assert mgr.reconcile_dead_runtimes(_FakeDB(), [inst]) == [46]
        assert inst.status == "stopped"
        # 못 셌으면 건수를 지어내지 않는다
        assert SYSTEM_STOP_PAUSED_KEY not in inst.config


class TestNoticeTellsTheTruthAboutStrategies:
    def _notice(self, mgr, paused):
        from app.services.instance_manager import system_stop_notice

        inst = _FakeInst(50, "running")
        with patch(
            "app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
            return_value=list(range(paused)),
        ):
            mgr.reconcile_dead_runtimes(_FakeDB(), [inst])
        return system_stop_notice(inst)

    def test_notice_no_longer_claims_no_orders_went_out(self, mgr):
        """★거짓이었다★ 정정 전까지 전략이 주문을 냈을 수 있다."""
        assert "주문은 나가지 않았습니다" not in self._notice(mgr, 2)

    def test_notice_says_how_many_strategies_stopped(self, mgr):
        notice = self._notice(mgr, 2)
        assert "2건" in notice
        assert "체결 내역" in notice          # 고객이 지금 할 수 있는 일

    def test_notice_says_nothing_extra_when_there_were_none(self, mgr):
        notice = self._notice(mgr, 0)
        assert "건도 함께" not in notice
        assert "없었습니다" in notice
        assert "시작" in notice

    def test_old_mark_without_count_says_nothing_about_strategies(self, mgr):
        """세어 본 적 없는 옛 표시에 '0건' 이라고 말하면 지어내는 것이다(§178)."""
        from app.services.instance_manager import (
            SYSTEM_STOP_AT_KEY, SYSTEM_STOP_FROM_KEY, system_stop_notice,
        )

        inst = _FakeInst(51, "stopped")
        inst.config = {SYSTEM_STOP_AT_KEY: "2026-09-06T10:00:00+09:00",
                       SYSTEM_STOP_FROM_KEY: "running"}
        notice = system_stop_notice(inst)
        assert "멈춘 것이 아닙니다" in notice
        assert "전략" not in notice
        assert "없었습니다" not in notice

    def test_garbage_count_is_not_reported(self, mgr):
        """숫자가 아니면 버린다 — 지어낸 건수를 화면에 내지 않는다."""
        from app.services.instance_manager import (
            SYSTEM_STOP_AT_KEY, SYSTEM_STOP_PAUSED_KEY, system_stop_notice,
        )

        inst = _FakeInst(52, "stopped")
        inst.config = {SYSTEM_STOP_AT_KEY: "2026-09-06T10:00:00+09:00",
                       SYSTEM_STOP_PAUSED_KEY: "쓰레기값"}
        assert "전략" not in system_stop_notice(inst)

    def test_clearing_the_mark_also_clears_the_count(self, mgr):
        """고객이 '시작' 을 다시 누르면 지난 안내가 남으면 안 된다."""
        from app.services.instance_manager import (
            SYSTEM_STOP_PAUSED_KEY, clear_system_stop, system_stop_notice,
        )

        inst = _FakeInst(53, "running")
        with patch("app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
                   return_value=[1, 2, 3]):
            mgr.reconcile_dead_runtimes(_FakeDB(), [inst])
        assert clear_system_stop(inst) is True
        assert SYSTEM_STOP_PAUSED_KEY not in inst.config
        assert system_stop_notice(inst) == ""
