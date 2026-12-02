"""종가매수·종가매도가 **휴장일에 발동하지 않는가**.

★고정하는 것은 '날짜' 가 아니라 '고객이 열리지도 않은 장에서 체결당하지
않는가' 다★ 종가매수/매도는 조건이 아니라 **시각으로 발동한다.** 15:20 이
되면 무조건 시장가가 나간다. 두 판정이 주말만 걸렀고 휴장일은 걸러지지
않아, 추석 연휴 목요일 15:20 에 `sell_at_close` 를 켠 고객의 포지션이
**연휴 전 마지막 값**으로 '종가 청산' 되게 되어 있었다.

수정 전 실측(전부 True — 즉 발동):
    2026-09-24(목) 추석 연휴 / 2026-09-25(금) 추석 / 2026-10-09(금) 한글날
    2026-12-31(목) 연말 폐장일 / 2027-02-08(월) 설날 연휴 / 2026-06-03(수) 지방선거일

★반대 방향도 같이 고정한다★ 영업일을 막으면 고객이 그날 매매를 통째로 잃는다.
평범한 평일·연휴 직후 첫 영업일·달력이 없는 해(2028)에서는 **반드시 발동해야**
한다.
"""
from datetime import datetime, timezone, timedelta

import pytest

import app.engine.scheduled_strategy_engine as E

_KST = timezone(timedelta(hours=9))


@pytest.fixture
def at_kst(monkeypatch):
    """엔진이 보는 '지금' 을 KST 시각으로 고정한다."""
    real = E.datetime

    def _set(dt_kst: datetime):
        class _FakeDT(real):
            @classmethod
            def now(cls, tz=None):
                return dt_kst.astimezone(tz) if tz else dt_kst

        monkeypatch.setattr(E, "datetime", _FakeDT)

    return _set


# (설명, KST 시각, 기대 사유 일부)
KR_HOLIDAYS_AT_CLOSE = [
    ("추석 연휴 목요일", datetime(2026, 9, 24, 15, 25, tzinfo=_KST), "추석"),
    ("추석 금요일", datetime(2026, 9, 25, 15, 25, tzinfo=_KST), "추석"),
    ("한글날", datetime(2026, 10, 9, 15, 25, tzinfo=_KST), "한글날"),
    ("연말 폐장일", datetime(2026, 12, 31, 15, 25, tzinfo=_KST), "폐장"),
    ("설날 연휴(2027)", datetime(2027, 2, 8, 15, 25, tzinfo=_KST), "설날"),
    ("지방선거 임시공휴일", datetime(2026, 6, 3, 15, 25, tzinfo=_KST), "선거"),
]

TRADING_DAYS_AT_CLOSE = [
    ("평범한 수요일", datetime(2026, 9, 23, 15, 25, tzinfo=_KST)),
    ("추석 연휴 직후 첫 영업일", datetime(2026, 9, 28, 15, 25, tzinfo=_KST)),
    ("설 연휴 직후 첫 영업일(2027)", datetime(2027, 2, 10, 15, 25, tzinfo=_KST)),
    ("달력이 없는 해(2028)", datetime(2028, 9, 25, 15, 25, tzinfo=_KST)),
]


