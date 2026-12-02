"""`/ws/broker` 의 `execution`·`order_result` 는 **주인에게만** 간다 (2026-09-30).

★무엇을 못 박는가★ `app/ws/broker_hub.py` 머리에 적은 결함이다 ::
  · 종전에는 `broadcast_execution`·`broadcast_order_result` 가 그 값을 `/ws/ui`
    **연결 전원**에게 뿌렸다. 그 엔드포인트는 `connect_ui(ws)` — ★토큰 인자가 아예
    없다★ — 이므로 그 전원에 **로그인하지 않은 브라우저**가 들어 있었다.
  · 실린 값은 주문번호·종목·매수/매도·주문수량·주문단가·체결수량·미체결잔량이다
    (`ws/realtime.py:105` 가 같은 값에 대해 이미 「전체 방송 금지」를 적어 두었다).

★유입 잠금(`ᵈʳᵛ-ᵘⁱⁱⁿᵍᵉˢᵗ`)으로 이것이 고쳐지지 않았다★ 그 조각은 **들어오는 쪽**만
잠갔다. `BRIDGE_INTERNAL_TOKEN` 을 쥔 브리지가 이 길로 붙으면 **그 사람의 체결이
인증 없는 전원에게** 갔다. 이 시험이 그 경로를 막았음을 못 박는다.

★DB 를 쓰지 않는다★ 주인 찾기는 `resolve_bridge_owner` 한 벌이고 그것은 이미
`test_bridge_push_owner*` 가 본다. 여기서는 그 함수를 **어떻게 쓰는가**(연결마다
한 번인가 · 못 찾으면 안 보내는가 · 어느 채널로 보내는가)만 본다.
"""

import json
import os
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

from app.ws.bridge_push_owner import (
    RESOLVE_LOOKUP_FAILED,
    RESOLVE_NO_ACCOUNT,
    RESOLVE_OK,
)
from app.ws.bridge_push_scope import (
    OWNER_BRIDGE_TYPES,
    SCOPE_OWNER,
    bridge_push_scope,
)
from app.ws.broker_hub import cache, hub, parse_accounts_param

TOKEN = "test-bridge-owner-scope-token"
ACCOUNT = "8012345678"


@pytest.fixture(autouse=True)
def clean_hub():
    for reset in (
        cache.quotes, cache.orderbooks, cache.last_updated,
        hub.broker_connections, hub.ui_subscriptions,
        hub.broker_owners, hub.broker_owner_reasons,
    ):
        reset.clear()
    hub.ui_connections.clear()
    yield
    for reset in (
        cache.quotes, cache.orderbooks, cache.last_updated,
        hub.broker_connections, hub.ui_subscriptions,
        hub.broker_owners, hub.broker_owner_reasons,
    ):
        reset.clear()
    hub.ui_connections.clear()


def _client():
    from main import app
    return TestClient(app)


# ══════════════════════════════════════════════════════════════════════════
# 1. 순수 함수 — 소켓·DB 없이
# ══════════════════════════════════════════════════════════════════════════

class TestScopeTableIsOne:
    """표를 **두 벌**로 두지 않았다 — 한쪽만 좁혀지는 것이 그 결함이다."""

    def test_execution_is_owner_scoped(self):
        assert bridge_push_scope("execution") == SCOPE_OWNER

    def test_order_result_is_owner_scoped(self):
        assert bridge_push_scope("order_result") == SCOPE_OWNER

    def test_chejan_balance_still_owner_scoped(self):
        """앞 조각이 세운 둘이 그대로다 — 넓히지도 좁히지도 않았다."""
        assert {"chejan", "balance"} <= OWNER_BRIDGE_TYPES

    def test_quote_is_still_public(self):
        """★시세는 종전대로 전원에게 간다★ 여기까지 끊으면 고객이 볼 것을 잃는다."""
        assert bridge_push_scope("quote") != SCOPE_OWNER
        assert bridge_push_scope("orderbook") != SCOPE_OWNER


class TestAccountsParam:
    """`?accounts=` 파싱 — 순수 함수다."""

    def test_comma_separated(self):
        assert parse_accounts_param("8012345678,8087654321") == [
            "8012345678", "8087654321"]

    def test_blank_is_empty(self):
        assert parse_accounts_param("") == []
        assert parse_accounts_param(None) == []

    def test_strips_and_drops_empty(self):
        assert parse_accounts_param(" 8012345678 , ,8087654321") == [
            "8012345678", "8087654321"]

    def test_does_not_normalize(self):
        """표기 고치기는 `normalize_account_no` **한 벌**이 한다 — 여기서 안 한다."""
        assert parse_accounts_param("80-123-45678") == ["80-123-45678"]


# ══════════════════════════════════════════════════════════════════════════
# 2. 주인에게만 간다 (허브 메서드)
# ══════════════════════════════════════════════════════════════════════════

