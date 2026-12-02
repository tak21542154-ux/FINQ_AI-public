"""페어 트레이딩 (Pair Trading / Market-Neutral)
==================================================

두 자산의 가격 비율(스프레드)이 평균에서 ±N 표준편차를 초과하면 비싼 쪽 매도 +
싼 쪽 매수 → 평균 회귀 시 청산. 대표 예: KODEX 200 (069500) vs KODEX 인버스 (114800).

★ 한국 시장 특화 케이스 ★
- KODEX 200 vs KODEX 인버스 : 음의 상관 (구조적 페어)
- 삼성전자 vs SK하이닉스    : 동일 섹터 양의 상관
- KODEX 코스닥150 vs KODEX 인버스 코스닥150

스프레드 정의
-------------
    log_spread = ln(P_A / P_B)   (또는 P_A − β × P_B, β = OLS 헷지 비율)
    z_score    = (spread − μ) / σ   (rolling N-period 윈도우)

진입
    z_score >  entry_z : A 매도 + B 매수 (스프레드 하락 베팅) — long_leg = B
    z_score < -entry_z : A 매수 + B 매도 (스프레드 상승 베팅) — long_leg = A

청산
    |z_score| < exit_z (보통 0.5 또는 0)

알파시스템 구현 노트
--------------------
- ScheduledStrategy 는 한 종목만 등록 가능 → 페어는 **두 개의 ScheduledStrategy**
  를 동시 등록하는 구조 (헷지 짝). 본 모듈은 페어 평가만 담당, 양쪽 주문은 호출자.
- 인버스 ETF 는 KOSPI 와 음의 상관 → spread = P_A + P_B 가 거의 일정 → 페어 트레이딩
  보다는 헷지 용도. spread_type='additive' 옵션으로 지원.

참조
----
- https://blog.quantinsti.com/pairs-trading-basics/
- https://link.springer.com/article/10.1057/s41260-025-00416-0 (Cointegration ETF Pairs)
- https://www.interactivebrokers.com/campus/ibkr-quant-news/pairs-trading-basics-correlation-cointegration-and-strategy-part-i/

자산군: 국내주식 (KODEX 200/인버스, 섹터 ETF) / 해외주식 (SPY/IWM)
적합도: 중 — 두 종목 동시 등록 필요, 거래비용 영향 큼. 사용자 사전 동의 (페어) 형태로 합법.
"""
from __future__ import annotations

import math
from typing import Any, Dict, Optional, Tuple

from . import BacktestResult, Signal, register

try:
    import pandas as pd
except ImportError:  # pragma: no cover
    pd = None  # type: ignore[assignment]


NAME = "pair_trading"


def default_params() -> Dict[str, Any]:
    return {
        "symbol_a": "069500",       # KODEX 200
        "symbol_b": "114800",       # KODEX 인버스
        "spread_type": "log_ratio", # 'log_ratio' | 'difference' | 'additive'
        "lookback": 60,
        "entry_z": 2.0,
        "exit_z": 0.5,
        "stop_z": 4.0,              # 발산 시 손절
        "leg_size": 500_000,        # 한 쪽 다리당 금액 (KRW)
    }


def meta() -> Dict[str, Any]:
    return {
        "display_name": "페어 트레이딩 (Market-Neutral)",
        "category": "통계차익",
        "asset_classes": ["stock", "us_stock", "crypto", "spot"],
        "timeframe": "1d / 1h",
        "description": "두 자산의 스프레드 z-score 가 임계 초과 시 양방향 진입 → 평균 회귀 시 청산.",
        "params_schema": {
            "symbol_a": {"type": "str", "default": "069500"},
            "symbol_b": {"type": "str", "default": "114800"},
            "spread_type": {"type": "str", "options": ["log_ratio", "difference", "additive"], "default": "log_ratio"},
            "lookback": {"type": "int", "min": 20, "max": 250, "default": 60},
            "entry_z": {"type": "float", "min": 1.0, "max": 4.0, "default": 2.0},
            "exit_z": {"type": "float", "min": 0.0, "max": 2.0, "default": 0.5},
            "stop_z": {"type": "float", "min": 2.0, "max": 6.0, "default": 4.0},
            "leg_size": {"type": "float", "min": 10000.0, "default": 500_000.0},
        },
        "risk_level": "중",
        "notes": "두 ScheduledStrategy 를 동시 등록하여 페어 운영. 인버스 ETF 헷지에는 spread_type='additive' 권장.",
    }


