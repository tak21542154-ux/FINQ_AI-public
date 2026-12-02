"""
condition_engine.py — 핀큐AI 자체 조건검색 규칙 평가기 (S12, READ-ONLY)
=====================================================================
사용자가 만든 조건식 [{indicator, op, value, params}] (AND 조합, v1)을
실데이터 일봉에 대해 평가해 충족 종목을 돌려준다.

설계 원칙:
  - 지표 계산은 app/engine/indicators.py 함수 재사용 (중복 구현 금지).
  - 유니버스/실데이터 파이프는 app/ai/signal_scanner.py 재사용
    (코인 = 업비트 공개 REST, 주식 = FinanceDataReader — 전부 READ-ONLY, 무주문).
  - 정직 원칙(§178): 실데이터만. 데이터 부족(<21봉)/지표 계산 불가 종목은 결과에서
    정직하게 제외(excluded 카운트로 보고). 조건검색 결과는 매수추천이 아니다.
  - 캔들 캐시 — 과도한 외부호출 방지 (조건식이 달라도 캔들은 공유). 일봉은 하루
    한 번 바뀌므로 자산군별 10분, 예산에 걸려 반쪽만 받은 회차는 60초.
  - 자동 주문 경로 없음 — 결과는 표시/간편등록(사전동의 ScheduledStrategy) 후보일 뿐.
"""
from __future__ import annotations

import asyncio
import concurrent.futures
import logging
import re
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.ai import signal_scanner
from app.engine import indicators

logger = logging.getLogger(__name__)

# ── 상수 ────────────────────────────────────────────────────────────────────
CACHE_TTL = 60.0          # 초 — 코인 캔들 캐시 (지시서: 60초)
MIN_BARS = 21             # 데이터 부족 판정 하한 (signal_scanner 와 동일 기준)

# ── 국내주식 스캔 유니버스 ──────────────────────────────────────────────────
# 고정 40종목 상수(signal_scanner.STOCK_UNIVERSE)만 훑던 것을 **매일 실제 거래대금
# 상위**로 바꾼다. 고정 목록은 신규 상장·거래대금이 붙은 중형주를 영원히 못 잡는다.
STOCK_SCAN_SIZE = 200         # 조건검색이 훑는 국내주식 수 (KOSPI+KOSDAQ 거래대금 상위)
STOCK_UNIVERSE_TTL = 3600.0   # 초 — 유니버스 목록 캐시(거래대금 순위는 하루 단위로 바뀐다)
STOCK_CACHE_TTL = 600.0       # 초 — 국내주식 **일봉** 캐시. 일봉은 하루 한 번 바뀌므로
                              #      60초마다 200종목을 다시 받는 것은 낭비다.
STOCK_FETCH_BUDGET = 9.0     # 초 — 일봉 수집 벽시계 예산. 클라이언트 타임아웃이 20초라
                              #      (alpha-mobile/src/api/client.ts:44) 넘기면 스캔이
                              #      통째로 실패한다. 유니버스 목록 조회(~4s, 프로세스당
                              #      1회)까지 합쳐도 넘지 않게 잡았다. 예산 안에 못 받은
                              #      종목은 정직하게 빠지고(scanned 에 반영) 다음 스캔에서
                              #      이어 받는다.
STOCK_FETCH_WORKERS = 64      # FDR 은 종목당 블로킹 HTTP — 기본 스레드풀(32)을 쓰면
                              #      다른 to_thread 호출까지 같이 막힌다. 전용 풀을 쓴다.
STOCK_DRAIN_MAX_SEC = 90.0    # 초 — 예산에 걸린 종목을 배경에서 마저 거두는 상한.
                              #      ★스레드는 취소가 안 된다★ 예산이 끝나도 FDR 스레드는
                              #      계속 돌아 일봉을 받아 온다. 그 결과를 버리면 이미 치른
                              #      비용을 버리고 다음 스캔이 같은 종목을 처음부터 다시
                              #      받는다(실측 2026-08-26: 1회차 109/200 → 20초 뒤에도
                              #      캐시 109 → 2회차가 7.3초 더 걸림). 거둬서 캐시에 넣는다.

# ── 코인 스캔 유니버스 ──────────────────────────────────────────────────────
# signal_scanner.COIN_UNIVERSE_SIZE(25) 를 그대로 쓰면 업비트 KRW **287종목 중 25개**
# 만 훑는다(실측 2026-08-26). 나머지 262종목은 어떤 조건식으로도 닿을 수 없었다.
# 업비트 캔들 API 는 레이트리밋이 있어(실측 응답헤더 `group=candles; min=600; sec=10`)
# 주식처럼 한 번에 다 받을 수 없다 — **초당 요청을 지키는 수집기**로 넓힌다.
COIN_SCAN_SIZE = 200          # 조건검색이 훑는 코인 수 (업비트 KRW 거래대금 상위)
COIN_RPS = 8.0                # 초당 캔들 요청 — 실측 한도 10/초의 80% (동시 사용자 여유)
COIN_CACHE_TTL = 600.0        # 초 — 코인 **일봉** 캐시. 국내주식과 같은 판단이다
                              #      (일봉 지표는 10분에 의미 있게 바뀌지 않는다).
COIN_FETCH_BUDGET = 7.0       # 초 — 코인 일봉 수집 벽시계 예산. 레이트리밋 때문에
                              #      200종목은 한 회차에 다 못 받는다(≈25초). 예산 안에
                              #      받은 것만 쓰고 나머지는 다음 스캔에서 **이어** 받는다
                              #      (종목별 캐시). scanned 에 정직하게 반영된다.

VALID_INDICATORS = {
    "rsi", "macd_hist", "ma_cross", "bb_pos",
    "volume_surge", "momentum", "price", "change_rate",
}
# 지시서 명시 4종(< > cross_up cross_down) + 경계 포함 비교(<= >=) 확장
VALID_OPS = {"<", ">", "<=", ">=", "cross_up", "cross_down"}
VALID_UNIVERSES = {"stock", "coin", "all"}

# ── 고객이 직접 고른 종목(관심종목·보유종목) 스캔 ────────────────────────────
# 유니버스 3종은 전부 **거래대금 상위 200** 이다. 즉 고객이 실제로 들고 보는
# 종목이 그 밖에 있으면 어떤 조건식으로도 닿지 않는다(국내 2875종목 중 200,
# 업비트 287종목 중 200). 목록을 요청이 실어 보내면 그 종목만 훑는다.
# ★관심종목은 기기 로컬 저장이라 서버가 모른다★(alpha-mobile/src/store/watchlist.ts)
CUSTOM_SCAN_MAX = 100         # 한 번에 훑는 지정 종목 상한. 넘으면 앞에서 자르고
                              #      응답에 잘린 사실을 적는다(조용히 버리지 않는다).

