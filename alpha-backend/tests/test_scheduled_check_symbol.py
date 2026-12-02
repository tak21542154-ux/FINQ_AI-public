"""예약매매 — 등록 전 종목 대조 조회(`POST /api/strategies/scheduled/check-symbol`).

데스크톱 등록 화면에는 미리보기가 없어서, 고객은 [등록]을 눌러야 400 을 봤다.
이 경로는 등록이 거는 **두 대조**(모양 → 코인 정규화 → 상장목록)를 같은 순서로
돌려주되 **400 을 던지지 않는다** — 종목칸 옆에 사유를 띄우려면 body 로 와야 한다.

계약:
  - ok=False 여도 HTTP 200 (화면이 사유를 그대로 띄운다)
  - `symbol` 은 **실제로 저장될** 정규화 심볼 ('BTC' → 'KRW-BTC')
  - 목록을 못 받으면 통과(ok=True) — 거래소 장애가 등록 장애가 되면 안 된다
"""
import pytest

import app.services.paper_market_crypto as pmc
from app.api.routes import scheduled_strategy as ss

_UNIVERSE = ["KRW-BTC", "KRW-ETH", "KRW-DOGE", "KRW-XRP"]


@pytest.fixture
def listed(monkeypatch):
    monkeypatch.setattr(
        pmc, "krw_market_exists", lambda code: (code or "").strip().upper() in _UNIVERSE
    )


@pytest.fixture
def unavailable(monkeypatch):
    monkeypatch.setattr(pmc, "krw_market_exists", lambda code: None)


def _check(asset_class: str, symbol: str):
    body = ss.ScheduledSymbolCheckBody(asset_class=asset_class, symbol=symbol)
    return ss.check_scheduled_symbol(body, _current=None)


@pytest.mark.parametrize("symbol,expected", [("BTC", "KRW-BTC"), ("doge", "KRW-DOGE"), ("KRW-ETH", "KRW-ETH")])
def test_crypto_ok_returns_normalized_symbol(listed, symbol, expected):
    """화면이 '이 이름으로 등록됩니다' 를 말할 수 있어야 한다."""
    r = _check("crypto", symbol)
    assert r["ok"] is True
    assert r["symbol"] == expected
    assert r["reason"] is None


@pytest.mark.parametrize("symbol", ["AAPL", "KRW-AAPL", "NOPE"])
def test_crypto_unlisted_is_not_ok_but_still_200(listed, symbol):
    r = _check("crypto", symbol)
    assert r["ok"] is False
    assert "업비트 원화마켓" in r["reason"]
    # 사유에 **정규화된** 심볼이 들어가야 고객이 무엇이 거절됐는지 안다.
    assert r["symbol"].startswith("KRW-")


def test_asset_class_mismatch_reason(listed):
    """국내 6자리 종목코드를 해외주식으로 넣으면 등록이 낼 사유를 그대로 준다."""
    r = _check("us_stock", "005930")
    assert r["ok"] is False
    assert "국내주식" in r["reason"]


@pytest.mark.parametrize("asset_class,symbol", [
    ("stock", "005930"),
    ("us_stock", "AAPL"),
    ("spot", "BTC/USDT"),
    ("futures", "BTC/USDT:USDT"),
    ("kr_futures", "101W9000"),
])
def test_other_asset_classes_pass_untouched(listed, asset_class, symbol):
    r = _check(asset_class, symbol)
    assert r["ok"] is True
    assert r["symbol"] == symbol


@pytest.mark.parametrize("symbol", ["AAPL", "BTC", "NOPE"])
def test_passes_when_listing_unavailable(unavailable, symbol):
    """거래소 목록을 못 받았을 때 막으면 거래소 장애가 곧 등록 장애가 된다."""
    r = _check("crypto", symbol)
    assert r["ok"] is True


def test_empty_symbol():
    r = _check("crypto", "   ")
    assert r["ok"] is False
    assert r["symbol"] == ""
    assert r["reason"]
