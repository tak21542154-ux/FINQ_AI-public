# -*- coding: utf-8 -*-
"""휴장일에 끝난 인스턴스에 「장이 마감되어」가 붙던 문제 (2026-09-17 · BACKLOG P00 ①-1ᶠ¹).

★고객이 겪던 일★ 추석(2026-09-24 목)에 인스턴스를 켜 두면 국내 증시는 열리지
않는다. 그래도 엔진은 요일만 보고 돌다가 15:20 에 스스로 끝나고, 목록에는
「고객님이 멈춘 것이 아닙니다 — **장이 마감되어** …」가 붙는다. **열린 적 없는
장이 열렸다 닫힌 것처럼** 읽힌다. `①-1ᶠ`(`785597bdf`)가 「누르기 전」·「누른 뒤」
두 쪽지에서는 이 거짓말을 없앴는데, **사고가 난 뒤 읽는 이 한 줄**만 남아 있었다.

★왜 「오늘」로 판정하면 안 되나★ 정정(`reconcile_dead_runtimes`)은 끝난 그 순간이
아니라 **그 뒤 아무 때나** 난다 — 추석 15:20 에 끝난 인스턴스를 다음 영업일 아침에
목록으로 열면 정정은 그때다. 그 시각으로 휴장일을 판정하면 「오늘은 휴장입니다」를
**영업일에** 말하게 된다. 그래서 스케줄러가 끝내며 **끝난 시각**을 적어 두고
(`exit_at`), 정정이 그것을 config 로 옮기고, 이 한 줄이 그 날짜로만 판정한다.

★휴장일 목록을 이 파일에 베껴 적지 않는다★ `market_holidays._KR` 에서 그 해의
평일 휴장일을 전부 뽑아 하나씩 태운다 — 표에 새 해가 붙으면 시험이 같이 자란다.
"""

import datetime

import pytest

from app.engine.scheduler import (
    ENGINE_WINDOW_LINE,
    MarketState,
    TradingScheduler,
    holiday_stop_lead,
)
from app.services import market_holidays
from app.services.instance_manager import (
    SYSTEM_STOP_AT_KEY,
    SYSTEM_STOP_ENDED_AT_KEY,
    SYSTEM_STOP_FROM_KEY,
    SYSTEM_STOP_MARKET_CLOSED,
    SYSTEM_STOP_REASON_KEY,
    SYSTEM_STOP_RUNTIME_LOST,
    clear_system_stop,
    instance_manager,
    system_stop_notice,
)
from app.core.venues import KST


class _Inst:
    def __init__(self, iid=1, status="running", config=None):
        self.id = iid
        self.status = status
        self.config = config
        self.broker_type = "kis"
        self.asset_class = "stock"


class _DB:
    def commit(self):
        pass


class _DeadRT:
    """루프가 끝난 런타임 — task 는 done 이지만 객체는 이 프로세스에 남아 있다."""

    class _T:
        @staticmethod
        def done():
            return True

    def __init__(self, exit_reason=None, exit_at=None):
        self._task = self._T()
        self.exit_reason = exit_reason
        self.exit_at = exit_at


@pytest.fixture
def mgr():
    saved = dict(instance_manager._runtime)
    instance_manager._runtime.clear()
    yield instance_manager
    instance_manager._runtime.clear()
    instance_manager._runtime.update(saved)


def _weekday_holidays(year):
    """그 해의 **평일** 휴장일 전부 — (날짜, 이름). 표에서 뽑는다(베껴 적지 않는다)."""
    out = []
    for iso, name in market_holidays._KR.get(year, {}).items():
        d = datetime.date.fromisoformat(iso)
        if d.weekday() < 5:
            out.append((d, name))
    return out


ALL_WEEKDAY_HOLIDAYS = _weekday_holidays(2026) + _weekday_holidays(2027)


def _stopped(ended, *, reason=SYSTEM_STOP_MARKET_CLOSED):
    """정정 표시가 붙은 '중지' 인스턴스. 정정 시각은 끝난 날과 **다른 날**로 둔다."""
    cfg = {
        SYSTEM_STOP_AT_KEY: datetime.datetime(2026, 12, 2, 9, 3, tzinfo=KST).isoformat(),
        SYSTEM_STOP_FROM_KEY: "running",
        SYSTEM_STOP_REASON_KEY: reason,
    }
    if ended is not None:
        cfg[SYSTEM_STOP_ENDED_AT_KEY] = ended.isoformat()
    return _Inst(status="stopped", config=cfg)


# ── ① 스케줄러가 «언제» 끝났는지 적는다 (소스를 읽지 않고 실제로 태운다) ─────

