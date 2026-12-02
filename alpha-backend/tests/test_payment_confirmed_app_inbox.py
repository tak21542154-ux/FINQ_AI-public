# -*- coding: utf-8 -*-
"""결제 확인이 **앱 알림함에도** 남는다 — 메일·푸시를 못 받는 고객을 위해.

★무엇이 있었나(2026-09-19 · 소스로 셌다)★
`send_payment_confirmed_notification` 의 통로는 둘뿐이었다 —
⑴ SendGrid 메일: 계정에 이메일이 없으면(`trial.py:393` 이 만드는
   `01012345678@trial.alpha.local` 같은 계정) **건너뛴다**. 스팸함으로 가도 0통이다.
⑵ FCM 푸시: `DeviceToken` 이 없으면 0통이고, 받았어도 **다시 볼 수 없다.**

그래서 **돈을 낸 고객**이 「입금이 반영됐는가 · 새 만료일이 언제인가 · 내
라이센스 키가 무엇인가」 를 앱 안에서 확인할 자리가 **0곳**이었다.
코인 봇(`ˢⁿᵖ-b′`)·예약매매 엔진(`ˢⁿᵖ-b′³`)·주문 체결(`ˢⁿᵖ-b′³ᵇ`)·만료 예고
(`ˡᶜⁿ-a`)가 겪던 그 병이고, 고치는 길도 같은 한 벌
(`app_inbox.save_user_inbox_message`)이다.

이 시험이 깨지면 = 결제 확인이 다시 메일·푸시 두 통로로 돌아갔거나, 주인을 안
가려 **남의 라이센스 키가 전체 공지로** 새어 나가게 됐다는 뜻이다.
"""
from __future__ import annotations

import pytest

import app.services.app_inbox as app_inbox
import app.services.notification_service as ns

#: 폰 알림 화면이 아는 아이콘 다섯(`alpha-mobile/app/notifications.tsx`).
APP_KNOWN_TYPES = {"execution", "target", "stop_loss", "system", "signal"}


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
                        lambda uid, title, body, db: (pushes.append((uid, title, body)), 1)[1])
    return inbox, mails, pushes


def _send(*, email="a@b.com", is_new=True, prev="", license_type="starter", uid=42):
    return ns.send_payment_confirmed_notification(
        db=object(),
        user_id=uid,
        full_name="홍길동",
        email=email,
        license_key="KEY-001",
        license_type=license_type,
        end_date="2026-10-16",
        is_new=is_new,
        prev_end_date=prev,
    )


# ── 알림함에 정말 남는가 ────────────────────────────────────────────────
def test_inbox_row_is_written(channels):
    inbox, _, _ = channels
    _send()
    assert len(inbox) == 1, "결제 확인이 앱 알림함에 한 줄도 안 남았다"


def test_inbox_row_is_written_even_without_email(channels):
    """이메일이 없는 계정 — 종전에는 메일 0통 + 푸시뿐이라 «다시 볼» 자리가 없었다."""
    inbox, mails, _ = channels
    assert _send(email="") is False
    assert mails == []
    assert len(inbox) == 1


def test_inbox_row_belongs_to_the_payer_only(channels):
    """`user_id` 가 ``None`` 이면 전체 공지가 된다 — 남의 라이센스 키가 새어 나간다."""
    inbox, _, _ = channels
    _send(uid=77)
    assert inbox[0][0] == 77


def test_inbox_type_is_known_to_the_app(channels):
    """앱이 아는 다섯 밖으로 나가면 아이콘이 빈다."""
    from app.api.routes.notifications import _MESSAGE_TYPE_MAP

    inbox, _, _ = channels
    _send()
    mapped = _MESSAGE_TYPE_MAP.get(inbox[0][3])
    assert mapped in APP_KNOWN_TYPES, (inbox[0][3], mapped)


def test_inbox_type_is_system_not_signal(channels):
    """구독 안내는 매매 «신호» 가 아니다 — 만료 예고와 같은 타입이어야 한다."""
    from app.services.license_reminder import LICENSE_INBOX_TYPE

    inbox, _, _ = channels
    _send()
    assert inbox[0][3] == ns.PAYMENT_INBOX_TYPE == LICENSE_INBOX_TYPE


