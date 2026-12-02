# -*- coding: utf-8 -*-
"""수능일 국내 정규장 — 10:00~16:30 으로 1시간씩 순연된다.

★회귀를 '날짜'가 아니라 '고객이 무엇을 잃는가'로 고정한다★
고치기 전 `_KR_OPEN/_KR_CLOSE` 는 09:00~15:30 으로 못박혀 있어 피해가 양쪽이었다.

  ㉠ 09:00~10:00 — 닫힌 장을 '정규장' 이라고 말했다. 예약매매 엔진은 30초 폴링이라
     조건이 이미 성립한 전략 하나가 그 한 시간에 **120번** 주문을 내고 전부
     거절당한다. 3연속이면 서킷브레이커로 전략이 **영구 정지**되고(자동 재개 없음)
     화면에 남는 사유는 '고장' 이다.
  ㉡ 15:30~16:30 — **실제로 열린 장을 막았다.** 시장가는 거부되고 지정가는 예약으로
     밀린다. 고객이 접수되는 주문을 한 시간 잃는다. ㉡ 가 더 나쁘다.

출처(두 곳 이상 대조, `market_holidays._KR_SPECIAL` 상단에 URL):
  · 수능 시행일 — 교육부 보도자료(2027학년도 2026-11-19 / 2028학년도 2027-11-18)
  · 거래시간 1시간 순연 — 한국거래소 공지를 전한 보도 2건
"""
from datetime import datetime, timedelta, timezone

import pytest

from app.services import market_holidays, market_hours

#: ★이 픽스처를 끄지 않으면 검증 대상이 덮어써져 항상 통과한다★
#: `conftest._assume_market_open` 이 `session`/`is_open` 을 '항상 장중' 으로 바꾼다.
pytestmark = pytest.mark.real_market_hours

KST = timezone(timedelta(hours=9))

#: 2027학년도 · 2028학년도 수능일. 둘 다 목요일이다.
CSAT_DAYS = [(2026, 11, 19), (2027, 11, 18)]


def _kst(y, mo, d, h, mi=0):
    return datetime(y, mo, d, h, mi, tzinfo=KST)


@pytest.mark.parametrize("y,mo,d", CSAT_DAYS)
def test_수능일은_평일이고_휴장일이_아니다(y, mo, d):
    """★휴장으로 적으면 통째로 막힌다★ 그 날 장은 열린다 — 시간만 옮겨진다."""
    assert _kst(y, mo, d, 12).weekday() == 3          # 목요일
    assert market_holidays.is_holiday("kr_stock", f"{y}-{mo:02d}-{d:02d}") is False


@pytest.mark.parametrize("y,mo,d", CSAT_DAYS)
def test_수능일_표는_10시_개장_16시반_마감이다(y, mo, d):
    assert market_holidays.special_hours(
        "kr_stock", f"{y}-{mo:02d}-{d:02d}") == ("수능", 10 * 60, 16 * 60 + 30)


# ── ㉠ 열리지 않은 한 시간에 주문을 내보내지 않는다 ────────────────────────

@pytest.mark.parametrize("y,mo,d", CSAT_DAYS)
@pytest.mark.parametrize("h,mi", [(9, 0), (9, 30), (9, 59)])
def test_수능일_9시대는_아직_닫혀_있다(y, mo, d, h, mi):
    sess = market_hours.session("kr_stock", _kst(y, mo, d, h, mi))
    assert sess.is_open is False
    # 왜 닫혔는지 말해야 고객이 계좌 고장으로 오해하지 않는다(§178).
    assert "수능" in sess.label and "10:00" in sess.label


@pytest.mark.parametrize("y,mo,d", CSAT_DAYS)
def test_수능일_개장전_다음개장은_그날_10시다(y, mo, d):
    sess = market_hours.session("kr_stock", _kst(y, mo, d, 9, 20))
    assert sess.next_open == _kst(y, mo, d, 10, 0)
    # 예약(지정가)의 유효기간이 **그 날** 이어야 한다. 밀리면 만료로 사라진다.
    assert market_hours.trading_date("kr_stock", _kst(y, mo, d, 9, 20)) == \
        f"{y}-{mo:02d}-{d:02d}"


# ── ㉡ 실제로 열린 한 시간을 막지 않는다 (더 나쁜 쪽) ──────────────────────

