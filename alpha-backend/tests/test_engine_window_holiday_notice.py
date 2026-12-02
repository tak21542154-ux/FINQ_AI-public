# -*- coding: utf-8 -*-
"""평일 공휴일에 [▶ 시작] 을 누르는 고객에게 «국내 증시가 쉰다» 고 말하는가.

★고객이 겪던 일(2026-09-17 · BACKLOG P00 ①-1ᶠ)★ 추석(2026-09-24·25)은 목·금이다.
`TradingScheduler.get_market_state` 는 `weekday() >= 5` 만 보므로 그날 09:05~15:20 은
`TRADING` 이고, 엔진은 평일처럼 돈다. 그래서 「누르기 전」·「누른 뒤」 두 쪽지가
**한 글자도 말하지 않았다** — 고객은 초록 ✓ 「인스턴스를 시작했습니다」만 보고
하루 종일 '가동중' 을 지켜본다. 국내 증시는 닫혀 있어 국내주식은 한 건도 체결되지
않는데, 서버는 그것을 `market_holidays` 로 **알고 있으면서** 말하지 않았다(§178).

★이 시험이 규칙을 외우지 않는 자리★ 휴장일 목록은 여기에 베껴 적지 않고
`market_holidays` 표에서 가져온다 — 표가 늘어도 이 시험이 같이 자란다.
"""
from datetime import date, datetime, timedelta

import pytest

from app.engine import scheduler as sch
from app.services import market_holidays


def _weekday_holidays(year: int):
    """그 해의 **평일** 국내 휴장일. 주말과 겹친 날은 제 머리말이 따로 있다."""
    return [
        (date.fromisoformat(d), name)
        for d, name in sorted(market_holidays._KR[year].items())
        if date.fromisoformat(d).weekday() < 5
    ]


# ── 장중(그동안 침묵하던 자리) ────────────────────────────────────────────────

@pytest.mark.parametrize("day,name", _weekday_holidays(2026))
def test_every_weekday_holiday_speaks_during_market_hours(day, name):
    at = datetime.combine(day, datetime.min.time()) + timedelta(hours=10)
    note = sch.market_closed_pre_start_note(at)
    assert note is not None, f"{day}({name}) 장중에 아무 말도 하지 않는다"
    assert note["state"] == "holiday"
    assert name in note["note"]
    assert "국내 증시가 휴장입니다" in note["note"]


def test_chuseok_2026_is_the_case_that_prompted_this():
    """추석 목·금 — 실사용자가 돈을 낸 뒤 처음 맞는 평일 연휴다."""
    for day in (date(2026, 9, 24), date(2026, 9, 25)):
        assert day.weekday() < 5
        at = datetime.combine(day, datetime.min.time()) + timedelta(hours=10)
        for fn in (sch.market_closed_pre_start_note, sch.market_closed_start_note):
            note = fn(at)
            assert note is not None and note["state"] == "holiday"


def test_before_open_on_a_holiday_also_speaks():
    """08:00 에 열어도 같다 — 그날은 09:05 에 열리지 않는다."""
    note = sch.market_closed_pre_start_note(datetime(2026, 9, 24, 8, 0))
    assert note is not None and note["state"] == "holiday"


# ── 말하지 «않는» 자리 (§178 — 한 글자도 안 바뀐다) ──────────────────────────

def test_ordinary_trading_day_is_still_silent():
    """장중 침묵은 그대로다 — 2026-09-17(목)은 휴장일이 아니다."""
    assert market_holidays.holiday_name("kr_stock", date(2026, 9, 17)) is None
    assert sch.market_closed_pre_start_note(datetime(2026, 9, 17, 10, 0)) is None
    assert sch.market_closed_start_note(datetime(2026, 9, 17, 8, 0)) is None


def test_unknown_year_says_nothing():
    """달력이 모르는 해는 지어내지 않는다 — 영업일을 휴장이라고 하면 고객이 논다."""
    assert not market_holidays.covers("kr_stock", 2029)
    assert sch.market_closed_pre_start_note(datetime(2029, 1, 1, 10, 0)) is None


def test_weekend_keeps_its_own_lead_even_inside_a_holiday_stretch():
    """2027-09-18(토)은 추석 연휴다. 그래도 고객이 다음에 할 일은 「월요일」이다."""
    note = sch.market_closed_pre_start_note(datetime(2027, 9, 18, 10, 0))
    assert note["state"] == "closed"
    assert note["note"].startswith("주말에는")


def test_1520_sharp_on_a_holiday_is_not_after_close():
    """15:20 정각은 스케줄러가 아직 TRADING 으로 친다 — 앞질러 말하지 않는다."""
    note = sch.market_closed_pre_start_note(datetime(2026, 9, 24, 15, 20))
    assert note["state"] == "holiday"