# ── 프리셋 5종 (지시서 명시 — 딥리서치 확보 패턴, 전부 indicators.py 로 계산 가능) ──
# 프리셋은 코드 상수 = 수정 불가 원본. 사용자는 '복제' 후 UserCondition 으로 편집한다.
PRESETS: List[Dict[str, Any]] = [
    {
        "key": "rsi_oversold_rebound",
        "name": "RSI 과매도 반등",
        "description": "RSI(14) 30 미만 과매도 + 5일 모멘텀 상향 반전",
        "universe": "all",
        "rules": [
            {"indicator": "rsi", "op": "<", "value": 30, "params": {"period": 14}},
            {"indicator": "momentum", "op": "cross_up", "value": 0, "params": {"period": 5}},
        ],
    },
    {
        "key": "golden_cross_volume",
        "name": "골든크로스+거래량",
        "description": "MA5 가 MA20 상향돌파 + 거래량 20일 평균 대비 2배 이상",
        "universe": "all",
        "rules": [
            {"indicator": "ma_cross", "op": "cross_up", "value": 0, "params": {"fast": 5, "slow": 20}},
            {"indicator": "volume_surge", "op": ">=", "value": 2, "params": {"base": 20}},
        ],
    },
    {
        "key": "bb_lower_touch",
        "name": "볼린저 하단 터치",
        "description": "볼린저밴드(20,2) 위치 0.05 미만(하단 터치) + RSI 40 미만",
        "universe": "all",
        "rules": [
            {"indicator": "bb_pos", "op": "<", "value": 0.05, "params": {"period": 20, "num_std": 2.0}},
            {"indicator": "rsi", "op": "<", "value": 40, "params": {"period": 14}},
        ],
    },
    {
        "key": "macd_cross_up",
        "name": "MACD 상향돌파",
        "description": "MACD(12,26,9) 히스토그램이 0 을 상향돌파(모멘텀 전환)",
        "universe": "all",
        "rules": [
            {"indicator": "macd_hist", "op": "cross_up", "value": 0,
             "params": {"fast": 12, "slow": 26, "signal": 9}},
        ],
    },
    {
        "key": "volume_surge_momentum",
        "name": "거래량 급증 모멘텀",
        "description": "거래량 20일 평균 대비 3배 이상 + 전일比 등락률 0~15%",
        "universe": "all",
        "rules": [
            {"indicator": "volume_surge", "op": ">=", "value": 3, "params": {"base": 20}},
            {"indicator": "change_rate", "op": ">=", "value": 0, "params": {}},
            {"indicator": "change_rate", "op": "<=", "value": 15, "params": {}},
        ],
    },
]


def get_preset(key: str) -> Optional[Dict[str, Any]]:
    """프리셋 key 로 원본(읽기전용) 조회."""
    for p in PRESETS:
        if p["key"] == key:
            return p
    return None


# ─────────────────────────────────────────────────────────────────────────────
# 규칙 검증
# ─────────────────────────────────────────────────────────────────────────────
def validate_rules(rules: Any) -> List[str]:
    """규칙 리스트 검증. 오류 메시지 리스트 반환(빈 리스트 = 유효)."""
    errors: List[str] = []
    if not isinstance(rules, list) or not rules:
        return ["rules 는 1개 이상의 규칙 리스트여야 합니다"]
    if len(rules) > 10:
        errors.append("규칙은 최대 10개까지 지원합니다")
    for i, r in enumerate(rules):
        if not isinstance(r, dict):
            errors.append(f"규칙 #{i + 1}: 객체 형식이 아닙니다")
            continue
        ind = r.get("indicator")
        op = r.get("op")
        val = r.get("value")
        params = r.get("params", {}) or {}
        if ind not in VALID_INDICATORS:
            errors.append(f"규칙 #{i + 1}: 지원하지 않는 지표 '{ind}'")
        if op not in VALID_OPS:
            errors.append(f"규칙 #{i + 1}: 지원하지 않는 연산자 '{op}'")
        if not isinstance(val, (int, float)) or isinstance(val, bool):
            errors.append(f"규칙 #{i + 1}: value 는 숫자여야 합니다")
        if not isinstance(params, dict):
            errors.append(f"규칙 #{i + 1}: params 는 객체여야 합니다")
        else:
            for k, v in params.items():
                if not isinstance(v, (int, float)) or isinstance(v, bool):
                    errors.append(f"규칙 #{i + 1}: params.{k} 는 숫자여야 합니다")
    return errors


# ─────────────────────────────────────────────────────────────────────────────
# 지표 시계열 계산 — app/engine/indicators.py 재사용 (중복 구현 금지)
# ─────────────────────────────────────────────────────────────────────────────
def _int_param(params: Dict[str, Any], key: str, default: int) -> int:
    try:
        v = int(params.get(key, default))
        return v if v > 0 else default
    except (TypeError, ValueError):
        return default


def indicator_bars_needed(indicator: str, params: Optional[Dict[str, Any]] = None) -> Optional[int]:
    """지표를 **한 봉이라도** 계산하려면 값이 몇 개 있어야 하는지. 모르는 지표는 None.

    (거래량 지표 `volume_surge` 만 거래량 개수, 나머지는 종가 개수다.)

    ★사본을 만들지 않는다★ 아래 `_series` 가 이 함수를 불러 부족 판정을 한다 —
    임계값이 두 벌이 되면 한쪽만 고쳐져 "판정 못 함" 이 다시 "조건 미성립" 으로
    둔갑한다. 백테스트 엔진(`app/services/backtest/engine.py`)도 이 함수로
    "재보지도 않은 구간" 을 0건이라고 적지 않는다(§178).
    """
    params = params or {}
    if indicator == "rsi":
        return _int_param(params, "period", 14) + 2
    if indicator == "macd_hist":
        return _int_param(params, "slow", 26) + _int_param(params, "signal", 9) + 1
    if indicator == "ma_cross":
        return max(_int_param(params, "fast", 5), _int_param(params, "slow", 20)) + 1
    if indicator == "bb_pos":
        return _int_param(params, "period", 20) + 1
    if indicator == "volume_surge":
        return _int_param(params, "base", 20) + 2
    if indicator == "momentum":
        return _int_param(params, "period", 5) + 2
    if indicator == "price":
        return 1
    if indicator == "change_rate":
        return 3
    return None


