# -*- coding: utf-8 -*-
"""수능일 15:20 에 끝난 인스턴스에 「장이 마감되어」가 붙던 문제
(2026-09-17 · BACKLOG P00 ①-1ᵍ²).

★고객이 겪던 일★ 수능일 KRX 는 **10:00~16:30** 이다(`market_holidays._KR_SPECIAL`).
엔진 창은 09:05~15:20 으로 고정이라 그 날 인스턴스는 **장이 한 시간 십 분 남은
자리**에서 스스로 끝난다. 그런데 목록에 붙는 정정 사유는 「고객님이 멈춘 것이
아닙니다 — **장이 마감되어** 매매 엔진이 오늘 몫을 마치고 …」였다.
아직 열려 있는 장을 닫혔다고 말한 것이다(§178).

`①-1ᵍ`(`17d0b07b9`)가 「누르기 전」·「누른 뒤」 두 쪽지에서는 이것을 없앴는데,
**사고가 난 뒤 읽는 이 한 줄**만 종전 문구 그대로였다 — `①-1ᶠ`/`①-1ᶠ¹`(휴장일)
때와 **똑같은 순서로** 한 곳이 뒤에 남았다.

★수능일을 이 파일에 베껴 적지 않는다★ `market_holidays._KR_SPECIAL` 에서 뽑아
하나씩 태운다 — 표에 새 해가 붙으면 시험이 같이 자란다.
"""

import datetime

import pytest

