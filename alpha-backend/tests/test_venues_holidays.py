"""거래소(KRX·NXT·SOR) 개장 판정이 휴장일을 아는가.

★회귀는 '날짜'가 아니라 '화면이 고객에게 거짓을 말하지 않는가'로 고정한다★
`app/core/venues.py` 는 '평일 + 시간대' 만 보고 있어 추석·설날·한글날에도
`currently_open=True` 를 냈다(모바일 '🏛 거래소 정보' 화면이 '개장 중' 이라고
표시). 같은 결함을 `ef5f1b7f` 가 `market_hours` 에서 고쳤을 때 이 모듈이 빠졌다.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from app.core.venues import VENUES, get_venue, is_market_open, list_venues

KST = timezone(timedelta(hours=9))


def _at(s: str) -> datetime:
    return datetime.strptime(s, "%Y-%m-%d %H:%M").replace(tzinfo=KST)


# 장중 시각(10:00)의 국내 휴장일 — 셋 다 09:00~15:30 안이라 시간대만으로는 '개장'이 된다.
HOLIDAYS_IN_SESSION = [
    ("2026-06-03 10:00", "지방선거일"),     # 임시공휴일 — 규칙으로 유도되지 않는다
    ("2026-09-24 10:00", "추석 연휴"),      # 음력
    ("2026-10-09 10:00", "한글날"),
    ("2026-12-31 10:00", "연말 폐장일"),    # 공휴일이 아니지만 거래소가 닫는다
    ("2027-02-08 10:00", "설날 연휴"),
    ("2027-09-15 10:00", "추석"),
]


@pytest.mark.parametrize("when,reason", HOLIDAYS_IN_SESSION)
@pytest.mark.parametrize("venue_id", sorted(VENUES))
def test_휴장일_장중시각에_개장중이라고_말하지_않는다(venue_id: str, when: str, reason: str):
    now = _at(when)
    assert now.weekday() < 5, "평일이어야 이 회귀가 의미가 있다"
    v = get_venue(venue_id)
    assert v.is_open(now) is False, f"{when} {reason} 인데 {venue_id} 가 개장 중이라고 말한다"
    assert v.closed_reason(now) == f"{reason} 휴장"
    assert is_market_open(venue_id, now) is False


@pytest.mark.parametrize("venue_id", sorted(VENUES))
def test_평범한_영업일은_그대로_열린다(venue_id: str):
    """★고객이 주문을 못 넣게 만드는 것이 더 나쁘다★ 영업일을 막지 않는지."""
    v = get_venue(venue_id)
    # 2026-08-28(금) 10:00 — 세 거래소 모두 장중.
    assert v.is_open(_at("2026-08-28 10:00")) is True
    assert v.closed_reason(_at("2026-08-28 10:00")) is None


def test_영업일_수가_줄어들지_않았다():
    """2026 한 해 KRX 개장일 수 — 휴장일을 아는 만큼만 줄고 그 이상 막지 않는다."""
    krx = get_venue("krx")
    d = _at("2026-01-01 10:00")
    open_days = 0
    while d.year == 2026:
        if krx.is_open(d):
            open_days += 1
        d += timedelta(days=1)
    assert 230 <= open_days <= 250, f"2026 개장일 {open_days}일 — 영업일을 과하게 막았다"


@pytest.mark.parametrize("venue_id", sorted(VENUES))
def test_달력을_모르는_해는_영업일을_막지_않는다(venue_id: str):
    """★§178★ 모른다고 닫아버리면 고객이 주문을 못 넣는다. 대신 화면에 사유를 준다."""
    v = get_venue(venue_id)
    future = _at("2028-09-15 10:00")   # 금요일 · 달력 없는 해
    assert v.is_open(future) is True
    assert v.holidays_known(future) is False
    assert v.holidays_known(_at("2026-08-28 10:00")) is True


def test_주말과_장시간밖은_휴장과_구분된다():
    """화면이 '휴장' 배지를 공휴일에만 띄우려면 사유가 갈려 있어야 한다."""
    krx = get_venue("krx")
    assert krx.closed_reason(_at("2026-08-29 10:00")) == "주말 휴장"      # 토
    assert krx.closed_reason(_at("2026-08-28 07:30")) == "장 시간 아님"   # 평일 개장 전
    assert krx.closed_reason(_at("2026-10-09 10:00")) == "한글날 휴장"


def test_목록_API_가_사유와_달력보유여부를_함께_준다():
    """모바일 화면이 '휴장' 과 §178 caveat 를 그릴 근거가 응답에 있는가."""
    rows = list_venues()
    assert {r["id"] for r in rows} == set(VENUES)
    for r in rows:
        assert "closed_reason" in r and "holidays_known" in r
        assert (r["closed_reason"] is None) is bool(r["currently_open"])


# ── 하루 내내 휴장인 날의 사유 칸 (`day_closed_reason` · 2026-10-09) ──────────
#
# ★왜 칸을 새로 두는가★ `closed_reason` 은 ⟪지금⟫ 의 값이라 화면이 그것으로
# ⟪오늘 하루 주문이 0건인가⟫ 를 가르려면 **글자를 파싱**해야 했다 — 폰 「🏛 거래소
# 정보」 가 `closed_reason.endsWith('휴장')` 로 그렇게 하고 있었다. 사유 문구를
# 한 글자만 고치면 그 판정이 조용히 뒤집힌다. 그리고 그 칸은 **장중에는 None** 이라
# 하루를 말할 수가 없다. 이 칸을 읽는 화면은 예약매매 카드·등록 화면 열두 곳이다
# (`lib/scheduledVenue.scheduledVenueTodayNote` → `dayClosedNote`).


@pytest.mark.parametrize("when,reason", HOLIDAYS_IN_SESSION)
@pytest.mark.parametrize("venue_id", sorted(VENUES))
def test_휴장일에는_하루_내내_사유를_준다(venue_id: str, when: str, reason: str):
    """★장중 시각에도 답한다★ `closed_reason` 이 입을 닫는 그 회가 이 칸의 쓸모다."""
    v = get_venue(venue_id)
    assert v.day_closed_reason(_at(when)) == reason
    # 같은 날 어느 시각이든 같은 말을 한다 — 카드에 박아 두어도 낡지 않는다.
    day = when.split(" ")[0]
    for hhmm in ("00:01", "08:00", "12:00", "15:31", "23:59"):
        assert v.day_closed_reason(_at(f"{day} {hhmm}")) == reason


@pytest.mark.parametrize("venue_id", sorted(VENUES))
def test_평소_영업일과_주말은_사유가_없다(venue_id: str):
    """★주말은 담지 않는다★ 그 줄은 이미 「평일 … 접수」 라 적고, 또 세우면 0을 말한다."""
    v = get_venue(venue_id)
    assert v.day_closed_reason(_at("2026-10-08 10:00")) is None   # 평범한 목요일
    assert v.day_closed_reason(_at("2026-10-08 07:30")) is None   # 같은 날 개장 전
    assert v.day_closed_reason(_at("2026-10-10 10:00")) is None   # 토요일
    assert v.day_closed_reason(_at("2026-10-11 10:00")) is None   # 일요일


@pytest.mark.parametrize("venue_id", sorted(VENUES))
def test_수능일은_휴장이_아니라_시간표가_옮겨진_날이다(venue_id: str):
    """★두 칸은 다른 사건이다★ 섞으면 열려 있는 장을 「휴장」 이라 적는다."""
    v = get_venue(venue_id)
    csat = _at("2026-11-19 10:30")
    assert v.day_closed_reason(csat) is None
    assert v.hours_today(csat) is not None


@pytest.mark.parametrize("venue_id", sorted(VENUES))
def test_달력을_모르는_해는_사유를_지어내지_않는다(venue_id: str):
    """★§178★ 모른다고 휴장이라 적으면 열려 있는 날 고객이 전략을 끈다."""
    v = get_venue(venue_id)
    assert v.day_closed_reason(_at("2028-10-09 10:00")) is None


def test_목록_API_와_상태_API_가_같은_칸을_준다():
    """화면 열두 곳이 이 칸을 읽는다 — 목록에서 빠지면 전부 0픽셀이다."""
    from app.api.routes.venues import venue_status

    rows = list_venues()
    for r in rows:
        assert "day_closed_reason" in r
        # 사유가 있으면 그 날은 열려 있을 수 없다.
        if r["day_closed_reason"]:
            assert r["currently_open"] is False
    for vid in sorted(VENUES):
        assert "day_closed_reason" in venue_status(vid)
