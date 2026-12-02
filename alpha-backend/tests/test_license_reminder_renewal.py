"""연장(갱신)한 라이선스가 다시 만료될 때 안내를 받는가 (2026-08-27).

★고친 문제★ `_already_sent` 가 **user_id + 임계값** 두 개만 봤다. 그런데 연장은
`License` 행을 새로 만들지 않고 **같은 행의 `end_date` 를 늘린다**
(`admin_payment`·`virtual_account` 입금확인·`deposit_telegram_bot`·자동갱신 전부).
그래서 한 번 D-7 을 받은 고객은 `license_remind_d7` 이벤트가 영원히 남아,
연장 뒤 두 번째·세 번째 만료에는 **어떤 안내도 받지 못했다.**
`_mark_stale_thresholds` 가 지나친 임계값을 전부 닫아 두므로 D-7·D-3·D-1·D-day·D+3
**다섯 개 전부**가 막힌다 — 즉 돈을 낸 고객이 예고 없이 서비스가 끊긴다.

이제 발송 기록을 **만료일(KST) 단위**로 건다 — `license:{id}:{YYYY-MM-DD}`.
연장으로 만료일이 바뀌면 새 안내 주기가 열리고, 같은 주기 안에서는 그대로 1회다.
"""
import os
import sys
import uuid
from datetime import datetime, timedelta, timezone

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.db.database import SessionLocal  # noqa: E402
from app.models.models import License, User, UserActivityEvent  # noqa: E402
from app.services import license_reminder as lr  # noqa: E402

KST = timezone(timedelta(hours=9))


def _kst_noon_plus(days: int) -> datetime:
    """오늘 KST 정오 ±days (UTC aware). 자정 부근에 하루가 흔들리지 않게."""
    base = datetime.now(KST).replace(hour=12, minute=0, second=0, microsecond=0)
    return (base + timedelta(days=days)).astimezone(timezone.utc)


def _sent_to(result: dict, user_id: int) -> int:
    """★전체 건수(`result["sent"]`)로 단언하지 마라★ `run_daily_reminders` 는
    공용 테스트 DB의 **활성 라이선스 전수**를 훑는다. 다른 테스트가 남긴 계정이
    같은 임계값에 걸리면 건수가 흔들린다(2026-08-27 선택 실행에서 `3 == 1` 로
    거짓 실패). 이 사용자에게 갔는지만 본다.
    """
    return sum(1 for d in result.get("details", []) if d.get("user_id") == user_id)


@pytest.fixture
def db_user_with_license():
    db = SessionLocal()
    suffix = uuid.uuid4().hex[:8]
    u = User(
        username=f"ren_{suffix}",
        email=f"ren_{suffix}@test.com",
        hashed_password="x",
        full_name=f"Renew Test {suffix}",
        is_active=True,
        is_admin=False,
    )
    db.add(u)
    db.commit()
    db.refresh(u)

    lic = License(
        user_id=u.id,
        license_key=f"REN-{suffix.upper()}",
        type="pro",
        start_date=_kst_noon_plus(-33),
        end_date=_kst_noon_plus(-3),      # 이미 만료된 주기 (D+3)
        status="active",
    )
    db.add(lic)
    db.commit()
    db.refresh(lic)
    yield db, u, lic

    db.query(UserActivityEvent).filter(UserActivityEvent.user_id == u.id).delete()
    db.query(License).filter(License.user_id == u.id).delete()
    db.query(User).filter(User.id == u.id).delete()
    db.commit()
    db.close()


