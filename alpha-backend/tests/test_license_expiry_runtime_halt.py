"""라이센스 만료로 계정을 잠글 때 **실제로 돌던 매매 엔진**이 끊기는지.

2026-09-06 실측: `license_service.stop_user_trading` 은 `TradingInstance.status`
를 'stopped' 로 바꾸기만 했다. 인스턴스 엔진은 `instance_manager._runtime[id]` 의
asyncio task 로 따로 돌며 그 status 를 **한 번도 읽지 않는다** — 그래서 만료로
잠긴 계정의 화면은 '중지' 인데 실계좌에서는 주문이 계속 나갔다(§178).

여기서 못박는 것:
  ① 루프 밖 스레드에서 살아 있는 task 를 실제로 끊는다.
  ② 끊지 못한 갈래를 성공으로 세지 않는다(가짜 성공 금지).
  ③ `stop_user_trading` 이 그 결과를 세어 돌려준다.
"""
import asyncio
import threading
import time

import pytest

from app.services.instance_manager import InstanceManager


class _FakeEngine:
    def __init__(self):
        self.stopped = False

    def stop(self):
        self.stopped = True


class _FakeRuntime:
    def __init__(self, task=None, engine=None):
        self._task = task
        self.engine = engine


class _Loop:
    """별도 스레드에서 도는 이벤트 루프 — 운영과 같은 구조를 만든다."""

    def __init__(self):
        self.loop = asyncio.new_event_loop()
        self.thread = threading.Thread(target=self._run, daemon=True)
        self.thread.start()
        # 루프가 실제로 돌기 시작할 때까지 기다린다.
        for _ in range(200):
            if self.loop.is_running():
                break
            time.sleep(0.01)

    def _run(self):
        asyncio.set_event_loop(self.loop)
        self.loop.run_forever()

    def submit(self, coro):
        return asyncio.run_coroutine_threadsafe(coro, self.loop)

    def close(self):
        self.loop.call_soon_threadsafe(self.loop.stop)
        self.thread.join(timeout=5)
        self.loop.close()


@pytest.fixture()
def bg_loop():
    lp = _Loop()
    yield lp
    lp.close()


def _fresh_manager():
    mgr = InstanceManager.__new__(InstanceManager)
    mgr._runtime = {}
    mgr._op_locks = {}
    return mgr


# ── ① 살아 있는 엔진을 실제로 끊는다 ──────────────────────────────────────────

def test_halt_runtime_sync_cancels_live_task(bg_loop):
    mgr = _fresh_manager()
    engine = _FakeEngine()

    async def _forever():
        await asyncio.sleep(3600)

    task = bg_loop.submit(_spawn(_forever())).result(timeout=5)
    mgr._runtime[7] = _FakeRuntime(task=task, engine=engine)

    out = mgr.halt_runtime_sync(7)

    assert out["halted"] is True
    assert out["reason"] == "halted"
    assert engine.stopped is True, "엔진을 세우지 않고 task 만 끊으면 안 된다"
    assert task.cancelled() or task.done()
    assert 7 not in mgr._runtime


async def _spawn(coro):
    """루프 안에서 task 를 만든다(밖에서 만들면 다른 루프에 붙는다)."""
    return asyncio.ensure_future(coro)


# ── ② 못 끊은 갈래를 성공이라 하지 않는다 ────────────────────────────────────

def test_no_runtime_is_not_reported_as_halted():
    mgr = _fresh_manager()
    out = mgr.halt_runtime_sync(1)
    assert out == {"halted": False, "reason": "no_runtime"}


def test_finished_task_is_not_reported_as_halted(bg_loop):
    mgr = _fresh_manager()

    async def _done():
        return None

    task = bg_loop.submit(_spawn(_done())).result(timeout=5)
    for _ in range(200):
        if task.done():
            break
        time.sleep(0.01)

    mgr._runtime[3] = _FakeRuntime(task=task, engine=_FakeEngine())
    out = mgr.halt_runtime_sync(3)

    assert out["halted"] is False
    assert out["reason"] == "not_alive"
    assert 3 not in mgr._runtime, "끝난 런타임은 사전에서 걷어낸다"