# ── 무슨 말을 적는가 ────────────────────────────────────────────────────
def test_inbox_says_the_same_thing_as_the_push(channels):
    """채널마다 다른 말을 하면 고객이 한 사건을 두 가지로 읽는다."""
    inbox, _, pushes = channels
    _send()
    _, push_title, push_body = pushes[0]
    assert inbox[0][1] == push_title
    assert push_body in inbox[0][2]


def test_inbox_carries_the_key_and_end_date(channels):
    """메일 표에만 있던 칸 — 메일을 못 받는 고객이 앱에서 볼 수 있어야 한다."""
    inbox, _, _ = channels
    _send()
    body = inbox[0][2]
    assert "KEY-001" in body
    assert "2026-10-16" in body


def test_inbox_title_splits_new_from_extension(channels):
    inbox, _, _ = channels
    _send(is_new=True)
    _send(is_new=False, prev="2026-09-16")
    assert "시작" in inbox[0][2] or "확인" in inbox[0][1]
    assert "연장" in inbox[1][1]


def test_inbox_shows_previous_end_date_on_extension(channels):
    inbox, _, _ = channels
    _send(is_new=False, prev="2026-09-16")
    assert "2026-09-16" in inbox[0][2]


def test_inbox_omits_previous_end_date_when_unknown(channels):
    """모르는 값을 빈칸으로 적지 않는다(§178) — 줄 자체를 넣지 않는다."""
    inbox, _, _ = channels
    _send(is_new=False, prev="")
    assert "종전 종료일" not in inbox[0][2]


def test_inbox_omits_tier_line_for_unknown_tier(channels):
    inbox, _, _ = channels
    _send(license_type="nope-not-a-tier")
    assert "등급:" not in inbox[0][2]


@pytest.mark.parametrize("is_new", [True, False])
def test_inbox_body_is_compliant(channels, is_new):
    """CLAUDE.md — '자동매매'·수익보장·투자자문 표현 0건."""
    inbox, _, _ = channels
    _send(is_new=is_new, prev="2026-09-16")
    body = inbox[0][2] + inbox[0][1]
    for banned in ("자동매매", "수익보장", "수익 보장", "원금보장", "추천 종목"):
        assert banned not in body, banned


# ── 통로끼리 서로를 막지 않는가 ─────────────────────────────────────────
def test_inbox_is_written_before_the_outside_channels(monkeypatch):
    """메일·푸시가 터져도 행은 이미 적혀 있어야 한다."""
    order: list = []

    monkeypatch.setattr(app_inbox, "save_user_inbox_message",
                        lambda *a, **k: (order.append("inbox"), True)[1])

    def _boom_mail(to, subject, html):
        order.append("mail")
        raise RuntimeError("SendGrid down")

    monkeypatch.setattr(ns, "_sendgrid_send", _boom_mail)
    monkeypatch.setattr(ns, "_fcm_push", lambda *a, **k: 0)

    with pytest.raises(RuntimeError):
        _send()
    assert order == ["inbox", "mail"]


def test_inbox_failure_does_not_stop_mail_or_push(channels, monkeypatch):
    _, mails, pushes = channels
    monkeypatch.setattr(app_inbox, "save_user_inbox_message",
                        lambda *a, **k: (_ for _ in ()).throw(RuntimeError("DB down")))
    assert _send() is True
    assert len(mails) == 1 and len(pushes) == 1


def test_return_value_still_means_mail_was_sent(channels, monkeypatch):
    """알림함 성공을 돌려주는 값에 섞으면 메일이 안 나간 회가 「나갔다」 가 된다."""
    monkeypatch.setattr(ns, "_sendgrid_send", lambda *a, **k: False)
    assert _send() is False


def test_push_is_not_sent_twice(channels):
    """여기서 느는 것은 DB 한 줄이다 — 발송 횟수는 종전 그대로(BACKLOG ˢⁿᵖ-c)."""
    _, mails, pushes = channels
    _send()
    assert len(mails) == 1
    assert len(pushes) == 1
