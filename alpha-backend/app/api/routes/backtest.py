"""백테스트 + 페이퍼 트레이딩 API"""
import asyncio
from typing import Optional

from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from app.api.deps import get_current_user
from app.models.models import User
from app.engine.backtester import run_backtest, StrategyParams
from app.services.backtest.engine import holdout_curve_stats
from app.engine.paper_trader import paper_trader

router = APIRouter(prefix="/api", tags=["backtest"])


def _stock_name(code: str) -> str:
    """종목코드 -> 종목명. 모르면 빈 문자열 (화면이 코드를 그대로 쓴다).

    §178 - 이름을 지어내지 않는다. KRX 상장목록에 없는 코드(해외·오타·상장폐지)는
    빈 문자열로 나가고, 화면은 예전처럼 코드를 보여준다.
    """
    try:
        from app.services.kr_stock_search import resolve_name
        return resolve_name(code) or ""
    except Exception:  # noqa: BLE001 - 이름을 못 구한 것이 백테스트를 막으면 안 된다
        return ""


class BacktestRequest(BaseModel):
    stock_code: str = "005930"
    days: int = 365
    drop_rate: float = 5.0
    multiplier: float = 1.0
    max_rounds: int = 4
    target_rate: float = 5.0
    stop_loss: float = -99.0
    hold_ratio: float = 50.0
    split_count: int = 10
    initial_amount: float = 1_000_000
    # ★거래 내역 표에 실어 보낼 줄 수★ 기본값은 종전 그대로 50 이라, 이 값을 안 보내는
    # 화면(트레이닝 시스템)의 응답은 한 바이트도 안 바뀐다. 표가 화면 높이만큼 스크롤되는
    # 곳(매매화면 백테스트 모달)만 더 달라고 한다 - `_trade_rows` 가 상한을 건다.
    trade_rows: int = 50


class PaperOrderRequest(BaseModel):
    code: str
    name: str = ""
    qty: int
    price: float


def _bar_date(bar) -> Optional[str]:
    """일봉 한 줄에서 날짜만. 모양이 다르면 **지어내지 않고** None 이다(§178)."""
    if isinstance(bar, dict):
        d = bar.get("date")
        return d if isinstance(d, str) and d else None
    return None


def _period_of(daily_returns) -> dict:
    """자르기 전의 전 구간. 못 읽으면 None 을 실어 화면이 물러나게 한다."""
    bars = daily_returns if isinstance(daily_returns, list) else []
    return {
        "start": _bar_date(bars[0]) if bars else None,
        "end": _bar_date(bars[-1]) if bars else None,
        "bars": len(bars),
    }


# 거래 내역 표의 줄 수 상한.
#
# 왜 500 인가 - **지어낸 수가 아니라 잰 수다.** 엔진(`app/engine/backtester.py`)은
# 일봉 하나마다 `if pnl_rate >= target` / `elif pnl_rate <= stop_loss` 로 갈라
# **봉 하나에 최대 한 건**만 기록한다(:269·:311). 화면이 고를 수 있는 가장 긴 기간은
# 730일(`BacktestModal.tsx` 의 기간 버튼 [30, 90, 180, 365, 730])이고 2년의 거래일은
# 약 494일이다 - 그래서 500 이면 **화면이 만들 수 있는 가장 긴 회차도 전부 담는다.**
# 그 위는 요청이 무엇을 보내든 여기서 끊는다(응답이 무한정 커지지 않게).
_TRADE_ROWS_DEFAULT = 50
_TRADE_ROWS_MAX = 500


def _trade_rows(requested) -> int:
    """요청이 달라는 줄 수를 [1, 500] 으로 가둔다. 모양이 이상하면 종전 기본값이다.

    0 이나 음수를 그대로 쓰면 표가 통째로 비는데 총 거래수는 남아, 화면이
    「총 80건 (거래 내역을 받지 못했습니다)」라는 **틀린 말**을 한다(§178).
    그래서 그런 값은 자르기가 아니라 잘못 온 값으로 보고 기본값으로 돌린다.
    """
    if not isinstance(requested, int) or isinstance(requested, bool) or requested < 1:
        return _TRADE_ROWS_DEFAULT
    return min(requested, _TRADE_ROWS_MAX)


def _trade_marks(trades) -> list:
    """앞/뒤 구간을 가르는 데 필요한 **표식만** — 자르지 않고 전부 보낸다.

    `trades` 는 표를 위해 잘려 나간다(기본 50 · 상한 `_TRADE_ROWS_MAX`). 잘린 목록으로 가르면
    두 구간의 합이 화면의 '총 거래수' 와 어긋나므로 화면은 통째로 물러났다 -
    그래서 거래가 50건을 넘은 고객은 앞/뒤 비교를 **아예 볼 수 없었다.**

    가르는 데 실제로 필요한 것은 진입 시점과 손익률 둘뿐이다(프론트
    `holdoutOverPeriod`). 그 둘만 실으면 목록을 늘리지 않고도 전부를 셀 수 있다.

    ★잣대를 두 벌로 만들지 않는다★ 앞 70%·표본 하한·문구는 프론트 한 벌 그대로다.
    여기서 승률을 미리 계산해 내려보내면 같은 잣대가 파이썬에도 생긴다.

    §178 - 모양이 다른 줄은 **지어내지 않고** None 을 그대로 싣는다.
    화면은 하나라도 못 읽으면 가르지 않고 사유를 낸다.
    """
    rows = trades if isinstance(trades, list) else []
    marks = []
    for t in rows:
        if not isinstance(t, dict):
            marks.append({"entry_date": None, "pnl_pct": None})
            continue
        pnl = t.get("pnl_pct")
        marks.append({
            "entry_date": t.get("entry_date"),
            "pnl_pct": pnl if isinstance(pnl, (int, float)) and not isinstance(pnl, bool) else None,
        })
    return marks


