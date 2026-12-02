"""시세 읽기가 전역 한도를 갉아먹지 않는다 (2026-11-14 모의투자 차트·호가·시세 HTTP 429).

매매 화면 한 장이 호가 4초·시세 5초·목록시세 5초·차트를 동시에 폴링해 전역 IP 한도
(분당 60)를 혼자 다 쓰고, 모의투자 계좌·성과·체결까지 같이 429 로 끊겼다.
"""
import asyncio

import app.middleware.security as sec


def test_market_data_paths_cover_coin_quote_routes():
    for path in (
        "/api/crypto/ticker/KRW-BTC",
        "/api/crypto/tickers",
        "/api/crypto/orderbook/BTC",
        "/api/crypto/candles/KRW-BTC",
    ):
        assert any(path.startswith(p) for p in sec.MARKET_DATA_PATH_PREFIXES), path


def test_market_data_does_not_cover_authenticated_routes():
    for path in ("/api/crypto/exchange-key", "/api/paper-trading/portfolio", "/api/order"):
        assert not any(path.startswith(p) for p in sec.MARKET_DATA_PATH_PREFIXES), path


def test_quote_polling_leaves_global_bucket_untouched():
    """시세 폴링 200회 뒤에도 전역 버킷은 비어 있어야 한다."""
    from starlette.applications import Starlette
    from starlette.responses import JSONResponse
    from starlette.routing import Route
    from starlette.testclient import TestClient

    async def ok(_req):
        return JSONResponse({"ok": True})

    app = Starlette(routes=[
        Route("/api/crypto/orderbook/{s}", ok),
        Route("/api/paper-trading/portfolio", ok),
    ])
    app.add_middleware(sec.SecurityMiddleware)
    client = TestClient(app)

    for _ in range(200):
        assert client.get("/api/crypto/orderbook/BTC").status_code == 200
    assert sum(len(q) for q in sec._global_bucket._calls.values()) == 0
    assert client.get("/api/paper-trading/portfolio").status_code == 200


def test_loopback_proxy_trusted_by_default():
    """같은 서버의 nginx(127.0.0.1) 뒤에서 고객마다 다른 버킷을 받는다."""
    assert {"127.0.0.1", "::1"} <= sec._parse_trusted_proxies()


def test_market_bucket_still_caps_abuse():
    async def run():
        b = sec._TokenBucket(3, 60)
        return [await b.is_allowed("x") for _ in range(4)]
    assert asyncio.run(run())[-1] is False
