"""백테스트 점수 계산 (auto-researchtrading 이식, immutable).

score = sharpe × √(min(trades/50, 1.0)) − drawdown_penalty − turnover_penalty

Hard cutoffs (자동 -999):
  num_trades < 10
  max_drawdown > 50%
  final_equity < 50% of initial
"""
from __future__ import annotations

import math
from dataclasses import dataclass


HARD_FAIL = -999.0


@dataclass
class BacktestResult:
    sharpe: float
    total_return_pct: float
    max_drawdown_pct: float
    num_trades: int
    annual_turnover: float
    initial_capital: float
    final_equity: float

    @property
    def score(self) -> float:
        return compute_score(self)


def compute_score(r: BacktestResult) -> float:
    # 하드 컷오프
    if r.num_trades < 10:
        return HARD_FAIL
    if r.max_drawdown_pct > 50:
        return HARD_FAIL
    if r.final_equity < r.initial_capital * 0.5:
        return HARD_FAIL

    trade_scale = math.sqrt(min(r.num_trades / 50, 1.0))
    dd_penalty = max(0.0, r.max_drawdown_pct - 15) * 0.05
    turn_penalty = max(0.0, r.annual_turnover / r.initial_capital - 500) * 0.001

    return r.sharpe * trade_scale - dd_penalty - turn_penalty


def grade(score: float) -> str:
    """점수 등급 — UI 표시용."""
    if score == HARD_FAIL:
        return "❌ 실격"
    if score < 2:
        return "🔴 미달"
    if score < 5:
        return "🟡 기준선"
    if score < 10:
        return "🟢 양호"
    if score < 15:
        return "🔵 우수"
    return "🏆 챔피언"
