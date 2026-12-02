"""
코인 통합 전략 엔진 (CryptoEngine)
- 그리드 / DCA / 변동성 돌파 전략 동시 실행 관리
- 24/7 독립 스케줄러 (주식 TradingScheduler와 완전 분리)
- 코인 전용 리스크 체크: 최대 투자비율, 일일 손실한도
- 전략별 독립 태스크 → asyncio.gather 병렬 실행
"""

from __future__ import annotations
import asyncio
import logging
from dataclasses import dataclass
from datetime import datetime, timezone, date
from typing import Optional, Callable, Any

from .crypto_grid_strategy import GridStrategy, GridConfig, GridOrder
from .crypto_dca_strategy import DCAStrategy, DCAConfig, DCABuyRecord
from .crypto_volatility_strategy import VolatilityBreakoutStrategy, VolatilityConfig

logger = logging.getLogger(__name__)


# ── 리스크 설정 (코인 전용) ───────────────────────────────────────────────────

@dataclass
class CryptoRiskConfig:
    """코인 전용 리스크 설정"""
    # 전체 자본 대비 최대 투자 비율 (0~1)
    max_investment_ratio: float = 0.8
    # 일일 최대 손실 한도 (USDT)
    daily_loss_limit: float = 500.0
    # 단일 전략 최대 투자금 (USDT)
    per_strategy_limit: float = 5_000.0
    # 동시 활성 전략 수 제한
    max_active_strategies: int = 10
    # 총 운용 자본 (USDT)
    total_capital: float = 10_000.0


@dataclass
class DailyRiskStats:
    """일별 리스크 통계"""
    date: date
    realized_pnl: float = 0.0
    total_buy_amount: float = 0.0
    total_sell_amount: float = 0.0
    trade_count: int = 0


class CryptoRiskManager:
    """코인 전용 리스크 관리"""

    def __init__(self, config: CryptoRiskConfig):
        self.config = config
        self._strategy_investments: dict[str, float] = {}  # strategy_id → invested
        self._daily_stats: dict[date, DailyRiskStats] = {}

    def _today_stats(self) -> DailyRiskStats:
        today = date.today()
        if today not in self._daily_stats:
            self._daily_stats[today] = DailyRiskStats(date=today)
        return self._daily_stats[today]

    @property
    def total_invested(self) -> float:
        return sum(self._strategy_investments.values())

    @property
    def daily_pnl(self) -> float:
        return self._today_stats().realized_pnl

    @property
    def is_daily_loss_limit_reached(self) -> bool:
        return self.daily_pnl <= -abs(self.config.daily_loss_limit)

    def approve_investment(self, strategy_id: str, amount: float) -> tuple[bool, str]:
        """투자 승인 게이트"""
        # 일일 손실 한도 체크
        if self.is_daily_loss_limit_reached:
            return False, f"일일 손실 한도 도달 ({self.daily_pnl:.2f} USDT)"

        # 최대 투자 비율 체크
        max_allowed = self.config.total_capital * self.config.max_investment_ratio
        if self.total_invested + amount > max_allowed:
            return False, (
                f"최대 투자 비율 초과 "
                f"(현재={self.total_invested:.2f} + 신규={amount:.2f} > 한도={max_allowed:.2f})"
            )

        # 전략별 한도 체크
        current = self._strategy_investments.get(strategy_id, 0)
        if current + amount > self.config.per_strategy_limit:
            return False, (
                f"전략별 투자 한도 초과 "
                f"({strategy_id}: {current:.2f} + {amount:.2f} > {self.config.per_strategy_limit:.2f})"
            )

        return True, "승인"

    def record_buy(self, strategy_id: str, amount: float) -> None:
        current = self._strategy_investments.get(strategy_id, 0)
        self._strategy_investments[strategy_id] = current + amount
        stats = self._today_stats()
        stats.total_buy_amount += amount
        stats.trade_count += 1

    def record_sell(self, strategy_id: str, pnl: float, amount: float) -> None:
        stats = self._today_stats()
        stats.realized_pnl += pnl
        stats.total_sell_amount += amount
        stats.trade_count += 1
        if self.is_daily_loss_limit_reached:
            logger.warning(
                f"[CryptoRisk] ⚠️ 일일 손실 한도 도달! "
                f"오늘 손익={self.daily_pnl:.2f} USDT"
            )

    def release_investment(self, strategy_id: str, amount: float) -> None:
        current = self._strategy_investments.get(strategy_id, 0)
        remaining = max(0.0, current - amount)
        if remaining == 0:
            self._strategy_investments.pop(strategy_id, None)
        else:
            self._strategy_investments[strategy_id] = remaining

    def get_status(self) -> dict:
        stats = self._today_stats()
        return {
            "total_capital": self.config.total_capital,
            "total_invested": self.total_invested,
            "investment_ratio": self.total_invested / self.config.total_capital,
            "max_investment_ratio": self.config.max_investment_ratio,
            "daily": {
                "date": str(stats.date),
                "pnl": stats.realized_pnl,
                "loss_limit": -self.config.daily_loss_limit,
                "loss_limit_reached": self.is_daily_loss_limit_reached,
                "trade_count": stats.trade_count,
            },
            "strategy_investments": dict(self._strategy_investments),
        }


