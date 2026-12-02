# -*- coding: utf-8 -*-
"""수능일 **장후 시간외단일가**·**대체거래소** 시간표 회귀.

★고객이 겪던 것★ 앞선 회차(`b680bee9`)는 정규장만 옮겼다. 그래서 수능일에

  ㉠ 시세 스트리머가 **16:31~17:00** 을 '시간외 개장' 으로 보고 폴링했다.
     그 창은 시간외단일가가 아직 열리지 않은 창이다(그 날 단일가는 17:00 개시).
     체결이 한 건도 없는데 화면엔 굳은 값이 실시간처럼 흘렀다 — 휴장일에
     고쳤던 것과 **같은 종류의 거짓**이 수능일에 그대로 남아 있었다.
  ㉡ 넥스트레이드(NXT)·SOR 이 평소 표(08:00~20:00)를 그대로 썼다. 수능일
     NXT 프리마켓은 **아예 열리지 않는다.** 08:00~10:00 두 시간 동안 화면은
     '개장 중' 이라 말하고, `venue='nxt'|'auto'` 전략은 열리지도 않은 시장으로
     주문을 내보내 거절당한다(3연속이면 서킷브레이커로 전략 영구 정지).

㉡ 가 더 크다 — 두 시간이고, 주문이 실제로 나가는 경로다.

★반대 방향도 박는다★ 고치면서 열린 창을 없애면 그게 더 나쁘다.
  · NXT 마감은 그 날도 **20:00 그대로다**(애프터마켓은 개시만 순연). KRX 표
    (10:00~16:30)를 얹었다면 16:30~20:00 세 시간 반이 잘렸을 것이다.
  · 시간외단일가 마감도 **18:00 그대로다**. 정규장처럼 통째로 순연했다면
    18:00~19:00 에 닫힌 창을 열어 굳은 값을 흘렸을 것이다.
  · 평범한 평일·달력 없는 해는 **한 자리도 바뀌지 않는다**.
"""
from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone

import pytest

from app.core.venues import get_venue
from app.services.market_holidays import special_after_hours, special_hours
from app.services.realtime_quote_streamer import _kr_market_state

KST = timezone(timedelta(hours=9))

CSAT = ["2026-11-19", "2027-11-18"]      # 표가 아는 두 해
PLAIN = ["2026-11-12", "2027-11-11"]     # 각각 그 전주 목요일 (평범한 목요일)
UNKNOWN = "2028-11-16"                   # 달력 없는 해 — 예전 그대로여야 한다


def _at(day: str, hm: str) -> datetime:
    return datetime.strptime(f"{day} {hm}", "%Y-%m-%d %H:%M").replace(tzinfo=KST)


# ── ㉠ 스트리머: 거래 없는 창을 '시간외' 라 말하지 않는가 ────────────────────

@pytest.mark.parametrize("day", CSAT)
@pytest.mark.parametrize("hm", ["16:31", "16:35", "16:45", "16:59"])
def test_dead_window_after_regular_close_is_not_streamed(day, hm):
    """정규장 마감(16:30) 직후 ~ 단일가 개시(17:00) 전 — 폴링하면 안 된다.

    수정 전에는 여기가 전부 ``('after', True)`` 였다.
    """
    state, is_open, _ = _kr_market_state(_at(day, hm))
    assert (state, is_open) == ("closed", False)


@pytest.mark.parametrize("day", CSAT)
@pytest.mark.parametrize("hm", ["17:00", "17:01", "17:30", "17:59", "18:00"])
def test_shifted_single_price_window_is_streamed(day, hm):
    """그 날 시간외단일가는 17:00~18:00 — 열린 창은 반드시 흐른다."""
    state, is_open, reason = _kr_market_state(_at(day, hm))
    assert (state, is_open) == ("after", True)
    assert reason == "수능"


@pytest.mark.parametrize("day", CSAT)
@pytest.mark.parametrize("hm", ["18:01", "18:30", "19:00", "19:59"])
def test_single_price_close_does_not_move_to_1900(day, hm):
    """★마감은 18:00 그대로다★ 정규장처럼 통째로 밀었다면 여기가 열렸을 것이다."""
    state, is_open, _ = _kr_market_state(_at(day, hm))
    assert (state, is_open) == ("closed", False)


@pytest.mark.parametrize("day", CSAT)
@pytest.mark.parametrize("hm", ["10:00", "12:00", "15:35", "16:00", "16:30"])
def test_regular_session_still_wins_on_csat(day, hm):
    """앞 회차가 고친 정규장 10:00~16:30 은 그대로 살아 있는가."""
    state, is_open, _ = _kr_market_state(_at(day, hm))
    assert (state, is_open) == ("regular", True)


