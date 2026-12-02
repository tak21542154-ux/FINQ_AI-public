"""
알림 관리 API 단위 테스트 (test_notification_api.py)

테스트 항목:
1. POST /api/admin/notification/send — 전체 발송 (user_ids=None → 활성 유저 전체)
2. POST /api/admin/notification/send — 특정 user_ids 발송
3. POST /api/admin/notification/send — FCM 일부 실패 케이스
4. POST /api/admin/notification/send — 토큰 없음 (0건)
5. POST /api/admin/notification/send — 응답 필드 완전성 검증
6. GET  /api/admin/notification/history — 전체 이력 조회
7. GET  /api/admin/notification/history — user_id 필터
8. GET  /api/admin/notification/history — message_type 필터
9. GET  /api/admin/notification/history — 빈 이력
10. POST /api/admin/notification/template — 템플릿 저장
11. GET  /api/admin/notification/template — 저장 후 목록 조회
12. POST /api/admin/notification/template — 중복 키 덮어쓰기
13. GET  /api/admin/notification/template — 응답은 항상 배열 타입
"""

from unittest.mock import patch, MagicMock
from datetime import datetime, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient


# ─── 헬퍼 ─────────────────────────────────────────────────────────────────────

def _make_user(uid: int):
    u = MagicMock()
    u.id = uid
    return u


def _make_token(user_id: int, token_str: str = "tok_abc"):
    t = MagicMock()
    t.user_id = user_id
    t.token = token_str
    t.is_active = True
    return t


def _make_message(mid: int, uid: int, msg_type: str = "PUSH"):
    m = MagicMock()
    m.id = mid
    m.user_id = uid
    m.title = "테스트 제목"
    m.content = "테스트 내용"
    m.message_type = msg_type
    m.is_read = False
    m.created_at = datetime(2026, 3, 29, 6, 0, 0, tzinfo=timezone.utc)
    return m


# ─── 공통 픽스처 ──────────────────────────────────────────────────────────────

@pytest.fixture()
def setup_app():
    """독립 FastAPI 앱 + Mock DB 주입 + 관리자 인증 bypass."""
    import sys
    fa_stub = MagicMock()
    sys.modules.setdefault("firebase_admin", fa_stub)
    sys.modules.setdefault("firebase_admin.messaging", fa_stub)

    from app.api.routes.notification import router
    from app.api import deps
    from app.db.database import get_db

    mock_db = MagicMock()

    app = FastAPI()
    fake_admin = MagicMock()
    fake_admin.id = 1
    fake_admin.is_admin = True
    app.dependency_overrides[deps.get_current_admin] = lambda: fake_admin
    app.dependency_overrides[get_db] = lambda: mock_db
    app.include_router(router)

    client = TestClient(app, raise_server_exceptions=True)
    return client, mock_db


# ─────────────────────────────────────────────────────────────────────────────
# 1~5. POST /api/admin/notification/send
# ─────────────────────────────────────────────────────────────────────────────

class TestSendPushNotification:
    def test_send_to_all_active_users(self, setup_app):
        """user_ids=None → 활성 유저 2명 전체 발송."""
        client, mock_db = setup_app
        users = [_make_user(1), _make_user(2)]
        tokens = [_make_token(1, "tok_001"), _make_token(2, "tok_002")]

        # 첫 번째 all() → User 목록, 두 번째 all() → DeviceToken 목록
        mock_db.query.return_value.filter.return_value.all.side_effect = [users, tokens]

        with patch("app.api.routes.notification._send_fcm", return_value=True):
            resp = client.post(
                "/api/admin/notification/send",
                json={"title": "공지", "body": "전체 공지 내용"},
            )

        assert resp.status_code == 200
        data = resp.json()
        assert data["sent"] == 2
        assert data["failed"] == 0
        assert data["total_targets"] == 2

    def test_send_to_specific_user_ids(self, setup_app):
        """user_ids=[5] → 해당 유저만 발송."""
        client, mock_db = setup_app
        tokens = [_make_token(5, "tok_005")]
        mock_db.query.return_value.filter.return_value.all.return_value = tokens

        with patch("app.api.routes.notification._send_fcm", return_value=True):
            resp = client.post(
                "/api/admin/notification/send",
                json={"title": "개인알림", "body": "내용", "user_ids": [5]},
            )

        assert resp.status_code == 200
        data = resp.json()
        assert data["sent"] == 1
        assert data["total_targets"] == 1

    def test_send_partial_fcm_failure(self, setup_app):
        """토큰 3개 중 tok_b 실패 → sent=2, failed=1."""
        client, mock_db = setup_app
        tokens = [
            _make_token(1, "tok_a"),
            _make_token(2, "tok_b"),
            _make_token(3, "tok_c"),
        ]
        mock_db.query.return_value.filter.return_value.all.return_value = tokens

        def _fcm_side_effect(token, title, body, data):
            return token != "tok_b"

        with patch("app.api.routes.notification._send_fcm", side_effect=_fcm_side_effect):
            resp = client.post(
                "/api/admin/notification/send",
                json={"title": "t", "body": "b", "user_ids": [1, 2, 3]},
            )

        assert resp.status_code == 200
        data = resp.json()
        assert data["sent"] == 2
        assert data["failed"] == 1

    def test_send_no_tokens(self, setup_app):
        """토큰 없음 → sent=0, failed=0."""
        client, mock_db = setup_app
        mock_db.query.return_value.filter.return_value.all.return_value = []

        resp = client.post(
            "/api/admin/notification/send",
            json={"title": "empty", "body": "msg", "user_ids": [99]},
        )

        assert resp.status_code == 200
        data = resp.json()
        assert data["sent"] == 0
        assert data["failed"] == 0
        assert data["total_targets"] == 0

    def test_response_has_required_fields(self, setup_app):
        """응답 필드 완전성 — sent/failed/total_targets/message 모두 존재."""
        client, mock_db = setup_app
        mock_db.query.return_value.filter.return_value.all.return_value = []

        resp = client.post(
            "/api/admin/notification/send",
            json={"title": "t", "body": "b", "user_ids": [1]},
        )

        assert resp.status_code == 200
        data = resp.json()
        for field in ("sent", "failed", "total_targets", "message"):
            assert field in data, f"응답에 {field} 필드 없음"


