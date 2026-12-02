# -*- coding: utf-8 -*-
"""만료 예고가 **앱 알림함에도** 남는다 — 그리고 같은 사건에 두 줄이 서지 않는다.

★무엇이 있었나(2026-09-19 · 소스로 셌다 · BACKLOG ᵖᵃʸ-b¹)★
`send_expiry_warning`(D-3·D-1)·`send_expiry_notification`(만료)의 통로는 메일과
FCM 푸시 **둘뿐**이었고, 둘 다 0통이 되는 길이 있다.
 ⑴ 메일 — 체험 가입 폼에서 이메일을 비우면 `01012345678@trial.alpha.local`
    (`api/routes/trial.py:391`)로 간다. 아무에게도 닿지 않는다.
 ⑵ 푸시 — `DeviceToken` 이 없으면 `_fcm_push` 는 `return 0` 이다.
그래서 돈을 내고 쓰는 고객이 「내 구독이 며칠 뒤 끊긴다」·「왜 앱이 안 열리는가」 를
**앱 어디에서도 못 보고** 끊길 수 있었다.

★왜 중복부터 셌나★ 만료 예고를 적는 길이 **둘**이다.
 · `trial_expiry_scheduler` — `main.py:281` 이 lifespan 에서 띄워 **1시간마다 자동**.
   D-3·D-1·만료. 장부는 `License.d3_notified_for`·`d1_notified_for`·`expired_notified_for`.
 · `license_reminder.run_daily_reminders` — docstring 은 「매일 09:00 cron」 이라
   적었지만 **자동으로 부르는 자리가 0곳**이다. 부르는 곳은 어드민 엔드포인트 둘
   (`license_reminder_admin.run_reminders` · `payment.run_reminder`)뿐이고 사람이
   눌러야 돈다. D-7·D-3·D-1·D0·D+3. 장부는 `UserActivityEvent(license_remind_d{N})`.
둘은 **서로의 장부를 보지 않는다.** D-3·D-1 은 양쪽에 다 있고 만료일도 겹치므로,
자동 루프가 돈 주기에 어드민이 버튼을 누르면 같은 예고가 알림함에 **두 줄** 선다.
그래서 «알림함에 적었는가» 만 세는 장부(`license_inbox_d{N}`)를 따로 두고 양쪽이
그 하나를 본다 — 발송 장부를 공유하면 한쪽이 메일을 보낸 주기에 다른 쪽의
텔레그램·디스코드가 통째로 막힌다(바깥 채널이 줄어드는 것은 여기서 고칠 일이 아니다).

이 시험이 깨지면 = 만료 예고가 다시 메일·푸시 두 통로로 돌아갔거나, 같은 사건이
고객의 알림함에 두 줄로 서게 됐다는 뜻이다.
"""
from __future__ import annotations

import os
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

os.environ.setdefault("ALPHA_SKIP_SCHEDULERS", "1")

import app.models.models  # noqa: F401 — 테이블 등록
import app.services.app_inbox as app_inbox
import app.services.license_reminder as lr
import app.services.notification_service as ns
from app.db.database import Base
from app.models.models import License, User, UserActivityEvent

#: 폰 알림 화면이 아는 아이콘 다섯(`alpha-mobile/app/notifications.tsx`).
APP_KNOWN_TYPES = {"execution", "target", "stop_loss", "system", "signal"}

KST = timezone(timedelta(hours=9))


# ──────────────────────────────────────────────────────────────────
# 판은 «진짜 DB» 로 깐다 — 장부 조회·기록이 이 조각의 본체라 흉내로는 못 잰다.
# ──────────────────────────────────────────────────────────────────

@pytest.fixture()
def db():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(autocommit=False, autoflush=False, bind=engine)()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture()
def user(db):
    u = User(username="hong", email="hong@example.com", hashed_password="x",
             full_name="홍길동", is_active=True)
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


@pytest.fixture()
def lic(db, user):
    obj = License(
        user_id=user.id,
        license_key="ALPHA-TEST-0001",
        type="trial",
        status="active",
        start_date=datetime.now(timezone.utc) - timedelta(days=4),
        end_date=datetime.now(timezone.utc) + timedelta(days=3),
    )
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


