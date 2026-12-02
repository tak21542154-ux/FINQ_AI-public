"""market_dashboard 라우터 테스트 (test_market_dashboard.py)

외부 API(업비트/FDR)는 전부 목킹 — 실호출 금지, 결정적.
검증: overview shape · movers(coin/kr_stock/us_stock) · quote · guide 섹션 ·
      빈데이터 정직(가짜 금지) · 인증 게이트 · 캐시 · guide 금지어 없음.
"""
import json

import pytest
from unittest.mock import patch
from fastapi.testclient import TestClient

import app.api.routes.market_dashboard as md


@pytest.fixture(autouse=True)
def _clear_cache():
    """테스트 간 TTL 캐시 격리."""
    md._cache.clear()
    yield
    md._cache.clear()


@pytest.fixture
def client():
    from main import app
    return TestClient(app)


# 목 데이터 ────────────────────────────────────────────────────────────────────
_UPBIT_ROWS = [
    {"market": "KRW-BTC", "trade_price": 85_000_000,
     "signed_change_rate": 0.031, "acc_trade_price_24h": 5_000_000_000},
    {"market": "KRW-ETH", "trade_price": 4_500_000,
     "signed_change_rate": -0.012, "acc_trade_price_24h": 2_000_000_000},
    {"market": "KRW-XRP", "trade_price": 800,
     "signed_change_rate": 0.055, "acc_trade_price_24h": 800_000_000},
    {"market": "KRW-SOL", "trade_price": 200_000,
     "signed_change_rate": 0.02, "acc_trade_price_24h": 600_000_000},
]
_INDICES = [
    {"symbol": "KS11", "name": "코스피", "value": 2700.5, "change_pct": 0.42},
    {"symbol": "KQ11", "name": "코스닥", "value": 850.1, "change_pct": -0.31},
]
_US_INDICES = [
    {"symbol": "US500", "name": "S&P500", "value": 5400.2, "change_pct": 0.5},
    {"symbol": "IXIC", "name": "나스닥", "value": 17000.9, "change_pct": 0.8},
]
_FX = [{"name": "원/달러", "value": 1380.5, "change_pct": 0.15}]
_KR_STOCKS = [
    {"symbol": "005930", "name": "삼성전자", "price": 80000, "change_pct": 1.2, "volume": 1000},
    {"symbol": "000660", "name": "SK하이닉스", "price": 190000, "change_pct": -0.5, "volume": 500},
]
_US_STOCKS = [
    {"symbol": "AAPL", "name": "애플", "price": 230.1, "change_pct": 2.3, "volume": 9000},
    {"symbol": "NVDA", "name": "엔비디아", "price": 130.5, "change_pct": -1.1, "volume": 8000},
]


