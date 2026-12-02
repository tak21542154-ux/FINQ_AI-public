"""
test_notification_service.py — 알림 서비스 단위 테스트

테스트 항목:
1. _welcome_template — 필수 키워드 포함 여부
2. _expiry_warning_template — days_left 1일: urgency_color=#e53935
3. _expiry_warning_template — days_left 3일: urgency_color=#fb8c00
4. _expired_template — full_name 포함 여부
5. send_welcome_notification — sendgrid 성공 시 welcome_sent=True
6. send_welcome_notification — sendgrid 실패 시 welcome_sent 업데이트 안 함
7. send_expiry_warning — D-3: d3_notified=True
8. send_expiry_warning — D-1: d1_notified=True
9. send_expiry_notification — 성공 시 expired_notified=True
10. send_expiry_notification — sendgrid 실패 시 expired_notified 업데이트 안 함
"""

from unittest.mock import MagicMock, patch

from app.services.customer_links import DOWNLOAD_URL, RENEW_URL, UPGRADE_URL


# ──────────────────────────────────────────────────────────
# 템플릿 함수 테스트
# ──────────────────────────────────────────────────────────

class TestWelcomeTemplate:
    def test_contains_full_name(self):
        from app.services.notification_service import _welcome_template
        html = _welcome_template("홍길동", "KEY-001", "키움", "2026-04-10")
        assert "홍길동" in html

    def test_contains_license_key(self):
        from app.services.notification_service import _welcome_template
        html = _welcome_template("홍길동", "KEY-001", "키움", "2026-04-10")
        assert "KEY-001" in html

    def test_contains_broker(self):
        from app.services.notification_service import _welcome_template
        html = _welcome_template("홍길동", "KEY-001", "키움", "2026-04-10")
        assert "키움" in html

    def test_contains_trial_end(self):
        from app.services.notification_service import _welcome_template
        html = _welcome_template("홍길동", "KEY-001", "키움", "2026-04-10")
        assert "2026-04-10" in html

    def test_contains_download_link(self):
        from app.services.notification_service import _welcome_template
        html = _welcome_template("홍길동", "KEY-001", "키움", "2026-04-10")
        assert DOWNLOAD_URL in html


class TestExpiryWarningTemplate:
    def test_days_left_1_uses_red_color(self):
        from app.services.notification_service import _expiry_warning_template
        html = _expiry_warning_template("홍길동", 1, "KEY-001")
        assert "#e53935" in html

    def test_days_left_3_uses_orange_color(self):
        from app.services.notification_service import _expiry_warning_template
        html = _expiry_warning_template("홍길동", 3, "KEY-001")
        assert "#fb8c00" in html

    def test_contains_days_left(self):
        from app.services.notification_service import _expiry_warning_template
        html = _expiry_warning_template("홍길동", 3, "KEY-001")
        assert "3" in html

    def test_contains_upgrade_link(self):
        from app.services.notification_service import _expiry_warning_template
        html = _expiry_warning_template("홍길동", 3, "KEY-001")
        assert UPGRADE_URL in html

    def test_paid_customer_gets_billing_link(self):
        """유료 고객의 「구독 갱신하기 →」 는 결제 문의 자리로 간다."""
        from app.services.notification_service import _expiry_warning_template
        html = _expiry_warning_template("홍길동", 3, "KEY-001", "gold")
        assert RENEW_URL in html


class TestExpiredTemplate:
    def test_contains_full_name(self):
        from app.services.notification_service import _expired_template
        html = _expired_template("홍길동")
        assert "홍길동" in html

    def test_contains_upgrade_link(self):
        from app.services.notification_service import _expired_template
        html = _expired_template("홍길동")
        assert UPGRADE_URL in html


# ──────────────────────────────────────────────────────────
# send_welcome_notification
# ──────────────────────────────────────────────────────────