@pytest.fixture()
def channels(monkeypatch):
    """세 통로를 각각 붙잡는다 — 어느 쪽도 실제 네트워크를 타지 않는다."""
    inbox: list = []
    mails: list = []
    pushes: list = []

    def _save(user_id, title, content, message_type=app_inbox.BOT_ALERT_TYPE):
        inbox.append({"user_id": user_id, "title": title,
                      "content": content, "type": message_type})
        return True

    monkeypatch.setattr(app_inbox, "save_user_inbox_message", _save)
    monkeypatch.setattr(ns, "_sendgrid_send",
                        lambda to, subject, html: (mails.append((to, subject)), True)[1])
    monkeypatch.setattr(ns, "_fcm_push",
                        lambda uid, title, body, db: (pushes.append((uid, title, body)), 0)[1])
    return {"inbox": inbox, "mails": mails, "pushes": pushes}


def _warn(db, user, lic, days_left=3, **kw):
    return ns.send_expiry_warning(
        db=db, user_id=user.id, full_name="홍길동", email="hong@example.com",
        license_key=lic.license_key, days_left=days_left,
        license_type=lic.type, license_obj=lic, **kw,
    )


# ──────────────────────────────────────────────────────────────────
# ⑴ 고객이 얻는 것 — 만료 예고를 앱에서 «다시 볼 수 있다»
# ──────────────────────────────────────────────────────────────────

class TestRowAppears:

    def test_d3_warning_writes_one_row_for_that_customer(self, db, user, lic, channels):
        _warn(db, user, lic, days_left=3)
        assert len(channels["inbox"]) == 1
        row = channels["inbox"][0]
        assert row["user_id"] == user.id, "주인을 안 주면 전체 공지로 새어 나간다"

    def test_title_and_body_are_the_push_words(self, db, user, lic, channels):
        """문구를 여기서 새로 짓지 않는다(§178) — 푸시로 나간 그 글자다."""
        _warn(db, user, lic, days_left=3)
        row = channels["inbox"][0]
        push_title, push_body = channels["pushes"][0][1], channels["pushes"][0][2]
        assert row["title"] == push_title
        assert row["content"].startswith(push_body)

    def test_body_carries_key_tier_and_expiry_date(self, db, user, lic, channels):
        """메일 표에만 있던 칸을 평문 줄로 옮긴다 — 앱에서도 같은 값을 본다."""
        _warn(db, user, lic, days_left=3)
        content = channels["inbox"][0]["content"]
        assert f"라이센스 키: {lic.license_key}" in content
        assert "만료일: " in content
        from app.services.license_service import kst_date_str
        assert kst_date_str(lic.end_date) in content, "만료일 표기는 KST 한 자만 쓴다"

    def test_expired_notice_also_writes_a_row(self, db, user, lic, channels):
        ns.send_expiry_notification(
            db=db, user_id=user.id, full_name="홍길동", email="hong@example.com",
            license_type=lic.type, license_obj=lic, days_left=0,
        )
        assert len(channels["inbox"]) == 1
        assert channels["inbox"][0]["title"] == channels["pushes"][0][1]

    def test_expired_notice_does_not_print_a_dead_license_key(self, db, user, lic, channels):
        """잠긴 키를 크게 적으면 아직 쓸 수 있는 것처럼 읽힌다."""
        ns.send_expiry_notification(
            db=db, user_id=user.id, full_name="홍길동", email="hong@example.com",
            license_type=lic.type, license_obj=lic, days_left=0,
        )
        assert "라이센스 키" not in channels["inbox"][0]["content"]
        assert lic.license_key not in channels["inbox"][0]["content"]

    def test_type_is_one_the_app_can_draw(self, db, user, lic, channels):
        """앱이 아는 다섯 밖으로 나가면 알림 목록 아이콘이 빈다."""
        _warn(db, user, lic, days_left=1)
        from app.api.routes.notifications import _MESSAGE_TYPE_MAP
        t = channels["inbox"][0]["type"]
        assert _MESSAGE_TYPE_MAP.get(t, "system") in APP_KNOWN_TYPES
        assert t == ns.EXPIRY_INBOX_TYPE == lr.LICENSE_INBOX_TYPE, (
            "구독 안내 셋(환영·결제확인·만료예고)이 같은 타입을 써야 아이콘이 갈리지 않는다"
        )

    def test_unknown_tier_omits_the_line(self, db, user, lic, channels):
        """모르는 값은 줄 자체를 안 넣는다(§178) — 빈칸은 «없다» 로 읽힌다."""
        body = ns._expiry_inbox_content("본문", "", "no-such-tier", "")
        assert "등급:" not in body
        assert "만료일:" not in body
        assert "라이센스 키:" not in body
        assert body == "본문"


