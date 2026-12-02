"""
코인 DCA (Dollar-Cost Averaging) 적립식 매수 전략
- 설정 주기마다 시장가 매수
- 평균매입가 자동 추적
- 총 예산 소진 시 자동 종료
"""

from __future__ import annotations
import asyncio
import logging
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Optional, Callable

logger = logging.getLogger(__name__)


@dataclass
class DCAConfig:
    """DCA 전략 설정"""
    symbol: str                         # 심볼 (예: "ETH/USDT")
    amount_per_buy: float               # 1회 매수 금액 (USDT)
    interval_hours: float               # 매수 주기 (시간)
    total_budget: float                 # 총 예산 (USDT)
    fee_rate: float = 0.001             # 수수료율
    quantity_precision: int = 6         # 수량 소수점 자릿수
    stop_loss_pct: Optional[float] = None   # 손절 기준 % (None=비활성)
    take_profit_pct: Optional[float] = None # 익절 기준 % (None=비활성)


@dataclass
class DCABuyRecord:
    """DCA 매수 기록"""
    order_no: int
    timestamp: datetime
    price: float
    quantity: float
    amount: float
    fee: float


@dataclass
class DCAStats:
    """DCA 통계"""
    total_buy_count: int = 0
    total_invested: float = 0.0         # 수수료 포함 총 투입금
    total_quantity: float = 0.0         # 총 보유 수량
    average_buy_price: float = 0.0      # 평균매입가
    total_fee_paid: float = 0.0
    last_buy_at: Optional[datetime] = None
    next_buy_at: Optional[datetime] = None
    realized_pnl: float = 0.0
    is_completed: bool = False          # 예산 소진 여부
    remaining_budget: float = 0.0       # 남은 예산 (캐시)
    buy_count_remaining: int = 0        # 남은 매수 횟수 (캐시)


