"""
5단계 주문 검증 테스트

Step1: 라이센스 유효성 (만료/활성/잠금)
Step2: 증권사 연결 상태
Step3: 금액 한도
Step4: 리스크 체크
Step5: 중복 주문 방지
"""
import time
import pytest
from datetime import datetime, timezone, timedelta
from unittest.mock import MagicMock, patch, PropertyMock

from fastapi import HTTPException


# ── 공통 헬퍼 ──────────────────────────────────────────────────────────────

def make_validator():
    from app.middleware.order_validator import OrderValidator
    return OrderValidator()


# ═══════════════════════════════════════════════════════════════════════════
# Step 1: 라이센스 유효성
# ═══════════════════════════════════════════════════════════════════════════

class TestStep1License:
    """Step1: 라이센스 유효성"""

    def test_active_license_passes(self, mock_db, mock_user, active_license):
        """유효한 라이센스 → 통과"""
        validator = make_validator()
        mock_db.query.return_value.filter.return_value.order_by.return_value.first.return_value = active_license
        ok, msg = validator._step1_license(mock_db, mock_user)
        assert ok is True

    def test_no_license_fails(self, mock_db, mock_user):
        """라이센스 없음 → 실패"""
        validator = make_validator()
        mock_db.query.return_value.filter.return_value.order_by.return_value.first.return_value = None
        ok, msg = validator._step1_license(mock_db, mock_user)
        assert ok is False
        assert "라이센스" in msg

    def test_locked_license_fails(self, mock_db, mock_user, locked_license):
        """잠금 상태 → 실패"""
        validator = make_validator()
        mock_db.query.return_value.filter.return_value.order_by.return_value.first.return_value = locked_license
        ok, msg = validator._step1_license(mock_db, mock_user)
        assert ok is False
        assert "잠금" in msg

    def test_expired_status_fails(self, mock_db, mock_user):
        """status='expired' → 실패"""
        validator = make_validator()
        lic = MagicMock()
        lic.status = "expired"
        lic.end_date = datetime.now(timezone.utc) + timedelta(days=1)
        mock_db.query.return_value.filter.return_value.order_by.return_value.first.return_value = lic
        ok, msg = validator._step1_license(mock_db, mock_user)
        assert ok is False

    def test_cancelled_status_fails(self, mock_db, mock_user):
        """status='cancelled' → 실패"""
        validator = make_validator()
        lic = MagicMock()
        lic.status = "cancelled"
        lic.end_date = datetime.now(timezone.utc) + timedelta(days=1)
        mock_db.query.return_value.filter.return_value.order_by.return_value.first.return_value = lic
        ok, msg = validator._step1_license(mock_db, mock_user)
        assert ok is False

    def test_date_expired_fails(self, mock_db, mock_user, expired_license):
        """end_date 과거 → 실패"""
        validator = make_validator()
        # status는 active지만 날짜 초과
        expired_license.status = "active"
        mock_db.query.return_value.filter.return_value.order_by.return_value.first.return_value = expired_license
        ok, msg = validator._step1_license(mock_db, mock_user)
        assert ok is False
        assert "만료" in msg


# ═══════════════════════════════════════════════════════════════════════════
# Step 2: 증권사 연결 상태
# ═══════════════════════════════════════════════════════════════════════════

class TestStep2Broker:
    """Step2: 증권사 연결 상태"""

    def test_account_connected_passes(self, mock_db, mock_user, mock_account):
        """계좌 정보 존재 + 계좌번호 있음 → 통과"""
        validator = make_validator()
        mock_db.query.return_value.filter.return_value.first.return_value = mock_account
        ok, msg = validator._step2_broker(mock_db, mock_user)
        assert ok is True

    def test_no_account_fails(self, mock_db, mock_user):
        """계좌 정보 없음 → 실패"""
        validator = make_validator()
        mock_db.query.return_value.filter.return_value.first.return_value = None
        ok, msg = validator._step2_broker(mock_db, mock_user)
        assert ok is False
        assert "계좌" in msg

    def test_empty_account_number_fails(self, mock_db, mock_user, mock_account):
        """계좌번호 빈 문자열 → 실패"""
        validator = make_validator()
        mock_account.account_number = ""
        mock_db.query.return_value.filter.return_value.first.return_value = mock_account
        ok, msg = validator._step2_broker(mock_db, mock_user)
        assert ok is False

    def test_none_account_number_fails(self, mock_db, mock_user, mock_account):
        """계좌번호 None → 실패"""
        validator = make_validator()
        mock_account.account_number = None
        mock_db.query.return_value.filter.return_value.first.return_value = mock_account
        ok, msg = validator._step2_broker(mock_db, mock_user)
        assert ok is False


