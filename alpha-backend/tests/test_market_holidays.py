"""휴장일 달력 회귀 — **고객이 휴장일에 주문 기회를 잃지 않는가**.

★값이 아니라 성질로 고정한다★ "2026-09-25 는 휴장" 만 박아두면 다음에 누가
달력을 빼도 그 한 줄만 고치고 넘어간다. 여기서 보는 것은 세 가지다.

  ① 휴장일에 `is_open` 이 참이면 화면이 거짓을 말한다(§178).
  ② `next_open` 이 휴장일을 가리키면 **예약주문의 유효기간이 열리지도 않은 날**로
     찍히고, 다음 영업일에 자동 취소된다 — 고객은 체결 기회를 한 번도 못 갖는다.
  ③ 달력이 **없는 해**에는 예전처럼 동작하되 모른다고 말해야 한다. 모른다고
     영업일을 막으면 고객이 주문을 못 넣는다 — 그게 더 나쁘다.
"""
from datetime import datetime, timedelta, timezone

import pytest

from app.engine.paper_account import PaperAccount
from app.services import market_holidays as mhol
from app.services import market_hours as mh

# ★이 파일은 거래시간 판정 자체를 검증한다★ conftest 의 '장중 가정' 픽스처가
#   적용되면 session 이 통째로 덮어써져 **무엇을 넣어도 통과**한다. 빠져나간다.
pytestmark = pytest.mark.real_market_hours

KST = timezone(timedelta(hours=9))
#: 달력이 있는 해 **전부**. 해를 늘리면 아래 회귀가 통째로 그 해에도 돌아간다 —
#: 새 해를 표에만 넣고 검증 없이 두면, 음력·대체공휴일 한 줄이 틀려도 아무도 모른다.
COVERED_YEARS = tuple(sorted(mhol._KR))
COVERED_YEAR = max(COVERED_YEARS)

# (해, 날짜) 쌍 — 파라미터 이름에 해가 찍혀 어느 해가 깨졌는지 바로 보인다.
_KR_DAYS = [(y, d) for y in COVERED_YEARS for d in sorted(mhol._KR[y])]
_US_DAYS = [(y, d) for y in COVERED_YEARS for d in sorted(mhol._US[y])]


def _kst(y, m, d, hh=10, mm=0):
    return datetime(y, m, d, hh, mm, tzinfo=KST)


def _et(y, m, d, hh=14, mm=0):
    """미국 동부 시각 — 그날의 오프셋으로 만든다(서머타임 무관하게 정규장 한복판)."""
    off = mh.us_eastern_offset_hours(datetime(y, m, d, 17, 0, tzinfo=timezone.utc))
    return datetime(y, m, d, hh, mm, tzinfo=timezone(timedelta(hours=off)))


def _days_of(year):
    d = datetime(year, 1, 1, 12, 0, tzinfo=KST)
    while d.year == year:
        yield d
        d += timedelta(days=1)


class TestHolidaysAreClosed:
    """휴장일에 '정규장' 이라고 말하지 않는다."""

    @pytest.mark.parametrize("year,day", _KR_DAYS)
    def test_kr_holiday_is_closed_and_named(self, year, day):
        y, m, d = (int(x) for x in day.split("-"))
        sess = mh.session("kr_stock", _kst(y, m, d, 10, 30))   # 원래 장중인 시각
        assert sess.is_open is False
        assert "정규장" not in sess.label
        # 왜 닫혔는지 고객에게 말해야 한다 — '장 마감' 만으로는 평일에 이해가 안 된다.
        assert mhol._KR[year][day] in sess.label

    @pytest.mark.parametrize("year,day", _US_DAYS)
    def test_us_holiday_is_closed_and_named(self, year, day):
        y, m, d = (int(x) for x in day.split("-"))
        sess = mh.session("us_stock", _et(y, m, d))
        assert sess.is_open is False
        assert mhol._US[year][day] in sess.label

    @pytest.mark.parametrize("year", COVERED_YEARS)
    def test_ordinary_weekday_still_opens(self, year):
        """★영업일을 막으면 안 된다★ 휴장 판정이 넓어지면 고객이 주문을 못 넣는다."""
        opened = [d for d in _days_of(year)
                  if mh.session("kr_stock", d.replace(hour=10)).is_open]
        # 국내 영업일은 240일 안팎이다. 자릿수가 무너지면 판정이 망가진 것이다.
        assert 230 <= len(opened) <= 250
        for d in opened:
            assert d.weekday() < 5
            assert not mhol.is_holiday("kr_stock", d.date())


