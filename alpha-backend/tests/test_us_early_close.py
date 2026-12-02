"""미국 증시 **조기폐장**일 — 그 날 오후에 고객이 겪던 일을 고정한다.

★무엇을 지키는 테스트인가★ 날짜를 지키는 것이 아니다. 두 가지를 지킨다.
  ㉠ **조기폐장 뒤에 주문을 내지 않는다** — 13:00 ET 에 닫힌 장에 30초마다
     주문을 던지면 전부 거절되고, 3연속이면 서킷브레이커가 전략을 **영구 정지**
     시킨다(자동 재개 없음). 고객 화면에 남는 사유는 '서킷브레이커' 뿐이라
     계좌가 고장난 줄 안다.
  ㉡ **조기폐장 전 오전장은 절대 막지 않는다** — 그 날도 09:30 에 열린다.
     통째로 막으면 고객이 실제로 접수되는 주문을 잃는다. 이쪽이 더 나쁘다.
평시(조기폐장이 아닌 날)의 16:00 마감은 한 분도 바뀌면 안 된다 — 함께 고정한다.
"""
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from app.engine.scheduled_strategy_engine import _us_stock_closed
from app.services import market_holidays, market_hours

_EST = timezone(timedelta(hours=-5))

#: ★거래시간 판정 자체가 검증 대상이다★ conftest 의 `_assume_market_open` 이
#: `market_hours.session` 을 '항상 장중' 으로 덮어쓰면 이 파일은 무엇을 고쳐도
#: 통과한다 — 회귀를 지키지 못하는 테스트는 없느니만 못하다.
pytestmark = pytest.mark.real_market_hours


def _et(y, mo, d, h, mi):
    """미국 동부 시각. 11~12월이라 서머타임이 아닌 EST(-5) 로 고정된다."""
    return datetime(y, mo, d, h, mi, tzinfo=_EST)


#: 두 출처(NYSE Group 공시 · Nasdaq 보도) 가 일치한 조기폐장일.
EARLY_DAYS = [(2026, 11, 27), (2026, 12, 24), (2027, 11, 26)]


# ── ㉠ 조기폐장 뒤에는 닫혀 있어야 한다 ────────────────────────────────────

@pytest.mark.parametrize("y,mo,d", EARLY_DAYS)
@pytest.mark.parametrize("h,mi", [(13, 0), (13, 30), (15, 59)])
def test_조기폐장_뒤에는_장이_닫혀_있다(y, mo, d, h, mi):
    sess = market_hours.session("us_stock", _et(y, mo, d, h, mi))
    assert sess.is_open is False
    assert sess.label != "정규장"


@pytest.mark.parametrize("y,mo,d", EARLY_DAYS)
def test_조기폐장_뒤_예약매매가_주문을_내지_않는다(y, mo, d):
    """서킷브레이커가 전략을 영구 정지시키던 자리다."""
    strategy = SimpleNamespace(asset_class="us_stock")
    note = _us_stock_closed(strategy, _et(y, mo, d, 14, 0).astimezone(timezone.utc))
    assert note is not None, "닫힌 장에 주문을 내면 거절 폭탄 → 서킷브레이커로 전략 정지"
    # ★사유가 사유 노릇을 해야 한다★ '09:30~16:00 입니다' 만 나오면 고객은
    #   14:00 인데 왜 닫혔는지 알 수 없어 계좌가 고장난 줄 안다.
    assert "조기폐장" in note
    assert "13:00" in note


@pytest.mark.parametrize("y,mo,d", EARLY_DAYS)
def test_조기폐장_뒤_라벨이_왜_닫혔는지_말한다(y, mo, d):
    label = market_hours.session("us_stock", _et(y, mo, d, 14, 0)).label
    assert "조기폐장" in label
    assert "13:00" in label


@pytest.mark.parametrize("y,mo,d", EARLY_DAYS)
def test_조기폐장_당일_열려_있을_때_미리_알려_준다(y, mo, d):
    """마감 뒤에 알려주면 늦다 — 오전에 보는 화면이 오늘 13:00 마감을 말해야 한다."""
    sess = market_hours.session("us_stock", _et(y, mo, d, 10, 0))
    assert sess.is_open is True
    assert "조기폐장" in sess.label and "13:00" in sess.label
    assert "13:00" in sess.schedule


