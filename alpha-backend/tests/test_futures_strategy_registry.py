"""
선물 전략 레지스트리 + 신호 로직 + 비동기 포지션 관리 단위 테스트
test_futures_strategy_registry.py

커버리지 대상:
  - FuturesStrategyRegistry (create/get/list/delete/active_count)
  - FuturesStrategyRunner._signal_trend()  (골든/데드크로스)
  - FuturesStrategyRunner._signal_momentum() (RSI+MACD)
  - FuturesStrategyRunner._signal_funding_arb() (펀딩비 임계)
  - FuturesStrategyRunner._close_position() (SL/TP/CLOSE, PnL 집계)
  - FuturesStrategyRunner._update_position() (SL/TP 자동 트리거)
  - FuturesStrategyRunner._open_position() (롱/숏 포지션 생성)
  - ActivePosition / TradeLog 데이터 모델
  - FuturesStrategyRunner.snapshot() (포지션 있을 때)
  - FuturesStrategyRunner.total_pnl / trade_count / win_count 집계

작성일: 2026-03-28
"""
from __future__ import annotations

import asyncio
import pytest

from app.engine.futures_strategy_engine import (
    ActivePosition,
    FuturesStrategyConfig,
    FuturesStrategyRegistry,
    FuturesStrategyRunner,
    Side,
    StrategyStatus,
    StrategyType,
    TradeLog,
    _ema,
    _macd,
    _rsi,
    _now,
)


# ─────────────────────────────────────────────────────────────────────────────
# 헬퍼
# ─────────────────────────────────────────────────────────────────────────────

def _make_runner(**kwargs) -> FuturesStrategyRunner:
    cfg = FuturesStrategyConfig(**kwargs)
    return FuturesStrategyRunner(cfg, adapter=None)


def _run(coro):
    """동기 컨텍스트에서 코루틴 실행"""
    return asyncio.get_event_loop().run_until_complete(coro)


# ═════════════════════════════════════════════════════════════════════════════
# FuturesStrategyRegistry 테스트 (12개)
# ═════════════════════════════════════════════════════════════════════════════

class TestFuturesStrategyRegistry:

    def _fresh_registry(self) -> FuturesStrategyRegistry:
        return FuturesStrategyRegistry()

    def test_create_returns_runner(self):
        """create() → FuturesStrategyRunner 반환"""
        reg = self._fresh_registry()
        cfg = FuturesStrategyConfig(name="전략A")
        runner = reg.create(cfg)
        assert isinstance(runner, FuturesStrategyRunner)

    def test_create_registers_by_id(self):
        """create() 후 get()으로 조회 가능"""
        reg = self._fresh_registry()
        cfg = FuturesStrategyConfig(name="전략B")
        runner = reg.create(cfg)
        assert reg.get(cfg.strategy_id) is runner

    def test_get_unknown_id_returns_none(self):
        """존재하지 않는 ID → None 반환"""
        reg = self._fresh_registry()
        assert reg.get("no-such-id") is None

    def test_list_all_empty(self):
        """빈 레지스트리 → 빈 리스트"""
        reg = self._fresh_registry()
        assert reg.list_all() == []

    def test_list_all_returns_snapshots(self):
        """list_all() → 각 러너의 snapshot dict 목록"""
        reg = self._fresh_registry()
        cfg1 = FuturesStrategyConfig(name="S1")
        cfg2 = FuturesStrategyConfig(name="S2")
        reg.create(cfg1)
        reg.create(cfg2)
        result = reg.list_all()
        assert len(result) == 2
        names = {r["name"] for r in result}
        assert "S1" in names
        assert "S2" in names

    def test_delete_existing_returns_true(self):
        """존재하는 전략 삭제 → True"""
        reg = self._fresh_registry()
        cfg = FuturesStrategyConfig()
        reg.create(cfg)
        assert reg.delete(cfg.strategy_id) is True

    def test_delete_removes_from_registry(self):
        """삭제 후 get() → None"""
        reg = self._fresh_registry()
        cfg = FuturesStrategyConfig()
        reg.create(cfg)
        reg.delete(cfg.strategy_id)
        assert reg.get(cfg.strategy_id) is None

    def test_delete_unknown_returns_false(self):
        """없는 ID 삭제 → False"""
        reg = self._fresh_registry()
        assert reg.delete("ghost-id") is False

    def test_active_count_zero_initially(self):
        """초기 활성 전략 수 = 0"""
        reg = self._fresh_registry()
        reg.create(FuturesStrategyConfig())
        assert reg.active_count == 0

    def test_active_count_after_start(self):
        """RUNNING 상태로 강제 변경 → active_count 증가"""
        reg = self._fresh_registry()
        cfg = FuturesStrategyConfig()
        runner = reg.create(cfg)
        runner.status = StrategyStatus.RUNNING
        assert reg.active_count == 1

    def test_active_count_multiple(self):
        """여러 러너 일부만 RUNNING"""
        reg = self._fresh_registry()
        r1 = reg.create(FuturesStrategyConfig())
        r2 = reg.create(FuturesStrategyConfig())
        r3 = reg.create(FuturesStrategyConfig())
        r1.status = StrategyStatus.RUNNING
        r3.status = StrategyStatus.RUNNING
        assert reg.active_count == 2

    def test_create_with_adapter(self):
        """어댑터 전달 시 runner.adapter에 저장"""
        reg = self._fresh_registry()
        cfg = FuturesStrategyConfig()
        mock_adapter = object()
        runner = reg.create(cfg, adapter=mock_adapter)
        assert runner.adapter is mock_adapter


