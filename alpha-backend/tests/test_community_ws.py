"""커뮤니티 실시간 WS 백엔드 테스트 (Phase C3, test_community_ws.py)

- ConnectionManager per-user 라우팅 단위 테스트 (user_connections/send_to_user/정리)
- /ws/realtime ?token= 인증 옵션 (유효/무효 토큰 — 무효여도 익명 연결 유지)
- community.py 이벤트 발행 훅 (new_post / new_comment+notify / 자기댓글 무알림 / like)

이벤트 계약(데스크톱 동시 소비 — 키 이름 고정):
  {"type":"community_event","event":"new_post","post":{"id","title","author","created_at"}}
  {"type":"community_event","event":"new_comment","post_id","comment":{"id","author","created_at"}}
  {"type":"community_event","event":"like","post_id","likes"}
  {"type":"community_notify","reason":"comment_on_my_post","post_id","comment_id","preview"}
"""
import pytest
from unittest.mock import AsyncMock


# ── ConnectionManager per-user 라우팅 단위 테스트 ─────────────────────────────

class TestConnectionManagerUserRouting:
    """app.ws.realtime.ConnectionManager — user_id 매핑/개인 전송/정리"""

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
    async def test_connect_without_user_id_stays_anonymous(self, manager, mock_ws):
        """하위호환 — user_id 없이 connect() 하면 매핑 미등록(기존 시세 구독 경로)."""
        await manager.connect(mock_ws)
        assert mock_ws in manager.active_connections
        assert manager.user_connections == {}

    @pytest.mark.asyncio
    async def test_connect_with_user_id_registers_mapping(self, manager, mock_ws):
        await manager.connect(mock_ws, user_id=7)
        assert manager.user_connections.get(7) == [mock_ws]
        assert mock_ws in manager.active_connections

    @pytest.mark.asyncio
    async def test_multi_device_same_user(self, manager):
        """같은 user_id 로 여러 기기 연결 허용."""
        ws1, ws2 = AsyncMock(), AsyncMock()
        await manager.connect(ws1, user_id=7)
        await manager.connect(ws2, user_id=7)
        assert manager.user_connections[7] == [ws1, ws2]

    @pytest.mark.asyncio
    async def test_disconnect_cleans_user_mapping(self, manager):
        """[필수 시나리오] disconnect 시 user 매핑 정리 — 빈 리스트는 엔트리 삭제."""
        ws1, ws2 = AsyncMock(), AsyncMock()
        await manager.connect(ws1, user_id=7)
        await manager.connect(ws2, user_id=7)
        manager.disconnect(ws1)
        assert manager.user_connections[7] == [ws2]
        manager.disconnect(ws2)
        assert 7 not in manager.user_connections

    @pytest.mark.asyncio
    async def test_send_to_user_only_targets_that_user(self, manager):
        ws_a, ws_b, ws_anon = AsyncMock(), AsyncMock(), AsyncMock()
        await manager.connect(ws_a, user_id=1)
        await manager.connect(ws_b, user_id=2)
        await manager.connect(ws_anon)
        await manager.send_to_user(1, {"type": "community_notify", "reason": "comment_on_my_post"})
        ws_a.send_text.assert_called_once()
        ws_b.send_text.assert_not_called()
        ws_anon.send_text.assert_not_called()

    @pytest.mark.asyncio
    async def test_send_to_user_without_connection_is_noop(self, manager):
        """연결 없는 user_id 로 전송해도 예외 없이 no-op."""
        await manager.send_to_user(999, {"type": "community_notify"})

    @pytest.mark.asyncio
    async def test_send_to_user_prunes_dead_connection(self, manager):
        dead = AsyncMock()
        dead.send_text = AsyncMock(side_effect=Exception("connection reset"))
        await manager.connect(dead, user_id=5)
        await manager.send_to_user(5, {"type": "community_notify"})
        assert 5 not in manager.user_connections
        assert dead not in manager.active_connections

    @pytest.mark.asyncio
    async def test_broadcast_community_reaches_all_connections(self, manager):
        """community_event 는 인증/익명 구분 없이 전체 브로드캐스트."""
        ws_auth, ws_anon = AsyncMock(), AsyncMock()
        await manager.connect(ws_auth, user_id=1)
        await manager.connect(ws_anon)
        await manager.broadcast_community({"type": "community_event", "event": "like",
                                           "post_id": 1, "likes": 3})
        ws_auth.send_text.assert_called_once()
        ws_anon.send_text.assert_called_once()


