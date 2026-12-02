"""
crypto_backtest.py — 코인 백테스트 API
========================================
코인 과거 데이터 기반 전략 백테스트.
업비트 캔들 API로 과거 데이터를 가져와 Grid/DCA/VB/Momentum 전략을 시뮬레이션한다.
"""
import math
import logging
from typing import Any, Dict, List

import httpx
from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel

from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.models import User
from app.services.backtest_usage import record_backtest_run

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/crypto/backtest", tags=["Crypto Backtest"])


# ── Schemas ───────────────────────────────────────────────────────────────────

class BacktestRequest(BaseModel):
    market: str = "KRW-BTC"
    strategy_type: str = "dca"          # grid | dca | volatility_breakout | momentum_coin
    period_days: int = 90               # 백테스트 기간 (일)
    initial_capital: float = 10_000_000  # 초기 투자금 (KRW)
    settings: Dict[str, Any] = {}


class TradeRecord(BaseModel):
    timestamp: str
    side: str           # "buy" | "sell"
    price: float
    volume: float
    amount_krw: float
    pnl: float = 0.0
    reason: str = ""


class BacktestResult(BaseModel):
    ok: bool = True
    market: str
    strategy_type: str
    period_days: int
    initial_capital: float
    final_capital: float
    total_return: float          # %
    win_rate: float              # %
    total_trades: int
    winning_trades: int
    losing_trades: int
    max_drawdown: float          # %
    sharpe_ratio: float
    profit_factor: float
    avg_profit_per_trade: float  # KRW
    equity_curve: List[float]    # 일별 자산 추이 (100 기준)
    monthly_returns: List[Dict[str, Any]]
    trades: List[TradeRecord]


# ── 캔들 데이터 가져오기 ──────────────────────────────────────────────────────

async def fetch_upbit_candles(
    market: str,
    days: int,
    interval: str = "days",
) -> List[Dict[str, Any]]:
    """업비트에서 일봉/시봉 데이터 수집"""
    candles = []
    count_per_request = 200
    remaining = days

    if interval == "days":
        url = f"https://api.upbit.com/v1/candles/days"
    elif interval == "minutes/60":
        url = f"https://api.upbit.com/v1/candles/minutes/60"
        remaining = days * 24  # 시봉
    else:
        url = f"https://api.upbit.com/v1/candles/{interval}"

    to_param = None

    async with httpx.AsyncClient(timeout=10) as client:
        while remaining > 0:
            params: Dict[str, Any] = {
                "market": market,
                "count": min(count_per_request, remaining),
            }
            if to_param:
                params["to"] = to_param

            try:
                res = await client.get(url, params=params)
                if res.status_code != 200:
                    break
                data = res.json()
                if not data:
                    break
                candles.extend(data)
                remaining -= len(data)
                to_param = data[-1].get("candle_date_time_utc", "")
            except Exception as e:
                logger.warning(f"[Backtest] candle fetch error: {e}")
                break

    # 시간순 정렬 (오래된 것 → 최신)
    candles.reverse()
    return candles


# ── 전략 시뮬레이터 ──────────────────────────────────────────────────────────

def _calc_rsi(prices: List[float], period: int = 14) -> float:
    if len(prices) < period + 1:
        return 50.0
    deltas = [prices[i] - prices[i - 1] for i in range(1, len(prices))]
    recent = deltas[-period:]
    gains = [d for d in recent if d > 0]
    losses = [-d for d in recent if d < 0]
    avg_gain = sum(gains) / period if gains else 0
    avg_loss = sum(losses) / period if losses else 0.0001
    rs = avg_gain / avg_loss
    return 100 - (100 / (1 + rs))


def _calc_ema(data: List[float], period: int) -> List[float]:
    if not data:
        return []
    k = 2 / (period + 1)
    ema = [data[0]]
    for i in range(1, len(data)):
        ema.append(data[i] * k + ema[-1] * (1 - k))
    return ema


