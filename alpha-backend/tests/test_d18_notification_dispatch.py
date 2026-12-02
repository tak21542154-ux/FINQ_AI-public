"""D18 — SendGrid 이메일 + 알리고 SMS 발송부(dry-run) 및 트리거 연결 테스트.

절대규칙 검증:
 - §178: 키 미설정/ dry_run 이면 status="planned"(성공 아님), 실발송 안 함.
 - 규칙5: 결과 타임스탬프 tz-aware(UTC).
 - 실발송 절대 금지 — 모든 테스트는 dry-run/mock 경로만 검증.
"""
import uuid
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

import pytest

from app.services.multi_notification import (
    DeliveryStatus,
    send_email_message,
    send_sms_message,
    dispatch_notification_event,
    tpl_signup_welcome,
    tpl_expiry_warning,
    tpl_trade_fill,
)


# ─── 발송부: dry-run / 키 미설정 → planned (가짜 성공 금지) ──────────────

class TestEmailDryRun:
    def test_dry_run_returns_planned_without_sending(self):
        # dry_run=True 이면 실제 전송하지 않고 planned. _sendgrid_send 호출 안 됨.
        with patch("app.services.notification_service._sendgrid_send") as mock_send:
            res = send_email_message("a@test.com", "제목", "<p>본문</p>", dry_run=True)
        assert res["status"] == DeliveryStatus.PLANNED.value
        assert res["reason"] == "dry_run"
        mock_send.assert_not_called()

    def test_missing_key_returns_planned(self, monkeypatch):
        monkeypatch.delenv("SENDGRID_API_KEY", raising=False)
        with patch("app.services.notification_service._sendgrid_send") as mock_send:
            res = send_email_message("a@test.com", "제목", "<p>x</p>", dry_run=False)
        assert res["status"] == DeliveryStatus.PLANNED.value
        assert "SENDGRID_API_KEY" in res["reason"]
        mock_send.assert_not_called()

    def test_no_recipient_skipped(self):
        res = send_email_message("", "제목", "<p>x</p>", dry_run=True)
        assert res["status"] == DeliveryStatus.SKIPPED.value

    def test_real_send_path_when_key_present(self, monkeypatch):
        # 키가 있고 dry_run=False 이면 _sendgrid_send 로 위임(모킹). 실발송 아님.
        monkeypatch.setenv("SENDGRID_API_KEY", "SG.test")
        with patch("app.services.notification_service._sendgrid_send", return_value=True) as mock_send:
            res = send_email_message("a@test.com", "제목", "<p>x</p>", dry_run=False)
        assert res["status"] == DeliveryStatus.SENT.value
        mock_send.assert_called_once()

    def test_real_send_failure_maps_failed(self, monkeypatch):
        monkeypatch.setenv("SENDGRID_API_KEY", "SG.test")
        with patch("app.services.notification_service._sendgrid_send", return_value=False):
            res = send_email_message("a@test.com", "제목", "<p>x</p>", dry_run=False)
        assert res["status"] == DeliveryStatus.FAILED.value

    def test_timestamp_is_tz_aware(self):
        res = send_email_message("a@test.com", "s", "b", dry_run=True)
        parsed = datetime.fromisoformat(res["at"])
        assert parsed.tzinfo is not None


class TestSmsDryRun:
    def test_dry_run_returns_planned_without_sending(self):
        with patch("requests.post") as mock_post:
            res = send_sms_message("01012345678", "메시지", dry_run=True)
        assert res["status"] == DeliveryStatus.PLANNED.value
        assert res["reason"] == "dry_run"
        mock_post.assert_not_called()

    def test_missing_key_returns_planned(self, monkeypatch):
        for k in ("ALIGO_API_KEY", "ALIGO_USER_ID", "ALIGO_SENDER"):
            monkeypatch.delenv(k, raising=False)
        with patch("requests.post") as mock_post:
            res = send_sms_message("01012345678", "메시지", dry_run=False)
        assert res["status"] == DeliveryStatus.PLANNED.value
        assert "ALIGO" in res["reason"]
        mock_post.assert_not_called()

    def test_no_phone_skipped(self):
        res = send_sms_message("", "메시지", dry_run=True)
        assert res["status"] == DeliveryStatus.SKIPPED.value

    def test_real_send_path_when_keys_present(self, monkeypatch):
        monkeypatch.setenv("ALIGO_API_KEY", "k")
        monkeypatch.setenv("ALIGO_USER_ID", "u")
        monkeypatch.setenv("ALIGO_SENDER", "0212345678")
        fake = MagicMock()
        fake.status_code = 200
        fake.json.return_value = {"result_code": "1"}
        with patch("requests.post", return_value=fake) as mock_post:
            res = send_sms_message("01012345678", "메시지", dry_run=False)
        assert res["status"] == DeliveryStatus.SENT.value
        mock_post.assert_called_once()

    def test_timestamp_is_tz_aware(self):
        res = send_sms_message("01012345678", "m", dry_run=True)
        assert datetime.fromisoformat(res["at"]).tzinfo is not None


# ─── 전역 dry-run 플래그 (NOTIFY_DRY_RUN) ────────────────────────────────

class TestGlobalDryRunFlag:
    def test_env_flag_forces_planned(self, monkeypatch):
        monkeypatch.setenv("NOTIFY_DRY_RUN", "1")
        monkeypatch.setenv("SENDGRID_API_KEY", "SG.test")  # 키 있어도 dry-run 우선
        with patch("app.services.notification_service._sendgrid_send") as mock_send:
            res = send_email_message("a@test.com", "s", "b")  # dry_run 인자 생략
        assert res["status"] == DeliveryStatus.PLANNED.value
        mock_send.assert_not_called()


