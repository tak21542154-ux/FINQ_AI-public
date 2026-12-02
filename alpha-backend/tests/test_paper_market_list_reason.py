"""모의투자 종목 목록이 **'거래소에 못 물어봤다'** 와 **'물어봤는데 0건'** 을 구분하는가.

왜 필요한가(2026-09-04 실측, 수정 전 소스):
라우트(`api/routes/paper_trading.py`)는 두 경우 다 `available: bool(rows)` + 빈 목록으로
답했다. 그래서 데스크톱 드롭다운은 「받지 못했습니다」까지만 말할 수 있었고 **왜** 인지는
못 말했다 — 고객은 자기가 뭘 해야 하는지(잠시 뒤 다시 / 그냥 없는 것) 알 수 없었다.

★사유에 예외 문자열을 실으면 안 된다★ `httpx`·ccxt 예외에는 요청 URL 과 거래소 응답
본문이 그대로 붙는다. 그래서 사유는 **고정 문장**이어야 한다 — 그것도 여기서 못 박는다.
"""
import asyncio

import pytest

from app.services import paper_market_crypto as pmc
from app.services import paper_market_global as pmg


@pytest.fixture(autouse=True)
def _clear_caches():
    """캐시가 남아 있으면 '묵은 목록이라도 준다' 갈래를 타서 실패를 못 본다."""
    pmc._krw_universe.update({"at": 0.0, "rows": []})
    pmg._universe.clear()
    yield
    pmc._krw_universe.update({"at": 0.0, "rows": []})
    pmg._universe.clear()


# ── 코인(업비트) ──────────────────────────────────────────────────────────

def test_crypto_list_failure_carries_reason(monkeypatch):
    """조회가 던지면 `available=False` + **사유**."""
    def boom(*_a, **_k):
        raise RuntimeError("Client error '429' for url 'https://api.upbit.com/v1/market/all'")

    monkeypatch.setattr(pmc.httpx, "Client", boom)
    res = pmc.list_krw_markets_result(60)

    assert res["available"] is False
    assert res["items"] == []
    assert res["reason"]
    # 예외 문자열이 새어나가면 안 된다 — 요청 URL 이 고객 화면에 뜬다.
    assert "http" not in res["reason"]
    assert "429" not in res["reason"]


def test_crypto_list_true_zero_has_no_reason(monkeypatch):
    """응답은 정상이고 목록이 0건이면 사유는 **비어 있다** — 장애로 읽히면 안 된다."""
    monkeypatch.setattr(pmc, "_krw_universe_result", lambda: ([], ""))
    res = pmc.list_krw_markets_result(60)

    assert res["available"] is False
    assert res["items"] == []
    assert res["reason"] == ""


def test_crypto_stale_cache_is_not_an_error(monkeypatch):
    """묵은 목록이라도 보여줄 것이 있으면 실패라고 말하지 않는다."""
    pmc._krw_universe.update({"at": 1.0, "rows": [{"code": "KRW-BTC", "name": "비트코인",
                                                  "english_name": "Bitcoin"}]})

    def boom(*_a, **_k):
        raise RuntimeError("timeout")

    monkeypatch.setattr(pmc.httpx, "Client", boom)
    res = pmc.list_krw_markets_result(60)

    assert res["available"] is True
    assert res["reason"] == ""
    assert res["items"] == [{"code": "KRW-BTC", "name": "비트코인"}]


def test_crypto_legacy_list_signature_unchanged(monkeypatch):
    """기존 호출부는 그대로다 — `list_krw_markets` 는 여전히 **목록만** 준다."""
    monkeypatch.setattr(pmc, "_krw_universe_result",
                        lambda: ([{"code": "KRW-ETH", "name": "이더리움",
                                   "english_name": "Ethereum"}], ""))
    assert pmc.list_krw_markets(10) == [{"code": "KRW-ETH", "name": "이더리움"}]


# ── 글로벌 현물·선물 ──────────────────────────────────────────────────────

def test_global_list_failure_carries_reason(monkeypatch):
    """후보 거래소 전부가 실패하면 `available=False` + **사유**."""
    async def boom(*_a, **_k):
        raise RuntimeError("binance GET https://api.binance.com/... 451")

    monkeypatch.setattr("app.adapters.public_market.public_tickers", boom)
    res = asyncio.run(pmg.list_global_markets_result("spot", 40))

    assert res["available"] is False
    assert res["items"] == []
    assert res["reason"]
    assert "http" not in res["reason"]
    assert "binance" not in res["reason"].lower()


def test_global_list_true_zero_has_no_reason(monkeypatch):
    """거래소는 답했는데 USDT 마켓이 하나도 안 걸리면 사유는 비어 있다."""
    async def only_krw(*_a, **_k):
        return {"BTC/KRW": {"quoteVolume": 1.0, "last": 1.0}}   # spot 필터가 전부 버린다

    monkeypatch.setattr("app.adapters.public_market.public_tickers", only_krw)
    res = asyncio.run(pmg.list_global_markets_result("spot", 40))

    assert res["available"] is False
    assert res["items"] == []
    assert res["reason"] == ""


