"""
라이센스 테스트

- 키 생성 형식 (ALPHA-XXXX-XXXX-XXXX)
- 7일 체험 만료 계산
- 등급 전환 (trial → gold/platinum/diamond → starter/pro/vip)
"""
import re
import pytest
from datetime import datetime, timezone, timedelta
from unittest.mock import MagicMock, patch


# ═══════════════════════════════════════════════════════════════════════════
# 라이센스 키 생성
# ═══════════════════════════════════════════════════════════════════════════

class TestLicenseKeyGeneration:
    """라이센스 키 생성 형식 테스트"""

    KEY_PATTERN = re.compile(r"^ALPHA-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$")

    def test_key_format(self):
        """ALPHA-XXXX-XXXX-XXXX 형식 준수"""
        from app.services.license_service import generate_license_key
        key = generate_license_key()
        assert self.KEY_PATTERN.match(key), f"키 형식 불일치: {key}"

    def test_key_prefix(self):
        """'ALPHA-' 접두어"""
        from app.services.license_service import generate_license_key
        key = generate_license_key()
        assert key.startswith("ALPHA-")

    def test_key_total_length(self):
        """총 길이 20자 (ALPHA-XXXX-XXXX-XXXX = 5+1+4+1+4+1+4)"""
        from app.services.license_service import generate_license_key
        key = generate_license_key()
        # ALPHA(5) + -(1) + XXXX(4) + -(1) + XXXX(4) + -(1) + XXXX(4) = 20
        assert len(key) == 20

    def test_key_unique(self):
        """키 중복 없음 (100회 생성)"""
        from app.services.license_service import generate_license_key
        keys = {generate_license_key() for _ in range(100)}
        assert len(keys) == 100

    def test_key_segments_uppercase_alphanumeric(self):
        """각 세그먼트는 대문자+숫자만"""
        from app.services.license_service import generate_license_key
        for _ in range(20):
            key = generate_license_key()
            segments = key.split("-")
            assert len(segments) == 4
            assert segments[0] == "ALPHA"
            for seg in segments[1:]:
                assert len(seg) == 4
                assert all(c in "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789" for c in seg)


# ═══════════════════════════════════════════════════════════════════════════
# 만료 계산 (check_expiry_status)
# ═══════════════════════════════════════════════════════════════════════════

class TestLicenseExpiry:
    """7일 체험 만료 계산"""

    def _make_license(self, days_from_now: float):
        lic = MagicMock()
        lic.end_date = datetime.now(timezone.utc) + timedelta(days=days_from_now)
        return lic

    def test_7day_trial_not_expired(self):
        """발급 후 7일 이내 → 유효"""
        from app.services.license_service import check_expiry_status
        lic = self._make_license(5)
        result = check_expiry_status(lic)
        assert result["is_expired"] is False
        assert result["days_left"] >= 4

    def test_expired_license(self):
        """만료 후 → is_expired=True"""
        from app.services.license_service import check_expiry_status
        lic = self._make_license(-1)
        result = check_expiry_status(lic)
        assert result["is_expired"] is True

    def test_days_left_d3_notify(self):
        """D-3: 알림 플래그 True (KST 달력으로 3일 뒤 만료)"""
        from app.services.license_service import check_expiry_status
        from datetime import timedelta
        # ★`now` 를 고정한다★ 예전엔 `now + timedelta(days=3, hours=1)` 로 floor 를 보정했다.
        #   남은 일수가 KST 달력 기준이 된 뒤로는 그 방식이 **실행 시각에 따라 흔들린다**
        #   (KST 23:00~24:00 에 돌리면 +1시간이 다음 날로 넘어가 4일이 된다).
        now = datetime(2026, 9, 24, 0, 0, tzinfo=timezone.utc)  # KST 09-24 09:00
        lic = MagicMock()
        lic.end_date = now + timedelta(days=3, hours=1)          # KST 09-27
        result = check_expiry_status(lic, now=now)
        assert result["should_notify_d3"] is True
        assert result["days_left"] == 3

    def test_days_left_d1_notify(self):
        """D-1: 알림 플래그 True (KST 달력으로 내일 만료)"""
        from app.services.license_service import check_expiry_status
        from datetime import timedelta
        now = datetime(2026, 9, 24, 0, 0, tzinfo=timezone.utc)   # KST 09-24 09:00
        lic = MagicMock()
        lic.end_date = now + timedelta(days=1, hours=1)          # KST 09-25
        result = check_expiry_status(lic, now=now)
        assert result["should_notify_d1"] is True
        assert result["days_left"] == 1

    def test_d5_no_notify(self):
        """D-5: 알림 없음"""
        from app.services.license_service import check_expiry_status
        lic = self._make_license(5)
        result = check_expiry_status(lic)
        assert result["should_notify_d3"] is False
        assert result["should_notify_d1"] is False

    def test_no_end_date_never_expires(self):
        """end_date 없음 → 만료 없음"""
        from app.services.license_service import check_expiry_status
        lic = MagicMock()
        lic.end_date = None
        result = check_expiry_status(lic)
        assert result["is_expired"] is False
        assert result["days_left"] == 9999

    def test_7days_exact_not_expired(self):
        """정확히 7일 후 → 아직 유효"""
        from app.services.license_service import check_expiry_status
        lic = self._make_license(7)
        result = check_expiry_status(lic)
        assert result["is_expired"] is False


