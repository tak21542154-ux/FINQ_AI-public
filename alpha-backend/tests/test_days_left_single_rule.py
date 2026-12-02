# -*- coding: utf-8 -*-
"""남은 일수(days_left)는 **자가 하나여야 한다** — 2026-08-26.

같은 라이선스를 두고 화면·SMS·텔레그램이 서로 다른 숫자를 말하고 있었다.
계산 규칙이 세 가지였기 때문이다:

  1) 경과시간 floor `(end - now).days`  — check_expiry_status · account · lifecycle_engine
  2) 올림 `ceil((end - now)/1일)`       — onboarding._trial_days_left
  3) KST 달력 날짜차                    — license_reminder._calendar_days_left

실측(만료 = KST 2026-09-25 03:00, 지금 = KST 2026-09-24 09:00):
    GET /api/v1/trial/status → "만료일 2026-09-25 · 남은 일수 0일"   ← 한 응답 안에서 어긋남
    만료임박 SMS             → "0일 후 만료됩니다"
    텔레그램 리마인더        → "🔴 내일 만료됩니다"

이 테스트는 규칙이 **다시 갈라지는 것**을 막는다.
"""
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from app.services.license_service import check_expiry_status, days_left_kst
from app.services.license_reminder import _calendar_days_left

KST = timezone(timedelta(hours=9))


def _kst(y, m, d, hh=0, mm=0) -> datetime:
    """KST 벽시계로 시각을 짓되 **UTC 로 넘긴다** — 프로덕션은 DB(UTC)에서 값을 받는다.

    KST-aware 로 넘기면 옛 floor 코드도 우연히 정답을 내서 회귀를 못 잡는다.
    """
    return datetime(y, m, d, hh, mm, tzinfo=KST).astimezone(timezone.utc)


class TestCanonicalRule:
    """규칙: 남은 일수 = 만료일(KST 달력) - 오늘(KST 달력)."""

    def test_dawn_expiry_is_tomorrow_not_today(self):
        # ★옛 floor 는 0("오늘 만료")★ 실제로는 **내일 새벽** 만료다.
        assert days_left_kst(_kst(2026, 9, 25, 3), _kst(2026, 9, 24, 9)) == 1

    def test_late_evening_expiry_is_still_tomorrow(self):
        # ★옛 ceil 은 2("이틀 남음")★ 고객 달력으로는 내일이 만료일이다.
        assert days_left_kst(_kst(2026, 9, 25, 23), _kst(2026, 9, 24, 9)) == 1

    def test_same_kst_day_is_d_day(self):
        assert days_left_kst(_kst(2026, 9, 25, 3), _kst(2026, 9, 25, 1)) == 0

    def test_seven_days_and_already_expired(self):
        assert days_left_kst(_kst(2026, 10, 2, 3), _kst(2026, 9, 25, 20)) == 7
        assert days_left_kst(_kst(2026, 9, 22, 3), _kst(2026, 9, 25, 20)) == -3

    def test_utc_kst_date_boundary(self):
        """UTC 로는 아직 09-24 인데 KST 로는 이미 09-25 인 시각(KST 00:00~09:00)."""
        now = _kst(2026, 9, 25, 2)          # = UTC 09-24 17:00
        assert now.astimezone(timezone.utc).day == 24
        assert days_left_kst(_kst(2026, 9, 26, 3), now) == 1

    def test_none_end_date_is_none_not_zero(self):
        # 0 을 돌려주면 "오늘 만료" 로 읽힌다. 모른다는 것은 모른다고 말한다(§178).
        assert days_left_kst(None) is None

    def test_naive_end_date_is_read_as_utc(self):
        naive = datetime(2026, 9, 24, 18, 0)  # tz 없음 = UTC 09-24 18:00 = KST 09-25 03:00
        assert days_left_kst(naive, _kst(2026, 9, 24, 9)) == 1


class TestEveryProducerAgrees:
    """같은 라이선스에 대해 모든 산출 경로가 **같은 숫자**를 내야 한다."""

    @pytest.mark.parametrize("end_h", [0, 3, 9, 15, 23])
    @pytest.mark.parametrize("now_h", [0, 8, 9, 12, 23])
    @pytest.mark.parametrize("gap", [0, 1, 3, 7])
    def test_check_expiry_status_matches_reminder(self, end_h, now_h, gap):
        now = _kst(2026, 9, 24, now_h)
        end = _kst(2026, 9, 24, end_h) + timedelta(days=gap)
        lic = MagicMock()
        lic.end_date = end

        canonical = days_left_kst(end, now)
        assert _calendar_days_left(end, now) == canonical
        assert check_expiry_status(lic, now=now)["days_left"] == canonical

    def test_the_measured_case_no_longer_splits(self):
        """리포트에 적힌 그 라이선스 — 세 경로가 전부 D-1 이어야 한다."""
        now, end = _kst(2026, 9, 24, 9), _kst(2026, 9, 25, 3)
        lic = MagicMock()
        lic.end_date = end
        assert days_left_kst(end, now) == 1
        assert _calendar_days_left(end, now) == 1
        assert check_expiry_status(lic, now=now)["days_left"] == 1


class TestExpiryStaysTimeExact:
    """★남은 일수를 달력으로 센다고 **만료 판정**까지 달력으로 하면 안 된다★

    `is_expired` 는 주문 차단(`is_license_valid`)이 쓴다. D-day(0) 라고 잘라 버리면
    아직 유효한 고객의 주문을 막고, 반대로 지난 것을 살려 두면 만료 후 실주문이 난다.
    """

    def test_d_day_license_is_still_valid(self):
        now, end = _kst(2026, 9, 25, 1), _kst(2026, 9, 25, 23)
        lic = MagicMock()
        lic.end_date = end
        r = check_expiry_status(lic, now=now)
        assert r["days_left"] == 0          # 오늘 만료
        assert r["is_expired"] is False     # 그러나 아직 살아 있다

    def test_expired_hours_ago_same_kst_day(self):
        now, end = _kst(2026, 9, 25, 20), _kst(2026, 9, 25, 3)
        lic = MagicMock()
        lic.end_date = end
        r = check_expiry_status(lic, now=now)
        assert r["days_left"] == 0
        assert r["is_expired"] is True


class TestNoSecondRuler:
    """두 번째 자가 다시 생기는 것을 막는다.

    ★이 결함은 게이트가 초록불인 채로 살아 있었다★ 각 파일의 테스트는 자기 함수만
    봤고, 서로 다른 숫자를 낸다는 사실은 아무도 검사하지 않았다.
    """

    SITES = [
        "app/api/routes/account.py",
        "app/api/routes/onboarding.py",
        "app/services/license_service.py",
        "app/services/license_reminder.py",
        "app/services/lifecycle_engine.py",
        "app/services/automation_dispatcher.py",
    ]

    def test_no_site_computes_days_left_on_its_own(self):
        import re
        root = Path(__file__).resolve().parents[1]
        # `days_left = (a - b).days` / `= delta.days` / `= ceil(...)` 형태의 자체 계산
        pat = re.compile(r"days_left\s*=\s*(?!.*days_left_kst).*(\.days\b|ceil\()")
        offenders = []
        for rel in self.SITES:
            path = root / rel
            assert path.exists(), rel
            for i, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                if line.lstrip().startswith("#"):
                    continue
                if pat.search(line):
                    offenders.append(f"{rel}:{i}: {line.strip()}")
        assert not offenders, (
            "남은 일수를 자체 계산하는 자리가 다시 생겼다. "
            "license_service.days_left_kst 를 쓸 것:\n" + "\n".join(offenders)
        )
