"""superinvestors.py — 대가(슈퍼인베스터) 13F 보유 현황(dataroma 공개 목록).

★무엇을 하나★ dataroma 의 공개 요약표(관리자별 포트폴리오 + 상위 10종목 비중)를
읽어 (1) 관리자별 요약, (2) 종목별 "누가 들고 있나" 역인덱스를 만든다.

★한계를 숨기지 않는다(§178)★ 이 표는 **13F 분기 공시 기준**이고, 공시는 분기말
+최대 45일이라 값이 최대 4개월 낡을 수 있다. 또 요약표에는 관리자별 **상위 10종목**
만 실린다 — 11위 이하 보유는 이 응답에 없다. 두 사실은 응답의 `note` 에 그대로
적는다. 원본에 없는 수치(총 수익률 등)는 만들지 않는다.

★캐시★ 목록 1회 요청(83명)으로 인덱스를 만든다. 6시간 캐시.
"""
from __future__ import annotations

import logging
import os
import re
import threading
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from urllib.parse import quote

import httpx

logger = logging.getLogger(__name__)

BASE = "https://www.dataroma.com/m"
MANAGERS_URL = f"{BASE}/managers.php"
HOLDINGS_URL = f"{BASE}/holdings.php?m={{code}}"

_TIMEOUT = float(os.getenv("SUPERINVESTORS_HTTP_TIMEOUT", "12"))
_CACHE_TTL = float(os.getenv("SUPERINVESTORS_CACHE_SEC", "21600"))
_PEEK_MAX_AGE = float(os.getenv("SUPERINVESTORS_PEEK_MAX_AGE_SEC", "86400"))

_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml",
}

NOTE = "13F 분기 공시 기준(최대 45일 지연) · 관리자별 상위 10종목만 반영"

_cache_lock = threading.Lock()
_cache: Optional[Dict[str, Any]] = None
_cache_at = 0.0
_detail_cache: Dict[str, tuple] = {}  # code -> (ts, payload)

_WEIGHT_RE = re.compile(r"([\d.]+)%\s*of portfolio")
_PRICE_RE = re.compile(r"Reported Price\*:\s*\$([\d.,]+)")
_PERIOD_RE = re.compile(r"Period:\s*<span>\s*([^<]+?)\s*</span>", re.S)
_PDATE_RE = re.compile(r"Portfolio date:\s*<span>\s*([^<]+?)\s*</span>", re.S)
_PVALUE_RE = re.compile(r"Portfolio value:\s*<span>\s*([^<]+?)\s*</span>", re.S)


def reset_cache() -> None:
    global _cache, _cache_at
    with _cache_lock:
        _cache = None
        _cache_at = 0.0
        _detail_cache.clear()


def _text(el: Any) -> str:
    return re.sub(r"\s+", " ", el.get_text(" ", strip=True)).strip() if el is not None else ""


def _parse_weight(cell: Any) -> Optional[float]:
    """상위 종목 셀 안의 '26.38% of portfolio' → 26.38."""
    if cell is None:
        return None
    m = _WEIGHT_RE.search(cell.get_text(" ", strip=True))
    if not m:
        return None
    try:
        return float(m.group(1))
    except ValueError:
        return None


def _parse_price(cell: Any) -> Optional[float]:
    if cell is None:
        return None
    m = _PRICE_RE.search(cell.get_text(" ", strip=True))
    if not m:
        return None
    try:
        return float(m.group(1).replace(",", ""))
    except ValueError:
        return None


def _num(text: str) -> Optional[float]:
    try:
        return float(text.replace(",", "").replace("%", "").strip())
    except (AttributeError, ValueError):
        return None


def _int(text: str) -> Optional[int]:
    value = _num(text)
    return int(value) if value is not None else None


def _dollar(text: str) -> Optional[float]:
    """'$65,950,296,000' → 65950296000.0"""
    return _num((text or "").lstrip("$").strip())


def parse_managers_html(html: str) -> Dict[str, Any]:
    """managers.php → {managers: [...], holders: {SYMBOL: [...]}}."""
    from bs4 import BeautifulSoup

    soup = BeautifulSoup(html, "html.parser")
    table = soup.find("table", id="grid")
    managers: List[Dict[str, Any]] = []
    holders: Dict[str, List[Dict[str, Any]]] = {}
    if table is None:
        return {"managers": managers, "holders": holders}
    body = table.find("tbody") or table
    for tr in body.find_all("tr", recursive=False):
        man_td = tr.find("td", class_="man")
        link = man_td.find("a") if man_td is not None else None
        if link is None:
            continue
        href = link.get("href") or ""
        m = re.search(r"[?&]m=([^&]+)", href)
        code = m.group(1) if m else ""
        name = _text(link)
        if not code or not name:
            continue
        value_text = _text(tr.find("td", class_="val"))
        count_text = _text(tr.find("td", class_="cnt"))
        top: List[Dict[str, Any]] = []
        for sym_td in tr.find_all("td", class_="sym"):
            sym_link = sym_td.find("a")
            if sym_link is None:
                continue
            symbol = _text(sym_link).upper()
            if not symbol:
                continue
            weight = _parse_weight(sym_td)
            price = _parse_price(sym_td)
            top.append({"symbol": symbol, "weight_pct": weight, "reported_price": price})
            holders.setdefault(symbol, []).append(
                {"code": code, "manager": name, "weight_pct": weight}
            )
        managers.append(
            {
                "code": code,
                "manager": name,
                "value_text": value_text or None,
                "stocks_count": int(count_text) if count_text.isdigit() else None,
                "top_holdings": top,
            }
        )
    for rows in holders.values():
        rows.sort(key=lambda r: (r["weight_pct"] is None, -(r["weight_pct"] or 0.0)))
    managers.sort(key=lambda m: m["manager"].lower())
    return {"managers": managers, "holders": holders}