# ═══════════════════════════════════════════════════════════════════════════
# 라이센스 생성 (create_license)
# ═══════════════════════════════════════════════════════════════════════════

class TestCreateLicense:
    """라이센스 생성 테스트"""

    def _make_mock_db(self):
        db = MagicMock()
        # 중복 키 없음 (첫 번째 쿼리 결과 None)
        db.query.return_value.filter.return_value.first.return_value = None
        db.add = MagicMock()
        db.commit = MagicMock()
        db.refresh = MagicMock()
        return db

    def test_trial_license_7days(self):
        """trial 라이센스는 7일 유효"""
        from app.services.license_service import create_license
        db = self._make_mock_db()

        # db.refresh가 호출될 때 license_obj를 수정하도록
        def refresh_side_effect(obj):
            pass
        db.refresh.side_effect = refresh_side_effect

        license_obj = create_license(db, user_id=1, license_type="trial", days=7)
        assert db.add.called
        assert db.commit.called
        # end_date 계산: 약 7일 후
        delta = license_obj.end_date - license_obj.start_date
        assert abs(delta.total_seconds() - 7 * 86400) < 60  # 60초 오차 허용

    def test_license_status_active(self):
        """생성된 라이센스 status=active"""
        from app.services.license_service import create_license
        db = self._make_mock_db()

        lic = create_license(db, user_id=1)
        assert lic.status == "active"

    def test_license_key_format(self):
        """생성된 라이센스 키 형식 검증"""
        from app.services.license_service import create_license
        KEY_PATTERN = re.compile(r"^ALPHA-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$")
        db = self._make_mock_db()

        lic = create_license(db, user_id=1)
        assert KEY_PATTERN.match(lic.license_key)


# ═══════════════════════════════════════════════════════════════════════════
# 등급 전환 (upgrade_subscription)
# ═══════════════════════════════════════════════════════════════════════════

