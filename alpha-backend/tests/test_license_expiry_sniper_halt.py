"""계정이 잠기면(만료·어드민 정지) **코인 스나이퍼 봇**도 실제로 멈추는지.

2026-09-06 실측(BACKLOG ⓞ-2): 조각 19·22 가 만료 잠금·어드민 정지에서 인스턴스
매매 엔진(`_runtime[id]` 의 asyncio task)은 `halt_runtime_sync` 로 끊게 만들었다.
그런데 **코인 스나이퍼 봇은 아무도 안 끊었다** — 봇은 `sniper_registry`(메모리)가
들고 있는 별개의 asyncio 루프이고 `TradingInstance.status` 도 `User.is_active` 도
읽지 않는다. 그래서 만료·정지된 계정의 봇이 실자금 주문을 계속 냈다(§178 —
화면과 어드민은 '정지됨' 인데 거래소에서는 주문이 나간다).

여기서 못박는 것:
  ① 루프 밖 스레드에서 돌고 있는 봇을 실제로 멈춘다(청산은 하지 않는다).
  ② 못 멈춘 갈래를 멈췄다고 하지 않는다(가짜 성공 금지).
  ③ `stop_user_trading` 이 그 결과를 세어 돌려주고, 어드민 응답이 그것을 읽는다.
"""
import asyncio
import threading
import time

import pytest

from app.services import instance_manager as im


class _Loop:
    """별도 스레드에서 도는 이벤트 루프 — 운영과 같은 구조를 만든다."""

    def __init__(self):
        self.loop = asyncio.new_event_loop()
        self.thread = threading.Thread(target=self._run, daemon=True)
        self.thread.start()
        for _ in range(200):
            if self.loop.is_running():
                break
            time.sleep(0.01)

    def _run(self):
        asyncio.set_event_loop(self.loop)
        self.loop.run_forever()

    def close(self):
        self.loop.call_soon_threadsafe(self.loop.stop)
        self.thread.join(timeout=5)
        self.loop.close()


@pytest.fixture()
def bg_loop():
    lp = _Loop()
    yield lp
    lp.close()


class _FakeBot:
    """돌고 있는 봇 — 데몬 task 가 루프를 붙들고 있는 실제 모양을 흉내낸다."""

    def __init__(self, loop, positions=None, stops=True):
        self.is_running = True
        self.positions = positions or {}
        self._stops = stops
        self.liquidate_asked = None
        fut = asyncio.run_coroutine_threadsafe(self._spawn(), loop)
        self._scanner_task = fut.result(timeout=5)

    async def _spawn(self):
        return asyncio.ensure_future(asyncio.sleep(3600))

    async def stop(self, liquidate=True):
        self.liquidate_asked = liquidate
        if self._stops:
            self.is_running = False
            self._scanner_task.cancel()


class _FakeRegistry:
    def __init__(self, bots):
        self._bots = bots

    def get(self, instance_id):
        return self._bots.get(instance_id)

    async def stop(self, instance_id, liquidate=True):
        bot = self._bots.get(instance_id)
        if not bot:
            return False
        await bot.stop(liquidate=liquidate)
        return True


class _RecordingDB:
    """`_record_user_stop` 이 쓰는 자리 — 기록이 실제로 남는지만 본다."""


def _install(monkeypatch, bots, records=None):
    import sys
    import types

    mod = types.ModuleType("app.engine.wild_sniper")
    mod.sniper_registry = _FakeRegistry(bots)
    monkeypatch.setitem(sys.modules, "app.engine.wild_sniper", mod)
    if records is not None:
        route = types.ModuleType("app.api.routes.sniper")

        def _rec(db, instance_id, bot, open_positions, reason=""):
            records.append({"instance_id": instance_id, "positions": list(open_positions),
                            "reason": reason})

        route._record_user_stop = _rec
        monkeypatch.setitem(sys.modules, "app.api.routes.sniper", route)


# ── ① 돌고 있는 봇을 실제로 멈춘다 ────────────────────────────────────────────

