"""
test_settlebank_db.py — apply_settlebank_payment_to_db 단위 테스트

세틀뱅크 웹훅 수신 후 DB 트랜잭션 처리 전체 경로 커버:
1. 중복 처리 방지 (duplicate)
2. user_not_found
3. 기존 활성 라이센스 연장
4. 만료 라이센스 → 오늘 기준 신규 연장
5. 라이센스 없음 → 신규 발급
6. grade → license_type 매핑 (gold/platinum/diamond)
"""
import pytest
from unittest.mock import MagicMock, patch, call
from datetime import datetime, timedelta, timezone


# ═══════════════════════════════════════════════════════════════════════════
# 공통 픽스처
# ═══════════════════════════════════════════════════════════════════════════

def _make_user(user_id=1, username="testuser", email="test@test.com", is_active=True):
    u = MagicMock()
    u.id = user_id
    u.username = username
    u.email = email
    u.is_active = is_active
    return u


def _make_license(user_id=1, lic_type="starter", status="active", end_days=10):
    lic = MagicMock()
    lic.user_id = user_id
    lic.type = lic_type
    lic.status = status
    lic.end_date = datetime.now(timezone.utc) + timedelta(days=end_days)
    return lic


def _make_payment_record(order_no="ORDER1", status="pending"):
    rec = MagicMock()
    rec.order_no = order_no
    rec.status = status
    return rec


class _QueryChain:
    """db.query().filter().first() / .order_by().first() 체인 Mock 헬퍼"""

    def __init__(self, return_values: dict):
        """
        return_values: {
            'SettlebankPayment': <existing_record or None>,
            'User_username': <user or None>,
            'User_email': <user or None>,
            'License': <license or None>,
        }
        """
        self._rv = return_values
        self._model = None
        self._filter_calls = 0

    def __call__(self, model):
        self._model = model.__name__ if hasattr(model, "__name__") else str(model)
        self._filter_calls = 0
        return self

    def filter(self, *args, **kwargs):
        self._filter_calls += 1
        return self

    def order_by(self, *args):
        return self

    def first(self):
        m = self._model
        if m == "SettlebankPayment":
            return self._rv.get("SettlebankPayment")
        if m == "User" and self._filter_calls == 1:
            return self._rv.get("User_username")
        if m == "User" and self._filter_calls == 2:
            return self._rv.get("User_email")
        if m == "License":
            return self._rv.get("License")
        return None


# ═══════════════════════════════════════════════════════════════════════════
# GRADE_TO_LICENSE_TYPE 상수 검증
# ═══════════════════════════════════════════════════════════════════════════

class TestGradeToLicenseTypeMapping:

    def test_gold_maps_to_starter(self):
        from app.services.virtual_account import GRADE_TO_LICENSE_TYPE
        assert GRADE_TO_LICENSE_TYPE["gold"] == "starter"

    def test_platinum_maps_to_pro(self):
        from app.services.virtual_account import GRADE_TO_LICENSE_TYPE
        assert GRADE_TO_LICENSE_TYPE["platinum"] == "pro"

    def test_diamond_maps_to_vip(self):
        from app.services.virtual_account import GRADE_TO_LICENSE_TYPE
        assert GRADE_TO_LICENSE_TYPE["diamond"] == "vip"

    def test_all_grades_covered(self):
        from app.services.virtual_account import GRADE_TO_LICENSE_TYPE
        assert set(GRADE_TO_LICENSE_TYPE.keys()) == {"gold", "platinum", "diamond"}


# ═══════════════════════════════════════════════════════════════════════════
# 중복 처리 방지 (idempotency)
# ═══════════════════════════════════════════════════════════════════════════

class TestDuplicateOrderPrevention:

    def _make_db(self, existing_payment):
        db = MagicMock()
        existing = existing_payment

        def query_side(model):
            qm = MagicMock()
            qm.filter = MagicMock(return_value=qm)
            qm.order_by = MagicMock(return_value=qm)
            qm.first = MagicMock(return_value=existing)
            return qm

        db.query = query_side
        return db

    def test_duplicate_returns_ok_false(self):
        from app.services.virtual_account import apply_settlebank_payment_to_db
        existing = _make_payment_record("ORDER_DUP", "license_extended")
        db = self._make_db(existing)
        result = apply_settlebank_payment_to_db(
            db, "ORDER_DUP", "user1", "gold", 5_000_000, 30
        )
        assert result["ok"] is False

    def test_duplicate_status_is_duplicate(self):
        from app.services.virtual_account import apply_settlebank_payment_to_db
        existing = _make_payment_record("ORDER_DUP", "license_extended")
        db = self._make_db(existing)
        result = apply_settlebank_payment_to_db(
            db, "ORDER_DUP", "user1", "gold", 5_000_000, 30
        )
        assert result["status"] == "duplicate"

    def test_duplicate_preserves_order_no(self):
        from app.services.virtual_account import apply_settlebank_payment_to_db
        existing = _make_payment_record("MY_ORDER", "license_extended")
        db = self._make_db(existing)
        result = apply_settlebank_payment_to_db(
            db, "MY_ORDER", "user1", "gold", 5_000_000, 30
        )
        assert result["order_no"] == "MY_ORDER"

    def test_no_commit_on_duplicate(self):
        from app.services.virtual_account import apply_settlebank_payment_to_db
        existing = _make_payment_record("ORDER_DUP", "license_extended")
        db = self._make_db(existing)
        apply_settlebank_payment_to_db(
            db, "ORDER_DUP", "user1", "gold", 5_000_000, 30
        )
        db.commit.assert_not_called()


