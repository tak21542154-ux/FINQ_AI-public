"""ScheduledStrategy 사전 시뮬레이션 (v10.5 — 2026-05-14)

사용자가 예약 매매 등록 전 "이 조건이면 과거 N일 어땠을까?" 미리 보기.

핵심 차이 from backtester.py:
- 5자산군 모두 지원 (stock / us_stock / crypto / spot / futures)
- 사용자 입력 그대로 (entry_value / TP / SL / trailing) 적용
- 결과: 진입 여부 + 청산 사유 + 손익% + 일별 시세 곡선

가격 소스:
- **실제 일봉** — 호출부가 `PreviewParams.candles` 로 넣어 주면 그것을 쓴다.
  (2026-08-26: 5자산군 일봉이 모두 열려 라우트가 이걸 채운다.)
- mock (random walk) — 실데이터를 못 받았을 때의 **표시된** 대체물.
  ★어느 쪽을 썼는지 결과에 `data_source` 로 반드시 실어 보낸다(§178).★
  난수 시계열을 실제 시세인 것처럼 보여주면 고객은 그 손익을 믿고 등록한다.
"""
from __future__ import annotations

import logging
import math
import os
import random
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

logger = logging.getLogger(__name__)


# ── 가격 자릿수 ────────────────────────────────────────────────────────────


def _round_price(px: Any) -> Any:
    """미리보기 가격의 자릿수를 **값 크기**로 정한다.

    ★왜★ 여기가 고정 4자리(``round(px, 4)``)였다. 1원(1달러) 이상에서는 아무
    문제가 없지만 **1e-4 미만 페어는 응답 단계에서 이미 0.0** 이 된다
    (SHIB/USDT 0.00001234 → ``0.0``). 그 결과 두 가지가 실제로 일어났다:

    ① 화면은 0 을 값 없음으로 보고 ``—`` 를 띄운다(`scheduledPriceText`).
       거짓말은 아니지만 **그 고객은 진입가·청산가를 영영 못 본다.**
    ② mock 일봉은 더 나쁘다 — OHLC 가 통째로 ``0.0`` 이 되어 시뮬레이션이
       ``(close - entry) / entry`` 에서 **ZeroDivisionError 로 죽는다.**
       실데이터가 없는 저가 코인은 미리보기 자체가 500 이었다.

    자릿수는 화면 표기(`scheduledPriceText`)와 **같은 생각**이다 — 통화별 고정
    자릿수로는 한쪽이 반드시 깨지므로 값 크기로 정한다. 1 이상은 종전 그대로
    4자리(기존 응답이 한 자리도 안 바뀐다), 1 미만이면 유효숫자를 살린다.
    화면이 최대 8자리를 그리므로 여기서는 **한 자리 더** 남겨 둔다 — 표기
    반올림은 화면이 하고, 전송 단계가 몰래 지우지 않는다(§178).

    값이 아니거나(NaN·inf·None) 0 이면 **손대지 않고 그대로** 돌려준다 —
    없는 가격을 만들어 내지 않는다.
    """
    if isinstance(px, bool) or not isinstance(px, (int, float)):
        return px
    v = float(px)
    if not math.isfinite(v) or v == 0:
        return px
    mag = abs(v)
    if mag >= 1:
        return round(v, 4)
    # 1 미만: 앞의 0 개수만큼 자리를 늘린다. 상한은 float 잡음보다 아래라
    # 정상 값에는 걸리지 않는다(0.1+0.2 같은 잡음은 여전히 사라진다).
    return round(v, min(20, math.ceil(-math.log10(mag)) + 4))


# ── 시세 생성 ──────────────────────────────────────────────────────────────


def gen_mock_candles(
    base_price: float,
    days: int = 30,
    volatility: float = 0.02,
    drift: float = 0.0,
    seed: Optional[int] = None,
) -> list[dict]:
    """과거 일봉 mock (random walk)."""
    if seed is not None:
        rng = random.Random(seed)
    else:
        rng = random.Random()
    price = base_price
    out = []
    today = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    for i in range(days):
        d = today - timedelta(days=days - 1 - i)
        change = rng.gauss(drift, volatility) * price
        open_p = price
        high_p = price + abs(rng.gauss(0, volatility / 2)) * price
        low_p = price - abs(rng.gauss(0, volatility / 2)) * price
        close_p = price + change
        out.append({
            "date": d.strftime("%Y-%m-%d"),
            # ★고정 4자리로 자르면 저가 코인의 봉이 통째로 0 이 된다★ 그 0 이
            # 그대로 진입가가 되어 시뮬레이션이 0으로 나눈다(`_round_price`).
            "open": _round_price(open_p),
            "high": _round_price(high_p),
            "low": _round_price(low_p),
            "close": _round_price(close_p),
        })
        price = close_p
    return out