def simulate_dca(
    candles: List[Dict],
    capital: float,
    settings: Dict,
) -> tuple[float, List[TradeRecord], List[float]]:
    """DCA 전략 시뮬레이션"""
    interval = settings.get("dca_interval", "daily")
    amount_per_buy = float(settings.get("dca_amount_krw", 50000))

    cash = capital
    coin_qty = 0.0
    trades: List[TradeRecord] = []
    equity_daily: List[float] = []
    day_counter = 0

    skip = 1 if interval == "daily" else (7 if interval == "weekly" else 30)

    for i, c in enumerate(candles):
        price = float(c.get("trade_price", c.get("closing_price", 0)))
        if price <= 0:
            continue

        if i % skip == 0 and cash >= amount_per_buy:
            qty = amount_per_buy / price
            cash -= amount_per_buy
            coin_qty += qty
            trades.append(TradeRecord(
                timestamp=c.get("candle_date_time_kst", ""),
                side="buy",
                price=price,
                volume=qty,
                amount_krw=amount_per_buy,
                reason="DCA 정기매수",
            ))

        total_value = cash + coin_qty * price
        equity_daily.append(total_value)

    final_value = equity_daily[-1] if equity_daily else capital
    return final_value, trades, equity_daily


def simulate_volatility_breakout(
    candles: List[Dict],
    capital: float,
    settings: Dict,
) -> tuple[float, List[TradeRecord], List[float]]:
    """변동성 돌파 전략 시뮬레이션"""
    k = float(settings.get("vb_k_value", 0.5))
    invest_ratio = float(settings.get("vb_invest_ratio", 0.3))
    take_profit = float(settings.get("vb_take_profit", 3.0))
    stop_loss = float(settings.get("vb_stop_loss", 2.0))

    cash = capital
    coin_qty = 0.0
    entry_price = 0.0
    trades: List[TradeRecord] = []
    equity_daily: List[float] = []

    for i, c in enumerate(candles):
        high = float(c.get("high_price", 0))
        low = float(c.get("low_price", 0))
        close = float(c.get("trade_price", c.get("closing_price", 0)))
        prev_high = float(candles[i - 1].get("high_price", 0)) if i > 0 else high
        prev_low = float(candles[i - 1].get("low_price", 0)) if i > 0 else low
        prev_close = float(candles[i - 1].get("trade_price", candles[i - 1].get("closing_price", 0))) if i > 0 else close

        if close <= 0:
            continue

        target = prev_close + (prev_high - prev_low) * k

        # 포지션 없을 때: 돌파 매수
        if coin_qty == 0 and high >= target and cash > 0:
            buy_amount = cash * invest_ratio
            qty = buy_amount / target
            cash -= buy_amount
            coin_qty = qty
            entry_price = target
            trades.append(TradeRecord(
                timestamp=c.get("candle_date_time_kst", ""),
                side="buy", price=target, volume=qty,
                amount_krw=buy_amount, reason=f"돌파매수 target={target:.0f}",
            ))

        # 포지션 있을 때: 익절/손절/종가청산
        elif coin_qty > 0:
            pnl_pct = (close - entry_price) / entry_price * 100

            sell = False
            reason = ""
            if pnl_pct >= take_profit:
                sell = True
                reason = f"익절 +{pnl_pct:.1f}%"
            elif pnl_pct <= -stop_loss:
                sell = True
                reason = f"손절 {pnl_pct:.1f}%"
            else:
                # 종가 청산
                sell = True
                reason = "종가 청산"

            if sell:
                sell_amount = coin_qty * close
                pnl = (close - entry_price) * coin_qty
                cash += sell_amount
                trades.append(TradeRecord(
                    timestamp=c.get("candle_date_time_kst", ""),
                    side="sell", price=close, volume=coin_qty,
                    amount_krw=sell_amount, pnl=pnl, reason=reason,
                ))
                coin_qty = 0
                entry_price = 0

        total_value = cash + coin_qty * close
        equity_daily.append(total_value)

    final_value = equity_daily[-1] if equity_daily else capital
    return final_value, trades, equity_daily


