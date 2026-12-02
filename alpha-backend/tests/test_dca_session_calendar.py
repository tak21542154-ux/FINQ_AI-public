"""시간 분할 DCA — 그 날 실제 시장 시간표를 따르는가 (2026-08-27).

이 파일은 '날짜 계산이 맞는가' 가 아니라 **고객 돈이 열리지도 않은 창으로
나가지 않는가 · 고른 세션의 뜻이 그 날만 달라지지 않는가** 를 고정한다.

수정 전 로직(`datetime.now()` 나이브 + 달력을 전혀 안 봄)에서는:
  · 수능일 15:25 → '정규장 종가' 로 50% 매수. 그 날 15:25 는 **장 한복판**이다
    (정규장 10:00~16:30). 종가에 사겠다는 전략이 마감 한 시간 전에 산다.
  · 수능일 16:00 → '시간외종가' 로 25% 매수. 그 날 16:00 은 **아직 정규장**이다.
  · 추석·한글날·주말 → 그 날도 세 세션이 그대로 살아 매수 신호를 낸다.
  · 서버가 UTC 면(Render 에 TZ 설정이 없다) 한국 15:25 가 06:25 로 읽혀
    **어느 세션에도 안 걸린다** — 전략이 한 주도 사지 못한다.
"""
from __future__ import annotations

import datetime as _dt

import pytest

pd = pytest.importorskip("pandas")

from app.strategies.library import time_separated_dca as dca


KST = dca._KST


def _candles(prev: float = 70_000.0, last: float = 70_100.0):
    """변동성 필터(±5%)에 걸리지 않는 최소 캔들 2개."""
    return pd.DataFrame([
        {"open": prev, "high": prev, "low": prev, "close": prev},
        {"open": last, "high": last, "low": last, "close": last},
    ])


@pytest.fixture
def at(monkeypatch):
    """`evaluate` 안의 현재시각을 **KST 벽시계**로 못박는다."""
    def _at(iso: str):
        fixed = _dt.datetime.fromisoformat(iso).replace(tzinfo=KST)

        class _FixedDatetime(_dt.datetime):
            @classmethod
            def now(cls, tz=None):
                return fixed if tz is None else fixed.astimezone(tz)

        monkeypatch.setattr(dca, "datetime", _FixedDatetime)
    return _at


# ── 수능일: 세 세션이 함께 밀린다 ────────────────────────────────────────────

def test_수능일_1525는_장중이라_종가세션이_아니다(at):
    """그 날 정규장은 16:30 마감 — 15:25 에 '종가' 로 사면 한 시간 이르다."""
    at("2026-11-19T15:25")
    sig = dca.evaluate("005930", _candles())
    assert sig.action == "hold", sig.reason
    assert "세션 외" in sig.reason


def test_수능일_종가세션은_1625로_밀린다(at):
    at("2026-11-19T16:25")
    sig = dca.evaluate("005930", _candles())
    assert sig.action == "buy"
    assert sig.meta["session"] == "regular_close"
    assert sig.meta["session_shift_minutes"] == 60


def test_수능일_1600은_아직_정규장이다(at):
    """수정 전에는 이 시각이 '시간외종가' 였다. 그 날 16:00 은 정규장이다."""
    at("2026-11-19T16:00")
    sig = dca.evaluate("005930", _candles())
    assert sig.action == "buy"
    assert sig.meta["session"] == "regular_close"


def test_수능일_시간외단일가_개시는_1700이다(at):
    at("2026-11-19T17:00")
    sig = dca.evaluate("005930", _candles())
    assert sig.action == "buy"
    assert sig.meta["session"] == "after_market_close"
    assert sig.meta["session_shift_minutes"] == 60


def test_수능일_단일가_마감은_밀리지_않는다(at):
    """★개시만 밀린다★ 마감 18:00 은 그대로 — 통째로 밀면 닫힌 창에 주문한다."""
    at("2026-11-19T18:00")
    sig = dca.evaluate("005930", _candles())
    assert sig.action == "buy"
    assert sig.meta["session"] == "after_market_evening"
    assert sig.meta["session_shift_minutes"] == 0


def test_수능일_이유에_시간표_반영이_보인다(at):
    at("2026-11-19T16:25")
    sig = dca.evaluate("005930", _candles())
    assert "+60분" in sig.reason


def test_2027학년도_수능일도_같다(at):
    at("2027-11-18T16:25")
    sig = dca.evaluate("005930", _candles())
    assert sig.action == "buy"
    assert sig.meta["session_shift_minutes"] == 60


