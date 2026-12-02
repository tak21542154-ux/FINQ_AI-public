"""백테스트 엔진 — auto-researchtrading prepare.py 패턴 단순 이식.

Strategy.on_bar() 만 호출하면 매 바마다 target_position 으로 거래 시뮬.
수수료 + 슬리피지 반영, 일일 수익률 기반 Sharpe 계산.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
import pandas as pd

from app.ai.autoresearch.data_source import BarData
from app.ai.autoresearch.scorer import BacktestResult


@dataclass
class _Portfolio:
    cash: float
    equity: float
    positions: dict


def run_backtest(
    strategy,
    series_map: dict[str, pd.DataFrame],
    *,
    initial_capital: float = 100_000.0,
    fee_taker: float = 0.0005,
    fee_slippage: float = 0.0001,
    history_window: int = 500,
) -> BacktestResult:
    """다중 종목 백테스트 — 모든 series 가 동일 길이여야 함.

    Returns: BacktestResult (scorer.compute_score 로 점수 계산 가능)
    """
    symbols = list(series_map.keys())
    if not symbols:
        return _zero_result(initial_capital)

    n = min(len(s) for s in series_map.values())
    if n < history_window + 10:
        return _zero_result(initial_capital)

    cash = initial_capital
    positions: dict[str, float] = {s: 0.0 for s in symbols}
    equities: list[float] = [initial_capital]
    num_trades = 0
    total_turnover = 0.0

    for i in range(history_window, n):
        bar_data: dict[str, BarData] = {}
        for sym, df in series_map.items():
            row = df.iloc[i]
            hist = df.iloc[max(0, i - history_window):i].reset_index(drop=True)
            bar_data[sym] = BarData(
                close=float(row["close"]),
                open=float(row["open"]),
                high=float(row["high"]),
                low=float(row["low"]),
                volume=float(row["volume"]),
                funding_rate=float(row["funding_rate"]),
                history=hist,
            )

        # 현재 equity 계산
        equity = cash
        for sym, notional in positions.items():
            if notional != 0:
                # mark-to-market — notional = signed USD, P&L 은 가격 변화로 반영
                # 단순화: positions[sym] 은 보유 명목가, 가격 변화 시 그대로 반영
                pass
        # positions 갱신은 거래 후 cash 가 처리하므로 equity = cash + sum(positions)
        equity = cash + sum(positions.values())
        equities.append(equity)

        portfolio = _Portfolio(cash=cash, equity=equity, positions=dict(positions))
        try:
            signals = strategy.on_bar(bar_data, portfolio)
        except Exception:
            signals = []

        for sig in signals:
            sym = sig.symbol
            target = sig.target_position
            current = positions.get(sym, 0.0)
            delta = target - current
            if abs(delta) < 1.0:
                continue
            price = bar_data[sym].close
            # 수수료 + 슬리피지
            exec_price = price * (1 + (fee_slippage if delta > 0 else -fee_slippage))
            fee = abs(delta) * fee_taker
            cash -= delta * (exec_price / price)   # delta 만큼 명목가 이동 → cash 감소(매수)/증가(매도)
            cash -= fee
            positions[sym] = target
            num_trades += 1
            total_turnover += abs(delta)

        # 가격 변동에 따른 포지션 P&L 반영
        # positions[sym] 은 명목가 — 다음 바 시작 시 같은 비중 유지를 위해 가격 비율로 조정
        if i + 1 < n:
            for sym in symbols:
                cur_price = series_map[sym].iloc[i]["close"]
                nxt_price = series_map[sym].iloc[i + 1]["close"]
                if cur_price > 0 and positions[sym] != 0:
                    positions[sym] *= (nxt_price / cur_price)

    final_equity = cash + sum(positions.values())
    equities_arr = np.array(equities)
    daily_step = max(1, len(equities_arr) // (n // 24))  # 시간봉 → 일봉 근사
    daily = equities_arr[::daily_step]
    if len(daily) < 5:
        return _zero_result(initial_capital, final_equity=final_equity, num_trades=num_trades)
    daily_rets = np.diff(daily) / daily[:-1]
    mean_r = float(np.mean(daily_rets))
    std_r = float(np.std(daily_rets))
    sharpe = mean_r / std_r * math.sqrt(365) if std_r > 1e-10 else 0.0

    peak = np.maximum.accumulate(equities_arr)
    dd = (peak - equities_arr) / peak
    max_dd_pct = float(np.max(dd) * 100) if len(dd) > 0 else 0.0

    total_return_pct = (final_equity / initial_capital - 1) * 100
    annual_turnover = total_turnover * (365 * 24) / max(n - history_window, 1)

    return BacktestResult(
        sharpe=sharpe,
        total_return_pct=total_return_pct,
        max_drawdown_pct=max_dd_pct,
        num_trades=num_trades,
        annual_turnover=annual_turnover,
        initial_capital=initial_capital,
        final_equity=final_equity,
    )


def _zero_result(initial_capital: float, final_equity: float | None = None, num_trades: int = 0) -> BacktestResult:
    return BacktestResult(
        sharpe=0.0,
        total_return_pct=0.0,
        max_drawdown_pct=0.0,
        num_trades=num_trades,
        annual_turnover=0.0,
        initial_capital=initial_capital,
        final_equity=final_equity if final_equity is not None else initial_capital,
    )
