"""Paper Trading 통계 계산 — equity 시계열 + 거래 로그로부터 산출.

- 일별 손익 (daily P&L breakdown)
- 종목별 기여도 (per-symbol contribution)
- 누적 Sharpe / Max Drawdown / Win rate
- 가장 큰 수익/손실 거래 Top N
"""
from __future__ import annotations

import math
from collections import defaultdict
from datetime import datetime, timezone, timedelta
from typing import Optional

from app.ai.autoresearch.paper_trading import (
    list_equity_history, list_trades, load_portfolio,
)

KST = timezone(timedelta(hours=9))


def _ts_to_date(ts: int) -> str:
    return datetime.fromtimestamp(ts, KST).strftime("%Y-%m-%d")


def compute_daily_pnl(asset_class: str = "kospi", days: int = 30) -> list[dict]:
    """equity 스냅샷에서 일별 손익 추출.

    각 일의 마지막 스냅샷 equity 를 사용. 전일 마감 대비 변화 = 일일 손익.
    """
    history = list_equity_history(asset_class, limit=5000)
    if len(history) < 2:
        return []

    # 일별 마지막 스냅샷
    by_day: dict[str, dict] = {}
    for snap in history:
        date_str = _ts_to_date(snap["ts"])
        by_day[date_str] = snap   # 마지막이 살아남음

    sorted_days = sorted(by_day.keys())[-days:]
    if not sorted_days:
        return []

    out: list[dict] = []
    prev_eq: Optional[float] = None
    for d in sorted_days:
        eq = by_day[d]["equity"]
        if prev_eq is None:
            pnl_abs = 0.0
            pnl_pct = 0.0
        else:
            pnl_abs = eq - prev_eq
            pnl_pct = (eq / prev_eq - 1) * 100 if prev_eq > 0 else 0
        out.append({
            "date": d,
            "equity": round(eq, 2),
            "pnl_abs": round(pnl_abs, 2),
            "pnl_pct": round(pnl_pct, 3),
        })
        prev_eq = eq
    return out


def compute_symbol_contribution(asset_class: str = "kospi", days: int = 30) -> list[dict]:
    """종목별 누적 거래량 + 추정 손익 (단순 — close-to-close 합산)."""
    since_ts = int((datetime.now() - timedelta(days=days)).timestamp())
    trades = list_trades(asset_class, limit=5000)
    trades = [t for t in trades if t.get("timestamp", 0) >= since_ts]

    if not trades:
        return []

    agg: dict[str, dict] = defaultdict(lambda: {
        "trades": 0,
        "buy_notional": 0.0,
        "sell_notional": 0.0,
        "fees": 0.0,
        "last_price": 0.0,
    })
    for t in trades:
        sym = t["symbol"]
        a = agg[sym]
        a["trades"] += 1
        if t["side"] == "BUY":
            a["buy_notional"] += t["delta_notional"]
        else:
            a["sell_notional"] += abs(t["delta_notional"])
        a["fees"] += t.get("fee", 0)
        a["last_price"] = t["price"]

    # 현재 보유 포지션
    pf = load_portfolio(asset_class)
    positions = {p.symbol: p for p in (pf.positions.values() if pf else [])}

    out: list[dict] = []
    for sym, a in agg.items():
        pos = positions.get(sym)
        # 단순 실현/미실현 분리
        realized = a["sell_notional"] - a["buy_notional"] + (pos.notional if pos else 0) - a["fees"]
        out.append({
            "symbol": sym,
            "trades": a["trades"],
            "buy_notional": round(a["buy_notional"], 2),
            "sell_notional": round(a["sell_notional"], 2),
            "fees": round(a["fees"], 4),
            "current_position": round(pos.notional, 2) if pos else 0,
            "estimated_pnl": round(realized, 2),
        })
    return sorted(out, key=lambda x: abs(x["estimated_pnl"]), reverse=True)


def compute_lifetime_metrics(asset_class: str = "kospi") -> dict:
    """누적 Sharpe / Max DD / Win rate (틱 단위 기준)."""
    history = list_equity_history(asset_class, limit=10000)
    if len(history) < 5:
        return {
            "ticks": len(history),
            "sharpe_tick": 0.0,
            "max_drawdown_pct": 0.0,
            "winning_ticks": 0,
            "losing_ticks": 0,
            "win_rate_pct": 0.0,
        }

    equities = [h["equity"] for h in history]
    # 틱당 수익률
    rets = []
    for i in range(1, len(equities)):
        if equities[i - 1] > 0:
            rets.append((equities[i] - equities[i - 1]) / equities[i - 1])

    if not rets:
        return {"ticks": len(history), "sharpe_tick": 0.0, "max_drawdown_pct": 0.0,
                "winning_ticks": 0, "losing_ticks": 0, "win_rate_pct": 0.0}

    mean_r = sum(rets) / len(rets)
    var = sum((r - mean_r) ** 2 for r in rets) / len(rets)
    std_r = math.sqrt(var) if var > 0 else 1e-10
    # 틱이 시간 단위 명확하지 않으므로 정규화 없는 Raw Sharpe
    sharpe_tick = mean_r / std_r * math.sqrt(len(rets)) if std_r > 1e-10 else 0.0

    # Max drawdown
    peak = equities[0]
    max_dd = 0.0
    for eq in equities:
        peak = max(peak, eq)
        if peak > 0:
            dd = (peak - eq) / peak
            max_dd = max(max_dd, dd)

    wins = sum(1 for r in rets if r > 0)
    losses = sum(1 for r in rets if r < 0)
    win_rate = (wins / (wins + losses) * 100) if (wins + losses) > 0 else 0

    return {
        "ticks": len(history),
        "sharpe_tick": round(sharpe_tick, 3),
        "max_drawdown_pct": round(max_dd * 100, 3),
        "winning_ticks": wins,
        "losing_ticks": losses,
        "win_rate_pct": round(win_rate, 2),
    }


def get_full_stats(asset_class: str = "kospi", days: int = 30) -> dict:
    return {
        "asset_class": asset_class,
        "lifetime": compute_lifetime_metrics(asset_class),
        "daily_pnl": compute_daily_pnl(asset_class, days=days),
        "symbol_contribution": compute_symbol_contribution(asset_class, days=days),
    }
