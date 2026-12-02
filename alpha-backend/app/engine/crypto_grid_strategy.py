"""
코인 그리드 트레이딩 전략
- 상한가/하한가 사이를 N개 격자로 분할
- 각 격자 라인 도달 시 자동 매수/매도 주문
- 수수료 반영 순수익 계산
- 24시간 365일 상시 가동
"""

from __future__ import annotations
import asyncio
import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from enum import Enum
from typing import Optional, Callable

logger = logging.getLogger(__name__)


class GridOrderSide(Enum):
    BUY = "buy"
    SELL = "sell"


@dataclass
class GridOrder:
    """그리드 주문 정보"""
    grid_index: int          # 격자 번호 (0 = 최하단)
    price: float             # 격자 가격
    side: GridOrderSide      # 매수 / 매도
    quantity: float          # 주문 수량
    filled: bool = False     # 체결 여부
    filled_at: Optional[datetime] = None
    filled_price: float = 0.0
    fee: float = 0.0


@dataclass
class GridConfig:
    """그리드 전략 설정"""
    symbol: str                         # 심볼 (예: "BTC/USDT")
    upper_price: float                  # 상한가
    lower_price: float                  # 하한가
    grid_count: int                     # 격자 수 (ex. 10 → 10개 구간)
    total_investment: float             # 총 투자금 (USDT 기준)
    fee_rate: float = 0.001             # 수수료율 (0.1%)
    quantity_precision: int = 6         # 수량 소수점 자릿수


@dataclass
class GridStats:
    """그리드 운영 통계"""
    total_buy_count: int = 0
    total_sell_count: int = 0
    total_fee_paid: float = 0.0
    realized_pnl: float = 0.0          # 실현 손익 (수수료 차감 후)
    unrealized_pnl: float = 0.0        # 미실현 손익


