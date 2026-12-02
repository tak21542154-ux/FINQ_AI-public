"""`/ws/broker` 유입 인증 — 아무나 가짜 시세·가짜 체결을 넣던 자리를 잠갔다 (2026-09-30).

★무엇을 못 박는가★ `app/ws/broker_hub.py` 머리에 적은 결함이다 ::
  · 종전에는 `token` 을 **검사하지 않고** 받아 dict 키로만 썼다. 그래서 누구든
    `?token=아무글자` 로 붙어 `quote`·`orderbook` 으로 **프로세스 전역 캐시**를 덮고,
    `execution`·`order_result` 를 `/ws/ui` **연결 전원**(토큰 인자가 아예 없는
    엔드포인트다)에게 뿌릴 수 있었다. 그 값을 읽는 화면이 실제로 있다
    (`alpha-web-trading/src/hooks/useLiveData.ts:152`·`:388`).
★판정을 순수 함수로 뗐다★ `broker_ingest_verdict` 는 소켓·env 를 모른다 —
  아래 첫 묶음이 그 함수만 본다.
★시세는 잠그는 쪽이 옳다★ 이 경로의 시세는 «공개 값»이 아니라 «유입»이다 —
  공개로 나가는 쪽(`/ws/ui` 구독)은 이 조각이 0줄 건드리지 않았다.
"""

import json
import os
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.ws.broker_hub import (
    CLOSE_DISABLED,
    CLOSE_INVALID,
    INGEST_DISABLED,
    INGEST_INVALID,
    INGEST_OK,
    broker_ingest_verdict,
    cache,
    hub,
)

TOKEN = "test-bridge-ingest-token"


@pytest.fixture(autouse=True)
def clean_hub():
    cache.quotes.clear()
    cache.orderbooks.clear()
    cache.last_updated.clear()
    hub.broker_connections.clear()
    hub.ui_connections.clear()
    hub.ui_subscriptions.clear()
    yield
    cache.quotes.clear()
    cache.orderbooks.clear()
    cache.last_updated.clear()
    hub.broker_connections.clear()
    hub.ui_connections.clear()
    hub.ui_subscriptions.clear()


# ══════════════════════════════════════════════════════════════════════════
# 1. 순수 판정 — 소켓·env 없이
# ══════════════════════════════════════════════════════════════════════════

class TestIngestVerdict:

    def test_ok_when_match(self):
        assert broker_ingest_verdict(TOKEN, TOKEN) == INGEST_OK

    def test_fail_closed_when_server_has_no_token(self):
        """★서버에 토큰이 없으면 «열어 두지 않는다»★ — 종전 동작이 바로 그 결함이다."""
        assert broker_ingest_verdict(TOKEN, "") == INGEST_DISABLED
        assert broker_ingest_verdict(TOKEN, None) == INGEST_DISABLED
        assert broker_ingest_verdict("", "") == INGEST_DISABLED
        assert broker_ingest_verdict("   ", "  ") == INGEST_DISABLED

    def test_mismatch_is_invalid(self):
        assert broker_ingest_verdict("other", TOKEN) == INGEST_INVALID
        assert broker_ingest_verdict("", TOKEN) == INGEST_INVALID
        assert broker_ingest_verdict(None, TOKEN) == INGEST_INVALID

    def test_whitespace_is_trimmed_not_ignored(self):
        assert broker_ingest_verdict(f"  {TOKEN}  ", TOKEN) == INGEST_OK
        assert broker_ingest_verdict(f"{TOKEN}x", TOKEN) == INGEST_INVALID

    def test_prefix_is_not_enough(self):
        """★앞부분만 맞아도 안 된다★ — 부분일치를 허용하면 잠근 것이 0이다."""
        assert broker_ingest_verdict(TOKEN[:-1], TOKEN) == INGEST_INVALID
        assert broker_ingest_verdict(TOKEN + "!", TOKEN) == INGEST_INVALID

    def test_close_codes_match_relay(self):
        """★릴레이와 같은 close 코드★ — 두 유입 경로가 다르게 답하면 운영이 헷갈린다."""
        assert CLOSE_DISABLED == 4403
        assert CLOSE_INVALID == 4401


# ══════════════════════════════════════════════════════════════════════════
# 2. 엔드포인트 — 실제로 붙어 본다
# ══════════════════════════════════════════════════════════════════════════

