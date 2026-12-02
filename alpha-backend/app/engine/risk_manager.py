"""
리스크 관리 엔진
- 일일 손실 한도 관리
- 종목당 최대 투자 한도
- 동시 보유 종목 수 제한
- 거래 승인/거부 게이트
"""

from __future__ import annotations
import logging
from dataclasses import dataclass
from datetime import date

logger = logging.getLogger(__name__)


@dataclass
class RiskConfig:
    """리스크 관리 설정"""
    # 일일 최대 손실 한도 (원)
    daily_loss_limit: float = 300_000
    # 종목당 최대 투자 한도 (원)
    per_stock_limit: float = 1_000_000
    # 동시 최대 보유 종목 수
    max_concurrent_stocks: int = 5
    # 일일 최대 매매 횟수
    max_daily_trades: int = 50
    # 단일 주문 최대 금액 (원)
    single_order_limit: float = 500_000
    # 총 투자금 한도 (원)
    total_investment_limit: float = 5_000_000


@dataclass
class DailyStats:
    """일별 거래 통계"""
    date: date
    realized_pnl: float = 0.0       # 실현 손익
    total_buy_amount: float = 0.0   # 총 매수금액
    total_sell_amount: float = 0.0  # 총 매도금액
    trade_count: int = 0            # 거래 횟수
    win_count: int = 0              # 수익 거래 수
    loss_count: int = 0             # 손실 거래 수


