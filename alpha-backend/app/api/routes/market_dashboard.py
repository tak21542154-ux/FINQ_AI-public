"""market_dashboard.py — 투자분석 대시보드 집계 API + 초보자 그래프 가이드
================================================================================
코인·주식 실시간 분석 대시보드용 백엔드 (자체 구현, 남의 사이트/코드 복제 아님).

★ 실데이터 정책 (자본시장법 §178 준수) ★
- 코인: 업비트 공개 REST(https://api.upbit.com) — 무키·무인증.
- 국내주식/지수: FinanceDataReader(무료·무키, 클라우드 안전) — market.py 와 동일 소스 재사용.
- 환율: FDR 'USD/KRW' 우선, 실패 시 fx_rate 서비스(get_usd_krw) 값.
- 미국주식/지수: Yahoo Finance v8 chart(무키·무크럼) 근실시간 우선 → 실패 시 FDR 일봉 폴백.
  장중이면 "실시간 근사(Yahoo)", 장마감/폴백이면 "장마감·일봉 기준" 으로 notice 정직 구분(§178).
- 어떤 경우에도 합성/가짜 데이터 생성 금지. 못 구하면 빈값/빈배열 + notice(사유).

캐시:
- overview/movers 는 짧은 TTL 메모리 캐시로 외부 API 레이트리밋 배려.

가이드(/api/guide/graph):
- 우리가 직접 쓴 초보자 교육 콘텐츠(원본). '자동매매' 등 금지어·수익보장·투자권유 없음,
  "참고 교육용 · 투자판단은 본인 책임" 톤 유지.
"""
from __future__ import annotations

import asyncio
import logging
import os
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import httpx
from fastapi import APIRouter, Depends, Query

from app.ai.fdr_budget import map_with_fdr_budget, with_fdr_budget
from app.api.deps import get_current_user
from app.models.models import User
from app.services.yahoo_quote import fetch_us_quote, fetch_us_quotes
from app.services.market_regime import get_regime_async, peek_regime
from app.services.economic_calendar import get_calendar_async, peek_calendar
from app.services.superinvestors import get_index_async, holders_of, manager_detail
from app.services.fundamentals import get_fundamentals_async

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/market", tags=["시장 대시보드"])
guide_router = APIRouter(prefix="/api/guide", tags=["초보자 가이드"])

# ── FDR 예산 ─────────────────────────────────────────────────────────────────
#   ★왜★ 이 모듈의 FDR 호출 네 자리에는 타임아웃이 **한 곳도 없었다.** FDR 이 감싸는
#   소스가 TCP 연결만 받고 답을 멈추면 `fdr.DataReader()` 는 **영영** 돌아오지 않는다
#   (`app/services/price_history.py` 머리말의 2026-08-08 실장애와 같은 꼴).
#   이 라우터의 세 경로(`/overview`·`/movers`·`/quote`)는 PC 앱 투자분석 화면이
#   부르는 자리라, 멎으면 고객 화면이 «불러오는 중» 에서 낫지 않고 그런 요청이
#   쌓이면 FastAPI 스레드풀이 말라 **주문·잔고를 포함한 백엔드 전체**가 답을 멈춘다.
#   `0` 이면 안전장치를 끄고 종전 그대로 그 자리에서 부른다.
FDR_TIMEOUT_SEC = float(os.environ.get("DASHBOARD_FDR_TIMEOUT_SEC", "8"))
# 여러 종목을 한 번에 받을 때의 «전체» 예산(개당이 아니다).
FDR_BATCH_TIMEOUT_SEC = float(os.environ.get("DASHBOARD_FDR_BATCH_TIMEOUT_SEC", "12"))
# ★풀은 이 라우터 전용이다★ 멎은 대시보드 조회가 스크린샷 제안(`ai`)·시세
#   화면(`market.py`)의 예산까지 먹으면 안 된다.
_FDR_POOL = "dashboard"

UPBIT_TICKER_URL = "https://api.upbit.com/v1/ticker"
UPBIT_MARKET_ALL_URL = "https://api.upbit.com/v1/market/all"