# ── ㉡ 오전장은 절대 막지 않는다 (막으면 고객이 매매를 잃는다) ──────────────

@pytest.mark.parametrize("y,mo,d", EARLY_DAYS)
@pytest.mark.parametrize("h,mi", [(9, 30), (11, 0), (12, 59)])
def test_조기폐장일_오전장은_그대로_열려_있다(y, mo, d, h, mi):
    assert market_hours.session("us_stock", _et(y, mo, d, h, mi)).is_open is True
    strategy = SimpleNamespace(asset_class="us_stock")
    assert _us_stock_closed(
        strategy, _et(y, mo, d, h, mi).astimezone(timezone.utc)) is None


@pytest.mark.parametrize("y,mo,d", EARLY_DAYS)
def test_조기폐장일이_거래일에서_사라지지_않는다(y, mo, d):
    """오전에 넣는 지정가의 유효기간은 **그날**이어야 한다 — 하루도 잃지 않는다."""
    assert market_hours.trading_date(
        "us_stock", _et(y, mo, d, 10, 0)) == f"{y}-{mo:02d}-{d:02d}"


# ── 평시 회귀 — 16:00 마감은 한 분도 바뀌지 않는다 ─────────────────────────

@pytest.mark.parametrize("h,mi,expected", [
    (9, 29, False), (9, 30, True), (13, 0, True), (13, 30, True),
    (15, 59, True), (16, 0, False),
])
def test_평시_금요일_마감은_그대로_16시다(h, mi, expected):
    """2026-11-20(금) — 조기폐장 일주일 전. 여기가 바뀌면 매일이 망가진다."""
    assert market_hours.session("us_stock", _et(2026, 11, 20, h, mi)).is_open is expected


def test_평시에는_조기폐장_문구가_붙지_않는다():
    sess = market_hours.session("us_stock", _et(2026, 11, 20, 10, 0))
    assert sess.label == "정규장"
    assert "조기폐장" not in sess.schedule


# ── 표 자체가 지켜야 할 것 ────────────────────────────────────────────────

def test_휴장일을_조기폐장으로_적지_않았다():
    """통째로 쉬는 날을 조기폐장으로 적으면 09:30~13:00 이 '정규장' 이 된다.

    2027-12-24(성탄절 관측 휴장)가 바로 그 함정이다.
    """
    for year in (2026, 2027):
        for iso in market_holidays._US_EARLY.get(year, {}):
            assert not market_holidays.is_holiday("us_stock", iso), iso


def test_2027_크리스마스_이브는_조기폐장이_아니라_휴장이다():
    assert market_holidays.early_close("us_stock", "2027-12-24") is None
    assert market_holidays.is_holiday("us_stock", "2027-12-24") is True
    assert market_hours.session("us_stock", _et(2027, 12, 24, 10, 0)).is_open is False


def test_달력이_없는_해는_조기폐장을_모른다고_한다():
    """★모른다고 영업시간을 당겨 자르지 않는다★ 고객 주문이 사라지는 쪽이 더 나쁘다."""
    assert market_holidays.early_close("us_stock", "2031-11-28") is None
    assert market_hours.session("us_stock", _et(2031, 11, 28, 15, 0)).is_open is True


def test_국내_수능일은_개장_지연이라_early_close_만_보면_안_된다():
    """★`early_close` 는 마감만 담는 좁은 뷰다★ 국내는 **개장까지** 늦춰진다.

    여기만 보고 09:00 에 열린 줄 알면 닫힌 장에 주문이 나간다 — `special_hours` 로
    개장시각을 함께 읽어야 한다.
    """
    assert market_holidays.special_hours("kr_stock", "2026-11-19") == ("수능", 600, 990)
    assert market_holidays.early_close("kr_stock", "2026-11-19") == ("수능", 990)
