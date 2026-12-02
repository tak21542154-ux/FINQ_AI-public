"""
코인 변동성 돌파 전략 (Larry Williams' Volatility Breakout)
- 전일 고가-저가 범위의 K% 돌파 시 매수
- 다음날 시가에 매도 (또는 목표수익률 도달 시 즉시 매도)
- 24시간 코인 시장 기준: 매일 00:00 UTC 캔들 기준
"""

from __future__ import annotations
import asyncio
import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Optional, Callable

logger = logging.getLogger(__name__)


@dataclass
class VolatilityConfig:
    """변동성 돌파 전략 설정"""
    symbol: str                         # 심볼 (예: "BTC/USDT")
    k_value: float = 0.5                # 돌파 계수 (기본 0.5)
    investment_ratio: float = 0.3       # 총 자산 대비 투자 비율 (0~1)
    total_capital: float = 10_000.0     # 운용 총 자본 (USDT)
    fee_rate: float = 0.001             # 수수료율
    take_profit_pct: Optional[float] = 3.0    # 목표 수익률 % (None=비활성)
    stop_loss_pct: Optional[float] = 2.0      # 손절 기준 % (None=비활성)
    candle_interval: str = "1d"         # 캔들 단위 (코인은 1d 기준)


@dataclass
class DailyCandle:
    """일봉 데이터"""
    date: str               # YYYY-MM-DD
    open: float
    high: float
    low: float
    close: float
    volume: float = 0.0

    @property
    def range(self) -> float:
        """고저 범위"""
        return self.high - self.low


@dataclass
class VolatilityPosition:
    """현재 보유 포지션"""
    symbol: str
    entry_price: float
    quantity: float
    entry_at: datetime
    target_price: Optional[float]       # 목표가
    stop_price: Optional[float]         # 손절가
    breakout_price: float               # 돌파 기준가
    fee_paid: float = 0.0


@dataclass
class VolatilityStats:
    """전략 통계"""
    total_trades: int = 0
    win_trades: int = 0
    loss_trades: int = 0
    total_pnl: float = 0.0
    total_fee_paid: float = 0.0
    last_signal_date: Optional[str] = None
    current_position: Optional[VolatilityPosition] = None