# overview 에 노출할 주요 코인(업비트 KRW 마켓) — 이름은 crypto.COIN_META 재사용.
_OVERVIEW_COINS = ["BTC", "ETH", "XRP", "SOL"]
# movers 계산 대상 코인 유니버스(업비트 KRW 마켓).
# ※ 업비트 /v1/ticker 는 유효하지 않은 마켓이 하나라도 섞이면 요청 전체를 404 로 실패시킨다.
#   과거 MATIC(→POL 리네이밍)·LTC(KRW 상장폐지)가 섞여 코인 등락 리스트가 통째로 빈값이 된 적 있음.
#   아래 유니버스는 현재 유효 심볼로 유지하되, _fetch_upbit_raw 가 실제 유효 마켓으로 한 번 더 필터링한다.
_MOVERS_COIN_UNIVERSE = [
    "BTC", "ETH", "XRP", "SOL", "DOGE", "ADA", "AVAX", "DOT",
    "POL", "LINK", "TRX", "ATOM", "SUI", "BCH", "ETC",
]
# movers 계산 대상 국내주식 유니버스 — market._STOCK_NAMES 재사용.
_INDEX_META = [("KS11", "코스피"), ("KQ11", "코스닥")]
# 미국 지수 프록시 — S&P500 / 나스닥 종합. (FDR 심볼, 표시명)
_US_INDEX_META = [("US500", "S&P500"), ("IXIC", "나스닥")]
# 미국 지수 FDR 심볼 → Yahoo v8 chart 심볼 매핑(실시간 우선).
_US_INDEX_YAHOO = {"US500": "^GSPC", "IXIC": "^IXIC"}
# 미국 대형주 바스켓(FDR 일봉·지연) — 대시보드 개요/movers/quote 공통.
_US_STOCK_NAMES: Dict[str, str] = {
    "AAPL": "애플", "MSFT": "마이크로소프트", "NVDA": "엔비디아",
    "TSLA": "테슬라", "GOOGL": "알파벳", "AMZN": "아마존", "META": "메타",
}
_US_OVERVIEW_STOCKS = ["AAPL", "MSFT", "NVDA", "TSLA"]
# 미국주식은 FDR 폴백 시 일봉만 제공 → 실시간 아님을 정직 표기(§178).
_US_DELAY_NOTICE = "미국주식·지수는 일봉 종가 기준(실시간 아님, Yahoo 연결 실패 폴백)."
# Yahoo 근실시간 성공 시 정직 표기 — 장중/장마감 구분(§178).
_US_LIVE_NOTICE = "미국주식·지수는 실시간 근사(Yahoo Finance). 참고 정보이며 투자판단은 본인 책임."
_US_CLOSED_NOTICE = "미국주식·지수는 장마감 최근가 기준(Yahoo Finance). 참고 정보이며 투자판단은 본인 책임."
# Yahoo marketState 중 '거래 진행(장중/프리·애프터)' 로 보는 값 → 실시간 근사.
_YAHOO_LIVE_STATES = {"REGULAR", "PRE", "POST", "PREPRE", "POSTPOST"}


def _yahoo_live(state: Any) -> bool:
    """marketState 가 거래 진행 상태면 True(실시간 근사), CLOSED/None 이면 False."""
    return str(state or "").upper() in _YAHOO_LIVE_STATES


def _us_market_notice(any_yahoo: bool, any_live: bool, has_data: bool) -> str:
    """미국 시세 notice 정직 산출: 실시간 근사 / 장마감 최근가 / 일봉·지연 / 미연결."""
    if not has_data:
        return "미국 지수/주식 데이터 연결 안 됨"
    if any_live:
        return _US_LIVE_NOTICE
    if any_yahoo:
        return _US_CLOSED_NOTICE
    return _US_DELAY_NOTICE  # 전부 FDR 폴백(일봉)

# ── 짧은 TTL 메모리 캐시 ────────────────────────────────────────────────────────
_cache: Dict[str, tuple[float, Any]] = {}
_OVERVIEW_TTL = 15.0   # 초
_MOVERS_TTL = 20.0     # 초


def _cached(key: str, ttl: float, producer):
    now = time.time()
    hit = _cache.get(key)
    if hit and (now - hit[0]) < ttl:
        return hit[1]
    val = producer()
    _cache[key] = (now, val)
    return val


def _coin_name(symbol: str) -> str:
    try:
        from app.api.routes.crypto import COIN_META
        return COIN_META.get(symbol, symbol)
    except Exception:
        return symbol


def _stock_name(code: str) -> str:
    try:
        from app.api.routes.market import _STOCK_NAMES
        return _STOCK_NAMES.get(code, code)
    except Exception:
        return code


def _fdr():
    import FinanceDataReader as fdr  # 지연 import (cold start 회피)
    return fdr


# ── 외부 데이터 조회 헬퍼 (테스트는 이 함수들을 목킹) ─────────────────────────────

def _valid_krw_symbols() -> set:
    """업비트 KRW 마켓 유효 심볼 집합(예: {"BTC","ETH",...}). 1시간 캐시.
    실패 시 빈 집합 → 호출측은 필터링을 건너뛴다(기존 동작 유지)."""
    def _load() -> set:
        try:
            r = httpx.get(UPBIT_MARKET_ALL_URL, params={"isDetails": "false"}, timeout=5.0)
            if r.status_code == 200:
                data = r.json()
                if isinstance(data, list):
                    return {
                        m["market"][4:]
                        for m in data
                        if isinstance(m, dict) and str(m.get("market", "")).startswith("KRW-")
                    }
        except Exception as e:  # noqa: BLE001
            logger.debug("[market_dashboard] 업비트 마켓목록 조회 실패: %s", e)
        return set()
    return _cached("upbit:valid_krw", 3600.0, _load)


def _fetch_upbit_raw(symbols: List[str]) -> List[Dict[str, Any]]:
    """업비트 공개 ticker 조회. 실패 시 빈 리스트(가짜 생성 금지).

    업비트 /v1/ticker 는 유효하지 않은 마켓이 하나라도 있으면 요청 전체를 404 로 실패시킨다.
    → 상장폐지/리네이밍(예: MATIC→POL, LTC 폐지)된 심볼 하나가 목록 전체를 빈값으로 만든다.
    이를 막기 위해 실제 유효 KRW 마켓으로 먼저 필터링한다(마켓목록 조회 실패 시엔 원본 그대로).
    """
    if not symbols:
        return []
    valid = _valid_krw_symbols()
    if valid:
        filtered = [s for s in symbols if s in valid]
        symbols = filtered if filtered else symbols  # 전부 걸러지면(이상상황) 원본으로 폴백
    markets = ",".join(f"KRW-{s}" for s in symbols)
    try:
        r = httpx.get(UPBIT_TICKER_URL, params={"markets": markets}, timeout=5.0)
        if r.status_code == 200:
            data = r.json()
            return data if isinstance(data, list) else []
    except Exception as e:  # noqa: BLE001
        logger.debug("[market_dashboard] 업비트 조회 실패: %s", e)
    return []


