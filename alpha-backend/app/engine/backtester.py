"""백테스팅 엔진 — 과거 데이터 기반 전략 시뮬레이션

정직 원칙(§178):
  - 고객에게 보이는 백테스트 성과는 **실제 과거 시세**로만 계산한다.
  - 실데이터를 구하지 못하면 난수 시세를 만들어 '가짜 수익'을 보고하지 않는다.
    대신 정직한 빈 결과(no-trade, data_source='none')를 반환한다.
  - generate_mock_prices() 는 **테스트/데모 전용 합성 데이터**로만 사용하며,
    고객 응답 경로(run_backtest 기본 호출)에서는 절대 쓰지 않는다.
"""
import logging
import os
import random
from dataclasses import dataclass, field
from typing import List, Optional
from datetime import datetime, timedelta
from .indicators import rsi, sma

logger = logging.getLogger(__name__)

# ★FDR 일봉 호출의 «벽시계 예산»★ (2026-09-20 · BACKLOG `ᶠᵈʳ-c¹`)
#   이 로더에는 타임아웃이 한 곳도 없었다. 부르는 자리 셋 중
#   `POST /api/backtest/run`(`routes/backtest.py`)은 **`async def` 안에서 그대로**
#   부르므로, FDR 상대가 답을 멈추면 그 한 번이 **이벤트 루프 전체**를 붙잡아
#   주문·잔고를 포함한 모든 고객 요청이 함께 멎는다.
#   `0` 이면 안전장치를 끄고 종전대로 그 자리에서 부른다.
#   ★10초의 근거★ 이 PC 에서 실제로 재니 130일·400일 조회가 둘 다 **0.44초**였다
#   (2026-09-20 실측 · 추측 0건). 정상값의 스무 배 남짓을 준다.
FDR_TIMEOUT_SEC = float(os.environ.get("BACKTEST_FDR_TIMEOUT_SEC", "10"))

# 사유를 갈래로 나누지 못했을 때만 쓰는 기본 문장(예: 로더를 갈아끼운 호출자).
NOTE_NO_REAL_DATA = "실데이터를 조회할 수 없어 백테스트를 실행하지 않았습니다(§178 — 가짜 수익 미생성)."


@dataclass
class BacktestResult:
    total_return: float = 0.0
    total_return_pct: float = 0.0
    win_rate: float = 0.0
    max_drawdown: float = 0.0
    sharpe_ratio: float = 0.0
    total_trades: int = 0
    winning_trades: int = 0
    losing_trades: int = 0
    avg_profit: float = 0.0
    avg_loss: float = 0.0
    profit_factor: float = 0.0
    daily_returns: List[dict] = field(default_factory=list)
    trades: List[dict] = field(default_factory=list)
    # 정직성 메타 — 이 결과가 어떤 데이터로 산출됐는지 (§178)
    data_source: str = ""   # 'real' | 'provided' | 'none'
    note: str = ""


@dataclass
class StrategyParams:
    drop_rate: float = 5.0       # 하락폭 %
    multiplier: float = 1.0      # 배수
    max_rounds: int = 4          # 최대 차수
    target_rate: float = 5.0     # 목표선 %
    stop_loss: float = -99.0     # 손절선 %
    hold_ratio: float = 50.0     # 보유비율 %
    split_count: int = 10        # 분할 횟수
    initial_amount: float = 1_000_000  # 초기 투자금


_MIN_BARS = 21  # MA20 워밍업 뒤 최소 1봉 — 이 아래면 성과를 낼 수 없다


def _say(reason_out: Optional[List[str]], text: str) -> None:
    """실패 사유를 호출자에게 넘긴다. 담을 곳을 안 주면 아무 일도 안 한다."""
    if reason_out is not None:
        reason_out.append(text)


