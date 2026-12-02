"""공개 일봉 API(랜딩 조건 확인용) 계약 테스트 (2026-08).

지키려는 것:
  1. 화이트리스트 밖 코드는 400 — 임의 종목 조회 대행이 되지 않는다.
  2. 시세 조달 실패 시 **빈/가짜 데이터를 주지 않고 503 + 사유** (§178).
  3. 성공 시 과거→최신 순서로, 요청한 일수만큼만 돌려준다.
  4. 같은 종목 재요청은 캐시로 처리해 외부 호출을 반복하지 않는다.

외부 네트워크(FDR)에 의존하지 않도록 조달 함수를 대체해서 검증한다.
"""
import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.api.routes import public_candles as pc


def _fake_rows(n: int):
    return [
        {"date": f"2026-01-{(i % 28) + 1:02d}", "open": 100.0 + i, "high": 101.0 + i,
         "low": 99.0 + i, "close": 100.5 + i, "volume": 1000.0 + i}
        for i in range(n)
    ]


@pytest.fixture
def client(monkeypatch):
    pc._cache.clear()
    app = FastAPI()
    app.include_router(pc.router)
    with TestClient(app) as c:
        yield c
    pc._cache.clear()


def test_rejects_code_outside_whitelist(client):
    r = client.get("/api/public/daily-candles", params={"code": "999999", "days": 30})
    assert r.status_code == 400
    assert "허용되지 않은" in r.json()["detail"]


def test_unavailable_data_returns_503_not_fake(client, monkeypatch):
    """★§178★ 조달 실패를 빈 배열/가짜 캔들로 덮지 않는다."""
    monkeypatch.setattr(pc, "_fetch", lambda code, days, market="kr_stock": None)
    r = client.get("/api/public/daily-candles", params={"code": "005930", "days": 30})
    assert r.status_code == 503
    assert "시세를 불러오지 못했습니다" in r.json()["detail"]


def test_returns_requested_window_in_chronological_order(client, monkeypatch):
    monkeypatch.setattr(pc, "_fetch", lambda code, days, market="kr_stock": _fake_rows(200))
    r = client.get("/api/public/daily-candles", params={"code": "005930", "days": 60})
    assert r.status_code == 200
    body = r.json()
    assert body["code"] == "005930" and body["name"] == "삼성전자"
    assert body["count"] == 60 and len(body["candles"]) == 60
    closes = [c["close"] for c in body["candles"]]
    assert closes == sorted(closes), "과거→최신 순서가 아니다"
    assert body["disclaimer"]


def test_cache_prevents_repeat_external_calls(monkeypatch):
    """같은 종목 재조회는 캐시에서 — 외부 호출이 반복되지 않는다."""
    pc._cache.clear()
    calls = {"n": 0}

    def _fake_read(code, start):
        calls["n"] += 1
        import pandas as pd
        idx = pd.date_range("2026-01-01", periods=30)
        return pd.DataFrame(
            {"Open": range(30), "High": range(30), "Low": range(30),
             "Close": range(30), "Volume": range(30)}, index=idx
        )

    monkeypatch.setattr(pc, "_fdr_read", _fake_read)
    assert pc._fetch("005930", 30) is not None
    assert pc._fetch("005930", 30) is not None
    assert calls["n"] == 1, "캐시가 동작하지 않아 외부 호출이 반복됐다"
    pc._cache.clear()


def test_markets_list_matches_whitelist(client):
    r = client.get("/api/public/daily-candles/markets")
    assert r.status_code == 200
    codes = {m["code"] for m in r.json()["markets"]}
    assert codes == set(pc.ALLOWED.keys())


# ── 해외주식(us_stock) 확장 ────────────────────────────────────────────────
def test_us_stock_uses_separate_whitelist(client, monkeypatch):
    """시장을 바꾸면 화이트리스트도 바뀐다 — 국내 코드로 us_stock 을 부를 수 없다.

    2026-08: 해외도 상장목록 기반으로 열렸다. 그래도 국내 6자리 코드는 미국 상장목록에
    없으므로 여전히 400 이다. 목록이 준비된 상태로 고정해 '확인 불가(503)' 와 구분한다.
    """
    monkeypatch.setattr("app.services.us_stock_search.search",
                        lambda q, limit: {"items": [], "available": True, "reason": ""})
    r = client.get("/api/public/daily-candles",
                   params={"code": "005930", "days": 30, "market": "us_stock"})
    assert r.status_code == 400

    monkeypatch.setattr(pc, "_fetch", lambda code, days, market="kr_stock": _fake_rows(100))
    r = client.get("/api/public/daily-candles",
                   params={"code": "AAPL", "days": 30, "market": "us_stock"})
    assert r.status_code == 200
    body = r.json()
    assert body["name"] == "애플" and body["market"] == "us_stock"
    assert "Yahoo" in body["source"]


def test_unknown_market_rejected(client):
    r = client.get("/api/public/daily-candles",
                   params={"code": "AAPL", "days": 30, "market": "moon"})
    assert r.status_code == 400
    assert "허용되지 않은 시장" in r.json()["detail"]


def test_us_fetch_drops_missing_bars_instead_of_filling(monkeypatch):
    """★§178★ 결측 봉은 추정값으로 채우지 않고 버린다."""
    import json, io as _io

    payload = {"chart": {"result": [{
        "timestamp": [1767225600, 1767312000, 1767398400],
        "indicators": {"quote": [{
            "open": [1.0, None, 3.0], "high": [1.5, None, 3.5],
            "low": [0.5, None, 2.5], "close": [1.2, None, 3.2],
            "volume": [10, None, 30],
        }]},
    }]}}

    class _Resp:
        def __enter__(self): return _io.StringIO(json.dumps(payload))
        def __exit__(self, *a): return False

    monkeypatch.setattr("urllib.request.urlopen", lambda *a, **k: _Resp())
    rows = pc._fetch_us("AAPL", 30)
    assert rows is not None and len(rows) == 2, "결측 봉이 채워졌거나 전부 버려졌다"


def test_markets_lists_both_universes(client):
    body = client.get("/api/public/daily-candles/markets").json()
    assert {m["code"] for m in body["kr_stock"]} == set(pc.ALLOWED.keys())
    assert {m["code"] for m in body["us_stock"]} == set(pc.US_ALLOWED.keys())


# ── 글로벌 현물·선물(바이낸스) — 2026-08 추가 ──────────────────────────────
# 국내 망에서는 브라우저가 바이낸스에 도달하지 못한다(실측). 서버가 대신 조달하므로
# 그 경로도 화이트리스트·§178·순서 계약을 똑같이 지켜야 한다.

def test_global_spot_uses_global_whitelist(client, monkeypatch):
    monkeypatch.setattr(pc, "_fetch", lambda code, days, market="kr_stock": _fake_rows(50))
    r = client.get("/api/public/daily-candles",
                   params={"code": "BTCUSDT", "days": 30, "market": "global_spot"})
    assert r.status_code == 200
    body = r.json()
    assert body["name"] == "BTC"
    assert body["market"] == "global_spot"
    assert "현물" in body["source"]


def test_global_futures_marked_separately(client, monkeypatch):
    monkeypatch.setattr(pc, "_fetch", lambda code, days, market="kr_stock": _fake_rows(50))
    r = client.get("/api/public/daily-candles",
                   params={"code": "BTCUSDT", "days": 30, "market": "global_futures"})
    assert r.status_code == 200
    assert "선물" in r.json()["source"]


def test_global_rejects_kr_code(client):
    """국내 종목코드를 글로벌 시장으로 물어보면 400 — 화이트리스트가 시장별로 분리돼 있다."""
    r = client.get("/api/public/daily-candles",
                   params={"code": "005930", "days": 30, "market": "global_spot"})
    assert r.status_code == 400


def test_global_unavailable_returns_503_not_fake(client, monkeypatch):
    """★§178★ 바이낸스 조달 실패도 가짜 캔들로 덮지 않는다."""
    monkeypatch.setattr(pc, "_fetch", lambda code, days, market="kr_stock": None)
    r = client.get("/api/public/daily-candles",
                   params={"code": "BTCUSDT", "days": 30, "market": "global_spot"})
    assert r.status_code == 503


def test_binance_fetch_parses_klines_and_drops_broken_bars(monkeypatch):
    """klines 형태를 그대로 파싱하고, 망가진 봉은 채우지 않고 버린다."""
    import json as _json
    import io as _io

    payload = [
        [1767225600000, "100.0", "110.0", "95.0", "105.0", "12.5", 0],
        ["깨진봉"],                                     # 버려져야 한다
        [1767312000000, "105.0", "115.0", "100.0", "112.0", "9.0", 0],
    ]

    class _Resp:
        def __init__(self, data): self._d = _json.dumps(data).encode()
        def read(self, *a): return self._d
        def __enter__(self): return _io.BytesIO(self._d)
        def __exit__(self, *a): return False

    monkeypatch.setattr("urllib.request.urlopen", lambda *a, **k: _Resp(payload))
    rows = pc._parse_klines(payload)
    assert rows is not None
    assert len(rows) == 2                     # 깨진 봉 1개는 제외
    assert rows[0]["close"] == 105.0
    assert rows[0]["date"] < rows[1]["date"]  # 과거→최신


def test_all_global_sources_down_returns_none_not_empty(monkeypatch):
    """모든 시세원이 막혀도 지어내지 않는다 — 폴백 체인을 다 돌고 None."""
    tried = []

    def _boom(req, *a, **k):
        tried.append(getattr(req, "full_url", str(req)))
        raise OSError("연결 불가")

    monkeypatch.setattr("urllib.request.urlopen", _boom)
    assert pc._fetch_global("BTCUSDT", 30, futures=False) is None
    assert len(tried) == len([s for s in pc._GLOBAL_SOURCES if s[1]])  # 전부 시도했는가


def test_markets_lists_global_universes(client):
    body = client.get("/api/public/daily-candles/markets").json()
    assert {m["code"] for m in body["global_spot"]} == set(pc.GLOBAL_ALLOWED)
    assert {m["code"] for m in body["global_futures"]} == set(pc.GLOBAL_ALLOWED)


def test_global_falls_back_to_next_source_when_first_blocked(monkeypatch):
    """★실제로 겪은 상황★ 바이낸스가 막혀도 다음 시세원으로 넘어가 값을 구한다.

    국내 브라우저·클라우드 IP 모두에서 바이낸스가 막히는 것을 실측했다.
    한 곳이 막혔다고 기능 전체가 죽으면 안 된다.
    """
    import io as _io
    import json as _json

    bybit = {"result": {"list": [
        ["1767312000000", "105", "115", "100", "112", "9.0", "0"],
        ["1767225600000", "100", "110", "95", "105", "12.5", "0"],
    ]}}

    def _fake(req, *a, **k):
        url = getattr(req, "full_url", str(req))
        if "binance" in url:
            raise OSError("차단됨")
        if "bybit" in url:
            return _io.BytesIO(_json.dumps(bybit).encode())
        raise OSError("여기까지 오면 안 된다")

    monkeypatch.setattr("urllib.request.urlopen", _fake)
    got = pc._fetch_global("BTCUSDT", 30, futures=False)
    assert got is not None
    rows, name = got
    assert name == "바이빗"
    assert rows[0]["date"] < rows[1]["date"]      # 최신→과거로 오는 것을 뒤집었는가
    assert rows[-1]["close"] == 112.0


