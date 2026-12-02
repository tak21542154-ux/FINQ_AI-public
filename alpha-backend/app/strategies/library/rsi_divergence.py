"""RSI 다이버전스 전략 (RSI Divergence)
=========================================

가격은 신고가/신저가인데 RSI(상대강도지수) 가 따라오지 못할 때 발생하는
'다이버전스(괴리)'를 추세 반전 신호로 해석.

- Bearish Divergence (약세) : 가격은 신고가, RSI 는 직전 고점 못 넘음 → 매도
- Bullish Divergence (강세) : 가격은 신저가, RSI 는 직전 저점 안 깸 → 매수

⚠ 자본시장법 §6 — 봇 임의 종목 발굴 금지. 본 전략은 사용자가
   ScheduledStrategy 로 사전 등록한 종목에 대해서만 evaluate/backtest 수행.

참조
----
- https://www.investopedia.com/terms/d/divergence.asp
- https://www.babypips.com/learn/forex/divergence-cheat-sheet
- J. Welles Wilder, "New Concepts in Technical Trading Systems" (1978)

자산군: 국내주식 / 해외주식 / 코인현물 (반전 시그널, 추세장에는 부적합)
적합도: 중 — 잡음 가능, 다른 지표와 결합 권장.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

from . import BacktestResult, Signal, register

try:
    import pandas as pd
except ImportError:  # pragma: no cover
    pd = None  # type: ignore[assignment]


NAME = "rsi_divergence"


def default_params() -> Dict[str, Any]:
    """RSI 다이버전스 표준 파라미터."""
    return {
        "rsi_period": 14,           # Wilder 표준
        "lookback": 20,             # 직전 고점/저점 탐색 윈도
        "rsi_overbought": 70.0,     # 약세 다이버전스 추가 조건
        "rsi_oversold": 30.0,       # 강세 다이버전스 추가 조건
        "min_price_diff_pct": 0.5,  # 신고가/신저가 갱신 최소 %
        "stop_loss_pct": 3.0,
        "take_profit_pct": 6.0,
    }


def meta() -> Dict[str, Any]:
    """전략 메타데이터."""
    return {
        "display_name": "RSI 다이버전스",
        "category": "반전",
        "asset_classes": ["stock", "us_stock", "crypto", "spot"],
        "timeframe": "1d",
        "description": "가격 신고가/신저가 - RSI 괴리 → 추세 반전 매매.",
        "params_schema": {
            "rsi_period": {"type": "int", "min": 5, "max": 30, "default": 14},
            "lookback": {"type": "int", "min": 10, "max": 60, "default": 20},
            "rsi_overbought": {"type": "float", "min": 60.0, "max": 90.0, "default": 70.0},
            "rsi_oversold": {"type": "float", "min": 10.0, "max": 40.0, "default": 30.0},
            "min_price_diff_pct": {"type": "float", "min": 0.0, "max": 5.0, "default": 0.5},
            "stop_loss_pct": {"type": "float", "min": 0.5, "max": 10.0, "default": 3.0},
            "take_profit_pct": {"type": "float", "min": 1.0, "max": 30.0, "default": 6.0},
        },
        "risk_level": "중",
    }


# ── RSI 직접 계산 ───────────────────────────────────────────────────────────


def _compute_rsi(close: "pd.Series", period: int) -> "pd.Series":
    """RSI Wilder 평활화 — pandas 직접 계산. (외부 ta 라이브러리 의존 ✗)"""
    delta = close.astype(float).diff()
    gain = delta.where(delta > 0, 0.0)
    loss = -delta.where(delta < 0, 0.0)
    # Wilder smoothing == EMA with alpha=1/period
    avg_gain = gain.ewm(alpha=1 / period, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1 / period, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0, 1e-9)
    rsi = 100.0 - (100.0 / (1.0 + rs))
    return rsi


def _to_df(candles: Any) -> Optional["pd.DataFrame"]:
    if pd is None:
        return None
    if isinstance(candles, pd.DataFrame):
        return candles
    if isinstance(candles, list) and candles:
        return pd.DataFrame(candles)
    return None


def _find_pivot_high(prices: "pd.Series", rsi: "pd.Series", lookback: int) -> Tuple[int, float, float]:
    """직전 lookback 내 가장 높은 가격의 (idx, price, rsi) 반환. 없으면 (-1, 0, 0)."""
    if len(prices) < 2:
        return (-1, 0.0, 0.0)
    window = prices.iloc[:-1].iloc[-lookback:]
    if window.empty:
        return (-1, 0.0, 0.0)
    idx = window.idxmax()
    pos = prices.index.get_loc(idx)
    return (pos, float(prices.iloc[pos]), float(rsi.iloc[pos]))


def _find_pivot_low(prices: "pd.Series", rsi: "pd.Series", lookback: int) -> Tuple[int, float, float]:
    if len(prices) < 2:
        return (-1, 0.0, 0.0)
    window = prices.iloc[:-1].iloc[-lookback:]
    if window.empty:
        return (-1, 0.0, 0.0)
    idx = window.idxmin()
    pos = prices.index.get_loc(idx)
    return (pos, float(prices.iloc[pos]), float(rsi.iloc[pos]))


# ── 핵심 평가 ────────────────────────────────────────────────────────────────


def evaluate(symbol: str, candles: Any, params: Optional[Dict[str, Any]] = None) -> Signal:
    """실시간 신호 평가."""
    p = {**default_params(), **(params or {})}
    df = _to_df(candles)
    if df is None or len(df) < p["lookback"] + p["rsi_period"] + 2:
        return Signal(action="hold", reason="캔들 부족")

    if "close" not in df.columns or "high" not in df.columns or "low" not in df.columns:
        return Signal(action="hold", reason="컬럼 부족: close/high/low")

    rsi = _compute_rsi(df["close"], p["rsi_period"])
    current_price = float(df["close"].iloc[-1])
    current_rsi = float(rsi.iloc[-1]) if pd.notna(rsi.iloc[-1]) else 50.0

    # 강세 다이버전스: 가격 신저가 (직전 저점보다 낮음) + RSI 직전 저점보다 높음
    prev_low_pos, prev_low_price, prev_low_rsi = _find_pivot_low(df["low"], rsi, p["lookback"])
    current_low = float(df["low"].iloc[-1])
    if prev_low_pos >= 0 and prev_low_price > 0:
        price_diff_pct = (prev_low_price - current_low) / prev_low_price * 100
        if (
            current_low < prev_low_price
            and price_diff_pct >= p["min_price_diff_pct"]
            and current_rsi > prev_low_rsi
            and current_rsi < p["rsi_oversold"] + 10  # RSI 가 어느 정도 낮은 구간
        ):
            confidence = min(0.6 + (current_rsi - prev_low_rsi) / 100, 1.0)
            return Signal(
                action="buy",
                price=current_price,
                qty=0,
                reason=(
                    f"강세 다이버전스: 가격 신저가({prev_low_price:.2f}→{current_low:.2f}, "
                    f"-{price_diff_pct:.2f}%) RSI 회복({prev_low_rsi:.1f}→{current_rsi:.1f})"
                ),
                confidence=confidence,
                meta={
                    "type": "bullish",
                    "prev_low": prev_low_price, "current_low": current_low,
                    "prev_rsi": prev_low_rsi, "current_rsi": current_rsi,
                    "stop_loss_pct": p["stop_loss_pct"],
                    "take_profit_pct": p["take_profit_pct"],
                },
            )

    # 약세 다이버전스: 가격 신고가 + RSI 직전 고점보다 낮음
    prev_high_pos, prev_high_price, prev_high_rsi = _find_pivot_high(df["high"], rsi, p["lookback"])
    current_high = float(df["high"].iloc[-1])
    if prev_high_pos >= 0 and prev_high_price > 0:
        price_diff_pct = (current_high - prev_high_price) / prev_high_price * 100
        if (
            current_high > prev_high_price
            and price_diff_pct >= p["min_price_diff_pct"]
            and current_rsi < prev_high_rsi
            and current_rsi > p["rsi_overbought"] - 10
        ):
            confidence = min(0.6 + (prev_high_rsi - current_rsi) / 100, 1.0)
            return Signal(
                action="sell",
                price=current_price,
                qty=0,
                reason=(
                    f"약세 다이버전스: 가격 신고가({prev_high_price:.2f}→{current_high:.2f}, "
                    f"+{price_diff_pct:.2f}%) RSI 약화({prev_high_rsi:.1f}→{current_rsi:.1f})"
                ),
                confidence=confidence,
                meta={
                    "type": "bearish",
                    "prev_high": prev_high_price, "current_high": current_high,
                    "prev_rsi": prev_high_rsi, "current_rsi": current_rsi,
                },
            )

    return Signal(
        action="hold",
        reason=f"다이버전스 없음 RSI={current_rsi:.1f}",
        meta={"rsi": current_rsi},
    )


# ── 백테스트 ─────────────────────────────────────────────────────────────────


def backtest(candles: Any, params: Optional[Dict[str, Any]] = None) -> BacktestResult:
    """과거 일봉으로 백테스트. 매 시점마다 evaluate() 재호출 방식."""
    if pd is None:
        raise RuntimeError("백테스트에는 pandas 가 필요합니다.")

    df = candles if isinstance(candles, pd.DataFrame) else pd.DataFrame(candles)
    required = {"open", "high", "low", "close"}
    if not required.issubset(set(df.columns)):
        raise ValueError(f"백테스트 컬럼 부족: {required}")

    p = {**default_params(), **(params or {})}
    sl = p["stop_loss_pct"] / 100.0
    tp = p["take_profit_pct"] / 100.0
    warmup = p["lookback"] + p["rsi_period"] + 2

    initial_equity = 1_000_000.0
    equity = initial_equity
    trades: list[Dict[str, Any]] = []
    position: Optional[Dict[str, Any]] = None
    peak = initial_equity
    max_dd = 0.0
    returns: list[float] = []

    for i in range(warmup, len(df)):
        window = df.iloc[: i + 1]
        signal = evaluate("BACKTEST", window, p)
        today = df.iloc[i]
        close = float(today["close"])
        high = float(today["high"])
        low = float(today["low"])

        # 손절/익절 체크 (포지션 있을 때)
        if position is not None:
            sl_price = position["entry"] * (1 - sl)
            tp_price = position["entry"] * (1 + tp)
            exit_price = None
            exit_reason = ""
            if low <= sl_price:
                exit_price = sl_price
                exit_reason = "stop_loss"
            elif high >= tp_price:
                exit_price = tp_price
                exit_reason = "take_profit"
            elif signal.action == "sell":
                exit_price = close
                exit_reason = "bearish_divergence"

            if exit_price is not None:
                pnl_pct = (exit_price - position["entry"]) / position["entry"]
                equity *= 1 + pnl_pct
                returns.append(pnl_pct)
                peak = max(peak, equity)
                dd = (equity - peak) / peak
                max_dd = min(max_dd, dd)
                trades.append({
                    "ts": str(today.name) if hasattr(today, "name") else i,
                    "entry": position["entry"], "exit": exit_price,
                    "pnl_pct": pnl_pct * 100,
                    "exit_reason": exit_reason,
                    "is_win": pnl_pct > 0,
                })
                position = None

        # 진입
        if position is None and signal.action == "buy":
            position = {"entry": close, "entry_ts": str(today.name) if hasattr(today, "name") else i}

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
        max_drawdown_pct=max_dd * 100,
        sharpe=sharpe,
        trade_count=len(trades),
        final_equity=equity,
        initial_equity=initial_equity,
    )


# ── 자동 등록 ────────────────────────────────────────────────────────────────

register(
    NAME,
    evaluate=evaluate,
    backtest=backtest,
    default_params=default_params,
    meta=meta,
    requires_user_consent=True,
)
