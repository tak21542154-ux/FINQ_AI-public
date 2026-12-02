"""Dollar Cost Averaging (DCA) 전략
====================================

정해진 주기(일/주/월)에 정해진 금액을 매수하는 시간 분산 매수. 가장 보수적인
시스템트레이딩 — 시장 타이밍 불가능 가정. 코인/장기 적립식 ETF 에 적합.

옵션
----
- volatility_boost : 변동성이 평균 대비 N배 이상이면 매수액을 M배 증액 (저점 매집)
- min_drawdown_pct : 직전 고점 대비 N% 이상 하락 시에만 매수 (선택)

참조
----
- https://thepythonlab.medium.com/python-crypto-backtesting-dca-volatility-adaptive-strategy-from-scratch-7ae02fbb0820
- https://github.com/timvvvht/Backtester
- alpha-backend/app/services/coin_strategy_engine.py::DCAStrategy

자산군: 코인현물 / 해외주식 (ETF 적립) / 국내주식 (KODEX 200 적립 등)
적합도: 상 — 사용자가 사전 동의한 '매월 X원 적립'은 한국 자본시장법상 가장 안전한 형태.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, Optional

from . import BacktestResult, Signal, register

try:
    import pandas as pd
except ImportError:  # pragma: no cover
    pd = None  # type: ignore[assignment]


NAME = "dca"


def default_params() -> Dict[str, Any]:
    return {
        "interval": "daily",       # 'daily' | 'weekly' | 'monthly'
        "buy_time_hhmm": "09:00",  # 매수 시각 (한국시각)
        "amount": 50_000,          # 회당 매수 금액 (KRW 또는 quote 통화)
        "volatility_boost": False, # 변동성 가속 매수
        "boost_threshold_pct": 5.0,  # 일중 변동 N% 초과 시
        "boost_multiplier": 2.0,
        "min_drawdown_pct": 0.0,   # 직전 N봉 고점 대비 N% 하락 시에만 매수 (0=무시)
        "drawdown_lookback": 30,
    }


def meta() -> Dict[str, Any]:
    return {
        "display_name": "Dollar Cost Averaging (DCA)",
        "category": "적립식",
        "asset_classes": ["stock", "us_stock", "crypto", "spot"],
        "timeframe": "1d / 1w / 1mo",
        "description": "정해진 주기에 정액 매수 — 시간 분산. 변동성 가속 옵션.",
        "params_schema": {
            "interval": {"type": "str", "options": ["daily", "weekly", "monthly"], "default": "daily"},
            "buy_time_hhmm": {"type": "str", "default": "09:00"},
            "amount": {"type": "float", "min": 5000.0, "default": 50_000.0},
            "volatility_boost": {"type": "bool", "default": False},
            "boost_threshold_pct": {"type": "float", "min": 1.0, "max": 30.0, "default": 5.0},
            "boost_multiplier": {"type": "float", "min": 1.0, "max": 10.0, "default": 2.0},
            "min_drawdown_pct": {"type": "float", "min": 0.0, "max": 50.0, "default": 0.0},
            "drawdown_lookback": {"type": "int", "min": 5, "max": 365, "default": 30},
        },
        "risk_level": "하",
    }


def _should_buy_today(interval: str, last_buy_date: Optional[str], now: datetime) -> bool:
    """주기에 따라 오늘 매수 여부 결정."""
    today_str = now.strftime("%Y-%m-%d")
    if not last_buy_date:
        return True
    if interval == "daily":
        return last_buy_date != today_str
    try:
        last_dt = datetime.strptime(last_buy_date, "%Y-%m-%d")
    except ValueError:
        return True
    delta = (now.replace(tzinfo=None) - last_dt).days
    if interval == "weekly":
        return delta >= 7
    if interval == "monthly":
        return delta >= 28
    return False


def evaluate(symbol: str, candles: Any, params: Optional[Dict[str, Any]] = None) -> Signal:
    """DCA 신호 — 오늘 매수해야 하면 'buy', 아니면 'hold'.

    state(last_buy_date) 는 params['_last_buy_date'] 로 전달 (호출자가 관리).
    """
    p = {**default_params(), **(params or {})}
    last_buy_date = p.get("_last_buy_date")
    now = datetime.now(timezone.utc)
    if not _should_buy_today(p["interval"], last_buy_date, now):
        return Signal(action="hold", reason=f"{p['interval']} 주기 미도래")

    # 현재가
    current = 0.0
    high_lookback = []
    if pd is not None and isinstance(candles, pd.DataFrame) and len(candles) > 0:
        current = float(candles["close"].iloc[-1])
        if "high" in candles.columns:
            high_lookback = candles["high"].tail(p["drawdown_lookback"]).tolist()
    elif isinstance(candles, list) and candles:
        current = float(candles[-1].get("close") or 0)
    elif isinstance(candles, dict):
        current = float(candles.get("close") or candles.get("price") or 0)

    if current <= 0:
        return Signal(action="hold", reason="현재가 0")

    amount = p["amount"]
    reason_parts = [f"{p['interval']} 적립"]

    # 낙폭 조건
    if p["min_drawdown_pct"] > 0 and high_lookback:
        peak = max(float(x) for x in high_lookback)
        dd_pct = (peak - current) / peak * 100 if peak > 0 else 0
        if dd_pct < p["min_drawdown_pct"]:
            return Signal(
                action="hold",
                reason=f"낙폭 부족 {dd_pct:.1f}% < {p['min_drawdown_pct']}%",
                meta={"drawdown_pct": dd_pct, "peak": peak},
            )
        reason_parts.append(f"낙폭 -{dd_pct:.1f}%")

    # 변동성 가속
    if p["volatility_boost"] and pd is not None and isinstance(candles, pd.DataFrame) and len(candles) > 0:
        last = candles.iloc[-1]
        h = float(last.get("high", current))
        lo = float(last.get("low", current))
        op = float(last.get("open", current))
        if op > 0:
            range_pct = (h - lo) / op * 100
            if range_pct >= p["boost_threshold_pct"]:
                amount *= p["boost_multiplier"]
                reason_parts.append(f"변동성 가속 ×{p['boost_multiplier']}")

    qty = amount / current if current > 0 else 0
    return Signal(
        action="buy",
        price=current,
        qty=qty,
        reason=" | ".join(reason_parts) + f" amount={amount:.0f}",
        confidence=0.6,
        meta={"amount": amount, "interval": p["interval"], "current": current},
    )


def backtest(candles: Any, params: Optional[Dict[str, Any]] = None) -> BacktestResult:
    """DCA 백테스트 — 매 N봉(일/주/월)마다 정액 매수, 끝까지 보유.

    수익률 = (마지막 종가 × 누적 수량 − 누적 투자금) / 누적 투자금
    """
    if pd is None:
        raise RuntimeError("백테스트에는 pandas 가 필요합니다.")
    p = {**default_params(), **(params or {})}
    df = candles if isinstance(candles, pd.DataFrame) else pd.DataFrame(candles)
    if "close" not in df.columns:
        raise ValueError("백테스트 캔들에 close 컬럼 필요")

    step_map = {"daily": 1, "weekly": 7, "monthly": 28}
    step = step_map.get(p["interval"], 1)
    amount = p["amount"]

    total_invested = 0.0
    total_qty = 0.0
    trades: list[Dict[str, Any]] = []

    for i in range(0, len(df), step):
        price = float(df["close"].iloc[i])
        if price <= 0:
            continue
        buy_amount = amount

        # 변동성 가속
        if p["volatility_boost"] and {"high", "low", "open"}.issubset(df.columns):
            row = df.iloc[i]
            op = float(row["open"])
            if op > 0:
                range_pct = (float(row["high"]) - float(row["low"])) / op * 100
                if range_pct >= p["boost_threshold_pct"]:
                    buy_amount *= p["boost_multiplier"]

        qty = buy_amount / price
        total_invested += buy_amount
        total_qty += qty
        trades.append({
            "ts": str(df.index[i]),
            "side": "buy",
            "price": price,
            "qty": qty,
            "amount": buy_amount,
        })

    if total_invested <= 0:
        return BacktestResult(initial_equity=1_000_000.0, final_equity=1_000_000.0)

    last_price = float(df["close"].iloc[-1])
    final_value = total_qty * last_price
    total_return = (final_value - total_invested) / total_invested * 100
    avg_price = total_invested / total_qty if total_qty > 0 else 0

    return BacktestResult(
        trades=trades,
        total_return_pct=total_return,
        win_rate=1.0 if final_value > total_invested else 0.0,
        max_drawdown_pct=0.0,  # 누적 매수는 DD 계산 의미 약함
        sharpe=0.0,
        trade_count=len(trades),
        final_equity=final_value,
        initial_equity=total_invested,
    )


register(
    NAME,
    evaluate=evaluate,
    backtest=backtest,
    default_params=default_params,
    meta=meta,
    requires_user_consent=True,
)
