# -*- coding: utf-8 -*-
"""예약매매 국내 게이트가 수능일 시간표를 아는가.

★회귀는 '날짜'가 아니라 '고객이 주문 기회를 잃지 않는가'로 고정한다★
`market_hours` 는 `e14a7c51` 로 수능일(정규시장 10:00~16:30 순연)을 알게 됐지만
예약매매 엔진은 그 판정을 쓰지 않는다 — `_kr_offhours_note` 가 `app/core/venues`
의 `open_time`/`close_time`(KRX 09:00~15:30 고정)을 직접 읽었다. 그래서
`venue='krx'` 전략은 수능일에 두 가지를 겪었다:
  ㉠ 09:00~10:00 — 닫힌 장에 30초마다 주문을 내고 거절당한다(3연속이면 서킷
     브레이커로 전략 영구 정지).
  ㉡ 15:30~16:30 — **실제로 열린 장에서** "평일 09:00~15:30 입니다" 로 거부당해
     접수되는 주문을 한 시간 통째로 잃는다.
㉡ 가 더 크다 — 그래서 이 파일의 중심 회귀다.

★NXT 는 나중에 사실 쪽으로 뒤집혔다★ 이 파일은 한동안 "NXT 창은 수능일에도
좁아지지 않는다" 를 회귀로 박고 있었다(그때는 확인된 표가 없었다). 그 뒤 출처
두 곳에서 **수능일 넥스트레이드 프리마켓 미운영**이 확인돼, 08:00~10:00 은
'닫혀 있어야 한다' 로 바뀌었다. 오후·저녁(마감 20:00)은 그대로 지킨다.
"""
from __future__ import annotations

from datetime import datetime, time, timedelta, timezone

import pytest

import app.engine.scheduled_strategy_engine as E
from app.core.venues import VENUES, get_venue

KST = timezone(timedelta(hours=9))

CSAT = ["2026-11-19", "2027-11-18"]      # market_holidays._KR_SPECIAL 이 아는 두 해


def _at(s: str) -> datetime:
    return datetime.strptime(s, "%Y-%m-%d %H:%M").replace(tzinfo=KST)


class _S:
    """엔진이 보는 최소 전략 — asset_class 와 venue 만 읽는다."""
    def __init__(self, venue: str = "krx", asset_class: str = "stock"):
        self.venue = venue
        self.asset_class = asset_class


# ── ㉡ 열린 장을 막지 않는가 (가장 큰 손실) ──────────────────────────────
@pytest.mark.parametrize("day", CSAT)
@pytest.mark.parametrize("hhmm", ["15:31", "15:45", "16:00", "16:29"])
def test_수능일_15시30분_이후_한시간은_열려_있다(day: str, hhmm: str):
    when = _at(f"{day} {hhmm}")
    assert when.weekday() < 5
    assert E._kr_offhours_note(_S("krx"), when) is None, \
        f"{day} {hhmm} — 실제로 열린 장에서 KRX 주문을 막았다(고객이 한 시간을 잃는다)"
    assert get_venue("krx").is_open(when) is True
    assert get_venue("krx").closed_reason(when) is None


# ── ㉠ 아직 열리지 않은 장으로 주문을 내보내지 않는가 ────────────────────
@pytest.mark.parametrize("day", CSAT)
@pytest.mark.parametrize("hhmm", ["09:00", "09:30", "09:59"])
def test_수능일_10시_전에는_주문을_내보내지_않는다(day: str, hhmm: str):
    when = _at(f"{day} {hhmm}")
    note = E._kr_offhours_note(_S("krx"), when)
    assert note is not None, f"{day} {hhmm} — 아직 열리지 않은 장에 주문을 내보낸다"
    assert get_venue("krx").is_open(when) is False


# ── 문구가 그 날의 실제 시간표를 말하는가 (§178) ─────────────────────────
@pytest.mark.parametrize("day", CSAT)
def test_거부_문구가_평일_09시_15시30분이라고_거짓말하지_않는다(day: str):
    note = E._kr_offhours_note(_S("krx"), _at(f"{day} 09:30"))
    assert "09:00~15:30" not in note, f"수능일에 평소 시간표를 말한다: {note}"
    assert "수능" in note and "10:00~16:30" in note, note
    assert "오늘 10:00" in note, f"재개 시각도 그날 것이어야 한다: {note}"

    late = E._kr_offhours_note(_S("krx"), _at(f"{day} 16:45"))
    assert "10:00~16:30" in late and "09:00~15:30" not in late, late

    reason = get_venue("krx").closed_reason(_at(f"{day} 09:30"))
    assert "수능" in reason and "10:00~16:30" in reason, reason


