"""
FirebaseService 단위 테스트 (test_firebase_service.py)

firebase_admin SDK를 Mock으로 완전 격리하여 테스트.

테스트 그룹:
1. _get_firebase_app — 초기화 분기 6개
2. send_push — 단일 디바이스 푸시 5개
3. send_topic_push — 토픽 푸시 4개
4. send_batch_push — 일괄 푸시 6개
5. subscribe_to_topic — 토픽 구독 3개
6. unsubscribe_from_topic — 토픽 구독 해제 3개
"""

import importlib
import sys
from types import ModuleType
from unittest.mock import MagicMock, patch, PropertyMock

import pytest


# ────────────────────────────────────────────────────
# Helpers: firebase_admin stub
# ────────────────────────────────────────────────────

def _make_firebase_stub():
    """firebase_admin 패키지를 완전히 stub으로 교체"""
    fb = ModuleType("firebase_admin")
    fb._apps = {}
    fb.get_app = MagicMock(return_value=MagicMock(name="app"))
    fb.initialize_app = MagicMock(return_value=MagicMock(name="app"))

    # credentials sub-module
    cred_mod = ModuleType("firebase_admin.credentials")
    cred_mod.Certificate = MagicMock(return_value=MagicMock())
    fb.credentials = cred_mod

    # messaging sub-module
    msg_mod = ModuleType("firebase_admin.messaging")

    def _make_send_response(success=True, message_id="msg-id-001", exception=None):
        resp = MagicMock()
        resp.success = success
        resp.message_id = message_id if success else None
        resp.exception = exception
        return resp

    def _make_batch_response(success_count=2, failure_count=0, responses=None):
        br = MagicMock()
        br.success_count = success_count
        br.failure_count = failure_count
        br.responses = responses or [_make_send_response(), _make_send_response()]
        return br

    msg_mod.send = MagicMock(return_value="projects/x/messages/001")
    msg_mod.send_each = MagicMock(return_value=_make_batch_response())
    msg_mod.subscribe_to_topic = MagicMock(
        return_value=MagicMock(success_count=2, failure_count=0)
    )
    msg_mod.unsubscribe_from_topic = MagicMock(
        return_value=MagicMock(success_count=2, failure_count=0)
    )
    # Data-class stubs (accept any kwargs)
    for cls_name in (
        "Message", "Notification", "AndroidConfig", "AndroidNotification",
        "APNSConfig", "APNSPayload", "Aps",
    ):
        setattr(msg_mod, cls_name, MagicMock(return_value=MagicMock()))

    fb.messaging = msg_mod

    sys.modules["firebase_admin"] = fb
    sys.modules["firebase_admin.credentials"] = cred_mod
    sys.modules["firebase_admin.messaging"] = msg_mod
    return fb, msg_mod


def _import_service():
    """서비스 모듈을 가져오고 `_firebase_app` 캐시만 리셋한다.

    예전엔 매번 `sys.modules` 에서 지우고 재import해 **새 모듈 객체**를
    만들었다. `instance_start_push.py` 등은 `from app.services import
    firebase_service` 로 모듈을 import 시점에 한 번만 참조해 들고 있어서,
    이후 이 파일이 만든 새 객체를 모른 채 그 옛 객체를 계속 쓴다 — 그러면
    이 파일 밖에서 `patch("app.services.firebase_service.send_batch_push",
    ...)` 를 걸어도 실제 호출 경로(옛 객체)에는 적용되지 않아, 같은 세션에서
    `test_auto_start_failure_push.py` 가 거짓 실패한다(Q-205). 객체 정체성은
    유지하고 캐시만 리셋한다.
    """
    from app.services import firebase_service
    firebase_service._firebase_app = None
    return firebase_service


# ════════════════════════════════════════════════════
# 1. _get_firebase_app 초기화 분기
# ════════════════════════════════════════════════════

