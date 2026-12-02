"""
test_d19_notify_channels.py — D19 통합 알림 채널 테스트

대상(소유 파일만):
  - kakao_sender.send_kakao_alimtalk        (승인 템플릿 알림톡, dry-run 정직 처리)
  - trade_telegram_notifier.emergency_stop_all  (/stop 긴급정지 — 안전 기능)
  - telegram_alert.send_with_fallback       (채널 우선순위·폴백)

정직 규칙(§178): 실발송 없음. env 미설정 → dry-run. httpx/매니저/DB 는 mock.
tz-aware(UTC) 타임스탬프 검증 포함.
"""
import asyncio
from datetime import datetime
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

import app.services.kakao_sender as kakao_sender
import app.services.telegram_alert as telegram_alert
import app.services.trade_telegram_notifier as ttn


# ─────────────────────────────────────────────────────────────────────────────
# 1. 카카오 알림톡 (승인 템플릿, dry-run 정직 처리)
# ─────────────────────────────────────────────────────────────────────────────

_ALIMTALK_ENV = (
    "KAKAO_ALIMTALK_APIKEY",
    "KAKAO_ALIMTALK_USERID",
    "KAKAO_ALIMTALK_SENDERKEY",
    "KAKAO_ALIMTALK_SENDER",
)


@pytest.fixture
def clear_alimtalk_env(monkeypatch):
    for k in _ALIMTALK_ENV:
        monkeypatch.delenv(k, raising=False)


@pytest.fixture
def set_alimtalk_env(monkeypatch):
    monkeypatch.setenv("KAKAO_ALIMTALK_APIKEY", "test-apikey")
    monkeypatch.setenv("KAKAO_ALIMTALK_USERID", "test-userid")
    monkeypatch.setenv("KAKAO_ALIMTALK_SENDERKEY", "test-senderkey")
    monkeypatch.setenv("KAKAO_ALIMTALK_SENDER", "0212345678")


class TestKakaoAlimtalk:
    def test_dry_run_when_keys_missing(self, clear_alimtalk_env):
        """발신키 미설정 → dry_run, sent=False (성공 위조 금지)."""
        r = kakao_sender.send_kakao_alimtalk(
            "ALPHA_TRIAL_WELCOME", "01011112222", {"name": "홍길동"}
        )
        assert r["status"] == "dry_run"
        assert r["sent"] is False
        assert r["channel"] == "kakao_alimtalk"

    def test_rendered_substitutes_variables(self, clear_alimtalk_env):
        """템플릿 변수 치환 확인."""
        r = kakao_sender.send_kakao_alimtalk(
            "ALPHA_TRIAL_WELCOME", "01011112222", {"name": "김철수"}
        )
        assert "김철수" in r["rendered"]
        assert "#{name}" not in r["rendered"]

    def test_unknown_template_rejected(self, clear_alimtalk_env):
        """미승인 템플릿코드 → rejected, sent=False."""
        r = kakao_sender.send_kakao_alimtalk("NOT_APPROVED", "01011112222", {})
        assert r["status"] == "rejected"
        assert r["sent"] is False

    def test_explicit_dry_run_even_with_keys(self, set_alimtalk_env):
        """키가 있어도 dry_run=True 면 실제 호출 없이 렌더링 경로만."""
        with patch("httpx.post") as mock_post:
            r = kakao_sender.send_kakao_alimtalk(
                "ALPHA_EMERGENCY_STOP",
                "01011112222",
                {"name": "유저", "count": 3, "reason": "테스트"},
                dry_run=True,
            )
        assert r["status"] == "dry_run"
        assert r["sent"] is False
        mock_post.assert_not_called()

    def test_ts_is_tz_aware_utc(self, clear_alimtalk_env):
        """ts 는 tz-aware(UTC) ISO8601."""
        r = kakao_sender.send_kakao_alimtalk("ALPHA_TRIAL_WELCOME", "0100", {"name": "a"})
        dt = datetime.fromisoformat(r["ts"])
        assert dt.tzinfo is not None
        assert dt.utcoffset().total_seconds() == 0

    def test_real_path_success_mocked(self, set_alimtalk_env):
        """키 설정 + dry_run=False + 응답 code=0 → sent=True (httpx mock)."""
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json = MagicMock(return_value={"code": 0, "message": "성공"})
        with patch("httpx.post", return_value=mock_resp) as mock_post:
            r = kakao_sender.send_kakao_alimtalk(
                "ALPHA_TRIAL_WELCOME", "01011112222", {"name": "홍길동"}, dry_run=False
            )
        assert mock_post.called
        assert r["status"] == "sent"
        assert r["sent"] is True

    def test_real_path_failure_not_faked(self, set_alimtalk_env):
        """응답 code!=0 → failed, sent=False (성공 위조 금지)."""
        mock_resp = MagicMock()
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json = MagicMock(return_value={"code": -99, "message": "거부"})
        with patch("httpx.post", return_value=mock_resp):
            r = kakao_sender.send_kakao_alimtalk(
                "ALPHA_TRIAL_WELCOME", "01011112222", {"name": "홍길동"}, dry_run=False
            )
        assert r["status"] == "failed"
        assert r["sent"] is False

    def test_real_path_exception_returns_failed(self, set_alimtalk_env):
        """발송 예외 → failed (조용히 성공 처리하지 않음)."""
        with patch("httpx.post", side_effect=RuntimeError("네트워크 오류")):
            r = kakao_sender.send_kakao_alimtalk(
                "ALPHA_TRIAL_WELCOME", "01011112222", {"name": "홍길동"}, dry_run=False
            )
        assert r["status"] == "failed"
        assert r["sent"] is False


