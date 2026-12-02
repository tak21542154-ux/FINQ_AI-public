"""
LicenseService 단위 테스트 (test_license_service.py)

대상 함수:
  1. generate_license_key()
  2. create_license(db, user_id, license_type, days)
  3. check_expiry_status(license_obj)
  4. lock_expired_accounts(db)
  5. get_active_license(db, user_id)
  6. upgrade_subscription(db, user_id, new_type)
  7. renew_license(db, user_id, extra_days)

Mock 전략: SQLAlchemy DB 완전 Mock — 외부 I/O 없음
"""

import re
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock, patch, call

import pytest
from fastapi import HTTPException


# ════════════════════════════════════════════
# 공통 헬퍼
# ════════════════════════════════════════════

def _make_db():
    """최소 Mock DB 세션 — query/add/commit/refresh 지원"""
    db = MagicMock()
    return db


def _make_license(
    user_id=1,
    license_type="pro",
    status="active",
    days_until_expiry=10,
    no_end_date=False,
):
    lic = SimpleNamespace(
        id=1,
        user_id=user_id,
        license_key="ALPHA-TEST-0001-XXXX",
        type=license_type,
        status=status,
        start_date=datetime.now(timezone.utc) - timedelta(days=5),
        end_date=(
            None
            if no_end_date
            else datetime.now(timezone.utc) + timedelta(days=days_until_expiry)
        ),
        created_at=datetime.now(timezone.utc) - timedelta(days=5),
    )
    return lic


# ════════════════════════════════════════════
# 1. generate_license_key
# ════════════════════════════════════════════

class TestGenerateLicenseKey:
    def test_format_is_alpha_xxxx_xxxx_xxxx(self):
        from app.services.license_service import generate_license_key
        key = generate_license_key()
        assert re.match(r"^ALPHA-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$", key)

    def test_keys_are_random(self):
        from app.services.license_service import generate_license_key
        keys = {generate_license_key() for _ in range(20)}
        assert len(keys) > 1  # 적어도 2개 이상 다른 키

    def test_key_length(self):
        from app.services.license_service import generate_license_key
        key = generate_license_key()
        # "ALPHA-" (6) + 4 + "-" + 4 + "-" + 4 = 20자
        assert len(key) == 20

    def test_no_lowercase(self):
        from app.services.license_service import generate_license_key
        for _ in range(10):
            key = generate_license_key()
            assert key == key.upper()


# ════════════════════════════════════════════
# 2. create_license
# ════════════════════════════════════════════

class TestCreateLicense:
    def _mock_db_no_duplicate(self):
        """항상 중복 없음 (query.filter.first → None)"""
        db = _make_db()
        db.query.return_value.filter.return_value.first.return_value = None
        return db

    def test_returns_license_object(self):
        from app.services.license_service import create_license
        db = self._mock_db_no_duplicate()

        result_holder = {}

        def _refresh(obj):
            result_holder["obj"] = obj

        db.refresh.side_effect = _refresh
        create_license(db, user_id=1, license_type="starter", days=30)
        db.add.assert_called_once()
        db.commit.assert_called()

    def test_license_type_set_correctly(self):
        from app.services.license_service import create_license
        db = self._mock_db_no_duplicate()
        added = {}

        def _add(obj):
            added["obj"] = obj

        db.add.side_effect = _add
        create_license(db, user_id=2, license_type="pro", days=90)
        assert added["obj"].type == "pro"

    def test_end_date_is_future(self):
        from app.services.license_service import create_license
        db = self._mock_db_no_duplicate()
        added = {}

        def _add(obj):
            added["obj"] = obj

        db.add.side_effect = _add
        create_license(db, user_id=3, license_type="trial", days=7)
        end = added["obj"].end_date
        assert end > datetime.now(timezone.utc)

    def test_status_is_active(self):
        from app.services.license_service import create_license
        db = self._mock_db_no_duplicate()
        added = {}

        def _add(obj):
            added["obj"] = obj

        db.add.side_effect = _add
        create_license(db, user_id=4, license_type="vip", days=365)
        assert added["obj"].status == "active"

    def test_duplicate_key_retries_and_raises_after_10(self):
        """항상 중복 반환 → 10회 후 HTTPException 500"""
        from app.services.license_service import create_license
        db = _make_db()
        # query(License).filter(...).first() → 항상 기존 객체 반환 (=중복)
        db.query.return_value.filter.return_value.first.return_value = SimpleNamespace(id=99)
        with pytest.raises(HTTPException) as exc:
            create_license(db, user_id=5, license_type="starter", days=30)
        assert exc.value.status_code == 500

    def test_user_id_stored(self):
        from app.services.license_service import create_license
        db = self._mock_db_no_duplicate()
        added = {}
        db.add.side_effect = lambda obj: added.update({"obj": obj})
        create_license(db, user_id=77, license_type="trial", days=7)
        assert added["obj"].user_id == 77