class VolatilityBreakoutStrategy:
    """
    변동성 돌파 전략

    매수 조건:
        당일 시가 + (전일 고가 - 전일 저가) × K ≤ 현재가

    매도 조건 (우선순위 순):
        1. 목표 수익률 도달 시 즉시 매도
        2. 손절 기준 도달 시 즉시 매도
        3. 다음날 00:00 UTC 시가 매도 (일봉 기준)
    """

    def __init__(
        self,
        config: VolatilityConfig,
        order_callback: Optional[Callable] = None,
        candle_callback: Optional[Callable] = None,
        price_callback: Optional[Callable] = None,
    ):
        self.config = config
        self._order_callback = order_callback   # 매수/매도 주문 실행 콜백
        self._candle_callback = candle_callback # 일봉 데이터 조회 콜백
        self._price_callback = price_callback   # 현재가 조회 콜백
        self._prev_candle: Optional[DailyCandle] = None
        self._today_open: Optional[float] = None
        self._breakout_target: Optional[float] = None
        self._current_date: Optional[str] = None
        self._running = False
        self.stats = VolatilityStats()

        logger.info(
            f"[VolatilityBreakout] {config.symbol} 초기화 "
            f"| K={config.k_value} | 투자비율={config.investment_ratio:.0%} "
            f"| 자본={config.total_capital:,.2f}"
        )

    # ── 돌파 계산 ────────────────────────────────────────────────────────────

    def calculate_breakout_price(self, prev: DailyCandle, today_open: float) -> float:
        """
        변동성 돌파 매수 기준가 계산

        breakout_price = 당일 시가 + (전일 고가 - 전일 저가) × K
        """
        return today_open + prev.range * self.config.k_value

    def calculate_investment_amount(self) -> float:
        """투자 금액 계산 (총 자본 × 투자 비율)"""
        return self.config.total_capital * self.config.investment_ratio

    # ── 신호 감지 ────────────────────────────────────────────────────────────

    def check_buy_signal(self, current_price: float) -> bool:
        """
        매수 신호 체크

        조건:
        - 보유 포지션 없음
        - 돌파 기준가 계산 완료
        - 현재가 >= 돌파 기준가
        """
        if self.stats.current_position:
            return False
        if not self._breakout_target:
            return False
        return current_price >= self._breakout_target

    def check_sell_signal(self, current_price: float) -> tuple[bool, str]:
        """
        매도 신호 체크

        Returns:
            (should_sell: bool, reason: str)
        """
        pos = self.stats.current_position
        if not pos:
            return False, ""

        pnl_pct = (current_price - pos.entry_price) / pos.entry_price * 100

        # 익절 체크
        if pos.target_price and current_price >= pos.target_price:
            return True, f"익절 {pnl_pct:.2f}% (목표={self.config.take_profit_pct}%)"

        # 손절 체크
        if pos.stop_price and current_price <= pos.stop_price:
            return True, f"손절 {pnl_pct:.2f}% (기준={self.config.stop_loss_pct}%)"

        return False, ""

    # ── 매수/매도 실행 ────────────────────────────────────────────────────────

    async def open_position(self, current_price: float) -> None:
        """포지션 오픈 (매수)"""
        amount = self.calculate_investment_amount()
        fee = amount * self.config.fee_rate
        net_amount = amount - fee
        quantity = round(net_amount / current_price, 8)

        # 목표가/손절가 설정
        target_price = None
        stop_price = None
        if self.config.take_profit_pct:
            target_price = current_price * (1 + self.config.take_profit_pct / 100)
        if self.config.stop_loss_pct:
            stop_price = current_price * (1 - self.config.stop_loss_pct / 100)

        pos = VolatilityPosition(
            symbol=self.config.symbol,
            entry_price=current_price,
            quantity=quantity,
            entry_at=datetime.now(timezone.utc),
            target_price=target_price,
            stop_price=stop_price,
            breakout_price=self._breakout_target or current_price,
            fee_paid=fee,
        )
        self.stats.current_position = pos
        self.stats.last_signal_date = self._current_date

        logger.info(
            f"[VolatilityBreakout] 🟢 매수 | {self.config.symbol} "
            f"가격={current_price:,.4f} 수량={quantity} 금액={amount:.2f} "
            f"| 목표={f'{target_price:.4f}' if target_price else 'N/A'} "
            f"손절={f'{stop_price:.4f}' if stop_price else 'N/A'} "
            f"| 돌파기준={self._breakout_target:.4f}"
        )

        if self._order_callback:
            await self._dispatch("BUY", pos, current_price)

    async def close_position(self, current_price: float, reason: str) -> Optional[float]:
        """
        포지션 청산 (매도)

        Returns:
            실현 손익 or None
        """
        pos = self.stats.current_position
        if not pos:
            return None

        sell_amount = current_price * pos.quantity
        sell_fee = sell_amount * self.config.fee_rate
        net_sell = sell_amount - sell_fee

        cost_basis = pos.entry_price * pos.quantity + pos.fee_paid
        pnl = net_sell - cost_basis

        self.stats.total_trades += 1
        self.stats.total_pnl += pnl
        self.stats.total_fee_paid += pos.fee_paid + sell_fee
        if pnl >= 0:
            self.stats.win_trades += 1
        else:
            self.stats.loss_trades += 1

        logger.info(
            f"[VolatilityBreakout] 🔴 매도 | {self.config.symbol} "
            f"가격={current_price:,.4f} 수량={pos.quantity:.6f} "
            f"매도금={sell_amount:.2f} 순이익={pnl:+.4f} | 사유={reason}"
        )

        if self._order_callback:
            await self._dispatch("SELL", pos, current_price, reason=reason, pnl=pnl)

        self.stats.current_position = None
        return pnl

    async def _dispatch(self, side: str, pos: VolatilityPosition, price: float, **kwargs) -> None:
        if not self._order_callback:
            return
        payload = {"side": side, "position": pos, "price": price, **kwargs}
        try:
            if asyncio.iscoroutinefunction(self._order_callback):
                await self._order_callback(payload)
            else:
                self._order_callback(payload)
        except Exception as e:
            logger.error(f"[VolatilityBreakout] 콜백 오류: {e}")

    # ── 일봉 갱신 ────────────────────────────────────────────────────────────

    async def on_new_day(self, today_candle_open: float, prev_candle: DailyCandle) -> None:
        """
        새 일봉 시작 시 호출.
        - 전일 포지션 강제 청산 (다음날 시가 매도)
        - 새 돌파 기준가 계산
        """
        today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        logger.info(f"[VolatilityBreakout] 새 날짜: {today_str} | 시가={today_candle_open}")

        # 전날 포지션 청산 (시가 매도)
        if self.stats.current_position:
            await self.close_position(today_candle_open, f"익일 시가 매도 ({today_str})")

        # 새 날 설정
        self._prev_candle = prev_candle
        self._today_open = today_candle_open
        self._current_date = today_str
        self._breakout_target = self.calculate_breakout_price(prev_candle, today_candle_open)

        logger.info(
            f"[VolatilityBreakout] 돌파 기준가 = {self._breakout_target:.4f} "
            f"(시가={today_candle_open} + 전일범위={prev_candle.range:.4f} × K={self.config.k_value})"
        )

    # ── 가격 업데이트 ─────────────────────────────────────────────────────────

    async def on_price_update(self, current_price: float) -> None:
        """틱 단위 가격 업데이트 처리"""
        if not self._breakout_target:
            return

        # 포지션 없음: 매수 신호 체크
        if not self.stats.current_position:
            if self.check_buy_signal(current_price):
                await self.open_position(current_price)

        # 포지션 보유: 익절/손절 체크
        else:
            should_sell, reason = self.check_sell_signal(current_price)
            if should_sell:
                await self.close_position(current_price, reason)

    # ── 메인 루프 ─────────────────────────────────────────────────────────────

    async def run(self) -> None:
        """
        24/7 변동성 돌파 전략 루프.
        - 매 초 현재가 체크
        - UTC 00:00 마다 새 일봉 처리
        """
        self._running = True
        logger.info(f"[VolatilityBreakout] ▶ {self.config.symbol} 변동성 돌파 시작")

        last_day: Optional[str] = None

        try:
            while self._running:
                now = datetime.now(timezone.utc)
                today_str = now.strftime("%Y-%m-%d")

                # 새 일봉 처리
                if today_str != last_day:
                    if self._candle_callback:
                        try:
                            if asyncio.iscoroutinefunction(self._candle_callback):
                                candles = await self._candle_callback(self.config.symbol, 2)
                            else:
                                candles = self._candle_callback(self.config.symbol, 2)

                            if candles and len(candles) >= 2:
                                prev_candle = candles[-2]
                                today_open = candles[-1].open
                                await self.on_new_day(today_open, prev_candle)
                                last_day = today_str
                        except Exception as e:
                            logger.error(f"[VolatilityBreakout] 일봉 조회 오류: {e}")
                    else:
                        last_day = today_str  # 콜백 없을 시 넘어감

                # 현재가 업데이트
                if self._price_callback:
                    try:
                        if asyncio.iscoroutinefunction(self._price_callback):
                            price = await self._price_callback(self.config.symbol)
                        else:
                            price = self._price_callback(self.config.symbol)

                        if price and price > 0:
                            await self.on_price_update(price)
                    except Exception as e:
                        logger.error(f"[VolatilityBreakout] 가격 조회 오류: {e}")

                await asyncio.sleep(1.0)

        except asyncio.CancelledError:
            logger.info("[VolatilityBreakout] 전략 취소됨")
        finally:
            self._running = False
            win_rate = (
                self.stats.win_trades / self.stats.total_trades * 100
                if self.stats.total_trades > 0 else 0
            )
            logger.info(
                f"[VolatilityBreakout] ■ {self.config.symbol} 종료 | "
                f"거래={self.stats.total_trades} 승률={win_rate:.1f}% "
                f"총손익={self.stats.total_pnl:+.4f} 수수료={self.stats.total_fee_paid:.4f}"
            )

    def stop(self) -> None:
        self._running = False

    # ── 상태 조회 ─────────────────────────────────────────────────────────────

    def get_status(self) -> dict:
        pos = self.stats.current_position
        win_rate = (
            self.stats.win_trades / self.stats.total_trades * 100
            if self.stats.total_trades > 0 else 0
        )
        return {
            "symbol": self.config.symbol,
            "running": self._running,
            "config": {
                "k_value": self.config.k_value,
                "investment_ratio": self.config.investment_ratio,
                "total_capital": self.config.total_capital,
                "take_profit_pct": self.config.take_profit_pct,
                "stop_loss_pct": self.config.stop_loss_pct,
            },
            "today": {
                "date": self._current_date,
                "open": self._today_open,
                "breakout_target": self._breakout_target,
                "prev_candle_range": self._prev_candle.range if self._prev_candle else None,
            },
            "position": {
                "active": pos is not None,
                "entry_price": pos.entry_price if pos else None,
                "quantity": pos.quantity if pos else None,
                "target_price": pos.target_price if pos else None,
                "stop_price": pos.stop_price if pos else None,
            },
            "stats": {
                "total_trades": self.stats.total_trades,
                "win_trades": self.stats.win_trades,
                "loss_trades": self.stats.loss_trades,
                "win_rate_pct": round(win_rate, 2),
                "total_pnl": self.stats.total_pnl,
                "total_fee_paid": self.stats.total_fee_paid,
            },
        }


# ── 간단 테스트 ───────────────────────────────────────────────────────────────
if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)

    cfg = VolatilityConfig(
        symbol="BTC/USDT",
        k_value=0.5,
        investment_ratio=0.3,
        total_capital=10_000,
        take_profit_pct=3.0,
        stop_loss_pct=2.0,
    )

    strategy = VolatilityBreakoutStrategy(cfg)

    async def demo():
        prev = DailyCandle(date="2024-01-14", open=42000, high=44000, low=41000, close=43000)
        await strategy.on_new_day(today_candle_open=43500, prev_candle=prev)

        prices = [43500, 44000, 44600, 44700, 45000, 44800]
        for p in prices:
            print(f"  가격: {p}")
            await strategy.on_price_update(p)

        print("\n상태:", strategy.get_status())

    asyncio.run(demo())
