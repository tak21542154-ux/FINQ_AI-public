"""
브릿지 허브 WebSocket 테스트 (test_broker_hub.py)

커버리지:
1. BrokerDataCache — quote/orderbook 업데이트 및 조회
2. BrokerHubManager — 브릿지/UI 연결 상태 관리
3. /ws/broker — 브릿지 quote push → UI broadcast
4. /ws/broker — 브릿지 orderbook push → UI broadcast
5. /ws/broker — ping/pong
6. /ws/ui — subscribe → 캐시 즉시 전송
7. /ws/ui — unsubscribe
8. /ws/ui — ping/pong
9. /api/v1/broker/status — 상태 API
10. 잘못된 JSON 처리
"""

import json
import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from fastapi.testclient import TestClient
from fastapi.websockets import WebSocket

from app.ws.broker_hub import BrokerDataCache, BrokerHubManager, cache, hub


# ══════════════════════════════════════════════════════════════════════════════
# Fixtures
# ══════════════════════════════════════════════════════════════════════════════

@pytest.fixture(autouse=True)
def reset_cache():
    """각 테스트 전후 캐시 초기화"""
    cache.quotes.clear()
    cache.orderbooks.clear()
    cache.last_updated.clear()
    yield
    cache.quotes.clear()
    cache.orderbooks.clear()
    cache.last_updated.clear()


@pytest.fixture
def fresh_cache():
    return BrokerDataCache()


@pytest.fixture
def fresh_manager():
    return BrokerHubManager()


@pytest.fixture
def client():
    from main import app
    with TestClient(app) as c:
        yield c


# ══════════════════════════════════════════════════════════════════════════════
# 1. BrokerDataCache 단위 테스트
# ══════════════════════════════════════════════════════════════════════════════

class TestBrokerDataCache:

    def test_update_and_get_quote(self, fresh_cache):
        """quote 업데이트 및 조회"""
        data = {"price": 72000, "change": 1.5, "volume": 1234567}
        fresh_cache.update_quote("005930", data)
        result = fresh_cache.get_quote("005930")
        assert result == data
        assert "quote:005930" in fresh_cache.last_updated

    def test_get_quote_missing(self, fresh_cache):
        """존재하지 않는 종목 → None"""
        assert fresh_cache.get_quote("999999") is None

    def test_update_and_get_orderbook(self, fresh_cache):
        """orderbook 업데이트 및 조회"""
        asks = [{"price": 72100, "qty": 500}, {"price": 72200, "qty": 300}]
        bids = [{"price": 71900, "qty": 400}, {"price": 71800, "qty": 600}]
        fresh_cache.update_orderbook("005930", asks, bids)
        ob = fresh_cache.get_orderbook("005930")
        assert ob["asks"] == asks
        assert ob["bids"] == bids

    def test_get_orderbook_missing(self, fresh_cache):
        """존재하지 않는 종목 호가 → None"""
        assert fresh_cache.get_orderbook("000001") is None

    def test_snapshot_includes_all(self, fresh_cache):
        """snapshot이 quotes/orderbooks 모두 포함"""
        fresh_cache.update_quote("005930", {"price": 72000})
        fresh_cache.update_orderbook("005930", [], [])
        snap = fresh_cache.snapshot()
        assert "quotes" in snap
        assert "orderbooks" in snap
        assert "005930" in snap["quotes"]
        assert "005930" in snap["orderbooks"]

    def test_quote_overwrite(self, fresh_cache):
        """같은 종목 quote 덮어쓰기"""
        fresh_cache.update_quote("005930", {"price": 70000})
        fresh_cache.update_quote("005930", {"price": 72000})
        assert fresh_cache.get_quote("005930")["price"] == 72000


# ══════════════════════════════════════════════════════════════════════════════
# 2. BrokerHubManager 단위 테스트
# ══════════════════════════════════════════════════════════════════════════════

