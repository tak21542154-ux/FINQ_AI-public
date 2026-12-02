"""그리드 매매 전략 (Grid Trading)
==================================

가격 범위를 N등분하여 사다리꼴로 매수/매도 주문을 배치. 가격이 등락할 때마다
체결과 동시에 반대편 주문을 다시 띄워, 횡보장에서 스프레드 수익을 누적한다.

핵심
----
- price_upper / price_lower : 매매 범위 (사용자 사전 동의 필수)
- grid_count               : 등분 수 (보통 10~30)
- per_amount               : 그리드 한 칸당 매수 금액 (KRW 또는 USDT)

이 모듈은 ★신호 계산★ 만 담당하고 실제 N개 주문 배치는
`app.services.coin_strategy_engine.GridStrategy` 의 CCXT 어댑터에 위임한다.
evaluate() 는 "초기화 필요 / 재배치 필요 / 일시 정지" 와 같은 운영 신호를 반환.

참조
----
- https://github.com/jordantete/grid_trading_bot
- https://github.com/ajxv/potato-grid
- alpha-backend/app/services/coin_strategy_engine.py::GridStrategy (실제 실행)

자산군: 코인현물 (CCXT) / 코인선물 — 횡보장 전용
적합도: 상 (코인) / 하 (주식) — 한국 주식은 거래 비용이 높아 그리드 비효율.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from . import BacktestResult, Signal, register

try:
    import pandas as pd
except ImportError:  # pragma: no cover
    pd = None  # type: ignore[assignment]


NAME = "grid_trading"


def default_params() -> Dict[str, Any]:
    return {
        "price_upper": 0.0,            # 0 이면 first-tick 의 가격 기준 자동 계산
        "price_lower": 0.0,
        "grid_count": 10,              # 등분 수
        "grid_interval_pct": 1.0,      # 각 그리드 간격 % (price_upper/lower 미지정 시 사용)
        "per_amount": 100_000,         # 그리드 1칸당 매수 금액 (단위는 quote 통화)
        "max_position_value": 1_000_000,  # 누적 매수 한도 (리스크 가드)
        "exit_above_upper": False,     # 상단 돌파 시 전량 청산 (추세 전환 가드)
        "exit_below_lower": True,      # 하단 이탈 시 전량 청산 (손절)
    }


def meta() -> Dict[str, Any]:
    return {
        "display_name": "그리드 매매 (Grid Trading)",
        "category": "그리드",
        "asset_classes": ["crypto", "spot", "futures"],
        "timeframe": "tick",
        "description": "가격 범위를 N등분하여 매수/매도 사다리를 배치 → 횡보장 스프레드 수익.",
        "params_schema": {
            "price_upper": {"type": "float", "min": 0.0, "default": 0.0, "note": "0=자동"},
            "price_lower": {"type": "float", "min": 0.0, "default": 0.0, "note": "0=자동"},
            "grid_count": {"type": "int", "min": 3, "max": 50, "default": 10},
            "grid_interval_pct": {"type": "float", "min": 0.3, "max": 5.0, "default": 1.0},
            "per_amount": {"type": "float", "min": 5000.0, "default": 100_000.0},
            "max_position_value": {"type": "float", "min": 10000.0, "default": 1_000_000.0},
            "exit_above_upper": {"type": "bool", "default": False},
            "exit_below_lower": {"type": "bool", "default": True},
        },
        "risk_level": "중",
        "engine_delegate": "app.services.coin_strategy_engine.GridStrategy",
    }


def _compute_grid_levels(p: Dict[str, Any], reference_price: float) -> List[float]:
    """현재가 기준 그리드 레벨 N+1개 계산.

    price_upper/lower 가 0 이면 reference_price 와 grid_interval_pct 로 자동 산정.
    """
    upper = p["price_upper"]
    lower = p["price_lower"]
    count = max(int(p["grid_count"]), 2)
    interval = p["grid_interval_pct"] / 100.0

    if upper <= 0:
        upper = reference_price * (1 + interval * count / 2)
    if lower <= 0:
        lower = reference_price * (1 - interval * count / 2)
    if upper <= lower:
        return []

    step = (upper - lower) / count
    return [lower + step * i for i in range(count + 1)]


def evaluate(symbol: str, candles: Any, params: Optional[Dict[str, Any]] = None) -> Signal:
    """그리드 실시간 신호.

    Returns:
        action='buy'   : 가장 가까운 하단 그리드 가격에 지정가 매수
        action='sell'  : 가장 가까운 상단 그리드 가격에 지정가 매도
        action='hold'  : 그리드 범위 내, 별도 액션 불필요
        action='sell'  + reason='exit_*' : 범위 이탈 — 전량 청산
    """
    p = {**default_params(), **(params or {})}
    if pd is not None and isinstance(candles, pd.DataFrame) and len(candles) > 0:
        current = float(candles["close"].iloc[-1])
    elif isinstance(candles, list) and candles:
        current = float(candles[-1].get("close") or candles[-1].get("current") or 0)
    elif isinstance(candles, dict):
        current = float(candles.get("close") or candles.get("current") or candles.get("price") or 0)
    else:
        return Signal(action="hold", reason="가격 데이터 없음")

    if current <= 0:
        return Signal(action="hold", reason="가격 0")

    levels = _compute_grid_levels(p, current)
    if not levels:
        return Signal(
            action="hold",
            reason="그리드 레벨 산정 실패 (upper<=lower)",
            meta={"upper": p["price_upper"], "lower": p["price_lower"]},
        )

    upper, lower = levels[-1], levels[0]

    # 범위 이탈 가드
    if p["exit_below_lower"] and current < lower:
        return Signal(
            action="sell",
            price=current,
            qty=0,
            reason=f"하단 이탈 current={current} < lower={lower:.2f} (전량 청산)",
            confidence=1.0,
            meta={"exit_reason": "exit_below_lower", "levels": levels},
        )
    if p["exit_above_upper"] and current > upper:
        return Signal(
            action="sell",
            price=current,
            qty=0,
            reason=f"상단 이탈 current={current} > upper={upper:.2f} (전량 청산)",
            confidence=1.0,
            meta={"exit_reason": "exit_above_upper", "levels": levels},
        )

    # 정상 범위 — 가장 가까운 하단(매수)/상단(매도) 레벨 안내
    below = [lv for lv in levels if lv < current]
    above = [lv for lv in levels if lv > current]
    nearest_buy = max(below) if below else 0.0
    nearest_sell = min(above) if above else 0.0

    meta_dict = {
        "current": current,
        "levels": levels,
        "nearest_buy_level": nearest_buy,
        "nearest_sell_level": nearest_sell,
        "engine_delegate": meta()["engine_delegate"],
    }

    # 운영 신호: 가장 가까운 레벨이 'per_amount' 매수 대상
    if nearest_buy > 0:
        qty = p["per_amount"] / nearest_buy
        return Signal(
            action="buy",
            price=nearest_buy,
            qty=qty,
            reason=f"그리드 매수 레벨 {nearest_buy:.2f} (current={current:.2f})",
            confidence=0.6,
            meta=meta_dict,
        )
    return Signal(action="hold", price=current, reason="그리드 매수 레벨 없음", meta=meta_dict)


def backtest(candles: Any, params: Optional[Dict[str, Any]] = None) -> BacktestResult:
    """간이 그리드 백테스트 — tick-by-tick 시뮬레이션.

    각 캔들의 high/low 가 그리드 레벨을 건드리면 체결로 가정.
    실제 체결 슬리피지/수수료는 0 으로 단순화.
    """
    if pd is None:
        raise RuntimeError("백테스트에는 pandas 가 필요합니다.")
    p = {**default_params(), **(params or {})}
    df = candles if isinstance(candles, pd.DataFrame) else pd.DataFrame(candles)
    if not {"high", "low", "close"}.issubset(df.columns):
        raise ValueError("그리드 백테스트는 high/low/close 컬럼 필요")

    first_price = float(df["close"].iloc[0])
    levels = _compute_grid_levels(p, first_price)
    if not levels:
        raise ValueError("그리드 레벨 산정 실패")

    initial_equity = 1_000_000.0
    realized = 0.0
    trades: list[Dict[str, Any]] = []
    interval_pct = p["grid_interval_pct"] / 100.0

    # 각 레벨의 상태: True = '매수 체결 대기 중인 매도' (즉 보유 중)
    holdings: Dict[float, bool] = {lv: False for lv in levels}
    open_positions = 0
    max_open = int(p["max_position_value"] / max(p["per_amount"], 1))

    for _, row in df.iterrows():
        hi = float(row["high"])
        lo = float(row["low"])
        # 매수 체결: low 가 어떤 레벨 이하로 내려갔고 그 레벨에 보유 없음
        for lv in levels:
            if lo <= lv and not holdings[lv] and open_positions < max_open:
                holdings[lv] = True
                open_positions += 1
                trades.append({"ts": str(row.name), "side": "buy", "price": lv})
            # 매도 체결: high 가 어떤 레벨 이상으로 올라갔고 그 레벨 위 첫 칸 보유 중
            sell_target = lv * (1 + interval_pct)
            if hi >= sell_target and holdings[lv]:
                holdings[lv] = False
                open_positions -= 1
                spread = p["per_amount"] * interval_pct
                realized += spread
                trades.append({"ts": str(row.name), "side": "sell", "price": sell_target, "pnl": spread})

    # 마지막에 평가손익 (보유분은 마지막 종가로 청산 가정)
    last_close = float(df["close"].iloc[-1])
    unrealized = 0.0
    for lv, held in holdings.items():
        if held:
            unrealized += (last_close - lv) * (p["per_amount"] / lv)

    final_equity = initial_equity + realized + unrealized
    total_return = (final_equity - initial_equity) / initial_equity * 100
    buy_trades = [t for t in trades if t["side"] == "buy"]
    sell_trades = [t for t in trades if t["side"] == "sell"]
    win_rate = len(sell_trades) / max(len(buy_trades), 1)

    return BacktestResult(
        trades=trades,
        total_return_pct=total_return,
        win_rate=min(win_rate, 1.0),
        max_drawdown_pct=0.0,  # 단순화 — tick 단위 DD 계산 생략
        sharpe=0.0,
        trade_count=len(sell_trades),  # 완결 거래 수
        final_equity=final_equity,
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