def test_source_label_reports_the_source_actually_used(client, monkeypatch):
    """§178 — '바이낸스'라고 적어 놓고 다른 데서 받아오면 거짓말이 된다."""
    pc._global_source["global_spot:BTCUSDT"] = "바이빗"
    monkeypatch.setattr(pc, "_fetch", lambda code, days, market="kr_stock": _fake_rows(50))
    r = client.get("/api/public/daily-candles",
                   params={"code": "BTCUSDT", "days": 30, "market": "global_spot"})
    assert "바이빗" in r.json()["source"]
    pc._global_source.clear()


def test_okx_symbol_conversion():
    assert pc._okx_inst("BTCUSDT") == "BTC-USDT"
    assert pc._okx_inst("ETHUSDT") == "ETH-USDT"


def test_okx_parser_sorts_oldest_first():
    data = {"data": [
        ["1767312000000", "105", "115", "100", "112", "9.0"],
        ["1767225600000", "100", "110", "95", "105", "12.5"],
    ]}
    rows = pc._parse_okx(data)
    assert rows[0]["close"] == 105.0 and rows[1]["close"] == 112.0


# ── 코인(원화) 프록시 — 2026-08 추가 ────────────────────────────────────────
# 업비트는 한 IP 가 여러 종목을 잇달아 부르면 막는다(실측). 서버가 대신 조달·캐시한다.

def test_coin_uses_own_whitelist(client, monkeypatch):
    monkeypatch.setattr(pc, "_fetch", lambda code, days, market="kr_stock": _fake_rows(50))
    r = client.get("/api/public/daily-candles",
                   params={"code": "KRW-BTC", "days": 30, "market": "coin_krw"})
    assert r.status_code == 200
    assert r.json()["name"] == "비트코인"
    assert "업비트" in r.json()["source"]


def test_coin_rejects_unknown_ticker(client, monkeypatch):
    """코인도 목록에 **없는** 코드는 막는다.

    2026-08 이전에는 칩 4종(BTC·ETH·XRP·SOL)만 허용이었고 KRW-DOGE 도 400 이었다.
    업비트 원화마켓이 실측 286종이라 랜딩을 전 종목으로 열면서 그 계약이 바뀌었다.
    여기서 지키려는 것은 원래 의도 — **임의 코드 조회 대행 금지**다.
    목록이 준비된 상태로 고정해 '확인 불가(503)' 와 섞이지 않게 한다.
    """
    monkeypatch.setattr("app.services.coin_market_search.search",
                        lambda q, limit: {"items": [], "available": True, "reason": ""})
    monkeypatch.setattr("app.services.coin_market_search.resolve_name", lambda code: None)
    r = client.get("/api/public/daily-candles",
                   params={"code": "KRW-NOPE", "days": 30, "market": "coin_krw"})
    assert r.status_code == 400

    # 목록에 있으면 열린다(칩에 없어도).
    monkeypatch.setattr("app.services.coin_market_search.resolve_name",
                        lambda code: "도지코인" if code == "KRW-DOGE" else None)
    monkeypatch.setattr(pc, "_fetch", lambda code, days, market="kr_stock": _fake_rows(60))
    r = client.get("/api/public/daily-candles",
                   params={"code": "KRW-DOGE", "days": 30, "market": "coin_krw"})
    assert r.status_code == 200 and r.json()["name"] == "도지코인"


def test_coin_unverifiable_is_503_not_400(client, monkeypatch):
    """목록을 못 가져온 상태에서 멀쩡한 코인을 '없는 종목' 이라 하면 거짓말이다."""
    monkeypatch.setattr("app.services.coin_market_search.search",
                        lambda q, limit: {"items": [], "available": False, "reason": "준비 중"})
    monkeypatch.setattr("app.services.coin_market_search.resolve_name", lambda code: None)
    r = client.get("/api/public/daily-candles",
                   params={"code": "KRW-DOGE", "days": 30, "market": "coin_krw"})
    assert r.status_code == 503


def test_upbit_parser_reverses_to_oldest_first(monkeypatch):
    """업비트는 최신→과거로 준다. 뒤집지 않으면 지표가 통째로 뒤집힌 값이 된다."""
    import io as _io
    import json as _json

    payload = [
        {"candle_date_time_kst": "2026-01-02T00:00:00", "opening_price": 105, "high_price": 115,
         "low_price": 100, "trade_price": 112, "candle_acc_trade_volume": 9.0},
        {"candle_date_time_kst": "2026-01-01T00:00:00", "opening_price": 100, "high_price": 110,
         "low_price": 95, "trade_price": 105, "candle_acc_trade_volume": 12.5},
    ]
    monkeypatch.setattr("urllib.request.urlopen",
                        lambda *a, **k: _io.BytesIO(_json.dumps(payload).encode()))
    rows = pc._fetch_upbit("KRW-BTC", 30)
    assert [r["date"] for r in rows] == ["2026-01-01", "2026-01-02"]
    assert rows[-1]["close"] == 112.0


def test_upbit_failure_returns_none_not_fake(monkeypatch):
    def _boom(*a, **k):
        raise OSError("차단됨")
    monkeypatch.setattr("urllib.request.urlopen", _boom)
    assert pc._fetch_upbit("KRW-BTC", 30) is None


# ── 국내주식 전 종목 개방 — 2026-08 추가 ────────────────────────────────────
# 대표 5종목만 확인할 수 있으면 "내가 아는 종목" 을 볼 수 없다. 상장목록으로 검증해
# 실재하는 코드는 열되, 없는 코드는 여전히 막는다.

def test_kr_accepts_listed_code_outside_whitelist(client, monkeypatch):
    monkeypatch.setattr("app.services.kr_stock_search.resolve_name",
                        lambda code: "한화오션" if code == "042660" else None)
    monkeypatch.setattr(pc, "_fetch", lambda code, days, market="kr_stock": _fake_rows(50))
    r = client.get("/api/public/daily-candles", params={"code": "042660", "days": 30})
    assert r.status_code == 200
    assert r.json()["name"] == "한화오션"      # 이름을 지어내지 않고 상장목록 값을 쓴다


def test_kr_still_rejects_code_not_in_listing(client, monkeypatch):
    monkeypatch.setattr("app.services.kr_stock_search.resolve_name", lambda code: None)
    r = client.get("/api/public/daily-candles", params={"code": "999999", "days": 30})
    assert r.status_code == 400


def test_us_opens_only_for_listed_symbols(client, monkeypatch):
    """해외도 상장목록으로 열되, **목록에 없는 심볼은 그대로 막는다**.

    2026-08 이전에는 '해외는 개방하지 않는다' 가 계약이었다(test_us_market_not_opened_by_listing_lookup).
    랜딩이 해외 전 종목으로 열리면서 그 계약이 바뀌었고, 여기서 지키려는 것은
    '임의 심볼 조회 대행 금지' 라는 원래 의도다 — 목록에 있으면 열고 없으면 막는다.
    국내 상장목록이 무엇을 답하든 해외 판정에 끼어들지 못한다는 것도 함께 고정한다.
    """
    monkeypatch.setattr("app.services.kr_stock_search.resolve_name", lambda code: "무엇이든")
    monkeypatch.setattr("app.services.us_stock_search.search",
                        lambda q, limit: {"items": [], "available": True, "reason": ""})
    r = client.get("/api/public/daily-candles",
                   params={"code": "AMZN", "days": 30, "market": "us_stock"})
    assert r.status_code == 400, "미국 목록에 없으면 국내 목록이 뭐라 하든 막아야 한다"

    monkeypatch.setattr("app.services.us_stock_search.search",
                        lambda q, limit: {"items": [{"code": "AMZN", "name": "Amazon.com Inc",
                                                     "market": "NAS"}], "available": True})
    monkeypatch.setattr(pc, "_fetch", lambda code, days, market="kr_stock": _fake_rows(100))
    r = client.get("/api/public/daily-candles",
                   params={"code": "AMZN", "days": 30, "market": "us_stock"})
    assert r.status_code == 200 and r.json()["name"] == "Amazon.com Inc"


def test_stock_search_returns_items_and_disclaimer(client, monkeypatch):
    monkeypatch.setattr("app.services.kr_stock_search.search",
                        lambda q, limit: {"items": [{"code": "005930", "name": "삼성전자",
                                                     "market": "KOSPI", "caution": ""}],
                                          "available": True, "reason": ""})
    body = client.get("/api/public/stock-search", params={"q": "삼성"}).json()
    assert body["items"][0]["code"] == "005930"
    assert "권유하지 않습니다" in body["disclaimer"]


def test_stock_search_reports_reason_when_listing_unavailable(client, monkeypatch):
    """★§178★ 목록을 못 가져오면 빈 목록을 성공처럼 주지 않고 사유를 붙인다."""
    def _boom(q, limit):
        raise RuntimeError("상장목록 조회 실패")
    monkeypatch.setattr("app.services.kr_stock_search.search", _boom)
    body = client.get("/api/public/stock-search", params={"q": "삼성"}).json()
    assert body["available"] is False and body["reason"]


def test_stock_search_limit_is_capped(client):
    r = client.get("/api/public/stock-search", params={"q": "삼", "limit": 500})
    assert r.status_code == 422      # 전 종목을 통째로 퍼가지 못하게 상한을 둔다


def test_cache_not_reused_when_it_covers_less_than_requested(monkeypatch):
    """★실제로 겪은 버그★ 먼저 짧은 기간을 물어본 사람이 캐시를 채우면,
    뒤에 긴 기간을 물어본 사람도 짧은 데이터만 받았다. 화면에는 '최근 1년'이라 적히는데
    데이터는 90일치인 상태가 되어 사실과 어긋난다."""
    pc._cache.clear()
    calls = []

    def _fake_read(code, start):
        calls.append(start)
        class _DF:
            empty = False
        return _DF()

    monkeypatch.setattr(pc, "_fdr_read", _fake_read)
    monkeypatch.setattr(pc, "_rows_from_df", lambda df: _fake_rows(90 if len(calls) == 1 else 365))

    first = pc._fetch("005930", 90, "kr_stock")
    assert len(first) == 90 and len(calls) == 1

    second = pc._fetch("005930", 365, "kr_stock")   # 더 긴 기간 → 다시 받아와야 한다
    assert len(calls) == 2, "짧은 캐시를 그대로 돌려주면 안 된다"
    assert len(second) == 365
    pc._cache.clear()


