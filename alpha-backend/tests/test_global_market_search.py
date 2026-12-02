"""글로벌 현물·선물 종목 목록 계약 테스트 (2026-08).

지키려는 것:
  1. 한 곳만 믿지 않는다 — 앞 소스가 막히면 다음으로 넘어간다(시세 조달에서 이미 겪었다).
  2. 심볼 표기를 BTCUSDT 하나로 맞춘다 — OKX 의 BTC-USDT-SWAP 도 같은 형태로.
  3. USDT 짝만 — 다른 정산통화는 시세 경로·자릿수가 달라 섞이면 안 된다.
  4. 목록을 못 가져오면 빈 결과 + 사유. 실패는 캐시하지 않는다(§178).
"""
import io
import json

import pytest

from app.services import global_market_search as gs


BINANCE = {"symbols": [
    {"symbol": "BTCUSDT", "quoteAsset": "USDT", "status": "TRADING"},
    {"symbol": "ETHUSDT", "quoteAsset": "USDT", "status": "TRADING"},
    {"symbol": "BTCBUSD", "quoteAsset": "BUSD", "status": "TRADING"},
    {"symbol": "OLDUSDT", "quoteAsset": "USDT", "status": "BREAK"},
]}
OKX_SWAP = {"data": [
    {"instId": "BTC-USDT-SWAP", "state": "live"},
    {"instId": "SOL-USDT-SWAP", "state": "live"},
    {"instId": "BTC-USD-SWAP", "state": "live"},
    {"instId": "DEAD-USDT-SWAP", "state": "suspend"},
]}


@pytest.fixture(autouse=True)
def _clear():
    gs._cache = {}
    yield
    gs._cache = {}


def test_spot_takes_first_working_source(monkeypatch):
    tried = []

    def _open(req, *a, **k):
        url = getattr(req, "full_url", str(req))
        tried.append(url)
        if "binance" in url:
            raise OSError("차단됨")
        if "bybit" in url:
            return io.BytesIO(json.dumps({"result": {"list": [
                {"symbol": "BTCUSDT", "status": "Trading"},
                {"symbol": "XRPUSDT", "status": "Trading"},
            ]}}).encode())
        raise OSError("여기까지 오면 안 된다")

    monkeypatch.setattr("urllib.request.urlopen", _open)
    rows = gs._load(False)
    assert rows == ["BTCUSDT", "XRPUSDT"]
    assert len(tried) == 2, "앞 소스가 막히면 다음으로 넘어가야 한다"


def test_binance_filters_non_usdt_and_halted(monkeypatch):
    monkeypatch.setattr("urllib.request.urlopen",
                        lambda *a, **k: io.BytesIO(json.dumps(BINANCE).encode()))
    rows = gs._load(False)
    assert rows == ["BTCUSDT", "ETHUSDT"]     # BUSD·거래중지 제외


def test_okx_symbols_are_normalized(monkeypatch):
    monkeypatch.setattr("urllib.request.urlopen",
                        lambda req, *a, **k: (_ for _ in ()).throw(OSError("x"))
                        if "bybit" in getattr(req, "full_url", "") else io.BytesIO(json.dumps(OKX_SWAP).encode()))
    rows = gs._load(True)
    assert rows == ["BTCUSDT", "SOLUSDT"]     # BTC-USD 제외 · suspend 제외 · 표기 통일


def test_unavailable_is_honest_and_not_cached(monkeypatch):
    def _boom(*a, **k):
        raise OSError("전부 막힘")
    monkeypatch.setattr("urllib.request.urlopen", _boom)
    out = gs.search("BTC", 5)
    assert out["available"] is False and out["reason"] and out["items"] == []

    monkeypatch.setattr("urllib.request.urlopen",
                        lambda *a, **k: io.BytesIO(json.dumps(BINANCE).encode()))
    assert gs.search("BTC", 5)["items"], "실패를 캐시하면 반나절 검색이 죽는다"


def test_search_marks_spot_and_futures_separately(monkeypatch):
    def _open(req, *a, **k):
        url = getattr(req, "full_url", str(req))
        if "exchangeInfo" in url:
            return io.BytesIO(json.dumps(BINANCE).encode())
        if "category=linear" in url:
            return io.BytesIO(json.dumps({"result": {"list": [{"symbol": "BTCUSDT", "status": "Trading"}]}}).encode())
        raise OSError("x")

    monkeypatch.setattr("urllib.request.urlopen", _open)
    items = gs.search("BTC", 10)["items"]
    kinds = {(i["code"], i["futures"]) for i in items}
    assert ("BTCUSDT", False) in kinds and ("BTCUSDT", True) in kinds


def test_has_symbol_false_when_listing_unavailable(monkeypatch):
    monkeypatch.setattr("urllib.request.urlopen",
                        lambda *a, **k: (_ for _ in ()).throw(OSError("x")))
    assert gs.has_symbol("BTCUSDT", False) is False
    assert gs.listing_ready(False) is False