def _series(
    indicator: str,
    params: Dict[str, Any],
    closes: List[float],
    volumes: List[float],
) -> Optional[List[Optional[float]]]:
    """지표 시계열(캔들과 같은 길이, 선두는 None 가능). 계산 불가 시 None."""
    params = params or {}
    n = len(closes)
    # 필요한 봉 수는 `indicator_bars_needed` 한 벌만 본다(임계값 사본 금지).
    need = indicator_bars_needed(indicator, params)
    if need is None:
        return None
    have = len(volumes) if indicator == "volume_surge" else n
    if have < need:
        return None
    try:
        if indicator == "rsi":
            period = _int_param(params, "period", 14)
            return indicators.rsi(closes, period=period)

        if indicator == "macd_hist":
            fast = _int_param(params, "fast", 12)
            slow = _int_param(params, "slow", 26)
            signal = _int_param(params, "signal", 9)
            return indicators.macd(closes, fast=fast, slow=slow, signal=signal)["histogram"]

        if indicator == "ma_cross":
            # fast MA − slow MA 차이 시계열. cross_up 0 = 골든크로스.
            fast = _int_param(params, "fast", 5)
            slow = _int_param(params, "slow", 20)
            ma_f = indicators.sma(closes, fast)
            ma_s = indicators.sma(closes, slow)
            return [
                (f - s) if (f is not None and s is not None) else None
                for f, s in zip(ma_f, ma_s)
            ]

        if indicator == "bb_pos":
            # 밴드 내 종가 위치: 0=하단, 0.5=중앙, 1=상단 (signal_scanner._bb_position 과 동일 정의)
            period = _int_param(params, "period", 20)
            num_std = float(params.get("num_std", 2.0) or 2.0)
            band = indicators.bollinger_bands(closes, period=period, num_std=num_std)
            upper, lower = band["upper"], band["lower"]
            out: List[Optional[float]] = []
            for i in range(n):
                up, lo = upper[i], lower[i]
                if up is None or lo is None or up <= lo:
                    out.append(None)
                else:
                    out.append((closes[i] - lo) / (up - lo))
            return out

        if indicator == "volume_surge":
            # 당일 거래량 / 직전 base 일 평균 거래량 배율 (signal_scanner._volume_surge 와 동일 정의)
            base = _int_param(params, "base", 20)
            out = [None] * base
            for i in range(base, len(volumes)):
                base_avg = sum(volumes[i - base:i]) / base
                out.append((volumes[i] / base_avg) if base_avg > 0 else None)
            return out

        if indicator == "momentum":
            # N봉 전 대비 등락률(%) (signal_scanner._momentum 과 동일 정의)
            period = _int_param(params, "period", 5)
            out = [None] * period
            for i in range(period, n):
                past = closes[i - period]
                out.append(((closes[i] - past) / past * 100.0) if past > 0 else None)
            return out

        if indicator == "price":
            return list(closes)

        if indicator == "change_rate":
            # 전일比 등락률(%)
            out = [None]
            for i in range(1, n):
                prev = closes[i - 1]
                out.append(((closes[i] - prev) / prev * 100.0) if prev > 0 else None)
            return out
    except Exception as e:  # noqa: BLE001 — 지표 실패는 정직하게 결측(제외) 처리
        logger.debug("[condition] 지표 계산 실패 %s: %s", indicator, e)
        return None
    return None


def _last_two(series: List[Optional[float]]) -> Tuple[Optional[float], Optional[float]]:
    """시계열의 (최신, 직전) non-None 값."""
    vals = [v for v in series if v is not None]
    if not vals:
        return None, None
    latest = vals[-1]
    prev = vals[-2] if len(vals) >= 2 else None
    return latest, prev


def evaluate_rule(
    rule: Dict[str, Any],
    closes: List[float],
    volumes: List[float],
) -> Tuple[Optional[bool], Optional[float]]:
    """단일 규칙 평가.

    반환: (ok, latest)
      - ok=None → 지표 계산 불가(데이터 부족) — 호출자가 종목을 정직 제외.
      - ok=True/False → 충족 여부. latest = 근거값(지표 최신값).
    """
    series = _series(rule["indicator"], rule.get("params") or {}, closes, volumes)
    if series is None:
        return None, None
    latest, prev = _last_two(series)
    if latest is None:
        return None, None

    op = rule["op"]
    value = float(rule["value"])
    if op == "<":
        return latest < value, latest
    if op == ">":
        return latest > value, latest
    if op == "<=":
        return latest <= value, latest
    if op == ">=":
        return latest >= value, latest
    if op == "cross_up":
        # 직전 봉 ≤ 기준값 → 최신 봉 > 기준값 (상향돌파). 직전값 없으면 판단 불가 → 미충족.
        if prev is None:
            return False, latest
        return (prev <= value < latest), latest
    if op == "cross_down":
        if prev is None:
            return False, latest
        return (prev >= value > latest), latest
    return None, None


def evaluate_symbol(
    rules: List[Dict[str, Any]],
    closes: List[float],
    volumes: List[float],
) -> Optional[Dict[str, Any]]:
    """종목 1개에 규칙 전체(AND) 평가.

    반환:
      - None → 데이터 부족/지표 계산 불가 (§178 정직 제외 — 호출자가 excluded 집계)
      - {"matched": bool, "evidence": {지표: 최신값}} — 전 규칙의 근거값 포함
    """
    if not closes or len(closes) < MIN_BARS:
        return None

    matched = True
    evidence: Dict[str, float] = {}
    for rule in rules:
        ok, latest = evaluate_rule(rule, closes, volumes)
        if ok is None or latest is None:
            return None  # 이 지표를 계산할 수 없는 종목 — 정직 제외
        # 근거값 키: 지표명 (동일 지표 중복 시 #2, #3 접미)
        key = str(rule["indicator"])
        if key in evidence:
            suffix = 2
            while f"{key}#{suffix}" in evidence:
                suffix += 1
            key = f"{key}#{suffix}"
        evidence[key] = round(float(latest), 4)
        if not ok:
            matched = False
    return {"matched": matched, "evidence": evidence}


# ─────────────────────────────────────────────────────────────────────────────
# 실데이터 캔들 파이프 — signal_scanner 유니버스/소스 재사용 + 60초 캐시
# ─────────────────────────────────────────────────────────────────────────────
# 캐시 구조: {"coin": {"ts": float, "data": [..]}, "stock": {...}}
_candle_cache: Dict[str, Dict[str, Any]] = {
    "coin": {"ts": 0.0, "data": None},
    "stock": {"ts": 0.0, "data": None},
}

# 조건검색의 코인 일봉은 **업비트 한 곳**에서만 온다 — 이 모듈의 코인 캔들 입구가
# `_fetch_coin_candles` 한 벌이고, 그 안이 `signal_scanner.UPBIT_BASE` 로 고정돼
# 있다(유니버스 스캔·배경 예열·지정 종목 스캔 셋 다 그 함수를 부른다).
# 백테스트(`/api/backtest/simulate`)와 달리 요청에 거래소 칸이 **없고**, 그래서
# 빗썸·코인원 계좌 고객의 조건검색도 업비트 일봉으로 돈다.
# ★그 사실을 응답이 말하게 한다★ 화면이 상수를 베껴 적으면 이 자리가 바뀌는 날
# 화면만 거짓말이 된다 — 값은 **서버가 에코한 것만** 쓴다.
COIN_CANDLE_EXCHANGE = "upbit"


