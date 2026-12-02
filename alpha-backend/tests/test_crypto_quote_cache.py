"""코인 시세/호가 TTL 캐시 + 동시요청 합치기(coalescing) — HTTP 429 예방(2026-11-02).

배경(실측): `/api/crypto/orderbook`·`/ticker`·`/tickers` 는 캐싱 없이 요청마다
그대로 거래소(coinone/upbit/bithumb)를 두드렸다. 프론트 여러 컴포넌트(메인
호가창·멀티호가·모의투자 패널·코인 차트)가 같은 심볼을 각자 4~5초 간격으로
폴링하면서 같은 (거래소, 심볼) 조합에 중복 호출이 쌓였고, 코인원이 HTTP 429
로 끊었다. `app/services/quote_cache.py` 가 짧은 TTL 재사용 + 캐시미스 동시
요청 합치기(coalescing)를 더한다.

이 파일이 못박는 것:
  1) 같은 키로 TTL 안에 연속 호출하면 업스트림은 **한 번만** 불린다.
  2) TTL 이 지나면 **다시** 불린다.
  3) 다른 심볼·다른 거래소는 캐시가 **섞이지 않는다**.
  4) 캐시가 비어 있을 때 같은 키로 **동시에** 들어온 요청은 하나로 합쳐진다.
  5) `fetch()` 가 예외를 내면 캐시하지 않는다(§178 — 실패를 성공처럼 재생하지 않는다).
  6~) 위 성질이 실제 라우트(ticker/tickers/orderbook) 배선에도 그대로 선다.
"""
import asyncio

import pytest
from unittest.mock import AsyncMock, MagicMock
from fastapi.testclient import TestClient

from app.services import quote_cache


@pytest.fixture
def client():
    from main import app
    return TestClient(app)


# ══════════════════════════════════════════════════════════════════════════════
# 1. quote_cache.get_or_fetch — 단위 테스트
# ══════════════════════════════════════════════════════════════════════════════

class TestGetOrFetch:

    async def test_ttl_안에서는_한_번만_부른다(self):
        fetch = AsyncMock(return_value="A")
        r1 = await quote_cache.get_or_fetch(("k1",), 5.0, fetch)
        r2 = await quote_cache.get_or_fetch(("k1",), 5.0, fetch)
        assert r1 == "A"
        assert r2 == "A"
        assert fetch.await_count == 1

    async def test_ttl_만료_후에는_다시_부른다(self):
        fetch = AsyncMock(side_effect=["A", "B"])
        r1 = await quote_cache.get_or_fetch(("k2",), 0.05, fetch)
        await asyncio.sleep(0.08)  # TTL(0.05초)을 실제로 넘긴다
        r2 = await quote_cache.get_or_fetch(("k2",), 0.05, fetch)
        assert (r1, r2) == ("A", "B")
        assert fetch.await_count == 2

    async def test_다른_키는_서로_안_섞인다(self):
        """★심볼이 다르면 캐시가 섞이면 안 된다★"""
        fetch_btc = AsyncMock(return_value="BTC가격")
        fetch_eth = AsyncMock(return_value="ETH가격")
        r_btc = await quote_cache.get_or_fetch(("upbit", "BTC"), 5.0, fetch_btc)
        r_eth = await quote_cache.get_or_fetch(("upbit", "ETH"), 5.0, fetch_eth)
        assert r_btc == "BTC가격"
        assert r_eth == "ETH가격"
        assert fetch_btc.await_count == 1
        assert fetch_eth.await_count == 1
        # 같은 심볼을 다시 불러도 각자의 캐시만 맞는다 — 섞이지 않았다.
        assert await quote_cache.get_or_fetch(("upbit", "BTC"), 5.0, fetch_btc) == "BTC가격"
        assert fetch_btc.await_count == 1

    async def test_같은_심볼이라도_거래소가_다르면_안_섞인다(self):
        """★거래소가 다르면 캐시가 섞이면 안 된다★ (키는 (exchange, symbol))"""
        fetch_upbit = AsyncMock(return_value="업비트값")
        fetch_coinone = AsyncMock(return_value="코인원값")
        r_upbit = await quote_cache.get_or_fetch(("upbit", "BTC"), 5.0, fetch_upbit)
        r_coinone = await quote_cache.get_or_fetch(("coinone", "BTC"), 5.0, fetch_coinone)
        assert r_upbit == "업비트값"
        assert r_coinone == "코인원값"
        assert fetch_upbit.await_count == 1
        assert fetch_coinone.await_count == 1

    async def test_동시_요청은_하나로_합쳐진다(self):
        """★429 방지 핵심★ 캐시가 비어 있을 때 같은 키로 동시에 들어온 요청은
        하나만 실제로 거래소를 두드리고(coalescing) 나머지는 그 결과를 기다린다."""
        calls = []

        async def _fetch():
            calls.append(1)
            await asyncio.sleep(0.05)  # 네트워크 왕복을 모사 — 그 사이 다른 요청들이 몰린다
            return "A"

        results = await asyncio.gather(
            *[quote_cache.get_or_fetch(("k3",), 5.0, _fetch) for _ in range(10)]
        )
        assert results == ["A"] * 10
        assert len(calls) == 1          # 거래소에는 한 번만 나갔다

    async def test_fetch가_예외를_내면_캐시하지_않는다(self):
        """§178 — 실패를 성공으로 포장해 재생하지 않는다. 다음 호출은 다시 시도한다."""
        fetch = AsyncMock(side_effect=[RuntimeError("boom"), "복구됨"])
        with pytest.raises(RuntimeError):
            await quote_cache.get_or_fetch(("k4",), 5.0, fetch)
        r = await quote_cache.get_or_fetch(("k4",), 5.0, fetch)
        assert r == "복구됨"
        assert fetch.await_count == 2   # 실패는 캐시에 안 남아 다시 불렸다