def test_closed_loop_is_not_reported_as_halted():
    """루프가 죽었으면 task 도 돌지 않는다 — 끊었다고 말하지 않는다."""
    mgr = _fresh_manager()
    dead = asyncio.new_event_loop()

    async def _forever():
        await asyncio.sleep(3600)

    task = dead.create_task(_forever())
    task.cancel()
    dead.run_until_complete(asyncio.gather(task, return_exceptions=True))
    # done 된 task 는 not_alive 로 걸리므로, 살아 있는 척하는 대역을 쓴다.
    class _AliveOnClosedLoop:
        def done(self):
            return False

        def get_loop(self):
            return dead

    dead.close()
    mgr._runtime[9] = _FakeRuntime(task=_AliveOnClosedLoop(), engine=_FakeEngine())
    out = mgr.halt_runtime_sync(9)
    assert out == {"halted": False, "reason": "loop_closed"}


def test_called_on_the_loop_thread_does_not_claim_halted():
    """그 루프 위에서 부르면 기다릴 수 없다 — 예약만 하고 끊었다고 하지 않는다."""
    mgr = _fresh_manager()
    engine = _FakeEngine()
    result = {}

    async def _main():
        task = asyncio.ensure_future(asyncio.sleep(3600))
        mgr._runtime[5] = _FakeRuntime(task=task, engine=engine)
        result["out"] = mgr.halt_runtime_sync(5)
        # 예약된 _drop_runtime 이 실제로 돌 기회를 준다
        await asyncio.sleep(0.05)

    asyncio.run(_main())
    assert result["out"] == {"halted": False, "reason": "scheduled_on_loop"}


# ── ③ stop_user_trading 이 결과를 센다 ───────────────────────────────────────

class _Inst:
    def __init__(self, iid, status="running"):
        self.id = iid
        self.status = status


class _Query:
    def __init__(self, rows):
        self._rows = rows

    def filter(self, *a, **k):
        return self

    def all(self):
        return self._rows


class _DB:
    def __init__(self, strategies, instances):
        self._strategies = strategies
        self._instances = instances

    def query(self, model):
        from app.models.models import TradingInstance
        if model is TradingInstance:
            return _Query(self._instances)
        return _Query(self._strategies)


def _run_stop(monkeypatch, instances, halt_results):
    from app.services import license_service

    monkeypatch.setattr(
        "app.services.instance_sync_engine.forget_instance",
        lambda *_a, **_k: None,
    )

    class _Mgr:
        def halt_runtime_sync(self, iid, **_k):
            return halt_results[iid]

        # 코인 봇 갈래는 여기서 세지 않는다(test_license_expiry_sniper_halt 담당) —
        # 없으면 조용히 예외 갈래로 빠져 이 테스트가 무엇을 재는지 흐려진다.
        def halt_sniper_sync(self, db, iid, **_k):
            return {"checked": True, "was_running": False, "stopped": False,
                    "still_running": False, "open_positions": [],
                    "outcome": "no_bot", "error": "",
                    "halt_requested": False}

    monkeypatch.setattr(
        "app.services.instance_manager.instance_manager", _Mgr(), raising=False,
    )
    db = _DB([], instances)
    return license_service.stop_user_trading(db, user_id=1)


def test_stop_user_trading_counts_actually_halted_engines(monkeypatch):
    instances = [_Inst(11), _Inst(12)]
    out = _run_stop(
        monkeypatch, instances,
        {11: {"halted": True, "reason": "halted"},
         12: {"halted": True, "reason": "halted"}},
    )
    assert out["instances_stopped"] == 2
    assert out["runtimes_halted"] == 2
    assert out["runtimes_failed"] == 0
    assert all(i.status == "stopped" for i in instances)


def test_stop_user_trading_marks_failure_when_engine_survives(monkeypatch):
    """★가짜 성공 금지★ 못 끊었으면 실패로 남긴다 — 만료 계정이 계속 주문한다."""
    instances = [_Inst(21), _Inst(22)]
    out = _run_stop(
        monkeypatch, instances,
        {21: {"halted": False, "reason": "timeout"},
         22: {"halted": True, "reason": "halted"}},
    )
    assert out["instances_stopped"] == 2
    assert out["runtimes_halted"] == 1
    assert out["runtimes_failed"] == 1


