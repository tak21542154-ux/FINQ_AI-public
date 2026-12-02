"""어드민 일괄 발송이 고객에게 **사실**을 말하는가 (2026-08-27).

★고친 문제★ `run_bulk_remind` 는 어드민이 고른 임계값 문구를 그대로 보냈다.
`send_one_reminder(..., days_left)` 만 넘기고 `actual_days_left` 를 넘기지
않았기 때문이다(`run_daily_reminders` 는 넘긴다). 게다가 **만료일과 무관하게
활성 라이선스 전수**를 돌았다. 그래서 어드민이 "D-7 일괄 발송" 을 한 번 누르면

  - 이틀 남은 고객에게 "⏰ 라이선스가 7일 후 만료됩니다" (거짓)
  - 300일 남은 고객에게도 같은 문장 (거짓 + 스팸)
  - D+3 로 누르면 아직 만료도 안 된 고객에게 "만료된 지 3일이 지났습니다" (거짓)

이 나갔다. 유료 고객에게 만료일을 틀리게 말하는 것은 §178 이다.

여기서는 **실제로 나가는 알림을 붙잡아 본문을 읽는다** — 함수만 검사하면
`_catchup_message` 때처럼 "함수는 있는데 배선이 없는" 상태를 못 잡는다.
"""
import os
import sys
import uuid
from datetime import datetime, timedelta, timezone

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.db.database import SessionLocal  # noqa: E402
from app.models.models import License, User  # noqa: E402
from app.services import license_reminder as lr  # noqa: E402

KST = timezone(timedelta(hours=9))


def _kst_noon_plus(days: int) -> datetime:
    """오늘 KST 정오 ±days (UTC aware). 자정 부근에 하루가 흔들리지 않게."""
    base = datetime.now(KST).replace(hour=12, minute=0, second=0, microsecond=0)
    return (base + timedelta(days=days)).astimezone(timezone.utc)


@pytest.fixture
def db():
    s = SessionLocal()
    created: list = []
    yield s, created
    for obj in reversed(created):
        try:
            s.delete(obj)
            s.commit()
        except Exception:
            s.rollback()
    s.close()


def _make(db_and_created, days: int, *, grade: str = "pro", active: bool = True):
    """만료까지 `days` 일 남은 활성 라이선스 하나 — 새 사용자로 만든다."""
    s, created = db_and_created
    suffix = uuid.uuid4().hex[:8]
    u = User(
        username=f"bulk_{suffix}",
        email=f"bulk_{suffix}@test.com",
        hashed_password="x",
        full_name=f"Bulk Test {suffix}",
        is_active=active,
        is_admin=False,
    )
    s.add(u)
    s.commit()
    s.refresh(u)
    lic = License(
        user_id=u.id,
        license_key=f"BULK-{suffix.upper()}",
        type=grade,
        status="active",
        start_date=_kst_noon_plus(-30),
        end_date=_kst_noon_plus(days),
    )
    s.add(lic)
    s.commit()
    s.refresh(lic)
    created.extend([lic, u])
    return u, lic


def _capture(monkeypatch) -> dict:
    """알림을 가로채 user_id → 발송 내용으로 모은다.

    ★DB 를 건드리지 않는다★ 공용 테스트 DB 에는 다른 테스트가 만든 활성
    라이선스가 남아 있고, 일괄 발송은 그것들도 훑는다. 발송 기록(`_mark_sent`)
    까지 진짜로 쓰면 남의 테스트를 오염시킨다. 여기서는 전부 가로챈다.
    """
    captured: dict = {}

    def fake_notify_user(db_, user_id, *, title, message, embed_fields):
        captured[user_id] = {"message": message, "embed_fields": embed_fields}
        return {"channels_tried": [], "channels_ok": []}

    monkeypatch.setattr("app.services.license_reminder.notify_user",
                        fake_notify_user)
    monkeypatch.setattr("app.services.license_reminder._already_sent",
                        lambda db_, user_id, d, lic=None: False)
    monkeypatch.setattr("app.services.license_reminder._mark_sent",
                        lambda db_, user_id, d, lic=None: None)
    return captured


def _field(entry: dict, name: str) -> str:
    return next(f for f in entry["embed_fields"] if f["name"] == name)["value"]


