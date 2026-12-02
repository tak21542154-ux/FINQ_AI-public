"""
매수 전략 엔진
- 하락폭(%) 기반 매수 트리거
- 배수(회차별 매수금액 증가)
- 회차(1~10차)
- AI 모드 (하락폭 자동 조정)
- 연속매수금지
"""

from __future__ import annotations
import logging
from dataclasses import dataclass, field
from datetime import datetime
from typing import Optional

logger = logging.getLogger(__name__)


@dataclass
class BuyConfig:
    """매수 전략 설정"""
    # 회차별 하락폭(%) - 최대 10차
    drop_rates: list[float] = field(
        default_factory=lambda: [3.0, 5.0, 7.0, 10.0, 13.0, 16.0, 19.0, 22.0, 25.0, 28.0]
    )
    # 회차별 배수 (기준금액 대비)
    multipliers: list[float] = field(
        default_factory=lambda: [1.0, 1.5, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 10.0]
    )
    # 최대 회차 (1~10)
    max_rounds: int = 5
    # 기준 매수금액 (원)
    base_amount: float = 100_000
    # AI 모드: 시장 변동성에 따라 하락폭 자동 조정
    ai_mode: bool = False
    # 연속매수금지: 이전 매수 후 최소 대기시간(초)
    consecutive_buy_block: bool = True
    consecutive_buy_interval: int = 60  # 초


@dataclass
class BuySignal:
    """매수 신호"""
    stock_code: str
    stock_name: str
    current_price: float
    buy_price: float          # 실제 매수가
    buy_amount: float         # 매수 금액
    buy_quantity: int         # 매수 수량
    round_no: int             # 현재 회차
    drop_rate: float          # 감지된 하락폭(%)
    trigger_drop: float       # 트리거 하락폭(%)
    ai_adjusted: bool         # AI 모드 조정 여부
    timestamp: datetime = field(default_factory=datetime.now)