def _client():
    from main import app
    return TestClient(app)


class TestBrokerWsGate:

    def test_wrong_token_cannot_poison_quote_cache(self):
        """★이 조각이 없앤 그 일★ — 남의 토큰 없이 전역 시세 캐시를 덮던 것."""
        with patch.dict(os.environ, {"BRIDGE_INTERNAL_TOKEN": TOKEN}):
            client = _client()
            with pytest.raises(Exception):
                with client.websocket_connect("/ws/broker?token=nope") as ws:
                    ws.send_text(json.dumps(
                        {"type": "quote", "code": "005930",
                         "data": {"price": 1}}))
                    ws.receive_text()
        assert cache.get_quote("005930") is None
        assert hub.broker_connections == {}

    def test_fail_closed_when_env_unset(self):
        """토큰 미설정 회 — 종전에는 **누구나** 들어왔다."""
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("BRIDGE_INTERNAL_TOKEN", None)
            client = _client()
            with pytest.raises(Exception):
                with client.websocket_connect("/ws/broker?token=anything") as ws:
                    ws.receive_text()
        assert hub.broker_connections == {}

    def test_valid_token_still_works(self):
        """★고객 것을 끊지 않았다★ — 옳은 토큰이면 종전대로 시세가 캐시에 들어간다."""
        with patch.dict(os.environ, {"BRIDGE_INTERNAL_TOKEN": TOKEN}):
            client = _client()
            with client.websocket_connect(
                    f"/ws/broker?token={TOKEN}&bridge_id=b1") as ws:
                hello = json.loads(ws.receive_text())
                assert hello["type"] == "connected"
                # ★토큰을 되돌려 싣지 않는다★ (시크릿 출력 금지)
                assert TOKEN not in hello["message"]
                assert "b1" in hello["message"]
                ws.send_text(json.dumps(
                    {"type": "quote", "code": "005930", "data": {"price": 72000}}))
                ws.send_text(json.dumps({"type": "ping"}))
                assert json.loads(ws.receive_text())["type"] == "pong"
        assert cache.get_quote("005930") == {"price": 72000}

    def test_connection_key_is_bridge_id_not_token(self):
        """★토큰은 전 고객 공용이라 키로 쓸 수 없다★ — 둘째가 붙으면 첫째가 닫힌다."""
        with patch.dict(os.environ, {"BRIDGE_INTERNAL_TOKEN": TOKEN}):
            client = _client()
            with client.websocket_connect(
                    f"/ws/broker?token={TOKEN}&bridge_id=b1") as ws1:
                ws1.receive_text()
                assert list(hub.broker_connections.keys()) == ["b1"]
                with client.websocket_connect(
                        f"/ws/broker?token={TOKEN}&bridge_id=b2") as ws2:
                    ws2.receive_text()
                    assert set(hub.broker_connections.keys()) == {"b1", "b2"}

    def test_bridge_id_omitted_falls_back(self):
        """`bridge_id` 를 안 주면 종전처럼 한 자리로 모인다(프로토콜 전방호환)."""
        with patch.dict(os.environ, {"BRIDGE_INTERNAL_TOKEN": TOKEN}):
            client = _client()
            with client.websocket_connect(f"/ws/broker?token={TOKEN}") as ws:
                ws.receive_text()
                assert list(hub.broker_connections.keys()) == ["bridge-default"]

    def test_execution_cannot_be_injected_to_ui(self):
        """★`/ws/ui` 는 토큰이 아예 없다★ — 유입을 잠가 «남의 체결»이 못 들어간다."""
        with patch.dict(os.environ, {"BRIDGE_INTERNAL_TOKEN": TOKEN}):
            client = _client()
            with client.websocket_connect("/ws/ui") as ui:
                assert json.loads(ui.receive_text())["type"] == "snapshot"
                with pytest.raises(Exception):
                    with client.websocket_connect("/ws/broker?token=nope") as bad:
                        bad.send_text(json.dumps(
                            {"type": "execution",
                             "data": {"order_no": "0001", "code": "005930"}}))
                        bad.receive_text()
                # UI 는 snapshot 뒤로 아무것도 받지 않았다
                ui.send_text(json.dumps({"action": "ping"}))
                assert json.loads(ui.receive_text())["type"] == "pong"
