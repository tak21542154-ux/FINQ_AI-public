"""
AI 스케줄러 단위 테스트 (test_ai_scheduler.py)

_seconds_until / _is_market_open 헬퍼 함수 및
AIScheduler 클래스의 기본 동작을 검증한다.
"""

import pytest
from datetime import datetime, time
from unittest.mock import AsyncMock, patch

from app.ai.ai_scheduler import _seconds_until, _is_market_open, AIScheduler


# ─── _seconds_until ────────────────────────────────────────────────────────────

class TestSecondsUntil:
    def test_target_in_future_same_day(self):
        """같은 날 미래 시각까지 남은 초가 양수로 반환된다"""
        now = datetime(2026, 3, 27, 8, 0, 0)   # 08:00
        target = time(8, 30)                    # 08:30 → 1800초 후
        result = _seconds_until(target, now)
        assert result == pytest.approx(1800.0, abs=1)

    def test_target_in_past_wraps_to_next_day(self):
        """이미 지난 시각은 다음날 기준으로 계산된다 (86400초 추가)"""
        now = datetime(2026, 3, 27, 16, 0, 0)  # 16:00
        target = time(8, 30)                   # 오늘 이미 지남 → 내일 08:30
        result = _seconds_until(target, now)
        # 08:30 ~ 16:00 = 7.5h = 27000초 → 86400 - 27000 = 59400초
        assert result == pytest.approx(86400 - 27000.0, abs=1)

    def test_target_at_exact_now_wraps(self):
        """정확히 현재 시각과 동일하면 0 또는 86400초 (미래 방향)"""
        now = datetime(2026, 3, 27, 8, 30, 0)
        target = time(8, 30)
        result = _seconds_until(target, now)
        # diff == 0 → 0 초 (next-day 보정 없음)
        assert result >= 0

    def test_result_always_non_negative(self):
        """반환값은 항상 0 이상이어야 한다"""
        for hour in range(0, 24):
            now = datetime(2026, 3, 27, hour, 15, 0)
            for t_hour in [8, 15, 22]:
                result = _seconds_until(time(t_hour, 0), now)
                assert result >= 0, f"음수 발생: now={hour}h, target={t_hour}h"


# ─── _is_market_open ───────────────────────────────────────────────────────────

class TestIsMarketOpen:
    def test_open_during_market_hours_weekday(self):
        """평일 09:00~15:30 중 시장 오픈"""
        weekday = datetime(2026, 3, 25, 10, 0, 0)   # 수요일
        assert _is_market_open(weekday) is True

    def test_closed_before_open_weekday(self):
        """평일 08:59 시장 미오픈"""
        before_open = datetime(2026, 3, 25, 8, 59, 0)
        assert _is_market_open(before_open) is False

    def test_closed_after_close_weekday(self):
        """평일 15:31 시장 종료"""
        after_close = datetime(2026, 3, 25, 15, 31, 0)
        assert _is_market_open(after_close) is False

    def test_closed_on_saturday(self):
        """토요일은 시장 닫힘"""
        saturday = datetime(2026, 3, 28, 10, 0, 0)  # 토요일
        assert _is_market_open(saturday) is False

    def test_closed_on_sunday(self):
        """일요일은 시장 닫힘"""
        sunday = datetime(2026, 3, 29, 10, 0, 0)    # 일요일
        assert _is_market_open(sunday) is False

    def test_boundary_at_open(self):
        """정확히 09:00 — 시장 오픈 경계값"""
        open_time = datetime(2026, 3, 25, 9, 0, 0)
        assert _is_market_open(open_time) is True

    def test_boundary_at_close(self):
        """정확히 15:30 — 시장 마감 경계값 (포함)"""
        close_time = datetime(2026, 3, 25, 15, 30, 0)
        assert _is_market_open(close_time) is True


# ─── AIScheduler 기본 동작 ─────────────────────────────────────────────────────

class TestAIScheduler:
    def test_scheduler_init_with_all_handlers(self):
        """핸들러 4개로 정상 초기화된다"""
        morning_fn = AsyncMock()
        signal_fn = AsyncMock()
        closing_fn = AsyncMock()
        optimize_fn = AsyncMock()

        scheduler = AIScheduler(
            morning_fn=morning_fn,
            signal_fn=signal_fn,
            closing_fn=closing_fn,
            optimize_fn=optimize_fn,
        )
        assert scheduler is not None

    def test_scheduler_init_with_no_handlers(self):
        """핸들러 없이도 초기화된다 (선택적 파라미터)"""
        scheduler = AIScheduler()
        assert scheduler is not None

    def test_start_creates_task(self):
        """start() 호출 시 내부 태스크 생성이 시도된다"""
        import asyncio

        async def _run():
            scheduler = AIScheduler()
            scheduler.start()
            # 태스크가 생성됐으면 stop으로 안전하게 정리
            scheduler.stop()
            # 잠시 이벤트 루프 양보
            await asyncio.sleep(0)

        asyncio.run(_run())

    def test_stop_before_start_no_exception(self):
        """start() 전에 stop() 을 호출해도 예외 없음"""
        import asyncio

        async def _run():
            scheduler = AIScheduler()
            scheduler.stop()  # 태스크 없는 상태에서 stop

        asyncio.run(_run())