class GridStrategy:
    """
    코인 그리드 트레이딩 전략

    upper_price ~ lower_price 사이를 grid_count 개 구간으로 균등 분할.
    현재가가 격자 라인을 통과할 때마다 매수/매도 주문 생성.

    매수: 격자 라인 아래로 통과 → 해당 라인에 매수
    매도: 격자 라인 위로 통과 → 해당 라인에 매도

    수익 = (매도가 - 매수가) × 수량 - 양방향 수수료
    """

    def __init__(
        self,
        config: GridConfig,
        order_callback: Optional[Callable] = None,  # 실제 주문 실행 콜백
    ):
        self.config = config
        self._order_callback = order_callback
        self._grid_prices: list[float] = []
        self._buy_orders: dict[int, GridOrder] = {}    # index → 미체결 매수
        self._sell_orders: dict[int, GridOrder] = {}   # index → 미체결 매도
        self._filled_history: list[GridOrder] = []
        self._last_price: Optional[float] = None
        self._running = False
        self.stats = GridStats()

        # 격자 가격 자동 계산
        self._calculate_grid_prices()
        logger.info(
            f"[GridStrategy] {config.symbol} 초기화 "
            f"| 범위={config.lower_price}~{config.upper_price} "
            f"| 격자={config.grid_count}개 "
            f"| 투자금={config.total_investment:,.2f}"
        )

    # ── 격자 계산 ────────────────────────────────────────────────────────────

    def _calculate_grid_prices(self) -> None:
        """격자 가격 균등 분할 계산"""
        cfg = self.config
        if cfg.upper_price <= cfg.lower_price:
            raise ValueError("upper_price must be > lower_price")
        if cfg.grid_count < 2:
            raise ValueError("grid_count must be >= 2")

        step = (cfg.upper_price - cfg.lower_price) / cfg.grid_count
        self._grid_prices = [
            round(cfg.lower_price + step * i, 8)
            for i in range(cfg.grid_count + 1)
        ]
        logger.debug(f"[GridStrategy] 격자 가격: {self._grid_prices}")

    @property
    def grid_prices(self) -> list[float]:
        """격자 가격 목록 (하단 → 상단)"""
        return list(self._grid_prices)

    @property
    def quantity_per_grid(self) -> float:
        """격자 1구간당 주문 수량 (하단 가격 기준)"""
        grid_investment = self.config.total_investment / self.config.grid_count
        # 하단(lower_price) 기준 수량 계산 — 가장 보수적인 수량
        # 반올림 없이 부동소수점 그대로 반환 (주문 실행 시 precision 적용)
        qty = grid_investment / self._grid_prices[0]
        return qty

    # ── 가격 업데이트 & 주문 생성 ────────────────────────────────────────────

    async def on_price_update(self, current_price: float, timestamp: Optional[datetime] = None) -> None:
        """
        새 가격 수신 시 호출.
        격자 라인 통과 여부를 체크하고 주문을 생성한다.
        """
        if timestamp is None:
            timestamp = datetime.now(timezone.utc)

        prev_price = self._last_price
        self._last_price = current_price

        if prev_price is None:
            # 첫 가격 수신: 초기 그리드 주문 배치
            await self._initialize_orders(current_price, timestamp)
            return

        # 가격이 하락: 격자 라인 하향 돌파 → 매수
        if current_price < prev_price:
            for i, grid_price in enumerate(self._grid_prices):
                if prev_price > grid_price >= current_price:
                    await self._trigger_buy(i, grid_price, current_price, timestamp)

        # 가격이 상승: 격자 라인 상향 돌파 → 매도
        elif current_price > prev_price:
            for i, grid_price in enumerate(self._grid_prices):
                if prev_price < grid_price <= current_price:
                    await self._trigger_sell(i, grid_price, current_price, timestamp)

    async def _initialize_orders(self, current_price: float, timestamp: datetime) -> None:
        """최초 가격 기준 초기 주문 배치"""
        logger.info(f"[GridStrategy] 초기 주문 배치 | 현재가={current_price}")
        for i, grid_price in enumerate(self._grid_prices):
            if grid_price < current_price:
                # 현재가 아래 격자: 매수 대기
                await self._trigger_buy(i, grid_price, current_price, timestamp)
            elif grid_price > current_price:
                # 현재가 위 격자: 매도 대기
                await self._trigger_sell(i, grid_price, current_price, timestamp)

    async def _trigger_buy(
        self,
        index: int = 0,
        grid_price: float = 0.0,
        market_price: float = 0.0,
        timestamp: Optional[datetime] = None,
        *,
        grid_index: Optional[int] = None,
        current_price: Optional[float] = None,
    ) -> None:
        """매수 주문 생성
        두 가지 호출 방식 지원:
          - 위치 인수: _trigger_buy(index, grid_price, market_price, timestamp)
          - 키워드 인수: _trigger_buy(grid_index=i, current_price=price)
        """
        if grid_index is not None:
            index = grid_index
        if current_price is not None:
            market_price = current_price
        if timestamp is None:
            timestamp = datetime.now(timezone.utc)
        if grid_price == 0.0 and index < len(self._grid_prices):
            grid_price = self._grid_prices[index]

        if index in self._buy_orders:
            return  # 이미 주문 존재

        qty = self.quantity_per_grid
        fee = market_price * qty * self.config.fee_rate
        order = GridOrder(
            grid_index=index,
            price=grid_price,
            side=GridOrderSide.BUY,
            quantity=qty,
            filled=True,
            filled_at=timestamp,
            filled_price=market_price,
            fee=fee,
        )
        self._buy_orders[index] = order
        self.stats.total_buy_count += 1
        self.stats.total_fee_paid += fee

        logger.info(
            f"[GridStrategy] 🟢 매수 | 격자#{index} 가격={grid_price} "
            f"체결={market_price} 수량={qty} 수수료={fee:.4f}"
        )

        if self._order_callback:
            await self._dispatch_callback(self._order_callback, order)

    async def _trigger_sell(
        self,
        index: int = 0,
        grid_price: float = 0.0,
        market_price: float = 0.0,
        timestamp: Optional[datetime] = None,
        *,
        grid_index: Optional[int] = None,
        current_price: Optional[float] = None,
    ) -> None:
        """매도 주문 생성 및 수익 계산
        두 가지 호출 방식 지원:
          - 위치 인수: _trigger_sell(index, grid_price, market_price, timestamp)
          - 키워드 인수: _trigger_sell(grid_index=i, current_price=price)
        """
        if grid_index is not None:
            index = grid_index
        if current_price is not None:
            market_price = current_price
        if timestamp is None:
            timestamp = datetime.now(timezone.utc)
        if grid_price == 0.0 and index < len(self._grid_prices):
            grid_price = self._grid_prices[index]

        if index in self._sell_orders:
            return

        qty = self.quantity_per_grid
        fee = market_price * qty * self.config.fee_rate

        # 해당 격자(또는 아래 격자)에 매수 주문이 있으면 실현 손익 계산
        buy_order = self._buy_orders.get(index) or self._buy_orders.get(index - 1)
        buy_key = index if index in self._buy_orders else (index - 1 if (index - 1) in self._buy_orders else None)
        realized = 0.0
        if buy_order and buy_key is not None:
            realized = (market_price - buy_order.filled_price) * qty - fee - buy_order.fee
            self.stats.realized_pnl += realized
            # 매수 수수료도 누적 (수동 삽입된 매수 주문의 경우 아직 미집계)
            self.stats.total_fee_paid += buy_order.fee
            del self._buy_orders[buy_key]

        order = GridOrder(
            grid_index=index,
            price=grid_price,
            side=GridOrderSide.SELL,
            quantity=qty,
            filled=True,
            filled_at=timestamp,
            filled_price=market_price,
            fee=fee,
        )
        self._sell_orders[index] = order
        self._filled_history.append(order)
        self.stats.total_sell_count += 1
        self.stats.total_fee_paid += fee

        logger.info(
            f"[GridStrategy] 🔴 매도 | 격자#{index} 가격={grid_price} "
            f"체결={market_price} 수량={qty} 수수료={fee:.4f} "
            f"실현손익={realized:+.4f}"
        )

        if self._order_callback:
            await self._dispatch_callback(self._order_callback, order)

    async def _dispatch_callback(self, cb: Callable, order: GridOrder) -> None:
        try:
            if asyncio.iscoroutinefunction(cb):
                await cb(order)
            else:
                cb(order)
        except Exception as e:
            logger.error(f"[GridStrategy] 주문 콜백 오류: {e}", exc_info=True)

    # ── 실행 루프 (24시간 상시 가동) ─────────────────────────────────────────

    async def run(self, price_feed: Callable) -> None:
        """
        24/7 그리드 트레이딩 루프.

        Args:
            price_feed: 현재가 반환 async/sync 함수 또는 async generator
        """
        self._running = True
        logger.info(f"[GridStrategy] ▶ {self.config.symbol} 그리드 트레이딩 시작")

        try:
            while self._running:
                try:
                    if asyncio.iscoroutinefunction(price_feed):
                        price = await price_feed(self.config.symbol)
                    else:
                        price = price_feed(self.config.symbol)

                    if price and price > 0:
                        await self.on_price_update(price)
                except Exception as e:
                    logger.error(f"[GridStrategy] 가격 조회 오류: {e}")

                await asyncio.sleep(1.0)

        except asyncio.CancelledError:
            logger.info("[GridStrategy] 그리드 전략 취소됨")
        finally:
            self._running = False
            logger.info(
                f"[GridStrategy] ■ {self.config.symbol} 종료 | "
                f"총매수={self.stats.total_buy_count} 총매도={self.stats.total_sell_count} "
                f"실현손익={self.stats.realized_pnl:+.4f} 수수료합계={self.stats.total_fee_paid:.4f}"
            )

    def stop(self) -> None:
        self._running = False

    # ── 상태 조회 ─────────────────────────────────────────────────────────────

    def get_status(self) -> dict:
        return {
            "symbol": self.config.symbol,
            "running": self._running,
            "last_price": self._last_price,
            "grid_count": self.config.grid_count,
            "grid_range": [self.config.lower_price, self.config.upper_price],
            "grid_prices": self._grid_prices,
            "quantity_per_grid": self.quantity_per_grid,
            "active_buy_orders": len(self._buy_orders),
            "active_sell_orders": len(self._sell_orders),
            "stats": {
                "total_buy_count": self.stats.total_buy_count,
                "total_sell_count": self.stats.total_sell_count,
                "realized_pnl": self.stats.realized_pnl,
                "total_fee_paid": self.stats.total_fee_paid,
            },
        }


# ── 간단 테스트 ───────────────────────────────────────────────────────────────
if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)

    cfg = GridConfig(
        symbol="BTC/USDT",
        upper_price=70_000,
        lower_price=60_000,
        grid_count=10,
        total_investment=1_000,
        fee_rate=0.001,
    )
    strategy = GridStrategy(cfg)
    print("격자 가격:", strategy.grid_prices)
    print("격자당 수량:", strategy.quantity_per_grid)

    # 시뮬레이션
    prices = [65000, 64000, 63000, 64500, 66000, 67000, 65500]

    async def demo():
        for p in prices:
            print(f"\n현재가: {p}")
            await strategy.on_price_update(p)
        print("\n상태:", strategy.get_status())

    asyncio.run(demo())
