"""
무료체험 만료 스케줄러 단위 테스트 (test_trial_expiry_scheduler.py)

커버리지:
1. 만료된 라이센스 → expired 상태 + 계정 잠금 처리
2. D-3 만료 경고 발송 (아직 미발송 건)
3. D-1 만료 경고 발송 (아직 미발송 건)
4. 이미 발송된 D-3/D-1 경고 → 중복 발송 안 함
5. end_date 없는 라이센스 → 스킵
6. _send_admin_telegram — 활동 없을 때 전송 안 함
7. _send_admin_telegram — 활동 있을 때 전송 호출
"""

import pytest
from datetime import datetime, timezone, timedelta
from unittest.mock import MagicMock, patch, call


# ──────────────────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────────────────

def _make_license(
    lic_id: int = 1,
    user_id: int = 100,
    status: str = "active",
    days_offset: int = 0,  # 양수=미래, 음수=과거(만료)
) -> MagicMock:
    """Mock License 객체 생성"""
    lic = MagicMock()
    lic.id = lic_id
    lic.user_id = user_id
    lic.status = status
    lic.license_key = f"ALPHA-TEST-{lic_id:04d}"
    now = datetime.now(timezone.utc)
    lic.end_date = now + timedelta(days=days_offset)
    # 중복방지 표식은 «미발송» 이 기본이다 (MagicMock 기본값은 truthy 라 명시해야 한다)
    lic.d3_notified_for = None
    lic.d1_notified_for = None
    lic.expired_notified_for = None
    return lic


def _make_user(user_id: int = 100, username: str = "testuser") -> MagicMock:
    user = MagicMock()
    user.id = user_id
    user.username = username
    user.full_name = "홍길동"
    user.email = "test@example.com"
    user.investment_amount = None
    user.is_active = True
    return user


def _make_trial_reg(d3_notified: bool = False, d1_notified: bool = False, expired_notified: bool = False) -> MagicMock:
    reg = MagicMock()
    reg.d3_notified = d3_notified
    reg.d1_notified = d1_notified
    reg.expired_notified = expired_notified
    return reg


# ──────────────────────────────────────────────────────────────────────────────
# 테스트
# ──────────────────────────────────────────────────────────────────────────────

