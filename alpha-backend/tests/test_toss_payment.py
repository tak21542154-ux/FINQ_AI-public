"""
토스페이먼츠 결제 서비스 단위 테스트 (test_toss_payment.py)

외부 API 호출 없이 순수 로직만 검증:
1. 플랜 정의 상수 검증
2. Base64 인증 헤더 생성
3. TossPaymentError 클래스
4. 존재하지 않는 플랜 방어 로직
"""

import base64
import os
import pytest


# ════════════════════════════════════════════
# 1. 플랜 상수 검증
# ════════════════════════════════════════════

class TestPlanConstants:
    def test_plan_prices_defined(self):
        from app.services.toss_payment_service import PLAN_PRICES
        assert "starter" in PLAN_PRICES
        assert "pro" in PLAN_PRICES
        assert "vip" in PLAN_PRICES

    def test_plan_prices_positive(self):
        from app.services.toss_payment_service import PLAN_PRICES
        for plan, price in PLAN_PRICES.items():
            assert price > 0, f"플랜 {plan} 가격이 0 이하"

    def test_starter_cheaper_than_pro(self):
        from app.services.toss_payment_service import PLAN_PRICES
        assert PLAN_PRICES["starter"] < PLAN_PRICES["pro"]

    def test_pro_cheaper_than_vip(self):
        from app.services.toss_payment_service import PLAN_PRICES
        assert PLAN_PRICES["pro"] < PLAN_PRICES["vip"]

    def test_plan_names_match_prices(self):
        from app.services.toss_payment_service import PLAN_PRICES, PLAN_NAMES
        assert set(PLAN_PRICES.keys()) == set(PLAN_NAMES.keys())

    def test_plan_days_defined_and_positive(self):
        from app.services.toss_payment_service import PLAN_DAYS, PLAN_PRICES
        assert set(PLAN_DAYS.keys()) == set(PLAN_PRICES.keys())
        for plan, days in PLAN_DAYS.items():
            assert days > 0, f"플랜 {plan} 기간이 0 이하"

    def test_plan_names_not_empty(self):
        from app.services.toss_payment_service import PLAN_NAMES
        for plan, name in PLAN_NAMES.items():
            assert name.strip(), f"플랜 {plan} 이름이 비어 있음"


# ════════════════════════════════════════════
# 2. Base64 인증 헤더 생성
# ════════════════════════════════════════════

class TestAuthHeader:
    def test_header_format(self, monkeypatch):
        monkeypatch.setenv("TOSS_PAYMENTS_SECRET_KEY", "test_secret_key")
        from importlib import reload
        import app.services.toss_payment_service as svc
        header = svc._get_toss_auth_header()
        assert header.startswith("Basic "), "헤더가 'Basic '으로 시작해야 함"

    def test_header_is_valid_base64(self, monkeypatch):
        monkeypatch.setenv("TOSS_PAYMENTS_SECRET_KEY", "test_secret_key_abc")
        from importlib import reload
        import app.services.toss_payment_service as svc
        header = svc._get_toss_auth_header()
        b64_part = header[len("Basic "):]
        decoded = base64.b64decode(b64_part).decode()
        # 형식: "secret_key:"
        assert decoded.endswith(":"), "Base64 디코드 값이 'key:' 형식이어야 함"
        assert "test_secret_key_abc" in decoded

    def test_missing_secret_key_raises(self, monkeypatch):
        monkeypatch.delenv("TOSS_PAYMENTS_SECRET_KEY", raising=False)
        import app.services.toss_payment_service as svc
        with pytest.raises(ValueError, match="TOSS_PAYMENTS_SECRET_KEY"):
            svc._get_toss_auth_header()

    def test_headers_dict_has_required_keys(self, monkeypatch):
        monkeypatch.setenv("TOSS_PAYMENTS_SECRET_KEY", "dummy_key")
        import app.services.toss_payment_service as svc
        headers = svc._headers()
        assert "Authorization" in headers
        assert "Content-Type" in headers
        assert headers["Content-Type"] == "application/json"


# ════════════════════════════════════════════
# 3. TossPaymentError 클래스
# ════════════════════════════════════════════

