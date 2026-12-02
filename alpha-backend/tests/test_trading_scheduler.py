"""
TradingScheduler 단위 테스트

커버리지:
  - MarketState enum
  - get_market_state (평일 장전/장중/장후/주말)
  - is_trading_hours
  - is_closing_auction
  - seconds_to_open / seconds_to_close
  - get_status
  - stop
  - run 루프 (BEFORE_OPEN → 즉시 break, AFTER_CLOSE break, CLOSED break, CancelledError)
  - _handle_state_change (콜백 호출, 콜백 예외, 비동기 콜백)
"""

import asyncio
from datetime import datetime
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.engine.scheduler import MarketState, TradingScheduler


# ─────────────────────────────────────────────
# Helper
# ─────────────────────────────────────────────

def make_dt(hour: int, minute: int, weekday: int = 2) -> datetime:
    """weekday: 0=월 … 6=일"""
    base = datetime(2026, 3, 25)  # 수요일 (weekday=2)
    offset = weekday - 2          # 기준일 기준 오프셋
    from datetime import timedelta
    d = base + timedelta(days=offset)
    return d.replace(hour=hour, minute=minute, second=0, microsecond=0)


# ─────────────────────────────────────────────
# 1. MarketState enum
# ─────────────────────────────────────────────

class TestMarketStateEnum:
    def test_has_four_states(self):
        states = list(MarketState)
        assert len(states) == 4

    def test_state_names(self):
        names = {s.name for s in MarketState}
        assert names == {"BEFORE_OPEN", "TRADING", "AFTER_CLOSE", "CLOSED"}


# ─────────────────────────────────────────────
# 2. get_market_state
# ─────────────────────────────────────────────

class TestGetMarketState:
    def setup_method(self):
        self.sched = TradingScheduler()

    def test_before_open(self):
        dt = make_dt(8, 0)  # 08:00 평일
        assert self.sched.get_market_state(dt) == MarketState.BEFORE_OPEN

    def test_exactly_market_open(self):
        dt = make_dt(9, 5)
        assert self.sched.get_market_state(dt) == MarketState.TRADING

    def test_mid_trading(self):
        dt = make_dt(12, 0)
        assert self.sched.get_market_state(dt) == MarketState.TRADING

    def test_exactly_market_close(self):
        dt = make_dt(15, 20)
        assert self.sched.get_market_state(dt) == MarketState.TRADING

    def test_after_close(self):
        dt = make_dt(15, 30)
        assert self.sched.get_market_state(dt) == MarketState.AFTER_CLOSE

    def test_saturday(self):
        dt = make_dt(10, 0, weekday=5)  # 토요일
        assert self.sched.get_market_state(dt) == MarketState.CLOSED

    def test_sunday(self):
        dt = make_dt(10, 0, weekday=6)
        assert self.sched.get_market_state(dt) == MarketState.CLOSED


# ─────────────────────────────────────────────
# 3. is_trading_hours
# ─────────────────────────────────────────────

class TestIsTradingHours:
    def setup_method(self):
        self.sched = TradingScheduler()

    def test_true_during_trading(self):
        dt = make_dt(11, 0)
        assert self.sched.is_trading_hours(dt) is True

    def test_false_before_open(self):
        dt = make_dt(8, 59)
        assert self.sched.is_trading_hours(dt) is False

    def test_false_after_close(self):
        dt = make_dt(16, 0)
        assert self.sched.is_trading_hours(dt) is False

    def test_false_weekend(self):
        dt = make_dt(11, 0, weekday=6)
        assert self.sched.is_trading_hours(dt) is False


# ─────────────────────────────────────────────
# 4. is_closing_auction
# ─────────────────────────────────────────────

class TestIsClosingAuction:
    def setup_method(self):
        self.sched = TradingScheduler()

    def test_before_auction(self):
        dt = make_dt(15, 10)
        assert self.sched.is_closing_auction(dt) is False

    def test_exactly_auction_start(self):
        dt = make_dt(15, 15)
        assert self.sched.is_closing_auction(dt) is True

    def test_during_auction(self):
        dt = make_dt(15, 18)
        assert self.sched.is_closing_auction(dt) is True

    def test_at_market_close(self):
        dt = make_dt(15, 20)
        assert self.sched.is_closing_auction(dt) is True

    def test_after_auction(self):
        dt = make_dt(15, 21)
        assert self.sched.is_closing_auction(dt) is False


