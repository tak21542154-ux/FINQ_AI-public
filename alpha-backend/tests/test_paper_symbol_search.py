"""모의투자 종목 검색이 **국내·해외주식 밖의 3자산군**에서도 도는지.

★왜 이 테스트가 있나★ 검색은 국내·해외주식에만 있었고, 나머지 3자산군은
드롭다운이 앞에서 잘린 목록뿐이었다(실측 2026-08-26, 라이브 공개 API:
업비트 원화마켓 286종목 중 60개 노출 / 글로벌 현물 733페어 중 40개 /
글로벌 선물 701페어 중 40개). 잘린 뒤쪽 종목을 아는 고객은 그 자산군에서
**자기 종목을 고를 방법이 아예 없었다.**

네트워크를 타지 않는다 — 조달부를 대체해 정렬·필터·§178(없으면 사유) 만 본다.
"""
import asyncio

import pytest

from app.services import paper_market_crypto as pmc
from app.services import paper_market_global as pmg


# ── 코인 원화마켓 ─────────────────────────────────────────────────────────────

FAKE_KRW = [
    {"code": "KRW-BTC", "name": "비트코인", "english_name": "Bitcoin"},
    {"code": "KRW-XRP", "name": "엑스알피(리플)", "english_name": "Ripple"},
    {"code": "KRW-RLUSD", "name": "리플유에스디", "english_name": "Ripple USD"},
    {"code": "KRW-DOGE", "name": "도지코인", "english_name": "Dogecoin"},
]


@pytest.fixture
def krw_universe(monkeypatch):
    # 조각 ㋿¹²⁸ 이후 검색은 `_krw_universe_result()`(rows+사유)를 본다 —
    # '못 물어봤다' 와 '물어봤는데 0건' 을 갈라야 하기 때문이다.
    # `_fetch_krw_universe` 는 그 위의 껍데기라 여기를 잡으면 둘 다 덮인다.
    monkeypatch.setattr(pmc, "_krw_universe_result", lambda: (list(FAKE_KRW), ""))


def test_코인은_한글명으로_찾힌다(krw_universe):
    """드롭다운 60개 밖의 종목이라도 이름으로 닿아야 한다."""
    r = pmc.search_krw_markets("리플", 10)
    assert r["available"] is True
    codes = [i["code"] for i in r["items"]]
    assert set(codes) == {"KRW-RLUSD", "KRW-XRP"}
    # 앞부분 일치('리플유에스디')가 부분 일치('엑스알피(리플)')보다 앞선다.
    assert codes[0] == "KRW-RLUSD"


def test_코인은_영문명과_티커로도_찾힌다(krw_universe):
    assert [i["code"] for i in pmc.search_krw_markets("dogecoin", 10)["items"]] == ["KRW-DOGE"]
    assert [i["code"] for i in pmc.search_krw_markets("btc", 10)["items"]] == ["KRW-BTC"]


def test_코인은_결과가_없으면_사유를_준다(krw_universe):
    r = pmc.search_krw_markets("zzzz", 10)
    assert r["available"] is True and r["items"] == []
    assert "zzzz" in r["reason"]


def test_코인_목록을_못_받으면_지어내지_않는다(monkeypatch):
    """§178 — 빈 결과 + 사유. 마지막 성공 목록을 가짜로 채우지 않는다."""
    monkeypatch.setattr(pmc, "_krw_universe_result", lambda: ([], pmc._LIST_FAIL_REASON))
    r = pmc.search_krw_markets("btc", 10)
    assert r["available"] is False and r["items"] == [] and r["reason"]


# ── 글로벌 현물·선물 ──────────────────────────────────────────────────────────

# (거래대금, 심볼) — 이미 내림차순으로 정렬된 유니버스.
FAKE_SPOT = [
    (9.0, "BTC/USDT"),
    (5.0, "SOL/USDT"),
    (3.0, "PEPE/USDT"),
    (1.0, "SOLV/USDT"),
    (0.5, "BNSOL/USDT"),
]


def _run(coro):
    return asyncio.run(coro)


@pytest.fixture
def spot_universe(monkeypatch):
    async def fake(market):
        return (list(FAKE_SPOT) if market == "spot" else []), ""
    monkeypatch.setattr(pmg, "_global_universe_result", fake)


def test_글로벌은_앞부분_일치가_먼저고_같으면_거래대금_순(spot_universe):
    codes = [i["code"] for i in _run(pmg.search_global_markets("spot", "sol", 10))["items"]]
    # SOL·SOLV 가 앞부분 일치라 먼저, 그 안에서 거래대금 큰 SOL 이 위.
    # BNSOL 은 부분 일치라 뒤로 간다 — 거래대금이 SOLV 보다 작은 것과 무관하게.
    assert codes == ["SOL/USDT", "SOLV/USDT", "BNSOL/USDT"]


def test_글로벌은_검색어가_비면_거래대금_상위를_준다(spot_universe):
    r = _run(pmg.search_global_markets("spot", "", 2))
    assert [i["code"] for i in r["items"]] == ["BTC/USDT", "SOL/USDT"]
    assert r["available"] is True


def test_글로벌은_이름에_페어를_붙이지_않는다(spot_universe):
    """화면 라벨은 베이스 티커다 — 'BTC/USDT' 를 이름으로 쓰면 목록과 어긋난다."""
    item = _run(pmg.search_global_markets("spot", "btc", 1))["items"][0]
    assert item == {"code": "BTC/USDT", "name": "BTC"}


def test_글로벌_목록을_못_받으면_지어내지_않는다(monkeypatch):
    """§178 — 거래소가 전부 막히면 빈 결과 + 사유."""
    async def empty(market):
        return [], pmg._LIST_FAIL_REASON
    monkeypatch.setattr(pmg, "_global_universe_result", empty)
    r = _run(pmg.search_global_markets("futures", "btc", 10))
    assert r["available"] is False and r["items"] == [] and r["reason"]


# ── 라우트가 5자산군을 받는지 ────────────────────────────────────────────────

def test_라우트가_5자산군을_전부_받는다():
    """market 패턴이 좁으면 클라이언트는 **422** 를 맞고 검색창이 통째로 죽는다.

    ★심볼 체계가 목록과 같아야 한다★ 랜딩용 `global_market_search` 는
    `BTCUSDT` 표기라 모의투자 주문(`BTC/USDT`)에 그대로 넣을 수 없다. 그래서
    검색은 목록(`list_global_markets`)과 **같은 유니버스**를 본다 — 검색으로
    고른 종목은 반드시 주문·시세가 되는 종목이어야 한다.
    """
    from main import app

    schema = app.openapi()["paths"]["/api/paper-trading/search"]["get"]
    market = next(p for p in schema["parameters"] if p["name"] == "market")
    regex = market["schema"]["pattern"]
    for m in ("kr_stock", "us_stock", "crypto", "spot", "futures"):
        assert m in regex, f"{m} 자산군이 검색에서 빠져 있다"