class DCAStrategy:
    """
    DCA 적립식 매수 전략

    interval_hours 마다 amount_per_buy 만큼 시장가 매수.
    total_budget 소진 또는 외부 stop() 호출 시 종료.

    평균매입가 = 총투입금 / 총보유수량 (수수료 포함)
    """

    def __init__(
        self,
        config: DCAConfig,
        order_callback: Optional[Callable] = None,
        price_callback: Optional[Callable] = None,
    ):
        self.config = config
        self._order_callback = order_callback   # 매수 주문 실행 콜백
        self._price_callback = price_callback   # 현재가 조회 콜백
        self._buy_records: list[DCABuyRecord] = []
        self._running = False
        self.stats = DCAStats()
        # 초기 캐시 동기화
        self._sync_stats_cache()

        logger.info(
            f"[DCAStrategy] {config.symbol} 초기화 "
            f"| 1회매수={config.amount_per_buy} "
            f"| 주기={config.interval_hours}h "
            f"| 총예산={config.total_budget}"
        )

    # ── 캐시 동기화 ──────────────────────────────────────────────────────────

    def _sync_stats_cache(self) -> None:
        """stats 캐시 필드 동기화 (remaining_budget, buy_count_remaining)"""
        self.stats.remaining_budget = self.remaining_budget
        self.stats.buy_count_remaining = self.buy_count_remaining

    # ── 평균매입가 계산 ───────────────────────────────────────────────────────

    def _recalculate_average(self) -> None:
        """평균매입가 재계산"""
        if self.stats.total_quantity <= 0:
            self.stats.average_buy_price = 0.0
            return
        self.stats.average_buy_price = self.stats.total_invested / self.stats.total_quantity

    @property
    def remaining_budget(self) -> float:
        """남은 예산"""
        return max(0.0, self.config.total_budget - self.stats.total_invested)

    @property
    def buy_count_remaining(self) -> int:
        """남은 매수 횟수"""
        if self.config.amount_per_buy <= 0:
            return 0
        return int(self.remaining_budget / self.config.amount_per_buy)

    # ── 매수 실행 ─────────────────────────────────────────────────────────────

    async def execute_buy(self, current_price: Optional[float] = None) -> Optional[DCABuyRecord]:
        """
        1회 DCA 매수 실행.

        Args:
            current_price: 현재 시장가 (None이면 price_callback으로 조회)

        Returns:
            DCABuyRecord or None (예산 부족 등)
        """
        # 예산 체크
        if self.remaining_budget < self.config.amount_per_buy * 0.99:
            logger.warning(
                f"[DCAStrategy] 잔여 예산 부족 "
                f"(남은예산={self.remaining_budget:.2f} / 1회매수={self.config.amount_per_buy})"
            )
            self.stats.is_completed = True
            return None

        # 현재가 조회
        if current_price is None:
            if self._price_callback:
                try:
                    if asyncio.iscoroutinefunction(self._price_callback):
                        current_price = await self._price_callback(self.config.symbol)
                    else:
                        current_price = self._price_callback(self.config.symbol)
                except Exception as e:
                    logger.error(f"[DCAStrategy] 가격 조회 실패: {e}")
                    return None
            else:
                logger.error("[DCAStrategy] 현재가 정보 없음 (price_callback 없음)")
                return None

        if not current_price or current_price <= 0:
            logger.error(f"[DCAStrategy] 유효하지 않은 가격: {current_price}")
            return None

        # 수량 계산
        amount = min(self.config.amount_per_buy, self.remaining_budget)
        fee = amount * self.config.fee_rate
        net_amount = amount - fee
        quantity = round(net_amount / current_price, self.config.quantity_precision)

        if quantity <= 0:
            logger.error(f"[DCAStrategy] 수량 계산 오류: {quantity}")
            return None

        # 매수 기록
        now = datetime.now(timezone.utc)
        record = DCABuyRecord(
            order_no=self.stats.total_buy_count + 1,
            timestamp=now,
            price=current_price,
            quantity=quantity,
            amount=amount,
            fee=fee,
        )
        self._buy_records.append(record)

        # 통계 업데이트
        self.stats.total_buy_count += 1
        self.stats.total_invested += amount
        self.stats.total_quantity += quantity
        self.stats.total_fee_paid += fee
        self.stats.last_buy_at = now
        self.stats.next_buy_at = now + timedelta(hours=self.config.interval_hours)
        self._recalculate_average()
        self._sync_stats_cache()

        logger.info(
            f"[DCAStrategy] 🟢 #{record.order_no} 매수 | "
            f"가격={current_price:,.4f} 수량={quantity} 금액={amount:.2f} "
            f"수수료={fee:.4f} | 평균매입가={self.stats.average_buy_price:,.4f} "
            f"| 잔여예산={self.remaining_budget:.2f}"
        )

        # 주문 콜백
        if self._order_callback:
            try:
                if asyncio.iscoroutinefunction(self._order_callback):
                    await self._order_callback(record)
                else:
                    self._order_callback(record)
            except Exception as e:
                logger.error(f"[DCAStrategy] 주문 콜백 오류: {e}")

        # 예산 소진 체크
        if self.remaining_budget < self.config.amount_per_buy * 0.99:
            logger.info(f"[DCAStrategy] 총 예산 소진 완료 ({self.stats.total_invested:.2f})")
            self.stats.is_completed = True
            self._sync_stats_cache()

        return record

    # ── 익절/손절 체크 ────────────────────────────────────────────────────────

    def check_exit_conditions(self, current_price: float) -> tuple[bool, str]:
        """
        익절/손절 조건 체크.

        Returns:
            (should_exit: bool, reason: str)
        """
        if self.stats.total_quantity <= 0 or self.stats.average_buy_price <= 0:
            return False, ""

        pnl_pct = (current_price - self.stats.average_buy_price) / self.stats.average_buy_price * 100

        if self.config.take_profit_pct and pnl_pct >= self.config.take_profit_pct:
            return True, f"익절 {pnl_pct:.2f}% >= {self.config.take_profit_pct}%"

        if self.config.stop_loss_pct and pnl_pct <= -abs(self.config.stop_loss_pct):
            return True, f"손절 {pnl_pct:.2f}% <= -{self.config.stop_loss_pct}%"

        return False, ""

    def calculate_unrealized_pnl(self, current_price: float) -> float:
        """미실현 손익 계산"""
        if self.stats.total_quantity <= 0:
            return 0.0
        current_value = current_price * self.stats.total_quantity
        return current_value - self.stats.total_invested

    # ── 메인 루프 ─────────────────────────────────────────────────────────────

    async def run(self) -> None:
        """
        DCA 전략 메인 루프.
        interval_hours 마다 매수 실행.
        예산 소진 또는 stop() 호출 시 종료.
        """
        self._running = True
        logger.info(
            f"[DCAStrategy] ▶ {self.config.symbol} DCA 시작 "
            f"| 주기={self.config.interval_hours}h "
            f"| 예산={self.config.total_budget}"
        )

        # 첫 매수 즉시 실행
        await self.execute_buy()

        try:
            while self._running and not self.stats.is_completed:
                interval_sec = self.config.interval_hours * 3600
                logger.info(
                    f"[DCAStrategy] 다음 매수까지 {self.config.interval_hours}시간 대기 "
                    f"(잔여예산={self.remaining_budget:.2f})"
                )
                await asyncio.sleep(interval_sec)

                if not self._running:
                    break

                await self.execute_buy()

        except asyncio.CancelledError:
            logger.info("[DCAStrategy] DCA 전략 취소됨")
        finally:
            self._running = False
            logger.info(
                f"[DCAStrategy] ■ {self.config.symbol} 종료 | "
                f"총매수={self.stats.total_buy_count}회 "
                f"총투입={self.stats.total_invested:.2f} "
                f"평균매입가={self.stats.average_buy_price:.4f} "
                f"수수료합계={self.stats.total_fee_paid:.4f}"
            )

    def stop(self) -> None:
        self._running = False

    # ── 상태 조회 ─────────────────────────────────────────────────────────────

    def get_status(self) -> dict:
        return {
            "symbol": self.config.symbol,
            "running": self._running,
            "config": {
                "amount_per_buy": self.config.amount_per_buy,
                "interval_hours": self.config.interval_hours,
                "total_budget": self.config.total_budget,
                "fee_rate": self.config.fee_rate,
                "stop_loss_pct": self.config.stop_loss_pct,
                "take_profit_pct": self.config.take_profit_pct,
            },
            "stats": {
                "total_buy_count": self.stats.total_buy_count,
                "total_invested": self.stats.total_invested,
                "total_quantity": self.stats.total_quantity,
                "average_buy_price": self.stats.average_buy_price,
                "remaining_budget": self.remaining_budget,
                "total_fee_paid": self.stats.total_fee_paid,
                "last_buy_at": self.stats.last_buy_at.isoformat() if self.stats.last_buy_at else None,
                "next_buy_at": self.stats.next_buy_at.isoformat() if self.stats.next_buy_at else None,
                "is_completed": self.stats.is_completed,
            },
            "buy_history": [
                {
                    "order_no": r.order_no,
                    "timestamp": r.timestamp.isoformat(),
                    "price": r.price,
                    "quantity": r.quantity,
                    "amount": r.amount,
                    "fee": r.fee,
                }
                for r in self._buy_records
            ],
        }


# ── 간단 테스트 ───────────────────────────────────────────────────────────────
if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)

    cfg = DCAConfig(
        symbol="ETH/USDT",
        amount_per_buy=100,
        interval_hours=24,
        total_budget=1000,
        fee_rate=0.001,
        take_profit_pct=10.0,
        stop_loss_pct=15.0,
    )

    prices = [3000, 2900, 2800, 3100, 3200]
    buy_idx = 0

    def mock_price(symbol):
        global buy_idx
        p = prices[buy_idx % len(prices)]
        buy_idx += 1
        return p

    async def demo():
        strategy = DCAStrategy(cfg, price_callback=mock_price)
        for _ in range(5):
            await strategy.execute_buy()

        current = 3200
        unrealized = strategy.calculate_unrealized_pnl(current)
        exit_flag, reason = strategy.check_exit_conditions(current)
        print(f"\n미실현손익: {unrealized:.2f} | 종료조건: {exit_flag} - {reason}")
        print("\n상태:", strategy.get_status()["stats"])

    asyncio.run(demo())