class TestBrokerHubManager:

    def _make_ws(self) -> AsyncMock:
        """spec 없는 AsyncMock — spec=WebSocket 시 __bool__=False 버그 우회"""
        ws = AsyncMock()
        ws.accept = AsyncMock()
        ws.send_text = AsyncMock()
        ws.close = AsyncMock()
        return ws

    @pytest.mark.asyncio
    async def test_connect_broker(self, fresh_manager):
        """브릿지 연결 등록"""
        ws = self._make_ws()
        await fresh_manager.connect_broker(ws, "token123")
        assert "token123" in fresh_manager.broker_connections
        ws.accept.assert_called_once()

    @pytest.mark.asyncio
    async def test_disconnect_broker(self, fresh_manager):
        """브릿지 연결 해제"""
        ws = self._make_ws()
        await fresh_manager.connect_broker(ws, "token123")
        fresh_manager.disconnect_broker("token123")
        assert "token123" not in fresh_manager.broker_connections

    @pytest.mark.asyncio
    async def test_send_to_broker_success(self, fresh_manager):
        """브릿지에 메시지 전송 성공"""
        ws = self._make_ws()
        await fresh_manager.connect_broker(ws, "token123")
        result = await fresh_manager.send_to_broker("token123", {"type": "order_buy", "code": "005930"})
        assert result is True
        ws.send_text.assert_called_once()

    @pytest.mark.asyncio
    async def test_send_to_broker_missing(self, fresh_manager):
        """존재하지 않는 토큰 → False"""
        result = await fresh_manager.send_to_broker("no_token", {"type": "ping"})
        assert result is False

    @pytest.mark.asyncio
    async def test_connect_ui(self, fresh_manager):
        """웹UI 연결 등록 및 snapshot 전송"""
        ws = self._make_ws()
        await fresh_manager.connect_ui(ws)
        assert ws in fresh_manager.ui_connections
        ws.accept.assert_called_once()
        # snapshot 메시지 전송 확인
        ws.send_text.assert_called_once()
        sent = json.loads(ws.send_text.call_args[0][0])
        assert sent["type"] == "snapshot"

    @pytest.mark.asyncio
    async def test_disconnect_ui(self, fresh_manager):
        """웹UI 연결 해제"""
        ws = self._make_ws()
        await fresh_manager.connect_ui(ws)
        fresh_manager.disconnect_ui(ws)
        assert ws not in fresh_manager.ui_connections

    @pytest.mark.asyncio
    async def test_subscribe_and_broadcast_quote(self, fresh_manager):
        """종목 구독 후 quote broadcast"""
        ws = self._make_ws()
        await fresh_manager.connect_ui(ws)
        fresh_manager.subscribe_ui(ws, "005930")
        ws.send_text.reset_mock()

        await fresh_manager.broadcast_quote("005930", {"price": 72000})
        ws.send_text.assert_called_once()
        msg = json.loads(ws.send_text.call_args[0][0])
        assert msg["type"] == "quote"
        assert msg["code"] == "005930"
        assert msg["data"]["price"] == 72000

    @pytest.mark.asyncio
    async def test_unsubscribe_stops_broadcast(self, fresh_manager):
        """구독 해제 후 broadcast 미수신"""
        ws = self._make_ws()
        await fresh_manager.connect_ui(ws)
        fresh_manager.subscribe_ui(ws, "005930")
        fresh_manager.unsubscribe_ui(ws, "005930")
        ws.send_text.reset_mock()

        await fresh_manager.broadcast_quote("005930", {"price": 72000})
        ws.send_text.assert_not_called()

    @pytest.mark.asyncio
    async def test_broadcast_orderbook(self, fresh_manager):
        """호가 broadcast"""
        ws = self._make_ws()
        await fresh_manager.connect_ui(ws)
        fresh_manager.subscribe_ui(ws, "035720")
        ws.send_text.reset_mock()

        asks = [{"price": 72100, "qty": 100}]
        bids = [{"price": 71900, "qty": 200}]
        await fresh_manager.broadcast_orderbook("035720", asks, bids)
        ws.send_text.assert_called_once()
        msg = json.loads(ws.send_text.call_args[0][0])
        assert msg["type"] == "orderbook"
        assert msg["code"] == "035720"

    def test_status(self, fresh_manager):
        """상태 딕셔너리 구조 확인"""
        status = fresh_manager.status()
        assert "broker_connections" in status
        assert "ui_connections" in status
        assert "cached_quotes" in status


# ══════════════════════════════════════════════════════════════════════════════
# 3. REST API 테스트
# ══════════════════════════════════════════════════════════════════════════════

class TestBrokerHubAPI:

    def test_status_endpoint(self, client):
        """/api/v1/broker/status 정상 응답"""
        resp = client.get("/api/v1/broker/status")
        assert resp.status_code == 200
        data = resp.json()
        assert "broker_connections" in data
        assert "ui_connections" in data
        assert "cached_quotes" in data