# ═══════════════════════════════════════════════════════════════════════════
# user_not_found 경로
# ═══════════════════════════════════════════════════════════════════════════

class TestUserNotFound:

    def _make_db(self):
        """결제 이력 없음, 사용자 없음"""
        db = MagicMock()
        call_count = {"n": 0}

        def query_side(model):
            qm = MagicMock()
            name = model.__name__ if hasattr(model, "__name__") else str(model)

            def first_side():
                # SettlebankPayment → None (첫 번째 쿼리)
                if name == "SettlebankPayment":
                    return None
                # User → None (두 번 모두)
                return None

            qm.filter = MagicMock(return_value=qm)
            qm.order_by = MagicMock(return_value=qm)
            qm.first = MagicMock(side_effect=first_side)
            return qm

        db.query = query_side
        return db

    def test_user_not_found_returns_false(self):
        from app.services.virtual_account import apply_settlebank_payment_to_db
        db = self._make_db()
        result = apply_settlebank_payment_to_db(
            db, "ORDER_NEW", "ghost_user", "gold", 5_000_000, 30
        )
        assert result["ok"] is False

    def test_user_not_found_status(self):
        from app.services.virtual_account import apply_settlebank_payment_to_db
        db = self._make_db()
        result = apply_settlebank_payment_to_db(
            db, "ORDER_NEW", "ghost_user", "gold", 5_000_000, 30
        )
        assert result["status"] == "user_not_found"

    def test_user_not_found_commits_status_record(self):
        from app.services.virtual_account import apply_settlebank_payment_to_db
        db = self._make_db()
        apply_settlebank_payment_to_db(
            db, "ORDER_NEW", "ghost_user", "gold", 5_000_000, 30
        )
        db.commit.assert_called_once()


# ═══════════════════════════════════════════════════════════════════════════
# 기존 활성 라이센스 연장
# ═══════════════════════════════════════════════════════════════════════════

class TestExistingLicenseExtension:
    """활성 라이센스가 있을 때 end_date 연장"""

    def _make_db(self, user, license_obj):
        db = MagicMock()
        query_state = {"step": 0}

        def query_side(model):
            qm = MagicMock()
            name = model.__name__ if hasattr(model, "__name__") else str(model)
            step = query_state["step"]
            query_state["step"] += 1

            def first_side():
                if name == "SettlebankPayment":
                    return None
                if name == "User":
                    return user
                if name == "License":
                    return license_obj
                return None

            qm.filter = MagicMock(return_value=qm)
            qm.order_by = MagicMock(return_value=qm)
            qm.first = MagicMock(side_effect=first_side)
            return qm

        db.query = query_side
        return db

    def test_extension_returns_ok_true(self):
        from app.services.virtual_account import apply_settlebank_payment_to_db
        user = _make_user()
        lic = _make_license(end_days=10)
        db = self._make_db(user, lic)
        result = apply_settlebank_payment_to_db(
            db, "ORDER_EXT", "testuser", "gold", 5_000_000, 30
        )
        assert result["ok"] is True

    def test_extension_status(self):
        from app.services.virtual_account import apply_settlebank_payment_to_db
        user = _make_user()
        lic = _make_license(end_days=10)
        db = self._make_db(user, lic)
        result = apply_settlebank_payment_to_db(
            db, "ORDER_EXT2", "testuser", "gold", 5_000_000, 30
        )
        assert result["status"] == "license_extended"

    def test_extension_end_date_extended(self):
        """end_date가 기존 end_date + 30일로 설정"""
        from app.services.virtual_account import apply_settlebank_payment_to_db
        user = _make_user()
        original_end = datetime.now(timezone.utc) + timedelta(days=10)
        lic = _make_license(end_days=10)
        lic.end_date = original_end
        db = self._make_db(user, lic)
        apply_settlebank_payment_to_db(
            db, "ORDER_EXT3", "testuser", "gold", 5_000_000, 30
        )
        # end_date는 original_end + 30일이어야 함
        expected = original_end + timedelta(days=30)
        # MagicMock setter 호출 확인 (실제 값 비교)
        assert lic.end_date == expected

    def test_extension_license_type_updated(self):
        """grade=platinum → license_type=pro 로 업데이트"""
        from app.services.virtual_account import apply_settlebank_payment_to_db
        user = _make_user()
        lic = _make_license(lic_type="starter", end_days=5)
        db = self._make_db(user, lic)
        apply_settlebank_payment_to_db(
            db, "ORDER_EXT4", "testuser", "platinum", 8_000_000, 30
        )
        assert lic.type == "pro"

    def test_user_activated_on_extension(self):
        """is_active 가 보장됨"""
        from app.services.virtual_account import apply_settlebank_payment_to_db
        user = _make_user(is_active=False)
        lic = _make_license(end_days=5)
        db = self._make_db(user, lic)
        apply_settlebank_payment_to_db(
            db, "ORDER_EXT5", "testuser", "gold", 5_000_000, 30
        )
        assert user.is_active is True

    def test_commit_called_on_success(self):
        from app.services.virtual_account import apply_settlebank_payment_to_db
        user = _make_user()
        lic = _make_license(end_days=5)
        db = self._make_db(user, lic)
        apply_settlebank_payment_to_db(
            db, "ORDER_EXT6", "testuser", "gold", 5_000_000, 30
        )
        db.commit.assert_called()


