"""
매도 전략 엔진
- 목표선(%) 도달 시 매도
- 보유선: 보유 기간 초과 시 강제 매도
- 분할매수(초/회): 매수 분산 실행
- 분할매도(초/회): 매도 분산 실행
- 손절선(%): 손실 한도 초과 시 손절
- 반복매매: 매도 후 동일 종목 재매수 허용
"""

from __future__ import annotations
import logging
from dataclasses import dataclass, field
from datetime import datetime
from typing import Optional

logger = logging.getLogger(__name__)


@dataclass
class SellConfig:
    """매도 전략 설정"""
    # 목표수익률(%) - 이 수익률 달성 시 매도
    target_profit_pct: float = 2.0
    # 보유선: 최대 보유 시간(분), 초과 시 강제 매도
    max_hold_minutes: int = 120
    # 분할매도 설정 (초당 N회 분산 매도)
    split_sell_interval: int = 30   # 초
    split_sell_count: int = 3       # 회
    # 분할매수 설정 (초당 N회 분산 매수) - 전략 엔진에서 사용
    split_buy_interval: int = 10    # 초
    split_buy_count: int = 1        # 회
    # 손절선(%) - 이 손실률 초과 시 즉시 손절
    stop_loss_pct: float = 5.0
    # 반복매매: 매도 후 동일 종목 재매수 허용
    repeat_trading: bool = True


@dataclass
class HoldingPosition:
    """보유 포지션"""
    stock_code: str
    stock_name: str
    avg_price: float          # 평균 매수가
    quantity: int             # 보유 수량
    total_cost: float         # 총 매수금액
    buy_time: datetime        # 첫 매수 시각
    last_buy_time: datetime   # 마지막 매수 시각
    rounds: int = 1           # 매수 회차


@dataclass
class SellSignal:
    """매도 신호"""
    stock_code: str
    stock_name: str
    current_price: float
    avg_price: float
    quantity: int
    profit_pct: float          # 현재 수익률(%)
    sell_reason: str           # 매도 사유
    is_split: bool             # 분할매도 여부
    split_step: int            # 현재 분할 단계
    split_total: int           # 전체 분할 수
    sell_quantity: int         # 이번 매도 수량
    timestamp: datetime = field(default_factory=datetime.now)


