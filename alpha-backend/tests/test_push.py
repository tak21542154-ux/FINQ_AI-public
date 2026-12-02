"""
FCM 푸시 알림 테스트 (test_push.py)

- 디바이스 토큰 등록 / 갱신 / 비활성화
- 관리자 푸시 단건 / 유저 / 브로드캐스트 발송
- 토픽 구독 / 해제
- firebase_service mock 처리
"""
import pytest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


# ── 픽스처 ────────────────────────────────────────────────────────────────────

@pytest.fixture
def mock_user():
    from app.models.models import User
    user = MagicMock(spec=User)
    user.id = 1
    user.username = "tony"
    user.is_active = True
    user.is_admin = True
    return user


@pytest.fixture
def mock_device_token():
    from app.models.models import DeviceToken
    dt = MagicMock(spec=DeviceToken)
    dt.id = 1
    dt.user_id = 1
    dt.token = "test-fcm-token-abc123"
    dt.platform = "android"
    dt.is_active = True
    return dt


@pytest.fixture
def client_with_mocks(mock_user, mock_device_token):
    from main import app
    from app.api.deps import get_current_user, get_current_admin
    from app.db.database import get_db

    mock_db = MagicMock(spec=Session)
    mock_db.query.return_value.filter.return_value.first.return_value = None
    mock_db.query.return_value.filter.return_value.all.return_value = [mock_device_token]

    app.dependency_overrides[get_current_user] = lambda: mock_user
    app.dependency_overrides[get_current_admin] = lambda: mock_user
    app.dependency_overrides[get_db] = lambda: mock_db

    client = TestClient(app, raise_server_exceptions=False)
    yield client, mock_db, mock_device_token
    app.dependency_overrides.clear()


# ── 디바이스 토큰 등록 ────────────────────────────────────────────────────────

class TestDeviceTokenRegister:
    """POST /api/push/register"""

    def test_register_new_token_success(self, client_with_mocks):
        client, mock_db, _ = client_with_mocks
        resp = client.post(
            "/api/push/register",
            json={"token": "new-fcm-token-xyz", "platform": "ios"},
        )
        assert resp.status_code == 200
        assert resp.json()["success"] is True

    def test_register_existing_token_updates(self, client_with_mocks):
        client, mock_db, mock_dt = client_with_mocks
        # 기존 토큰 존재하는 경우
        mock_db.query.return_value.filter.return_value.first.return_value = mock_dt
        resp = client.post(
            "/api/push/register",
            json={"token": "test-fcm-token-abc123", "platform": "android"},
        )
        assert resp.status_code == 200
        assert mock_dt.is_active is True

    def test_register_token_missing_field_returns_422(self, client_with_mocks):
        client, _, _ = client_with_mocks
        resp = client.post("/api/push/register", json={})
        assert resp.status_code == 422

    def test_register_web_platform(self, client_with_mocks):
        client, _, _ = client_with_mocks
        resp = client.post(
            "/api/push/register",
            json={"token": "web-fcm-token-001", "platform": "web"},
        )
        assert resp.status_code == 200


# ── 관리자 푸시 발송 ──────────────────────────────────────────────────────────

class TestPushSend:
    """POST /api/push/send (관리자 전용)"""

    def test_send_direct_token_success(self, client_with_mocks):
        client, _, _ = client_with_mocks
        mock_result = {"success": True, "message_id": "msg-123"}
        with patch("app.services.firebase_service.send_push", return_value=mock_result):
            resp = client.post(
                "/api/push/send",
                json={
                    "token": "direct-token-001",
                    "title": "시스템 알림",
                    "body": "주문이 체결되었습니다.",
                },
            )
        assert resp.status_code == 200
        data = resp.json()
        assert data["success"] is True
        assert data["sent"] == 1

    def test_send_broadcast_topic(self, client_with_mocks):
        client, _, _ = client_with_mocks
        mock_result = {"success": True}
        with patch("app.services.firebase_service.send_topic_push", return_value=mock_result):
            resp = client.post(
                "/api/push/send",
                json={
                    "broadcast": True,
                    "title": "전체 공지",
                    "body": "서버 점검 예정입니다.",
                },
            )
        assert resp.status_code == 200
        data = resp.json()
        assert data["success"] is True

    def test_send_to_user_with_tokens(self, client_with_mocks):
        client, _, _ = client_with_mocks
        mock_result = {"success_count": 1, "failure_count": 0}
        with patch("app.services.firebase_service.send_batch_push", return_value=mock_result):
            resp = client.post(
                "/api/push/send",
                json={"user_id": 1, "title": "알림", "body": "전략 신호 발생"},
            )
        assert resp.status_code == 200

    def test_send_without_target_returns_400(self, client_with_mocks):
        client, _, _ = client_with_mocks
        resp = client.post(
            "/api/push/send",
            json={"title": "제목 없음", "body": "대상 없음"},
        )
        assert resp.status_code == 400

    def test_send_to_user_with_no_tokens_returns_404(self, client_with_mocks):
        client, mock_db, _ = client_with_mocks
        mock_db.query.return_value.filter.return_value.all.return_value = []
        resp = client.post(
            "/api/push/send",
            json={"user_id": 999, "title": "없는 유저", "body": "테스트"},
        )
        assert resp.status_code == 404

    def test_send_with_image_url(self, client_with_mocks):
        client, _, _ = client_with_mocks
        mock_result = {"success": True}
        with patch("app.services.firebase_service.send_push", return_value=mock_result):
            resp = client.post(
                "/api/push/send",
                json={
                    "token": "direct-token-002",
                    "title": "이미지 알림",
                    "body": "차트를 확인하세요",
                    "image_url": "https://example.com/chart.png",
                },
            )
        assert resp.status_code == 200


# ── 토픽 구독/해제 ────────────────────────────────────────────────────────────

class TestTopicSubscription:
    """POST /api/push/topic"""

    def test_subscribe_topic_success(self, client_with_mocks):
        client, _, _ = client_with_mocks
        mock_result = {"success": True, "success_count": 1}
        with patch("app.services.firebase_service.subscribe_to_topic", return_value=mock_result):
            resp = client.post(
                "/api/push/topic",
                json={"topic": "strategy_alert", "action": "subscribe"},
            )
        assert resp.status_code == 200
        data = resp.json()
        assert data["success"] is True
        assert data["topic"] == "strategy_alert"

    def test_unsubscribe_topic_success(self, client_with_mocks):
        client, _, _ = client_with_mocks
        mock_result = {"success": True, "success_count": 1}
        with patch("app.services.firebase_service.unsubscribe_from_topic", return_value=mock_result), \
             patch("app.api.routes.push.firebase_service") as mock_fs:
            mock_fs.unsubscribe_from_topic.return_value = mock_result
            resp = client.post(
                "/api/push/topic",
                json={"topic": "kospi_update", "action": "unsubscribe"},
            )
        assert resp.status_code == 200
        assert resp.json()["action"] == "unsubscribe"

    def test_invalid_action_returns_400(self, client_with_mocks):
        client, _, _ = client_with_mocks
        resp = client.post(
            "/api/push/topic",
            json={"topic": "kospi_update", "action": "invalid"},
        )
        assert resp.status_code == 400

    def test_subscribe_no_device_tokens_returns_404(self, client_with_mocks):
        client, mock_db, _ = client_with_mocks
        mock_db.query.return_value.filter.return_value.all.return_value = []
        resp = client.post(
            "/api/push/topic",
            json={"topic": "all_users", "action": "subscribe"},
        )
        assert resp.status_code == 404
