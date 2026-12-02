"""
test_cs_telegram_bot.py — CS 텔레그램 봇 단위 테스트

테스트 항목:
1. save_customer — 신규 고객 저장
2. save_customer — 기존 고객 정보 업데이트
3. save_message — 메시지 저장 반환값 검증
4. save_message — 고객 lastMessage 업데이트
5. save_message — is_from_customer=False 시 read=True
6. send_telegram_message — HTTP 200 → True 반환
7. send_telegram_message — HTTP 실패 → False 반환
8. send_telegram_message — 예외 발생 → False 반환
9. reply_to_customer — 메시지 저장 + 발송 동시 처리
10. broadcast_message — 텔레그램 채널 고객 전송 집계
11. broadcast_message — 특정 채널 필터링
12. get_customers — 고객 목록 반환
13. get_messages — 전체 메시지 반환
14. get_messages — user_id 필터링
15. mark_read — 읽음 처리 후 unread=0
16. has_greeted_today — 오늘 미발송 시 False
17. mark_greeted + has_greeted_today — 발송 기록 후 True
"""

import json
import pytest
from pathlib import Path
from unittest.mock import patch, MagicMock


# ─────────────────────────────────────────────────────────────────────────────
# Fixtures — 임시 파일 경로 격리
# ─────────────────────────────────────────────────────────────────────────────

@pytest.fixture(autouse=True)
def isolated_cs_files(tmp_path, monkeypatch):
    """각 테스트마다 독립된 임시 CS 데이터 파일 경로 사용"""
    import app.services.cs_telegram_bot as bot

    customers_file = tmp_path / "customers.json"
    messages_file = tmp_path / "messages.json"
    greeted_file = tmp_path / "greeted_today.json"

    monkeypatch.setattr(bot, "CUSTOMERS_FILE", customers_file)
    monkeypatch.setattr(bot, "MESSAGES_FILE", messages_file)
    monkeypatch.setattr(bot, "GREETED_FILE", greeted_file)

    yield {
        "customers": customers_file,
        "messages": messages_file,
        "greeted": greeted_file,
    }


# ─────────────────────────────────────────────────────────────────────────────
# 1~2. save_customer
# ─────────────────────────────────────────────────────────────────────────────

class TestSaveCustomer:
    def test_new_customer_added(self):
        """신규 고객이 리스트에 추가되어야 한다"""
        from app.services.cs_telegram_bot import save_customer
        result = save_customer("user_001", "홍길동")
        assert len(result) == 1
        assert result[0]["id"] == "user_001"
        assert result[0]["name"] == "홍길동"

    def test_existing_customer_updated(self):
        """기존 고객 정보가 업데이트되어야 한다"""
        from app.services.cs_telegram_bot import save_customer
        save_customer("user_001", "홍길동")
        result = save_customer("user_001", "홍길동(수정)")
        # 중복 추가 없이 1건만 있어야 한다
        assert len(result) == 1
        assert result[0]["name"] == "홍길동(수정)"

    def test_default_channel_is_telegram(self):
        """기본 채널은 telegram이어야 한다"""
        from app.services.cs_telegram_bot import save_customer
        result = save_customer("user_002", "김철수")
        assert result[0]["channel"] == "telegram"

    def test_initial_unread_is_zero(self):
        """신규 고객 unread는 0이어야 한다"""
        from app.services.cs_telegram_bot import save_customer
        result = save_customer("user_003", "이영희")
        assert result[0]["unread"] == 0


# ─────────────────────────────────────────────────────────────────────────────
# 3~5. save_message
# ─────────────────────────────────────────────────────────────────────────────

class TestSaveMessage:
    def test_returns_dict_with_content(self):
        """반환값은 content가 포함된 dict여야 한다"""
        from app.services.cs_telegram_bot import save_message
        result = save_message("user_001", "홍길동", "안녕하세요")
        assert isinstance(result, dict)
        assert result["content"] == "안녕하세요"
        assert result["userId"] == "user_001"

    def test_customer_last_message_updated(self):
        """메시지 저장 후 고객의 lastMessage가 업데이트되어야 한다"""
        from app.services.cs_telegram_bot import save_customer, save_message, get_customers
        save_customer("user_001", "홍길동")
        save_message("user_001", "홍길동", "테스트 메시지")
        customers = get_customers()
        customer = next(c for c in customers if c["id"] == "user_001")
        assert customer["lastMessage"] == "테스트 메시지"

    def test_admin_message_is_read(self):
        """어드민 발송 메시지는 read=True여야 한다"""
        from app.services.cs_telegram_bot import save_message
        result = save_message("user_001", "관리자", "답변드립니다", is_from_customer=False)
        assert result["read"] is True

    def test_customer_message_is_unread(self):
        """고객 수신 메시지는 read=False여야 한다"""
        from app.services.cs_telegram_bot import save_message
        result = save_message("user_001", "홍길동", "문의드립니다", is_from_customer=True)
        assert result["read"] is False

    def test_unread_count_increments(self):
        """고객 메시지 수신 시 unread 카운트가 증가해야 한다"""
        from app.services.cs_telegram_bot import save_customer, save_message, get_customers
        save_customer("user_001", "홍길동")
        save_message("user_001", "홍길동", "첫 번째 메시지", is_from_customer=True)
        save_message("user_001", "홍길동", "두 번째 메시지", is_from_customer=True)
        customers = get_customers()
        customer = next(c for c in customers if c["id"] == "user_001")
        assert customer["unread"] == 2


