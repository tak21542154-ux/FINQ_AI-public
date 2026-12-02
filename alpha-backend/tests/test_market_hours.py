"""거래시간 판정 — 장이 닫혔는데 전일 종가로 체결되던 문제의 회귀 테스트.

★실제로 터졌던 것★ 새벽 06:54 에 삼성전자 시장가 매수를 넣으면 전일 종가
281,500원에 체결되고 ok=True 로 보고됐다. 실제 증권사는 거부한다.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from app.services import market_hours as mh

# ★이 파일은 거래시간 판정 자체를 검증한다★ conftest 의 '장중 가정' 픽스처가
#   적용되면 검증 대상이 덮어써져 **무엇을 넣어도 통과**한다. 빠져나간다.
pytestmark = pytest.mark.real_market_hours

KST = timezone(timedelta(hours=9))


def kst(y, m, d, hh, mm=0):
    return datetime(y, m, d, hh, mm, tzinfo=KST)


class TestKrStock:
    @pytest.mark.parametrize("t,expected", [
        (kst(2026, 8, 24, 8, 59), False),   # 개장 1분 전 (월)
        (kst(2026, 8, 24, 9, 0), True),     # 정각 개장
        (kst(2026, 8, 24, 12, 0), True),
        (kst(2026, 8, 24, 15, 30), True),   # 종료 시각은 포함
        (kst(2026, 8, 24, 15, 31), False),
        (kst(2026, 8, 24, 6, 54), False),   # ★버그가 터졌던 시각★
        (kst(2026, 8, 22, 11, 0), False),   # 토요일
        (kst(2026, 8, 23, 11, 0), False),   # 일요일
    ])
    def test_open_window(self, t, expected):
        assert mh.is_open("kr_stock", t) is expected

    def test_next_open_skips_weekend(self):
        # 금요일 장 마감 후 → 다음 개장은 월요일
        s = mh.session("kr_stock", kst(2026, 8, 21, 16, 0))
        assert s.is_open is False
        assert s.next_open.weekday() == 0
        assert (s.next_open.hour, s.next_open.minute) == (9, 0)

    def test_next_open_same_day_before_open(self):
        s = mh.session("kr_stock", kst(2026, 8, 24, 7, 0))
        assert s.next_open == kst(2026, 8, 24, 9, 0)

    def test_next_open_is_always_future(self):
        """어느 시각에서 봐도 다음 개장은 지금보다 뒤여야 한다."""
        t = kst(2026, 8, 17, 0, 0)
        for _ in range(24 * 14):        # 2주치, 한 시간 간격
            s = mh.session("kr_stock", t)
            if not s.is_open:
                assert s.next_open > t, f"{t} 에서 next_open={s.next_open}"
                assert s.next_open.weekday() < 5
            t += timedelta(hours=1)


class TestUsStock:
    def test_summer_time_open_in_kst(self):
        # EDT(-4): 09:30 ET = 22:30 KST
        assert mh.is_open("us_stock", kst(2026, 8, 25, 22, 30)) is True
        assert mh.is_open("us_stock", kst(2026, 8, 25, 22, 29)) is False

    def test_winter_time_open_in_kst(self):
        # EST(-5): 09:30 ET = 23:30 KST
        assert mh.is_open("us_stock", kst(2026, 12, 2, 23, 30)) is True
        assert mh.is_open("us_stock", kst(2026, 12, 2, 23, 29)) is False

    def test_close_is_exclusive(self):
        # 16:00 ET 는 마감 — 열려 있지 않다
        assert mh.is_open("us_stock", kst(2026, 8, 26, 5, 0)) is False   # 16:00 ET
        assert mh.is_open("us_stock", kst(2026, 8, 26, 4, 59)) is True

    def test_dst_rule_matches_zoneinfo(self):
        """직접 계산한 서머타임이 tz 데이터베이스와 같은가.

        ``zoneinfo`` 는 tz 데이터가 없는 컨테이너에서 예외를 던지므로 운영
        코드에서는 쓰지 않는다. 대신 여기서 대조해 규칙이 맞는지 못박는다.
        """
        zoneinfo = pytest.importorskip("zoneinfo")
        ny = zoneinfo.ZoneInfo("America/New_York")
        t = datetime(2025, 1, 1, tzinfo=timezone.utc)
        while t.year < 2030:
            mine = mh.us_eastern_offset_hours(t)
            real = int(t.astimezone(ny).utcoffset().total_seconds() // 3600)
            assert mine == real, f"{t.isoformat()} mine={mine} real={real}"
            t += timedelta(hours=6)


class TestAlwaysOpen:
    @pytest.mark.parametrize("m", ["crypto", "spot", "futures"])
    @pytest.mark.parametrize("t", [
        kst(2026, 8, 23, 3, 0),     # 일요일 새벽
        kst(2026, 12, 25, 4, 0),    # 크리스마스
    ])
    def test_never_closes(self, m, t):
        assert mh.is_open(m, t) is True
        assert mh.session(m, t).next_open is None


class TestContract:
    def test_naive_datetime_rejected(self):
        """시간대 없는 시각은 오판의 원인 — 조용히 추측하지 않는다."""
        with pytest.raises(ValueError):
            mh.session("kr_stock", datetime(2026, 8, 24, 10, 0))

    def test_as_dict_is_json_safe(self):
        import json
        d = mh.session("kr_stock", kst(2026, 8, 24, 7, 0)).as_dict()
        json.dumps(d)                       # 예외 없이 직렬화돼야 한다
        assert d["is_open"] is False
        assert d["next_open"].startswith("2026-08-24T09:00")
        assert "공휴일" in d["caveat"], "한계를 숨기지 않는다(§178)"

    def test_utc_input_converted(self):
        """UTC 로 줘도 KST 로 환산해 판정한다."""
        t = datetime(2026, 8, 24, 1, 0, tzinfo=timezone.utc)   # = KST 10:00
        assert mh.is_open("kr_stock", t) is True


class TestModeTimesKrStock:
    """Q-192 — mode·is_trading_day·times 추가 필드(기존 필드는 변경 0)."""

    def test_regular_day(self):
        s = mh.session("kr_stock", kst(2026, 8, 24, 12, 0))      # 월요일, 평시
        assert s.mode == "regular"
        assert s.is_trading_day is True
        assert s.times == {"open": "09:00", "close": "15:30",
                            "after_market_end": "18:00", "special": None}

    def test_weekend_not_trading_day(self):
        s = mh.session("kr_stock", kst(2026, 8, 22, 11, 0))      # 토요일
        assert s.mode == "closed"
        assert s.is_trading_day is False
        assert s.times == {"open": None, "close": None, "after_market_end": None, "special": None}

    def test_holiday_not_trading_day(self):
        s = mh.session("kr_stock", kst(2026, 1, 1, 12, 0))       # 신정
        assert s.mode == "closed"
        assert s.is_trading_day is False
        assert s.times["open"] is None

    def test_preopen_window_boundary(self):
        # 60분 전 — 포함
        s = mh.session("kr_stock", kst(2026, 8, 24, 8, 0))
        assert s.mode == "preopen"
        assert s.is_trading_day is True
        # 61분 전 — 제외
        s = mh.session("kr_stock", kst(2026, 8, 24, 7, 59))
        assert s.mode == "closed"
        assert s.is_trading_day is True

    def test_afterhours_window_default(self):
        # 평소 창(16:00~18:00) — 시작 포함
        assert mh.session("kr_stock", kst(2026, 8, 24, 16, 0)).mode == "afterhours"
        # 마감 전 1분까지 포함
        assert mh.session("kr_stock", kst(2026, 8, 24, 17, 59)).mode == "afterhours"
        # 마감 — 제외
        assert mh.session("kr_stock", kst(2026, 8, 24, 18, 0)).mode == "closed"
        # 정규장 마감(15:30) 직후, 시간외 창 시작 전 — 공백은 closed
        assert mh.session("kr_stock", kst(2026, 8, 24, 15, 31)).mode == "closed"

    def test_suneung_day_special_times(self):
        s = mh.session("kr_stock", kst(2026, 11, 19, 12, 0))      # 수능 — 10:00~16:30
        assert s.mode == "regular"
        assert s.is_trading_day is True
        assert s.times == {"open": "10:00", "close": "16:30",
                            "after_market_end": "18:00", "special": "수능"}

    def test_suneung_day_preopen_boundary(self):
        # 개장이 10:00 으로 밀렸으니 preopen 창도 09:00 부터다
        assert mh.session("kr_stock", kst(2026, 11, 19, 9, 0)).mode == "preopen"
        assert mh.session("kr_stock", kst(2026, 11, 19, 8, 59)).mode == "closed"

    def test_suneung_day_afterhours_window_shifted(self):
        # 개시만 17:00 으로 밀리고 마감은 평소처럼 18:00
        assert mh.session("kr_stock", kst(2026, 11, 19, 16, 59)).mode == "closed"
        assert mh.session("kr_stock", kst(2026, 11, 19, 17, 0)).mode == "afterhours"
        assert mh.session("kr_stock", kst(2026, 11, 19, 17, 59)).mode == "afterhours"
        assert mh.session("kr_stock", kst(2026, 11, 19, 18, 0)).mode == "closed"


class TestModeTimesKrDerivatives:
    """파생(선물·옵션)은 장후 시간외단일가 창이 없다 — `afterhours` 가 나오지 않는다."""

    def test_regular_and_close_15_45(self):
        s = mh.session("kr_futures", kst(2026, 8, 24, 12, 0))
        assert s.mode == "regular"
        assert s.times == {"open": "09:00", "close": "15:45",
                            "after_market_end": None, "special": None}

    def test_never_afterhours(self):
        # 주식이면 시간외단일가일 시각(17:00)도 파생은 closed 뿐이다
        s = mh.session("kr_futures", kst(2026, 8, 24, 17, 0))
        assert s.mode == "closed"
        assert s.times["after_market_end"] is None


class TestModeTimesUsStock:
    def test_regular_day_times_in_kst(self):
        s = mh.session("us_stock", kst(2026, 8, 25, 22, 30))      # 09:30 ET(EDT)
        assert s.mode == "regular"
        assert s.is_trading_day is True
        assert s.times["open"] == "22:30"
        assert s.times["close"] == "05:00"       # 16:00 ET = 익일 05:00 KST
        assert s.times["after_market_end"] is None

    def test_preopen_window_boundary(self):
        # 09:30 ET 개장 60분 전 = 08:30 ET = 21:30 KST(EDT)
        assert mh.session("us_stock", kst(2026, 8, 25, 21, 30)).mode == "preopen"
        assert mh.session("us_stock", kst(2026, 8, 25, 21, 29)).mode == "closed"

    def test_weekend_not_trading_day(self):
        s = mh.session("us_stock", kst(2026, 8, 23, 15, 0))       # 일요일 ET 새벽
        assert s.mode == "closed"
        assert s.is_trading_day is False
        assert s.times["open"] is None

    def test_holiday_not_trading_day(self):
        s = mh.session("us_stock", kst(2026, 11, 27, 2, 0))       # Thanksgiving(ET)
        assert s.mode == "closed"
        assert s.is_trading_day is False


class TestModeTimesAlwaysOpen:
    @pytest.mark.parametrize("m", ["crypto", "spot", "futures"])
    def test_always_regular_trading_day(self, m):
        s = mh.session(m, kst(2026, 8, 23, 3, 0))
        assert s.mode == "regular"
        assert s.is_trading_day is True


class TestAsDictAdditiveFields:
    def test_as_dict_has_new_fields_without_removing_old(self):
        d = mh.session("kr_stock", kst(2026, 8, 24, 12, 0)).as_dict()
        # 기존 필드 — 변경 0
        for key in ("market", "is_open", "label", "next_open", "schedule",
                    "caveat", "after_hours_today"):
            assert key in d
        # 신규 필드(Q-192)
        assert d["mode"] == "regular"
        assert d["is_trading_day"] is True
        assert d["times"] == {"open": "09:00", "close": "15:30",
                              "after_market_end": "18:00", "special": None}
        import json
        json.dumps(d)