def _recent_closes(df):
    """FDR 일봉에서 `Close` 가 있는 마지막 2행. 결측(NaN) 행을 건너뛴다.

    ★실측(2026-10-22)★ FDR 가 휴장·미확정일 행을 통째로 NaN 으로 돌려준다
    (AAPL·USD/KRW 의 10-21 행). 그대로 `tail(2)` 하면 전일 종가가 NaN 이라
    `change_pct` 가 NaN 이 되고, 그 값이 응답에 실리면 JSON 직렬화가 터져
    `/api/market/overview` 가 500 이 된다(Yahoo 가 실패해 FDR 폴백으로 갈 때).
    """
    if df is None:
        return None
    return df.dropna(subset=["Close"]).tail(2)


def _fetch_indices() -> List[Dict[str, Any]]:
    """KOSPI/KOSDAQ 지수 실데이터(FDR). 실패 항목은 제외."""
    out: List[Dict[str, Any]] = []
    try:
        fdr = _fdr()
    except Exception as e:  # noqa: BLE001
        logger.debug("[market_dashboard] FDR import 실패: %s", e)
        return out
    frames = map_with_fdr_budget(
        lambda sym: _recent_closes(fdr.DataReader(sym)),
        [sym for sym, _ in _INDEX_META],
        timeout=FDR_BATCH_TIMEOUT_SEC, pool=_FDR_POOL,
    )
    for (symbol, name), df in zip(_INDEX_META, frames):
        try:
            if df is None or len(df) == 0:
                continue
            last = df.iloc[-1]
            prev = float(df.iloc[-2]["Close"]) if len(df) >= 2 else float(last["Close"])
            value = float(last["Close"])
            pct = ((value - prev) / prev * 100) if prev else 0.0
            out.append({
                "symbol": symbol, "name": name,
                "value": round(value, 2), "change_pct": round(pct, 2),
            })
        except Exception as e:  # noqa: BLE001
            logger.debug("[market_dashboard] 지수 조회 실패 %s: %s", symbol, e)
            continue
    return out


def _fetch_fx() -> List[Dict[str, Any]]:
    """원/달러 환율. FDR 'USD/KRW'(전일대비 계산 가능) 우선, 실패 시 fx_rate 서비스 값(change 미상).

    ★`source` 를 함께 싣는다(§178 · 2026-09-04 조각 ㋿¹⁰²)★
    2번 갈래의 `fx_rate` 는 못 구하면 상수 1,350 을 돌려주는데, 그 값이 실측 시세와
    같은 모양으로 나가면 화면이 「원/달러 1,350.00」을 시세처럼 찍는다. 어느 갈래에서
    온 값인지 그대로 적어 보낸다 — `live`(FDR/API 실측) · `cache` · `env` · `fallback`(상수).
    미국지수·미국주식이 이미 같은 이름의 키를 쓴다(어휘를 새로 만들지 않는다).
    """
    # 1) FDR — 전일 종가로 change_pct 계산 가능(실측치)
    try:
        fdr = _fdr()
        df = with_fdr_budget(lambda: _recent_closes(fdr.DataReader("USD/KRW")),
                             timeout=FDR_TIMEOUT_SEC, pool=_FDR_POOL)
        if df is not None and len(df) > 0:
            last = float(df.iloc[-1]["Close"])
            prev = float(df.iloc[-2]["Close"]) if len(df) >= 2 else last
            pct = ((last - prev) / prev * 100) if prev else 0.0
            return [{"name": "원/달러", "value": round(last, 2),
                     "change_pct": round(pct, 2), "source": "live"}]
    except Exception as e:  # noqa: BLE001
        logger.debug("[market_dashboard] FDR 환율 실패: %s", e)
    # 2) fx_rate 서비스 폴백 — 값만, 전일대비는 미상(None). 출처는 그 서비스가 말해 준다.
    try:
        from app.services.fx_rate import get_usd_krw_with_source
        v, src = get_usd_krw_with_source()
        return [{"name": "원/달러", "value": round(float(v), 2),
                 "change_pct": None, "source": src}]
    except Exception as e:  # noqa: BLE001
        logger.debug("[market_dashboard] fx_rate 폴백 실패: %s", e)
    return []


def _fetch_stock_quotes(symbols: List[str], name_fn=None) -> List[Dict[str, Any]]:
    """주식 현재가/전일대비/거래량(FDR 일봉). 국내·미국 공통. 실패 항목은 제외.

    name_fn: 심볼 → 표시명 해석기(미지정 시 국내 _stock_name).
    """
    resolve = name_fn or _stock_name
    out: List[Dict[str, Any]] = []
    try:
        fdr = _fdr()
    except Exception as e:  # noqa: BLE001
        logger.debug("[market_dashboard] FDR import 실패: %s", e)
        return out
    frames = map_with_fdr_budget(
        lambda c: _recent_closes(fdr.DataReader(c)), list(symbols),
        timeout=FDR_BATCH_TIMEOUT_SEC, pool=_FDR_POOL,
    )
    for code, df in zip(symbols, frames):
        try:
            if df is None or len(df) == 0:
                continue
            last = df.iloc[-1]
            prev = float(df.iloc[-2]["Close"]) if len(df) >= 2 else float(last["Close"])
            price = float(last["Close"])
            pct = ((price - prev) / prev * 100) if prev else 0.0
            vol = 0
            if "Volume" in df.columns and last["Volume"] == last["Volume"]:  # NaN 체크
                vol = int(last["Volume"])
            out.append({
                "symbol": code, "name": resolve(code),
                "price": round(price, 2), "change_pct": round(pct, 2), "volume": vol,
            })
        except Exception as e:  # noqa: BLE001
            logger.debug("[market_dashboard] 주식 조회 실패 %s: %s", code, e)
            continue
    return out