# ──────────────────────────────────────────────────────────────────
# ⑵ 같은 사건에 두 줄이 서지 않는다 — 이 조각의 본체
# ──────────────────────────────────────────────────────────────────

class TestNoDuplicateRow:

    def test_same_period_second_run_adds_nothing(self, db, user, lic, channels):
        """자동 루프는 **1시간마다** 돈다 — 표식이 못 남은 회에 또 돌아도 한 줄이다."""
        _warn(db, user, lic, days_left=3)
        _warn(db, user, lic, days_left=3)
        assert len(channels["inbox"]) == 1

    def test_admin_button_after_the_loop_adds_nothing(self, db, user, lic, channels, monkeypatch):
        """어드민이 `license_reminder` 를 누른다 — 알림함은 그대로 한 줄이다."""
        fanout: list = []
        monkeypatch.setattr(lr, "notify_user",
                            lambda *a, **k: (fanout.append(k.get("title")),
                                             {"channels_tried": [], "channels_ok": []})[1])
        _warn(db, user, lic, days_left=3)
        result = lr.send_one_reminder(db, user, lic, 3, actual_days_left=3)
        assert len(channels["inbox"]) == 1, "같은 예고가 두 줄로 서면 안 된다"
        assert result["inbox"] is False
        assert fanout, "★막는 것은 알림함 한 줄뿐이다★ 바깥 채널 발송은 종전 그대로"

    def test_loop_after_the_admin_button_adds_nothing(self, db, user, lic, channels, monkeypatch):
        """반대 방향도 같다 — 어드민이 먼저 눌렀으면 자동 루프가 덧적지 않는다."""
        monkeypatch.setattr(lr, "notify_user",
                            lambda *a, **k: {"channels_tried": [], "channels_ok": []})
        lr.send_one_reminder(db, user, lic, 3, actual_days_left=3)
        assert len(channels["inbox"]) == 1
        _warn(db, user, lic, days_left=3)
        assert len(channels["inbox"]) == 1

    def test_other_threshold_still_gets_its_own_row(self, db, user, lic, channels):
        """D-3 을 적었다고 D-1 까지 막으면 고객은 마지막 경고를 못 받는다."""
        _warn(db, user, lic, days_left=3)
        _warn(db, user, lic, days_left=1)
        assert len(channels["inbox"]) == 2

    def test_renewed_license_gets_a_row_again(self, db, user, lic, channels):
        """연장은 같은 `License` 행의 `end_date` 를 늘린다 — 주기가 바뀌면 다시 적는다.

        주기를 안 보면 한 번 안내받은 고객은 **두 번째 만료부터 영영 0줄**이다.
        """
        _warn(db, user, lic, days_left=3)
        lic.end_date = lic.end_date + timedelta(days=30)
        db.commit()
        _warn(db, user, lic, days_left=3)
        assert len(channels["inbox"]) == 2

    def test_ledger_name_is_not_the_send_ledger(self, db, user, lic, channels):
        """발송 장부(`license_remind_d{N}`)를 건드리면 텔레그램이 통째로 막힌다."""
        _warn(db, user, lic, days_left=3)
        types = {t for (t,) in db.query(UserActivityEvent.event_type).all()}
        assert types == {"license_inbox_d3"}
        assert not lr._already_sent(db, user.id, 3, lic), (
            "알림함 표식이 발송 장부로 새면 어드민 발송이 조용히 막힌다"
        )


# ──────────────────────────────────────────────────────────────────
# ⑶ 종전 동작은 한 글자도 안 바뀐다
# ──────────────────────────────────────────────────────────────────

