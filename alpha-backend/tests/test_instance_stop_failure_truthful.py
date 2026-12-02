"""정지가 실패했는데 '중지' 라고 말하지 않는다 (2026-09-06).

★고친 것★ `stop_instance` 는 `rt._task.cancel()` 뒤 `wait_for(..., timeout=5.0)` 이
TimeoutError 로 빠져도 그냥 `pass` 하고 `_runtime.pop()` 한 뒤 DB 를 'stopped' 로
커밋하고 `{"status":"stopped"}` 를 돌려줬다. timeout 은 **task 가 아직 살아 있다**
는 뜻이고, dict 에서 지워졌으니 다음 [정지] 도 그것을 찾지 못한다 — 시작 쪽에서
닫은 유령(`_drop_runtime`)이 정지 쪽에 그대로 남아 있었다(§178 가짜 성공).
"""
from __future__ import annotations

import asyncio
from unittest.mock import MagicMock, patch

import pytest

from app.services.instance_manager import (
    InstanceManager,
    STOP_FAIL_AT_KEY,
    STOP_FAIL_REASON_KEY,
    STOP_TIMEOUT_REASON,
    _mark_start_failure,
    _mark_stop_failure,
    _mark_system_stop,
    clear_stop_failure,
    instance_stop_notice,
    stop_failure_notice,
)


class _FakeDB:
    def __init__(self) -> None:
        self.commits = 0

    def commit(self) -> None:
        self.commits += 1

    def rollback(self) -> None:
        pass


class _Inst:
    def __init__(self, status="running", config=None):
        self.status = status
        self.config = config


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
    """`_task` 자리에 놓는 가짜 — 취소가 먹었는지/버텼는지를 직접 정한다."""

    def __init__(self, order, *, survives_cancel=False):
        self._order = order
        self._survives = survives_cancel
        self._done = False
        self.cancelled = False

    def done(self) -> bool:
        return self._done

    def cancel(self) -> bool:
        self._order.append("cancel")
        self.cancelled = True
        if not self._survives:
            self._done = True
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


async def _noop_wait_for(*_a, **_kw):
    """`asyncio.wait_for` 대역 — 가짜 task 는 await 할 수 없다."""
    return None


# ── 표시/문구 규칙 ──────────────────────────────────────────────────────────

class TestNoticeRules:
    def test_no_mark_means_silence(self):
        assert stop_failure_notice(_Inst(config={})) == ""
        assert stop_failure_notice(_Inst(config=None)) == ""

    def test_stopped_instance_says_nothing(self):
        """지난 정지 실패는 이미 정리된 뒤라면 말하지 않는다."""
        inst = _Inst(status="stopped")
        _mark_stop_failure(inst, STOP_TIMEOUT_REASON)
        assert stop_failure_notice(inst) == ""

    def test_reason_is_copied_not_invented(self):
        inst = _Inst()
        _mark_stop_failure(inst, STOP_TIMEOUT_REASON)
        text = stop_failure_notice(inst)
        assert STOP_TIMEOUT_REASON in text
        assert "주문이 나갔을 수 있습니다" in text
        assert "다시 눌러" in text

    def test_does_not_claim_it_stopped_or_that_orders_went_out(self):
        """★서버가 모르는 것을 단정하지 않는다(§178)★"""
        inst = _Inst()
        _mark_stop_failure(inst, STOP_TIMEOUT_REASON)
        text = stop_failure_notice(inst)
        assert "중지되었습니다" not in text
        assert "주문이 나갔습니다" not in text

    def test_missing_reason_does_not_fabricate_one(self):
        inst = _Inst()
        _mark_stop_failure(inst, "")
        text = stop_failure_notice(inst)
        assert text
        assert "사유:" not in text

    def test_broken_timestamp_drops_the_time_not_the_notice(self):
        inst = _Inst(config={STOP_FAIL_AT_KEY: "not-a-time",
                             STOP_FAIL_REASON_KEY: "x"})
        assert stop_failure_notice(inst)

    def test_clear_removes_every_key(self):
        inst = _Inst()
        _mark_stop_failure(inst, "x")
        assert clear_stop_failure(inst) is True
        for k in (STOP_FAIL_AT_KEY, STOP_FAIL_REASON_KEY):
            assert k not in inst.config
        assert clear_stop_failure(inst) is False

    def test_mark_reassigns_the_json_column(self):
        """★JSON 컬럼은 통째로 재대입해야 저장된다★"""
        original = {}
        inst = _Inst(config=original)
        _mark_stop_failure(inst, "x")
        assert inst.config is not original

    def test_combined_notice_prefers_the_stop_failure(self):
        """아직 도는 중이라는 뜻이라 가장 급하다."""
        inst = _Inst()
        _mark_system_stop(inst, "running")
        _mark_start_failure(inst, "키 오류")
        _mark_stop_failure(inst, STOP_TIMEOUT_REASON)
        assert instance_stop_notice(inst) == stop_failure_notice(inst) != ""