# ─────────────────────────────────────────────────────────────────────────────
# 6~8. send_telegram_message
# ─────────────────────────────────────────────────────────────────────────────

class TestSendTelegramMessage:
    def test_returns_true_on_http_200(self):
        """HTTP 200 응답 시 True를 반환해야 한다"""
        from app.services.cs_telegram_bot import send_telegram_message
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        with patch("httpx.post", return_value=mock_resp):
            result = send_telegram_message("123456", "테스트 메시지")
        assert result is True

    def test_returns_false_on_http_error(self):
        """HTTP 400 응답 시 False를 반환해야 한다"""
        from app.services.cs_telegram_bot import send_telegram_message
        mock_resp = MagicMock()
        mock_resp.status_code = 400
        with patch("httpx.post", return_value=mock_resp):
            result = send_telegram_message("123456", "테스트")
        assert result is False

    def test_returns_false_on_exception(self):
        """네트워크 예외 발생 시 False를 반환해야 한다"""
        from app.services.cs_telegram_bot import send_telegram_message
        with patch("httpx.post", side_effect=Exception("Connection refused")):
            result = send_telegram_message("123456", "테스트")
        assert result is False


# ─────────────────────────────────────────────────────────────────────────────
# 9. reply_to_customer
# ─────────────────────────────────────────────────────────────────────────────

class TestReplyToCustomer:
    def test_saves_message_and_sends(self):
        """메시지 저장 + 텔레그램 발송이 동시에 이루어져야 한다"""
        from app.services.cs_telegram_bot import reply_to_customer, get_messages
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        with patch("httpx.post", return_value=mock_resp):
            result = reply_to_customer("user_001", "안녕하세요")
        assert result is True
        messages = get_messages("user_001")
        assert len(messages) == 1
        assert messages[0]["content"] == "안녕하세요"
        assert messages[0]["isFromCustomer"] is False


# ─────────────────────────────────────────────────────────────────────────────
# 10~11. broadcast_message
# ─────────────────────────────────────────────────────────────────────────────

class TestBroadcastMessage:
    def test_broadcast_counts_sent(self):
        """브로드캐스트 후 sent 카운트가 고객 수와 같아야 한다"""
        from app.services.cs_telegram_bot import save_customer, broadcast_message
        save_customer("user_001", "홍길동", "telegram")
        save_customer("user_002", "김철수", "telegram")

        mock_resp = MagicMock()
        mock_resp.status_code = 200
        with patch("httpx.post", return_value=mock_resp):
            result = broadcast_message("공지사항입니다")

        assert result["sent"] == 2
        assert result["failed"] == 0
        assert result["total"] == 2

    def test_broadcast_channel_filter(self):
        """채널 필터 적용 시 해당 채널 고객에게만 발송해야 한다"""
        from app.services.cs_telegram_bot import save_customer, broadcast_message
        save_customer("user_001", "홍길동", "telegram")
        save_customer("user_002", "김철수", "navertalk")

        mock_resp = MagicMock()
        mock_resp.status_code = 200
        with patch("httpx.post", return_value=mock_resp):
            # navertalk 전용 브로드캐스트 (실제 navertalk 설정 없어도 failed 처리됨)
            result = broadcast_message("네이버 공지", channel="telegram")

        # telegram 채널 1명만 전송 시도
        assert result["total"] == 1


# ─────────────────────────────────────────────────────────────────────────────
# 12~14. get_customers / get_messages
# ─────────────────────────────────────────────────────────────────────────────

class TestGetData:
    def test_get_customers_empty(self):
        """고객 없을 때 빈 리스트 반환"""
        from app.services.cs_telegram_bot import get_customers
        assert get_customers() == []

    def test_get_messages_all(self):
        """전체 메시지 반환"""
        from app.services.cs_telegram_bot import save_message, get_messages
        save_message("u1", "A", "msg1")
        save_message("u2", "B", "msg2")
        messages = get_messages()
        assert len(messages) == 2

    def test_get_messages_filtered_by_user_id(self):
        """user_id 필터링 시 해당 사용자 메시지만 반환"""
        from app.services.cs_telegram_bot import save_message, get_messages
        save_message("u1", "A", "msg1")
        save_message("u2", "B", "msg2")
        messages = get_messages("u1")
        assert len(messages) == 1
        assert messages[0]["userId"] == "u1"


# ─────────────────────────────────────────────────────────────────────────────
# 15. mark_read
# ─────────────────────────────────────────────────────────────────────────────