# ── 시뮬레이션 ────────────────────────────────────────────────────────────


@dataclass
class PreviewParams:
    symbol: str
    asset_class: str
    entry_condition_type: str   # price_below / price_above / market
    entry_value: float
    take_profit_pct: float
    stop_loss_pct: float
    trailing_arm_pct: Optional[float] = None
    trailing_distance_pct: Optional[float] = None
    use_market_exit: bool = True
    days: int = 30
    base_price: Optional[float] = None   # 기준가 (없으면 entry_value 가까이)
    #: 실제 일봉. `[{"date","open","high","low","close"}, ...]` — 과거→최신 순서.
    #: 2개 이상 들어오면 mock 대신 이것으로 시뮬레이션한다.
    candles: Optional[list[dict]] = None
    #: `candles` **바로 앞** 구간의 일봉. 지표(RSI·MACD·이평·볼린저) 워밍업에만 쓰고
    #: 시뮬레이션도 화면 표시도 하지 않는다. 이게 없으면 30일 미리보기의 앞쪽 봉들은
    #: 지표가 None 이라 **신호를 낼 수 없는 구간**이 된다 — 조건이 안 걸린 것처럼 보인다.
    warmup_candles: Optional[list[dict]] = None


@dataclass
class PreviewDayPoint:
    date: str
    close: float
    state: str  # waiting / entered / exited


@dataclass
class PreviewResult:
    entry_hit: bool
    entered_at: Optional[str] = None
    entry_price: float = 0.0
    exited: bool = False
    exited_at: Optional[str] = None
    exit_price: float = 0.0
    exit_reason: str = ""
    pnl_pct: float = 0.0
    max_drawdown_pct: float = 0.0
    high_after_entry: float = 0.0
    days_in_position: int = 0
    daily: list[PreviewDayPoint] = field(default_factory=list)
    candles: list[dict] = field(default_factory=list)
    #: 'real' = 실제 일봉, 'mock' = 난수 시계열. 화면이 이걸 구분해 말해야 한다.
    data_source: str = "mock"
    #: 실데이터일 때 그 구간(YYYY-MM-DD). mock 이면 빈 문자열.
    first_date: str = ""
    last_date: str = ""
    #: `data_source == "none"` 일 때 **왜 판정하지 못했는지**. 화면은 숫자 대신 이걸 띄운다.
    unavailable_reason: str = ""
    #: 지표 조건에서 **앞봉이 모자라 재보지 못한** 창의 봉 수. 0 이면 창 전체를 판정했다.
    #: 0 보다 크면 '조건 미성립' 이 아니라 '그만큼은 안 재봤다' 를 함께 말해야 한다(§178).
    unjudged_days: int = 0



def _usable_real_candles(rows: Optional[list[dict]]) -> list[dict]:
    """호출부가 넘긴 실일봉 중 **쓸 수 있는 봉만** 남긴다.

    한 봉이라도 값이 비거나 0 이하면 그 봉을 버린다 — 0 을 그대로 넣으면
    ``(close - entry) / entry`` 가 터지거나 손익이 -100% 로 조작된다.
    2봉 미만이면 빈 리스트를 돌려 호출부가 mock 으로 돌아가게 한다.
    """
    out = _clean_candles(rows)
    return out if len(out) >= 2 else []


def _clean_candles(rows: Optional[list[dict]]) -> list[dict]:
    """값이 온전한 봉만 남긴다(개수 하한 없음). 워밍업 구간이 이걸 그대로 쓴다."""
    if not rows:
        return []
    out: list[dict] = []
    for r in rows:
        try:
            o, h, low_, c = (
                float(r["open"]), float(r["high"]), float(r["low"]), float(r["close"]),
            )
        except (KeyError, TypeError, ValueError):
            continue
        if min(o, h, low_, c) <= 0:
            continue
        out.append({
            "date": str(r.get("date") or ""),
            "open": o, "high": h, "low": low_, "close": c,
        })
    return out


