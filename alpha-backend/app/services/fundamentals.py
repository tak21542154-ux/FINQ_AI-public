"""fundamentals.py — 기업 펀더멘털을 SEC 공식 공시(XBRL)에서 직접 계산한다.

★무엇을 하나★ 티커 → CIK → `companyconcept` API 로 매출·순이익·자본·부채·
EPS(희석) 연간값을 받아 성장률·순이익률·ROE·부채비율을 **계산**하고, 현재가가
있으면 PER 도 낸다. Simply Wall St 같은 유료/스크레이핑 사이트 대신 SEC 1차
공시를 쓰는 이유는 (1) 무료, (2) 값의 근거가 공시 원문이라 틀릴 때 추적이
가능하기 때문이다.

★지어내지 않는다(§178)★ 태그가 없는 기업(금융주 매출, 외국 발행사, ETF)은
`None` 으로 두고 `notes` 에 사유를 적는다. 0 이나 추정치로 채우지 않는다.
연간값은 form=10-K 이면서 회계기간이 350~380일인 항목만 쓴다(분기값 혼입 방지).

★캐시★ 티커표 24시간, 종목별 결과 12시간. SEC 는 초당 10회 미만을 요구하므로
개념 요청 사이에 짧게 쉰다.
"""
from __future__ import annotations

import logging
import os
import threading
import time
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx

logger = logging.getLogger(__name__)

TICKERS_URL = "https://www.sec.gov/files/company_tickers.json"
CONCEPT_URL = "https://data.sec.gov/api/xbrl/companyconcept/CIK{cik:010d}/us-gaap/{tag}.json"

_TIMEOUT = float(os.getenv("SEC_HTTP_TIMEOUT", "10"))
_TICKERS_TTL = float(os.getenv("SEC_TICKERS_CACHE_SEC", "86400"))
_SYMBOL_TTL = float(os.getenv("SEC_SYMBOL_CACHE_SEC", "43200"))
_REQUEST_GAP = float(os.getenv("SEC_REQUEST_GAP_SEC", "0.15"))

_HEADERS = {
    # SEC 는 연락처가 담긴 UA 를 요구한다(없거나 비면 403).
    "User-Agent": "FINQ-AI/1.0 (market-data; contact: support@finq.ai)",
    "Accept": "application/json",
    "Accept-Encoding": "gzip, deflate",
}

SOURCE_NOTE = "SEC EDGAR XBRL 연간(10-K) 공시값 · 계산은 당사"

# 매출 태그 후보(기업별로 쓰는 태그가 다르다). 앞에서부터 시도한다.
_REVENUE_TAGS = (
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "Revenues",
    "RevenueFromContractWithCustomerIncludingAssessedTax",
    "SalesRevenueNet",
)

_cache_lock = threading.Lock()
_tickers: Optional[Dict[str, int]] = None
_tickers_at = 0.0
_symbol_cache: Dict[str, Tuple[float, Dict[str, Any]]] = {}


def reset_cache() -> None:
    global _tickers, _tickers_at
    with _cache_lock:
        _tickers = None
        _tickers_at = 0.0
        _symbol_cache.clear()


# ---------------------------------------------------------------- 순수 계산부


def annual_entries(concept: Dict[str, Any], unit: str, *, flow: bool = True) -> List[Dict[str, Any]]:
    """companyconcept 응답 → 연간 항목 목록(중복 제거, 오름차순).

    flow=True 면 10-K 안의 **연간** 손익 항목만(회계기간 350~380일),
    flow=False 면 재무상태표의 시점(instant) 항목만 고른다.
    """
    rows = ((concept or {}).get("units") or {}).get(unit) or []
    picked: Dict[str, Dict[str, Any]] = {}
    for row in rows:
        if not isinstance(row, dict):
            continue
        if row.get("form") != "10-K":
            continue
        end = row.get("end")
        val = row.get("val")
        if not isinstance(end, str) or not isinstance(val, (int, float)):
            continue
        start = row.get("start")
        if flow:
            if not isinstance(start, str):
                continue
            try:
                days = (date.fromisoformat(end) - date.fromisoformat(start)).days
            except ValueError:
                continue
            if not (350 <= days <= 380):
                continue
        else:
            if isinstance(start, str):
                continue
        prev = picked.get(end)
        if prev is None or str(row.get("filed") or "") >= str(prev.get("filed") or ""):
            picked[end] = {"end": end, "val": float(val), "fy": row.get("fy"), "filed": row.get("filed")}
    return sorted(picked.values(), key=lambda r: r["end"])


