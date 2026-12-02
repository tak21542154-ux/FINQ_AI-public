"""
engine.py — 백테스트 엔진 (온디맨드 시뮬레이션, 신규 DB 컬럼 없음)
=====================================================================
조건검색식 또는 전략 파라미터를 **주입된 과거 캔들**로 시뮬레이션해
승률·MDD·수익분포·거래수 등 성과 숫자를 산출한다.

정직 원칙(§178):
  - 성과 숫자는 실제 과거 캔들로만 계산한다. 합성·난수 캔들로 '가짜 수익'을
    만들지 않는다. 캔들이 부족하면(MIN_BARS 미만) 계산을 강행하지 않고
    status='insufficient_data' 로 정직하게 반환한다.

컴플라이언스:
  - 본 엔진은 과거 데이터로 조건/전략을 '검증'만 한다. 미래 수익을 보장하지 않으며
    (수익보장 아님), 투자자문·일임이 아니다. 실행은 회원 본인이 사전 동의한
    조건(시스템트레이딩·예약 매매)에서만 이뤄진다.

지표 재사용:
  - RSI/이동평균/MACD/볼린저/거래량 등 지표 시계열은
    app.ai.condition_engine._series 를 재사용한다(중복 구현 금지).
    순수 계산이라 외부 네트워크가 필요 없다.

엔진 입출력 (순수 함수 run_backtest):
  입력:
    candles: [{date, open, high, low, close, volume}, ...]  (과거→최신 순)
    rule:
      - {"type": "condition", "rules": [{indicator, op, value, params}, ...],
         "target_profit_pct"?, "stop_loss_pct"?, "hold_line_pct"?, "dca"?}
      - {"type": "strategy", "entry": {type, value, params?},
         "target_profit_pct"?, "stop_loss_pct"?, "hold_line_pct"?, "dca"?}
    ※ hold_line_pct(보유선)가 있으면 **손절선을 대체**한다 — 실엔진
      `scheduled_strategy_engine._check_exit_condition` 과 같은 규칙이다
      (거기도 `if hold_line: ... elif stop_loss: ...` 로 배타적이다).
    interval: 캔들 주기 문자열('1d' 등) — 샤프 연율화 판단에만 사용
  출력(status='ok'):
    {
      "status": "ok",
      "period": {"start", "end", "bars", "interval"},
      "trade_count", "win_rate", "total_return_pct", "avg_return_pct",
      "mdd_pct", "sharpe" (가능 시 float, 아니면 None),
      "trades": [{entry_date, entry_price, exit_date, exit_price,
                  pnl_pct, holding_days, exit_reason}, ...],
      "notice": <고지>
    }
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

# 캔들 부족 판정 하한. 지시서 예시(30봉)에 맞춘다.
MIN_BARS = 30

# 조건검색 백테스트에서 목표수익/손절이 규칙에 없을 때의 기본 청산선.
DEFAULT_TARGET_PROFIT_PCT = 5.0
DEFAULT_STOP_LOSS_PCT = 3.0

# 보유선(hold_line_pct) 허용 범위 — 등록 스키마
# `ScheduledStrategyCreate.hold_line_pct(ge=0.1, le=90)` 와 **같은 값**이다.
# 등록할 수 없는 보유선으로 돌린 성과를 '이 전략의 과거 성과' 라고 보여 주지 않는다.
HOLD_LINE_MIN_PCT = 0.1
HOLD_LINE_MAX_PCT = 90.0

# 샤프 연율화가 명확한 주기만 계산한다(불명확한 주기는 sharpe=None 로 정직 반환).
_PERIODS_PER_YEAR = {"1d": 252.0, "1w": 52.0, "1M": 12.0}

DISCLAIMER = (
    "백테스트 결과는 과거 데이터 기반 시뮬레이션이며 미래 수익을 보장하지 않습니다. "
    "투자 판단과 그 결과(수익·손실)의 책임은 투자자 본인에게 있습니다."
)

_VALID_ENTRY_TYPES = {
    "market", "price_below", "price_above", "rsi_below", "rsi_above",
}


class BacktestError(ValueError):
    """백테스트 입력 오류 — 라우트에서 400 으로 매핑한다."""


# ─────────────────────────────────────────────────────────────────────────────
# 캔들 정규화
# ─────────────────────────────────────────────────────────────────────────────
def _f(v: Any) -> Optional[float]:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f


def normalize_candles(candles: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """다양한 소스의 캔들을 {date, open, high, low, close, volume} 로 정규화.

    close 가 0/음수/결측이면 그 캔들은 제외(정직 — 계산 안전).
    date 는 date/timestamp/time/candle_date_time_kst 등 흔한 키를 흡수한다.
    """
    out: List[Dict[str, Any]] = []
    for c in candles or []:
        if not isinstance(c, dict):
            continue
        close = _f(c.get("close", c.get("trade_price", c.get("closing_price"))))
        if close is None or close <= 0:
            continue
        openp = _f(c.get("open", c.get("opening_price"))) or close
        high = _f(c.get("high", c.get("high_price"))) or close
        low = _f(c.get("low", c.get("low_price"))) or close
        vol = _f(c.get("volume", c.get("candle_acc_trade_volume"))) or 0.0
        date = (
            c.get("date")
            or c.get("candle_date_time_kst")
            or c.get("timestamp")
            or c.get("time")
            or ""
        )
        out.append({
            "date": str(date),
            "open": openp,
            "high": high,
            "low": low,
            "close": close,
            "volume": vol,
        })
    return out


# ─────────────────────────────────────────────────────────────────────────────
# 진입 신호(바별 boolean) 생성 — 지표 계산은 condition_engine._series 재사용
# ─────────────────────────────────────────────────────────────────────────────
def _match_op(op: str, latest: float, prev: Optional[float], value: float) -> bool:
    """연산자 비교. cross_up/cross_down 은 직전값이 있어야 판정.

    (의미는 app.ai.condition_engine.evaluate_rule 과 동일하게 유지한다.)
    """
    if op == "<":
        return latest < value
    if op == ">":
        return latest > value
    if op == "<=":
        return latest <= value
    if op == ">=":
        return latest >= value
    if op == "cross_up":
        return prev is not None and prev <= value < latest
    if op == "cross_down":
        return prev is not None and prev >= value > latest
    return False


def _condition_signals(
    rules: List[Dict[str, Any]],
    closes: List[float],
    volumes: List[float],
) -> List[bool]:
    """조건식(AND)을 바별로 평가해 진입 신호 시계열 반환.

    각 규칙의 지표 시계열을 condition_engine._series 로 '한 번만' 계산한 뒤
    바 인덱스별로 AND 평가한다(O(n) — 재계산 없음).
    지표 계산 불가(데이터 부족) 규칙이 하나라도 있으면 전 구간 신호 없음(정직).
    """
    from app.ai import condition_engine as ce  # 지연 import(순환 방지)

    n = len(closes)
    computed: List[tuple] = []
    for r in rules:
        series = ce._series(r["indicator"], r.get("params") or {}, closes, volumes)
        if series is None:
            return [False] * n
        computed.append((r, series))

    signals = [False] * n
    for i in range(n):
        ok_all = True
        for r, series in computed:
            latest = series[i]
            if latest is None:
                ok_all = False
                break
            prev = series[i - 1] if i > 0 else None
            if not _match_op(r["op"], latest, prev, float(r["value"])):
                ok_all = False
                break
        signals[i] = ok_all
    return signals


def _condition_bars_short(
    rules: List[Dict[str, Any]],
    closes: List[float],
    volumes: List[float],
    interval: str,
) -> Optional[str]:
    """지표를 **한 봉도 계산할 수 없는** 규칙이 있으면 사유 문장을, 없으면 None.

    ★왜 필요한가(§178)★ `_condition_signals` 는 계산 불가 규칙을 만나면 전 구간
    `False` 를 낸다. 그러면 결과가 `status='ok' · 거래 0건 · 승률 0%` 로 나와서
    **"이 조건은 한 번도 안 걸렸다"** 와 구별되지 않는다. 실제로는 봉이 모자라
    **판정 자체를 못 한 것**이다. 고객은 그걸 보고 조건을 접는다 —
    예약매매 미리보기에서 이미 고친 것과 같은 침묵이다(`5425f0ea`).

    필요한 봉 수는 지표 계산과 **같은 한 벌**(`condition_engine.indicator_bars_needed`)
    을 본다 — 사본을 두면 한쪽만 늘어 다시 갈린다.
    """
    from app.ai import condition_engine as ce  # 지연 import(순환 방지)

    bar = "일봉" if interval == "1d" else f"{interval} 봉"
    parts: List[str] = []
    for i, r in enumerate(rules):
        ind = r.get("indicator")
        need = ce.indicator_bars_needed(ind, r.get("params") or {})
        if need is None:
            continue  # validate_rules 를 통과한 지표만 여기 온다
        have = len(volumes) if ind == "volume_surge" else len(closes)
        if have < need:
            parts.append(f"{i + 1}번 조건은 {bar} {need}봉이 있어야 계산할 수 있는데 {have}봉만 받았습니다")
    if not parts:
        return None
    return (
        " · ".join(parts)
        + " — 조건이 걸린 날이 없는 것이 아니라 한 봉도 판정하지 못했습니다. "
        "거래 0건·승률 0% 로 적지 않습니다(§178). 조회 기간을 늘리거나 "
        "지표 기간(이평·MACD·볼린저 등)을 줄이면 바로 결과가 나옵니다."
    )


def _strategy_signals(
    entry: Dict[str, Any],
    closes: List[float],
    volumes: List[float],
) -> List[bool]:
    """전략 진입조건을 바별 신호로 변환.

    entry.type:
      'market'      : 포지션이 없으면 항상 진입(연속 tp/sl 전략)
      'price_below' : 종가 <= value
      'price_above' : 종가 >= value
      'rsi_below'   : RSI(period) <= value
      'rsi_above'   : RSI(period) >= value
    """
    etype = str(entry.get("type", "market"))
    if etype not in _VALID_ENTRY_TYPES:
        raise BacktestError(
            f"지원하지 않는 진입조건 '{etype}'. {sorted(_VALID_ENTRY_TYPES)} 중 하나여야 합니다"
        )
    n = len(closes)
    value = _f(entry.get("value", 0)) or 0.0

    if etype == "market":
        return [True] * n

    if etype in ("price_below", "price_above"):
        if etype == "price_below":
            return [closes[i] <= value for i in range(n)]
        return [closes[i] >= value for i in range(n)]

    # rsi_below / rsi_above — 지표는 condition_engine._series 재사용
    from app.ai import condition_engine as ce  # 지연 import

    params = entry.get("params") or {}
    period = params.get("period", 14)
    series = ce._series("rsi", {"period": period}, closes, volumes)
    if series is None:
        return [False] * n
    if etype == "rsi_below":
        return [(series[i] is not None and series[i] <= value) for i in range(n)]
    return [(series[i] is not None and series[i] >= value) for i in range(n)]


# ─────────────────────────────────────────────────────────────────────────────
# 시뮬레이션 (롱 전용, 동시 1포지션) + 통계
# ─────────────────────────────────────────────────────────────────────────────
def _hold_line_pct(raw: Any) -> float:
    """rule.hold_line_pct 를 검증해 양수 %로 돌려준다. 미지정(None/0)은 0.0.

    ★없는 보유선을 만들지 않는다★ 값이 없으면 0.0 이고 손절선이 그대로 쓰인다.
    ★등록할 수 없는 보유선은 거절한다★ 범위는 등록 스키마와 같은 0.1~90 이다.
    그 밖의 값으로 돌린 성과는 고객이 실제로 등록할 수 없는 전략의 성과다.
    """
    if raw is None or raw == "":
        return 0.0
    v = _f(raw)
    if v is None:
        raise BacktestError("hold_line_pct 는 숫자여야 합니다")
    v = abs(v)
    if v == 0.0:
        return 0.0
    if v < HOLD_LINE_MIN_PCT or v > HOLD_LINE_MAX_PCT:
        raise BacktestError(
            f"hold_line_pct 는 {HOLD_LINE_MIN_PCT}~{HOLD_LINE_MAX_PCT} 범위여야 합니다"
        )
    return v


def _dca_cfg(dca: Optional[Dict[str, Any]]) -> tuple:
    if not isinstance(dca, dict):
        return 1, 0.0, 1.0
    max_tiers = int(dca.get("max_tiers", 1) or 1)
    drop_pct = float(dca.get("drop_pct", 0) or 0)
    mult = float(dca.get("multiplier", 1) or 1)
    return max(1, max_tiers), max(0.0, drop_pct), (mult if mult > 0 else 1.0)


def _simulate(
    candles: List[Dict[str, Any]],
    signals: List[bool],
    tp_pct: float,
    sl_pct: float,
    dca: Optional[Dict[str, Any]],
    hold_line_pct: float = 0.0,
) -> tuple:
    """진입 신호 + 목표수익/손절(+선택 분할매수)로 거래를 시뮬레이션.

    반환: (trades, equity_curve)
      - equity_curve: 바별 자산배수(진입 시 1.0 기준 평가손익 반영, 청산 시 실현)
      - 목표·손절이 같은 봉에서 함께 닿으면 손절을 우선(보수적 — 성과 과대평가 방지).

    보유선(hold_line_pct > 0)이 있으면 **손절선 대신** 그 선으로 끊고 청산 사유를
    'hold_line_stop' 으로 적는다. 실엔진(`_check_exit_condition`)이 하는 것과 같다 —
    거기서도 보유선이 있으면 stop_loss 는 아예 보지 않는다.
    기준가는 실엔진과 같이 **평단**이다(실엔진의 `entry_fill_price` 는 물타기 때마다
    `_weighted_avg` 로 갱신되므로 평단과 같은 값이다).
    """
    n = len(candles)
    closes = [c["close"] for c in candles]
    highs = [c["high"] for c in candles]
    lows = [c["low"] for c in candles]
    dates = [c["date"] for c in candles]

    max_tiers, drop_pct, mult = _dca_cfg(dca)

    trades: List[Dict[str, Any]] = []
    equity: List[float] = [1.0] * n
    realized = 1.0            # 청산 완료분까지의 누적 자산배수

    in_pos = False
    entry_i = 0
    entry_price = 0.0
    avg_price = 0.0
    units = 0.0
    tiers = 1
    last_fill = 0.0

    for i in range(n):
        price = closes[i]

        if not in_pos:
            equity[i] = realized
            if signals[i]:
                in_pos = True
                entry_i = i
                entry_price = price
                avg_price = price
                units = 1.0
                tiers = 1
                last_fill = price
            continue

        # ── 보유 중 ──
        # 분할매수(평단 낮추기) — 손절 판정 전에 확인
        if max_tiers > 1 and drop_pct > 0 and tiers < max_tiers:
            trigger = last_fill * (1 - drop_pct / 100.0)
            if lows[i] <= trigger:
                add_units = mult ** tiers
                fill = min(trigger, price)
                new_units = units + add_units
                avg_price = (avg_price * units + fill * add_units) / new_units
                units = new_units
                tiers += 1
                last_fill = fill

        exited = False
        exit_price = 0.0
        reason = ""
        if i > entry_i:
            # 보유선이 있으면 손절선을 **대체**한다(실엔진과 같은 배타 규칙).
            if hold_line_pct > 0:
                sl_price = avg_price * (1 - hold_line_pct / 100.0)
                sl_reason = "hold_line_stop"
            elif sl_pct > 0:
                sl_price = avg_price * (1 - sl_pct / 100.0)
                sl_reason = "stop_loss"
            else:
                sl_price = None
                sl_reason = ""
            tp_price = avg_price * (1 + tp_pct / 100.0) if tp_pct > 0 else None
            if sl_price is not None and lows[i] <= sl_price:
                exit_price, reason, exited = sl_price, sl_reason, True
            elif tp_price is not None and highs[i] >= tp_price:
                exit_price, reason, exited = tp_price, "take_profit", True

        if exited:
            pnl_pct = (exit_price - avg_price) / avg_price * 100.0
            realized = realized * (1.0 + pnl_pct / 100.0)
            equity[i] = realized
            trades.append({
                "entry_date": dates[entry_i],
                "entry_price": round(entry_price, 6),
                "avg_entry_price": round(avg_price, 6),
                "exit_date": dates[i],
                "exit_price": round(exit_price, 6),
                "pnl_pct": round(pnl_pct, 4),
                "holding_days": i - entry_i,
                "exit_reason": reason,
                "tiers": tiers,
            })
            in_pos = False
        else:
            # 미실현 평가(평단 대비)
            equity[i] = realized * (price / avg_price) if avg_price > 0 else realized

    # 기간 말 잔여 포지션은 마지막 종가로 청산(정직한 마감 반영)
    if in_pos:
        last = closes[-1]
        pnl_pct = (last - avg_price) / avg_price * 100.0 if avg_price > 0 else 0.0
        realized = realized * (1.0 + pnl_pct / 100.0)
        equity[-1] = realized
        trades.append({
            "entry_date": dates[entry_i],
            "entry_price": round(entry_price, 6),
            "avg_entry_price": round(avg_price, 6),
            "exit_date": dates[-1],
            "exit_price": round(last, 6),
            "pnl_pct": round(pnl_pct, 4),
            "holding_days": (n - 1) - entry_i,
            "exit_reason": "period_end",
            "tiers": tiers,
        })

    return trades, equity


def max_drawdown_pct(equity: List[float]) -> float:
    """자산곡선의 최대낙폭(MDD)을 양수 %로 반환. (직접 단위검증 대상)"""
    if not equity:
        return 0.0
    peak = equity[0]
    mdd = 0.0
    for v in equity:
        if v > peak:
            peak = v
        if peak > 0:
            dd = (peak - v) / peak * 100.0
            if dd > mdd:
                mdd = dd
    return round(mdd, 4)


def _sharpe(equity: List[float], interval: str) -> Optional[float]:
    ppy = _PERIODS_PER_YEAR.get(interval)
    if not ppy:
        return None  # 연율화가 불명확한 주기 — 정직하게 None
    rets = [
        (equity[i] / equity[i - 1] - 1.0)
        for i in range(1, len(equity))
        if equity[i - 1] > 0
    ]
    if len(rets) < 2:
        return None
    avg = sum(rets) / len(rets)
    var = sum((r - avg) ** 2 for r in rets) / len(rets)
    std = var ** 0.5
    if std <= 0:
        return None
    return round(avg / std * (ppy ** 0.5), 4)


# ─────────────────────────────────────────────────────────────────────────────
# 「앞 구간 / 뒤 구간」 의 MDD·샤프 — ★곡선이 있는 쪽에서만 잴 수 있다★
# ─────────────────────────────────────────────────────────────────────────────
# 승률·평균·누적은 **거래 목록만으로** 갈라진다(청산마다의 `pnl_pct` 를 곱하면
# 전 구간 총수익률과 정확히 같아진다). 그래서 그 셋은 프론트가 재고, 백엔드는
# 0줄이었다. ★MDD·샤프는 그렇게 안 된다★ 둘은 **봉 단위 자산곡선**에서 나오는데
# (`max_drawdown_pct` 는 peak 대비 낙폭 · `_sharpe` 는 봉간 수익률의 분산)
# 그 곡선은 응답에 실리지 않아 프론트가 손에 쥔 적이 없다.
#
# ★두 갈래를 재고 이쪽을 골랐다 — 사유를 남긴다★
#   (ㄱ) 곡선을 응답에 실어 프론트가 자른다 → 730봉이면 float 730개가 매 요청마다
#        늘고, 무엇보다 **MDD·샤프 셈이 파이썬과 TS 두 벌**이 된다.
#   (ㄴ) 백엔드가 구간별로 재서 내린다(이쪽) → 셈은 ★위 두 함수 한 벌 그대로★ 고,
#        늘어나는 것은 숫자 넷뿐이다. 두 벌이 되는 것은 **「앞 70%」 라는 상수
#        하나**인데, 그 하나는 `scripts/check_qty_text_parity.py` 가 못박는다.
#   ⟹ (ㄱ) 은 ★알고리즘★ 을 두 벌로 만들고 (ㄴ) 은 ★상수★ 를 두 벌로 만든다.
#        갈라졌을 때 고객이 읽는 거짓의 크기가 다르다 — 그래서 (ㄴ) 다.
#
# ★정규화는 물음이 아니다(이미 쟀다)★ `max_drawdown_pct` 는 peak 대비 비율이고
#   `_sharpe` 는 봉간 비율이라 **둘 다 스케일 불변**이다 — 자른 조각을 그대로
#   넣든 조각 첫 값으로 나눠 넣든 값이 같다. 되돌릴 기준점을 정할 일이 없다.

#: 앞 구간이 차지하는 몫. ★PC·폰의 `backtestHoldout.HOLDOUT_FRONT_RATIO` 와
#: **같은 값이어야 한다** — 갈라지면 같은 화면의 승률과 MDD 가 서로 다른 자리에서
#: 잘린 값이 된다. `scripts/check_qty_text_parity.py` 가 세 벌을 맞춰 본다.
HOLDOUT_FRONT_RATIO = 0.7


def _bar_ts(raw: Any) -> Optional[float]:
    """봉 날짜 문자열을 epoch 초로. 못 읽으면 None(지어내지 않는다).

    프론트가 `Date.parse` 로 읽는 그 문자열이다. 'YYYY-MM-DD' 와
    'YYYY-MM-DDTHH:MM:SS'(+오프셋 유무 둘 다) 를 받는다.
    """
    s = str(raw or "").strip()
    if not s:
        return None
    s = s.replace("/", "-")
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(s)
    except ValueError:
        try:
            dt = datetime.fromisoformat(s[:10])
        except ValueError:
            return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.timestamp()


def holdout_curve_stats(
    dates: List[Any],
    equity: List[float],
    interval: str,
) -> Optional[Dict[str, Any]]:
    """자산곡선을 앞/뒤로 갈라 **MDD·샤프만** 다시 잰다. 못 가르면 None.

    ★가르는 자리는 프론트와 같다★ 전 구간의 **시각**을 70:30 으로 나눈 그 점이다
    (봉 개수가 아니다 — 휴장으로 봉이 비면 개수와 시각이 어긋난다).
    `split_date` 를 함께 내려 **프론트가 제 값과 맞춰 보고** 다르면 입을 다물 수
    있게 한다 — 두 쪽이 다른 자리에서 자른 값을 나란히 그리는 것이 가장 나쁘다.

    ★모르면 침묵한다(§178)★ 봉이 둘 미만이거나, 날짜를 못 읽은 봉이 하나라도
    있거나, 한쪽 구간이 비면 **통째로 None** 이다. 반쪽만 내려 보내면 화면이
    「뒤 구간 MDD 0%」 를 ⟪낙폭이 없었다⟫ 로 읽는다.
    """
    n = min(len(dates), len(equity))
    if n < 2:
        return None
    ts: List[float] = []
    for i in range(n):
        t = _bar_ts(dates[i])
        if t is None:
            return None
        ts.append(t)
    start, end = ts[0], ts[-1]
    if not (end > start):
        return None
    split_at = start + (end - start) * HOLDOUT_FRONT_RATIO
    front = [equity[i] for i in range(n) if ts[i] < split_at]
    back = [equity[i] for i in range(n) if ts[i] >= split_at]
    if not front or not back:
        return None
    return {
        "split_date": datetime.fromtimestamp(split_at, tz=timezone.utc)
        .date()
        .isoformat(),
        "front": {
            "mdd_pct": max_drawdown_pct(front),
            "sharpe": _sharpe(front, interval),
        },
        "back": {
            "mdd_pct": max_drawdown_pct(back),
            "sharpe": _sharpe(back, interval),
        },
    }


def _stats(
    trades: List[Dict[str, Any]],
    equity: List[float],
    interval: str,
) -> Dict[str, Any]:
    n_tr = len(trades)
    wins = [t for t in trades if t["pnl_pct"] > 0]
    win_rate = round(len(wins) / n_tr * 100.0, 2) if n_tr else 0.0
    avg_return_pct = round(sum(t["pnl_pct"] for t in trades) / n_tr, 4) if n_tr else 0.0
    total_return_pct = round((equity[-1] - 1.0) * 100.0, 4) if equity else 0.0
    return {
        "trade_count": n_tr,
        "win_count": len(wins),
        "loss_count": n_tr - len(wins),
        "win_rate": win_rate,
        "total_return_pct": total_return_pct,
        "avg_return_pct": avg_return_pct,
        "mdd_pct": max_drawdown_pct(equity),
        "sharpe": _sharpe(equity, interval),
    }


# ─────────────────────────────────────────────────────────────────────────────
# 거래 0건일 때 — "기준에 얼마나 가까웠는가"
# ─────────────────────────────────────────────────────────────────────────────
def _near_miss(
    rule: Dict[str, Any],
    candles: List[Dict[str, Any]],
    closes: List[float],
    volumes: List[float],
) -> Optional[Dict[str, Any]]:
    """진입 신호가 한 번도 안 걸렸을 때 **가장 가까웠던 봉**을 돌려준다.

    ★왜 이 값이 없으면 안 되는가★ `_simulate` 은 기간 말 잔여 포지션도 청산해
    거래로 적는다(`exit_reason='period_end'`). 그러므로 봉이 충분한데
    `trade_count == 0` 인 것은 **신호가 단 한 번도 안 걸렸다**는 뜻뿐이다.
    그때 화면은 "한 번도 사지 않았습니다" 까지는 말할 수 있어도, 고객이 다음에
    무엇을 바꿔야 하는지(임계가를 얼마나 움직여야 하는지)는 말하지 못했다.
    엔진은 그 답을 이미 손에 쥐고 있었다 — `_strategy_signals` 가 봉마다
    `closes[i] <= value` 를 계산해 놓고 **불리언만 남기고 버렸다**.
    버리던 그 한 값을 여기서 되살린다. 판정은 한 글자도 바꾸지 않는다.

    ★지어내지 않는 것★ 아래 경우는 `None` 을 낸다 — 없는 근거를 만들지 않는다(§178).
      - `type='condition'` : 규칙이 여러 개라 '가장 가까웠던' 것이 하나로 정해지지
        않는다. 임의로 한 규칙을 골라 대표로 삼으면 그건 우리가 만든 말이다.
      - `entry.type='market'` : 신호가 늘 참이라 여기 올 수 없다.
      - RSI 를 한 봉도 못 구한 경우(워밍업 부족 등) : 비교한 적이 없다.
    """
    if rule.get("type") != "strategy":
        return None
    entry = rule.get("entry") or {}
    if not isinstance(entry, dict):
        return None
    etype = str(entry.get("type", "market"))
    if etype not in ("price_below", "price_above", "rsi_below", "rsi_above"):
        return None

    threshold = _f(entry.get("value", 0)) or 0.0
    dates = [c["date"] for c in candles]

    if etype.startswith("price_"):
        metric = "close"
        series: List[Optional[float]] = list(closes)
    else:
        metric = "rsi"
        from app.ai import condition_engine as ce  # 지연 import — _strategy_signals 와 같은 경로
        params = entry.get("params") or {}
        raw = ce._series("rsi", {"period": params.get("period", 14)}, closes, volumes)
        if raw is None:
            return None
        series = list(raw)

    # 기준이 '이하'면 가장 낮았던 봉이, '이상'이면 가장 높았던 봉이 가장 가까웠다.
    want_below = etype.endswith("_below")
    best_i: Optional[int] = None
    for i, v in enumerate(series):
        if v is None:
            continue
        if best_i is None or (v < series[best_i] if want_below else v > series[best_i]):  # type: ignore[operator]
            best_i = i
    if best_i is None:
        return None

    value = float(series[best_i])  # type: ignore[arg-type]
    return {
        "metric": metric,
        "op": "below" if want_below else "above",
        "threshold": round(threshold, 6),
        "value": round(value, 6),
        "gap": round(abs(value - threshold), 6),
        "date": dates[best_i],
        "period_index": best_i,
    }


# ─────────────────────────────────────────────────────────────────────────────
# 공개 진입점
# ─────────────────────────────────────────────────────────────────────────────
def _insufficient(
    bars: int,
    interval: str,
    candles: List[Dict[str, Any]],
    reason: Optional[str] = None,
) -> Dict[str, Any]:
    start = candles[0]["date"] if candles else None
    end = candles[-1]["date"] if candles else None
    return {
        "status": "insufficient_data",
        "reason": reason or f"캔들 부족: {bars}봉(최소 {MIN_BARS}봉 필요). 가짜 수익을 생성하지 않습니다(§178).",
        "period": {"start": start, "end": end, "bars": bars, "interval": interval},
        "trade_count": 0,
        "win_count": 0,
        "loss_count": 0,
        "win_rate": 0.0,
        "total_return_pct": 0.0,
        "avg_return_pct": 0.0,
        "mdd_pct": 0.0,
        "sharpe": None,
        "trades": [],
        "notice": DISCLAIMER,
    }


def run_backtest(
    candles: List[Dict[str, Any]],
    rule: Dict[str, Any],
    interval: str = "1d",
) -> Dict[str, Any]:
    """백테스트 실행(순수 함수 — 외부 네트워크 없음).

    §178: candles 는 실제 과거 캔들이어야 한다. MIN_BARS 미만이면 계산하지 않고
    status='insufficient_data' 로 정직 반환한다.
    잘못된 rule 은 BacktestError(→ 라우트 400) 로 올린다.
    """
    if not isinstance(rule, dict):
        raise BacktestError("rule 은 객체여야 합니다")

    candles = normalize_candles(candles)
    bars = len(candles)
    if bars < MIN_BARS:
        return _insufficient(bars, interval, candles)

    closes = [c["close"] for c in candles]
    volumes = [c["volume"] for c in candles]

    rtype = rule.get("type")
    tp_pct = float(rule.get("target_profit_pct", DEFAULT_TARGET_PROFIT_PCT))
    sl_pct = float(rule.get("stop_loss_pct", DEFAULT_STOP_LOSS_PCT))
    hold_line_pct = _hold_line_pct(rule.get("hold_line_pct"))
    dca = rule.get("dca")

    if rtype == "condition":
        rules = rule.get("rules") or []
        from app.ai import condition_engine as ce  # 검증 로직 재사용
        errors = ce.validate_rules(rules)
        if errors:
            raise BacktestError("; ".join(errors))
        short = _condition_bars_short(rules, closes, volumes, interval)
        if short:
            # 재보지도 않은 구간을 '조건 미성립' 으로 적지 않는다(§178)
            return _insufficient(bars, interval, candles, reason=short)
        signals = _condition_signals(rules, closes, volumes)
    elif rtype == "strategy":
        entry = rule.get("entry") or {}
        if not isinstance(entry, dict):
            raise BacktestError("strategy.entry 는 객체여야 합니다")
        signals = _strategy_signals(entry, closes, volumes)
    else:
        raise BacktestError("rule.type 은 'condition' 또는 'strategy' 여야 합니다")

    trades, equity = _simulate(candles, signals, tp_pct, sl_pct, dca, hold_line_pct)
    stats = _stats(trades, equity, interval)

    out: Dict[str, Any] = {
        "status": "ok",
        "period": {
            "start": candles[0]["date"],
            "end": candles[-1]["date"],
            "bars": bars,
            "interval": interval,
        },
        **stats,
        "trades": trades,
        "notice": DISCLAIMER,
    }
    # ★「앞 구간 / 뒤 구간」 의 MDD·샤프★ 승률·평균·누적은 프론트가 거래 목록으로
    #   가르지만(백엔드 0줄), 이 둘은 **봉 단위 자산곡선**이 있어야 나온다 —
    #   그 곡선은 여기에만 있다(`holdout_curve_stats` 머리주석이 갈래를 적어 둔다).
    #   ★못 가르면 칸을 아예 안 만든다★ 빈 값을 내려 「낙폭 0%」 로 읽히게 하지 않는다.
    hc = holdout_curve_stats([c["date"] for c in candles], equity, interval)
    if hc is not None:
        out["holdout_curve"] = hc
    # 한 번도 안 샀을 때만 '기준에 얼마나 가까웠는지' 를 함께 낸다.
    # 거래가 있으면 붙이지 않는다 — 볼 이유가 없는 값을 화면에 늘리지 않는다.
    if not trades:
        near = _near_miss(rule, candles, closes, volumes)
        if near is not None:
            out["near_miss"] = near
    return out
