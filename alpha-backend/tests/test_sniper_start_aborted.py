"""시작 도중 끊긴 WILD_SNIPER 봇이 영영 「가동 중」으로 남지 않는다 (§178).

근거(2026-09-07 회차 실측 — 추측 0건, 소스로 셌다):

`WildSniperBot.start()` 는 `_running = True` 를 먼저 세우고 나서 거래소 연결
(`asyncio.to_thread(self._init_exchange)`) · 텔레그램 알림 · 고아주문 정리를
**await** 한 뒤에야 데몬 task 를 만든다(`wild_sniper.py` `_scanner_task` ·
`_midnight_task`). 그 await 지점에서 요청이 취소되면(클라이언트 연결 끊김·
종료 신호) `CancelledError` 는 `except Exception` 에 **안 걸린다**(BaseException).
그래서 `_running` 만 True 로 남고 데몬은 한 벌도 안 뜬 봇이 레지스트리에 남는다
(레지스트리는 `await bot.start()` **전에** 이미 `self._bots[id] = bot` 을 한다).

그 봇은 주문을 낼 수 없다 — 매수·매도는 전부 세 task 안에서만 일어난다
(`_scanner_loop` · `_midnight_reset_loop` · `_trade_symbol`. `create_task` 자리를
전부 셌다). 그런데 `is_running` 만 보는 곳들이 그것을 「돌고 있다」로 읽었다:

  · `SniperRegistry.start` — 중복 실행 방지에 걸려 그 시체를 그대로 돌려줬다.
    고객이 [시작] 을 몇 번을 눌러도 200 「가동 중」이고 봇은 영영 안 뜬다.
  · `GET /api/sniper/{id}/status` — `running: true`. 화면은 그것만 보고 [시작] 을
    감추고 [정지] 만 띄운다(PC `WildSniperPanel.tsx:347`) — 다시 켤 길이 화면에서
    사라진다.
  · `instance_manager.halt_sniper_sync` — 루프를 못 찾아 `no_loop` 로 「★실자금
    주문이 계속 나갈 수 있다★」고 경고했다. 나갈 수 없는데도 그랬다.

★가짜 정지를 만들지 않는다★ 표시를 내리는 `mark_start_aborted()` 는 데몬 task 가
하나라도 있으면 **거절한다**. 도는 루프를 두고 「멈췄다」고 적는 길은 없다.
"""
from __future__ import annotations

import asyncio

import pytest

from app.engine import wild_sniper as ws
from app.engine.wild_sniper import SniperConfig, SniperRegistry, WildSniperBot


def _bot() -> WildSniperBot:
    return WildSniperBot(1, SniperConfig())


# ── 1. 취소로 끊긴 start() 가 남기는 상태 ────────────────────────────────────

def test_cancelled_start_leaves_running_true_with_no_daemon():
    """취소는 `except Exception` 에 안 걸린다 — 그 자리를 알아볼 수 있어야 한다."""
    async def _scenario():
        bot = _bot()
        reached = asyncio.Event()

        def _no_exchange():
            return None

        async def _hang(*_a, **_k):
            reached.set()
            await asyncio.sleep(3600)

        bot._init_exchange = _no_exchange
        bot._notify = _hang

        task = asyncio.ensure_future(bot.start())
        await asyncio.wait_for(reached.wait(), timeout=5)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        return bot

    bot = asyncio.run(_scenario())

    # 끊긴 자리 그대로 — 「가동 중」인데 데몬은 없다.
    assert bot.is_running is True
    assert bot._scanner_task is None and bot._midnight_task is None
    assert bot._symbol_tasks == {}
    # ★취소로 끊겨도 「시작하는 중」 표식은 반드시 내려간다★ (finally)
    assert bot._starting is False
    assert bot.start_incomplete is True


def test_start_in_progress_is_not_called_incomplete():
    """아직 뜨는 중인 봇을 시체로 오인하면 봇이 두 벌 뜬다(이중 주문)."""
    async def _scenario():
        bot = _bot()
        reached = asyncio.Event()
        seen = {}

        def _no_exchange():
            return None

        async def _hang(*_a, **_k):
            reached.set()
            seen["incomplete"] = bot.start_incomplete
            await asyncio.sleep(3600)

        bot._init_exchange = _no_exchange
        bot._notify = _hang
        task = asyncio.ensure_future(bot.start())
        await asyncio.wait_for(reached.wait(), timeout=5)
        # 시작이 «진행 중» 인 동안의 판정
        mid = bot.start_incomplete
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass
        return bot, mid, seen

    bot, mid, seen = asyncio.run(_scenario())
    assert seen["incomplete"] is False
    assert mid is False
    # 끊긴 뒤에야 시체가 된다.
    assert bot.start_incomplete is True