def _yoy(latest: Optional[float], prior: Optional[float]) -> Optional[float]:
    if latest is None or prior is None or prior == 0:
        return None
    return (latest / prior - 1.0) * 100.0


def _ratio(num: Optional[float], den: Optional[float]) -> Optional[float]:
    if num is None or den is None or den == 0:
        return None
    return num / den


def _round(value: Optional[float], digits: int = 2) -> Optional[float]:
    return None if value is None else round(value, digits)


def build_metrics(
    *,
    revenue: List[Dict[str, Any]],
    net_income: List[Dict[str, Any]],
    equity: List[Dict[str, Any]],
    liabilities: List[Dict[str, Any]],
    eps: List[Dict[str, Any]],
    price: Optional[float],
) -> Dict[str, Any]:
    """연간 시계열들 → 지표 dict. 없는 값은 None(추정 금지)."""
    rev_last = revenue[-1] if revenue else None
    rev_prev = revenue[-2] if len(revenue) >= 2 else None
    ni_last = net_income[-1] if net_income else None
    eq_last = equity[-1] if equity else None
    li_last = liabilities[-1] if liabilities else None
    eps_last = eps[-1] if eps else None

    revenue_val = rev_last["val"] if rev_last else None
    ni_val = ni_last["val"] if ni_last else None
    equity_val = eq_last["val"] if eq_last else None
    liab_val = li_last["val"] if li_last else None
    eps_val = eps_last["val"] if eps_last else None

    # 회계연도 정합: 매출과 순이익의 기준일이 다르면 비율 계산을 하지 않는다.
    aligned = bool(rev_last and ni_last and rev_last["end"] == ni_last["end"])
    net_margin = _ratio(ni_val, revenue_val) if aligned else None
    roe = _ratio(ni_val, equity_val) if ni_val is not None and equity_val else None
    de = _ratio(liab_val, equity_val)
    per = _ratio(price, eps_val) if eps_val and eps_val > 0 else None

    return {
        "revenue": revenue_val,
        "revenue_yoy_pct": _round(_yoy(revenue_val, rev_prev["val"] if rev_prev else None)),
        "net_income": ni_val,
        "net_margin_pct": _round(net_margin * 100.0) if net_margin is not None else None,
        "stockholders_equity": equity_val,
        "liabilities": liab_val,
        "debt_to_equity": _round(de),
        "roe_pct": _round(roe * 100.0) if roe is not None else None,
        "eps_diluted": _round(eps_val, 3),
        "per": _round(per),
        "price": _round(price) if price else None,
        "fiscal_end": rev_last["end"] if rev_last else (ni_last["end"] if ni_last else None),
    }


# ---------------------------------------------------------------- 네트워크부


def _get_json(url: str) -> Any:
    r = httpx.get(url, headers=_HEADERS, timeout=_TIMEOUT, follow_redirects=True)
    r.raise_for_status()
    return r.json()


def _load_tickers(force: bool = False) -> Dict[str, int]:
    """티커 → CIK 표(24h 캐시). 실패면 빈 dict."""
    global _tickers, _tickers_at
    now = time.time()
    with _cache_lock:
        if not force and _tickers is not None and (now - _tickers_at) < _TICKERS_TTL:
            return _tickers
    try:
        raw = _get_json(TICKERS_URL)
        table: Dict[str, int] = {}
        for row in (raw or {}).values() if isinstance(raw, dict) else []:
            try:
                table[str(row["ticker"]).upper()] = int(row["cik_str"])
            except (KeyError, TypeError, ValueError):
                continue
        with _cache_lock:
            _tickers, _tickers_at = table, now
        return table
    except Exception as e:  # noqa: BLE001
        logger.info("[fundamentals] 티커표 조회 실패: %s", e)
        with _cache_lock:
            return _tickers or {}


def _concept(cik: int, tag: str, unit: str, *, instant: bool = False) -> List[Dict[str, Any]]:
    """개념 1개 → 연간 항목. 없으면 빈 목록."""
    try:
        data = _get_json(CONCEPT_URL.format(cik=cik, tag=tag))
    except Exception as e:  # noqa: BLE001 — 404(태그 없음)는 정상 경로다
        logger.debug("[fundamentals] %s/%s 없음: %s", cik, tag, e)
        return []
    finally:
        time.sleep(_REQUEST_GAP)
    return annual_entries(data, unit, flow=not instant)