class BuyStrategy:
    """
    매수 전략 클래스
    
    회차별 하락폭에 따른 분할매수 전략.
    각 종목별로 독립적인 회차 관리.
    """

    def __init__(self, config: BuyConfig) -> None:
        self.config = config
        # 종목별 매수 회차 추적 {stock_code: round_no}
        self._buy_rounds: dict[str, int] = {}
        # 종목별 기준가 (최초 매수 시점의 시가 또는 고가)
        self._base_prices: dict[str, float] = {}
        # 종목별 마지막 매수 시각
        self._last_buy_time: dict[str, datetime] = {}

    def reset_stock(self, stock_code: str) -> None:
        """특정 종목 초기화 (매도 완료 후)"""
        self._buy_rounds.pop(stock_code, None)
        self._base_prices.pop(stock_code, None)
        self._last_buy_time.pop(stock_code, None)
        logger.info(f"[BuyStrategy] {stock_code} 초기화 완료")

    def set_base_price(self, stock_code: str, price: float) -> None:
        """기준가 설정 (전일 종가 또는 당일 시가)"""
        self._base_prices[stock_code] = price
        logger.debug(f"[BuyStrategy] {stock_code} 기준가 설정: {price:,.0f}원")

    def get_current_round(self, stock_code: str) -> int:
        """현재 회차 반환"""
        return self._buy_rounds.get(stock_code, 0)

    def _can_buy(self, stock_code: str) -> tuple[bool, str]:
        """매수 가능 여부 체크"""
        current_round: int = self._buy_rounds.get(stock_code, 0)

        # 최대 회차 초과
        if current_round >= self.config.max_rounds:
            return False, f"최대 회차({self.config.max_rounds}차) 도달"

        # 연속매수금지
        if self.config.consecutive_buy_block:
            last_time: Optional[datetime] = self._last_buy_time.get(stock_code)
            if last_time:
                elapsed: float = (datetime.now() - last_time).total_seconds()
                if elapsed < self.config.consecutive_buy_interval:
                    remaining: int = int(self.config.consecutive_buy_interval - elapsed)
                    return False, f"연속매수금지 ({remaining}초 대기)"

        return True, "OK"

    def _get_drop_rate_threshold(self, round_no: int) -> float:
        """회차별 하락폭 임계값 반환"""
        idx: int = min(round_no, len(self.config.drop_rates) - 1)
        return self.config.drop_rates[idx]

    def _get_multiplier(self, round_no: int) -> float:
        """회차별 배수 반환"""
        idx: int = min(round_no, len(self.config.multipliers) - 1)
        return self.config.multipliers[idx]

    def _ai_adjust_drop_rate(self, base_drop: float, volatility: float) -> tuple[float, bool]:
        """
        AI 모드: 시장 변동성에 따라 하락폭 조정
        volatility: 최근 N일 ATR 기반 변동성 지수 (0~1)
        """
        if not self.config.ai_mode:
            return base_drop, False
        # 변동성 높을수록 하락폭 임계값 완화 (더 빨리 매수)
        adjusted: float = base_drop * (1 - volatility * 0.3)
        logger.debug(f"[BuyStrategy] AI 조정: {base_drop:.1f}% → {adjusted:.1f}%")
        return adjusted, True

    def check_buy_signal(
        self,
        stock_code: str,
        stock_name: str,
        current_price: float,
        volatility: float = 0.0,
    ) -> Optional[BuySignal]:
        """
        매수 신호 체크
        
        Args:
            stock_code: 종목코드
            stock_name: 종목명
            current_price: 현재가
            volatility: 변동성 지수 (AI모드용, 0~1)
        
        Returns:
            BuySignal or None
        """
        base_price: Optional[float] = self._base_prices.get(stock_code)
        if base_price is None or base_price <= 0:
            return None

        # 현재 하락폭 계산
        drop_pct: float = (base_price - current_price) / base_price * 100

        # 매수 가능 여부 체크
        can_buy, reason = self._can_buy(stock_code)
        if not can_buy:
            logger.debug(f"[BuyStrategy] {stock_code} 매수 불가: {reason}")
            return None

        current_round: int = self._buy_rounds.get(stock_code, 0)
        threshold: float = self._get_drop_rate_threshold(current_round)
        threshold, ai_adjusted = self._ai_adjust_drop_rate(threshold, volatility)

        if drop_pct < threshold:
            return None  # 아직 트리거 미달

        # 매수 신호 발생
        next_round: int = current_round + 1
        multiplier: float = self._get_multiplier(current_round)
        buy_amount: float = self.config.base_amount * multiplier
        buy_quantity: int = max(1, int(buy_amount / current_price))
        actual_amount: float = buy_quantity * current_price

        signal = BuySignal(
            stock_code=stock_code,
            stock_name=stock_name,
            current_price=current_price,
            buy_price=current_price,
            buy_amount=actual_amount,
            buy_quantity=buy_quantity,
            round_no=next_round,
            drop_rate=round(drop_pct, 2),
            trigger_drop=round(threshold, 2),
            ai_adjusted=ai_adjusted,
        )

        logger.info(
            f"[BuyStrategy] 매수신호 {stock_code}({stock_name}) "
            f"{next_round}차 하락폭={drop_pct:.1f}% "
            f"수량={buy_quantity}주 금액={actual_amount:,.0f}원"
        )
        return signal

    def execute_buy(self, signal: BuySignal) -> bool:
        """
        매수 실행 후 회차 업데이트
        실제 주문은 adapter 레이어에서 처리.
        여기서는 전략 상태만 업데이트.
        """
        stock_code: str = signal.stock_code
        self._buy_rounds[stock_code] = signal.round_no
        self._last_buy_time[stock_code] = signal.timestamp
        logger.info(
            f"[BuyStrategy] 매수 확정 {stock_code} "
            f"{signal.round_no}차 완료"
        )
        return True

    def get_status(self) -> dict:
        """전략 상태 반환 (디버깅/모니터링용)"""
        return {
            "config": {
                "max_rounds": self.config.max_rounds,
                "base_amount": self.config.base_amount,
                "ai_mode": self.config.ai_mode,
                "consecutive_buy_block": self.config.consecutive_buy_block,
                "drop_rates": self.config.drop_rates[:self.config.max_rounds],
                "multipliers": self.config.multipliers[:self.config.max_rounds],
            },
            "active_stocks": {
                code: {
                    "round": self._buy_rounds.get(code, 0),
                    "base_price": self._base_prices.get(code, 0),
                    "last_buy": (
                        self._last_buy_time[code].isoformat()
                        if self._last_buy_time.get(code) else None
                    ),
                }
                for code in self._base_prices
            },
        }


# ── Mock 테스트 ──────────────────────────────────────────────────────────────
if __name__ == "__main__":
    logging.basicConfig(level=logging.DEBUG)

    cfg = BuyConfig(
        drop_rates=[3.0, 5.0, 7.0, 10.0, 13.0],
        multipliers=[1.0, 1.5, 2.0, 3.0, 5.0],
        max_rounds=5,
        base_amount=100_000,
        ai_mode=False,
        consecutive_buy_block=False,
    )
    strategy = BuyStrategy(cfg)
    strategy.set_base_price("005930", 70_000)

    signal = strategy.check_buy_signal("005930", "삼성전자", 67_800)
    if signal:
        print(f"1차 매수신호: {signal.round_no}차 {signal.buy_quantity}주 {signal.buy_amount:,.0f}원")
        strategy.execute_buy(signal)

    signal2 = strategy.check_buy_signal("005930", "삼성전자", 66_300)
    if signal2:
        print(f"2차 매수신호: {signal2.round_no}차 {signal2.buy_quantity}주 {signal2.buy_amount:,.0f}원")
        strategy.execute_buy(signal2)

    print("Status:", strategy.get_status())