class TestRunExpiryCheck:
    """_run_expiry_check 단위 테스트"""

    def _patch_db(self, licenses, users_map, trial_regs_map, expiry_map):
        """DB mock 패치 공통 헬퍼"""
        mock_db = MagicMock()

        def query_side_effect(model):
            from app.models import models as m
            q = MagicMock()

            if model is m.License:
                q.filter.return_value.all.return_value = licenses

            elif model is m.User:
                user_q = MagicMock()
                for uid, user in users_map.items():
                    user_q.filter.return_value.first.return_value = user
                # 마지막 filter 호출의 first()를 설정하기 위해 side_effect 사용
                def user_filter(*args, **kwargs):
                    fq = MagicMock()
                    # 쿼리된 user_id를 추적해서 반환
                    fq.first.side_effect = lambda: list(users_map.values())[0] if users_map else None
                    return fq
                q.filter.side_effect = user_filter

            elif model is m.TrialRegistration:
                def trial_filter(*args, **kwargs):
                    fq = MagicMock()
                    fq.first.side_effect = lambda: list(trial_regs_map.values())[0] if trial_regs_map else None
                    return fq
                q.filter.side_effect = trial_filter

            return q

        mock_db.query.side_effect = query_side_effect
        return mock_db

    def test_expired_license_gets_locked(self):
        """만료된 라이센스 → status=expired, user.is_active=False, stats 반영"""
        lic = _make_license(days_offset=-1)  # 어제 만료
        user = _make_user(user_id=lic.user_id)
        trial_reg = _make_trial_reg(expired_notified=False)

        expiry_map = {lic.id: {"is_expired": True, "days_left": -1}}

        with patch("app.services.trial_expiry_scheduler.SessionLocal") as mock_sl, \
             patch("app.services.trial_expiry_scheduler.License") as mock_lic_cls, \
             patch("app.services.trial_expiry_scheduler.User") as mock_user_cls, \
             patch("app.services.trial_expiry_scheduler.TrialRegistration") as mock_tr_cls, \
             patch("app.services.trial_expiry_scheduler.check_expiry_status") as mock_expiry, \
             patch("app.services.trial_expiry_scheduler.send_expiry_warning") as mock_warn, \
             patch("app.services.trial_expiry_scheduler.send_expiry_notification") as mock_notif:

            mock_db = MagicMock()
            mock_sl.return_value = mock_db

            # License 쿼리
            mock_db.query.return_value.filter.return_value.all.return_value = [lic]

            # User / TrialRegistration 쿼리
            def query_dispatch(model):
                q = MagicMock()
                if model is mock_lic_cls:
                    q.filter.return_value.all.return_value = [lic]
                elif model is mock_user_cls:
                    q.filter.return_value.first.return_value = user
                elif model is mock_tr_cls:
                    q.filter.return_value.first.return_value = trial_reg
                return q
            mock_db.query.side_effect = query_dispatch

            mock_expiry.return_value = {"is_expired": True, "days_left": -1}

            from app.services.trial_expiry_scheduler import _run_expiry_check
            stats = _run_expiry_check()

        assert stats["expired_locked"] == 1
        assert stats["expired_notified"] == 1
        assert stats["errors"] == 0
        assert lic.status == "expired"
        assert user.is_active is False
        mock_notif.assert_called_once()

    def test_expired_already_notified_skip(self):
        """이미 만료 알림 발송된 건 → send_expiry_notification 호출 안 함"""
        lic = _make_license(days_offset=-1)
        user = _make_user(user_id=lic.user_id)
        trial_reg = _make_trial_reg(expired_notified=True)

        with patch("app.services.trial_expiry_scheduler.SessionLocal") as mock_sl, \
             patch("app.services.trial_expiry_scheduler.License") as mock_lic_cls, \
             patch("app.services.trial_expiry_scheduler.User") as mock_user_cls, \
             patch("app.services.trial_expiry_scheduler.TrialRegistration") as mock_tr_cls, \
             patch("app.services.trial_expiry_scheduler.check_expiry_status") as mock_expiry, \
             patch("app.services.trial_expiry_scheduler.send_expiry_notification") as mock_notif:

            mock_db = MagicMock()
            mock_sl.return_value = mock_db

            def query_dispatch(model):
                q = MagicMock()
                if model is mock_lic_cls:
                    q.filter.return_value.all.return_value = [lic]
                elif model is mock_user_cls:
                    q.filter.return_value.first.return_value = user
                elif model is mock_tr_cls:
                    q.filter.return_value.first.return_value = trial_reg
                return q
            mock_db.query.side_effect = query_dispatch

            mock_expiry.return_value = {"is_expired": True, "days_left": -1}

            from app.services.trial_expiry_scheduler import _run_expiry_check
            stats = _run_expiry_check()

        assert stats["expired_locked"] == 1
        assert stats["expired_notified"] == 0  # 이미 발송됨 → 스킵
        mock_notif.assert_not_called()

    def test_d3_warning_sent_when_not_sent(self):
        """D-3 미발송 → send_expiry_warning(days_left=3) 호출"""
        lic = _make_license(days_offset=3)
        user = _make_user(user_id=lic.user_id)
        trial_reg = _make_trial_reg(d3_notified=False)

        with patch("app.services.trial_expiry_scheduler.SessionLocal") as mock_sl, \
             patch("app.services.trial_expiry_scheduler.License") as mock_lic_cls, \
             patch("app.services.trial_expiry_scheduler.User") as mock_user_cls, \
             patch("app.services.trial_expiry_scheduler.TrialRegistration") as mock_tr_cls, \
             patch("app.services.trial_expiry_scheduler.check_expiry_status") as mock_expiry, \
             patch("app.services.trial_expiry_scheduler.send_expiry_warning") as mock_warn:

            mock_db = MagicMock()
            mock_sl.return_value = mock_db

            def query_dispatch(model):
                q = MagicMock()
                if model is mock_lic_cls:
                    q.filter.return_value.all.return_value = [lic]
                elif model is mock_user_cls:
                    q.filter.return_value.first.return_value = user
                elif model is mock_tr_cls:
                    q.filter.return_value.first.return_value = trial_reg
                return q
            mock_db.query.side_effect = query_dispatch

            mock_expiry.return_value = {"is_expired": False, "days_left": 3}

            from app.services.trial_expiry_scheduler import _run_expiry_check
            stats = _run_expiry_check()

        assert stats["d3_sent"] == 1
        assert stats["d1_sent"] == 0
        mock_warn.assert_called_once()
        assert mock_warn.call_args.kwargs["days_left"] == 3

    def test_d3_warning_skipped_when_already_sent(self):
        """D-3 이미 발송 → 중복 발송 없음"""
        lic = _make_license(days_offset=3)
        user = _make_user(user_id=lic.user_id)
        trial_reg = _make_trial_reg(d3_notified=True)

        with patch("app.services.trial_expiry_scheduler.SessionLocal") as mock_sl, \
             patch("app.services.trial_expiry_scheduler.License") as mock_lic_cls, \
             patch("app.services.trial_expiry_scheduler.User") as mock_user_cls, \
             patch("app.services.trial_expiry_scheduler.TrialRegistration") as mock_tr_cls, \
             patch("app.services.trial_expiry_scheduler.check_expiry_status") as mock_expiry, \
             patch("app.services.trial_expiry_scheduler.send_expiry_warning") as mock_warn:

            mock_db = MagicMock()
            mock_sl.return_value = mock_db

            def query_dispatch(model):
                q = MagicMock()
                if model is mock_lic_cls:
                    q.filter.return_value.all.return_value = [lic]
                elif model is mock_user_cls:
                    q.filter.return_value.first.return_value = user
                elif model is mock_tr_cls:
                    q.filter.return_value.first.return_value = trial_reg
                return q
            mock_db.query.side_effect = query_dispatch

            mock_expiry.return_value = {"is_expired": False, "days_left": 3}

            from app.services.trial_expiry_scheduler import _run_expiry_check
            stats = _run_expiry_check()

        assert stats["d3_sent"] == 0
        mock_warn.assert_not_called()

    def test_d1_warning_sent(self):
        """D-1 미발송 → send_expiry_warning(days_left=1) 호출"""
        lic = _make_license(days_offset=1)
        user = _make_user(user_id=lic.user_id)
        trial_reg = _make_trial_reg(d1_notified=False)

        with patch("app.services.trial_expiry_scheduler.SessionLocal") as mock_sl, \
             patch("app.services.trial_expiry_scheduler.License") as mock_lic_cls, \
             patch("app.services.trial_expiry_scheduler.User") as mock_user_cls, \
             patch("app.services.trial_expiry_scheduler.TrialRegistration") as mock_tr_cls, \
             patch("app.services.trial_expiry_scheduler.check_expiry_status") as mock_expiry, \
             patch("app.services.trial_expiry_scheduler.send_expiry_warning") as mock_warn:

            mock_db = MagicMock()
            mock_sl.return_value = mock_db

            def query_dispatch(model):
                q = MagicMock()
                if model is mock_lic_cls:
                    q.filter.return_value.all.return_value = [lic]
                elif model is mock_user_cls:
                    q.filter.return_value.first.return_value = user
                elif model is mock_tr_cls:
                    q.filter.return_value.first.return_value = trial_reg
                return q
            mock_db.query.side_effect = query_dispatch

            mock_expiry.return_value = {"is_expired": False, "days_left": 1}

            from app.services.trial_expiry_scheduler import _run_expiry_check
            stats = _run_expiry_check()

        assert stats["d1_sent"] == 1
        mock_warn.assert_called_once()
        assert mock_warn.call_args.kwargs["days_left"] == 1

    def test_no_end_date_license_skipped(self):
        """end_date 없는 라이센스 → 처리 스킵 (오류 없음)"""
        lic = _make_license()
        lic.end_date = None
        user = _make_user(user_id=lic.user_id)

        with patch("app.services.trial_expiry_scheduler.SessionLocal") as mock_sl, \
             patch("app.services.trial_expiry_scheduler.License") as mock_lic_cls, \
             patch("app.services.trial_expiry_scheduler.User") as mock_user_cls, \
             patch("app.services.trial_expiry_scheduler.TrialRegistration") as mock_tr_cls, \
             patch("app.services.trial_expiry_scheduler.check_expiry_status") as mock_expiry:

            mock_db = MagicMock()
            mock_sl.return_value = mock_db

            def query_dispatch(model):
                q = MagicMock()
                if model is mock_lic_cls:
                    q.filter.return_value.all.return_value = [lic]
                elif model is mock_user_cls:
                    q.filter.return_value.first.return_value = user
                return q
            mock_db.query.side_effect = query_dispatch

            from app.services.trial_expiry_scheduler import _run_expiry_check
            stats = _run_expiry_check()

        assert stats["errors"] == 0
        assert stats["expired_locked"] == 0
        mock_expiry.assert_not_called()  # end_date 없으면 check_expiry_status 호출 안 함

    def test_empty_license_list_returns_zero_stats(self):
        """활성 라이센스 없음 → 모든 카운터 0"""
        with patch("app.services.trial_expiry_scheduler.SessionLocal") as mock_sl, \
             patch("app.services.trial_expiry_scheduler.License") as mock_lic_cls:

            mock_db = MagicMock()
            mock_sl.return_value = mock_db
            mock_db.query.return_value.filter.return_value.all.return_value = []

            from app.services.trial_expiry_scheduler import _run_expiry_check
            stats = _run_expiry_check()

        assert stats == {
            "d3_sent": 0,
            "d1_sent": 0,
            "expired_locked": 0,
            "expired_notified": 0,
            "strategies_stopped": 0,
            "instances_stopped": 0,
            # 2026-09-06: 실제로 돌던 엔진을 끊었는지도 함께 센다.
            "runtimes_halted": 0,
            "runtimes_failed": 0,
            # 코인 스나이퍼 봇은 인스턴스 엔진과 별개로 돈다 — 따로 센다.
            "snipers_halted": 0,
            "snipers_failed": 0,
            "errors": 0,
        }


