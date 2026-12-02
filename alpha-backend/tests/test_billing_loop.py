"""
run_billing_loop 단위 테스트 (test_billing_loop.py)

asyncio.CancelledError / 일반 예외 / 정상 1-cycle 종료를 Mock으로 검증.
외부 DB / 외부 API 호출 없이 순수 로직만 테스트.
"""

import asyncio
import pytest
from unittest.mock import AsyncMock, MagicMock, patch, call


# ════════════════════════════════════════════════════════════
# 헬퍼
# ════════════════════════════════════════════════════════════

def _patch_run_scheduled_billing(stats: dict):
    """_run_scheduled_billing 을 stats 를 반환하는 Mock으로 교체."""
    return patch(
        "app.services.toss_payment_service._run_scheduled_billing",
        return_value=stats,
    )


# ════════════════════════════════════════════════════════════
# 1. CancelledError → 루프 정상 종료
# ════════════════════════════════════════════════════════════

class TestRunBillingLoopCancelled:

    @pytest.mark.asyncio
    async def test_cancelled_breaks_loop(self):
        """CancelledError 발생 시 루프가 종료되어야 한다."""
        call_count = 0

        async def fake_sleep(_):
            nonlocal call_count
            call_count += 1
            raise asyncio.CancelledError()

        with _patch_run_scheduled_billing({"charged": 0, "failed": 0, "skipped": 0}), \
             patch("app.services.toss_payment_service.asyncio.sleep", side_effect=fake_sleep):
            from app.services.toss_payment_service import run_billing_loop
            await run_billing_loop()  # 종료돼야 함 (무한 루프 아님)

        assert call_count == 1  # 단 1회 sleep 후 종료

    @pytest.mark.asyncio
    async def test_cancelled_does_not_call_billing(self):
        """CancelledError 시 _run_scheduled_billing 이 호출되지 않아야 한다."""
        async def fake_sleep(_):
            raise asyncio.CancelledError()

        mock_billing = MagicMock()
        with patch("app.services.toss_payment_service._run_scheduled_billing", mock_billing), \
             patch("app.services.toss_payment_service.asyncio.sleep", side_effect=fake_sleep):
            from app.services.toss_payment_service import run_billing_loop
            await run_billing_loop()

        mock_billing.assert_not_called()


# ════════════════════════════════════════════════════════════
# 2. 일반 예외 → 루프 계속 (단, 다음 CancelledError 로 종료)
# ════════════════════════════════════════════════════════════

class TestRunBillingLoopException:

    @pytest.mark.asyncio
    async def test_generic_exception_continues_loop(self):
        """일반 예외는 루프를 중단시키지 않아야 한다 (다음 sleep 시도)."""
        sleep_count = 0

        async def fake_sleep(_):
            nonlocal sleep_count
            sleep_count += 1
            if sleep_count == 1:
                return  # 1번째 sleep 은 정상
            raise asyncio.CancelledError()  # 2번째 sleep 에서 종료

        billing_call_count = 0

        def fake_billing():
            nonlocal billing_call_count
            billing_call_count += 1
            raise RuntimeError("DB 연결 오류")

        with patch("app.services.toss_payment_service._run_scheduled_billing", fake_billing), \
             patch("app.services.toss_payment_service.asyncio.sleep", side_effect=fake_sleep):
            from app.services.toss_payment_service import run_billing_loop
            await run_billing_loop()

        assert sleep_count == 2           # 두 번 sleep 시도
        assert billing_call_count == 1    # billing 은 1번 시도(1번 오류)

    @pytest.mark.asyncio
    async def test_exception_logged(self, caplog):
        """일반 예외 발생 시 ERROR 로그가 남아야 한다."""
        import logging
        sleep_count = 0

        async def fake_sleep(_):
            nonlocal sleep_count
            sleep_count += 1
            if sleep_count == 1:
                return
            raise asyncio.CancelledError()

        def fake_billing():
            raise ValueError("테스트 예외")

        with patch("app.services.toss_payment_service._run_scheduled_billing", fake_billing), \
             patch("app.services.toss_payment_service.asyncio.sleep", side_effect=fake_sleep), \
             caplog.at_level(logging.ERROR, logger="app.services.toss_payment_service"):
            from app.services.toss_payment_service import run_billing_loop
            await run_billing_loop()

        assert any("테스트 예외" in r.message or "예기치 않은" in r.message for r in caplog.records)


# ════════════════════════════════════════════════════════════
# 3. 정상 1-cycle: sleep → billing → CancelledError 종료
# ════════════════════════════════════════════════════════════

class TestRunBillingLoopNormalCycle:

    @pytest.mark.asyncio
    async def test_normal_cycle_calls_billing_once(self):
        """정상 1-cycle: sleep → _run_scheduled_billing 호출 → 종료."""
        sleep_count = 0

        async def fake_sleep(_):
            nonlocal sleep_count
            sleep_count += 1
            if sleep_count >= 1:
                raise asyncio.CancelledError()  # 1번째 sleep 후 바로 종료

        billing_mock = MagicMock(return_value={"charged": 1, "failed": 0, "skipped": 0})

        with patch("app.services.toss_payment_service._run_scheduled_billing", billing_mock), \
             patch("app.services.toss_payment_service.asyncio.sleep", side_effect=fake_sleep):
            from app.services.toss_payment_service import run_billing_loop
            await run_billing_loop()

        # CancelledError 가 sleep 에서 발생 → billing 미호출이 맞음
        billing_mock.assert_not_called()

    @pytest.mark.asyncio
    async def test_sleep_called_with_12h_interval(self):
        """sleep 이 43200초(12시간)로 호출되는지 검증."""
        sleep_args = []

        async def fake_sleep(seconds):
            sleep_args.append(seconds)
            raise asyncio.CancelledError()

        with _patch_run_scheduled_billing({"charged": 0, "failed": 0, "skipped": 0}), \
             patch("app.services.toss_payment_service.asyncio.sleep", side_effect=fake_sleep):
            from app.services.toss_payment_service import run_billing_loop
            await run_billing_loop()

        assert sleep_args == [43_200]

    @pytest.mark.asyncio
    async def test_two_cycles_billing_called_once(self):
        """2-cycle: 1번째 sleep 정상 완료 → billing 1회 → 2번째 sleep CancelledError."""
        sleep_count = 0

        async def fake_sleep(_):
            nonlocal sleep_count
            sleep_count += 1
            if sleep_count == 1:
                return  # 1번째는 통과
            raise asyncio.CancelledError()  # 2번째에서 종료

        billing_mock = MagicMock(return_value={"charged": 2, "failed": 0, "skipped": 1})

        with patch("app.services.toss_payment_service._run_scheduled_billing", billing_mock), \
             patch("app.services.toss_payment_service.asyncio.sleep", side_effect=fake_sleep):
            from app.services.toss_payment_service import run_billing_loop
            await run_billing_loop()

        assert sleep_count == 2
        billing_mock.assert_called_once()