# ─────────────────────────────────────────────────────────────────────────────
# 2. 긴급정지 (/stop) — 안전 기능
# ─────────────────────────────────────────────────────────────────────────────

class _FakeInstance:
    def __init__(self, iid, status="running"):
        self.id = iid
        self.status = status


class _FakeQuery:
    def __init__(self, rows):
        self._rows = rows

    def filter(self, *args, **kwargs):
        return self

    def all(self):
        return self._rows


class _FakeSession:
    def __init__(self, rows):
        self._rows = rows
        self.closed = False

    def query(self, *args, **kwargs):
        return _FakeQuery(self._rows)

    def close(self):
        self.closed = True


class TestEmergencyStop:
    def test_stops_all_running_instances(self):
        """실행중 인스턴스 전부 정지 → stopped 목록/카운트 정직 반영."""
        rows = [_FakeInstance(1), _FakeInstance(2), _FakeInstance(3)]
        db = _FakeSession(rows)
        manager = MagicMock()
        manager.stop_instance = AsyncMock(return_value={"status": "stopped"})

        result = asyncio.run(
            ttn.emergency_stop_all(user_id=7, manager=manager, db=db, notify=False)
        )
        assert result["count"] == 3
        assert result["stopped"] == [1, 2, 3]
        assert result["failed"] == []
        assert manager.stop_instance.await_count == 3

    def test_partial_failure_reported_honestly(self):
        """일부 정지 실패 시 failed 에 정직하게 기록(숨기지 않음)."""
        rows = [_FakeInstance(1), _FakeInstance(2)]
        db = _FakeSession(rows)
        manager = MagicMock()

        async def stop_side_effect(session, iid, user_id):
            if iid == 2:
                raise RuntimeError("정지 실패")
            return {"status": "stopped"}

        manager.stop_instance = AsyncMock(side_effect=stop_side_effect)

        result = asyncio.run(
            ttn.emergency_stop_all(user_id=7, manager=manager, db=db, notify=False)
        )
        assert result["stopped"] == [1]
        assert result["failed"] == [2]
        assert result["count"] == 1

    def test_no_running_instances(self):
        """실행중 없음 → count=0, 정지 호출 없음."""
        db = _FakeSession([])
        manager = MagicMock()
        manager.stop_instance = AsyncMock()

        result = asyncio.run(
            ttn.emergency_stop_all(user_id=1, manager=manager, db=db, notify=False)
        )
        assert result["count"] == 0
        manager.stop_instance.assert_not_called()

    def test_ts_is_tz_aware(self):
        """결과 ts tz-aware(UTC)."""
        db = _FakeSession([])
        manager = MagicMock()
        manager.stop_instance = AsyncMock()
        result = asyncio.run(
            ttn.emergency_stop_all(user_id=1, manager=manager, db=db, notify=False)
        )
        dt = datetime.fromisoformat(result["ts"])
        assert dt.tzinfo is not None
        assert dt.utcoffset().total_seconds() == 0

    def test_notify_path_uses_telegram(self):
        """notify=True → 텔레그램 통지 시도(발송은 mock, 실발송 없음)."""
        rows = [_FakeInstance(5)]
        db = _FakeSession(rows)
        manager = MagicMock()
        manager.stop_instance = AsyncMock(return_value={"status": "stopped"})

        with patch.object(ttn, "_resolve_chat_id", return_value="999"), \
             patch.object(ttn, "_send_async", new=AsyncMock(return_value=True)) as mock_send:
            result = asyncio.run(
                ttn.emergency_stop_all(user_id=5, manager=manager, db=db, notify=True)
            )
        assert result["notified"] is True
        mock_send.assert_awaited_once()
        # 발송 메시지에 긴급정지 및 tz-aware 타임스탬프 문구
        sent_msg = mock_send.await_args[0][1]
        assert "긴급정지" in sent_msg
        assert "UTC" in sent_msg

    def test_notify_no_chat_id_not_faked(self):
        """chat_id 없으면 notified=False (성공 위조 금지)."""
        db = _FakeSession([])
        manager = MagicMock()
        manager.stop_instance = AsyncMock()
        with patch.object(ttn, "_resolve_chat_id", return_value=None):
            result = asyncio.run(
                ttn.emergency_stop_all(user_id=5, manager=manager, db=db, notify=True)
            )
        assert result["notified"] is False

    def test_sync_wrapper(self):
        """emergency_stop_all_sync 동기 래퍼 동작."""
        db = _FakeSession([_FakeInstance(1)])
        manager = MagicMock()
        manager.stop_instance = AsyncMock(return_value={"status": "stopped"})
        result = ttn.emergency_stop_all_sync(
            user_id=3, manager=manager, db=db, notify=False
        )
        assert result["count"] == 1


