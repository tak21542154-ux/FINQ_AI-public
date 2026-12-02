"""볼린저 스퀴즈 전략 (Bollinger Band Squeeze Breakout)
==========================================================

존 볼린저(John Bollinger) 가 정립한 '스퀴즈' 패턴.
볼린저 밴드 폭이 좁아지면(낮은 변동성 → 에너지 축적), 이후 큰 방향성 돌파가
나오는 경향. 변동성 폭발 직전을 잡는 전략.

핵심 개념
---------
    Middle  = SMA(close, period)
    Stdev   = STDEV(close, period)
    Upper   = Middle + Stdev × num_std
    Lower   = Middle - Stdev × num_std
    BBW     = (Upper - Lower) / Middle    # 밴드 폭 정규화

스퀴즈: BBW 가 직전 N 일 최저 (가장 좁음) 근처
돌파  : 스퀴즈 직후 종가가 Upper 돌파 → 매수 / Lower 이탈 → 매도

⚠ 자본시장법 §6 — 봇 임의 종목 발굴 금지. 본 전략은 사용자가
   ScheduledStrategy 로 사전 등록한 종목에 대해서만 evaluate/backtest 수행.

참조
----
- https://www.bollingerbands.com/bollinger-band-squeeze
- https://www.investopedia.com/terms/b/bollinger-band-squeeze.asp
- John A. Bollinger, "Bollinger on Bollinger Bands" (2001)

자산군: 국내주식 / 해외주식 / 코인현물 / 코인선물 (변동성 트레이딩)
적합도: 상 — 잡음 적고 돌파 시점 명확.
"""
from __future__ import annotations

from typing import Any, Dict, Optional

from . import BacktestResult, Signal, register

try:
    import pandas as pd
except ImportError:  # pragma: no cover
    pd = None  # type: ignore[assignment]


NAME = "bollinger_squeeze"


def default_params() -> Dict[str, Any]:
    """볼린저 스퀴즈 표준 파라미터."""
    return {
        "bb_period": 20,           # 볼린저 SMA/STDEV
        "num_std": 2.0,            # 밴드 폭
        "squeeze_lookback": 60,    # BBW 최저 탐색 기간
        "squeeze_threshold": 1.2,  # BBW <= 최저 × 임계값 시 '스퀴즈'
        "stop_loss_pct": 3.0,
        "take_profit_pct": 8.0,
    }


def meta() -> Dict[str, Any]:
    """전략 메타데이터."""
    return {
        "display_name": "볼린저 스퀴즈 돌파",
        "category": "변동성",
        "asset_classes": ["stock", "us_stock", "crypto", "spot", "futures"],
        "timeframe": "1d",
        "description": "밴드 폭이 좁아진 후 상/하단 돌파 → 변동성 폭발 매매.",
        "params_schema": {
            "bb_period": {"type": "int", "min": 5, "max": 60, "default": 20},
            "num_std": {"type": "float", "min": 1.0, "max": 4.0, "default": 2.0},
            "squeeze_lookback": {"type": "int", "min": 20, "max": 252, "default": 60},
            "squeeze_threshold": {"type": "float", "min": 1.0, "max": 2.0, "default": 1.2},
            "stop_loss_pct": {"type": "float", "min": 0.5, "max": 10.0, "default": 3.0},
            "take_profit_pct": {"type": "float", "min": 1.0, "max": 30.0, "default": 8.0},
        },
        "risk_level": "중",
    }


# ── 보조 함수 ───────────────────────────────────────────────────────────────


def _to_df(candles: Any) -> Optional["pd.DataFrame"]:
    if pd is None:
        return None
    if isinstance(candles, pd.DataFrame):
        return candles
    if isinstance(candles, list) and candles:
        return pd.DataFrame(candles)
    return None


def _compute_bollinger(close: "pd.Series", period: int, num_std: float) -> "pd.DataFrame":
    """볼린저 밴드 + BBW 직접 계산."""
    middle = close.rolling(window=period, min_periods=1).mean()
    std = close.rolling(window=period, min_periods=1).std(ddof=0)
    upper = middle + std * num_std
    lower = middle - std * num_std
    bbw = (upper - lower) / middle.replace(0, 1e-9)
    return pd.DataFrame({"middle": middle, "upper": upper, "lower": lower, "bbw": bbw})


# ── 핵심 평가 ────────────────────────────────────────────────────────────────