# ── 전략 래퍼 ────────────────────────────────────────────────────────────────

@dataclass
class StrategyEntry:
    """등록된 전략 정보"""
    strategy_id: str
    strategy_type: str          # "grid" | "dca" | "volatility"
    instance: Any               # GridStrategy | DCAStrategy | VolatilityBreakoutStrategy
    task: Optional[asyncio.Task] = None
    started_at: Optional[datetime] = None
    stopped_at: Optional[datetime] = None
    is_active: bool = False


# ── 통합 엔진 ────────────────────────────────────────────────────────────────

class CryptoEngine:
    """
    코인 통합 전략 엔진

    여러 전략을 동시에 실행하고, 코인 전용 리스크 관리를 수행한다.
    주식 TradingScheduler와 완전히 분리된 24/7 비동기 스케줄러.
    """

    def __init__(
        self,
        risk_config: Optional[CryptoRiskConfig] = None,
        price_callback: Optional[Callable] = None,
        candle_callback: Optional[Callable] = None,
        order_callback: Optional[Callable] = None,
    ):
        self.risk = CryptoRiskManager(risk_config or CryptoRiskConfig())
        self._price_callback = price_callback
        self._candle_callback = candle_callback
        self._order_callback = order_callback
        self._strategies: dict[str, StrategyEntry] = {}
        self._running = False
        self._start_time: Optional[datetime] = None

        logger.info("[CryptoEngine] 코인 통합 엔진 초기화 완료")

    # ── 전략 등록 ─────────────────────────────────────────────────────────────

    def add_grid_strategy(
        self,
        strategy_id: str,
        config: GridConfig,
        order_callback: Optional[Callable] = None,
    ) -> GridStrategy:
        """그리드 전략 등록"""
        instance = GridStrategy(
            config=config,
            order_callback=order_callback or self._make_grid_order_cb(strategy_id),
        )
        self._strategies[strategy_id] = StrategyEntry(
            strategy_id=strategy_id,
            strategy_type="grid",
            instance=instance,
        )
        logger.info(f"[CryptoEngine] 그리드 전략 등록: {strategy_id} ({config.symbol})")
        return instance

    def add_dca_strategy(
        self,
        strategy_id: str,
        config: DCAConfig,
        order_callback: Optional[Callable] = None,
    ) -> DCAStrategy:
        """DCA 전략 등록"""
        instance = DCAStrategy(
            config=config,
            order_callback=order_callback or self._make_dca_order_cb(strategy_id),
            price_callback=self._price_callback,
        )
        self._strategies[strategy_id] = StrategyEntry(
            strategy_id=strategy_id,
            strategy_type="dca",
            instance=instance,
        )
        logger.info(f"[CryptoEngine] DCA 전략 등록: {strategy_id} ({config.symbol})")
        return instance

    def add_volatility_strategy(
        self,
        strategy_id: str,
        config: VolatilityConfig,
        order_callback: Optional[Callable] = None,
    ) -> VolatilityBreakoutStrategy:
        """변동성 돌파 전략 등록"""
        instance = VolatilityBreakoutStrategy(
            config=config,
            order_callback=order_callback or self._make_vol_order_cb(strategy_id),
            candle_callback=self._candle_callback,
            price_callback=self._price_callback,
        )
        self._strategies[strategy_id] = StrategyEntry(
            strategy_id=strategy_id,
            strategy_type="volatility",
            instance=instance,
        )
        logger.info(f"[CryptoEngine] 변동성 전략 등록: {strategy_id} ({config.symbol})")
        return instance

    # ── 리스크 연동 콜백 ──────────────────────────────────────────────────────

    def _make_grid_order_cb(self, strategy_id: str) -> Callable:
        async def cb(order: GridOrder):
            if order.side.value == "buy":
                amount = order.filled_price * order.quantity
                ok, msg = self.risk.approve_investment(strategy_id, amount)
                if ok:
                    self.risk.record_buy(strategy_id, amount)
                else:
                    logger.warning(f"[CryptoEngine] 그리드 매수 리스크 거부: {msg}")
            else:
                amount = order.filled_price * order.quantity
                # 그리드 매도 시 간략 PnL 기록 (엔진 레벨 통계용)
                self.risk.record_sell(strategy_id, 0, amount)
        return cb

    def _make_dca_order_cb(self, strategy_id: str) -> Callable:
        async def cb(record: DCABuyRecord):
            ok, msg = self.risk.approve_investment(strategy_id, record.amount)
            if ok:
                self.risk.record_buy(strategy_id, record.amount)
            else:
                logger.warning(f"[CryptoEngine] DCA 매수 리스크 거부: {msg}")
        return cb

    def _make_vol_order_cb(self, strategy_id: str) -> Callable:
        async def cb(payload: dict):
            side = payload.get("side")
            price = payload.get("price", 0)
            pos = payload.get("position")
            if not pos:
                return
            amount = price * pos.quantity
            if side == "BUY":
                ok, msg = self.risk.approve_investment(strategy_id, amount)
                if ok:
                    self.risk.record_buy(strategy_id, amount)
                else:
                    logger.warning(f"[CryptoEngine] 변동성 매수 리스크 거부: {msg}")
            elif side == "SELL":
                pnl = payload.get("pnl", 0)
                self.risk.record_sell(strategy_id, pnl, amount)
                self.risk.release_investment(strategy_id, amount)
        return cb

    # ── 엔진 시작/정지 ────────────────────────────────────────────────────────

    async def start(self) -> None:
        """모든 등록 전략 동시 실행 (24/7)"""
        if self._running:
            logger.warning("[CryptoEngine] 이미 실행 중")
            return

        self._running = True
        self._start_time = datetime.now(timezone.utc)
        active_count = len(self._strategies)
        logger.info(f"[CryptoEngine] ▶ 코인 엔진 시작 | 전략={active_count}개")

        tasks = []
        for sid, entry in self._strategies.items():
            entry.started_at = datetime.now(timezone.utc)
            entry.is_active = True
            task = asyncio.create_task(
                self._run_strategy(entry),
                name=f"crypto-{sid}",
            )
            entry.task = task
            tasks.append(task)

        if tasks:
            try:
                await asyncio.gather(*tasks, return_exceptions=True)
            except Exception as e:
                logger.error(f"[CryptoEngine] 전략 실행 오류: {e}", exc_info=True)

        self._running = False
        logger.info("[CryptoEngine] ■ 코인 엔진 종료")

    async def _run_strategy(self, entry: StrategyEntry) -> None:
        """단일 전략 실행 래퍼"""
        sid = entry.strategy_id
        try:
            inst = entry.instance
            if isinstance(inst, GridStrategy):
                if self._price_callback:
                    await inst.run(self._price_callback)
                else:
                    logger.warning(f"[CryptoEngine] {sid}: 가격 콜백 없음 (그리드 스킵)")
            elif isinstance(inst, DCAStrategy):
                await inst.run()
            elif isinstance(inst, VolatilityBreakoutStrategy):
                await inst.run()
        except asyncio.CancelledError:
            logger.info(f"[CryptoEngine] {sid} 태스크 취소됨")
        except Exception as e:
            logger.error(f"[CryptoEngine] {sid} 전략 오류: {e}", exc_info=True)
        finally:
            entry.is_active = False
            entry.stopped_at = datetime.now(timezone.utc)

    def stop_strategy(self, strategy_id: str) -> None:
        """특정 전략 정지"""
        entry = self._strategies.get(strategy_id)
        if not entry:
            logger.warning(f"[CryptoEngine] 전략 없음: {strategy_id}")
            return
        if hasattr(entry.instance, "stop"):
            entry.instance.stop()
        if entry.task and not entry.task.done():
            entry.task.cancel()
        logger.info(f"[CryptoEngine] {strategy_id} 정지 요청")

    def stop_all(self) -> None:
        """전체 전략 정지"""
        for sid in list(self._strategies.keys()):
            self.stop_strategy(sid)
        self._running = False
        logger.info("[CryptoEngine] 전체 전략 정지 요청")

    # ── 상태 조회 ─────────────────────────────────────────────────────────────

    def get_status(self) -> dict:
        strategies_status = {}
        for sid, entry in self._strategies.items():
            inst = entry.instance
            try:
                s = inst.get_status() if hasattr(inst, "get_status") else {}
            except Exception:
                s = {}
            strategies_status[sid] = {
                "type": entry.strategy_type,
                "is_active": entry.is_active,
                "started_at": entry.started_at.isoformat() if entry.started_at else None,
                "stopped_at": entry.stopped_at.isoformat() if entry.stopped_at else None,
                "detail": s,
            }

        return {
            "engine": {
                "running": self._running,
                "start_time": self._start_time.isoformat() if self._start_time else None,
                "active_strategies": sum(1 for e in self._strategies.values() if e.is_active),
                "total_strategies": len(self._strategies),
            },
            "risk": self.risk.get_status(),
            "strategies": strategies_status,
        }

    def get_strategy(self, strategy_id: str) -> Optional[Any]:
        """전략 인스턴스 반환"""
        entry = self._strategies.get(strategy_id)
        return entry.instance if entry else None


