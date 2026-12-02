"""같은 인스턴스에 엔진이 두 벌 뜨지 않는지 (2026-09-06).

근거(실측, 소스로 셌다 — 추측 0건):
  `InstanceManager.start_instance` 는 중간에 `await rt._init_broker()` 로 이벤트
  루프를 놓는다. 그런데 시작 요청을 직렬화하는 락이 **어디에도 없었다**
  (`instance_manager.py` 안에 Lock 0건). 그래서 같은 인스턴스에 시작 요청이
  겹치면 — 고객이 [시작] 을 두 번 누르거나, PC 와 폰에서 동시에 누르거나,
  네트워크 재시도가 겹치면 —

    · 두 요청이 모두 `already_running` 가드를 통과한다
      (그 시점엔 DB 가 아직 'running' 으로 커밋되기 전이다)
    · `_runtime[id]` 에는 **나중 것만** 남는다
    · 먼저 뜬 task 는 dict 에서 사라졌을 뿐 계속 돈다 → `stop_instance` 가
      찾지 못해 **고객이 [정지] 를 눌러도 끊을 수 없는 유령**이 된다

  즉 같은 신호에 주문이 두 번 나가고, 그중 한 벌은 프로세스가 죽을 때까지
  멈출 수 없다. 실계좌 인스턴스라면 실제 돈이 두 번 나간다.

여기서 고정하는 것은 **엔진이 언제나 한 벌인가 · 고객이 누른 정지가 실제로
끊는가** 다.
"""

import asyncio
import pytest
from unittest.mock import MagicMock, AsyncMock, patch


class _FakeDB:
    def __init__(self):
        self.commits = 0

    def commit(self):
        self.commits += 1


def _inst_db(iid, status="stopped"):
    inst = MagicMock()
    inst.id = iid
    inst.user_id = 1
    inst.status = status
    inst.api_key_enc = None
    inst.api_secret_enc = None
    inst.config = {}
    return inst


@pytest.fixture
def mgr():
    from app.services.instance_manager import instance_manager
    saved_rt = dict(instance_manager._runtime)
    instance_manager._runtime.clear()
    getattr(instance_manager, "_op_locks", {}).clear()
    yield instance_manager
    instance_manager._runtime.clear()
    instance_manager._runtime.update(saved_rt)
    getattr(instance_manager, "_op_locks", {}).clear()


class _SpyTask:
    """`asyncio.Task` 흉내 — 취소되었는지만 센다."""

    def __init__(self):
        self.cancelled = False
        self._done = False

    def done(self):
        return self._done

    def cancel(self):
        self.cancelled = True
        self._done = True


# ── 락 자체 ─────────────────────────────────────────────────────────────────

class TestLockFor:
    def test_same_instance_gets_the_same_lock(self, mgr):
        assert mgr._lock_for(7) is mgr._lock_for(7)

    def test_different_instances_do_not_block_each_other(self, mgr):
        """인스턴스 여러 개를 동시에 굴리는 것이 목적이다 — 서로 막으면 안 된다."""
        assert mgr._lock_for(7) is not mgr._lock_for(8)

    def test_lock_survives_missing_dict(self, mgr):
        """싱글톤이 예전 프로세스에서 만들어졌어도 죽지 않는다."""
        saved = mgr._op_locks
        del mgr._op_locks
        try:
            assert isinstance(mgr._lock_for(9), asyncio.Lock)
        finally:
            mgr._op_locks = saved


# ── 유령 task 를 남기지 않는가 ───────────────────────────────────────────────

class TestDropRuntime:
    @pytest.mark.asyncio
    async def test_nothing_to_drop(self, mgr):
        assert await mgr._drop_runtime(101) is False

    @pytest.mark.asyncio
    async def test_dead_task_is_just_removed(self, mgr):
        rt = MagicMock()
        rt._task = MagicMock()
        rt._task.done.return_value = True
        mgr._runtime[102] = rt
        assert await mgr._drop_runtime(102) is False
        assert 102 not in mgr._runtime
        rt._task.cancel.assert_not_called()

    @pytest.mark.asyncio
    async def test_live_task_is_cancelled_not_orphaned(self, mgr):
        """★핵심★ pop 만 하면 엔진은 계속 주문을 낸다 — 반드시 끊어야 한다."""
        rt = MagicMock()
        rt._task = _SpyTask()
        mgr._runtime[103] = rt
        with patch("asyncio.wait_for", new=AsyncMock()):
            assert await mgr._drop_runtime(103) is True
        assert rt._task.cancelled is True
        rt.engine.stop.assert_called_once()
        assert 103 not in mgr._runtime

    @pytest.mark.asyncio
    async def test_broken_engine_does_not_block_cancel(self, mgr):
        """엔진이 망가져 있어도 task 는 끊는다 — 안 끊으면 실주문이 남는다."""
        rt = MagicMock()
        rt._task = _SpyTask()
        rt.engine.stop.side_effect = RuntimeError("engine broken")
        mgr._runtime[104] = rt
        with patch("asyncio.wait_for", new=AsyncMock()):
            assert await mgr._drop_runtime(104) is True
        assert rt._task.cancelled is True

    @pytest.mark.asyncio
    async def test_engineless_runtime_is_cancelled(self, mgr):
        rt = MagicMock()
        rt._task = _SpyTask()
        rt.engine = None
        mgr._runtime[105] = rt
        with patch("asyncio.wait_for", new=AsyncMock()):
            assert await mgr._drop_runtime(105) is True
        assert rt._task.cancelled is True