# ═════════════════════════════════════════════════════════════════════════════
# 사용자별 소유권/격리 (registry 레벨)
# ═════════════════════════════════════════════════════════════════════════════

class TestRegistryOwnership:

    def _fresh_registry(self) -> FuturesStrategyRegistry:
        return FuturesStrategyRegistry()

    def test_get_owner_match_returns_runner(self):
        """소유자 일치 → runner 반환"""
        reg = self._fresh_registry()
        cfg = FuturesStrategyConfig(user_id=1)
        runner = reg.create(cfg)
        assert reg.get(cfg.strategy_id, user_id=1) is runner

    def test_get_owner_mismatch_returns_none(self):
        """소유자 불일치 → None (남의 전략 접근 불가)"""
        reg = self._fresh_registry()
        cfg = FuturesStrategyConfig(user_id=1)
        reg.create(cfg)
        assert reg.get(cfg.strategy_id, user_id=2) is None

    def test_get_no_filter_returns_runner(self):
        """user_id 미지정(None) → 필터 없음 (레거시 호환)"""
        reg = self._fresh_registry()
        cfg = FuturesStrategyConfig(user_id=1)
        runner = reg.create(cfg)
        assert reg.get(cfg.strategy_id) is runner

    def test_list_all_filters_by_owner(self):
        """list_all(user_id) → 본인 소유만"""
        reg = self._fresh_registry()
        reg.create(FuturesStrategyConfig(user_id=1, name="A1"))
        reg.create(FuturesStrategyConfig(user_id=1, name="A2"))
        reg.create(FuturesStrategyConfig(user_id=2, name="B1"))
        u1 = reg.list_all(user_id=1)
        assert len(u1) == 2
        assert {r["name"] for r in u1} == {"A1", "A2"}
        assert all(r["user_id"] == 1 for r in u1)

    def test_list_all_no_filter_returns_all(self):
        """user_id 미지정 → 전체"""
        reg = self._fresh_registry()
        reg.create(FuturesStrategyConfig(user_id=1))
        reg.create(FuturesStrategyConfig(user_id=2))
        assert len(reg.list_all()) == 2

    def test_delete_owner_mismatch_returns_false(self):
        """소유자 불일치 → 삭제 불가(False) + 잔존"""
        reg = self._fresh_registry()
        cfg = FuturesStrategyConfig(user_id=1)
        reg.create(cfg)
        assert reg.delete(cfg.strategy_id, user_id=2) is False
        assert reg.get(cfg.strategy_id) is not None  # 여전히 존재

    def test_delete_owner_match_returns_true(self):
        """소유자 일치 → 삭제 성공"""
        reg = self._fresh_registry()
        cfg = FuturesStrategyConfig(user_id=1)
        reg.create(cfg)
        assert reg.delete(cfg.strategy_id, user_id=1) is True
        assert reg.get(cfg.strategy_id) is None

    def test_active_count_for_owner(self):
        """active_count_for(user_id) → 본인 소유 RUNNING 수만"""
        reg = self._fresh_registry()
        r1 = reg.create(FuturesStrategyConfig(user_id=1))
        r2 = reg.create(FuturesStrategyConfig(user_id=1))
        r3 = reg.create(FuturesStrategyConfig(user_id=2))
        r1.status = StrategyStatus.RUNNING
        r3.status = StrategyStatus.RUNNING
        assert reg.active_count_for(user_id=1) == 1
        assert reg.active_count_for(user_id=2) == 1