# ── stop_instance 갈래 ──────────────────────────────────────────────────────

class TestStopDoesNotLie:
    @pytest.mark.asyncio
    async def test_task_that_survives_cancel_is_not_reported_as_stopped(self, mgr):
        """★이 회차의 핵심★ 취소를 버틴 task 를 '중지' 라고 말하지 않는다."""
        order: list[str] = []
        task = _FakeTask(order, survives_cancel=True)
        mgr._runtime[701] = _FakeRuntime(task, _FakeEngine(order))
        inst = _inst_db(701)
        db = _FakeDB()

        with patch.object(mgr, "_get_owned", return_value=inst), \
             patch("app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
                   return_value=[11, 12]), \
             patch("asyncio.wait_for", _noop_wait_for):
            res = await mgr.stop_instance(db, 701, 1)

        assert res["status"] == "stop_failed"
        assert res["reason"] == STOP_TIMEOUT_REASON
        assert res["paused_strategies"] == [11, 12]   # 전략은 그래도 멈췄다
        assert inst.status == "running"               # DB 를 'stopped' 로 거짓 커밋하지 않는다
        assert 701 in mgr._runtime                    # ★유령을 만들지 않는다★ 다시 끊을 수 있다
        assert inst.config[STOP_FAIL_REASON_KEY] == STOP_TIMEOUT_REASON
        assert stop_failure_notice(inst)              # 사유가 고객 화면까지 간다

    @pytest.mark.asyncio
    async def test_engine_is_stopped_before_the_task_is_cancelled(self, mgr):
        """엔진을 먼저 세운다 — 기다리는 동안 매매가 계속되면 안 된다."""
        order: list[str] = []
        mgr._runtime[702] = _FakeRuntime(_FakeTask(order), _FakeEngine(order))

        with patch.object(mgr, "_get_owned", return_value=_inst_db(702)), \
             patch("app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
                   return_value=[]), \
             patch("app.services.instance_sync_engine.forget_instance"), \
             patch("asyncio.wait_for", _noop_wait_for):
            await mgr.stop_instance(_FakeDB(), 702, 1)

        assert order == ["engine", "cancel"]

    @pytest.mark.asyncio
    async def test_successful_stop_still_reports_stopped_and_clears_the_mark(self, mgr):
        """★성공 갈래는 종전 그대로★ 지난 정지 실패 표시는 지운다."""
        order: list[str] = []
        mgr._runtime[703] = _FakeRuntime(_FakeTask(order), _FakeEngine(order))
        inst = _inst_db(703)
        _mark_stop_failure(inst, STOP_TIMEOUT_REASON)

        with patch.object(mgr, "_get_owned", return_value=inst), \
             patch("app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
                   return_value=[9]), \
             patch("app.services.instance_sync_engine.forget_instance") as forget, \
             patch("asyncio.wait_for", _noop_wait_for):
            res = await mgr.stop_instance(_FakeDB(), 703, 1)

        assert res["status"] == "stopped"
        assert res["paused_strategies"] == [9]
        assert inst.status == "stopped"
        assert 703 not in mgr._runtime
        forget.assert_called_once_with(703)
        assert STOP_FAIL_REASON_KEY not in inst.config
        assert stop_failure_notice(inst) == ""

    @pytest.mark.asyncio
    async def test_broken_engine_does_not_block_the_cancel(self, mgr):
        """엔진 stop 이 던져도 task 는 끊는다 — 예전 코드는 여기서 통째로 실패했다."""
        order: list[str] = []
        task = _FakeTask(order)
        mgr._runtime[704] = _FakeRuntime(task, _FakeEngine(order, raises=RuntimeError("boom")))

        with patch.object(mgr, "_get_owned", return_value=_inst_db(704)), \
             patch("app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
                   return_value=[]), \
             patch("app.services.instance_sync_engine.forget_instance"), \
             patch("asyncio.wait_for", _noop_wait_for):
            res = await mgr.stop_instance(_FakeDB(), 704, 1)

        assert res["status"] == "stopped"
        assert task.cancelled is True

    @pytest.mark.asyncio
    async def test_nothing_running_is_still_a_clean_stop(self, mgr):
        """런타임이 없으면(이미 죽었거나 서버 재시작 뒤) 종전대로 '중지' 다."""
        inst = _inst_db(705)
        with patch.object(mgr, "_get_owned", return_value=inst), \
             patch("app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
                   return_value=[]), \
             patch("app.services.instance_sync_engine.forget_instance"):
            res = await mgr.stop_instance(_FakeDB(), 705, 1)
        assert res["status"] == "stopped"
        assert inst.status == "stopped"


