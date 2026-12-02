"""/ws/realtime 핸드셰이크의 `auth` 칸 — «토큰을 못 썼다» 를 말하는 자리.

★무엇이 거짓이었나(2026-09-24 · 조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ′²¹¹ᵇ¹-⑵¹ⓐ)★
  이 엔드포인트는 실린 토큰을 못 풀면 조용히 익명으로 떨어뜨리고도 핸드셰이크에
  「핀큐AI 실시간 연결 성공」만 보냈다. 익명 연결에는 `execution`(내 주문의 체결)과
  `community_notify`(내 글의 댓글)가 **한 건도 안 간다.** 액세스 토큰은 60분짜리라
  앱을 오래 켜 둔 뒤 재연결이 한 번 일어나면(졸았다 깬 PC · 네트워크 끊김 ·
  서버 재시작) 그 연결은 영영 익명인데 화면은 「연결 성공」이었다.

  여기서 못 박는 것 — ⑴ 세 갈래가 갈린다 ⑵ **연결을 거부하지 않는다**(시세는 공개다)
  ⑶ 종전 두 칸(`type`·`message`)은 한 글자도 안 바뀐다.
"""

import pytest

from app.ws.realtime import (
    WS_AUTH_ANONYMOUS,
    WS_AUTH_TOKEN_REJECTED,
    WS_AUTH_USER,
    ws_auth_state,
)


class TestWsAuthState:
    """순수 판정 — user_id 해석 결과와 실린 토큰만 본다."""

    def test_resolved_user_is_user(self):
        assert ws_auth_state("whatever", 42) == WS_AUTH_USER

    def test_no_token_is_anonymous(self):
        assert ws_auth_state(None, None) == WS_AUTH_ANONYMOUS

    def test_empty_token_is_anonymous(self):
        """`?token=` 빈 문자열은 «안 실린 것» — `_resolve_ws_user_id` 와 같은 잣대다."""
        assert ws_auth_state("", None) == WS_AUTH_ANONYMOUS

    def test_token_present_but_unusable_is_rejected(self):
        assert ws_auth_state("invalid.garbage.token", None) == WS_AUTH_TOKEN_REJECTED


# ── 핸드셰이크 통합(TestClient) ────────────────────────────────────────────

class TestHandshakeAuthField:

    @pytest.fixture(autouse=True)
    def fresh_manager(self):
        from app.ws import realtime
        from app.ws.realtime import ConnectionManager
        original = realtime.manager
        realtime.manager = ConnectionManager()
        yield realtime.manager
        realtime.manager = original

    @pytest.fixture
    def client(self):
        from fastapi.testclient import TestClient
        from main import app
        return TestClient(app)

    def test_expired_token_says_token_rejected(self, client, fresh_manager):
        """★고객이 겪던 그 회★ 60분이 지난 액세스 토큰 — 종전엔 「연결 성공」만 왔다."""
        from datetime import timedelta
        from app.core.security import create_access_token
        expired = create_access_token({"sub": "42"}, expires_delta=timedelta(minutes=-1))
        with client.websocket_connect(f"/ws/realtime?token={expired}") as ws:
            data = ws.receive_json()
            assert data["type"] == "connected"
            assert data["auth"] == WS_AUTH_TOKEN_REJECTED
            # 익명이므로 per-user 라우팅에 안 들어간다(그래서 체결이 안 간다).
            assert fresh_manager.user_connections == {}
            # ★연결을 거부하지 않는다★ 시세는 공개라 끊으면 볼 것까지 잃는다.
            ws.send_json({"action": "subscribe_quote", "code": "005930"})
            assert ws.receive_json()["type"] == "subscribed"

    def test_garbage_token_says_token_rejected(self, client, fresh_manager):
        with client.websocket_connect("/ws/realtime?token=invalid.garbage.token") as ws:
            data = ws.receive_json()
            assert data["auth"] == WS_AUTH_TOKEN_REJECTED
            assert fresh_manager.user_connections == {}

    def test_refresh_token_says_token_rejected(self, client, fresh_manager):
        """access 가 아닌 토큰도 «실렸는데 못 썼다» 다."""
        from app.core.security import create_refresh_token
        token = create_refresh_token({"sub": "42"})
        with client.websocket_connect(f"/ws/realtime?token={token}") as ws:
            assert ws.receive_json()["auth"] == WS_AUTH_TOKEN_REJECTED

    def test_valid_token_says_user(self, client, fresh_manager):
        from app.core.security import create_access_token
        token = create_access_token({"sub": "42"})
        with client.websocket_connect(f"/ws/realtime?token={token}") as ws:
            assert ws.receive_json()["auth"] == WS_AUTH_USER
            assert 42 in fresh_manager.user_connections

    def test_no_token_says_anonymous(self, client, fresh_manager):
        """비로그인 시세 구독 — 정상이다. 재발급을 권하지 않는다."""
        with client.websocket_connect("/ws/realtime") as ws:
            assert ws.receive_json()["auth"] == WS_AUTH_ANONYMOUS

    def test_existing_two_fields_unchanged(self, client, fresh_manager):
        """★종전 칸을 한 글자도 안 바꿨다★ 읽는 자리가 PC·폰 둘이다."""
        with client.websocket_connect("/ws/realtime") as ws:
            data = ws.receive_json()
            assert data["type"] == "connected"
            assert data["message"] == "핀큐AI 실시간 연결 성공"
