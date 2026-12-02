"""업비트 원화마켓 검색 계약 테스트 (2026-08).

지키려는 것:
  1. 원화마켓만 — BTC/USDT 마켓은 시세 경로가 달라 섞이면 안 된다.
  2. 목록을 못 가져오면 빈 결과 + 사유 (§178). 빈 목록을 성공처럼 주지 않는다.
  3. 실패는 캐시하지 않는다 — 반나절 검색이 죽으면 안 된다.
"""
import io
import json

import pytest

from app.services import coin_market_search as cs


PAYLOAD = [
    {"market": "KRW-BTC", "korean_name": "비트코인", "english_name": "Bitcoin"},
    {"market": "KRW-ETH", "korean_name": "이더리움", "english_name": "Ethereum"},
    {"market": "KRW-DOGE", "korean_name": "도지코인", "english_name": "Dogecoin"},
    {"market": "BTC-ETH", "korean_name": "이더리움", "english_name": "Ethereum"},
    {"market": "USDT-BTC", "korean_name": "비트코인", "english_name": "Bitcoin"},
]


@pytest.fixture(autouse=True)
def _clear():
    cs._cache = None
    yield
    cs._cache = None


def _serve(monkeypatch, payload=PAYLOAD):
    monkeypatch.setattr("urllib.request.urlopen",
                        lambda *a, **k: io.BytesIO(json.dumps(payload).encode()))


def test_only_krw_markets(monkeypatch):
    _serve(monkeypatch)
    codes = {r[0] for r in cs._load()}
    assert codes == {"KRW-BTC", "KRW-ETH", "KRW-DOGE"}
    assert not any(c.startswith(("BTC-", "USDT-")) for c in codes)


def test_search_by_korean_english_and_symbol(monkeypatch):
    _serve(monkeypatch)
    assert cs.search("도지", 5)["items"][0]["code"] == "KRW-DOGE"
    assert cs.search("Ethereum", 5)["items"][0]["code"] == "KRW-ETH"
    assert cs.search("BTC", 5)["items"][0]["code"] == "KRW-BTC"


def test_unavailable_is_honest(monkeypatch):
    def _boom(*a, **k):
        raise OSError("연결 불가")
    monkeypatch.setattr("urllib.request.urlopen", _boom)
    out = cs.search("비트", 5)
    assert out["available"] is False and out["reason"]
    assert out["items"] == []


def test_failure_is_not_cached(monkeypatch):
    """실패까지 캐시하면 반나절 동안 검색이 죽는다."""
    def _boom(*a, **k):
        raise OSError("연결 불가")
    monkeypatch.setattr("urllib.request.urlopen", _boom)
    assert cs.search("비트", 5)["available"] is False
    _serve(monkeypatch)
    assert cs.search("비트", 5)["items"][0]["code"] == "KRW-BTC"


def test_resolve_name_returns_none_when_unknown(monkeypatch):
    _serve(monkeypatch)
    assert cs.resolve_name("KRW-BTC") == "비트코인"
    assert cs.resolve_name("KRW-NOPE") is None