# ─────────────────────────────────────────────
# 5. seconds_to_open / seconds_to_close
# ─────────────────────────────────────────────

class TestSecondsCalc:
    def setup_method(self):
        self.sched = TradingScheduler()

    def test_seconds_to_open_before(self):
        dt = make_dt(9, 0)  # 9:00 → 5분 전
        secs = self.sched.seconds_to_open(dt)
        assert abs(secs - 300) < 2

    def test_seconds_to_open_after_open_is_zero(self):
        dt = make_dt(10, 0)  # 이미 지난 경우
        secs = self.sched.seconds_to_open(dt)
        assert secs == 0.0

    def test_seconds_to_close_before(self):
        dt = make_dt(15, 15)  # 5분 전
        secs = self.sched.seconds_to_close(dt)
        assert abs(secs - 300) < 2

    def test_seconds_to_close_after_close_is_zero(self):
        dt = make_dt(16, 0)
        secs = self.sched.seconds_to_close(dt)
        assert secs == 0.0


# ─────────────────────────────────────────────
# 6. get_status
# ─────────────────────────────────────────────

class TestGetStatus:
    def setup_method(self):
        self.sched = TradingScheduler()

    def test_status_keys(self):
        status = self.sched.get_status()
        expected_keys = {
            "running", "market_state", "tick_count", "tick_interval",
            "is_trading_hours", "is_closing_auction",
            "seconds_to_open", "seconds_to_close",
            "start_time", "now", "weekday", "schedule",
        }
        assert expected_keys.issubset(status.keys())

    def test_initial_not_running(self):
        status = self.sched.get_status()
        assert status["running"] is False

    def test_tick_count_zero(self):
        status = self.sched.get_status()
        assert status["tick_count"] == 0

    def test_schedule_constants(self):
        status = self.sched.get_status()
        assert status["schedule"]["open"] == "09:05:00"
        assert status["schedule"]["close"] == "15:20:00"
        assert status["schedule"]["closing_auction"] == "15:15:00"

    def test_start_time_none_before_run(self):
        status = self.sched.get_status()
        assert status["start_time"] is None


# ─────────────────────────────────────────────
# 7. stop
# ─────────────────────────────────────────────

class TestStop:
    def test_stop_sets_running_false(self):
        sched = TradingScheduler()
        sched._running = True
        sched.stop()
        assert sched._running is False

    def test_stop_idempotent(self):
        sched = TradingScheduler()
        sched.stop()
        sched.stop()
        assert sched._running is False


# ─────────────────────────────────────────────
# 8. run 루프 — AFTER_CLOSE 즉시 break
# ─────────────────────────────────────────────