# ── 2. mark_start_aborted 는 가짜 정지에 쓸 수 없다 ──────────────────────────

def test_mark_start_aborted_refuses_when_a_daemon_exists():
    """데몬이 하나라도 있으면 거절한다 — 도는 봇을 멈췄다고 적지 않는다."""
    async def _scenario():
        bot = _bot()
        bot._running = True
        bot._scanner_task = asyncio.ensure_future(asyncio.sleep(3600))
        try:
            assert bot.start_incomplete is False
            assert bot.mark_start_aborted() is False
            assert bot.is_running is True   # 표시를 내리지 않았다
        finally:
            bot._scanner_task.cancel()

    asyncio.run(_scenario())


def test_mark_start_aborted_refuses_a_bot_that_is_not_running():
    """이미 멈춰 있으면 「이번에 내렸다」고 말하지 않는다."""
    bot = _bot()
    assert bot.is_running is False
    assert bot.mark_start_aborted() is False


def test_mark_start_aborted_records_the_reason(monkeypatch):
    """표시를 내리면서 사유를 남긴다 — 화면이 왜인지 말할 수 있어야 한다."""
    seen = []
    monkeypatch.setattr(
        ws, "halt_recorder", lambda iid, reason, detail: seen.append((iid, reason)),
    )
    bot = _bot()
    bot._running = True

    assert bot.start_incomplete is True
    assert bot.mark_start_aborted("start_aborted") is True
    assert bot.is_running is False
    assert bot.halted_reason == "start_aborted"
    assert seen == [(1, "start_aborted")]

    # 두 번 내리지 않는다(이미 내려가 있다).
    assert bot.mark_start_aborted("start_aborted") is False


# ── 3. 레지스트리 — [시작] 이 다시 통한다 ────────────────────────────────────

@pytest.fixture
def registry(monkeypatch):
    reg = SniperRegistry()
    monkeypatch.setattr(reg, "_bots", {}, raising=False)
    return reg


class _StubBot:
    """레지스트리 검증용 — 진짜 봇의 «데몬이 떴다» 만 흉내낸다."""

    def __init__(self, instance_id, config):
        self.instance_id = instance_id
        self.config = config
        self._running = False
        self.started = 0

    async def start(self):
        self._running = True
        self.started += 1

    @property
    def is_running(self):
        return self._running

    @property
    def start_incomplete(self):
        return False

    def mark_start_aborted(self, reason="start_aborted"):
        return False


def test_registry_replaces_a_half_started_bot(registry, monkeypatch):
    """시체를 그대로 돌려주면 고객의 [시작] 이 영영 안 먹는다."""
    corpse = _bot()
    corpse._running = True                       # 데몬 없음 = 시체
    monkeypatch.setattr(ws, "halt_recorder", None)
    registry._bots[1] = corpse
    monkeypatch.setattr(ws, "WildSniperBot", _StubBot)

    fresh = asyncio.run(registry.start(1, SniperConfig()))

    assert fresh is not corpse
    assert fresh.started == 1                     # 실제로 새로 띄웠다
    assert corpse.is_running is False             # 시체의 「가동 중」은 내려갔다
    assert corpse.halted_reason == "start_aborted"
    assert registry._bots[1] is fresh


def test_registry_still_blocks_a_live_bot(registry, monkeypatch):
    """중복 실행 방지는 그대로다 — 데몬이 살아 있으면 새로 띄우지 않는다."""
    live = _StubBot(1, SniperConfig())
    live._running = True
    registry._bots[1] = live
    monkeypatch.setattr(ws, "WildSniperBot", _StubBot)

    same = asyncio.run(registry.start(1, SniperConfig()))

    assert same is live
    assert live.started == 0                      # start() 를 다시 부르지 않았다


# ── 4. 상태 조회 — 화면이 「가동 중」이라 읽지 않는다 ────────────────────────

class _StatusQuery:
    def __init__(self, row):
        self._row = row

    def filter(self, *_a, **_k):
        return self

    def first(self):
        return self._row


class _StatusDb:
    def __init__(self, row=None):
        self._row = row

    def query(self, *_a, **_k):
        return _StatusQuery(self._row)