def _us_stock_name(code: str) -> str:
    return _US_STOCK_NAMES.get(code.upper(), code.upper())


def _fetch_us_indices(meta: Optional[List[tuple]] = None) -> List[Dict[str, Any]]:
    """미국 지수(S&P500/나스닥) FDR 일봉·지연. 실패 항목은 제외.

    meta 미지정 시 전체(_US_INDEX_META). Yahoo 폴백에서 실패한 지수만 넘겨 재조회.
    """
    out: List[Dict[str, Any]] = []
    try:
        fdr = _fdr()
    except Exception as e:  # noqa: BLE001
        logger.debug("[market_dashboard] FDR import 실패: %s", e)
        return out
    target = meta if meta is not None else _US_INDEX_META
    frames = map_with_fdr_budget(
        lambda sym: _recent_closes(fdr.DataReader(sym)), [sym for sym, _ in target],
        timeout=FDR_BATCH_TIMEOUT_SEC, pool=_FDR_POOL,
    )
    for (symbol, name), df in zip(target, frames):
        try:
            if df is None or len(df) == 0:
                continue
            last = df.iloc[-1]
            prev = float(df.iloc[-2]["Close"]) if len(df) >= 2 else float(last["Close"])
            value = float(last["Close"])
            pct = ((value - prev) / prev * 100) if prev else 0.0
            out.append({
                "symbol": symbol, "name": name,
                "value": round(value, 2), "change_pct": round(pct, 2),
            })
        except Exception as e:  # noqa: BLE001
            logger.debug("[market_dashboard] 미국지수 조회 실패 %s: %s", symbol, e)
            continue
    return out


# ── 미국주식/지수: Yahoo 근실시간 우선 → 실패 심볼만 FDR 폴백 ──────────────────────

def _us_stocks_live(symbols: List[str]) -> tuple[List[Dict[str, Any]], bool, bool]:
    """미국주식 Yahoo 배치 우선, 실패 심볼은 FDR 일봉 폴백.

    반환: (items, any_yahoo, any_live)
      - items: [{symbol,name,price,change_pct,volume,source,market_state?}]
      - any_yahoo: Yahoo 로 받은 항목이 하나라도 있으면 True
      - any_live:  그 중 marketState 가 거래 진행(장중/프리·애프터)이면 True
    """
    codes = [str(s).strip().upper() for s in symbols if str(s).strip()]
    yq = fetch_us_quotes(codes)
    items: List[Dict[str, Any]] = []
    missing: List[str] = []
    any_yahoo = False
    any_live = False
    for code in codes:
        q = yq.get(code)
        if q is not None:
            any_yahoo = True
            if _yahoo_live(q.get("market_state")):
                any_live = True
            items.append({
                "symbol": code, "name": _us_stock_name(code),
                "price": q["price"], "change_pct": q["change_pct"], "volume": 0,
                "source": "yahoo", "market_state": q.get("market_state"),
            })
        else:
            missing.append(code)
    if missing:
        for f in _fetch_stock_quotes(missing, name_fn=_us_stock_name):
            f.setdefault("source", "fdr_daily")
            items.append(f)
    return items, any_yahoo, any_live


def _us_indices_live() -> tuple[List[Dict[str, Any]], bool, bool]:
    """미국 지수 Yahoo(^GSPC/^IXIC) 우선, 실패 지수만 FDR 일봉 폴백.

    반환: (items[{symbol,name,value,change_pct,source,market_state?}], any_yahoo, any_live)
    """
    ysym_by_fdr = _US_INDEX_YAHOO
    yq = fetch_us_quotes(list(ysym_by_fdr.values()))
    items: List[Dict[str, Any]] = []
    missing_meta: List[tuple] = []
    any_yahoo = False
    any_live = False
    for symbol, name in _US_INDEX_META:
        ysym = ysym_by_fdr.get(symbol)
        q = yq.get(ysym.upper()) if ysym else None
        if q is not None:
            any_yahoo = True
            if _yahoo_live(q.get("market_state")):
                any_live = True
            items.append({
                "symbol": symbol, "name": name,
                "value": q["price"], "change_pct": q["change_pct"],
                "source": "yahoo", "market_state": q.get("market_state"),
            })
        else:
            missing_meta.append((symbol, name))
    if missing_meta:
        for f in _fetch_us_indices(missing_meta):
            f.setdefault("source", "fdr_daily")
            items.append(f)
    return items, any_yahoo, any_live


def _map_coin_ticker(item: Dict[str, Any]) -> Dict[str, Any]:
    symbol = str(item.get("market", "")).replace("KRW-", "")
    return {
        "symbol": symbol,
        "name": _coin_name(symbol),
        "price": float(item.get("trade_price", 0) or 0),
        "change_pct": round(float(item.get("signed_change_rate", 0) or 0) * 100, 2),
        "volume": float(item.get("acc_trade_price_24h", 0) or 0),
    }


# ── /api/market/overview ────────────────────────────────────────────────────────