@pytest.mark.parametrize("day", CSAT)
def test_전날_저녁_안내가_다음날_10시를_가리킨다(day: str):
    """전날 밤에 뜨는 '언제부터 다시 평가' 가 09:00 이면 한 시간을 틀린다."""
    prev = _at(f"{day} 09:00") - timedelta(days=1)
    assert prev.weekday() < 5, "전날이 평일인 두 해만 다룬다"
    note = E._kr_offhours_note(_S("krx"), prev.replace(hour=22, minute=0))
    mmdd = _at(f"{day} 09:00").strftime("%m/%d")
    assert f"{mmdd} 10:00" in note, note


# ── 막는 쪽으로 기울지 않았는가 ─────────────────────────────────────────
@pytest.mark.parametrize("day", CSAT)
@pytest.mark.parametrize("venue_id", ["nxt", "auto"])
@pytest.mark.parametrize("hhmm", ["10:00", "16:00", "16:31", "19:59"])
def test_NXT_와_SOR_의_오후_저녁은_수능일에도_잘리지_않는다(venue_id, day, hhmm):
    """★막는 쪽으로 기울지 않았는가★ NXT 애프터마켓 **마감은 그 날도 20:00** 이다.

    KRX 표(10:00~16:30)를 그대로 얹었다면 16:30~20:00 세 시간 반이 잘렸을 자리다.
    """
    when = _at(f"{day} {hhmm}")
    assert E._kr_offhours_note(_S(venue_id), when) is None, \
        f"{venue_id} {day} {hhmm} — 확인되지 않은 축소로 고객 매매를 없앴다"
    assert get_venue(venue_id).is_open(when) is True


@pytest.mark.parametrize("day", CSAT)
@pytest.mark.parametrize("venue_id", ["nxt", "auto"])
@pytest.mark.parametrize("hhmm", ["08:00", "09:30", "09:59"])
def test_NXT_프리마켓은_수능일에_열리지_않는다(venue_id, day, hhmm):
    """★이 파일이 한 번 반대로 박아 뒀던 자리다★

    앞선 회차는 "확인된 표가 없으니 NXT 는 옮기지 않는다" 고 판단했고, 이 테스트는
    그 판단을 '좁아지지 않는다' 로 고정하고 있었다. 그 뒤 출처 두 곳에서 **수능일
    넥스트레이드 프리마켓 미운영**(메인 10:00 개시 · 애프터 마감 20:00 유지)이
    확인돼(`market_holidays._NXT_SPECIAL`) 사실 쪽으로 뒤집는다.

    고치기 전에는 08:00~10:00 두 시간 동안 화면이 '개장 중' 이라 말했고,
    `venue='nxt'|'auto'` 전략은 열리지도 않은 시장에 30초마다 주문을 내고
    거절당했다(3연속이면 서킷브레이커로 전략 영구 정지).
    """
    when = _at(f"{day} {hhmm}")
    reason = get_venue(venue_id).closed_reason(when)
    assert get_venue(venue_id).is_open(when) is False
    assert "수능" in (reason or "") and "10:00~20:00" in (reason or ""), reason
    note = E._kr_offhours_note(_S(venue_id), when)
    assert note is not None and "수능" in note, note


@pytest.mark.parametrize("venue_id", sorted(VENUES))
def test_평범한_영업일_시간표는_그대로다(venue_id: str):
    v = get_venue(venue_id)
    day = _at("2026-08-28 10:00").date()            # 금 · 특례 없음
    assert v.hours_on(day) == (v.open_time, v.close_time, None)
    assert E._kr_offhours_note(_S(venue_id), _at("2026-08-28 10:00")) is None
    note = E._kr_offhours_note(_S(venue_id), _at("2026-08-28 21:00"))
    assert note is not None and "수능" not in note, note


def test_KRX_평일_15시31분은_수능이_아니면_여전히_닫혀_있다():
    """순연을 상시로 풀어버리지 않았는가 — 그러면 매일 한 시간을 오발주한다."""
    assert E._kr_offhours_note(_S("krx"), _at("2026-08-28 15:31")) is not None
    assert get_venue("krx").is_open(_at("2026-08-28 15:31")) is False