def simulate_momentum(
    candles: List[Dict],
    capital: float,
    settings: Dict,
) -> tuple[float, List[TradeRecord], List[float]]:
    """모멘텀(RSI+MACD) 전략 시뮬레이션"""
    rsi_period = int(settings.get("coin_rsi_period", 14))
    rsi_oversold = float(settings.get("coin_rsi_oversold", 30))
    rsi_overbought = float(settings.get("coin_rsi_overbought", 70))
    macd_fast = int(settings.get("coin_macd_fast", 12))
    macd_slow = int(settings.get("coin_macd_slow", 26))
    macd_signal = int(settings.get("coin_macd_signal", 9))
    invest_ratio = float(settings.get("coin_invest_ratio", 0.2))

    cash = capital
    coin_qty = 0.0
    entry_price = 0.0
    prices: List[float] = []
    trades: List[TradeRecord] = []
    equity_daily: List[float] = []

    min_data = max(rsi_period + 1, macd_slow + macd_signal)

    for c in candles:
        close = float(c.get("trade_price", c.get("closing_price", 0)))
        if close <= 0:
            continue

        prices.append(close)
        if len(prices) > 200:
            prices = prices[-200:]

        if len(prices) < min_data:
            equity_daily.append(cash + coin_qty * close)
            continue

        rsi = _calc_rsi(prices, rsi_period)
        ema_fast = _calc_ema(prices, macd_fast)
        ema_slow = _calc_ema(prices, macd_slow)
        macd_line = [f - s for f, s in zip(ema_fast, ema_slow)]
        signal_line = _calc_ema(macd_line, macd_signal)
        hist = macd_line[-1] - signal_line[-1] if signal_line else 0

        # 매수 신호
        if coin_qty == 0 and rsi < rsi_oversold and hist > 0:
            buy_amount = cash * invest_ratio
            if buy_amount >= 5000:
                qty = buy_amount / close
                cash -= buy_amount
                coin_qty = qty
                entry_price = close
                trades.append(TradeRecord(
                    timestamp=c.get("candle_date_time_kst", ""),
                    side="buy", price=close, volume=qty,
                    amount_krw=buy_amount, reason=f"RSI={rsi:.0f} MACD↑",
                ))

        # 매도 신호
        elif coin_qty > 0 and rsi > rsi_overbought and hist < 0:
            sell_amount = coin_qty * close
            pnl = (close - entry_price) * coin_qty
            cash += sell_amount
            trades.append(TradeRecord(
                timestamp=c.get("candle_date_time_kst", ""),
                side="sell", price=close, volume=coin_qty,
                amount_krw=sell_amount, pnl=pnl, reason=f"RSI={rsi:.0f} MACD↓",
            ))
            coin_qty = 0
            entry_price = 0

        equity_daily.append(cash + coin_qty * close)

    final_value = equity_daily[-1] if equity_daily else capital
    return final_value, trades, equity_daily