# ─────────────────────────────────────────────────────────────────────────────
# 6~9. GET /api/admin/notification/history
# ─────────────────────────────────────────────────────────────────────────────

class TestNotificationHistory:
    def test_get_all_history(self, setup_app):
        """전체 이력 5건 조회."""
        client, mock_db = setup_app
        msgs = [_make_message(i, (i % 3) + 1) for i in range(1, 6)]

        q = mock_db.query.return_value
        q.count.return_value = 5
        q.order_by.return_value.offset.return_value.limit.return_value.all.return_value = msgs

        resp = client.get("/api/admin/notification/history")

        assert resp.status_code == 200
        data = resp.json()
        assert data["total"] == 5
        assert len(data["items"]) == 5

    def test_filter_by_user_id(self, setup_app):
        """user_id=2 필터 → 1건 반환."""
        client, mock_db = setup_app
        msgs = [_make_message(10, 2)]

        q = mock_db.query.return_value.filter.return_value
        q.count.return_value = 1
        q.order_by.return_value.offset.return_value.limit.return_value.all.return_value = msgs

        resp = client.get("/api/admin/notification/history?user_id=2")

        assert resp.status_code == 200
        data = resp.json()
        assert data["total"] == 1
        assert data["items"][0]["user_id"] == 2

    def test_filter_by_message_type(self, setup_app):
        """message_type=SYSTEM 필터 → 1건 반환."""
        client, mock_db = setup_app
        msgs = [_make_message(20, 1, "SYSTEM")]

        q = mock_db.query.return_value.filter.return_value.filter.return_value
        q.count.return_value = 1
        q.order_by.return_value.offset.return_value.limit.return_value.all.return_value = msgs

        resp = client.get("/api/admin/notification/history?message_type=SYSTEM")

        assert resp.status_code == 200
        assert resp.json()["total"] == 1

    def test_empty_history(self, setup_app):
        """이력 없음 → items=[], total=0."""
        client, mock_db = setup_app

        q = mock_db.query.return_value
        q.count.return_value = 0
        q.order_by.return_value.offset.return_value.limit.return_value.all.return_value = []

        resp = client.get("/api/admin/notification/history")

        assert resp.status_code == 200
        data = resp.json()
        assert data["items"] == []
        assert data["total"] == 0


# ─────────────────────────────────────────────────────────────────────────────
# 10~13. 알림 템플릿 CRUD
# ─────────────────────────────────────────────────────────────────────────────

class TestNotificationTemplate:
    @pytest.fixture(autouse=True)
    def reset_templates(self):
        """각 테스트 전후 인메모리 템플릿 저장소 초기화."""
        import app.api.routes.notification as notif_mod
        notif_mod._templates.clear()
        yield
        notif_mod._templates.clear()

    def test_save_template_returns_saved_data(self, setup_app):
        """템플릿 저장 → 저장한 데이터 그대로 반환."""
        client, _ = setup_app
        resp = client.post(
            "/api/admin/notification/template",
            json={"key": "trial_welcome", "title": "환영합니다", "body": "무료체험 시작!"},
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["key"] == "trial_welcome"
        assert data["title"] == "환영합니다"
        assert data["body"] == "무료체험 시작!"

    def test_list_contains_saved_template(self, setup_app):
        """저장 후 목록 조회 → 저장한 키 포함."""
        client, _ = setup_app
        client.post(
            "/api/admin/notification/template",
            json={"key": "expiry_d3", "title": "만료 D-3", "body": "3일 후 만료됩니다"},
        )
        resp = client.get("/api/admin/notification/template")
        assert resp.status_code == 200
        keys = [t["key"] for t in resp.json()]
        assert "expiry_d3" in keys

    def test_overwrite_duplicate_key(self, setup_app):
        """중복 키 저장 → 최신 값으로 덮어쓰기, 목록에서도 1개만."""
        client, _ = setup_app
        client.post(
            "/api/admin/notification/template",
            json={"key": "dup", "title": "원본", "body": "원본"},
        )
        resp = client.post(
            "/api/admin/notification/template",
            json={"key": "dup", "title": "수정됨", "body": "수정 내용"},
        )
        assert resp.status_code == 200
        assert resp.json()["title"] == "수정됨"

        list_resp = client.get("/api/admin/notification/template")
        dup_items = [t for t in list_resp.json() if t["key"] == "dup"]
        assert len(dup_items) == 1
        assert dup_items[0]["title"] == "수정됨"

    def test_list_is_list_type(self, setup_app):
        """템플릿 목록 응답은 항상 배열 타입."""
        client, _ = setup_app
        resp = client.get("/api/admin/notification/template")
        assert resp.status_code == 200
        assert isinstance(resp.json(), list)
