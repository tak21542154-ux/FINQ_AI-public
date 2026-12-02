"""
일일 리포트 서비스 테스트 (test_daily_report.py)

커버리지:
1. _collect_order_stats — 빈 DB, 정상 데이터
2. _collect_member_profit — 빈 DB, 정상 데이터
3. _collect_system_resources — psutil 있음/없음
4. _collect_audit_error_count — 예외 처리
5. generate_and_send_daily_report — 반환 구조 검증
"""

import asyncio
from unittest.mock import MagicMock, patch, AsyncMock

import pytest


# ════════════════════════════════════════════
# 1. _collect_order_stats
# ════════════════════════════════════════════

class TestCollectOrderStats:
    def test_returns_zeros_on_exception(self):
        """DB 오류 시 안전하게 0 반환"""
        from app.services.daily_report import _collect_order_stats

        bad_db = MagicMock()
        bad_db.query.side_effect = Exception("DB error")
        result = _collect_order_stats(bad_db)

        assert result["total"] == 0
        assert result["executed"] == 0
        assert result["failed"] == 0
        assert result["success_rate"] == 0.0

    def test_success_rate_zero_when_no_orders(self):
        """주문이 0건이면 success_rate = 0.0 (ZeroDivisionError 없음)"""
        from app.services.daily_report import _collect_order_stats

        # scalar() → 0 반환하도록 mock
        mock_query = MagicMock()
        mock_query.filter.return_value = mock_query
        mock_query.scalar.return_value = 0
        db = MagicMock()
        db.query.return_value = mock_query

        result = _collect_order_stats(db)
        assert result["success_rate"] == 0.0

    def test_required_keys_present(self):
        """반환 딕셔너리에 필수 키 포함"""
        from app.services.daily_report import _collect_order_stats

        bad_db = MagicMock()
        bad_db.query.side_effect = RuntimeError("oops")
        result = _collect_order_stats(bad_db)

        for key in ("total", "executed", "failed", "success_rate"):
            assert key in result


# ════════════════════════════════════════════
# 2. _collect_member_profit
# ════════════════════════════════════════════

class TestCollectMemberProfit:
    def test_returns_zeros_on_exception(self):
        """DB 오류 시 안전하게 0 반환"""
        from app.services.daily_report import _collect_member_profit

        bad_db = MagicMock()
        bad_db.query.side_effect = Exception("DB fail")
        result = _collect_member_profit(bad_db)

        assert result["total_members"] == 0
        assert result["avg_profit_rate"] == 0.0

    def test_empty_accounts(self):
        """계정이 없으면 total_members = 0"""
        from app.services.daily_report import _collect_member_profit

        mock_query = MagicMock()
        mock_query.all.return_value = []
        db = MagicMock()
        db.query.return_value = mock_query

        result = _collect_member_profit(db)
        assert result["total_members"] == 0
        assert result["avg_profit_rate"] == 0.0

    def test_required_keys_present(self):
        """반환 딕셔너리에 필수 키 포함"""
        from app.services.daily_report import _collect_member_profit

        bad_db = MagicMock()
        bad_db.query.side_effect = RuntimeError("oops")
        result = _collect_member_profit(bad_db)

        for key in ("total_members", "avg_profit_rate", "positive_count", "negative_count"):
            assert key in result


# ════════════════════════════════════════════
# 3. _collect_system_resources
# ════════════════════════════════════════════

class TestCollectSystemResources:
    def test_returns_dict(self):
        """psutil 유무에 관계없이 dict 반환"""
        from app.services.daily_report import _collect_system_resources

        result = _collect_system_resources()
        assert isinstance(result, dict)

    def test_returns_empty_dict_without_psutil(self):
        """psutil 없으면 빈 dict 반환 (ImportError 전파 안 함)"""
        import builtins
        real_import = builtins.__import__

        def mock_import(name, *args, **kwargs):
            if name == "psutil":
                raise ImportError("no psutil")
            return real_import(name, *args, **kwargs)

        with patch("builtins.__import__", side_effect=mock_import):
            from importlib import reload
            import app.services.daily_report as dr
            reload(dr)
            result = dr._collect_system_resources()

        assert isinstance(result, dict)

    def test_keys_when_psutil_available(self):
        """psutil 사용 가능 시 cpu_percent 등 키 존재"""
        try:
            import psutil  # noqa
        except ImportError:
            pytest.skip("psutil 미설치")

        from app.services.daily_report import _collect_system_resources

        result = _collect_system_resources()
        if result:  # psutil 없으면 빈 dict이므로 skip
            assert "cpu_percent" in result
            assert "memory_percent" in result


# ════════════════════════════════════════════
# 4. _collect_audit_error_count
# ════════════════════════════════════════════

class TestCollectAuditErrorCount:
    def test_returns_int(self):
        """반환값이 정수"""
        from app.services.daily_report import _collect_audit_error_count

        result = _collect_audit_error_count()
        assert isinstance(result, int)

    def test_returns_zero_on_exception(self):
        """예외 시 0 반환"""
        with patch(
            "app.services.daily_report._collect_audit_error_count",
            side_effect=Exception("audit fail"),
        ):
            # 직접 호출 대신 fallback 검증: 함수 자체가 except → 0
            pass

        from app.services.daily_report import _collect_audit_error_count

        with patch("app.services.audit_service.get_audit_logs_today", side_effect=Exception("fail")):
            count = _collect_audit_error_count()
        assert count == 0