def test_cache_still_reused_for_same_or_shorter_window(monkeypatch):
    """반대로 이미 충분히 긴 데이터가 있으면 외부에 다시 나가지 않는다."""
    pc._cache.clear()
    calls = []

    def _fake_read(code, start):
        calls.append(start)
        class _DF:
            empty = False
        return _DF()

    monkeypatch.setattr(pc, "_fdr_read", _fake_read)
    monkeypatch.setattr(pc, "_rows_from_df", lambda df: _fake_rows(365))

    pc._fetch("005930", 365, "kr_stock")
    pc._fetch("005930", 90, "kr_stock")
    assert len(calls) == 1
    pc._cache.clear()


def test_stock_search_gives_up_instead_of_hanging(client, monkeypatch):
    """★실측★ 상장목록 캐시가 식으면 첫 조회가 90초를 넘긴 적이 있다.
    그동안 방문자 화면에는 아무 반응이 없어 '검색이 고장 났다'로 보인다.
    기다리지 않고 '준비 중'이라고 알려야 한다."""
    import time as _t

    monkeypatch.setattr(pc, "_SEARCH_DEADLINE_SEC", 0.3)
    monkeypatch.setattr("app.services.kr_stock_search.search",
                        lambda q, limit: (_t.sleep(5), {"items": [], "available": True})[1])
    t0 = _t.time()
    body = client.get("/api/public/stock-search", params={"q": "삼성"}).json()
    elapsed = _t.time() - t0
    assert elapsed < 3, f"데드라인이 걸리지 않았다({elapsed:.1f}초)"
    assert body["available"] is False
    assert "준비" in body["reason"]


def test_stock_search_still_works_within_deadline(client, monkeypatch):
    monkeypatch.setattr("app.services.kr_stock_search.search",
                        lambda q, limit: {"items": [{"code": "042660", "name": "한화오션",
                                                     "market": "KOSPI", "caution": ""}],
                                          "available": True, "reason": ""})
    body = client.get("/api/public/stock-search", params={"q": "한화"}).json()
    assert body["items"][0]["name"] == "한화오션"
    assert body["available"] is True


# ── 기간을 요청한 만큼 채운다 — 2026-08 추가 ────────────────────────────────
# 랜딩에는 '1년' 을 고를 수 있다고 해 놓고, 코인은 업비트 한 페이지 상한(200봉) 때문에
# 200일치만 왔다. 고를 수 있는데 못 주는 상태였다.

def test_upbit_pages_until_requested_days(monkeypatch):
    import io as _io
    import json as _json

    calls = []

    def _page(req, *a, **k):
        url = getattr(req, "full_url", str(req))
        calls.append(url)
        # count 만큼, to 가 있으면 그보다 과거로 만들어 준다
        import re as _re
        cnt = int(_re.search(r"count=(\d+)", url).group(1))
        base = 400 if "to=" in url else 0     # 두 번째 페이지는 더 과거
        rows = [{
            "candle_date_time_kst": f"2025-01-01T00:00:00_{base + i}",
            "opening_price": 1, "high_price": 2, "low_price": 0.5,
            "trade_price": 1.5, "candle_acc_trade_volume": 10,
        } for i in range(cnt)]
        # date 는 앞 10글자만 쓰므로 고유해지도록 날짜를 실제로 다르게 만든다
        for i, r in enumerate(rows):
            day = base + i + 1
            r["candle_date_time_kst"] = f"2024-{(day % 12) + 1:02d}-{(day % 28) + 1:02d}T00:00:00"
        return _io.BytesIO(_json.dumps(rows).encode())

    monkeypatch.setattr("urllib.request.urlopen", _page)
    pc._fetch_upbit("KRW-BTC", 365)
    assert len(calls) >= 2, "200봉이 상한인데 한 번만 부르면 365일을 채울 수 없다"
    assert "to=" in calls[1], "이어 받으려면 to 파라미터를 써야 한다"


def test_upbit_uses_what_it_got_when_page_fails(monkeypatch):
    """두 번째 페이지가 실패해도 첫 페이지만큼은 쓴다. 지어내지 않고, 버리지도 않는다."""
    import io as _io
    import json as _json

    state = {"n": 0}

    def _page(req, *a, **k):
        state["n"] += 1
        if state["n"] > 1:
            raise OSError("두 번째 페이지 실패")
        rows = [{
            "candle_date_time_kst": f"2026-01-{(i % 28) + 1:02d}T00:00:00",
            "opening_price": 1, "high_price": 2, "low_price": 0.5,
            "trade_price": 1.5, "candle_acc_trade_volume": 10,
        } for i in range(200)]
        return _io.BytesIO(_json.dumps(rows).encode())

    monkeypatch.setattr("urllib.request.urlopen", _page)
    rows = pc._fetch_upbit("KRW-BTC", 365)
    assert rows and len(rows) > 0


def test_us_range_widens_for_long_requests(monkeypatch):
    """미국장 1년은 약 251거래일이다. 365봉을 '1y' 로 요청하면 절대 못 채운다."""
    seen = {}

    def _cap(req, *a, **k):
        seen["url"] = getattr(req, "full_url", str(req))
        raise OSError("멈춤 — URL 만 본다")

    monkeypatch.setattr("urllib.request.urlopen", _cap)
    pc._fetch_us("AAPL", 405)
    assert "range=2y" in seen["url"]
    pc._fetch_us("AAPL", 90)
    assert "range=6mo" in seen["url"]


def test_listing_warmup_runs_in_background_and_never_raises(monkeypatch):
    """★첫 방문자가 60~90초를 뒤집어쓰지 않게★ 서버가 뜨면 상장목록을 미리 데운다.
    실패해도 기동을 막으면 안 된다(다음 검색이 평소대로 조달한다)."""
    calls = []

    def _boom(q, limit):
        calls.append((q, limit))
        raise RuntimeError("목록 조회 실패")

    monkeypatch.setattr("app.services.kr_stock_search.search", _boom)
    pc._warm_listing()          # 예외가 밖으로 나오면 안 된다
    for _ in range(50):
        if calls:
            break
        import time as _t
        _t.sleep(0.05)
    assert calls, "예열이 상장목록을 호출하지 않았다"


def test_listing_warmup_uses_small_sample(monkeypatch):
    """전 종목을 통째로 끌어오는 게 아니라 표본 한 건만 요청한다."""
    seen = {}
    monkeypatch.setattr("app.services.kr_stock_search.search",
                        lambda q, limit: seen.update({"q": q, "limit": limit}) or {"items": []})
    pc._warm_listing()
    for _ in range(50):
        if seen:
            break
        import time as _t
        _t.sleep(0.05)
    assert seen.get("limit") == 1


def test_unverifiable_symbol_is_503_not_400(client, monkeypatch):
    """★없는 것과 확인할 수 없는 것은 다르다★ 상장목록이 아직 준비 중일 때 멀쩡한 종목을
    '허용되지 않은 종목코드(400)' 로 거절하면 거짓말이다. 503 으로 '준비 중' 이라 해야 한다."""
    monkeypatch.setattr("app.services.us_stock_search.search",
                        lambda q, limit: {"items": [], "available": False, "reason": "준비 중"})
    r = client.get("/api/public/daily-candles",
                   params={"code": "AMZN", "days": 30, "market": "us_stock"})
    assert r.status_code == 503
    assert "준비" in r.json()["detail"]


def test_absent_symbol_is_400_when_listing_is_ready(client, monkeypatch):
    """목록이 멀쩡한데 없는 심볼이면 그대로 400 이다(무엇이든 열어 주지 않는다)."""
    monkeypatch.setattr("app.services.us_stock_search.search",
                        lambda q, limit: {"items": [], "available": True, "reason": ""})
    r = client.get("/api/public/daily-candles",
                   params={"code": "ZZZZZ", "days": 30, "market": "us_stock"})
    assert r.status_code == 400


def test_kr_unverifiable_code_is_503_not_400(client, monkeypatch):
    monkeypatch.setattr("app.services.kr_stock_search.resolve_name", lambda code: None)
    monkeypatch.setattr("app.services.kr_stock_search.search",
                        lambda q, limit: {"items": [], "available": False, "reason": "준비 중"})
    r = client.get("/api/public/daily-candles", params={"code": "042660", "days": 30})
    assert r.status_code == 503


def test_search_gives_every_asset_class_a_slot(client, monkeypatch):
    """★그냥 이어 붙이면 앞 목록이 자리를 다 먹는다★ 'SOL' 을 치면 코인·해외가 8칸을
    채워 글로벌 현물/선물이 한 칸도 못 들어갔다(라이브 실측). 번갈아 담아야 한다."""
    monkeypatch.setattr("app.services.kr_stock_search.search",
                        lambda q, limit: {"items": [{"code": f"00{i}930", "name": f"국내{i}"} for i in range(5)],
                                          "available": True, "reason": ""})
    monkeypatch.setattr("app.services.coin_market_search.search",
                        lambda q, limit: {"items": [{"code": f"KRW-C{i}", "name": f"코인{i}"} for i in range(5)],
                                          "available": True, "reason": ""})
    monkeypatch.setattr("app.services.us_stock_search.search",
                        lambda q, limit: {"items": [{"code": f"US{i}", "name": f"해외{i}"} for i in range(5)],
                                          "available": True, "reason": ""})
    monkeypatch.setattr("app.services.global_market_search.search",
                        lambda q, limit: {"items": [{"code": "SOLUSDT", "name": "SOL 글로벌 현물",
                                                     "market": "글로벌 현물", "futures": False}],
                                          "available": True, "reason": ""})
    body = client.get("/api/public/stock-search", params={"q": "SOL", "limit": 8}).json()
    srcs = {i["src"] for i in body["items"]}
    assert {"kr", "upbit", "us", "spot"} <= srcs, f"자산군이 빠졌다: {srcs}"


# ══════════════════════════════════════════════════════════════════════════════
# 월봉을 받치는 구간 (2026-08-25)
#
#   MACD(12,26,9)를 월봉으로 보려면 35개월(약 1085일)을 미리 채워야 첫 달부터 판정된다.
#   ★시세원이 다 주지는 못한다★ 실측: 업비트 1600봉(8페이지)·야후 10y 2512봉은 되지만
#   바이낸스는 limit 을 1500 으로 줘도 1000봉만 준다. 그 경우 랜딩이 '앞 N봉은 판정할 수
#   없었다' 고 밝힌다 — 여기서는 우리 쪽 상한이 요청을 막지 않는지만 본다.
# ══════════════════════════════════════════════════════════════════════════════

def test_max_days_covers_monthly_warmup():
    from app.api.routes.public_candles import MAX_DAYS
    assert MAX_DAYS >= 365 + 1085, "1년 월봉 창 + 35개월 워밍업을 한 번에 못 받는다"


