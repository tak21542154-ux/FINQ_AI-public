"""계좌를 멈췄는데 코인 봇만 계속 도는 회를, 화면이 «다시 읽어도» 말하는가 (2026-09-09).

★고친 것★ `stop_instance`/`pause_instance` 는 봇을 못 멈추면
`{"status": "stop_failed", "reason": SNIPER_STOP_FAILED_REASON}` 을 냈지만 그 사실은
**응답 본문에만** 있었다. 같은 갈래에서 DB 는 이미 'stopped'/'paused' 로 커밋되고
`clear_stop_failure()` 까지 돌아, 목록을 다시 읽으면(`stop_notice`) 아무 말도 남지
않았다 — 알림을 닫거나 앱을 다시 켠 고객은 봇이 실계좌에서 계속 주문을 내는 것을
알 길이 없다(§178 가짜 성공).

★안 건드린 것★ 봇 정지·청산·실주문 경로는 0줄이다. 이 파일은 «남는 말» 만 본다.
"""
from __future__ import annotations

from unittest.mock import MagicMock, patch

import pytest

from app.services.instance_manager import (
    InstanceManager,
    SNIPER_FAIL_AT_KEY,
    SNIPER_FAIL_REASON_KEY,
    SNIPER_STOP_FAILED_REASON,
    STOP_TIMEOUT_REASON,
    _mark_sniper_stop_failure,
    _mark_stop_failure,
    _sync_sniper_stop_failure,
    clear_sniper_stop_failure,
    instance_stop_notice,
    sniper_stop_failure_notice,
)

from tests.test_instance_sniper_halt import (  # 가짜 봇/레지스트리는 한 벌을 쓴다
    _FakeBot,
    _FakeDB,
    _FakeRegistry,
    _patch_registry,
)


def _inst(status="stopped", config=None):
    inst = MagicMock()
    inst.id = 30
    inst.user_id = 1
    inst.status = status
    inst.config = dict(config or {})
    return inst


# ── 한 줄을 짓는 규칙 ─────────────────────────────────────────────────────────

class TestNoticeText:
    def test_says_nothing_without_a_marker(self):
        assert sniper_stop_failure_notice(_inst()) == ""

    def test_speaks_even_though_the_instance_is_stopped(self):
        """★이 파일의 핵심★ 계좌가 멈춘 바로 그 상태가 본론이다.

        `stop_failure_notice` 는 'stopped' 면 지난 일이라 입을 다문다. 같은 규칙을
        여기 쓰면 정작 말해야 할 회에 아무 말도 하지 않는다.
        """
        inst = _inst(status="stopped")
        _mark_sniper_stop_failure(inst, SNIPER_STOP_FAILED_REASON)
        note = sniper_stop_failure_notice(inst)
        assert SNIPER_STOP_FAILED_REASON in note
        assert "계좌를 멈출 때" in note

    def test_marker_survives_a_reload_shaped_read(self):
        """저장은 `config` 한 자리다 — 라우트가 다시 읽어도 같은 말이 나온다."""
        inst = _inst()
        _mark_sniper_stop_failure(inst, SNIPER_STOP_FAILED_REASON)
        assert SNIPER_FAIL_AT_KEY in inst.config
        assert inst.config[SNIPER_FAIL_REASON_KEY] == SNIPER_STOP_FAILED_REASON
        reread = _inst(config=inst.config)
        assert sniper_stop_failure_notice(reread) == sniper_stop_failure_notice(inst)

    def test_unreadable_time_drops_the_time_not_the_warning(self):
        """시각을 못 읽었다고 «봇이 돈다» 를 통째로 삼키면 안 된다(§178)."""
        inst = _inst(config={SNIPER_FAIL_AT_KEY: "어제쯤",
                             SNIPER_FAIL_REASON_KEY: SNIPER_STOP_FAILED_REASON})
        note = sniper_stop_failure_notice(inst)
        assert SNIPER_STOP_FAILED_REASON in note
        assert note.startswith("계좌를 멈출 때")

    def test_blank_reason_falls_back_to_the_one_literal(self):
        """표시가 있다는 것 자체가 «봇이 안 멈췄다» 다 — 문구를 새로 짓지 않는다."""
        inst = _inst(config={SNIPER_FAIL_AT_KEY: "2026-09-09T20:10:00+09:00",
                             SNIPER_FAIL_REASON_KEY: "  "})
        assert SNIPER_STOP_FAILED_REASON in sniper_stop_failure_notice(inst)

    def test_cleared_marker_says_nothing_again(self):
        inst = _inst()
        _mark_sniper_stop_failure(inst, SNIPER_STOP_FAILED_REASON)
        assert clear_sniper_stop_failure(inst) is True
        assert sniper_stop_failure_notice(inst) == ""
        assert clear_sniper_stop_failure(inst) is False   # 지울 것이 없으면 안 건드린다