class TestRenewalOpensNewReminderCycle:
    def test_renewed_license_warns_again(self, db_user_with_license):
        """★핵심★ 만료 → 연장 → 다시 D-7 이면 안내가 **또** 가야 한다."""
        db, u, lic = db_user_with_license

        first = lr.run_daily_reminders(db)
        assert _sent_to(first, u.id) == 1, "만료 주기의 첫 안내부터 안 나갔다"

        # 고객이 결제해 연장 — 같은 행의 end_date 만 늘어난다(운영과 동일)
        lic.end_date = _kst_noon_plus(7)
        db.commit()

        second = lr.run_daily_reminders(db)
        assert _sent_to(second, u.id) == 1, (
            "연장한 고객이 새 만료 7일 전 안내를 못 받는다 — "
            "예고 없이 서비스가 끊긴다"
        )

    def test_all_five_thresholds_reopen_after_renewal(self, db_user_with_license):
        """D-7 하나가 아니라 다섯 임계값 전부가 다시 열려야 한다."""
        db, u, lic = db_user_with_license
        lr.run_daily_reminders(db)          # 옛 주기: 전부 닫힘

        lic.end_date = _kst_noon_plus(7)
        db.commit()
        for t in lr.REMIND_DAYS:
            assert lr._already_sent(db, u.id, t, lic) is False, (
                f"연장 뒤에도 D{t:+d} 가 발송완료로 남아 있다"
            )

    def test_same_period_is_still_sent_once(self, db_user_with_license):
        """같은 만료일 안에서는 여전히 1회다 — 스팸이 되면 안 된다."""
        db, u, lic = db_user_with_license
        lic.end_date = _kst_noon_plus(7)
        db.commit()

        assert _sent_to(lr.run_daily_reminders(db), u.id) == 1
        assert _sent_to(lr.run_daily_reminders(db), u.id) == 0

    def test_expiry_date_moving_within_same_kst_day_is_one_cycle(
        self, db_user_with_license
    ):
        """만료 '시각' 만 바뀌고 KST 날짜가 같으면 같은 주기다(재발송 없음)."""
        db, u, lic = db_user_with_license
        lic.end_date = _kst_noon_plus(7)
        db.commit()
        assert _sent_to(lr.run_daily_reminders(db), u.id) == 1

        lic.end_date = _kst_noon_plus(7) + timedelta(hours=3)
        db.commit()
        assert _sent_to(lr.run_daily_reminders(db), u.id) == 0


class TestLegacyRowsAreNotResent:
    """배포 시점에 이미 안내를 받은 고객이 중복으로 또 받으면 안 된다.

    기존 행은 `feature='license:{id}'`(만료일 없음)로 남아 있다. 그 행이 **지금
    주기의 것**인지 옛 주기의 것인지는 기록 시각으로 가른다 — 임계값 t 의 안내는
    만료 t 일 전쯤 나가므로, 그보다 앞선 기록은 옛 주기다.
    """

    def _legacy(self, db, user_id, lic_id, d, occurred_at):
        db.add(
            UserActivityEvent(
                user_id=user_id,
                event_type=f"license_remind_d{d}",
                feature=f"license:{lic_id}",
                occurred_at=occurred_at,
            )
        )
        db.commit()

    def test_recent_legacy_row_counts_as_sent(self, db_user_with_license):
        db, u, lic = db_user_with_license
        lic.end_date = _kst_noon_plus(7)
        db.commit()
        self._legacy(db, u.id, lic.id, 7, datetime.now(timezone.utc))

        assert lr._already_sent(db, u.id, 7, lic) is True
        assert _sent_to(lr.run_daily_reminders(db), u.id) == 0, "배포 직후 중복 발송"

    def test_old_legacy_row_does_not_block_new_cycle(self, db_user_with_license):
        db, u, lic = db_user_with_license
        lic.end_date = _kst_noon_plus(7)
        db.commit()
        self._legacy(
            db, u.id, lic.id, 7, datetime.now(timezone.utc) - timedelta(days=40)
        )

        assert lr._already_sent(db, u.id, 7, lic) is False
        assert _sent_to(lr.run_daily_reminders(db), u.id) == 1


class TestPeriodTag:
    def test_tag_carries_kst_expiry_date(self):
        from types import SimpleNamespace

        lic = SimpleNamespace(id=42, end_date=datetime(2026, 9, 25, 0, 30,
                                                       tzinfo=timezone.utc))
        # UTC 09-25 00:30 = KST 09-25 09:30
        assert lr._period_tag(lic) == "license:42:2026-09-25"

    def test_tag_without_end_date_falls_back(self):
        from types import SimpleNamespace

        assert lr._period_tag(SimpleNamespace(id=7, end_date=None)) == "license:7"
