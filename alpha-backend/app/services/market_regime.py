"""market_regime.py — 매크로 시장 국면(지표 + 점수) 한 벌.

★무엇을 하나★ 미국주식 판단에 쓰는 공개 지표를 **한 응답**으로 모아, 지표별
1일/20일 변화와 1년 분위를 실은 뒤 6개 축을 가중 합성해 0~100 국면 점수를 낸다.
축은 추세(S&P500·코스피 20일), 변동성(VIX 1년 분위), 금리(미 10년물 20일 bp),
달러(DXY), 원/달러, 유가(WTI)다.

★지어내지 않는다(§178)★ 값은 Yahoo Finance chart API 1d 봉의 **종가만** 쓴다.
받은 값이 2개 미만이면 그 지표는 `None` 이고, 살아 있는 축이 3개 미만이면
점수·국면을 싣지 않는다(`available: False`, `label: "판정 불가"`). 결측을 0 이나
추정치로 채우지 않는다.

★왜 캐시·백그라운드인가★ 이 모듈은 `main.py` 의 `market_regime_loop` 가 5분
주기로 데워 두고, 요청 경로는 `peek_regime()` 로 **네트워크 없이** 마지막 스냅샷만
읽는다. 스캔·시세 화면이 외부 HTTP 지연에 묶이지 않게 하려는 것이고, 스냅샷이
없으면 국면 게이트를 그냥 건너뛴다(가짜 판정 금지).
"""
from __future__ import annotations

import asyncio
import logging
import math
import os
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

import httpx

logger = logging.getLogger(__name__)

YAHOO_CHART = "https://query1.finance.yahoo.com/v8/finance/chart/{symbol}"

_HTTP_TIMEOUT = float(os.getenv("MARKET_REGIME_HTTP_TIMEOUT", "6"))
_CACHE_TTL = float(os.getenv("MARKET_REGIME_CACHE_SEC", "60"))
_PEEK_MAX_AGE = float(os.getenv("MARKET_REGIME_PEEK_MAX_AGE_SEC", "900"))

_HEADERS = {
    # Yahoo 는 기본 UA 를 막는 경우가 있어 브라우저 UA 를 쓴다(2026-11 실측).
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
    ),
    "Accept": "application/json",
}

# (key, yahoo symbol, 표시 이름, 단위, 소수 자릿수)
INDICATOR_SPECS: Tuple[Tuple[str, str, str, str, int], ...] = (
    ("vix", "^VIX", "VIX", "", 2),
    ("us10y", "^TNX", "미 10년물", "%", 3),
    ("dxy", "DX-Y.NYB", "달러인덱스", "", 2),
    ("usdkrw", "KRW=X", "원/달러", "원", 2),
    ("wti", "CL=F", "WTI", "$", 2),
    ("gold", "GC=F", "금", "$", 2),
    ("sp500", "^GSPC", "S&P 500", "", 2),
    ("nasdaq", "^IXIC", "나스닥", "", 2),
    ("kospi", "^KS11", "코스피", "", 2),
    ("kosdaq", "^KQ11", "코스닥", "", 2),
)

# 축 — (key, 표시 이름, 가중치)
AXES: Tuple[Tuple[str, str, float], ...] = (
    ("trend", "추세(S&P·코스피 20일)", 0.35),
    ("volatility", "변동성(VIX 1년 분위)", 0.25),
    ("rates", "금리(미 10년물 20일)", 0.15),
    ("dollar", "달러(달러인덱스 20일)", 0.10),
    ("krw", "원/달러 20일", 0.10),
    ("oil", "유가(WTI 20일)", 0.05),
)

_MIN_AXES = 3          # 이보다 적으면 판정하지 않는다
_RESTRICT_AXES = 5     # 강한 위험회피 게이트를 걸 최소 축 수


# ── 캐시 ────────────────────────────────────────────────────────────────────────

_CACHE: Optional[Dict[str, Any]] = None
_CACHE_AT: float = 0.0
_LOCK = threading.Lock()
_EXECUTOR: Optional[ThreadPoolExecutor] = None
_EXECUTOR_LOCK = threading.Lock()


def _executor() -> ThreadPoolExecutor:
    global _EXECUTOR
    with _EXECUTOR_LOCK:
        if _EXECUTOR is None:
            _EXECUTOR = ThreadPoolExecutor(
                max_workers=len(INDICATOR_SPECS), thread_name_prefix="market-regime",
            )
        return _EXECUTOR