class RiskManager:
    """
    리스크 관리 클래스
    
    모든 주문이 이 게이트를 통과해야 함.
    손실 한도, 투자 한도, 동시보유 한도 관리.
    """

    def __init__(self, config: RiskConfig) -> None:
        self.config = config
        # 현재 보유 종목별 투자금액 {stock_code: invested_amount}
        self._stock_investments: dict[str, float] = {}
        # 일별 통계
        self._daily_stats: dict[date, DailyStats] = {}
        # 거래 정지 종목
        self._blocked_stocks: set[str] = set()

    def _get_today_stats(self) -> DailyStats:
        """오늘 통계 반환 (없으면 생성)"""
        today: date = date.today()
        if today not in self._daily_stats:
            self._daily_stats[today] = DailyStats(date=today)
        return self._daily_stats[today]

    @property
    def current_daily_loss(self) -> float:
        """오늘 실현 손익 (음수=손실)"""
        return self._get_today_stats().realized_pnl

    @property
    def active_stock_count(self) -> int:
        """현재 보유 종목 수"""
        return len(self._stock_investments)

    @property
    def total_invested(self) -> float:
        """현재 총 투자금액"""
        return sum(self._stock_investments.values())

    def approve_buy(
        self,
        stock_code: str,
        amount: float,
        reason: str = "",
    ) -> tuple[bool, str]:
        """
        매수 승인 게이트
        
        Args:
            stock_code: 종목코드
            amount: 매수 금액 (원)
            reason: 매수 사유 (로깅용)

        Returns:
            (approved: bool, reason: str)
        """
        # 거래 정지 종목 체크
        if stock_code in self._blocked_stocks:
            return False, f"거래 정지 종목: {stock_code}"

        stats: DailyStats = self._get_today_stats()

        # 일일 손실 한도 체크
        if self.current_daily_loss <= -abs(self.config.daily_loss_limit):
            return False, f"일일 손실 한도 초과 ({self.current_daily_loss:,.0f}원)"

        # 동시 보유 종목 수 체크 (신규 종목인 경우만)
        if stock_code not in self._stock_investments:
            if self.active_stock_count >= self.config.max_concurrent_stocks:
                return False, (
                    f"동시 보유 한도 초과 "
                    f"({self.active_stock_count}/{self.config.max_concurrent_stocks})"
                )

        # 단일 주문 한도 체크
        if amount > self.config.single_order_limit:
            return False, (
                f"단일 주문 한도 초과 "
                f"({amount:,.0f}원 > {self.config.single_order_limit:,.0f}원)"
            )

        # 종목당 투자 한도 체크
        current_invested: float = self._stock_investments.get(stock_code, 0)
        if current_invested + amount > self.config.per_stock_limit:
            return False, (
                f"종목당 투자 한도 초과 "
                f"(현재={current_invested:,.0f} + 신규={amount:,.0f} > "
                f"한도={self.config.per_stock_limit:,.0f})"
            )

        # 총 투자금 한도 체크
        if self.total_invested + amount > self.config.total_investment_limit:
            return False, (
                f"총 투자금 한도 초과 "
                f"(현재={self.total_invested:,.0f} + 신규={amount:,.0f} > "
                f"한도={self.config.total_investment_limit:,.0f})"
            )

        # 일일 거래 횟수 한도 체크
        if stats.trade_count >= self.config.max_daily_trades:
            return False, (
                f"일일 거래 횟수 한도 초과 "
                f"({stats.trade_count}/{self.config.max_daily_trades})"
            )

        logger.info(f"[RiskManager] 매수 승인: {stock_code} {amount:,.0f}원 {reason}")
        return True, "승인"

    def approve_sell(
        self,
        stock_code: str,
        amount: float,
        reason: str = "",
    ) -> tuple[bool, str]:
        """
        매도 승인 게이트
        손절/보유선 초과는 무조건 승인 (리스크 감소 목적)

        Args:
            stock_code: 종목코드
            amount: 매도 금액 (원)
            reason: 매도 사유 (로깅용)

        Returns:
            (approved: bool, reason: str)
        """
        if stock_code not in self._stock_investments and "손절" not in reason:
            logger.warning(f"[RiskManager] {stock_code} 미보유 종목 매도 시도")
        logger.info(f"[RiskManager] 매도 승인: {stock_code} {amount:,.0f}원 {reason}")
        return True, "승인"

    def record_buy(
        self,
        stock_code: str,
        amount: float,
        price: float,
        quantity: int,
    ) -> None:
        """매수 기록"""
        current: float = self._stock_investments.get(stock_code, 0)
        self._stock_investments[stock_code] = current + amount
        stats: DailyStats = self._get_today_stats()
        stats.total_buy_amount += amount
        stats.trade_count += 1
        logger.debug(
            f"[RiskManager] 매수 기록: {stock_code} "
            f"금액={amount:,.0f}원 종목합계={self._stock_investments[stock_code]:,.0f}원"
        )

    def record_sell(
        self,
        stock_code: str,
        sell_amount: float,
        cost_basis: float,
        quantity: int,
    ) -> None:
        """
        매도 기록 및 실현손익 업데이트
        
        Args:
            stock_code: 종목코드
            sell_amount: 매도금액
            cost_basis: 매수원가 (해당 수량분)
            quantity: 매도 수량
        """
        pnl: float = sell_amount - cost_basis
        stats: DailyStats = self._get_today_stats()
        stats.realized_pnl += pnl
        stats.total_sell_amount += sell_amount
        stats.trade_count += 1
        if pnl >= 0:
            stats.win_count += 1
        else:
            stats.loss_count += 1

        # 투자금액 감소
        current: float = self._stock_investments.get(stock_code, 0)
        remaining: float = max(0, current - cost_basis)
        if remaining == 0:
            self._stock_investments.pop(stock_code, None)
        else:
            self._stock_investments[stock_code] = remaining

        logger.info(
            f"[RiskManager] 매도 기록: {stock_code} "
            f"PnL={pnl:+,.0f}원 일누적={stats.realized_pnl:+,.0f}원"
        )

        # 일일 손실 한도 도달 시 경보
        if stats.realized_pnl <= -abs(self.config.daily_loss_limit):
            logger.warning(
                f"[RiskManager] ⚠️ 일일 손실 한도 도달! "
                f"손실={stats.realized_pnl:,.0f}원 한도={self.config.daily_loss_limit:,.0f}원"
            )

    def block_stock(self, stock_code: str, reason: str = "") -> None:
        """특정 종목 거래 정지"""
        self._blocked_stocks.add(stock_code)
        logger.warning(f"[RiskManager] {stock_code} 거래 정지: {reason}")

    def unblock_stock(self, stock_code: str) -> None:
        """거래 정지 해제"""
        self._blocked_stocks.discard(stock_code)
        logger.info(f"[RiskManager] {stock_code} 거래 정지 해제")

    def is_daily_loss_limit_reached(self) -> bool:
        """일일 손실 한도 도달 여부"""
        return self.current_daily_loss <= -abs(self.config.daily_loss_limit)

    def get_status(self) -> dict:
        """리스크 현황 반환"""
        stats: DailyStats = self._get_today_stats()
        return {
            "daily": {
                "date": str(stats.date),
                "realized_pnl": stats.realized_pnl,
                "loss_limit": -self.config.daily_loss_limit,
                "loss_limit_reached": self.is_daily_loss_limit_reached(),
                "trade_count": stats.trade_count,
                "win_count": stats.win_count,
                "loss_count": stats.loss_count,
                "total_buy": stats.total_buy_amount,
                "total_sell": stats.total_sell_amount,
            },
            "holdings": {
                "active_stocks": self.active_stock_count,
                "max_stocks": self.config.max_concurrent_stocks,
                "total_invested": self.total_invested,
                "investment_limit": self.config.total_investment_limit,
                "stocks": dict(self._stock_investments),
            },
            "blocked_stocks": list(self._blocked_stocks),
            "config": {
                "daily_loss_limit": self.config.daily_loss_limit,
                "per_stock_limit": self.config.per_stock_limit,
                "max_concurrent_stocks": self.config.max_concurrent_stocks,
                "single_order_limit": self.config.single_order_limit,
                "total_investment_limit": self.config.total_investment_limit,
            },
        }


# ── Mock 테스트 ──────────────────────────────────────────────────────────────
if __name__ == "__main__":
    logging.basicConfig(level=logging.DEBUG)

    cfg = RiskConfig(
        daily_loss_limit=300_000,
        per_stock_limit=1_000_000,
        max_concurrent_stocks=3,
        max_daily_trades=50,
        single_order_limit=500_000,
        total_investment_limit=3_000_000,
    )
    rm = RiskManager(cfg)

    ok, msg = rm.approve_buy("005930", 300_000, "1차 매수")
    print(f"매수 승인: {ok} - {msg}")
    rm.record_buy("005930", 300_000, 67_000, 4)

    ok2, msg2 = rm.approve_buy("000660", 300_000, "1차 매수")
    print(f"매수 승인2: {ok2} - {msg2}")
    rm.record_buy("000660", 300_000, 80_000, 3)

    ok3, msg3 = rm.approve_buy("035420", 300_000, "1차 매수")
    print(f"매수 승인3: {ok3} - {msg3}")
    rm.record_buy("035420", 300_000, 200_000, 1)

    ok4, msg4 = rm.approve_buy("051910", 300_000, "1차 매수")
    print(f"매수 승인4(한도초과예상): {ok4} - {msg4}")

    rm.record_sell("005930", 280_000, 300_000, 4)

    print("\nStatus:", rm.get_status())