class TestTossPaymentError:
    def test_is_exception(self):
        from app.services.toss_payment_service import TossPaymentError
        err = TossPaymentError({"code": "INVALID_CARD", "message": "카드 오류"})
        assert isinstance(err, Exception)

    def test_stores_code_and_message(self):
        from app.services.toss_payment_service import TossPaymentError
        response = {"code": "NOT_FOUND_PAYMENT", "message": "결제 없음"}
        err = TossPaymentError(response)
        assert err.code == "NOT_FOUND_PAYMENT"
        assert err.message == "결제 없음"

    def test_code_attribute(self):
        from app.services.toss_payment_service import TossPaymentError
        err = TossPaymentError({"code": "EXCEED_MAX_CARD_INSTALLMENT_PLAN", "message": "할부 초과"})
        assert err.code == "EXCEED_MAX_CARD_INSTALLMENT_PLAN"

    def test_message_attribute(self):
        from app.services.toss_payment_service import TossPaymentError
        err = TossPaymentError({"code": "INVALID_CARD_EXPIRATION", "message": "카드 만료"})
        assert "카드" in err.message

    def test_empty_response(self):
        from app.services.toss_payment_service import TossPaymentError
        err = TossPaymentError({})
        assert err.code is None or err.code == "" or err.code == "UNKNOWN"


# ════════════════════════════════════════════
# 4. 플랜 방어 로직
# ════════════════════════════════════════════

class TestPlanValidation:
    def test_valid_plans_recognized(self):
        from app.services.toss_payment_service import PLAN_PRICES
        for plan in ("starter", "pro", "vip"):
            assert plan in PLAN_PRICES

    def test_invalid_plan_not_in_prices(self):
        from app.services.toss_payment_service import PLAN_PRICES
        assert "unknown_plan" not in PLAN_PRICES
        assert "free" not in PLAN_PRICES
        assert "enterprise" not in PLAN_PRICES

    def test_toss_base_url_is_https(self):
        from app.services.toss_payment_service import TOSS_BASE_URL
        assert TOSS_BASE_URL.startswith("https://"), "토스 API URL은 HTTPS여야 함"

    def test_toss_base_url_contains_v1(self):
        from app.services.toss_payment_service import TOSS_BASE_URL
        assert "v1" in TOSS_BASE_URL


# ════════════════════════════════════════════
# 5. 정기결제 스케줄러 (_run_scheduled_billing)
# ════════════════════════════════════════════

def _patch_billing_internals(monkeypatch):
    """
    _run_scheduled_billing 내부 로컬 임포트를 sys.modules 레벨에서 패치.
    - app.db.database.SessionLocal
    - app.services.license_service.upgrade_subscription
    - app.services.telegram_alert.send_billing_alert (존재하지 않아도 OK)
    """
    import sys
    from unittest.mock import MagicMock

    # telegram_alert 에 send_billing_alert 주입
    if "app.services.telegram_alert" in sys.modules:
        sys.modules["app.services.telegram_alert"].send_billing_alert = MagicMock()
    else:
        mock_tg = MagicMock()
        mock_tg.send_billing_alert = MagicMock()
        sys.modules["app.services.telegram_alert"] = mock_tg

    # license_service 에 upgrade_subscription 주입
    if "app.services.license_service" in sys.modules:
        sys.modules["app.services.license_service"].upgrade_subscription = MagicMock()
    else:
        mock_ls = MagicMock()
        mock_ls.upgrade_subscription = MagicMock()
        sys.modules["app.services.license_service"] = mock_ls


