"""
백테스팅 시뮬레이터
2026-05-25

기능:
1. 과거 데이터로 전략 검증
2. 수익률, 최대낙폭(MDD), 샤프지수 계산
3. 시뮬레이션 결과 시각화 데이터 생성
4. 다양한 전략 비교
"""
from typing import List, Dict, Optional
from datetime import date, datetime, timedelta
from dataclasses import dataclass, field
import math
import logging

logger = logging.getLogger(__name__)


@dataclass
class BacktestConfig:
    """백테스트 설정"""
    initial_capital: int = 10_000_000  # 초기 자본 (1천만원)
    start_date: str = "2023-01-01"
    #: 백테스트 종료일. ★기본값은 '오늘'★ — 고정 날짜를 박아두면 안 된다.
    #  예전에는 `"2026-05-25"` 가 박혀 있었다. 시간이 갈수록 백테스트가 최근
    #  구간을 **조용히 빼먹은 채** 돌고, 화면에는 그것이 최신 검증 결과처럼
    #  보인다. 고객은 1년 묵은 구간의 수익률로 전략을 고르게 된다(§178).
    #  기간을 좁히고 싶으면 호출부가 명시적으로 넘긴다.
    end_date: str = field(default_factory=lambda: date.today().isoformat())
    commission_rate: float = 0.00015  # 수수료 0.015%
    slippage_rate: float = 0.001  # 슬리피지 0.1%
    max_position_size: float = 0.3  # 단일 종목 최대 30%


@dataclass
class Trade:
    """거래 기록"""
    date: str
    stock_code: str
    stock_name: str
    action: str  # "BUY" | "SELL"
    price: float
    quantity: int
    total_amount: float
    commission: float
    reason: str


@dataclass
class Position:
    """포지션"""
    stock_code: str
    stock_name: str
    quantity: int
    avg_price: float
    current_price: float
    
    @property
    def market_value(self) -> float:
        return self.quantity * self.current_price
    
    @property
    def profit(self) -> float:
        return (self.current_price - self.avg_price) * self.quantity
    
    @property
    def profit_rate(self) -> float:
        return ((self.current_price - self.avg_price) / self.avg_price) * 100