# ═══════════════════════════════════════════════════════════════════════════
# 만료 라이센스 → 오늘 기준 연장
# ═══════════════════════════════════════════════════════════════════════════

class TestExpiredLicenseExtension:
    """이미 만료된 라이센스는 오늘 기준으로 연장"""

    def _make_db(self, user, license_obj):
        db = MagicMock()

        def query_side(model):
            qm = MagicMock()
            name = model.__name__ if hasattr(model, "__name__") else str(model)

            def first_side():
                if name == "SettlebankPayment":
                    return None
                if name == "User":
                    return user
                if name == "License":
                    return license_obj
                return None

            qm.filter = MagicMock(return_value=qm)
            qm.order_by = MagicMock(return_value=qm)
            qm.first = MagicMock(side_effect=first_side)
            return qm

        db.query = query_side
        return db

    def test_expired_license_extended_from_today(self):
        """만료일이 과거이면 today + extend_days로 연장"""
        from app.services.virtual_account import apply_settlebank_payment_to_db
        user = _make_user()
        lic = _make_license(end_days=-5)  # 5일 전 만료
        db = self._make_db(user, lic)
        apply_settlebank_payment_to_db(
            db, "ORDER_EXPIRED", "testuser", "gold", 5_000_000, 30
        )
        now = datetime.now(timezone.utc)
        expected_min = now + timedelta(days=29)
        expected_max = now + timedelta(days=31)
        assert expected_min <= lic.end_date <= expected_max

    def test_naive_datetime_handled(self):
        """timezone-naive end_date도 오류 없이 처리"""
        from app.services.virtual_account import apply_settlebank_payment_to_db
        user = _make_user()
        lic = _make_license()
        lic.end_date = datetime.now() - timedelta(days=3)  # naive, past
        db = self._make_db(user, lic)
        result = apply_settlebank_payment_to_db(
            db, "ORDER_NAIVE", "testuser", "gold", 5_000_000, 30
        )
        assert result["ok"] is True


# ═══════════════════════════════════════════════════════════════════════════
# 라이센스 없음 → create_license 호출
# ═══════════════════════════════════════════════════════════════════════════