# ── /ws/realtime 토큰 인증 옵션 통합 테스트 ───────────────────────────────────

class TestWebSocketTokenAuth:
    """?token= 쿼리 파라미터 — 유효하면 user 매핑, 무효면 익명 유지(연결 거부 금지)."""

    @pytest.fixture(autouse=True)
    def fresh_manager(self):
        """각 테스트마다 ConnectionManager 초기화 (test_websocket.py 스타일)."""
        from app.ws import realtime
        from app.ws.realtime import ConnectionManager
        original = realtime.manager
        realtime.manager = ConnectionManager()
        yield realtime.manager
        realtime.manager = original

    def test_invalid_token_keeps_anonymous_connection(self, fresh_manager):
        """[필수 시나리오] 무효 토큰 → 연결은 유지하되 익명(시세 구독 하위호환)."""
        from main import app
        from fastapi.testclient import TestClient
        client = TestClient(app)
        with client.websocket_connect("/ws/realtime?token=invalid.garbage.token") as ws:
            data = ws.receive_json()
            assert data["type"] == "connected"
            assert fresh_manager.user_connections == {}
            assert len(fresh_manager.active_connections) == 1
            # 연결이 살아있음 — ping/pong 정상
            ws.send_json({"action": "ping"})
            assert ws.receive_json()["type"] == "pong"

    def test_no_token_backward_compatible(self, fresh_manager):
        """기존 무인증 연결 100% 하위호환."""
        from main import app
        from fastapi.testclient import TestClient
        client = TestClient(app)
        with client.websocket_connect("/ws/realtime") as ws:
            assert ws.receive_json()["type"] == "connected"
            assert fresh_manager.user_connections == {}
            ws.send_json({"action": "subscribe_quote", "code": "005930"})
            data = ws.receive_json()
            assert data["type"] == "subscribed"

    def test_valid_token_registers_user_mapping(self, fresh_manager):
        """유효한 access 토큰 → user_id 매핑 등록."""
        from main import app
        from fastapi.testclient import TestClient
        from app.core.security import create_access_token
        token = create_access_token({"sub": "42"})
        client = TestClient(app)
        with client.websocket_connect(f"/ws/realtime?token={token}") as ws:
            assert ws.receive_json()["type"] == "connected"
            assert 42 in fresh_manager.user_connections
            assert len(fresh_manager.user_connections[42]) == 1

    def test_refresh_token_rejected_as_anonymous(self, fresh_manager):
        """access 가 아닌 토큰(type=refresh)은 익명 처리 — 연결은 유지."""
        from main import app
        from fastapi.testclient import TestClient
        from app.core.security import create_refresh_token
        token = create_refresh_token({"sub": "42"})
        client = TestClient(app)
        with client.websocket_connect(f"/ws/realtime?token={token}") as ws:
            assert ws.receive_json()["type"] == "connected"
            assert fresh_manager.user_connections == {}


# ── 커뮤니티 라우트 이벤트 발행 통합 테스트 ───────────────────────────────────