class TestSchedulerRecordsWhenItEnded:
    def test_fresh_scheduler_knows_no_time(self):
        """아직 끝나지 않았으면 시각도 없다 — 모르는 것을 말하지 않는다(§178)."""
        assert TradingScheduler().exit_at is None

    @pytest.mark.parametrize("state", [MarketState.AFTER_CLOSE, MarketState.CLOSED])
    @pytest.mark.asyncio
    async def test_market_close_break_records_the_time(self, state):
        """사유만 적고 시각을 안 적으면 휴장일 판정을 할 수가 없다."""
        from app.engine.scheduler import _now_kst

        sch = TradingScheduler(tick_interval=0.01)
        sch.get_market_state = lambda now=None: state
        before = _now_kst()
        await sch.run()
        assert sch.exit_reason == TradingScheduler.EXIT_MARKET_CLOSED
        assert sch.exit_at is not None
        # ★엔진 전체가 'KST 벽시계 naive' 규약이다★ 여기만 aware 로 적으면
        #   위층이 빼기 연산에서 터진다(`_now_kst` 의 주석이 그 이유다).
        assert sch.exit_at.tzinfo is None
        assert before <= sch.exit_at <= _now_kst()

    @pytest.mark.asyncio
    async def test_customer_stop_records_no_time(self):
        """고객이 [중지] 를 눌러 끝난 것에는 장 마감 시각이 없다."""
        sch = TradingScheduler(tick_interval=0.01)
        sch.get_market_state = lambda now=None: MarketState.TRADING
        sch._on_tick = lambda now, count: sch.stop()
        await sch.run()
        assert sch.exit_at is None

    @pytest.mark.asyncio
    async def test_rerun_does_not_carry_last_time(self):
        """다시 도는 동안 지난 회의 시각이 남아 있으면 살아 있는 것을 죽었다고 읽는다."""
        sch = TradingScheduler(tick_interval=0.01)
        sch.get_market_state = lambda now=None: MarketState.CLOSED
        await sch.run()
        assert sch.exit_at is not None

        sch.get_market_state = lambda now=None: MarketState.TRADING
        sch._on_tick = lambda now, count: sch.stop()
        await sch.run()
        assert sch.exit_at is None


# ── ② 정정이 그 시각을 고객 표시로 옮긴다 ────────────────────────────────────

class TestReconcileCarriesTheTime:
    def test_market_closed_runtime_records_when_it_ended(self, mgr):
        ended = datetime.datetime(2026, 9, 24, 15, 20, tzinfo=KST)
        mgr._runtime[1] = _DeadRT(TradingScheduler.EXIT_MARKET_CLOSED, ended)
        inst = _Inst(status="running")
        mgr.reconcile_dead_runtimes(_DB(), [inst])
        assert inst.config[SYSTEM_STOP_REASON_KEY] == SYSTEM_STOP_MARKET_CLOSED
        assert inst.config[SYSTEM_STOP_ENDED_AT_KEY] == ended.isoformat()

    def test_no_time_is_not_replaced_by_now(self, mgr):
        """★정정 시각을 끝난 시각인 척 적으면 휴장일 판정이 하루씩 어긋난다★"""
        mgr._runtime[1] = _DeadRT(TradingScheduler.EXIT_MARKET_CLOSED, None)
        inst = _Inst(status="running")
        mgr.reconcile_dead_runtimes(_DB(), [inst])
        assert inst.config[SYSTEM_STOP_REASON_KEY] == SYSTEM_STOP_MARKET_CLOSED
        assert SYSTEM_STOP_ENDED_AT_KEY not in inst.config

    def test_restart_branch_records_no_time(self, mgr):
        """서버 재시작 갈래는 언제 멈췄는지 서버가 모른다 — 적으면 거짓이다."""
        inst = _Inst(status="running")
        mgr.reconcile_dead_runtimes(_DB(), [inst])
        assert inst.config[SYSTEM_STOP_REASON_KEY] == SYSTEM_STOP_RUNTIME_LOST
        assert SYSTEM_STOP_ENDED_AT_KEY not in inst.config

    def test_customer_press_clears_the_time(self):
        """고객이 직접 눌렀으면 표시를 통째로 지운다 — 남으면 화면이 거짓말한다."""
        inst = _stopped(datetime.datetime(2026, 9, 24, 15, 20, tzinfo=KST))
        assert clear_system_stop(inst) is True
        assert SYSTEM_STOP_ENDED_AT_KEY not in inst.config

    def test_customer_cannot_forge_the_time(self):
        """이 칸은 서버 것이다 — 고객 PUT 이 덮어쓰면 아무 날이나 휴장이라 말하게 된다."""
        from app.api.routes.instances import SERVER_OWNED_CONFIG_KEYS

        assert SYSTEM_STOP_ENDED_AT_KEY in SERVER_OWNED_CONFIG_KEYS


# ── ③ 고객이 읽는 한 줄 ──────────────────────────────────────────────────────

