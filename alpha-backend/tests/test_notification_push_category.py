"""test_notification_push_category.py — 끈 「시스템 알림」 은 이 경로에서도 안 나간다.

BACKLOG `ˡᶜⁿ-a³ᵇ` 자리다. `notification_service._fcm_push` 는 `DeviceToken` 을 직접
읽어 `messaging.send` 를 불렀고 토글을 **한 번도 안 봤다** — 폰 「설정 → 시스템 알림」
을 끈 고객에게도 환영 안내·만료 예고·만료·결제 확인 푸시가 그대로 갔다.

여기서 재는 것:
1. 껐으면 `messaging.send` 가 **0회** 불리고 `_fcm_push` 가 **0** 을 돌린다(§178 —
   안 보낸 것을 보냈다고 세지 않는다).
2. 켜져 있으면 종전 그대로 단말 수만큼 보낸다.
3. 토글을 **못 읽는** 회에는 보내는 쪽으로 물러난다(설정 조회 실패가 알림을 죽이지 않는다).
4. 넷(환영·만료예고·만료·결제확인)의 기본 카테고리가 `system` 이다 — 알림함 타입
   `SYSTEM` 과 같은 한 벌.
"""

import sys
import types
from unittest.mock import MagicMock, patch


def _fake_messaging():
    """`from firebase_admin import messaging` 이 집어 가는 가짜 모듈."""
    messaging = types.SimpleNamespace(
        Message=MagicMock(return_value=object()),
        Notification=MagicMock(return_value=object()),
        send=MagicMock(return_value="ok"),
    )
    firebase_admin = types.ModuleType("firebase_admin")
    firebase_admin.messaging = messaging
    return firebase_admin, messaging


def _db_with_tokens(n: int):
    db = MagicMock()
    tokens = [MagicMock(token=f"tok-{i}", is_active=True) for i in range(n)]
    db.query.return_value.filter.return_value.all.return_value = tokens
    return db


def _run_push(enabled, token_count=2, category=None):
    """토글 값을 정해 두고 `_fcm_push` 를 한 번 태운다. (보낸 수, send 호출수) 를 돌린다."""
    from app.services import notification_service as ns

    firebase_admin, messaging = _fake_messaging()
    db = _db_with_tokens(token_count)
    kwargs = {} if category is None else {"category": category}
    with patch.dict(sys.modules, {"firebase_admin": firebase_admin}):
        with patch.object(ns, "_push_category_enabled", return_value=enabled) as gate:
            sent = ns._fcm_push(7, "제목", "본문", db, **kwargs)
    return sent, messaging.send.call_count, gate


class TestCategoryGate:
    def test_off_sends_nothing(self):
        sent, calls, _ = _run_push(enabled=False)
        assert calls == 0

    def test_off_reports_zero(self):
        """보내지 않았으면 0 이다 — 단말이 둘 있어도 「2통 보냈다」 가 되면 안 된다."""
        sent, _, _ = _run_push(enabled=False)
        assert sent == 0

    def test_on_still_sends(self):
        sent, calls, _ = _run_push(enabled=True, token_count=2)
        assert (sent, calls) == (2, 2)

    def test_gate_is_asked_with_system_category(self):
        from app.services.user_push import CATEGORY_SYSTEM

        _, _, gate = _run_push(enabled=True, token_count=1)
        assert gate.call_args.args[1] == CATEGORY_SYSTEM

    def test_explicit_category_is_passed_through(self):
        _, _, gate = _run_push(enabled=True, token_count=1, category="execution")
        assert gate.call_args.args[1] == "execution"


class TestGateFallsBackToSending:
    """토글을 못 읽는 것과 «껐다» 는 다르다 — 모르면 보낸다(알림을 죽이지 않는다)."""

    def test_unreadable_prefs_still_send(self):
        from app.services import notification_service as ns

        with patch("app.api.routes.push.is_category_enabled", side_effect=RuntimeError("db down")):
            assert ns._push_category_enabled(7, "system", MagicMock()) is True

    def test_disabled_prefs_block(self):
        from app.services import notification_service as ns

        with patch("app.api.routes.push.is_category_enabled", return_value=False):
            assert ns._push_category_enabled(7, "system", MagicMock()) is False

    def test_borrowed_session_is_used(self):
        """이미 열린 세션으로 읽는다 — 발송마다 세션을 또 열지 않는다."""
        from app.services import notification_service as ns

        db = MagicMock()
        with patch("app.api.routes.push.is_category_enabled", return_value=True) as f:
            ns._push_category_enabled(7, "system", db)
        assert f.call_args.args[2] is db


class TestDefaultCategoryMatchesInbox:
    """이 파일이 보내는 넷은 알림함 타입이 전부 `SYSTEM` 이다 — 푸시 토글도 같은 자리."""

    def test_default_category_is_system(self):
        import inspect

        from app.services import notification_service as ns
        from app.services.user_push import CATEGORY_SYSTEM

        default = inspect.signature(ns._fcm_push).parameters["category"].default
        assert default == CATEGORY_SYSTEM

    def test_inbox_types_are_all_system(self):
        from app.services import notification_service as ns

        assert (ns.WELCOME_INBOX_TYPE, ns.EXPIRY_INBOX_TYPE, ns.PAYMENT_INBOX_TYPE) == (
            "SYSTEM", "SYSTEM", "SYSTEM",
        )

    def test_same_category_as_license_reminder(self):
        """`license_reminder` 가 이미 고른 값과 갈리지 않는다(한 벌로 둔다)."""
        import inspect

        from app.services import notification_service as ns
        from app.services.license_reminder import LICENSE_PUSH_CATEGORY

        assert inspect.signature(ns._fcm_push).parameters["category"].default == LICENSE_PUSH_CATEGORY
