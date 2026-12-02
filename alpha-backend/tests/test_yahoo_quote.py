"""yahoo_quote 서비스 테스트 (test_yahoo_quote.py)

Yahoo Finance v8 chart HTTP 는 전부 목킹 — 실호출 금지, 결정적.
검증: meta 파싱 · change_pct 계산 · prev_close 폴백 · 실패(비200/예외/필드누락) 시 None ·
      배치 부분 성공 · TTL 캐시(반복 호출 억제).
"""
import pytest
from unittest.mock import patch, MagicMock

import app.services.yahoo_quote as yq


@pytest.fixture(autouse=True)
def _clear_cache():
    yq._cache.clear()
    yield
    yq._cache.clear()


class _FakeResp:
    def __init__(self, status_code=200, payload=None):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        return self._payload


def _chart(price, prev, *, state="REGULAR", currency="USD", ts=1_700_000_000,
           prev_key="chartPreviousClose"):
    meta = {"currency": currency, "regularMarketTime": ts, "marketState": state}
    if price is not None:
        meta["regularMarketPrice"] = price
    if prev is not None:
        meta[prev_key] = prev
    return {"chart": {"result": [{"meta": meta}]}}


def test_parse_basic_fields():
    """v8 chart meta → 표준 dict(price/prev_close/currency/source/market_state)."""
    with patch("httpx.get", return_value=_FakeResp(200, _chart(230.0, 220.0))):
        q = yq.fetch_us_quote("AAPL")
    assert q is not None
    assert q["symbol"] == "AAPL"
    assert q["price"] == 230.0
    assert q["prev_close"] == 220.0
    assert q["currency"] == "USD"
    assert q["market_state"] == "REGULAR"
    assert q["source"] == "yahoo"


def test_change_pct_computed():
    """change_pct = (price-prev)/prev*100."""
    with patch("httpx.get", return_value=_FakeResp(200, _chart(110.0, 100.0))):
        q = yq.fetch_us_quote("TEST")
    assert q["change_pct"] == 10.0


def test_previous_close_fallback_key():
    """chartPreviousClose 없고 previousClose 만 있어도 파싱."""
    payload = _chart(50.0, 40.0, prev_key="previousClose")
    with patch("httpx.get", return_value=_FakeResp(200, payload)):
        q = yq.fetch_us_quote("XYZ")
    assert q is not None
    assert q["prev_close"] == 40.0
    assert q["change_pct"] == 25.0


def test_non_200_returns_none():
    """비200(예: 401/429/차단) → None(예외 없음)."""
    with patch("httpx.get", return_value=_FakeResp(401, {})):
        assert yq.fetch_us_quote("AAPL") is None


def test_exception_returns_none():
    """네트워크 예외 → None(예외 전파 안 함)."""
    with patch("httpx.get", side_effect=RuntimeError("blocked")):
        assert yq.fetch_us_quote("AAPL") is None


def test_missing_price_returns_none():
    """regularMarketPrice 누락 → None(가짜 생성 금지)."""
    payload = _chart(None, 100.0)
    with patch("httpx.get", return_value=_FakeResp(200, payload)):
        assert yq.fetch_us_quote("AAPL") is None


def test_cache_suppresses_repeat_calls():
    """TTL 내 반복 호출은 httpx 를 1회만 수행."""
    m = MagicMock(return_value=_FakeResp(200, _chart(230.0, 220.0)))
    with patch("httpx.get", m):
        yq.fetch_us_quote("AAPL")
        yq.fetch_us_quote("AAPL")
    assert m.call_count == 1


def test_batch_partial_success():
    """fetch_us_quotes: 성공 심볼만 dict 로, 실패 심볼은 제외."""
    def _side_effect(url, *a, **k):
        return _FakeResp(200, _chart(230.0, 220.0)) if "AAPL" in url else _FakeResp(404, {})

    with patch("httpx.get", side_effect=_side_effect):
        out = yq.fetch_us_quotes(["AAPL", "BADX"])
    assert set(out.keys()) == {"AAPL"}
    assert out["AAPL"]["price"] == 230.0