class TestSubscriptionUpgrade:
    """등급 전환 테스트 (trial → starter/pro/vip)"""

    PLAN_DAYS = {
        "trial": 7,
        "starter": 30,
        "pro": 90,
        "vip": 365,
    }

    def _make_upgrade_db(self, old_license_type="trial"):
        db = MagicMock()
        old_lic = MagicMock()
        old_lic.type = old_license_type
        old_lic.status = "active"

        user = MagicMock()
        user.id = 1
        user.is_active = True

        # get_active_license → old_lic
        # create_license 내부 쿼리(중복체크) → None
        call_count = [0]
        def query_side(*args, **kwargs):
            call_count[0] += 1
            q = MagicMock()
            if call_count[0] == 1:
                # get_active_license
                q.filter.return_value.order_by.return_value.first.return_value = old_lic
            elif call_count[0] == 2:
                # user query
                q.filter.return_value.first.return_value = user
            else:
                # license 중복 체크
                q.filter.return_value.first.return_value = None
            return q

        db.query.side_effect = query_side
        db.commit = MagicMock()
        db.add = MagicMock()
        db.refresh = MagicMock()
        return db

    def test_trial_to_starter(self):
        """trial → starter (30일)"""
        from app.services.license_service import upgrade_subscription, PLAN_DAYS
        db = self._make_upgrade_db("trial")
        new_lic = upgrade_subscription(db, user_id=1, new_type="starter")
        assert new_lic.type == "starter"
        delta = new_lic.end_date - new_lic.start_date
        assert abs(delta.total_seconds() - PLAN_DAYS["starter"] * 86400) < 60

    def test_trial_to_pro(self):
        """trial → pro (90일)"""
        from app.services.license_service import upgrade_subscription, PLAN_DAYS
        db = self._make_upgrade_db("trial")
        new_lic = upgrade_subscription(db, user_id=1, new_type="pro")
        assert new_lic.type == "pro"
        delta = new_lic.end_date - new_lic.start_date
        assert abs(delta.total_seconds() - PLAN_DAYS["pro"] * 86400) < 60

    def test_trial_to_vip(self):
        """trial → vip (365일)"""
        from app.services.license_service import upgrade_subscription, PLAN_DAYS
        db = self._make_upgrade_db("trial")
        new_lic = upgrade_subscription(db, user_id=1, new_type="vip")
        assert new_lic.type == "vip"
        delta = new_lic.end_date - new_lic.start_date
        assert abs(delta.total_seconds() - PLAN_DAYS["vip"] * 86400) < 60

    def test_invalid_plan_raises(self):
        """미지원 플랜 → HTTPException"""
        from app.services.license_service import upgrade_subscription
        from fastapi import HTTPException
        db = self._make_upgrade_db("trial")

        with pytest.raises(HTTPException) as exc_info:
            upgrade_subscription(db, user_id=1, new_type="nonexistent_plan")
        assert exc_info.value.status_code == 400

    def test_old_license_cancelled_on_upgrade(self):
        """업그레이드 시 기존 라이센스 cancelled 처리"""
        from app.services.license_service import upgrade_subscription

        db = MagicMock()
        old_lic = MagicMock()
        old_lic.type = "trial"
        old_lic.status = "active"
        user = MagicMock()
        user.id = 1

        call_count = [0]
        def query_side(*args):
            call_count[0] += 1
            q = MagicMock()
            if call_count[0] == 1:
                q.filter.return_value.order_by.return_value.first.return_value = old_lic
            elif call_count[0] == 2:
                q.filter.return_value.first.return_value = user
            else:
                q.filter.return_value.first.return_value = None
            return q

        db.query.side_effect = query_side
        db.commit = MagicMock()
        db.add = MagicMock()
        db.refresh = MagicMock()

        upgrade_subscription(db, user_id=1, new_type="starter")
        assert old_lic.status == "cancelled"


# ═══════════════════════════════════════════════════════════════════════════
# 만료 계정 잠금 (lock_expired_accounts)
# ═══════════════════════════════════════════════════════════════════════════