class TestDoesNotTradeOnHolidays:
    @pytest.mark.parametrize("label,now,reason", KR_HOLIDAYS_AT_CLOSE)
    def test_sell_at_close_does_not_fire(self, at_kst, label, now, reason):
        at_kst(now)
        assert E._is_past_close_kst("15:20") is False, f"{label}: 휴장일에 종가매도 발동"

    @pytest.mark.parametrize("label,now,reason", KR_HOLIDAYS_AT_CLOSE)
    def test_buy_at_close_does_not_fire(self, at_kst, label, now, reason):
        at_kst(now)
        assert E._within_close_window("15:20") is False, f"{label}: 휴장일에 종가매수 발동"

    @pytest.mark.parametrize("label,now,reason", KR_HOLIDAYS_AT_CLOSE)
    def test_reason_is_the_holiday_name_not_just_closed(self, at_kst, label, now, reason):
        """사유가 '휴장' 이 아니라 **어느 휴일인지** 여야 화면이 답이 된다(§178)."""
        at_kst(now)
        got = E._kr_closed_reason()
        assert got is not None, f"{label}: 사유 없음"
        assert reason in got, f"{label}: 사유가 '{got}'"

    @pytest.mark.parametrize("label,now,reason", KR_HOLIDAYS_AT_CLOSE)
    def test_time_itself_had_arrived(self, at_kst, label, now, reason):
        """★이 회귀의 핵심★ 시각은 도달했는데 달력 때문에 막힌 것이어야 한다.
        시각조차 안 됐다면 위 테스트들은 아무것도 증명하지 못한다."""
        at_kst(now)
        assert E._past_close_time_only("15:20") is True
        assert E._within_close_time_only("15:20") is True


class TestStillTradesOnBusinessDays:
    """★영업일을 막지 않는다★ 막으면 고객이 그날 매매를 통째로 잃는다."""

    @pytest.mark.parametrize("label,now", TRADING_DAYS_AT_CLOSE)
    def test_sell_at_close_fires(self, at_kst, label, now):
        at_kst(now)
        assert E._kr_closed_reason() is None, f"{label}: 영업일인데 휴장 판정"
        assert E._is_past_close_kst("15:20") is True, f"{label}: 종가매도가 막혔다"

    @pytest.mark.parametrize("label,now", TRADING_DAYS_AT_CLOSE)
    def test_buy_at_close_fires(self, at_kst, label, now):
        at_kst(now)
        assert E._within_close_window("15:20") is True, f"{label}: 종가매수가 막혔다"

    def test_unknown_year_is_not_blocked(self, at_kst):
        """달력이 없는 해는 **모른다고 막지 않는다**(§178). 2028 은 표에 없다."""
        from app.services import market_holidays

        assert market_holidays.covers("kr_stock", 2028) is False
        at_kst(datetime(2028, 1, 3, 15, 25, tzinfo=_KST))   # 2028 신정 연휴 월요일
        assert E._kr_closed_reason() is None
        assert E._is_past_close_kst("15:20") is True


class TestTimeWindowUnchanged:
    """달력을 넣었다고 기존 시각 판정이 흔들리면 안 된다."""

    def test_before_close_does_not_fire(self, at_kst):
        at_kst(datetime(2026, 9, 23, 15, 10, tzinfo=_KST))   # 평일 마감 전
        assert E._is_past_close_kst("15:20") is False
        assert E._within_close_window("15:20") is False

    def test_buy_window_closes_after_15_minutes(self, at_kst):
        at_kst(datetime(2026, 9, 23, 16, 0, tzinfo=_KST))    # 평일 마감 +40분
        assert E._within_close_window("15:20") is False
        assert E._is_past_close_kst("15:20") is True         # 매도는 마감 이후 계속 유효

    def test_weekend_still_excluded(self, at_kst):
        at_kst(datetime(2026, 9, 26, 15, 25, tzinfo=_KST))   # 토요일
        assert E._kr_closed_reason() == "주말"
        assert E._is_past_close_kst("15:20") is False
        assert E._within_close_window("15:20") is False

    def test_bad_format_returns_false(self, at_kst):
        at_kst(datetime(2026, 9, 23, 15, 25, tzinfo=_KST))
        assert E._is_past_close_kst("notatime") is False
        assert E._within_close_window("notatime") is False

    def test_nxt_evening_close_time_honoured(self, at_kst):
        """NXT 20:00 마감처럼 다른 마감 시각도 그대로 동작한다."""
        at_kst(datetime(2026, 9, 23, 19, 30, tzinfo=_KST))
        assert E._is_past_close_kst("20:00") is False
        at_kst(datetime(2026, 9, 23, 20, 5, tzinfo=_KST))
        assert E._is_past_close_kst("20:00") is True
        assert E._within_close_window("20:00") is True