def test_upbit_pages_cover_monthly_warmup():
    from app.api.routes.public_candles import _UPBIT_MAX_PAGES, _UPBIT_PAGE
    assert _UPBIT_MAX_PAGES * _UPBIT_PAGE >= 1450


def test_yahoo_range_widens_with_days():
    """요청 일수가 늘면 야후 range 도 함께 넓어져야 한다(안 그러면 조용히 짧게 온다)."""
    import inspect
    from app.api.routes import public_candles as pc
    src = inspect.getsource(pc._fetch_us)
    assert '"10y"' in src and "days > 1200" in src


# ══════════════════════════════════════════════════════════════════════════════
# OKX 이어 받기 (2026-08-25)
#
#   ★실측으로 드러난 문제★ 글로벌 선물은 Render 에서 바이낸스·바이빗이 모두 막혀 OKX 로
#   내려오는데, 상한을 100 으로 잡아 두어 항상 100봉만 받았다. 90일 확인이면 워밍업이
#   9봉밖에 안 남아 20봉 이평·볼린저·MACD 는 창 앞부분을 판정조차 못 했다.
#   OKX 는 한 번에 300봉이고 history-candles 로 이어 받으면 1200봉까지 온다(실측).
# ══════════════════════════════════════════════════════════════════════════════

def test_okx_cap_is_not_one_page():
    from app.api.routes.public_candles import _OKX_MAX, _OKX_PAGE
    assert _OKX_PAGE == 300, "OKX 한 장 상한은 실측 300이다"
    assert _OKX_MAX >= 900, "이어 받기로 1년 창 + 워밍업을 덮어야 한다"


def test_okx_source_entry_uses_pager():
    """OKX 항목은 URL 템플릿이 아니라 이어받기 경로를 타야 한다."""
    from app.api.routes.public_candles import _GLOBAL_SOURCES
    okx = [row for row in _GLOBAL_SOURCES if row[0] == "OKX"]
    assert okx, "OKX 시세원이 사라졌다"
    name, spot, fut, _parse, cap = okx[0]
    assert spot.startswith("okx-paged://") and fut.startswith("okx-paged://")
    assert cap >= 900


def test_okx_pager_parses_and_sorts(monkeypatch):
    """이어 받은 페이지가 합쳐지고 과거→최신으로 정렬되는지(네트워크 없이)."""
    import json as _json
    import io as _io
    from app.api.routes import public_candles as pc

    pages = [
        {"data": [["1700000000000", "1", "2", "0.5", "1.5", "10", "0"],
                  ["1699913600000", "1", "2", "0.5", "1.4", "11", "0"]]},
        {"data": [["1699827200000", "1", "2", "0.5", "1.3", "12", "0"]]},
        {"data": []},
    ]
    seq = iter(pages)

    class _Resp:
        def __init__(self, payload):
            self._b = _json.dumps(payload).encode()

        def read(self):
            return self._b

        def __enter__(self):
            return _io.BytesIO(self._b)

        def __exit__(self, *a):
            return False

    def fake_urlopen(req, timeout=None):
        return _Resp(next(seq))

    import urllib.request as _rq
    monkeypatch.setattr(_rq, "urlopen", fake_urlopen)
    rows = pc._fetch_okx_paged("BTC-USDT-SWAP", 3)
    assert rows and len(rows) == 3
    assert rows[0]["date"] <= rows[-1]["date"], "과거→최신 정렬이어야 한다"


# ══════════════════════════════════════════════════════════════════════════════
# 지원 증권사·거래소 공개 목록 (2026-08-25)
#
#   ★랜딩이 "전 증권사·거래소" 라고 적어 두었는데 사실이 아니었다★ 문구만 고치면 또 낡는다.
#   레지스트리를 그대로 공개해 화면이 코드를 따라가게 한다.
# ══════════════════════════════════════════════════════════════════════════════

def test_supported_brokers_shape_and_no_mock():
    from app.api.routes.public_candles import supported_brokers
    d = supported_brokers()
    keys = [g["asset"] for g in d["groups"]]
    assert keys == ["stock", "us_stock", "crypto", "spot", "futures"]
    allnames = [n for g in d["groups"] for n in g["brokers"]]
    assert "mock" not in allnames, "테스트용 mock 이 고객 화면에 나가면 안 된다"
    assert d["total"] == sum(g["count"] for g in d["groups"])
    assert d["total"] > 0


def test_same_company_counted_once():
    """★같은 회사는 한 번만★ 코드가 여러 개라고 곳 수를 부풀리면 안 된다.

    실측으로 겪었다 — 'LS증권(이베스트)' 와 'LS증권' 이 따로 세어져 국내주식이 10곳으로
    나왔다(실제 9곳). 바이낸스도 현물/선물 코드가 갈려 선물이 5곳으로 나왔다(실제 4곳).
    """
    from app.api.routes.public_candles import supported_brokers
    for g in supported_brokers()["groups"]:
        assert len(g["brokers"]) == len(set(g["brokers"])), f"{g['asset']} 에 중복 이름이 있다"
        assert g["count"] == len(g["brokers"])


def test_kr_derivatives_excluded_and_disclosed():
    """국내 선물·옵션은 실주문 미검증 스캐폴딩이라 목록에서 빼고 그 사실을 적는다(§178)."""
    from app.api.routes.public_candles import supported_brokers
    d = supported_brokers()
    assert "kr_futures" not in [g["asset"] for g in d["groups"]]
    assert "국내 선물" in d["note"]


def test_no_adapter_us_brokers_not_advertised():
    """★백엔드가 «거절» 하는 곳을 «지원» 이라 광고하지 않는다(§178)★

    실측(2026-09-10) — `POST /api/instances` 는 ibkr·schwab·tdameritrade 를 키를
    받기 전에 400 으로 거절한다(`US_STOCK_NO_ADAPTER`). 그런데 이 공개 목록은 셋을
    그대로 내보내고 있었고, 랜딩(`finqai.php` #brokers · `trial.php` 증권사 선택)이
    이 응답을 그대로 읽는다 — 방문자는 「된다」고 본 증권사로 가입한 뒤 계좌 생성에서
    거절당했다. 어댑터가 생기면 그 표에서 빠지고 이 목록에 저절로 다시 나타난다.
    """
    from app.adapters.unified_registry import UnifiedRegistry
    from app.api.routes.public_candles import _BROKER_LABEL, supported_brokers

    allnames = {n for g in supported_brokers()["groups"] for n in g["brokers"]}
    for code in UnifiedRegistry.US_STOCK_NO_ADAPTER:
        label = _BROKER_LABEL.get(code, code)
        assert label not in allnames, (
            f"{code}({label}) 는 계좌 생성이 거절되는데 공개 목록에 나가고 있다"
        )


def test_adapter_backed_us_brokers_still_advertised():
    """★반대 방향도 못박는다★ 거절 목록에 **없는** 해외주식은 계속 광고해야 한다.
    실수로 통째로 비워 버리면(=고객이 쓰는 Alpaca·한국투자 해외주식까지 사라지면)
    여기서 깨진다."""
    from app.adapters.unified_registry import UnifiedRegistry
    from app.api.routes.public_candles import _BROKER_LABEL, supported_brokers

    us = [g for g in supported_brokers()["groups"] if g["asset"] == "us_stock"][0]
    live = UnifiedRegistry.US_STOCK_BROKERS - UnifiedRegistry.US_STOCK_NO_ADAPTER
    assert live, "해외주식에 붙는 어댑터가 하나도 없다 — 표를 확인하라"
    for code in live:
        assert _BROKER_LABEL.get(code, code) in us["brokers"], (
            f"{code} 는 어댑터가 있는데 공개 목록에서 빠졌다"
        )


def test_stock_no_endpoint_brokers_not_advertised():
    """★국내주식도 같은 결함이었다(2026-10-28)★

    삼성·미래에셋·대신·NH(`STOCK_NO_ENDPOINT`)는 앱키 주소가 이름 조회 실패이고
    OCX 경로는 키움 컨트롤 한 벌이라 두 방식 모두 벽이다 — `POST /api/instances`
    가 계좌 생성을 거절하는데(`instances.py:338`) 이 공개 목록은 그대로 "지원"
    으로 내보내고 있었다. `test_no_adapter_us_brokers_not_advertised` 와 같은 틀.
    """
    from app.adapters.unified_registry import UnifiedRegistry
    from app.api.routes.public_candles import _BROKER_LABEL, supported_brokers

    allnames = {n for g in supported_brokers()["groups"] for n in g["brokers"]}
    for code in UnifiedRegistry.STOCK_NO_ENDPOINT:
        label = _BROKER_LABEL.get(code, code)
        assert label not in allnames, (
            f"{code}({label}) 는 계좌 생성이 거절되는데 공개 목록에 나가고 있다"
        )


def test_stock_brokers_with_reachable_endpoint_still_advertised():
    """★반대 방향도 못박는다★ 닿는 국내주식(키움·한투·LS·토스·DB)은 계속 광고해야 한다."""
    from app.adapters.unified_registry import UnifiedRegistry
    from app.api.routes.public_candles import _BROKER_LABEL, supported_brokers

    kr = [g for g in supported_brokers()["groups"] if g["asset"] == "stock"][0]
    live = UnifiedRegistry.STOCK_BROKERS - UnifiedRegistry.STOCK_NO_ENDPOINT - {"mock"}
    assert live, "국내주식에 닿는 어댑터가 하나도 없다 — 표를 확인하라"
    for code in live:
        assert _BROKER_LABEL.get(code, code) in kr["brokers"], (
            f"{code} 는 닿는 경로가 있는데 공개 목록에서 빠졌다"
        )


def test_no_adapter_exclusion_is_disclosed_in_note():
    """빼 놓고 말하지 않으면 그것도 위장이다 — note 에 사유를 적는다."""
    from app.adapters.unified_registry import UnifiedRegistry
    from app.api.routes.public_candles import supported_brokers

    note = supported_brokers()["note"]
    if UnifiedRegistry.US_STOCK_NO_ADAPTER:
        assert "연동(어댑터) 전" in note
    assert "국내 선물" in note   # 기존 공시를 지우지 않았다


def test_unknown_code_falls_back_to_code_not_invented():
    """모르는 코드는 코드 그대로 — 이름을 지어내지 않는다."""
    from app.api.routes.public_candles import _BROKER_LABEL
    assert _BROKER_LABEL.get("존재하지않는브로커") is None


# ── 자산군 주문 규칙(/market-rules) ────────────────────────────────────────
#
# 랜딩이 "투자금 100만원 · 3회 분할이면 1회 33만원, 최소 주문금액은 넘습니다" 같은
# 말을 한다. 그 숫자가 모의투자 계좌가 실제로 쓰는 값과 어긋나면 방문자는 랜딩에서
# 된다고 본 주문이 체험에서 거부되는 것을 보게 된다. 여기서 그 어긋남을 잡는다.