def test_running_bot_is_actually_stopped(bg_loop, monkeypatch):
    records = []
    bot = _FakeBot(bg_loop.loop, positions={"BTC/USDT": {}})
    _install(monkeypatch, {7: bot}, records)

    out = im.halt_sniper_sync(_RecordingDB(), 7)

    assert bot.is_running is False
    assert out["stopped"] is True
    assert out["still_running"] is False
    assert out["outcome"] == "halted"
    # ★청산은 하지 않는다★ 되돌릴 수 없는 실자금 처분을 임의로 하지 않는다.
    assert bot.liquidate_asked is False
    # 남은 포지션은 숨기지 않고 그대로 보고한다.
    assert out["open_positions"] == ["BTC/USDT"]
    # 왜 꺼졌는지가 설정 행에 남는다(서버가 재시작돼도 화면이 사유를 말한다).
    assert records == [{"instance_id": 7, "positions": ["BTC/USDT"],
                        "reason": im.SNIPER_HALT_ACCOUNT_LOCKED}]


def test_absent_bot_is_not_reported_as_stopped(monkeypatch):
    _install(monkeypatch, {})
    out = im.halt_sniper_sync(_RecordingDB(), 7)
    assert out == {"checked": True, "was_running": False, "stopped": False,
                   "still_running": False, "open_positions": [],
                   "outcome": "no_bot", "error": "",
                   "halt_requested": False}


def test_already_stopped_bot_is_not_counted_as_halted(bg_loop, monkeypatch):
    """이미 멈춰 있던 봇을 「이번에 멈췄다」고 말하지 않는다."""
    bot = _FakeBot(bg_loop.loop)
    bot.is_running = False
    _install(monkeypatch, {9: bot})

    out = im.halt_sniper_sync(_RecordingDB(), 9)
    assert out["was_running"] is False
    assert out["stopped"] is False
    assert out["outcome"] == "not_running"


# ── ② 못 멈췄으면 멈췄다고 하지 않는다 ────────────────────────────────────────

def test_surviving_bot_is_reported_as_still_running(bg_loop, monkeypatch):
    """★가짜 성공 금지★ 봇이 살아 있으면 실자금 주문이 계속 나간다."""
    bot = _FakeBot(bg_loop.loop, stops=False)
    _install(monkeypatch, {11: bot})

    out = im.halt_sniper_sync(_RecordingDB(), 11)
    assert out["stopped"] is False
    assert out["still_running"] is True
    assert out["outcome"] == "still_running"


def test_stop_failure_is_not_swallowed(bg_loop, monkeypatch):
    bot = _FakeBot(bg_loop.loop)

    async def _boom(liquidate=True):
        raise RuntimeError("거래소 연결 끊김")

    bot.stop = _boom
    _install(monkeypatch, {12: bot})

    out = im.halt_sniper_sync(_RecordingDB(), 12)
    assert out["stopped"] is False
    assert out["still_running"] is True
    assert "거래소 연결 끊김" in out["outcome"]
    assert "거래소 연결 끊김" in out["error"]


def test_loop_unknown_is_not_reported_as_stopped(monkeypatch):
    """루프를 모르면 멈출 길이 없다 — 모르는 것을 멈췄다고 하지 않는다."""

    class _NoLoopBot:
        is_running = True
        positions = {}

    _install(monkeypatch, {13: _NoLoopBot()})
    out = im.halt_sniper_sync(_RecordingDB(), 13)
    assert out["stopped"] is False
    assert out["still_running"] is True
    assert out["outcome"] == "no_loop"