class TestBulkTellsTheTruth:
    def test_body_states_actual_days_not_the_admin_threshold(self, db, monkeypatch):
        """★이 회차의 결함★ D-7 일괄 발송인데 고객은 이틀 남았다."""
        captured = _capture(monkeypatch)
        user, _ = _make(db, 2)

        lr.run_bulk_remind(grade="pro", days_left=7, db=db[0])

        assert user.id in captured, "이 시점에 온 고객에게 안내가 가지 않았다"
        body = captured[user.id]["message"]
        assert "2일 후" in body, f"실제 남은 일수를 말하지 않는다: {body}"
        assert "7일 후" not in body, f"임계값 문구가 그대로 나갔다(거짓 안내): {body}"

    def test_body_and_field_agree(self, db, monkeypatch):
        """한 통 안에서 본문과 '남은 일수' 칸이 다른 말을 하면 안 된다."""
        captured = _capture(monkeypatch)
        user, _ = _make(db, 1)

        lr.run_bulk_remind(grade="pro", days_left=7, db=db[0])

        # ★1일 **남았으면** `D-1` 이다★ 본문이 「내일」이라고 말하는 그 상태다.
        assert _field(captured[user.id], "남은 일수") == "D-1"
        assert "내일" in captured[user.id]["message"]

    def test_exact_threshold_keeps_original_wording(self, db, monkeypatch):
        """정상 시점 발송은 기존 문구 그대로여야 한다(회귀 방지)."""
        captured = _capture(monkeypatch)
        user, _ = _make(db, 7)

        lr.run_bulk_remind(grade="pro", days_left=7, db=db[0])

        assert lr.REMIND_MESSAGES[7] in captured[user.id]["message"]

    def test_expiry_date_is_the_customers_calendar(self, db, monkeypatch):
        """만료일 표기는 KST 달력 — 알림 본문과 같은 자를 쓴다."""
        captured = _capture(monkeypatch)
        user, lic = _make(db, 3)

        lr.run_bulk_remind(grade="pro", days_left=7, db=db[0])

        assert _field(captured[user.id], "만료일") == lr.kst_date_str(lic.end_date)


class TestBulkDoesNotSpamCustomersWhoAreNotThereYet:
    def test_far_from_expiry_gets_nothing(self, db, monkeypatch):
        """만료가 300일 남은 고객에게 만료 안내는 거짓이고 스팸이다."""
        captured = _capture(monkeypatch)
        user, _ = _make(db, 300)

        result = lr.run_bulk_remind(grade="pro", days_left=7, db=db[0])

        assert user.id not in captured, "아직 오지도 않은 만료를 안내했다"
        assert result["not_due"] >= 1, "보내지 않은 사유가 집계되지 않았다"

    def test_not_yet_expired_never_gets_the_expired_notice(self, db, monkeypatch):
        """D+3 일괄 발송 — 오늘 만료되는 고객에게 '만료된 지 3일' 은 거짓이다."""
        captured = _capture(monkeypatch)
        user, _ = _make(db, 0)

        lr.run_bulk_remind(grade="pro", days_left=-3, db=db[0])

        assert user.id not in captured, "만료도 안 됐는데 만료 후 안내가 갔다"

    def test_already_expired_customer_is_told_the_truth(self, db, monkeypatch):
        """반대로 이미 지난 고객에게는 실제 경과일을 말한다."""
        captured = _capture(monkeypatch)
        user, _ = _make(db, -5)

        lr.run_bulk_remind(grade="pro", days_left=0, db=db[0])

        body = captured[user.id]["message"]
        assert "만료된 지 5일" in body, f"경과일을 틀리게 말한다: {body}"

    def test_inactive_user_is_skipped(self, db, monkeypatch):
        """비활성 계정에는 보내지 않는다 — 일일 스캔과 같은 기준."""
        captured = _capture(monkeypatch)
        user, _ = _make(db, 2, active=False)

        lr.run_bulk_remind(grade="pro", days_left=7, db=db[0])

        assert user.id not in captured

    def test_grade_filter_still_holds(self, db, monkeypatch):
        """등급 필터는 그대로 — vip 를 골랐으면 pro 에게 가지 않는다."""
        captured = _capture(monkeypatch)
        pro_user, _ = _make(db, 2, grade="pro")
        vip_user, _ = _make(db, 2, grade="vip")

        lr.run_bulk_remind(grade="vip", days_left=7, db=db[0])

        assert vip_user.id in captured
        assert pro_user.id not in captured


class TestBulkDoesNotDoubleSendWithTheDailyScan:
    def test_passed_thresholds_are_closed(self, db, monkeypatch):
        """D-7 로 일괄 발송한 그날 밤 일일 스캔이 D-3 을 또 보내면 안 된다."""
        _capture(monkeypatch)
        closed: list = []
        monkeypatch.setattr(
            "app.services.license_reminder._mark_stale_thresholds",
            lambda db_, user_id, d, sent, lic: closed.append((user_id, d, sent)),
        )
        user, _ = _make(db, 2)

        lr.run_bulk_remind(grade="pro", days_left=7, db=db[0])

        assert (user.id, 2, 7) in closed, "지나친 임계값을 닫지 않았다"


class TestBulkWiring:
    def test_actual_days_are_passed(self):
        import inspect

        src = inspect.getsource(lr.run_bulk_remind)
        assert "actual_days_left=d" in src, (
            "실제 남은 일수를 넘기지 않으면 일괄 발송 문구가 거짓이 된다"
        )