# 1. overview shape ─────────────────────────────────────────────────────────────
class TestOverview:
    def _patch_all(self):
        # fetch_us_quotes={} → Yahoo 전부 실패 가정, US 는 FDR 폴백 경로(결정적, 실호출 금지).
        return (
            patch.object(md, "_fetch_indices", return_value=list(_INDICES)),
            patch.object(md, "_fetch_us_indices", return_value=list(_US_INDICES)),
            patch.object(md, "_fetch_upbit_raw", return_value=list(_UPBIT_ROWS)),
            patch.object(md, "_fetch_stock_quotes", return_value=list(_US_STOCKS)),
            patch.object(md, "_fetch_fx", return_value=list(_FX)),
            patch.object(md, "fetch_us_quotes", return_value={}),
        )

    def test_overview_shape(self, client):
        p1, p2, p3, p4, p5, p6 = self._patch_all()
        with p1, p2, p3, p4, p5, p6:
            data = client.get("/api/market/overview").json()
        for key in ("indices", "us_indices", "coins", "us_stocks", "fx", "updated_at", "notice"):
            assert key in data, f"overview 키 누락: {key}"
        assert data["indices"][0]["symbol"] == "KS11"
        for f in ("symbol", "name", "value", "change_pct"):
            assert f in data["indices"][0]
        for f in ("symbol", "name", "price", "change_pct"):
            assert f in data["coins"][0]
        assert data["coins"][0]["symbol"] == "BTC"

    def test_overview_updated_at_carries_timezone(self, client):
        """`updated_at` 은 **offset 을 달고** 나가야 한다.

        ★왜(2026-09-24)★ 종전은 `datetime.now().isoformat()` 이라 offset 이 없었다.
        이 컨테이너는 TZ 를 안 걸어 UTC 인데(`Dockerfile` — `python:3.11-slim` 기본),
        받는 쪽 JS 는 offset 없는 ISO 를 **자기 로컬**로 읽는다. 그래서 KST PC 에서
        13:38 에 받은 시세가 화면에 「04:38 기준」으로 떴다 — 방금 받은 값이 9시간
        묵은 것으로 보였다(§178). 시간대를 실어 보내면 읽는 쪽이 오해할 여지가 없다.
        """
        from datetime import datetime as _dt

        p1, p2, p3, p4, p5, p6 = self._patch_all()
        with p1, p2, p3, p4, p5, p6:
            data = client.get("/api/market/overview").json()
        parsed = _dt.fromisoformat(data["updated_at"])
        assert parsed.tzinfo is not None, (
            f"updated_at 에 시간대가 없다: {data['updated_at']!r} — "
            "받는 쪽이 로컬로 오해해 9시간 어긋난다"
        )
        assert parsed.utcoffset() is not None

    def test_overview_includes_us(self, client):
        """미국 지수·대표주 3종 카테고리 포함(코인·국내·미국)."""
        p1, p2, p3, p4, p5, p6 = self._patch_all()
        with p1, p2, p3, p4, p5, p6:
            data = client.get("/api/market/overview").json()
        assert len(data["us_indices"]) == 2
        assert len(data["us_stocks"]) == 2
        assert data["us_stocks"][0]["symbol"] == "AAPL"
        # 미국주식 일봉·지연 정직 표기
        assert "일봉" in data["notice"]


# 2 & 3. movers coin / kr_stock / us_stock ─────────────────────────────────────
class TestMovers:
    def test_movers_coin_sorted_and_shape(self, client):
        with patch.object(md, "_fetch_upbit_raw", return_value=list(_UPBIT_ROWS)):
            data = client.get("/api/market/movers?asset=coin&limit=3").json()
        assert data["asset"] == "coin"
        assert len(data["items"]) == 3  # limit 적용
        # 등락률 내림차순
        pcts = [i["change_pct"] for i in data["items"]]
        assert pcts == sorted(pcts, reverse=True)
        for f in ("symbol", "name", "price", "change_pct", "volume"):
            assert f in data["items"][0]
        assert data["items"][0]["symbol"] == "XRP"  # +5.5% 최상단

    def test_movers_kr_stock(self, client):
        with patch.object(md, "_fetch_stock_quotes", return_value=list(_KR_STOCKS)):
            data = client.get("/api/market/movers?asset=kr_stock").json()
        assert data["asset"] == "kr_stock"
        assert data["items"][0]["symbol"] == "005930"  # +1.2% 최상단

    def test_movers_stock_alias_backcompat(self, client):
        """'stock' 은 kr_stock 하위호환 별칭."""
        with patch.object(md, "_fetch_stock_quotes", return_value=list(_KR_STOCKS)):
            data = client.get("/api/market/movers?asset=stock").json()
        assert data["asset"] == "kr_stock"

    def test_movers_us_stock(self, client):
        # Yahoo 전부 실패({}) → FDR 폴백 경로.
        with patch.object(md, "fetch_us_quotes", return_value={}), \
             patch.object(md, "_fetch_stock_quotes", return_value=list(_US_STOCKS)):
            data = client.get("/api/market/movers?asset=us_stock").json()
        assert data["asset"] == "us_stock"
        assert data["items"][0]["symbol"] == "AAPL"  # +2.3%
        assert "일봉" in data["notice"]  # 폴백 시 지연 정직 표기

    def test_movers_empty_is_honest(self, client):
        """데이터 없으면 빈배열 + notice(가짜 금지)."""
        with patch.object(md, "_fetch_upbit_raw", return_value=[]):
            data = client.get("/api/market/movers?asset=coin").json()
        assert data["items"] == []
        assert data["notice"]  # 사유 존재