async def _fetch_coin_candles(
    client: httpx.AsyncClient, market: str, name: str
) -> Optional[Dict[str, Any]]:
    """단일 코인 일봉(업비트 공개 REST — signal_scanner._scan_coin 과 동일 소스).

    레이트 게이트를 통과한 뒤에만 요청한다 — 200종목을 동시에 던지면 429 다.
    """
    try:
        await _coin_rate_gate()
        r = await client.get(
            f"{signal_scanner.UPBIT_BASE}/candles/days",
            params={"market": market, "count": signal_scanner.CANDLE_COUNT},
        )
        if r.status_code == 429:
            # 한 종목만 물러나도 소용없다 — 뒤따르는 요청 전체를 잠깐 늦춘다.
            _coin_backoff(1.0)
            logger.debug("[condition] 코인 캔들 429 %s — 게이트 후퇴", market)
            return None
        r.raise_for_status()
        raw = r.json()
    except asyncio.CancelledError:
        raise                     # 예산 초과 취소는 삼키지 않는다
    except Exception as e:  # noqa: BLE001
        logger.debug("[condition] 코인 캔들 실패 %s: %s", market, e)
        return None
    if not raw or len(raw) < MIN_BARS:
        return None
    raw = list(reversed(raw))  # 업비트는 최신순 → 과거순
    closes = [float(c["trade_price"]) for c in raw]
    volumes = [float(c.get("candle_acc_trade_price", 0) or 0) for c in raw]
    return {"code": market, "name": name, "asset": "coin", "closes": closes, "volumes": volumes}


# ── 코인 캔들 레이트 게이트 ─────────────────────────────────────────────────
# 업비트 캔들 API 는 초당 10회다(실측 헤더 `Remaining-Req: group=candles; min=600; sec=10`).
# 200종목을 한꺼번에 던지면 429 로 대부분 실패해 **넓히려다 오히려 좁아진다.**
# 요청마다 1/COIN_RPS 초 간격의 슬롯을 예약해 순서대로 흘려보낸다.
_coin_gate: Dict[str, float] = {"next": 0.0}
_coin_gate_lock = asyncio.Lock()


async def _coin_rate_gate() -> None:
    """다음 요청 슬롯까지 기다린다(슬롯 예약은 락 안, 대기는 락 밖)."""
    async with _coin_gate_lock:
        now = time.monotonic()
        slot = max(now, _coin_gate["next"])
        _coin_gate["next"] = slot + (1.0 / COIN_RPS)
    delay = slot - time.monotonic()
    if delay > 0:
        await asyncio.sleep(delay)


def _coin_backoff(seconds: float) -> None:
    """429 를 받으면 전체 게이트를 뒤로 민다 — 한 종목만 물러나면 소용이 없다."""
    _coin_gate["next"] = max(_coin_gate["next"], time.monotonic() + seconds)


# 종목별 일봉 캐시 — market -> {"ts": float, "row": dict}
# ★예산제와 한 쌍★ 주식과 같은 이유다. 예산에 걸려 못 받은 코인을 다음 회차에 처음부터
# 다시 받으면 200종목을 영원히 다 못 채운다. 받아 둔 것은 남기고 **빠진 것만** 받는다.
_coin_bar_cache: Dict[str, Dict[str, Any]] = {}
_coin_partial = {"v": False}          # 직전 수집이 예산 안에 다 못 받았는가


# ── 배경 예열(prefetch) ─────────────────────────────────────────────────────
# 예산(7초)에 걸려 못 받은 코인을 **다음 고객 스캔까지 기다렸다** 받으면, 처음 쓰는
# 고객은 51 → 100 → 149 → 193 처럼 스캔을 네 번 돌려야 유니버스가 채워진다(3f4ae523
# 실측). 스캔이 끝난 뒤 남은 종목을 배경에서 마저 받아 종목별 캐시에 채워 둔다.
# ★게이트를 통째로 예약하지 않는다★ 남은 150종목을 한꺼번에 예약하면 게이트
# frontier 가 19초 앞으로 밀려 **그 사이 들어온 고객 스캔이 굶는다** — 3f4ae523 이
# 잡았던 바로 그 함정이다. CHUNK 씩 끊어 예약하고 한 덩어리가 끝나야 다음을 잡으므로
# frontier 는 항상 2초 안쪽이고, 동시에 들어온 고객 스캔과 슬롯을 나눠 쓴다.
COIN_PREFETCH_CHUNK = 16       # 배경 예열이 한 번에 예약하는 슬롯 수 (≈2초분)
COIN_PREFETCH_MAX_SEC = 120.0  # 배경 예열 상한 — 게이트가 429 로 계속 후퇴해도 끝난다

_coin_prefetch = {"running": False}


async def _prefetch_coin_candles(markets: List[Dict[str, str]]) -> None:
    """예산에 걸려 빠진 코인을 배경에서 마저 받아 `_coin_bar_cache` 에 채운다.

    고객 요청 경로가 아니다 — 여기서 실패한 종목은 그냥 다음 스캔에서 다시 시도된다.
    받아 둔 것이 생기면 반쪽 목록을 붙들고 있던 자산군 캐시를 무효화한다(그러지 않으면
    60초 동안 채워진 캐시를 두고도 고객에게 51종목짜리 결과를 계속 돌려준다).
    """
    if _coin_prefetch["running"] or not markets:
        return
    _coin_prefetch["running"] = True
    started = time.monotonic()
    filled = 0
    try:
        async with httpx.AsyncClient(
            timeout=10, headers={"Accept": "application/json"}
        ) as client:
            for i in range(0, len(markets), COIN_PREFETCH_CHUNK):
                if time.monotonic() - started > COIN_PREFETCH_MAX_SEC:
                    logger.info(
                        "[condition] 코인 배경 예열 상한(%.0fs) 도달 — %d종목에서 중단",
                        COIN_PREFETCH_MAX_SEC, filled,
                    )
                    break
                chunk = markets[i : i + COIN_PREFETCH_CHUNK]
                rows = await asyncio.gather(
                    *[_fetch_coin_candles(client, u["market"], u["name"]) for u in chunk],
                    return_exceptions=True,
                )
                for r in rows:
                    if isinstance(r, dict):
                        _coin_bar_cache[r["code"]] = {"ts": time.time(), "row": r}
                        filled += 1
    except asyncio.CancelledError:
        raise
    except Exception as e:  # noqa: BLE001
        logger.debug("[condition] 코인 배경 예열 예외: %s", e)
    finally:
        _coin_prefetch["running"] = False
    if filled:
        logger.info(
            "[condition] 코인 배경 예열 %d종목 캐시 적재(%.1fs)",
            filled, time.monotonic() - started,
        )
        # 반쪽 목록을 담고 있던 자산군 캐시를 턴다. 다음 스캔은 채워진 종목별
        # 캐시로 즉시 다시 쌓으므로 **외부호출이 더 들지 않는다.**
        slot = _candle_cache["coin"]
        slot["data"] = None
        slot["ts"] = 0.0


