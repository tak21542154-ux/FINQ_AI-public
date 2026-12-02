"""
반격(매대) 전략 엔진
- 손절 후 추가 하락 시 재매수(반격) 로직
- 반격 조건: 손절가 대비 N% 추가 하락 시 진입
- 사용/사용안함 설정
- buy_strategy.py / sell_strategy.py와 연동
"""

from __future__ import annotations
import logging
from dataclasses import dataclass, field
from datetime import datetime
from typing import Optional

logger = logging.getLogger(__name__)


@dataclass
class CounterattackConfig:
    """반격(매대) 전략 설정"""
    # 반격 사용 여부
    enabled: bool = False
    # 반격 조건: 손절가 대비 추가 하락 비율(%)
    # 예) 5.0이면 손절가에서 5% 더 하락해야 반격 진입
    trigger_pct: float = 5.0
    # 반격 최대 횟수 (무제한이면 0)
    max_counterattacks: int = 1
    # 반격 매수 금액 배수 (기준 매수금액 대비)
    amount_multiplier: float = 1.0
    # 반격 후 재손절 허용 여부
    allow_restop: bool = True


@dataclass
class CounterattackRecord:
    """손절 후 반격 대기 레코드"""
    stock_code: str
    stock_name: str
    stop_loss_price: float       # 손절가 (손절된 가격)
    trigger_price: float         # 반격 트리거 가격 (손절가 - N%)
    base_amount: float           # 반격 매수 기준금액
    stop_time: datetime          # 손절 발생 시각
    counterattack_count: int = 0  # 이미 반격한 횟수


@dataclass
class CounterattackSignal:
    """반격 매수 신호"""
    stock_code: str
    stock_name: str
    current_price: float
    buy_price: float
    buy_amount: float
    buy_quantity: int
    stop_loss_price: float       # 원 손절가
    drop_from_stop: float        # 손절가 대비 추가 하락폭(%)
    counterattack_no: int        # 반격 회차
    timestamp: datetime = field(default_factory=datetime.now)