class TestRunLoop:
    @pytest.mark.asyncio
    async def test_run_after_close_breaks(self):
        """AFTER_CLOSE 상태면 루프가 즉시 종료되어야 한다."""
        sched = TradingScheduler(tick_interval=0.01)
        after_close_dt = make_dt(16, 0)

        with patch.object(sched, "get_market_state", return_value=MarketState.AFTER_CLOSE):
            with patch("app.engine.scheduler.datetime") as mock_dt:
                mock_dt.now.return_value = after_close_dt
                await asyncio.wait_for(sched.run(), timeout=2.0)

        assert not sched.is_running

    @pytest.mark.asyncio
    async def test_run_closed_breaks(self):
        """CLOSED 상태면 루프가 즉시 종료되어야 한다."""
        sched = TradingScheduler(tick_interval=0.01)

        with patch.object(sched, "get_market_state", return_value=MarketState.CLOSED):
            await asyncio.wait_for(sched.run(), timeout=2.0)

        assert not sched.is_running

    @pytest.mark.asyncio
    async def test_run_cancelled_error_handled(self):
        """CancelledError는 정상 종료로 처리되어야 한다."""
        sched = TradingScheduler(tick_interval=0.01)

        async def mock_sleep(_):
            raise asyncio.CancelledError()

        with patch("app.engine.scheduler.asyncio.sleep", side_effect=mock_sleep):
            with patch.object(sched, "get_market_state", return_value=MarketState.BEFORE_OPEN):
                await sched.run()  # CancelledError가 raise되지 않아야 함

        assert not sched.is_running

    @pytest.mark.asyncio
    async def test_tick_callback_called_during_trading(self):
        """TRADING 상태에서 on_tick 콜백이 호출되어야 한다."""
        ticks = []

        def on_tick(now, count):
            ticks.append(count)

        sched = TradingScheduler(tick_interval=0.01, on_tick=on_tick)

        call_count = 0

        def mock_market_state(now=None):
            nonlocal call_count
            call_count += 1
            if call_count <= 3:
                return MarketState.TRADING
            return MarketState.AFTER_CLOSE

        sched.get_market_state = mock_market_state

        with patch("app.engine.scheduler.asyncio.sleep", new_callable=AsyncMock):
            await asyncio.wait_for(sched.run(), timeout=2.0)

        assert len(ticks) >= 1

    @pytest.mark.asyncio
    async def test_async_tick_callback(self):
        """비동기 on_tick 콜백도 정상 처리되어야 한다."""
        ticks = []

        async def async_tick(now, count):
            ticks.append(count)

        sched = TradingScheduler(tick_interval=0.01, on_tick=async_tick)

        call_count = 0

        def mock_state(now=None):
            nonlocal call_count
            call_count += 1
            if call_count <= 2:
                return MarketState.TRADING
            return MarketState.CLOSED

        sched.get_market_state = mock_state

        with patch("app.engine.scheduler.asyncio.sleep", new_callable=AsyncMock):
            await asyncio.wait_for(sched.run(), timeout=2.0)

        assert len(ticks) >= 1

    @pytest.mark.asyncio
    async def test_tick_callback_exception_does_not_crash(self):
        """on_tick에서 예외가 발생해도 루프가 계속되어야 한다."""
        def bad_tick(now, count):
            raise ValueError("tick error")

        sched = TradingScheduler(tick_interval=0.01, on_tick=bad_tick)

        call_count = 0

        def mock_state(now=None):
            nonlocal call_count
            call_count += 1
            if call_count <= 2:
                return MarketState.TRADING
            return MarketState.AFTER_CLOSE

        sched.get_market_state = mock_state

        with patch("app.engine.scheduler.asyncio.sleep", new_callable=AsyncMock):
            # 예외가 propagate되지 않아야 함
            await asyncio.wait_for(sched.run(), timeout=2.0)

        assert not sched.is_running


# ─────────────────────────────────────────────
# 9. _handle_state_change — 콜백
# ─────────────────────────────────────────────

class TestHandleStateChange:
    @pytest.mark.asyncio
    async def test_on_market_open_called(self):
        """TRADING 진입 시 on_market_open 콜백 호출"""
        opened = []

        def on_open(now):
            opened.append(now)

        sched = TradingScheduler(on_market_open=on_open)
        dt = make_dt(9, 5)
        await sched._handle_state_change(MarketState.TRADING, dt)
        assert len(opened) == 1

    @pytest.mark.asyncio
    async def test_on_market_close_called_after_close(self):
        """AFTER_CLOSE 진입 시 on_market_close 콜백 호출"""
        closed = []

        def on_close(now):
            closed.append(now)

        sched = TradingScheduler(on_market_close=on_close)
        dt = make_dt(15, 21)
        await sched._handle_state_change(MarketState.AFTER_CLOSE, dt)
        assert len(closed) == 1

    @pytest.mark.asyncio
    async def test_on_market_close_called_when_closed(self):
        """CLOSED 진입 시 on_market_close 콜백 호출"""
        closed = []

        def on_close(now):
            closed.append(now)

        sched = TradingScheduler(on_market_close=on_close)
        dt = make_dt(10, 0, weekday=6)
        await sched._handle_state_change(MarketState.CLOSED, dt)
        assert len(closed) == 1

    @pytest.mark.asyncio
    async def test_async_on_market_open(self):
        """비동기 on_market_open 콜백"""
        opened = []

        async def async_open(now):
            opened.append(now)

        sched = TradingScheduler(on_market_open=async_open)
        dt = make_dt(9, 5)
        await sched._handle_state_change(MarketState.TRADING, dt)
        assert len(opened) == 1

    @pytest.mark.asyncio
    async def test_callback_exception_handled(self):
        """콜백에서 예외가 발생해도 크래시 없음"""
        def bad_open(now):
            raise RuntimeError("open failed")

        sched = TradingScheduler(on_market_open=bad_open)
        dt = make_dt(9, 5)
        # 예외 propagate 없어야 함
        await sched._handle_state_change(MarketState.TRADING, dt)

    @pytest.mark.asyncio
    async def test_before_open_state_no_callback(self):
        """BEFORE_OPEN 전환 시 콜백 없음"""
        opened = []
        closed = []

        sched = TradingScheduler(
            on_market_open=lambda now: opened.append(now),
            on_market_close=lambda now: closed.append(now),
        )
        dt = make_dt(8, 0)
        await sched._handle_state_change(MarketState.BEFORE_OPEN, dt)
        assert len(opened) == 0
        assert len(closed) == 0


