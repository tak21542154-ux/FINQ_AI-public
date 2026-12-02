"""AI 종합분석의 글로벌(USDT) 소스 — 조각 ㋿¹⁸.

★왜 이 파일이 생겼나★
종전에는 `stock_analysis_ai` 의 코인 분기가 업비트 한 곳뿐이었다
(`_fetch_coin_candles`·`build_orderbook_section_coin` 둘 다 `UPBIT_BASE`).
그래서 바이낸스/바이비트 **USDT 계좌** 고객이 「AI 종합분석」을 열면 자기 시장이
아닌 **업비트 원화 마켓**의 지표·호가를 봤다(§178 — 다른 시장의 숫자를 그 시장
것이라고 말한다). 이 파일은 그 회귀를 고정한다.

네트워크는 쓰지 않는다 — 공개 ccxt 인스턴스를 monkeypatch 로 주입한다.
"""
import asyncio

import pytest

from app.ai import stock_analysis_ai as svc


def _run(coro):
    return asyncio.new_event_loop().run_until_complete(coro)


@pytest.fixture(autouse=True)
def _clear_cache():
    svc._cache.clear()
    yield
    svc._cache.clear()


class _FakePublic:
    """ccxt 공개 인스턴스 흉내 — 호출된 인자를 그대로 들고 있는다."""

    def __init__(self, ohlcv=None, book=None):
        self._ohlcv = ohlcv if ohlcv is not None else []
        self._book = book if book is not None else {"asks": [], "bids": []}
        self.calls = []

    async def fetch_ohlcv(self, symbol, timeframe=None, limit=None):
        self.calls.append(("ohlcv", symbol, timeframe, limit))
        return self._ohlcv

    async def fetch_order_book(self, symbol, limit=None):
        self.calls.append(("book", symbol, limit))
        return self._book


def _patch_public(monkeypatch, pub, seen=None):
    def _fake(exchange, market_type="future"):
        if seen is not None:
            seen.append((exchange, market_type))
        return pub

    monkeypatch.setattr("app.api.routes.futures._public_exchange", _fake)


# ── 자산군: 글로벌은 코인이다 ────────────────────────────────────────────────
def test_global_asset_class_is_coin_not_stock():
    """종전에는 spot/futures 가 코드 추론으로 떨어져 BTCUSDT 가 주식이 됐다."""
    assert svc.detect_asset_class("BTCUSDT", "spot") == "coin"
    assert svc.detect_asset_class("BTCUSDT", "futures") == "coin"
    assert svc.detect_asset_class("KRW-BTC", "crypto") == "coin"
    # 종전 값은 그대로 — 회귀 없음
    assert svc.detect_asset_class("005930", "stock") == "stock"
    assert svc.detect_asset_class("005930") == "stock"


def test_is_global_requires_ccxt_symbol():
    """심볼이 없으면 글로벌 경로로 못 간다(BTCUSDT 는 ccxt 심볼이 아니다)."""
    assert svc._is_global("spot", "BTC/USDT") is True
    assert svc._is_global("futures", "BTC/USDT:USDT") is True
    assert svc._is_global("spot", None) is False
    assert svc._is_global("crypto", "BTC/USDT") is False
    assert svc._is_global(None, "BTC/USDT") is False


# ── 캔들 ────────────────────────────────────────────────────────────────────
def test_global_candles_use_that_exchange_daily(monkeypatch):
    seen = []
    raw = [[1000 + i, 1.0, 2.0, 0.5, 100.0 + i, 7.0 + i] for i in range(60)]
    pub = _FakePublic(ohlcv=raw)
    _patch_public(monkeypatch, pub, seen)

    closes, volumes = _run(svc._fetch_global_candles("BTC/USDT", "binance"))

    assert closes[0] == 100.0 and closes[-1] == 159.0   # ccxt index 4 = close
    assert volumes[0] == 7.0                            # index 5 = volume
    assert seen == [("binance", "spot")]                # 콜론 없음 → 현물
    assert pub.calls[0] == ("ohlcv", "BTC/USDT", "1d", svc.CANDLE_COUNT)


def test_global_candles_futures_symbol_picks_futures_market(monkeypatch):
    seen = []
    _patch_public(monkeypatch, _FakePublic(ohlcv=[]), seen)
    _run(svc._fetch_global_candles("BTC/USDT:USDT", "bybit"))
    assert seen == [("bybit", "future")]


def test_global_candles_empty_when_client_missing(monkeypatch):
    monkeypatch.setattr("app.api.routes.futures._public_exchange", lambda e, m="future": None)
    assert _run(svc._fetch_global_candles("BTC/USDT", "tapbit")) == ([], [])


def test_global_candles_empty_on_failure(monkeypatch):
    class _Boom(_FakePublic):
        async def fetch_ohlcv(self, symbol, timeframe=None, limit=None):
            raise RuntimeError("451 blocked")

    _patch_public(monkeypatch, _Boom())
    # 합성 캔들 금지(§178) — 정직한 빈 값
    assert _run(svc._fetch_global_candles("BTC/USDT", "binance")) == ([], [])


# ── 호가 ────────────────────────────────────────────────────────────────────
def test_global_orderbook_dominance(monkeypatch):
    book = {"asks": [[101.0, 1.0], [102.0, 2.0]], "bids": [[100.0, 9.0], [99.0, 1.0]]}
    _patch_public(monkeypatch, _FakePublic(book=book))
    out = _run(svc.build_orderbook_section_global("BTC/USDT", "binance"))
    assert out["available"] is True
    assert out["current_price"] == 100.5          # (최우선 매도 101 + 매수 100)/2
    assert out["bid_qty"] == 10.0 and out["ask_qty"] == 3.0
    assert "매수 잔량 우위" in out["summary"][0]