def get_fundamentals(symbol: str, price: Optional[float] = None, force: bool = False) -> Dict[str, Any]:
    """티커 → 펀더멘털. 미국 상장 종목이 아니면 available=False + 사유."""
    sym = (symbol or "").strip().upper()
    base: Dict[str, Any] = {
        "available": False,
        "symbol": sym,
        "source": "sec-edgar-xbrl",
        "note": SOURCE_NOTE,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "notes": [],
    }
    if not sym:
        base["notes"] = ["티커가 없습니다."]
        return base
    key = sym
    now = time.time()
    with _cache_lock:
        hit = _symbol_cache.get(key)
        if hit and not force and (now - hit[0]) < _SYMBOL_TTL:
            cached = dict(hit[1])
            # 가격은 캐시에 묶지 않는다(호출마다 최신가로 PER 를 다시 낸다).
            if price and cached.get("metrics"):
                metrics = dict(cached["metrics"])
                eps_val = metrics.get("eps_diluted")
                metrics["price"] = _round(price)
                metrics["per"] = _round(price / eps_val) if eps_val and eps_val > 0 else None
                cached["metrics"] = metrics
            return cached

    cik = _load_tickers().get(sym)
    if cik is None:
        # 클래스주 표기(BRK.B/BRK-B) → SEC 등록 표기는 '-'.
        cik = _load_tickers().get(sym.replace(".", "-"))
    if cik is None:
        base["notes"] = ["미국 SEC 공시(XBRL)가 없는 종목입니다. 해외·코인·ETF 는 펀더멘털을 제공하지 않습니다."]
        return base

    revenue: List[Dict[str, Any]] = []
    for tag in _REVENUE_TAGS:
        revenue = _concept(cik, tag, "USD")
        if len(revenue) >= 2:
            break
    net_income = _concept(cik, "NetIncomeLoss", "USD")
    equity = _concept(cik, "StockholdersEquity", "USD", instant=True)
    liabilities = _concept(cik, "Liabilities", "USD", instant=True)
    notes: List[str] = []
    if not liabilities and equity:
        # 일부 기업(KO 등)은 'Liabilities' 태그를 쓰지 않는다. 이때는 공시된
        # 자산과 자본으로 부채를 **계산**한다(자산-자본). 추정이 아니라 항등식이다.
        assets = _concept(cik, "Assets", "USD", instant=True)
        by_end = {row["end"]: row["val"] for row in equity}
        liabilities = [
            {"end": row["end"], "val": row["val"] - by_end[row["end"]], "fy": row.get("fy"), "filed": row.get("filed")}
            for row in assets
            if row["end"] in by_end and row["val"] > by_end[row["end"]]
        ]
        if liabilities:
            notes.append("부채는 공시된 자산-자본으로 계산했습니다(‘Liabilities’ 태그 없음).")
    eps = _concept(cik, "EarningsPerShareDiluted", "USD/shares")

    for label, series in (
        ("매출", revenue),
        ("순이익", net_income),
        ("자본", equity),
        ("부채", liabilities),
        ("EPS", eps),
    ):
        if not series:
            notes.append(f"{label} 공시값이 없습니다.")

    metrics = build_metrics(
        revenue=revenue,
        net_income=net_income,
        equity=equity,
        liabilities=liabilities,
        eps=eps,
        price=price,
    )
    available = any(metrics.get(k) is not None for k in ("revenue", "net_income", "eps_diluted"))
    payload = {
        **base,
        "available": available,
        "cik": cik,
        "metrics": metrics if available else None,
        "notes": notes if available else ["연간 공시값을 찾지 못했습니다."],
    }
    if not available:
        return payload
    with _cache_lock:
        _symbol_cache[key] = (now, payload)
    return payload


async def get_fundamentals_async(symbol: str, price: Optional[float] = None, force: bool = False) -> Dict[str, Any]:
    import asyncio

    return await asyncio.to_thread(get_fundamentals, symbol, price, force)


def peek_fundamentals(symbol: str) -> Optional[Dict[str, Any]]:
    """캐시된 결과만(네트워크 없음). 없으면 None — AI 프롬프트용."""
    with _cache_lock:
        hit = _symbol_cache.get((symbol or "").strip().upper())
    if not hit:
        return None
    if (time.time() - hit[0]) > _SYMBOL_TTL:
        return None
    return hit[1]