def test_global_us_stock_is_always_available():
    """해외주식은 고정 유니버스라 실패 갈래가 없다."""
    res = asyncio.run(pmg.list_global_markets_result("us_stock", 40))

    assert res["available"] is True
    assert res["reason"] == ""
    assert res["items"]


def test_global_legacy_list_signature_unchanged(monkeypatch):
    """기존 호출부는 그대로다 — `list_global_markets` 는 여전히 **목록만** 준다."""
    async def one(*_a, **_k):
        return {"BTC/USDT": {"quoteVolume": 10.0, "last": 1.0}}

    monkeypatch.setattr("app.adapters.public_market.public_tickers", one)
    rows = asyncio.run(pmg.list_global_markets("spot", 40))

    assert rows == [{"code": "BTC/USDT", "name": "BTC"}]


# ── 검색 갈래(조각 ㋿¹²⁸) ────────────────────────────────────────────────
#
# 목록 갈래를 가른 뒤에도 **검색**은 `if not rows:` 한 줄로 두 경우를 접고 있었다.
# 검색은 고객이 글자를 넣은 뒤에 뜨므로, 거기서 「불러오지 못했습니다」를 읽으면
# 자기 검색어가 아니라 **시스템이 고장났다**고 읽는다 — 실제로는 정상 응답인데
# 그 자산군 종목이 0건인 경우가 섞여 있었다(§178).


def test_crypto_search_failure_carries_exchange_reason(monkeypatch):
    """검색 중 조회가 던지면 **거래소를 특정한 고정 사유**가 온다(예외 문자열 아님)."""
    def boom(*_a, **_k):
        raise RuntimeError("Client error '429' for url 'https://api.upbit.com/v1/market/all'")

    monkeypatch.setattr(pmc.httpx, "Client", boom)
    res = pmc.search_krw_markets("btc", 20)

    assert res["available"] is False
    assert res["items"] == []
    assert res["reason"] == pmc._LIST_FAIL_REASON
    assert "http" not in res["reason"] and "429" not in res["reason"]


def test_crypto_search_true_zero_does_not_claim_failure(monkeypatch):
    """조회는 성공했고 유니버스가 0건이면 **'못 불러왔다' 고 말하지 않는다.**"""
    monkeypatch.setattr(pmc, "_krw_universe_result", lambda: ([], ""))
    res = pmc.search_krw_markets("btc", 20)

    assert res["items"] == []
    assert "불러오지 못했" not in res["reason"]
    # 사실만 말한다 — 검색어에 해당하는 종목이 없다.
    assert "btc" in res["reason"]


def test_crypto_search_still_finds_when_listed(monkeypatch):
    """정상 갈래는 종전 그대로 — 사유 분기가 검색을 막지 않는다."""
    rows = [{"code": "KRW-BTC", "name": "비트코인", "english_name": "Bitcoin"}]
    monkeypatch.setattr(pmc, "_krw_universe_result", lambda: (rows, ""))
    res = pmc.search_krw_markets("bit", 20)

    assert [i["code"] for i in res["items"]] == ["KRW-BTC"]
    assert res["available"] is True
    assert res["reason"] == ""


def test_global_search_failure_carries_exchange_reason(monkeypatch):
    """글로벌도 같다 — 후보 전부 실패면 고정 사유."""
    async def fail(*_a, **_k):
        raise RuntimeError("binance {'code': -1121} https://api.binance.com/…")

    monkeypatch.setattr("app.adapters.public_market.public_tickers", fail)
    res = asyncio.run(pmg.search_global_markets("spot", "btc", 20))

    assert res["available"] is False
    assert res["items"] == []
    assert res["reason"] == pmg._LIST_FAIL_REASON
    assert "http" not in res["reason"]


def test_global_search_true_zero_does_not_claim_failure(monkeypatch):
    """USDT 마켓이 0건인 거래소로 넘어갔을 때 장애라고 말하지 않는다."""
    async def empty(_m):
        return [], ""

    monkeypatch.setattr(pmg, "_global_universe_result", empty)
    res = asyncio.run(pmg.search_global_markets("spot", "btc", 20))

    assert res["items"] == []
    assert "불러오지 못했" not in res["reason"]
    assert "btc" in res["reason"]


def test_global_search_still_finds_when_listed(monkeypatch):
    """정상 갈래는 종전 그대로."""
    async def uni(_m):
        return [(9.0, "BTC/USDT"), (1.0, "ETH/USDT")], ""

    monkeypatch.setattr(pmg, "_global_universe_result", uni)
    res = asyncio.run(pmg.search_global_markets("spot", "btc", 20))

    assert [i["code"] for i in res["items"]] == ["BTC/USDT"]
    assert res["available"] is True
    assert res["reason"] == ""