@router.get("/overview", summary="시장 개요 — 지수·주요코인·환율 집계")
def market_overview(current_user: User = Depends(get_current_user)):
    """코스피/코스닥·미국지수 + 주요코인(업비트) + 미국 대표주 + 원/달러 환율 집계.

    응답: {indices:[{symbol,name,value,change_pct}],          # 국내(코스피/코스닥)
           us_indices:[{symbol,name,value,change_pct}],       # 미국(S&P500/나스닥, 일봉·지연)
           coins:[{symbol,name,price,change_pct}],            # 업비트 실시간
           us_stocks:[{symbol,name,price,change_pct}],        # 미국 대표주(일봉·지연)
           fx:[{name,value,change_pct}], updated_at, notice}
    코인·국내주식·미국주식 3종 카테고리. 못 구하는 항목은 빈배열(가짜 금지).
    미국주식/지수는 우리 무료 소스가 일봉만 제공 → notice 로 '일봉·지연' 정직 표기(§178).
    15초 TTL 캐시.
    """
    def build() -> Dict[str, Any]:
        indices = _fetch_indices()
        us_idx_items, idx_yahoo, idx_live = _us_indices_live()
        us_indices = [
            {"symbol": q["symbol"], "name": q["name"],
             "value": q["value"], "change_pct": q["change_pct"],
             "source": q.get("source")}
            for q in us_idx_items
        ]
        raw = _fetch_upbit_raw(_OVERVIEW_COINS)
        coins = [
            {"symbol": c["symbol"], "name": c["name"],
             "price": c["price"], "change_pct": c["change_pct"]}
            for c in (_map_coin_ticker(i) for i in raw)
        ]
        us_stk_items, stk_yahoo, stk_live = _us_stocks_live(_US_OVERVIEW_STOCKS)
        us_stocks = [
            {"symbol": q["symbol"], "name": q["name"],
             "price": q["price"], "change_pct": q["change_pct"],
             "source": q.get("source")}
            for q in us_stk_items
        ]
        fx = _fetch_fx()
        notices: List[str] = []
        if not indices:
            notices.append("국내지수 데이터 연결 안 됨 (코스피/코스닥)")
        if not coins:
            notices.append("코인 시세 연결 안 됨 (업비트)")
        if not fx:
            notices.append("환율 데이터 연결 안 됨 (원/달러)")
        notices.append(_us_market_notice(
            idx_yahoo or stk_yahoo, idx_live or stk_live,
            bool(us_indices or us_stocks),
        ))
        return {
            "indices": indices,
            "us_indices": us_indices,
            "coins": coins,
            "us_stocks": us_stocks,
            "fx": fx,
            # ★시간대를 실어 보낸다(2026-09-24)★ 종전은 `datetime.now()` 라 offset 이
            # 없는 문자열이었다. 이 컨테이너는 TZ 를 안 걸어 UTC 인데(`Dockerfile` —
            # `python:3.11-slim` 기본), 받는 쪽 JS 는 offset 없는 ISO 를 **자기 로컬**로
            # 읽는다. 그래서 KST PC 에서 13:38 에 받은 시세가 「04:38 기준」으로 떴다.
            # 이 파일이 이미 쓰는 어휘가 아니라 코드베이스 다른 라우트들이 쓰는
            # `datetime.now(timezone.utc)` 그대로다(`transfers.py:167` 등).
            "updated_at": datetime.now(timezone.utc).isoformat(),
            "notice": " / ".join(notices),
        }

    payload = _cached("overview", _OVERVIEW_TTL, build)
    # ★국면은 캐시 밖에서 붙인다★ overview 본문은 20~30초 캐시지만 국면 스냅샷은
    #   백그라운드 루프가 5분마다 갱신한다 — 묶어 캐시하면 국면이 더 낡는다.
    #   스냅샷이 없으면 키를 넣지 않는다(화면이 빈 값을 그리지 않게).
    regime = peek_regime()
    if regime:
        payload = {**payload, "regime": regime}
    # 경제지표 일정도 같은 이유로 캐시 밖에서 붙인다(백그라운드 캐시만 읽음).
    calendar = peek_calendar()
    if calendar:
        payload = {**payload, "calendar": calendar}
    return payload


# ── /api/market/regime ─────────────────────────────────────────────────────────

@router.get("/regime", summary="매크로 시장 국면 — 지표·점수·게이트")
async def market_regime(
    refresh: bool = Query(False, description="true 면 캐시를 무시하고 외부에서 다시 조회"),
    current_user: User = Depends(get_current_user),
):
    """VIX·미 10년물·달러인덱스·원/달러·WTI·금·S&P500·나스닥·코스피·코스닥 스냅샷.

    6개 축(추세·변동성·금리·달러·원화·유가)을 가중 합성해 0~100 국면 점수를 낸다.
    값은 전부 Yahoo Finance chart API 종가이고, 결측 축은 빼고 재정규화한다.
    살아 있는 축이 3개 미만이면 `available: False` + `label: "판정 불가"` (가짜 점수 없음).
    """
    _ = current_user
    return await get_regime_async(force=refresh)


# ── /api/market/calendar ──────────────────────────────────────────────────────

@router.get("/calendar", summary="경제지표 발표 일정 — 중요도·예상·실제(KST)")
async def market_calendar(
    days: int = Query(7, ge=1, le=30, description="앞으로 조회할 일수"),
    refresh: bool = Query(False, description="true 면 캐시를 무시하고 외부에서 다시 조회"),
    current_user: User = Depends(get_current_user),
):
    """미국·한국 주요 지표 일정(TradingView 공개 캘린더).

    중요도는 high(1)/medium(0)만 싣고 잡음(경매·수출검사)은 버린다. 값이 없으면
    `None` 이며 발표 전 실제값은 절대 채우지 않는다(§178). 15분 캐시.
    """
    _ = current_user
    return await get_calendar_async(force=refresh, days_ahead=days)


