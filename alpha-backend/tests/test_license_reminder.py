"""v13 라이선스 만료 알림 테스트 (2026-05-19 리팩토링).

- REMIND_DAYS / REMIND_MESSAGES 상수
- _days_left tz-aware 계산
- send_one_reminder idempotency + fanout 호출
- run_daily_reminders DB-기반 흐름
- 어드민 API 게이트 + 통계
"""
import os
import sys
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import main  # noqa: E402
from app.db.database import SessionLocal  # noqa: E402
from app.models.models import (  # noqa: E402
    User,
    License,
    UserActivityEvent,
)
from app.services.license_reminder import (  # noqa: E402
    KST,
    REMIND_DAYS,
    REMIND_MESSAGES,
    _calendar_days_left,
    _days_left,
    _kst_date_str,
    send_one_reminder,
    run_daily_reminders,
)

client = TestClient(main.app)


# ─── 상수 ───────────────────────────────────────────────────────────


def test_remind_days_contains_all_timings():
    for d in (7, 3, 1, 0, -3):
        assert d in REMIND_DAYS


def test_remind_messages_keys_match_days():
    for d in REMIND_DAYS:
        assert d in REMIND_MESSAGES
        assert len(REMIND_MESSAGES[d]) > 0


# ─── _days_left tz-aware 계산 ──────────────────────────────────────


def test_days_left_future_7days():
    assert _days_left(_kst_noon_plus(7)) == 7


def _kst_noon_plus(days: int) -> datetime:
    """오늘 **KST 정오** 기준 ±days (반환은 UTC aware).

    ★왜 정오인가★ `now ± timedelta(days=N, minutes=10)` 로 만들면 자정
    부근에 실행할 때 그 10분이 날짜 경계를 넘어 하루가 어긋난다. 실제로
    2026-08-24 UTC 00:07(KST 09:07) 실행에서 -3 이 나와야 할 곳에 -4 가 나왔다.

    ★왜 UTC 정오가 아니라 KST 정오인가 (2026-08-26)★ `_days_left` 는 이제
    **KST 달력**을 본다. UTC 정오를 기준으로 잡으면 UTC 15:00~24:00(KST 자정
    이후)에 돌릴 때 기준일과 오늘이 어긋나 다시 플레이키가 된다.
    """
    base = datetime.now(KST).replace(hour=12, minute=0, second=0, microsecond=0)
    return (base + timedelta(days=days)).astimezone(timezone.utc)


def test_days_left_today():
    """오늘(KST) 안에 끝나면 0 (D-day)."""
    soon = datetime.now(KST).replace(hour=23, minute=59, second=0, microsecond=0)
    assert _days_left(soon) == 0


def test_days_left_naive_datetime_supported():
    """tz-naive 도 UTC 로 간주."""
    assert _days_left(_kst_noon_plus(3).replace(tzinfo=None)) == 3


def test_days_left_past():
    """이미 만료된 라이선스 — 음수."""
    assert _days_left(_kst_noon_plus(-3)) == -3


def test_days_left_none():
    assert _days_left(None) == 9999


# ─── KST 달력 기준 — 하루 어긋나던 것 ──────────────────────────────
#
# 아래는 전부 `now` 를 인자로 받는 순수 계산이라 **어느 시각에 돌려도 같은 답**이다.
# 이 파일의 다른 시각 테스트들이 "지금" 에 기대어 플레이키했던 것과 다르다.
#
# ★입력은 반드시 UTC 로 준다★ 프로덕션에서 `end_date` 는 DB(UTC)에서 오고
#   `now` 는 `datetime.now(timezone.utc)` 다. KST-aware 로 넘기면 옛 코드
#   (`end.date() - now.date()`)도 우연히 정답을 내서 **회귀를 못 잡는다.**
#   주석의 KST 시각은 고객이 보는 달력을 적어 둔 것이다.


def _utc(y, mo, d, h, mi=0) -> datetime:
    return datetime(y, mo, d, h, mi, tzinfo=timezone.utc)


def test_calendar_days_left_dawn_expiry_is_not_today():
    """만료 KST 09-25 03:00 — 09-24 에 '오늘 만료' 라고 하면 안 된다.

    옛 코드(UTC 날짜차)는 여기서 0 을 줘서 "❌ 오늘 라이선스가 만료됩니다" 를
    하루 일찍 보냈고, 진짜 마지막 날에는 아무 안내도 가지 않았다.
    """
    end = _utc(2026, 9, 24, 18)                      # = KST 09-25 03:00
    assert _calendar_days_left(end, _utc(2026, 9, 24, 0)) == 1   # KST 09-24 09:00, 옛 코드 0
    assert _calendar_days_left(end, _utc(2026, 9, 23, 0)) == 2   # KST 09-23 09:00, 옛 코드 1
    assert _calendar_days_left(end, _utc(2026, 9, 24, 16)) == 0  # KST 09-25 01:00 — 진짜 D-day


def test_calendar_days_left_scan_before_9am_kst():
    """스캔이 09:00 KST 보다 이르면 반대 방향으로 어긋났다 (UTC 날짜가 전날)."""
    end = _utc(2026, 9, 25, 11)                      # = KST 09-25 20:00
    now = _utc(2026, 9, 21, 21)                      # = KST 09-22 06:00
    assert _calendar_days_left(end, now) == 3        # 옛 코드는 4