from app.engine.scheduler import (
    ENGINE_WINDOW_LINE,
    TradingScheduler,
    special_hours_stop_lead,
)
from app.services import market_holidays
from app.services.instance_manager import (
    SYSTEM_STOP_AT_KEY,
    SYSTEM_STOP_ENDED_AT_KEY,
    SYSTEM_STOP_FROM_KEY,
    SYSTEM_STOP_MARKET_CLOSED,
    SYSTEM_STOP_REASON_KEY,
    SYSTEM_STOP_RUNTIME_LOST,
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


def _special_days():
    """표에 있는 특례일 전부 — (날짜, 이름, 개장분, 마감분)."""
    out = []
    for year, days in market_holidays._KR_SPECIAL.items():
        for iso, (name, open_min, close_min) in days.items():
            out.append((datetime.date.fromisoformat(iso), name, open_min, close_min))
    return out


ALL_SPECIAL_DAYS = _special_days()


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


def _engine_close(day):
    """엔진이 실제로 끝나는 시각 — 시간표를 글자로 베끼지 않는다."""
    c = TradingScheduler.MARKET_CLOSE
    return datetime.datetime(day.year, day.month, day.day, c.hour, c.minute, tzinfo=KST)


# ── ① 표가 말하는 것을 시험이 먼저 확인한다 ─────────────────────────────────

class TestTheTableItself:
    def test_there_is_at_least_one_special_day(self):
        assert ALL_SPECIAL_DAYS

    @pytest.mark.parametrize("day,name,o,c", ALL_SPECIAL_DAYS, ids=lambda v: str(v))
    def test_engine_ends_before_the_market_does(self, day, name, o, c):
        """★이 시험이 서는 전제★ 엔진 창(15:20)이 그 날 마감(16:30)보다 이르다.
        표가 바뀌어 그렇지 않게 되면 이 항목 자체를 다시 봐야 한다."""
        engine = TradingScheduler.MARKET_CLOSE
        assert engine.hour * 60 + engine.minute < c
        assert day.weekday() < 5


# ── ② 고객이 읽는 한 줄 ─────────────────────────────────────────────────────

class TestNoticeOnSpecialDays:
    @pytest.mark.parametrize("day,name,o,c", ALL_SPECIAL_DAYS, ids=lambda v: str(v))
    def test_it_does_not_say_the_market_was_closed(self, day, name, o, c):
        note = system_stop_notice(_stopped(_engine_close(day)))
        # ★아직 열려 있던 장을 「마감되었다」고 하지 않는다★
        assert "장이 마감되어" not in note
        assert "%d월 %d일은" % (day.month, day.day) in note
        assert name in note
        assert "%02d:%02d~%02d:%02d(KST)에 열렸습니다" % (
            o // 60, o % 60, c // 60, c % 60
        ) in note
        assert "장이 아직 열려 있는 동안" in note
        # 괄호가 고객 화면에 남지 않는다 — 조사는 받침으로 계산한다.
        assert "(으)로" not in note

    @pytest.mark.parametrize("day,name,o,c", ALL_SPECIAL_DAYS, ids=lambda v: str(v))
    def test_it_keeps_what_it_always_said(self, day, name, o, c):
        """머리말만 갈린다 — 정정 사실·서버 정상·시간표 한 줄은 그대로 있어야 한다."""
        note = system_stop_notice(_stopped(_engine_close(day)))
        assert note.startswith("고객님이 멈춘 것이 아닙니다 — ")
        assert "'중지' 로 정정했습니다" in note
        assert "서버는 정상입니다" in note
        assert ENGINE_WINDOW_LINE in note

    def test_the_date_is_the_day_it_ended_not_the_day_it_was_corrected(self):
        """정정은 그 뒤 아무 때나 난다 — 「오늘」이라고 하면 영업일을 수능일이라 한다."""
        day = ALL_SPECIAL_DAYS[0][0]
        note = system_stop_notice(_stopped(_engine_close(day)))
        assert "%d월 %d일은" % (day.month, day.day) in note
        assert "12월 2일" not in note

    def test_crypto_instance_is_not_told_its_exchange_closed(self):
        """업비트는 수능일에도 24시간 열려 있다 — 여기서 말하는 것은 국내 증시다."""
        day = ALL_SPECIAL_DAYS[0][0]
        inst = _stopped(_engine_close(day))
        inst.broker_type = "upbit"
        inst.asset_class = "crypto"
        note = system_stop_notice(inst)
        assert "장이 마감되어" not in note
        assert "국내 증시가" in note


# ── ③ 안 겪은 문제를 만들지 않는다 ──────────────────────────────────────────

class TestEverywhereElseIsUntouched:
    def test_ordinary_business_day_keeps_the_old_words(self):
        note = system_stop_notice(
            _stopped(datetime.datetime(2026, 11, 18, 15, 20, tzinfo=KST))
        )
        assert "장이 마감되어 매매 엔진이 오늘 몫을 마치고 스스로 종료한 것을" in note
        assert "수능" not in note

    @pytest.mark.parametrize("day,name,o,c", ALL_SPECIAL_DAYS, ids=lambda v: str(v))
    def test_after_the_special_close_the_old_words_are_true(self, day, name, o, c):
        """그 날 16:30 뒤에 끝났다면 장은 **정말로** 마감돼 있었다 — 그때는 종전 문구다."""
        after = datetime.datetime(
            day.year, day.month, day.day, (c + 30) // 60, (c + 30) % 60, tzinfo=KST
        )
        assert special_hours_stop_lead(after) is None
        note = system_stop_notice(_stopped(after))
        assert "장이 마감되어" in note

    @pytest.mark.parametrize("day,name,o,c", ALL_SPECIAL_DAYS, ids=lambda v: str(v))
    def test_before_the_special_open_says_nothing(self, day, name, o, c):
        """개장 «전» 에 「장이 아직 열려 있는 동안」이라고 하면 열리지도 않은 장이다."""
        before = datetime.datetime(
            day.year, day.month, day.day, (o - 30) // 60, (o - 30) % 60, tzinfo=KST
        )
        assert special_hours_stop_lead(before) is None

    def test_unknown_year_says_nothing(self):
        """달력이 모르는 해(2029~)를 수능일이라 말하면 지어내는 것이다."""
        assert market_holidays.special_hours("kr_stock", datetime.date(2029, 11, 15)) is None
        unknown = datetime.datetime(2029, 11, 15, 15, 20, tzinfo=KST)
        assert special_hours_stop_lead(unknown) is None

    def test_old_records_without_the_field_keep_the_old_words(self):
        note = system_stop_notice(_stopped(None))
        assert "장이 마감되어" in note
        assert "수능" not in note

    def test_garbage_in_the_field_is_not_guessed(self):
        inst = _stopped(None)
        inst.config[SYSTEM_STOP_ENDED_AT_KEY] = "수능날쯤"
        note = system_stop_notice(inst)
        assert "장이 마감되어" in note
        assert "수능" not in note

    def test_a_date_without_a_time_is_not_guessed(self):
        """`date` 만으로는 «몇 시에» 끝났는지 모른다 — 모르면 말하지 않는다(§178)."""
        assert special_hours_stop_lead(ALL_SPECIAL_DAYS[0][0]) is None

    def test_restart_branch_is_untouched(self):
        """서버 재시작 갈래에 수능 이야기를 붙이면 상관없는 말을 들이미는 것이다."""
        day = ALL_SPECIAL_DAYS[0][0]
        note = system_stop_notice(
            _stopped(_engine_close(day), reason=SYSTEM_STOP_RUNTIME_LOST)
        )
        assert "서버가 재시작되면서" in note
        assert "수능" not in note

    def test_holiday_branch_still_wins(self):
        """휴장일과 특례일이 겹칠 일은 없지만, 겹치면 「열리지 않았다」가 먼저다."""
        holiday = datetime.datetime(2026, 9, 24, 15, 20, tzinfo=KST)
        note = system_stop_notice(_stopped(holiday))
        assert "국내 증시가 휴장이었습니다" in note
        assert "장이 아직 열려 있는 동안" not in note