# ── 휴장일 저녁 — 머리말만 갈고 나머지는 종전 그대로 ─────────────────────────

def test_holiday_evening_does_not_say_the_market_closed_today():
    """열린 적 없는 장을 「오늘 장이 마감되어」라고 하지 않는다."""
    note = sch.market_closed_pre_start_note(datetime(2026, 9, 24, 20, 0))
    assert note["state"] == "after_close"
    assert "오늘 장이 마감되어" not in note["note"]
    assert note["note"].startswith("오늘은 추석 연휴로 국내 증시가 휴장입니다")
    # 꼬리는 한 글자도 안 바뀐다 — 그 시간대에는 실제로 첫 바퀴에 끝난다.
    assert sch._CLOSED_TAIL_BEFORE in note["note"]


def test_ordinary_evening_wording_is_untouched():
    note = sch.market_closed_pre_start_note(datetime(2026, 9, 17, 20, 0))
    assert note["note"].startswith("오늘 장이 마감되어")


# ── 한 벌인가 ────────────────────────────────────────────────────────────────

def test_holiday_note_carries_the_shared_timetable_line():
    """세 곳이 같은 글자를 쓰는 `ENGINE_WINDOW_LINE` 을 휴장일 쪽지도 그대로 싣는다."""
    note = sch.market_closed_pre_start_note(datetime(2026, 9, 24, 10, 0))
    assert sch.ENGINE_WINDOW_LINE in note["note"]


def test_pressed_and_before_differ_only_in_tense():
    at = datetime(2026, 9, 24, 10, 0)
    head = "오늘은 추석 연휴로 국내 증시가 휴장입니다 — " + sch.ENGINE_WINDOW_LINE
    assert sch.market_closed_start_note(at)["note"].startswith(head)
    assert sch.market_closed_pre_start_note(at)["note"].startswith(head)
    assert "방금 켠 실행은" in sch.market_closed_start_note(at)["note"]
    assert "지금 [시작] 을 눌러도" in sch.market_closed_pre_start_note(at)["note"]


def test_closing_time_in_the_note_comes_from_the_constant_not_from_hand():
    """15:20 을 손으로 적지 않는다 — 상수가 바뀌면 문장도 같이 바뀐다."""
    note = sch.market_closed_pre_start_note(datetime(2026, 9, 24, 10, 0))["note"]
    assert sch.TradingScheduler.MARKET_CLOSE.strftime("%H:%M") in note


# ── 하지 «않는» 말 (§178) ────────────────────────────────────────────────────

def test_does_not_claim_the_crypto_exchange_is_closed():
    """닫힌 것은 국내 증시다. 업비트는 추석에도 열려 있다."""
    note = sch.market_closed_pre_start_note(datetime(2026, 9, 24, 10, 0))["note"]
    assert "거래소가 휴장" not in note and "거래소가 마감" not in note


def test_does_not_say_the_run_ends_soon_on_a_holiday_daytime():
    """장중 휴장일에는 루프가 끝나지 않는다 — 「곧 스스로 끝나고」는 거짓이다."""
    note = sch.market_closed_pre_start_note(datetime(2026, 9, 24, 10, 0))["note"]
    assert "곧 스스로 끝나고" not in note
    assert "오늘 15:20(KST)까지" in note


def test_does_not_mention_a_server_restart():
    note = sch.market_closed_start_note(datetime(2026, 9, 24, 10, 0))["note"]
    assert "재시작" not in note


def test_tells_the_customer_the_scheduled_strategy_will_be_paused():
    """고객의 실손해는 그 한 번이다 — 말하지 않으면 다음 날 전략이 꺼진 채로 있다."""
    note = sch.market_closed_pre_start_note(datetime(2026, 9, 24, 10, 0))["note"]
    assert "예약매매 전략도 함께 일시정지" in note
    assert "자동으로 재개되지 않습니다" in note


# ── 조사 ─────────────────────────────────────────────────────────────────────

@pytest.mark.parametrize("name,expected", [
    ("추석 연휴", "추석 연휴로"),
    ("추석", "추석으로"),
    ("신정", "신정으로"),
    ("한글날", "한글날로"),
    ("어린이날", "어린이날로"),
    ("제헌절", "제헌절로"),
    ("삼일절 대체공휴일", "삼일절 대체공휴일로"),
])
def test_particle_matches_the_final_consonant(name, expected):
    """「(으)로」 괄호가 고객 화면에 그대로 남지 않게 한다."""
    assert name + sch._ro(name) == expected


@pytest.mark.parametrize("year", [2026, 2027])
def test_no_parenthesised_particle_leaks_for_any_known_holiday(year):
    for day, name in _weekday_holidays(year):
        at = datetime.combine(day, datetime.min.time()) + timedelta(hours=10)
        assert "(으)로" not in sch.market_closed_pre_start_note(at)["note"]