def _load_real_prices(
    stock_code: str,
    days: int,
    reason_out: Optional[List[str]] = None,
) -> Optional[List[dict]]:
    """FinanceDataReader 로 실제 일봉을 로드해 캔들 dict 리스트로 반환.

    §178: 고객에게 보이는 백테스트는 이 실데이터로만 계산한다.
    조회 실패/데이터 부족 시 None (→ 호출자가 정직한 빈 결과로 처리).
    무키·READ-ONLY. 동기(FDR) 라이브러리이므로 블로킹 호출.

    ★`reason_out`★ 리스트를 주면 **왜** None 인지 한 문장을 담아 준다.
    실패 갈래가 넷인데(소스 무응답 · 심볼 없음 · 봉 0개 · 이력 짧음) 호출자는
    None 하나만 받아서 전부 같은 말로 고객에게 나갔다. 전역에 담으면 동시
    요청끼리 섞인다(트레이닝 시스템은 종목마다 동시에 부른다) — 그래서 호출자가
    준 그릇에만 담는다. 안 주면 동작은 예전과 한 글자도 다르지 않다.
    """
    code = (stock_code or "").strip() or "(빈 코드)"
    try:
        import FinanceDataReader as fdr  # 지연 import (cold start 회피)
        from datetime import date

        # 지표(MA20 등) 워밍업 + 요청 일수 여유 확보
        lookback = max(int(days), 40) + 40
        start = (date.today() - timedelta(days=lookback)).isoformat()
        # 예산 밖이면 `TimeoutError` — 아래 `except` 가 이미 갖고 있는 「시세 소스가
        # 응답하지 않았습니다」 갈래로 간다. **새 사유를 짓지 않는다**(§178).
        # 풀 이름을 `backtest` 로 나눠, 멎은 백테스트가 스크린샷 제안(`ai` 풀)의
        # 예산을 먹지 않게 한다.
        from app.ai.fdr_budget import with_fdr_budget  # 지연 import (순환 방지)

        df = with_fdr_budget(
            lambda: fdr.DataReader(stock_code, start),
            timeout=FDR_TIMEOUT_SEC,
            pool="backtest",
        )
    except Exception as e:  # noqa: BLE001 — 네트워크/라이브러리 실패는 정직한 None
        logger.debug("[backtester] 실시세 로드 실패 %s: %s", stock_code, e)
        msg = str(e)
        if "404" in msg or "Not Found" in msg:
            # 소스가 "그런 심볼 없다" 고 답했다. 소스 장애일 수도 있으니 단정하지 않는다.
            _say(reason_out, (
                f"시세 소스가 '{code}' 를 찾지 못했습니다(404). 종목코드에 오타가 없는지 "
                "확인해 주세요 — 코드가 맞다면 잠시 뒤 다시 눌러 주세요."
            ))
        else:
            # 답 자체를 못 받았다 — 종목 탓이라고 말하면 멀쩡한 코드를 계속 고쳐 넣는다.
            _say(reason_out, (
                "과거 시세를 받아오지 못했습니다 — 시세 소스가 응답하지 않았습니다. "
                "잠시 뒤 다시 눌러 주세요. 종목 문제가 아닐 수 있으니 코드를 바꿔 "
                "넣지 않으셔도 됩니다."
            ))
        return None

    if df is None:
        _say(reason_out, (
            "과거 시세를 받아오지 못했습니다 — 시세 소스가 빈 응답을 돌려줬습니다. "
            "잠시 뒤 다시 눌러 주세요."
        ))
        return None

    if len(df) == 0:
        # 실측(2026-08-28): 국내 코드 '999999' 는 예외가 아니라 **빈 표**로 돌아온다.
        # 소스가 답을 하긴 했다 — "이 코드에는 데이터가 없다" 는 답이다.
        _say(reason_out, (
            f"'{code}' 로 받아온 과거 일봉이 한 건도 없습니다. 종목코드에 오타가 없는지 "
            "확인해 주세요 — 코드가 맞다면 상장 전이거나 상장폐지·거래정지된 종목일 수 있습니다."
        ))
        return None

    if len(df) < _MIN_BARS:
        _say(reason_out, (
            f"'{code}' 의 과거 일봉이 {len(df)}개뿐입니다(최소 {_MIN_BARS}봉 필요). "
            "최근 상장했거나 거래일이 적어 성과를 낼 만큼 이력이 쌓이지 않았습니다. "
            "이력이 더 쌓인 뒤에 다시 눌러 주시거나, 다른 종목으로 확인해 주세요."
        ))
        return None

    try:
        out: List[dict] = []
        for idx, row in df.iterrows():
            try:
                d = idx.strftime("%Y-%m-%d")
            except Exception:
                d = str(idx)[:10]
            out.append({
                "date": d,
                "open": float(row["Open"]),
                "high": float(row["High"]),
                "low": float(row["Low"]),
                "close": float(row["Close"]),
                "volume": float(row["Volume"]) if "Volume" in df.columns else 0.0,
            })
    except Exception as e:  # noqa: BLE001
        logger.debug("[backtester] 실시세 파싱 실패 %s: %s", stock_code, e)
        _say(reason_out, (
            f"'{code}' 의 과거 시세를 받았지만 형식을 해석하지 못했습니다. "
            "잠시 뒤 다시 눌러 주세요."
        ))
        return None

    # 유효 종가만 (0/음수 제거) — 정배열/수익률 계산 안전
    out = [p for p in out if p["close"] > 0]
    if len(out) < _MIN_BARS:
        _say(reason_out, (
            f"'{code}' 의 과거 일봉 중 값이 들어 있는 날이 {len(out)}일뿐입니다"
            f"(최소 {_MIN_BARS}봉 필요). 거래정지 등으로 종가가 비어 있는 날이 많습니다. "
            "다른 종목으로 확인해 주세요."
        ))
        return None
    # 요청 일수만큼 최근분 사용 (지표 워밍업 여유는 남김)
    return out


