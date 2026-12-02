"""economic_calendar.py — 미국·한국 주요 경제지표 일정(무료 공개 데이터).

★무엇을 하나★ 다음 7일(기본)의 지표 발표 일정을 모아, 중요도·예상/이전/실제
값과 KST 시각을 함께 싣는다. 촉매 판단(발표 전후 변동성)에 쓰는 것이 목적이다.

★출처★ TradingView 경제 캘린더 공개 JSON(`economic-calendar.tradingview.com`).
키가 필요 없고, `Origin: https://www.tradingview.com` 을 요구한다(2026-11 실측:
없으면 403). Investing.com 은 무료 공개 API 가 없고 HTML 파서를 붙이면 깨지기
쉬워 쓰지 않는다.

★지어내지 않는다(§178)★ 일정이 비면 `available: False` 와 사유만 싣는다.
`actual`/`forecast`/`previous` 는 받은 값 그대로 두고, 없으면 `None` 이다.
발표 전인데 실제값을 만들어 넣지 않는다.

★캐시★ 표본은 15분이면 충분하다(일정은 하루에 몇 번 바뀐다). 요청 경로는
`peek_calendar()` 로 네트워크 없이 마지막 스냅샷만 읽고, 없으면 빈 응답이다.
"""
from __future__ import annotations

import logging
import os
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo

import httpx

logger = logging.getLogger(__name__)

CAL_URL = "https://economic-calendar.tradingview.com/events"
_KST = ZoneInfo("Asia/Seoul")

_TIMEOUT = float(os.getenv("ECON_CAL_HTTP_TIMEOUT", "8"))
_CACHE_TTL = float(os.getenv("ECON_CAL_CACHE_SEC", "900"))
_PEEK_MAX_AGE = float(os.getenv("ECON_CAL_PEEK_MAX_AGE_SEC", "3600"))

_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
    ),
    "Accept": "application/json",
    "Origin": "https://www.tradingview.com",
    "Referer": "https://www.tradingview.com/",
}

# 중요도: 1 = 높음, 0 = 보통, -1 = 낮음(경매·수출검사 등 잡음) — 낮음은 버린다.
_IMPORTANCE_LABEL = {1: "high", 0: "medium", -1: "low"}

# 국가 코드 → 한글. 목록 밖은 코드 그대로 둔다(모르는 것을 지어내지 않는다).
_COUNTRY_KR = {"US": "미국", "KR": "한국", "EU": "유로존", "CN": "중국", "JP": "일본"}

_cache_lock = threading.Lock()
_cache: Optional[Dict[str, Any]] = None
_cache_at = 0.0


def reset_cache() -> None:
    """테스트용 캐시 초기화."""
    global _cache, _cache_at
    with _cache_lock:
        _cache = None
        _cache_at = 0.0


def _kst(iso_utc: str) -> str:
    """UTC ISO → KST 'MM-DD HH:MM'. 못 읽으면 빈 문자열."""
    try:
        dt = datetime.fromisoformat(iso_utc.replace("Z", "+00:00"))
    except (ValueError, AttributeError):
        return ""
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(_KST).strftime("%m-%d %H:%M")


def _num(value: Any) -> Optional[float]:
    """JSON 숫자/숫자 문자열 → float. 그 외 None."""
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        try:
            return float(value.replace(",", "").strip())
        except ValueError:
            return None
    return None