# ── /api/market/superinvestors ────────────────────────────────────────────────

@router.get("/superinvestors", summary="대가(13F) 보유 — 종목별 보유자 또는 관리자 상세")
async def market_superinvestors(
    symbol: Optional[str] = Query(None, description="종목 코드(예: AAPL) — 보유 관리자 목록"),
    manager: Optional[str] = Query(None, description="dataroma 관리자 코드(예: BRK) — 전체 보유"),
    refresh: bool = Query(False, description="true 면 캐시를 무시하고 다시 조회"),
    current_user: User = Depends(get_current_user),
):
    """dataroma 공개 요약표 기준. 13F 분기 공시라 최대 45일 지연된다.

    `symbol` 은 관리자별 **상위 10종목** 안에서만 찾는다(그 아래는 원본에 없다).
    `manager` 를 주면 해당 관리자의 전체 보유와 분기를 파싱해 돌려준다.
    """
    _ = current_user
    if manager:
        return await asyncio.to_thread(manager_detail, manager, refresh)
    if not symbol:
        index = await get_index_async(force=refresh)
        return {
            "available": index.get("available", False),
            "generated_at": index.get("generated_at"),
            "source": index.get("source"),
            "note": index.get("note"),
            "managers": index.get("managers", []),
            "notes": index.get("notes", []),
        }
    index = await get_index_async(force=refresh)
    return holders_of(symbol, index)


# ── /api/market/fundamentals ──────────────────────────────────────────────────

@router.get("/fundamentals", summary="미국주식 펀더멘털 — SEC 공시값 계산(성장률·마진·ROE·PER)")
async def market_fundamentals(
    symbol: str = Query(..., min_length=1, description="미국 티커(예: AAPL)"),
    refresh: bool = Query(False, description="true 면 캐시를 무시하고 다시 조회"),
    current_user: User = Depends(get_current_user),
):
    """SEC EDGAR XBRL 연간(10-K) 값으로 매출 성장률·순이익률·ROE·부채비율·PER 를 낸다.

    PER 은 Yahoo 현재가(없으면 미산출). 해외·코인·ETF 는 `available: False` + 사유.
    공시 태그가 없는 항목은 `None` 으로 두고 `notes` 에 적는다(추정 금지).
    """
    _ = current_user
    price: Optional[float] = None
    q = await asyncio.to_thread(fetch_us_quote, symbol)
    if q and isinstance(q.get("price"), (int, float)):
        price = float(q["price"])
    return await get_fundamentals_async(symbol, price=price, force=refresh)


# ── /api/market/movers ──────────────────────────────────────────────────────────

@router.get("/movers", summary="등락 상위 — 코인/국내주식/미국주식")
def market_movers(
    asset: str = Query("coin", pattern="^(coin|stock|kr_stock|us_stock)$"),
    limit: int = Query(10, ge=1, le=50),
    current_user: User = Depends(get_current_user),
):
    """등락률(change_pct) 상위 종목. 코인·국내주식·미국주식 3종.

    - coin: 업비트 KRW 마켓 유니버스 기준(실시간).
    - kr_stock (별칭 stock): 국내주식 유니버스(FDR).
    - us_stock: 미국 대형주 바스켓(FDR 일봉·지연). 실시간은 연결된 해외 브로커 필요.
    응답: {asset, items:[{symbol,name,price,change_pct,volume}], notice}
    데이터 없으면 빈배열 + notice(가짜 금지). 20초 TTL 캐시.
    """
    # 'stock' 은 kr_stock 하위호환 별칭.
    norm = "kr_stock" if asset == "stock" else asset

    def build_coin() -> Dict[str, Any]:
        raw = _fetch_upbit_raw(_MOVERS_COIN_UNIVERSE)
        items = [_map_coin_ticker(i) for i in raw]
        items.sort(key=lambda x: x["change_pct"], reverse=True)
        notice = "" if items else "코인 시세 연결 안 됨 (업비트)"
        return {"asset": "coin", "items": items[:limit], "notice": notice}

    def build_kr_stock() -> Dict[str, Any]:
        items = _fetch_stock_quotes(list(_stock_universe()))
        items.sort(key=lambda x: x["change_pct"], reverse=True)
        notice = "" if items else "국내주식 시세 연결 안 됨"
        return {"asset": "kr_stock", "items": items[:limit], "notice": notice}

    def build_us_stock() -> Dict[str, Any]:
        items, any_yahoo, any_live = _us_stocks_live(list(_US_STOCK_NAMES.keys()))
        items.sort(key=lambda x: x["change_pct"], reverse=True)
        notice = (
            _us_market_notice(any_yahoo, any_live, True) if items
            else "미국주식 시세 연결 안 됨"
        )
        return {"asset": "us_stock", "items": items[:limit], "notice": notice}

    if norm == "coin":
        return _cached(f"movers:coin:{limit}", _MOVERS_TTL, build_coin)
    if norm == "us_stock":
        return _cached(f"movers:us_stock:{limit}", _MOVERS_TTL, build_us_stock)
    return _cached(f"movers:kr_stock:{limit}", _MOVERS_TTL, build_kr_stock)