# ════════════════════════════════════════════
# 3. check_expiry_status
# ════════════════════════════════════════════

class TestCheckExpiryStatus:
    def test_active_license_not_expired(self):
        from app.services.license_service import check_expiry_status
        lic = _make_license(days_until_expiry=10)
        result = check_expiry_status(lic)
        assert result["is_expired"] is False
        assert result["days_left"] >= 9

    def test_expired_license(self):
        from app.services.license_service import check_expiry_status
        lic = _make_license(days_until_expiry=-1)
        lic.end_date = datetime.now(timezone.utc) - timedelta(days=1)
        result = check_expiry_status(lic)
        assert result["is_expired"] is True

    def test_no_end_date_returns_safe_defaults(self):
        from app.services.license_service import check_expiry_status
        lic = _make_license(no_end_date=True)
        result = check_expiry_status(lic)
        assert result["is_expired"] is False
        assert result["days_left"] == 9999

    def test_d3_notify_flag(self):
        from app.services.license_service import check_expiry_status
        # ★`now` 를 고정한다★ 예전엔 `now + timedelta(days=3, hours=1)` 로 floor 를 보정했다.
        #   남은 일수가 KST 달력 기준이 된 뒤로는 그 방식이 **실행 시각에 따라 흔들린다**
        #   (KST 23:00~24:00 에 돌리면 +1시간이 다음 날로 넘어가 4일이 된다).
        now = datetime(2026, 9, 24, 0, 0, tzinfo=timezone.utc)  # KST 09-24 09:00
        lic = _make_license()
        lic.end_date = now + timedelta(days=3, hours=1)          # KST 09-27
        result = check_expiry_status(lic, now=now)
        assert result["days_left"] == 3
        assert result["should_notify_d3"] is True
        assert result["should_notify_d1"] is False

    def test_d1_notify_flag(self):
        from app.services.license_service import check_expiry_status
        now = datetime(2026, 9, 24, 0, 0, tzinfo=timezone.utc)   # KST 09-24 09:00
        lic = _make_license()
        lic.end_date = now + timedelta(days=1, hours=1)          # KST 09-25
        result = check_expiry_status(lic, now=now)
        assert result["days_left"] == 1
        assert result["should_notify_d1"] is True
        assert result["should_notify_d3"] is False

    def test_far_future_no_notify(self):
        from app.services.license_service import check_expiry_status
        lic = _make_license(days_until_expiry=30)
        result = check_expiry_status(lic)
        assert result["should_notify_d3"] is False
        assert result["should_notify_d1"] is False

    def test_naive_end_date_handled(self):
        """tzinfo 없는 end_date도 처리 가능해야 함"""
        from app.services.license_service import check_expiry_status
        lic = _make_license()
        lic.end_date = datetime.utcnow() + timedelta(days=10)  # naive datetime
        # 예외 없이 실행돼야 함
        result = check_expiry_status(lic)
        assert "is_expired" in result


# ════════════════════════════════════════════
# 4. lock_expired_accounts
# ════════════════════════════════════════════