# ── 간단 테스트 ───────────────────────────────────────────────────────────────
if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)

    # Mock 콜백
    price_store = {
        "BTC/USDT": 65000.0,
        "ETH/USDT": 3200.0,
    }

    def mock_price(symbol: str) -> float:
        import random
        base = price_store.get(symbol, 1000)
        return base * (1 + random.uniform(-0.005, 0.005))

    engine = CryptoEngine(
        risk_config=CryptoRiskConfig(
            total_capital=20_000,
            max_investment_ratio=0.8,
            daily_loss_limit=500,
            per_strategy_limit=5_000,
        ),
        price_callback=mock_price,
    )

    # 그리드 전략 등록
    engine.add_grid_strategy(
        "btc-grid-1",
        GridConfig(
            symbol="BTC/USDT",
            upper_price=70_000,
            lower_price=60_000,
            grid_count=10,
            total_investment=2_000,
        ),
    )

    # DCA 전략 등록
    engine.add_dca_strategy(
        "eth-dca-1",
        DCAConfig(
            symbol="ETH/USDT",
            amount_per_buy=100,
            interval_hours=0.001,  # 테스트용 빠른 주기
            total_budget=500,
        ),
    )

    # 변동성 돌파 전략 등록
    engine.add_volatility_strategy(
        "btc-vol-1",
        VolatilityConfig(
            symbol="BTC/USDT",
            k_value=0.5,
            investment_ratio=0.2,
            total_capital=20_000,
            take_profit_pct=3.0,
            stop_loss_pct=2.0,
        ),
    )

    print("엔진 상태 (시작 전):", engine.get_status()["engine"])

    async def demo():
        # 짧은 테스트 실행
        task = asyncio.create_task(engine.start())
        await asyncio.sleep(3)
        engine.stop_all()
        await asyncio.sleep(0.5)
        task.cancel()
        print("\n엔진 최종 상태:", engine.get_status()["engine"])
        print("리스크 상태:", engine.get_status()["risk"])

    asyncio.run(demo())
