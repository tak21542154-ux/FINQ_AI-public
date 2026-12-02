"""부분체결 / FIFO 평균단가 누적기 (v9 — 2026-05-10)

거래소/증권사 부분 체결(Partial Fill) 데이터를 받아서 보유 포지션의
- 평균단가 (가중평균, weighted average)
- 수량
- 실현손익 (sell 시)
를 정확히 계산.

증권사 API 가 부분체결을 chunk 단위로 push 할 때 (예: 1000주 주문 → 300/400/300 분할체결)
각 fill 마다 호출하면 누적적으로 평균단가가 정확하게 갱신됨.

순수 함수 모듈 — DB 의존성 없음. 테스트하기 쉬움.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import List, Optional


@dataclass
class HoldingState:
    """보유 종목 상태 — 평균단가/수량/누적 비용/실현손익."""
    qty: float = 0.0
    avg_price: float = 0.0
    realized_pnl: float = 0.0   # 누적 실현 손익
    total_buy_cost: float = 0.0  # 누적 매수 원가 (수수료 포함)
    total_sell_revenue: float = 0.0  # 누적 매도 총수익

    @property
    def cost_basis(self) -> float:
        """현재 보유 평가원가 (qty * avg_price)."""
        return self.qty * self.avg_price


@dataclass
class Lot:
    """FIFO 매수 로트 — 매도 시 가장 오래된 로트부터 차감."""
    qty: float
    price: float          # 수수료 포함 단가 (실제 평균단가에 들어가는 값)
    timestamp: float = 0.0


def apply_buy_fill(
    state: HoldingState,
    fill_qty: float,
    fill_price: float,
    fee: float = 0.0,
) -> HoldingState:
    """매수 부분체결 적용 — 가중평균 갱신.

    fill_price 는 실제 체결가 (수수료 별도). fee 는 KRW 단위.
    avg_price 에는 (체결가 + per-unit fee) 가 반영된 effective price 적용.
    """
    if fill_qty <= 0:
        return state

    # 단위당 effective 단가 = 체결가 + (수수료 / 수량)
    effective_unit_price = fill_price + (fee / fill_qty if fill_qty > 0 else 0.0)
    new_qty = state.qty + fill_qty

    if new_qty <= 0:
        return state  # 비정상 — 무시

    # 가중평균 — (기존 qty * 기존 avg + 신규 qty * 신규 단가) / 합산 qty
    new_avg = (state.qty * state.avg_price + fill_qty * effective_unit_price) / new_qty

    state.qty = new_qty
    state.avg_price = new_avg
    state.total_buy_cost += fill_qty * fill_price + fee
    return state


def apply_sell_fill(
    state: HoldingState,
    fill_qty: float,
    fill_price: float,
    fee: float = 0.0,
) -> HoldingState:
    """매도 부분체결 적용 — 실현손익 누적, 평균단가는 유지 (포지션 청산 시 0).

    realized_pnl += (fill_price - avg_price) * fill_qty - fee
    """
    if fill_qty <= 0:
        return state
    if fill_qty > state.qty + 1e-9:
        # 보유 수량 초과 매도 — 보유분까지만 반영 (정상 흐름에서는 발생하면 안됨)
        fill_qty = state.qty

    pnl = (fill_price - state.avg_price) * fill_qty - fee
    state.realized_pnl += pnl
    state.total_sell_revenue += fill_qty * fill_price - fee
    state.qty -= fill_qty
    if state.qty <= 1e-9:
        state.qty = 0.0
        state.avg_price = 0.0
    return state


# ── FIFO 로트 기반 정확한 실현손익 (선택적, 코인 세금 계산 시 유용) ───────────

@dataclass
class FIFOAccumulator:
    """FIFO 로트 기반 정확한 실현손익 계산기.

    가중평균보다 정밀 — 매수가 다른 시점의 로트들이 분리되어 매도 시점에 가장 오래된
    로트부터 차감. 코인 세금 계산 (LIFO/FIFO/평균법) 시 유용.
    """
    lots: List[Lot] = field(default_factory=list)
    realized_pnl: float = 0.0

    @property
    def qty(self) -> float:
        return sum(l.qty for l in self.lots)

    @property
    def avg_price(self) -> float:
        q = self.qty
        if q <= 0:
            return 0.0
        return sum(l.qty * l.price for l in self.lots) / q

    def buy(self, qty: float, price: float, fee: float = 0.0, ts: float = 0.0) -> None:
        if qty <= 0:
            return
        effective = price + (fee / qty if qty > 0 else 0.0)
        self.lots.append(Lot(qty=qty, price=effective, timestamp=ts))

    def sell(self, qty: float, price: float, fee: float = 0.0) -> float:
        """FIFO 차감 — 가장 오래된 로트부터. 이번 매도의 실현손익 반환."""
        if qty <= 0:
            return 0.0
        remaining = qty
        pnl = -fee
        while remaining > 1e-9 and self.lots:
            lot = self.lots[0]
            take = min(remaining, lot.qty)
            pnl += (price - lot.price) * take
            lot.qty -= take
            remaining -= take
            if lot.qty <= 1e-9:
                self.lots.pop(0)
        self.realized_pnl += pnl
        return pnl


# ── DB 연동 어댑터 — Holding 모델 in-place 갱신 ──────────────────────────────

def update_holding_from_fill(
    holding,  # app.models.models.Holding
    side: str,                # "buy" | "sell"
    fill_qty: float,
    fill_price: float,
    fee: float = 0.0,
) -> Optional[float]:
    """SQLAlchemy Holding 인스턴스에 부분체결을 적용 (in-place).

    side == "sell" 인 경우 실현손익(KRW) 반환, 그 외 None.
    호출 후 db.commit() 필요.
    """
    state = HoldingState(qty=float(holding.quantity or 0), avg_price=float(holding.avg_price or 0))
    if side == "buy":
        apply_buy_fill(state, fill_qty, fill_price, fee)
        holding.quantity = state.qty
        holding.avg_price = state.avg_price
        return None
    if side == "sell":
        before_pnl = state.realized_pnl
        apply_sell_fill(state, fill_qty, fill_price, fee)
        holding.quantity = state.qty
        holding.avg_price = state.avg_price
        return state.realized_pnl - before_pnl
    return None