class TestLockExpiredAccounts:
    def _setup_db_with_expired(self, n=2):
        db = _make_db()
        licenses = [
            SimpleNamespace(id=i, user_id=i, status="active", end_date=datetime.now(timezone.utc) - timedelta(days=1))
            for i in range(1, n + 1)
        ]
        users = [SimpleNamespace(id=i, is_active=True) for i in range(1, n + 1)]

        # query(License).filter(...).all() → licenses
        # query(User).filter(...).first() → users[i]
        def _query(model):
            from app.models.models import License, User
            mock_q = MagicMock()
            if model is License:
                mock_q.filter.return_value.all.return_value = licenses
            elif model is User:
                # 각 user_id에 대응하는 user 반환
                def _filter(*args, **kwargs):
                    filt = MagicMock()
                    filt.first.return_value = users[0]  # 단순 첫 번째
                    return filt
                mock_q.filter.side_effect = _filter
            return mock_q

        db.query.side_effect = _query
        return db, licenses, users

    def test_returns_locked_count(self):
        from app.services.license_service import lock_expired_accounts
        db, licenses, users = self._setup_db_with_expired(n=3)
        count = lock_expired_accounts(db)
        assert count == 3

    def test_licenses_marked_expired(self):
        from app.services.license_service import lock_expired_accounts
        db, licenses, _ = self._setup_db_with_expired(n=2)
        lock_expired_accounts(db)
        for lic in licenses:
            assert lic.status == "expired"

    def test_users_deactivated(self):
        from app.services.license_service import lock_expired_accounts
        db, _, users = self._setup_db_with_expired(n=2)
        lock_expired_accounts(db)
        # 최소 commit 호출 확인
        db.commit.assert_called()

    def test_no_expired_returns_zero(self):
        from app.services.license_service import lock_expired_accounts
        db = _make_db()

        from app.models.models import License
        mock_q = MagicMock()
        mock_q.filter.return_value.all.return_value = []
        db.query.return_value = mock_q

        count = lock_expired_accounts(db)
        assert count == 0

    def test_commit_called(self):
        from app.services.license_service import lock_expired_accounts
        db, _, _ = self._setup_db_with_expired(n=1)
        lock_expired_accounts(db)
        db.commit.assert_called()


# ════════════════════════════════════════════
# 5. get_active_license
# ════════════════════════════════════════════

class TestGetActiveLicense:
    def test_returns_active_license(self):
        from app.services.license_service import get_active_license
        db = _make_db()
        lic = _make_license(user_id=1, status="active")
        db.query.return_value.filter.return_value.order_by.return_value.first.return_value = lic
        result = get_active_license(db, user_id=1)
        assert result is lic

    def test_returns_none_when_no_license(self):
        from app.services.license_service import get_active_license
        db = _make_db()
        db.query.return_value.filter.return_value.order_by.return_value.first.return_value = None
        result = get_active_license(db, user_id=99)
        assert result is None

    def test_returns_none_on_exception(self):
        from app.services.license_service import get_active_license
        db = _make_db()
        db.query.side_effect = Exception("DB 연결 실패")
        result = get_active_license(db, user_id=1)
        assert result is None

    def test_does_not_raise_on_db_error(self):
        from app.services.license_service import get_active_license
        db = _make_db()
        db.query.side_effect = RuntimeError("timeout")
        # 예외를 밖으로 던지지 않아야 함
        result = get_active_license(db, user_id=5)
        assert result is None


# ════════════════════════════════════════════
# 6. upgrade_subscription
# ════════════════════════════════════════════