def test_status_does_not_call_a_half_started_bot_running(monkeypatch):
    """`running: true` 를 주면 화면이 [시작] 을 감춘다 — 다시 켤 길이 사라진다."""
    from app.api.routes import sniper as sniper_routes

    monkeypatch.setattr(ws, "halt_recorder", None)
    corpse = _bot()
    corpse._running = True
    monkeypatch.setattr(sniper_routes, "_check_ownership", lambda db, iid, user: object())
    monkeypatch.setattr(sniper_routes.sniper_registry, "get", lambda iid: corpse)

    body = sniper_routes.status_bot(1, current_user=object(), db=_StatusDb())

    assert body["running"] is False
    # ★스냅샷을 지어내지 않는다★ 뜨지도 못해 집계·포지션이 하나도 없다.
    assert body["snapshot"] is None
    assert body["last_halt"]["halted_reason"] == "start_aborted"
    assert corpse.is_running is False


def test_status_of_a_live_bot_is_unchanged(monkeypatch):
    """되던 것을 막지 않는다 — 데몬이 살아 있는 봇의 응답은 종전 그대로."""
    from app.api.routes import sniper as sniper_routes

    live = _StubBot(1, SniperConfig())
    live._running = True
    live.snapshot = lambda: {"running": True, "halted_reason": None}
    monkeypatch.setattr(sniper_routes, "_check_ownership", lambda db, iid, user: object())
    monkeypatch.setattr(sniper_routes.sniper_registry, "get", lambda iid: live)

    body = sniper_routes.status_bot(1, current_user=object(), db=_StatusDb())

    assert body["running"] is True
    assert body["snapshot"] == {"running": True, "halted_reason": None}
    assert "last_halt" not in body


# ── 5. 계정 잠금·탈퇴 갈래 — 없는 위험을 경고하지 않는다 ────────────────────

def test_halt_sync_stops_a_half_started_bot(monkeypatch):
    """데몬이 없는 봇에 「실자금 주문이 계속 나갈 수 있다」고 겁주지 않는다."""
    from app.services import instance_manager as im

    monkeypatch.setattr(ws, "halt_recorder", None)
    corpse = _bot()
    corpse._running = True
    monkeypatch.setattr(ws.sniper_registry, "get", lambda iid: corpse)

    out = im.halt_sniper_sync(object(), 1, reason=im.SNIPER_HALT_ACCOUNT_LOCKED)

    assert out["outcome"] == "halted_no_daemon"
    assert out["stopped"] is True
    assert out["still_running"] is False
    assert corpse.is_running is False
    assert corpse.halted_reason == im.SNIPER_HALT_ACCOUNT_LOCKED


def test_halt_sync_still_reports_no_loop_when_the_bot_cannot_tell(monkeypatch):
    """봇이 «데몬이 없다» 고 말해 주지 못하면 멈췄다고 하지 않는다(종전 그대로)."""
    from app.services import instance_manager as im

    class _Opaque:
        is_running = True
        positions = {}

    monkeypatch.setattr(ws.sniper_registry, "get", lambda iid: _Opaque())

    out = im.halt_sniper_sync(object(), 1)

    assert out["outcome"] == "no_loop"
    assert out["stopped"] is False
    assert out["still_running"] is True


# ── ⑤ 「지금 뜨고 있는」 봇에 정지를 걸어 둔다 (ⓞ-2ᵇ) ─────────────────────────
#
# 위 갈래들은 «이미 끊겨 반쪽으로 남은» 봇 이야기다. 남아 있던 자리는 그 반대다 —
# 봇이 «지금 뜨고 있는» 중(`_starting`)에 계정이 잠기는 경우다. 그때도 데몬 task 가
# 아직 없어 넘길 루프가 없으므로 `halt_sniper_sync` 는 `no_loop` 로 「못 멈췄다」고
# 적고 끝났다. 그런데 `start()` 는 그대로 이어져 데몬을 띄웠다 — 즉 **만료·정지·탈퇴로
# 잠긴 계정의 봇이 거래소에서 실자금 주문을 냈다.** 이제 정지를 걸어 두면 `start()`
# 가 데몬을 만들기 «전» 에 스스로 접는다.


def test_request_halt_only_takes_a_bot_that_is_still_starting():
    bot = _bot()

    # 멈춰 있는 봇에는 걸 것이 없다.
    assert bot.request_halt("account_locked") is False

    # 뜨고 있는 중 — 받는다.
    bot._running = True
    bot._starting = True
    assert bot.request_halt("account_locked") is True

    # ★먼저 온 사유를 덮어쓰지 않는다★ 처음 잠긴 이유가 실제 이유다.
    assert bot.request_halt("account_deleted") is True
    assert bot._halt_requested == "account_locked"