# ── 휴장일·주말: 세션이 아예 없다 ────────────────────────────────────────────

@pytest.mark.parametrize("iso,name", [
    ("2026-09-24T15:25", "추석 연휴"),
    ("2026-10-09T15:25", "한글날"),
    ("2026-01-01T15:25", "신정"),
])
def test_휴장일에는_매수세션이_없다(at, iso, name):
    at(iso)
    sig = dca.evaluate("005930", _candles())
    assert sig.action == "hold", sig.reason
    assert sig.meta["market_closed"] == name


@pytest.mark.parametrize("iso", ["2026-11-21T15:25", "2026-11-22T15:25"])
def test_주말에는_매수세션이_없다(at, iso):
    at(iso)
    sig = dca.evaluate("005930", _candles())
    assert sig.action == "hold", sig.reason
    assert sig.meta["market_closed"] == "주말"


# ── 평소·모르는 해: 아무것도 바뀌지 않는다 ──────────────────────────────────

def test_평일에는_평소_시각_그대로(at):
    at("2026-11-18T15:25")
    sig = dca.evaluate("005930", _candles())
    assert sig.action == "buy"
    assert sig.meta["session"] == "regular_close"
    assert sig.meta["session_shift_minutes"] == 0


def test_달력_없는_해는_영업일을_막지_않는다(at):
    """★모르는 해는 막지 않는다★ 2029 달력은 없다 — 평소대로 산다."""
    at("2029-11-15T15:25")
    sig = dca.evaluate("005930", _candles())
    assert sig.action == "buy"
    assert sig.meta["session_shift_minutes"] == 0


def test_세_세션_가중치_합은_그대로_1이다():
    sessions = dca.default_params()["sessions"]
    assert sum(s["weight"] for s in sessions) == pytest.approx(1.0)


# ── 앵커 없는 세션표(코인)는 국내 달력에 매이지 않는다 ──────────────────────

_CRYPTO = [
    {"name": "morning", "hour": 9, "minute": 0, "weight": 0.33},
    {"name": "afternoon", "hour": 15, "minute": 0, "weight": 0.33},
    {"name": "evening", "hour": 21, "minute": 0, "weight": 0.34},
]


def test_코인_세션표는_추석에도_돈다(at):
    at("2026-09-24T15:00")
    sig = dca.evaluate("BTC/KRW", _candles(), {"sessions": _CRYPTO})
    assert sig.action == "buy"
    assert sig.meta["session"] == "afternoon"


def test_코인_세션표는_수능일에도_밀리지_않는다(at):
    at("2026-11-19T15:00")
    sig = dca.evaluate("BTC/KRW", _candles(), {"sessions": _CRYPTO})
    assert sig.action == "buy"
    assert sig.meta["session"] == "afternoon"
    assert sig.meta["session_shift_minutes"] == 0


def test_앵커없는_세션표는_주말에도_돈다(at):
    at("2026-11-21T21:00")
    sig = dca.evaluate("BTC/KRW", _candles(), {"sessions": _CRYPTO})
    assert sig.action == "buy"


# ── 서버 표준시가 무엇이든 세션은 KST 벽시계로 읽는다 ───────────────────────

def test_세션시각은_KST_벽시계다(monkeypatch):
    """UTC 서버에서 한국 15:25 는 06:25 다. 그래도 종가 세션에 걸려야 한다."""
    utc_now = _dt.datetime(2026, 11, 18, 6, 25, tzinfo=_dt.timezone.utc)

    class _UtcDatetime(_dt.datetime):
        @classmethod
        def now(cls, tz=None):
            return utc_now.replace(tzinfo=None) if tz is None else utc_now.astimezone(tz)

    monkeypatch.setattr(dca, "datetime", _UtcDatetime)
    sig = dca.evaluate("005930", _candles())
    assert sig.action == "buy", sig.reason
    assert sig.meta["session"] == "regular_close"


# ── 앵커 오프셋 자체 ────────────────────────────────────────────────────────

def test_수능일_앵커_오프셋은_셋이_같지_않다():
    """정규장 +60 · 단일가 개시 +60 · 단일가 마감 0. 한 값으로 밀면 틀린다."""
    off = dca._kr_session_offsets(_dt.date(2026, 11, 19))
    assert off == {"regular_close": 60, "after_open": 60, "after_close": 0}


def test_평일_앵커_오프셋은_전부_0():
    assert set(dca._kr_session_offsets(_dt.date(2026, 11, 18)).values()) == {0}
