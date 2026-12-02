"""페이퍼 트레이딩 — 실시간 시세 + 가상 주문"""
from dataclasses import dataclass, field
from typing import Dict, List
from datetime import datetime


@dataclass
class PaperPosition:
    code: str
    name: str
    qty: int
    avg_price: float
    current_round: int = 0
    entry_time: str = ""


@dataclass
class PaperPortfolio:
    initial_cash: float = 10_000_000
    cash: float = 10_000_000
    positions: Dict[str, PaperPosition] = field(default_factory=dict)
    order_history: List[dict] = field(default_factory=list)
    is_running: bool = False

    @property
    def total_value(self) -> float:
        stock_value = sum(
            pos.qty * pos.avg_price for pos in self.positions.values()
        )
        return self.cash + stock_value

    @property
    def total_pnl(self) -> float:
        return self.total_value - self.initial_cash

    @property
    def total_pnl_pct(self) -> float:
        return round((self.total_value / self.initial_cash - 1) * 100, 2)


class PaperTrader:
    """페이퍼 트레이딩 엔진"""

    def __init__(self, initial_cash: float = 10_000_000):
        self.portfolio = PaperPortfolio(initial_cash=initial_cash, cash=initial_cash)
        self._running = False

    def start(self):
        self.portfolio.is_running = True
        self._running = True

    def stop(self):
        self.portfolio.is_running = False
        self._running = False

    def buy(self, code: str, name: str, qty: int, price: float, slippage: float = 0.001) -> dict:
        """가상 매수 (슬리피지 반영)"""
        actual_price = price * (1 + slippage)  # 매수 시 약간 높게
        cost = qty * actual_price

        if cost > self.portfolio.cash:
            return {"success": False, "message": "잔액 부족"}

        self.portfolio.cash -= cost

        if code in self.portfolio.positions:
            pos = self.portfolio.positions[code]
            total_qty = pos.qty + qty
            pos.avg_price = (pos.avg_price * pos.qty + actual_price * qty) / total_qty
            pos.qty = total_qty
            pos.current_round += 1
        else:
            self.portfolio.positions[code] = PaperPosition(
                code=code, name=name, qty=qty, avg_price=actual_price,
                current_round=1, entry_time=datetime.now().isoformat()
            )

        order = {
            "time": datetime.now().isoformat(),
            "type": "buy", "code": code, "name": name,
            "qty": qty, "price": round(actual_price),
            "cost": round(cost), "cash_after": round(self.portfolio.cash),
        }
        self.portfolio.order_history.append(order)
        return {"success": True, **order}

    def sell(self, code: str, qty: int, price: float, slippage: float = 0.001) -> dict:
        """가상 매도 (슬리피지 반영)"""
        if code not in self.portfolio.positions:
            return {"success": False, "message": "보유 종목 없음"}

        pos = self.portfolio.positions[code]
        if qty > pos.qty:
            return {"success": False, "message": "보유 수량 초과"}

        actual_price = price * (1 - slippage)  # 매도 시 약간 낮게
        revenue = qty * actual_price
        profit = (actual_price - pos.avg_price) * qty

        self.portfolio.cash += revenue
        pos.qty -= qty

        if pos.qty == 0:
            del self.portfolio.positions[code]

        order = {
            "time": datetime.now().isoformat(),
            "type": "sell", "code": code, "name": pos.name if code in self.portfolio.positions else "",
            "qty": qty, "price": round(actual_price),
            "revenue": round(revenue), "profit": round(profit),
            "pnl_pct": round(profit / (pos.avg_price * qty) * 100, 2),
            "cash_after": round(self.portfolio.cash),
        }
        self.portfolio.order_history.append(order)
        return {"success": True, **order}

    def get_portfolio(self) -> dict:
        """포트폴리오 현황"""
        positions = []
        for code, pos in self.portfolio.positions.items():
            positions.append({
                "code": pos.code, "name": pos.name,
                "qty": pos.qty, "avg_price": round(pos.avg_price),
                "current_round": pos.current_round,
                "entry_time": pos.entry_time,
            })

        return {
            "is_running": self.portfolio.is_running,
            "initial_cash": self.portfolio.initial_cash,
            "cash": round(self.portfolio.cash),
            "total_value": round(self.portfolio.total_value),
            "total_pnl": round(self.portfolio.total_pnl),
            "total_pnl_pct": self.portfolio.total_pnl_pct,
            "positions": positions,
            "order_count": len(self.portfolio.order_history),
            "recent_orders": self.portfolio.order_history[-10:],
        }


# 글로벌 인스턴스
paper_trader = PaperTrader()