# ── 스프레드 계산 ────────────────────────────────────────────────────────────


def _compute_spread(a: float, b: float, mode: str) -> Optional[float]:
    """두 가격으로부터 스프레드 계산."""
    if a <= 0 or b <= 0:
        return None
    if mode == "log_ratio":
        return math.log(a / b)
    if mode == "difference":
        return a - b
    if mode == "additive":
        return a + b
    return None


def _zscore(series, lookback: int):
    """rolling z-score Series 반환."""
    mean = series.rolling(window=lookback, min_periods=lookback).mean()
    std = series.rolling(window=lookback, min_periods=lookback).std(ddof=0)
    return (series - mean) / std.replace(0, 1e-9)


def _to_pair_frame(candles: Any):
    """페어 평가용 캔들 구조.

    Expected:
      - pandas DataFrame with columns ['close_a', 'close_b']
        또는 ['a', 'b']
      - dict {"a": [...], "b": [...]}
      - list of dict [{a: ..., b: ...}, ...]
    """
    if pd is None:
        raise RuntimeError("페어 트레이딩에는 pandas 가 필요합니다.")
    if isinstance(candles, pd.DataFrame):
        df = candles
        if "close_a" in df.columns and "close_b" in df.columns:
            return df[["close_a", "close_b"]].rename(columns={"close_a": "a", "close_b": "b"})
        if "a" in df.columns and "b" in df.columns:
            return df[["a", "b"]]
    if isinstance(candles, dict):
        a_list = candles.get("a") or candles.get("close_a") or []
        b_list = candles.get("b") or candles.get("close_b") or []
        if len(a_list) == len(b_list) and len(a_list) > 0:
            return pd.DataFrame({"a": a_list, "b": b_list})
    if isinstance(candles, list) and candles and isinstance(candles[0], dict):
        return pd.DataFrame([{"a": r.get("a"), "b": r.get("b")} for r in candles])
    raise ValueError("페어 캔들 구조 불일치 — 필요: DataFrame(close_a, close_b) 또는 dict({'a':[], 'b':[]})")


# ── 평가 ─────────────────────────────────────────────────────────────────────


def evaluate(symbol: str, candles: Any, params: Optional[Dict[str, Any]] = None) -> Signal:
    """페어 z-score 평가.

    Returns Signal.action:
        'buy'  : meta['leg'] 가 'a' 또는 'b' (싼 쪽 매수, 비싼 쪽 매도는 호출자가)
        'sell' : 청산 신호 (양 다리 청산)
        'hold' : 임계 미도달
    """
    p = {**default_params(), **(params or {})}
    df = _to_pair_frame(candles)
    if len(df) < p["lookback"] + 1:
        return Signal(action="hold", reason="페어 데이터 부족")

    spreads = df.apply(lambda r: _compute_spread(float(r["a"]), float(r["b"]), p["spread_type"]), axis=1)
    z = _zscore(spreads, p["lookback"])
    last_z = z.iloc[-1]
    if pd is None or pd.isna(last_z):
        return Signal(action="hold", reason="z-score 미산출")

    last_z = float(last_z)
    last_a = float(df["a"].iloc[-1])
    last_b = float(df["b"].iloc[-1])
    meta_dict = {
        "z_score": last_z,
        "spread": float(spreads.iloc[-1]) if not pd.isna(spreads.iloc[-1]) else 0.0,
        "price_a": last_a,
        "price_b": last_b,
        "leg_size": p["leg_size"],
    }

    # 손절 — 발산
    if abs(last_z) >= p["stop_z"]:
        return Signal(
            action="sell",
            price=0.0,
            qty=0,
            reason=f"발산 손절 |z|={abs(last_z):.2f} ≥ {p['stop_z']}",
            confidence=1.0,
            meta={**meta_dict, "exit_reason": "diverge_stop"},
        )

    # 청산 — 평균 회귀
    if abs(last_z) <= p["exit_z"]:
        return Signal(
            action="sell",
            price=0.0,
            qty=0,
            reason=f"평균 회귀 청산 |z|={abs(last_z):.2f} ≤ {p['exit_z']}",
            confidence=0.8,
            meta={**meta_dict, "exit_reason": "mean_reversion"},
        )

    # 진입
    if last_z >= p["entry_z"]:
        # 스프레드 큰 상태 → A 비싸짐 → A 매도, B 매수 (long_leg = B)
        qty_b = p["leg_size"] / last_b if last_b > 0 else 0
        return Signal(
            action="buy",
            price=last_b,
            qty=qty_b,
            reason=f"z={last_z:.2f} ≥ {p['entry_z']} → A 매도 + B 매수",
            confidence=min(0.5 + (abs(last_z) - p["entry_z"]) * 0.1, 1.0),
            meta={**meta_dict, "long_leg": "b", "short_leg": "a"},
        )
    if last_z <= -p["entry_z"]:
        qty_a = p["leg_size"] / last_a if last_a > 0 else 0
        return Signal(
            action="buy",
            price=last_a,
            qty=qty_a,
            reason=f"z={last_z:.2f} ≤ −{p['entry_z']} → A 매수 + B 매도",
            confidence=min(0.5 + (abs(last_z) - p["entry_z"]) * 0.1, 1.0),
            meta={**meta_dict, "long_leg": "a", "short_leg": "b"},
        )

    return Signal(action="hold", reason=f"z={last_z:.2f} (임계 ±{p['entry_z']})", meta=meta_dict)


