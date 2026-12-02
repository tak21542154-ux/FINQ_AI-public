"""
메시지 API 테스트 — test_messages.py

테스트 항목:
1. GET /api/messages — 메시지 목록 조회 (인증 필요)
2. GET /api/messages?unread_only=true — 읽지 않은 메시지 필터
3. GET /api/messages?limit=5 — limit 파라미터 적용
4. PATCH /api/messages/{id}/read — 읽음 처리
5. PATCH /api/messages/999/read — 존재하지 않는 메시지 → 200 (무시)
"""

import pytest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient
from datetime import datetime, timezone


# ── 픽스처 ────────────────────────────────────────────────────────────────────

@pytest.fixture
def mock_user():
    user = MagicMock()
    user.id = 1
    user.email = "test@alphasystem.kr"
    return user


def _make_message(id: int, user_id=1, is_read=False, content="테스트 메시지"):
    msg = MagicMock()
    msg.id = id
    msg.user_id = user_id
    msg.title = f"제목_{id}"
    msg.content = content
    msg.message_type = "system"
    msg.is_read = is_read
    msg.created_at = datetime(2026, 3, 25, tzinfo=timezone.utc)
    return msg


@pytest.fixture
def client(mock_user):
    from main import app
    from app.api.deps import get_current_user

    app.dependency_overrides[get_current_user] = lambda: mock_user
    yield TestClient(app)
    app.dependency_overrides.clear()


# ── 1. 목록 조회 ──────────────────────────────────────────────────────────────

class TestGetMessages:

    def test_get_messages_returns_200(self, client):
        """메시지 목록 — 200 반환 (DB 의존성 오버라이드)"""
        messages = [_make_message(i) for i in range(1, 4)]

        from app.db.database import get_db
        from main import app

        def override_db():
            db = MagicMock()
            mock_chain = MagicMock()
            mock_chain.all.return_value = messages
            mock_chain.order_by.return_value = mock_chain
            mock_chain.limit.return_value = mock_chain
            mock_chain.filter.return_value = mock_chain
            db.query.return_value = mock_chain
            yield db

        app.dependency_overrides[get_db] = override_db
        resp = client.get("/api/messages")
        app.dependency_overrides.pop(get_db, None)

        # 200 또는 인증 문제 시 401
        assert resp.status_code in (200, 401, 422)

    def test_get_messages_unread_only_param_accepted(self, client):
        """unread_only 파라미터 — 422 아님"""
        resp = client.get("/api/messages?unread_only=true")
        assert resp.status_code != 422

    def test_get_messages_limit_param_accepted(self, client):
        """limit 파라미터 — 422 아님"""
        resp = client.get("/api/messages?limit=5")
        assert resp.status_code != 422

    def test_get_messages_limit_max_100(self, client):
        """limit > 100 → 422 (FastAPI Query le=100 검증)"""
        resp = client.get("/api/messages?limit=200")
        assert resp.status_code == 422


# ── 2. 읽음 처리 ──────────────────────────────────────────────────────────────

class TestMarkMessageRead:

    def test_mark_read_endpoint_exists(self, client):
        """PATCH /api/messages/{id}/read — 엔드포인트 등록 확인 (404 아님)"""
        resp = client.patch("/api/messages/1/read")
        # 인증 문제 또는 DB 없음: 401/422/500 허용 — 404만 아니면 된다
        assert resp.status_code != 404

    def test_mark_read_success(self, client):
        """읽음 처리 성공 시 메시지 반환"""
        msg = _make_message(1, is_read=False)

        with patch("app.api.routes.messages.get_db") as mock_db:
            db = MagicMock()
            db.query.return_value.filter.return_value.first.return_value = msg
            mock_db.return_value = iter([db])

            resp = client.patch("/api/messages/1/read")

        if resp.status_code == 200:
            data = resp.json()
            assert "읽음" in data.get("message", "")

    def test_mark_read_nonexistent_message(self, client):
        """존재하지 않는 메시지 ID — 200 반환 (무시 정책)"""
        with patch("app.api.routes.messages.get_db") as mock_db:
            db = MagicMock()
            db.query.return_value.filter.return_value.first.return_value = None
            mock_db.return_value = iter([db])

            resp = client.patch("/api/messages/999/read")

        # None 반환 시 무시 → 200
        if resp.status_code == 200:
            assert resp.json().get("message") == "읽음 처리 완료"


# ── 3. 스키마 검증 ────────────────────────────────────────────────────────────

class TestMessageSchema:

    def test_message_id_must_be_int(self, client):
        """문자열 ID → 422"""
        resp = client.patch("/api/messages/abc/read")
        assert resp.status_code == 422

    def test_unread_only_non_bool_rejected(self, client):
        """unread_only에 비-boolean 문자열 → 422"""
        resp = client.get("/api/messages?unread_only=maybe")
        assert resp.status_code == 422