async def _fetch_all_coin_candles() -> List[Dict[str, Any]]:
    """코인 유니버스 전 종목 일봉. 예산 안에 못 받은 종목은 빠진다(정직 — scanned 로 보고)."""
    async with httpx.AsyncClient(timeout=10, headers={"Accept": "application/json"}) as client:
        universe = await signal_scanner._coin_universe(client, limit=COIN_SCAN_SIZE)
        if not universe:
            return []

        now = time.time()
        have: Dict[str, Dict[str, Any]] = {}
        missing: List[Dict[str, str]] = []
        for u in universe:
            hit = _coin_bar_cache.get(u["market"])
            if hit and (now - hit["ts"]) < COIN_CACHE_TTL:
                have[u["market"]] = hit["row"]
            else:
                missing.append(u)

        if missing:
            tasks = [
                asyncio.ensure_future(_fetch_coin_candles(client, u["market"], u["name"]))
                for u in missing
            ]
            done, pending = await asyncio.wait(tasks, timeout=COIN_FETCH_BUDGET)
            if pending:
                logger.info(
                    "[condition] 코인 일봉 %d/%d 만 예산(%.0fs) 안에 도착 — 나머지는 다음 스캔에서",
                    len(done), len(missing), COIN_FETCH_BUDGET,
                )
                for t in pending:
                    t.cancel()
                await asyncio.gather(*pending, return_exceptions=True)
                # ★게이트를 되감지 않으면 다음 스캔이 통째로 굶는다★ 200종목이 한꺼번에
                # 슬롯을 예약하면 게이트 frontier 가 25초 앞까지 밀린다. 취소된 요청은
                # **쏘지 않았으므로 그 슬롯은 비어 있다** — 취소한 수만큼 되감아 준다.
                # (실측: 되감기 전 2·3·4회차가 전부 0/149 였다.)
                _coin_gate["next"] = max(
                    time.monotonic(), _coin_gate["next"] - len(pending) / COIN_RPS
                )
            for t in done:
                try:
                    r = t.result()
                except Exception:  # noqa: BLE001
                    continue
                if isinstance(r, dict):
                    _coin_bar_cache[r["code"]] = {"ts": time.time(), "row": r}
                    have[r["code"]] = r

            if pending:
                # 예산이 한계였을 때만 예열한다. pending 이 비었는데 빠진 종목은
                # 상장 60일 미만처럼 **받아도 안 되는** 것이라 다시 쏘면 낭비다.
                still = [u for u in missing if u["market"] not in have]
                if still:
                    asyncio.ensure_future(_prefetch_coin_candles(still))

    _coin_partial["v"] = len(have) < len(universe)
    if len(_coin_bar_cache) > COIN_SCAN_SIZE * 4:
        # 상장폐지·거래대금 이탈로 유니버스를 빠져나간 마켓이 계속 쌓이지 않게 턴다.
        cutoff = time.time() - COIN_CACHE_TTL
        for market in [m for m, v in _coin_bar_cache.items() if v["ts"] < cutoff]:
            _coin_bar_cache.pop(market, None)
    # 유니버스 순서(거래대금 상위 → 하위) 유지 — 도착 순서대로 두면 스캔할 때마다
    # 결과 순서가 뒤바뀐다.
    return [have[u["market"]] for u in universe if u["market"] in have]


def _fetch_stock_candles_sync(
    code: str, name: str, asset: str = "stock"
) -> Optional[Dict[str, Any]]:
    """단일 종목 FDR 일봉 (signal_scanner._scan_stock_sync 와 동일 소스, 블로킹).

    `asset` 은 결과에 그대로 실린다 — 국내주식(`stock`)과 해외주식(`us_stock`)은
    받는 길이 같지만, 화면이 둘을 섞어 보여주면 고객이 `005930` 과 `AAPL` 을
    같은 시장으로 읽는다.
    """
    try:
        import FinanceDataReader as fdr  # 지연 import (cold start 회피)
        from datetime import date, timedelta

        start = (date.today() - timedelta(days=90)).isoformat()
        df = fdr.DataReader(code, start)
    except Exception as e:  # noqa: BLE001
        logger.debug("[condition] 주식 FDR 실패 %s: %s", code, e)
        return None
    if df is None or len(df) < MIN_BARS:
        return None
    try:
        closes = [float(x) for x in df["Close"].tolist()]
        volumes = [float(x) for x in df["Volume"].tolist()] if "Volume" in df.columns else []
    except Exception:  # noqa: BLE001
        return None
    return {"code": code, "name": name, "asset": asset, "closes": closes, "volumes": volumes}


# ── 국내주식 유니버스(거래대금 상위, 1시간 캐시) ────────────────────────────
_stock_pool_ref: List[Any] = []          # 전용 스레드풀(지연 생성 — 안 쓰면 안 만든다)
_stock_partial = {"v": False}            # 직전 수집이 예산 안에 다 못 받았는가


def _stock_pool() -> "concurrent.futures.ThreadPoolExecutor":
    if not _stock_pool_ref:
        _stock_pool_ref.append(
            concurrent.futures.ThreadPoolExecutor(
                max_workers=STOCK_FETCH_WORKERS, thread_name_prefix="cond-krx",
            )
        )
    return _stock_pool_ref[0]


_stock_universe_cache: Dict[str, Any] = {"ts": 0.0, "data": None, "source": ""}


def _build_stock_universe_sync() -> Tuple[List[Tuple[str, str]], str]:
    """KRX 전 상장 종목에서 **당일 거래대금 상위 N** 을 뽑는다.

    FDR `StockListing('KRX')` 한 번이면 2800여 종목의 거래대금(Amount)이 함께 온다
    (실측 2026-08-26: 0.4초 · 2875행). 종목마다 조회하는 게 아니라 목록 한 방이다.
    §178: 실패하면 지어내지 않고 기존 고정 목록으로 정직하게 되돌아간다.
    """
    try:
        import FinanceDataReader as fdr  # 지연 import (cold start 회피)

        df = fdr.StockListing("KRX")
        # KONEX 는 유동성이 사실상 없어 일봉이 비거나 지표가 안 나온다 — 제외.
        df = df[df["Market"].isin(("KOSPI", "KOSDAQ", "KOSDAQ GLOBAL"))]
        df = df[df["Amount"].fillna(0) > 0].sort_values("Amount", ascending=False)
        rows = [
            (str(r.Code), str(r.Name))
            for r in df.head(STOCK_SCAN_SIZE).itertuples()
            if len(str(r.Code)) == 6
        ]
    except Exception as e:  # noqa: BLE001 — 외부 데이터 장애
        logger.warning("[condition] KRX 종목목록 조회 실패, 고정 유니버스로 대체: %s", e)
        rows = []
    fixed = list(signal_scanner.STOCK_UNIVERSE[: signal_scanner.STOCK_UNIVERSE_SIZE])
    if len(rows) < len(fixed):
        # 목록이 고정 목록보다도 짧으면 뭔가 잘못된 것이다 — 넓히려다 좁히지 않는다.
        return fixed, "fixed"
    return rows, "krx_amount"