def test_market_rules_matches_paper_account_config():
    """랜딩에 나가는 값은 모의투자 계좌 설정 그 자체여야 한다 — 손으로 적은 복사본 금지."""
    from app.api.routes.public_candles import market_rules, _RULE_SRC_TO_MARKET
    from app.services.paper_trading_service import MARKETS

    rules = market_rules()["rules"]
    assert set(rules) == set(_RULE_SRC_TO_MARKET)

    for src, key in _RULE_SRC_TO_MARKET.items():
        cfg, got = MARKETS[key], rules[src]
        assert got["market"] == key
        assert got["label"] == cfg["label"]
        assert got["commission_rate"] == cfg["commission_rate"]
        assert got["sell_tax_rate"] == cfg["sell_tax_rate"]
        assert got["integer_qty"] == cfg["integer_qty"]
        assert got["min_order_amount"] == cfg["min_order_amount"]
        assert got["currency"] == cfg.get("currency", "KRW")


def test_market_rules_covers_landing_sources():
    """랜딩의 시세원 이름(upbit/kr/us/spot/futures)이 모두 답을 받아야 한다.

    하나라도 빠지면 그 자산군에서만 주문계획이 조용히 사라진다 — 화면에서는
    '아직 계산 안 됨' 과 구분되지 않는다.
    """
    rules = __import__("app.api.routes.public_candles", fromlist=["x"]).market_rules()["rules"]
    for src in ("upbit", "kr", "us", "spot", "futures"):
        assert src in rules, f"{src} 자산군 규칙이 없다"


def test_market_rules_states_it_is_mock_account():
    """실계좌 수수료로 오해되면 안 된다 — 단서를 응답이 들고 다녀야 한다(§178)."""
    from app.api.routes.public_candles import market_rules
    note = market_rules()["note"]
    assert "모의투자" in note and "실계좌" in note


def test_market_rules_krw_and_usd_currencies_are_not_mixed():
    """원화 자산군과 달러 자산군이 뒤섞이면 랜딩이 $7,000 를 '원' 으로 적는다."""
    from app.api.routes.public_candles import market_rules
    r = market_rules()["rules"]
    assert r["upbit"]["currency"] == "KRW" and r["kr"]["currency"] == "KRW"
    for src in ("us", "spot", "futures"):
        assert r[src]["currency"] == "USD"


# ── 거래시간 — 분할 주문이 하루 장 안에 다 나가는지 판단하는 근거 ───────────
#
# 분할 매수는 '초' 단위 시간 분할이라 20회 × 1시간이면 19시간이 걸린다. 국내주식
# 정규장은 6시간 30분이라 그 설정은 하루에 끝나지 않는다. 랜딩이 그걸 말하려면
# 장 길이가 필요한데, 랜딩에 09:00~15:30 을 베껴 두면 시간표가 바뀌는 날 랜딩만
# 옛말을 한다. 그래서 market_hours 에서 계산해 내보내고, 여기서 어긋남을 잡는다.

@pytest.mark.real_market_hours
def test_market_rules_session_matches_market_hours():
    from app.api.routes.public_candles import market_rules
    from app.services import market_hours as mh

    r = market_rules()["rules"]
    assert r["kr"]["session_seconds"] == (mh._KR_CLOSE - mh._KR_OPEN) * 60
    assert r["us"]["session_seconds"] == (mh._US_CLOSE - mh._US_OPEN) * 60
    assert r["kr"]["schedule"] == mh.session("kr_stock").schedule


@pytest.mark.real_market_hours
def test_market_rules_always_open_matches_market_hours():
    """24시간 자산군을 장 마감이 있는 것처럼 다루면 없는 경고를 띄우게 된다."""
    from app.api.routes.public_candles import market_rules
    from app.services import market_hours as mh

    r = market_rules()["rules"]
    for src, key in (("upbit", "crypto"), ("spot", "spot"), ("futures", "futures")):
        assert r[src]["always_open"] is (key in mh.ALWAYS_OPEN)
        assert r[src]["session_seconds"] == 0
    for src in ("kr", "us"):
        assert r[src]["always_open"] is False
        assert r[src]["session_seconds"] > 0


@pytest.mark.real_market_hours
def test_market_rules_carries_holiday_caveat():
    """공휴일을 모른다는 한계가 화면까지 따라가야 한다(§178)."""
    from app.api.routes.public_candles import market_rules
    r = market_rules()["rules"]
    assert "공휴일" in r["kr"]["session_caveat"]
    assert r["upbit"]["session_caveat"] == ""      # 24시간 시장에는 해당 없음


# ── 청산 규칙 — 트레일링이 목표·손절을 '대체' 하지 않는다는 사실 ────────────
#
# 랜딩은 '추적 손절' 을 고르면 목표·손절을 화면에서 감췄다. 그런데 엔진은 트레일링을
# 켜도 목표·손절을 먼저 평가한다. 감추면 "손절이 없다" 로 읽혀 위험 인식이 어긋난다.
# 화면이 사실대로 말하려면 근거가 필요하고, 그 근거는 스키마·엔진이어야 한다.

def test_exit_rules_match_scheduled_strategy_defaults():
    from app.api.routes.public_candles import market_rules
    from app.api.routes.scheduled_strategy import ScheduledStrategyCreate

    e = market_rules()["exit"]
    f = ScheduledStrategyCreate.model_fields
    assert e["take_profit_default"] == f["take_profit_pct"].default
    assert e["stop_loss_default"] == f["stop_loss_pct"].default
    # 트레일링은 선택값이고 기본값이 없다 — 랜딩이 '기본값' 인 척 적으면 안 된다
    assert e["trailing_optional"] is True
    assert e["trailing_arm_default"] is None
    assert e["trailing_distance_default"] is None


def test_exit_rules_state_trailing_is_additive():
    """'대체가 아니다' 는 사실이 응답에 실려야 한다 — 화면이 빼고 쓸 수 없게."""
    from app.api.routes.public_candles import market_rules
    e = market_rules()["exit"]
    assert "대체하지 않습니다" in e["note"]
    assert e["order"][:2] == ["take_profit", "stop_loss"]


def test_exit_rules_order_matches_engine():
    """엔진이 실제로 보는 순서(목표 → 손절 → 트레일링)와 같아야 한다.

    엔진 소스에서 각 판정이 나타나는 위치를 읽어 순서를 확인한다. 여기가 어긋나면
    화면이 "손절보다 트레일링이 먼저" 라고 잘못 말하게 된다.
    """
    import inspect
    from app.engine import scheduled_strategy_engine as eng
    from app.api.routes.public_candles import market_rules

    src = inspect.getsource(eng._check_exit_condition)
    pos = [src.index('"take_profit"'), src.index('"stop_loss"'), src.index('"trailing_stop"')]
    assert pos == sorted(pos), "엔진의 판정 순서가 바뀌었다"
    assert market_rules()["exit"]["order"] == ["take_profit", "stop_loss", "trailing"]


def test_exit_rules_report_target_and_stop_are_always_set():
    """★목표·손절은 끌 수 있는 것이 아니다★

    두 필드는 Optional 이 아니라 늘 값이 있다(트레일링만 Optional[float]=None).
    랜딩은 '목표 도달 시 청산' 을 고르면 손절 줄을 감췄는데, 엔진은 그때도 손절을
    평가한다 — 감추면 "손절이 없다" 로 읽혀 위험 인식이 어긋난다.
    """
    import typing
    from app.api.routes.public_candles import market_rules
    from app.api.routes.scheduled_strategy import ScheduledStrategyCreate

    f = ScheduledStrategyCreate.model_fields
    assert type(None) not in typing.get_args(f["take_profit_pct"].annotation)
    assert type(None) not in typing.get_args(f["stop_loss_pct"].annotation)
    assert type(None) in typing.get_args(f["trailing_arm_pct"].annotation)

    e = market_rules()["exit"]
    assert e["take_profit_always_set"] is True
    assert e["stop_loss_always_set"] is True
    assert "둘 다" in e["both_note"]


# ── 거래대금 상위 종목(랜딩 스캔 범위) ─────────────────────────────────────
#
# 랜딩 스캔은 화면에 박아 둔 칩(14종)만 훑었다. "내 규칙이 지금 시장에서 어디에
# 걸리나" 를 보려면 실제로 거래가 일어나는 종목을 봐야 한다. 순위 근거는 업비트가
# 주는 24시간 누적 거래대금 하나뿐이고, 그 사실을 응답이 들고 다녀야 한다.

def _fake_tickers(codes):
    return [{"market": c, "acc_trade_price_24h": float(1000 - i)}
            for i, c in enumerate(codes)]


def test_top_markets_sorted_by_trade_amount(monkeypatch):
    import json as _json
    import io as _io
    from app.api.routes import public_candles as pc

    pc._top_cache.clear()
    monkeypatch.setattr("app.services.coin_market_search._load",
                        lambda: [("KRW-A", "가", "A"), ("KRW-B", "나", "B"), ("KRW-C", "다", "C")])

    class _Resp:
        def __init__(self, payload):
            self._b = _io.BytesIO(_json.dumps(payload).encode())
        def __enter__(self): return self._b
        def __exit__(self, *a): return False

    monkeypatch.setattr(pc.urllib.request, "urlopen",
                        lambda req, timeout=0: _Resp(_fake_tickers(["KRW-C", "KRW-A", "KRW-B"])))

    d = pc.top_markets(limit=2, market="coin_krw")
    assert [x["code"] for x in d["items"]] == ["KRW-C", "KRW-A"]      # 거래대금 내림차순
    assert d["items"][0]["name"] == "다" and d["items"][0]["src"] == "upbit"
    assert d["sort"] == "acc_trade_price_24h"
    assert d["total_listed"] == 3
    pc._top_cache.clear()


def test_top_markets_states_it_is_not_a_recommendation(monkeypatch):
    """'인기'·'추천' 이 아니라 거래대금이라는 사실만 말해야 한다(컴플라이언스)."""
    import json as _json
    import io as _io
    from app.api.routes import public_candles as pc

    pc._top_cache.clear()
    monkeypatch.setattr("app.services.coin_market_search._load",
                        lambda: [("KRW-A", "가", "A")])

    class _Resp:
        def __init__(self, payload):
            self._b = _io.BytesIO(_json.dumps(payload).encode())
        def __enter__(self): return self._b
        def __exit__(self, *a): return False

    monkeypatch.setattr(pc.urllib.request, "urlopen",
                        lambda req, timeout=0: _Resp(_fake_tickers(["KRW-A"])))
    d = pc.top_markets(limit=5, market="coin_krw")
    assert "추천" in d["note"] and "권유가 아닙니다" in d["note"]
    assert "거래대금" in d["source"]
    pc._top_cache.clear()


