"""
CryptoEngine 단위 테스트
========================
crypto_engine.py 전략 통합 엔진 완전 격리 테스트

커버리지:
  CryptoRiskConfig     - 기본값 / 커스텀
  DailyRiskStats       - 날짜 키 / 통계 누적
  CryptoRiskManager    - approve_investment / record_buy / record_sell
                         release_investment / is_daily_loss_limit_reached / get_status
  StrategyEntry        - 필드 초기화
  CryptoEngine         - 초기화 / add_grid / add_dca / add_volatility
                         stop_strategy / stop_all / get_status / get_strategy
                         리스크 콜백(_make_grid_order_cb / _make_dca_order_cb / _make_vol_order_cb)
                         start (asyncio.gather 경로)
"""
from __future__ import annotations

import asyncio
import sys
import os
from datetime import date
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.engine.crypto_engine import (
    CryptoRiskConfig,
    DailyRiskStats,
    CryptoRiskManager,
    StrategyEntry,
    CryptoEngine,
)
from app.engine.crypto_grid_strategy import GridConfig, GridOrder, GridOrderSide
from app.engine.crypto_dca_strategy import DCAConfig, DCABuyRecord
from app.engine.crypto_volatility_strategy import VolatilityConfig


# ──────────────────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────────────────

def make_grid_config(**kw) -> GridConfig:
    defaults = dict(
        symbol="BTC/USDT",
        upper_price=70_000.0,
        lower_price=60_000.0,
        grid_count=5,
        total_investment=1_000.0,
    )
    defaults.update(kw)
    return GridConfig(**defaults)


def make_dca_config(**kw) -> DCAConfig:
    defaults = dict(
        symbol="ETH/USDT",
        amount_per_buy=100.0,
        interval_hours=1.0,
        total_budget=500.0,
    )
    defaults.update(kw)
    return DCAConfig(**defaults)


def make_vol_config(**kw) -> VolatilityConfig:
    defaults = dict(
        symbol="BTC/USDT",
        k_value=0.5,
        investment_ratio=0.2,
        total_capital=10_000.0,
        take_profit_pct=3.0,
        stop_loss_pct=2.0,
    )
    defaults.update(kw)
    return VolatilityConfig(**defaults)


def make_risk_manager(**kw) -> CryptoRiskManager:
    cfg = CryptoRiskConfig(**kw) if kw else CryptoRiskConfig()
    return CryptoRiskManager(cfg)


# ──────────────────────────────────────────────────────────────────────────────
# CryptoRiskConfig
# ──────────────────────────────────────────────────────────────────────────────

class TestCryptoRiskConfig:
    def test_defaults(self):
        cfg = CryptoRiskConfig()
        assert cfg.max_investment_ratio == 0.8
        assert cfg.daily_loss_limit == 500.0
        assert cfg.per_strategy_limit == 5_000.0
        assert cfg.max_active_strategies == 10
        assert cfg.total_capital == 10_000.0

    def test_custom_values(self):
        cfg = CryptoRiskConfig(
            max_investment_ratio=0.5,
            daily_loss_limit=200.0,
            per_strategy_limit=2_000.0,
            max_active_strategies=5,
            total_capital=50_000.0,
        )
        assert cfg.max_investment_ratio == 0.5
        assert cfg.daily_loss_limit == 200.0
        assert cfg.total_capital == 50_000.0


# ──────────────────────────────────────────────────────────────────────────────
# DailyRiskStats
# ──────────────────────────────────────────────────────────────────────────────

class TestDailyRiskStats:
    def test_default_fields(self):
        d = date.today()
        stats = DailyRiskStats(date=d)
        assert stats.date == d
        assert stats.realized_pnl == 0.0
        assert stats.total_buy_amount == 0.0
        assert stats.total_sell_amount == 0.0
        assert stats.trade_count == 0

    def test_mutate_fields(self):
        stats = DailyRiskStats(date=date.today())
        stats.realized_pnl = -150.0
        stats.trade_count = 5
        assert stats.realized_pnl == -150.0
        assert stats.trade_count == 5