class TestGetFirebaseApp:

    def setup_method(self):
        self.fb, self.msg = _make_firebase_stub()
        self.svc = _import_service()
        self.svc._firebase_app = None  # 매 테스트 초기화

    def test_returns_existing_app_when_already_set(self):
        """이미 _firebase_app가 있으면 바로 반환"""
        mock_app = MagicMock(name="existing")
        self.svc._firebase_app = mock_app
        result = self.svc._get_firebase_app()
        assert result is mock_app

    def test_uses_existing_firebase_apps(self):
        """firebase_admin._apps에 앱이 있으면 get_app() 호출"""
        self.fb._apps = {"[DEFAULT]": MagicMock()}
        result = self.svc._get_firebase_app()
        assert result is not None
        self.fb.get_app.assert_called_once()

    def test_initializes_with_credential_file(self, tmp_path):
        """FIREBASE_CREDENTIALS_PATH 파일 있으면 Certificate 초기화"""
        self.fb._apps = {}
        cred_file = tmp_path / "creds.json"
        cred_file.write_text("{}")
        with patch.dict("os.environ", {"FIREBASE_CREDENTIALS_PATH": str(cred_file)}):
            result = self.svc._get_firebase_app()
        assert result is not None
        self.fb.credentials.Certificate.assert_called_once()
        self.fb.initialize_app.assert_called_once()

    def test_initializes_with_env_json(self):
        """파일 없고 FIREBASE_CREDENTIALS_JSON 환경변수 있으면 dict로 초기화"""
        import json
        self.fb._apps = {}
        cred_dict = {"type": "service_account", "project_id": "test"}
        with patch.dict("os.environ", {
            "FIREBASE_CREDENTIALS_PATH": "/nonexistent/path.json",
            "FIREBASE_CREDENTIALS_JSON": json.dumps(cred_dict),
        }):
            result = self.svc._get_firebase_app()
        assert result is not None

    def test_returns_none_when_no_credentials(self):
        """인증 정보 전혀 없으면 None 반환"""
        self.fb._apps = {}
        with patch.dict("os.environ", {}, clear=True):
            with patch("os.path.exists", return_value=False):
                result = self.svc._get_firebase_app()
        assert result is None

    def test_returns_none_on_import_error(self):
        """firebase_admin import 실패 시 None 반환"""
        # firebase_admin을 삭제해서 ImportError 유도
        del sys.modules["firebase_admin"]
        with patch.dict("os.environ", {}, clear=True):
            result = self.svc._get_firebase_app()
        # 복원
        _make_firebase_stub()
        assert result is None


# ════════════════════════════════════════════════════
# 2. send_push
# ════════════════════════════════════════════════════

class TestSendPush:

    def setup_method(self):
        self.fb, self.msg = _make_firebase_stub()
        self.svc = _import_service()
        self.svc._firebase_app = MagicMock(name="app")  # 앱 있는 상태

    def test_success_returns_message_id(self):
        self.msg.send.return_value = "projects/x/messages/abc"
        result = self.svc.send_push("token123", "제목", "본문")
        assert result["success"] is True
        assert result["message_id"] == "projects/x/messages/abc"
        assert result["error"] is None

    def test_success_with_data_and_image(self):
        result = self.svc.send_push(
            "tok", "T", "B", data={"key": "val"}, image_url="https://img.png"
        )
        assert result["success"] is True

    def test_firebase_not_initialized_returns_error(self):
        self.svc._firebase_app = None
        # credentials도 못 찾게 환경변수 비움
        with patch.dict("os.environ", {}, clear=True):
            with patch("os.path.exists", return_value=False):
                result = self.svc.send_push("tok", "T", "B")
        assert result["success"] is False
        assert "미초기화" in result["error"]

    def test_send_exception_returns_error(self):
        self.msg.send.side_effect = Exception("FCM 연결 실패")
        result = self.svc.send_push("tok", "T", "B")
        assert result["success"] is False
        assert "FCM 연결 실패" in result["error"]

    def test_message_id_none_on_failure(self):
        self.msg.send.side_effect = RuntimeError("timeout")
        result = self.svc.send_push("tok", "T", "B")
        assert result["message_id"] is None


# ════════════════════════════════════════════════════
# 3. send_topic_push
# ════════════════════════════════════════════════════

class TestSendTopicPush:

    def setup_method(self):
        self.fb, self.msg = _make_firebase_stub()
        self.svc = _import_service()
        self.svc._firebase_app = MagicMock(name="app")

    def test_success(self):
        self.msg.send.return_value = "projects/x/messages/topic-001"
        result = self.svc.send_topic_push("strategy_alert", "제목", "본문")
        assert result["success"] is True

    def test_success_with_data(self):
        result = self.svc.send_topic_push("all_users", "T", "B", data={"a": "1"})
        assert result["success"] is True
        assert result["error"] is None

    def test_firebase_not_initialized(self):
        self.svc._firebase_app = None
        with patch.dict("os.environ", {}, clear=True):
            with patch("os.path.exists", return_value=False):
                result = self.svc.send_topic_push("topic", "T", "B")
        assert result["success"] is False

    def test_exception_returns_error(self):
        self.msg.send.side_effect = Exception("topic error")
        result = self.svc.send_topic_push("topic", "T", "B")
        assert result["success"] is False
        assert "topic error" in result["error"]


# ════════════════════════════════════════════════════
# 4. send_batch_push
# ════════════════════════════════════════════════════