class TestSendToOwner:

    @pytest.mark.asyncio
    async def test_goes_to_owner_only(self):
        fake = AsyncMock()
        with patch("app.ws.realtime.manager", fake):
            outcome = await hub.send_to_owner(
                "execution", {"order_no": "0001", "code": "005930"}, 77)
        assert outcome == "owner"
        fake.send_to_user.assert_awaited_once()
        uid, payload = fake.send_to_user.await_args[0]
        assert uid == 77
        assert payload["type"] == "execution"
        assert payload["data"]["order_no"] == "0001"
        # ★전체 방송으로 되돌아가지 않았다★
        fake.broadcast_all.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_no_owner_means_nobody(self):
        """★모르면 «아무에게도» 안 보낸다★ 전체 방송이 바로 그 결함이다(§178)."""
        fake = AsyncMock()
        with patch("app.ws.realtime.manager", fake):
            outcome = await hub.send_to_owner(
                "execution", {"order_no": "0001"}, None)
        assert outcome == "dropped_no_owner"
        fake.send_to_user.assert_not_awaited()
        fake.broadcast_all.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_order_result_takes_the_same_path(self):
        fake = AsyncMock()
        with patch("app.ws.realtime.manager", fake):
            assert await hub.send_to_owner(
                "order_result", {"order_no": "0002"}, 88) == "owner"
        assert fake.send_to_user.await_args[0][0] == 88
        fake.broadcast_all.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_ui_connections_are_not_a_target(self):
        """`/ws/ui` 연결이 붙어 있어도 그 소켓으로는 한 글자도 안 간다."""
        ui = AsyncMock()
        hub.ui_connections.append(ui)
        fake = AsyncMock()
        with patch("app.ws.realtime.manager", fake):
            await hub.send_to_owner("execution", {"order_no": "0003"}, 99)
        ui.send_text.assert_not_awaited()

    def test_broadcast_methods_are_gone(self):
        """되돌리기 방지 — 전원에게 뿌리던 두 메서드가 남아 있지 않다."""
        assert not hasattr(hub, "broadcast_execution")
        assert not hasattr(hub, "broadcast_order_result")


# ══════════════════════════════════════════════════════════════════════════
# 3. 엔드포인트 — 연결마다 한 번 찾고, 못 찾으면 안 보낸다
# ══════════════════════════════════════════════════════════════════════════

