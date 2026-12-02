"""글로벌 현물·선물 시세 — 한 거래소가 막혀도 고객 화면이 비지 않아야 한다.

★왜 이 테스트가 있나(실측 2026-08-26)★
운영 백엔드(Render·미국 리전)에서 바이낸스가 막힌다. 같은 시각 개발 PC(국내망)
에서는 멀쩡했다. 그래서 "개발에서는 되는데 고객은 글로벌 현물·선물 시세·호가가
통째로 available=false" 인 상태가 눈에 띄지 않았다. 근거:
  · `/api/public/daily-candles?market=global_spot`    → 시세원 '바이낸스 퍼블릭데이터'
  · `/api/public/daily-candles?market=global_futures` → 시세원 'OKX'
둘 다 바이낸스를 못 써서 다음 후보로 내려간 결과다.

★네트워크를 타지 않는다★ 공개 시세 어댑터를 monkeypatch 로 대신한다.
"""
from __future__ import annotations

import pytest

from app.services import paper_market_global as pmg


@pytest.fixture(autouse=True)
def _clear_preferred():
    """자산군별 '마지막 성공 거래소' 기억은 테스트 사이로 새면 안 된다."""
    pmg._preferred.clear()
    yield
    pmg._preferred.clear()


def _stub(monkeypatch, blocked: set, calls: list):
    """`blocked` 에 든 거래소는 미국 IP 차단(451)처럼 예외를 던진다."""
    import app.adapters.public_market as pub

    async def ticker(exchange_id, symbol, default_type="spot"):
        calls.append(("ticker", exchange_id))
        if exchange_id in blocked:
            raise RuntimeError("HTTP 451 (지역 차단)")
        return {"last": 70000.0, "timestamp": 0, "percentage": 1.0, "baseVolume": 10.0}

    async def orderbook(exchange_id, symbol, limit=20, default_type="spot"):
        calls.append(("orderbook", exchange_id))
        if exchange_id in blocked:
            raise RuntimeError("HTTP 451 (지역 차단)")
        return {"bids": [[69999.0, 1.0]], "asks": [[70001.0, 2.0]]}

    async def tickers(exchange_id, symbols=None, default_type="spot"):
        calls.append(("tickers", exchange_id))
        if exchange_id in blocked:
            raise RuntimeError("HTTP 451 (지역 차단)")
        suffix = "/USDT:USDT" if default_type in ("future", "swap") else "/USDT"
        # ★거래대금(quoteVolume)을 일부러 주지 않는다★ 실측으로 OKX 무기한이 그렇다.
        return {
            "BTC" + suffix: {"baseVolume": 100.0, "last": 70000.0},
            "DOGE" + suffix: {"baseVolume": 10.0, "last": 0.2},
        }

    monkeypatch.setattr(pub, "public_ticker", ticker)
    monkeypatch.setattr(pub, "public_orderbook", orderbook)
    monkeypatch.setattr(pub, "public_tickers", tickers)


@pytest.mark.parametrize("market,code", [("spot", "BTC/USDT"), ("futures", "BTC/USDT:USDT")])
async def test_바이낸스가_막혀도_다음_거래소로_시세와_호가를_받는다(monkeypatch, market, code):
    calls: list = []
    _stub(monkeypatch, {"binance"}, calls)

    snap = await pmg.get_global_snapshot(code, market)

    assert snap is not None, "후보 거래소가 남아 있는데 시세를 포기했다"
    assert snap.last_price == 70000.0
    # ★호가까지 와야 한다★ 현재가만 오면 화면은 '호가 미연동' 으로 떨어진다.
    assert snap.has_depth, "대체 거래소에서 호가를 받지 못했다"
    assert not snap.source.startswith("binance"), snap.source
    assert ("ticker", "binance") in calls, "첫 후보를 아예 시도하지 않았다"


async def test_전부_막히면_지어내지_않고_None(monkeypatch):
    calls: list = []
    _stub(monkeypatch, {"binance", "okx", "bybit"}, calls)

    assert await pmg.get_global_snapshot("BTC/USDT", "spot") is None
    assert len([c for c in calls if c[0] == "ticker"]) == len(pmg.SPOT_EXCHANGES)


async def test_성공한_거래소를_기억해_다음_요청은_막힌_곳을_다시_안_두드린다(monkeypatch):
    calls: list = []
    _stub(monkeypatch, {"binance"}, calls)

    await pmg.get_global_snapshot("BTC/USDT", "spot")
    calls.clear()
    await pmg.get_global_snapshot("ETH/USDT", "spot")

    assert ("ticker", "binance") not in calls, "막힌 거래소를 매 요청마다 다시 두드린다"


@pytest.mark.parametrize("market", ["spot", "futures"])
async def test_종목목록도_대체_거래소에서_받고_거래대금_순이다(monkeypatch, market):
    """목록이 비면 고객은 글로벌 자산군에서 **고를 종목이 하나도 없다.**

    거래대금을 안 주는 거래소(실측: OKX swap)에서도 체결수량 × 현재가로
    환산해 유동성 순서를 지킨다 — 안 그러면 종목명 역순이 된다.
    """
    calls: list = []
    _stub(monkeypatch, {"binance"}, calls)

    rows = await pmg.list_global_markets(market, limit=10)

    assert rows, "대체 거래소가 살아 있는데 종목 목록이 비었다"
    assert rows[0]["code"].startswith("BTC/"), [r["code"] for r in rows]