def parse_holdings_html(html: str) -> Dict[str, Any]:
    """holdings.php?m=CODE → {manager, period, portfolio_date, value_text, holdings:[...]}."""
    from bs4 import BeautifulSoup

    soup = BeautifulSoup(html, "html.parser")
    manager = _text(soup.find(id="f_name"))
    m_period = _PERIOD_RE.search(html)
    m_date = _PDATE_RE.search(html)
    m_value = _PVALUE_RE.search(html)
    period = m_period.group(1) if m_period else None
    portfolio_date = m_date.group(1) if m_date else None
    value_text = m_value.group(1) if m_value else None

    # 열 순서(2026-11 실측): hist / stock / % of portfolio / 활동 / 주식수 /
    # 보고가* / 평가액 / gap / 현재가 / 보고가 대비 / 52주 저 / 52주 고.
    holdings: List[Dict[str, Any]] = []
    table = soup.find("table", id="grid")
    if table is not None:
        body = table.find("tbody") or table
        for tr in body.find_all("tr", recursive=False):
            cells = tr.find_all("td", recursive=False)
            if len(cells) < 7:
                continue
            stock_td = tr.find("td", class_="stock")
            link = stock_td.find("a") if stock_td is not None else None
            if link is None:
                continue
            symbol = _text(link).split(" ")[0].upper()
            if not symbol:
                continue
            span = link.find("span")
            name = _text(span).lstrip("- ") if span is not None else ""
            holdings.append(
                {
                    "symbol": symbol,
                    "name": name or None,
                    "weight_pct": _num(_text(cells[2])),
                    "activity": _text(cells[3]) or None,
                    "shares": _int(_text(cells[4])),
                    "reported_price": _dollar(_text(cells[5])),
                    "value": _dollar(_text(cells[6])),
                }
            )
    return {
        "manager": manager or None,
        "period": period,
        "portfolio_date": portfolio_date,
        "value_text": value_text,
        "holdings": holdings,
    }


def _get_html(url: str) -> str:
    r = httpx.get(url, headers=_HEADERS, timeout=_TIMEOUT, follow_redirects=True)
    r.raise_for_status()
    return r.text


def get_index(force: bool = False) -> Dict[str, Any]:
    """관리자 목록 + 종목별 역인덱스(6시간 캐시)."""
    global _cache, _cache_at
    now = time.time()
    with _cache_lock:
        if not force and _cache is not None and (now - _cache_at) < _CACHE_TTL:
            return _cache
    try:
        parsed = parse_managers_html(_get_html(MANAGERS_URL))
        payload = {
            "available": bool(parsed["managers"]),
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "source": "dataroma",
            "note": NOTE,
            **parsed,
        }
        if not payload["available"]:
            payload["notes"] = ["dataroma 표를 읽지 못했습니다(형식 변경 가능)."]
    except Exception as e:  # noqa: BLE001
        logger.info("[superinvestors] 목록 조회 실패: %s", e)
        with _cache_lock:
            if _cache is not None:
                return _cache
        return {
            "available": False,
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "source": "dataroma",
            "note": NOTE,
            "managers": [],
            "holders": {},
            "notes": ["dataroma 조회에 실패했습니다(네트워크·형식)."],
        }
    with _cache_lock:
        _cache, _cache_at = payload, now
    return payload


async def get_index_async(force: bool = False) -> Dict[str, Any]:
    import asyncio

    return await asyncio.to_thread(get_index, force)


def peek_index(max_age_sec: float = _PEEK_MAX_AGE) -> Optional[Dict[str, Any]]:
    with _cache_lock:
        if _cache is None or (time.time() - _cache_at) > max_age_sec:
            return None
        if not _cache.get("available"):
            return None
        return _cache


def holders_of(symbol: str, index: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """종목 → 이 종목을 상위 10에 담은 관리자 목록."""
    idx = index if index is not None else peek_index()
    sym = (symbol or "").strip().upper()
    if not idx or not sym:
        return {"available": False, "symbol": sym, "holders": [], "note": NOTE,
                "notes": ["대가 보유 데이터를 아직 받지 않았습니다."]}
    rows = (idx.get("holders") or {}).get(sym) or []
    return {
        "available": bool(rows),
        "symbol": sym,
        "holders": rows,
        "note": NOTE,
        "notes": [] if rows else [f"{sym} 은(는) 상위 10종목 기준 어느 관리자에게도 없습니다."],
    }


def manager_detail(code: str, force: bool = False) -> Dict[str, Any]:
    """관리자 1명 상세(전체 보유 + 분기). 6시간 캐시."""
    key = (code or "").strip()
    if not key:
        return {"available": False, "notes": ["관리자 코드가 없습니다."]}
    now = time.time()
    with _cache_lock:
        hit = _detail_cache.get(key)
        if hit and not force and (now - hit[0]) < _CACHE_TTL:
            return hit[1]
    try:
        payload = parse_holdings_html(_get_html(HOLDINGS_URL.format(code=quote(key))))
        payload.update(
            {
                "available": bool(payload.get("holdings")),
                "code": key,
                "generated_at": datetime.now(timezone.utc).isoformat(),
                "source": "dataroma",
                "note": NOTE,
            }
        )
        if not payload["available"]:
            payload["notes"] = ["보유 목록을 읽지 못했습니다(형식 변경 가능)."]
    except Exception as e:  # noqa: BLE001
        logger.info("[superinvestors] %s 상세 조회 실패: %s", key, e)
        return {"available": False, "code": key, "note": NOTE,
                "notes": ["dataroma 상세 조회에 실패했습니다(네트워크·형식)."]}
    with _cache_lock:
        _detail_cache[key] = (now, payload)
    return payload