class TestNoticeOnHolidays:
    @pytest.mark.parametrize("day,name", ALL_WEEKDAY_HOLIDAYS, ids=lambda v: str(v))
    def test_every_weekday_holiday_is_told_as_a_holiday(self, day, name):
        ended = datetime.datetime(day.year, day.month, day.day, 15, 20, tzinfo=KST)
        note = system_stop_notice(_stopped(ended))
        assert "%d월 %d일은" % (day.month, day.day) in note
        assert name in note
        assert "국내 증시가 휴장이었습니다" in note
        # ★열린 적 없는 장을 「마감되었다」고 하지 않는다★
        assert "장이 마감되어" not in note
        # 괄호가 고객 화면에 남지 않는다 — 조사는 받침으로 계산한다.
        assert "(으)로" not in note

    @pytest.mark.parametrize("day,name", ALL_WEEKDAY_HOLIDAYS, ids=lambda v: str(v))
    def test_holiday_notice_keeps_what_it_always_said(self, day, name):
        """머리말만 갈린다 — 정정 사실·서버 정상·시간표는 그대로 있어야 한다."""
        ended = datetime.datetime(day.year, day.month, day.day, 15, 20, tzinfo=KST)
        note = system_stop_notice(_stopped(ended))
        assert note.startswith("고객님이 멈춘 것이 아닙니다 — ")
        assert "'중지' 로 정정했습니다" in note
        assert "서버는 정상입니다" in note
        assert ENGINE_WINDOW_LINE in note

    def test_it_does_not_say_the_crypto_exchange_was_closed(self):
        """업비트는 추석에도 열려 있다 — 닫힌 것은 국내 증시다(§178)."""
        ended = datetime.datetime(2026, 9, 24, 15, 20, tzinfo=KST)
        inst = _stopped(ended)
        inst.broker_type = "upbit"
        inst.asset_class = "crypto"
        note = system_stop_notice(inst)
        assert "국내 증시가 휴장이었습니다" in note
        assert "거래소가 휴장" not in note

    def test_the_date_is_the_day_it_ended_not_the_day_it_was_corrected(self):
        """★이 항목이 한 회차 미뤄졌던 바로 그 이유★ 정정은 다음 영업일에 날 수 있다."""
        ended = datetime.datetime(2026, 9, 24, 15, 20, tzinfo=KST)
        note = system_stop_notice(_stopped(ended))
        assert "9월 24일은" in note
        assert "12월 2일" not in note


class TestNoticeOnOrdinaryDays:
    """★안 겪은 문제를 만들지 않는다★ 휴장일이 아니면 종전과 한 글자도 다르지 않다."""

    def test_business_day_keeps_the_old_words(self):
        note = system_stop_notice(
            _stopped(datetime.datetime(2026, 9, 23, 15, 20, tzinfo=KST))
        )
        assert "장이 마감되어 매매 엔진이 오늘 몫을 마치고 스스로 종료한 것을" in note
        assert "휴장" not in note

    def test_weekend_is_not_called_a_holiday(self):
        """주말은 휴장일 이름이 없다 — 「토요일은 …로 휴장이었습니다」는 지어낸 말이다."""
        sat = datetime.datetime(2026, 9, 26, 15, 20, tzinfo=KST)
        assert holiday_stop_lead(sat) is None
        assert "휴장" not in system_stop_notice(_stopped(sat))

    def test_unknown_year_says_nothing(self):
        """달력이 모르는 해(2029~)를 휴장이라 말하면 영업일을 휴장이라 하는 것이다."""
        assert market_holidays.covers("kr_stock", 2029) is False
        unknown = datetime.datetime(2029, 1, 1, 15, 20, tzinfo=KST)
        assert holiday_stop_lead(unknown) is None
        assert "휴장" not in system_stop_notice(_stopped(unknown))

    def test_old_records_without_the_field_keep_the_old_words(self):
        """이 칸이 없던 시절의 표시 — 모르면 종전 문구 그대로다(§178)."""
        note = system_stop_notice(_stopped(None))
        assert "장이 마감되어" in note
        assert "휴장" not in note

    def test_garbage_in_the_field_is_not_guessed(self):
        inst = _stopped(None)
        inst.config[SYSTEM_STOP_ENDED_AT_KEY] = "어제쯤"
        note = system_stop_notice(inst)
        assert "장이 마감되어" in note
        assert "휴장" not in note

    def test_restart_branch_is_untouched(self):
        """서버 재시작 갈래에 휴장일 이야기를 붙이면 상관없는 말을 들이미는 것이다."""
        ended = datetime.datetime(2026, 9, 24, 15, 20, tzinfo=KST)
        note = system_stop_notice(_stopped(ended, reason=SYSTEM_STOP_RUNTIME_LOST))
        assert "서버가 재시작되면서" in note
        assert "휴장" not in note