# ═══════════════════════════════════════════════════════════════════════════
# Step 3: 금액 한도
# ═══════════════════════════════════════════════════════════════════════════

class TestStep3AmountLimit:
    """Step3: 금액 한도 검증"""

    def _make_db_with_license(self, mock_db, license_type="trial"):
        """라이센스 타입별 mock DB 설정"""
        lic = MagicMock()
        lic.type = license_type
        # query(License).filter().order_by().first() → lic
        mock_db.query.return_value.filter.return_value.order_by.return_value.first.return_value = lic
        # query(Order).filter().filter()...all() → []
        mock_db.query.return_value.filter.return_value.filter.return_value.filter.return_value.filter.return_value.all.return_value = []
        return mock_db

    def test_within_limit_passes(self, mock_db, mock_user):
        """한도 내 주문 → 통과"""
        validator = make_validator()
        db = self._make_db_with_license(mock_db, "trial")
        ok, msg = validator._step3_amount_limit(db, mock_user, "005930", 300_000, "BUY")
        assert ok is True

    def test_exceeds_per_stock_limit_fails(self, mock_db, mock_user):
        """종목당 한도(trial=500,000) 초과 → 실패"""
        validator = make_validator()
        db = self._make_db_with_license(mock_db, "trial")
        ok, msg = validator._step3_amount_limit(db, mock_user, "005930", 600_000, "BUY")
        assert ok is False
        assert "한도 초과" in msg

    def test_sell_no_daily_limit_check(self, mock_db, mock_user):
        """SELL 주문은 일일 한도 체크 없음"""
        validator = make_validator()
        db = self._make_db_with_license(mock_db, "trial")
        # 499,000원 SELL
        ok, msg = validator._step3_amount_limit(db, mock_user, "005930", 499_000, "SELL")
        assert ok is True

    def _run_daily(self, mock_user, today_orders, amount):
        """오늘 매수 누적(각 주문은 종목당 한도 50만원 미만) + 새 주문 1건."""
        from app.models.models import License, Order
        validator = make_validator()

        lic = MagicMock()
        lic.type = "trial"

        orders = []
        for _ in range(today_orders):
            o = MagicMock()
            o.order_price = 450_000
            o.order_quantity = 1
            orders.append(o)

        class ChainQ:
            def __init__(self, model):
                self._model = model
            def filter(self, *a): return self
            def order_by(self, *a): return self
            def first(self):
                return lic if self._model == License else None
            def all(self):
                return orders if self._model == Order else []

        db = MagicMock()
        db.query.side_effect = lambda m: ChainQ(m)
        return validator._step3_amount_limit(db, mock_user, "000660", amount, "BUY")

    def test_daily_limit_exceeded_fails(self, mock_user):
        """일일 누적 매수 한도(trial=10,000,000) 초과 → 실패"""
        # 오늘 23건 × 45만 = 10,350,000 + 40만 > 10,000,000
        ok, msg = self._run_daily(mock_user, 23, 400_000)
        assert ok is False
        assert "일일 매수 한도" in msg

    def test_daily_limit_is_ten_million(self, mock_user):
        """일일 누적 9,000,000 + 400,000 = 9,400,000 → 통과 (종전 100만원이면 막혔다)"""
        ok, msg = self._run_daily(mock_user, 20, 400_000)
        assert ok is True


# ═══════════════════════════════════════════════════════════════════════════
# Step 4: 리스크 체크
# ═══════════════════════════════════════════════════════════════════════════