def test_top_markets_fails_loudly_when_upstream_is_down(monkeypatch):
    """★빈 목록을 성공처럼 주지 않는다★ 화면이 '상위 종목이 없다' 로 읽는다(§178)."""
    from fastapi import HTTPException
    from app.api.routes import public_candles as pc

    pc._top_cache.clear()
    monkeypatch.setattr("app.services.coin_market_search._load",
                        lambda: [("KRW-A", "가", "A")])

    def _boom(req, timeout=0):
        raise OSError("업비트 응답 없음")

    monkeypatch.setattr(pc.urllib.request, "urlopen", _boom)
    with pytest.raises(HTTPException) as ei:
        pc.top_markets(limit=5, market="coin_krw")
    assert ei.value.status_code == 503
    pc._top_cache.clear()


def test_top_markets_503_when_listing_not_ready(monkeypatch):
    from fastapi import HTTPException
    from app.api.routes import public_candles as pc

    pc._top_cache.clear()
    monkeypatch.setattr("app.services.coin_market_search._load", lambda: [])
    with pytest.raises(HTTPException) as ei:
        pc.top_markets(limit=5, market="coin_krw")
    assert ei.value.status_code == 503
    pc._top_cache.clear()


def test_top_markets_kr_sorted_by_trade_amount(monkeypatch):
    """국내주식도 같은 근거(거래대금)로 고른다 — 상장목록 한 번이면 전 종목이 온다."""
    from app.api.routes import public_candles as pc

    pc._top_cache.clear()
    rows = [
        ("000001", "가", "KOSPI", 10.0, ""),
        ("000002", "나", "KOSPI", 20.0, "관리종목"),
        ("000003", "다", "KOSDAQ", 30.0, ""),
        ("000004", "라", "KOSPI", 40.0, ""),        # 거래대금이 없으면 제외된다
    ]
    monkeypatch.setattr("app.services.kr_stock_search._load_listing", lambda: rows)
    monkeypatch.setattr("app.services.kr_stock_search._amounts",
                        {"000001": 100.0, "000002": 300.0, "000003": 200.0})

    d = pc.top_markets(limit=3, market="kr_stock")
    assert [x["code"] for x in d["items"]] == ["000002", "000003", "000001"]
    assert d["items"][0]["src"] == "kr"
    # 거래소가 붙인 주의 표시는 조용히 지우지 않는다
    assert d["items"][0]["caution"] == "관리종목"
    assert d["sort"] == "trade_amount"
    assert "최근 거래일" in d["source"]        # 코인(24시간)과 창이 다르다는 사실
    assert "추천" in d["note"]
    pc._top_cache.clear()


def test_top_markets_kr_503_when_listing_missing(monkeypatch):
    from fastapi import HTTPException
    from app.api.routes import public_candles as pc

    pc._top_cache.clear()
    monkeypatch.setattr("app.services.kr_stock_search._load_listing", lambda: [])
    monkeypatch.setattr("app.services.kr_stock_search._amounts", {})
    with pytest.raises(HTTPException) as ei:
        pc.top_markets(limit=5, market="kr_stock")
    assert ei.value.status_code == 503
    pc._top_cache.clear()


def test_top_markets_rejects_unknown_market():
    """열지 않은 시장은 400 — 조용히 다른 시장으로 떨어뜨리지 않는다.

    (열린 시장은 회차마다 늘어난다 — us_stock·global_spot·global_futures 가 그랬다.
    여기서는 **아직 열지 않은** 이름으로만 확인한다.)
    """
    from fastapi import HTTPException
    from app.api.routes import public_candles as pc

    pc._top_cache.clear()
    for bad in ("nikkei", "kospi200", "forex"):
        with pytest.raises(HTTPException) as ei:
            pc.top_markets(limit=5, market=bad)
        assert ei.value.status_code == 400
    pc._top_cache.clear()


def test_kr_listing_collects_amounts(monkeypatch):
    """★행 모양은 그대로 두고 거래대금만 곁 사전에 담는다★

    행에 칸을 더하면 이 모듈의 계약을 쓰는 곳이 모두 깨진다(실제로 기존 테스트가
    깨졌다). 컬럼 구성이 바뀌어 Amount 가 사라지면 여기서 잡힌다.
    """
    import app.services.kr_stock_search as ks

    class _DF:
        columns = ["Code", "Name", "Market", "Dept", "Marcap", "Amount"]
        _d = {"Code": ["005930"], "Name": ["삼성전자"], "Market": ["KOSPI"],
              "Dept": [""], "Marcap": [1.0], "Amount": [5_445_381_811_750.0]}
        def __getitem__(self, k): return self._d[k]
        def get(self, k, default=None): return self._d.get(k, default)
        def __len__(self): return 1

    monkeypatch.setattr(ks, "_cache", None, raising=False)
    monkeypatch.setitem(__import__("sys").modules, "FinanceDataReader",
                        type("m", (), {"StockListing": staticmethod(lambda x: _DF())}))
    rows = ks._load_listing()
    assert len(rows[0]) == 5                       # 기존 계약 그대로
    assert rows[0][0] == "005930"
    assert ks._amounts["005930"] == 5_445_381_811_750.0
    ks._cache = None
    ks._amounts = {}


# ── 해외주식은 근거가 다르다(거래량) ───────────────────────────────────────
#
# 야후가 주는 '가장 활발한 종목' 의 기준은 거래량(주식 수)이지 거래대금이 아니다.
# 국내·코인 범위와 같은 말로 뭉뚱그리면 근거를 부풀리는 것이다.

def _yh_doc(quotes):
    return {"finance": {"result": [{"quotes": quotes}]}}


def _yh_patch(monkeypatch, pc, quotes):
    import json as _json
    import io as _io

    class _Resp:
        def __init__(self, payload):
            self._b = _io.BytesIO(_json.dumps(payload).encode())
        def __enter__(self): return self._b
        def __exit__(self, *a): return False

    monkeypatch.setattr(pc.urllib.request, "urlopen",
                        lambda req, timeout=0: _Resp(_yh_doc(quotes)))


def test_us_top_is_sorted_by_volume_and_says_so(monkeypatch):
    from app.api.routes import public_candles as pc

    pc._top_cache.clear()
    _yh_patch(monkeypatch, pc, [
        {"symbol": "AAA", "shortName": "A Corp", "regularMarketVolume": 100, "regularMarketPrice": 10},
        {"symbol": "BBB", "shortName": "B Corp", "regularMarketVolume": 300, "regularMarketPrice": 1},
        {"symbol": "CCC", "shortName": "C Corp", "regularMarketVolume": 200, "regularMarketPrice": 5},
    ])
    monkeypatch.setattr("app.services.us_stock_search._load_listing",
                        lambda: [("AAA", "A", "NAS"), ("BBB", "B", "NAS"), ("CCC", "C", "NAS")])

    d = pc.top_markets(limit=3, market="us_stock")
    # ★거래대금이 아니라 거래량 순★ 거래대금이면 AAA(1000)가 BBB(300) 위여야 한다
    assert [x["code"] for x in d["items"]] == ["BBB", "CCC", "AAA"]
    assert d["sort"] == "volume"
    assert "거래량" in d["source"] and "거래량" in d["note"]
    assert "기준이 다릅니다" in d["note"]      # 국내·코인과 다르다는 사실
    assert d["items"][0]["src"] == "us"
    assert d["items"][0]["trade_amount"] == 300.0   # 참고값은 함께 담는다
    pc._top_cache.clear()


def test_us_top_drops_symbols_we_cannot_price_and_says_how_many(monkeypatch):
    """시세를 못 주는 심볼을 남겨 두면 스캔에서 매번 실패 줄로 뜬다 — 걸러내되 밝힌다."""
    from app.api.routes import public_candles as pc

    pc._top_cache.clear()
    _yh_patch(monkeypatch, pc, [
        {"symbol": "AAA", "shortName": "A", "regularMarketVolume": 100, "regularMarketPrice": 1},
        {"symbol": "ZZZZZ", "shortName": "Z", "regularMarketVolume": 900, "regularMarketPrice": 1},
    ])
    monkeypatch.setattr("app.services.us_stock_search._load_listing", lambda: [("AAA", "A", "NAS")])

    d = pc.top_markets(limit=5, market="us_stock")
    assert [x["code"] for x in d["items"]] == ["AAA"]
    assert "1종은 제외했습니다" in d["note"]
    pc._top_cache.clear()


def test_us_top_503_when_screener_is_down(monkeypatch):
    from fastapi import HTTPException
    from app.api.routes import public_candles as pc

    pc._top_cache.clear()

    def _boom(req, timeout=0):
        raise OSError("야후 응답 없음")

    monkeypatch.setattr(pc.urllib.request, "urlopen", _boom)
    with pytest.raises(HTTPException) as ei:
        pc.top_markets(limit=5, market="us_stock")
    assert ei.value.status_code == 503
    pc._top_cache.clear()


# ── 글로벌 현물·선물 — 기준을 섞지 않는다 ─────────────────────────────────
#
# 바이빗 turnover24h 와 OKX 현물 volCcy24h 는 둘 다 정산통화(USDT) 거래대금이다.
# 그런데 OKX **선물** volCcy24h 는 계약 기준통화(코인 수량)라 뜻이 다르다.
# 기준이 다른 값을 조용히 섞느니 못 가져왔다고 말해야 한다(§178).

def _bybit_doc(rows):
    return {"result": {"list": [{"symbol": s, "turnover24h": str(v)} for s, v in rows]}}


def test_global_top_sorted_and_filtered(monkeypatch):
    import io as _io
    import json as _json
    from app.api.routes import public_candles as pc

    pc._top_cache.clear()

    class _Resp:
        def __init__(self, payload):
            self._b = _io.BytesIO(_json.dumps(payload).encode())
        def __enter__(self): return self._b
        def __exit__(self, *a): return False

    monkeypatch.setattr(pc.urllib.request, "urlopen", lambda req, timeout=0: _Resp(
        _bybit_doc([("BTCUSDT", 100), ("ETHUSDT", 300), ("XXXUSDT", 900),
                    ("BTCUSDC", 999), ("ZEROUSDT", 0)])))
    monkeypatch.setattr("app.services.global_market_search._load",
                        lambda futures: ["BTCUSDT", "ETHUSDT"])

    d = pc.top_markets(limit=5, market="global_spot")
    assert [x["code"] for x in d["items"]] == ["ETHUSDT", "BTCUSDT"]   # 거래대금 내림차순
    assert d["items"][0]["src"] == "spot" and d["items"][0]["name"] == "ETH"
    assert "1종은 제외했습니다" in d["note"]      # XXXUSDT — 시세를 줄 수 없다
    assert "USDT" in d["source"] and "24시간" in d["source"]
    pc._top_cache.clear()