async def _stock_universe() -> Tuple[List[Tuple[str, str]], str]:
    slot = _stock_universe_cache
    if slot["data"] and (time.time() - slot["ts"]) < STOCK_UNIVERSE_TTL:
        return slot["data"], slot["source"]
    rows, source = await asyncio.to_thread(_build_stock_universe_sync)
    if rows:
        slot["ts"] = time.time()
        slot["data"] = rows
        slot["source"] = source
    return rows, source


# 종목별 일봉 캐시 — code -> {"ts": float, "row": dict}
# ★예산제와 한 쌍이다★ 예산 안에 못 받은 종목을 다음 회차에 **다시 처음부터** 받으면
# 200종목을 영원히 다 못 채운다. 받아 둔 종목은 남겨 두고 **빠진 것만** 다시 받아
# 회차를 거듭할수록 유니버스가 채워지게 한다.
_stock_bar_cache: Dict[str, Dict[str, Any]] = {}

# 지금 배경에서 거두는 중인 종목코드 — 고객 스캔이 같은 종목을 **또** 쏘지 않게 한다.
# 없으면 배경 수거(최대 90초) 도중 들어온 스캔이 같은 200종목을 같은 64슬롯 풀에
# 다시 밀어 넣어 서로를 굶긴다.
_stock_draining: set = set()


async def _drain_stock_candles(pending: List[Any], codes: List[str]) -> None:
    """예산에 걸려 빠진 국내주식 일봉을 **버리지 않고** 마저 거둬 캐시에 채운다.

    코인 배경 예열(`_prefetch_coin_candles`)과 목적은 같지만 성격이 다르다 —
    코인은 **다시 쏘는** 것이고 여기는 **이미 날아간 요청의 응답을 받는** 것이다.
    스레드풀 future 는 취소해도 스레드가 멈추지 않으므로, 기다리는 데 드는 외부호출은
    **0건**이다. 고객 요청 경로가 아니라 여기서 실패한 종목은 다음 스캔에서 재시도된다.
    """
    filled = 0
    started = time.monotonic()
    try:
        done, still = await asyncio.wait(pending, timeout=STOCK_DRAIN_MAX_SEC)
        for t in done:
            try:
                r = t.result()
            except Exception:  # noqa: BLE001
                continue
            if isinstance(r, dict):
                _stock_bar_cache[r["code"]] = {"ts": time.time(), "row": r}
                filled += 1
        if still:
            logger.info(
                "[condition] 국내주식 배경 수거 상한(%.0fs) 도달 — %d종목 미도착",
                STOCK_DRAIN_MAX_SEC, len(still),
            )
            for t in still:
                t.cancel()
    except asyncio.CancelledError:
        raise
    except Exception as e:  # noqa: BLE001
        logger.debug("[condition] 국내주식 배경 수거 예외: %s", e)
    finally:
        _stock_draining.difference_update(codes)
    if filled:
        logger.info(
            "[condition] 국내주식 배경 수거 %d종목 캐시 적재(%.1fs)",
            filled, time.monotonic() - started,
        )
        # 반쪽 목록을 담고 있던 자산군 캐시를 턴다. 그러지 않으면 채워진 캐시를
        # 두고도 60초 동안 109종목짜리 결과를 고객에게 계속 돌려준다.
        slot = _candle_cache["stock"]
        slot["data"] = None
        slot["ts"] = 0.0


async def _fetch_all_stock_candles() -> List[Dict[str, Any]]:
    """유니버스 전 종목 일봉. 예산 안에 못 받은 종목은 빠진다(정직 — scanned 로 보고)."""
    universe, _source = await _stock_universe()
    if not universe:
        return []
    now = time.time()
    have: Dict[str, Dict[str, Any]] = {}
    missing: List[Tuple[str, str]] = []
    for code, name in universe:
        hit = _stock_bar_cache.get(code)
        if hit and (now - hit["ts"]) < STOCK_CACHE_TTL:
            have[code] = hit["row"]
        elif code in _stock_draining:
            # 배경에서 거두는 중이다 — 또 쏘면 같은 풀에서 서로를 굶긴다. 이번 스캔에서는
            # 정직하게 빠지고(scanned 에 반영) 수거가 끝나는 대로 다음 스캔에 들어온다.
            continue
        else:
            missing.append((code, name))

    if missing:
        loop = asyncio.get_running_loop()
        pool = _stock_pool()
        tasks = [
            loop.run_in_executor(pool, _fetch_stock_candles_sync, code, name)
            for code, name in missing
        ]
        done, pending = await asyncio.wait(tasks, timeout=STOCK_FETCH_BUDGET)
        if pending:
            # ★스레드는 취소가 안 된다★ 예산이 끝나도 FDR 스레드는 계속 돌아 일봉을
            # 받아 온다 — 버리면 이미 치른 비용을 버리는 것이다. 배경에서 거둔다.
            logger.info(
                "[condition] 국내주식 일봉 %d/%d 만 예산(%.0fs) 안에 도착 — 나머지는 배경에서 거둔다",
                len(done), len(missing), STOCK_FETCH_BUDGET,
            )
            drain_codes = [code for (code, _n), t in zip(missing, tasks) if t not in done]
            # 플래그는 **여기서** 세운다 — 코루틴 안에서 세우면 그 사이 들어온 스캔이
            # 아직 비어 있는 집합을 보고 같은 종목을 또 쏜다.
            _stock_draining.update(drain_codes)
            asyncio.ensure_future(_drain_stock_candles(list(pending), drain_codes))
        for t in done:
            try:
                r = t.result()
            except Exception:  # noqa: BLE001
                continue
            if isinstance(r, dict):
                _stock_bar_cache[r["code"]] = {"ts": time.time(), "row": r}
                have[r["code"]] = r

    _stock_partial["v"] = len(have) < len(universe)
    if len(_stock_bar_cache) > STOCK_SCAN_SIZE * 4:
        # 유니버스는 매일 바뀐다 — 빠져나간 종목이 계속 쌓이지 않게 만료분을 턴다.
        cutoff = time.time() - STOCK_CACHE_TTL
        for code in [c for c, v in _stock_bar_cache.items() if v["ts"] < cutoff]:
            _stock_bar_cache.pop(code, None)
    # 유니버스 순서(거래대금 상위 → 하위)로 돌려준다 — 도착 순서대로 두면 스캔할
    # 때마다 결과 순서가 뒤바뀐다.
    return [have[code] for code, _n in universe if code in have]


