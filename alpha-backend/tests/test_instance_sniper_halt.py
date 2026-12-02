"""계좌를 멈추면 코인 봇(WILD_SNIPER)도 멈춘다 (2026-09-06).

★고친 것★ 예약매매(`ScheduledStrategy`)는 `pause_strategies_for_instance` 로 함께
멈추는데 **코인 스나이퍼 봇은 아무도 멈추지 않았다.** 봇은 `sniper_registry`(메모리)가
`instance_id` 로 들고 있는 별개의 asyncio 루프이고 `TradingInstance.status` 를 보지
않는다 — 그래서 고객이 계좌 [정지]·[일시정지] 를 눌러도, 긴급정지(/stop)를 해도 봇은
계속 스캔하고 실자금 주문을 냈다. 화면은 '중지' 라고 말했다(§178 가짜 성공).

★청산은 하지 않는다★ 멈추라는 말은 "더 사고팔지 마라" 이지 "지금 시장가로 팔아라" 가
아니다. 남은 포지션은 «보고» 한다.
"""
from __future__ import annotations

from unittest.mock import MagicMock, patch

import pytest

from app.services.instance_manager import (
    InstanceManager,
    SNIPER_HALT_PAUSED,
    SNIPER_HALT_STOPPED,
    SNIPER_STOP_FAILED_REASON,
    halt_sniper_for_instance,
)


class _FakeDB:
    def commit(self) -> None:
        pass

    def rollback(self) -> None:
        pass


class _FakeBot:
    """`WildSniperBot` 자리에 놓는 가짜 — 정지가 먹었는지/버텼는지를 직접 정한다."""

    def __init__(self, *, running=True, survives_stop=False, positions=None, raises=None):
        self.is_running = running
        self._survives = survives_stop
        self.positions = dict(positions or {})
        self._raises = raises
        self.stop_calls: list[bool] = []

    async def stop(self, liquidate: bool = True) -> None:
        self.stop_calls.append(liquidate)
        if self._raises:
            raise self._raises
        if not self._survives:
            self.is_running = False


class _FakeRegistry:
    def __init__(self, bots=None):
        self._bots = dict(bots or {})
        self.stop_args: list[tuple] = []

    def get(self, instance_id):
        return self._bots.get(instance_id)

    async def stop(self, instance_id, liquidate=True):
        self.stop_args.append((instance_id, liquidate))
        bot = self._bots.get(instance_id)
        if bot is None:
            return False
        await bot.stop(liquidate=liquidate)
        return True


def _patch_registry(reg):
    return patch("app.engine.wild_sniper.sniper_registry", reg)


# ── halt_sniper_for_instance 자체 ────────────────────────────────────────────

