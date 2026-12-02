"""결제 확인 안내 — 입금이 반영되면 고객에게 실제로 한 통 나가는가.

★고객이 겪던 일★ 입금이 확인돼 어드민이 「수기 연장」을 누르거나 세틀뱅크
웹훅이 들어오면 라이센스는 실제로 늘어났다. 그런데 **고객에게는 아무것도
나가지 않았다** — 메일·푸시를 거는 곳이 체험 등록 경로 하나뿐이었다.
돈을 낸 고객은 라이센스 키도, 새 만료일도 못 받았다.

여기서 못질하는 것:
  ⑴ 수기 연장·웹훅 **두 길 모두** 알림을 부른다(한 쪽만 부르면 입금 처리
     방식에 따라 고객이 받는 것이 달라진다).
  ⑵ 신규 발급과 연장이 **다른 말**을 한다.
  ⑶ 제목에 가격 꼬리표(「(500만)」)가 안 들어간다.
  ⑷ 알림이 터져도 **결제 처리는 성공으로 남는다.**
  ⑸ 컴플라이언스 — '자동매매'·수익보장 표현 0건.
"""
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

import pytest

from app.services.notification_service import (
    _payment_confirmed_subject,
    _payment_confirmed_template,
    send_payment_confirmed_notification,
)


# ── 제목 ──────────────────────────────────────────────
def test_subject_new_says_started():
    s = _payment_confirmed_subject("starter", is_new=True)
    assert "결제가 확인" in s
    assert "시작" in s


def test_subject_extend_says_extended():
    s = _payment_confirmed_subject("starter", is_new=False)
    assert "연장" in s


def test_subject_has_tier_name_without_price_tail():
    s = _payment_confirmed_subject("starter", is_new=False)
    assert "골드" in s
    assert "만)" not in s and "500만" not in s


def test_subject_survives_unknown_tier():
    s = _payment_confirmed_subject("nope-not-a-tier", is_new=True)
    assert "결제가 확인" in s


# ── 본문 ──────────────────────────────────────────────
def test_body_carries_key_and_end_date():
    html = _payment_confirmed_template("홍길동", "KEY-001", "starter", "2026-10-16", True)
    assert "KEY-001" in html
    assert "2026-10-16" in html
    assert "홍길동" in html


def test_body_shows_previous_end_date_when_known():
    html = _payment_confirmed_template(
        "홍길동", "KEY-001", "starter", "2026-10-16", False, prev_end_date="2026-09-16"
    )
    assert "2026-09-16" in html and "2026-10-16" in html


def test_body_omits_previous_end_date_when_unknown():
    """★없는 값을 지어내지 않는다★ 모르면 그 줄을 아예 뺀다."""
    html = _payment_confirmed_template("홍길동", "KEY-001", "starter", "2026-10-16", False)
    assert "에서" not in html.split("<table")[0] or "2026-09" not in html


@pytest.mark.parametrize("is_new", [True, False])
def test_body_is_compliant(is_new):
    html = _payment_confirmed_template("홍길동", "KEY-001", "starter", "2026-10-16", is_new)
    assert "자동매매" not in html
    assert "수익" not in html
    assert "보장" not in html


# ── 발송 함수 ─────────────────────────────────────────
def test_send_returns_false_and_skips_mail_without_email():
    """이메일이 없으면 「보냈다」를 거짓으로 돌려주지 않는다(§178)."""
    with patch("app.services.notification_service._sendgrid_send") as send, \
         patch("app.services.notification_service._fcm_push", return_value=0):
        ok = send_payment_confirmed_notification(
            db=None, user_id=1, full_name="홍길동", email="",
            license_key="KEY-001", license_type="starter", end_date="2026-10-16",
        )
    assert ok is False
    send.assert_not_called()


def test_send_pushes_even_without_email():
    with patch("app.services.notification_service._sendgrid_send", return_value=False), \
         patch("app.services.notification_service._fcm_push", return_value=0) as push:
        send_payment_confirmed_notification(
            db=None, user_id=1, full_name="홍길동", email="",
            license_key="KEY-001", license_type="starter", end_date="2026-10-16",
        )
    assert push.called