# ─────────────────────────────────────────────
# 9. 컨테이너 TZ 무관 KST 판정 (회귀 고정)
#    Render 컨테이너는 TZ 미설정(UTC). naive datetime.now() 로 KST 상수와
#    비교하면 장 판정이 9시간 어긋난다 — 기본값 경로가 항상 KST 임을 고정한다.
# ─────────────────────────────────────────────

class TestKstRegardlessOfContainerTz:
    """서버 TZ 가 UTC 여도 기본값(now=None) 경로는 KST 로 판정해야 한다."""

    @staticmethod
    def _patch_utc_now(utc_dt):
        """모듈의 datetime.now(tz) 를 고정 UTC 시각으로 대체하는 patch 컨텍스트."""
        from datetime import datetime as _dt

        class _Fixed(_dt):
            @classmethod
            def now(cls, tz=None):
                return utc_dt if tz is None else utc_dt.astimezone(tz)

        return patch("app.engine.scheduler.datetime", _Fixed)

    def test_trading_at_kst_market_hours(self):
        """UTC 02:00 = KST 11:00 (수요일 장중) → TRADING"""
        from datetime import timezone
        utc_dt = datetime(2026, 3, 25, 2, 0, tzinfo=timezone.utc)
        sched = TradingScheduler()
        with self._patch_utc_now(utc_dt):
            assert sched.get_market_state() == MarketState.TRADING
            assert sched.is_trading_hours() is True

    def test_after_close_at_kst_evening(self):
        """UTC 11:00 = KST 20:00 (수요일 밤) → AFTER_CLOSE (naive UTC 였다면 TRADING 오판)"""
        from datetime import timezone
        utc_dt = datetime(2026, 3, 25, 11, 0, tzinfo=timezone.utc)
        sched = TradingScheduler()
        with self._patch_utc_now(utc_dt):
            assert sched.get_market_state() == MarketState.AFTER_CLOSE
            assert sched.is_trading_hours() is False

    def test_before_open_at_kst_dawn(self):
        """UTC 23:00(화) = KST 08:00(수) → BEFORE_OPEN (naive UTC 였다면 AFTER_CLOSE 오판)"""
        from datetime import timezone
        utc_dt = datetime(2026, 3, 24, 23, 0, tzinfo=timezone.utc)
        sched = TradingScheduler()
        with self._patch_utc_now(utc_dt):
            assert sched.get_market_state() == MarketState.BEFORE_OPEN

    def test_closing_auction_uses_kst(self):
        """UTC 06:16 = KST 15:16 → 동시호가"""
        from datetime import timezone
        utc_dt = datetime(2026, 3, 25, 6, 16, tzinfo=timezone.utc)
        sched = TradingScheduler()
        with self._patch_utc_now(utc_dt):
            assert sched.is_closing_auction() is True

    def test_status_now_is_kst_wall_clock(self):
        """get_status()의 now 는 KST 벽시계(11:00). UTC(02:00) 아님."""
        from datetime import timezone
        utc_dt = datetime(2026, 3, 25, 2, 0, tzinfo=timezone.utc)
        sched = TradingScheduler()
        with self._patch_utc_now(utc_dt):
            st = sched.get_status()
        assert st["now"].startswith("2026-03-25T11:00:00")

    def test_tick_time_stays_naive(self):
        """★회귀 고정★ on_tick 으로 흘러갈 시각은 naive 여야 한다.

        tz-aware 를 넘기면 sell_strategy 의 `now - pos.buy_time`(naive)에서
        TypeError 가 나 실계좌 매도 경로가 죽는다.
        """
        from datetime import timezone
        from app.engine.scheduler import _now_kst
        utc_dt = datetime(2026, 3, 25, 2, 0, tzinfo=timezone.utc)
        with self._patch_utc_now(utc_dt):
            now = _now_kst()
        assert now.tzinfo is None
        # naive 끼리 빼기가 성립해야 함 (레거시 엔진 규약)
        assert (now - datetime(2026, 3, 25, 10, 0)).total_seconds() == 3600


