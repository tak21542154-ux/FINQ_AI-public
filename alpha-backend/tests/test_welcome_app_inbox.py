# -*- coding: utf-8 -*-
"""무료체험 환영 안내가 **앱 알림함에도** 남는다 — 메일·푸시가 둘 다 0통인 자리.

★무엇이 있었나(2026-09-19 · 소스로 셌다)★
`send_welcome_notification` 의 통로는 둘뿐이었고, **가입 직후에는 둘 다 0통이
되는 길**이 있다.

⑴ FCM 푸시는 여기서 **구조적으로 0통**이다. `_fcm_push` 는 `DeviceToken` 이
   없으면 `return 0` 인데, 그 행은 **로그인한** 고객이 `/api/push/register`
   (`api/routes/push.py:83` — `Depends(get_current_user)`)를 불러야 생긴다.
   이 함수는 `/api/trial/register` 가 계정을 만든 **바로 그 요청 안**에서
   불리므로 토큰이 있을 수 없다.
⑵ 메일은 폼에서 이메일을 비운 가입이면 `01012345678@trial.alpha.local`
   (`api/routes/trial.py:391`)로 간다 — 아무에게도 닿지 않는다.

그래서 무료체험을 막 시작한 고객이 「내 라이센스 키가 무엇인가 · 체험이 언제
끝나는가」 를 앱 안에서 확인할 자리가 **0곳**이었다. 결제 확인(`ᵖᵃʸ`)이 겪던 그
병이고, 고치는 길도 같은 한 벌(`app_inbox.save_user_inbox_message`)이다.

이 시험이 깨지면 = 환영 안내가 다시 메일·푸시 두 통로로 돌아갔거나, 주인을 안
가려 **남의 라이센스 키가 전체 공지로** 새어 나가게 됐다는 뜻이다.
"""
from __future__ import annotations

import inspect

import pytest

import app.services.app_inbox as app_inbox
import app.services.notification_service as ns

#: 폰 알림 화면이 아는 아이콘 다섯(`alpha-mobile/app/notifications.tsx`).
APP_KNOWN_TYPES = {"execution", "target", "stop_loss", "system", "signal"}


class _FakeReg:
    def __init__(self):
        self.welcome_sent = False


class _FakeDB:
    """`TrialRegistration` 조회 한 줄만 흉내 낸다 — 실제 DB 를 타지 않는다."""

    def __init__(self, reg=None):
        self._reg = reg
        self.commits = 0

    def query(self, *_a, **_k):
        return self

    def filter(self, *_a, **_k):
        return self

    def first(self):
        return self._reg

    def commit(self):
        self.commits += 1


@pytest.fixture
def channels(monkeypatch):
    """세 통로를 각각 붙잡는다. 어느 쪽도 실제 DB·네트워크를 타지 않는다."""
    inbox: list = []
    mails: list = []
    pushes: list = []

    def _save(user_id, title, content, message_type=app_inbox.BOT_ALERT_TYPE):
        inbox.append((user_id, title, content, message_type))
        return True

    monkeypatch.setattr(app_inbox, "save_user_inbox_message", _save)
    monkeypatch.setattr(ns, "_sendgrid_send",
                        lambda to, subject, html: (mails.append((to, subject)), True)[1])
    monkeypatch.setattr(ns, "_fcm_push",
                        lambda uid, title, body, db: (pushes.append((uid, title, body)), 0)[1])
    return inbox, mails, pushes


def _send(*, email="a@b.com", uid=42, broker="키움", trial_end="2026-09-26", db=None):
    return ns.send_welcome_notification(
        db=db if db is not None else _FakeDB(),
        user_id=uid,
        full_name="홍길동",
        email=email,
        license_key="KEY-001",
        broker=broker,
        trial_end=trial_end,
    )


# ── 알림함에 정말 남는가 ────────────────────────────────────────────────
def test_inbox_row_is_written(channels):
    inbox, _, _ = channels
    _send()
    assert len(inbox) == 1, "무료체험 환영이 앱 알림함에 한 줄도 안 남았다"


def test_inbox_row_is_written_even_when_mail_fails(monkeypatch, channels):
    """메일이 터져도 행은 이미 적혀 있어야 한다 — 그래서 **먼저** 적는다."""
    inbox, _, _ = channels
    monkeypatch.setattr(ns, "_sendgrid_send",
                        lambda *a, **k: (_ for _ in ()).throw(RuntimeError("SendGrid down")))
    with pytest.raises(RuntimeError):
        _send()
    assert len(inbox) == 1


def test_inbox_row_is_written_for_dummy_trial_email(channels):
    """폼에서 이메일을 비운 가입 — 메일은 `@trial.alpha.local` 로 가서 안 닿는다."""
    inbox, _, _ = channels
    _send(email="01012345678@trial.alpha.local")
    assert len(inbox) == 1


def test_inbox_row_belongs_to_that_customer_only(channels):
    """`user_id` 가 ``None`` 이면 전체 공지가 된다 — 남의 라이센스 키가 새어 나간다."""
    inbox, _, _ = channels
    _send(uid=77)
    assert inbox[0][0] == 77