class TestBrokerWsOwner:

    def test_no_account_resolves_to_no_owner(self):
        """계좌번호를 안 주면 주인이 없다 — 접속은 끊지 않는다(시세는 흘러야 한다)."""
        with patch.dict(os.environ, {"BRIDGE_INTERNAL_TOKEN": TOKEN}):
            client = _client()
            with client.websocket_connect(f"/ws/broker?token={TOKEN}") as ws:
                hello = json.loads(ws.receive_text())
        assert hello["type"] == "connected"
        assert hello["owner_resolved"] is False
        assert hello["owner_reason"] == RESOLVE_NO_ACCOUNT

    def test_owner_is_resolved_once_per_connection(self):
        """★메시지마다 DB 를 두드리지 않는다★ 체결은 초당 여러 건이다."""
        with patch.dict(os.environ, {"BRIDGE_INTERNAL_TOKEN": TOKEN}), \
             patch("app.ws.bridge_push_owner.resolve_bridge_owner",
                   return_value=(RESOLVE_OK, 42)) as resolver, \
             patch("app.ws.realtime.manager", AsyncMock()) as fake:
            client = _client()
            with client.websocket_connect(
                    f"/ws/broker?token={TOKEN}&account_no={ACCOUNT}") as ws:
                hello = json.loads(ws.receive_text())
                assert hello["owner_resolved"] is True
                for i in range(3):
                    ws.send_text(json.dumps(
                        {"type": "execution", "data": {"order_no": f"000{i}"}}))
                ws.send_text(json.dumps({"type": "ping"}))
                assert json.loads(ws.receive_text())["type"] == "pong"
        assert resolver.call_count == 1          # ← 체결 3건에도 조회는 한 번
        assert fake.send_to_user.await_count == 3

    def test_handshake_carries_no_credential(self):
        """계좌번호·회원번호를 되돌려 싣지 않는다(시크릿·PII 출력 금지)."""
        with patch.dict(os.environ, {"BRIDGE_INTERNAL_TOKEN": TOKEN}), \
             patch("app.ws.bridge_push_owner.resolve_bridge_owner",
                   return_value=(RESOLVE_OK, 42)):
            client = _client()
            with client.websocket_connect(
                    f"/ws/broker?token={TOKEN}&account_no={ACCOUNT}") as ws:
                raw = ws.receive_text()
        assert ACCOUNT not in raw
        assert "42" not in raw
        assert TOKEN not in raw

    def test_execution_never_reaches_unauthenticated_ui(self):
        """★이 조각이 없앤 그 일★ — 로그인 안 한 `/ws/ui` 가 남의 체결을 받던 것."""
        with patch.dict(os.environ, {"BRIDGE_INTERNAL_TOKEN": TOKEN}), \
             patch("app.ws.bridge_push_owner.resolve_bridge_owner",
                   return_value=(RESOLVE_OK, 42)), \
             patch("app.ws.realtime.manager", AsyncMock()):
            client = _client()
            with client.websocket_connect("/ws/ui") as ui:
                assert json.loads(ui.receive_text())["type"] == "snapshot"
                with client.websocket_connect(
                        f"/ws/broker?token={TOKEN}&account_no={ACCOUNT}") as ws:
                    ws.receive_text()
                    ws.send_text(json.dumps(
                        {"type": "execution",
                         "data": {"order_no": "0001", "code": "005930",
                                  "order_qty": 10, "order_price": 72000}}))
                    ws.send_text(json.dumps({"type": "order_result",
                                             "data": {"order_no": "0001"}}))
                    ws.send_text(json.dumps({"type": "ping"}))
                    assert json.loads(ws.receive_text())["type"] == "pong"
                # UI 는 snapshot 뒤로 체결을 **한 건도** 받지 않았다
                ui.send_text(json.dumps({"action": "ping"}))
                assert json.loads(ui.receive_text())["type"] == "pong"

    def test_quote_still_reaches_subscribed_ui(self):
        """★좁힌 것은 사유(私有) 둘뿐이다★ 공개 시세는 종전대로 구독자에게 간다."""
        with patch.dict(os.environ, {"BRIDGE_INTERNAL_TOKEN": TOKEN}):
            client = _client()
            with client.websocket_connect("/ws/ui") as ui:
                ui.receive_text()                       # snapshot
                ui.send_text(json.dumps({"action": "subscribe", "code": "005930"}))
                assert json.loads(ui.receive_text())["type"] == "subscribed"
                with client.websocket_connect(f"/ws/broker?token={TOKEN}") as ws:
                    ws.receive_text()
                    ws.send_text(json.dumps(
                        {"type": "quote", "code": "005930",
                         "data": {"price": 72000}}))
                    ws.send_text(json.dumps({"type": "ping"}))
                    assert json.loads(ws.receive_text())["type"] == "pong"
                got = json.loads(ui.receive_text())
        assert got["type"] == "quote"
        assert got["data"]["price"] == 72000

    def test_db_down_does_not_drop_the_bridge(self):
        """★운영 DB 가 죽어 있어도 접속을 끊지 않는다★ (Neon 쿼터 초과가 실제로 있었다)."""
        with patch.dict(os.environ, {"BRIDGE_INTERNAL_TOKEN": TOKEN}), \
             patch("app.ws.bridge_push_owner._query_rows",
                   side_effect=RuntimeError("quota exceeded")):
            client = _client()
            with client.websocket_connect(
                    f"/ws/broker?token={TOKEN}&account_no={ACCOUNT}") as ws:
                hello = json.loads(ws.receive_text())
                ws.send_text(json.dumps({"type": "ping"}))
                assert json.loads(ws.receive_text())["type"] == "pong"
        assert hello["owner_resolved"] is False
        assert hello["owner_reason"] == RESOLVE_LOOKUP_FAILED


# ══════════════════════════════════════════════════════════════════════════
# 4. 운영 실측용 상태 — 회원번호·계좌번호를 싣지 않는다
# ══════════════════════════════════════════════════════════════════════════

class TestStatusExposesOwnerWithoutPii:

    def test_status_reports_owner_resolution(self):
        with patch.dict(os.environ, {"BRIDGE_INTERNAL_TOKEN": TOKEN}), \
             patch("app.ws.bridge_push_owner.resolve_bridge_owner",
                   return_value=(RESOLVE_OK, 42)):
            client = _client()
            with client.websocket_connect(
                    f"/ws/broker?token={TOKEN}&bridge_id=b1"
                    f"&account_no={ACCOUNT}") as ws:
                ws.receive_text()
                body = client.get("/api/v1/broker/status").json()
        assert body["broker_owner_resolved"] == {"b1": True}
        assert body["broker_owner_reasons"] == {"b1": RESOLVE_OK}
        # ★공개 라우트다★ 회원번호·계좌번호는 한 글자도 없다.
        raw = json.dumps(body)
        assert "42" not in raw
        assert ACCOUNT not in raw

    def test_disconnect_clears_owner(self):
        """브리지가 떠나면 주인도 지운다 — 다음 붙는 브리지가 남의 주인을 물려받지 않는다."""
        with patch.dict(os.environ, {"BRIDGE_INTERNAL_TOKEN": TOKEN}), \
             patch("app.ws.bridge_push_owner.resolve_bridge_owner",
                   return_value=(RESOLVE_OK, 42)):
            client = _client()
            with client.websocket_connect(
                    f"/ws/broker?token={TOKEN}&bridge_id=b1"
                    f"&account_no={ACCOUNT}") as ws:
                ws.receive_text()
                assert hub.owner_of("b1") == 42
        assert hub.owner_of("b1") is None
        assert hub.broker_owners == {}
