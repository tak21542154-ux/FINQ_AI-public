"""일시정지가 예약매매를 실제로 멈추는지 못박는다 (2026-09-06).

★고친 것★ `pause_instance` 는 인스턴스 런타임의 **엔진만** 세우고 끝났다. 예약매매는
`run_scheduled_strategy_loop` 라는 별개의 루프로 돌고 `ScheduledStrategy.status` 만
보므로(`TradingInstance.status` 를 보는 곳 0곳), 고객이 [일시정지] 를 눌러도
**전략은 계속 실주문을 냈다.** 고객이 누른 [정지](`stop_instance`)와 서버 재시작 정정
(`reconcile_dead_runtimes`)은 둘 다 `pause_strategies_for_instance` 를 부르는데
일시정지만 부르지 않았다 — 같은 '멈춤' 인데 갈래에 따라 전략이 살아남았다(§178).

락도 없었다 — 일시정지가 엔진을 세운 뒤에 시작이 새 task 를 얹으면 화면은
'일시정지' 인데 실계좌에서는 계속 주문이 나간다.
"""
from __future__ import annotations

import asyncio
from unittest.mock import MagicMock, patch

import pytest

from app.services.instance_manager import InstanceManager


class _FakeDB:
    def __init__(self) -> None:
        self.commits = 0

    def commit(self) -> None:
        self.commits += 1

    def rollback(self) -> None:
        pass


class _FakeEngine:
    def __init__(self, order, raises=None):
        self._order = order
        self._raises = raises
        self.stopped = False

    def stop(self):
        self._order.append("engine")
        self.stopped = True
        if self._raises:
            raise self._raises


class _FakeTask:
    """일시정지는 정지가 아니다 — task 를 끊는지 안 끊는지 이 대역이 증언한다."""

    def __init__(self, order):
        self._order = order
        self.cancelled = False

    def done(self) -> bool:
        return False

    def cancel(self) -> bool:
        self._order.append("cancel")
        self.cancelled = True
        return True


class _FakeRuntime:
    def __init__(self, task, engine):
        self._task = task
        self.engine = engine
        self.status = "running"


@pytest.fixture
def mgr():
    m = InstanceManager()
    m._runtime.clear()
    return m


def _inst_db(iid=1, status="running"):
    inst = MagicMock()
    inst.id = iid
    inst.user_id = 1
    inst.status = status
    inst.config = {}
    return inst


def _patch_pause(paused):
    return patch(
        "app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
        return_value=list(paused),
    )


# ── 예약매매가 함께 멈춘다 ──────────────────────────────────────────────────

class TestPauseStopsScheduledStrategies:
    def test_scheduled_strategies_are_paused_too(self, mgr):
        """★이 회차가 고친 것★ 엔진만 세우고 전략을 두면 실주문이 계속 나간다."""
        order: list[str] = []
        inst = _inst_db()
        db = _FakeDB()
        engine = _FakeEngine(order)
        mgr._runtime[1] = _FakeRuntime(_FakeTask(order), engine)

        with patch.object(mgr, "_get_owned", return_value=inst), \
             _patch_pause([11, 12]) as p:
            res = asyncio.run(mgr.pause_instance(db, 1, 1))

        assert p.called
        assert res["status"] == "paused"
        assert res["paused_strategies"] == [11, 12]
        assert inst.status == "paused"
        assert engine.stopped

    def test_reason_says_it_was_a_pause_not_a_stop(self, mgr):
        """전략 note 에 남는 사유가 '정지' 와 뭉뚱그려지면 고객이 구분할 수 없다."""
        inst = _inst_db()
        with patch.object(mgr, "_get_owned", return_value=inst), \
             _patch_pause([]) as p:
            asyncio.run(mgr.pause_instance(_FakeDB(), 1, 1))
        assert "일시정지" in p.call_args[0][2]

    def test_strategies_are_paused_even_without_runtime(self, mgr):
        """런타임이 없어도(서버 재시작 뒤) 예약매매 루프는 살아 있다."""
        inst = _inst_db()
        with patch.object(mgr, "_get_owned", return_value=inst), \
             _patch_pause([7]) as p:
            res = asyncio.run(mgr.pause_instance(_FakeDB(), 1, 1))
        assert p.called
        assert res["paused_strategies"] == [7]
        assert inst.status == "paused"

    def test_zero_is_reported_as_zero(self, mgr):
        """'셌더니 없었다' 와 '센 적 없다' 는 다른 사실이다(§178)."""
        inst = _inst_db()
        with patch.object(mgr, "_get_owned", return_value=inst), _patch_pause([]):
            res = asyncio.run(mgr.pause_instance(_FakeDB(), 1, 1))
        assert res["paused_strategies"] == []