async def _kind_candles(kind: str, force: bool) -> List[Dict[str, Any]]:
    """자산군 하나의 캔들 — 캐시 히트면 외부호출 없음."""
    slot = _candle_cache[kind]
    full_ttl = COIN_CACHE_TTL if kind == "coin" else STOCK_CACHE_TTL
    ttl = slot.get("ttl") or full_ttl
    if not force and slot["data"] is not None and (time.time() - slot["ts"]) < ttl:
        return slot["data"]
    try:
        data = await (_fetch_all_coin_candles() if kind == "coin" else _fetch_all_stock_candles())
    except Exception as e:  # noqa: BLE001
        logger.warning("[condition] %s 캔들 수집 예외: %s", kind, e)
        data = []
    # 빈 결과는 캐시하지 않음(일시 장애 시 캐시 기간 동안 빈 화면 고착 방지)
    if data:
        partial = _coin_partial["v"] if kind == "coin" else _stock_partial["v"]
        slot["ts"] = time.time()
        slot["data"] = data
        # 예산 안에 다 못 받았으면 그 반쪽 목록을 오래 붙들지 않는다 —
        # 60초 뒤 다시 시도해 빠진 종목을 이어 받아야 유니버스가 채워진다.
        slot["ttl"] = CACHE_TTL if partial else full_ttl
    return data


async def get_universe_candles(universe: str = "all", force: bool = False) -> List[Dict[str, Any]]:
    """유니버스 캔들(자산군별 캐시). universe: stock | coin | all.

    ★'all' 은 코인·주식을 동시에 받는다★ 둘 다 벽시계 예산(7초·9초)을 쓰는데
    직렬로 두면 최악 16초 + 유니버스 목록 조회까지 얹혀 클라이언트 타임아웃(20초,
    alpha-mobile/src/api/client.ts:44)을 넘긴다. 서로 다른 외부 소스라 같이 돈다.
    """
    wanted = ["coin", "stock"] if universe == "all" else [universe]
    results = await asyncio.gather(*[_kind_candles(k, force) for k in wanted])
    out: List[Dict[str, Any]] = []
    for data in results:
        out.extend(data)
    return out


# ─────────────────────────────────────────────────────────────────────────────
# 지정 종목(관심종목·보유종목) 캔들 — 유니버스 상위 200 밖에도 닿게 한다
# ─────────────────────────────────────────────────────────────────────────────
_COIN_MARKET_RE = re.compile(r"^KRW-[A-Z0-9]{2,20}$")
_KR_CODE_RE = re.compile(r"^\d{6}$")
# 해외주식 티커(AAPL·TSLA·NVDA). 점 표기(BRK.B)는 FDR 이 못 받아 넣지 않는다 —
# 받지도 못할 것을 '지원' 이라 해 두면 고객은 훑은 줄 알고 결과를 읽는다(§178).
_US_TICKER_RE = re.compile(r"^[A-Z]{1,5}$")


def classify_symbol(code: str) -> Optional[str]:
    """지정 종목 코드 → 이 엔진이 일봉을 받을 수 있는 자산군. 모르면 None.

    §178: 글로벌 현물/선물(BTC/USDT·BTC/USDT:USDT)은 이 엔진에 소스가 없다.
    있는 척 훑은 뒤 '조건 미충족' 으로 돌려주면 고객이 **훑었는데 안 걸렸다**고
    읽는다 — 지원 안 됨을 사유와 함께 그대로 돌려준다.

    해외주식은 소스가 **있었다**. 국내주식과 같은 FDR `DataReader` 가 티커를
    그대로 받는다(실측 2026-08-26: AAPL 63봉·TSLA 63봉). 없던 게 아니라
    여기서 묻지 않아 `unsupported` 로 떨어지고 있었다.
    """
    c = (code or "").strip().upper()
    if _COIN_MARKET_RE.match(c):
        return "coin"
    if _KR_CODE_RE.match(c):
        return "stock"
    if _US_TICKER_RE.match(c):
        return "us_stock"
    return None


async def _custom_coin_candles(
    items: List[Tuple[str, str]], force: bool = False
) -> Dict[str, Dict[str, Any]]:
    """지정 코인 일봉 — 종목별 캐시 우선, 없는 것만 레이트 게이트로 받는다."""
    have: Dict[str, Dict[str, Any]] = {}
    missing: List[Tuple[str, str]] = []
    now = time.time()
    for code, name in items:
        hit = _coin_bar_cache.get(code)
        if hit and not force and (now - hit["ts"]) < COIN_CACHE_TTL:
            have[code] = hit["row"]
        else:
            missing.append((code, name))
    if not missing:
        return have
    async with httpx.AsyncClient(timeout=10, headers={"Accept": "application/json"}) as client:
        tasks = [
            asyncio.ensure_future(_fetch_coin_candles(client, code, name))
            for code, name in missing
        ]
        done, pending = await asyncio.wait(tasks, timeout=COIN_FETCH_BUDGET)
        if pending:
            for t in pending:
                t.cancel()
            await asyncio.gather(*pending, return_exceptions=True)
            # 쏘지 않은 슬롯은 되감는다 — 전 종목 스캔과 같은 이유(안 그러면 뒤이은
            # 스캔이 25초 앞으로 밀린 게이트에 걸려 통째로 굶는다).
            _coin_gate["next"] = max(
                time.monotonic(), _coin_gate["next"] - len(pending) / COIN_RPS
            )
        for t in done:
            try:
                r = t.result()
            except Exception:  # noqa: BLE001
                continue
            if isinstance(r, dict):
                _coin_bar_cache[r["code"]] = {"ts": time.time(), "row": r}
                have[r["code"]] = r
    return have


async def _custom_stock_candles(
    items: List[Tuple[str, str, str]], force: bool = False
) -> Dict[str, Dict[str, Any]]:
    """지정 주식 일봉(국내·해외) — 종목별 캐시 우선, 예산에 걸린 것은 배경에서 거둔다.

    국내(`stock`)와 해외(`us_stock`)는 **같은 FDR 소스**라 같은 풀·같은 예산을
    쓴다. 코드 체계가 겹치지 않아(6자리 숫자 vs 영문 티커) 캐시도 한 곳이다.
    """
    have: Dict[str, Dict[str, Any]] = {}
    missing: List[Tuple[str, str, str]] = []
    now = time.time()
    for code, name, asset in items:
        hit = _stock_bar_cache.get(code)
        if hit and not force and (now - hit["ts"]) < STOCK_CACHE_TTL:
            have[code] = hit["row"]
        elif code in _stock_draining:
            # 배경 수거 중이다 — 또 쏘면 같은 풀에서 서로를 굶는다. 이번에는 정직하게
            # 빠지고(scanned 에 반영) 수거가 끝나는 대로 다음 스캔에 들어온다.
            continue
        else:
            missing.append((code, name, asset))
    if not missing:
        return have
    loop = asyncio.get_running_loop()
    pool = _stock_pool()
    tasks = [
        loop.run_in_executor(pool, _fetch_stock_candles_sync, code, name, asset)
        for code, name, asset in missing
    ]
    done, pending = await asyncio.wait(tasks, timeout=STOCK_FETCH_BUDGET)
    if pending:
        # ★스레드는 취소가 안 된다★ 버리면 이미 치른 외부호출을 버리는 것이다.
        drain_codes = [code for (code, _n, _a), t in zip(missing, tasks) if t not in done]
        _stock_draining.update(drain_codes)
        asyncio.ensure_future(_drain_stock_candles(list(pending), drain_codes))
    for t in done:
        try:
            r = t.result()
        except Exception:  # noqa: BLE001
            continue
        if isinstance(r, dict):
            _stock_bar_cache[r["code"]] = {"ts": time.time(), "row": r}
            have[r["code"]] = r
    return have