# ── 수집 ────────────────────────────────────────────────────────────────────────

def _yahoo_closes(symbol: str) -> Optional[Dict[str, Any]]:
    """Yahoo chart 1d 1년 봉 → {closes, timestamps, currency}. 실패는 None."""
    url = YAHOO_CHART.format(symbol=quote(symbol, safe=""))
    try:
        r = httpx.get(
            url,
            params={"interval": "1d", "range": "1y"},
            headers=_HEADERS,
            timeout=_HTTP_TIMEOUT,
            follow_redirects=True,
        )
        if r.status_code != 200:
            logger.info("[regime] %s HTTP %s", symbol, r.status_code)
            return None
        payload = r.json()
        result = (payload.get("chart", {}).get("result") or [None])[0]
        if not result:
            return None
        timestamps = result.get("timestamp") or []
        quote_block = (result.get("indicators", {}).get("quote") or [{}])[0]
        closes = quote_block.get("close") or []
        rows = [(int(t), float(c)) for t, c in zip(timestamps, closes) if c is not None]
        if len(rows) < 2:
            return None
        meta = result.get("meta") or {}
        return {
            "timestamps": [t for t, _ in rows],
            "closes": [c for _, c in rows],
            "currency": meta.get("currency"),
        }
    except Exception as exc:  # 네트워크·파싱 어느 쪽이든 그 지표만 빈다
        logger.info("[regime] %s 조회 실패: %r", symbol, exc)
        return None


def _pct_change(series: List[float], days: int) -> Optional[float]:
    if len(series) <= days or series[-days - 1] == 0:
        return None
    base = series[-days - 1]
    return (series[-1] / base - 1.0) * 100.0


def _percentile_1y(series: List[float]) -> Optional[float]:
    """1년 종가에서 마지막 값의 분위(0~1). 같은 값은 절반으로 센다."""
    if len(series) < 20:
        return None
    last = series[-1]
    below = sum(1 for x in series if x < last)
    equal = sum(1 for x in series if x == last)
    return (below + 0.5 * equal) / len(series)


