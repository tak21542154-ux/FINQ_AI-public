"""시초가 레인지 돌파 전략 (Opening Range Breakout, ORB, 한국 특화)
======================================================================

한국 정규장 09:00~09:30 (첫 30분) 의 고가/저가로 '시초가 레인지' 형성.
이후 (09:30 이후) 가격이 레인지를 돌파하는 방향으로 매매.

기관/외인 매매가 집중되는 장초반 30분의 패턴을 읽는 전략.
미국에서는 ORB(Opening Range Breakout) 로 알려져 있으나, 한국 코스피/코스닥에서
특히 효과적이라는 실증 연구 다수.

핵심 공식
---------
    Opening Range = [Low_09:00~09:30, High_09:00~09:30]
    매수 신호    = 종가 > Opening Range High (장중 09:30 이후)
    매도 신호    = 종가 < Opening Range Low
    청산         = 15:20 동시호가 직전 강제 청산 (overnight risk 회피)

⚠ 자본시장법 §6 — 봇 임의 종목 발굴 금지. 본 전략은 사용자가
   ScheduledStrategy 로 사전 등록한 종목에 대해서만 evaluate/backtest 수행.

참조
----
- https://www.investopedia.com/articles/forex/05/opentradestrategy.asp
- Toby Crabel, "Day Trading with Short Term Price Patterns and Opening Range Breakout" (1990)
- https://www.warriortrading.com/opening-range-breakout

자산군: 국내주식 (장초 30분이 명확) — 코인은 24시간이라 일반적이지 않음
적합도: 상 — 한국 주식 단타 전형, 명확한 규칙.
"""
from __future__ import annotations

from datetime import time as dtime
from typing import Any, Dict, Optional

from . import BacktestResult, Signal, register

try:
    import pandas as pd
except ImportError:  # pragma: no cover
    pd = None  # type: ignore[assignment]


NAME = "opening_range_breakout"


def default_params() -> Dict[str, Any]:
    """ORB 표준 파라미터 (한국 정규장 기준)."""
    return {
        "range_minutes": 30,            # 시초가 레인지 형성 시간 (09:00~09:30)
        "range_open_hour": 9,
        "range_open_minute": 0,
        "force_close_hour": 15,         # 동시호가 직전 강제 청산
        "force_close_minute": 20,
        "stop_loss_pct": 1.5,           # 단타 손절 타이트
        "take_profit_pct": 3.0,
        "min_range_pct": 0.3,           # 시초가 레인지 폭 최소 % (잡음 필터)
    }


