"""
test_telegram_alert.py — telegram_alert.py 단위 테스트
Mock HTTP 완전 격리 — 실제 텔레그램 API 호출 없음
"""
import pytest
from unittest.mock import patch, MagicMock
import httpx


# ─────────────────────────────────────────
# 1. send_telegram_alert
# ─────────────────────────────────────────

class TestSendTelegramAlert:
    def test_returns_false_when_no_token(self, monkeypatch):
        """BOT_TOKEN 미설정 시 False 반환.

        _get_token() 은 모듈 변수(TELEGRAM_BOT_TOKEN)가 비면 os.environ 로 폴백한다.
        운영 .env 가 main import 시 os.environ 에 실토큰을 주입하므로, 이 테스트를
        결정적으로 만들려면 모듈 변수와 환경변수를 모두 비워야 한다(격리 문제, 제품 버그 아님).
        """
        import app.services.telegram_alert as ta
        monkeypatch.setattr(ta, "TELEGRAM_BOT_TOKEN", "")
        monkeypatch.delenv("TELEGRAM_BOT_TOKEN", raising=False)
        result = ta.send_telegram_alert("test")
        assert result is False

    def test_returns_true_on_success(self):
        """정상 발송 시 True 반환"""
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()

        with patch("app.services.telegram_alert.TELEGRAM_BOT_TOKEN", "fake-token"):
            with patch("httpx.post", return_value=mock_resp) as mock_post:
                import app.services.telegram_alert as ta
                result = ta.send_telegram_alert("hello")

        assert result is True

    def test_posts_to_correct_url(self):
        """올바른 텔레그램 API URL로 POST"""
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()

        with patch("app.services.telegram_alert.TELEGRAM_BOT_TOKEN", "mytoken"):
            with patch("httpx.post", return_value=mock_resp) as mock_post:
                import app.services.telegram_alert as ta
                ta.send_telegram_alert("msg")
                call_args = mock_post.call_args
                assert "mytoken" in call_args[0][0]
                assert "sendMessage" in call_args[0][0]

    def test_sends_correct_payload(self):
        """payload에 chat_id, text, parse_mode 포함"""
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()

        with patch("app.services.telegram_alert.TELEGRAM_BOT_TOKEN", "tok"):
            with patch("httpx.post", return_value=mock_resp) as mock_post:
                import app.services.telegram_alert as ta
                ta.send_telegram_alert("test message")
                payload = mock_post.call_args[1]["json"]
                assert payload["chat_id"] == "545308521"
                assert payload["text"] == "test message"
                assert payload["parse_mode"] == "HTML"

    def test_returns_false_on_http_error(self):
        """HTTP 오류 발생 시 False 반환"""
        with patch("app.services.telegram_alert.TELEGRAM_BOT_TOKEN", "tok"):
            with patch("httpx.post", side_effect=httpx.HTTPError("connection failed")):
                import app.services.telegram_alert as ta
                result = ta.send_telegram_alert("msg")
        assert result is False

    def test_returns_false_on_raise_for_status(self):
        """raise_for_status 예외 시 False 반환"""
        mock_resp = MagicMock()
        mock_resp.raise_for_status.side_effect = httpx.HTTPStatusError(
            "4xx", request=MagicMock(), response=MagicMock()
        )
        with patch("app.services.telegram_alert.TELEGRAM_BOT_TOKEN", "tok"):
            with patch("httpx.post", return_value=mock_resp):
                import app.services.telegram_alert as ta
                result = ta.send_telegram_alert("msg")
        assert result is False

    def test_disable_web_page_preview(self):
        """disable_web_page_preview=True 확인"""
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        with patch("app.services.telegram_alert.TELEGRAM_BOT_TOKEN", "tok"):
            with patch("httpx.post", return_value=mock_resp) as mock_post:
                import app.services.telegram_alert as ta
                ta.send_telegram_alert("url test")
                payload = mock_post.call_args[1]["json"]
                assert payload["disable_web_page_preview"] is True

    def test_timeout_is_set(self):
        """timeout=8 설정 확인"""
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        with patch("app.services.telegram_alert.TELEGRAM_BOT_TOKEN", "tok"):
            with patch("httpx.post", return_value=mock_resp) as mock_post:
                import app.services.telegram_alert as ta
                ta.send_telegram_alert("timeout test")
                assert mock_post.call_args[1]["timeout"] == 8


# ─────────────────────────────────────────
# 2. send_trial_alert
# ─────────────────────────────────────────