def generate_mock_prices(base_price: float, days: int) -> List[dict]:
    """합성 시세 데이터 생성 — **테스트/데모 전용** (난수 walk).

    ⚠️ §178: 이 데이터의 수익률은 무의미한 난수다. 고객 응답 경로에서
    이 함수를 백테스트 입력으로 쓰면 '가짜 수익' 보고가 되므로 금지한다.
    run_backtest 는 이 함수를 기본값으로 사용하지 않는다(실데이터만).
    """
    prices = []
    price = base_price
    for i in range(days):
        change = random.gauss(0, 0.02) * price
        open_p = price
        high_p = price + abs(random.gauss(0, 0.01) * price)
        low_p = price - abs(random.gauss(0, 0.01) * price)
        close_p = price + change
        volume = random.randint(1_000_000, 20_000_000)

        prices.append({
            "date": (datetime(2025, 1, 1) + timedelta(days=i)).strftime("%Y-%m-%d"),
            "open": round(open_p),
            "high": round(high_p),
            "low": round(low_p),
            "close": round(close_p),
            "volume": volume,
        })
        price = close_p
    return prices


def run_backtest(
    params: StrategyParams,
    prices: Optional[List[dict]] = None,
    stock_code: str = "005930",
    days: int = 365,
) -> BacktestResult:
    """백테스트 실행.

    §178: prices 를 명시하지 않으면 **실제 과거 시세(FDR)** 를 로드한다.
    실데이터를 구하지 못하면 난수로 가짜 수익을 만들지 않고, 정직한 빈 결과
    (거래 0건, data_source='none')를 반환한다.
    """
    data_source = "provided"
    if prices is None:
        # 왜 못 받았는지를 담을 그릇. 호출마다 새로 만든다(동시 요청끼리 안 섞인다).
        reason_out: List[str] = []
        prices = _load_real_prices(stock_code, days, reason_out)
        if prices:
            data_source = "real"
        else:
            # 실데이터 없음 → 가짜 수익 금지, 정직한 빈 결과 (§178).
            # 숫자는 예전과 똑같이 0 이다 — 바뀌는 것은 **왜 못 돌렸는지** 한 문장뿐.
            return BacktestResult(
                data_source="none",
                note=(reason_out[0] if reason_out else NOTE_NO_REAL_DATA),
            )

    if not prices or len(prices) < 21:
        return BacktestResult(
            data_source=data_source,
            note="가격 데이터가 부족해 백테스트를 실행할 수 없습니다(최소 21봉 필요).",
        )

    closes = [p["close"] for p in prices]
    rsi_values = rsi(closes)
    ma20 = sma(closes, 20)

    result = BacktestResult()
    cash = params.initial_amount
    position_qty = 0
    avg_price = 0.0
    current_round = 0
    entry_prices = []
    portfolio_values = []

    for i in range(20, len(prices)):
        price = closes[i]
        date = prices[i]["date"]
        portfolio_value = cash + position_qty * price

        # 매수 신호: RSI < 30 or 가격이 MA20 아래
        buy_signal = (rsi_values[i] is not None and rsi_values[i] < 30) or \
                     (ma20[i] is not None and price < ma20[i] * 0.97)

        # 매수 로직 (분할매수)
        if buy_signal and current_round < params.max_rounds and cash > 0:
            if current_round == 0 or (avg_price > 0 and price <= avg_price * (1 - params.drop_rate / 100)):
                buy_amount = min(cash, params.initial_amount / params.max_rounds * params.multiplier)
                buy_qty = int(buy_amount / price)
                if buy_qty > 0:
                    cost = buy_qty * price
                    total_qty = position_qty + buy_qty
                    avg_price = ((avg_price * position_qty) + cost) / total_qty if total_qty > 0 else price
                    position_qty = total_qty
                    cash -= cost
                    current_round += 1
                    entry_prices.append({"round": current_round, "price": price, "qty": buy_qty, "date": date})

        # 매도 신호: 목표선 도달
        if position_qty > 0 and avg_price > 0:
            pnl_rate = (price - avg_price) / avg_price * 100

            # 목표선 도달 → 매도
            if pnl_rate >= params.target_rate:
                # ★보유 수량보다 많이 팔지 않는다★ hold_ratio 는 '팔고 남길 비율(%)'
                # 이라 음수면 `1 - h/100` 이 1 을 넘어 **없는 주식까지 팔렸다.**
                # 트레이닝 시스템의 holdv 칸은 기본값이 -3.0 이고 입력이 max:0 이라,
                # 고객이 그대로 돌리면 늘 그랬다. 실측(합성 일봉, 370주 보유):
                # 매도수량 381주·손익 114,300원이 찍혔고(참값 370주·111,000원),
                # 남은 -11주가 다음 매수의 평단가를 망쳐 그 거래의 수익률이
                # 101.36%(참값 100.0%)로 찍혔다 — 팔지 않은 주식의 대금이 성과에
                # 섞인 값이다(§178).
                # 0~100 사이 값에서는 이 하한이 걸리지 않는다 — 숫자가 안 바뀐다.
                sell_qty = min(int(position_qty * (1 - params.hold_ratio / 100)), position_qty)
                if sell_qty > 0:
                    revenue = sell_qty * price
                    profit = (price - avg_price) * sell_qty
                    cash += revenue
                    position_qty -= sell_qty
                    result.trades.append({
                        "date": date, "type": "sell_target", "price": price,
                        "qty": sell_qty, "profit": round(profit), "pnl_pct": round(pnl_rate, 2),
                        # 이 포지션이 **판단을 내린 순간** = 1차수 매수일.
                        # 화면이 앞/뒤 구간을 가를 때 청산일이 아니라 이 날짜로 나눈다
                        # (청산은 구간을 넘어갈 수 있다). 분할매수라 차수가 여럿이면
                        # 첫 차수다 - 규칙이 이 종목을 집은 날이 그날이기 때문이다.
                        # 부분매도(hold_ratio>0)로 포지션이 남으면 다음 매도도 같은 날짜를 단다.
                        "entry_date": entry_prices[0]["date"] if entry_prices else None,
                    })
                    if profit > 0:
                        result.winning_trades += 1
                    else:
                        result.losing_trades += 1
                    result.total_trades += 1

                    if position_qty == 0:
                        current_round = 0
                        avg_price = 0
                        entry_prices = []

            # 손절선 발동
            elif pnl_rate <= params.stop_loss:
                revenue = position_qty * price
                profit = (price - avg_price) * position_qty
                cash += revenue
                result.trades.append({
                    "date": date, "type": "stop_loss", "price": price,
                    "qty": position_qty, "profit": round(profit), "pnl_pct": round(pnl_rate, 2),
                    "entry_date": entry_prices[0]["date"] if entry_prices else None,
                })
                result.losing_trades += 1
                result.total_trades += 1
                position_qty = 0
                current_round = 0
                avg_price = 0
                entry_prices = []

        portfolio_values.append(portfolio_value)
        result.daily_returns.append({"date": date, "value": round(portfolio_value)})

    # 최종 정산
    final_value = cash + position_qty * closes[-1]
    result.total_return = round(final_value - params.initial_amount)
    result.total_return_pct = round((final_value / params.initial_amount - 1) * 100, 2)

    if result.total_trades > 0:
        result.win_rate = round(result.winning_trades / result.total_trades * 100, 1)

    # MDD 계산
    peak = 0
    max_dd = 0
    for v in portfolio_values:
        if v > peak:
            peak = v
        dd = (peak - v) / peak * 100 if peak > 0 else 0
        if dd > max_dd:
            max_dd = dd
    result.max_drawdown = round(max_dd, 2)

    # 샤프 비율 (간이)
    if len(portfolio_values) > 1:
        daily_rets = [(portfolio_values[i] / portfolio_values[i-1] - 1) for i in range(1, len(portfolio_values))]
        avg_ret = sum(daily_rets) / len(daily_rets)
        std_ret = (sum((r - avg_ret) ** 2 for r in daily_rets) / len(daily_rets)) ** 0.5
        result.sharpe_ratio = round((avg_ret / std_ret * (252 ** 0.5)) if std_ret > 0 else 0, 2)

    # 수익 팩터
    profits = [t["profit"] for t in result.trades if t["profit"] > 0]
    losses = [abs(t["profit"]) for t in result.trades if t["profit"] < 0]
    result.avg_profit = round(sum(profits) / len(profits)) if profits else 0
    result.avg_loss = round(sum(losses) / len(losses)) if losses else 0
    result.profit_factor = round(sum(profits) / sum(losses), 2) if losses and sum(losses) > 0 else 999

    result.data_source = data_source
    return result


if __name__ == "__main__":
    params = StrategyParams(drop_rate=5, max_rounds=4, target_rate=5, stop_loss=-10)
    result = run_backtest(params, days=365)
    print(f"총 수익: {result.total_return:,}원 ({result.total_return_pct}%)")
    print(f"승률: {result.win_rate}% | MDD: {result.max_drawdown}% | 샤프: {result.sharpe_ratio}")
    print(f"거래: {result.total_trades}건 (승: {result.winning_trades} / 패: {result.losing_trades})")
    print(f"수익팩터: {result.profit_factor}")