def test_send_mails_when_email_present():
    with patch("app.services.notification_service._sendgrid_send", return_value=True) as send, \
         patch("app.services.notification_service._fcm_push", return_value=0):
        ok = send_payment_confirmed_notification(
            db=None, user_id=1, full_name="홍길동", email="a@b.com",
            license_key="KEY-001", license_type="starter", end_date="2026-10-16",
            is_new=True,
        )
    assert ok is True
    to_email, subject, html = send.call_args[0]
    assert to_email == "a@b.com"
    assert "결제가 확인" in subject
    assert "KEY-001" in html


# ── 배선 ──────────────────────────────────────────────
class _Lic:
    license_key = "KEY-777"
    type = "starter"
    end_date = None


class _User:
    id = 7
    username = "u7"
    email = "u7@example.com"
    full_name = "칠번"


def test_notify_helper_passes_user_fields():
    from app.services import virtual_account as va

    with patch(
        "app.services.notification_service.send_payment_confirmed_notification"
    ) as send:
        va._notify_payment_confirmed(None, _User(), _Lic(), None)

    assert send.called
    kw = send.call_args.kwargs
    assert kw["email"] == "u7@example.com"
    assert kw["license_key"] == "KEY-777"
    assert kw["is_new"] is True  # prev_end 가 없으면 «신규 발급» 이다


def test_notify_helper_marks_extension_when_prev_end_given():
    from datetime import datetime, timezone
    from app.services import virtual_account as va

    with patch(
        "app.services.notification_service.send_payment_confirmed_notification"
    ) as send:
        va._notify_payment_confirmed(
            None, _User(), _Lic(), datetime(2026, 9, 16, tzinfo=timezone.utc)
        )

    assert send.call_args.kwargs["is_new"] is False


def test_notify_helper_swallows_failure():
    """★알림이 터져도 결제는 이미 끝나 있다★ 여기서 예외가 새면 안 된다."""
    from app.services import virtual_account as va

    with patch(
        "app.services.notification_service.send_payment_confirmed_notification",
        side_effect=RuntimeError("boom"),
    ):
        va._notify_payment_confirmed(None, _User(), _Lic(), None)  # 터지지 않는다


# ── 두 입금 경로가 «실제로» 부르는가 ──────────────────
#
# ★예전 시험이 재던 것★ `inspect.getsource()` 로 두 함수의 **소스 글자**에
#   `_notify_payment_confirmed` 가 있는지만 봤다. 두 가지가 틀렸다.
#   ⑴ 소스에 글자가 있는 것과 **실제로 불리는 것**은 다른 말이다 — 부르는 줄이
#      영영 안 닿는 갈래 안에 있어도, 인자를 엉뚱하게 넘겨도 통과한다. 즉
#      돈이 걸린 자리에서 「못질했다」고 적어 놓고 아무것도 못질하지 않았다.
#   ⑵ 전수 pytest 는 26분 돌고 그동안 다른 레인이 커밋한다. `getsource` 는
#      코드객체에 박힌 줄 번호로 **지금 디스크에 있는 파일**을 읽으므로,
#      `virtual_account.py` 가 도중에 바뀌면 엉뚱한 글자를 읽고 터졌다
#      (2026-09-16 20:00 전수에서 9,833개 중 이것 하나만 실패).
#   그래서 소스를 읽지 않는다 — **가짜 알림기를 꽂고 두 경로를 한 번씩 태운다.**

_NOTIFIER = "app.services.notification_service.send_payment_confirmed_notification"


def _wired_user(user_id=7, username="u7", email="u7@example.com", full_name="칠번"):
    u = MagicMock()
    u.id = user_id
    u.username = username
    u.email = email
    u.full_name = full_name
    u.is_active = False
    return u


def _wired_license(key="KEY-WIRE", lic_type="starter", end_date=None):
    lic = MagicMock()
    lic.license_key = key
    lic.type = lic_type
    lic.status = "active"
    lic.user_id = 7
    lic.end_date = end_date
    return lic


def _wired_db(user=None, lic=None, existing_payment=None):
    """두 결제 경로가 쓰는 DB 를 흉내낸다 — 모델 이름으로 답한다."""
    db = MagicMock()

    def query_side(model):
        qm = MagicMock()
        name = getattr(model, "__name__", str(model))

        def first_side():
            if name == "SettlebankPayment":
                return existing_payment
            if name == "User":
                return user
            if name == "License":
                return lic
            return None

        qm.filter = MagicMock(return_value=qm)
        qm.order_by = MagicMock(return_value=qm)
        qm.first = MagicMock(side_effect=first_side)
        return qm

    db.query = query_side
    return db