class TestSendTrialAlert:
    def _mock_send(self, monkeypatch, return_value=True):
        import app.services.telegram_alert as ta
        mock = MagicMock(return_value=return_value)
        monkeypatch.setattr(ta, "send_telegram_alert", mock)
        return mock

    def test_returns_true_on_success(self, monkeypatch):
        """정상 발송 시 True"""
        import app.services.telegram_alert as ta
        mock = self._mock_send(monkeypatch, True)
        result = ta.send_trial_alert("홍길동", "010-1234-5678", "1000만원", "키움")
        assert result is True

    def test_returns_false_on_failure(self, monkeypatch):
        """발송 실패 시 False"""
        import app.services.telegram_alert as ta
        mock = self._mock_send(monkeypatch, False)
        result = ta.send_trial_alert("홍길동", "010-1234-5678", "1000만원", "키움")
        assert result is False

    def test_message_contains_name(self, monkeypatch):
        """메시지에 이름 포함"""
        import app.services.telegram_alert as ta
        mock = self._mock_send(monkeypatch)
        ta.send_trial_alert("김철수", "010-0000-0000", "500만원", "NH")
        msg = mock.call_args[0][0]
        assert "김철수" in msg

    def test_message_contains_phone(self, monkeypatch):
        """메시지에 전화번호 포함"""
        import app.services.telegram_alert as ta
        mock = self._mock_send(monkeypatch)
        ta.send_trial_alert("이영희", "010-9999-8888", "200만원", "삼성")
        msg = mock.call_args[0][0]
        assert "010-9999-8888" in msg

    def test_message_contains_broker(self, monkeypatch):
        """메시지에 증권사 포함"""
        import app.services.telegram_alert as ta
        mock = self._mock_send(monkeypatch)
        ta.send_trial_alert("테스트", "010-0000-0000", "100만원", "미래에셋")
        msg = mock.call_args[0][0]
        assert "미래에셋" in msg

    def test_message_contains_investment(self, monkeypatch):
        """메시지에 투자금 포함"""
        import app.services.telegram_alert as ta
        mock = self._mock_send(monkeypatch)
        ta.send_trial_alert("abc", "010-0000-0000", "3000만원", "한투")
        msg = mock.call_args[0][0]
        assert "3000만원" in msg

    def test_message_contains_trial_keyword(self, monkeypatch):
        """'무료체험' 키워드 포함"""
        import app.services.telegram_alert as ta
        mock = self._mock_send(monkeypatch)
        ta.send_trial_alert("a", "b", "c", "d")
        msg = mock.call_args[0][0]
        assert "무료체험" in msg


# ─────────────────────────────────────────
# 3. send_consult_alert
# ─────────────────────────────────────────

class TestSendConsultAlert:
    def _mock_send(self, monkeypatch, return_value=True):
        import app.services.telegram_alert as ta
        mock = MagicMock(return_value=return_value)
        monkeypatch.setattr(ta, "send_telegram_alert", mock)
        return mock

    def test_returns_true_on_success(self, monkeypatch):
        """정상 발송 시 True"""
        import app.services.telegram_alert as ta
        mock = self._mock_send(monkeypatch, True)
        result = ta.send_consult_alert("박민수", "010-1111-2222", "문의합니다")
        assert result is True

    def test_returns_false_on_failure(self, monkeypatch):
        """발송 실패 시 False"""
        import app.services.telegram_alert as ta
        mock = self._mock_send(monkeypatch, False)
        result = ta.send_consult_alert("박민수", "010-1111-2222", "문의합니다")
        assert result is False

    def test_message_contains_name(self, monkeypatch):
        """메시지에 이름 포함"""
        import app.services.telegram_alert as ta
        mock = self._mock_send(monkeypatch)
        ta.send_consult_alert("정수진", "010-0000-0000", "질문이 있습니다")
        msg = mock.call_args[0][0]
        assert "정수진" in msg

    def test_message_contains_phone(self, monkeypatch):
        """메시지에 전화번호 포함"""
        import app.services.telegram_alert as ta
        mock = self._mock_send(monkeypatch)
        ta.send_consult_alert("a", "010-5555-6666", "질문")
        msg = mock.call_args[0][0]
        assert "010-5555-6666" in msg

    def test_message_truncates_long_content(self, monkeypatch):
        """200자 초과 메시지 자동 truncate"""
        import app.services.telegram_alert as ta
        mock = self._mock_send(monkeypatch)
        long_msg = "A" * 300
        ta.send_consult_alert("a", "b", long_msg)
        msg = mock.call_args[0][0]
        assert "..." in msg
        assert "A" * 201 not in msg

    def test_message_not_truncated_under_200(self, monkeypatch):
        """200자 이하 메시지는 그대로"""
        import app.services.telegram_alert as ta
        mock = self._mock_send(monkeypatch)
        short_msg = "B" * 50
        ta.send_consult_alert("a", "b", short_msg)
        msg = mock.call_args[0][0]
        # '...' 없이 전체 메시지 포함
        assert "B" * 50 in msg

    def test_message_contains_consult_keyword(self, monkeypatch):
        """'상담' 키워드 포함"""
        import app.services.telegram_alert as ta
        mock = self._mock_send(monkeypatch)
        ta.send_consult_alert("a", "b", "c")
        msg = mock.call_args[0][0]
        assert "상담" in msg