async def get_symbol_candles(
    symbols: List[Dict[str, Any]], force: bool = False
) -> Tuple[List[Dict[str, Any]], List[Dict[str, str]]]:
    """지정 종목 일봉 — (캔들[요청 순서], 지원 안 되는 종목[사유 포함]).

    유니버스 캐시(`_candle_cache`)는 쓰지 않는다. 그 캐시는 '거래대금 상위 200'
    이라는 **고정된 목록**의 결과라 고객마다 다른 목록에 공유할 수 없다.
    대신 종목별 캐시(`_coin_bar_cache`·`_stock_bar_cache`)를 그대로 쓴다 —
    전 종목 스캔이 이미 받아 둔 종목이면 외부호출이 0건이다.
    """
    coin_items: List[Tuple[str, str]] = []
    stock_items: List[Tuple[str, str, str]] = []
    unsupported: List[Dict[str, str]] = []
    ordered: List[Tuple[str, str, str]] = []
    seen = set()
    for s in symbols:
        code = str(s.get("code") or "").strip().upper()
        if not code or code in seen:
            continue
        seen.add(code)
        name = str(s.get("name") or "").strip() or code
        kind = classify_symbol(code)
        if kind is None:
            unsupported.append({
                "code": code,
                "name": name,
                "reason": (
                    "조건검색 일봉 소스가 없는 종목입니다 "
                    "(국내·해외주식과 업비트 원화마켓만 지원)"
                ),
            })
            continue
        ordered.append((code, name, kind))
        if kind == "coin":
            coin_items.append((code, name))
        else:
            stock_items.append((code, name, kind))

    coin_have, stock_have = await asyncio.gather(
        _custom_coin_candles(coin_items, force),
        _custom_stock_candles(stock_items, force),
    )
    out: List[Dict[str, Any]] = []
    for code, name, kind in ordered:
        row = (coin_have if kind == "coin" else stock_have).get(code)
        if row is not None:
            out.append(row)
            continue
        # ★조용히 사라지게 두지 않는다★ 여기까지 온 종목은 '지원함' 이라고 판정한
        # 종목이다. 일봉이 안 오면 요청 수와 훑은 수만 어긋나고 **어느 종목이
        # 빠졌는지 고객이 알 길이 없다.** 사유와 함께 그대로 돌려준다(§178).
        unsupported.append({
            "code": code,
            "name": name,
            "reason": (
                "일봉을 받지 못했습니다 (종목코드가 맞는지 확인하거나 잠시 후 다시 시도)"
                if kind != "coin"
                else "일봉을 받지 못했습니다 (거래소 응답 없음 — 잠시 후 다시 시도)"
            ),
        })
    return out, unsupported


# ─────────────────────────────────────────────────────────────────────────────
# 공개 진입점 — 스캔
# ─────────────────────────────────────────────────────────────────────────────
DISCLAIMER = (
    "조건검색 결과는 매수추천이 아닙니다. 기술적 조건 충족 종목의 참고 목록이며, "
    "투자 판단과 그 결과(수익·손실)의 책임은 투자자 본인에게 있습니다."
)


async def scan(
    rules: List[Dict[str, Any]],
    universe: str = "all",
    force: bool = False,
    symbols: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """조건식(AND) 스캔 — 충족 종목 리스트(근거값 포함) 반환.

    `symbols` 를 주면 유니버스(거래대금 상위 200) 대신 **그 종목만** 훑는다.
    고객의 관심종목·보유종목은 상위 200 밖일 수 있고, 그 목록은 기기 로컬에만
    있어 서버가 모르므로 요청이 실어 보낸다.

    §178: 실데이터만 사용. 데이터 부족 종목은 excluded 로 정직 집계.
    주문 코드 없음(READ-ONLY) — 등록은 사용자가 [예]를 눌러 ScheduledStrategy 로만.
    """
    errors = validate_rules(rules)
    if errors:
        raise ValueError("; ".join(errors))

    unsupported: List[Dict[str, str]] = []
    requested = 0
    truncated = 0
    if symbols:
        wanted = [s for s in symbols if str(s.get("code") or "").strip()]
        requested = len(wanted)
        if requested > CUSTOM_SCAN_MAX:
            # 조용히 버리지 않는다 — 자른 수를 응답에 적어 화면이 말하게 한다.
            truncated = requested - CUSTOM_SCAN_MAX
            wanted = wanted[:CUSTOM_SCAN_MAX]
        candles, unsupported = await get_symbol_candles(wanted, force=force)
        universe = "custom"
    else:
        if universe not in VALID_UNIVERSES:
            raise ValueError(f"universe 는 {sorted(VALID_UNIVERSES)} 중 하나여야 합니다")
        candles = await get_universe_candles(universe, force=force)

    items: List[Dict[str, Any]] = []
    excluded = 0
    for c in candles:
        result = evaluate_symbol(rules, c["closes"], c["volumes"])
        if result is None:
            excluded += 1  # 데이터<21봉 또는 지표 계산 불가 — 정직 제외
            continue
        if result["matched"]:
            items.append({
                "code": c["code"],
                "name": c["name"],
                "asset": c["asset"],
                "price": c["closes"][-1],
                "evidence": result["evidence"],
            })

    out: Dict[str, Any] = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "universe": universe,
        "scanned": len(candles),
        "excluded": excluded,
        "matched": len(items),
        "items": items,
        "notice": DISCLAIMER,
    }
    # ★코인 일봉을 실제로 훑은 회차에만 적는다(§178)★ 국내주식만 훑은 스캔에
    # 「업비트」를 붙이면 그 화면이 거짓이 된다. `universe` 로 짐작하지 않고
    # **이번에 받아 온 캔들**에 코인이 한 종목이라도 있는지로 가른다 —
    # `universe='all'` 이어도 코인 소스가 통째로 막힌 회차에는 붙지 않는다.
    if any(c.get("asset") == "coin" for c in candles):
        out["coin_exchange"] = COIN_CANDLE_EXCHANGE
    if symbols:
        # 요청한 수와 실제로 훑은 수가 다를 수 있다(지원 밖 · 예산 초과 · 상한).
        # 그 차이를 화면이 말할 수 있게 전부 돌려준다.
        out["requested"] = requested
        out["unsupported"] = unsupported
        out["truncated"] = truncated
    return out