# ── 반대 방향: 평일·모르는 해는 한 자리도 바뀌지 않는다 ──────────────────────

@pytest.mark.parametrize("day", PLAIN + [UNKNOWN])
@pytest.mark.parametrize("hm,expect", [
    ("08:59", ("closed", False)),
    ("09:00", ("regular", True)),
    ("15:30", ("regular", True)),
    ("15:35", ("closed", False)),   # 장후 시간외종가 — 평소에도 흐르지 않는다
    ("16:00", ("after", True)),
    ("16:31", ("after", True)),     # ★평일 이 시각은 계속 열려 있어야 한다★
    ("17:00", ("after", True)),
    ("18:00", ("after", True)),
    ("18:01", ("closed", False)),
])
def test_ordinary_thursday_and_unknown_year_unchanged(day, hm, expect):
    state, is_open, _ = _kr_market_state(_at(day, hm))
    assert (state, is_open) == expect


def test_unknown_year_has_no_after_hours_table():
    """모르는 해는 ``None`` — 모른다고 창을 옮기지 않는다(§178)."""
    assert special_after_hours("kr_stock", date(2028, 11, 16)) is None
    assert special_hours("kr_nxt", date(2028, 11, 16)) is None


@pytest.mark.parametrize("day", PLAIN)
def test_plain_day_has_no_special_after_hours(day):
    assert special_after_hours("kr_stock", date.fromisoformat(day)) is None


@pytest.mark.parametrize("day", CSAT)
def test_after_hours_table_shifts_open_only(day):
    """표 자체가 '개시만 순연' 인가 — 17:00~18:00."""
    assert special_after_hours("kr_stock", date.fromisoformat(day)) == (
        "수능", 17 * 60, 18 * 60)


# ── ㉡ 대체거래소: 열리지 않은 프리마켓으로 주문을 내보내지 않는가 ───────────

@pytest.mark.parametrize("vid", ["nxt", "auto"])
@pytest.mark.parametrize("day", CSAT)
@pytest.mark.parametrize("hm", ["08:00", "08:30", "09:00", "09:59"])
def test_nxt_premarket_is_closed_on_csat(vid, day, hm):
    """수능일 NXT 프리마켓은 운영하지 않는다 — 수정 전에는 전부 '개장 중' 이었다."""
    v = get_venue(vid)
    assert v.is_open(_at(day, hm)) is False
    assert "수능" in (v.closed_reason(_at(day, hm)) or "")


@pytest.mark.parametrize("vid", ["nxt", "auto"])
@pytest.mark.parametrize("day", CSAT)
@pytest.mark.parametrize("hm", ["10:00", "13:00", "16:00", "16:31", "18:00", "19:59"])
def test_nxt_keeps_its_afternoon_and_evening_on_csat(vid, day, hm):
    """★열린 창을 없애지 않는다★ NXT 마감은 그 날도 20:00 이다.

    KRX 표(10:00~16:30)를 얹었다면 16:30~20:00 이 통째로 잘렸을 자리다.
    """
    assert get_venue(vid).is_open(_at(day, hm)) is True


@pytest.mark.parametrize("vid", ["nxt", "auto"])
@pytest.mark.parametrize("day", PLAIN + [UNKNOWN])
@pytest.mark.parametrize("hm", ["08:00", "08:30", "09:00", "19:59"])
def test_nxt_ordinary_day_unchanged(vid, day, hm):
    """평범한 목요일·모르는 해의 NXT 프리마켓은 그대로 열려 있다."""
    assert get_venue(vid).is_open(_at(day, hm)) is True


@pytest.mark.parametrize("day", CSAT)
def test_krx_window_untouched_by_nxt_change(day):
    """KRX 는 자기 표(10:00~16:30)를 그대로 쓴다 — NXT 표에 물들지 않는다."""
    v = get_venue("krx")
    assert v.hours_on(date.fromisoformat(day)) == (time(10, 0), time(16, 30), "수능")
    assert v.is_open(_at(day, "16:00")) is True
    assert v.is_open(_at(day, "17:00")) is False


@pytest.mark.parametrize("vid", ["nxt", "auto"])
@pytest.mark.parametrize("day", CSAT)
def test_nxt_window_on_csat_is_10_to_20(vid, day):
    assert get_venue(vid).hours_on(date.fromisoformat(day)) == (
        time(10, 0), time(20, 0), "수능")