@pytest.mark.parametrize("y,mo,d", CSAT_DAYS)
@pytest.mark.parametrize("h,mi", [(10, 0), (13, 0), (15, 29), (15, 31), (16, 0), (16, 30)])
def test_수능일_10시부터_16시반까지_열려_있다(y, mo, d, h, mi):
    sess = market_hours.session("kr_stock", _kst(y, mo, d, h, mi))
    assert sess.is_open is True, f"{h:02d}:{mi:02d} 를 막으면 접수되는 주문을 잃는다"
    assert market_hours.is_open("kr_stock", _kst(y, mo, d, h, mi)) is True


@pytest.mark.parametrize("y,mo,d", CSAT_DAYS)
def test_수능일_장중에는_늦은_마감을_미리_알려준다(y, mo, d):
    """마감 뒤에 알려주면 늦다 — 열려 있는 동안 16:30 을 말한다."""
    sess = market_hours.session("kr_stock", _kst(y, mo, d, 11, 0))
    assert "수능" in sess.label and "16:30" in sess.label
    assert "10:00~16:30" in sess.schedule


@pytest.mark.parametrize("y,mo,d", CSAT_DAYS)
def test_수능일_16시반_이후는_사유와_함께_닫힌다(y, mo, d):
    sess = market_hours.session("kr_stock", _kst(y, mo, d, 16, 40))
    assert sess.is_open is False
    # '장 마감' 만 있으면 평소 15:30 에 닫힌 줄 안다.
    assert "수능" in sess.label and "16:30" in sess.label
    assert sess.next_open == _kst(y, mo, d + 1, 9, 0)


# ── 전날 저녁에 넣는 예약은 수능일 10:00 을 가리켜야 한다 ──────────────────

@pytest.mark.parametrize("y,mo,d", CSAT_DAYS)
def test_전날_장_마감후_다음개장은_수능일_10시다(y, mo, d):
    sess = market_hours.session("kr_stock", _kst(y, mo, d - 1, 18, 0))
    assert sess.next_open == _kst(y, mo, d, 10, 0)
    assert "10:00" in sess.label
    # 시간표 설명도 **다음 개장일** 것을 보여준다.
    assert "10:00~16:30" in sess.schedule
    assert market_hours.trading_date("kr_stock", _kst(y, mo, d - 1, 18, 0)) == \
        f"{y}-{mo:02d}-{d:02d}"


# ── 다른 날을 건드리지 않는다 ─────────────────────────────────────────────

@pytest.mark.parametrize("h,mi,expected", [
    (8, 59, False), (9, 0, True), (15, 30, True), (15, 31, False),
])
def test_보통_평일은_그대로_9시_15시반이다(h, mi, expected):
    # 2026-11-18(수) — 수능 전날, 평범한 영업일.
    assert market_hours.session("kr_stock", _kst(2026, 11, 18, h, mi)).is_open is expected


def test_달력이_없는_해는_수능일을_모른다고_본다():
    """★모른다고 영업시간을 옮기지 않는다★ 09:00 에 열린 것으로 본다.

    표에 없는 해에 10:00 개장으로 자르면 매년 한 시간을 없애는 셈이다.
    """
    assert market_holidays.special_hours("kr_stock", "2031-11-20") is None
    assert market_hours.session("kr_stock", _kst(2031, 11, 20, 9, 30)).is_open is True


def test_수능일_표에_담긴_날은_모두_휴장일이_아니다():
    """휴장일을 시간변경일로 적으면 쉬는 날에 '정규장' 이 뜬다."""
    for year, days in market_holidays._KR_SPECIAL.items():
        for iso, val in days.items():
            assert not market_holidays.is_holiday("kr_stock", iso), iso
            assert val[1] < val[2], iso          # 개장 < 마감
            assert datetime.fromisoformat(iso).weekday() < 5, iso

# ── 장후 시간외단일가 창 — ⟪그 날만 다른 회⟫ 를 응답에 싣는가 ────────────────
#
# ★고객이 겪던 일★ 그 창을 아는 곳이 **PC 상태바뿐**이었다(16:00~18:00 하드코딩).
# 수능일 정규장은 16:30 에 닫히고 시간외단일가는 17:00 에 열리므로,
# **16:30~17:00 · 어느 장도 열려 있지 않은 30분** 에 상태바가 「시간외」 를 붉게
# 적었다. 그 배지를 읽은 고객은 주문을 넣고 접수되기를 기다린다.
# ⟹ 서버가 그 날의 창을 말해 주고 화면은 평소 창만 기본값으로 갖는다.