class TestHaltSniper:
    @pytest.mark.asyncio
    async def test_no_bot_means_nothing_to_stop_and_nothing_to_say(self):
        reg = _FakeRegistry()
        with _patch_registry(reg):
            res = await halt_sniper_for_instance(_FakeDB(), 1, SNIPER_HALT_STOPPED)
        assert res["checked"] is True          # 레지스트리는 실제로 들여다봤다
        assert res["was_running"] is False
        assert res["stopped"] is False
        assert res["still_running"] is False
        assert res["open_positions"] == []
        assert reg.stop_args == []             # 없는 봇을 세우려 들지 않는다

    @pytest.mark.asyncio
    async def test_running_bot_is_stopped_without_liquidating(self):
        """★청산은 고객이 따로 지시하는 일이다★ 임의로 팔지 않는다(실자금 처분)."""
        bot = _FakeBot(positions={"BTC/USDT": {}, "ETH/USDT": {}})
        reg = _FakeRegistry({7: bot})
        with _patch_registry(reg), \
             patch("app.api.routes.sniper._record_user_stop") as rec:
            res = await halt_sniper_for_instance(_FakeDB(), 7, SNIPER_HALT_STOPPED)

        assert reg.stop_args == [(7, False)]   # liquidate=False
        assert bot.stop_calls == [False]
        assert res["was_running"] is True
        assert res["stopped"] is True
        assert res["still_running"] is False
        # 거래소에 남은 것은 그대로 보고한다 — 모른 채 자리를 뜨면 안 된다.
        assert res["open_positions"] == ["BTC/USDT", "ETH/USDT"]
        assert rec.call_args.kwargs["reason"] == SNIPER_HALT_STOPPED

    @pytest.mark.asyncio
    async def test_pause_records_its_own_reason(self):
        """[정지] 와 [일시정지] 를 같은 말로 적으면 고객이 되짚을 수 없다."""
        bot = _FakeBot()
        with _patch_registry(_FakeRegistry({8: bot})), \
             patch("app.api.routes.sniper._record_user_stop") as rec:
            await halt_sniper_for_instance(_FakeDB(), 8, SNIPER_HALT_PAUSED)
        assert rec.call_args.kwargs["reason"] == SNIPER_HALT_PAUSED

    @pytest.mark.asyncio
    async def test_bot_that_survives_stop_is_not_reported_as_stopped(self):
        """★이 파일의 핵심★ 멈추지 못했으면 멈췄다고 하지 않는다(§178)."""
        bot = _FakeBot(survives_stop=True, positions={"BTC/USDT": {}})
        with _patch_registry(_FakeRegistry({9: bot})), \
             patch("app.api.routes.sniper._record_user_stop") as rec:
            res = await halt_sniper_for_instance(_FakeDB(), 9, SNIPER_HALT_STOPPED)

        assert res["stopped"] is False
        assert res["still_running"] is True
        assert res["open_positions"] == ["BTC/USDT"]
        rec.assert_not_called()                # 멈추지도 않았는데 정지 기록을 남기지 않는다

    @pytest.mark.asyncio
    async def test_stop_that_raises_is_reported_not_swallowed(self):
        bot = _FakeBot(survives_stop=True, raises=RuntimeError("boom"))
        with _patch_registry(_FakeRegistry({10: bot})):
            res = await halt_sniper_for_instance(_FakeDB(), 10, SNIPER_HALT_STOPPED)
        assert res["stopped"] is False
        assert res["still_running"] is True
        assert "boom" in res["error"]

    @pytest.mark.asyncio
    async def test_already_stopped_bot_is_not_claimed_as_this_stop(self):
        """이미 멈춰 있던 봇의 기록을 이번 정지로 덮지 않는다(사유가 거짓이 된다)."""
        bot = _FakeBot(running=False)
        with _patch_registry(_FakeRegistry({11: bot})), \
             patch("app.api.routes.sniper._record_user_stop") as rec:
            res = await halt_sniper_for_instance(_FakeDB(), 11, SNIPER_HALT_STOPPED)
        assert res["was_running"] is False
        assert res["stopped"] is False
        rec.assert_not_called()

    @pytest.mark.asyncio
    async def test_recording_failure_does_not_undo_the_stop(self):
        """기록은 정지보다 우선할 일이 아니다 — 봇은 이미 멈췄다."""
        bot = _FakeBot()
        with _patch_registry(_FakeRegistry({12: bot})), \
             patch("app.api.routes.sniper._record_user_stop",
                   side_effect=RuntimeError("db down")):
            res = await halt_sniper_for_instance(_FakeDB(), 12, SNIPER_HALT_STOPPED)
        assert res["stopped"] is True


# ── stop_instance / pause_instance 에 실제로 걸려 있는가 ──────────────────────

def _inst_db(iid, status="running"):
    inst = MagicMock()
    inst.id = iid
    inst.user_id = 1
    inst.status = status
    inst.config = {}
    return inst


class _FakeTask:
    def done(self):
        return True

    def cancel(self):
        return True


class _FakeRuntime:
    def __init__(self):
        self._task = _FakeTask()
        self.engine = MagicMock()
        self.status = "running"


