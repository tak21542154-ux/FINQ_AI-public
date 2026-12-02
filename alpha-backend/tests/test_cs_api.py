"""
CS API 라우터 단위 테스트 (test_cs_api.py)

테스트 항목:
1. GET /api/cs/customers — 고객 목록 반환
2. GET /api/cs/messages — 전체 메시지 반환
3. GET /api/cs/messages?user_id=... — 특정 유저 메시지 필터
4. POST /api/cs/reply — 답변 발송 성공
5. POST /api/cs/reply — 답변 발송 실패 (서비스 반환 False)
6. POST /api/cs/broadcast — 전체 채널 브로드캐스트
7. POST /api/cs/read/{user_id} — 읽음 처리
8. POST /api/cs/webhook/telegram — 빈 message → ok:True 즉시 반환
9. POST /api/cs/webhook/telegram — 텍스트 없음 → ok:True
10. POST /api/cs/webhook/telegram — 정상 메시지 → 저장+알림 호출
11. POST /api/cs/webhook/navertalk — send 이벤트 (첫 인사 없음)
12. POST /api/cs/webhook/navertalk — send 이벤트 (첫 인사 있음)
13. POST /api/cs/webhook/navertalk — open 이벤트
14. POST /api/cs/webhook/navertalk — 알 수 없는 이벤트
15. POST /api/cs/ai/report — 리포트 저장
16. GET /api/cs/ai/report — 리포트 없을 때 기본값
17. GET /api/cs/ai/report — 저장 후 최신 리포트 반환
"""

from unittest.mock import patch, MagicMock

import pytest
from fastapi.testclient import TestClient


# ──────────────────────────────────────────────────────────────────────────────
# 픽스처 — TestClient (전체 라우터 마운트)
# ──────────────────────────────────────────────────────────────────────────────

@pytest.fixture()
def client():
    """테스트용 FastAPI 앱 — cs 라우터만 마운트"""
    from fastapi import FastAPI
    from app.api.routes.cs import router

    app = FastAPI()
    app.include_router(router)
    # 보안 하드닝(2026-07)으로 cs 라우트가 get_current_admin 필수 → 로컬 앱에 테스트 관리자 override.
    from app.api.deps import get_current_admin, get_current_user
    from app.models.models import User
    _admin = User()
    _admin.id = 1
    _admin.username = "admintest"
    _admin.is_admin = True
    app.dependency_overrides[get_current_admin] = lambda: _admin
    app.dependency_overrides[get_current_user] = lambda: _admin
    return TestClient(app, raise_server_exceptions=True)


# ──────────────────────────────────────────────────────────────────────────────
# 1. GET /api/cs/customers
# ──────────────────────────────────────────────────────────────────────────────

class TestListCustomers:
    def test_returns_list(self, client):
        sample = [{"user_id": "u1", "name": "홍길동", "channel": "telegram"}]
        with patch("app.api.routes.cs.get_customers", return_value=sample):
            resp = client.get("/api/cs/customers")
        assert resp.status_code == 200
        data = resp.json()
        assert isinstance(data, list)
        assert data[0]["user_id"] == "u1"

    def test_empty_list(self, client):
        with patch("app.api.routes.cs.get_customers", return_value=[]):
            resp = client.get("/api/cs/customers")
        assert resp.status_code == 200
        assert resp.json() == []


# ──────────────────────────────────────────────────────────────────────────────
# 2~3. GET /api/cs/messages
# ──────────────────────────────────────────────────────────────────────────────

class TestListMessages:
    def test_all_messages(self, client):
        msgs = [{"user_id": "u1", "text": "안녕", "channel": "telegram"}]
        with patch("app.api.routes.cs.get_messages", return_value=msgs) as m:
            resp = client.get("/api/cs/messages")
        assert resp.status_code == 200
        m.assert_called_once_with(None)
        assert resp.json()[0]["text"] == "안녕"

    def test_filtered_messages(self, client):
        with patch("app.api.routes.cs.get_messages", return_value=[]) as m:
            resp = client.get("/api/cs/messages?user_id=u42")
        assert resp.status_code == 200
        m.assert_called_once_with("u42")