def _holdout_curve(daily_returns):
    """앞/뒤 구간의 **최대낙폭·샤프** — 자산곡선이 있는 이쪽에서만 잴 수 있다.

    ★왜 이 라우트에도 필요한가(BACKLOG `㋿²⁰¹′` ㊁㊂ 가 세워 둔 자리다)★
    승률·평균·누적은 프론트가 `trade_marks` 로 가른다. 그런데 MDD·샤프는 **봉 단위
    자산곡선**에서만 나오는데(peak 대비 낙폭 · 봉간 수익률의 분산) 이 응답의
    `daily_returns` 는 화면 곡선을 위해 **마지막 90 거래일만** 잘려 나간다 - 그
    잘린 값으로 앞 구간을 재면 앞 구간이 통째로 사라진다. 그래서 **자르기 전**
    곡선을 여기서 재서 숫자 넷만 싣는다(`period` 를 싣는 것과 같은 까닭이다).

    ★셈을 새로 짓지 않았다★ `/api/backtest/simulate` 가 쓰는
    `services.backtest.engine.holdout_curve_stats` **그 함수**다 - 자르는 비율
    (앞 70%)·자르는 잣대(봉 개수가 아니라 **시각**)·`split_date` 를 함께 내려
    프론트가 맞춰 보게 하는 것까지 한 벌이다. 두 벌로 두면 같은 제품의 두 백테스트가
    조용히 갈린다.

    ★주기는 일봉이다★ 이 엔진은 FDR 일봉으로 돌고 봉 하나마다 한 줄을 적는다
    (`app/engine/backtester.py` 의 `daily_returns.append({"date", "value"})`) -
    샤프 연율화가 `"1d"`(252) 인 까닭이다.

    §178 - 모양이 다른 줄이 **하나라도** 있으면 통째로 None 이다. 반쪽만 내려보내면
    화면이 「뒤 구간 낙폭 0%」 를 ⟪낙폭이 없었다⟫ 로 읽는다.
    """
    bars = daily_returns if isinstance(daily_returns, list) else []
    if len(bars) < 2:
        return None
    dates = []
    equity = []
    for b in bars:
        if not isinstance(b, dict):
            return None
        d = b.get("date")
        v = b.get("value")
        if not isinstance(d, str) or not d:
            return None
        if not isinstance(v, (int, float)) or isinstance(v, bool):
            return None
        dates.append(d)
        equity.append(float(v))
    return holdout_curve_stats(dates, equity, "1d")