class CounterattackStrategy:
    """
    반격(매대) 전략 클래스

    손절 발생 후 추가 하락 시 재매수를 시도한다.
    '매도 후 대기 → 추가 하락 확인 → 재매수'의 흐름으로
    손절 이후 반등을 노리는 전략이다.

    연동:
      - SellStrategy.execute_sell() 후 stop_loss 사유일 때 register_stop() 호출
      - StrategyEngine._process_sell() 에서 counterattack.check_signal() 호출
      - 신호 발생 시 BuyStrategy와 동일한 흐름으로 주문 실행
    """

    def __init__(self, config: CounterattackConfig):
        self.config = config
        # 종목별 반격 대기 레코드 {stock_code: CounterattackRecord}
        self._pending: dict[str, CounterattackRecord] = {}

    # ── 외부 인터페이스 ──────────────────────────────────────────────────

    def register_stop(
        self,
        stock_code: str,
        stock_name: str,
        stop_price: float,
        base_amount: float,
    ) -> None:
        """
        손절 발생 등록 — SellStrategy에서 손절 실행 직후 호출.

        Args:
            stock_code: 종목코드
            stock_name: 종목명
            stop_price: 실제 손절된 가격 (현재가)
            base_amount: 반격 매수에 사용할 기준금액
        """
        if not self.config.enabled:
            return

        trigger_price = stop_price * (1 - self.config.trigger_pct / 100)

        record = CounterattackRecord(
            stock_code=stock_code,
            stock_name=stock_name,
            stop_loss_price=stop_price,
            trigger_price=trigger_price,
            base_amount=base_amount,
            stop_time=datetime.now(),
        )
        self._pending[stock_code] = record
        logger.info(
            f"[Counterattack] {stock_code}({stock_name}) 손절 등록 "
            f"손절가={stop_price:,.0f}원 "
            f"반격트리거={trigger_price:,.0f}원 ({self.config.trigger_pct}% 추가 하락)"
        )

    def cancel(self, stock_code: str) -> None:
        """반격 대기 취소 (종목 삭제 또는 수동 취소)"""
        if stock_code in self._pending:
            del self._pending[stock_code]
            logger.info(f"[Counterattack] {stock_code} 반격 대기 취소")

    def is_pending(self, stock_code: str) -> bool:
        """반격 대기 중 여부"""
        return stock_code in self._pending

    def check_signal(
        self,
        stock_code: str,
        current_price: float,
    ) -> Optional[CounterattackSignal]:
        """
        반격 신호 체크 — StrategyEngine 틱 루프에서 호출.

        Args:
            stock_code: 종목코드
            current_price: 현재가

        Returns:
            CounterattackSignal or None
        """
        if not self.config.enabled:
            return None

        record = self._pending.get(stock_code)
        if record is None:
            return None

        # 최대 반격 횟수 초과
        if (
            self.config.max_counterattacks > 0
            and record.counterattack_count >= self.config.max_counterattacks
        ):
            logger.debug(
                f"[Counterattack] {stock_code} 최대 반격 횟수 도달 "
                f"({record.counterattack_count}/{self.config.max_counterattacks})"
            )
            return None

        # 반격 트리거 가격 이하로 하락했는지 확인
        if current_price > record.trigger_price:
            return None  # 아직 트리거 미달

        drop_from_stop = (record.stop_loss_price - current_price) / record.stop_loss_price * 100
        buy_amount = record.base_amount * self.config.amount_multiplier
        buy_quantity = max(1, int(buy_amount / current_price))
        actual_amount = buy_quantity * current_price

        signal = CounterattackSignal(
            stock_code=stock_code,
            stock_name=record.stock_name,
            current_price=current_price,
            buy_price=current_price,
            buy_amount=actual_amount,
            buy_quantity=buy_quantity,
            stop_loss_price=record.stop_loss_price,
            drop_from_stop=round(drop_from_stop, 2),
            counterattack_no=record.counterattack_count + 1,
        )

        logger.info(
            f"[Counterattack] 반격 신호! {stock_code}({record.stock_name}) "
            f"현재가={current_price:,.0f}원 "
            f"손절가 대비 추가 하락={drop_from_stop:.1f}% "
            f"반격 {signal.counterattack_no}회차"
        )
        return signal

    def execute_counterattack(self, signal: CounterattackSignal) -> bool:
        """
        반격 실행 후 상태 업데이트.
        실제 주문은 StrategyEngine에서 처리.
        """
        record = self._pending.get(signal.stock_code)
        if record is None:
            return False

        record.counterattack_count += 1

        # 최대 횟수 도달하면 대기 해제
        if (
            self.config.max_counterattacks > 0
            and record.counterattack_count >= self.config.max_counterattacks
        ):
            del self._pending[signal.stock_code]
            logger.info(
                f"[Counterattack] {signal.stock_code} 최대 반격 완료 — 대기 해제"
            )
        else:
            # 다음 반격을 위해 트리거 재계산 (재손절 허용 시)
            if self.config.allow_restop:
                new_trigger = signal.buy_price * (1 - self.config.trigger_pct / 100)
                record.stop_loss_price = signal.buy_price
                record.trigger_price = new_trigger
                logger.info(
                    f"[Counterattack] {signal.stock_code} 다음 반격 트리거 재설정: "
                    f"{new_trigger:,.0f}원"
                )

        return True

    def get_status(self) -> dict:
        """반격 전략 상태 반환 (모니터링용)"""
        return {
            "config": {
                "enabled": self.config.enabled,
                "trigger_pct": self.config.trigger_pct,
                "max_counterattacks": self.config.max_counterattacks,
                "amount_multiplier": self.config.amount_multiplier,
                "allow_restop": self.config.allow_restop,
            },
            "pending": {
                code: {
                    "stock_name": rec.stock_name,
                    "stop_loss_price": rec.stop_loss_price,
                    "trigger_price": rec.trigger_price,
                    "counterattack_count": rec.counterattack_count,
                    "stop_time": rec.stop_time.isoformat(),
                }
                for code, rec in self._pending.items()
            },
        }


# ── Mock 테스트 ──────────────────────────────────────────────────────────────
if __name__ == "__main__":
    logging.basicConfig(level=logging.DEBUG)

    cfg = CounterattackConfig(
        enabled=True,
        trigger_pct=5.0,
        max_counterattacks=1,
        amount_multiplier=1.5,
        allow_restop=True,
    )
    strategy = CounterattackStrategy(cfg)

    # 손절 발생 등록 (손절가 67,000원)
    strategy.register_stop("005930", "삼성전자", stop_price=67_000, base_amount=100_000)
    print("등록 후 상태:", strategy.get_status())

    # 현재가가 트리거 미달 (65,000 = 3% 하락 → 5% 미달)
    sig = strategy.check_signal("005930", 65_000)
    print(f"65,000원 체크: {sig}")  # None 예상

    # 현재가가 트리거 초과 (63,500 ≈ 5.2% 추가 하락)
    sig = strategy.check_signal("005930", 63_500)
    if sig:
        print(
            f"반격 신호! {sig.counterattack_no}회차 "
            f"수량={sig.buy_quantity}주 금액={sig.buy_amount:,.0f}원 "
            f"손절가 대비 {sig.drop_from_stop:.1f}% 추가 하락"
        )
        strategy.execute_counterattack(sig)

    print("실행 후 상태:", strategy.get_status())