# 4. quote ──────────────────────────────────────────────────────────────────────
class TestQuote:
    def test_quote_coin(self, client):
        with patch.object(md, "_fetch_upbit_raw", return_value=[_UPBIT_ROWS[0]]):
            data = client.get("/api/market/quote?asset=coin&symbol=BTC").json()
        for f in ("symbol", "name", "price", "change_pct", "ts", "source"):
            assert f in data
        assert data["symbol"] == "BTC"
        assert data["source"] == "upbit"
        assert data["price"] == 85_000_000

    def test_quote_us_stock(self, client):
        # Yahoo 실패(None) → FDR 폴백 → source 'fdr_daily'.
        with patch.object(md, "fetch_us_quote", return_value=None), \
             patch.object(md, "_fetch_stock_quotes", return_value=[_US_STOCKS[0]]):
            data = client.get("/api/market/quote?asset=us_stock&symbol=AAPL").json()
        assert data["symbol"] == "AAPL"
        assert data["source"] == "fdr_daily"
        assert "일봉" in data.get("notice", "")

    def test_quote_empty_no_fake_price(self, client):
        """조회 실패 시 가짜 가격 금지 — price=null + notice."""
        with patch.object(md, "_fetch_upbit_raw", return_value=[]):
            data = client.get("/api/market/quote?asset=coin&symbol=BTC").json()
        assert data["price"] is None
        assert data["notice"]

    def test_quote_ts_carries_timezone(self, client):
        """`ts` 도 `/overview` 의 `updated_at` 과 같이 offset 을 달고 나가야 한다.

        ★왜(Q-186)★ `/overview` 는 2026-09-24 에 같은 결함(offset 없는
        `datetime.now().isoformat()`)을 고쳤는데 `/quote` 는 남아 있었다.
        """
        from datetime import datetime as _dt

        with patch.object(md, "_fetch_upbit_raw", return_value=[_UPBIT_ROWS[0]]):
            data = client.get("/api/market/quote?asset=coin&symbol=BTC").json()
        parsed = _dt.fromisoformat(data["ts"])
        assert parsed.tzinfo is not None, (
            f"ts 에 시간대가 없다: {data['ts']!r} — 받는 쪽이 로컬로 오해해 9시간 어긋난다"
        )
        assert parsed.utcoffset() is not None


# 5 & 9. guide 섹션 · 금지어 없음 ────────────────────────────────────────────────
class TestGuide:
    def test_guide_sections(self, client):
        data = client.get("/api/guide/graph").json()
        assert "sections" in data and len(data["sections"]) >= 6
        keys = {s["key"] for s in data["sections"]}
        for expected in ("candle", "moving_average", "golden_cross", "dead_cross",
                         "rsi", "volume", "support_resistance", "trend"):
            assert expected in keys, f"가이드 섹션 누락: {expected}"
        for s in data["sections"]:
            for f in ("key", "title", "summary", "points", "tip"):
                assert f in s, f"섹션 필드 누락: {f}"
            assert isinstance(s["points"], list) and s["points"]

    def test_guide_no_banned_words(self, client):
        """컴플라이언스: '자동매매'·수익보장·투자권유 표현 금지."""
        data = client.get("/api/guide/graph").json()
        blob = json.dumps(data, ensure_ascii=False)
        for banned in ("자동매매", "수익보장", "수익 보장", "원금보장", "반드시 오릅니다"):
            assert banned not in blob, f"금지어 노출: {banned}"
        assert "disclaimer" in data  # 본인책임 고지

    def test_guide_public_no_auth(self):
        """가이드는 공개 — 토큰 없이도 200."""
        from main import app
        c = TestClient(app)
        assert c.get("/api/guide/graph").status_code == 200


# 6. 인증 게이트 ────────────────────────────────────────────────────────────────
class TestAuthGate:
    def test_overview_requires_auth(self):
        """overview 는 인증 필수 — 토큰 없으면 401/403."""
        from main import app
        c = TestClient(app)
        resp = c.get("/api/market/overview")
        assert resp.status_code in (401, 403)