# ── 백테스트 ─────────────────────────────────────────────────────────────────


def backtest(candles: Any, params: Optional[Dict[str, Any]] = None) -> BacktestResult:
    """페어 백테스트.

    포지션: -1 (a short, b long) | 0 (flat) | +1 (a long, b short)
    PnL = leg_size × (변동 합산)
    """
    if pd is None:
        raise RuntimeError("백테스트에는 pandas 가 필요합니다.")
    p = {**default_params(), **(params or {})}
    df = _to_pair_frame(candles).reset_index(drop=True)
    if len(df) < p["lookback"] + 1:
        raise ValueError("페어 백테스트 데이터 부족")

    spreads = df.apply(lambda r: _compute_spread(float(r["a"]), float(r["b"]), p["spread_type"]), axis=1)
    z = _zscore(spreads, p["lookback"])

    initial_equity = 1_000_000.0
    equity = initial_equity
    pos = 0  # -1 / 0 / +1
    entry_a: Optional[float] = None
    entry_b: Optional[float] = None
    trades: list[Dict[str, Any]] = []
    leg = p["leg_size"]
    returns: list[float] = []

    for i in range(p["lookback"], len(df)):
        zi = z.iloc[i]
        if pd.isna(zi):
            continue
        zi = float(zi)
        a = float(df["a"].iloc[i])
        b = float(df["b"].iloc[i])

        if pos == 0:
            if zi >= p["entry_z"]:
                pos = -1
                entry_a, entry_b = a, b
            elif zi <= -p["entry_z"]:
                pos = +1
                entry_a, entry_b = a, b
        else:
            should_close = abs(zi) <= p["exit_z"] or abs(zi) >= p["stop_z"]
            if should_close and entry_a and entry_b:
                ret_a = (a - entry_a) / entry_a
                ret_b = (b - entry_b) / entry_b
                if pos == +1:
                    pnl_pct = ret_a - ret_b
                else:
                    pnl_pct = ret_b - ret_a
                pnl = leg * pnl_pct
                equity += pnl
                returns.append(pnl / initial_equity)
                trades.append({
                    "ts": i,
                    "entry_a": entry_a,
                    "entry_b": entry_b,
                    "exit_a": a,
                    "exit_b": b,
                    "pnl_pct": pnl_pct * 100,
                    "pos": pos,
                    "is_win": pnl > 0,
                })
                pos = 0
                entry_a = entry_b = None

    wins = sum(1 for t in trades if t["is_win"])
    win_rate = wins / len(trades) if trades else 0.0
    total_return = (equity - initial_equity) / initial_equity * 100
    sharpe = 0.0
    if len(returns) > 1:
        mean = sum(returns) / len(returns)
        var = sum((r - mean) ** 2 for r in returns) / (len(returns) - 1)
        std = var ** 0.5
        if std > 0:
            sharpe = (mean / std) * (252 ** 0.5)

    return BacktestResult(
        trades=trades,
        total_return_pct=total_return,
        win_rate=win_rate,
        max_drawdown_pct=0.0,
        sharpe=sharpe,
        trade_count=len(trades),
        final_equity=equity,
        initial_equity=initial_equity,
    )


register(
    NAME,
    evaluate=evaluate,
    backtest=backtest,
    default_params=default_params,
    meta=meta,
    requires_user_consent=True,
)
