"""인증번호·재설정 코드가 서버 로그로 새지 않는지 회귀 고정 (보안).

발견한 결함 — **로그 열람 권한만으로 임의 계정 탈취가 가능했다.**

① `app/services/sms_service.send_sms`
   provider(알리고·SENS·CoolSMS)가 하나도 설정되지 않으면 mock 경로를 타는데,
   그 경로가 **SMS 본문을 그대로** 로그에 남겼다:
       logger.info("[sms] MOCK ... → %s : %s", to, message)
   본문에는 인증번호가 들어간다 —
       auth.py:        "[핀큐AI] 인증번호 {code} · 5분 내 입력하세요."
       password_reset: 비밀번호 재설정 코드
   ★SMS 키 미설정은 알려진 미해결 블로커★ 이므로 이 경로는 상시 활성이었다.
   수신번호도 평문으로 남았다.

② `app/api/routes/password_reset._send_reset_email`
   SendGrid·SMTP 가 둘 다 미설정이면 mock 경로에서
       "MOCK — {email} 에게 발송할 비밀번호 재설정 코드: {code}"
   를 남겼다.

수정: 기본값은 **내용 미기록**. 로컬 개발에서만 `ALPHA_LOG_AUTH_CODES=1` 로 켠다.
수신번호는 항상 마스킹한다.
"""

import logging

import pytest

from app.services import sms_service


@pytest.fixture(autouse=True)
def _no_providers(monkeypatch):
    """provider 미설정 상태를 강제 — mock 경로를 타게 한다."""
    for var in (
        "ALIGO_API_KEY", "ALIGO_USER_ID", "ALIGO_SENDER",
        "NCP_ACCESS_KEY", "NCP_SECRET_KEY", "NCP_SMS_SERVICE_ID", "NCP_SMS_SENDER",
        "COOLSMS_API_KEY", "COOLSMS_API_SECRET", "COOLSMS_SENDER",
        "ALPHA_LOG_AUTH_CODES",
    ):
        monkeypatch.delenv(var, raising=False)


class TestSmsMockDoesNotLeakCode:
    def test_message_body_not_logged_by_default(self, caplog):
        """★핵심★ 인증번호가 포함된 본문이 기본적으로 로그에 남으면 안 된다."""
        caplog.set_level(logging.INFO)
        result = sms_service.send_sms("010-1234-5678", "[핀큐AI] 인증번호 428913 · 5분 내 입력하세요.")

        assert result == "mock"
        text = caplog.text
        assert "428913" not in text, "인증번호가 로그에 남았다"
        assert "인증번호 428913" not in text

    def test_mock_is_still_reported_honestly(self, caplog):
        """§178: 발송이 일어나지 않았다는 사실 자체는 계속 기록한다."""
        caplog.set_level(logging.INFO)
        sms_service.send_sms("01012345678", "[핀큐AI] 인증번호 111111")
        assert "MOCK" in caplog.text
        assert "실발송 아님" in caplog.text

    def test_phone_number_is_masked(self, caplog):
        caplog.set_level(logging.INFO)
        sms_service.send_sms("01012345678", "본문")
        assert "01012345678" not in caplog.text
        assert "010" in caplog.text  # 앞자리는 식별용으로 남긴다

    def test_opt_in_flag_enables_body_for_local_dev(self, caplog, monkeypatch):
        """로컬 개발 편의는 명시적 opt-in 으로만 열린다."""
        monkeypatch.setenv("ALPHA_LOG_AUTH_CODES", "1")
        caplog.set_level(logging.INFO)
        sms_service.send_sms("01012345678", "[핀큐AI] 인증번호 999888")
        assert "999888" in caplog.text

    def test_flag_is_off_unless_explicitly_truthy(self, caplog, monkeypatch):
        """오타·빈값으로 켜지지 않는다."""
        for val in ("", "0", "false", "no", "  "):
            monkeypatch.setenv("ALPHA_LOG_AUTH_CODES", val)
            caplog.clear()
            caplog.set_level(logging.INFO)
            sms_service.send_sms("01012345678", "[핀큐AI] 인증번호 777666")
            assert "777666" not in caplog.text, f"ALPHA_LOG_AUTH_CODES={val!r} 로 켜지면 안 된다"


class TestPhoneMasking:
    def test_typical_number(self):
        got = sms_service._mask_phone("01012345678")
        assert got.startswith("010")
        assert got.endswith("78")
        assert "1234" not in got
        assert len(got) == len("01012345678")

    def test_short_value_mostly_masked(self):
        assert sms_service._mask_phone("12345") == "1****"

    def test_empty_passthrough(self):
        assert sms_service._mask_phone("") == ""


class TestPasswordResetMockDoesNotLeakCode:
    def _send(self, monkeypatch, caplog, code="654321"):
        from app.api.routes import password_reset as pr

        monkeypatch.delenv("SENDGRID_API_KEY", raising=False)
        monkeypatch.delenv("SMTP_HOST", raising=False)
        caplog.set_level(logging.INFO)
        return pr._send_reset_email("victim@example.com", "홍길동", code)

    def test_code_not_logged_by_default(self, monkeypatch, caplog):
        """★핵심★ 재설정 코드가 로그에 남으면 계정 탈취로 이어진다."""
        monkeypatch.delenv("ALPHA_LOG_AUTH_CODES", raising=False)
        result = self._send(monkeypatch, caplog)
        assert result == "mock"
        assert "654321" not in caplog.text

    def test_mock_is_still_reported_honestly(self, monkeypatch, caplog):
        monkeypatch.delenv("ALPHA_LOG_AUTH_CODES", raising=False)
        self._send(monkeypatch, caplog)
        assert "MOCK" in caplog.text

    def test_opt_in_flag_enables_code_for_local_dev(self, monkeypatch, caplog):
        monkeypatch.setenv("ALPHA_LOG_AUTH_CODES", "1")
        self._send(monkeypatch, caplog, code="123123")
        assert "123123" in caplog.text