class TestLockExpiredAccounts:
    """만료된 라이센스 계정 일괄 잠금"""

    def _make_license_mock(self, user_id, status, end_date_offset_days):
        lic = MagicMock()
        lic.user_id = user_id
        lic.status = status
        lic.end_date = datetime.now(timezone.utc) + timedelta(days=end_date_offset_days)
        return lic

    def test_lock_only_expired_active_licenses(self):
        """상태가 active이고 만료된 라이센스만 잠김"""
        from app.services.license_service import lock_expired_accounts

        db = MagicMock()
        # 만료된 활성 라이센스 2개
        expired_lic1 = self._make_license_mock(1, "active", -2)
        expired_lic2 = self._make_license_mock(2, "active", -5)
        # 만료되지 않은 활성 라이센스 1개
        active_lic = self._make_license_mock(3, "active", 10)
        # 이미 만료된 상태인 라이센스 (cancelled)는 제외
        cancelled_lic = self._make_license_mock(4, "cancelled", -10)

        # 쿼리 체인: filter(상태 active, end_date <= now).all()
        now = datetime.now(timezone.utc)
        query_mock = MagicMock()
        query_mock.filter.return_value.all.return_value = [expired_lic1, expired_lic2]
        db.query.return_value = query_mock

        locked_count = lock_expired_accounts(db)

        # 잠금 처리된 것은 2개
        assert locked_count == 2
        # 만료된 것들 status 변경
        assert expired_lic1.status == "expired"
        assert expired_lic2.status == "expired"
        # 만료되지 않은 것, cancelled는 그대로
        assert active_lic.status == "active"
        assert cancelled_lic.status == "cancelled"
        # 커밋 호출
        assert db.commit.called

    def test_user_deactivated_on_license_lock(self):
        """라이센스 잠금 시 해당 사용자도 is_active=False 처리"""
        from app.services.license_service import lock_expired_accounts

        db = MagicMock()
        lic = self._make_license_mock(99, "active", -3)
        user = MagicMock()
        user.id = 99
        user.is_active = True

        # 쿼리: 먼저 License 쿼리, 그 후 User 쿼리
        call_sequence = [0]
        def query_side(model):
            call_sequence[0] += 1
            q = MagicMock()
            if call_sequence[0] == 1:
                # License 쿼리
                q.filter.return_value.all.return_value = [lic]
            elif call_sequence[0] == 2:
                # User 쿼리 (lic.user_id로 조회)
                q.filter.return_value.first.return_value = user
            return q
        db.query.side_effect = query_side

        locked_count = lock_expired_accounts(db)

        assert locked_count == 1
        assert lic.status == "expired"
        assert user.is_active is False
        # 두 번의 commit: license 상태 변경 + user 변경 (각각 commit 가능)
        # implementaion commits once at the end? Actually code shows db.commit() inside loop
        # So it commits at least once; checking at least one commit is okay.
        assert db.commit.called

    def test_lock_expired_license_with_missing_user(self):
        """만료된 라이센스가 존재하지 않는 사용자 경우, 라이센스는 잠기지만 사용자 조회는 실패"""
        from app.services.license_service import lock_expired_accounts

        db = MagicMock()
        lic = self._make_license_mock(999, "active", -3)

        # User 쿼리 시 None 반환 (사용자 없음)
        call_sequence = [0]
        def query_side(model):
            call_sequence[0] += 1
            q = MagicMock()
            if call_sequence[0] == 1:
                # License 쿼리
                q.filter.return_value.all.return_value = [lic]
            elif call_sequence[0] == 2:
                # User 쿼리 (없음)
                q.filter.return_value.first.return_value = None
            return q
        db.query.side_effect = query_side

        locked_count = lock_expired_accounts(db)

        assert locked_count == 1
        assert lic.status == "expired"
        # 사용자가 없어도 라이센스 잠금은 성공
        assert db.commit.called


# ═══════════════════════════════════════════════════════════════════════════
# 라이센스 갱신 (renew_license)
# ═══════════════════════════════════════════════════════════════════════════