class TestNextOpenIsRealTradingDay:
    """★이게 고객 돈에 닿는 자리다★ 유효기간이 휴장일로 찍히면 예약이 소멸한다."""

    @pytest.mark.parametrize("year", COVERED_YEARS)
    @pytest.mark.parametrize("market,tz_maker", [("kr_stock", _kst), ("us_stock", _et)])
    def test_trading_date_is_never_a_closed_day(self, market, tz_maker, year):
        for d in _days_of(year):
            for hour in (7, 12, 20):        # 개장 전 · 장중 · 마감 후
                vd = mh.trading_date(market, d.replace(hour=hour))
                assert vd is not None
                assert not mhol.is_holiday(market, vd), f"{d:%m-%d} {hour}시 → 휴장일 {vd}"
                assert datetime.fromisoformat(vd).weekday() < 5

    @pytest.mark.parametrize("year", COVERED_YEARS)
    def test_next_open_skips_a_multi_day_closure(self, year):
        """추석처럼 며칠 이어지는 연휴도 통째로 건너뛴다(하루만 넘기면 안 된다)."""
        first = min(d for d in mhol._KR[year]
                    if mhol._KR[year][d].startswith("추석"))
        y, m, d = (int(x) for x in first.split("-"))
        nxt = mh.session("kr_stock", _kst(y, m, d)).next_open
        assert nxt is not None
        assert not mhol.is_holiday("kr_stock", nxt.date())
        assert nxt.weekday() < 5


def _account_with_pending(valid_date):
    """삼성전자 10주 지정가 예약 하나만 걸린 계좌."""
    acc = PaperAccount(cash=10_000_000.0, seed_cash=10_000_000.0)
    acc.pending_orders = [{
        "order_no": "P1", "code": "005930", "side": "buy", "qty": 10,
        "order_type": "지정가", "limit_price": 70_000, "reserved": 700_140.0,
        "valid_date": valid_date,
    }]
    acc.reserved_cash = 700_140.0
    return acc


class TestReservationSurvivesHoliday:
    """예약주문이 **열리지도 않은 장에서** 만료되지 않는다."""

    def _account_with_pending(self, valid_date):
        return _account_with_pending(valid_date)

    @pytest.mark.parametrize("year", COVERED_YEARS)
    def test_order_placed_before_a_holiday_lives_until_the_market_opens(self, year):
        # 달력의 국내 휴장일마다: 그 **전날** 걸어둔 예약이 처음 열리는 날까지 살아 있어야 한다.
        for day in sorted(mhol._KR[year]):
            y, m, d = (int(x) for x in day.split("-"))
            before = _kst(y, m, d) - timedelta(days=1)
            vd = mh.trading_date("kr_stock", before.replace(hour=20))  # 마감 후 예약
            acc = self._account_with_pending(vd)

            # 그 휴장일 당일에는 아직 살아 있어야 한다.
            acc.expire_orders(mh.trading_date("kr_stock", _kst(y, m, d)))
            assert len(acc.pending_orders) == 1, f"{day} 휴장일에 예약이 사라졌다"

            # 그리고 실제로 열리는 날에 체결 기회를 갖는다 — 그날이 곧 유효기간이다.
            first_open = mh.session("kr_stock", _kst(y, m, d)).next_open
            acc.expire_orders(mh.trading_date("kr_stock", first_open))
            assert len(acc.pending_orders) == 1, f"{day} 다음 개장일에 예약이 사라졌다"
            assert acc.reserved_cash == pytest.approx(700_140.0)


