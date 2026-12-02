"""국내 선물·옵션(KRX 파생) 거래시간 — 주식과 **15분 다르다**.

★고객이 겪던 일★ 화면들은 파생 인스턴스에서도 `kr_stock` 으로 장 상태를 물었다
(서버가 그 자산군을 답하지 않았으니 다른 수가 없었다). 그래서 **15:30~15:45**,
선물·옵션 정규장이 실제로 열려 있는 15분 동안 상태바가 「장 마감」이라고 적었다.

여기서 재는 것은 그 15분과, 그 15분을 위해 지어내지 않은 것들이다(§178).
"""
from datetime import datetime, timedelta, timezone

import pytest

from app.services import market_hours as mh

# 이 파일은 거래시간 판정 자체를 잰다 — conftest 의 「장중 가정」을 쓰면 항상 통과한다.
pytestmark = pytest.mark.real_market_hours

KST = timezone(timedelta(hours=9))


def kst(s: str) -> datetime:
    return datetime.strptime(s, "%Y-%m-%d %H:%M").replace(tzinfo=KST)


# 2026-09-16 은 수요일(평일·휴장일 아님)
WED = "2026-09-16"


@pytest.mark.parametrize("market", ["kr_futures", "kr_options"])
class TestDerivativeCloseIs1545:
    def test_열려있다_주식이_닫힌_뒤_15분(self, market):
        s = mh.session(market, kst(f"{WED} 15:35"))
        assert s.is_open is True
        assert s.market == market          # 물어본 자산군 그대로 답한다
        # 같은 순간 주식은 닫혀 있다 — 이 15분이 이 파일이 생긴 이유다.
        assert mh.session("kr_stock", kst(f"{WED} 15:35")).is_open is False

    def test_15_46_에는_닫힌다(self, market):
        assert mh.session(market, kst(f"{WED} 15:46")).is_open is False

    def test_개장은_주식과_같다(self, market):
        assert mh.session(market, kst(f"{WED} 08:59")).is_open is False
        assert mh.session(market, kst(f"{WED} 09:00")).is_open is True

    def test_시간표_문구가_15_45_를_말한다(self, market):
        assert "15:45" in mh.session(market, kst(f"{WED} 21:00")).schedule

    def test_단정하지_않는다_최종거래일을_모른다(self, market):
        # 만기(최종거래일) 거래종료 표가 없다 — 그 사실을 화면에 함께 내보낸다.
        assert "최종거래일" in mh.session(market, kst(f"{WED} 15:35")).caveat

    def test_휴장일은_주식_달력_그대로다(self, market):
        # 2026-10-03 개천절(토) 대신 평일 휴장일로 — 삼일절 대체공휴일 3/2(월)
        s = mh.session(market, kst("2026-03-02 10:00"))
        assert s.is_open is False
        assert "휴장" in s.label

    def test_주말에는_닫혀_있다(self, market):
        assert mh.session(market, kst("2026-09-19 10:00")).is_open is False  # 토


class TestCsatDay:
    """수능일 — 주식은 10:00~16:30. 파생은 **같은 폭으로 민 값**이고 그렇게 밝힌다."""

    def test_주식이_닫힌_16_40_에_파생은_열려있다(self):
        when = kst("2026-11-19 16:40")
        assert mh.session("kr_stock", when).is_open is False
        assert mh.session("kr_futures", when).is_open is True

    def test_10시_전에는_닫혀있다_개장도_밀린다(self):
        assert mh.session("kr_futures", kst("2026-11-19 09:30")).is_open is False

    def test_추정임을_밝힌다(self):
        c = mh.session("kr_futures", kst("2026-11-19 16:40")).caveat
        assert "순연한 값" in c and "파생 공지" in c


class TestStockUnchanged:
    """주식 판정은 한 글자도 안 바뀐다 — 파생을 붙이느라 기존 화면을 흔들지 않는다."""

    @pytest.mark.parametrize("t", ["09:00", "15:29", "15:31", "21:00"])
    def test_주식_시간표는_종전대로_15_30(self, t):
        s = mh.session("kr_stock", kst(f"{WED} {t}"))
        assert s.is_open is (t in ("09:00", "15:29"))
        assert s.schedule == "평일 09:00~15:30 (KST)"
        assert "최종거래일" not in s.caveat
