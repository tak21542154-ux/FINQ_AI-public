# -*- coding: utf-8 -*-
"""수능일 15:20~16:30 — 열려 있는 장을 「마감됐다」고 말하던 자리.

★고객이 겪던 일(2026-09-17 · BACKLOG P00 ①-1ᵍ)★ 수능일(2026-11-19 목) KRX 정규장은
**10:00~16:30** 이다(`market_holidays._KR_SPECIAL` — `market_hours`·`venues`·
`realtime_quote_streamer` 가 이미 그 표를 쓴다). 그런데 인스턴스 엔진 시간표는
09:05~15:20 고정이라, 그 날 15:20 에 실행이 스스로 끝난다. 그 자리에서 쪽지가
「오늘 장이 마감되어 지금은 매매 엔진이 도는 시간이 아닙니다」라고 했다 —
**장은 한 시간 십 분을 더 연다.** 서버는 그 표를 들고 있으면서 그렇게 말했다(§178).

★이 시험이 규칙을 외우지 않는 자리★ 수능 날짜도 시간표도 여기 베껴 적지 않고
`market_holidays._KR_SPECIAL` 에서 가져온다 — 표에 새 해가 붙으면 같이 자란다.
"""
from datetime import date, datetime, timedelta

import pytest

from app.engine import scheduler as sch
from app.services import market_holidays

_CLOSED_LEAD = "오늘 장이 마감되어"
_NOTES = (sch.market_closed_pre_start_note, sch.market_closed_start_note)


def _special_days():
    """표가 아는 **평일** 특례일 전부 — `(날짜, 사유, 개장분, 마감분)`."""
    out = []
    for year, table in sorted(market_holidays._KR_SPECIAL.items()):
        for iso, (name, open_min, close_min) in sorted(table.items()):
            day = date.fromisoformat(iso)
            if day.weekday() < 5:
                out.append((day, name, open_min, close_min))
    return out


def _at(day: date, minutes: int) -> datetime:
    return datetime.combine(day, datetime.min.time()) + timedelta(minutes=minutes)


# ── 고쳐진 자리 — 엔진은 끝났는데 장은 아직 열려 있다 ────────────────────────

@pytest.mark.parametrize("day,name,open_min,close_min", _special_days())
def test_after_engine_close_but_market_still_open_does_not_say_market_closed(
    day, name, open_min, close_min
):
    engine_close = sch.TradingScheduler.MARKET_CLOSE
    at = _at(day, engine_close.hour * 60 + engine_close.minute + 10)
    assert at.hour * 60 + at.minute < close_min, "전제: 그 시각 장은 아직 열려 있다"
    for fn in _NOTES:
        note = fn(at)
        assert note is not None, f"{day}({name}) — 엔진은 끝나는데 아무 말도 안 한다"
        assert _CLOSED_LEAD not in note["note"], "열려 있는 장을 마감됐다고 말한다"
        assert name in note["note"]
        assert "장중입니다" in note["note"]


@pytest.mark.parametrize("day,name,open_min,close_min", _special_days())
def test_the_special_timetable_is_not_copied_by_hand(day, name, open_min, close_min):
    """「10:00~16:30」을 손으로 적지 않고 표에서 만든다 — 표가 바뀌면 문장도 바뀐다."""
    at = _at(day, close_min - 1)
    note = sch.market_closed_pre_start_note(at)
    assert note is not None
    assert f"{open_min // 60:02d}:{open_min % 60:02d}" in note["note"]
    assert f"{close_min // 60:02d}:{close_min % 60:02d}" in note["note"]


@pytest.mark.parametrize("day,name,open_min,close_min", _special_days())
def test_both_notes_share_the_same_lead(day, name, open_min, close_min):
    """「누르기 전」·「누른 뒤」가 같은 머리말로 시작한다 — 한 벌이라야 같이 늙는다."""
    at = _at(day, close_min - 30)
    pre = sch.market_closed_pre_start_note(at)["note"]
    pressed = sch.market_closed_start_note(at)["note"]
    head = pre.split(" — ")[0]
    assert head == pressed.split(" — ")[0]
    assert head.startswith("오늘은 ")


@pytest.mark.parametrize("day,name,open_min,close_min", _special_days())
def test_engine_window_line_still_rides_along(day, name, open_min, close_min):
    """엔진 시간표·계좌 종류 문장은 종전 그대로 실린다(한 벌이다)."""
    at = _at(day, close_min - 30)
    note = sch.market_closed_pre_start_note(at)["note"]
    assert sch.ENGINE_WINDOW_LINE in note