class TestNoticeOrder:
    def test_sniper_wins_over_engine_stop_failure(self):
        """[정지] 를 다시 누르라는 말보다 «스나이퍼 화면으로 가라» 가 먼저다.

        봇은 인스턴스 런타임 밖에서 돌아 [정지] 를 다시 눌러도 안 닿을 수 있고,
        그 사이 실계좌에서 주문이 계속 나간다.
        """
        inst = _inst(status="running")
        _mark_stop_failure(inst, STOP_TIMEOUT_REASON)
        _mark_sniper_stop_failure(inst, SNIPER_STOP_FAILED_REASON)
        assert instance_stop_notice(inst) == sniper_stop_failure_notice(inst)

    def test_without_a_sniper_marker_nothing_else_changes(self):
        """다른 셋의 순서는 0줄도 안 바꿨다."""
        inst = _inst(status="running")
        _mark_stop_failure(inst, STOP_TIMEOUT_REASON)
        assert STOP_TIMEOUT_REASON in instance_stop_notice(inst)


class TestSyncRule:
    def test_unchecked_registry_does_not_erase_a_past_warning(self):
        """`checked=False` 는 들여다보지도 못한 회다 — 멈췄다는 증거가 아니다(§178)."""
        inst = _inst()
        _mark_sniper_stop_failure(inst, SNIPER_STOP_FAILED_REASON)
        assert _sync_sniper_stop_failure(inst, {"checked": False}) is False
        assert sniper_stop_failure_notice(inst) != ""

    def test_confirmed_not_running_clears(self):
        inst = _inst()
        _mark_sniper_stop_failure(inst, SNIPER_STOP_FAILED_REASON)
        assert _sync_sniper_stop_failure(inst, {"checked": True, "still_running": False}) is True
        assert sniper_stop_failure_notice(inst) == ""


# ── stop_instance / pause_instance 에 실제로 걸려 있는가 ──────────────────────

@pytest.fixture
def mgr():
    m = InstanceManager()
    m._runtime.clear()
    return m


def _stop_patches(mgr, inst):
    return (
        patch.object(mgr, "_get_owned", return_value=inst),
        patch("app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
              return_value=[]),
        patch("app.services.instance_sync_engine.forget_instance"),
    )


class TestWiredIntoStop:
    @pytest.mark.asyncio
    async def test_surviving_bot_leaves_a_line_on_the_card(self, mgr):
        """★고객이 겪던 일★ 알림을 닫으면 화면은 「중지됨」이라고만 했다."""
        inst = _inst(status="running")
        bot = _FakeBot(survives_stop=True)
        p1, p2, p3 = _stop_patches(mgr, inst)
        with p1, p2, p3, _patch_registry(_FakeRegistry({30: bot})):
            res = await mgr.stop_instance(_FakeDB(), 30, 1)

        assert res["status"] == "stop_failed"
        # 응답에만 있던 사실이 이제 인스턴스에 남는다 — 다시 읽어도 말한다.
        assert SNIPER_STOP_FAILED_REASON in instance_stop_notice(inst)

    @pytest.mark.asyncio
    async def test_stopping_the_bot_next_time_takes_the_line_back(self, mgr):
        inst = _inst(status="running")
        _mark_sniper_stop_failure(inst, SNIPER_STOP_FAILED_REASON)
        bot = _FakeBot()               # 이번에는 멈춘다
        p1, p2, p3 = _stop_patches(mgr, inst)
        with p1, p2, p3, _patch_registry(_FakeRegistry({31: bot})), \
             patch("app.api.routes.sniper._record_user_stop"):
            res = await mgr.stop_instance(_FakeDB(), 31, 1)

        assert res["status"] == "stopped"
        assert instance_stop_notice(inst) == ""

    @pytest.mark.asyncio
    async def test_engine_timeout_branch_also_persists_it(self, mgr):
        """엔진도 봇도 안 멈춘 회 — 커밋되는 갈래가 달라도 말은 남아야 한다."""
        inst = _inst(status="running")
        rt = MagicMock()
        rt._task = MagicMock()
        rt._task.done.return_value = False   # 5초를 기다려도 안 끝난다
        mgr._runtime[32] = rt
        bot = _FakeBot(survives_stop=True)
        p1, p2, p3 = _stop_patches(mgr, inst)
        with p1, p2, p3, _patch_registry(_FakeRegistry({32: bot})):
            res = await mgr.stop_instance(_FakeDB(), 32, 1)

        assert res["status"] == "stop_failed"
        assert SNIPER_STOP_FAILED_REASON in instance_stop_notice(inst)

    @pytest.mark.asyncio
    async def test_pause_persists_it_too(self, mgr):
        """[일시정지] 도 같은 규칙이다 — 갈래에 따라 봇이 살아남으면 안 된다."""
        inst = _inst(status="running")
        bot = _FakeBot(survives_stop=True)
        with patch.object(mgr, "_get_owned", return_value=inst), \
             patch("app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
                   return_value=[]), \
             _patch_registry(_FakeRegistry({33: bot})):
            res = await mgr.pause_instance(_FakeDB(), 33, 1)

        assert res["status"] == "pause_failed"
        assert SNIPER_STOP_FAILED_REASON in instance_stop_notice(inst)

    @pytest.mark.asyncio
    async def test_instance_without_a_bot_gets_no_new_words(self, mgr):
        """봇이 없던 계좌에 없던 경고를 지어내지 않는다."""
        inst = _inst(status="running")
        p1, p2, p3 = _stop_patches(mgr, inst)
        with p1, p2, p3, _patch_registry(_FakeRegistry()):
            res = await mgr.stop_instance(_FakeDB(), 34, 1)
        assert res["status"] == "stopped"
        assert instance_stop_notice(inst) == ""