def test_inbox_is_written_before_mail_and_push(monkeypatch):
    """차례가 뒤집히면 메일이 터진 회에 행이 안 남는다."""
    order: list = []
    monkeypatch.setattr(app_inbox, "save_user_inbox_message",
                        lambda *a, **k: (order.append("inbox"), True)[1])
    monkeypatch.setattr(ns, "_sendgrid_send", lambda *a, **k: (order.append("mail"), True)[1])
    monkeypatch.setattr(ns, "_fcm_push", lambda *a, **k: (order.append("push"), 0)[1])
    _send()
    assert order == ["inbox", "mail", "push"]


# ── 앱이 그릴 수 있는 행인가 ─────────────────────────────────────────────
def test_inbox_type_is_known_to_the_app(channels):
    """앱이 아는 다섯 밖으로 나가면 아이콘이 빈다."""
    from app.api.routes.notifications import _MESSAGE_TYPE_MAP

    inbox, _, _ = channels
    _send()
    assert inbox[0][3] == ns.WELCOME_INBOX_TYPE
    assert _MESSAGE_TYPE_MAP.get(ns.WELCOME_INBOX_TYPE) in APP_KNOWN_TYPES


def test_inbox_type_matches_the_other_subscription_notices():
    """구독 안내는 한 벌로 `system` 이다 — 매매 «신호» 가 아니다."""
    from app.services.license_reminder import LICENSE_INBOX_TYPE

    assert ns.WELCOME_INBOX_TYPE == ns.PAYMENT_INBOX_TYPE == LICENSE_INBOX_TYPE


# ── 문구를 새로 짓지 않았는가(§178) ──────────────────────────────────────
def test_inbox_title_is_the_push_title(channels):
    inbox, _, pushes = channels
    _send()
    assert inbox[0][1] == ns.WELCOME_PUSH_TITLE
    assert pushes[0][1] == ns.WELCOME_PUSH_TITLE


def test_inbox_body_contains_the_push_body_verbatim(channels):
    inbox, _, pushes = channels
    _send()
    assert pushes[0][2] in inbox[0][2]


def test_inbox_body_carries_the_license_key(channels):
    inbox, _, _ = channels
    _send()
    assert "KEY-001" in inbox[0][2]


def test_inbox_body_carries_broker_and_trial_end(channels):
    """메일 표에만 있던 두 칸 — 앱에서도 같은 값을 본다."""
    inbox, _, _ = channels
    _send(broker="키움", trial_end="2026-09-26")
    body = inbox[0][2]
    assert "연동 증권사: 키움" in body
    assert "체험 종료일: 2026-09-26" in body


@pytest.mark.parametrize("broker,trial_end", [("", "2026-09-26"), ("키움", ""), ("", "")])
def test_unknown_fields_get_no_line_at_all(channels, broker, trial_end):
    """빈칸을 적으면 «모른다» 가 «없다» 로 읽힌다(§178)."""
    inbox, _, _ = channels
    _send(broker=broker, trial_end=trial_end)
    body = inbox[0][2]
    if not broker:
        assert "연동 증권사" not in body
    if not trial_end:
        assert "체험 종료일" not in body
    assert not body.rstrip().endswith(":")


# ── 종전 동작은 한 글자도 안 바뀌었는가 ───────────────────────────────────
def test_mail_and_push_are_still_one_each(channels):
    """알림함 행이 늘었다고 발송이 늘지 않는다(ˢⁿᵖ-c·ᶜᵖⁿ-c 의 미룸)."""
    _, mails, pushes = channels
    _send()
    assert len(mails) == 1
    assert len(pushes) == 1


def test_welcome_sent_still_means_the_mail_went_out(monkeypatch, channels):
    """알림함 성공을 섞으면 메일이 안 나간 회가 「보냈다」 가 된다."""
    reg = _FakeReg()
    db = _FakeDB(reg)
    monkeypatch.setattr(ns, "_sendgrid_send", lambda *a, **k: False)
    _send(db=db)
    assert reg.welcome_sent is False, "메일이 실패했는데 welcome_sent 가 True 가 됐다"


def test_welcome_sent_is_set_when_the_mail_goes_out(channels):
    reg = _FakeReg()
    db = _FakeDB(reg)
    _send(db=db)
    assert reg.welcome_sent is True


def test_inbox_failure_does_not_stop_the_mail(monkeypatch, channels):
    """알림함이 터져도 메일·푸시는 종전대로 나간다."""
    _, mails, pushes = channels
    monkeypatch.setattr(app_inbox, "save_user_inbox_message",
                        lambda *a, **k: (_ for _ in ()).throw(RuntimeError("DB down")))
    _send()
    assert len(mails) == 1 and len(pushes) == 1


def test_signature_is_unchanged(channels):
    """호출부(`api/routes/trial.py`)가 부르는 모양이 그대로여야 한다."""
    inspect.signature(ns.send_welcome_notification).bind(
        db=_FakeDB(), user_id=1, full_name="홍길동", email="a@b.com",
        license_key="KEY-001", broker="키움", trial_end="2026-09-26",
    )