# ── 일시정지는 정지가 아니다 ────────────────────────────────────────────────

class TestPauseIsNotStop:
    def test_task_survives(self, mgr):
        """★종전 성질을 뒤집지 않았다★ (`test_instance_runtime_reconcile` 이 못박는다)"""
        order: list[str] = []
        task = _FakeTask(order)
        mgr._runtime[1] = _FakeRuntime(task, _FakeEngine(order))
        with patch.object(mgr, "_get_owned", return_value=_inst_db()), _patch_pause([]):
            asyncio.run(mgr.pause_instance(_FakeDB(), 1, 1))
        assert not task.cancelled
        assert "cancel" not in order
        assert mgr._runtime.get(1) is not None
        assert mgr._runtime[1].status == "paused"


# ── 엔진을 못 세웠으면 '일시정지' 라고 말하지 않는다 ────────────────────────

class TestPauseFailureIsTruthful:
    def test_engine_stop_failure_does_not_claim_paused(self, mgr):
        order: list[str] = []
        inst = _inst_db()
        db = _FakeDB()
        mgr._runtime[1] = _FakeRuntime(
            _FakeTask(order), _FakeEngine(order, raises=RuntimeError("boom")),
        )
        with patch.object(mgr, "_get_owned", return_value=inst), _patch_pause([3]):
            res = asyncio.run(mgr.pause_instance(db, 1, 1))

        assert res["status"] == "pause_failed"
        assert res["reason"] == "boom"
        # ★DB 를 'paused' 로 커밋하지 않는다★ 엔진이 아직 돌 수 있다.
        assert inst.status == "running"
        assert db.commits == 0

    def test_strategies_still_get_paused_when_engine_fails(self, mgr):
        """엔진을 못 세운 갈래에서는 전략을 멈추는 것이 더 중요하다."""
        order: list[str] = []
        mgr._runtime[1] = _FakeRuntime(
            _FakeTask(order), _FakeEngine(order, raises=RuntimeError("boom")),
        )
        with patch.object(mgr, "_get_owned", return_value=_inst_db()), \
             _patch_pause([5, 6]) as p:
            res = asyncio.run(mgr.pause_instance(_FakeDB(), 1, 1))
        assert p.called
        assert res["paused_strategies"] == [5, 6]

    def test_engine_failure_does_not_raise_500(self, mgr):
        """예전에는 예외가 그대로 올라가 500 이 됐고 전략도 못 멈췄다."""
        order: list[str] = []
        mgr._runtime[1] = _FakeRuntime(
            _FakeTask(order), _FakeEngine(order, raises=RuntimeError("boom")),
        )
        with patch.object(mgr, "_get_owned", return_value=_inst_db()), _patch_pause([]):
            res = asyncio.run(mgr.pause_instance(_FakeDB(), 1, 1))
        assert isinstance(res, dict)


# ── 시작/정지와 엇갈리지 않는다 ────────────────────────────────────────────

