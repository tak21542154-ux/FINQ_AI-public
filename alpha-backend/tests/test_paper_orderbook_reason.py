"""모의투자 호가창이 비었을 때의 사유 — 장외를 「연동 안 됨」이라 부르지 않는다.

★고객이 겪던 일★ 퇴근 뒤(장외)에 데스크톱 모의투자 패널을 열면 호가창이 비고
그 아래에 「실시간 호가가 연동되지 않아 현재가만 제공합니다」가 떴다
(`PaperTradingPanel.tsx:624` 가 서버 `reason` 을 **그대로** 적는다). 국내주식
실호가는 장중에 KIS 10호가로 실제로 들어오는데(`paper_market._kis_depth`),
장외에는 그 함수를 부르지 않을 뿐이다 — 즉 그 문장은 거짓이었고, 고객은
「이 제품은 호가창이 없다」로 읽었다.

★네트워크·시계를 타지 않는다★ 시각은 `now=` 로 주입하고, 시간표 판정은 실제
`market_hours` 를 그대로 태운다(`real_market_hours` — 이 파일이 재려는 것이
바로 그 규칙이라 픽스처가 덮으면 항상 통과한다).
"""
from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone

import pytest

from app.services.paper_orderbook_notice import (
    DEPTH_NOT_WIRED,
    DEPTH_NOT_WIRED_LABEL,
    OUT_OF_SESSION_LABEL,
    orderbook_reason,
    source_label,
)

pytestmark = pytest.mark.real_market_hours

KST = timezone(timedelta(hours=9))
EVENING = datetime(2026, 9, 17, 20, 30, tzinfo=KST)   # 목요일 저녁 — 장 마감
SATURDAY = datetime(2026, 9, 19, 11, 0, tzinfo=KST)   # 주말
OPEN = datetime(2026, 9, 17, 10, 30, tzinfo=KST)      # 장중


# ── 호가가 있으면 아무 말도 하지 않는다 ────────────────────────────────────

def test_depth_present_says_nothing():
    assert orderbook_reason("kr_stock", True, now=EVENING) == ""
    assert orderbook_reason("crypto", True) == ""


# ── 장외 국내주식 — «장 때문» 이라고 말한다 ────────────────────────────────

def test_closed_kr_stock_blames_the_session_not_the_wiring():
    txt = orderbook_reason("kr_stock", False, now=EVENING)
    assert "연동되지 않아" not in txt          # ★종전의 거짓말이 사라졌다★
    assert "장 마감" in txt
    assert "현재가만" in txt


def test_closed_kr_stock_tells_when_it_comes_back():
    """언제 다시 보이는지 — 다음 개장 시각과 정규장 시간표가 함께 온다."""
    txt = orderbook_reason("kr_stock", False, now=EVENING)
    assert "다음 개장 09/18 09:00" in txt      # market_hours 가 지은 문구 그대로
    assert "평일 09:00~15:30 (KST)" in txt


def test_weekend_points_at_monday():
    txt = orderbook_reason("kr_stock", False, now=SATURDAY)
    assert "다음 개장 09/21 09:00" in txt


def test_module_does_not_write_its_own_timetable():
    """시간표를 이 모듈이 짓지 않는다 — `market_hours` 한 벌을 옮기기만 한다."""
    from app.services import market_hours as mh

    sess = mh.session("kr_stock", EVENING)
    txt = orderbook_reason("kr_stock", False, now=EVENING)
    assert sess.label in txt and sess.schedule in txt


# ── 장중에는 한 글자도 바꾸지 않는다 ───────────────────────────────────────

def test_open_kr_stock_keeps_the_old_sentence():
    """장중인데 비었으면 사유를 모른다(키 미설정·조회 거절). 지어내지 않는다."""
    assert orderbook_reason("kr_stock", False, now=OPEN) == DEPTH_NOT_WIRED


# ── 다른 자산군은 손대지 않는다 ────────────────────────────────────────────