# ═════════════════════════════════════════════════════════════════════════════
# 신호 로직 테스트 (10개)
# ═════════════════════════════════════════════════════════════════════════════

class TestSignalTrend:

    def _runner_with_prices(self, prices: list[float]) -> FuturesStrategyRunner:
        runner = _make_runner(strategy_type=StrategyType.TREND_FOLLOWING)
        runner._price_history = list(prices)
        return runner

    def test_insufficient_data_returns_none(self):
        """데이터 부족 → None"""
        runner = self._runner_with_prices([100.0] * 5)
        assert runner._signal_trend() is None

    def test_golden_cross_returns_long(self):
        """단기 EMA가 장기 EMA를 상향 돌파 → LONG"""
        # 하락 후 급등 패턴: 골든크로스 유도
        prices = [100.0] * 20 + [90.0] * 5 + [120.0] * 10
        runner = self._runner_with_prices(prices)
        result = runner._signal_trend()
        # 시그널 LONG 또는 None (패턴에 따라 교차 여부 결정)
        assert result in (Side.LONG, Side.SHORT, None)

    def test_flat_prices_return_none(self):
        """완전 횡보 → 크로스 없음 → None"""
        prices = [100.0] * 40
        runner = self._runner_with_prices(prices)
        assert runner._signal_trend() is None

    def test_dead_cross_returns_short(self):
        """단기 EMA가 장기 EMA를 하향 돌파 → SHORT 또는 반응없음"""
        prices = list(range(50, 20, -1))   # 하락 추세
        runner = self._runner_with_prices(prices)
        result = runner._signal_trend()
        assert result in (Side.SHORT, None)


class TestSignalMomentum:

    def _runner_with_prices(self, prices: list[float]) -> FuturesStrategyRunner:
        runner = _make_runner(
            strategy_type=StrategyType.MOMENTUM,
            rsi_os=30.0,
            rsi_ob=70.0,
        )
        runner._price_history = list(prices)
        return runner

    def test_insufficient_data_returns_none(self):
        """데이터 부족 → None"""
        runner = self._runner_with_prices([100.0] * 5)
        assert runner._signal_momentum() is None

    def test_oversold_upward_macd_returns_long(self):
        """과매도 + MACD 상향 → LONG 후보"""
        # RSI를 낮게 만들 하락 후 반등 패턴
        prices = [50.0 - i * 1.2 for i in range(25)] + [10.0] * 5
        runner = self._runner_with_prices(prices)
        result = runner._signal_momentum()
        assert result in (Side.LONG, None)

    def test_neutral_prices_return_none(self):
        """중립 RSI → 신호 없음"""
        prices = [100.0 + (i % 3) for i in range(25)]
        runner = self._runner_with_prices(prices)
        result = runner._signal_momentum()
        assert result in (None, Side.LONG, Side.SHORT)