def simulate_grid(
    candles: List[Dict],
    capital: float,
    settings: Dict,
) -> tuple[float, List[TradeRecord], List[float]]:
    """그리드 전략 시뮬레이션"""
    grid_count = int(settings.get("grid_count", 10))
    interval_pct = float(settings.get("grid_interval_pct", 1.0))
    per_amount = float(settings.get("grid_per_amount_krw", 100000))
    price_upper = float(settings.get("grid_price_upper", 0))
    price_lower = float(settings.get("grid_price_lower", 0))

    cash = capital
    coin_qty = 0.0
    trades: List[TradeRecord] = []
    equity_daily: List[float] = []
    grid_positions: Dict[int, float] = {}  # level_idx → entry_price

    # 첫 캔들로 그리드 레벨 설정
    #
    # ★§178★ 예전에는 가격 필드가 없으면 **50,000,000 원을 가정**했다.
    #   그 값으로 그리드를 짜면 실제 시세와 무관한 레벨이 만들어지고, 그 위에서
    #   나온 수익률이 **진짜 백테스트 결과처럼** 화면에 표시된다.
    #   가격을 모르면 시뮬레이션을 하지 않는다 — 빈 결과를 돌려준다.
    first_price = 0.0
    if candles:
        raw = candles[0].get("trade_price", candles[0].get("closing_price"))
        try:
            first_price = float(raw or 0)
        except (TypeError, ValueError):
            first_price = 0.0
    if first_price <= 0:
        logger.warning("[grid] 첫 캔들 가격을 읽지 못해 시뮬레이션을 중단합니다.")
        return capital, [], []
    if price_upper <= 0:
        price_upper = first_price * (1 + interval_pct * grid_count / 200)
    if price_lower <= 0:
        price_lower = first_price * (1 - interval_pct * grid_count / 200)

    step = (price_upper - price_lower) / grid_count if grid_count > 0 else 1
    levels = [price_lower + step * i for i in range(grid_count + 1)]

    prev_price = first_price

    for c in candles:
        close = float(c.get("trade_price", c.get("closing_price", 0)))
        low = float(c.get("low_price", close))
        high = float(c.get("high_price", close))
        if close <= 0:
            continue

        for idx, level in enumerate(levels):
            # 매수: 가격이 아래 레벨 터치
            if idx not in grid_positions and low <= level < prev_price and cash >= per_amount:
                qty = per_amount / level
                cash -= per_amount
                coin_qty += qty
                grid_positions[idx] = level
                trades.append(TradeRecord(
                    timestamp=c.get("candle_date_time_kst", ""),
                    side="buy", price=level, volume=qty,
                    amount_krw=per_amount, reason=f"Grid L{idx} buy",
                ))

            # 매도: 가격이 위 레벨 터치
            elif idx in grid_positions and high >= level * (1 + interval_pct / 100):
                entry = grid_positions[idx]
                sell_price = level * (1 + interval_pct / 100)
                qty = per_amount / entry if entry > 0 else 0
                if qty > 0 and coin_qty >= qty:
                    sell_amount = qty * sell_price
                    pnl = (sell_price - entry) * qty
                    cash += sell_amount
                    coin_qty -= qty
                    del grid_positions[idx]
                    trades.append(TradeRecord(
                        timestamp=c.get("candle_date_time_kst", ""),
                        side="sell", price=sell_price, volume=qty,
                        amount_krw=sell_amount, pnl=pnl, reason=f"Grid L{idx} sell",
                    ))

        prev_price = close
        equity_daily.append(cash + coin_qty * close)

    final_value = equity_daily[-1] if equity_daily else capital
    return final_value, trades, equity_daily


# ── 통계 계산 ─────────────────────────────────────────────────────────────────

def compute_stats(
    capital: float,
    final_value: float,
    trades: List[TradeRecord],
    equity_daily: List[float],
    period_days: int,
) -> Dict[str, Any]:
    """백테스트 결과 통계"""
    total_return = (final_value - capital) / capital * 100 if capital > 0 else 0

    sell_trades = [t for t in trades if t.side == "sell"]
    wins = [t for t in sell_trades if t.pnl > 0]
    losses = [t for t in sell_trades if t.pnl <= 0]
    win_rate = len(wins) / len(sell_trades) * 100 if sell_trades else 0

    # MDD 계산
    peak = capital
    max_dd = 0
    for v in equity_daily:
        if v > peak:
            peak = v
        dd = (peak - v) / peak * 100 if peak > 0 else 0
        if dd > max_dd:
            max_dd = dd

    # 샤프 비율 (일별 수익률 기반)
    daily_returns = []
    for i in range(1, len(equity_daily)):
        if equity_daily[i - 1] > 0:
            daily_returns.append((equity_daily[i] - equity_daily[i - 1]) / equity_daily[i - 1])

    avg_ret = sum(daily_returns) / len(daily_returns) if daily_returns else 0
    std_ret = math.sqrt(sum((r - avg_ret) ** 2 for r in daily_returns) / len(daily_returns)) if len(daily_returns) > 1 else 0.0001
    sharpe = (avg_ret / std_ret) * math.sqrt(252) if std_ret > 0 else 0

    # 프로핏 팩터
    gross_profit = sum(t.pnl for t in wins)
    gross_loss = abs(sum(t.pnl for t in losses)) or 1
    profit_factor = gross_profit / gross_loss if gross_loss > 0 else 0

    avg_profit = sum(t.pnl for t in sell_trades) / len(sell_trades) if sell_trades else 0

    # 에쿼티 커브 정규화 (100 기준)
    eq_normalized = [v / capital * 100 for v in equity_daily] if equity_daily else [100]

    # 월별 수익률
    monthly: Dict[str, float] = {}
    for i, t in enumerate(trades):
        if t.side == "sell" and t.timestamp:
            month_key = t.timestamp[:7]  # "YYYY-MM"
            monthly[month_key] = monthly.get(month_key, 0) + t.pnl
    monthly_returns = [{"month": k, "pnl": round(v)} for k, v in sorted(monthly.items())]

    return {
        "total_return": round(total_return, 2),
        "win_rate": round(win_rate, 1),
        "total_trades": len(trades),
        "winning_trades": len(wins),
        "losing_trades": len(losses),
        "max_drawdown": round(max_dd, 2),
        "sharpe_ratio": round(sharpe, 2),
        "profit_factor": round(profit_factor, 2),
        "avg_profit_per_trade": round(avg_profit),
        "equity_curve": [round(v, 2) for v in eq_normalized],
        "monthly_returns": monthly_returns,
    }