class TestNewLicenseCreation:
    """활성 라이센스가 없을 때 create_license 호출"""

    def _make_db(self, user):
        db = MagicMock()

        def query_side(model):
            qm = MagicMock()
            name = model.__name__ if hasattr(model, "__name__") else str(model)

            def first_side():
                if name == "SettlebankPayment":
                    return None
                if name == "User":
                    return user
                if name == "License":
                    return None  # 활성 라이센스 없음
                return None

            qm.filter = MagicMock(return_value=qm)
            qm.order_by = MagicMock(return_value=qm)
            qm.first = MagicMock(side_effect=first_side)
            return qm

        db.query = query_side
        return db

    @staticmethod
    def _added_license(db):
        """db.add() 로 넘어간 License 인스턴스를 찾아 반환."""
        from app.models.models import License

        for c in db.add.call_args_list:
            obj = c.args[0] if c.args else None
            if isinstance(obj, License):
                return obj
        return None

    def test_new_license_is_added_for_user_without_one(self):
        """라이센스 없음 → 신규 License 를 세션에 추가"""
        from app.services.virtual_account import apply_settlebank_payment_to_db
        user = _make_user()
        db = self._make_db(user)

        result = apply_settlebank_payment_to_db(
            db, "ORDER_NEW_LIC", "testuser", "diamond", 11_000_000, 30
        )
        lic = self._added_license(db)
        assert lic is not None, "신규 License 가 세션에 추가되지 않았다"
        assert lic.user_id == user.id
        assert lic.status == "active"
        assert lic.license_key.startswith("ALPHA-")
        assert result["ok"] is True

    def test_new_license_receives_correct_type(self):
        """diamond → vip 타입으로 발급"""
        from app.services.virtual_account import apply_settlebank_payment_to_db
        user = _make_user()
        db = self._make_db(user)

        apply_settlebank_payment_to_db(
            db, "ORDER_VIP", "testuser", "diamond", 11_000_000, 30
        )
        assert self._added_license(db).type == "vip"

    def test_license_and_payment_commit_together(self):
        """★정합성★ 라이센스 발급과 결제 이력은 **한 트랜잭션**이어야 한다.

        기존 코드는 `create_license()`(내부 commit)를 불러 2단 커밋이었다.
        두 커밋 사이에 죽으면 라이센스는 살아있는데 결제 이력은 pending 이고,
        재전송은 unique(order_no) 에 막혀 duplicate 로 무시돼 불일치가 영구화된다.
        """
        from app.services.virtual_account import apply_settlebank_payment_to_db
        user = _make_user()
        db = self._make_db(user)

        apply_settlebank_payment_to_db(
            db, "ORDER_ONE_TX", "testuser", "gold", 5_000_000, 30
        )
        assert db.commit.call_count == 1, (
            f"commit 이 {db.commit.call_count}회 — 라이센스와 결제 이력이 갈라진다"
        )

    def test_result_contains_username(self):
        from app.services.virtual_account import apply_settlebank_payment_to_db
        user = _make_user(username="alphaking")
        db = self._make_db(user)

        mock_lic = _make_license(end_days=30)
        with patch("app.services.license_service.create_license", return_value=mock_lic):
            result = apply_settlebank_payment_to_db(
                db, "ORDER_USER", "alphaking", "gold", 5_000_000, 30
            )
        assert result["username"] == "alphaking"

    def test_result_contains_grade(self):
        from app.services.virtual_account import apply_settlebank_payment_to_db
        user = _make_user()
        db = self._make_db(user)

        mock_lic = _make_license(end_days=30)
        with patch("app.services.license_service.create_license", return_value=mock_lic):
            result = apply_settlebank_payment_to_db(
                db, "ORDER_GRADE", "testuser", "platinum", 8_000_000, 30
            )
        assert result["grade"] == "platinum"
        assert result["license_type"] == "pro"


# ═══════════════════════════════════════════════════════════════════════════
# 반환값 구조 검증
# ═══════════════════════════════════════════════════════════════════════════

class TestReturnValueStructure:
    """성공 응답 필드 검증"""

    def _make_db(self, user, lic):
        db = MagicMock()

        def query_side(model):
            qm = MagicMock()
            name = model.__name__ if hasattr(model, "__name__") else str(model)

            def first_side():
                if name == "SettlebankPayment":
                    return None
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

    def test_all_required_fields_present(self):
        from app.services.virtual_account import apply_settlebank_payment_to_db
        user = _make_user()
        lic = _make_license()
        db = self._make_db(user, lic)
        result = apply_settlebank_payment_to_db(
            db, "ORDER_FIELDS", "testuser", "gold", 5_000_000, 30
        )
        required = {"ok", "status", "user_id", "username", "grade",
                    "license_type", "extend_days", "license_end_date", "order_no"}
        assert required.issubset(set(result.keys()))

    def test_license_end_date_format(self):
        """license_end_date가 YYYY-MM-DD 형식"""
        import re
        from app.services.virtual_account import apply_settlebank_payment_to_db
        user = _make_user()
        lic = _make_license()
        db = self._make_db(user, lic)
        result = apply_settlebank_payment_to_db(
            db, "ORDER_DATE", "testuser", "gold", 5_000_000, 30
        )
        assert re.match(r"\d{4}-\d{2}-\d{2}", result["license_end_date"])

    def test_extend_days_in_result(self):
        from app.services.virtual_account import apply_settlebank_payment_to_db
        user = _make_user()
        lic = _make_license()
        db = self._make_db(user, lic)
        result = apply_settlebank_payment_to_db(
            db, "ORDER_DAYS", "testuser", "gold", 5_000_000, 30
        )
        assert result["extend_days"] == 30

    def test_order_no_in_result(self):
        from app.services.virtual_account import apply_settlebank_payment_to_db
        user = _make_user()
        lic = _make_license()
        db = self._make_db(user, lic)
        result = apply_settlebank_payment_to_db(
            db, "MY_SPECIAL_ORDER", "testuser", "gold", 5_000_000, 30
        )
        assert result["order_no"] == "MY_SPECIAL_ORDER"