class TestPauseTakesTheSameLock:
    def test_uses_the_start_stop_lock(self, mgr):
        """락이 없으면 일시정지 뒤에 시작이 새 task 를 얹는다."""
        lock = mgr._lock_for(1)
        assert not lock.locked()

        seen: dict[str, bool] = {}

        def _owned(db, iid, uid):
            seen["locked"] = mgr._lock_for(1).locked()
            return _inst_db()

        with patch.object(mgr, "_get_owned", side_effect=_owned), _patch_pause([]):
            asyncio.run(mgr.pause_instance(_FakeDB(), 1, 1))

        assert seen["locked"] is True

    def test_lock_is_per_instance(self, mgr):
        """인스턴스마다 락이 따로다 — 여러 개를 동시에 굴리는 성질을 막지 않는다."""
        assert mgr._lock_for(1) is not mgr._lock_for(2)


# ── 멈춘 것은 전략이지 «이미 나간 주문» 이 아니다 ──────────────────────────
#
# BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ² — `pause_strategies_for_instance` 는 `status` 만 바꾼다.
# 그 전략들이 증권사에 낸 지정가 미체결 주문은 그대로 살아 있는데, 종전 응답은
# 「전략 N건도 함께 멈췄습니다」까지라 고객은 계좌를 다 멈춘 줄 알고 창을 닫았다.

def _patch_report(report):
    return patch(
        "app.engine.scheduled_strategy_engine.instance_pause_unsettled_report",
        return_value=dict(report),
    )


_LEFT = {"strategies": 2, "uncounted": 0, "acked": 3, "submitting": 0}
_CLEAN = {"strategies": 2, "uncounted": 0, "acked": 0, "submitting": 0}


class TestPauseTellsAboutOrdersLeftAtBroker:
    def test_note_rides_along_when_orders_are_left(self, mgr):
        inst = _inst_db()
        with patch.object(mgr, "_get_owned", return_value=inst), \
             _patch_pause([11, 12]), _patch_report(_LEFT):
            res = asyncio.run(mgr.pause_instance(_FakeDB(), 1, 1))
        assert res["status"] == "paused"
        assert "3건" in res["open_orders_note"]
        # 일시정지는 되돌릴 수 있다 — 「취소됐」로 시작하면 전략이 끝난 것으로 읽힌다.
        assert "취소됐" not in res["open_orders_note"]

    def test_old_clients_see_no_new_key_when_nothing_is_left(self, mgr):
        """할 말이 없으면 칸 자체를 넣지 않는다 — 종전 응답과 같아야 한다."""
        inst = _inst_db()
        with patch.object(mgr, "_get_owned", return_value=inst), \
             _patch_pause([11, 12]), _patch_report(_CLEAN):
            res = asyncio.run(mgr.pause_instance(_FakeDB(), 1, 1))
        assert "open_orders_note" not in res

    def test_failure_branch_says_it_too(self, mgr):
        """엔진을 못 세운 갈래에서도 전략은 멈췄다 — 남은 주문은 더 중요해진다."""
        order: list[str] = []
        inst = _inst_db()
        mgr._runtime[1] = _FakeRuntime(
            _FakeTask(order), _FakeEngine(order, raises=RuntimeError("engine stuck")),
        )
        with patch.object(mgr, "_get_owned", return_value=inst), \
             _patch_pause([11, 12]), _patch_report(_LEFT):
            res = asyncio.run(mgr.pause_instance(_FakeDB(), 1, 1))
        assert res["status"] == "pause_failed"
        assert "3건" in res["open_orders_note"]

    def test_counting_uses_the_strategies_that_were_just_paused(self, mgr):
        """방금 멈춘 전략만 센다 — 계좌의 다른 전략을 끌어다 세면 거짓이다."""
        inst = _inst_db()
        with patch.object(mgr, "_get_owned", return_value=inst), \
             _patch_pause([11, 12]), _patch_report(_LEFT) as rep:
            asyncio.run(mgr.pause_instance(_FakeDB(), 1, 1))
        assert rep.call_args[0][1] == [11, 12]