# ──────────────────────────────────────────────────────────────────────────────
# CryptoRiskManager
# ──────────────────────────────────────────────────────────────────────────────

class TestCryptoRiskManagerInit:
    def test_initial_state(self):
        rm = make_risk_manager()
        assert rm.total_invested == 0.0
        assert rm.daily_pnl == 0.0
        assert rm.is_daily_loss_limit_reached is False

    def test_today_stats_auto_create(self):
        rm = make_risk_manager()
        stats = rm._today_stats()
        assert stats.date == date.today()
        # 두 번 호출해도 같은 객체
        assert rm._today_stats() is stats


class TestCryptoRiskManagerApprove:
    def test_approve_normal(self):
        rm = make_risk_manager(total_capital=10_000.0, max_investment_ratio=0.8)
        ok, msg = rm.approve_investment("s1", 1_000.0)
        assert ok is True
        assert msg == "승인"

    def test_reject_total_ratio_exceeded(self):
        rm = make_risk_manager(total_capital=10_000.0, max_investment_ratio=0.8)
        rm.record_buy("s1", 8_000.0)  # 한도 채움
        ok, msg = rm.approve_investment("s2", 100.0)
        assert ok is False
        assert "최대 투자 비율" in msg

    def test_reject_per_strategy_limit(self):
        rm = make_risk_manager(per_strategy_limit=500.0, total_capital=100_000.0)
        rm.record_buy("s1", 500.0)
        ok, msg = rm.approve_investment("s1", 1.0)
        assert ok is False
        assert "전략별 투자 한도" in msg

    def test_reject_daily_loss_limit(self):
        rm = make_risk_manager(daily_loss_limit=500.0, total_capital=100_000.0)
        # 일일 손실 기록으로 한도 초과
        rm._today_stats().realized_pnl = -600.0
        ok, msg = rm.approve_investment("s1", 100.0)
        assert ok is False
        assert "일일 손실 한도" in msg


class TestCryptoRiskManagerRecord:
    def test_record_buy_increases_invested(self):
        rm = make_risk_manager()
        rm.record_buy("s1", 500.0)
        assert rm.total_invested == 500.0
        assert rm._today_stats().trade_count == 1

    def test_record_buy_multiple_strategies(self):
        rm = make_risk_manager()
        rm.record_buy("s1", 300.0)
        rm.record_buy("s2", 200.0)
        assert rm.total_invested == 500.0

    def test_record_sell_updates_pnl(self):
        rm = make_risk_manager(daily_loss_limit=1_000.0)
        rm.record_sell("s1", 100.0, 500.0)
        assert rm.daily_pnl == 100.0

    def test_record_sell_negative_pnl(self):
        rm = make_risk_manager(daily_loss_limit=100.0, total_capital=100_000.0)
        rm.record_sell("s1", -200.0, 500.0)
        assert rm.is_daily_loss_limit_reached is True

    def test_release_investment(self):
        rm = make_risk_manager()
        rm.record_buy("s1", 500.0)
        rm.release_investment("s1", 500.0)
        assert rm.total_invested == 0.0
        assert "s1" not in rm._strategy_investments

    def test_release_partial_investment(self):
        rm = make_risk_manager()
        rm.record_buy("s1", 500.0)
        rm.release_investment("s1", 200.0)
        assert rm.total_invested == 300.0

    def test_release_nonexistent_no_error(self):
        rm = make_risk_manager()
        rm.release_investment("ghost", 100.0)  # 오류 없어야 함
        assert rm.total_invested == 0.0


class TestCryptoRiskManagerStatus:
    def test_get_status_structure(self):
        rm = make_risk_manager(total_capital=20_000.0)
        rm.record_buy("s1", 1_000.0)
        status = rm.get_status()
        assert status["total_capital"] == 20_000.0
        assert status["total_invested"] == 1_000.0
        assert "investment_ratio" in status
        assert "daily" in status
        assert "strategy_investments" in status
        assert status["strategy_investments"]["s1"] == 1_000.0

    def test_investment_ratio_calculation(self):
        rm = make_risk_manager(total_capital=10_000.0)
        rm.record_buy("s1", 2_500.0)
        status = rm.get_status()
        assert abs(status["investment_ratio"] - 0.25) < 1e-9