#: 미리보기가 시뮬레이션할 수 있는 **지표** 진입 조건 — 엔진 `_INDICATOR_ENTRIES` 와 같다.
#: (조건검색 계열 `finq_condition`·`condition_search` 는 과거 일봉만으로 재현할 수 없어 뺀다.)
INDICATOR_ENTRIES = {"rsi_below", "macd_cross_up", "ma_cross_up", "bb_lower"}

#: 지표 판정에 필요한 **최소** 종가 개수 — 엔진 `_entry_met` 의 하한(26봉)과 같다.
#: ★이건 하한일 뿐이다★ 실제로 필요한 봉 수는 조건마다 다르다(장기 MA 120 이면 122봉).
#: 조건별 개수는 엔진의 `_closes_needed` **한 벌**을 그대로 부른다 — 여기에 따로 두면
#: 한쪽만 늘어나 "미리보기에선 걸렸는데 등록하니 안 걸린다"(또는 그 반대)가 다시 난다.
INDICATOR_MIN_CLOSES = 26


def indicator_closes_needed(entry_type: str, entry_value: float) -> int:
    """그 지표 조건을 한 봉이라도 판정하려면 필요한 종가 개수(엔진과 같은 계산)."""
    from app.engine.scheduled_strategy_engine import _closes_needed

    return max(INDICATOR_MIN_CLOSES, _closes_needed(entry_type, entry_value))


#: 화면이 받는 장기 이동평균 기간(데스크톱 `ScheduledStrategyPanel`·모바일
#: `scheduled-new` 둘 다 5~120). 사유에 이 범위 밖 기간을 권하면 고객이 못 넣는다.
MA_PERIOD_MIN, MA_PERIOD_MAX = 5, 120


def max_judgeable_ma_period(closes_count: int, warmup_count: int) -> int | None:
    """지금 받은 일봉으로 **미리보기 구간 전체**를 판정할 수 있는 최대 이평 기간.

    상장한 지 얼마 안 된 종목·새로 생긴 페어는 소스 자체가 122봉을 못 준다.
    그때 사유는 "122봉이 있어야 하는데 90봉만 받았습니다" 까지만 말했다 —
    거짓말은 아니지만 고객은 **그럼 며칠짜리 선은 되는지**를 모른 채 숫자를
    하나씩 낮춰 가며 다시 눌러 봐야 했다. 그 답을 사유가 함께 말한다.

    구간의 **첫 봉**(index ``warmup_count``)부터 판정되려면 기간이 워밍업 봉 수
    이하여야 한다. ★'마지막 봉만 겨우 걸리는' 기간을 권하지 않는다★ 그걸 권하면
    고객은 다시 앞 구간이 '안 재봄' 인 미리보기를 받는다.

    ``None`` 이면 권할 기간이 없다(화면 하한 5일선도 못 판정한다) — 그때는
    아무 숫자도 지어내지 않는다(§178).
    """
    period = min(MA_PERIOD_MAX, warmup_count)
    if period < MA_PERIOD_MIN:
        return None
    if indicator_closes_needed("ma_cross_up", period) > closes_count:
        return None
    return period


def indicator_warmup_bars(entry_type: str, entry_value: float) -> int:
    """미리보기 구간 **앞쪽**으로 함께 받아야 할 봉 수. 지표 조건이 아니면 0.

    ★140 고정은 장기 MA 를 덮지 못했다★ 주식은 달력일 ≠ 봉 수라 140을 물어도
    100봉 남짓만 앞에 남는데, 120일선은 앞에 **122봉**이 있어야 창의 첫 봉부터
    판정된다. 그래서 30일 미리보기의 앞 절반이 통째로 '판정 불가' 였고, 그 구간을
    화면은 '조건 미성립' 이라고 말했다(2026-08-27 실측: 066570 의 실제 골든크로스
    2026-08-06 이 그 사각지대에 있어 "한 번도 안 걸림" 으로 나왔다).
    """
    if entry_type not in INDICATOR_ENTRIES:
        return 0
    return max(140, indicator_closes_needed(entry_type, entry_value) + 20)

#: ★저가 종목 차단은 걷어냈다★ 예전에는 1 미만 종목의 MACD·볼린저를 판정하지 않았다 —
#: `app/engine/indicators.py` 가 두 지표를 소수점 2자리로 반올림해 $0.0000119 짜리
#: 페어는 밴드가 통째로 0 이 됐기 때문이다. 이제 그 모듈이 **가격대에 맞춰**
#: 반올림하므로(`_price_decimals`) 저가 종목도 실시간 엔진과 같은 값으로 판정된다.