def test_calendar_days_left_naive_end_is_utc():
    """tz-naive end_date 는 UTC 로 간주하고 KST 로 환산한다."""
    end = datetime(2026, 9, 24, 18, 0)               # naive UTC = KST 09-25 03:00
    assert _calendar_days_left(end, _utc(2026, 9, 24, 0)) == 1


def test_kst_date_str_uses_customer_calendar():
    """만료일 표기도 고객 달력(KST) — 옛 코드는 09-24 라고 적었다."""
    end = _utc(2026, 9, 24, 18)                      # = KST 09-25 03:00
    assert _kst_date_str(end) == "2026-09-25"
    assert _kst_date_str(end.replace(tzinfo=None)) == "2026-09-25"
    assert _kst_date_str(None) == "—"


# ─── 어드민 API 게이트 ─────────────────────────────────────────────


def test_run_reminders_requires_admin():
    assert client.post("/api/admin/license/run-reminders").status_code in (401, 403)


def test_bulk_remind_requires_admin():
    assert client.post("/api/admin/license/bulk-remind?days_left=7").status_code in (401, 403)


def test_reminder_stats_requires_admin():
    assert client.get("/api/admin/license/reminder-stats").status_code in (401, 403)


# ─── 통합 — DB + fanout 모킹 ───────────────────────────────────────


def _sent_to(result: dict, user_id: int) -> int:
    """★전체 건수(`result["sent"]`)로 단언하지 마라★ `run_daily_reminders` 는
    공용 테스트 DB의 **활성 라이선스 전수**를 훑는다. 다른 테스트가 남긴 계정이
    같은 임계값에 걸리면 건수가 흔들린다(2026-08-27 선택 실행에서 `3 == 1` 로
    거짓 실패). 이 사용자에게 갔는지만 본다.
    """
    return sum(1 for d in result.get("details", []) if d.get("user_id") == user_id)


@pytest.fixture
def db_user_with_license():
    """임시 User + active License + 정리."""
    db = SessionLocal()
    suffix = uuid.uuid4().hex[:8]
    u = User(
        username=f"lic_{suffix}",
        email=f"lic_{suffix}@test.com",
        hashed_password="x",
        full_name=f"License Test {suffix}",
        is_active=True,
        is_admin=False,
    )
    db.add(u)
    db.commit()
    db.refresh(u)

    lic = License(
        user_id=u.id,
        license_key=f"LIC-{suffix.upper()}",
        type="pro",
        # ★24시간 배수로 만들지 마라★ `_days_left` 는 **KST 캘린더 일수**를
        #   세는데 `now + timedelta(days=7)` 은 하루 중 시각에 따라 6 이나
        #   8 이 된다 — 실제로 789개 선택 실행에서 1회 거짓 실패했다
        #   (2026-08-27). 기준을 KST 정오로 고정한다.
        start_date=_kst_noon_plus(-23),
        end_date=_kst_noon_plus(7),
        status="active",
    )
    db.add(lic)
    db.commit()
    db.refresh(lic)
    yield db, u, lic

    # cleanup
    db.query(UserActivityEvent).filter(UserActivityEvent.user_id == u.id).delete()
    db.query(License).filter(License.user_id == u.id).delete()
    db.query(User).filter(User.id == u.id).delete()
    db.commit()
    db.close()


def test_send_one_reminder_idempotent(db_user_with_license, monkeypatch):
    """같은 D-day 알림은 두 번째 호출 시 already_sent."""
    db, u, lic = db_user_with_license
    # fanout 은 빈 응답 (no channels active) — but mark_sent 는 동작
    r1 = send_one_reminder(db, u, lic, days_left=7)
    assert r1["ok"] is True

    r2 = send_one_reminder(db, u, lic, days_left=7)
    assert r2["ok"] is False
    assert r2["reason"] == "already_sent"


def test_send_one_reminder_unknown_day(db_user_with_license):
    db, u, lic = db_user_with_license
    r = send_one_reminder(db, u, lic, days_left=99)
    assert r["ok"] is False
    assert r["reason"] == "unknown_days_left"


def test_run_daily_reminders_picks_d7(db_user_with_license):
    """end_date = +7d 인 라이선스 → D-7 알림 1건 발송."""
    db, u, lic = db_user_with_license
    result = run_daily_reminders(db)
    assert _sent_to(result, u.id) == 1
    assert result["total"] >= 1
    # idempotency — 두 번째 실행은 skipped
    result2 = run_daily_reminders(db)
    assert _sent_to(result2, u.id) == 0


def test_run_daily_reminders_skips_inactive_user(db_user_with_license):
    db, u, lic = db_user_with_license
    u.is_active = False
    db.commit()
    result = run_daily_reminders(db)
    assert _sent_to(result, u.id) == 0


def test_run_daily_reminders_skips_d14(db_user_with_license):
    """D-14 는 REMIND_DAYS 에 없으므로 발송 안 함."""
    db, u, lic = db_user_with_license
    lic.end_date = _kst_noon_plus(14)
    db.commit()
    result = run_daily_reminders(db)
    assert _sent_to(result, u.id) == 0