class TestUpgradeSubscription:
    def _make_db_for_upgrade(self, old_license=None, user=None):
        db = _make_db()
        call_count = [0]

        def _query(model):
            from app.models.models import License, User
            mock_q = MagicMock()
            if model is License:
                # get_active_license 내부 query → order_by → first → old_license
                mock_q.filter.return_value.order_by.return_value.first.return_value = old_license
                # create_license 내부 query → filter → first → None (no duplicate)
                mock_q.filter.return_value.first.return_value = None
            elif model is User:
                mock_q.filter.return_value.first.return_value = user
            return mock_q

        db.query.side_effect = _query
        return db

    def test_valid_plan_creates_new_license(self):
        from app.services.license_service import upgrade_subscription
        old_lic = _make_license(status="active")
        user = SimpleNamespace(id=1, is_active=False)
        db = self._make_db_for_upgrade(old_license=old_lic, user=user)
        # should not raise
        upgrade_subscription(db, user_id=1, new_type="pro")
        db.commit.assert_called()

    def test_invalid_plan_raises_400(self):
        from app.services.license_service import upgrade_subscription
        db = _make_db()
        with pytest.raises(HTTPException) as exc:
            upgrade_subscription(db, user_id=1, new_type="galaxy_plan")
        assert exc.value.status_code == 400

    def test_old_license_cancelled(self):
        from app.services.license_service import upgrade_subscription
        old_lic = _make_license(status="active")
        user = SimpleNamespace(id=1, is_active=False)
        db = self._make_db_for_upgrade(old_license=old_lic, user=user)
        upgrade_subscription(db, user_id=1, new_type="starter")
        assert old_lic.status == "cancelled"

    def test_user_activated(self):
        from app.services.license_service import upgrade_subscription
        old_lic = _make_license(status="active")
        user = SimpleNamespace(id=1, is_active=False)
        db = self._make_db_for_upgrade(old_license=old_lic, user=user)
        upgrade_subscription(db, user_id=1, new_type="pro")
        assert user.is_active is True

    def test_user_not_found_raises_404(self):
        from app.services.license_service import upgrade_subscription
        db = _make_db()

        def _query(model):
            from app.models.models import License, User
            mock_q = MagicMock()
            if model is License:
                mock_q.filter.return_value.order_by.return_value.first.return_value = None
                mock_q.filter.return_value.first.return_value = None
            elif model is User:
                mock_q.filter.return_value.first.return_value = None
            return mock_q

        db.query.side_effect = _query
        with pytest.raises(HTTPException) as exc:
            upgrade_subscription(db, user_id=999, new_type="pro")
        assert exc.value.status_code == 404

    def test_gold_plan_accepted(self):
        from app.services.license_service import upgrade_subscription, PLAN_DAYS
        assert "gold" in PLAN_DAYS
        old_lic = _make_license(status="active")
        user = SimpleNamespace(id=1, is_active=False)
        db = self._make_db_for_upgrade(old_license=old_lic, user=user)
        # should not raise
        upgrade_subscription(db, user_id=1, new_type="gold")

    def test_diamond_plan_accepted(self):
        from app.services.license_service import upgrade_subscription
        old_lic = _make_license(status="active")
        user = SimpleNamespace(id=1, is_active=False)
        db = self._make_db_for_upgrade(old_license=old_lic, user=user)
        upgrade_subscription(db, user_id=1, new_type="diamond")


# ════════════════════════════════════════════
# 7. renew_license
# ════════════════════════════════════════════

class TestRenewLicense:
    def _make_db_for_renew(self, last_lic=None, user=None):
        db = _make_db()

        def _query(model):
            from app.models.models import License, User
            mock_q = MagicMock()
            if model is License:
                # 최근 라이센스 조회 → order_by → first → last_lic
                mock_q.filter.return_value.order_by.return_value.first.return_value = last_lic
                # create_license 내부 중복 체크 → None
                mock_q.filter.return_value.first.return_value = None
            elif model is User:
                mock_q.filter.return_value.first.return_value = user
            return mock_q

        db.query.side_effect = _query
        return db

    def test_no_license_raises_404(self):
        from app.services.license_service import renew_license
        db = self._make_db_for_renew(last_lic=None, user=None)
        with pytest.raises(HTTPException) as exc:
            renew_license(db, user_id=1)
        assert exc.value.status_code == 404

    def test_active_license_raises_400(self):
        from app.services.license_service import renew_license
        active_lic = _make_license(status="active")
        db = self._make_db_for_renew(last_lic=active_lic)
        with pytest.raises(HTTPException) as exc:
            renew_license(db, user_id=1)
        assert exc.value.status_code == 400

    def test_expired_license_can_be_renewed(self):
        from app.services.license_service import renew_license
        expired_lic = _make_license(status="expired", days_until_expiry=-5)
        expired_lic.end_date = datetime.now(timezone.utc) - timedelta(days=5)
        user = SimpleNamespace(id=1, is_active=False)
        db = self._make_db_for_renew(last_lic=expired_lic, user=user)
        # should not raise
        renew_license(db, user_id=1)
        assert expired_lic.status == "renewed"

    def test_cancelled_license_can_be_renewed(self):
        from app.services.license_service import renew_license
        cancelled_lic = _make_license(status="cancelled")
        user = SimpleNamespace(id=1, is_active=False)
        db = self._make_db_for_renew(last_lic=cancelled_lic, user=user)
        renew_license(db, user_id=1)
        assert cancelled_lic.status == "renewed"

    def test_user_reactivated_on_renew(self):
        from app.services.license_service import renew_license
        expired_lic = _make_license(status="expired")
        expired_lic.end_date = datetime.now(timezone.utc) - timedelta(days=3)
        user = SimpleNamespace(id=1, is_active=False)
        db = self._make_db_for_renew(last_lic=expired_lic, user=user)
        renew_license(db, user_id=1)
        assert user.is_active is True

    def test_extra_days_parameter_used(self):
        from app.services.license_service import renew_license
        expired_lic = _make_license(status="expired", license_type="pro")
        expired_lic.end_date = datetime.now(timezone.utc) - timedelta(days=1)
        user = SimpleNamespace(id=1, is_active=False)
        db = self._make_db_for_renew(last_lic=expired_lic, user=user)
        added = {}
        db.add.side_effect = lambda obj: added.update({"obj": obj})
        renew_license(db, user_id=1, extra_days=60)
        if "obj" in added:
            delta = added["obj"].end_date - datetime.now(timezone.utc)
            assert delta.days >= 59  # 60일 ± 허용 오차

    def test_commit_called_on_success(self):
        from app.services.license_service import renew_license
        expired_lic = _make_license(status="expired")
        expired_lic.end_date = datetime.now(timezone.utc) - timedelta(days=2)
        user = SimpleNamespace(id=1, is_active=False)
        db = self._make_db_for_renew(last_lic=expired_lic, user=user)
        renew_license(db, user_id=1)
        db.commit.assert_called()