# ──────────────────────────────────────────────────────────────────────────────
# _send_admin_telegram 테스트
# ──────────────────────────────────────────────────────────────────────────────

class TestSendAdminTelegram:
    """_send_admin_telegram 단위 테스트"""

    def test_no_activity_skips_telegram(self):
        """활동 없을 때 httpx.post 호출 안 함"""
        stats = {"d3_sent": 0, "d1_sent": 0, "expired_locked": 0, "expired_notified": 0, "errors": 0}

        with patch("httpx.post") as mock_post:
            from app.services.trial_expiry_scheduler import _send_admin_telegram
            _send_admin_telegram(stats)

        mock_post.assert_not_called()

    def test_activity_sends_telegram(self):
        """활동 있을 때 httpx.post 호출 (토큰+chat_id 있는 경우)"""
        stats = {"d3_sent": 1, "d1_sent": 0, "expired_locked": 0, "expired_notified": 0, "errors": 0}

        with patch("httpx.post") as mock_post, \
             patch.dict("os.environ", {
                 "TELEGRAM_BOT_TOKEN": "test-token-123",
                 "TELEGRAM_ALERT_CHAT_ID": "999888777",
             }):
            from app.services import trial_expiry_scheduler
            # 모듈 레벨 캐시 우회를 위해 직접 호출
            trial_expiry_scheduler._send_admin_telegram(stats)

        mock_post.assert_called_once()
        call_args = mock_post.call_args
        assert "test-token-123" in call_args.args[0]
        assert "D-3" in call_args.kwargs["json"]["text"] or "d3" in call_args.kwargs["json"]["text"].lower() or "3건" in call_args.kwargs["json"]["text"]

    def test_no_token_skips_telegram(self):
        """TELEGRAM_BOT_TOKEN 없으면 httpx.post 호출 안 함"""
        stats = {"d3_sent": 2, "d1_sent": 1, "expired_locked": 0, "expired_notified": 0, "errors": 0}

        with patch("httpx.post") as mock_post, \
             patch.dict("os.environ", {
                 "TELEGRAM_BOT_TOKEN": "",
                 "TELEGRAM_ALERT_CHAT_ID": "999888777",
             }, clear=False):
            from app.services.trial_expiry_scheduler import _send_admin_telegram
            _send_admin_telegram(stats)

        mock_post.assert_not_called()

    def test_error_count_included_in_message(self):
        """errors > 0 시 메시지에 포함"""
        stats = {"d3_sent": 0, "d1_sent": 0, "expired_locked": 3, "expired_notified": 3, "errors": 2}

        with patch("httpx.post") as mock_post, \
             patch.dict("os.environ", {
                 "TELEGRAM_BOT_TOKEN": "tok",
                 "TELEGRAM_ALERT_CHAT_ID": "123",
             }):
            from app.services.trial_expiry_scheduler import _send_admin_telegram
            _send_admin_telegram(stats)

        mock_post.assert_called_once()
        message_text = mock_post.call_args.kwargs["json"]["text"]
        assert "오류" in message_text or "errors" in message_text.lower()