# ── API 엔드포인트 ────────────────────────────────────────────────────────────

@router.post("", response_model=BacktestResult, summary="코인 전략 백테스트")
async def run_coin_backtest(
    req: BacktestRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """과거 캔들 데이터로 코인 전략 백테스트 실행"""
    if req.period_days < 7 or req.period_days > 365:
        raise HTTPException(400, "period_days: 7 ~ 365")
    if req.initial_capital < 100000:
        raise HTTPException(400, "initial_capital >= 100,000 KRW")

    # 캔들 데이터 수집
    candles = await fetch_upbit_candles(req.market, req.period_days)
    if len(candles) < 10:
        raise HTTPException(400, f"캔들 데이터 부족 ({len(candles)}개). 마켓 확인: {req.market}")

    logger.info(f"[Backtest] {req.strategy_type} on {req.market} — {len(candles)} candles, {req.period_days}d")

    # 전략별 시뮬레이션
    strategy_map = {
        "dca": simulate_dca,
        "volatility_breakout": simulate_volatility_breakout,
        "momentum_coin": simulate_momentum,
        "grid": simulate_grid,
    }

    sim_fn = strategy_map.get(req.strategy_type)
    if not sim_fn:
        raise HTTPException(400, f"지원 전략: {list(strategy_map.keys())}")

    final_value, trades, equity_daily = sim_fn(candles, req.initial_capital, req.settings)

    stats = compute_stats(req.initial_capital, final_value, trades, equity_daily, req.period_days)

    # ★사용량 한 회★ 「내 라이선스 › 백테스트 (최근 30일)」이 읽는 칸을 적는다
    # (`services/backtest_usage` 머리주석). 이 경로는 못 돌린 회차를 **예외로**
    # 끊으므로(캔들 10개 미만·미지원 전략·기간 밖 → 400) 여기 닿은 것은 돌아간
    # 회차다 — 형제 경로처럼 `status` 를 다시 보지 않는다(§178, 꼴이 다르다).
    record_backtest_run(
        db, current_user.id,
        route="crypto.backtest", symbol=req.market,
        metadata={"strategy_type": req.strategy_type, "period_days": req.period_days},
    )

    return BacktestResult(
        market=req.market,
        strategy_type=req.strategy_type,
        period_days=req.period_days,
        initial_capital=req.initial_capital,
        final_capital=round(final_value),
        trades=trades[-100:],  # 최근 100건만
        **stats,
    )


@router.get("/candles", summary="코인 캔들 데이터 조회")
async def get_candles(
    market: str = Query("KRW-BTC"),
    days: int = Query(30, ge=1, le=200),
    current_user: User = Depends(get_current_user),
):
    """업비트 일봉 캔들 데이터 (백테스트 차트용)"""
    candles = await fetch_upbit_candles(market, days)
    return {
        "ok": True,
        "market": market,
        "count": len(candles),
        "candles": [
            {
                "date": c.get("candle_date_time_kst", ""),
                "open": float(c.get("opening_price", 0)),
                "high": float(c.get("high_price", 0)),
                "low": float(c.get("low_price", 0)),
                "close": float(c.get("trade_price", c.get("closing_price", 0))),
                "volume": float(c.get("candle_acc_trade_volume", 0)),
            }
            for c in candles
        ],
    }