# ──────────────────────────────────────────────────────────────────────────────
# StrategyEntry
# ──────────────────────────────────────────────────────────────────────────────

class TestStrategyEntry:
    def test_defaults(self):
        entry = StrategyEntry(
            strategy_id="test",
            strategy_type="grid",
            instance=MagicMock(),
        )
        assert entry.task is None
        assert entry.started_at is None
        assert entry.stopped_at is None
        assert entry.is_active is False

    def test_fields(self):
        inst = MagicMock()
        entry = StrategyEntry(
            strategy_id="s1",
            strategy_type="dca",
            instance=inst,
            is_active=True,
        )
        assert entry.strategy_id == "s1"
        assert entry.strategy_type == "dca"
        assert entry.instance is inst
        assert entry.is_active is True


# ──────────────────────────────────────────────────────────────────────────────
# CryptoEngine — 초기화 및 전략 등록
# ──────────────────────────────────────────────────────────────────────────────

class TestCryptoEngineInit:
    def test_default_init(self):
        engine = CryptoEngine()
        assert engine._running is False
        assert engine._start_time is None
        assert len(engine._strategies) == 0

    def test_custom_risk_config(self):
        cfg = CryptoRiskConfig(total_capital=50_000.0)
        engine = CryptoEngine(risk_config=cfg)
        assert engine.risk.config.total_capital == 50_000.0

    def test_callbacks_stored(self):
        pc = MagicMock()
        cc = MagicMock()
        oc = MagicMock()
        engine = CryptoEngine(price_callback=pc, candle_callback=cc, order_callback=oc)
        assert engine._price_callback is pc
        assert engine._candle_callback is cc
        assert engine._order_callback is oc


class TestCryptoEngineAddStrategies:
    def test_add_grid_strategy(self):
        engine = CryptoEngine()
        cfg = make_grid_config()
        inst = engine.add_grid_strategy("btc-grid", cfg)
        assert "btc-grid" in engine._strategies
        entry = engine._strategies["btc-grid"]
        assert entry.strategy_type == "grid"
        assert entry.instance is inst

    def test_add_dca_strategy(self):
        engine = CryptoEngine()
        cfg = make_dca_config()
        inst = engine.add_dca_strategy("eth-dca", cfg)
        assert "eth-dca" in engine._strategies
        assert engine._strategies["eth-dca"].strategy_type == "dca"

    def test_add_volatility_strategy(self):
        engine = CryptoEngine()
        cfg = make_vol_config()
        inst = engine.add_volatility_strategy("btc-vol", cfg)
        assert "btc-vol" in engine._strategies
        assert engine._strategies["btc-vol"].strategy_type == "volatility"

    def test_add_multiple_strategies(self):
        engine = CryptoEngine()
        engine.add_grid_strategy("g1", make_grid_config())
        engine.add_dca_strategy("d1", make_dca_config())
        engine.add_volatility_strategy("v1", make_vol_config())
        assert len(engine._strategies) == 3

    def test_add_grid_with_custom_callback(self):
        engine = CryptoEngine()
        cb = AsyncMock()
        engine.add_grid_strategy("g2", make_grid_config(), order_callback=cb)
        # 커스텀 콜백이 전달되었으므로 인스턴스 정상 생성
        assert "g2" in engine._strategies


# ──────────────────────────────────────────────────────────────────────────────
# CryptoEngine — get_strategy / get_status
# ──────────────────────────────────────────────────────────────────────────────