def _row(key: str, name: str, unit: str, digits: int, data: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not data:
        return None
    closes = data["closes"]
    if len(closes) < 2:  # 봉 1개로는 변화율을 만들 수 없다 — 그 지표만 빈다
        return None
    last = closes[-1]
    row: Dict[str, Any] = {
        "key": key,
        "name": name,
        "value": round(last, digits),
        "unit": unit,
        "change_1d_pct": _pct_change(closes, 1),
        "change_20d_pct": _pct_change(closes, 20),
        "percentile_1y": _percentile_1y(closes),
        "as_of": datetime.fromtimestamp(data["timestamps"][-1], timezone.utc).isoformat(),
        "source": "Yahoo Finance chart API",
    }
    if key == "us10y" and len(closes) > 20:
        # ^TNX 는 금리를 퍼센트 포인트로 준다 → 20일 변화는 bp 로 읽는 편이 정확하다.
        row["change_20d_bp"] = round((last - closes[-21]) * 100.0, 1)
    return row


def _fetch_all() -> Dict[str, Dict[str, Any]]:
    futures = {
        key: _executor().submit(_yahoo_closes, symbol)
        for key, symbol, _, _, _ in INDICATOR_SPECS
    }
    series: Dict[str, Dict[str, Any]] = {}
    for key, symbol, _, _, _ in INDICATOR_SPECS:
        try:
            data = futures[key].result()
        except Exception as exc:  # 풀 예외도 그 지표만 빈다
            logger.info("[regime] %s 수집 예외: %r", symbol, exc)
            data = None
        if data:
            series[key] = data
    return series


# ── 합성 ────────────────────────────────────────────────────────────────────────

def _clamp(x: float, lo: float = -1.0, hi: float = 1.0) -> float:
    return max(lo, min(hi, x))


def _tanh(x: float, scale: float) -> float:
    return math.tanh(x / scale)


def _components(rows: Dict[str, Dict[str, Any]]) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []

    def add(axis: str, score: Optional[float], note: str) -> None:
        if score is None:
            return
        _, label, weight = next(a for a in AXES if a[0] == axis)
        s = _clamp(score)
        out.append({
            "key": axis,
            "label": label,
            "weight": weight,
            "score": round(s, 3),
            "note": note,
        })

    sp, kospi = rows.get("sp500"), rows.get("kospi")
    moves = [r["change_20d_pct"] for r in (sp, kospi) if r and r.get("change_20d_pct") is not None]
    if moves:
        avg = sum(moves) / len(moves)
        add("trend", _tanh(avg, 4.0), f"20일 평균 {avg:+.2f}%")

    vix = rows.get("vix")
    if vix and vix.get("percentile_1y") is not None:
        p = vix["percentile_1y"]
        add("volatility", 1.0 - 2.0 * p, f"VIX {vix['value']} (1년 분위 {p * 100:.0f}%)")

    us10y = rows.get("us10y")
    if us10y and us10y.get("change_20d_bp") is not None:
        bp = us10y["change_20d_bp"]
        add("rates", _tanh(-bp, 40.0), f"20일 {bp:+.1f}bp → {us10y['value']:.3f}%")

    dxy = rows.get("dxy")
    if dxy and dxy.get("change_20d_pct") is not None:
        add("dollar", _tanh(-dxy["change_20d_pct"], 2.0), f"20일 {dxy['change_20d_pct']:+.2f}%")

    krw = rows.get("usdkrw")
    if krw and krw.get("change_20d_pct") is not None:
        add("krw", _tanh(-krw["change_20d_pct"], 3.0), f"20일 {krw['change_20d_pct']:+.2f}%")

    wti = rows.get("wti")
    if wti and wti.get("change_20d_pct") is not None:
        add("oil", _tanh(-wti["change_20d_pct"], 12.0), f"20일 {wti['change_20d_pct']:+.2f}%")

    return out


def _label(score: float) -> str:
    if score >= 65:
        return "위험선호"
    if score >= 55:
        return "완만한 위험선호"
    if score > 45:
        return "중립"
    if score > 35:
        return "완만한 위험회피"
    return "위험회피"


def _gate(score: Optional[float], axes_used: int) -> str:
    """normal | caution | restrict. 축이 적을 때는 강한 게이트를 걸지 않는다."""
    if score is None:
        return "normal"
    if score < 30 and axes_used >= _RESTRICT_AXES:
        return "restrict"
    if score < 42:
        return "caution"
    return "normal"


def compose_regime(rows: Dict[str, Dict[str, Any]]) -> Dict[str, Any]:
    """지표 시리즈 dict → 국면 payload. 네트워크를 타지 않는 **순수 함수**."""
    indicators = [
        row for row in (
            _row(key, name, unit, digits, rows.get(key))
            for key, _, name, unit, digits in INDICATOR_SPECS
        ) if row
    ]
    comps = _components({row["key"]: row for row in indicators})
    used = len(comps)
    generated_at = datetime.now(timezone.utc).isoformat()

    if used < _MIN_AXES:
        missing = [label for key, label, _ in AXES if key not in {c["key"] for c in comps}]
        return {
            "available": False,
            "generated_at": generated_at,
            "source": "Yahoo Finance chart API",
            "regime": {
                "score": None,
                "label": "판정 불가",
                "bias": "unknown",
                "gate": "normal",
                "axes_used": used,
                "components": comps,
            },
            "indicators": indicators,
            "notes": [
                f"살아 있는 축이 {used}개뿐입니다(최소 {_MIN_AXES}개) — 국면 점수를 내지 않습니다.",
                "빈 축: " + ", ".join(missing),
            ],
        }

    weight_sum = sum(c["weight"] for c in comps)
    weighted = sum(c["weight"] * c["score"] for c in comps) / weight_sum
    score = round(50.0 + 50.0 * weighted, 1)
    gate = _gate(score, used)
    bias = "risk_on" if score >= 55 else ("risk_off" if score < 45 else "neutral")
    notes: List[str] = []
    if used < len(AXES):
        notes.append(f"축 {used}/{len(AXES)}개로 계산했습니다 — 남은 가중치는 재정규화했습니다.")
    if gate == "restrict":
        notes.append("약한 매수 신호는 대기(WATCH)로 내립니다 — 강한 기술적 신호는 유지합니다.")
    elif gate == "caution":
        notes.append("국면이 우호적이지 않습니다 — 신호에 국면 사유를 함께 표시합니다.")

    return {
        "available": True,
        "generated_at": generated_at,
        "source": "Yahoo Finance chart API",
        "regime": {
            "score": score,
            "label": _label(score),
            "bias": bias,
            "gate": gate,
            "axes_used": used,
            "components": comps,
        },
        "indicators": indicators,
        "notes": notes,
    }


# ── 공개 API ────────────────────────────────────────────────────────────────────

def _with_age(payload: Dict[str, Any], now: Optional[float] = None) -> Dict[str, Any]:
    at = _CACHE_AT
    age = max(0.0, (time.time() if now is None else now) - at)
    out = dict(payload)
    out["age_sec"] = round(age, 1)
    return out


def _uncached_payload(reason: str) -> Dict[str, Any]:
    return {
        "available": False,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source": "Yahoo Finance chart API",
        "regime": {
            "score": None, "label": "판정 불가", "bias": "unknown",
            "gate": "normal", "axes_used": 0, "components": [],
        },
        "indicators": [],
        "notes": [reason],
    }


def get_regime(force: bool = False) -> Dict[str, Any]:
    """국면 스냅샷. `force=False` 면 TTL 안의 캐시를 그대로 돌려준다."""
    global _CACHE, _CACHE_AT
    now = time.time()
    if not force and _CACHE is not None and (now - _CACHE_AT) < _CACHE_TTL:
        return _with_age(_CACHE, now)
    if not _LOCK.acquire(blocking=force):
        # 다른 스레드가 갱신 중 — 있는 스냅샷을 그대로 쓰고 기다리지 않는다.
        return _with_age(_CACHE, now) if _CACHE is not None else _uncached_payload(
            "국면 스냅샷을 처음 만드는 중입니다."
        )
    try:
        if not force and _CACHE is not None and (time.time() - _CACHE_AT) < _CACHE_TTL:
            return _with_age(_CACHE)
        try:
            payload = compose_regime(_fetch_all())
        except Exception as exc:
            logger.exception("[regime] 스냅샷 생성 실패: %r", exc)
            payload = _uncached_payload("국면 지표 조회에 실패했습니다 — 값을 비웁니다.")
        _CACHE = payload
        _CACHE_AT = time.time()
        return _with_age(payload)
    finally:
        _LOCK.release()


async def get_regime_async(force: bool = False) -> Dict[str, Any]:
    return await asyncio.to_thread(get_regime, force)


def peek_regime(max_age_sec: Optional[float] = None) -> Optional[Dict[str, Any]]:
    """마지막 스냅샷이 살아 있으면 돌려준다 — **네트워크를 타지 않는다**.

    요청 경로(신호 스캔·시세 화면)가 외부 HTTP 에 묶이지 않게 하는 용도다.
    스냅샷이 없거나 낡았거나 판정 불가면 `None` — 부르는 쪽은 게이트를 건너뛴다.
    """
    if _CACHE is None or not _CACHE.get("available"):
        return None
    age = time.time() - _CACHE_AT
    limit = _PEEK_MAX_AGE if max_age_sec is None else max_age_sec
    if age > limit:
        return None
    return _with_age(_CACHE)


def regime_gate(max_age_sec: Optional[float] = None) -> Optional[Dict[str, Any]]:
    """게이트 판단에 필요한 최소 정보만 뽑는다."""
    payload = peek_regime(max_age_sec)
    if not payload:
        return None
    reg = payload.get("regime") or {}
    return {
        "score": reg.get("score"),
        "label": reg.get("label"),
        "gate": reg.get("gate", "normal"),
        "axes_used": reg.get("axes_used", 0),
        "age_sec": payload.get("age_sec"),
    }


# ── 백그라운드 갱신 ─────────────────────────────────────────────────────────────

def _equity_open() -> bool:
    try:
        from app.services import market_hours
        return market_hours.is_open("kr_stock") or market_hours.is_open("us_stock")
    except Exception:
        return True


async def market_regime_loop() -> None:
    """`main.py` 가 띄우는 갱신 루프. 장중 5분, 장외 30분 주기."""
    if os.getenv("MARKET_REGIME_ENABLED", "1") != "1":
        logger.info("[regime] MARKET_REGIME_ENABLED=0 — 루프를 띄우지 않습니다")
        return
    interval = max(60, int(os.getenv("MARKET_REGIME_REFRESH_SEC", "300")))
    idle_sec = max(interval, int(os.getenv("MARKET_REGIME_IDLE_SEC", "1800")))
    await asyncio.sleep(10)  # 기동 직후 다른 초기화와 겹치지 않게
    first = True
    while True:
        try:
            # 첫 회는 장외여도 한 번 받는다 — 앱이 「판정 불가」로 비어 보이지 않게.
            if first or _equity_open():
                await get_regime_async(force=True)
            first = False
        except Exception as exc:  # 루프는 계속 돈다
            logger.warning("[regime] 갱신 실패: %r", exc)
        await asyncio.sleep(interval if _equity_open() else idle_sec)