class TestNothingElseChanges:

    def test_send_counts_do_not_grow(self, db, user, lic, channels):
        """여기서 느는 것은 DB 한 줄이다 — 메일 1통·푸시 1통 그대로."""
        _warn(db, user, lic, days_left=3)
        assert len(channels["mails"]) == 1
        assert len(channels["pushes"]) == 1

    def test_return_value_still_means_the_mail_went_out(self, db, user, lic, channels, monkeypatch):
        """알림함 성공을 섞으면 메일이 안 나간 회가 「보냈다」 가 된다."""
        monkeypatch.setattr(ns, "_sendgrid_send", lambda *a, **k: False)
        assert _warn(db, user, lic, days_left=3) is False
        assert len(channels["inbox"]) == 1, "메일이 터져도 행은 이미 적혀 있다"

    def test_row_is_written_before_the_mail(self, db, user, lic, channels):
        """알림함을 **먼저** 적는다 — 환영·결제 확인과 같은 차례."""
        order: list = []
        import app.services.app_inbox as ai

        def _save(*a, **k):
            order.append("inbox")
            return True

        ns_send = ns._sendgrid_send

        def _mail(*a, **k):
            order.append("mail")
            return ns_send(*a, **k)

        import pytest as _pytest  # noqa: F401
        mp = _pytest.MonkeyPatch()
        mp.setattr(ai, "save_user_inbox_message", _save)
        mp.setattr(ns, "_sendgrid_send", _mail)
        try:
            _warn(db, user, lic, days_left=3)
        finally:
            mp.undo()
        assert order == ["inbox", "mail"]

    def test_old_callers_without_license_obj_write_nothing(self, db, user, lic, channels):
        """주기를 모르면 중복을 셀 수 없다 — 그 회는 종전(0줄)과 같다."""
        ns.send_expiry_warning(
            db=db, user_id=user.id, full_name="홍길동", email="hong@example.com",
            license_key=lic.license_key, days_left=3, license_type="trial",
        )
        assert channels["inbox"] == []
        assert len(channels["mails"]) == 1 and len(channels["pushes"]) == 1

    def test_failed_save_leaves_no_mark_so_the_next_run_retries(self, db, user, lic, monkeypatch):
        """안 적힌 것을 적었다고 남기면 그 주기의 알림함이 영영 빈다(§178)."""
        monkeypatch.setattr(ns, "_sendgrid_send", lambda *a, **k: True)
        monkeypatch.setattr(ns, "_fcm_push", lambda *a, **k: 0)
        monkeypatch.setattr(app_inbox, "save_user_inbox_message", lambda *a, **k: False)
        _warn(db, user, lic, days_left=3)
        assert db.query(UserActivityEvent).count() == 0
        assert lr.inbox_already_written(db, user.id, 3, lic) is False

    def test_missing_cycle_never_claims_it_was_written(self, db, user):
        """모르는 것을 «이미 적었다» 로 단정하면 마지막 안내가 사라진다(§178)."""
        assert lr.inbox_already_written(db, 1, 3, None) is False
        assert lr.mark_inbox_written(db, 1, 3, None) is False


# ──────────────────────────────────────────────────────────────────
# ⑷ 자동 루프가 주기를 실제로 넘겨주는가 — 안 넘기면 위가 전부 0줄이다
# ──────────────────────────────────────────────────────────────────

class TestSchedulerWiring:

    SRC = Path(__file__).resolve().parents[1] / "app" / "services" / "trial_expiry_scheduler.py"

    def test_all_three_call_sites_pass_the_license(self):
        src = self.SRC.read_text(encoding="utf-8")
        assert src.count("license_obj=lic") == 3, (
            "D-3·D-1·만료 세 갈래가 모두 주기를 넘겨야 한다 — 하나라도 빠지면 그 갈래만 0줄"
        )

    def test_expired_branch_passes_the_real_days_left(self):
        """만료 갈래가 `days_left` 를 고정 0 으로 주면 `license_reminder` 의 D0 와 키가 어긋난다."""
        src = self.SRC.read_text(encoding="utf-8")
        assert re.search(r"send_expiry_notification\((?:.|\n)*?days_left=days_left", src)

    def test_the_two_paths_key_the_ledger_the_same_way(self, db, user, lic):
        """양쪽이 «KST 달력 남은 일수» 한 자를 쓴다 — 갈리면 중복이 다시 샌다."""
        from app.services.license_service import check_expiry_status, days_left_kst
        now = datetime.now(timezone.utc)
        assert check_expiry_status(lic, now)["days_left"] == days_left_kst(lic.end_date, now)