class TestRenewLicense:
    """만료/취소된 라이센스 갱신 테스트"""

    def _make_renew_db(self, lic_status="expired", lic_type="starter"):
        db = MagicMock()
        old_lic = MagicMock()
        old_lic.type = lic_type
        old_lic.status = lic_status
        user = MagicMock()
        user.id = 1
        user.is_active = False

        call_count = [0]
        def query_side(model):
            call_count[0] += 1
            q = MagicMock()
            if call_count[0] == 1:
                # 마지막 라이센스 조회
                q.filter.return_value.order_by.return_value.first.return_value = old_lic
            elif call_count[0] == 2:
                # User 조회
                q.filter.return_value.first.return_value = user
            else:
                # create_license 중복 체크 (None = 키 사용 가능)
                q.filter.return_value.first.return_value = None
            return q

        db.query.side_effect = query_side
        db.commit = MagicMock()
        db.add = MagicMock()
        db.refresh = MagicMock()
        return db, old_lic, user

    def _make_new_lic(self, lic_type, days):
        """create_license mock 반환값 생성"""
        new_lic = MagicMock()
        new_lic.type = lic_type
        new_lic.status = "active"
        now = datetime.now(timezone.utc)
        new_lic.start_date = now
        new_lic.end_date = now + timedelta(days=days)
        return new_lic

    def test_renew_expired_starter(self):
        """expired starter → 갱신 시 새 라이센스(30일) 발급"""
        from app.services import license_service
        from app.services.license_service import renew_license, PLAN_DAYS
        db, old_lic, user = self._make_renew_db("expired", "starter")
        new_lic = self._make_new_lic("starter", PLAN_DAYS["starter"])
        with patch.object(license_service, "create_license", return_value=new_lic):
            result = renew_license(db, user_id=1)
        assert result.type == "starter"
        delta = result.end_date - result.start_date
        assert abs(delta.total_seconds() - PLAN_DAYS["starter"] * 86400) < 60

    def test_renew_cancelled_license(self):
        """cancelled 라이센스도 갱신 가능"""
        from app.services import license_service
        from app.services.license_service import renew_license, PLAN_DAYS
        db, old_lic, user = self._make_renew_db("cancelled", "pro")
        new_lic = self._make_new_lic("pro", PLAN_DAYS["pro"])
        with patch.object(license_service, "create_license", return_value=new_lic):
            result = renew_license(db, user_id=1)
        assert result.type == "pro"

    def test_renew_with_extra_days(self):
        """extra_days 지정 시 해당 기간으로 발급"""
        from app.services import license_service
        from app.services.license_service import renew_license
        db, old_lic, user = self._make_renew_db("expired", "starter")
        new_lic = self._make_new_lic("starter", 14)
        with patch.object(license_service, "create_license", return_value=new_lic) as mock_create:
            result = renew_license(db, user_id=1, extra_days=14)
            # extra_days=14로 create_license 호출됐는지 확인
            mock_create.assert_called_once_with(db, 1, license_type="starter", days=14)
        delta = result.end_date - result.start_date
        assert abs(delta.total_seconds() - 14 * 86400) < 60

    def test_renew_sets_old_status_renewed(self):
        """갱신 후 기존 라이센스 status='renewed'"""
        from app.services import license_service
        from app.services.license_service import renew_license, PLAN_DAYS
        db, old_lic, user = self._make_renew_db("expired", "starter")
        new_lic = self._make_new_lic("starter", PLAN_DAYS["starter"])
        with patch.object(license_service, "create_license", return_value=new_lic):
            renew_license(db, user_id=1)
        assert old_lic.status == "renewed"

    def test_renew_reactivates_user(self):
        """갱신 후 사용자 is_active=True 복구"""
        from app.services import license_service
        from app.services.license_service import renew_license, PLAN_DAYS
        db, old_lic, user = self._make_renew_db("expired", "starter")
        new_lic = self._make_new_lic("starter", PLAN_DAYS["starter"])
        with patch.object(license_service, "create_license", return_value=new_lic):
            renew_license(db, user_id=1)
        assert user.is_active is True

    def test_renew_no_license_raises_404(self):
        """갱신할 라이센스 없으면 404"""
        from app.services.license_service import renew_license
        from fastapi import HTTPException
        db = MagicMock()
        q = MagicMock()
        q.filter.return_value.order_by.return_value.first.return_value = None
        db.query.return_value = q
        with pytest.raises(HTTPException) as exc:
            renew_license(db, user_id=999)
        assert exc.value.status_code == 404

    def test_renew_active_license_raises_400(self):
        """이미 활성 라이센스 갱신 시도 → 400"""
        from app.services.license_service import renew_license
        from fastapi import HTTPException
        db = MagicMock()
        active_lic = MagicMock()
        active_lic.status = "active"
        active_lic.type = "starter"
        q = MagicMock()
        q.filter.return_value.order_by.return_value.first.return_value = active_lic
        db.query.return_value = q
        with pytest.raises(HTTPException) as exc:
            renew_license(db, user_id=1)
        assert exc.value.status_code == 400


# ═══════════════════════════════════════════════════════════════════════════
# 활성 라이센스 조회 (get_active_license)
# ═══════════════════════════════════════════════════════════════════════════