def _indicator_entry_flags(
    entry_type: str, entry_value: float, closes: list[float], offset: int
) -> tuple[list[bool], str, int]:
    """``closes[offset:]`` 의 각 봉에서 지표 진입 신호가 성립했는지.

    Returns:
        ``(flags, 사유, 판정불가_봉수)``. 사유가 비어 있지 않으면 ``flags`` 는 빈
        리스트다 — 그럴듯한 결과를 지어내지 않는다(§178). 세 번째 값은 창의 봉 중
        **지표를 만들 수 없어 판정하지 못한** 봉 수다(앞쪽부터 생긴다).

    ★'판정 못 했다' 를 '조건이 안 걸렸다' 로 내지 않는다★ 지표는 앞봉이 모자라면
    ``None`` 이고, 예전에는 그 봉이 그냥 ``False``(=신호 없음)로 섞여 나갔다.
    그래서 고객은 "지난 30일간 한 번도 안 걸렸습니다" 를 읽었지만 실제로는 그중
    절반을 **재보지도 않은** 것이었다(2026-08-27 실측: 국내주식 120일선 미리보기는
    30봉 창에서 16봉이 판정 불가였다). 이제 그 봉 수를 세어 호출부가 말하게 한다.

    ★미래 봉이 새어 들어가지 않는다★ 여기 쓰는 지표는 전부 인과적이다(index ``i``
    의 값은 ``closes[:i+1]`` 만으로 정해진다). 그래서 전 구간에서 한 번 계산해
    인덱싱해도 그 봉 시점에 알 수 있었던 값과 같다.

    판정 기준은 실시간 엔진(`scheduled_strategy_engine._entry_met`)과 맞춘다 —
    미리보기가 엔진과 다른 규칙으로 신호를 내면 "미리보기에선 걸렸는데 등록하니
    안 걸린다" 가 된다.
    """
    from app.engine.indicators import (
        bollinger_bands as _bb, macd as _macd, rsi as _rsi, sma as _sma,
    )

    n = len(closes)
    need = indicator_closes_needed(entry_type, entry_value)
    if n < INDICATOR_MIN_CLOSES:
        return [], f"지표 판정에는 일봉이 최소 {INDICATOR_MIN_CLOSES}봉 필요합니다 (받은 일봉 {n}봉).", 0
    flags: list[bool] = []
    judged: list[bool] = []
    if entry_type == "rsi_below":
        thr = entry_value if 0 < entry_value <= 100 else 30.0
        series = _rsi(closes)
        for i in range(offset, n):
            v = series[i] if i < len(series) else None
            judged.append(v is not None)
            flags.append(v is not None and v <= thr)
    elif entry_type == "macd_cross_up":
        m = _macd(closes)
        line, sig = m["macd"], m["signal"]
        for i in range(offset, n):
            prev = (line[i - 1], sig[i - 1]) if i >= 1 else (None, None)
            cur = (line[i], sig[i])
            if i < 1 or None in prev or None in cur:
                judged.append(False)
                flags.append(False)
                continue
            judged.append(True)
            flags.append(prev[0] <= prev[1] and cur[0] > cur[1])   # 골든크로스
    elif entry_type == "ma_cross_up":
        long_p = int(entry_value) if 5 <= entry_value <= 120 else 20
        short_s, long_s = _sma(closes, 5), _sma(closes, long_p)
        for i in range(offset, n):
            prev = (short_s[i - 1], long_s[i - 1]) if i >= 1 else (None, None)
            cur = (short_s[i], long_s[i])
            if i < 1 or None in prev or None in cur:
                judged.append(False)
                flags.append(False)
                continue
            judged.append(True)
            flags.append(prev[0] <= prev[1] and cur[0] > cur[1])
    elif entry_type == "bb_lower":
        low = _bb(closes, 20, 2.0)["lower"]
        for i in range(offset, n):
            v = low[i] if i < len(low) else None
            judged.append(v is not None and v > 0)
            flags.append(v is not None and v > 0 and closes[i] <= v)
    else:
        return [], f"'{entry_type}' 는 미리보기가 판정할 수 없는 진입 조건입니다.", 0

    if judged and not any(judged):
        # 창의 **어느 봉도** 재보지 못했다. 이걸 '진입 미달성' 으로 내면 거짓말이다.
        # ★막다른 사유로 끝내지 않는다★ 이평 조건은 기간이 곧 필요한 봉 수라,
        # 지금 받은 봉으로 되는 최대 기간을 함께 말하면 고객이 그 자리에서 고른다.
        hint = ""
        if entry_type == "ma_cross_up":
            usable = max_judgeable_ma_period(n, offset)
            if usable is not None:
                hint = (
                    f" 지금 받은 일봉으로는 **{usable}일선까지** 이 구간 전체를 "
                    f"판정할 수 있습니다 — 장기 이동평균 기간을 {usable} 이하로 "
                    "낮추면 바로 미리보기가 나옵니다."
                )
        return [], (
            f"이 조건은 일봉 {need}봉이 있어야 판정할 수 있는데 {n}봉만 받았습니다 — "
            f"미리보기 구간에서 한 봉도 판정하지 못했습니다.{hint}"
        ), len(judged)
    return flags, "", judged.count(False)