def test_global_orderbook_honest_empty_on_failure(monkeypatch):
    class _Boom(_FakePublic):
        async def fetch_order_book(self, symbol, limit=None):
            raise RuntimeError("timeout")

    _patch_public(monkeypatch, _Boom())
    out = _run(svc.build_orderbook_section_global("BTC/USDT", "binance"))
    assert out["available"] is False
    assert out["summary"] == [] and out["current_price"] is None


def test_global_orderbook_no_client_is_named(monkeypatch):
    monkeypatch.setattr("app.api.routes.futures._public_exchange", lambda e, m="future": None)
    out = _run(svc.build_orderbook_section_global("BTC/USDT", "tapbit"))
    assert out["available"] is False
    assert "tapbit" in out["note"]


# ── source_market — 화면이 적을 사실 ─────────────────────────────────────────
def test_source_market_reports_what_was_actually_read():
    g = svc.build_source_market("coin", "BTCUSDT", "spot", "BTC/USDT", "binance")
    assert g == {"exchange": "binance", "symbol": "BTC/USDT",
                 "quote": "USDT", "market_type": "spot"}
    f = svc.build_source_market("coin", "BTCUSDT", "futures", "BTC/USDT:USDT", "bybit")
    assert f["quote"] == "USDT" and f["market_type"] == "future"
    krw = svc.build_source_market("coin", "KRW-BTC", "crypto", None, None)
    assert krw == {"exchange": "upbit", "symbol": "KRW-BTC",
                   "quote": "KRW", "market_type": "spot"}
    st = svc.build_source_market("stock", "005930", "stock", None, None)
    assert st["exchange"] == "krx" and st["quote"] == "KRW"


# ── analyze: 글로벌 계좌는 업비트를 보지 않는다 ──────────────────────────────
def _no_llm(monkeypatch):
    monkeypatch.setattr("app.ai.anthropic_client.is_available", lambda: False)


def test_analyze_global_never_touches_upbit(monkeypatch):
    _no_llm(monkeypatch)

    def _upbit_forbidden(*a, **kw):
        raise AssertionError("글로벌 계좌인데 업비트를 봤다")

    monkeypatch.setattr(svc, "_fetch_coin_candles", _upbit_forbidden)
    monkeypatch.setattr(svc, "build_orderbook_section_coin", _upbit_forbidden)
    async def _glob_candles(symbol, exchange):
        return [100.0 + i for i in range(60)], [1.0] * 60

    monkeypatch.setattr(svc, "_fetch_global_candles", _glob_candles)

    async def _ob(symbol, exchange):
        return {"available": True, "note": "",
                "summary": ["매수 잔량 우위 (매수 70.0% / 매도 30.0%)"],
                "current_price": 159.0, "bid_qty": 7.0, "ask_qty": 3.0}

    monkeypatch.setattr(svc, "build_orderbook_section_global", _ob)

    out = _run(svc.analyze("BTCUSDT", "spot", user=None,
                           symbol="BTC/USDT", exchange="binance"))
    assert out["asset_class"] == "coin"
    assert out["source_market"]["exchange"] == "binance"
    assert out["source_market"]["quote"] == "USDT"
    assert out["technical"]["available"] is True
    assert out["orderbook"]["current_price"] == 159.0
    assert out["disclaimer"] == svc.DISCLAIMER


def test_analyze_cache_does_not_mix_markets(monkeypatch):
    """같은 코드라도 업비트 KRW 와 바이낸스 USDT 는 서로의 캐시를 먹으면 안 된다."""
    _no_llm(monkeypatch)
    async def _krw_candles(code):
        return [50_000_000.0 + i for i in range(60)], [1.0] * 60

    async def _glob_candles(symbol, exchange):
        return [40_000.0 + i for i in range(60)], [1.0] * 60

    monkeypatch.setattr(svc, "_fetch_coin_candles", _krw_candles)
    monkeypatch.setattr(svc, "_fetch_global_candles", _glob_candles)

    async def _ob_krw(market):
        return {"available": False, "note": "", "summary": [], "current_price": None}

    async def _ob_glob(symbol, exchange):
        return {"available": False, "note": "", "summary": [], "current_price": None}

    monkeypatch.setattr(svc, "build_orderbook_section_coin", _ob_krw)
    monkeypatch.setattr(svc, "build_orderbook_section_global", _ob_glob)

    krw = _run(svc.analyze("KRW-BTC", "crypto", user=None))
    glob = _run(svc.analyze("KRW-BTC", "spot", user=None,
                            symbol="BTC/USDT", exchange="binance"))
    assert krw["source_market"]["exchange"] == "upbit"
    assert glob["source_market"]["exchange"] == "binance"
    assert krw["technical"]["indicators"] != glob["technical"]["indicators"]


def test_analyze_global_without_symbol_falls_back_and_says_so(monkeypatch):
    """심볼이 안 실리면 업비트를 보되 source_market 이 그렇게 적는다(거짓 금지)."""
    _no_llm(monkeypatch)
    async def _krw_candles(code):
        return [], []

    monkeypatch.setattr(svc, "_fetch_coin_candles", _krw_candles)

    async def _ob(market):
        return {"available": False, "note": "", "summary": [], "current_price": None}

    monkeypatch.setattr(svc, "build_orderbook_section_coin", _ob)

    out = _run(svc.analyze("BTCUSDT", "spot", user=None, exchange="binance"))
    assert out["source_market"]["exchange"] == "upbit"
    assert out["source_market"]["quote"] == "KRW"