def test_달력을_모르는_해는_평소_시간표를_쓴다():
    """★§178★ 모른다고 10:00 개장으로 자르면 매년 한 시간을 없앤다."""
    krx = get_venue("krx")
    d = _at("2029-11-15 10:00").date()               # 목 · _KR_SPECIAL 에 없는 해
    assert krx.hours_on(d) == (time(9, 0), time(15, 30), None)
    assert E._kr_offhours_note(_S("krx"), _at("2029-11-15 09:30")) is None


def test_수능일에도_코인과_해외는_건드리지_않는다():
    for ac in ("crypto", "us_stock", "futures"):
        assert E._kr_offhours_note(_S("krx", ac), _at("2026-11-19 09:30")) is None


def test_수능일_KRX_개장분이_한_해에_한번만_옮겨진다():
    """표가 새는지 — 2026 에 특례가 걸린 날은 정확히 하루여야 한다."""
    krx = get_venue("krx")
    d = _at("2026-01-01 10:00").date()
    shifted = [x for x in (d + timedelta(days=i) for i in range(365))
               if krx.hours_on(x)[2] is not None]
    assert shifted == [_at("2026-11-19 10:00").date()], shifted

# ── `GET /api/venues` 가 ⟪그 날의 시간표⟫ 를 말하는가 (2026-10-09) ──────────
#
# ★서버가 한 응답 안에서 두 가지 말을 하고 있었다★ 수능일 15:45 KST 의 KRX ::
#   `currently_open: true` · `closed_reason: null` · 그런데 `close_time: "15:30"` 다.
# 그 두 칸을 그리는 화면(폰 「🏛 거래소 정보」 `app/venues.tsx` 의 「개장」·「폐장」)은
# **열려 있는 장을 15:30 에 닫힌다고** 적었다 — 고객이 실제로 접수되는 한 시간을
# 안 쓴다. `closed_reason` 은 장중에 `None` 이라 그 회에 아무 말도 하지 않는다.
def test_수능일_목록API가_그날_시간표를_함께_준다():
    krx = get_venue("krx")
    when = _at("2026-11-19 15:45")
    assert krx.is_open(when) is True and krx.closed_reason(when) is None
    # 평소 표는 그대로 둔다 — 없애면 「평소는 몇 시인가」 를 화면이 못 적는다.
    assert krx.open_time == time(9, 0) and krx.close_time == time(15, 30)
    assert krx.hours_today(when) == {"open": "10:00", "close": "16:30", "reason": "수능"}


@pytest.mark.parametrize("venue_id,expect", [
    ("krx", {"open": "10:00", "close": "16:30", "reason": "수능"}),
    # ★NXT 표를 KRX 로 덮지 않았는가★ 그 날 넥스트레이드 마감은 20:00 그대로다.
    ("nxt", {"open": "10:00", "close": "20:00", "reason": "수능"}),
    ("auto", {"open": "10:00", "close": "20:00", "reason": "수능"}),
])
@pytest.mark.parametrize("day", CSAT)
def test_수능일_세_거래소_시간표가_각자의_표를_따른다(venue_id: str, expect: dict, day: str):
    assert get_venue(venue_id).hours_today(_at(f"{day} 11:00")) == expect


@pytest.mark.parametrize("venue_id", sorted(VENUES))
@pytest.mark.parametrize("when", ["2026-08-28 10:00", "2026-10-12 10:00",
                                  "2029-11-15 10:00"])
def test_평소와_같은_날은_그날_시간표가_없다(venue_id: str, when: str):
    """★칸을 늘려 화면을 어지럽히지 않는다★ 모르는 해(2029)도 같다(§178)."""
    assert get_venue(venue_id).hours_today(_at(when)) is None


def test_목록API_의_칸_이름과_꼴이_고정이다():
    """화면이 읽는 칸이라 이름이 바뀌면 조용히 0픽셀이 된다."""
    from app.core.venues import list_venues
    rows = list_venues()
    assert len(rows) == len(VENUES)
    for r in rows:
        assert "hours_today" in r, r
        ht = r["hours_today"]
        assert ht is None or sorted(ht) == ["close", "open", "reason"], ht
