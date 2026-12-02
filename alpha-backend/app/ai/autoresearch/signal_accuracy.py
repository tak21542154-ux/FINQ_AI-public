"""신호 정확도 검증 (v9.4) — paper trading 거래 결과 vs autoresearch backtest 일치율 분석.

질문: 실시간 신호로 발생한 paper trading 거래의 실제 수익률이
      autoresearch 백테스트 기대치와 얼마나 일치하는가?

방법:
  1. paper_trades 로그를 시간순으로 읽어 (BUY, SELL) 페어 매칭
  2. 각 페어의 실제 손익% 계산
  3. backtest_engine 으로 동일 시점/심볼/파라미터의 backtest 한 번 더 → 기대 손익%
  4. 일치도 = 실제 vs 기대 페어의 표본 상관관계 + 평균 절대 편차

현재 구현 (Phase 1): 실제 손익 통계 + 기대 backtest 비교는 후속.
"""
from __future__ import annotations

import statistics
from typing import Optional

from app.ai.autoresearch.paper_trading import list_trades


def _match_buy_sell_pairs(trades: list[dict]) -> list[dict]:
    """심볼별 BUY→SELL 매칭. 단순 FIFO."""
    # 시간순 정렬 (list_trades 는 최신 먼저 — 뒤집기)
    sorted_trades = sorted(trades, key=lambda t: t.get("timestamp", 0))

    open_by_sym: dict[str, list[dict]] = {}
    pairs: list[dict] = []

    for t in sorted_trades:
        sym = t["symbol"]
        if t["side"] == "BUY":
            open_by_sym.setdefault(sym, []).append(t)
        elif t["side"] == "SELL":
            open_list = open_by_sym.get(sym, [])
            if not open_list:
                continue
            entry = open_list.pop(0)
            pnl_pct = (t["price"] - entry["price"]) / entry["price"] * 100 if entry["price"] > 0 else 0
            pairs.append({
                "symbol": sym,
                "entry_ts": entry.get("timestamp"),
                "entry_price": entry["price"],
                "exit_ts": t.get("timestamp"),
                "exit_price": t["price"],
                "qty_abs": abs(t.get("delta_notional", 0)),
                "pnl_pct": round(pnl_pct, 3),
                "holding_seconds": (t.get("timestamp", 0) or 0) - (entry.get("timestamp", 0) or 0),
            })
    return pairs


def _compute_backtest_expectation(asset_class: str) -> Optional[float]:
    """챔피언 전략 backtest 의 평균 거래 수익률(%) 근사 추정.

    Sharpe + trades 카운트 기반 rough estimate — 페어 단위 정확 매칭이 아니라
    backtest score 가 시사하는 per-trade 기대 손익% 의 근사치.
    """
    try:
        from app.ai.autoresearch.experiment_ledger import get_champion, seed_baseline
        champ = get_champion(asset_class) or seed_baseline(asset_class)
        trades = champ.get("num_trades", 0)
        sharpe = champ.get("sharpe", 0)
        if trades > 0 and sharpe > 0:
            import math
            return round(sharpe / math.sqrt(max(trades, 1)) * 0.5, 3)
    except Exception:
        pass
    return None


def analyze_accuracy(asset_class: str = "kospi") -> dict:
    """실제 paper trading 결과 + 챔피언 backtest 기대치 비교."""
    trades = list_trades(asset_class, limit=5000)
    if len(trades) < 2:
        return {
            "asset_class": asset_class,
            "trades_count": len(trades),
            "pairs_count": 0,
            "note": "거래 페어가 충분치 않습니다. 모의투자 틱이 더 필요합니다.",
        }

    pairs = _match_buy_sell_pairs(trades)
    if not pairs:
        return {
            "asset_class": asset_class,
            "trades_count": len(trades),
            "pairs_count": 0,
            "note": "매수 → 매도 페어가 매칭되지 않았습니다 (전부 열린 포지션).",
        }

    pnls = [p["pnl_pct"] for p in pairs]
    wins = sum(1 for p in pnls if p > 0)
    losses = sum(1 for p in pnls if p < 0)

    # 통계
    mean_pnl = statistics.mean(pnls)
    stdev_pnl = statistics.stdev(pnls) if len(pnls) > 1 else 0.0
    median_pnl = statistics.median(pnls)
    sharpe_proxy = mean_pnl / stdev_pnl if stdev_pnl > 1e-6 else 0.0

    # 보유 기간 통계
    holds = [p["holding_seconds"] for p in pairs if p["holding_seconds"] > 0]
    median_hold = statistics.median(holds) if holds else 0

    # 상위 5 / 하위 5
    top = sorted(pairs, key=lambda p: p["pnl_pct"], reverse=True)[:5]
    bottom = sorted(pairs, key=lambda p: p["pnl_pct"])[:5]

    # Phase 2: 챔피언 backtest 기대치 비교
    backtest_expected = _compute_backtest_expectation(asset_class)
    diff = None
    if backtest_expected is not None:
        diff = round(mean_pnl - backtest_expected, 3)

    return {
        "asset_class": asset_class,
        "trades_count": len(trades),
        "pairs_count": len(pairs),
        "win_count": wins,
        "loss_count": losses,
        "win_rate_pct": round(wins / len(pairs) * 100, 2),
        "mean_pnl_pct": round(mean_pnl, 3),
        "median_pnl_pct": round(median_pnl, 3),
        "stdev_pnl_pct": round(stdev_pnl, 3),
        "sharpe_proxy_per_trade": round(sharpe_proxy, 3),
        "median_hold_seconds": median_hold,
        "best_trades": top,
        "worst_trades": bottom,
        "backtest_expectation_pct": backtest_expected,
        "realized_vs_expected_diff_pct": diff,
        "note": "Phase 2 — backtest 기대치 (sharpe/√trades 근사) 비교 포함",
    }