# ─────────────────────────────────────────────────────────────────────────────
# 3. 채널 우선순위 · 폴백
# ─────────────────────────────────────────────────────────────────────────────

class TestChannelFallback:
    def test_first_channel_success_stops(self):
        """첫 채널 성공 시 이후 채널 시도하지 않음."""
        calls = []

        def ok(msg, **ctx):
            calls.append("telegram")
            return True

        def should_not_run(msg, **ctx):
            calls.append("email")
            return True

        senders = {"telegram": ok, "email": should_not_run}
        r = telegram_alert.send_with_fallback(
            "hi", channels=("telegram", "email"), senders=senders
        )
        assert r["delivered"] is True
        assert r["channel"] == "telegram"
        assert calls == ["telegram"]

    def test_fallback_to_email_when_telegram_fails(self):
        """텔레그램 실패 → 이메일 폴백 성공."""
        senders = {
            "telegram": lambda msg, **ctx: False,
            "email": lambda msg, **ctx: True,
        }
        r = telegram_alert.send_with_fallback(
            "hi", channels=("telegram", "email"), senders=senders
        )
        assert r["delivered"] is True
        assert r["channel"] == "email"
        assert r["attempts"] == [
            {"channel": "telegram", "ok": False},
            {"channel": "email", "ok": True},
        ]

    def test_all_fail_delivered_false(self):
        """모든 채널 실패 → delivered=False (성공 위조 금지)."""
        senders = {
            "telegram": lambda msg, **ctx: False,
            "email": lambda msg, **ctx: False,
        }
        r = telegram_alert.send_with_fallback(
            "hi", channels=("telegram", "email"), senders=senders
        )
        assert r["delivered"] is False
        assert r["channel"] is None

    def test_sender_exception_treated_as_failure(self):
        """sender 예외 → 해당 채널 실패로 처리하고 다음으로 폴백."""
        senders = {
            "telegram": lambda msg, **ctx: (_ for _ in ()).throw(RuntimeError("boom")),
            "email": lambda msg, **ctx: True,
        }
        r = telegram_alert.send_with_fallback(
            "hi", channels=("telegram", "email"), senders=senders
        )
        assert r["delivered"] is True
        assert r["channel"] == "email"
        assert r["attempts"][0] == {"channel": "telegram", "ok": False}

    def test_unknown_channel_skipped(self):
        """알 수 없는 채널명은 실패로 기록하고 건너뜀."""
        senders = {"email": lambda msg, **ctx: True}
        r = telegram_alert.send_with_fallback(
            "hi", channels=("nope", "email"), senders=senders
        )
        assert r["delivered"] is True
        assert r["channel"] == "email"

    def test_ts_is_tz_aware(self):
        """폴백 결과 ts tz-aware(UTC)."""
        senders = {"telegram": lambda msg, **ctx: True}
        r = telegram_alert.send_with_fallback(
            "hi", channels=("telegram",), senders=senders
        )
        dt = datetime.fromisoformat(r["ts"])
        assert dt.tzinfo is not None
        assert dt.utcoffset().total_seconds() == 0

    def test_context_passed_to_email_sender(self):
        """context(email 등)가 sender 로 전달됨."""
        received = {}

        def email_sender(msg, **ctx):
            received.update(ctx)
            return True

        senders = {"telegram": lambda msg, **ctx: False, "email": email_sender}
        telegram_alert.send_with_fallback(
            "hi", channels=("telegram", "email"), senders=senders,
            email="a@b.com", subject="제목",
        )
        assert received.get("email") == "a@b.com"
        assert received.get("subject") == "제목"