def simulate(params: PreviewParams) -> PreviewResult:
    """주어진 ScheduledStrategy 파라미터를 과거 N일 일봉에 적용.

    ``params.candles`` 에 실제 일봉이 들어오면 **그것**을 쓰고, 없을 때만
    난수 시계열로 떨어진다. 어느 쪽인지는 ``result.data_source`` 가 말한다.
    """
    real = _usable_real_candles(params.candles)
    is_indicator = params.entry_condition_type in INDICATOR_ENTRIES

    # ── 지표 진입 조건(RSI·MACD·이평·볼린저) ─────────────────────────────
    # ★mock 으로 떨어지지 않는다★ 가격 조건은 난수 시계열에서도 "임계가를 스쳤는가"
    # 라는 형태만은 남지만, 지표 신호는 **그 종목의 실제 흐름 자체**가 재료다.
    # random walk 의 RSI 로 "진입!" 을 내면 고객은 없던 신호를 본 것이 된다(§178).
    if is_indicator and not real:
        return PreviewResult(
            entry_hit=False, data_source="none",
            unavailable_reason="실제 일봉을 받지 못해 지표 조건을 판정할 수 없습니다.",
        )

    indicator_flags: list[bool] = []
    unjudged = 0
    if is_indicator:
        warm = _clean_candles(params.warmup_candles)
        closes_all = [c["close"] for c in warm] + [c["close"] for c in real]
        indicator_flags, why, unjudged = _indicator_entry_flags(
            params.entry_condition_type, params.entry_value, closes_all, len(warm),
        )
        if why:
            return PreviewResult(
                entry_hit=False, data_source="none", unavailable_reason=why,
                first_date=real[0]["date"], last_date=real[-1]["date"],
                unjudged_days=unjudged,
            )

    if real:
        # 실데이터에는 base_price·변동성·시드가 아무 의미가 없다 — 만들지 않는다.
        result = PreviewResult(entry_hit=False, candles=real, data_source="real")
        result.first_date = real[0]["date"]
        result.last_date = real[-1]["date"]
        result.unjudged_days = unjudged if is_indicator else 0
        candles = real
    else:
        base = params.base_price if params.base_price is not None and params.base_price > 0 else (
            params.entry_value if params.entry_value > 0 else 100.0
        )
        # 자산군별 변동성 약간 차등
        vol_map = {
            "stock": 0.018, "us_stock": 0.020, "crypto": 0.035,
            "spot": 0.038, "futures": 0.045,
        }
        volatility = vol_map.get(params.asset_class, 0.025)

        seed_input = f"{params.symbol}:{params.days}:{params.entry_value:.2f}"
        seed = abs(hash(seed_input)) % (10 ** 8)
        candles = gen_mock_candles(base, params.days, volatility, seed=seed)
        result = PreviewResult(entry_hit=False, candles=candles, data_source="mock")
    high_after = 0.0
    entry_idx = -1

    for i, c in enumerate(candles):
        close = c["close"]
        high = c["high"]
        low = c["low"]

        # 진입 평가
        if not result.entry_hit:
            entered = False
            entry_px = 0.0
            if is_indicator:
                # 지표는 **완성봉 종가**로 판정한다(엔진과 같은 기준). 그 종가를 보고
                # 주문을 내는 것이므로 진입가도 그 종가다 — 일중 저가를 진입가로
                # 쓰면 그 봉 안에서 미래를 보고 산 것이 된다.
                if i < len(indicator_flags) and indicator_flags[i]:
                    entered = True
                    entry_px = close
            elif params.entry_condition_type == "market":
                entered = True
                entry_px = c["open"]
            elif params.entry_condition_type == "price_below":
                # 일중 저가가 임계 이하라면 진입
                if low <= params.entry_value:
                    entered = True
                    entry_px = min(params.entry_value, c["open"])
            elif params.entry_condition_type == "price_above":
                if high >= params.entry_value:
                    entered = True
                    entry_px = max(params.entry_value, c["open"])
            if entered:
                result.entry_hit = True
                result.entered_at = c["date"]
                result.entry_price = entry_px
                high_after = entry_px
                entry_idx = i
                result.daily.append(PreviewDayPoint(c["date"], close, "entered"))
                continue

        # 청산 평가
        if result.entry_hit and not result.exited:
            entry = result.entry_price
            change_pct = (close - entry) / entry * 100
            # 최고가 갱신 (트레일링용)
            if high > high_after:
                high_after = high

            exit_reason = ""
            exit_px = close
            # TP
            if (high - entry) / entry * 100 >= params.take_profit_pct:
                exit_reason = "take_profit"
                exit_px = entry * (1 + params.take_profit_pct / 100)
            # SL
            elif (low - entry) / entry * 100 <= -abs(params.stop_loss_pct):
                exit_reason = "stop_loss"
                exit_px = entry * (1 - abs(params.stop_loss_pct) / 100)
            # 트레일링
            elif (
                params.trailing_arm_pct
                and params.trailing_distance_pct
                and high_after > 0
            ):
                gain_pct = (high_after - entry) / entry * 100
                if gain_pct >= params.trailing_arm_pct:
                    trail_floor = high_after * (1 - params.trailing_distance_pct / 100)
                    if low <= trail_floor:
                        exit_reason = "trailing_stop"
                        exit_px = trail_floor

            if exit_reason:
                result.exited = True
                result.exited_at = c["date"]
                result.exit_price = exit_px
                result.exit_reason = exit_reason
                result.pnl_pct = (exit_px - entry) / entry * 100
                result.days_in_position = i - entry_idx
                result.high_after_entry = high_after
                result.daily.append(PreviewDayPoint(c["date"], close, "exited"))
                continue

            # 보유 중 — drawdown 추적
            dd_pct = (low - entry) / entry * 100
            if dd_pct < result.max_drawdown_pct:
                result.max_drawdown_pct = dd_pct
            result.daily.append(PreviewDayPoint(c["date"], close, "entered"))
        else:
            result.daily.append(PreviewDayPoint(c["date"], close, "waiting"))

    # 미청산이면 마지막 가격 기준 미실현 손익
    if result.entry_hit and not result.exited and candles:
        last_close = candles[-1]["close"]
        result.pnl_pct = (last_close - result.entry_price) / result.entry_price * 100
        result.exit_reason = "open_position"

    return result