def meta() -> Dict[str, Any]:
    """전략 메타데이터."""
    return {
        "display_name": "시초가 레인지 돌파 (ORB)",
        "category": "단타",
        "asset_classes": ["stock"],  # 국내주식 중심
        "timeframe": "5m",           # 5분봉 권장
        "description": "09:00~09:30 시초가 레인지 형성 후 돌파 방향 매매.",
        "params_schema": {
            "range_minutes": {"type": "int", "min": 5, "max": 120, "default": 30},
            "range_open_hour": {"type": "int", "min": 0, "max": 23, "default": 9},
            "range_open_minute": {"type": "int", "min": 0, "max": 59, "default": 0},
            "force_close_hour": {"type": "int", "min": 0, "max": 23, "default": 15},
            "force_close_minute": {"type": "int", "min": 0, "max": 59, "default": 20},
            "stop_loss_pct": {"type": "float", "min": 0.2, "max": 5.0, "default": 1.5},
            "take_profit_pct": {"type": "float", "min": 0.5, "max": 10.0, "default": 3.0},
            "min_range_pct": {"type": "float", "min": 0.0, "max": 3.0, "default": 0.3},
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


def _extract_time(row: Any) -> Optional[dtime]:
    """캔들 row 에서 시각 부분만 추출. ts 컬럼 or index 사용."""
    try:
        ts = row.get("ts") if hasattr(row, "get") else None
        if ts is None and hasattr(row, "name"):
            ts = row.name
        if ts is None:
            return None
        if isinstance(ts, dtime):
            return ts
        # pandas Timestamp 또는 datetime
        if hasattr(ts, "time"):
            return ts.time()
        # 문자열 파싱 시도
        ts_str = str(ts)
        if " " in ts_str:
            hm = ts_str.split(" ")[1]
            parts = hm.split(":")
            if len(parts) >= 2:
                return dtime(int(parts[0]), int(parts[1]))
        if ":" in ts_str and len(ts_str) <= 8:
            parts = ts_str.split(":")
            return dtime(int(parts[0]), int(parts[1]))
    except Exception:  # noqa: BLE001
        return None
    return None


def _compute_opening_range(
    df: "pd.DataFrame", open_h: int, open_m: int, range_min: int
) -> Optional[Dict[str, float]]:
    """오늘자 시초 N 분 동안의 high/low 산출.

    df 의 ts 컬럼/index 에서 같은 날짜인 마지막 캔들 기준으로 그날의 첫 N 분만 추출.
    """
    if df.empty:
        return None
    # 마지막 캔들 날짜 기준
    last_row = df.iloc[-1]
    last_date = None
    ts = last_row.get("ts") if hasattr(last_row, "get") else None
    if ts is None and hasattr(last_row, "name"):
        ts = last_row.name
    if ts is None:
        return None
    try:
        if hasattr(ts, "date"):
            last_date = ts.date()
        else:
            last_date = str(ts).split(" ")[0]
    except Exception:  # noqa: BLE001
        return None

    range_end_minutes = open_h * 60 + open_m + range_min

    highs, lows = [], []
    for _, row in df.iterrows():
        row_ts = row.get("ts") if hasattr(row, "get") else None
        if row_ts is None:
            continue
        row_date = row_ts.date() if hasattr(row_ts, "date") else str(row_ts).split(" ")[0]
        if str(row_date) != str(last_date):
            continue
        rt = _extract_time(row)
        if rt is None:
            continue
        row_minutes = rt.hour * 60 + rt.minute
        if open_h * 60 + open_m <= row_minutes < range_end_minutes:
            highs.append(float(row["high"]))
            lows.append(float(row["low"]))

    if not highs:
        return None
    return {"high": max(highs), "low": min(lows)}


# ── 핵심 평가 ────────────────────────────────────────────────────────────────


def evaluate(symbol: str, candles: Any, params: Optional[Dict[str, Any]] = None) -> Signal:
    """실시간 신호 평가.

    분봉 데이터 (5분/15분봉) 가정. ts 컬럼 또는 index 에 시각 정보 필요.
    일봉만 있는 경우 → today_open / today_high / today_low 로 fallback.
    """
    p = {**default_params(), **(params or {})}
    df = _to_df(candles)
    if df is None or len(df) < 2:
        return Signal(action="hold", reason="캔들 부족")

    required = {"high", "low", "close"}
    if not required.issubset(set(df.columns)):
        return Signal(action="hold", reason="컬럼 부족: high/low/close")

    last_row = df.iloc[-1]
    current = float(last_row["close"])

    # 분봉 데이터인 경우 시초가 레인지 계산
    or_band = _compute_opening_range(
        df, p["range_open_hour"], p["range_open_minute"], p["range_minutes"]
    )

    # Fallback: ts 정보가 없으면 일봉 시초가 = today_open 기준 ±0.3% 가정
    if or_band is None:
        today_open = float(last_row["open"]) if "open" in df.columns else current
        if today_open <= 0:
            return Signal(action="hold", reason="시초가 정보 없음 (분봉 또는 ts 필요)")
        # 추정 레인지: 시초가 ±0.3%
        synthetic_range = today_open * 0.003
        or_band = {"high": today_open + synthetic_range, "low": today_open - synthetic_range}

    or_high = or_band["high"]
    or_low = or_band["low"]
    range_pct = (or_high - or_low) / max(or_low, 1e-9) * 100

    if range_pct < p["min_range_pct"]:
        return Signal(
            action="hold",
            reason=f"시초 레인지 폭 {range_pct:.2f}% < {p['min_range_pct']:.2f}% (잡음)",
            meta={"or_high": or_high, "or_low": or_low, "range_pct": range_pct},
        )

    # 강제 청산 시각 체크
    now_time = _extract_time(last_row)
    if now_time is not None:
        now_min = now_time.hour * 60 + now_time.minute
        fc_min = p["force_close_hour"] * 60 + p["force_close_minute"]
        if now_min >= fc_min:
            return Signal(
                action="sell",
                price=current,
                qty=0,
                reason=f"강제 청산 시각 {now_time} ≥ {p['force_close_hour']:02d}:{p['force_close_minute']:02d}",
                confidence=1.0,
                meta={"force_close": True},
            )

    # 상단 돌파 → 매수
    if current > or_high:
        excess = (current - or_high) / max(or_high, 1e-9)
        confidence = min(0.65 + excess * 30, 1.0)
        return Signal(
            action="buy",
            price=or_high,
            qty=0,
            reason=f"시초 레인지 상단 돌파 OR_high={or_high:.2f} close={current:.2f}",
            confidence=confidence,
            meta={
                "or_high": or_high, "or_low": or_low, "range_pct": range_pct,
                "stop_loss_pct": p["stop_loss_pct"],
                "take_profit_pct": p["take_profit_pct"],
            },
        )

    # 하단 이탈 → 매도
    if current < or_low:
        excess = (or_low - current) / max(or_low, 1e-9)
        confidence = min(0.65 + excess * 30, 1.0)
        return Signal(
            action="sell",
            price=or_low,
            qty=0,
            reason=f"시초 레인지 하단 이탈 OR_low={or_low:.2f} close={current:.2f}",
            confidence=confidence,
            meta={"or_high": or_high, "or_low": or_low},
        )

    return Signal(
        action="hold",
        reason=f"레인지 내부 OR=[{or_low:.2f}~{or_high:.2f}] close={current:.2f}",
        meta={"or_high": or_high, "or_low": or_low, "range_pct": range_pct},
    )


# ── 백테스트 ─────────────────────────────────────────────────────────────────


def backtest(candles: Any, params: Optional[Dict[str, Any]] = None) -> BacktestResult:
    """백테스트 — 일봉 데이터로 시뮬레이션.

    분봉 데이터가 없는 경우 (일봉만), 시초가 ±0.5% 를 OR 로 추정하여
    당일 High >= OR_high 면 매수, Low <= OR_low 면 손절, 종가 청산.
    """
    if pd is None:
        raise RuntimeError("백테스트에는 pandas 가 필요합니다.")

    df = candles if isinstance(candles, pd.DataFrame) else pd.DataFrame(candles)
    required = {"open", "high", "low", "close"}
    if not required.issubset(set(df.columns)):
        raise ValueError(f"백테스트 컬럼 부족: {required}")

    p = {**default_params(), **(params or {})}
    sl = p["stop_loss_pct"] / 100.0
    tp = p["take_profit_pct"] / 100.0

    initial_equity = 1_000_000.0
    equity = initial_equity
    trades: list[Dict[str, Any]] = []
    peak = initial_equity
    max_dd = 0.0
    returns: list[float] = []

    for i in range(len(df)):
        today = df.iloc[i]
        today_open = float(today["open"])
        today_high = float(today["high"])
        today_low = float(today["low"])
        today_close = float(today["close"])
        if today_open <= 0:
            continue

        # 추정 시초가 레인지 (시초가 ±0.5%)
        or_high = today_open * 1.005
        or_low = today_open * 0.995

        # 상단 돌파 시 매수
        if today_high >= or_high:
            entry = or_high
            sl_price = entry * (1 - sl)
            tp_price = entry * (1 + tp)
            exit_price = today_close
            exit_reason = "close"
            if today_low <= sl_price:
                exit_price = sl_price
                exit_reason = "stop_loss"
            elif today_high >= tp_price:
                exit_price = tp_price
                exit_reason = "take_profit"

            pnl_pct = (exit_price - entry) / entry
            equity *= 1 + pnl_pct
            returns.append(pnl_pct)
            peak = max(peak, equity)
            dd = (equity - peak) / peak
            max_dd = min(max_dd, dd)
            trades.append({
                "ts": str(today.name) if hasattr(today, "name") else i,
                "entry": entry, "exit": exit_price,
                "pnl_pct": pnl_pct * 100,
                "exit_reason": exit_reason,
                "is_win": pnl_pct > 0,
            })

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