# ──────────────────────────────────────────────────────────────────────────────
# 중복방지 표식이 «라이센스 행» 에 있는가 (2026-09-16)
#
# 예전 표식은 TrialRegistration 행에만 있었다. 그 행이 없는 고객
# (POST /api/auth/register 계정 · 전화번호 없이 이관된 회원)은
#   · 경고 메일: 표식을 못 남겨 1시간마다 다시 발송 → 하루 24통
#   · 만료 알림: `if trial_reg and ...` 에 막혀 아예 미발송 → 말없이 잠김
# 였다. 아래 테스트가 그 두 갈래를 잡는다.
# ──────────────────────────────────────────────────────────────────────────────

class TestNoTrialRegistrationCustomer:
    def _run(self, lic, user, trial_reg, expiry, sender_name):
        from unittest.mock import patch as _patch
        with _patch("app.services.trial_expiry_scheduler.SessionLocal") as mock_sl,              _patch("app.services.trial_expiry_scheduler.License") as mock_lic_cls,              _patch("app.services.trial_expiry_scheduler.User") as mock_user_cls,              _patch("app.services.trial_expiry_scheduler.TrialRegistration") as mock_tr_cls,              _patch("app.services.trial_expiry_scheduler.check_expiry_status") as mock_expiry,              _patch("app.services.trial_expiry_scheduler.stop_user_trading", None),              _patch(f"app.services.trial_expiry_scheduler.{sender_name}") as mock_send:

            mock_db = MagicMock()
            mock_sl.return_value = mock_db

            def query_dispatch(model):
                q = MagicMock()
                if model is mock_lic_cls:
                    q.filter.return_value.all.return_value = [lic]
                elif model is mock_user_cls:
                    q.filter.return_value.first.return_value = user
                elif model is mock_tr_cls:
                    q.filter.return_value.first.return_value = trial_reg
                return q
            mock_db.query.side_effect = query_dispatch
            mock_expiry.return_value = expiry
            mock_send.return_value = True

            from app.services.trial_expiry_scheduler import _run_expiry_check
            stats = _run_expiry_check()
        return stats, mock_send

    def test_d3_marks_license_so_next_hour_does_not_resend(self):
        """★핵심★ TrialRegistration 이 없어도 두 번째 주기에는 다시 안 보낸다."""
        lic = _make_license(days_offset=3)
        user = _make_user(user_id=lic.user_id)
        expiry = {"is_expired": False, "days_left": 3}

        stats, mock_send = self._run(lic, user, None, expiry, "send_expiry_warning")
        assert stats["d3_sent"] == 1
        mock_send.assert_called_once()
        # 표식이 «이 만료일에 대해» 라이센스 행에 남았다
        assert lic.d3_notified_for == lic.end_date

        # 같은 라이센스로 한 시간 뒤 다시 돈다 → 재발송 없음
        stats2, mock_send2 = self._run(lic, user, None, expiry, "send_expiry_warning")
        assert stats2["d3_sent"] == 0
        mock_send2.assert_not_called()

    def test_d1_marks_license_so_next_hour_does_not_resend(self):
        lic = _make_license(days_offset=1)
        user = _make_user(user_id=lic.user_id)
        expiry = {"is_expired": False, "days_left": 1}

        stats, _ = self._run(lic, user, None, expiry, "send_expiry_warning")
        assert stats["d1_sent"] == 1
        assert lic.d1_notified_for == lic.end_date

        stats2, mock_send2 = self._run(lic, user, None, expiry, "send_expiry_warning")
        assert stats2["d1_sent"] == 0
        mock_send2.assert_not_called()

    def test_expired_notice_goes_out_without_trial_registration(self):
        """★핵심★ 체험 경로를 안 거친 고객도 «왜 잠겼는지» 안내를 받는다."""
        lic = _make_license(days_offset=-1)
        user = _make_user(user_id=lic.user_id)
        expiry = {"is_expired": True, "days_left": -1}

        stats, mock_send = self._run(lic, user, None, expiry, "send_expiry_notification")
        assert stats["expired_locked"] == 1
        assert stats["expired_notified"] == 1
        mock_send.assert_called_once()
        assert lic.expired_notified_for == lic.end_date

    def test_renewal_reopens_the_notice(self):
        """갱신으로 만료일이 밀리면 다음 주기 D-3 안내가 다시 나간다."""
        lic = _make_license(days_offset=3)
        user = _make_user(user_id=lic.user_id)
        expiry = {"is_expired": False, "days_left": 3}

        self._run(lic, user, None, expiry, "send_expiry_warning")
        assert lic.d3_notified_for == lic.end_date

        # 고객이 갱신했다 → end_date 가 한 달 뒤로 밀린다
        lic.end_date = lic.end_date + timedelta(days=30)
        stats2, mock_send2 = self._run(lic, user, None, expiry, "send_expiry_warning")
        assert stats2["d3_sent"] == 1
        mock_send2.assert_called_once()

    def test_legacy_trial_registration_flag_still_blocks_resend(self):
        """이미 옛 표식으로 보낸 고객에게 중복 발송하지 않는다(이관 안전)."""
        lic = _make_license(days_offset=3)
        user = _make_user(user_id=lic.user_id)
        trial_reg = _make_trial_reg(d3_notified=True)
        expiry = {"is_expired": False, "days_left": 3}

        stats, mock_send = self._run(lic, user, trial_reg, expiry, "send_expiry_warning")
        assert stats["d3_sent"] == 0
        mock_send.assert_not_called()

    def test_send_failure_does_not_mark(self):
        """메일이 안 나갔으면 표식을 남기지 않는다(다음 주기에 재시도)."""
        from unittest.mock import patch as _patch
        lic = _make_license(days_offset=3)
        user = _make_user(user_id=lic.user_id)
        expiry = {"is_expired": False, "days_left": 3}

        with _patch("app.services.trial_expiry_scheduler.SessionLocal") as mock_sl,              _patch("app.services.trial_expiry_scheduler.License") as mock_lic_cls,              _patch("app.services.trial_expiry_scheduler.User") as mock_user_cls,              _patch("app.services.trial_expiry_scheduler.TrialRegistration") as mock_tr_cls,              _patch("app.services.trial_expiry_scheduler.check_expiry_status") as mock_expiry,              _patch("app.services.trial_expiry_scheduler.send_expiry_warning") as mock_send:
            mock_db = MagicMock()
            mock_sl.return_value = mock_db

            def query_dispatch(model):
                q = MagicMock()
                if model is mock_lic_cls:
                    q.filter.return_value.all.return_value = [lic]
                elif model is mock_user_cls:
                    q.filter.return_value.first.return_value = user
                elif model is mock_tr_cls:
                    q.filter.return_value.first.return_value = None
                return q
            mock_db.query.side_effect = query_dispatch
            mock_expiry.return_value = expiry
            mock_send.return_value = False   # SendGrid 실패

            from app.services.trial_expiry_scheduler import _run_expiry_check
            _run_expiry_check()

        assert lic.d3_notified_for is None
