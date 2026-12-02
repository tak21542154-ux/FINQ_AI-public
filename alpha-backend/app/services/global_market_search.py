"""글로벌 현물·선물 종목 검색 (랜딩 조건 확인용).

왜 필요한가
  랜딩이 국내주식·해외주식·코인은 전 종목으로 열렸는데, 글로벌 현물·선물만
  BTCUSDT 하나였다. 5자산군을 내세우면서 한 자산군만 종목이 하나면 확인이 되지 않는다.

설계 원칙
  · ★한 곳만 믿지 않는다★ 거래소마다 막는 지역·IP 대역이 다르다. 시세 조달에서 이미
    겪었듯(바이낸스는 국내 브라우저와 클라우드 IP를 모두 막는다) 목록도 폴백이 필요하다.
    바이낸스 퍼블릭데이터 → 바이빗 → OKX 순으로 시도해 **먼저 되는 곳**을 쓴다.
  · ★심볼 표기를 하나로 맞춘다★ 시세 조달부(`_fetch_global`)가 `BTCUSDT` 형태를 받으므로
    OKX 의 `BTC-USDT-SWAP` 같은 표기는 그 형태로 바꿔 담는다.
  · 목록을 못 가져오면 빈 결과 + 사유. 실패는 캐시하지 않는다(§178).
  · USDT 짝만 — 다른 정산통화는 시세 경로·자릿수가 달라 섞으면 안 된다.
"""
from __future__ import annotations

import json
import logging
import re
import threading
import time
import urllib.request
from typing import Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)

_TTL_SEC = 12 * 3600
_TIMEOUT_SEC = 10
_SYM_RE = re.compile(r"^[A-Z0-9]{2,20}USDT$")

# (이름, URL, 파서키, 선물여부)
_SPOT_SOURCES = (
    ("바이낸스 퍼블릭데이터", "https://data-api.binance.vision/api/v3/exchangeInfo", "binance"),
    ("바이빗", "https://api.bybit.com/v5/market/instruments-info?category=spot&limit=1000", "bybit"),
    ("OKX", "https://www.okx.com/api/v5/public/instruments?instType=SPOT", "okx"),
)
_FUT_SOURCES = (
    ("바이빗", "https://api.bybit.com/v5/market/instruments-info?category=linear&limit=1000", "bybit"),
    ("OKX", "https://www.okx.com/api/v5/public/instruments?instType=SWAP", "okx"),
)

_cache: Dict[str, Tuple[float, List[str]]] = {}
_lock = threading.Lock()


def _parse(kind: str, data) -> List[str]:
    """어떤 소스든 ``BTCUSDT`` 형태의 심볼 목록으로 맞춘다."""
    out: List[str] = []
    try:
        if kind == "binance":
            for s in data.get("symbols") or []:
                if s.get("quoteAsset") == "USDT" and s.get("status") == "TRADING":
                    out.append(str(s.get("symbol", "")).upper())
        elif kind == "bybit":
            for s in (data.get("result") or {}).get("list") or []:
                sym = str(s.get("symbol", "")).upper()
                status = str(s.get("status", "")).lower()
                if sym.endswith("USDT") and (not status or status == "trading"):
                    out.append(sym)
        elif kind == "okx":
            for s in data.get("data") or []:
                inst = str(s.get("instId", "")).upper()
                if str(s.get("state", "live")).lower() != "live":
                    continue
                # BTC-USDT / BTC-USDT-SWAP → BTCUSDT
                parts = inst.split("-")
                if len(parts) >= 2 and parts[1] == "USDT":
                    out.append(parts[0] + "USDT")
    except Exception:  # noqa: BLE001 — 형태가 바뀐 경우
        return []
    return [s for s in dict.fromkeys(out) if _SYM_RE.match(s)]


def _load(futures: bool) -> List[str]:
    key = "fut" if futures else "spot"
    now = time.time()
    hit = _cache.get(key)
    if hit and (now - hit[0]) < _TTL_SEC and hit[1]:
        return hit[1]

    for name, url, kind in (_FUT_SOURCES if futures else _SPOT_SOURCES):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=_TIMEOUT_SEC) as r:
                rows = _parse(kind, json.load(r))
        except Exception as e:  # noqa: BLE001
            logger.debug("[global_search] %s 목록 실패(%s): %s", name, key, e)
            continue
        if rows:
            logger.info("[global_search] %s 목록 채택 (%s, %d종)", name, key, len(rows))
            with _lock:
                _cache[key] = (now, rows)
            return rows

    logger.warning("[global_search] 글로벌 %s 목록을 어디서도 못 가져왔다", key)
    return []


def warm_up() -> None:
    """백그라운드로 현물·선물 목록을 미리 받아 둔다. 실패해도 아무 일 없다."""
    def _run() -> None:
        _load(False)
        _load(True)
    threading.Thread(target=_run, name="warm-global-markets", daemon=True).start()


def search(query: str, limit: int = 30) -> dict:
    """심볼로 검색. 현물·선물 목록을 합쳐 각각 따로 항목을 만든다.

    Returns:
        {"items": [{"code","name","market","futures"}], "available": bool, "reason": str}
        ``market`` 은 "글로벌 현물" / "글로벌 선물".
    """
    spot, fut = _load(False), _load(True)
    if not spot and not fut:
        return {"items": [], "available": False,
                "reason": "글로벌 종목 목록을 준비하고 있습니다 — 잠시 후 다시 검색해 주세요."}

    q = (query or "").strip().upper()
    if not q:
        return {"items": [], "available": True, "reason": ""}
    base = q[:-4] if q.endswith("USDT") else q

    def _pick(rows: List[str], label: str, is_fut: bool):
        got = []
        for sym in rows:
            b = sym[:-4]
            if b == base:
                rank = 0
            elif b.startswith(base):
                rank = 1
            else:
                continue
            got.append((rank, len(b), {"code": sym, "name": b + " " + label,
                                       "market": label, "futures": is_fut}))
        return got

    scored = _pick(spot, "글로벌 현물", False) + _pick(fut, "글로벌 선물", True)
    scored.sort(key=lambda t: (t[0], t[1], t[2]["code"], t[2]["futures"]))
    items = [t[2] for t in scored[:limit]]
    return {"items": items, "available": True,
            "reason": "" if items else "검색 결과가 없습니다."}


def has_symbol(symbol: str, futures: bool) -> bool:
    """그 심볼이 목록에 있는가. 목록을 못 가져왔으면 ``False`` — 호출부가 '확인 불가' 로 나눈다."""
    return symbol.upper() in set(_load(futures))


def listing_ready(futures: bool) -> bool:
    return bool(_load(futures))


def resolve_name(symbol: str, futures: bool) -> Optional[str]:
    if not has_symbol(symbol, futures):
        return None
    return symbol.upper()[:-4] + (" 글로벌 선물" if futures else " 글로벌 현물")