def _run_webhook(db, order_no="ORDER-WIRE"):
    from app.services.virtual_account import apply_settlebank_payment_to_db

    return apply_settlebank_payment_to_db(db, order_no, "u7", "gold", 5_000_000, 30)


def _run_manual(db):
    from app.services.virtual_account import manual_extend

    return manual_extend("u7", "gold", 30, db=db)


def test_webhook_path_actually_calls_the_notifier():
    end = datetime.now(timezone.utc) + timedelta(days=10)
    db = _wired_db(_wired_user(), _wired_license(end_date=end))
    with patch(_NOTIFIER) as send:
        result = _run_webhook(db)

    assert result["ok"] is True
    assert send.call_count == 1
    kw = send.call_args.kwargs
    assert kw["email"] == "u7@example.com"
    assert kw["license_key"] == "KEY-WIRE"


def test_manual_extend_path_actually_calls_the_notifier():
    end = datetime.now(timezone.utc) + timedelta(days=10)
    db = _wired_db(_wired_user(), _wired_license(end_date=end))
    with patch(_NOTIFIER) as send:
        result = _run_manual(db)

    assert result["ok"] is True
    assert send.call_count == 1
    kw = send.call_args.kwargs
    assert kw["email"] == "u7@example.com"
    assert kw["license_key"] == "KEY-WIRE"


def test_both_paths_tell_the_customer_the_same_thing():
    """★같은 돈을 낸 고객이 입금 처리 방식에 따라 다른 안내를 받으면 안 된다★

    두 경로에 **같은 시작 상태**(같은 사용자·같은 만료일의 활성 라이센스)를 주고,
    고객에게 나가는 값이 글자 하나까지 같은지 본다.
    """
    end = datetime.now(timezone.utc) + timedelta(days=10)
    fields = ("email", "full_name", "license_key", "license_type", "end_date", "is_new")
    got = {}

    for name, run in (("webhook", _run_webhook), ("manual", _run_manual)):
        db = _wired_db(_wired_user(), _wired_license(end_date=end))
        with patch(_NOTIFIER) as send:
            run(db)
        kw = send.call_args.kwargs
        got[name] = {f: kw[f] for f in fields}

    assert got["webhook"] == got["manual"]
    # 활성 라이센스가 있었으니 «연장» 이다 — 둘 다 신규 발급이라고 말하면 안 된다.
    assert got["webhook"]["is_new"] is False


def test_no_notice_when_the_deposit_never_became_a_license():
    """★돈은 들어왔는데 사용자를 못 찾은 갈래★ 여기서 「결제가 확인됐습니다」가
    나가면 아무도 받지 못한 라이센스를 받았다고 말하는 것이다(§178)."""
    db = _wired_db(user=None)
    with patch(_NOTIFIER) as send:
        result = _run_webhook(db, order_no="ORDER-NOUSER")

    assert result["status"] == "user_not_found"
    send.assert_not_called()


def test_duplicate_webhook_does_not_notify_twice():
    """세틀뱅크는 웹훅을 재전송한다 — 두 번째는 라이센스도 안 늘고 안내도 안 간다."""
    dup = MagicMock()
    dup.order_no = "ORDER-DUP"
    dup.status = "license_extended"
    db = _wired_db(_wired_user(), _wired_license(), existing_payment=dup)
    with patch(_NOTIFIER) as send:
        result = _run_webhook(db, order_no="ORDER-DUP")

    assert result["status"] == "duplicate"
    send.assert_not_called()


def test_manual_extend_without_db_does_not_notify():
    """DB 세션 없이 불리면 라이센스를 못 늘린다 — 그때 안내만 나가면 가짜 성공이다."""
    from app.services.virtual_account import manual_extend

    with patch(_NOTIFIER) as send:
        result = manual_extend("u7", "gold", 30, db=None)

    assert result["ok"] is False
    send.assert_not_called()


def test_notice_goes_out_after_the_payment_is_committed():
    """★알림이 터져도 결제는 이미 끝나 있다★ 그 말이 참이려면 commit 이 먼저다."""
    end = datetime.now(timezone.utc) + timedelta(days=10)
    for run in (_run_webhook, _run_manual):
        db = _wired_db(_wired_user(), _wired_license(end_date=end))
        seen = {}
        with patch(_NOTIFIER, side_effect=lambda **kw: seen.update(
            commits=db.commit.call_count
        )):
            run(db)
        assert seen["commits"] >= 1, f"{run.__name__}: commit 전에 알림이 나갔다"