# ──────────────────────────────────────────────────────────────────────────────
# 4~5. POST /api/cs/reply
# ──────────────────────────────────────────────────────────────────────────────

class TestSendReply:
    def test_reply_success(self, client):
        with patch("app.api.routes.cs.reply_to_customer", return_value=True):
            resp = client.post("/api/cs/reply", json={"user_id": "u1", "message": "확인했습니다."})
        assert resp.status_code == 200
        assert resp.json() == {"ok": True}

    def test_reply_failure(self, client):
        with patch("app.api.routes.cs.reply_to_customer", return_value=False):
            resp = client.post("/api/cs/reply", json={"user_id": "u1", "message": "실패 케이스"})
        assert resp.status_code == 200
        assert resp.json() == {"ok": False}


# ──────────────────────────────────────────────────────────────────────────────
# 6. POST /api/cs/broadcast
# ──────────────────────────────────────────────────────────────────────────────

class TestBroadcast:
    def test_broadcast_all(self, client):
        result = {"sent": 10, "failed": 0}
        with patch("app.api.routes.cs.broadcast_message", return_value=result):
            resp = client.post("/api/cs/broadcast", json={"message": "공지사항", "channel": "all"})
        assert resp.status_code == 200
        data = resp.json()
        assert data["sent"] == 10

    def test_broadcast_default_channel(self, client):
        with patch("app.api.routes.cs.broadcast_message", return_value={"sent": 0, "failed": 0}) as m:
            client.post("/api/cs/broadcast", json={"message": "테스트"})
        m.assert_called_once_with("테스트", "all")


# ──────────────────────────────────────────────────────────────────────────────
# 7. POST /api/cs/read/{user_id}
# ──────────────────────────────────────────────────────────────────────────────

class TestReadMessages:
    def test_mark_read(self, client):
        with patch("app.api.routes.cs.mark_read") as m:
            resp = client.post("/api/cs/read/u99")
        assert resp.status_code == 200
        assert resp.json() == {"ok": True}
        m.assert_called_once_with("u99")


# ──────────────────────────────────────────────────────────────────────────────
# 8~10. POST /api/cs/webhook/telegram
# ──────────────────────────────────────────────────────────────────────────────

class TestTelegramWebhook:
    def test_empty_message_returns_ok(self, client):
        resp = client.post("/api/cs/webhook/telegram", json={"update_id": 1})
        assert resp.status_code == 200
        assert resp.json() == {"ok": True}

    def test_no_text_returns_ok(self, client):
        update = {"message": {"from": {"id": 123, "first_name": "홍"}, "text": ""}}
        resp = client.post("/api/cs/webhook/telegram", json=update)
        assert resp.status_code == 200
        assert resp.json() == {"ok": True}

    def test_normal_message_calls_services(self, client):
        update = {
            "message": {
                "from": {"id": 777, "first_name": "김", "last_name": "철수"},
                "text": "문의드립니다"
            }
        }
        with patch("app.api.routes.cs.save_customer") as sc, \
             patch("app.api.routes.cs.save_message") as sm, \
             patch("app.api.routes.cs.notify_admin_new_message") as na:
            resp = client.post("/api/cs/webhook/telegram", json=update)
        assert resp.status_code == 200
        assert resp.json() == {"ok": True}
        sc.assert_called_once_with("777", "김 철수", "telegram")
        sm.assert_called_once()
        na.assert_called_once()


# ──────────────────────────────────────────────────────────────────────────────
# 11~14. POST /api/cs/webhook/navertalk
# ──────────────────────────────────────────────────────────────────────────────