def test_us_stock_is_not_told_that_depth_comes_in_session():
    """미국주식은 장중에도 호가 출처가 없다(Yahoo) — 「정규장에는 온다」는 거짓이다."""
    txt = orderbook_reason("us_stock", False, now=EVENING)
    assert txt == DEPTH_NOT_WIRED


def test_always_open_markets_keep_the_old_sentence():
    for market in ("crypto", "spot", "futures"):
        assert orderbook_reason(market, False) == DEPTH_NOT_WIRED


# ── 시간 판정이 죽어도 호가창은 떠야 한다 ──────────────────────────────────

def test_falls_back_when_market_hours_raises(monkeypatch):
    from app.services import market_hours as mh

    def boom(market, now=None):
        raise RuntimeError("시간표 모듈이 죽었다")

    monkeypatch.setattr(mh, "session", boom)
    assert orderbook_reason("kr_stock", False, now=EVENING) == DEPTH_NOT_WIRED


# ── 라우트가 실제로 그 문장을 싣는가 ───────────────────────────────────────

def _snap(has_depth: bool):
    from app.services.paper_market import BookLevel, MarketSnapshot

    book = (BookLevel(price=70_000.0, qty=10),) if has_depth else ()
    return MarketSnapshot(
        code="005930", last_price=70_100.0, source="fdr_daily",
        ts=0.0, delayed=True, bids=book, asks=book,
    )


def _orderbook(monkeypatch, *, closed: bool, has_depth: bool = False):
    from app.api.routes import paper_trading as route
    from app.services import market_hours as mh

    async def fake_snapshot(code, market="kr_stock", **kw):
        return _snap(has_depth)

    def fixed_session(market, now=None):
        return mh.MarketSession(
            market=market, is_open=not closed,
            label="장 마감 (다음 개장 09/18 09:00)" if closed else "정규장",
            next_open=None, schedule="평일 09:00~15:30 (KST)", caveat="",
        )

    monkeypatch.setattr(route.svc, "snapshot", fake_snapshot)
    monkeypatch.setattr(mh, "session", fixed_session)
    return asyncio.run(route._orderbook_impl("005930", "kr_stock"))


def test_route_carries_the_session_reason(monkeypatch):
    body = _orderbook(monkeypatch, closed=True)
    assert body["available"] is False
    assert "연동되지 않아" not in body["reason"]
    assert "장 마감" in body["reason"] and "현재가만" in body["reason"]


def test_route_keeps_old_sentence_during_session(monkeypatch):
    body = _orderbook(monkeypatch, closed=False)
    assert body["reason"] == DEPTH_NOT_WIRED


def test_route_says_nothing_when_book_is_there(monkeypatch):
    body = _orderbook(monkeypatch, closed=True, has_depth=True)
    assert body["available"] is True
    assert body["reason"] == ""


# ── 출처 문구(`source_label`) — 사유 줄과 같은 말을 해야 한다 ──────────────
# ★고객이 겪던 일★ 장외에 모의투자를 열면 호가창 아래에는 「장 마감 …」이라고
# 적히는데, 바로 위 현재가 옆에는 「실시간 현재가 기준(호가 미연동)」이 그대로
# 붙어 있었다 — 한 화면이 두 말을 했다.

def test_label_stops_blaming_the_wiring_after_hours():
    txt = source_label(DEPTH_NOT_WIRED_LABEL, "kr_stock", False, now=EVENING)
    assert txt == OUT_OF_SESSION_LABEL
    assert "미연동" not in txt


def test_label_keeps_the_old_words_during_session():
    """장중에 비었으면 사유를 모른다 — 지어내지 않는다."""
    assert source_label(DEPTH_NOT_WIRED_LABEL, "kr_stock", False,
                        now=OPEN) == DEPTH_NOT_WIRED_LABEL


def test_label_untouched_when_book_is_there():
    assert source_label("실시간 호가 기준", "kr_stock", True,
                        now=EVENING) == "실시간 호가 기준"


def test_label_believes_has_depth_over_the_words():
    """★호가가 있다고 들었으면 「정규장 밖」이라 하지 않는다★ 문구가 우연히
    같아도(다른 자산군의 `describe_source` 한 벌) 호가가 있으면 거짓이 된다."""
    assert source_label(DEPTH_NOT_WIRED_LABEL, "kr_stock", True,
                        now=EVENING) == DEPTH_NOT_WIRED_LABEL