class TestAlwaysOpenAssetClasses:
    """★2026-11-05 · 토니 승인★ 코인·해외코인(crypto/spot/futures)은 24시간
    상시가동 — 요일·시각과 무관하게 항상 TRADING, 루프도 스스로 끝내지 않는다.
    """

    @pytest.mark.parametrize("asset_class", ["crypto", "spot", "futures"])
    @pytest.mark.parametrize(
        "hh,mm,weekday",
        [
            (3, 0, 2),     # 평일 새벽
            (9, 0, 2),     # 평일 장 시작 전
            (12, 0, 2),    # 평일 장중
            (15, 30, 2),   # 평일 장 마감 후
            (10, 0, 5),    # 토요일
            (10, 0, 6),    # 일요일
        ],
    )
    def test_always_trading_regardless_of_weekday_or_hour(
        self, asset_class, hh, mm, weekday
    ):
        sched = TradingScheduler(asset_class=asset_class)
        dt = make_dt(hh, mm, weekday=weekday)
        assert sched.get_market_state(dt) == MarketState.TRADING

    def test_stock_default_is_unaffected(self):
        """asset_class 생략(기본값 'stock')은 한 글자도 바뀌지 않는다 — 회귀 방지."""
        sched = TradingScheduler()
        assert sched.asset_class == "stock"
        assert sched.get_market_state(make_dt(16, 0)) == MarketState.AFTER_CLOSE
        assert (
            sched.get_market_state(make_dt(10, 0, weekday=5)) == MarketState.CLOSED
        )

    @pytest.mark.parametrize("asset_class", ["crypto", "spot", "futures"])
    @pytest.mark.asyncio
    async def test_run_loop_never_self_breaks_on_weekend(self, asset_class):
        """★실제로 태워서 잰다★ 주말에 돌려도 스스로 끝나지 않는다(exit_reason
        이 None 으로 남는다) — 바깥에서 `stop()` 을 불러야만 멈춘다."""
        sched = TradingScheduler(tick_interval=0.01, asset_class=asset_class)
        ticks = {"n": 0}

        def on_tick(now, count):
            ticks["n"] = count
            if count >= 3:
                sched.stop()

        sched._on_tick = on_tick
        weekend_dt = make_dt(10, 0, weekday=5)  # 토요일

        with patch("app.engine.scheduler._now_kst", return_value=weekend_dt):
            await asyncio.wait_for(sched.run(), timeout=2.0)

        assert ticks["n"] >= 3
        # 스스로 끝난 것이 아니라 바깥에서 멈춘 것이다 — 사유가 없어야 한다.
        assert sched.exit_reason is None

    @pytest.mark.asyncio
    async def test_run_loop_still_self_breaks_for_stock_on_weekend(self):
        """★대조군★ 국내주식(기본값)은 종전대로 주말에 첫 바퀴에서 break 한다."""
        sched = TradingScheduler(tick_interval=0.01)
        weekend_dt = make_dt(10, 0, weekday=5)

        with patch("app.engine.scheduler._now_kst", return_value=weekend_dt):
            await asyncio.wait_for(sched.run(), timeout=2.0)

        assert sched.exit_reason == TradingScheduler.EXIT_MARKET_CLOSED