@pytest.mark.parametrize("y,mo,d", CSAT_DAYS)
def test_수능일_응답은_시간외단일가_창을_17시_18시로_말한다(y, mo, d):
    sess = market_hours.session("kr_stock", _kst(y, mo, d, 16, 45))
    assert sess.after_hours_today == {"open": "17:00", "close": "18:00", "reason": "수능"}
    assert sess.as_dict()["after_hours_today"] == sess.after_hours_today


@pytest.mark.parametrize("y,mo,d", CSAT_DAYS)
@pytest.mark.parametrize("h,mi", [(9, 30), (12, 0), (16, 0), (16, 45), (17, 30), (20, 0)])
def test_수능일에는_하루_내내_같은_창을_말한다(y, mo, d, h, mi):
    """★장중이든 마감 뒤든 ⟪오늘⟫ 의 창이다★ 다음 개장일 것으로 갈아 끼우면
    16:30~17:00 에 또 평소 창을 쓰게 된다 — 고치려던 바로 그 30분이다."""
    sess = market_hours.session("kr_stock", _kst(y, mo, d, h, mi))
    assert sess.after_hours_today == {"open": "17:00", "close": "18:00", "reason": "수능"}


def test_보통_평일은_창을_말하지_않는다():
    """★평소와 같은 날은 ``None`` 이다★ 화면이 평소 창(16:00~18:00)을 그대로 쓴다.

    여기서 값을 실어 보내면 ⟪그 날만 다르다⟫ 는 신호가 뜻을 잃는다.
    """
    # 2026-11-18(수) — 수능 전날, 평범한 영업일.
    assert market_hours.session("kr_stock", _kst(2026, 11, 18, 16, 45)).after_hours_today is None


def test_수능_전날_저녁에도_내일_창을_미리_말하지_않는다():
    """이 칸을 읽는 자리는 「**지금** 시간외단일가인가」 를 가린다 — 내일 창을
    주면 수능 전날 16:00~17:00 에 「시간외」 가 사라진다(그 날은 열려 있다)."""
    assert market_hours.session("kr_stock", _kst(2026, 11, 18, 19, 0)).after_hours_today is None


@pytest.mark.parametrize("market", ["kr_futures", "kr_options"])
@pytest.mark.parametrize("y,mo,d", CSAT_DAYS)
def test_파생에는_시간외단일가_창이_없다(market, y, mo, d):
    """★없는 창을 열어 주지 않는다★ `market_holidays._AFTER_TABLE` 은 `kr_stock`
    하나만 담고, 이 모듈도 파생의 시간외단일가를 다루지 않는다(§178)."""
    assert market_hours.session(market, _kst(y, mo, d, 16, 45)).after_hours_today is None


def test_휴장일에는_창을_말하지_않는다():
    """통째로 쉬는 날에는 시간외단일가도 없다 — 표에 그 날이 없어 ``None`` 이다."""
    assert market_holidays.is_holiday("kr_stock", "2026-01-01") is True
    assert market_hours.session("kr_stock", _kst(2026, 1, 1, 16, 45)).after_hours_today is None


def test_달력이_없는_해는_창도_모른다고_본다():
    """★모른다고 창을 잘라 내지 않는다★ ``None`` 이면 화면이 평소 창을 쓴다 —
    실제로 접수되는 시간외 주문을 없애는 쪽이 더 나쁘다."""
    assert market_holidays.special_after_hours("kr_stock", "2031-11-20") is None
    assert market_hours.session("kr_stock", _kst(2031, 11, 20, 16, 45)).after_hours_today is None


def test_시간외_특례표의_날은_모두_수능일_표에도_있다():
    """두 표가 갈라지면 ⟪정규장은 밀렸는데 시간외는 평소⟫ 같은 날이 생긴다."""
    for year, days in market_holidays._KR_SPECIAL_AFTER.items():
        for iso, val in days.items():
            assert iso in market_holidays._KR_SPECIAL.get(year, {}), iso
            assert val[1] < val[2], iso           # 개시 < 종료
            # ★정규장 마감보다 늦게 시작한다★ 겹치면 두 장이 동시에 열린 셈이다.
            assert val[1] >= market_holidays._KR_SPECIAL[year][iso][2], iso