def test_stop_user_trading_does_not_count_absent_runtime_as_failure(monkeypatch):
    """한 번도 안 켠 인스턴스는 실패가 아니다 — 없는 경보를 울리지 않는다."""
    instances = [_Inst(31)]
    out = _run_stop(
        monkeypatch, instances, {31: {"halted": False, "reason": "no_runtime"}},
    )
    assert out["runtimes_halted"] == 0
    assert out["runtimes_failed"] == 0


# ── ④ 화면에 사유가 남는가 (2026-09-06 조각 ⓞ-3) ─────────────────────────────
#
# 엔진을 끊는 것까지는 위에서 못박았다. 그런데 고객 화면에는 '중지' 만 남아서
# **왜 멈췄는지 알 길이 없었다** — 자기가 껐다고 믿거나, 갱신하고 돌아와도
# 예약매매가 취소된 줄 모른다. 표시(`system_stop_*`)는 서버 재시작 갈래에만
# 붙고 이 만료·정지 갈래에는 안 붙었다.

class _Strategy:
    def __init__(self, status="entered"):
        self.status = status
        self.exit_reason = None


def test_expiry_lock_leaves_a_reason_on_the_instance(monkeypatch):
    """고객이 누른 정지와 구별되는 표시가 남고, 사유가 '만료' 로 읽혀야 한다."""
    from app.services import instance_manager as m
    from app.services import license_service

    monkeypatch.setattr(
        "app.services.instance_sync_engine.forget_instance", lambda *_a, **_k: None,
    )

    class _Mgr:
        def halt_runtime_sync(self, iid, **_k):
            return {"halted": False, "reason": "no_runtime"}

        def halt_sniper_sync(self, db, iid, **_k):
            return {"checked": True, "was_running": False, "stopped": False,
                    "still_running": False, "open_positions": [],
                    "outcome": "no_bot", "error": "",
                    "halt_requested": False}

    monkeypatch.setattr(
        "app.services.instance_manager.instance_manager", _Mgr(), raising=False,
    )
    inst = _Inst(21)
    db = _DB([_Strategy(), _Strategy()], [inst])
    out = license_service.stop_user_trading(db, user_id=1)

    assert out["instances_stopped"] == 1 and out["strategies_stopped"] == 2
    assert inst.status == "stopped"
    assert inst.config[m.SYSTEM_STOP_REASON_KEY] == m.SYSTEM_STOP_ACCOUNT_LOCKED
    # ★직전 상태는 덮어쓰기 전 값이어야 한다★ 'stopped' 로 적으면 화면이
    #   "'중지' 에서 '중지' 로 바꿨습니다" 라는 헛말을 한다.
    assert inst.config[m.SYSTEM_STOP_FROM_KEY] == "running"
    notice = m.system_stop_notice(inst)
    assert "만료" in notice and "2건" in notice and "재시작" not in notice


def test_uncounted_strategies_are_not_reported_as_zero(monkeypatch):
    """예약매매 조회가 통째로 실패했으면 '없었습니다' 라고 말하면 안 된다(§178)."""
    from app.services import instance_manager as m
    from app.services import license_service

    monkeypatch.setattr(
        "app.services.instance_sync_engine.forget_instance", lambda *_a, **_k: None,
    )

    class _Mgr:
        def halt_runtime_sync(self, iid, **_k):
            return {"halted": False, "reason": "no_runtime"}

        def halt_sniper_sync(self, db, iid, **_k):
            return {"checked": True, "was_running": False, "stopped": False,
                    "still_running": False, "open_positions": [],
                    "outcome": "no_bot", "error": "",
                    "halt_requested": False}

    monkeypatch.setattr(
        "app.services.instance_manager.instance_manager", _Mgr(), raising=False,
    )
    inst = _Inst(22)

    class _BrokenStrategyDB(_DB):
        def query(self, model):
            from app.models.models import TradingInstance
            if model is TradingInstance:
                return _Query([inst])
            raise RuntimeError("예약매매 조회 실패")

    out = license_service.stop_user_trading(_BrokenStrategyDB([], [inst]), user_id=1)
    assert out["instances_stopped"] == 1 and out["strategies_stopped"] == 0
    assert m.SYSTEM_STOP_CANCELLED_KEY not in inst.config
    assert "예약매매" not in m.system_stop_notice(inst)