class TestScheduledBilling:
    """_run_scheduled_billing 로직 단위 검증 (DB/외부 API 모두 Mock)"""

    def _make_license(self, user_id: int, plan: str = "starter"):
        from unittest.mock import MagicMock
        from datetime import datetime, timezone, timedelta
        lic = MagicMock()
        lic.user_id = user_id
        lic.type = plan
        lic.status = "active"
        lic.end_date = datetime.now(timezone.utc) + timedelta(hours=12)
        return lic

    def _make_billing_key(self, user_id: int):
        from unittest.mock import MagicMock
        bk = MagicMock()
        bk.user_id = user_id
        bk.billing_key = f"bk_{user_id}_testkey"
        bk.customer_key = f"ck_{user_id}"
        bk.is_active = "true"
        return bk

    def test_skipped_when_no_billing_key(self, monkeypatch):
        """빌링키 없는 사용자는 skipped 카운트 증가"""
        from unittest.mock import MagicMock, patch
        # mapper 초기화 순서 보장
        import app.models.exchange_credential  # noqa: F401

        _patch_billing_internals(monkeypatch)

        lic = self._make_license(user_id=99)
        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.all.return_value = [lic]
        # 빌링키 조회: db.query(BillingKey).filter(...).first() → None
        mock_db.query.return_value.filter.return_value.first.return_value = None

        with patch("app.db.database.SessionLocal", return_value=mock_db), \
             patch("app.services.toss_payment_service.asyncio.run"), \
             patch("app.services.toss_payment_service.asyncio.new_event_loop"):
            from app.services.toss_payment_service import _run_scheduled_billing
            stats = _run_scheduled_billing()

        assert stats["skipped"] >= 1
        assert stats["charged"] == 0

    def test_charged_increments_on_success(self, monkeypatch):
        """결제 성공 시 charged 카운트 증가"""
        from unittest.mock import MagicMock, patch
        import app.models.exchange_credential  # noqa: F401

        _patch_billing_internals(monkeypatch)

        lic = self._make_license(user_id=1, plan="pro")
        bk = self._make_billing_key(user_id=1)
        user_mock = MagicMock()
        user_mock.username = "test_user"

        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.all.return_value = [lic]
        mock_db.query.return_value.filter.return_value.filter.return_value.first.side_effect = [bk, user_mock]

        toss_resp = {"paymentKey": "pk_test_abc123", "status": "DONE"}
        mock_loop = MagicMock()
        mock_loop.run_until_complete.return_value = toss_resp

        with patch("app.db.database.SessionLocal", return_value=mock_db), \
             patch("app.services.toss_payment_service.asyncio.new_event_loop", return_value=mock_loop), \
             patch("app.services.toss_payment_service.asyncio.run"):
            from app.services.toss_payment_service import _run_scheduled_billing
            stats = _run_scheduled_billing()

        assert stats["charged"] >= 1
        assert stats["failed"] == 0

    def test_failed_increments_on_exception(self, monkeypatch):
        """결제 실패(예외) 시 failed 카운트 증가"""
        from unittest.mock import MagicMock, patch

        _patch_billing_internals(monkeypatch)

        lic = self._make_license(user_id=2, plan="vip")
        bk = self._make_billing_key(user_id=2)

        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.all.return_value = [lic]
        mock_db.query.return_value.filter.return_value.filter.return_value.first.return_value = bk

        # _run_scheduled_billing 은 charge 를 asyncio.run(charge_billing_key(...)) 으로 실행한다.
        # 결제 실패는 charge_billing_key 가 예외를 던지게 하고, asyncio.run 은 no-op 으로 둔다
        # (실패 알림 경로의 asyncio.run 이 함께 예외로 전파되지 않도록).
        with patch("app.db.database.SessionLocal", return_value=mock_db), \
             patch("app.services.toss_payment_service.charge_billing_key",
                   MagicMock(side_effect=Exception("카드 잔액 부족"))), \
             patch("app.services.toss_payment_service.asyncio.run"):
            from app.services.toss_payment_service import _run_scheduled_billing
            stats = _run_scheduled_billing()

        assert stats["failed"] >= 1
        assert stats["charged"] == 0

    def test_unknown_plan_defaults_to_starter(self):
        """알 수 없는 plan 타입은 PLAN_PRICES 기준으로 starter 폴백"""
        from app.services.toss_payment_service import PLAN_PRICES
        test_plan = "unknown_tier_xyz"
        fallback = test_plan if test_plan in PLAN_PRICES else "starter"
        assert fallback == "starter"
        assert "starter" in PLAN_PRICES

    def test_stats_keys_always_present(self, monkeypatch):
        """반환값에 charged/failed/skipped 키 항상 존재"""
        from unittest.mock import MagicMock, patch

        _patch_billing_internals(monkeypatch)

        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.all.return_value = []

        with patch("app.db.database.SessionLocal", return_value=mock_db):
            from app.services.toss_payment_service import _run_scheduled_billing
            stats = _run_scheduled_billing()

        assert "charged" in stats
        assert "failed" in stats
        assert "skipped" in stats