class BacktestEngine:
    """백테스트 엔진"""
    
    def __init__(self, config: BacktestConfig):
        self.config = config
        self.cash = config.initial_capital
        self.positions: Dict[str, Position] = {}
        self.trades: List[Trade] = []
        self.equity_curve: List[Dict] = []  # 자산 곡선
    
    def run_strategy(
        self, 
        strategy_signals: List[Dict],  # [{"date": "2023-01-05", "stock_code": "005930", "action": "BUY", "price": 70000, "quantity": 10}, ...]
        price_data: Dict[str, List[Dict]]  # {"005930": [{"date": "2023-01-01", "close": 69000}, ...]}
    ) -> Dict:
        """
        전략 시뮬레이션 실행
        
        Returns:
            {
                "total_return": 45.3,  # 총 수익률 (%)
                "cagr": 12.5,  # 연평균 수익률 (%)
                "mdd": -15.2,  # 최대 낙폭 (%)
                "sharpe_ratio": 1.8,
                "win_rate": 68.5,  # 승률 (%)
                "total_trades": 125,
                "profit_trades": 86,
                "loss_trades": 39,
                "avg_profit_per_trade": 123000,
                "final_capital": 14530000,
                "equity_curve": [...]
            }
        """
        # 시뮬레이션 초기화
        self.cash = self.config.initial_capital
        self.positions = {}
        self.trades = []
        self.equity_curve = []
        
        # 날짜순 정렬
        sorted_signals = sorted(strategy_signals, key=lambda x: x["date"])
        
        # 각 시그널 처리
        for signal in sorted_signals:
            date = signal["date"]
            stock_code = signal["stock_code"]
            action = signal["action"]
            price = signal["price"]
            quantity = signal.get("quantity", 0)
            
            if action == "BUY":
                self._execute_buy(date, stock_code, signal.get("stock_name", ""), price, quantity, signal.get("reason", ""))
            elif action == "SELL":
                self._execute_sell(date, stock_code, signal.get("stock_name", ""), price, quantity, signal.get("reason", ""))
            
            # 자산 곡선 기록
            total_equity = self._calculate_total_equity(date, price_data)
            self.equity_curve.append({
                "date": date,
                "equity": total_equity,
                "cash": self.cash,
                "positions_value": total_equity - self.cash
            })
        
        # 최종 통계 계산
        stats = self._calculate_statistics()
        
        return stats
    
    def _execute_buy(self, date: str, stock_code: str, stock_name: str, price: float, quantity: int, reason: str):
        """매수 실행"""
        # 수량 자동 계산 (지정 안된 경우)
        if quantity == 0:
            max_invest = self.cash * self.config.max_position_size
            quantity = int(max_invest / price)
        
        total_amount = price * quantity
        commission = total_amount * self.config.commission_rate
        slippage = total_amount * self.config.slippage_rate
        total_cost = total_amount + commission + slippage
        
        # 현금 부족 체크
        if total_cost > self.cash:
            logger.warning(f"현금 부족으로 매수 실패: {stock_name} ({date})")
            return
        
        # 현금 차감
        self.cash -= total_cost
        
        # 포지션 업데이트
        if stock_code in self.positions:
            pos = self.positions[stock_code]
            total_qty = pos.quantity + quantity
            total_cost_basis = (pos.avg_price * pos.quantity) + (price * quantity)
            pos.quantity = total_qty
            pos.avg_price = total_cost_basis / total_qty
        else:
            self.positions[stock_code] = Position(
                stock_code=stock_code,
                stock_name=stock_name,
                quantity=quantity,
                avg_price=price,
                current_price=price
            )
        
        # 거래 기록
        trade = Trade(
            date=date,
            stock_code=stock_code,
            stock_name=stock_name,
            action="BUY",
            price=price,
            quantity=quantity,
            total_amount=total_amount,
            commission=commission + slippage,
            reason=reason
        )
        self.trades.append(trade)
        
        logger.info(f"매수: {stock_name} {quantity}주 @ {price:,}원 ({date})")
    
    def _execute_sell(self, date: str, stock_code: str, stock_name: str, price: float, quantity: int, reason: str):
        """매도 실행"""
        # 포지션 확인
        if stock_code not in self.positions:
            logger.warning(f"포지션 없음으로 매도 실패: {stock_name} ({date})")
            return
        
        pos = self.positions[stock_code]
        
        # 수량 조정 (전량 매도 시)
        if quantity == 0 or quantity > pos.quantity:
            quantity = pos.quantity
        
        total_amount = price * quantity
        commission = total_amount * self.config.commission_rate
        slippage = total_amount * self.config.slippage_rate
        net_proceeds = total_amount - commission - slippage
        
        # 현금 증가
        self.cash += net_proceeds
        
        # 포지션 업데이트
        pos.quantity -= quantity
        if pos.quantity == 0:
            del self.positions[stock_code]
        
        # 거래 기록
        trade = Trade(
            date=date,
            stock_code=stock_code,
            stock_name=stock_name,
            action="SELL",
            price=price,
            quantity=quantity,
            total_amount=total_amount,
            commission=commission + slippage,
            reason=reason
        )
        self.trades.append(trade)
        
        profit = (price - pos.avg_price) * quantity
        logger.info(f"매도: {stock_name} {quantity}주 @ {price:,}원 (손익: {profit:+,.0f}원) ({date})")
    
    def _calculate_total_equity(self, date: str, price_data: Dict) -> float:
        """총 자산 계산"""
        total = self.cash
        
        for stock_code, pos in self.positions.items():
            # 해당 날짜의 가격 찾기
            if stock_code in price_data:
                date_prices = [p for p in price_data[stock_code] if p["date"] == date]
                if date_prices:
                    pos.current_price = date_prices[0]["close"]
            
            total += pos.market_value
        
        return total
    
    def _calculate_statistics(self) -> Dict:
        """통계 계산"""
        if not self.equity_curve:
            return {}
        
        initial = self.config.initial_capital
        final = self.equity_curve[-1]["equity"]
        
        # 총 수익률
        total_return = ((final - initial) / initial) * 100
        
        # CAGR (연평균 수익률)
        start_date = datetime.fromisoformat(self.config.start_date)
        end_date = datetime.fromisoformat(self.config.end_date)
        years = (end_date - start_date).days / 365.25
        cagr = (((final / initial) ** (1 / years)) - 1) * 100 if years > 0 else 0
        
        # MDD (최대 낙폭)
        mdd = self._calculate_mdd()
        
        # 샤프 지수
        sharpe = self._calculate_sharpe_ratio()
        
        # 승률
        buy_trades = [t for t in self.trades if t.action == "BUY"]
        sell_trades = [t for t in self.trades if t.action == "SELL"]
        
        profit_trades = 0
        loss_trades = 0
        total_profit = 0
        
        for sell in sell_trades:
            # 매수가 찾기
            buys = [b for b in buy_trades if b.stock_code == sell.stock_code and b.date <= sell.date]
            if buys:
                avg_buy_price = sum(b.price * b.quantity for b in buys) / sum(b.quantity for b in buys)
                profit = (sell.price - avg_buy_price) * sell.quantity
                total_profit += profit
                
                if profit > 0:
                    profit_trades += 1
                else:
                    loss_trades += 1
        
        total_trades = profit_trades + loss_trades
        win_rate = (profit_trades / total_trades * 100) if total_trades > 0 else 0
        avg_profit_per_trade = total_profit / total_trades if total_trades > 0 else 0
        
        return {
            "total_return": round(total_return, 2),
            "cagr": round(cagr, 2),
            "mdd": round(mdd, 2),
            "sharpe_ratio": round(sharpe, 2),
            "win_rate": round(win_rate, 2),
            "total_trades": total_trades,
            "profit_trades": profit_trades,
            "loss_trades": loss_trades,
            "avg_profit_per_trade": int(avg_profit_per_trade),
            "final_capital": int(final),
            "equity_curve": self.equity_curve,
            "trades": [
                {
                    "date": t.date,
                    "stock_name": t.stock_name,
                    "action": t.action,
                    "price": t.price,
                    "quantity": t.quantity,
                    "total": t.total_amount,
                    "reason": t.reason
                }
                for t in self.trades
            ]
        }
    
    def _calculate_mdd(self) -> float:
        """최대 낙폭 계산"""
        if not self.equity_curve:
            return 0.0
        
        peak = self.equity_curve[0]["equity"]
        max_drawdown = 0.0
        
        for point in self.equity_curve:
            equity = point["equity"]
            if equity > peak:
                peak = equity
            
            drawdown = ((equity - peak) / peak) * 100
            if drawdown < max_drawdown:
                max_drawdown = drawdown
        
        return max_drawdown
    
    def _calculate_sharpe_ratio(self) -> float:
        """샤프 지수 계산"""
        if len(self.equity_curve) < 2:
            return 0.0
        
        # 일일 수익률 계산
        returns = []
        for i in range(1, len(self.equity_curve)):
            prev = self.equity_curve[i-1]["equity"]
            curr = self.equity_curve[i]["equity"]
            daily_return = (curr - prev) / prev
            returns.append(daily_return)
        
        if not returns:
            return 0.0
        
        # 평균 수익률
        avg_return = sum(returns) / len(returns)
        
        # 표준편차
        variance = sum((r - avg_return) ** 2 for r in returns) / len(returns)
        std_dev = math.sqrt(variance)
        
        # 샤프 지수 (무위험 수익률 0 가정)
        sharpe = (avg_return / std_dev) * math.sqrt(252) if std_dev > 0 else 0  # 연율화
        
        return sharpe


# FastAPI 엔드포인트 예시
"""
from fastapi import APIRouter
from app.services.backtesting import BacktestEngine, BacktestConfig

router = APIRouter(prefix="/backtest", tags=["Backtesting"])

@router.post("/run")
async def run_backtest(strategy_name: str):
    config = BacktestConfig(
        initial_capital=10_000_000,
        start_date="2023-01-01",
        # end_date 는 넘기지 않는다 — 기본값(오늘)이 쓰인다.
    )
    
    engine = BacktestEngine(config)
    
    # TODO: 전략 시그널 + 가격 데이터 조회
    strategy_signals = [...]
    price_data = {...}
    
    result = engine.run_strategy(strategy_signals, price_data)
    
    return result
"""