class TestMarkRead:
    def test_unread_reset_to_zero(self):
        """mark_read 후 고객 unread=0이어야 한다"""
        from app.services.cs_telegram_bot import save_customer, save_message, mark_read, get_customers
        save_customer("user_001", "홍길동")
        save_message("user_001", "홍길동", "문의1", is_from_customer=True)
        save_message("user_001", "홍길동", "문의2", is_from_customer=True)

        mark_read("user_001")
        customers = get_customers()
        customer = next(c for c in customers if c["id"] == "user_001")
        assert customer["unread"] == 0

    def test_messages_marked_as_read(self):
        """mark_read 후 해당 사용자 메시지 read=True여야 한다"""
        from app.services.cs_telegram_bot import save_message, mark_read, get_messages
        save_message("user_001", "홍길동", "문의1", is_from_customer=True)
        mark_read("user_001")
        messages = get_messages("user_001")
        assert all(m["read"] is True for m in messages)


# ─────────────────────────────────────────────────────────────────────────────
# 16~17. has_greeted_today / mark_greeted
# ─────────────────────────────────────────────────────────────────────────────

class TestGreetingLogic:
    def test_not_greeted_returns_false(self):
        """오늘 미발송 시 False 반환"""
        from app.services.cs_telegram_bot import has_greeted_today
        assert has_greeted_today("user_001") is False

    def test_greeted_today_returns_true(self):
        """mark_greeted 후 has_greeted_today는 True 반환"""
        from app.services.cs_telegram_bot import has_greeted_today, mark_greeted
        mark_greeted("user_001")
        assert has_greeted_today("user_001") is True

    def test_greeted_other_user_not_affected(self):
        """A 사용자 기록이 B 사용자에게 영향 없어야 한다"""
        from app.services.cs_telegram_bot import has_greeted_today, mark_greeted
        mark_greeted("user_001")
        assert has_greeted_today("user_002") is False


# ─────────────────────────────────────────────────────────────────────────────
# 18. send_navertalk_broadcast
# ─────────────────────────────────────────────────────────────────────────────

class TestNavertalkBroadcast:
    def test_broadcast_returns_dict(self, monkeypatch, tmp_path):
        """send_navertalk_broadcast 결과가 dict 타입이어야 한다"""
        from app.services.cs_telegram_bot import send_navertalk_broadcast
        import app.services.cs_telegram_bot as bot_module

        # 고객 데이터 mock
        fake_customers = [
            {"id": "user_nv1", "name": "고객A", "channel": "navertalk"},
            {"id": "user_nv2", "name": "고객B", "channel": "navertalk"},
        ]
        monkeypatch.setattr(bot_module, "_load_json", lambda p: fake_customers if "customers" in str(p) else [])
        monkeypatch.setattr(bot_module, "_save_json", lambda p, d: None)
        monkeypatch.setattr(bot_module, "send_navertalk_message", lambda uid, text: True)

        result = send_navertalk_broadcast("안녕하세요 알파시스템입니다")
        assert isinstance(result, dict)
        assert "sent" in result
        assert "failed" in result
        assert "total" in result

    def test_broadcast_sent_count(self, monkeypatch, tmp_path):
        """2명에게 발송 시 sent=2여야 한다"""
        from app.services.cs_telegram_bot import send_navertalk_broadcast
        import app.services.cs_telegram_bot as bot_module

        fake_customers = [
            {"id": "user_nv1", "name": "고객A", "channel": "navertalk"},
            {"id": "user_nv2", "name": "고객B", "channel": "navertalk"},
        ]
        monkeypatch.setattr(bot_module, "_load_json", lambda p: fake_customers if "customers" in str(p) else [])
        monkeypatch.setattr(bot_module, "_save_json", lambda p, d: None)
        monkeypatch.setattr(bot_module, "send_navertalk_message", lambda uid, text: True)

        result = send_navertalk_broadcast("테스트 메시지", user_ids=["user_nv1", "user_nv2"])
        assert result["sent"] == 2
        assert result["failed"] == 0

    def test_broadcast_with_failure(self, monkeypatch, tmp_path):
        """발송 실패 시 failed 카운트 증가"""
        from app.services.cs_telegram_bot import send_navertalk_broadcast
        import app.services.cs_telegram_bot as bot_module

        monkeypatch.setattr(bot_module, "_load_json", lambda p: [])
        monkeypatch.setattr(bot_module, "_save_json", lambda p, d: None)
        monkeypatch.setattr(bot_module, "send_navertalk_message", lambda uid, text: False)

        result = send_navertalk_broadcast("실패 테스트", user_ids=["bad_user"])
        assert result["failed"] == 1
        assert result["sent"] == 0

    def test_broadcast_no_navertalk_customers_when_empty(self, monkeypatch):
        """navertalk 고객 없을 때 total=0"""
        from app.services.cs_telegram_bot import send_navertalk_broadcast
        import app.services.cs_telegram_bot as bot_module

        monkeypatch.setattr(bot_module, "_load_json", lambda p: [])
        monkeypatch.setattr(bot_module, "_save_json", lambda p, d: None)

        result = send_navertalk_broadcast("빈 목록 테스트")
        assert result["total"] == 0
        assert result["sent"] == 0