class TestNavertalkWebhook:
    _BOT_MOD = "app.services.cs_telegram_bot"

    def test_send_event_already_greeted(self, client):
        """이미 인사한 경우 — 환영 메시지 없이 result:success 반환"""
        event = {"event": "send", "user": "nv_001", "textContent": {"text": "질문이요"}}
        with patch(f"{self._BOT_MOD}.get_naver_nickname", return_value="이영희"), \
             patch("app.api.routes.cs.save_customer"), \
             patch("app.api.routes.cs.save_message"), \
             patch("app.api.routes.cs.notify_admin_new_message"), \
             patch(f"{self._BOT_MOD}.has_greeted_today", return_value=True), \
             patch(f"{self._BOT_MOD}.mark_greeted"):
            resp = client.post("/api/cs/webhook/navertalk", json=event)
        assert resp.status_code == 200
        data = resp.json()
        assert data.get("result") == "success"
        assert "textContent" not in data

    def test_send_event_first_message_sends_greeting(self, client):
        """첫 메시지 — 환영 인사 textContent 포함 반환"""
        event = {"event": "send", "user": "nv_002", "textContent": {"text": "안녕하세요"}}
        with patch(f"{self._BOT_MOD}.get_naver_nickname", return_value="이영희"), \
             patch("app.api.routes.cs.save_customer"), \
             patch("app.api.routes.cs.save_message"), \
             patch("app.api.routes.cs.notify_admin_new_message"), \
             patch(f"{self._BOT_MOD}.has_greeted_today", return_value=False), \
             patch(f"{self._BOT_MOD}.mark_greeted"):
            resp = client.post("/api/cs/webhook/navertalk", json=event)
        assert resp.status_code == 200
        data = resp.json()
        assert "textContent" in data
        assert "이영희" in data["textContent"]["text"]

    def test_open_event_saves_customer(self, client):
        """open 이벤트 — 고객 저장 호출"""
        event = {"event": "open", "user": "nv_003"}
        sc_mock = MagicMock()
        with patch(f"{self._BOT_MOD}.get_naver_nickname", return_value="박민수"), \
             patch("app.api.routes.cs.save_customer", sc_mock):
            resp = client.post("/api/cs/webhook/navertalk", json=event)
        assert resp.status_code == 200
        sc_mock.assert_called_once_with("nv_003", "박민수", "navertalk")

    def test_unknown_event_returns_success(self, client):
        """알 수 없는 이벤트 — result:success 반환"""
        event = {"event": "leave", "user": "nv_004"}
        resp = client.post("/api/cs/webhook/navertalk", json=event)
        assert resp.status_code == 200
        assert resp.json().get("result") == "success"


# ──────────────────────────────────────────────────────────────────────────────
# 15~17. POST+GET /api/cs/ai/report
# ──────────────────────────────────────────────────────────────────────────────

class TestAiReport:
    def test_get_report_default_when_empty(self, client):
        # 모듈의 _ai_reports 를 직접 비우기
        import app.api.routes.cs as cs_mod
        original = cs_mod._ai_reports.copy()
        cs_mod._ai_reports.clear()
        try:
            resp = client.get("/api/cs/ai/report")
            assert resp.status_code == 200
            data = resp.json()
            assert "signals" in data
            assert "market" in data
        finally:
            cs_mod._ai_reports.update(original)

    def test_save_and_get_report(self, client):
        import app.api.routes.cs as cs_mod
        cs_mod._ai_reports.clear()
        payload = {"date": "2026-03-29", "signals": [{"ticker": "005930", "score": 0.9}], "market": {"trend": "up"}}
        resp_post = client.post("/api/cs/ai/report", json=payload)
        assert resp_post.status_code == 200
        assert resp_post.json()["ok"] is True

        resp_get = client.get("/api/cs/ai/report")
        assert resp_get.status_code == 200
        data = resp_get.json()
        assert data["date"] == "2026-03-29"
        assert data["signals"][0]["ticker"] == "005930"

    def test_save_report_returns_date(self, client):
        payload = {"date": "2026-03-29", "signals": [], "market": {}}
        resp = client.post("/api/cs/ai/report", json=payload)
        assert resp.status_code == 200
        assert resp.json()["date"] == "2026-03-29"