def test_global_futures_fallback_states_its_basis():
    """★기준이 다르면 밝힌다★ OKX 선물은 코인 수량이라 현재가를 곱해 환산한다.

    (처음에는 폴백을 아예 두지 않았는데, 바이빗이 Render 에서 막혀 선물 범위가 서버에서
    영영 안 되는 칩이 됐다 — 실측. '조용히 섞지 않는다' 는 숨기지 않는다는 뜻이지
    계산하지 않는다는 뜻이 아니다.)
    """
    from app.api.routes.public_candles import _GLOBAL_TOP_SOURCES, _GLOBAL_BASIS

    kinds = [k for _n, _u, k in _GLOBAL_TOP_SOURCES[True]]
    assert kinds == ["bybit", "okx_swap"]
    # 현물의 OKX 는 그대로 거래대금, 선물의 OKX 는 환산이라 설명이 달라야 한다
    assert _GLOBAL_BASIS["okx"] != _GLOBAL_BASIS["okx_swap"]
    assert "환산" in _GLOBAL_BASIS["okx_swap"]


def test_global_futures_okx_fallback_multiplies_by_price(monkeypatch):
    """환산이 실제로 곱하는지 — 안 곱하면 코인 수량이 거래대금인 척한다."""
    import io as _io
    import json as _json
    from app.api.routes import public_candles as pc

    pc._top_cache.clear()
    calls = {"n": 0}

    class _Resp:
        def __init__(self, payload):
            self._b = _io.BytesIO(_json.dumps(payload).encode())
        def __enter__(self): return self._b
        def __exit__(self, *a): return False

    def _fake(req, timeout=0):
        calls["n"] += 1
        if calls["n"] == 1:          # 바이빗은 막힌 것으로
            raise OSError("blocked")
        return _Resp({"data": [
            {"instId": "BTC-USDT-SWAP", "volCcy24h": "10", "last": "100"},   # 1,000
            {"instId": "ETH-USDT-SWAP", "volCcy24h": "500", "last": "1"},    #   500
        ]})

    monkeypatch.setattr(pc.urllib.request, "urlopen", _fake)
    monkeypatch.setattr("app.services.global_market_search._load",
                        lambda futures: ["BTCUSDT", "ETHUSDT"])

    d = pc.top_markets(limit=5, market="global_futures")
    assert [x["code"] for x in d["items"]] == ["BTCUSDT", "ETHUSDT"]
    assert d["items"][0]["trade_amount_24h"] == 1000.0
    assert "환산" in d["source"] and "환산" in d["note"]
    pc._top_cache.clear()


def test_global_top_503_when_sources_are_down(monkeypatch):
    from fastapi import HTTPException
    from app.api.routes import public_candles as pc

    pc._top_cache.clear()

    def _boom(req, timeout=0):
        raise OSError("거래소 응답 없음")

    monkeypatch.setattr(pc.urllib.request, "urlopen", _boom)
    for mk in ("global_spot", "global_futures"):
        with pytest.raises(HTTPException) as ei:
            pc.top_markets(limit=5, market=mk)
        assert ei.value.status_code == 503
    pc._top_cache.clear()


# ── 차수 물타기(DCA) — 랜딩이 제품보다 좁게 보여 주던 기능 ─────────────────
#
# 랜딩의 '분할 매수' 는 시간 분할이고, 각주에 "가격이 내릴 때마다가 아니라" 라고까지
# 적어 뒀다. 그런데 예약매매에는 가격이 내릴 때마다 추가 매수하는 차수 물타기가 있다.
# 범위를 랜딩에 베껴 두면 스키마가 바뀔 때 어긋나므로 스키마에서 읽어 내보낸다.

def test_dca_ranges_match_scheduled_strategy_schema():
    from app.api.routes.public_candles import market_rules
    from app.api.routes.scheduled_strategy import ScheduledStrategyCreate

    d = market_rules()["dca"]
    f = ScheduledStrategyCreate.model_fields

    def rng(name):
        meta = {type(m).__name__: m for m in f[name].metadata}
        return (f[name].default, meta["Ge"].ge, meta["Le"].le)

    for key, field in (("tiers", "dca_max_tiers"),
                       ("drop_pct", "dca_drop_pct"),
                       ("multiplier", "dca_multiplier")):
        default, lo, hi = rng(field)
        assert d[key]["default"] == default
        assert d[key]["min"] == lo and d[key]["max"] == hi


def test_dca_states_trigger_base_and_risk():
    """★기준을 잘못 말하면 안 된다★ 엔진은 **직전 체결가** 대비로 다음 차수를 판단한다.

    진입가 대비라고 적으면 3차·4차 가격이 통째로 달라진다. 위험 고지도 함께 실린다 —
    차수마다 금액이 커지는 방식이라 손실도 함께 커진다.
    """
    from app.api.routes.public_candles import market_rules
    d = market_rules()["dca"]
    assert d["trigger_base"] == "last_fill"
    assert "체결가" in d["how"] and "배수" in d["how"]
    assert "손실도 함께" in d["risk"]


def test_dca_trigger_base_matches_engine():
    """엔진이 직전 체결가를 기준으로 삼는지 소스에서 확인한다 — 바뀌면 화면이 거짓말한다."""
    import inspect
    from app.engine import scheduled_strategy_engine as eng

    src = inspect.getsource(eng._dca_should_add)
    assert "dca_last_fill_price" in src
    assert "1 - strategy.dca_drop_pct / 100.0" in src


# ── 진입 조건 — 랜딩은 지표 6종뿐인데 제품의 기본은 지정가다 ────────────────

def test_entry_types_match_schema_pattern():
    """허용값을 스키마 정규식에서 읽는지 — 베껴 두면 스키마가 바뀔 때 어긋난다."""
    import re
    from app.api.routes.public_candles import market_rules
    from app.api.routes.scheduled_strategy import ScheduledStrategyCreate

    f = ScheduledStrategyCreate.model_fields["entry_condition_type"]
    pat = ""
    for m in f.metadata:
        pat = getattr(m, "pattern", "") or pat
    want = [t for t in re.findall(r"[a-z_]+", pat.strip("^$()")) if t]

    e = market_rules()["entry"]
    assert e["types"] == want
    assert e["default"] == f.default


def test_entry_default_is_a_price_condition():
    """★랜딩이 못 보여 주던 사실★ 제품의 기본 진입은 지표가 아니라 지정가다."""
    from app.api.routes.public_candles import market_rules
    e = market_rules()["entry"]
    assert e["default"].startswith("price_")
    assert set(e["price_types"]) == {"price_below", "price_above"}
    assert "지정가" in e["note"]


# ── 절반매도 · 반복매매 — 랜딩에 없던 두 가지 ──────────────────────────────
#
# 예약매매는 (1) 평단 대비 +N% 에서 절반만 팔고 나머지를 계속 들고 갈 수 있고,
# (2) 전량 청산 뒤 같은 조건으로 다시 감시를 시작할 수 있다. 랜딩은 한 번 사고
# 끝나는 것처럼 보였다.

def test_half_sell_and_recursive_ranges_match_schema():
    from app.api.routes.public_candles import market_rules
    from app.api.routes.scheduled_strategy import ScheduledStrategyCreate

    e = market_rules()["exit"]
    f = ScheduledStrategyCreate.model_fields

    def rng(name):
        meta = {type(m).__name__: m for m in f[name].metadata}
        return (getattr(meta.get("Ge"), "ge", None), getattr(meta.get("Le"), "le", None))

    lo, hi = rng("half_sell_pct")
    assert e["half_sell"]["min"] == lo and e["half_sell"]["max"] == hi
    assert e["half_sell"]["default"] == f["half_sell_pct"].default      # 기본은 꺼짐(None)

    clo, chi = rng("recursive_max_cycles")
    assert e["recursive"]["cycles_min"] == clo and e["recursive"]["cycles_max"] == chi
    assert e["recursive"]["default"] == f["recursive"].default
    assert e["recursive"]["cycles_default"] == f["recursive_max_cycles"].default


def test_half_sell_and_recursive_describe_engine_behaviour():
    """★설명이 엔진과 맞아야 한다★ 절반매도는 한 번만, 반복은 청산 뒤 재무장이다."""
    import inspect
    from app.engine import scheduled_strategy_engine as eng
    from app.api.routes.public_candles import market_rules

    e = market_rules()["exit"]
    assert "절반만" in e["half_sell"]["how"] and "한 번만" in e["half_sell"]["how"]
    assert "다시" in e["recursive"]["how"] and "0" in e["recursive"]["how"]

    # 엔진: 절반매도는 half_sold 플래그로 한 번만 돈다
    src = inspect.getsource(eng)
    assert "not strategy.half_sold" in src
    # 엔진: 사이클 한도 0 은 무제한(조건이 truthy 일 때만 막는다)
    rec = inspect.getsource(eng._maybe_recurse)
    assert "recursive_max_cycles" in rec and "cycle_count" in rec


def test_split_sell_range_and_how_match_engine():
    """★청산도 나눠 나갈 수 있다★ 랜딩은 청산이 한 번에 끝나는 것처럼 적었다.

    범위는 스키마에서 읽고, 설명은 엔진이 실제로 하는 계산과 맞아야 한다 —
    남은 수량 ÷ 남은 조각 수, 마지막 조각은 잔량 전부.
    """
    import inspect
    from app.api.routes.public_candles import market_rules
    from app.api.routes.scheduled_strategy import ScheduledStrategyCreate
    from app.engine import scheduled_strategy_engine as eng

    ss = market_rules()["exit"]["split_sell"]
    f = ScheduledStrategyCreate.model_fields

    def rng(name):
        meta = {type(m).__name__: m for m in f[name].metadata}
        return (getattr(meta.get("Ge"), "ge", None), getattr(meta.get("Le"), "le", None))

    lo, hi = rng("split_sell_count")
    assert (ss["count_min"], ss["count_max"]) == (lo, hi)
    assert ss["count_default"] == f["split_sell_count"].default
    ilo, ihi = rng("split_sell_interval_sec")
    assert (ss["interval_min"], ss["interval_max"]) == (ilo, ihi)

    src = inspect.getsource(eng._split_sell_tranche)
    assert "remaining_tranches" in src and "total_qty / remaining_tranches" in src
    assert "남은 조각 수로 나눠" in ss["how"]