# ══════════════════════════════════════════════════════════════════════════════
# 2. /api/crypto/orderbook/{symbol} — 라우트 배선에도 캐시가 선다
# ══════════════════════════════════════════════════════════════════════════════

class _CountingOrderbookAdapter:
    """빗썸/코인원 갈래가 쓰는 어댑터를 가짜로 — 호출 횟수를 센다."""

    def __init__(self, calls):
        self._calls = calls

    async def get_orderbook(self, market):
        self._calls.append(market)
        unit = MagicMock(ask_price=110_100_000, ask_size=0.2, bid_price=110_000_000, bid_size=0.1)
        return MagicMock(orderbook_units=[unit], timestamp=1234)

    async def disconnect(self):
        return None


class TestOrderbookRouteCaching:

    @staticmethod
    def _patch_factory(monkeypatch, calls):
        import app.adapters.crypto_factory as factory
        monkeypatch.setattr(
            factory, "get_crypto_exchange", lambda *a, **kw: _CountingOrderbookAdapter(calls)
        )

    def test_ttl_안_연속_호출은_거래소를_한_번만_두드린다(self, client, monkeypatch):
        calls = []
        self._patch_factory(monkeypatch, calls)
        r1 = client.get("/api/crypto/orderbook/BTC?exchange=bithumb")
        r2 = client.get("/api/crypto/orderbook/BTC?exchange=bithumb")
        assert r1.status_code == 200 and r2.status_code == 200
        assert calls == ["KRW-BTC"]          # 두 번 요청했지만 거래소는 한 번만 받았다

    def test_다른_심볼은_따로_두드린다(self, client, monkeypatch):
        calls = []
        self._patch_factory(monkeypatch, calls)
        client.get("/api/crypto/orderbook/BTC?exchange=bithumb")
        client.get("/api/crypto/orderbook/ETH?exchange=bithumb")
        assert calls == ["KRW-BTC", "KRW-ETH"]

    def test_다른_거래소는_따로_두드린다(self, client, monkeypatch):
        calls = []
        self._patch_factory(monkeypatch, calls)
        client.get("/api/crypto/orderbook/BTC?exchange=bithumb")
        client.get("/api/crypto/orderbook/BTC?exchange=coinone")
        assert calls == ["KRW-BTC", "KRW-BTC"]   # 호출은 둘 — 거래소가 다르니 캐시가 안 섞였다

    async def test_ttl_만료_후에는_다시_두드린다(self, monkeypatch):
        """엔드포인트 함수를 직접 불러 TTL 을 짧게 좁힌 뒤 실제로 시간을 보낸다."""
        import app.api.routes.crypto as crypto_mod
        calls = []
        self._patch_factory(monkeypatch, calls)
        monkeypatch.setattr(crypto_mod, "ORDERBOOK_CACHE_TTL_SEC", 0.05)

        await crypto_mod.get_orderbook("BTC", exchange="bithumb")
        await asyncio.sleep(0.08)
        await crypto_mod.get_orderbook("BTC", exchange="bithumb")

        assert calls == ["KRW-BTC", "KRW-BTC"]

    async def test_동시_요청은_거래소에_한_번만_나간다(self, monkeypatch):
        """★coalescing★ 캐시가 비어 있을 때 같은 심볼로 동시에 5개 요청이 들어와도
        거래소 어댑터는 한 번만 불린다."""
        import app.api.routes.crypto as crypto_mod

        calls = []

        class _SlowAdapter:
            async def get_orderbook(self, market):
                calls.append(market)
                await asyncio.sleep(0.05)
                unit = MagicMock(ask_price=100, ask_size=1, bid_price=99, bid_size=1)
                return MagicMock(orderbook_units=[unit], timestamp=1)

            async def disconnect(self):
                return None

        import app.adapters.crypto_factory as factory
        monkeypatch.setattr(factory, "get_crypto_exchange", lambda *a, **kw: _SlowAdapter())

        results = await asyncio.gather(
            *[crypto_mod.get_orderbook("BTC", exchange="bithumb") for _ in range(5)]
        )
        assert len(calls) == 1
        for r in results:
            assert r.symbol == "BTC"


# ══════════════════════════════════════════════════════════════════════════════
# 3. /api/crypto/ticker/{market} — 단일 시세도 같은 배선
# ══════════════════════════════════════════════════════════════════════════════

