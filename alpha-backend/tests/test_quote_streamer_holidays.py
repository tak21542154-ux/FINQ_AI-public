# -*- coding: utf-8 -*-
"""실시간 시세 스트리머가 휴장일·수능일 시간표를 아는가.

★회귀는 '날짜'가 아니라 '고객 화면의 시세가 거짓말하지 않는가'로 고정한다★
`_kr_market_state` 의 `is_open` 이 `_run_poll_session` 의 폴링을 켜고 끈다.
False 면 30초마다 잠만 자고 `quote` 를 한 건도 보내지 않는다 — 데스크톱
`useBackendWS` 는 그 `quote` 로 선택 종목의 현재가를 갱신하므로, 이 판정이
틀리면 고객이 보는 가격이 멈추거나 굳은 값이 실시간처럼 흐른다.

수정 전 실측(2026-08-27):
  2026-09-24 10:00 추석 연휴  regular/True   ← 종일 폴링, 전일 값이 실시간처럼
  2026-11-19 15:35 수능일     closed/False   ← ★열려 있는 정규장인데 시세가 끊긴다★
  2026-11-19 09:30 수능일     regular/True   ← 아직 열리지 않았다
  2026-11-19 16:00 수능일     after/True     ← 정규장인데 '시간외' 라고 말한다

수능일 15:30~16:00 이 이 파일의 중심 회귀다 — 같은 시각 예약매매 엔진은
그 장에 주문을 낸다(`9b297b8b`). 주문은 나가는데 화면 가격만 멈춰 있었다.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from app.services.realtime_quote_streamer import _kr_market_state

KST = timezone(timedelta(hours=9))

CSAT = ["2026-11-19", "2027-11-18"]          # market_holidays._KR_SPECIAL 이 아는 두 해
KR_HOLIDAYS = [
    ("2026-09-24", "추석 연휴"),
    ("2026-09-25", "추석"),
    ("2026-10-09", "한글날"),
    ("2026-12-31", "연말 폐장일"),
    ("2026-06-03", "지방선거일"),
    ("2027-02-08", "설날 연휴"),
]


def _at(s: str) -> datetime:
    return datetime.strptime(s, "%Y-%m-%d %H:%M").replace(tzinfo=KST)


# ── 수능일: 열려 있는 장에서 시세를 끊지 않는가 (가장 큰 손실) ─────────────

@pytest.mark.parametrize("day", CSAT)
@pytest.mark.parametrize("hhmm", ["15:31", "15:35", "15:59", "16:00", "16:29", "16:30"])
def test_csat_late_session_keeps_streaming(day: str, hhmm: str) -> None:
    """수능일 15:30~16:30 은 **실제로 열린 정규장**이다 — 시세가 흘러야 한다."""
    state, is_open, reason = _kr_market_state(_at(f"{day} {hhmm}"))
    assert is_open is True, f"{day} {hhmm}: 열린 장인데 시세 폴링이 멈춘다"
    assert state == "regular", f"{day} {hhmm}: 정규장인데 state={state}"
    assert reason == "수능"


@pytest.mark.parametrize("day", CSAT)
@pytest.mark.parametrize("hhmm", ["09:00", "09:30", "09:59"])
def test_csat_before_delayed_open_is_closed(day: str, hhmm: str) -> None:
    """수능일 09:00~10:00 은 아직 열리지 않았다 — 굳은 값을 흘리지 않는다."""
    state, is_open, reason = _kr_market_state(_at(f"{day} {hhmm}"))
    assert (state, is_open) == ("closed", False)
    assert reason == "수능"


@pytest.mark.parametrize("day", CSAT)
def test_csat_opens_at_ten(day: str) -> None:
    state, is_open, _ = _kr_market_state(_at(f"{day} 10:00"))
    assert (state, is_open) == ("regular", True)


@pytest.mark.parametrize("day", CSAT)
def test_csat_after_hours_window_moves_to_seventeen(day: str) -> None:
    """정규장이 밀린 날 시간외단일가 창도 옮겨진다 — 17:00~18:00.

    16:00 을 '시간외' 라고 부르면 화면이 열린 정규장을 시간외로 표시한다.

    ★이 테스트는 한 번 뒤집혔다★ 처음에는 "창 자체는 옮기지 않는다(표에 없는
    것을 지어내지 않는다)" 로 박혀 있어 16:31 을 ``after`` 로 요구했다. 그 뒤
    출처 두 곳에서 그 날 장종료후 시간외시장이 **16:40 개시 · 18:00 종료**
    (=단일가 17:00~18:00)임이 확인돼(`market_holidays._KR_SPECIAL_AFTER`)
    사실 쪽으로 뒤집는다. 16:31~17:00 은 체결이 한 건도 없는 창이라, 그때
    폴링하면 굳은 값이 실시간처럼 흘렀다 — 휴장일에 고쳤던 것과 같은 거짓이다.
    """
    assert _kr_market_state(_at(f"{day} 16:00"))[0] == "regular"
    assert _kr_market_state(_at(f"{day} 16:31"))[:2] == ("closed", False)
    assert _kr_market_state(_at(f"{day} 17:00"))[:2] == ("after", True)
    assert _kr_market_state(_at(f"{day} 18:00"))[:2] == ("after", True)
    # ★마감은 18:00 그대로다★ 통째로 순연했다면 여기가 열렸을 자리다.
    assert _kr_market_state(_at(f"{day} 18:30"))[:2] == ("closed", False)


# ── 휴장일: 닫힌 장에서 굳은 값을 실시간처럼 흘리지 않는가 ──────────────────

@pytest.mark.parametrize("day,name", KR_HOLIDAYS)
@pytest.mark.parametrize("hhmm", ["09:30", "11:00", "13:30", "15:00"])
def test_holiday_regular_hours_do_not_stream(day: str, name: str, hhmm: str) -> None:
    state, is_open, reason = _kr_market_state(_at(f"{day} {hhmm}"))
    assert (state, is_open) == ("closed", False), f"{day} {hhmm}: 휴장인데 폴링이 돈다"
    assert reason == name


@pytest.mark.parametrize("day,name", KR_HOLIDAYS)
def test_holiday_after_hours_do_not_stream(day: str, name: str) -> None:
    """휴장일은 시간외도 없다 — 16:00~18:00 창에도 걸리면 안 된다."""
    state, is_open, reason = _kr_market_state(_at(f"{day} 16:30"))
    assert (state, is_open) == ("closed", False)
    assert reason == name


def test_closed_reason_is_reported_for_weekend() -> None:
    """'시세가 없다' 가 휴장 때문인지 연결 때문인지 화면이 구분할 수 있어야 한다."""
    assert _kr_market_state(_at("2026-08-29 10:00")) == ("closed", False, "주말")
    assert _kr_market_state(_at("2026-08-30 10:00")) == ("closed", False, "주말")


# ── 반대 방향: 평범한 날을 막지 않는가 ────────────────────────────────────

@pytest.mark.parametrize("hhmm,expected", [
    ("08:59", ("closed", False)),
    ("09:00", ("regular", True)),
    ("12:00", ("regular", True)),
    ("15:30", ("regular", True)),
    ("15:35", ("closed", False)),
    ("16:00", ("after", True)),
    ("18:00", ("after", True)),
    ("18:01", ("closed", False)),
])
def test_ordinary_weekday_unchanged(hhmm: str, expected: tuple) -> None:
    """평범한 목요일(2026-08-27)의 시간표는 한 분도 바뀌지 않았다."""
    state, is_open, reason = _kr_market_state(_at(f"2026-08-27 {hhmm}"))
    assert (state, is_open) == expected
    assert reason is None


@pytest.mark.parametrize("hhmm", ["09:30", "13:00", "15:00"])
def test_unknown_year_is_not_blocked(hhmm: str) -> None:
    """★모르는 해는 예전 그대로 흘린다(§178)★

    달력이 없는 2028년에 시세를 끄면, 실제로 열린 장을 고객이 못 본다.
    모른다고 막는 것은 방향이 반대다.
    """
    state, is_open, reason = _kr_market_state(_at(f"2028-09-25 {hhmm}"))
    assert (state, is_open) == ("regular", True)
    assert reason is None


def test_calendar_year_does_not_over_close_business_days() -> None:
    """2026년 평일 중 폴링이 도는 날이 230~250일 — 과하게 막지 않는다."""
    from datetime import date, timedelta as td
    d, opened = date(2026, 1, 1), 0
    while d.year == 2026:
        if _kr_market_state(_at(f"{d.isoformat()} 11:00"))[1]:
            opened += 1
        d += td(days=1)
    assert 230 <= opened <= 250, f"2026 폴링 개장일 {opened}일"