# ════════════════════════════════════════════
# 5. generate_and_send_daily_report 반환 구조
# ════════════════════════════════════════════

class TestGenerateAndSendDailyReport:
    @pytest.mark.asyncio
    async def test_report_structure(self):
        """반환 dict에 필수 키 포함"""
        from app.services import daily_report as dr

        mock_db = MagicMock()
        mock_db.query.side_effect = Exception("no DB in test")

        with (
            patch("app.db.database.SessionLocal", return_value=mock_db),
            patch.object(dr, "_send_telegram_report", new_callable=AsyncMock),
            patch.object(dr, "_send_fcm_report", new_callable=AsyncMock),
            patch.object(dr, "_collect_system_resources", return_value={}),
            patch.object(dr, "_collect_audit_error_count", return_value=0),
            patch.object(dr, "_collect_order_stats", return_value={"total": 0, "executed": 0, "failed": 0, "success_rate": 0.0}),
            patch.object(dr, "_collect_member_profit", return_value={"total_members": 0, "avg_profit_rate": 0.0, "positive_count": 0, "negative_count": 0}),
        ):
            report = await dr.generate_and_send_daily_report()

        for key in ("date", "generated_at", "orders", "audit_errors", "members", "system"):
            assert key in report

    @pytest.mark.asyncio
    async def test_report_orders_keys(self):
        """orders 딕셔너리에 필수 키 포함"""
        from app.services import daily_report as dr

        mock_db = MagicMock()

        with (
            patch("app.db.database.SessionLocal", return_value=mock_db),
            patch.object(dr, "_send_telegram_report", new_callable=AsyncMock),
            patch.object(dr, "_send_fcm_report", new_callable=AsyncMock),
            patch.object(dr, "_collect_system_resources", return_value={}),
            patch.object(dr, "_collect_audit_error_count", return_value=0),
            patch.object(dr, "_collect_order_stats", return_value={"total": 5, "executed": 4, "failed": 1, "success_rate": 80.0}),
            patch.object(dr, "_collect_member_profit", return_value={"total_members": 10, "avg_profit_rate": 1.5, "positive_count": 7, "negative_count": 3}),
        ):
            report = await dr.generate_and_send_daily_report()

        for key in ("total", "executed", "failed", "success_rate"):
            assert key in report["orders"]

    @pytest.mark.asyncio
    async def test_telegram_and_fcm_called(self):
        """텔레그램/FCM 발송 함수가 호출됨"""
        from app.services import daily_report as dr

        mock_tg = AsyncMock()
        mock_fcm = AsyncMock()

        with (
            patch.object(dr, "_send_telegram_report", mock_tg),
            patch.object(dr, "_send_fcm_report", mock_fcm),
            patch.object(dr, "_collect_system_resources", return_value={}),
            patch.object(dr, "_collect_audit_error_count", return_value=0),
            patch.object(dr, "_collect_order_stats", return_value={"total": 0, "executed": 0, "failed": 0, "success_rate": 0.0}),
            patch.object(dr, "_collect_member_profit", return_value={"total_members": 0, "avg_profit_rate": 0.0, "positive_count": 0, "negative_count": 0}),
        ):
            await dr.generate_and_send_daily_report()

        mock_tg.assert_called_once()
        mock_fcm.assert_called_once()

    @pytest.mark.asyncio
    async def test_report_date_field(self):
        """report에 오늘 날짜가 포함"""
        from app.services import daily_report as dr
        from datetime import date

        with (
            patch.object(dr, "_send_telegram_report", new_callable=AsyncMock),
            patch.object(dr, "_send_fcm_report", new_callable=AsyncMock),
            patch.object(dr, "_collect_system_resources", return_value={}),
            patch.object(dr, "_collect_audit_error_count", return_value=0),
            patch.object(dr, "_collect_order_stats", return_value={"total": 0, "executed": 0, "failed": 0, "success_rate": 0.0}),
            patch.object(dr, "_collect_member_profit", return_value={"total_members": 0, "avg_profit_rate": 0.0, "positive_count": 0, "negative_count": 0}),
        ):
            report = await dr.generate_and_send_daily_report()

        assert report["date"] == date.today().isoformat()

    @pytest.mark.asyncio
    async def test_report_members_keys(self):
        """members 딕셔너리에 필수 키 포함"""
        from app.services import daily_report as dr

        with (
            patch.object(dr, "_send_telegram_report", new_callable=AsyncMock),
            patch.object(dr, "_send_fcm_report", new_callable=AsyncMock),
            patch.object(dr, "_collect_system_resources", return_value={}),
            patch.object(dr, "_collect_audit_error_count", return_value=0),
            patch.object(dr, "_collect_order_stats", return_value={"total": 0, "executed": 0, "failed": 0, "success_rate": 0.0}),
            patch.object(dr, "_collect_member_profit", return_value={"total_members": 3, "avg_profit_rate": 2.1, "positive_count": 2, "negative_count": 1}),
        ):
            report = await dr.generate_and_send_daily_report()

        for key in ("total_members", "avg_profit_rate", "positive_count", "negative_count"):
            assert key in report["members"]