def evaluate(symbol: str, candles: Any, params: Optional[Dict[str, Any]] = None) -> Signal:
    """실시간 신호 평가."""
    p = {**default_params(), **(params or {})}
    df = _to_df(candles)
    min_len = max(p["bb_period"], p["squeeze_lookback"]) + 2
    if df is None or len(df) < min_len:
        return Signal(action="hold", reason="캔들 부족")

    if "close" not in df.columns:
        return Signal(action="hold", reason="컬럼 부족: close")

    close = df["close"].astype(float)
    bb = _compute_bollinger(close, p["bb_period"], p["num_std"])

    current_close = float(close.iloc[-1])
    prev_close = float(close.iloc[-2])
    upper = float(bb["upper"].iloc[-1])
    lower = float(bb["lower"].iloc[-1])
    middle = float(bb["middle"].iloc[-1])
    bbw_current = float(bb["bbw"].iloc[-1])

    # 직전 N 일 BBW 최저 (이전 캔들 기준 — lookahead bias 회피)
    lookback_bbw = bb["bbw"].iloc[-(p["squeeze_lookback"] + 1):-1]
    if lookback_bbw.empty:
        return Signal(action="hold", reason="BBW 히스토리 부족")
    bbw_min = float(lookback_bbw.min())

    # 스퀴즈 상태 직전이었나? (1~3 봉 전 BBW 가 매우 좁았는지)
    recent_bbw = bb["bbw"].iloc[-4:-1]
    was_squeezed = (recent_bbw <= bbw_min * p["squeeze_threshold"]).any()

    if not was_squeezed:
        return Signal(
            action="hold",
            reason=f"스퀴즈 아님 (BBW={bbw_current:.4f}, min={bbw_min:.4f})",
            meta={"bbw": bbw_current, "bbw_min": bbw_min, "upper": upper, "lower": lower},
        )

    # 스퀴즈 후 상단 돌파 → 매수
    if current_close > upper and prev_close <= upper:
        confidence = min(0.7 + (current_close - upper) / max(upper, 1e-9) * 20, 1.0)
        return Signal(
            action="buy",
            price=upper,
            qty=0,
            reason=f"스퀴즈 후 상단 돌파 upper={upper:.2f} close={current_close:.2f} BBW={bbw_current:.4f}",
            confidence=confidence,
            meta={
                "upper": upper, "lower": lower, "middle": middle, "bbw": bbw_current,
                "stop_loss_pct": p["stop_loss_pct"],
                "take_profit_pct": p["take_profit_pct"],
            },
        )

    # 스퀴즈 후 하단 이탈 → 매도
    if current_close < lower and prev_close >= lower:
        confidence = min(0.7 + (lower - current_close) / max(lower, 1e-9) * 20, 1.0)
        return Signal(
            action="sell",
            price=lower,
            qty=0,
            reason=f"스퀴즈 후 하단 이탈 lower={lower:.2f} close={current_close:.2f}",
            confidence=confidence,
            meta={"upper": upper, "lower": lower, "middle": middle, "bbw": bbw_current},
        )

    return Signal(
        action="hold",
        reason=f"스퀴즈 후 돌파 대기 close={current_close:.2f} band=[{lower:.2f}~{upper:.2f}]",
        meta={"upper": upper, "lower": lower, "bbw": bbw_current, "squeezed": was_squeezed},
    )


# ── 백테스트 ─────────────────────────────────────────────────────────────────


def backtest(candles: Any, params: Optional[Dict[str, Any]] = None) -> BacktestResult:
    """과거 일봉으로 백테스트."""
    if pd is None:
        raise RuntimeError("백테스트에는 pandas 가 필요합니다.")

    df = candles if isinstance(candles, pd.DataFrame) else pd.DataFrame(candles)
    required = {"open", "high", "low", "close"}
    if not required.issubset(set(df.columns)):
        raise ValueError(f"백테스트 컬럼 부족: {required}")

    p = {**default_params(), **(params or {})}
    sl = p["stop_loss_pct"] / 100.0
    tp = p["take_profit_pct"] / 100.0
    bb = _compute_bollinger(df["close"].astype(float), p["bb_period"], p["num_std"])

    initial_equity = 1_000_000.0
    equity = initial_equity
    trades: list[Dict[str, Any]] = []
    position: Optional[Dict[str, Any]] = None
    peak = initial_equity
    max_dd = 0.0
    returns: list[float] = []
    warmup = max(p["bb_period"], p["squeeze_lookback"]) + 2

    for i in range(warmup, len(df)):
        today = df.iloc[i]
        prev = df.iloc[i - 1]
        close = float(today["close"])
        prev_close = float(prev["close"])
        high = float(today["high"])
        low = float(today["low"])
        upper = float(bb["upper"].iloc[i])
        lower = float(bb["lower"].iloc[i])
        bbw = float(bb["bbw"].iloc[i])

        lookback_bbw = bb["bbw"].iloc[i - p["squeeze_lookback"]:i]
        bbw_min = float(lookback_bbw.min()) if not lookback_bbw.empty else bbw
        recent_bbw = bb["bbw"].iloc[max(0, i - 3):i]
        was_squeezed = (recent_bbw <= bbw_min * p["squeeze_threshold"]).any()

        # 청산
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
            elif close < float(bb["middle"].iloc[i]):
                exit_price = close
                exit_reason = "middle_cross"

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
        if position is None and was_squeezed:
            if close > upper and prev_close <= upper:
                position = {"entry": upper, "entry_ts": str(today.name) if hasattr(today, "name") else i}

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