class TestCryptoEngineQuery:
    def test_get_strategy_existing(self):
        engine = CryptoEngine()
        engine.add_grid_strategy("g1", make_grid_config())
        inst = engine.get_strategy("g1")
        assert inst is not None

    def test_get_strategy_missing_returns_none(self):
        engine = CryptoEngine()
        assert engine.get_strategy("ghost") is None

    def test_get_status_structure(self):
        engine = CryptoEngine()
        engine.add_grid_strategy("g1", make_grid_config())
        status = engine.get_status()
        assert "engine" in status
        assert "risk" in status
        assert "strategies" in status
        assert "g1" in status["strategies"]

    def test_get_status_engine_not_running(self):
        engine = CryptoEngine()
        s = engine.get_status()["engine"]
        assert s["running"] is False
        assert s["start_time"] is None
        assert s["active_strategies"] == 0

    def test_get_status_strategy_types(self):
        engine = CryptoEngine()
        engine.add_grid_strategy("g", make_grid_config())
        engine.add_dca_strategy("d", make_dca_config())
        status = engine.get_status()
        assert status["strategies"]["g"]["type"] == "grid"
        assert status["strategies"]["d"]["type"] == "dca"


# ──────────────────────────────────────────────────────────────────────────────
# CryptoEngine — stop_strategy / stop_all
# ──────────────────────────────────────────────────────────────────────────────

class TestCryptoEngineStop:
    def test_stop_nonexistent_no_crash(self):
        engine = CryptoEngine()
        engine.stop_strategy("ghost")  # 오류 없어야 함

    def test_stop_strategy_calls_instance_stop(self):
        engine = CryptoEngine()
        engine.add_grid_strategy("g1", make_grid_config())
        entry = engine._strategies["g1"]
        entry.instance.stop = MagicMock()
        engine.stop_strategy("g1")
        entry.instance.stop.assert_called_once()

    def test_stop_strategy_cancels_task(self):
        engine = CryptoEngine()
        engine.add_grid_strategy("g1", make_grid_config())
        mock_task = MagicMock()
        mock_task.done.return_value = False
        engine._strategies["g1"].task = mock_task
        # stop 메서드 있어야 호출됨
        engine._strategies["g1"].instance.stop = MagicMock()
        engine.stop_strategy("g1")
        mock_task.cancel.assert_called_once()

    def test_stop_all_stops_running(self):
        engine = CryptoEngine()
        engine._running = True
        engine.add_grid_strategy("g1", make_grid_config())
        engine.add_dca_strategy("d1", make_dca_config())
        for e in engine._strategies.values():
            e.instance.stop = MagicMock()
        engine.stop_all()
        assert engine._running is False


# ──────────────────────────────────────────────────────────────────────────────
# CryptoEngine — 리스크 콜백
# ──────────────────────────────────────────────────────────────────────────────