def _parse_event(raw: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """캘린더 원본 1건 → 표준 dict. 시각·제목이 없으면 None."""
    at = raw.get("date")
    title = raw.get("title") or raw.get("indicator")
    importance = raw.get("importance")
    if not isinstance(at, str) or not title:
        return None
    if importance not in (0, 1):  # -1(잡음) 및 미상은 버린다
        return None
    country = str(raw.get("country") or "").upper()
    return {
        "at": at,
        "kst": _kst(at),
        "country": country,
        "country_kr": _COUNTRY_KR.get(country, country),
        "title": str(title),
        "importance": int(importance),
        "level": _IMPORTANCE_LABEL[int(importance)],
        "period": raw.get("period"),
        "unit": raw.get("unit"),
        "actual": raw.get("actual"),
        "forecast": raw.get("forecast"),
        "previous": raw.get("previous"),
        "ticker": raw.get("ticker"),
    }


def _window(days_ahead: int) -> Tuple[str, str]:
    now = datetime.now(timezone.utc)
    start = (now - timedelta(hours=6)).replace(microsecond=0)
    end = (now + timedelta(days=days_ahead)).replace(microsecond=0)
    fmt = "%Y-%m-%dT%H:%M:%S.000Z"
    return start.strftime(fmt), end.strftime(fmt)


def _fetch_events(days_ahead: int) -> List[Dict[str, Any]]:
    start, end = _window(days_ahead)
    r = httpx.get(
        CAL_URL,
        params={"from": start, "to": end, "countries": "US,KR"},
        headers=_HEADERS,
        timeout=_TIMEOUT,
    )
    r.raise_for_status()
    payload = r.json()
    rows = payload.get("result") if isinstance(payload, dict) else None
    if not isinstance(rows, list):
        raise ValueError("예상 밖 응답 형식")
    out = [ev for ev in (_parse_event(x) for x in rows if isinstance(x, dict)) if ev]
    out.sort(key=lambda e: e["at"])
    return out


def _summarize(events: List[Dict[str, Any]], days_ahead: int) -> Dict[str, Any]:
    """이벤트 목록 → 응답. 다가오는 고중요도 일정과 위험 수준을 함께 낸다."""
    now = datetime.now(timezone.utc)
    high = [e for e in events if e["importance"] == 1]
    upcoming = []
    for e in high:
        try:
            dt = datetime.fromisoformat(e["at"].replace("Z", "+00:00"))
        except ValueError:
            continue
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        hours = (dt - now).total_seconds() / 3600.0
        if hours < 0:
            continue
        upcoming.append({**e, "hours_until": round(hours, 1)})
    upcoming.sort(key=lambda e: e["hours_until"])
    within_24 = [e for e in upcoming if e["hours_until"] <= 24]
    within_72 = [e for e in upcoming if e["hours_until"] <= 72]
    level = "high" if within_24 else ("medium" if within_72 else "none")
    return {
        "available": bool(events),
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source": "tradingview",
        "window_days": days_ahead,
        "level": level,
        "next": upcoming[:6],
        "counts": {
            "total": len(events),
            "high": len(high),
            "high_within_24h": len(within_24),
            "high_within_72h": len(within_72),
        },
        "events": events,
        "notes": [] if events else [f"다음 {days_ahead}일 일정을 받지 못했습니다(네트워크·형식)."],
    }


def get_calendar(force: bool = False, days_ahead: int = 7) -> Dict[str, Any]:
    """일정 스냅샷(15분 캐시). 실패 시 마지막 캐시, 그것도 없으면 빈 응답."""
    global _cache, _cache_at
    now = time.time()
    with _cache_lock:
        if not force and _cache is not None and (now - _cache_at) < _CACHE_TTL:
            return _cache
    try:
        payload = _summarize(_fetch_events(days_ahead), days_ahead)
    except Exception as e:  # noqa: BLE001 — 실패는 조용히 '없음'으로(가짜 일정 금지)
        logger.info("[econ-cal] 일정 조회 실패: %s", e)
        with _cache_lock:
            return _cache or {
                "available": False,
                "generated_at": datetime.now(timezone.utc).isoformat(),
                "source": "tradingview",
                "window_days": days_ahead,
                "level": "none",
                "next": [],
                "counts": {"total": 0, "high": 0, "high_within_24h": 0, "high_within_72h": 0},
                "events": [],
                "notes": ["일정을 불러오지 못했습니다(네트워크·형식). 재시도 시 다시 조회합니다."],
            }
    with _cache_lock:
        _cache, _cache_at = payload, now
    return payload


async def get_calendar_async(force: bool = False, days_ahead: int = 7) -> Dict[str, Any]:
    """요청 경로용 — sync 조회를 스레드로 넘겨 이벤트 루프를 막지 않는다."""
    import asyncio

    return await asyncio.to_thread(get_calendar, force, days_ahead)


def peek_calendar(max_age_sec: float = _PEEK_MAX_AGE) -> Optional[Dict[str, Any]]:
    """캐시된 스냅샷만 읽는다(네트워크 없음). 없거나 낡으면 None."""
    global _cache
    with _cache_lock:
        if _cache is None:
            return None
        if (time.time() - _cache_at) > max_age_sec:
            return None
        if not _cache.get("available"):
            return None
        return {**_cache, "age_sec": round(time.time() - _cache_at, 1)}


def high_impact_sentence(payload: Dict[str, Any], *, for_prompt: bool = False) -> str:
    """다가오는 고중요도 일정을 **사실 문장**으로. 없으면 빈 문자열."""
    nexts = (payload or {}).get("next") or []
    if not nexts:
        return ""
    items = [
        f"{e['title']}({e['kst']}{'' if e.get('country_kr') in (None, '미국') else ' ' + str(e['country_kr'])})"
        for e in nexts[:3]
    ]
    head = f"3일 내 주요 지표 발표가 {len(nexts[:3])}건"
    tail = "예정입니다." if for_prompt else "예정이었습니다."
    return f"{head}({', '.join(items)}) {tail}"


def event_risk(payload: Dict[str, Any]) -> Dict[str, Any]:
    """신호 목록에 붙일 요약 — 게이트를 바꾸지 않고 참고 문구만 만든다."""
    if not payload or not payload.get("available"):
        return {}
    return {
        "level": payload.get("level", "none"),
        "counts": payload.get("counts", {}),
        "next": payload.get("next", [])[:2],
    }