class TestStep4Risk:
    """Step4: 리스크 체크"""

    def _setup_db(self, mock_db, license_type="trial", holdings=None, sells=None):
        lic = MagicMock()
        lic.type = license_type

        account = MagicMock()
        account.id = 1

        # holdings mock
        holdings_data = holdings or []
        sells_data = sells or []

        def query_side(model):
            from app.models.models import License, Account, Holding, Order
            q = MagicMock()
            if model == License:
                q.filter.return_value.order_by.return_value.first.return_value = lic
            elif model == Account:
                q.filter.return_value.first.return_value = account
            elif model == Holding:
                q.filter.return_value.filter.return_value.all.return_value = holdings_data
            elif model == Order:
                q.filter.return_value.filter.return_value.filter.return_value.filter.return_value.all.return_value = sells_data
            return q

        mock_db.query.side_effect = query_side
        return mock_db

    def test_no_holdings_passes(self, mock_user):
        """보유 종목 없음 → 통과"""
        validator = make_validator()
        db = self._make_step4_db(holdings=[])
        ok, msg = validator._step4_risk(db, mock_user, "005930", 100_000)
        assert ok is True

    def _make_holdings(self, codes):
        holdings = []
        for code in codes:
            h = MagicMock()
            h.stock_code = code
            h.quantity = 10
            holdings.append(h)
        return holdings

    def _make_step4_db(self, license_type="trial", holdings=None, sells=None):
        from app.models.models import License, Account, Holding, Order
        lic = MagicMock()
        lic.type = license_type
        account = MagicMock()
        account.id = 1
        holdings_data = holdings or []
        sells_data = sells or []

        class ChainQ:
            def __init__(self, model):
                self._model = model
            def filter(self, *a): return self
            def order_by(self, *a): return self
            def first(self):
                if self._model == License: return lic
                if self._model == Account: return account
                return None
            def all(self):
                if self._model == Holding: return holdings_data
                if self._model == Order: return sells_data
                return []

        db = MagicMock()
        db.query.side_effect = lambda m: ChainQ(m)
        return db

    def test_max_stocks_exceeded_fails(self, mock_user):
        """동시 보유(trial=3종목) 초과 → 신규 종목 거부"""
        validator = make_validator()
        holdings = self._make_holdings(["A001", "A002", "A003"])
        db = self._make_step4_db(holdings=holdings)
        ok, msg = validator._step4_risk(db, mock_user, "A004", 100_000)
        assert ok is False
        assert "동시 보유" in msg

    def test_existing_stock_not_blocked(self, mock_user):
        """이미 보유한 종목 추가 매수 → 통과"""
        validator = make_validator()
        holdings = self._make_holdings(["A001", "A002", "A003"])
        db = self._make_step4_db(holdings=holdings)
        ok, msg = validator._step4_risk(db, mock_user, "A001", 100_000)
        assert ok is True


# ═══════════════════════════════════════════════════════════════════════════
# Step 5: 중복 주문 방지
# ═══════════════════════════════════════════════════════════════════════════

class TestStep5Duplicate:
    """Step5: 중복 주문 방지 (5초 이내)"""

    def setup_method(self):
        """각 테스트 전 중복 캐시 초기화"""
        from app.middleware.order_validator import _recent_orders
        _recent_orders.clear()

    def test_first_order_passes(self):
        """첫 주문 → 통과"""
        validator = make_validator()
        ok, msg = validator._step5_duplicate(user_id=1, stock_code="005930")
        assert ok is True

    def test_duplicate_within_window_fails(self):
        """5초 이내 동일 종목 재주문 → 차단"""
        from app.middleware.order_validator import _record_order_time
        _record_order_time(1, "005930")

        validator = make_validator()
        ok, msg = validator._step5_duplicate(user_id=1, stock_code="005930")
        assert ok is False
        assert "중복" in msg

    def test_different_stock_not_blocked(self):
        """다른 종목은 차단 안 함"""
        from app.middleware.order_validator import _record_order_time
        _record_order_time(1, "005930")

        validator = make_validator()
        ok, msg = validator._step5_duplicate(user_id=1, stock_code="000660")
        assert ok is True

    def test_different_user_not_blocked(self):
        """다른 유저는 차단 안 함"""
        from app.middleware.order_validator import _record_order_time
        _record_order_time(1, "005930")

        validator = make_validator()
        ok, msg = validator._step5_duplicate(user_id=2, stock_code="005930")
        assert ok is True

    def test_after_window_passes(self):
        """5초 초과 후 → 통과"""
        from app.middleware.order_validator import _recent_orders
        import time
        _recent_orders[1] = {"005930": time.monotonic() - 6.0}  # 6초 전

        validator = make_validator()
        ok, msg = validator._step5_duplicate(user_id=1, stock_code="005930")
        assert ok is True