class TestSendWelcomeNotification:
    def _make_db(self, welcome_sent=False):
        reg = MagicMock()
        reg.welcome_sent = welcome_sent
        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = reg
        return db, reg

    def test_welcome_sent_true_on_success(self):
        from app.services.notification_service import send_welcome_notification
        db, reg = self._make_db()
        with patch("app.services.notification_service._sendgrid_send", return_value=True), \
             patch("app.services.notification_service._fcm_push", return_value=0):
            send_welcome_notification(db, 1, "홍길동", "test@test.com", "KEY-001", "키움", "2026-04-10")
        assert reg.welcome_sent is True
        db.commit.assert_called()

    def test_welcome_sent_not_updated_on_failure(self):
        from app.services.notification_service import send_welcome_notification
        db, reg = self._make_db()
        with patch("app.services.notification_service._sendgrid_send", return_value=False), \
             patch("app.services.notification_service._fcm_push", return_value=0):
            send_welcome_notification(db, 1, "홍길동", "test@test.com", "KEY-001", "키움", "2026-04-10")
        # sendgrid 실패 시 welcome_sent 업데이트 안 됨
        assert reg.welcome_sent is False

    def test_fcm_push_called(self):
        from app.services.notification_service import send_welcome_notification
        db, _ = self._make_db()
        with patch("app.services.notification_service._sendgrid_send", return_value=True), \
             patch("app.services.notification_service._fcm_push", return_value=1) as mock_fcm:
            send_welcome_notification(db, 1, "홍길동", "test@test.com", "KEY-001", "키움", "2026-04-10")
        mock_fcm.assert_called_once()


# ──────────────────────────────────────────────────────────
# send_expiry_warning
# ──────────────────────────────────────────────────────────

class TestSendExpiryWarning:
    def _make_db(self):
        reg = MagicMock()
        reg.d3_notified = False
        reg.d1_notified = False
        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = reg
        return db, reg

    def test_d3_notified_true_on_success(self):
        from app.services.notification_service import send_expiry_warning
        db, reg = self._make_db()
        with patch("app.services.notification_service._sendgrid_send", return_value=True), \
             patch("app.services.notification_service._fcm_push", return_value=0):
            send_expiry_warning(db, 1, "홍길동", "test@test.com", "KEY-001", 3)
        assert reg.d3_notified is True
        db.commit.assert_called()

    def test_d1_notified_true_on_success(self):
        from app.services.notification_service import send_expiry_warning
        db, reg = self._make_db()
        with patch("app.services.notification_service._sendgrid_send", return_value=True), \
             patch("app.services.notification_service._fcm_push", return_value=0):
            send_expiry_warning(db, 1, "홍길동", "test@test.com", "KEY-001", 1)
        assert reg.d1_notified is True

    def test_no_update_on_sendgrid_failure(self):
        from app.services.notification_service import send_expiry_warning
        db, reg = self._make_db()
        with patch("app.services.notification_service._sendgrid_send", return_value=False), \
             patch("app.services.notification_service._fcm_push", return_value=0):
            send_expiry_warning(db, 1, "홍길동", "test@test.com", "KEY-001", 3)
        assert reg.d3_notified is False

    def test_fcm_called_regardless_of_email_result(self):
        from app.services.notification_service import send_expiry_warning
        db, _ = self._make_db()
        with patch("app.services.notification_service._sendgrid_send", return_value=False), \
             patch("app.services.notification_service._fcm_push", return_value=0) as mock_fcm:
            send_expiry_warning(db, 1, "홍길동", "test@test.com", "KEY-001", 3)
        mock_fcm.assert_called_once()


# ──────────────────────────────────────────────────────────
# send_expiry_notification
# ──────────────────────────────────────────────────────────

class TestSendExpiryNotification:
    def _make_db(self):
        reg = MagicMock()
        reg.expired_notified = False
        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = reg
        return db, reg

    def test_expired_notified_true_on_success(self):
        from app.services.notification_service import send_expiry_notification
        db, reg = self._make_db()
        with patch("app.services.notification_service._sendgrid_send", return_value=True), \
             patch("app.services.notification_service._fcm_push", return_value=0):
            send_expiry_notification(db, 1, "홍길동", "test@test.com")
        assert reg.expired_notified is True
        db.commit.assert_called()

    def test_expired_notified_not_updated_on_failure(self):
        from app.services.notification_service import send_expiry_notification
        db, reg = self._make_db()
        with patch("app.services.notification_service._sendgrid_send", return_value=False), \
             patch("app.services.notification_service._fcm_push", return_value=0):
            send_expiry_notification(db, 1, "홍길동", "test@test.com")
        assert reg.expired_notified is False

    def test_no_reg_found_does_not_crash(self):
        """TrialRegistration이 없어도 예외 발생 없이 처리"""
        from app.services.notification_service import send_expiry_notification
        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = None
        with patch("app.services.notification_service._sendgrid_send", return_value=True), \
             patch("app.services.notification_service._fcm_push", return_value=0):
            send_expiry_notification(db, 999, "없는유저", "none@test.com")
        # commit 호출 없어야 함
        db.commit.assert_not_called()