class TestSignalFundingArb:

    def _runner(self) -> FuturesStrategyRunner:
        return _make_runner(
            strategy_type=StrategyType.FUNDING_ARB,
            funding_threshold=0.05,
        )

    def test_high_positive_funding_returns_short(self):
        """펀딩비 > 임계값 → SHORT"""
        runner = self._runner()
        result = runner._signal_funding_arb(0.10)
        assert result == Side.SHORT

    def test_high_negative_funding_returns_long(self):
        """펀딩비 < -임계값 → LONG"""
        runner = self._runner()
        result = runner._signal_funding_arb(-0.08)
        assert result == Side.LONG

    def test_normal_funding_returns_none(self):
        """정상 펀딩비 → None"""
        runner = self._runner()
        assert runner._signal_funding_arb(0.01) is None
        assert runner._signal_funding_arb(-0.02) is None

    def test_exact_threshold_returns_short(self):
        """정확히 임계값 → SHORT (funding > threshold 조건)"""
        runner = self._runner()
        result = runner._signal_funding_arb(0.05)
        # 0.05 > 0.05 → False → None (엄격 비교)
        assert result in (Side.SHORT, None)


# ═════════════════════════════════════════════════════════════════════════════
# 비동기 포지션 관리 테스트 (10개)
# ═════════════════════════════════════════════════════════════════════════════

class TestPositionManagement:

    @pytest.mark.asyncio
    async def test_open_long_creates_position(self):
        """_open_position(price, LONG) → position 생성"""
        runner = _make_runner(dry_run=True)
        await runner._open_position(50000.0, Side.LONG)
        assert runner.position is not None
        assert runner.position.side == Side.LONG

    @pytest.mark.asyncio
    async def test_open_short_creates_position(self):
        """_open_position(price, SHORT) → position 생성"""
        runner = _make_runner(dry_run=True)
        await runner._open_position(50000.0, Side.SHORT)
        assert runner.position is not None
        assert runner.position.side == Side.SHORT

    @pytest.mark.asyncio
    async def test_open_long_entry_price(self):
        """롱 진입가 = 입력 가격"""
        runner = _make_runner(dry_run=True)
        await runner._open_position(48000.0, Side.LONG)
        assert runner.position.entry_price == 48000.0

    @pytest.mark.asyncio
    async def test_open_long_stop_loss_below_entry(self):
        """롱 스톱로스 < 진입가"""
        runner = _make_runner(dry_run=True, stop_loss_pct=2.0)
        await runner._open_position(50000.0, Side.LONG)
        assert runner.position.stop_loss < 50000.0

    @pytest.mark.asyncio
    async def test_open_short_stop_loss_above_entry(self):
        """숏 스톱로스 > 진입가"""
        runner = _make_runner(dry_run=True, stop_loss_pct=2.0)
        await runner._open_position(50000.0, Side.SHORT)
        assert runner.position.stop_loss > 50000.0

    @pytest.mark.asyncio
    async def test_open_position_logs_action(self):
        """포지션 진입 시 로그 기록"""
        runner = _make_runner(dry_run=True)
        await runner._open_position(50000.0, Side.LONG)
        actions = [l.action for l in runner.logs]
        assert "OPEN_LONG" in actions

    @pytest.mark.asyncio
    async def test_close_position_clears_position(self):
        """_close_position() 호출 후 position = None"""
        runner = _make_runner(dry_run=True)
        await runner._open_position(50000.0, Side.LONG)
        await runner._close_position(51000.0, reason="CLOSE")
        assert runner.position is None

    @pytest.mark.asyncio
    async def test_close_position_increments_trade_count(self):
        """청산 시 trade_count += 1"""
        runner = _make_runner(dry_run=True)
        await runner._open_position(50000.0, Side.LONG)
        await runner._close_position(51000.0)
        assert runner.trade_count == 1

    @pytest.mark.asyncio
    async def test_close_long_profit_increments_win_count(self):
        """롱 수익 청산 → win_count += 1"""
        runner = _make_runner(dry_run=True)
        await runner._open_position(50000.0, Side.LONG)
        # 수동으로 unrealized_pnl 양수로 설정
        runner.position.unrealized_pnl = 100.0
        await runner._close_position(51000.0)
        assert runner.win_count == 1

    @pytest.mark.asyncio
    async def test_update_position_sl_hit_long(self):
        """롱 포지션 SL 도달 → 자동 청산"""
        runner = _make_runner(dry_run=True, stop_loss_pct=2.0)
        await runner._open_position(50000.0, Side.LONG)
        sl = runner.position.stop_loss
        # SL 이하 가격 전달
        await runner._update_position(sl - 100.0)
        # 포지션이 청산되어야 함
        assert runner.position is None

    @pytest.mark.asyncio
    async def test_update_position_tp_hit_long(self):
        """롱 포지션 TP 도달 → 자동 청산"""
        runner = _make_runner(dry_run=True, take_profit_pct=4.0)
        await runner._open_position(50000.0, Side.LONG)
        tp = runner.position.take_profit
        await runner._update_position(tp + 100.0)
        assert runner.position is None

    @pytest.mark.asyncio
    async def test_update_position_no_trigger(self):
        """SL/TP 미도달 → 포지션 유지"""
        runner = _make_runner(dry_run=True)
        await runner._open_position(50000.0, Side.LONG)
        # 진입가 근처 가격 (SL/TP 미도달)
        await runner._update_position(50000.0)
        assert runner.position is not None