def _stock_universe() -> List[str]:
    """movers 대상 국내주식 코드 — market._STOCK_NAMES 재사용."""
    try:
        from app.api.routes.market import _STOCK_NAMES
        return list(_STOCK_NAMES.keys())
    except Exception:
        return []


# ── /api/market/quote ───────────────────────────────────────────────────────────

@router.get("/quote", summary="단일 종목 실시간 근사 시세 (코인/국내주식/미국주식)")
def market_quote(
    asset: str = Query(..., pattern="^(coin|stock|kr_stock|us_stock)$"),
    symbol: str = Query(..., min_length=1),
    current_user: User = Depends(get_current_user),
):
    """단일 종목 실시간 근사 시세. 코인·국내주식·미국주식 3종.

    - coin: 업비트 실시간.
    - kr_stock (별칭 stock): 국내주식 FDR.
    - us_stock: 미국주식 FDR 일봉 종가(실시간은 연결된 해외 브로커 필요) → notice 표기.
    응답: {symbol,name,price,change_pct,volume,ts,source} (성공)
          또는 {symbol,name,price:null,change_pct:null,ts,source,notice} (데이터 없음)
    가짜 시세 생성 금지 — 못 구하면 price=null + notice.
    ★volume 은 모르면 null★ 0 을 넣으면 "거래가 없었다"는 뜻이 돼 버린다.
    코인은 24시간 거래대금, 주식은 거래량, 야후 근실시간 경로는 값이 없어 null.
    """
    # offset 을 달고 보낸다(2026-09-24 /overview 와 같은 이유, :480) — offset 없는
    # ISO 는 받는 쪽 JS 가 자기 로컬로 읽어 KST PC 에서 9시간 밀려 보인다(Q-186).
    ts = datetime.now(timezone.utc).isoformat()
    norm = "kr_stock" if asset == "stock" else asset

    if norm == "coin":
        sym = symbol.upper().replace("KRW-", "")
        raw = _fetch_upbit_raw([sym])
        if raw:
            m = _map_coin_ticker(raw[0])
            return {
                "symbol": m["symbol"], "name": m["name"], "price": m["price"],
                "change_pct": m["change_pct"], "volume": m.get("volume"),
                "ts": ts, "source": "upbit",
            }
        return {
            "symbol": sym, "name": _coin_name(sym), "price": None, "change_pct": None,
            "ts": ts, "source": "upbit", "notice": "코인 시세 연결 안 됨 (업비트)",
        }

    if norm == "us_stock":
        code = symbol.strip().upper()
        # 1) Yahoo 근실시간 우선
        yq = fetch_us_quote(code)
        if yq is not None:
            live = _yahoo_live(yq.get("market_state"))
            return {
                "symbol": code, "name": _us_stock_name(code), "price": yq["price"],
                "change_pct": yq["change_pct"], "volume": None,
                "ts": ts, "source": "yahoo",
                "market_state": yq.get("market_state"),
                "notice": _US_LIVE_NOTICE if live else _US_CLOSED_NOTICE,
            }
        # 2) FDR 일봉 폴백
        quotes = _fetch_stock_quotes([code], name_fn=_us_stock_name)
        if quotes:
            q = quotes[0]
            return {
                "symbol": q["symbol"], "name": q["name"], "price": q["price"],
                "change_pct": q["change_pct"], "volume": q.get("volume") or None,
                "ts": ts, "source": "fdr_daily",
                "notice": _US_DELAY_NOTICE,
            }
        return {
            "symbol": code, "name": _us_stock_name(code), "price": None, "change_pct": None,
            "ts": ts, "source": "fdr_daily", "notice": "미국주식 시세 연결 안 됨 (일봉)",
        }

    # kr_stock — 국내주식 FDR
    code = symbol.strip()
    quotes = _fetch_stock_quotes([code])
    if quotes:
        q = quotes[0]
        return {
            "symbol": q["symbol"], "name": q["name"], "price": q["price"],
            "change_pct": q["change_pct"], "volume": q.get("volume") or None,
            "ts": ts, "source": "FDR",
        }
    return {
        "symbol": code, "name": _stock_name(code), "price": None, "change_pct": None,
        "ts": ts, "source": "FDR", "notice": "국내주식 시세 연결 안 됨",
    }