# 7. 캐시 ────────────────────────────────────────────────────────────────────────
class TestCache:
    def test_overview_cache_hits_once(self, client):
        """TTL 내 반복 호출은 외부 조회를 1회만 수행."""
        with patch.object(md, "_fetch_indices", return_value=list(_INDICES)) as m_idx, \
             patch.object(md, "_fetch_us_indices", return_value=list(_US_INDICES)), \
             patch.object(md, "_fetch_upbit_raw", return_value=list(_UPBIT_ROWS)), \
             patch.object(md, "_fetch_stock_quotes", return_value=list(_US_STOCKS)), \
             patch.object(md, "fetch_us_quotes", return_value={}), \
             patch.object(md, "_fetch_fx", return_value=list(_FX)):
            client.get("/api/market/overview")
            client.get("/api/market/overview")
            assert m_idx.call_count == 1


# 8. 미국주식 Yahoo 근실시간 (us_stock 실시간화) ─────────────────────────────────
def _yq(symbol, price, prev, state="REGULAR"):
    """yahoo_quote.fetch_us_quote 반환 형태의 목 dict."""
    change = round((price - prev) / prev * 100, 2) if prev else 0.0
    return {
        "symbol": symbol.upper(), "price": price, "prev_close": prev,
        "change_pct": change, "currency": "USD", "ts": 1,
        "market_state": state, "source": "yahoo",
    }


class TestUsRealtime:
    def test_quote_us_stock_yahoo_live(self, client):
        """장중(REGULAR): source 'yahoo' + 실시간 근사 notice + change_pct."""
        with patch.object(md, "fetch_us_quote", return_value=_yq("AAPL", 231.0, 220.0, "REGULAR")):
            data = client.get("/api/market/quote?asset=us_stock&symbol=AAPL").json()
        assert data["symbol"] == "AAPL"
        assert data["source"] == "yahoo"
        assert data["change_pct"] == 5.0
        assert data["market_state"] == "REGULAR"
        assert "실시간" in data["notice"]

    def test_quote_us_stock_yahoo_closed_notice(self, client):
        """장마감(CLOSED): source 'yahoo' 이지만 '장마감' notice 로 정직 구분."""
        with patch.object(md, "fetch_us_quote", return_value=_yq("AAPL", 230.0, 220.0, "CLOSED")):
            data = client.get("/api/market/quote?asset=us_stock&symbol=AAPL").json()
        assert data["source"] == "yahoo"
        assert "장마감" in data["notice"]
        assert "실시간" not in data["notice"]

    def test_movers_us_stock_yahoo_then_fdr_fallback(self, client):
        """일부 심볼만 Yahoo 성공 → 나머지 FDR 폴백. items 에 source 혼재 표기."""
        with patch.object(md, "fetch_us_quotes", return_value={"AAPL": _yq("AAPL", 230.0, 220.0)}), \
             patch.object(md, "_fetch_stock_quotes",
                          return_value=[{"symbol": "NVDA", "name": "엔비디아",
                                         "price": 130.5, "change_pct": -1.1, "volume": 8000}]):
            data = client.get("/api/market/movers?asset=us_stock").json()
        sources = {i["source"] for i in data["items"]}
        assert "yahoo" in sources          # Yahoo 성공분
        assert "fdr_daily" in sources       # 폴백분
        assert "실시간" in data["notice"]    # 장중 Yahoo 존재 → 실시간 근사

    def test_overview_us_stocks_yahoo_source(self, client):
        """overview us_stocks 가 Yahoo 우선 → source 'yahoo', notice 실시간."""
        ymap = {s: _yq(s, 200.0, 190.0) for s in md._US_OVERVIEW_STOCKS}
        with patch.object(md, "_fetch_indices", return_value=[]), \
             patch.object(md, "_fetch_us_indices", return_value=[]), \
             patch.object(md, "_fetch_upbit_raw", return_value=[]), \
             patch.object(md, "_fetch_fx", return_value=[]), \
             patch.object(md, "fetch_us_quotes", return_value=ymap):
            data = client.get("/api/market/overview").json()
        assert data["us_stocks"]
        assert all(s["source"] == "yahoo" for s in data["us_stocks"])
        assert "실시간" in data["notice"]