def test_request_halt_refuses_a_bot_whose_daemons_are_already_up():
    """★도는 봇에는 못 쓴다★ 그 봇은 종전대로 루프에 `stop()` 을 넘겨야 한다.

    데몬이 이미 떴으면 `start()` 는 다시 관문에 닿지 않는다 — 여기서 True 를 내면
    아무도 안 멈춘 봇을 「정지 걸어 뒀다」고 적는 가짜 성공이 된다(§178).
    """
    bot = _bot()
    bot._running = True
    bot._starting = False
    bot._scanner_task = object()

    assert bot.request_halt("account_locked") is False
    assert bot._halt_requested is None


def test_start_folds_itself_when_a_halt_was_requested_mid_start():
    """뜨는 도중 계정이 잠기면 데몬을 «만들지 않고» 접는다 — 주문이 나갈 수 없다."""
    bot = _bot()
    notes: list = []

    def _init_exchange():
        # 거래소 연결을 기다리는 사이 계정이 잠긴 자리를 그대로 재현한다.
        assert bot.request_halt("account_locked") is True

    async def _notify(title, body="", **_kw):
        notes.append(title)

    bot._init_exchange = _init_exchange
    bot._notify = _notify

    asyncio.run(bot.start())

    assert bot.is_running is False
    assert bot._scanner_task is None
    assert bot._midnight_task is None
    assert bot._symbol_tasks == {}
    # 왜 안 떴는지가 남는다 — 화면이 「봇이 스스로 멈췄다」로 뭉뚱그리지 않게.
    assert bot.halted_reason == "account_locked"
    # 「시작하는 중」 표시는 반드시 내려간다(안 내리면 다시 못 켠다).
    assert bot._starting is False


def test_a_fresh_start_does_not_inherit_the_previous_halt_request():
    """지난 가동에서 걸린 정지 요청이 다음 가동을 접어 버리면 영영 못 켠다."""
    bot = _bot()
    bot._halt_requested = "account_locked"

    async def _notify(title, body="", **_kw):
        return None

    bot._init_exchange = lambda: None
    bot._notify = _notify
    bot._cleanup_orphan_orders = _notify.__get__(bot)  # 아무것도 안 하는 코루틴

    async def _run():
        await bot.start()
        # 데몬이 실제로 떴는지만 보고 곧바로 접는다(스캔은 이 테스트의 관심이 아니다).
        up = bot._scanner_task is not None and bot._midnight_task is not None
        await bot.stop(liquidate=False)
        return up

    assert asyncio.run(_run()) is True


def test_halt_sync_books_a_halt_on_a_bot_that_is_still_starting(monkeypatch):
    """`halt_sniper_sync` 가 「못 멈췄다」 대신 정지를 걸어 두고 사실대로 적는다."""
    from app.services import instance_manager as im

    bot = _bot()
    bot._running = True
    bot._starting = True
    monkeypatch.setattr(ws.sniper_registry, "get", lambda iid: bot)

    out = im.halt_sniper_sync(object(), 1, reason=im.SNIPER_HALT_ACCOUNT_LOCKED)

    assert out["outcome"] == "halt_requested_starting"
    assert out["halt_requested"] is True
    # ★멈췄다고 적지 않는다(§178)★ 이 순간 봇은 여전히 「가동 중」이다.
    assert out["stopped"] is False
    assert out["still_running"] is True
    assert bot.is_running is True
    assert bot._halt_requested == im.SNIPER_HALT_ACCOUNT_LOCKED


def test_halt_sync_still_says_no_loop_when_the_bot_is_not_starting_either(monkeypatch):
    """뜨는 중도, 반쪽도 아닌 봇은 종전대로 「못 멈췄다」다 — 갈래를 넓히지 않는다."""
    from app.services import instance_manager as im

    bot = _bot()
    bot._running = True
    bot._starting = False
    bot._scanner_task = object()   # 데몬은 있는데 루프를 알 수 없는 자리
    monkeypatch.setattr(ws.sniper_registry, "get", lambda iid: bot)
    monkeypatch.setattr(im, "_bot_event_loop", lambda b: None)

    out = im.halt_sniper_sync(object(), 1)

    assert out["outcome"] == "no_loop"
    assert out["halt_requested"] is False
    assert out["still_running"] is True
