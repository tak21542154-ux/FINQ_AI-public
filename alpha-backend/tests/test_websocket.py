"""
WebSocket 실시간 연결 테스트 (test_websocket.py)

- ConnectionManager 단위 테스트 (connect/disconnect/subscribe/broadcast)
- WebSocket 프로토콜 통합 테스트 (TestClient)
- 재연결 시뮬레이션
- 시세 구독/해제 메시지 흐름
"""
import asyncio
import json
import pytest
from unittest.mock import AsyncMock, MagicMock


# ── ConnectionManager 단위 테스트 ─────────────────────────────────────────────

class TestConnectionManager:
    """app.ws.realtime.ConnectionManager 단위 테스트"""

    @pytest.fixture
    def manager(self):
        from app.ws.realtime import ConnectionManager
        return ConnectionManager()

    @pytest.fixture
    def mock_ws(self):
        ws = AsyncMock()
        ws.accept = AsyncMock()
        ws.send_text = AsyncMock()
        return ws

    @pytest.mark.asyncio
    async def test_connect_adds_to_active(self, manager, mock_ws):
        await manager.connect(mock_ws)
        assert mock_ws in manager.active_connections
        mock_ws.accept.assert_called_once()

    @pytest.mark.asyncio
    async def test_disconnect_removes_from_active(self, manager, mock_ws):
        await manager.connect(mock_ws)
        manager.disconnect(mock_ws)
        assert mock_ws not in manager.active_connections

    def test_subscribe_quote_registers_ws(self, manager, mock_ws):
        manager.subscribe_quote(mock_ws, "005930")
        assert mock_ws in manager.quote_subscribers.get("005930", [])

    def test_subscribe_quote_no_duplicate(self, manager, mock_ws):
        manager.subscribe_quote(mock_ws, "005930")
        manager.subscribe_quote(mock_ws, "005930")
        assert manager.quote_subscribers["005930"].count(mock_ws) == 1

    def test_unsubscribe_quote_removes_ws(self, manager, mock_ws):
        manager.subscribe_quote(mock_ws, "005930")
        manager.unsubscribe_quote(mock_ws, "005930")
        assert mock_ws not in manager.quote_subscribers.get("005930", [])

    def test_disconnect_cleans_up_quote_subscribers(self, manager, mock_ws):
        asyncio.run(manager.connect(mock_ws))
        manager.subscribe_quote(mock_ws, "005930")
        manager.subscribe_quote(mock_ws, "000660")
        manager.disconnect(mock_ws)
        assert "005930" not in manager.quote_subscribers
        assert "000660" not in manager.quote_subscribers

    @pytest.mark.asyncio
    async def test_broadcast_all_sends_to_all(self, manager):
        ws1, ws2 = AsyncMock(), AsyncMock()
        await manager.connect(ws1)
        await manager.connect(ws2)
        await manager.broadcast_all({"type": "strategy", "data": {"signal": "BUY"}})
        ws1.send_text.assert_called_once()
        ws2.send_text.assert_called_once()

    @pytest.mark.asyncio
    async def test_broadcast_quote_only_sends_to_subscribers(self, manager):
        ws1, ws2 = AsyncMock(), AsyncMock()
        await manager.connect(ws1)
        await manager.connect(ws2)
        manager.subscribe_quote(ws1, "005930")
        # ws2는 구독 안 함
        await manager.broadcast_quote("005930", {"price": 85000, "volume": 1000})
        ws1.send_text.assert_called_once()
        ws2.send_text.assert_not_called()

    @pytest.mark.asyncio
    async def test_broadcast_removes_dead_connections(self, manager):
        ws = AsyncMock()
        ws.send_text = AsyncMock(side_effect=Exception("connection reset"))
        await manager.connect(ws)
        # 예외 발생해도 broadcast는 완료되고 dead connection 제거
        await manager.broadcast_all({"type": "ping"})
        assert ws not in manager.active_connections

    @pytest.mark.asyncio
    async def test_send_personal_delivers_message(self, manager, mock_ws):
        await manager.send_personal(mock_ws, {"type": "pong"})
        mock_ws.send_text.assert_called_once()
        sent = json.loads(mock_ws.send_text.call_args[0][0])
        assert sent["type"] == "pong"

    @pytest.mark.asyncio
    async def test_send_execution_to_owner_delivers(self, manager, mock_ws):
        await manager.connect(mock_ws, user_id=7)
        await manager.send_execution_to_owner(7, {"order_id": "OD-123", "status": "filled"})
        call_arg = json.loads(mock_ws.send_text.call_args[0][0])
        assert call_arg["type"] == "execution"
        assert call_arg["data"]["order_id"] == "OD-123"

    # ── 주문 이벤트는 «남» 에게 새지 않는다 ────────────────────────────────
    # `/ws/realtime` 은 토큰 없이도 붙는다(`_resolve_ws_user_id` 가 무효 토큰을
    # 익명으로 통과시킨다). 예전처럼 `broadcast_all` 로 보내면 한 사람의 주문번호·
    # 종목·수량·단가가 그때 붙어 있던 전원에게 나갔다. 아래 셋이 그것을 못 박는다.

    @pytest.mark.asyncio
    async def test_send_execution_to_owner_skips_anonymous(self, manager):
        anon = AsyncMock(); anon.accept = AsyncMock(); anon.send_text = AsyncMock()
        owner = AsyncMock(); owner.accept = AsyncMock(); owner.send_text = AsyncMock()
        await manager.connect(anon)                 # 토큰 없이 붙은 연결
        await manager.connect(owner, user_id=7)
        await manager.send_execution_to_owner(7, {"order_number": "ORD000000000001"})
        anon.send_text.assert_not_called()
        owner.send_text.assert_called_once()

    @pytest.mark.asyncio
    async def test_send_execution_to_owner_skips_other_user(self, manager):
        other = AsyncMock(); other.accept = AsyncMock(); other.send_text = AsyncMock()
        await manager.connect(other, user_id=8)
        await manager.send_execution_to_owner(7, {"order_number": "ORD000000000001"})
        other.send_text.assert_not_called()

    @pytest.mark.asyncio
    async def test_send_execution_without_owner_sends_to_nobody(self, manager, mock_ws):
        """주인을 모르면 «전원» 이 아니라 «아무에게도» 안 보낸다."""
        await manager.connect(mock_ws)
        await manager.send_execution_to_owner(None, {"event": "order_created"})
        mock_ws.send_text.assert_not_called()

    @pytest.mark.asyncio
    async def test_order_routes_do_not_put_user_id_on_the_wire(self):
        """주문 라우트가 실어 보내는 내용에 회원번호가 없다.

        `user_id` 는 **보내는 길**이지 내용이 아니다 — 받는 쪽은 이미 자기 자신이다.
        """
        import re
        from pathlib import Path
        src = Path(__file__).resolve().parents[1] / "app" / "api" / "routes" / "order.py"
        text = src.read_text(encoding="utf-8")
        # 주문 통지 블록 안에 "user_id" 를 싣는 줄이 없어야 한다
        for block in re.findall(r"send_execution_to_owner\([^)]*\{(.*?)\}\)", text, re.S):
            assert '"user_id"' not in block
        # 전체 브로드캐스트로 되돌아가지 않았는지도 본다
        assert "broadcast_execution" not in text

    @pytest.mark.asyncio
    async def test_broadcast_strategy(self, manager, mock_ws):
        await manager.connect(mock_ws)
        await manager.broadcast_strategy({"action": "BUY", "code": "005930", "qty": 10})
        call_arg = json.loads(mock_ws.send_text.call_args[0][0])
        assert call_arg["type"] == "strategy"