def test_hold_line_replaces_stop_loss_in_engine():
    """★보유선은 손절을 대체한다★ 트레일링(더해짐)과 정반대다.

    엔진은 hold_line_pct 가 있으면 그 값으로 끊고 **없을 때만** stop_loss 를 본다
    (if / elif). 화면이 이걸 모르면 보유선 -10% 를 켜 두고도 "손절 -1.5%" 라고 적어
    손실 한도를 훨씬 작게 말하게 된다.
    """
    import inspect
    from app.api.routes.public_candles import market_rules
    from app.api.routes.scheduled_strategy import ScheduledStrategyCreate
    from app.engine import scheduled_strategy_engine as eng

    h = market_rules()["exit"]["hold_line"]
    f = ScheduledStrategyCreate.model_fields
    meta = {type(m).__name__: m for m in f["hold_line_pct"].metadata}
    assert h["min"] == meta["Ge"].ge and h["max"] == meta["Le"].le
    assert h["default"] == f["hold_line_pct"].default          # 기본은 꺼짐(None)
    assert h["replaces"] == "stop_loss"
    assert "대체" in h["risk"]

    src = inspect.getsource(eng._check_exit_condition)
    hold_at = src.index("hold_line")
    elif_at = src.index("elif change_pct <=")
    stop_at = src.index('"stop_loss"')
    # 보유선 갈래가 먼저 오고, 손절은 elif 로 붙어 있어야 '대체' 가 성립한다
    assert hold_at < elif_at < stop_at


def test_auto_hold_replaces_regular_exits_in_engine():
    """★자동보유선은 매도를 통째로 전담한다★

    켜면 정규 목표(TP)·절반매도·추적 손절을 건너뛰고 **보유선도 보지 않는다** —
    급락 안전장치로 stop_loss 만 병행한다. 엔진의 auto_hold 분기가 끝에서 return 으로
    정규 매도 로직을 스킵하는지 소스에서 확인한다. 화면이 이걸 모르면 "목표 +2%" 나
    "보유선 -10%" 를 켜 둔 채 그 값들이 쓰이는 것처럼 말하게 된다.
    """
    import inspect
    from app.api.routes.public_candles import market_rules
    from app.api.routes.scheduled_strategy import ScheduledStrategyCreate
    from app.engine import scheduled_strategy_engine as eng

    a = market_rules()["exit"]["auto_hold"]
    f = ScheduledStrategyCreate.model_fields
    assert a["default"] == f["auto_hold_enabled"].default          # 기본은 꺼짐
    for key, field in (("first", "auto_hold_first_pct"),
                       ("step", "auto_hold_step_pct"),
                       ("scale", "auto_hold_scale_pct")):
        meta = {type(m).__name__: m for m in f[field].metadata}
        assert a[key]["default"] == f[field].default
        assert a[key]["min"] == meta["Ge"].ge and a[key]["max"] == meta["Le"].le

    assert set(a["replaces"]) == {"take_profit", "half_sell", "trailing", "hold_line"}
    assert a["safety"] == "stop_loss"

    src = inspect.getsource(eng)
    ah = src.index("auto_hold_enabled")
    skip = src.index("정규 매도 로직 스킵")
    half = src.index("# 2) 절반매도")
    # 자동보유선 분기 → 스킵 주석 → 그 뒤에 정규 절반매도/청산이 온다
    assert ah < skip < half


def test_auto_hold_ladder_matches_engine_formula():
    """레벨별 목표가는 first + level×step, 매도는 남은 보유의 scale% 다."""
    import inspect
    from app.engine import scheduled_strategy_engine as eng

    dec = inspect.getsource(eng._check_exit_condition.__globals__["_execute_auto_hold_scale"])
    assert "remaining * scale / 100.0" in dec
    src = inspect.getsource(eng)
    assert "next_target = first + level * step" in src


def test_min_order_amount_applies_to_sells_too():
    """★최소 주문금액은 매수·매도를 가리지 않는다★

    랜딩이 '청산 조각이 최소 주문금액에 못 미치면 그 매도가 거부됩니다' 라고 말한다.
    그 근거가 여기다 — 판정이 ``side`` 를 보지 않는다. 만약 누군가 매수에만 걸리도록
    바꾸면 화면이 없는 제약을 말하게 되므로, 그때 이 테스트가 깨져야 한다.
    """
    import inspect
    from app.engine import paper_account as pa

    src = inspect.getsource(pa)
    i = src.index("min_order_amount and snapshot is not None")
    block = src[i:i + 600]
    # 판정 자체와 거부 메시지가 그 자리에 있다
    assert "ref * qty < self.min_order_amount" in block
    assert "최소 주문금액은" in block
    # 그 판정 블록 안에 매수/매도를 가르는 조건이 없다
    head = block[:block.index("_reject")]
    assert 'side == "buy"' not in head and 'side == "sell"' not in head


def test_split_sell_tranche_divides_evenly():
    """분할매도 조각 = 남은 수량 ÷ 남은 조각 수 — 랜딩 시간표가 쓰는 식이다."""
    import inspect
    from app.engine import scheduled_strategy_engine as eng

    src = inspect.getsource(eng._split_sell_tranche)
    assert "remaining_tranches" in src


def test_rule_warns_only_known_codes_land_in_context():
    """★화면이 찾아낸 문제는 담되, 모르는 코드는 버린다★

    상담 자료에 프로그램이 모르는 문자열이 남으면 나중에 그걸 사람이 해석하게 된다.
    빈 목록이면 키 자체를 넣지 않는다 — 빈 목록은 "문제가 없었다" 로 읽히는데,
    화면을 못 본 신청과 구분이 안 된다(§178).
    """
    import json
    from app.api.routes import trial as T

    def _ctx(warns):
        req = T.TrialRegisterRequest(full_name="홍길동", phone="010-1234-5678",
                                     investment_amount="1000만원",
                                     broker="한국투자증권", rule_warns=warns)
        raw = T.build_rule_context(req)
        return json.loads(raw) if raw else {}

    got = _ctx("min_sell,over_session,evil,min_sell")
    assert got["warns"] == ["min_sell", "over_session"]      # 중복·미지 코드 제거

    assert "warns" not in _ctx("evil,unknown")               # 아는 게 없으면 키 없음
    assert "warns" not in _ctx("")
    assert "warns" not in _ctx(None)


def test_rule_warns_codes_match_screen():
    """코드 목록이 화면이 실제로 띄우는 문구와 짝이 맞는가.

    화면(trial.php)이 코드로 바꾸는 문구와 백엔드 화이트리스트가 갈라지면,
    담아 보내도 조용히 버려진다 — 그런 침묵이 가장 나쁘다.
    """
    import pathlib
    import re
    from app.api.routes import trial as T

    php = pathlib.Path(__file__).resolve().parents[2] / "_homepage_cafe24" / "trial.php"
    src = php.read_text(encoding="utf-8")
    block = src[src.index("var WARN_CODE = ["):src.index("function warnsSync")]
    on_screen = set(re.findall(r"'([a-z_]+)'\]", block))
    assert on_screen, "화면에서 코드 목록을 찾지 못했다"
    assert on_screen == T._RULE_WARNS, (
        f"화면에만 있는 코드 {on_screen - T._RULE_WARNS} · 백엔드에만 있는 코드 {T._RULE_WARNS - on_screen}")


def test_rule_interest_new_options_whitelisted():
    """새로 넓힌 집계 칸들 — 칩에 있는 값만 담고, 나머지는 조용히 버린다."""
    from app.api.routes import rule_interest as R

    assert R.ALLOWED_HOLD_PCT == {3.0, 5.0, 10.0, 20.0}
    assert R.ALLOWED_DCA_TIERS == {2, 3, 5, 10}
    assert R.ALLOWED_SPLIT_SELL == {3, 5, 10}
    assert (R._SPLITS_MIN, R._SPLITS_MAX) == (1, 20)

    src = inspect_source(R)
    # ★불리언은 '켰다' 만 담는다★ False 와 '안 골랐다' 를 섞으면 집계가 거짓말을 한다
    assert 'auto_hold = True if data.get("auto_hold") is True else None' in src


def inspect_source(mod):
    import inspect
    return inspect.getsource(mod)


def test_rule_interest_model_has_new_columns_and_migration():
    """모델 컬럼과 런타임 마이그레이션이 짝이 맞는가.

    컬럼만 만들고 마이그레이션을 안 넣으면 **운영 DB 에서만** 터진다
    (로컬 sqlite 는 create_all 로 생기니 테스트는 통과해 버린다).
    """
    from app.db import runtime_migrations as M
    from app.models.rule_interest import RuleInterestEvent

    cols = set(RuleInterestEvent.__table__.columns.keys())
    new = {"splits", "hold_pct", "auto_hold", "dca_tiers", "split_sell"}
    assert new <= cols, f"모델에 없는 컬럼: {new - cols}"

    pending = {c for (t, c, _d) in M.PENDING_COLUMNS if t == "rule_interest_events"}
    assert new <= pending, f"마이그레이션에 없는 컬럼: {new - pending}"


def test_landing_sends_what_the_route_reads():
    """★랜딩이 보내는 키와 라우트가 읽는 키가 맞는가★

    2026-08-25 에 exec_gap·target_pct 컬럼을 만들어 두고 **보내는 쪽을 안 고쳐서**
    그 두 칸이 줄곧 NULL 이었다. 같은 일이 다시 나면 여기서 깨진다.
    """
    import pathlib
    import re

    php = pathlib.Path(__file__).resolve().parents[2] / "_homepage_cafe24" / "finqai.php"
    src = php.read_text(encoding="utf-8")
    block = src[src.index("function sendRuleInterest(source)"):src.index("window.__finqSendInterest")]
    sent = set(re.findall(r"payload\.([a-z_]+)\s*=", block))

    from app.api.routes import rule_interest as R
    route = inspect_source(R)
    route_block = route[route.index("async def track_rule_interest"):]
    read = set(re.findall(r'data\.get\("([a-z_]+)"\)', route_block))

    # 화면이 보내는데 라우트가 안 읽는 키가 있으면 조용히 버려진다
    assert sent <= read, f"라우트가 읽지 않는 키: {sent - read}"
    # 이번에 넓힌 값들은 실제로 보내져야 한다
    assert {"gap", "tp", "splits", "hold", "auto_hold", "dca_tiers", "split_sell"} <= sent


def test_rule_warns_text_covers_every_code():
    """★코드마다 사람이 읽는 문장이 있어야 한다★

    어드민이 코드를 풀어 줄 화면이 아직 없다. 코드만 남으면 상담 담당자가 뜻을 물어야 한다.
    코드를 새로 넣으면서 문장을 빠뜨리면 여기서 깨진다(그때 KeyError 로 저장이 실패한다).
    """
    import json
    from app.api.routes import trial as T

    assert set(T._RULE_WARN_TEXT) == T._RULE_WARNS
    for code, text in T._RULE_WARN_TEXT.items():
        assert text and text.strip() != code, f"{code} 의 설명이 비었거나 코드 그대로다"

    req = T.TrialRegisterRequest(full_name="홍길동", phone="010-1234-5678",
                                 investment_amount="1000만원", broker="한국투자증권",
                                 rule_warns="min_capital,min_sell")
    got = json.loads(T.build_rule_context(req))
    assert got["warns"] == ["min_capital", "min_sell"]
    assert "필요 최소 투자금 미달" in got["warns_text"]
    assert "그 매도가 거부됨" in got["warns_text"]