def test_called_on_the_loop_thread_does_not_claim_stopped(monkeypatch):
    """그 루프 위에서 부르면 기다릴 수 없다 — 예약만 하고 멈췄다고 하지 않는다."""
    out = {}

    async def _main():
        task = asyncio.ensure_future(asyncio.sleep(3600))

        class _Bot:
            is_running = True
            positions = {}
            _scanner_task = task

            async def stop(self, liquidate=True):
                type(self).is_running = False

        bot = _Bot()
        _install(monkeypatch, {14: bot})
        out["r"] = im.halt_sniper_sync(_RecordingDB(), 14)
        await asyncio.sleep(0.05)
        task.cancel()

    asyncio.run(_main())
    assert out["r"]["stopped"] is False
    assert out["r"]["outcome"] == "scheduled_on_loop"


def test_registry_import_failure_says_nothing(monkeypatch):
    import sys
    monkeypatch.setitem(sys.modules, "app.engine.wild_sniper", None)
    out = im.halt_sniper_sync(_RecordingDB(), 15)
    assert out["checked"] is False
    assert out["stopped"] is False
    assert out["outcome"] == "registry_unavailable"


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
    def __init__(self, instances):
        self._instances = instances

    def query(self, model):
        from app.models.models import TradingInstance
        if model is TradingInstance:
            return _Query(self._instances)
        return _Query([])


def _run_stop(monkeypatch, instances, sniper_results):
    from app.services import license_service

    monkeypatch.setattr(
        "app.services.instance_sync_engine.forget_instance", lambda *_a, **_k: None,
    )

    class _Mgr:
        def halt_runtime_sync(self, iid, **_k):
            return {"halted": False, "reason": "no_runtime"}

        def halt_sniper_sync(self, db, iid, **_k):
            return sniper_results[iid]

    monkeypatch.setattr(
        "app.services.instance_manager.instance_manager", _Mgr(), raising=False,
    )
    return license_service.stop_user_trading(_DB(instances), user_id=1)


def _sniper(stopped=False, was_running=False, outcome=""):
    return {"checked": True, "was_running": was_running, "stopped": stopped,
            "still_running": was_running and not stopped, "open_positions": [],
            "outcome": outcome, "error": ""}


def test_stop_user_trading_counts_halted_bots(monkeypatch):
    out = _run_stop(
        monkeypatch, [_Inst(21), _Inst(22)],
        {21: _sniper(stopped=True, was_running=True, outcome="halted"),
         22: _sniper(outcome="no_bot")},
    )
    assert out["snipers_halted"] == 1
    assert out["snipers_failed"] == 0


def test_stop_user_trading_marks_failure_when_bot_survives(monkeypatch):
    """★가짜 성공 금지★ 만료 계정의 봇이 살아 있으면 실주문이 계속 나간다."""
    out = _run_stop(
        monkeypatch, [_Inst(31)],
        {31: _sniper(was_running=True, outcome="still_running")},
    )
    assert out["snipers_halted"] == 0
    assert out["snipers_failed"] == 1


def test_no_bot_is_not_counted_as_failure(monkeypatch):
    """봇을 한 번도 안 켠 계좌는 실패가 아니다 — 없는 경보를 울리지 않는다."""
    out = _run_stop(monkeypatch, [_Inst(41)], {41: _sniper(outcome="no_bot")})
    assert out["snipers_failed"] == 0


def test_sniper_halt_exception_does_not_break_account_lock(monkeypatch):
    """봇 정지가 터져도 인스턴스 정지 자체는 끝까지 간다."""
    from app.services import license_service

    monkeypatch.setattr(
        "app.services.instance_sync_engine.forget_instance", lambda *_a, **_k: None,
    )

    class _Mgr:
        def halt_runtime_sync(self, iid, **_k):
            return {"halted": True, "reason": "halted"}

        def halt_sniper_sync(self, db, iid, **_k):
            raise RuntimeError("boom")

    monkeypatch.setattr(
        "app.services.instance_manager.instance_manager", _Mgr(), raising=False,
    )
    instances = [_Inst(51)]
    out = license_service.stop_user_trading(_DB(instances), user_id=1)
    assert instances[0].status == "stopped"
    assert out["instances_stopped"] == 1
    assert out["runtimes_halted"] == 1
    assert out["snipers_halted"] == 0