def preview_to_dict(r: PreviewResult) -> dict[str, Any]:
    return {
        "entry_hit": r.entry_hit,
        "entered_at": r.entered_at,
        "entry_price": _round_price(r.entry_price),
        "exited": r.exited,
        "exited_at": r.exited_at,
        "exit_price": _round_price(r.exit_price),
        "exit_reason": r.exit_reason,
        "pnl_pct": round(r.pnl_pct, 4),
        "max_drawdown_pct": round(r.max_drawdown_pct, 4),
        "high_after_entry": _round_price(r.high_after_entry),
        "days_in_position": r.days_in_position,
        "daily": [{"date": d.date, "close": d.close, "state": d.state} for d in r.daily],
        "candles_count": len(r.candles),
        # ★난수인지 실제 시세인지는 숫자보다 먼저 말해야 한다(§178).★
        "data_source": r.data_source,
        "first_date": r.first_date,
        "last_date": r.last_date,
        # data_source == "none" 이면 숫자가 아니라 이 사유를 띄워야 한다(§178).
        "unavailable_reason": r.unavailable_reason,
        # 창의 앞쪽 몇 봉을 **재보지 못했는지**. 0 이 아니면 '안 걸림' 이라고 말하면 안 된다.
        "unjudged_days": r.unjudged_days,
    }