class TestCommunityEventPublish:
    """글/댓글/좋아요 성공(커밋) 직후 WS 이벤트가 계약대로 발행되는지 검증.

    - DB: in-memory SQLite 오버라이드(test_api_integration.py 스타일) — 실 DB 미오염
    - WS: 싱글턴 manager 의 broadcast_community/send_to_user 를 AsyncMock 으로 스파이
    - AI: ai_comment_for_post/ai_answer 스텁 — 네트워크 없이 결정적
    - 인증: conftest autouse override(get_current_user → id=1 testuser)
    """

    @pytest.fixture
    def client(self):
        from sqlalchemy import create_engine
        from sqlalchemy.orm import sessionmaker
        from sqlalchemy.pool import StaticPool
        from app.db.database import Base, get_db
        import app.models.models  # noqa: F401 — Base.metadata 등록
        from main import app as fastapi_app
        from fastapi.testclient import TestClient

        engine = create_engine(
            "sqlite:///:memory:",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
        Base.metadata.create_all(bind=engine)

        def override_get_db():
            db = TestingSessionLocal()
            try:
                yield db
            finally:
                db.close()

        fastapi_app.dependency_overrides[get_db] = override_get_db
        yield TestClient(fastapi_app)
        fastapi_app.dependency_overrides.pop(get_db, None)
        Base.metadata.drop_all(bind=engine)

    @pytest.fixture
    def ws_spy(self, monkeypatch):
        """싱글턴 manager 의 발행 메서드를 스파이로 교체."""
        from app.ws.realtime import manager
        broadcast = AsyncMock()
        notify = AsyncMock()
        monkeypatch.setattr(manager, "broadcast_community", broadcast)
        monkeypatch.setattr(manager, "send_to_user", notify)
        return broadcast, notify

    @pytest.fixture
    def stub_ai(self, monkeypatch):
        """AI 자동댓글/응답을 빈 문자열 스텁으로 — AI 댓글 미생성(결정적)."""
        async def _empty(*args, **kwargs):
            return ""
        monkeypatch.setattr("app.api.routes.community.ai_comment_for_post", _empty)
        monkeypatch.setattr("app.api.routes.community.ai_answer", _empty)

    @staticmethod
    def _events(broadcast, event_name):
        return [c.args[0] for c in broadcast.call_args_list
                if c.args[0].get("event") == event_name]

    def _create_post(self, client, title="실시간 테스트 글", content="본문입니다"):
        r = client.post("/api/community/posts", json={"title": title, "content": content})
        assert r.status_code == 200, r.text
        return r.json()

    def test_create_post_publishes_new_post(self, client, ws_spy, stub_ai):
        """[필수 시나리오] 글 작성 커밋 성공 → new_post 브로드캐스트(계약 키 고정)."""
        broadcast, notify = ws_spy
        created = self._create_post(client, title="새 글 이벤트")
        events = self._events(broadcast, "new_post")
        assert len(events) == 1
        ev = events[0]
        assert ev["type"] == "community_event"
        assert ev["post"]["id"] == created["id"]
        assert ev["post"]["title"] == "새 글 이벤트"
        assert ev["post"]["author"] == created["nickname"]  # 익명 표시명 그대로
        assert ev["post"]["created_at"]  # iso 문자열
        # 개인정보 미노출 — user_id/이메일 등 계약 외 키 금지
        assert set(ev["post"].keys()) == {"id", "title", "author", "created_at"}
        # AI 댓글 스텁이 빈 문자열 → new_comment/알림 없음
        assert self._events(broadcast, "new_comment") == []
        notify.assert_not_called()

    def test_ai_auto_comment_publishes_new_comment(self, client, ws_spy, monkeypatch):
        """AI 자동댓글 생성(커밋) 완료 시에도 new_comment 발행 — 실시간성 유지."""
        from app.services.community_ai import AI_NICK

        async def _ai(*args, **kwargs):
            return "응원합니다. 리스크 관리 먼저 챙겨보세요."
        monkeypatch.setattr("app.api.routes.community.ai_comment_for_post", _ai)
        broadcast, notify = ws_spy
        created = self._create_post(client, title="AI 댓글 이벤트")
        events = self._events(broadcast, "new_comment")
        assert len(events) == 1
        ev = events[0]
        assert ev["type"] == "community_event"
        assert ev["post_id"] == created["id"]
        assert ev["comment"]["author"] == AI_NICK
        assert ev["comment"]["id"]
        assert set(ev["comment"].keys()) == {"id", "author", "created_at"}
        # AI 댓글은 작성자 본인 댓글이 아니므로 글 작성자(id=1)에게 알림
        notify.assert_called_once()
        uid, payload = notify.call_args.args
        assert uid == 1
        assert payload["reason"] == "comment_on_my_post"

    def test_comment_publishes_new_comment_and_notify(self, client, ws_spy, stub_ai):
        """[필수 시나리오] 타인 댓글 → new_comment 브로드캐스트 + 글 작성자 개인 알림."""
        broadcast, notify = ws_spy
        created = self._create_post(client)  # 작성자 = testuser(id=1)
        broadcast.reset_mock()
        notify.reset_mock()

        # 다른 사용자(id=2)로 댓글 작성 ("?" / "@AI" 미포함 → AI 분기 미진입)
        from main import app
        from app.api.deps import get_current_user
        from app.models.models import User
        other = User()
        other.id = 2
        other.username = "other"
        other.is_active = True
        other.is_admin = False
        prev = app.dependency_overrides.get(get_current_user)
        app.dependency_overrides[get_current_user] = lambda: other
        try:
            long_comment = "댓글 미리보기 50자 확인용 " * 10  # 50자 초과
            r = client.post(f"/api/community/posts/{created['id']}/comments",
                            json={"content": long_comment})
            assert r.status_code == 200, r.text
        finally:
            if prev is not None:
                app.dependency_overrides[get_current_user] = prev

        events = self._events(broadcast, "new_comment")
        assert len(events) == 1
        ev = events[0]
        assert ev["post_id"] == created["id"]
        comment_id = ev["comment"]["id"]
        assert comment_id

        notify.assert_called_once()
        uid, payload = notify.call_args.args
        assert uid == 1  # 글 작성자에게만
        assert payload == {
            "type": "community_notify",
            "reason": "comment_on_my_post",
            "post_id": created["id"],
            "comment_id": comment_id,
            "preview": long_comment.strip()[:50],  # 댓글 앞 50자
        }

    def test_self_comment_no_notify(self, client, ws_spy, stub_ai):
        """[필수 시나리오] 자기 글에 자기 댓글 → new_comment 는 나가되 notify 없음."""
        broadcast, notify = ws_spy
        created = self._create_post(client)  # 작성자 id=1 (autouse override)
        broadcast.reset_mock()
        notify.reset_mock()

        r = client.post(f"/api/community/posts/{created['id']}/comments",
                        json={"content": "내 글에 내가 남기는 메모"})
        assert r.status_code == 200, r.text
        assert len(self._events(broadcast, "new_comment")) == 1
        notify.assert_not_called()

    def test_like_publishes_like_event(self, client, ws_spy, stub_ai):
        """[필수 시나리오] 좋아요 커밋 성공 → like 이벤트(누적 카운트 포함)."""
        broadcast, notify = ws_spy
        created = self._create_post(client)
        broadcast.reset_mock()

        r = client.post(f"/api/community/posts/{created['id']}/like")
        assert r.status_code == 200, r.text
        assert r.json()["like_count"] == 1
        events = self._events(broadcast, "like")
        assert len(events) == 1
        assert events[0] == {
            "type": "community_event",
            "event": "like",
            "post_id": created["id"],
            "likes": 1,
        }

    def test_publish_failure_does_not_break_api(self, client, monkeypatch, stub_ai):
        """발행 실패(연결 없음/예외)가 API 응답을 실패시키면 안 됨 — try/except 로깅만."""
        from app.ws.realtime import manager
        boom = AsyncMock(side_effect=RuntimeError("ws down"))
        monkeypatch.setattr(manager, "broadcast_community", boom)
        monkeypatch.setattr(manager, "send_to_user", boom)

        created = self._create_post(client, title="발행 실패에도 글은 생성")
        assert created["id"]
        r = client.post(f"/api/community/posts/{created['id']}/like")
        assert r.status_code == 200
        assert r.json()["ok"] is True
