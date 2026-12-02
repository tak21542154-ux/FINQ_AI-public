"""시세 라우터 — 지수/호가/차트/테마/재무/뉴스/공시.

★ 실데이터 정책 (v20, 2026-06-22):
- 지수/현재가/차트: FinanceDataReader(무료·무키, 클라우드에서도 동작) — bridge 불필요.
- 실시간 호가(Level-2): OCX bridge(OCX_BRIDGE_URL)가 떠 있으면 실호가, 없으면 빈 배열.
- 어떤 경우에도 합성/가짜 데이터 생성 금지(자본시장법 §178). 데이터 없으면 빈값/503.

토폴로지 주의:
- bridge(OCX_BRIDGE_URL, 기본 localhost:5000)는 **백엔드와 같은 PC(로컬/데스크톱)** 일 때만 도달.
- Render 등 클라우드 배포에선 백엔드가 고객 PC localhost 에 도달 못 함 → 이때 호가는
  broker_hub WS 허브(고객 PC가 /ws/broker 로 outbound 접속 → 서버가 /ws/ui 로 중계)로 받는다.
  이 라우터의 bridge 프록시는 로컬/데스크톱 모드용 보조 경로다.
"""
from __future__ import annotations

import json
import logging
import os
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as _FuturesTimeout
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple, Union
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import get_current_user
from app.models.models import User
from app.services import market_hours
from app.schemas.schemas import (
    ChartCandle,
    FinancialsResponse,
    IndexData,
    IndicesResponse,
    MarketSessionResponse,
    MinuteCandle,
    MinuteChartResponse,
    OrderbookLevel,
    OrderbookResponse,
    StockDisclosureItem,
    StockNewsItem,
    ThemeDetailResponse,
    ThemeInsightResponse,
    ThemeItem,
    ThemeStock,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/market", tags=["시세"])

#: `/session` 이 답할 수 있는 자산군 — 진실원본은 `market_hours` 다.
#: 모르는 값을 `kr_stock` 으로 조용히 바꾸지 않는다(코인 화면이 주식 휴장을 받으면
#: 24시간 도는 시장을 '휴장' 이라고 적게 된다). 400 으로 되묻는다.
#: `/session` 이 답하는 자산군. 파생(kr_futures·kr_options)은 KRX 시간표가
#: 주식과 15분 다르다 — 빠져 있던 동안 화면들은 그 둘을 `kr_stock` 으로 물었고
#: 15:30~15:45 에 **열려 있는 장을 「장 마감」이라고** 적었다.
_SESSION_MARKETS = (frozenset({"kr_stock", "us_stock"})
                    | market_hours.KR_DERIVATIVES | market_hours.ALWAYS_OPEN)

# 종목명 라벨(표시용) — 가격은 항상 실데이터로 덮어씀
_STOCK_NAMES: Dict[str, str] = {
    "005930": "삼성전자", "000660": "SK하이닉스", "035420": "NAVER",
    "051910": "LG화학", "006400": "삼성SDI", "035720": "카카오",
    "207940": "삼성바이오로직스", "068270": "셀트리온",
    "105560": "KB금융", "055550": "신한지주",
}

# FDR 는 네트워크 호출이라 짧은 TTL 메모리 캐시로 부하/지연 완화.
# ★종전 주석의 「~1초」 는 잰 값이 아니라 전제였다 — 상대가 답을 안 하면 «영영» 이다.
#   캐시는 «답이 온 뒤» 를 아껴 줄 뿐 안 오는 회를 막지 못한다. 그것은 아래
#   `_with_fdr_budget` 이 본다(2026-09-20).
_cache: Dict[str, Tuple[float, Any]] = {}
_TTL = 30.0  # 초
# #7: 지수 '마지막 정규장 종가' 스냅샷 — 휴장/조회 실패 시 503 대신 이 값을 반환한다.
#   (FDR 성공값이 곧 마지막 거래일 종가이므로, 실패해도 마지막으로 성공한 값을 유지)
_last_good_indices: Any = None
# #11: 종목코드 → 마지막 정규장 호가 스냅샷({"asks":[...], "bids":[...]}).
#   실호가(bridge) 수신 시 갱신, 장마감/미수신 시 이 스냅샷을 stale=True 로 반환.
_last_orderbook: Dict[str, Any] = {}

BRIDGE_BASE_URL = os.environ.get("OCX_BRIDGE_URL", "http://localhost:5000").rstrip("/")
BRIDGE_TIMEOUT_SEC = float(os.environ.get("OCX_BRIDGE_TIMEOUT_SEC", "3"))


def _cached(key: str, ttl: float, producer):
    now = time.time()
    hit = _cache.get(key)
    if hit and (now - hit[0]) < ttl:
        return hit[1]
    val = producer()
    _cache[key] = (now, val)
    return val


def _fdr():
    import FinanceDataReader as fdr  # 지연 import (cold start 회피)
    return fdr


# ── FDR 호출에 «벽시계 예산» 을 준다 (2026-09-20) ──────────────────────────────
#
# ★지어낸 문제가 아니다 — 예약작업이 실제로 여기서 멎었다★
#   2시간마다 도는 백엔드 전수(`FINQ_FullSuite_2h`)가 2026-09-20 04:38 에
#   `tests/test_market.py::test_orderbook_levels_real_or_empty` 에서 죽었다
#   (`.ai-team/.full-suite-last.log` — 「+++ Timeout +++」 로 끝난다). 그 스택의
#   마지막 우리 코드는 `GET /api/market/orderbook/005930` 이고, 그 아래는
#   `requests` → `urllib3` → SSL 연결이다. 이 라우터에서 `requests` 를 타는 것은
#   **FDR 하나뿐**이다(`_bridge_get` 은 urllib + `BRIDGE_TIMEOUT_SEC`,
#   `hantu_broker.fetch_orderbook` 은 `httpx.Client(timeout=10.0)`).
#   그리고 FDR 호출에는 **타임아웃이 한 곳도 없었다.**
#
# ★위 `_cache` 주석의 「FDR 는 네트워크 호출(~1초)」 은 잰 값이 아니라 전제였다★
#   상대가 답을 안 하면 1초가 아니라 **영영**이다.
#
# ★고객이 겪는 것★ 이 라우터의 라우트는 `def` 라 FastAPI 스레드풀에서 돌고,
#   멎은 호출은 그 스레드를 붙잡은 채 놓지 않는다. 시세·호가 화면이 영영 도는
#   데서 끝나지 않는다 — 멎은 요청이 쌓이면 스레드풀이 마르고, 그때부터는
#   **주문·잔고를 포함한 백엔드 전체**가 답을 멈춘다.
#   `.ai-team/DAILY_REPORT.md` 가 8월 말부터 적어 온 「30초 이상 무응답 후 복구」가
#   이 꼴이다(2026-09-11 자: 첫 시도 30초 타임아웃, 재시도에서 53초 만에 정상).
#
# ★새 사유를 짓지 않는다★ 예산을 넘기면 예외를 올릴 뿐이고, 부르는 세 곳은
#   이미 그 예외에 대한 **정직한 길**을 갖고 있다 — 지수는 마지막 정규장 종가
#   스냅샷(`stale=True`) 또는 503, 현재가는 503, 차트는 빈 배열 + bridge 폴백.
#   가짜 값은 한 칸도 만들지 않는다(§178).
#
# ★스레드를 무한히 늘리지 않는다★ 예산을 넘긴 호출은 `requests` 가 제 OS 타임아웃에
#   걸릴 때까지 배경에서 마저 돈다. 풀을 묶어 두면 멎은 상대 하나가 스레드를
#   무한히 먹지 못하고, 풀이 찬 동안의 새 요청은 **빨리 실패해** 위 정직한 길로 간다.
FDR_TIMEOUT_SEC = float(os.environ.get("MARKET_FDR_TIMEOUT_SEC", "8"))
FDR_POOL_SIZE = int(os.environ.get("MARKET_FDR_POOL_SIZE", "4"))

_fdr_pool: Optional[ThreadPoolExecutor] = None
_fdr_pool_lock = threading.Lock()


def _fdr_executor() -> ThreadPoolExecutor:
    global _fdr_pool
    with _fdr_pool_lock:
        if _fdr_pool is None:
            _fdr_pool = ThreadPoolExecutor(max_workers=max(1, FDR_POOL_SIZE),
                                           thread_name_prefix="market-fdr")
        return _fdr_pool


def _with_fdr_budget(producer, timeout: Optional[float] = None):
    """FDR 를 타는 `producer` 를 «예산 안에» 돌린다. 넘기면 `TimeoutError`.

    예산이 0 이하면 종전 그대로 **그 자리에서** 부른다 —
    `MARKET_FDR_TIMEOUT_SEC=0` 은 이 안전장치를 끄는 손잡이다.
    """
    budget = FDR_TIMEOUT_SEC if timeout is None else timeout
    if budget <= 0:
        return producer()
    fut = _fdr_executor().submit(producer)
    try:
        return fut.result(timeout=budget)
    except _FuturesTimeout as exc:
        fut.cancel()  # 아직 시작 안 했으면 여기서 접힌다(이미 도는 것은 못 접는다)
        raise TimeoutError(
            f"시세 데이터(FDR) 응답이 {budget:g}초 안에 오지 않았습니다"
        ) from exc


def _bridge_get(path: str, params: Optional[Dict[str, Any]] = None) -> Optional[Dict[str, Any]]:
    """OCX bridge 호출. 미연결/오류면 None 반환 — 호출자가 빈값/FDR 폴백 처리(가짜 생성 금지)."""
    query = f"?{urlencode(params or {})}" if params else ""
    url = f"{BRIDGE_BASE_URL}{path}{query}"
    try:
        with urlopen(Request(url, headers={"Accept": "application/json"}),
                     timeout=BRIDGE_TIMEOUT_SEC) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except (HTTPError, TimeoutError, URLError, OSError, json.JSONDecodeError) as exc:
        logger.debug(f"[market] bridge {path} 미연결: {exc}")
        return None
    if isinstance(data, dict) and data.get("ok") is False:
        return None
    return data


def _qty(level: Dict[str, Any]) -> int:
    return int(level.get("quantity") or level.get("qty") or level.get("volume") or 0)


@router.get("/indices", response_model=IndicesResponse, summary="지수 조회 (코스피/코스닥)")
def get_indices(current_user: User = Depends(get_current_user)):
    """KOSPI/KOSDAQ 실데이터 (FinanceDataReader). 실패 시 503 — 가짜값 반환 금지."""
    def fetch() -> IndicesResponse:
        fdr = _fdr()

        def idx(symbol: str, name: str) -> IndexData:
            df = fdr.DataReader(symbol).tail(2)
            if df is None or len(df) == 0:
                raise ValueError(f"{name} 데이터 없음")
            last = df.iloc[-1]
            prev_close = float(df.iloc[-2]["Close"]) if len(df) >= 2 else float(last["Close"])
            value = float(last["Close"])
            change = value - prev_close
            rate = (change / prev_close * 100) if prev_close else 0.0
            vol = int(last["Volume"]) if "Volume" in df.columns and last["Volume"] == last["Volume"] else 0
            return IndexData(name=name, value=round(value, 2), change=round(change, 2),
                             change_rate=round(rate, 2), volume=vol)

        return IndicesResponse(
            kospi=idx("KS11", "KOSPI"),
            kosdaq=idx("KQ11", "KOSDAQ"),
            # 오프셋 없는 naive 문자열은 컨테이너(UTC)와 KST 클라이언트 사이에서 9시간 밀린다.
            # 같은 파일 오더북 saved_at(:335)과 같은 어휘로 aware UTC 를 쓴다(Q-187).
            updated_at=datetime.now(timezone.utc).isoformat(),
        )

    global _last_good_indices
    try:
        resp = _cached("indices", _TTL, lambda: _with_fdr_budget(fetch))
        _last_good_indices = resp   # 성공값 = 마지막 정규장 종가 스냅샷 갱신
        return resp
    except Exception as e:
        logger.warning(f"[market] 지수 조회 실패: {e}")
        # #7: 휴장/일시적 실패 시 마지막 정규장 종가를 반환(가짜 생성 아님) — stale=True 로 정직 표기.
        if _last_good_indices is not None:
            return _last_good_indices.model_copy(update={"stale": True})
        raise HTTPException(status_code=503, detail="시세 데이터 연결 안 됨 (지수)")


@router.get("/session", response_model=MarketSessionResponse,
            summary="거래시간 조회 (휴장일 반영)")
def get_market_session(market: str = "kr_stock"):
    """지금 이 자산군이 열려 있는가. 휴장일 달력·수능일 시간표를 반영한다.

    ★왜 라우터가 필요했나★ 판정 로직(`services/market_hours`)은 이미 있었지만
    응답에 실려 나가는 곳이 **모의투자 경로뿐**이라, 상태바처럼 자산군과 무관한
    화면은 쓸 수가 없었다. 그래서 데스크톱이 요일·시각으로 다시 계산했고
    **평일 공휴일에 `장중` 이라고 적었다** — 고객은 시장이 열린 줄 알고 주문이
    왜 안 나가는지 찾는다.

    인증 불요 — 공개 달력 정보이고 사용자 데이터가 섞이지 않는다.
    ``caveat`` 는 달력이 담지 못하는 것(임시공휴일 등)이다. 화면은 이것을
    함께 보여 단정하지 않아야 한다(§178).
    """
    key = (market or "kr_stock").strip() or "kr_stock"
    if key not in _SESSION_MARKETS:
        raise HTTPException(status_code=400,
                            detail=f"알 수 없는 자산군: {key} (가능: {', '.join(sorted(_SESSION_MARKETS))})")
    return MarketSessionResponse(**market_hours.session(key).as_dict())


@router.get("/orderbook/{code}", response_model=OrderbookResponse, summary="호가 조회 (현재가 + 실시간 호가)")
def get_orderbook(code: str, current_user: User = Depends(get_current_user)):
    """현재가는 항상 실데이터(bridge 우선 → FDR 폴백, 클라우드 안전).
    실시간 10단계 호가는 bridge 가 떠 있을 때만 실데이터, 없으면 빈 배열(합성 금지 §178).
    """
    name = _STOCK_NAMES.get(code, code)

    # 1) 실시간 호가 — bridge 가 떠 있으면 실데이터
    asks: List[OrderbookLevel] = []
    bids: List[OrderbookLevel] = []
    bridge_price: Optional[float] = None
    ob_source = "none"
    ob_notice: Optional[str] = None
    book = _bridge_get("/orderbook", {"code": code})
    if book:
        asks = [OrderbookLevel(price=float(lvl.get("price", 0)), quantity=_qty(lvl))
                for lvl in book.get("asks", []) if lvl.get("price")]
        bids = [OrderbookLevel(price=float(lvl.get("price", 0)), quantity=_qty(lvl))
                for lvl in book.get("bids", []) if lvl.get("price")]
        bp = book.get("currentPrice") or book.get("current_price")
        if bp:
            bridge_price = float(bp)
        if asks or bids:
            ob_source = "bridge"

    # 1-b) ★브릿지가 없으면 KIS 10호가를 쓴다 (2026-09-17)★
    #
    # ★왜 생겼나 — 장중 실측★ 09:04(정규장 확인: `/api/market/session` is_open=true)에
    #   폰 시세 탭을 열었더니 현재가는 「실시세」인데 호가는 **비어 있었다**.
    #   이 라우트가 호가를 **브릿지에서만** 가져오기 때문이다. 브릿지(키움 OpenAPI)는
    #   윈도우 PC 에서 도는데 운영은 AWS 라 **영영 없다** — 즉 클라우드 고객에게
    #   국내주식 호가는 «장이 열려 있어도 항상 빈 화면» 이었다.
    #
    # ★새로 만들지 않는다★ KIS 10호가 조회는 이미 있다(`hantu_broker.fetch_orderbook`,
    #   내장 모의투자 체결이 쓰는 것). 시세 전용 키를 쓰고 주문 TR 이 아니며,
    #   실패하면 **빈 호가 + 사유**를 돌려준다(가짜 생성 금지 §178).
    #
    # ★6자리 숫자일 때만 부른다★ KIS 시세 키의 요청 한도는 현재가 조회와 **같은 키를
    #   나눠 쓴다.** 종목코드가 아닌 문자열에까지 조회를 날리면 거절당할 것이 뻔한
    #   호출로 한도만 깎아, 정작 멀쩡한 종목의 현재가가 밀린다.
    if not asks and not bids and len(code) == 6 and code.isdigit():
        try:
            from app.adapters.hantu_broker import fetch_orderbook as _kis_orderbook

            kb = _kis_orderbook(code)
            ob_notice = kb.get("notice")
            if kb.get("available"):
                asks = [OrderbookLevel(price=float(r["price"]), quantity=float(r["qty"]))
                        for r in kb.get("asks", [])]
                bids = [OrderbookLevel(price=float(r["price"]), quantity=float(r["qty"]))
                        for r in kb.get("bids", [])]
                if asks or bids:
                    ob_source = "kis"
        except Exception as e:  # noqa: BLE001 — 호가가 없을 뿐, 현재가는 계속 준다
            logger.warning(f"[market] KIS 호가 조회 실패 {code}: {e}")
            ob_notice = "호가 조회 중 오류가 발생했습니다."

    # 2) 현재가 — bridge 값 우선, 없으면 FDR (bridge 없는 클라우드에서도 현재가는 나옴)
    #
    # ★그 값이 «무엇인지» 도 함께 실어 보낸다 (2026-09-17)★ 여기 두 갈래는 같은
    #   `current_price` 칸으로 나가지만 성질이 전혀 다르다 — 브리지 값은 방금 체결가고,
    #   FDR 값은 **일봉 종가**(마지막 거래일 종가)다. 종전에는 응답에 그 구별이 한 칸도
    #   없어서 화면이 알 길이 없었고, 폰은 이 라우트가 200 이면 무조건 초록 「실시세」
    #   배지를 달았다. 브리지가 영영 없는 클라우드 고객(AWS)에게는 **항상 두 번째
    #   갈래**이므로, 어제 종가에 「실시세」가 붙은 화면을 보고 그대로 지정가를 냈다.
    price: Optional[float] = bridge_price
    price_source = "bridge" if bridge_price is not None else "none"
    if price is None:
        try:
            price = _cached(f"px:{code}", _TTL, lambda: _with_fdr_budget(
                lambda: float(_fdr().DataReader(code).tail(1).iloc[-1]["Close"])))
            price_source = "fdr_daily"
        except Exception as e:
            logger.warning(f"[market] 현재가 조회 실패 {code}: {e}")

    if price is None:
        raise HTTPException(status_code=503, detail="시세 데이터 연결 안 됨 (현재가)")

    # #11: 실호가가 있으면 '마지막 정규장 호가'로 스냅샷 저장. 없으면(장마감/클라우드)
    #   저장된 마지막 스냅샷을 stale=True 로 반환한다(합성 아님 — 실제 마지막 호가). 없으면 빈 배열.
    if asks or bids:
        # ★언제 받은 것인지 함께 남긴다(§178)★ 종전에는 `{"asks":…,"bids":…}` 뿐이라
        #   프로세스가 안 죽으면 **며칠 전 호가**도 방금 받은 것과 같은 얼굴로 나갔다.
        #   화면은 「지난 호가」라고만 할 수 있었을 뿐, 얼마나 지난 것인지 말할 길이 없었다.
        _last_orderbook[code] = {
            "asks": asks, "bids": bids,
            "saved_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        }
        return OrderbookResponse(stock_code=code, stock_name=name, current_price=price,
                                 asks=asks, bids=bids, stale=False,
                                 orderbook_source=ob_source, orderbook_notice=None,
                                 price_source=price_source)
    snap = _last_orderbook.get(code)
    if snap:
        # 시각을 모르는 스냅샷(이 칸이 생기기 전에 담긴 것)은 `None` 이다 — 지어내지 않는다.
        return OrderbookResponse(stock_code=code, stock_name=name, current_price=price,
                                 asks=snap["asks"], bids=snap["bids"], stale=True,
                                 orderbook_source="snapshot",
                                 orderbook_saved_at=snap.get("saved_at"),
                                 orderbook_notice="마지막 정규장 호가입니다 — 지금 값이 아닙니다.",
                                 price_source=price_source)
    # ★비었으면 «왜» 비었는지 실어 보낸다★ 화면이 「거래소 호가가 비어 있습니다」 하나로
    #   뭉뚱그리면, 장 마감인지 키가 없는 건지 조회가 거절된 건지 아무도 모른다.
    return OrderbookResponse(stock_code=code, stock_name=name, current_price=price,
                             asks=[], bids=[], stale=False,
                             orderbook_source="none", orderbook_notice=ob_notice,
                             price_source=price_source)


# ── 분봉 (KIS 주식당일분봉 FHKST03010200, Phase D1) ──────────────────────────
# - interval 미지정(기본): 기존 일봉 동작 그대로(List[ChartCandle]) — 하위호환.
# - interval=1m|3m|5m|10m|15m|30m|60m: KIS 당일분봉 → MinuteChartResponse envelope.
#   KIS 이 TR 은 당일(장중) 데이터만 제공 — notice 필드로 명시, 과거 분봉 합성 금지(§178).
# - 캐시 30초(_MINUTE_TTL): KIS 초당 요청 제한(계정 유형별 2~20건) 배려.
_MINUTE_INTERVALS: Dict[str, int] = {
    "1m": 1, "3m": 3, "5m": 5, "10m": 10, "15m": 15, "30m": 30, "60m": 60,
}
_DAILY_INTERVAL_ALIASES = ("1d", "1D", "D", "day")
_MINUTE_TTL = 30.0  # 초


def _minute_chart(code: str, interval: str, count: int) -> MinuteChartResponse:
    """KIS 당일분봉 조회 + 30초 TTL 캐시. 실패 시 빈 캔들 + 사유(가짜 생성 금지)."""
    from app.adapters.hantu_broker import fetch_minute_candles

    count = max(1, min(int(count), 120))

    def fetch() -> MinuteChartResponse:
        raw = fetch_minute_candles(code, _MINUTE_INTERVALS[interval], count)
        return MinuteChartResponse(
            code=code,
            interval=interval,
            candles=[MinuteCandle(**c) for c in raw.get("candles", [])],
            notice=raw.get("notice", ""),
        )

    try:
        return _cached(f"chart:min:{code}:{interval}:{count}", _MINUTE_TTL, fetch)
    except Exception as e:  # noqa: BLE001 — 키값 노출 없이 사유만 로깅
        logger.warning(f"[market] 분봉 조회 실패 {code} {interval}: {e}")
        return MinuteChartResponse(
            code=code, interval=interval, candles=[],
            notice="분봉 조회 실패 — 잠시 후 다시 시도하세요",
        )


def _px(v: Any) -> float:
    """캔들 가격 한 개를 자산군에 맞는 정밀도로 만든다.

    ★왜 있나★ 예전에는 무조건 ``round(x, 0)`` 이었다. 국내주식은 원 단위 정수라
    아무 문제가 없었지만, 같은 엔드포인트로 오는 **해외주식은 소수점이 값의
    일부다.** AAPL 310.79/313.59/308.21 이 311/314/308 로 뭉개져 하루 등락폭이
    통째로 바뀌었다. 1,000 이상(원화 호가 단위)만 정수로 두고 그 아래는
    소수 둘째 자리까지 살린다 — 없는 정밀도를 만들지는 않는다(§178).
    """
    f = float(v)
    return round(f, 0) if abs(f) >= 1000 else round(f, 2)


@router.get("/chart/{code}", response_model=Union[List[ChartCandle], MinuteChartResponse],
            summary="차트 데이터 (일봉/분봉)")
def get_chart(code: str, period: str = "1D", interval: Optional[str] = None,
              count: int = 120, current_user: User = Depends(get_current_user)):
    """일봉: FinanceDataReader 실데이터(클라우드 안전), FDR 실패 시 bridge /history 폴백.
    분봉(interval=1m|3m|5m|10m|15m|30m|60m): KIS 주식당일분봉(FHKST03010200) —
    당일(장중) 데이터만 제공(응답 notice 에 명시), count 상한 120.
    가짜 캔들 생성 금지 — 데이터 없으면 빈 값(§178).
    interval 미지정 시 기존 일봉 응답(List[ChartCandle]) 그대로 — 하위호환.
    """
    if interval and interval not in _DAILY_INTERVAL_ALIASES:
        if interval not in _MINUTE_INTERVALS:
            raise HTTPException(
                status_code=422,
                detail=f"지원하지 않는 interval: {interval} "
                       f"(지원: {', '.join(_MINUTE_INTERVALS)} 또는 미지정=일봉)",
            )
        return _minute_chart(code, interval, count)

    days = {"1D": 5, "1W": 7, "1M": 30, "3M": 90, "1Y": 252}.get(period, 30)

    def fetch() -> List[ChartCandle]:
        fdr = _fdr()
        start = (date.today() - timedelta(days=int(days * 1.6) + 7)).isoformat()
        df = fdr.DataReader(code, start)
        if df is None or len(df) == 0:
            return []
        out: List[ChartCandle] = []
        for idx, row in df.tail(days).iterrows():
            out.append(ChartCandle(
                date=idx.date().isoformat() if hasattr(idx, "date") else str(idx),
                open=_px(row["Open"]),
                high=_px(row["High"]),
                low=_px(row["Low"]),
                close=_px(row["Close"]),
                volume=int(row["Volume"]) if row["Volume"] == row["Volume"] else 0,
            ))
        return out

    try:
        candles = _cached(f"chart:{code}:{period}", _TTL, lambda: _with_fdr_budget(fetch))
    except Exception as e:
        logger.warning(f"[market] 차트 FDR 실패 {code}: {e}")
        candles = []

    # FDR 실패 시 bridge /history 폴백 (로컬/데스크톱에 bridge 있을 때)
    if not candles:
        data = _bridge_get("/history", {"code": code, "count": days})
        if data:
            for c in (data.get("candles") or [])[-days:]:
                if all(k in c for k in ("date", "open", "high", "low", "close")):
                    candles.append(ChartCandle(
                        date=str(c["date"]),
                        open=float(c["open"]),
                        high=float(c["high"]),
                        low=float(c["low"]),
                        close=float(c["close"]),
                        volume=int(c.get("volume") or 0),
                    ))

    return candles


# ── 네이버 금융 테마 순위 (실데이터 크롤링) ────────────────────────────
#
# ★ 실데이터 정책 (테마, 2026-07-04):
# - 소스: 네이버 금융(무료·무키). 테마 목록/상세 HTML 을 파싱해 실데이터만 반환.
# - EUC-KR(cp949) 인코딩 페이지이므로 requests 응답 인코딩을 euc-kr 로 강제한다.
# - 크롤링 실패/차단/파싱 실패 시: 합성·랜덤·하드코딩 종목 생성 금지(자본시장법 §178).
#   → 목록은 빈 리스트, 예외는 로깅 후 빈값. 상세는 종목 없으면 stocks=[] (헤더만).
# - 캐시는 지수/차트와 동일하게 _cached() 재사용, TTL 60초(테마는 자주 안 바뀜).
# - 인증은 이 라우터의 다른 엔드포인트(/indices, /orderbook, /chart)와 동일하게
#   get_current_user 를 요구한다(공개 아님).

_NAVER_FINANCE = "https://finance.naver.com"
_NAVER_UA = {"User-Agent": "Mozilla/5.0"}  # 차단 회피용 브라우저 UA
_THEME_TTL = 60.0  # 초

# 네이버 테마 목록의 **한 페이지 행 수**. 코드에 상수로 적혀 있지 않아 2026-09-03 에
# `theme.naver?page=1·2·3` 을 실제로 받아 셌다 — 세 페이지 모두 **40행**이었다.
# (규칙으로 계산하지 않는다 — 이 값이 틀리면 순위가 통째로 어긋난다.)
# 마지막 페이지가 짧아도 `(page-1)*40 + i` 는 그대로 맞는다.
_THEME_PAGE_SIZE = 40


def _naver_get(url: str, encoding: str = "euc-kr") -> Optional[str]:
    """네이버 금융 페이지를 지정 인코딩으로 받아 문자열로 반환. 실패 시 None(가짜 생성 금지).

    ★ 인코딩 주의(2026-07-04 실측): 네이버 금융도 페이지별로 charset 이 다르다.
      - /sise/theme.naver, /item/news_news, /item/news_notice → EUC-KR(cp949)
      - /item/main.naver(종목 메인) → UTF-8  ← 여기에 euc-kr 을 강제하면 한글이 깨진다.
      따라서 호출부가 실제 charset 을 넘긴다(기본값은 기존 테마 로직 호환 위해 euc-kr).
    """
    try:
        import requests  # 지연 import
        r = requests.get(url, headers=_NAVER_UA, timeout=8)
        r.encoding = encoding
        if r.status_code != 200:
            logger.warning(f"[market] 네이버 {url} status={r.status_code}")
            return None
        return r.text
    except Exception as e:
        logger.warning(f"[market] 네이버 요청 실패 {url}: {e}")
        return None


def _to_float_pct(text: str) -> float:
    """'+7.48%', '-5.35%', '0.00%' 같은 등락률 문자열을 부호 포함 float 로 변환."""
    import re
    m = re.search(r"[-+]?\d[\d,]*\.?\d*", (text or "").replace("%", ""))
    if not m:
        return 0.0
    try:
        return float(m.group().replace(",", ""))
    except ValueError:
        return 0.0


def _to_int(text: str) -> int:
    """'2,425,000', '238,000' 같은 숫자 문자열을 int 로 변환(콤마 제거)."""
    import re
    m = re.search(r"-?\d[\d,]*", text or "")
    if not m:
        return 0
    try:
        return int(m.group().replace(",", ""))
    except ValueError:
        return 0


@router.get("/themes", response_model=List[ThemeItem], summary="네이버 금융 테마 순위")
def get_themes(page: int = 1, current_user: User = Depends(get_current_user)):
    """네이버 금융 테마 순위 실데이터. 실패/차단 시 빈 배열(합성 금지 §178).

    ★rank 는 **전체 목록 기준**이다★ 종전에는 페이지 안에서만 1 부터 세어서
    3페이지 첫 줄도 `rank=1` 로 나갔다. 네이버 테마 목록은 전일대비 등락률
    **내림차순 전역 정렬**이라, 화면의 「순위」 열이 페이지마다 다른 뜻을 갖고
    거짓을 말했다(§178). 전역 순위 = `(page-1) * _THEME_PAGE_SIZE + i`.
    """
    from bs4 import BeautifulSoup

    # 페이지 번호는 1 부터다. 0·음수가 오면 네이버는 1페이지를 주므로 순위도 1페이지로 센다
    # (정규화하지 않으면 rank 가 음수로 나간다).
    pageno = max(1, int(page))

    def fetch() -> List[ThemeItem]:
        html = _naver_get(f"{_NAVER_FINANCE}/sise/theme.naver?page={pageno}")
        if not html:
            return []
        soup = BeautifulSoup(html, "lxml")
        table = soup.select_one("table.type_1")
        if table is None:
            logger.warning("[market] 테마 목록 table.type_1 없음")
            return []

        items: List[ThemeItem] = []
        rank = 0
        for tr in table.select("tr"):
            a = tr.select_one("a[href*='sise_group_detail']")
            if not a:
                continue
            # 테마 번호(no) 추출: /sise/sise_group_detail.naver?type=theme&no=NNN
            import re
            m = re.search(r"no=(\d+)", a.get("href", ""))
            if not m:
                continue
            no = int(m.group(1))
            tds = [td.get_text(strip=True) for td in tr.select("td")]
            # 컬럼: [테마명, 전일대비%, 최근3일%, 상승, 보합, 하락, 주도주1, 주도주2]
            if len(tds) < 6:
                continue
            rank += 1
            items.append(ThemeItem(
                no=no,
                name=a.get_text(strip=True),
                change_pct=_to_float_pct(tds[1]),   # 전일대비 = 테마 등락률
                up_count=_to_int(tds[3]),
                flat_count=_to_int(tds[4]),
                down_count=_to_int(tds[5]),
                rank=(pageno - 1) * _THEME_PAGE_SIZE + rank,
            ))
        return items

    try:
        return _cached(f"themes:{pageno}", _THEME_TTL, fetch)
    except Exception as e:
        logger.warning(f"[market] 테마 목록 조회 실패: {e}")
        return []


def _fetch_theme_detail(no: int) -> ThemeDetailResponse:
    """테마 상세(소속 종목·등락) 실데이터 크롤링 — 캐시 없는 순수 fetch.

    ★ get_theme_detail 과 insight 엔드포인트가 **동일한 실데이터**를 쓰도록 공유한다.
    실패/없음 시 stocks=[] (헤더만, 합성 금지 §178).
    """
    import re
    from bs4 import BeautifulSoup

    html = _naver_get(
        f"{_NAVER_FINANCE}/sise/sise_group_detail.naver?type=theme&no={int(no)}"
    )
    if not html:
        return ThemeDetailResponse(no=no, name="", change_pct=0.0, stocks=[])
    soup = BeautifulSoup(html, "lxml")

    # 테마명: <title> '반도체 대표주(생산) : Npay 증권' 에서 앞부분
    theme_name = ""
    if soup.title:
        theme_name = soup.title.get_text(strip=True).split(":")[0].strip()

    # 테마 등락률: 상세 페이지 상단 요약의 첫 등락률 토큰(±N.NN%) = 테마 전체 등락률
    change_pct = 0.0
    first_pct = re.search(r"[-+]\d[\d,]*\.\d+%", soup.get_text(" ", strip=True))
    if first_pct:
        change_pct = _to_float_pct(first_pct.group())

    stocks: List[ThemeStock] = []
    table = soup.select_one("table.type_5")
    if table is not None:
        for tr in table.select("tr"):
            a = tr.select_one("a[href*='/item/main']")
            if not a:
                continue
            cm = re.search(r"code=(\d{6})", a.get("href", ""))
            if not cm:
                continue
            tds = [td.get_text(strip=True) for td in tr.select("td")]
            # 컬럼: [종목명, (편입사유), 현재가, 전일비, 등락률, 매수호가, 매도호가, 거래량, ...]
            if len(tds) < 8:
                continue
            # 편입사유 컬럼 유무에 따라 인덱스 보정: 현재가/등락률/거래량을 형식으로 탐지
            # 안정적으로 뒤에서부터: 거래량은 큰 정수, 등락률은 %, 현재가는 종목명 다음 큰 정수
            price = _to_int(tds[2])
            # 등락률: '%' 포함 셀 중 첫 번째
            pct = 0.0
            for cell in tds[2:]:
                if "%" in cell:
                    pct = _to_float_pct(cell)
                    break
            # 거래량: '%' 이후 셀들 중 첫 큰 정수(현재가/호가와 구분 위해 마지막쪽)
            nums = [_to_int(c) for c in tds if c and "%" not in c and re.search(r"\d", c)]
            # nums = [현재가, 전일비, 매수호가, 매도호가, 거래량, 거래대금, 전일거래량...]
            volume = nums[4] if len(nums) >= 5 else 0
            stocks.append(ThemeStock(
                code=cm.group(1),
                name=a.get_text(strip=True),
                price=price,
                change_pct=pct,
                volume=volume,
            ))

    return ThemeDetailResponse(no=no, name=theme_name, change_pct=change_pct, stocks=stocks)


@router.get("/themes/{no}", response_model=ThemeDetailResponse, summary="네이버 금융 테마 소속 종목")
def get_theme_detail(no: int, current_user: User = Depends(get_current_user)):
    """특정 테마 소속 종목 실데이터. 실패/없음 시 stocks=[] (헤더만, 합성 금지 §178)."""
    try:
        return _cached(f"theme:{int(no)}", _THEME_TTL, lambda: _fetch_theme_detail(no))
    except Exception as e:
        logger.warning(f"[market] 테마 상세 조회 실패 no={no}: {e}")
        return ThemeDetailResponse(no=no, name="", change_pct=0.0, stocks=[])


# ── 테마 AI 분석 사유 (왜 이 테마가 움직이는가) ────────────────────────────
#
# ★ 실데이터 정책 (테마 insight, 2026-07-04):
# - 근거 데이터는 오직 위 _fetch_theme_detail() 실크롤링 결과(테마 소속 종목·등락·거래량).
# - LLM(Claude) 사용: ANTHROPIC_API_KEY 가 있으면 실데이터를 컨텍스트로 넣어 자연어 'why'
#   (summary + reasons)를 생성 → source='ai'. 키 미설정/호출 실패 시 데이터 규칙 요약으로
#   폴백 → source='data'.
# - 어떤 경우에도 가짜 예측/목표주가/수익전망 생성 금지(자본시장법 §178). '왜 움직였나'만.
# - 데이터 자체가 없으면(크롤링 실패/소속 종목 0) summary="", reasons=[] (빈 분석).


# ★[사실]/[해석] 라벨은 새로 만들지 않고 AI 조언 쪽 한 벌을 그대로 쓴다★
# 두 벌로 두면 한쪽 문구를 고쳤을 때 같은 제품의 두 화면이 조용히 갈린다.
from app.api.routes.ai_insights import (  # noqa: E402
    _ensure_labeled,
    _fact,
    _fact_then_interp,
    _interp,
)


def _rank_stocks(stocks: List[ThemeStock]) -> Dict[str, List[ThemeStock]]:
    """소속 종목을 상승/하락/거래량 기준으로 분류·정렬 (규칙 요약·LLM 컨텍스트 공용)."""
    up = sorted([s for s in stocks if s.change_pct > 0], key=lambda s: s.change_pct, reverse=True)
    down = sorted([s for s in stocks if s.change_pct < 0], key=lambda s: s.change_pct)
    by_vol = sorted(stocks, key=lambda s: s.volume, reverse=True)
    return {"up": up, "down": down, "by_vol": by_vol}


def _data_insight(detail: ThemeDetailResponse) -> ThemeInsightResponse:
    """LLM 없이(또는 실패 시) 실데이터만으로 규칙 기반 요약. 예측·전망 없음(§178)."""
    stocks = detail.stocks
    if not stocks:
        # 데이터 자체가 없으면 빈 분석 — 가짜로 채우지 않는다.
        return ThemeInsightResponse(no=detail.no, name=detail.name, summary="", reasons=[], source="data")

    ranked = _rank_stocks(stocks)
    up, down, by_vol = ranked["up"], ranked["down"], ranked["by_vol"]
    total = len(stocks)

    # 대표 상승 종목 top3 (등락률 순)
    leaders = up[:3]
    leaders_txt = ", ".join(f"{s.name}({fmt_pct(s.change_pct)})" for s in leaders) if leaders else "없음"

    trend = "강세" if detail.change_pct > 0 else ("약세" if detail.change_pct < 0 else "보합")

    # ★사실절과 판단절을 갈라 쓴다★ 크롤링에서 그대로 읽은 값과, 그 값을 보고 우리가
    # 붙인 이름('강세'·'주도주')이 한 문장에 같은 톤으로 붙어 나가고 있었다.
    fact_txt = (
        f"'{detail.name}' 테마는 전일 대비 {fmt_pct(detail.change_pct)}입니다. "
        f"소속 {total}개 종목 중 상승 {len(up)}·하락 {len(down)}입니다."
    )
    if leaders:
        fact_txt += f" 등락률 상위 종목은 {leaders_txt}입니다."
    interp_txt = f"테마 등락률을 기준으로 {trend}로 분류했습니다."
    if leaders:
        # ★'주도' 는 인과 주장이다★ 우리가 가진 것은 등락률 순위뿐이고, 그 종목이
        # 테마를 끌어올렸는지는 확인한 적이 없다. 그래서 사실이 아니라 해석이다.
        interp_txt += " 등락률 상위 종목을 상승 주도주로 봤습니다(인과를 확인한 것은 아닙니다)."
    else:
        interp_txt += " 상승 종목이 없어 뚜렷한 상승 주도주는 없다고 봤습니다."
    summary = f"{_fact(fact_txt)} {_interp(interp_txt)}"

    reasons: List[str] = [
        _fact_then_interp(f"테마 등락률 {fmt_pct(detail.change_pct)}", f"{trend}으로 분류"),
        _fact(f"상승 {len(up)}종목 / 하락 {len(down)}종목 (총 {total})"),
    ]
    if leaders:
        reasons.append(_fact_then_interp(f"등락률 상위: {leaders_txt}", "상승 주도주로 봤습니다"))
    if by_vol and by_vol[0].volume > 0:
        top_vol = by_vol[0]
        reasons.append(_fact(f"거래량 상위: {top_vol.name} ({fmt_num(top_vol.volume)}주, {fmt_pct(top_vol.change_pct)})"))

    return ThemeInsightResponse(
        no=detail.no, name=detail.name, summary=summary, reasons=reasons, source="data",
    )


def fmt_pct(v: float) -> str:
    """등락률 표시(+1.23% / -0.50%) — 프론트와 동일 규약."""
    return f"{'+' if v > 0 else ''}{v:.2f}%"


def fmt_num(v: int) -> str:
    """천단위 콤마."""
    return f"{int(v):,}"


_INSIGHT_SYSTEM = (
    "당신은 한국 주식시장 테마 분석가입니다. 제공된 '실데이터'(테마 소속 종목·등락률·거래량)"
    "만을 근거로, 이 테마가 오늘 왜 움직였는지 사실 기반으로 설명하세요. "
    "규칙: (1) 미래 주가·목표가·수익률 예측 절대 금지. (2) 제공되지 않은 종목·수치·뉴스를 "
    "지어내지 말 것. (3) '~로 보입니다/추정됩니다' 식 근거 있는 관찰만. "
    "(4) ★문장마다 근거의 종류를 밝힐 것★ 제공된 수치를 그대로 읽거나 산수만 한 문장은 "
    "'[사실] ' 로, 그것을 근거로 당신이 내린 판단(주도주·강세/약세·성격 분류)은 "
    "'[해석] ' 로 시작하세요. 한 문장에 둘이 섞이면 두 문장으로 나누세요. "
    "출력은 반드시 JSON 한 개: {\"summary\": string(한국어 1~2문단), \"reasons\": string[](핵심 근거 3~5개)}."
)


def _build_insight_prompt(detail: ThemeDetailResponse) -> str:
    """LLM 컨텍스트 — 실데이터를 표 형태 텍스트로 직렬화."""
    ranked = _rank_stocks(detail.stocks)
    lines = [
        f"테마명: {detail.name}",
        f"테마 등락률(전일대비): {fmt_pct(detail.change_pct)}",
        f"소속 종목 수: {len(detail.stocks)} (상승 {len(ranked['up'])} / 하락 {len(ranked['down'])})",
        "",
        "소속 종목 (종목명 | 등락률 | 현재가 | 거래량):",
    ]
    # 등락률 순으로 최대 15종목만(토큰 절약)
    ordered = sorted(detail.stocks, key=lambda s: s.change_pct, reverse=True)[:15]
    for s in ordered:
        lines.append(f"- {s.name} | {fmt_pct(s.change_pct)} | {fmt_num(s.price)}원 | {fmt_num(s.volume)}주")
    lines.append("")
    lines.append("위 실데이터만으로 이 테마가 왜 움직였는지 JSON 으로 답하세요.")
    return "\n".join(lines)


@router.get("/themes/{no}/insight", response_model=ThemeInsightResponse,
            summary="테마 AI 분석 사유 (왜 이 테마가 움직이는가)")
async def get_theme_insight(no: int, current_user: User = Depends(get_current_user)):
    """테마 소속 종목·등락 실데이터 기반 'why' 분석.
    LLM(Claude) 가능 시 자연어 생성(source='ai'), 아니면 규칙 요약(source='data').
    가짜 예측/수익전망 금지(§178). 데이터 없으면 빈 분석.
    """
    # 1) 근거 실데이터 확보 (theme detail 과 동일 캐시 재사용)
    try:
        detail = _cached(f"theme:{int(no)}", _THEME_TTL, lambda: _fetch_theme_detail(no))
    except Exception as e:
        logger.warning(f"[market] insight 실데이터 조회 실패 no={no}: {e}")
        return ThemeInsightResponse(no=no, name="", summary="", reasons=[], source="data")

    # 데이터 자체가 없으면 빈 분석 (가짜 생성 금지 §178)
    if not detail.stocks:
        return ThemeInsightResponse(no=no, name=detail.name, summary="", reasons=[], source="data")

    # 2) LLM 미설정이면 곧장 데이터 규칙 요약
    from app.ai import anthropic_client
    if not anthropic_client.is_available():
        return _data_insight(detail)

    # 3) LLM 호출 — 실데이터를 컨텍스트로 자연어 'why' 생성
    try:
        result = await anthropic_client.complete(
            _build_insight_prompt(detail),
            system=_INSIGHT_SYSTEM,
            max_tokens=900,
            temperature=0.3,
        )
    except Exception as e:  # noqa: BLE001
        logger.warning(f"[market] insight LLM 호출 실패 no={no}: {e}")
        result = None

    if not result or not result.get("text"):
        return _data_insight(detail)  # 실패 시 데이터 폴백

    # 4) LLM JSON 파싱 — 실패하면 데이터 폴백(가짜 텍스트 방지)
    import re as _re
    text = result["text"].strip()
    try:
        m = _re.search(r"\{.*\}", text, _re.DOTALL)  # 앞뒤 설명문 제거
        parsed = json.loads(m.group() if m else text)
        summary = str(parsed.get("summary", "")).strip()
        reasons_raw = parsed.get("reasons", [])
        reasons = [str(r).strip() for r in reasons_raw if str(r).strip()] if isinstance(reasons_raw, list) else []
    except (json.JSONDecodeError, AttributeError, TypeError) as e:
        logger.warning(f"[market] insight LLM JSON 파싱 실패 no={no}: {e}")
        return _data_insight(detail)

    if not summary:  # 빈 결과면 데이터 폴백
        return _data_insight(detail)

    # ★모르면 [해석] 쪽★ 모델 문장은 우리가 크롤링값과 대조한 적이 없다.
    # 검증하지 않은 문장을 [사실] 로 덮는 것이 이 조각이 없애려는 결함 그 자체다.
    return ThemeInsightResponse(
        no=no,
        name=detail.name,
        summary=_ensure_labeled(summary),
        reasons=[_ensure_labeled(r) for r in reasons],
        source="ai",
    )


# ── 종목 재무지표 / 뉴스 / 공시 (네이버 금융 실데이터 크롤링) ─────────────
#
# ★ 실데이터 정책 (재무·뉴스·공시, 2026-07-04):
# - 소스: 네이버 금융(무료·무키). 프론트 FinancePanel 의 하드코딩(삼성전자 PER 12.4x 등)을
#   실데이터로 대체하기 위한 API. 합성·랜덤·하드코딩 재무수치/뉴스/공시 절대 금지(§178).
# - 크롤링/파싱 실패 시: 재무는 해당 필드 None(0으로 채우지 말 것), 뉴스/공시는 빈 배열.
# - 인코딩 실측: item/main = UTF-8, news_news/news_notice = EUC-KR (_naver_get 에 명시).
# - 저작권: 뉴스는 제목·일시·언론사·원문링크만 추출. 본문/요약/이미지는 크롤링·저장 금지.
# - 캐시는 다른 엔드포인트와 동일하게 _cached() 재사용. 인증도 동일하게 get_current_user.

_FIN_TTL = 60.0   # 초 (재무지표는 자주 안 바뀜)
_NEWS_TTL = 60.0  # 초
# #6: 공시는 분 단위로 바뀌지 않으므로 캐시 TTL 을 크게 늘려 재크롤링 지연을 줄인다(체감 속도 개선).
_DISC_TTL = 600.0  # 초 (10분)


def _fin_float(text: Optional[str]) -> Optional[float]:
    """'25.02', 'N/A', '' → float 또는 None(파싱 실패는 가짜 대신 None, §178)."""
    if not text:
        return None
    import re
    m = re.search(r"-?\d+\.?\d*", text.replace(",", ""))
    if not m:
        return None
    try:
        return float(m.group())
    except ValueError:
        return None


def _fin_int(text: Optional[str]) -> Optional[int]:
    """'12,372', '' → int 또는 None(파싱 실패는 None)."""
    if not text:
        return None
    import re
    m = re.search(r"-?\d[\d,]*", text)
    if not m:
        return None
    try:
        return int(m.group().replace(",", ""))
    except ValueError:
        return None


@router.get("/financials/{code}", response_model=FinancialsResponse,
            summary="종목 재무지표 (PER/EPS/PBR/BPS/배당수익률/시가총액/ROE)")
def get_financials(code: str, current_user: User = Depends(get_current_user)):
    """네이버 금융 종목 메인(item/main, UTF-8) 실데이터 파싱.
    파싱 안 되는 값은 None(0/가짜 금지 §178). 프론트에서 None 은 '-' 로 표시.
    """
    import re
    from bs4 import BeautifulSoup

    def fetch() -> FinancialsResponse:
        # item/main 은 UTF-8 (euc-kr 강제하면 조/억 등 한글이 깨진다 — 2026-07-04 실측)
        html = _naver_get(f"{_NAVER_FINANCE}/item/main.naver?code={code}", encoding="utf-8")
        if not html:
            return FinancialsResponse(code=code, name="")
        soup = BeautifulSoup(html, "lxml")

        # 종목명
        h2 = soup.select_one(".wrap_company h2")
        name = h2.get_text(strip=True) if h2 else ""

        def em_text(elem_id: str) -> Optional[str]:
            el = soup.select_one(f"em#{elem_id}")
            return el.get_text(" ", strip=True) if el else None

        per = _fin_float(em_text("_per"))
        eps = _fin_int(em_text("_eps"))
        pbr = _fin_float(em_text("_pbr"))
        dividend_yield = _fin_float(em_text("_dvr"))  # 배당수익률(%)

        # BPS: em#_bps 는 없음 → PBR/BPS 요약 행에서 마지막 정수(=BPS) 추출
        bps: Optional[int] = None
        tab = soup.select_one("#tab_con1")
        if tab is not None:
            for tr in tab.select("tr"):
                txt = tr.get_text(" ", strip=True)
                if "BPS" in txt:
                    nums = re.findall(r"\d[\d,]*", txt)
                    if nums:
                        bps = int(nums[-1].replace(",", ""))
                    break

        # 시가총액: em#_market_sum 부모 td 텍스트 '1,809조 4,232억' → 총 억 단위 정수
        market_cap: Optional[int] = None
        ms = soup.select_one("em#_market_sum")
        if ms is not None:
            td = ms.find_parent("td")
            raw = (td.get_text(" ", strip=True) if td else ms.get_text(" ", strip=True)).replace(",", "")
            total = 0
            m_jo = re.search(r"(\d+)\s*조", raw)
            if m_jo:
                total += int(m_jo.group(1)) * 10000   # 1조 = 10,000억
                m_eok = re.search(r"조\s*(\d+)", raw)  # 조 뒤 숫자 = 억
                if m_eok:
                    total += int(m_eok.group(1))
            else:
                m = re.search(r"(\d+)", raw)
                if m:
                    total = int(m.group(1))
            market_cap = total or None

        # ROE: 메인 페이지 '주요재무정보' 표에서 최근 '확정' 연간 값('(E)' 추정치 제외).
        #      없으면 None(가짜로 만들지 말 것 §178).
        roe: Optional[float] = None
        for t in soup.select("table"):
            roe_tr = None
            for tr in t.select("tr"):
                th = tr.select_one("th")
                if th and th.get_text(strip=True).startswith("ROE"):
                    roe_tr = tr
                    break
            if roe_tr is None:
                continue
            # 기간 헤더 행: 셀이 'YYYY.MM' 형태인 thead 행을 찾는다
            period_cells: List[str] = []
            for hr in t.select("thead tr"):
                cells = [c.get_text(" ", strip=True) for c in hr.select("th")]
                if any(re.match(r"\d{4}\.\d{2}", c) for c in cells):
                    period_cells = cells
                    break
            vals = [td.get_text(strip=True) for td in roe_tr.select("td")]
            # 연간 확정 컬럼(YYYY.MM, '(E)' 없는 것)만 대상으로 가장 최근 값 채택
            annual_idx = [i for i, p in enumerate(period_cells)
                          if re.match(r"\d{4}\.\d{2}$", p) and "E" not in p]
            for i in reversed(annual_idx):
                if i < len(vals) and vals[i] not in ("", "-"):
                    roe = _fin_float(vals[i])
                    break
            break

        return FinancialsResponse(
            code=code, name=name, per=per, eps=eps, pbr=pbr, bps=bps,
            dividend_yield=dividend_yield, market_cap=market_cap, roe=roe,
        )

    try:
        return _cached(f"fin:{code}", _FIN_TTL, fetch)
    except Exception as e:
        logger.warning(f"[market] 재무지표 조회 실패 {code}: {e}")
        return FinancialsResponse(code=code, name="")


def _fmt_news_datetime(raw: Optional[str]) -> str:
    """'202607041241' → '2026-07-04 12:41'. 형식이 다르면 원문 그대로(가짜 금지)."""
    if not raw:
        return ""
    s = str(raw).strip()
    if len(s) == 12 and s.isdigit():
        return f"{s[0:4]}-{s[4:6]}-{s[6:8]} {s[8:10]}:{s[10:12]}"
    if len(s) == 8 and s.isdigit():
        return f"{s[0:4]}-{s[4:6]}-{s[6:8]}"
    return s


def _fmt_disclosure_date(raw: Optional[str]) -> str:
    """'2026-10-15T06:50:25' → '2026-10-15'. 형식이 다르면 원문 그대로(가짜 금지).

    ★시각을 버리는 것은 ⟪모르기 때문⟫ 이다(§178)★ 출처의 시각이 KST 인지 UTC 인지
    재지 못했다(`get_stock_disclosures` 머리말에 까닭을 적어 두었다) — 모르는 것을
    화면에 적지 않는다. 형제 `_fmt_news_datetime` 은 시각을 적는데, 그쪽 출처는
    ⟪지금 시각⟫ 과 맞대 보고 KST 임을 확인한 것이다.
    """
    if not raw:
        return ""
    s = str(raw).strip()
    if len(s) >= 10 and s[4] == "-" and s[7] == "-" and s[:4].isdigit():
        return s[:10]
    return s


@router.get("/news/{code}", response_model=List[StockNewsItem],
            summary="종목 뉴스 (제목/시간/출처/링크)")
def get_stock_news(code: str, limit: int = 10, current_user: User = Depends(get_current_user)):
    """종목 뉴스 실데이터. 네이버 금융 종목뉴스 iframe(item/news_news)은 목록을
    JS(AJAX)로 채우므로 서버사이드 HTML 엔 데이터가 없다. 실제 데이터 소스인
    네이버 종목뉴스 JSON API(m.stock.naver.com/api/news/stock)를 그대로 사용한다.

    저작권 준수: 제목·게재일시·언론사·원문 절대 URL 만 추출한다.
    본문(body)·요약·이미지는 절대 크롤링/저장하지 않는다. 실패 시 빈 배열(§178).
    """
    import json as _json

    def fetch() -> List[StockNewsItem]:
        try:
            import requests
            url = (f"https://m.stock.naver.com/api/news/stock/{code}"
                   f"?pageSize={max(1, min(int(limit), 30))}&page=1")
            r = requests.get(url, headers=_NAVER_UA, timeout=8)
            if r.status_code != 200:
                logger.warning(f"[market] 종목뉴스 API status={r.status_code} {code}")
                return []
            data = r.json()
        except Exception as e:
            logger.warning(f"[market] 종목뉴스 요청 실패 {code}: {e}")
            return []

        # 응답: [{ total, items:[ {title,titleFull,datetime,officeName,officeId,articleId,mobileNewsUrl,...} ] }, ...]
        items: List[StockNewsItem] = []
        clusters = data if isinstance(data, list) else data.get("clusterList", [])
        for cluster in clusters:
            for it in (cluster.get("items") or []):
                title = (it.get("titleFull") or it.get("title") or "").strip()
                if not title:
                    continue
                # 원문 절대 URL: mobileNewsUrl 우선, 없으면 officeId/articleId 로 구성
                url_ = it.get("mobileNewsUrl") or ""
                if not url_:
                    oid, aid = it.get("officeId"), it.get("articleId")
                    if oid and aid:
                        url_ = f"https://n.news.naver.com/mnews/article/{oid}/{aid}"
                if not url_:
                    continue
                items.append(StockNewsItem(
                    title=title,
                    datetime=_fmt_news_datetime(it.get("datetime")),
                    source=(it.get("officeName") or "").strip(),
                    url=url_,
                ))
                if len(items) >= int(limit):
                    return items
        return items

    try:
        return _cached(f"news:{code}:{int(limit)}", _NEWS_TTL, fetch)
    except Exception as e:
        logger.warning(f"[market] 종목뉴스 조회 실패 {code}: {e}")
        return []


@router.get("/disclosures/{code}", response_model=List[StockDisclosureItem],
            summary="종목 공시 (제목/날짜/출처/링크)")
def get_stock_disclosures(code: str, limit: int = 10, current_user: User = Depends(get_current_user)):
    """종목 공시 실데이터. 네이버 종목공시 JSON API(m.stock.naver.com/api/stock/{code}/disclosure).

    ★왜 출처를 옮겼나 — 종전 출처가 ⟪죽었다⟫(2026-10-17 에 직접 불러 쟀다)★
      종전에는 네이버 금융 공시 iframe(`item/news_notice.naver`, EUC-KR)을 파싱했는데
      그 경로가 지금 ★HTTP 410(Gone)★ 이다 — `005930` 으로 그대로 불러
      `[market] 네이버 …news_notice.naver?code=005930&page=1 status=410` 과 ★0건★ 을
      받았다. `_naver_get` 이 비200을 `None` 으로 돌리고 이 라우트가 그것을 `[]` 로
      돌려주므로, PC 「종목정보 > 공시」 탭은 ⟪어느 종목을 골라도⟫ 「표시할 공시가
      없습니다」 를 적었다 — 삼성전자에도 그렇게 적었다(§178 — 못 받은 것을
      ⟪없다⟫ 로 말하고 있었다).
      ★형제 라우트가 같은 병을 같은 길로 이미 고쳐 두었다★ 바로 위 `get_stock_news`
      도 iframe(`item/news_news`)이 막혀 `m.stock.naver.com/api/news/stock` 으로
      옮긴 것이다 — ★새 출처군이 아니고 새 어휘도 0단어★ 다.
    ★실측(2026-10-17 · 무키·무인증)★ `005930`·`000660`·`035720`·`196170` 네 종목에서
      ★전부 200·실데이터★ 를 받았고(`title`·`datetime`·`author`·`disclosureId`),
      `001527`(우선주)은 ★200·0건★ 이었다 ⇒ ⟪정말 없는 종목⟫ 은 그대로 빈 목록이다.
    ★시각은 ⟪적지 않는다⟫ — 시간대를 확인하지 못했다(§178)★ 출처가 주는
      `datetime` 은 `2026-10-15T06:50:25` 꼴인데 이것이 KST 인지 UTC 인지 ★재지
      못했다★(이 날은 토요일이라 당일 공시가 0건이어서 ⟪지금 시각⟫ 과 맞대 볼
      표본이 없었다). 그래서 ⟪날짜만⟫ 싣는다 — 응답 칸 이름도 종전과 같은 `date`
      이고 종전 출처(`td.date`)도 날짜만 주었으므로 ★화면 꼴이 안 바뀐다★.
      시간대를 재서 확인하면 그때 시각을 붙이면 된다.
    저작권 준수: 제목·날짜·출처·원문(네이버 공시 상세) 링크만 싣는다.
      공시 본문(`contents`)은 상세 API 에 있지만 ★긁지도 저장하지도 않는다★.
    실패/없음 시 빈 배열(§178) — 형제 뉴스 라우트와 같은 잣대다.
    """
    def fetch() -> List[StockDisclosureItem]:
        try:
            import requests
            url = (f"https://m.stock.naver.com/api/stock/{code}/disclosure"
                   f"?pageSize={max(1, min(int(limit), 30))}&page=1")
            r = requests.get(url, headers=_NAVER_UA, timeout=8)
            if r.status_code != 200:
                logger.warning(f"[market] 종목공시 API status={r.status_code} {code}")
                return []
            data = r.json()
        except Exception as e:
            logger.warning(f"[market] 종목공시 요청 실패 {code}: {e}")
            return []

        # 응답: [{ itemCode, disclosureId, title, datetime, author }, ...] (평평한 배열)
        items: List[StockDisclosureItem] = []
        for it in (data if isinstance(data, list) else []):
            if not isinstance(it, dict):
                continue
            title = (it.get("title") or "").strip()
            did = it.get("disclosureId")
            if not title or not did:
                continue
            items.append(StockDisclosureItem(
                title=title,
                date=_fmt_disclosure_date(it.get("datetime")),
                source=(it.get("author") or "").strip(),
                # 원문(네이버 공시 상세) — 목록이 준 id 라 언제나 실제로 있는 글이다.
                url=f"https://m.stock.naver.com/domestic/stock/{code}/disclosure/{did}",
            ))
            if len(items) >= int(limit):
                break
        return items

    try:
        # ★캐시 키를 바꿨다★ 같은 키에 종전(410→`[]`) 값이 10분 남아 있으면 배포
        #   직후 10분간 ⟪여전히 0건⟫ 으로 보인다 — 고객이 먼저 보는 그 10분이다.
        return _cached(f"disc2:{code}:{int(limit)}", _DISC_TTL, fetch)
    except Exception as e:
        logger.warning(f"[market] 공시 조회 실패 {code}: {e}")
        return []


# ── /api/market/quote-sources — 자산군별 시세 출처 ────────────────────────────
@router.get("/quote-sources")
def quote_sources(current_user: User = Depends(get_current_user)) -> Dict[str, Any]:
    """자산군마다 시세를 **어디서** 받아오고 그것이 실시간인지 답한다.

    ★왜 서버가 답해야 하나★ 국내주식 시세는 서버에 KIS 시세 키가 있으면 장중
    실시간, 없으면 **전일 종가(FDR 일봉)** 다. 그 갈림은 운영 환경변수가 정하므로
    프론트가 알 수 없다. 인스턴스를 만들기 전 비교표의 '시세' 칸이 이걸 쓴다.

    ★§178★ 판정 근거와 모르는 자산군 처리는 `app.services.quote_sources` 참조.
    키 값은 응답에 담기지 않는다 — 설정 여부(참/거짓)만 나간다.
    """
    from app.services.quote_sources import quote_sources_payload

    return quote_sources_payload()