@router.post("/backtest/run")
async def api_run_backtest(req: BacktestRequest):
    params = StrategyParams(
        drop_rate=req.drop_rate, multiplier=req.multiplier,
        max_rounds=req.max_rounds, target_rate=req.target_rate,
        stop_loss=req.stop_loss, hold_ratio=req.hold_ratio,
        split_count=req.split_count, initial_amount=req.initial_amount,
    )
    # ★이 라우트의 동기 호출은 전부 스레드로 내보낸다 (BACKLOG ᶠᵈʳ-c¹ᶜ)★
    # 종전에는 `async def` 안에서 `run_backtest` 를 그대로 불렀다. 그 함수는 시세를
    # 받아(FDR) 봉 단위로 도는 **동기** 계산이라, 도는 동안 이벤트 루프가 통째로
    # 멈춘다 - 백테스트를 누른 고객 한 명 때문에 **그 서버에 붙은 다른 모든 고객의
    # 요청**(시세·잔고·주문 조회)이 함께 선다. 앞 회차가 FDR 에 10초 예산을 걸어
    # 「영영」을 「10초」로 줄였지만(`ᶠᵈʳ-c`), 그 10초 동안 멈추는 것은 그대로였다.
    # 계산 자체도 봉이 많으면 초 단위라 예산과 무관하게 루프를 잡는다.
    #
    # ★스레드로 보내도 안전한지 세고 옮겼다★ `run_backtest` 는 DB 세션도 요청
    # 컨텍스트도 안 쓴다(순수 인자 → `BacktestResult`). 실패 갈래도 예외가 아니라
    # 값이다(`data_source='none'` + 사유) - 스레드 경계를 넘는 것이 없다.
    result = await asyncio.to_thread(
        run_backtest, params, stock_code=req.stock_code, days=req.days
    )
    # ★이름 조회도 같은 자리다★ `_stock_name` 은 KRX 상장목록을 받는데
    # (`kr_stock_search._load_listing` → `fdr.StockListing("KRX")`) 그 호출에는
    # 타임아웃이 한 곳도 없다. 캐시가 비어 있는 회(TTL 만료·첫 요청)에 시세 출처가
    # 답을 멈추면 여기서 루프가 다시 멎는다 - 같이 내보낸다.
    stock_name = await asyncio.to_thread(_stock_name, req.stock_code)
    out = {
        "total_return": result.total_return,
        "total_return_pct": result.total_return_pct,
        "win_rate": result.win_rate,
        "max_drawdown": result.max_drawdown,
        "sharpe_ratio": result.sharpe_ratio,
        "total_trades": result.total_trades,
        "winning_trades": result.winning_trades,
        "losing_trades": result.losing_trades,
        "avg_profit": result.avg_profit,
        "avg_loss": result.avg_loss,
        "profit_factor": result.profit_factor,
        # ★표는 요청한 만큼(상한 500)★ 종전에는 `[:50]` 고정이라, 거래가 50건을 넘는
        # 회차의 51번째 거래를 고객이 **눈으로 볼 방법이 아예 없었다.** 모달 본문은
        # 이미 스크롤(`flex-1 overflow-auto`)이고 표 머리줄은 `sticky top-0` 이라
        # 줄이 늘어도 화면이 깨지지 않는다 - 실측 확인. 머리줄 문구는 그대로 잘린
        # 사실을 밝힌다(`backtestTradeCountText`).
        "trades": result.trades[:_trade_rows(req.trade_rows)],
        "daily_returns": result.daily_returns[-90:],
        # ★자르기 전의 전 구간★ 위 두 줄은 화면 표·곡선을 위해 잘라 보내는 값이라
        # 그것으로 기간을 읽으면 마지막 90 거래일만 잡힌다. 앞/뒤 구간을 가르려면
        # 실제로 돌린 전 구간이 있어야 한다 - 여기서 자르기 전 값으로 싣는다.
        # (거래가 50건을 넘어 잘렸는지도 화면이 알아야 해서 total_trades 와 함께 본다.)
        "period": _period_of(getattr(result, "daily_returns", None)),
        # ★자르지 않은 표식★ 위 trades 는 표를 위해 50건에서 끊기는데, 그 잘린
        # 목록으로는 앞/뒤 구간을 가를 수 없어(합이 총 거래수와 어긋난다) 거래가
        # 많은 고객일수록 비교를 못 봤다. 가르는 데 필요한 두 값만 전부 싣는다.
        "trade_marks": _trade_marks(getattr(result, "trades", None)),
        # §178 — 이 결과가 실데이터로 나온 것인지 클라이언트가 알 수 있어야 한다.
        # 엔진은 실시세를 못 받으면 난수 대신 빈 결과(data_source='none')를 낸다.
        # 이 두 필드를 빼고 내보내면 화면은 그 0 을 '거래 0건'이라는 결과로 그린다.
        "data_source": getattr(result, "data_source", ""),
        "note": getattr(result, "note", ""),
        # 화면 표의 '종목' 칸은 코드밖에 못 쓰고 있었다 - 여기서 이름을 실어 보낸다.
        "stock_name": stock_name,
    }
    # ★앞/뒤 구간의 낙폭·샤프 — 자르기 전 곡선에서 잰 숫자 넷뿐이다★
    # 미리보기 모달(`/simulate`)이 2026-10-08 부터 내려보내는 그 칸이고 같은 함수가
    # 잰다(`_holdout_curve`). ★못 가르면 칸을 아예 안 만든다★ - 빈 값을 내려
    # 「낙폭 0%」 로 읽히게 하지 않는다(§178). 구버전 화면은 모르는 칸을 무시한다.
    hc = _holdout_curve(getattr(result, "daily_returns", None))
    if hc is not None:
        out["holdout_curve"] = hc
    return out


@router.post("/paper/start")
async def paper_start(current_user: User = Depends(get_current_user)):
    paper_trader.start()
    return {"status": "started", "portfolio": paper_trader.get_portfolio()}


@router.post("/paper/stop")
async def paper_stop(current_user: User = Depends(get_current_user)):
    paper_trader.stop()
    return {"status": "stopped", "portfolio": paper_trader.get_portfolio()}


@router.post("/paper/buy")
async def paper_buy(req: PaperOrderRequest, current_user: User = Depends(get_current_user)):
    result = paper_trader.buy(req.code, req.name, req.qty, req.price)
    if not result["success"]:
        raise HTTPException(400, result["message"])
    return result


@router.post("/paper/sell")
async def paper_sell(req: PaperOrderRequest, current_user: User = Depends(get_current_user)):
    result = paper_trader.sell(req.code, req.qty, req.price)
    if not result["success"]:
        raise HTTPException(400, result["message"])
    return result


@router.get("/paper/portfolio")
async def paper_portfolio():
    return paper_trader.get_portfolio()