class SellStrategy:
    """
    매도 전략 클래스
    
    목표수익, 손절, 보유기간 초과, 분할매도 처리.
    """

    def __init__(self, config: SellConfig) -> None:
        self.config = config
        # 보유 포지션 {stock_code: HoldingPosition}
        self._positions: dict[str, HoldingPosition] = {}
        # 분할매도 진행 상태 {stock_code: split_step}
        self._split_progress: dict[str, int] = {}
        # 마지막 분할매도 시각
        self._last_split_sell: dict[str, datetime] = {}

    def add_position(
        self,
        stock_code: str,
        stock_name: str,
        buy_price: float,
        quantity: int,
        amount: float,
        round_no: int = 1,
    ) -> None:
        """포지션 추가 또는 업데이트 (추가 매수 시 평균단가 재계산)"""
        if stock_code in self._positions:
            pos = self._positions[stock_code]
            new_total_cost: float = pos.total_cost + amount
            new_quantity: int = pos.quantity + quantity
            pos.avg_price = new_total_cost / new_quantity
            pos.quantity = new_quantity
            pos.total_cost = new_total_cost
            pos.last_buy_time = datetime.now()
            pos.rounds = round_no
            logger.info(
                f"[SellStrategy] {stock_code} 포지션 업데이트 "
                f"평균단가={pos.avg_price:,.0f}원 수량={pos.quantity}주"
            )
        else:
            self._positions[stock_code] = HoldingPosition(
                stock_code=stock_code,
                stock_name=stock_name,
                avg_price=buy_price,
                quantity=quantity,
                total_cost=amount,
                buy_time=datetime.now(),
                last_buy_time=datetime.now(),
                rounds=round_no,
            )
            logger.info(
                f"[SellStrategy] {stock_code} 신규 포지션 "
                f"매수가={buy_price:,.0f}원 수량={quantity}주"
            )

    def remove_position(self, stock_code: str) -> None:
        """포지션 제거 (매도 완료 후)"""
        self._positions.pop(stock_code, None)
        self._split_progress.pop(stock_code, None)
        self._last_split_sell.pop(stock_code, None)
        logger.info(f"[SellStrategy] {stock_code} 포지션 제거")

    def get_position(self, stock_code: str) -> Optional[HoldingPosition]:
        return self._positions.get(stock_code)

    def _calc_profit_pct(self, avg_price: float, current_price: float) -> float:
        """수익률 계산"""
        if avg_price <= 0:
            return 0.0
        return (current_price - avg_price) / avg_price * 100

    def check_sell_signal(
        self,
        stock_code: str,
        current_price: float,
        now: Optional[datetime] = None,
    ) -> Optional[SellSignal]:
        """
        매도 신호 체크
        
        우선순위: 손절 > 보유선 > 목표선

        Args:
            stock_code: 종목코드
            current_price: 현재가
            now: 현재 시각 (None이면 datetime.now())

        Returns:
            SellSignal or None
        """
        pos: Optional[HoldingPosition] = self._positions.get(stock_code)
        if pos is None:
            return None

        if now is None:
            now = datetime.now()

        profit_pct: float = self._calc_profit_pct(pos.avg_price, current_price)
        hold_minutes: float = (now - pos.buy_time).total_seconds() / 60

        # 1. 손절선 체크 (최우선)
        if profit_pct <= -abs(self.config.stop_loss_pct):
            return self._build_sell_signal(
                pos, current_price, profit_pct,
                reason="손절", is_split=False, step=1, total=1,
                quantity=pos.quantity,
            )

        # 2. 보유선 초과 체크
        if hold_minutes >= self.config.max_hold_minutes:
            return self._build_sell_signal(
                pos, current_price, profit_pct,
                reason=f"보유선 초과({hold_minutes:.0f}분)", is_split=False, step=1, total=1,
                quantity=pos.quantity,
            )

        # 3. 목표수익률 도달 체크
        if profit_pct >= self.config.target_profit_pct:
            return self._check_split_sell(pos, current_price, profit_pct, now)

        return None

    def _check_split_sell(
        self,
        pos: HoldingPosition,
        current_price: float,
        profit_pct: float,
        now: datetime,
    ) -> Optional[SellSignal]:
        """분할매도 신호 생성"""
        stock_code: str = pos.stock_code
        total_splits: int = self.config.split_sell_count
        current_step: int = self._split_progress.get(stock_code, 0)

        if current_step >= total_splits:
            return None  # 이미 분할매도 완료

        # 분할매도 인터벌 체크
        last_split: Optional[datetime] = self._last_split_sell.get(stock_code)
        if last_split:
            elapsed: float = (now - last_split).total_seconds()
            if elapsed < self.config.split_sell_interval:
                return None

        next_step: int = current_step + 1
        # 분할 수량 계산 (마지막 회차에 나머지 전부)
        if next_step < total_splits:
            qty_per_split: int = max(1, pos.quantity // total_splits)
        else:
            # 마지막 분할: 남은 전부
            already_sold: int = (total_splits - 1) * max(1, pos.quantity // total_splits)
            qty_per_split = max(1, pos.quantity - already_sold)

        return self._build_sell_signal(
            pos, current_price, profit_pct,
            reason=f"목표수익({profit_pct:.1f}%)",
            is_split=True, step=next_step, total=total_splits,
            quantity=qty_per_split,
        )

    def _build_sell_signal(
        self,
        pos: HoldingPosition,
        current_price: float,
        profit_pct: float,
        reason: str,
        is_split: bool,
        step: int,
        total: int,
        quantity: int,
    ) -> SellSignal:
        return SellSignal(
            stock_code=pos.stock_code,
            stock_name=pos.stock_name,
            current_price=current_price,
            avg_price=pos.avg_price,
            quantity=pos.quantity,
            profit_pct=round(profit_pct, 2),
            sell_reason=reason,
            is_split=is_split,
            split_step=step,
            split_total=total,
            sell_quantity=quantity,
        )

    def execute_sell(self, signal: SellSignal) -> bool:
        """매도 실행 후 포지션 상태 업데이트"""
        stock_code: str = signal.stock_code
        pos: Optional[HoldingPosition] = self._positions.get(stock_code)
        if pos is None:
            return False

        if signal.is_split:
            # 분할매도 진행 상태 업데이트
            self._split_progress[stock_code] = signal.split_step
            self._last_split_sell[stock_code] = signal.timestamp
            # 보유 수량 감소
            pos.quantity -= signal.sell_quantity
            if pos.quantity <= 0 or signal.split_step >= signal.split_total:
                self.remove_position(stock_code)
                logger.info(
                    f"[SellStrategy] {stock_code} 분할매도 완료 "
                    f"({signal.split_step}/{signal.split_total})"
                )
            else:
                logger.info(
                    f"[SellStrategy] {stock_code} 분할매도 {signal.split_step}/{signal.split_total} "
                    f"잔여={pos.quantity}주"
                )
        else:
            self.remove_position(stock_code)
            logger.info(
                f"[SellStrategy] {stock_code} 전량매도 완료 "
                f"사유={signal.sell_reason} 수익률={signal.profit_pct:.1f}%"
            )

        return True

    def get_status(self) -> dict:
        """현재 포지션 상태 반환"""
        return {
            "positions": {
                code: {
                    "stock_name": pos.stock_name,
                    "avg_price": pos.avg_price,
                    "quantity": pos.quantity,
                    "total_cost": pos.total_cost,
                    "rounds": pos.rounds,
                    "hold_minutes": round(
                        (datetime.now() - pos.buy_time).total_seconds() / 60, 1
                    ),
                    "split_progress": self._split_progress.get(code, 0),
                }
                for code, pos in self._positions.items()
            },
            "config": {
                "target_profit_pct": self.config.target_profit_pct,
                "max_hold_minutes": self.config.max_hold_minutes,
                "stop_loss_pct": self.config.stop_loss_pct,
                "split_sell_count": self.config.split_sell_count,
                "split_sell_interval": self.config.split_sell_interval,
                "repeat_trading": self.config.repeat_trading,
            },
        }


# ── Mock 테스트 ──────────────────────────────────────────────────────────────
if __name__ == "__main__":
    logging.basicConfig(level=logging.DEBUG)

    cfg = SellConfig(
        target_profit_pct=2.0,
        max_hold_minutes=120,
        split_sell_interval=5,
        split_sell_count=3,
        stop_loss_pct=5.0,
        repeat_trading=True,
    )
    strategy = SellStrategy(cfg)

    strategy.add_position("005930", "삼성전자", 67_000, 10, 670_000, round_no=1)

    signal = strategy.check_sell_signal("005930", 68_400)
    if signal:
        print(f"매도신호: {signal.sell_reason} {signal.sell_quantity}주 {signal.profit_pct:.1f}%")
        strategy.execute_sell(signal)

    strategy.add_position("000660", "SK하이닉스", 80_000, 5, 400_000)
    signal2 = strategy.check_sell_signal("000660", 75_800)
    if signal2:
        print(f"손절신호: {signal2.sell_reason} {signal2.profit_pct:.1f}%")
        strategy.execute_sell(signal2)

    print("Status:", strategy.get_status())
