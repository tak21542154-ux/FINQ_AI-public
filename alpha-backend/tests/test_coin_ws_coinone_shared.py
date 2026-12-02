"""코인원 공유 연결 — 한 연결에 여러 종목, 떠난 종목 UNSUBSCRIBE, 0종목이면 닫기.

코인원은 IP 당 연결 20개까지만 받는다(공식 문서 public-websocket-1). 예전 허브는
종목마다 연결을 열고 화면이 닫혀도 닫지 않았다(2026-11-14).
"""
import asyncio
import json
from unittest.mock import patch

import pytest

from app.ws.broker_hub import CoinRealtimeManager


class FakeUpstream:
    def __init__(self):
        self.sent = []
        self.inbox: asyncio.Queue = asyncio.Queue()
        self.closed = False

    async def send(self, m):
        self.sent.append(json.loads(m))

    async def close(self):
        self.closed = True
        await self.inbox.put(None)

    def __aiter__(self):
        return self

    async def __anext__(self):
        m = await self.inbox.get()
        if m is None:
            raise StopAsyncIteration
        return json.dumps(m)

    def requests(self, rtype):
        return sorted({(r["channel"], r["topic"]["target_currency"])
                       for r in self.sent if r.get("request_type") == rtype})


class FakeClient:
    def __init__(self):
        self.got = []

    async def send_text(self, t):
        self.got.append(json.loads(t))


def _ticker(target, last):
    return {"response_type": "DATA", "channel": "TICKER",
            "data": {"quote_currency": "KRW", "target_currency": target,
                     "last": str(last), "yesterday_last": str(last), "timestamp": 1}}


async def _settle():
    for _ in range(10):
        await asyncio.sleep(0)


@pytest.mark.asyncio
async def test_one_connection_many_markets_routes_and_unsubscribes():
    hub = CoinRealtimeManager()
    up = FakeUpstream()
    connects = []

    class _Ctx:
        async def __aenter__(self):
            connects.append(1)
            return up

        async def __aexit__(self, *a):
            return False

    btc, eth = FakeClient(), FakeClient()
    with patch("websockets.connect", side_effect=lambda *a, **k: _Ctx()), \
         patch("app.ws.broker_hub.coinone_keepalive") as ka:
        ka.return_value.__aenter__ = lambda *a: asyncio.sleep(0)
        ka.return_value.__aexit__ = lambda *a: asyncio.sleep(0, result=False)

        await hub.subscribe(btc, "KRW-BTC", "coinone")
        await hub.subscribe(eth, "KRW-ETH", "coinone")
        await _settle()

        assert len(connects) == 1
        assert list(hub._upstream_tasks) == ["coinone"]
        assert up.requests("SUBSCRIBE") == [
            ("ORDERBOOK", "BTC"), ("ORDERBOOK", "ETH"), ("TICKER", "BTC"), ("TICKER", "ETH")]

        # 메시지는 target_currency 로 종목을 가른다.
        await up.inbox.put(_ticker("BTC", 100))
        await up.inbox.put(_ticker("ETH", 5))
        await _settle()
        assert [m["price"] for m in btc.got] == [100.0]
        assert [m["price"] for m in eth.got] == [5.0]

        # ETH 화면이 떠나면 ETH 만 UNSUBSCRIBE, 연결은 그대로.
        hub.disconnect_ui(eth)
        await _settle()
        assert up.requests("UNSUBSCRIBE") == [("ORDERBOOK", "ETH"), ("TICKER", "ETH")]
        assert not up.closed
        await up.inbox.put(_ticker("ETH", 6))
        await _settle()
        assert len(eth.got) == 1

        # 마지막 화면이 떠나면 연결을 닫고 태스크가 끝난다(20칸을 잡고 있지 않는다).
        hub.unsubscribe(btc, "KRW-BTC")
        await _settle()
        assert up.closed
        await asyncio.wait_for(hub._upstream_tasks["coinone"], 1)
        assert hub._coinone_markets == set()
        assert len(connects) == 1


@pytest.mark.asyncio
async def test_new_subscribe_after_close_restarts_shared_loop():
    hub = CoinRealtimeManager()
    hub._upstream_tasks["coinone"] = asyncio.get_running_loop().create_future()
    hub._upstream_tasks["coinone"].set_result(None)  # 이전 공유 루프가 끝난 상태
    started = []

    async def fake_loop():
        started.append(1)

    with patch.object(hub, "_coinone_shared_loop", side_effect=fake_loop):
        await hub.subscribe(FakeClient(), "KRW-XRP", "coinone")
        await hub._upstream_tasks["coinone"]
    assert started == [1]