@pytest.fixture
def mgr():
    m = InstanceManager()
    m._runtime.clear()
    return m


class TestWiredIntoInstanceStop:
    @pytest.mark.asyncio
    async def test_stop_instance_stops_the_bot_too(self, mgr):
        bot = _FakeBot(positions={"SOL/USDT": {}})
        reg = _FakeRegistry({20: bot})
        with patch.object(mgr, "_get_owned", return_value=_inst_db(20)), \
             patch("app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
                   return_value=[]), \
             patch("app.services.instance_sync_engine.forget_instance"), \
             patch("app.api.routes.sniper._record_user_stop"), \
             _patch_registry(reg):
            res = await mgr.stop_instance(_FakeDB(), 20, 1)

        assert res["status"] == "stopped"
        assert bot.is_running is False
        assert reg.stop_args == [(20, False)]
        assert res["sniper"]["stopped"] is True
        assert res["sniper"]["open_positions"] == ["SOL/USDT"]

    @pytest.mark.asyncio
    async def test_stop_does_not_say_stopped_while_the_bot_still_runs(self, mgr):
        """엔진은 멈췄어도 봇이 돌면 실계좌에서는 계속 주문이 나간다."""
        bot = _FakeBot(survives_stop=True)
        with patch.object(mgr, "_get_owned", return_value=_inst_db(21)), \
             patch("app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
                   return_value=[3]), \
             patch("app.services.instance_sync_engine.forget_instance"), \
             _patch_registry(_FakeRegistry({21: bot})):
            res = await mgr.stop_instance(_FakeDB(), 21, 1)

        assert res["status"] == "stop_failed"
        assert res["reason"] == SNIPER_STOP_FAILED_REASON
        assert res["paused_strategies"] == [3]     # 예약매매는 그래도 멈췄다
        assert res["sniper"]["still_running"] is True

    @pytest.mark.asyncio
    async def test_pause_instance_stops_the_bot_too(self, mgr):
        bot = _FakeBot()
        reg = _FakeRegistry({22: bot})
        mgr._runtime[22] = _FakeRuntime()
        inst = _inst_db(22)
        with patch.object(mgr, "_get_owned", return_value=inst), \
             patch("app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
                   return_value=[]), \
             patch("app.api.routes.sniper._record_user_stop"), \
             _patch_registry(reg):
            res = await mgr.pause_instance(_FakeDB(), 22, 1)

        assert res["status"] == "paused"
        assert inst.status == "paused"
        assert reg.stop_args == [(22, False)]
        assert res["sniper"]["stopped"] is True

    @pytest.mark.asyncio
    async def test_pause_does_not_say_paused_while_the_bot_still_runs(self, mgr):
        bot = _FakeBot(survives_stop=True)
        mgr._runtime[23] = _FakeRuntime()
        with patch.object(mgr, "_get_owned", return_value=_inst_db(23)), \
             patch("app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
                   return_value=[]), \
             _patch_registry(_FakeRegistry({23: bot})):
            res = await mgr.pause_instance(_FakeDB(), 23, 1)

        assert res["status"] == "pause_failed"
        assert res["reason"] == SNIPER_STOP_FAILED_REASON

    @pytest.mark.asyncio
    async def test_instance_without_a_bot_stops_exactly_as_before(self, mgr):
        """코인 봇이 없는 계좌(주식 등)의 갈래는 한 글자도 달라지지 않는다."""
        with patch.object(mgr, "_get_owned", return_value=_inst_db(24)), \
             patch("app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
                   return_value=[1, 2]), \
             patch("app.services.instance_sync_engine.forget_instance"), \
             _patch_registry(_FakeRegistry()):
            res = await mgr.stop_instance(_FakeDB(), 24, 1)

        assert res["status"] == "stopped"
        assert res["paused_strategies"] == [1, 2]
        assert res["sniper"]["was_running"] is False
