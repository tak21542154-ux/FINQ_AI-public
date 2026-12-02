"""yahoo_quote.py — 미국주식/지수 근실시간 시세 (Yahoo Finance v8 chart, 무키·무크럼)

================================================================================
★ 실데이터 정책 (자본시장법 §178 준수) ★
- 소스: Yahoo Finance v8 chart 공개 엔드포인트 (API key·crumb 불필요).
    GET https://query1.finance.yahoo.com/v8/finance/chart/{SYMBOL}?interval=1m&range=1d
    헤더 User-Agent: Mozilla/5.0 필수.
- 응답 chart.result[0].meta 에서 regularMarketPrice / chartPreviousClose(또는 previousClose)
  / currency / regularMarketTime / marketState 를 사용.
- change_pct = (price - prev_close) / prev_close * 100.
- v7 /v7/finance/quote 는 401(crumb 필요) → 사용 금지. v8 chart 만 사용.
- 지수도 동일 엔드포인트: ^GSPC(S&P500)·^IXIC(나스닥)·^DJI(다우).

안전:
- 네트워크/파싱/차단(Render 데이터센터 IP 차단 가능) 등 어떤 실패도 예외를 던지지 않고 None 반환.
  호출부(market_dashboard)는 None 이면 조용히 FDR 일봉으로 폴백한다.
- 합성/가짜 데이터 생성 금지. 못 구하면 None.
- 짧은 TTL(15초) 메모리 캐시로 Render 콜드/레이트리밋 배려.
"""
from __future__ import annotations

import logging
import time
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

YAHOO_CHART_URL = "https://query1.finance.yahoo.com/v8/finance/chart/{symbol}"
_HEADERS = {"User-Agent": "Mozilla/5.0"}
_TIMEOUT = 8.0  # 초 — 대시보드 응답 지연 방지
_PARAMS = {"interval": "1m", "range": "1d"}

# 짧은 TTL 메모리 캐시 (심볼별). 실패(None) 도 캐시해 차단 시 반복 호출 억제.
_cache: Dict[str, tuple[float, Optional[Dict[str, Any]]]] = {}
_CACHE_TTL = 15.0  # 초


def _parse_chart(symbol: str, payload: Any) -> Optional[Dict[str, Any]]:
    """v8 chart 응답 → 표준 dict. 파싱 실패 시 None(예외 없음)."""
    try:
        result = payload["chart"]["result"][0]
        meta = result["meta"]
        price = meta.get("regularMarketPrice")
        prev = meta.get("chartPreviousClose")
        if prev is None:
            prev = meta.get("previousClose")
        if price is None or prev is None:
            return None
        price = float(price)
        prev = float(prev)
        change_pct = ((price - prev) / prev * 100) if prev else 0.0
        return {
            "symbol": symbol.upper(),
            "price": round(price, 2),
            "prev_close": round(prev, 2),
            "change_pct": round(change_pct, 2),
            "currency": meta.get("currency"),
            "ts": meta.get("regularMarketTime"),
            "market_state": meta.get("marketState"),
            "source": "yahoo",
        }
    except (KeyError, IndexError, TypeError, ValueError) as e:  # noqa: BLE001
        logger.debug("[yahoo_quote] 파싱 실패 %s: %s", symbol, e)
        return None


def fetch_us_quote(symbol: str) -> Optional[Dict[str, Any]]:
    """단일 심볼 근실시간 시세. 실패(네트워크/파싱/차단) 시 None(예외 없음).

    반환: {symbol, price, prev_close, change_pct, currency, ts, market_state, source:'yahoo'}
    """
    if not symbol or not str(symbol).strip():
        return None
    key = str(symbol).strip().upper()
    now = time.time()
    hit = _cache.get(key)
    if hit and (now - hit[0]) < _CACHE_TTL:
        return hit[1]

    result: Optional[Dict[str, Any]] = None
    try:
        import httpx  # 지연 import (cold start 회피)

        r = httpx.get(
            YAHOO_CHART_URL.format(symbol=key),
            params=_PARAMS,
            headers=_HEADERS,
            timeout=_TIMEOUT,
        )
        if r.status_code == 200:
            result = _parse_chart(key, r.json())
        else:
            logger.debug("[yahoo_quote] HTTP %s (%s)", r.status_code, key)
    except Exception as e:  # noqa: BLE001 — 어떤 실패도 조용히 None
        logger.debug("[yahoo_quote] 조회 실패 %s: %s", key, e)
        result = None

    _cache[key] = (now, result)
    return result


def fetch_us_quotes(symbols: List[str]) -> Dict[str, Dict[str, Any]]:
    """여러 심볼 배치 조회(순차·소량). 성공한 심볼만 {SYMBOL_UPPER: quote} 로 반환.

    실패 심볼은 결과에서 제외 → 호출부가 심볼 단위로 FDR 폴백 가능.
    """
    out: Dict[str, Dict[str, Any]] = {}
    for s in symbols or []:
        q = fetch_us_quote(s)
        if q is not None:
            out[q["symbol"]] = q
    return out