# ── WebSocket 엔드포인트 통합 테스트 ──────────────────────────────────────────

class TestWebSocketEndpoint:
    """FastAPI TestClient WebSocket 통합 테스트"""

    @pytest.fixture(autouse=True)
    def fresh_manager(self):
        """각 테스트마다 ConnectionManager 초기화"""
        from app.ws import realtime
        from app.ws.realtime import ConnectionManager
        original = realtime.manager
        realtime.manager = ConnectionManager()
        yield realtime.manager
        realtime.manager = original

    def test_websocket_connect_receives_welcome(self):
        from main import app
        from fastapi.testclient import TestClient
        client = TestClient(app)
        with client.websocket_connect("/ws/realtime") as ws:
            data = ws.receive_json()
            assert data["type"] == "connected"
            # ★글자를 여기 다시 적지 않는다(2026-09-17)★ 종전에는 「알파시스템」 을
            #   직접 적어 뒀는데, 제품 이름을 「핀큐AI」 로 옮긴 회차(`9557f8579`)가
            #   소스만 고치고 이 줄을 못 봐서 **브랜치가 빨간 채로 들어갔다**.
            #   이제 이름 한 벌(`grade_names.PRODUCT_NAME`)을 보고 맞춘다 — 다음에
            #   이름이 또 바뀌어도 여기를 따로 고칠 일이 없다.
            from app.services.grade_names import PRODUCT_NAME

            assert PRODUCT_NAME in data["message"], (
                f"환영 메시지가 제품 이름을 안 쓴다: {data['message']!r}"
            )

    def test_websocket_ping_returns_pong(self):
        from main import app
        from fastapi.testclient import TestClient
        client = TestClient(app)
        with client.websocket_connect("/ws/realtime") as ws:
            ws.receive_json()  # connected
            ws.send_json({"action": "ping"})
            data = ws.receive_json()
            assert data["type"] == "pong"

    def test_websocket_subscribe_quote(self):
        from main import app
        from fastapi.testclient import TestClient
        client = TestClient(app)
        with client.websocket_connect("/ws/realtime") as ws:
            ws.receive_json()  # connected
            ws.send_json({"action": "subscribe_quote", "code": "005930"})
            data = ws.receive_json()
            assert data["type"] == "subscribed"
            assert data["code"] == "005930"

    def test_websocket_unsubscribe_quote(self):
        from main import app
        from fastapi.testclient import TestClient
        client = TestClient(app)
        with client.websocket_connect("/ws/realtime") as ws:
            ws.receive_json()  # connected
            ws.send_json({"action": "subscribe_quote", "code": "005930"})
            ws.receive_json()  # subscribed
            ws.send_json({"action": "unsubscribe_quote", "code": "005930"})
            data = ws.receive_json()
            assert data["type"] == "unsubscribed"

    def test_websocket_invalid_json_returns_error(self):
        from main import app
        from fastapi.testclient import TestClient
        client = TestClient(app)
        with client.websocket_connect("/ws/realtime") as ws:
            ws.receive_json()  # connected
            ws.send_text("not-valid-json!!")
            data = ws.receive_json()
            assert data["type"] == "error"
            assert "JSON" in data["message"]

    def test_websocket_unknown_action_returns_error(self):
        from main import app
        from fastapi.testclient import TestClient
        client = TestClient(app)
        with client.websocket_connect("/ws/realtime") as ws:
            ws.receive_json()  # connected
            ws.send_json({"action": "unknown_action"})
            data = ws.receive_json()
            assert data["type"] == "error"