# ── 멈춘 것은 전략이지 «이미 나간 주문» 이 아니다 ──────────────────────────
#
# BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ — [중지] 는 [일시정지] 와 **같은**
# `pause_strategies_for_instance` 를 부른다. 전략 상태만 바뀌고 증권사에 낸 지정가
# 미체결 주문은 그대로 살아 있는데, 일시정지만 그 사실을 말하고 더 센 말인 [중지] 가
# 침묵했다 — 계좌를 «껐다» 고 읽는 쪽이라 창을 닫을 확률은 오히려 더 높다.

def _patch_report(report):
    return patch(
        "app.engine.scheduled_strategy_engine.instance_pause_unsettled_report",
        return_value=dict(report),
    )


_LEFT = {"strategies": 2, "uncounted": 0, "acked": 3, "submitting": 0}
_CLEAN = {"strategies": 2, "uncounted": 0, "acked": 0, "submitting": 0}


class TestStopTellsAboutOrdersLeftAtBroker:
    @pytest.mark.asyncio
    async def test_note_rides_along_when_orders_are_left(self, mgr):
        inst = _inst_db(710)
        with patch.object(mgr, "_get_owned", return_value=inst),              patch("app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
                   return_value=[11, 12]),              patch("app.services.instance_sync_engine.forget_instance"),              _patch_report(_LEFT):
            res = await mgr.stop_instance(_FakeDB(), 710, 1)

        assert res["status"] == "stopped"
        assert "3건" in res["open_orders_note"]
        # 중지는 일시정지가 아니다 — 문구가 갈래를 틀리게 말하면 고객이 헷갈린다.
        assert "일시정지" not in res["open_orders_note"]
        assert "취소됐" not in res["open_orders_note"]

    @pytest.mark.asyncio
    async def test_old_clients_see_no_new_key_when_nothing_is_left(self, mgr):
        """할 말이 없으면 칸 자체를 넣지 않는다 — 종전 응답과 같아야 한다."""
        with patch.object(mgr, "_get_owned", return_value=_inst_db(711)),              patch("app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
                   return_value=[11, 12]),              patch("app.services.instance_sync_engine.forget_instance"),              _patch_report(_CLEAN):
            res = await mgr.stop_instance(_FakeDB(), 711, 1)
        assert "open_orders_note" not in res

    @pytest.mark.asyncio
    async def test_timeout_branch_says_it_too(self, mgr):
        """task 를 못 끊은 갈래에서도 전략은 멈췄다 — 남은 주문은 더 중요해진다."""
        order: list[str] = []
        mgr._runtime[712] = _FakeRuntime(
            _FakeTask(order, survives_cancel=True), _FakeEngine(order),
        )
        with patch.object(mgr, "_get_owned", return_value=_inst_db(712)),              patch("app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
                   return_value=[11, 12]),              patch("asyncio.wait_for", _noop_wait_for),              _patch_report(_LEFT):
            res = await mgr.stop_instance(_FakeDB(), 712, 1)

        assert res["status"] == "stop_failed"
        assert res["reason"] == STOP_TIMEOUT_REASON
        assert "3건" in res["open_orders_note"]