class TestGetActiveLicense:
    """get_active_license 함수 단위 테스트"""

    def _make_db_with_license(self, license_obj):
        """활성 라이센스를 반환하는 Mock DB 생성"""
        db = MagicMock()
        q = MagicMock()
        q.filter.return_value.order_by.return_value.first.return_value = license_obj
        db.query.return_value = q
        return db

    def test_returns_active_license(self):
        """활성 라이센스가 있으면 해당 객체 반환"""
        from app.services.license_service import get_active_license
        active_lic = MagicMock()
        active_lic.status = "active"
        active_lic.user_id = 1
        db = self._make_db_with_license(active_lic)
        result = get_active_license(db, user_id=1)
        assert result is active_lic

    def test_returns_none_when_no_license(self):
        """활성 라이센스 없으면 None 반환"""
        from app.services.license_service import get_active_license
        db = self._make_db_with_license(None)
        result = get_active_license(db, user_id=999)
        assert result is None

    def test_returns_none_on_db_exception(self):
        """DB 오류 발생 시 None 반환 (예외 전파 안 함)"""
        from app.services.license_service import get_active_license
        db = MagicMock()
        db.query.side_effect = Exception("DB 연결 오류")
        result = get_active_license(db, user_id=1)
        assert result is None

    def test_queries_correct_user_id(self):
        """올바른 user_id로 쿼리하는지 확인"""
        from app.services.license_service import get_active_license
        from app.models.models import License
        db = MagicMock()
        q = MagicMock()
        q.filter.return_value.order_by.return_value.first.return_value = None
        db.query.return_value = q
        get_active_license(db, user_id=42)
        db.query.assert_called_once_with(License)


# ═══════════════════════════════════════════════════════════════════════════
# 알파시스템 투자금 등급 체계 (gold/platinum/diamond) — 2026-03-27
# ═══════════════════════════════════════════════════════════════════════════

class TestAlphaInvestmentTierPlans:
    """골드/플래티넘/다이아 투자금 등급 PLAN_DAYS 테스트"""

    def test_gold_plan_365_days(self):
        """골드 등급 (총 투자금 500만원) → 365일"""
        from app.services.license_service import PLAN_DAYS
        assert PLAN_DAYS["gold"] == 365

    def test_platinum_plan_365_days(self):
        """플래티넘 등급 (총 투자금 800만원) → 365일"""
        from app.services.license_service import PLAN_DAYS
        assert PLAN_DAYS["platinum"] == 365

    def test_diamond_plan_365_days(self):
        """다이아 등급 (총 투자금 1100만원) → 365일"""
        from app.services.license_service import PLAN_DAYS
        assert PLAN_DAYS["diamond"] == 365

    def test_all_tier_keys_present(self):
        """전체 등급 키 확인 (trial/starter/pro/vip/gold/platinum/diamond)"""
        from app.services.license_service import PLAN_DAYS
        required_tiers = {"trial", "starter", "pro", "vip", "gold", "platinum", "diamond"}
        assert required_tiers.issubset(set(PLAN_DAYS.keys()))

    def test_upgrade_to_gold_creates_license(self):
        """골드 등급으로 업그레이드 시 365일 라이센스 생성"""
        from app.services.license_service import upgrade_subscription, PLAN_DAYS
        from unittest.mock import MagicMock, patch
        db = MagicMock()
        # get_active_license → None (기존 라이센스 없음)
        db.query.return_value.filter.return_value.order_by.return_value.first.return_value = None
        # user 조회
        mock_user = MagicMock()
        mock_user.is_active = False
        db.query.return_value.filter.return_value.first.return_value = mock_user

        with patch("app.services.license_service.create_license") as mock_create:
            mock_create.return_value = MagicMock()
            upgrade_subscription(db, user_id=1, new_type="gold")
            mock_create.assert_called_once_with(db, 1, license_type="gold", days=365)

    def test_upgrade_to_diamond_creates_license(self):
        """다이아 등급으로 업그레이드 시 365일 라이센스 생성"""
        from app.services.license_service import upgrade_subscription
        from unittest.mock import MagicMock, patch
        db = MagicMock()
        db.query.return_value.filter.return_value.order_by.return_value.first.return_value = None
        mock_user = MagicMock()
        mock_user.is_active = False
        db.query.return_value.filter.return_value.first.return_value = mock_user

        with patch("app.services.license_service.create_license") as mock_create:
            mock_create.return_value = MagicMock()
            upgrade_subscription(db, user_id=2, new_type="diamond")
            mock_create.assert_called_once_with(db, 2, license_type="diamond", days=365)