# ── 시작이 겹칠 때 ──────────────────────────────────────────────────────────

def _rt_factory(**kw):
    rt = MagicMock()
    rt._task = None
    return rt


class TestConcurrentStart:
    @pytest.mark.asyncio
    async def test_two_starts_leave_exactly_one_engine(self, mgr):
        """★이 회차의 핵심★ [시작] 을 두 번 눌러도 엔진은 한 벌이어야 한다."""
        inst = _inst_db(201, "stopped")
        created: list[_SpyTask] = []

        def _make_task(coro, name=None):
            coro.close()
            t = _SpyTask()
            created.append(t)
            return t

        async def _slow_init():
            # 실제 _init_broker 처럼 이벤트 루프를 놓는다 — 여기로 두 번째가 끼어든다.
            await asyncio.sleep(0)
            await asyncio.sleep(0)

        def _factory(**kw):
            rt = _rt_factory(**kw)
            rt._init_broker = _slow_init
            return rt

        with patch.object(mgr, "_get_owned", return_value=inst), \
             patch("app.services.instance_manager.RuntimeInstance", side_effect=_factory), \
             patch("asyncio.create_task", side_effect=_make_task), \
             patch("app.services.instance_manager.clear_system_stop"):
            res = await asyncio.gather(
                mgr.start_instance(_FakeDB(), 201, 1),
                mgr.start_instance(_FakeDB(), 201, 1),
            )

        statuses = sorted(r["status"] for r in res)
        assert statuses == ["already_running", "started"], statuses
        # 두 번째 요청이 새 엔진을 얹지 않았으므로 task 는 하나만 떴다.
        assert len(created) == 1
        assert created[0].cancelled is False

    @pytest.mark.asyncio
    async def test_second_start_never_orphans_the_first(self, mgr):
        """DB 가 끝까지 stopped 로 보이는 최악의 경우에도 유령은 남지 않는다.

        가드를 못 지나가는 갈래에서도 옛 task 는 **끊긴 뒤** 교체돼야 한다 —
        끊기지 않으면 아무도 멈출 수 없는 엔진이 하나 더 도는 것이다.
        """
        inst = _inst_db(202, "stopped")
        created: list[_SpyTask] = []

        def _make_task(coro, name=None):
            coro.close()
            t = _SpyTask()
            created.append(t)
            return t

        def _factory(**kw):
            rt = _rt_factory(**kw)
            rt._init_broker = AsyncMock()
            return rt

        with patch.object(mgr, "_get_owned", return_value=inst), \
             patch("app.services.instance_manager.RuntimeInstance", side_effect=_factory), \
             patch("asyncio.create_task", side_effect=_make_task), \
             patch("app.services.instance_manager.clear_system_stop"), \
             patch("asyncio.wait_for", new=AsyncMock()):
            await mgr.start_instance(_FakeDB(), 202, 1)
            inst.status = "stopped"          # 가드를 무력화한 최악의 상태
            await mgr.start_instance(_FakeDB(), 202, 1)

        assert len(created) == 2
        assert created[0].cancelled is True, "먼저 뜬 task 가 유령으로 남았다"
        assert created[1].cancelled is False
        assert mgr.is_runtime_alive(202) is True


# ── 시작과 정지가 엇갈릴 때 ─────────────────────────────────────────────────

class TestStartStopSerialised:
    @pytest.mark.asyncio
    async def test_stop_after_an_in_flight_start_really_stops(self, mgr):
        """정지가 시작 도중에 들어와도, 끝난 뒤 도는 것이 남아 있으면 안 된다."""
        inst = _inst_db(203, "stopped")

        def _make_task(coro, name=None):
            coro.close()
            return _SpyTask()

        async def _slow_init():
            await asyncio.sleep(0)
            await asyncio.sleep(0)

        def _factory(**kw):
            rt = _rt_factory(**kw)
            rt._init_broker = _slow_init
            return rt

        async def _stop():
            with patch.object(mgr, "_get_owned", return_value=inst), \
                 patch("app.services.instance_manager.clear_system_stop"), \
                 patch("app.services.instance_sync_engine.forget_instance"), \
                 patch("app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
                       return_value=[]), \
                 patch("asyncio.shield", side_effect=lambda t: t), \
                 patch("asyncio.wait_for", new=AsyncMock()):
                return await mgr.stop_instance(_FakeDB(), 203, 1)

        with patch.object(mgr, "_get_owned", return_value=inst), \
             patch("app.services.instance_manager.RuntimeInstance", side_effect=_factory), \
             patch("asyncio.create_task", side_effect=_make_task), \
             patch("app.services.instance_manager.clear_system_stop"):
            res = await asyncio.gather(
                mgr.start_instance(_FakeDB(), 203, 1),
                _stop(),
            )

        assert res[0]["status"] == "started"
        assert res[1]["status"] == "stopped"
        # 정지가 나중에 락을 잡으므로 도는 것이 남아 있으면 안 된다.
        assert mgr.is_runtime_alive(203) is False
        assert 203 not in mgr._runtime
