# -*- coding: utf-8 -*-
"""장 마감 뒤 [시작] 을 눌렀을 때, 곧 꺼질 것을 «누르는 순간» 말한다 (2026-09-17).

★고객이 겪던 일(2026-09-16 23:28~23:30 KST 운영 실측 · BACKLOG P00 ①)★
저녁에 앱을 열어 [▶ 시작] 을 누르면 200 OK · `{"status":"started"}` 가 온다.
그런데 스케줄러는 AFTER_CLOSE·CLOSED 에서 첫 바퀴에 `break` 한다 — 실행은 **같은
초에** 끝나고, 다음 화면 조회에서 `reconcile_dead_runtimes` 가 '중지' 로 정정하며
**그 인스턴스의 예약매매 전략까지 함께 일시정지**한다(자동 재개 없음).

끝난 «뒤» 사유는 이미 사실대로 말한다(`b451b5a4d`). 여기서 고치는 것은 그 **전**이다 —
서버가 이 응답을 만드는 순간 이미 알고 있는 사실을 말하지 않는 것도 거짓이다(§178).

여기서 고정하는 것:
  ⑴ 끝나는 자리(AFTER_CLOSE·CLOSED)에서만 말한다.
  ⑵ 장 시작 «전»(BEFORE_OPEN)에는 **아무 말도 하지 않는다** — 그때 루프는 끝나지
     않고 09:05 까지 기다린다. 「곧 끝납니다」는 거짓이 된다.
  ⑶ 시간표를 글자로 베끼지 않는다 — 상수에서 만든다.
  ⑷ `start_instance` 가 실제로 그 한 줄을 실어 보낸다(함수만 있고 안 불리면 0건이다).
"""
from __future__ import annotations

import asyncio
from datetime import datetime
from unittest.mock import MagicMock, patch

import pytest

from app.engine.scheduler import TradingScheduler, market_closed_start_note


def _at(y, m, d, hh, mm=0):
    return datetime(y, m, d, hh, mm)


# 2026-09-17 은 목요일 · 09-19 토요일 · 09-20 일요일.
_THU = (2026, 9, 17)
_SAT = (2026, 9, 19)
_SUN = (2026, 9, 20)


class TestWhenItSpeaks:
    def test_trading_hours_say_nothing(self):
        assert market_closed_start_note(_at(*_THU, 10, 0)) is None

    def test_before_open_says_nothing(self):
        """★여기서 「곧 끝납니다」라고 하면 거짓이다★ 루프는 09:05 까지 기다린다."""
        assert market_closed_start_note(_at(*_THU, 8, 0)) is None
        # 09:05 직전까지도 마찬가지다.
        assert market_closed_start_note(_at(*_THU, 9, 4)) is None

    def test_after_close_speaks(self):
        got = market_closed_start_note(_at(*_THU, 23, 28))
        assert got is not None
        assert got["state"] == "after_close"
        assert "오늘 장이 마감" in got["note"]

    def test_closing_minute_is_still_trading(self):
        """15:20 정각은 스케줄러가 아직 TRADING 으로 친다 — 앞질러 말하지 않는다."""
        assert market_closed_start_note(_at(*_THU, 15, 20)) is None
        assert market_closed_start_note(_at(*_THU, 15, 21)) is not None

    @pytest.mark.parametrize("day", [_SAT, _SUN])
    def test_weekend_speaks_with_its_own_lead(self, day):
        got = market_closed_start_note(_at(*day, 11, 0))
        assert got is not None
        assert got["state"] == "closed"
        # 주말에 「오늘 장이 마감되어」라고 하면 오늘 장이 열렸던 것처럼 들린다.
        assert "주말" in got["note"]
        assert "오늘 장이 마감" not in got["note"]


class TestWhatItSays:
    @pytest.fixture
    def note(self):
        got = market_closed_start_note(_at(*_THU, 23, 28))
        assert got is not None
        return got["note"]

    def test_window_comes_from_the_constants(self, note):
        """시간표를 손으로 베끼면 상수가 바뀔 때 화면만 낡는다."""
        assert TradingScheduler.MARKET_OPEN.strftime("%H:%M") in note
        assert TradingScheduler.MARKET_CLOSE.strftime("%H:%M") in note

    def test_it_says_the_run_will_end_by_itself(self, note):
        assert "스스로 끝나" in note and "중지" in note

    def test_it_says_the_server_is_fine(self, note):
        """이 갈래에서 고객이 가장 먼저 의심하는 것이 「서버가 죽었나」다."""
        assert "서버 이상이 아닙니다" in note

    def test_it_warns_about_scheduled_strategies(self, note):
        """★고객이 겪는 실손해★ 정정 때 예약매매가 함께 멈추고 자동 재개되지 않는다."""
        assert "예약매매" in note and "재개" in note

    def test_it_does_not_invent_a_restart(self, note):
        """§178 — 이 갈래에 서버 재시작은 없었다."""
        assert "재시작" not in note

    def test_it_does_not_promise_a_holiday_calendar(self, note):
        """이 스케줄러에는 휴장일 달력이 0줄이다 — 날짜를 짚어 말하지 않는다."""
        assert "휴장" not in note


# ── ⑷ 실제로 응답에 실리는가 ────────────────────────────────────────────────

class _DB:
    def __init__(self):
        self.commits = 0

    def commit(self):
        self.commits += 1


class _RT:
    """엔진은 띄우지 않되 `start_instance` 가 기대하는 모양만 갖춘다."""

    def __init__(self, **_kw):
        self.broker = object()
        self.is_mock = True
        self.status = "stopped"
        self._task = None

    async def _init_broker(self):
        return None

    async def _run_loop(self):
        await asyncio.sleep(0)


@pytest.fixture
def mgr():
    from app.services.instance_manager import instance_manager
    saved = dict(instance_manager._runtime)
    instance_manager._runtime.clear()
    getattr(instance_manager, "_op_locks", {}).clear()
    yield instance_manager
    instance_manager._runtime.clear()
    instance_manager._runtime.update(saved)
    getattr(instance_manager, "_op_locks", {}).clear()


def _inst(iid=501):
    inst = MagicMock()
    inst.id = iid
    inst.user_id = 1
    inst.status = "stopped"
    inst.config = {}
    return inst


async def _start(mgr, note):
    inst = _inst()
    with patch.object(mgr, "_get_owned", return_value=inst), \
         patch("app.services.instance_manager.is_account_locked", return_value=False), \
         patch("app.services.instance_manager.RuntimeInstance", _RT), \
         patch("app.services.instance_manager.market_closed_start_note", return_value=note):
        return await mgr.start_instance(_DB(), inst.id, 1)


class TestStartInstanceCarriesTheNote:
    @pytest.mark.asyncio
    async def test_closed_start_carries_the_note(self, mgr):
        res = await _start(mgr, {"state": "after_close", "note": "곧 끝납니다"})
        assert res["status"] == "started"       # 실제로 켰다 — 거짓말이 아니다
        assert res["market_note"] == "곧 끝납니다"
        assert res["market_state"] == "after_close"

    @pytest.mark.asyncio
    async def test_open_start_carries_nothing(self, mgr):
        """장중에는 할 말이 없다 — 빈 칸을 만들어 보내지 않는다."""
        res = await _start(mgr, None)
        assert res["status"] == "started"
        assert "market_note" not in res
        assert "market_state" not in res