class TestYearBoundaryIsNotACliff:
    """★연말은 벼랑이 되기 쉽다★ 달력이 한 해에서 끊기면 **새해 첫날부터** 고친 것이
    통째로 되돌아온다 — 문 닫힌 장이 '정규장' 이 되고, 연말에 건 예약의 유효기간이
    신정으로 찍혀 소멸한다. 그래서 해를 잇대어 넣었는지를 여기서 본다.

    ★해를 박아두지 않는다★ 2027 을 검사하는 것이 아니라 **달력에 이어진 해가 있는
    한 그 경계가 성립하는가**를 본다. 2028 을 표에 넣으면 이 회귀가 저절로 늘어난다.
    """

    #: 표에 **연속으로** 들어 있는 해들. 달력이 한 해뿐이면 검사할 경계가 없다.
    PAIRS = [y for y in COVERED_YEARS if y + 1 in COVERED_YEARS]

    @pytest.mark.parametrize("year", PAIRS)
    def test_next_open_after_year_end_is_a_real_trading_day(self, year):
        """12/31 밤에 보는 '다음 개장' — 새해 달력이 없으면 신정을 가리켰다."""
        sess = mh.session("kr_stock", _kst(year, 12, 31, 20))
        assert sess.is_open is False
        nxt = sess.next_open
        assert nxt is not None and nxt.year == year + 1
        assert nxt.weekday() < 5
        assert not mhol.is_holiday("kr_stock", nxt.date()),             f"{year} 연말 → 휴장일 {nxt:%Y-%m-%d} 을 개장일로 안내한다"

    @pytest.mark.parametrize("year", PAIRS)
    def test_us_next_open_after_year_end_is_a_real_trading_day(self, year):
        sess = mh.session("us_stock", _et(year, 12, 31, 17))    # 미국 동부 마감 후
        nxt = sess.next_open                                     # 한국시간으로 돌아온다
        assert nxt is not None and nxt.weekday() < 5

    @pytest.mark.parametrize("year", PAIRS)
    def test_year_end_caveat_no_longer_says_it_does_not_know(self, year):
        """넘어가는 해까지 알아야 '반영되어 있습니다' 라고 말할 수 있다(§178)."""
        sess = mh.session("kr_stock", _kst(year, 12, 31, 20))
        assert "반영되어 있습니다" in sess.caveat

    def test_calendar_does_not_run_out_within_the_next_year(self):
        """★시한 경보★ 달력은 **오늘부터 1년 뒤까지** 이어져 있어야 한다.

        이 테스트는 언젠가 반드시 실패한다 — 그게 목적이다. 달력이 끊기기 **전에**
        실패해서 다음 해를 넣을 시간을 준다. 끊긴 뒤에 실패하면 이미 늦다:
        그 시점부터 신정·설날이 '정규장' 이 되고 연말 예약이 소멸한다.
        실패하면 고칠 것은 테스트가 아니라 `market_holidays` 의 표다.
        """
        from datetime import date as _date
        horizon = _date.today().year + 1
        for market in ("kr_stock", "us_stock"):
            assert mhol.covers(market, horizon), (
                f"{market} 휴장일 달력이 {horizon}년까지 없다 — 출처 두 곳을 대조해"
                f" market_holidays 에 {horizon}년을 넣어라. 그 해 1월 1일부터"
                f" 휴장일이 '정규장' 으로 돌아오고 예약주문이 소멸한다."
            )

    @pytest.mark.parametrize("year", PAIRS)
    def test_reservation_made_at_year_end_survives_into_the_new_year(self, year):
        """★고객 돈에 닿는 자리★ 연말에 건 예약이 새해 첫 개장까지 살아 있어야 한다."""
        vd = mh.trading_date("kr_stock", _kst(year, 12, 31, 20))
        acc = _account_with_pending(vd)

        first_open = mh.session("kr_stock", _kst(year, 12, 31, 20)).next_open
        # 새해 첫 개장 전날(=휴장 중)에도 살아 있고,
        acc.expire_orders(mh.trading_date("kr_stock", first_open - timedelta(days=1)))
        assert len(acc.pending_orders) == 1, f"{year} 연말 예약이 새해 전에 사라졌다"
        # 처음 열리는 날에 체결 기회를 갖는다.
        acc.expire_orders(mh.trading_date("kr_stock", first_open))
        assert len(acc.pending_orders) == 1, f"{year} 연말 예약이 첫 개장일에 사라졌다"
        assert acc.reserved_cash == pytest.approx(700_140.0)


class TestUnknownYearStaysHonest:
    """달력이 없는 해 — 예전대로 동작하되 **모른다고 말한다**(§178)."""

    def test_uncovered_year_is_not_blocked(self):
        far = COVERED_YEAR + 50
        assert not mhol.covers("kr_stock", far)
        weekday = next(d for d in (_kst(far, 6, i) for i in range(1, 8))
                       if d.weekday() < 5)
        assert mh.session("kr_stock", weekday.replace(hour=10)).is_open is True

    def test_uncovered_year_says_it_does_not_know(self):
        far = COVERED_YEAR + 50
        sess = mh.session("kr_stock", _kst(far, 6, 3, 10))
        assert "반영하지 못합니다" in sess.caveat

    def test_covered_year_does_not_claim_more_than_it_knows(self):
        sess = mh.session("kr_stock", _kst(COVERED_YEAR, 9, 23, 10))
        assert "반영되어 있습니다" in sess.caveat
        assert "임시공휴일" in sess.caveat      # 표 이후 지정분은 모른다


class TestUsHolidayUsesEasternDate:
    """미국 휴장은 **현지 날짜**로 본다 — 한국 날짜로 보면 하루 어긋난다."""

    def test_kst_next_day_is_still_the_same_us_session(self):
        # 한국시간 기준으로는 이미 다음날인 새벽 정규장. 미국 동부로는 아직 전날이다.
        day = sorted(mhol._US[COVERED_YEAR])[0]
        y, m, d = (int(x) for x in day.split("-"))
        prev = _et(y, m, d) - timedelta(days=1)
        if prev.weekday() < 5 and not mhol.is_holiday("us_stock", prev.date()):
            # 휴장 전날 밤(한국시간 다음날 새벽)은 **열려 있어야** 한다.
            assert mh.session("us_stock", prev.replace(hour=15)).is_open is True