def test_csat_2026_is_the_case_that_prompted_this():
    """2026-11-19(목) 15:30 — 이 시험이 생긴 그 자리."""
    day = date(2026, 11, 19)
    assert day.weekday() < 5
    assert market_holidays.special_hours("kr_stock", day) is not None
    note = sch.market_closed_pre_start_note(datetime(2026, 11, 19, 15, 30))
    assert note is not None and _CLOSED_LEAD not in note["note"]
    assert "수능" in note["note"]


# ── 말하지 «않는» 자리 (§178 — 한 글자도 안 바뀐다) ──────────────────────────

@pytest.mark.parametrize("day,name,open_min,close_min", _special_days())
def test_after_the_special_close_the_old_lead_is_the_truth(day, name, open_min, close_min):
    """그 날 장까지 끝난 뒤(16:30~)에는 종전 머리말이 사실이다 — 되돌아간다."""
    for minutes in (close_min, close_min + 90):
        note = sch.market_closed_pre_start_note(_at(day, minutes))
        assert note is not None
        assert _CLOSED_LEAD in note["note"], "닫힌 뒤에는 닫혔다고 말해야 한다"
        assert "장중입니다" not in note["note"]


@pytest.mark.parametrize("day,name,open_min,close_min", _special_days())
def test_before_the_special_open_never_claims_the_session_is_open(day, name, open_min, close_min):
    """09:05~10:00 은 엔진은 도는데 장은 «아직» 안 열렸다.

    ★여기서 「지금도 장중」이라고 하면 고치려는 그 거짓말을 방향만 바꿔 되풀이한다★
    2026-09-17(①-1ᵍ) 에는 그 자리를 **침묵**으로 두었고, 무엇을 말할지는 ①-1ᵍ¹ 로
    미뤄 두었다. 이제는 말한다(`test_instance_pre_open_special_hours_note.py`) —
    다만 이 시험이 지키는 것은 **그때도 「장중」이라고는 하지 않는다**는 것이다.
    """
    engine_open = sch.TradingScheduler.MARKET_OPEN
    at = _at(day, engine_open.hour * 60 + engine_open.minute + 5)
    assert at.hour * 60 + at.minute < open_min, "전제: 아직 개장 전이다"
    for fn in _NOTES:
        note = fn(at)
        assert note is not None, "개장 전 55분을 다시 침묵으로 되돌리지 않는다"
        assert "장중입니다" not in note["note"]
        assert _CLOSED_LEAD not in note["note"], "열린 적 없는 장을 마감했다고 하지 않는다"


@pytest.mark.parametrize("day,name,open_min,close_min", _special_days())
def test_during_the_special_session_stays_silent(day, name, open_min, close_min):
    """장중이면서 엔진도 도는 자리(10:00~15:20)는 할 말이 없다 — 종전 그대로."""
    at = _at(day, open_min + 30)
    for fn in _NOTES:
        assert fn(at) is None


def test_ordinary_weekday_is_untouched():
    """특례일이 아닌 평일 15:30 — 종전 문장 그대로다."""
    ordinary = date(2026, 11, 18)
    assert market_holidays.special_hours("kr_stock", ordinary) is None
    note = sch.market_closed_pre_start_note(datetime(2026, 11, 18, 15, 30))
    assert note is not None and note["state"] == "after_close"
    assert _CLOSED_LEAD in note["note"]
    assert "수능" not in note["note"]


def test_weekend_is_untouched():
    """주말 머리말은 그대로다 — 특례표는 평일 이야기다."""
    note = sch.market_closed_pre_start_note(datetime(2026, 11, 21, 15, 30))
    assert note is not None and note["state"] == "closed"
    assert note["note"].startswith("주말에는")


def test_unknown_year_says_nothing_new():
    """달력이 모르는 해(2029~)는 종전 머리말 그대로 — 지어내지 않는다."""
    assert market_holidays.special_hours("kr_stock", date(2029, 11, 15)) is None
    note = sch.market_closed_pre_start_note(datetime(2029, 11, 15, 15, 30))
    assert note is not None and _CLOSED_LEAD in note["note"]


def test_state_is_unchanged_so_screens_do_not_branch():
    """`state` 는 종전 그대로 `after_close` 다 — PC·폰은 쪽지만 옮긴다."""
    note = sch.market_closed_pre_start_note(datetime(2026, 11, 19, 15, 30))
    assert note["state"] == "after_close"


def test_weekday_holidays_still_win():
    """휴장일 문장은 한 글자도 안 바뀐다(두 표가 겹치지 않는다)."""
    note = sch.market_closed_pre_start_note(datetime(2026, 9, 24, 20, 0))
    assert note is not None and "휴장입니다" in note["note"]
    assert "장중입니다" not in note["note"]
