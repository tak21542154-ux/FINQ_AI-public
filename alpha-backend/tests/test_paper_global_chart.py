"""글로벌 현물·선물 일봉 차트 — 소스가 없던 게 아니라 **묻지 않았던 것**이다.

★근거(실측 2026-08-26)★ 모의투자 차트가 현물·선물에서 "이 자산군은 일봉 차트를
제공하지 않습니다" 를 띄우고 있었다. 그런데 현재가·호가를 받는 그 공개
엔드포인트가 일봉도 준다 — 바이낸스·OKX·바이빗 × 현물/무기한 6조합 전부
`fetch_ohlcv('1d')` 정상(BTC/USDT 5봉 확인). 고객은 글로벌 종목을 고른 뒤
현재가만 보고 흐름을 못 봤다.

★네트워크를 타지 않는다★ 공개 시세 어댑터를 monkeypatch 로 대신한다.
"""
from __future__ import annotations

import pytest

from app.services import paper_market_global as pmg


@pytest.fixture(autouse=True)
def _clear_preferred():
    pmg._preferred.clear()
    yield
    pmg._preferred.clear()


def _stub_ohlcv(monkeypatch, blocked: set, calls: list, rows=None):
    """`blocked` 거래소는 미국 IP 차단(451)처럼 예외를 던진다."""
    import app.adapters.public_market as pub

    default = [
        [1787616000000, 78000.0, 79000.0, 77500.0, 78500.0, 5000.0],
        [1787702400000, 78500.0, 79251.6, 78312.0, 78838.31, 5269.54],
    ]

    async def ohlcv(exchange_id, symbol, timeframe="1d", limit=200, default_type="spot"):
        calls.append((exchange_id, default_type, timeframe, limit))
        if exchange_id in blocked:
            raise RuntimeError("HTTP 451 (지역 차단)")
        return default if rows is None else rows

    monkeypatch.setattr(pub, "public_ohlcv", ohlcv)


@pytest.mark.parametrize("market,code", [("spot", "BTC/USDT"), ("futures", "BTC/USDT:USDT")])
async def test_바이낸스가_막혀도_다음_거래소에서_일봉을_받는다(monkeypatch, market, code):
    calls: list = []
    _stub_ohlcv(monkeypatch, {"binance"}, calls)

    got = await pmg.daily_candles(code, market, days=180)

    assert got is not None, "후보 거래소가 남아 있는데 일봉을 포기했다"
    assert got["closes"] == [78500.0, 78838.31]
    # ★반올림하지 않는다★ 78838.31 이 78838 로 뭉개지면 하루 등락폭이 바뀐다.
    assert got["highs"][-1] == 79251.6
    assert len(got["opens"]) == len(got["lows"]) == len(got["volumes"]) == 2
    assert not got["source"].startswith("binance"), got["source"]
    assert calls[0][0] == "binance", "첫 후보를 아예 시도하지 않았다"
    assert calls[0][2] == "1d"


async def test_전부_막히면_시계열을_지어내지_않고_None(monkeypatch):
    calls: list = []
    _stub_ohlcv(monkeypatch, {"binance", "okx", "bybit"}, calls)

    assert await pmg.daily_candles("BTC/USDT", "spot", days=180) is None
    assert len(calls) == len(pmg.SPOT_EXCHANGES), "후보를 끝까지 돌지 않았다"


async def test_봉이_하나뿐이면_추세가_아니므로_None(monkeypatch):
    """점 하나로 추세를 만들지 않는다 — 화면도 2개 미만이면 그리지 않는다."""
    _stub_ohlcv(monkeypatch, set(), [],
                rows=[[1787702400000, 78000.0, 79000.0, 77500.0, 78500.0, 1.0]])

    assert await pmg.daily_candles("BTC/USDT", "spot") is None


async def test_값이_빠진_봉은_0으로_메우지_않고_건너뛴다(monkeypatch):
    """0 으로 채우면 차트에 **없던 급락**이 생긴다."""
    _stub_ohlcv(monkeypatch, set(), [], rows=[
        [1, 78000.0, 79000.0, 77500.0, 78500.0, 5000.0],
        [2, None, None, None, None, None],
        [3, 78500.0, 79251.6, 78312.0, 78838.31, 5269.54],
    ])

    got = await pmg.daily_candles("BTC/USDT", "spot")

    assert got is not None
    assert got["closes"] == [78500.0, 78838.31], "빈 봉이 0 으로 들어갔다"


async def test_주식_자산군은_이_경로를_쓰지_않는다(monkeypatch):
    """해외주식은 FDR/야후 경로다. 여기로 새면 거래소에 AAPL 을 묻게 된다."""
    calls: list = []
    _stub_ohlcv(monkeypatch, set(), calls)

    assert await pmg.daily_candles("AAPL", "us_stock") is None
    assert calls == []


async def test_차트_엔드포인트가_현물선물을_거래소_일봉으로_보낸다(monkeypatch):
    """라우터가 실제로 갈아탔는지 — 예전에는 '지원하지 않습니다' 로 떨어졌다."""
    from app.api.routes import paper_trading as route

    calls: list = []
    _stub_ohlcv(monkeypatch, {"binance"}, calls)

    out = await route._chart_impl("BTC/USDT:USDT", 180, "futures")

    assert out["available"] is True, out.get("reason")
    assert out["closes"] == [78500.0, 78838.31]
    assert out["source"].startswith("okx")


async def test_코인_원화마켓도_이제_일봉을_그린다(monkeypatch):
    """마지막 남은 자산군이었다 — 업비트 캔들 경로를 붙여 5자산군이 다 켜졌다."""
    from app.api.routes import paper_trading as route
    from app.services import paper_market_crypto as pmc

    monkeypatch.setattr(pmc, "daily_candles_sync", lambda code, days: {
        "opens": [1.0, 2.0], "highs": [3.0, 4.0], "lows": [0.5, 1.5],
        "closes": [2.5, 3.5], "volumes": [10.0, 20.0], "source": "upbit_public",
    })

    out = await route._chart_impl("KRW-BTC", 180, "crypto")

    assert out["available"] is True, out.get("reason")
    assert out["closes"] == [2.5, 3.5]
    assert out["source"] == "upbit_public"


async def test_업비트가_안_되면_빈_화면_대신_사유를_낸다(monkeypatch):
    """§178 — 못 받았으면 못 받았다고 한다. 시계열을 지어내지 않는다."""
    from app.api.routes import paper_trading as route
    from app.services import paper_market_crypto as pmc

    monkeypatch.setattr(pmc, "daily_candles_sync", lambda code, days: None)

    out = await route._chart_impl("KRW-BTC", 180, "crypto")

    assert out["available"] is False
    assert "업비트" in out["reason"]
    assert "closes" not in out