class TestTickerRouteCaching:

    @staticmethod
    def _ticker(price=105_000_000.0):
        return MagicMock(trade_price=price, change_rate=0.01, acc_trade_price_24h=1234.0)

    @staticmethod
    def _patch_factory(monkeypatch, calls, *, ticker=None):
        import app.adapters.crypto_factory as factory

        class _FakeAdapter:
            async def get_ticker(self, market):
                calls.append(market)
                return ticker

            async def disconnect(self):
                return None

        monkeypatch.setattr(factory, "get_crypto_exchange", lambda *a, **kw: _FakeAdapter())

    def test_ttl_안_연속_호출은_거래소를_한_번만_두드린다(self, client, monkeypatch):
        calls = []
        self._patch_factory(monkeypatch, calls, ticker=self._ticker())
        client.get("/api/crypto/ticker/KRW-BTC?exchange=bithumb")
        client.get("/api/crypto/ticker/KRW-BTC?exchange=bithumb")
        assert calls == ["KRW-BTC"]

    def test_다른_심볼_다른_거래소는_안_섞인다(self, client, monkeypatch):
        calls = []
        self._patch_factory(monkeypatch, calls, ticker=self._ticker())
        client.get("/api/crypto/ticker/KRW-BTC?exchange=bithumb")
        client.get("/api/crypto/ticker/KRW-ETH?exchange=bithumb")
        client.get("/api/crypto/ticker/KRW-BTC?exchange=coinone")
        assert calls == ["KRW-BTC", "KRW-ETH", "KRW-BTC"]

    async def test_업비트_갈래도_ttl_안에서는_한_번만_부른다(self, monkeypatch):
        import app.api.routes.crypto as crypto_mod
        mock_fetch = AsyncMock(return_value=[{
            "market": "KRW-BTC", "trade_price": 85_000_000,
            "signed_change_rate": 0.0, "acc_trade_price_24h": 1000,
        }])
        monkeypatch.setattr(crypto_mod, "_fetch_upbit_tickers", mock_fetch)

        await crypto_mod.get_ticker("BTC")
        await crypto_mod.get_ticker("BTC")

        assert mock_fetch.await_count == 1

    async def test_동시_요청은_거래소에_한_번만_나간다(self, monkeypatch):
        import app.api.routes.crypto as crypto_mod

        calls = []

        class _SlowAdapter:
            async def get_ticker(self, market):
                calls.append(market)
                await asyncio.sleep(0.05)
                return self.__class__.result

            async def disconnect(self):
                return None

        _SlowAdapter.result = self._ticker()

        import app.adapters.crypto_factory as factory
        monkeypatch.setattr(factory, "get_crypto_exchange", lambda *a, **kw: _SlowAdapter())

        results = await asyncio.gather(
            *[crypto_mod.get_ticker("BTC", exchange="bithumb") for _ in range(5)]
        )
        assert len(calls) == 1
        for r in results:
            assert r.symbol == "BTC"
            assert r.price == 105_000_000.0


# ══════════════════════════════════════════════════════════════════════════════
# 4. /api/crypto/tickers — 목록 시세도 같은 배선
# ══════════════════════════════════════════════════════════════════════════════

class TestTickersRouteCaching:

    def test_ttl_안_연속_호출은_거래소를_한_번만_두드린다(self, client, monkeypatch):
        import app.adapters.crypto_factory as factory
        calls = []

        class _BulkAdapter:
            async def get_tickers(self, markets):
                calls.append(list(markets))
                return {m: MagicMock(trade_price=100.0, change_rate=0.0,
                                      acc_trade_price_24h=1.0) for m in markets}

            async def disconnect(self):
                return None

        monkeypatch.setattr(factory, "get_crypto_exchange", lambda *a, **kw: _BulkAdapter())

        client.get("/api/crypto/tickers?exchange=bithumb")
        client.get("/api/crypto/tickers?exchange=bithumb")

        assert len(calls) == 1    # 두 번 요청했지만 거래소는 한 번만 받았다

    def test_다른_거래소는_따로_두드린다(self, client, monkeypatch):
        import app.adapters.crypto_factory as factory
        calls = []

        class _BulkAdapter:
            async def get_tickers(self, markets):
                calls.append(list(markets))
                return {m: MagicMock(trade_price=100.0, change_rate=0.0,
                                      acc_trade_price_24h=1.0) for m in markets}

            async def disconnect(self):
                return None

        monkeypatch.setattr(factory, "get_crypto_exchange", lambda *a, **kw: _BulkAdapter())

        client.get("/api/crypto/tickers?exchange=bithumb")
        client.get("/api/crypto/tickers?exchange=coinone")

        assert len(calls) == 2

    def test_업비트_갈래도_ttl_안에서는_한_번만_부른다(self, client, monkeypatch):
        import app.api.routes.crypto as crypto_mod
        mock_fetch = AsyncMock(return_value=[])
        monkeypatch.setattr(crypto_mod, "_fetch_upbit_tickers", mock_fetch)

        client.get("/api/crypto/tickers")
        client.get("/api/crypto/tickers")

        assert mock_fetch.await_count == 1