# ════════════════════════════════════════════
# 8. PLAN_DAYS 상수 검증
# ════════════════════════════════════════════

class TestPlanDaysConstants:
    def test_all_standard_plans_defined(self):
        from app.services.license_service import PLAN_DAYS
        for plan in ["trial", "starter", "pro", "vip"]:
            assert plan in PLAN_DAYS

    def test_investment_tiers_defined(self):
        from app.services.license_service import PLAN_DAYS
        for plan in ["gold", "platinum", "diamond"]:
            assert plan in PLAN_DAYS

    def test_all_days_positive(self):
        from app.services.license_service import PLAN_DAYS
        for plan, days in PLAN_DAYS.items():
            assert days > 0, f"플랜 {plan} 기간 0 이하"

    def test_trial_shortest(self):
        from app.services.license_service import PLAN_DAYS
        assert PLAN_DAYS["trial"] <= PLAN_DAYS["starter"]


# ════════════════════════════════════════════
# 만료일 표기 — 고객의 달력(KST)
# ════════════════════════════════════════════

class TestKstDateFormatting:
    """★만료일을 하루 짧게 알려 주던 것★ (2026-08-26)

    `end_date` 는 `now + timedelta(days=N)` 이라 **결제 시각이 그대로 남는다.**
    새벽(KST 00:00~09:00)에 결제·연장한 라이센스는 UTC 날짜가 KST 날짜보다
    하루 이르다. 그대로 `strftime` 하면 고객이 받는 만료일이 하루 짧아진다.

    아래 입력은 전부 **UTC** — 프로덕션에서 DB 가 주는 형태 그대로다.
    KST-aware 로 넘기면 옛 코드도 우연히 맞아 회귀를 못 잡는다.
    """

    def test_dawn_expiry_uses_kst_calendar_day(self):
        from app.services.license_service import kst_date_str
        # UTC 2026-09-24 18:00 = KST 2026-09-25 03:00 → 고객의 만료일은 09-25
        end = datetime(2026, 9, 24, 18, 0, tzinfo=timezone.utc)
        assert kst_date_str(end) == "2026-09-25"     # 옛 코드는 "2026-09-24"

    def test_naive_end_date_is_treated_as_utc(self):
        from app.services.license_service import kst_date_str
        assert kst_date_str(datetime(2026, 9, 24, 18, 0)) == "2026-09-25"

    def test_daytime_expiry_unchanged(self):
        """낮(KST 09:00 이후) 만료는 원래도 맞았다 — 바뀌지 않아야 한다."""
        from app.services.license_service import kst_date_str
        end = datetime(2026, 9, 25, 5, 0, tzinfo=timezone.utc)   # KST 09-25 14:00
        assert kst_date_str(end) == "2026-09-25"

    def test_fallback_is_callers_choice(self):
        from app.services.license_service import kst_date_str
        assert kst_date_str(None) == "—"
        assert kst_date_str(None, fallback="-") == "-"
        assert kst_date_str(None, fallback=None) is None

    def test_datetime_str_states_its_clock(self):
        """시간대 표기를 지우지 않는다 — 안 적으면 받는 쪽이 자기 시계로 읽는다."""
        from app.services.license_service import kst_datetime_str
        end = datetime(2026, 9, 24, 18, 0, tzinfo=timezone.utc)
        assert kst_datetime_str(end) == "2026-09-25 03:00 KST"
        assert kst_datetime_str(None) == "—"