# ─── 템플릿: 3종(가입환영/만료임박/체결) ─────────────────────────────────

class TestTemplates:
    def test_signup_welcome_has_fields(self):
        t = tpl_signup_welcome("홍길동", "KEY-1", "키움", "2026-08-01")
        assert "홍길동" in t["html"]
        assert "KEY-1" in t["sms"]
        assert t["subject"]

    def test_expiry_warning_urgency_color(self):
        t = tpl_expiry_warning("홍길동", 1, "KEY-1")
        assert "#e53935" in t["html"]  # D-1 빨강
        assert "1일" in t["sms"]

    def test_trade_fill_side_kr(self):
        t = tpl_trade_fill("홍길동", "삼성전자", "BUY", 10, 60000)
        assert "매수" in t["html"]
        assert "삼성전자" in t["sms"]
        assert "60,000" in t["html"]

    def test_trade_fill_sell(self):
        t = tpl_trade_fill("홍길동", "삼성전자", "SELL", 5, 61000)
        assert "매도" in t["html"]


# ─── 이벤트 디스패처 (dry-run 경로) ─────────────────────────────────────

class TestDispatchEvent:
    def test_trade_fill_dry_run_all_planned(self):
        r = dispatch_notification_event(
            "trade_fill",
            email="a@test.com",
            phone="01011112222",
            context={"full_name": "홍길동", "symbol": "005930",
                     "side": "BUY", "qty": 3, "price": 70000},
            dry_run=True,
        )
        statuses = {res["channel"]: res["status"] for res in r["results"]}
        assert statuses["email"] == DeliveryStatus.PLANNED.value
        assert statuses["sms"] == DeliveryStatus.PLANNED.value

    def test_missing_recipients_skipped(self):
        r = dispatch_notification_event(
            "expiry",
            email="",
            phone="",
            context={"full_name": "홍길동", "days_left": 3, "license_key": "K"},
            dry_run=True,
        )
        statuses = {res["channel"]: res["status"] for res in r["results"]}
        assert statuses["email"] == DeliveryStatus.SKIPPED.value
        assert statuses["sms"] == DeliveryStatus.SKIPPED.value

    def test_unknown_event_raises(self):
        with pytest.raises(ValueError):
            dispatch_notification_event("nope", email="a@test.com", dry_run=True)


# ─── 트리거 연결: automation_dispatcher.send_sms/send_email 위임 ─────────

class TestDispatcherDelegation:
    def test_send_sms_planned_returns_false(self):
        # dry-run(planned)은 성공이 아니므로 bool False (§178).
        from app.services.automation_dispatcher import send_sms
        assert send_sms("01012345678", "m", dry_run=True) is False

    def test_send_email_planned_returns_false(self):
        from app.services.automation_dispatcher import send_email
        assert send_email("a@test.com", "s", "b", dry_run=True) is False

    def test_send_sms_sent_returns_true(self, monkeypatch):
        from app.services.automation_dispatcher import send_sms
        monkeypatch.setenv("ALIGO_API_KEY", "k")
        monkeypatch.setenv("ALIGO_USER_ID", "u")
        monkeypatch.setenv("ALIGO_SENDER", "0212345678")
        fake = MagicMock()
        fake.status_code = 200
        fake.json.return_value = {"result_code": "1"}
        with patch("requests.post", return_value=fake):
            assert send_sms("01012345678", "m", dry_run=False) is True


# ─── 트리거 연결: alert_fanout.notify_trade_fill (DB 사용) ────────────────

@pytest.fixture
def db_user():
    from app.db.database import SessionLocal
    from app.models.models import User
    db = SessionLocal()
    suffix = uuid.uuid4().hex[:8]
    u = User(
        username=f"d18_{suffix}",
        email=f"d18_{suffix}@test.com",
        hashed_password="x",
        full_name=f"D18 Test {suffix}",
        is_active=True,
        is_admin=False,
        telegram_alerts_enabled=False,
        discord_alerts_enabled=False,
        slack_alerts_enabled=False,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    yield db, u
    db.query(User).filter(User.id == u.id).delete()
    db.commit()
    db.close()


class TestNotifyTradeFillTrigger:
    def test_trade_fill_dry_run_email_planned(self, db_user):
        from app.services.alert_fanout import notify_trade_fill
        db, u = db_user
        r = notify_trade_fill(
            db, u.id, symbol="005930", side="BUY", qty=10, price=60000, dry_run=True
        )
        # 이메일은 User.email 이 있으니 planned(전송 안 함).
        assert r["email"]["status"] == DeliveryStatus.PLANNED.value
        # 전화번호(TrialRegistration) 없으면 sms skipped.
        assert r["sms"]["status"] == DeliveryStatus.SKIPPED.value
        # 챗 채널 비활성 → 아무 채널도 시도 안 함.
        assert r["channels"]["channels_tried"] == []

    def test_missing_user_returns_empty(self, db_user):
        from app.services.alert_fanout import notify_trade_fill
        db, _ = db_user
        r = notify_trade_fill(
            db, 99999999, symbol="005930", side="BUY", qty=1, price=100, dry_run=True
        )
        assert r["email"] is None
        assert r["sms"] is None


# ─── 트리거 연결: lifecycle_engine.trigger_expiry_notification ───────────

class TestExpiryTrigger:
    def test_no_license_returns_empty_results(self, db_user):
        from app.services.lifecycle_engine import trigger_expiry_notification
        db, u = db_user
        r = trigger_expiry_notification(db, u.id, dry_run=True)
        # 라이센스 없으면 빈 results.
        assert r["results"] == []