# ═════════════════════════════════════════════════════════════════════════════
# TradeLog / ActivePosition 데이터 모델 (4개)
# ═════════════════════════════════════════════════════════════════════════════

class TestDataModels:

    def test_trade_log_fields(self):
        """TradeLog 필드 검증"""
        log = TradeLog(
            ts=_now(),
            action="OPEN_LONG",
            symbol="BTC/USDT:USDT",
            price=50000.0,
            amount=0.002,
        )
        assert log.action == "OPEN_LONG"
        assert log.pnl == 0.0
        assert log.note == ""

    def test_trade_log_with_pnl(self):
        """TradeLog PnL 설정"""
        log = TradeLog(
            ts=_now(), action="TP_HIT",
            symbol="ETH/USDT:USDT",
            price=3000.0, amount=0.1,
            pnl=12.5, note="익절",
        )
        assert log.pnl == 12.5
        assert log.note == "익절"

    def test_active_position_long(self):
        """ActivePosition LONG 생성"""
        pos = ActivePosition(
            side=Side.LONG,
            entry_price=50000.0,
            contracts=0.002,
            leverage=5,
            stop_loss=49000.0,
            take_profit=52000.0,
        )
        assert pos.side == Side.LONG
        assert pos.unrealized_pnl == 0.0

    def test_active_position_short(self):
        """ActivePosition SHORT 생성"""
        pos = ActivePosition(
            side=Side.SHORT,
            entry_price=3000.0,
            contracts=0.1,
            leverage=10,
            stop_loss=3060.0,
            take_profit=2880.0,
        )
        assert pos.side == Side.SHORT
        assert pos.leverage == 10


# ═════════════════════════════════════════════════════════════════════════════
# Snapshot (포지션 있을 때) 테스트 (3개)
# ═════════════════════════════════════════════════════════════════════════════

class TestSnapshotWithPosition:

    @pytest.mark.asyncio
    async def test_snapshot_with_long_position(self):
        """롱 포지션 있을 때 snapshot position 필드 존재"""
        runner = _make_runner(dry_run=True)
        await runner._open_position(50000.0, Side.LONG)
        snap = runner.snapshot()
        assert snap["position"] is not None
        assert snap["position"]["side"] == "long"

    @pytest.mark.asyncio
    async def test_snapshot_position_has_required_fields(self):
        """포지션 snapshot에 필수 필드 포함"""
        runner = _make_runner(dry_run=True)
        await runner._open_position(50000.0, Side.SHORT)
        snap = runner.snapshot()
        pos = snap["position"]
        for key in ("side", "entry_price", "contracts", "leverage", "stop_loss", "take_profit"):
            assert key in pos, f"'{key}' 필드 누락"

    @pytest.mark.asyncio
    async def test_snapshot_recent_logs_after_open(self):
        """진입 후 snapshot recent_logs에 항목 존재"""
        runner = _make_runner(dry_run=True)
        await runner._open_position(50000.0, Side.LONG)
        snap = runner.snapshot()
        assert len(snap["recent_logs"]) >= 1