# ── /api/guide/graph — 초보자 그래프 가이드(원본 교육 콘텐츠) ──────────────────────
# 컴플라이언스: '자동매매' 금지, 수익보장·투자권유 금지, "참고 교육용·본인책임" 톤.
_GRAPH_GUIDE_SECTIONS: List[Dict[str, Any]] = [
    {
        "key": "candle",
        "title": "캔들(봉) 차트 읽는 법",
        "summary": "한 개의 캔들은 특정 기간의 시가·고가·저가·종가를 한눈에 보여 줍니다.",
        "points": [
            "몸통은 시가와 종가 사이 구간이고, 위아래 꼬리는 그 기간의 고가·저가입니다.",
            "종가가 시가보다 높으면 양봉(보통 빨강/초록), 낮으면 음봉으로 표시합니다.",
            "긴 꼬리는 그 방향으로 밀렸다가 되돌아왔다는 흔적으로 해석합니다.",
        ],
        "tip": "색만 보지 말고 몸통·꼬리 길이로 '기간 내 힘의 균형'을 함께 읽어 보세요.",
    },
    {
        "key": "moving_average",
        "title": "이동평균선(MA)",
        "summary": "최근 N일 종가의 평균을 이은 선으로, 가격의 큰 흐름(추세)을 부드럽게 보여 줍니다.",
        "points": [
            "5일·20일·60일·120일선이 대표적이며, 기간이 길수록 더 완만합니다.",
            "가격이 이동평균선 위에 있으면 단기 흐름이 강한 편으로 봅니다.",
            "이동평균선은 지나간 데이터의 평균이라 항상 실제 가격보다 늦게 반응합니다.",
        ],
        "tip": "선 하나의 절대 위치보다, 여러 기간 선의 배열과 방향을 같이 보는 편이 참고에 좋습니다.",
    },
    {
        "key": "golden_cross",
        "title": "골든크로스",
        "summary": "단기 이동평균선이 장기 이동평균선을 아래에서 위로 통과하는 모습입니다.",
        "points": [
            "예: 20일선이 60일선을 위로 뚫고 올라가는 형태입니다.",
            "단기 흐름이 장기 흐름보다 강해지는 국면으로 흔히 이야기됩니다.",
            "이미 많이 오른 뒤 늦게 나타나기도 하므로 신호가 항상 맞지는 않습니다.",
        ],
        "tip": "거래량·추세 등 다른 근거와 함께 볼 때 참고 가치가 커집니다. 단독 맹신은 피하세요.",
    },
    {
        "key": "dead_cross",
        "title": "데드크로스",
        "summary": "단기 이동평균선이 장기 이동평균선을 위에서 아래로 통과하는 모습입니다.",
        "points": [
            "예: 20일선이 60일선을 아래로 뚫고 내려가는 형태입니다.",
            "단기 흐름이 장기 흐름보다 약해지는 국면으로 흔히 이야기됩니다.",
            "골든크로스와 마찬가지로 뒤늦게 나타날 수 있어 절대적 신호가 아닙니다.",
        ],
        "tip": "하락 신호처럼 보여도 반드시 그대로 되지는 않습니다. 여러 지표를 교차 확인하세요.",
    },
    {
        "key": "rsi",
        "title": "RSI (상대강도지수)",
        "summary": "최근 상승폭과 하락폭의 비율을 0~100으로 나타내 과열/침체 정도를 가늠하는 보조지표입니다.",
        "points": [
            "통상 70 이상은 과매수(많이 오른) 구간, 30 이하는 과매도(많이 내린) 구간으로 봅니다.",
            "강한 추세장에서는 과매수·과매도 상태가 오래 유지되기도 합니다.",
            "가격과 RSI 방향이 어긋나는 다이버전스는 흐름 변화의 참고 신호로 이야기됩니다.",
        ],
        "tip": "RSI 하나로 매매 시점을 단정하기보다, 추세·거래량과 함께 보는 보조 지표로 활용하세요.",
    },
    {
        "key": "volume",
        "title": "거래량",
        "summary": "일정 기간 동안 사고판 수량으로, 가격 움직임에 실린 힘을 가늠하는 기초 지표입니다.",
        "points": [
            "가격 변화가 큰 거래량과 함께 나오면 그 움직임에 관심이 많았다고 해석합니다.",
            "거래량 없이 오른 가격은 힘이 약할 수 있어 조심스럽게 봅니다.",
            "바닥권·고점권에서의 거래량 급증은 흐름 전환의 단서로 자주 언급됩니다.",
        ],
        "tip": "가격만 보지 말고 그 아래 거래량 막대를 함께 보면 움직임의 신뢰도를 참고할 수 있습니다.",
    },
    {
        "key": "support_resistance",
        "title": "지지선과 저항선",
        "summary": "가격이 반복적으로 멈추거나 되돌아섰던 가격대를 이은 참고선입니다.",
        "points": [
            "지지선은 하락을 여러 번 멈춰 세웠던 아래쪽 가격대입니다.",
            "저항선은 상승을 여러 번 막았던 위쪽 가격대입니다.",
            "한번 뚫린 저항선이 이후 지지선 역할을 하기도 합니다(역할 전환).",
        ],
        "tip": "정확한 한 점이 아니라 '대략의 구간'으로 넉넉히 보는 편이 현실적입니다.",
    },
    {
        "key": "trend",
        "title": "추세(상승·하락·횡보)",
        "summary": "가격이 큰 틀에서 어느 방향으로 움직이는지를 나타내는 전체 흐름입니다.",
        "points": [
            "고점과 저점이 점점 높아지면 상승 추세로 봅니다.",
            "고점과 저점이 점점 낮아지면 하락 추세로 봅니다.",
            "뚜렷한 방향 없이 일정 구간을 오가면 횡보(박스권)로 봅니다.",
        ],
        "tip": "지금이 어떤 추세 구간인지 먼저 파악하면 다른 지표 해석의 맥락을 잡기 쉽습니다.",
    },
]

_GUIDE_DISCLAIMER = (
    "본 콘텐츠는 차트 용어 이해를 돕기 위한 참고 교육용 자료입니다. "
    "특정 종목 매수·매도 권유가 아니며, 수익을 보장하지 않습니다. "
    "모든 투자 판단과 그 결과의 책임은 본인에게 있습니다."
)


@guide_router.get("/graph", summary="초보자 그래프 가이드 (참고 교육용)")
def graph_guide():
    """캔들·이동평균선·골든/데드크로스·RSI·거래량·지지/저항·추세 기초 설명.

    공개(무인증) 교육 콘텐츠. 투자권유·수익보장 표현 없음.
    응답: {sections:[{key,title,summary,points:[str],tip}], disclaimer}
    """
    return {"sections": _GRAPH_GUIDE_SECTIONS, "disclaimer": _GUIDE_DISCLAIMER}