class TestCryptoEngineRiskCallbacks:
    """_make_*_order_cb 콜백이 리스크 기록을 올바르게 수행하는지 검증"""

    @pytest.mark.asyncio
    async def test_grid_order_cb_buy_records(self):
        engine = CryptoEngine(risk_config=CryptoRiskConfig(total_capital=100_000.0))
        cb = engine._make_grid_order_cb("g1")

        order = MagicMock()
        order.side = MagicMock()
        order.side.value = "buy"
        order.filled_price = 65_000.0
        order.quantity = 0.01  # amount = 650

        await cb(order)
        assert engine.risk.total_invested == pytest.approx(650.0)

    @pytest.mark.asyncio
    async def test_grid_order_cb_sell_records(self):
        engine = CryptoEngine(risk_config=CryptoRiskConfig(total_capital=100_000.0))
        cb = engine._make_grid_order_cb("g1")

        order = MagicMock()
        order.side = MagicMock()
        order.side.value = "sell"
        order.filled_price = 65_000.0
        order.quantity = 0.01

        await cb(order)
        # 매도 기록 → trade_count 증가
        assert engine.risk._today_stats().trade_count == 1

    @pytest.mark.asyncio
    async def test_dca_order_cb_buy_records(self):
        engine = CryptoEngine(risk_config=CryptoRiskConfig(total_capital=100_000.0))
        cb = engine._make_dca_order_cb("d1")

        record = MagicMock(spec=DCABuyRecord)
        record.amount = 200.0

        await cb(record)
        assert engine.risk.total_invested == pytest.approx(200.0)

    @pytest.mark.asyncio
    async def test_vol_order_cb_buy_records(self):
        engine = CryptoEngine(
            risk_config=CryptoRiskConfig(
                total_capital=100_000.0,
                per_strategy_limit=10_000.0,  # 6500 < 10000 승인
            )
        )
        cb = engine._make_vol_order_cb("v1")

        pos = MagicMock()
        pos.quantity = 0.1
        payload = {"side": "BUY", "price": 65_000.0, "position": pos}
        await cb(payload)
        # amount = 65000 * 0.1 = 6500
        assert engine.risk.total_invested == pytest.approx(6_500.0)

    @pytest.mark.asyncio
    async def test_vol_order_cb_sell_records(self):
        engine = CryptoEngine(risk_config=CryptoRiskConfig(total_capital=100_000.0))
        cb = engine._make_vol_order_cb("v1")

        # 먼저 매수 기록
        engine.risk.record_buy("v1", 6_500.0)
        pos = MagicMock()
        pos.quantity = 0.1
        payload = {"side": "SELL", "price": 66_000.0, "position": pos, "pnl": 100.0}
        await cb(payload)
        assert engine.risk.daily_pnl == pytest.approx(100.0)

    @pytest.mark.asyncio
    async def test_vol_order_cb_no_position_skips(self):
        engine = CryptoEngine()
        cb = engine._make_vol_order_cb("v1")
        payload = {"side": "BUY", "price": 65_000.0, "position": None}
        await cb(payload)  # 오류 없어야 함
        assert engine.risk.total_invested == 0.0


# ──────────────────────────────────────────────────────────────────────────────
# CryptoEngine — start (이미 실행 중 / 빈 전략)
# ──────────────────────────────────────────────────────────────────────────────

class TestCryptoEngineStart:
    @pytest.mark.asyncio
    async def test_start_no_strategies_completes(self):
        """전략 없을 때 start() 즉시 완료"""
        engine = CryptoEngine()
        await engine.start()
        assert engine._running is False  # 완료 후 False로 돌아옴

    @pytest.mark.asyncio
    async def test_start_while_running_logs_warning(self):
        """이미 실행 중이면 중복 실행 안 함"""
        engine = CryptoEngine()
        engine._running = True
        # 이미 실행 중이므로 early return
        await engine.start()
        assert engine._running is True  # 원래 상태 유지


# ──────────────────────────────────────────────────────────────────────────────
# 엣지케이스
# ──────────────────────────────────────────────────────────────────────────────

class TestCryptoEngineEdgeCases:
    def test_duplicate_strategy_id_overwrites(self):
        engine = CryptoEngine()
        engine.add_grid_strategy("g1", make_grid_config())
        engine.add_dca_strategy("g1", make_dca_config())
        # 같은 ID로 DCA가 덮어씀
        assert engine._strategies["g1"].strategy_type == "dca"

    def test_risk_manager_daily_loss_warning(self):
        """일일 손실 한도 도달 시 is_daily_loss_limit_reached True"""
        rm = make_risk_manager(daily_loss_limit=100.0)
        rm.record_sell("s1", -150.0, 1_000.0)
        assert rm.is_daily_loss_limit_reached is True

    def test_get_status_with_inactive_strategy(self):
        engine = CryptoEngine()
        engine.add_grid_strategy("g1", make_grid_config())
        status = engine.get_status()
        assert status["engine"]["active_strategies"] == 0

    def test_stop_task_already_done(self):
        """완료된 태스크에 cancel 호출하지 않음"""
        engine = CryptoEngine()
        engine.add_grid_strategy("g1", make_grid_config())
        mock_task = MagicMock()
        mock_task.done.return_value = True
        engine._strategies["g1"].task = mock_task
        engine._strategies["g1"].instance.stop = MagicMock()
        engine.stop_strategy("g1")
        mock_task.cancel.assert_not_called()
