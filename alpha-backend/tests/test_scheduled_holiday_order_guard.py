# -*- coding: utf-8 -*-
"""휴장일에 **국내주식 예약매매가 주문을 내지 않는가** — 그리고 코인·해외는 막히지 않는가.

★고정하는 것은 '날짜' 가 아니라 '고객이 거절 폭탄과 오해를 겪지 않는가' 다★
예약매매 엔진 루프에는 개장일 게이트가 없었다(24시간 30초 폴링). 조건이 맞으면
휴장일에도 실제로 주문을 냈고, 증권사가 "장 시작 전" 으로 거절하면 30초 뒤 똑같이
다시 냈다. 추석 연휴 나흘이면 한 전략이 1만 번 가까이 거절당한다. 화면에 남는 문구는
"진입 조건은 충족했으나 주문이 체결되지 않았습니다" — 고객은 계좌가 고장난 줄 안다.

더 나쁜 자리: 서킷브레이커는 그 거절을 `_MARKET_CLOSED_HINTS`(한국어 문구 목록)로
걸러야만 카운터를 올리지 않는다. 목록에 없는 문구로 거절하는 경로에서는 3연속 실패로
**전략이 영구 정지**(자동 재개 없음)된다.

★반대 방향을 더 크게 고정한다★ 코인은 24시간이고 미국장은 한국 공휴일과 무관하다.
이 가드가 그쪽으로 새면 고객이 매매를 통째로 잃는다 — 휴장일에도 반드시 None 이어야
한다. 달력이 없는 해(2028)도 막지 않는다.
"""
from datetime import datetime, timezone, timedelta

import pytest

import app.engine.scheduled_strategy_engine as E

_KST = timezone(timedelta(hours=9))


class _S:
    """엔진이 가드에서 읽는 필드만 가진 최소 전략."""
    def __init__(self, asset_class="stock"):
        self.asset_class = asset_class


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


# (설명, KST 시각, 기대 사유 일부) — 장중 시각을 쓴다(종가 시각과 무관한 경로).
CLOSED_DAYS = [
    ("추석 연휴 목요일", datetime(2026, 9, 24, 10, 30, tzinfo=_KST), "추석"),
    ("추석 금요일", datetime(2026, 9, 25, 13, 0, tzinfo=_KST), "추석"),
    ("한글날", datetime(2026, 10, 9, 9, 5, tzinfo=_KST), "한글날"),
    ("신정", datetime(2026, 1, 1, 11, 0, tzinfo=_KST), "신정"),
    ("삼일절 대체공휴일", datetime(2026, 3, 2, 10, 0, tzinfo=_KST), "삼일절"),
    ("연말 폐장일", datetime(2026, 12, 31, 10, 0, tzinfo=_KST), "폐장"),
    ("설날 연휴(2027)", datetime(2027, 2, 8, 10, 0, tzinfo=_KST), "설날"),
    ("토요일", datetime(2026, 9, 26, 10, 0, tzinfo=_KST), "주말"),
    ("일요일", datetime(2026, 9, 27, 10, 0, tzinfo=_KST), "주말"),
]

OPEN_DAYS = [
    ("평범한 수요일", datetime(2026, 9, 23, 10, 0, tzinfo=_KST)),
    ("추석 연휴 직후 첫 영업일", datetime(2026, 9, 28, 10, 0, tzinfo=_KST)),
    ("설 연휴 직후 첫 영업일(2027)", datetime(2027, 2, 10, 10, 0, tzinfo=_KST)),
    ("달력이 없는 해(2028)", datetime(2028, 9, 25, 10, 0, tzinfo=_KST)),
]


class TestBlocksKrStockOnClosedDays:
    @pytest.mark.parametrize("label,now,reason", CLOSED_DAYS)
    def test_returns_reason(self, at_kst, label, now, reason):
        at_kst(now)
        got = E._kr_stock_closed(_S("stock"))
        assert got is not None, f"{label}: 휴장일인데 주문을 막지 않는다"
        assert reason in got, f"{label}: 사유가 '{reason}' 을 담지 않는다 — 실제 '{got}'"


class TestNeverBlocksTradingDays:
    """★영업일을 막으면 고객이 그날 매매를 통째로 잃는다★"""

    @pytest.mark.parametrize("label,now", OPEN_DAYS)
    def test_returns_none(self, at_kst, label, now):
        at_kst(now)
        assert E._kr_stock_closed(_S("stock")) is None, f"{label}: 영업일을 막았다"


class TestNeverBlocksOtherAssetClasses:
    """코인은 24시간, 미국장은 한국 공휴일과 무관 — 한 건도 막으면 안 된다."""

    @pytest.mark.parametrize("label,now,reason", CLOSED_DAYS)
    @pytest.mark.parametrize("ac", ["crypto", "spot", "futures", "us_stock",
                                    "kr_futures", "kr_options", None])
    def test_not_blocked(self, at_kst, ac, label, now, reason):
        at_kst(now)
        assert E._kr_stock_closed(_S(ac)) is None, \
            f"{label}: asset_class={ac} 가 한국 휴장일에 막혔다"


class TestGuardIsWiredIntoEveryOrderPath:
    """가드가 **주문을 내는 네 갈래 전부**에 걸려 있는가.

    함수만 맞고 호출부가 빠지면 고객에게는 아무것도 달라지지 않는다.
    """

    def test_all_four_branches_call_guard(self):
        import inspect
        src = inspect.getsource(E._evaluate_one)
        assert src.count("_kr_stock_closed(strategy)") >= 4, (
            "진입·분할매수·분할매도·보유중 네 갈래 모두에 개장일 가드가 있어야 한다 — "
            f"실제 {src.count('_kr_stock_closed(strategy)')}곳"
        )