class TestSendBatchPush:

    def setup_method(self):
        self.fb, self.msg = _make_firebase_stub()
        self.svc = _import_service()
        self.svc._firebase_app = MagicMock(name="app")

    def test_empty_tokens_returns_zero(self):
        result = self.svc.send_batch_push([], "T", "B")
        assert result["success_count"] == 0
        assert result["failure_count"] == 0
        assert "비어" in result["error"]

    def test_firebase_not_initialized(self):
        self.svc._firebase_app = None
        with patch.dict("os.environ", {}, clear=True):
            with patch("os.path.exists", return_value=False):
                result = self.svc.send_batch_push(["tok1"], "T", "B")
        assert result["success_count"] == 0
        assert result["failure_count"] == 1

    def test_two_tokens_success(self):
        mock_resp1 = MagicMock(success=True, message_id="m1", exception=None)
        mock_resp2 = MagicMock(success=True, message_id="m2", exception=None)
        batch = MagicMock(success_count=2, failure_count=0, responses=[mock_resp1, mock_resp2])
        self.msg.send_each.return_value = batch

        result = self.svc.send_batch_push(["tok1", "tok2"], "T", "B")
        assert result["success_count"] == 2
        assert result["failure_count"] == 0
        assert result["error"] is None

    def test_partial_failure(self):
        mock_resp1 = MagicMock(success=True, message_id="m1", exception=None)
        mock_resp2 = MagicMock(success=False, message_id=None, exception=Exception("invalid token"))
        batch = MagicMock(success_count=1, failure_count=1, responses=[mock_resp1, mock_resp2])
        self.msg.send_each.return_value = batch

        result = self.svc.send_batch_push(["tok1", "tok2"], "T", "B")
        assert result["success_count"] == 1
        assert result["failure_count"] == 1

    def test_responses_list_populated(self):
        mock_resp = MagicMock(success=True, message_id="mid", exception=None)
        batch = MagicMock(success_count=1, failure_count=0, responses=[mock_resp])
        self.msg.send_each.return_value = batch

        result = self.svc.send_batch_push(["tok1"], "T", "B")
        assert len(result["responses"]) == 1
        assert result["responses"][0]["success"] is True

    def test_exception_returns_all_failure(self):
        self.msg.send_each.side_effect = Exception("network error")
        result = self.svc.send_batch_push(["tok1", "tok2"], "T", "B")
        assert result["success_count"] == 0
        assert result["failure_count"] == 2
        assert "network error" in result["error"]


# ════════════════════════════════════════════════════
# 5. subscribe_to_topic
# ════════════════════════════════════════════════════

class TestSubscribeToTopic:

    def setup_method(self):
        self.fb, self.msg = _make_firebase_stub()
        self.svc = _import_service()
        self.svc._firebase_app = MagicMock(name="app")

    def test_success(self):
        self.msg.subscribe_to_topic.return_value = MagicMock(
            success_count=3, failure_count=0
        )
        result = self.svc.subscribe_to_topic(["t1", "t2", "t3"], "strategy_alert")
        assert result["success"] is True
        assert result["success_count"] == 3
        assert result["error"] is None

    def test_firebase_not_initialized(self):
        self.svc._firebase_app = None
        with patch.dict("os.environ", {}, clear=True):
            with patch("os.path.exists", return_value=False):
                result = self.svc.subscribe_to_topic(["tok"], "topic")
        assert result["success"] is False

    def test_exception_returns_error(self):
        self.msg.subscribe_to_topic.side_effect = Exception("subscribe failed")
        result = self.svc.subscribe_to_topic(["tok"], "topic")
        assert result["success"] is False
        assert "subscribe failed" in result["error"]


# ════════════════════════════════════════════════════
# 6. unsubscribe_from_topic
# ════════════════════════════════════════════════════

class TestUnsubscribeFromTopic:

    def setup_method(self):
        self.fb, self.msg = _make_firebase_stub()
        self.svc = _import_service()
        self.svc._firebase_app = MagicMock(name="app")

    def test_success(self):
        self.msg.unsubscribe_from_topic.return_value = MagicMock(
            success_count=2, failure_count=0
        )
        result = self.svc.unsubscribe_from_topic(["t1", "t2"], "strategy_alert")
        assert result["success"] is True
        assert result["success_count"] == 2

    def test_firebase_not_initialized(self):
        self.svc._firebase_app = None
        with patch.dict("os.environ", {}, clear=True):
            with patch("os.path.exists", return_value=False):
                result = self.svc.unsubscribe_from_topic(["tok"], "topic")
        assert result["success"] is False

    def test_exception_returns_error(self):
        self.msg.unsubscribe_from_topic.side_effect = Exception("unsub failed")
        result = self.svc.unsubscribe_from_topic(["tok"], "topic")
        assert result["success"] is False
        assert "unsub failed" in result["error"]