def test_label_untouched_for_other_branches():
    """지연 시세·시세 없음은 장 시간과 무관하게 참이다 — 한 글자도 안 바꾼다."""
    for other in ("지연 시세(전일 종가 기준)", "실시간 시세 없음", "실시간 호가 기준"):
        assert source_label(other, "kr_stock", False, now=EVENING) == other


def test_label_untouched_for_other_markets():
    """미국주식은 장중에도 호가가 없다 — 「정규장 밖」이 원인이 아니다."""
    for market in ("us_stock", "crypto", "spot", "futures"):
        assert source_label(DEPTH_NOT_WIRED_LABEL, market, False,
                            now=EVENING) == DEPTH_NOT_WIRED_LABEL


def test_label_falls_back_when_market_hours_raises(monkeypatch):
    from app.services import market_hours as mh

    def boom(market, now=None):
        raise RuntimeError("시간표 모듈이 죽었다")

    monkeypatch.setattr(mh, "session", boom)
    assert source_label(DEPTH_NOT_WIRED_LABEL, "kr_stock", False,
                        now=EVENING) == DEPTH_NOT_WIRED_LABEL


def test_label_matches_what_describe_source_actually_says():
    """★자물쇠가 헐거워지면 바로 안다★ `describe_source` 가 문구를 바꾸면
    이 시험이 깨진다 — 조용히 옛말로 돌아가지 않도록."""
    from app.services.paper_market import describe_source

    assert describe_source(_live_snap(False)) == DEPTH_NOT_WIRED_LABEL


# ── 라우트가 두 응답 모두에 그 문구를 싣는가 ───────────────────────────────

def _live_snap(has_depth: bool):
    """지연이 아닌(= 실시간 현재가) 스냅샷 — 「(호가 미연동)」 갈래로 간다."""
    from app.services.paper_market import BookLevel, MarketSnapshot

    book = (BookLevel(price=70_000.0, qty=10),) if has_depth else ()
    return MarketSnapshot(
        code="005930", last_price=70_100.0, source="kis_rest",
        ts=0.0, delayed=False, bids=book, asks=book,
    )


def _call(monkeypatch, impl: str, *, closed: bool, has_depth: bool = False):
    from app.api.routes import paper_trading as route
    from app.services import market_hours as mh

    async def fake_snapshot(code, market="kr_stock", **kw):
        return _live_snap(has_depth)

    def fixed_session(market, now=None):
        return mh.MarketSession(
            market=market, is_open=not closed,
            label="장 마감 (다음 개장 09/18 09:00)" if closed else "정규장",
            next_open=None, schedule="평일 09:00~15:30 (KST)", caveat="",
        )

    monkeypatch.setattr(route.svc, "snapshot", fake_snapshot)
    monkeypatch.setattr(mh, "session", fixed_session)
    return asyncio.run(getattr(route, impl)("005930", "kr_stock"))


def test_quote_route_label_after_hours(monkeypatch):
    body = _call(monkeypatch, "_quote_impl", closed=True)
    assert body["source_label"] == OUT_OF_SESSION_LABEL


def test_quote_route_label_during_session(monkeypatch):
    body = _call(monkeypatch, "_quote_impl", closed=False)
    assert body["source_label"] == DEPTH_NOT_WIRED_LABEL


def test_orderbook_route_label_agrees_with_its_own_reason(monkeypatch):
    body = _call(monkeypatch, "_orderbook_impl", closed=True)
    assert body["source_label"] == OUT_OF_SESSION_LABEL
    assert "미연동" not in body["source_label"]
    assert "장 마감" in body["reason"]        # 두 줄이 같은 말을 한다


def test_orderbook_route_label_during_session(monkeypatch):
    body = _call(monkeypatch, "_orderbook_impl", closed=False)
    assert body["source_label"] == DEPTH_NOT_WIRED_LABEL
    assert body["reason"] == DEPTH_NOT_WIRED
