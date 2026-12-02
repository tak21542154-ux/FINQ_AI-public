"""공개 일봉 시세 API — 홈페이지 랜딩의 '조건 확인' 기능용 (2026-08).

왜 필요한가
  랜딩(`finqai.php`)의 '내 규칙, 실제 시세에서 확인' 은 브라우저가 직접 업비트 공개 API 를
  호출해 **코인**만 확인할 수 있었다. 국내주식은 브라우저에서 바로 부를 수 있는 무키·CORS
  시세원이 없어 "국내주식은 확인 불가" 라고만 안내했다. 이 엔드포인트가 그 빈칸을 채운다.

설계 원칙
  · **읽기 전용·인증 불필요** — 방문자(비회원)가 쓰는 기능이다.
  · **화이트리스트** — 임의 종목 조회 대행이 되지 않도록 대표 종목만 허용한다.
  · **캐시** — 일봉은 하루 한 번 바뀐다. 같은 종목을 반복 조회해도 외부에 한 번만 나간다.
  · **§178** — 시세를 못 구하면 **빈 배열이나 임의 값으로 채우지 않고** 실패를 그대로 알린다.
    (가짜 캔들로 조건이 성립한 것처럼 보이면 투자 판단을 오도한다.)
  · **무한 대기 금지** — FDR 은 상대가 응답하지 않으면 영원히 멈춘다.
    이미 있는 데드라인 헬퍼(`price_history._fdr_read`)를 재사용한다.
"""
from __future__ import annotations

import json
import logging
import threading
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional

from fastapi import APIRouter, HTTPException, Query

from app.services.price_history import _fdr_read

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/public", tags=["공개 시세(랜딩)"])

# 허용 종목 — 랜딩에서 고를 수 있는 대표 종목만. 임의 코드 조회 대행 방지.
#   kr_stock : FinanceDataReader 일봉
#   us_stock : Yahoo 공개 차트(브라우저에서 직접 부르면 CORS 로 막혀 서버가 대신 조달)
ALLOWED: Dict[str, str] = {
    "005930": "삼성전자",
    "000660": "SK하이닉스",
    "035420": "NAVER",
    "035720": "카카오",
    "005380": "현대차",
}

US_ALLOWED: Dict[str, str] = {
    "AAPL": "애플",
    "MSFT": "마이크로소프트",
    "NVDA": "엔비디아",
    "TSLA": "테슬라",
    "GOOGL": "알파벳",
}

# global_spot / global_futures : 바이낸스 공개 klines.
#   ★국내 망에서는 바이낸스 도메인이 브라우저에서 도달되지 않는다(실측: Failed to fetch).★
#   랜딩이 직접 부르면 국내 방문자에게는 항상 실패하므로 서버가 대신 조달한다.
GLOBAL_ALLOWED: Dict[str, str] = {
    "BTCUSDT": "BTC",
    "ETHUSDT": "ETH",
}

# coin_krw : 업비트 공개 일봉.
#   브라우저가 직접 불러도 되지만, 여러 종목을 잇달아 부르면 업비트가 그 IP 를 막는다
#   (실측: 첫 건만 200, 이후 간격을 3초까지 벌려도 전부 차단). 방문자마다 겪을 수 있는
#   문제라 서버가 대신 조달하고 30분 캐시한다 — 업비트에는 종목당 30분에 한 번만 나간다.
COIN_ALLOWED: Dict[str, str] = {
    "KRW-BTC": "비트코인",
    "KRW-ETH": "이더리움",
    "KRW-XRP": "리플",
    "KRW-SOL": "솔라나",
}

MAX_DAYS = 1500         # 일봉 435 · 주봉 640 · ★월봉 1430★
#   랜딩이 주봉에 이어 월봉까지 열었다. MACD(12,26,9)를 월봉으로 보려면 26+9 = 35개월
#   (약 1085일)을 미리 채워야 첫 달부터 판정이 된다. 365 + 1085 = 1450, 여유 포함 1500.
#   ★시세원이 다 주지는 못한다★ 실측: 업비트 1600봉(8페이지)·야후 10y 2512봉은 되지만
#   바이낸스는 limit 을 1500 으로 줘도 1000봉만 준다. 글로벌 월봉은 워밍업이 모자랄 수
#   있고, 그때는 랜딩이 '앞 N봉은 판정할 수 없었다' 고 그대로 밝힌다(§178).
_CACHE_TTL_SEC = 1800          # 30분 — 일봉은 하루 한 번 바뀐다
_HTTP_TIMEOUT_SEC = 12         # 외부 응답 대기 상한(무한 대기 금지)
_cache: Dict[str, tuple] = {}  # code -> (fetched_at, rows)
_global_source: Dict[str, str] = {}  # code -> 실제로 성공한 글로벌 시세원 이름
_lock = threading.Lock()


def _rows_from_df(df) -> List[dict]:
    """FDR DataFrame → 프런트가 쓰는 최소 형태(과거→최신 순)."""
    out: List[dict] = []
    for idx, r in df.iterrows():
        try:
            out.append({
                "date": idx.strftime("%Y-%m-%d"),
                "open": float(r["Open"]),
                "high": float(r["High"]),
                "low": float(r["Low"]),
                "close": float(r["Close"]),
                "volume": float(r.get("Volume", 0) or 0),
            })
        except Exception:
            continue  # 결측 행은 버린다(값을 지어내지 않는다)
    return out


def _fetch_us(symbol: str, days: int) -> Optional[List[dict]]:
    """Yahoo 공개 차트로 해외주식 일봉. 실패·결측은 지어내지 않고 버린다."""
    import json as _json
    import urllib.request as _rq

    # 미국장은 1년이 약 251거래일이다. 365봉을 달라고 하면 "1y" 로는 절대 못 채운다.
    # 주봉 워밍업까지 받으려면 640봉을 요구하는데 "2y"(약 500거래일)로도 모자란다.
    # 월봉 워밍업까지 받으려면 1430봉을 요구한다. 실측: 5y=1254봉, 10y=2512봉.
    if days > 1200:
        rng = "10y"
    elif days > 480:
        rng = "5y"
    elif days > 240:
        rng = "2y"
    elif days > 130:
        rng = "1y"
    else:
        rng = "6mo"
    url = (f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}"
           f"?range={rng}&interval=1d")
    try:
        req = _rq.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with _rq.urlopen(req, timeout=_HTTP_TIMEOUT_SEC) as r:
            data = _json.load(r)
        res = data["chart"]["result"][0]
        ts = res["timestamp"]
        q = res["indicators"]["quote"][0]
    except Exception as e:
        logger.debug("[public_candles] yahoo 조회 실패 %s: %s", symbol, e)
        return None

    rows: List[dict] = []
    for i, t in enumerate(ts):
        o, h, l, c = q["open"][i], q["high"][i], q["low"][i], q["close"][i]
        if None in (o, h, l, c):
            continue  # 결측 봉은 버린다(값을 추정해 채우지 않는다)
        rows.append({
            "date": datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%d"),
            "open": float(o), "high": float(h), "low": float(l), "close": float(c),
            "volume": float(q["volume"][i] or 0),
        })
    return rows or None


def _row_from_ohlcv(ts_ms, o, h, l, c, v) -> dict:
    return {
        "date": datetime.fromtimestamp(float(ts_ms) / 1000, timezone.utc).strftime("%Y-%m-%d"),
        "open": float(o), "high": float(h), "low": float(l),
        "close": float(c), "volume": float(v),
    }


def _parse_klines(data) -> Optional[List[dict]]:
    """바이낸스 계열 klines: [openTime, o, h, l, c, v, ...] · 과거→최신."""
    if not isinstance(data, list) or not data:
        return None
    rows = []
    for k in data:
        try:
            rows.append(_row_from_ohlcv(k[0], k[1], k[2], k[3], k[4], k[5]))
        except Exception:
            continue  # 형태가 어긋난 봉은 버린다(추정해 채우지 않는다)
    return rows or None


def _parse_bybit(data) -> Optional[List[dict]]:
    """바이빗 v5: result.list = [start, o, h, l, c, volume, turnover] · 최신→과거."""
    try:
        lst = data["result"]["list"]
    except Exception:
        return None
    if not isinstance(lst, list) or not lst:
        return None
    rows = []
    for k in lst:
        try:
            rows.append(_row_from_ohlcv(k[0], k[1], k[2], k[3], k[4], k[5]))
        except Exception:
            continue
    rows.sort(key=lambda r: r["date"])
    return rows or None


def _parse_okx(data) -> Optional[List[dict]]:
    """OKX: data = [ts, o, h, l, c, vol, ...] · 최신→과거."""
    lst = data.get("data") if isinstance(data, dict) else None
    if not isinstance(lst, list) or not lst:
        return None
    rows = []
    for k in lst:
        try:
            rows.append(_row_from_ohlcv(k[0], k[1], k[2], k[3], k[4], k[5]))
        except Exception:
            continue
    rows.sort(key=lambda r: r["date"])
    return rows or None


def _parse_coinbase(data) -> Optional[List[dict]]:
    """코인베이스: [time(초), low, high, open, close, volume] · 최신→과거."""
    if not isinstance(data, list) or not data:
        return None
    rows = []
    for k in data:
        try:
            rows.append(_row_from_ohlcv(float(k[0]) * 1000, k[3], k[2], k[1], k[4], k[5]))
        except Exception:
            continue
    rows.sort(key=lambda r: r["date"])
    return rows or None


def _parse_kraken(data) -> Optional[List[dict]]:
    """크라켄: result[<pair>] = [time(초), o, h, l, c, vwap, volume, count] · 과거→최신."""
    res = data.get("result") if isinstance(data, dict) else None
    if not isinstance(res, dict):
        return None
    lst = next((v for k, v in res.items() if k != "last" and isinstance(v, list)), None)
    if not lst:
        return None
    rows = []
    for k in lst:
        try:
            rows.append(_row_from_ohlcv(float(k[0]) * 1000, k[1], k[2], k[3], k[4], k[6]))
        except Exception:
            continue
    rows.sort(key=lambda r: r["date"])
    return rows or None


_OKX_PAGE = 300
_OKX_MAX_PAGES = 4      # 최대 1200봉 — 1년 창 + 워밍업을 충분히 덮는다
_OKX_MAX = _OKX_PAGE * _OKX_MAX_PAGES


# ★한 곳만 믿으면 안 된다★
#   바이낸스는 국내 브라우저에서 도달 불가이고(실측), 우리 백엔드가 있는 클라우드 IP 도
#   막힌다(실측: Render 에서 503). 거래소마다 차단하는 지역·IP 대역이 다르므로
#   여러 공개 시세원을 순서대로 시도해 **먼저 되는 곳**을 쓴다.
#   전부 실패하면 지어내지 않고 503 을 준다(§178).
#   뒤로 갈수록 한 번에 받을 수 있는 봉 수가 적다. OKX 는 한 번에 300봉이지만
#   history-candles 로 이어 받을 수 있다(아래 _fetch_okx_paged).
_GLOBAL_SOURCES = [
    ("바이낸스", "https://api.binance.com/api/v3/klines?symbol={sym}&interval=1d&limit={n}",
     "https://fapi.binance.com/fapi/v1/klines?symbol={sym}&interval=1d&limit={n}", _parse_klines, 1000),
    ("바이낸스 퍼블릭데이터", "https://data-api.binance.vision/api/v3/klines?symbol={sym}&interval=1d&limit={n}",
     None, _parse_klines, 1000),
    ("바이빗", "https://api.bybit.com/v5/market/kline?category=spot&symbol={sym}&interval=D&limit={n}",
     "https://api.bybit.com/v5/market/kline?category=linear&symbol={sym}&interval=D&limit={n}", _parse_bybit, 1000),
    ("OKX", "okx-paged://spot", "okx-paged://swap", _parse_okx, _OKX_MAX),
    # ↓ 위 거래소들은 미국 IP 를 막는다. 우리 백엔드가 미국 리전이면 여기까지 내려온다.
    #   현물 대체지만 표기 통화가 USD 다 — 어디서 받았는지는 source 에 그대로 밝힌다.
    ("코인베이스(BTC-USD)", "https://api.exchange.coinbase.com/products/{cb}/candles?granularity=86400",
     None, _parse_coinbase, 300),
    ("크라켄", "https://api.kraken.com/0/public/OHLC?pair={kr}&interval=1440",
     None, _parse_kraken, 720),
]


# ── OKX 이어 받기 ────────────────────────────────────────────────────────────
# ★실측으로 드러난 문제★ 글로벌 **선물**은 Render 에서 바이낸스·바이빗이 모두 막혀
#   OKX 로 내려오는데, 우리가 상한을 100 으로 잡아 두어 **항상 100봉만** 받았다.
#   90일 확인이면 워밍업이 9봉밖에 안 남아 20봉 이평·볼린저·MACD 는 창 앞부분을 판정조차
#   못 했고, 화면은 그 사실을 모른 채 다른 종목과 나란히 세워 비교하게 했다.
#
#   실측: OKX 는 한 번에 300봉(limit=400 을 줘도 300), `history-candles` 에 `after` 를
#   물려 이어 받으면 1200봉까지 확인했다(2023-05 까지 소급). 그만큼 열어 준다.
def _fetch_okx_paged(inst: str, days: int) -> Optional[List[dict]]:
    """OKX 일봉을 필요한 만큼 이어 받는다(최신 → 과거). 실패하면 ``None``."""
    import json as _json
    import urllib.request as _rq

    seen: Dict[str, list] = {}
    after = None
    for _page in range(_OKX_MAX_PAGES):
        if len(seen) >= days:
            break
        # 첫 장은 최신 구간(candles), 이어받기는 과거 구간(history-candles)을 쓴다.
        base = ("https://www.okx.com/api/v5/market/history-candles"
                if after else "https://www.okx.com/api/v5/market/candles")
        url = f"{base}?instId={inst}&bar=1D&limit={_OKX_PAGE}" + (f"&after={after}" if after else "")
        try:
            req = _rq.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with _rq.urlopen(req, timeout=_HTTP_TIMEOUT_SEC) as r:
                data = _json.load(r)
        except Exception as e:  # noqa: BLE001
            logger.debug("[public_candles] OKX 페이지 조회 실패 %s: %s", inst, e)
            break
        rows = (data or {}).get("data") or []
        if not rows:
            break
        for k in rows:
            seen[str(k[0])] = k
        after = rows[-1][0]

    if not seen:
        return None
    return _parse_okx({"data": list(seen.values())})


def _usd_pair(symbol: str, sep: str) -> str:
    """BTCUSDT → BTC-USD / BTCUSD (USDT 를 취급하지 않는 미국 거래소용)."""
    base = symbol[:-4] if symbol.endswith("USDT") else symbol
    return base + sep + "USD"


def _okx_inst(symbol: str) -> str:
    """BTCUSDT → BTC-USDT (OKX 표기)."""
    for quote in ("USDT", "USDC", "BTC"):
        if symbol.endswith(quote):
            return symbol[: -len(quote)] + "-" + quote
    return symbol


def _fetch_global(symbol: str, days: int, futures: bool) -> Optional[tuple]:
    """글로벌 현물·선물 일봉. 되는 시세원을 찾을 때까지 순서대로 시도.

    성공하면 ``(rows, 시세원이름)``, 전부 실패하면 ``None``.
    """
    import json as _json
    import urllib.request as _rq

    for name, spot_url, fut_url, parse, cap in _GLOBAL_SOURCES:
        tpl = fut_url if futures else spot_url
        if not tpl:
            continue  # 이 시세원은 선물을 제공하지 않는다
        if tpl.startswith("okx-paged://"):
            inst = _okx_inst(symbol) + ("-SWAP" if futures else "")
            try:
                rows = _fetch_okx_paged(inst, min(days, cap))
            except Exception as e:  # noqa: BLE001
                logger.debug("[public_candles] OKX 조회 실패 %s(futures=%s): %s", symbol, futures, e)
                continue
        else:
            url = tpl.format(sym=symbol, okx=_okx_inst(symbol), cb=_usd_pair(symbol, "-"),
                             kr=_usd_pair(symbol, ""), n=min(days, cap))
            try:
                req = _rq.Request(url, headers={"User-Agent": "Mozilla/5.0"})
                with _rq.urlopen(req, timeout=_HTTP_TIMEOUT_SEC) as r:
                    rows = parse(_json.load(r))
            except Exception as e:
                logger.debug("[public_candles] %s 조회 실패 %s(futures=%s): %s", name, symbol, futures, e)
                continue
        if rows:
            logger.info("[public_candles] 글로벌 시세원 채택: %s (%s, futures=%s)", name, symbol, futures)
            return rows, name
    return None


_UPBIT_PAGE = 200      # 업비트는 한 번에 200봉까지만 준다
_UPBIT_MAX_PAGES = 8   # 최대 1600봉 — 랜딩 월봉(1년 창 + 35개월 워밍업 = 1430봉)을 넘는다
#   실측으로 8페이지까지 이어 받히는 것을 확인했다(2022-04 까지 소급).


def _fetch_upbit(market_code: str, days: int) -> Optional[List[dict]]:
    """업비트 공개 일봉 → 최소 형태. 업비트는 최신→과거로 주므로 뒤집는다.

    ★한 번에 200봉이 상한이다★ 그래서 예전에는 '1년' 을 골라도 200일치만 왔다.
    랜딩에는 1년을 고를 수 있다고 해 놓고 실제로는 못 주는 상태였다.
    `to` 파라미터로 이어 받아 요청한 만큼 채운다.
    """
    import json as _json
    import urllib.request as _rq

    seen = {}
    to = None
    for _page in range(_UPBIT_MAX_PAGES):
        # `to` 로 이어 받을 때 경계 봉이 한 번 더 오는 경우가 있어(중복 제거됨) 한 봉씩 손해다.
        # 그만큼 더 달라고 해서 요청한 일수를 정확히 채운다.
        need = min(days - len(seen) + (1 if seen else 0), _UPBIT_PAGE)
        if need <= 0:
            break
        url = (f"https://api.upbit.com/v1/candles/days?market={market_code}&count={need}"
               + (f"&to={to}" if to else ""))
        try:
            req = _rq.Request(url, headers={"User-Agent": "Mozilla/5.0", "Accept": "application/json"})
            with _rq.urlopen(req, timeout=_HTTP_TIMEOUT_SEC) as r:
                data = _json.load(r)
        except Exception as e:
            logger.debug("[public_candles] 업비트 조회 실패 %s: %s", market_code, e)
            break                      # 받은 만큼은 쓴다. 지어내지는 않는다.

        if not isinstance(data, list) or not data:
            break

        oldest = None
        for k in data:
            try:
                d = str(k["candle_date_time_kst"])[:10]
                seen[d] = {
                    "date": d,
                    "open": float(k["opening_price"]), "high": float(k["high_price"]),
                    "low": float(k["low_price"]), "close": float(k["trade_price"]),
                    "volume": float(k["candle_acc_trade_volume"]),
                }
                oldest = str(k["candle_date_time_kst"])
            except Exception:
                continue

        if len(data) < need or not oldest:
            break                      # 더 과거가 없다
        to = oldest                    # 이 시각 **이전** 봉을 이어 받는다

    rows = sorted(seen.values(), key=lambda r: r["date"])
    return rows or None


def _fetch(code: str, days: int, market: str = "kr_stock") -> Optional[List[dict]]:
    now = time.time()
    key = market + ":" + code
    with _lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < _CACHE_TTL_SEC:
            # ★캐시 키에 기간이 없다★ 그래서 먼저 90일을 물어본 사람이 캐시를 채우면,
            #   뒤에 1년을 물어본 사람도 90일치만 받게 된다. 화면에는 '최근 1년' 이라고
            #   적히는데 실제 데이터는 90일치인 상태가 되어 사실과 어긋난다(§178).
            #   그래서 **캐시가 요청 기간을 덮을 때만** 재사용한다.
            covered_days = hit[2] if len(hit) > 2 else 0
            if covered_days >= days or len(hit[1]) >= days:
                return hit[1]

    if market == "coin_krw":
        rows = _fetch_upbit(code, days)
        if not rows:
            return None
        with _lock:
            _cache[key] = (now, rows, days)
        return rows

    if market in ("global_spot", "global_futures"):
        got = _fetch_global(code, days, market == "global_futures")
        if not got:
            return None
        rows, src_name = got
        with _lock:
            _cache[key] = (now, rows, days)
            _global_source[key] = src_name
        return rows

    if market == "us_stock":
        rows = _fetch_us(code, days)
        if not rows:
            return None
        with _lock:
            _cache[key] = (now, rows, days)
        return rows

    # 영업일 감안해 여유 있게 조회(주말·공휴일 제외되므로 달력일은 더 필요)
    start = (datetime.now(timezone.utc) - timedelta(days=int(days * 1.9) + 40)).strftime("%Y-%m-%d")
    df = _fdr_read(code, start)
    if df is None or getattr(df, "empty", True):
        return None
    rows = _rows_from_df(df)
    if not rows:
        return None
    with _lock:
        _cache[key] = (now, rows, days)
    return rows


def _source_label(market: str, code: str) -> str:
    """어디서 받아왔는지 그대로 밝힌다 — 시세원이 바뀌면 표시도 바뀐다(§178)."""
    if market in ("global_spot", "global_futures"):
        name = _global_source.get(market + ":" + code, "공개 거래소")
        kind = "선물" if market == "global_futures" else "현물"
        return f"{name} 공개 일봉({kind}·지연 가능)"
    if market == "us_stock":
        return "Yahoo 공개 차트 일봉(지연 가능)"
    if market == "coin_krw":
        return "업비트 공개 일봉(지연 가능)"
    return "FinanceDataReader 일봉(지연 가능)"


# ══════════════════════════════════════════════════════════════════════════════
# 지원 증권사·거래소 (공개)
#
#   ★랜딩이 "전 증권사·거래소" 라고 적어 두었는데 사실이 아니었다★ 실제로 연동된 곳은
#   정해져 있다. 방문자가 가장 먼저 궁금해하는 것도 "내 증권사 되나요?" 다.
#   그래서 **레지스트리를 그대로** 공개한다 — 화면이 지어내지 않고 코드가 답한다.
#   어댑터가 늘거나 줄면 화면도 저절로 따라간다(문구가 낡을 일이 없다).
#
#   ⚠️ 표시 이름은 여기서 붙인다. 모르는 코드는 코드 그대로 내보낸다(지어내지 않는다).
# ══════════════════════════════════════════════════════════════════════════════

_BROKER_LABEL = {
    # 국내주식
    "kiwoom": "키움증권", "hantu": "한국투자증권", "kis": "한국투자증권",
    "koreainvestment": "한국투자증권", "korea": "한국투자증권",
    # ★같은 회사는 같은 이름으로★ 이름이 갈리면 dedup 이 안 돼 곳 수가 부풀려진다
    #   (실측: 'LS증권(이베스트)' 와 'LS증권' 이 따로 세어져 국내주식이 10곳으로 나왔다).
    "ebest": "LS증권", "ls": "LS증권", "lssec": "LS증권",
    "daishin": "대신증권", "cybos": "대신증권",
    "nh": "NH투자증권", "nhqv": "NH투자증권",
    "samsung": "삼성증권", "samsungpop": "삼성증권",
    "mirae": "미래에셋증권", "toss": "토스증권", "db": "DB증권",
    # 해외주식
    "alpaca": "Alpaca", "tdameritrade": "TD Ameritrade", "ibkr": "인터랙티브 브로커스",
    "schwab": "Charles Schwab", "kis_us": "한국투자증권(해외주식)",
    # 국내 코인
    "upbit": "업비트", "bithumb": "빗썸", "coinone": "코인원",
    # 글로벌 현물
    "binance_spot": "바이낸스(현물)", "bybit_spot": "바이빗(현물)", "okx_spot": "OKX(현물)",
    "coinbase": "코인베이스", "kraken": "크라켄", "kucoin": "쿠코인",
    # 글로벌 선물
    "binance": "바이낸스", "binance_futures": "바이낸스", "bybit": "바이빗",
    "okx": "OKX", "tapbit": "탭비트",
}

# 화면에 내보내지 않는 내부 값 — 테스트/개발용이라 고객에게는 의미가 없다.
_BROKER_HIDDEN = {"mock", "db_broker"}


def _no_adapter_codes() -> set:
    """계좌 생성이 거절되는 코드 — 해외주식(어댑터 없음)·국내주식(닿을 주소 없음).

    ★왜 여기서 빼는가(§178)★ `US_STOCK_BROKERS` 에는 ibkr·schwab·tdameritrade 가
    남아 있지만 어댑터 파일이 0건이라 `POST /api/instances` 가 **키를 받기 전에
    400 으로 거절한다**(`US_STOCK_NO_ADAPTER`). 그런데 이 공개 목록은 그 셋을
    그대로 «지원» 으로 내보내고 있었다 — 랜딩(`finqai.php` #brokers ·
    `trial.php` 증권사 선택 안내)이 이 응답을 그대로 읽으므로, 방문자는 랜딩에서
    「된다」고 본 증권사로 가입한 뒤 계좌 생성에서 거절당했다.

    ★2026-10-28 국내주식도 같은 결함이었다★ 삼성·미래에셋·대신·NH(`STOCK_NO_ENDPOINT`)
    는 어댑터 파일은 있지만 앱키 주소가 이름 조회 실패이고 OCX 경로는 키움 컨트롤
    한 벌이라 두 방식 모두 벽이다(`unified_registry.py` 주석에 실측 근거) —
    `instances.py:338` 이 계좌 생성을 거절하는데도 이 공개 목록은 그대로 내보내고
    있었다. 해외주식과 사유는 다르지만 "거절하면서 지원이라 광고" 하는 결과는 같다.

    ★목록을 손으로 적지 않는다★ 거절하는 표를 그대로 읽는다. 어댑터가 생겨 그
    표에서 빠지면 이 공개 목록에도 **저절로** 다시 나타난다.
    """
    from app.adapters.unified_registry import UnifiedRegistry

    return {c.lower() for c in UnifiedRegistry.US_STOCK_NO_ADAPTER} | \
        {c.lower() for c in UnifiedRegistry.STOCK_NO_ENDPOINT}

_ASSET_LABEL = {
    "stock": "국내주식", "us_stock": "해외주식", "crypto": "코인(원화)",
    "spot": "글로벌 현물", "futures": "글로벌 선물",
}


@router.get("/supported-brokers", summary="지원 증권사·거래소(공개·랜딩용)")
def supported_brokers():
    """실제로 연동된 곳만 그대로 돌려준다.

    ★지어내지 않는다★ 목록은 어댑터 레지스트리에서 온다. 같은 회사를 가리키는 코드가
    여러 개면(kis/hantu/korea…) 한 번만 센다 — 숫자를 부풀리지 않기 위해서다.
    국내 선물·옵션은 **실주문 미검증 스캐폴딩**이라 여기서 빼고, 그 사실을 note 에 적는다.
    어댑터가 없어 **계좌 생성이 거절되는** 곳도 뺀다(`_no_adapter_codes`) — 랜딩이
    「된다」고 말한 뒤 가입 후 거절되는 것이 가장 나쁘다.
    """
    from app.adapters.unified_registry import UnifiedRegistry

    reg = UnifiedRegistry.supported_brokers()
    hidden = _BROKER_HIDDEN | _no_adapter_codes()
    out = []
    for key in ("stock", "us_stock", "crypto", "spot", "futures"):
        seen, names = set(), []
        for code in reg.get(key, []):
            if code.lower() in hidden:
                continue
            label = _BROKER_LABEL.get(code, code)
            if label in seen:
                continue           # 같은 회사의 다른 코드 — 한 번만
            seen.add(label)
            names.append(label)
        out.append({"asset": key, "label": _ASSET_LABEL.get(key, key),
                    "count": len(names), "brokers": names})

    note = ("실제로 연동된 곳만 표시합니다. 국내 선물·옵션은 실주문 검증 전이라 "
            "여기에 포함하지 않았습니다.")
    if hidden - _BROKER_HIDDEN:
        # 백엔드가 계좌 생성을 거절하는 곳이 남아 있는 동안만 말한다.
        note += (" 일부 증권사는 연동(어댑터) 전이거나 닿을 주소가 없어 계좌를 "
                 "만들 수 없어 제외했습니다.")

    return {
        "groups": out,
        "total": sum(g["count"] for g in out),
        "note": note,
    }


#: 랜딩이 쓰는 시세원 이름 → 모의투자 자산군 키.
#  랜딩은 upbit/kr/us/spot/futures 로 부르고, 계좌 규칙은 MARKETS 키로 들어 있다.
_RULE_SRC_TO_MARKET = {
    "upbit": "crypto",
    "kr": "kr_stock",
    "us": "us_stock",
    "spot": "spot",
    "futures": "futures",
}


#: 거래대금 상위 목록 캐시 — (시각, 항목들). 5분이면 순위가 크게 뒤집히지 않는다.
_TOP_TTL_SEC = 300
#: 정산통화 USDT 짝만 — 다른 통화가 섞이면 거래대금을 나란히 놓을 수 없다.
_SYM_USDT_RE = __import__("re").compile(r"^[A-Z0-9]{2,20}USDT$")
_top_cache: Dict[str, tuple] = {}
_top_lock = threading.Lock()

_UPBIT_TICKER = "https://api.upbit.com/v1/ticker?markets="


#: 글로벌 24시간 거래대금 — 한 번에 전 종목을 준다.
#  ★기준을 섞지 않는다★ 바이빗 `turnover24h` 는 **정산통화(USDT) 거래대금**이고,
#  OKX 현물 `volCcy24h` 도 같은 뜻이다. 그런데 OKX **선물**의 `volCcy24h` 는
#  계약 기준통화(코인 수량)라 뜻이 다르다 — 그래서 선물은 OKX 로 대체하지 않는다.
#  기준이 다른 값을 조용히 섞느니 못 가져왔다고 말하는 편이 낫다(§178).
_GLOBAL_TOP_SOURCES = {
    False: (
        ("바이빗", "https://api.bybit.com/v5/market/tickers?category=spot", "bybit"),
        ("OKX", "https://www.okx.com/api/v5/market/tickers?instType=SPOT", "okx"),
    ),
    True: (
        ("바이빗", "https://api.bybit.com/v5/market/tickers?category=linear", "bybit"),
        # ★바이빗은 Render 에서 막힌다★(실측: 현물은 OKX 폴백으로 살고 선물만 503 이었다)
        #   OKX 선물의 volCcy24h 는 코인 수량이라 그대로 쓰면 뜻이 다르다 — 현재가를 곱해
        #   거래대금으로 **환산**하고, 환산했다는 사실을 출처 문구에 적는다.
        ("OKX", "https://www.okx.com/api/v5/market/tickers?instType=SWAP", "okx_swap"),
    ),
}

#: 소스별 기준 설명 — 화면이 무엇을 보고 있는지 알 수 있게 출처 문구에 그대로 들어간다.
_GLOBAL_BASIS = {
    "bybit": "24시간 거래대금 USDT",
    "okx": "24시간 거래대금 USDT",
    "okx_swap": "24시간 거래량 × 현재가로 환산한 거래대금",
}


def _global_top(limit: int, futures: bool) -> dict:
    """글로벌 현물·선물 **24시간 거래대금(USDT)** 상위. 못 가져오면 503."""
    rows, picked_src, picked_kind = [], "", ""
    for name, url, kind in _GLOBAL_TOP_SOURCES[futures]:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=10) as r:
                doc = json.load(r)
            if kind == "bybit":
                items = (doc.get("result") or {}).get("list") or []
                got = [(str(x.get("symbol", "")).upper(), x.get("turnover24h")) for x in items]
            else:
                got = []
                for x in doc.get("data") or []:
                    inst = str(x.get("instId", "")).upper()
                    parts = inst.split("-")
                    if len(parts) < 2 or parts[1] != "USDT":
                        continue
                    if kind == "okx_swap":
                        # 코인 수량 × 현재가 = 거래대금(USDT). 둘 중 하나라도 없으면 버린다.
                        try:
                            amt = float(x.get("volCcy24h")) * float(x.get("last"))
                        except (TypeError, ValueError):
                            continue
                    else:
                        amt = x.get("volCcy24h")
                    got.append((parts[0] + "USDT", amt))
        except Exception as e:  # noqa: BLE001
            logger.debug("[top_markets] %s 글로벌 시세 실패: %s", name, e)
            continue
        if got:
            rows, picked_src, picked_kind = got, name, kind
            break

    if not rows:
        raise HTTPException(
            status_code=503,
            detail="글로벌 거래대금을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.",
        )

    # 우리가 시세를 줄 수 있는 심볼만 — 아니면 스캔에서 매번 실패 줄로 뜬다.
    try:
        from app.services.global_market_search import _load as _g_load
        known = set(_g_load(futures))
    except Exception:  # noqa: BLE001
        known = set()

    picked, dropped = [], 0
    for sym, amt in rows:
        if not _SYM_USDT_RE.match(sym):
            continue
        try:
            a = float(amt)
        except (TypeError, ValueError):
            continue
        if a <= 0:
            continue
        if known and sym not in known:
            dropped += 1
            continue
        picked.append({"code": sym, "name": sym[:-4], "src": ("futures" if futures else "spot"),
                       "trade_amount_24h": a})
    if not picked:
        raise HTTPException(status_code=503, detail="글로벌 거래대금 자료가 비어 있습니다.")

    picked.sort(key=lambda x: x["trade_amount_24h"], reverse=True)
    basis = _GLOBAL_BASIS.get(picked_kind, "24시간 거래대금 USDT")
    note = (f"{basis} 순입니다. 거래가 많다는 사실일 뿐 추천·권유가 아닙니다.")
    if dropped:
        note += f" 시세를 제공할 수 없는 {dropped}종은 제외했습니다."
    return {
        "items": picked[:limit],
        "total_listed": len(known),
        "sort": "trade_amount_24h",
        "source": f"{picked_src} 공개 시세({basis})",
        "asof": datetime.now(timezone.utc).isoformat(),
        "note": note,
    }


#: 야후 '가장 활발한 종목' — 공개 스크리너. 인증 없이 열린다(v7 quote 는 401 이다).
_YH_ACTIVES = ("https://query1.finance.yahoo.com/v1/finance/screener/predefined/"
               "saved?scrIds=most_actives&count=50")


def _us_most_actives(limit: int) -> dict:
    """미국 주식 **거래량** 상위. 못 가져오면 503.

    ★근거를 부풀리지 않는다★ 야후가 주는 기준은 거래량(주식 수)이지 거래대금이 아니다.
    거래대금(거래량 × 현재가)은 참고로 함께 담되, **정렬·선정 기준은 거래량**이라고
    분명히 적는다. 국내·코인 범위와 기준이 다르다는 사실이 화면까지 가야 한다.

    ★우리가 시세를 줄 수 있는 종목만★ 상장목록에 없는 심볼은 일봉 API 가 400 을 내므로,
    목록에 남겨 두면 스캔에서 매번 실패 줄로 뜬다. 걸러 내고 **몇 개를 걸렀는지 적는다.**
    """
    try:
        req = urllib.request.Request(_YH_ACTIVES, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=10) as r:
            doc = json.load(r)
        quotes = doc["finance"]["result"][0].get("quotes") or []
    except Exception as e:  # noqa: BLE001
        logger.warning("[top_markets] 야후 활발종목 조회 실패: %s", e)
        raise HTTPException(
            status_code=503,
            detail="해외주식 거래량 순위를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.",
        )

    try:
        from app.services.us_stock_search import _load_listing as _us_listing
        known = {sym for sym, _n, _x in _us_listing()}
    except Exception:  # noqa: BLE001
        known = set()

    picked, dropped = [], 0
    for q in quotes:
        sym = str(q.get("symbol") or "").strip().upper()
        vol = q.get("regularMarketVolume")
        if not sym or not isinstance(vol, (int, float)):
            continue
        # 상장목록을 못 받았으면 거르지 않는다 — 그 경우 스캔이 종목별로 사유를 보여 준다.
        if known and sym not in known:
            dropped += 1
            continue
        px = q.get("regularMarketPrice")
        picked.append({
            "code": sym, "name": str(q.get("shortName") or sym)[:40], "src": "us",
            "volume": float(vol),
            "trade_amount": (float(vol) * float(px)) if isinstance(px, (int, float)) else None,
        })

    if not picked:
        raise HTTPException(
            status_code=503,
            detail="해외주식 거래량 순위가 비어 있습니다. 잠시 후 다시 시도해 주세요.",
        )

    picked.sort(key=lambda x: x["volume"], reverse=True)
    note = ("거래량(주식 수) 순입니다 — 국내주식·코인 범위의 '거래대금' 과 기준이 다릅니다. "
            "거래가 많다는 사실일 뿐 추천·권유가 아닙니다.")
    if dropped:
        note += f" 시세를 제공할 수 없는 {dropped}종은 제외했습니다."
    return {
        "items": picked[:limit],
        "total_listed": len(known),
        "sort": "volume",
        "source": "야후 파이낸스 '가장 활발한 종목'(거래량 기준)",
        "asof": datetime.now(timezone.utc).isoformat(),
        "note": note,
    }


def _kr_listing_size() -> list:
    """국내 상장목록(캐시). 전체 종목 수를 화면에 밝히는 데 쓴다."""
    try:
        from app.services.kr_stock_search import _load_listing
        return _load_listing()
    except Exception:  # noqa: BLE001
        return []


@router.get("/top-markets", summary="거래대금 상위 종목(공개·랜딩 스캔용)")
def top_markets(
    limit: int = Query(20, ge=5, le=50, description="몇 종목까지"),
    market: str = Query("coin_krw", description="coin_krw | kr_stock"),
):
    """업비트 원화마켓을 **24시간 누적 거래대금** 순으로 돌려준다.

    ★왜 필요한가★
        랜딩의 종목 스캔은 화면에 박아 둔 칩(14종)만 훑는다. 그런데 "내 규칙이 지금
        시장에서 어디에 걸리나" 를 보려면 **실제로 거래가 일어나는 종목**을 봐야 한다.
        업비트 원화마켓은 실측 286종이고, 그중 거래가 거의 없는 종목까지 훑는 것은
        방문자에게도 서버에도 낭비다.

    ★순위 근거를 지어내지 않는다★ 정렬 기준은 업비트가 주는 `acc_trade_price_24h`
        (24시간 누적 거래대금) 하나뿐이다. '인기'·'추천' 같은 말은 쓰지 않는다 —
        우리가 그런 근거를 갖고 있지 않기 때문이다.

    ★못 가져오면 빈 목록이 아니라 503★ 빈 목록을 성공처럼 주면 화면이 "상위 종목이
        없다" 로 읽는다(§178).
    """
    if market not in ("coin_krw", "kr_stock", "us_stock",
                      "global_spot", "global_futures"):
        raise HTTPException(status_code=400, detail=f"지원하지 않는 시장: {market}")

    key = f"{market}:{limit}"
    now = time.time()
    hit = _top_cache.get(key)
    if hit and (now - hit[0]) < _TOP_TTL_SEC:
        return hit[1]

    if market in ("global_spot", "global_futures"):
        out_g = _global_top(limit, futures=(market == "global_futures"))
        with _top_lock:
            _top_cache[key] = (now, out_g)
        return out_g

    if market == "us_stock":
        out_us = _us_most_actives(limit)
        with _top_lock:
            _top_cache[key] = (now, out_us)
        return out_us

    if market == "kr_stock":
        # ★국내주식은 상장목록 한 번이면 전 종목 거래대금이 함께 온다★
        #   코인처럼 시세 API 를 따로 부르지 않는다.
        from app.services.kr_stock_search import top_by_amount

        picked_kr = top_by_amount(limit)
        if not picked_kr:
            raise HTTPException(
                status_code=503,
                detail="국내 상장목록을 준비하는 중입니다. 잠시 후 다시 시도해 주세요.",
            )
        out_kr = {
            "items": picked_kr,
            "total_listed": len(_kr_listing_size()),
            "sort": "trade_amount",
            # ★코인과 창이 다르다★ 코인은 24시간 누적, 국내주식은 최근 거래일 하루치다.
            "source": "KRX 상장목록(최근 거래일 거래대금)",
            "asof": datetime.now(timezone.utc).isoformat(),
            "note": ("최근 거래일 거래대금 순입니다. 거래가 많다는 사실일 뿐 "
                     "추천·권유가 아닙니다."),
        }
        with _top_lock:
            _top_cache[key] = (now, out_kr)
        return out_kr

    try:
        from app.services.coin_market_search import _load as _coin_load
        rows = _coin_load()
    except Exception:  # noqa: BLE001
        rows = []
    if not rows:
        raise HTTPException(
            status_code=503,
            detail="코인 목록을 준비하는 중입니다. 잠시 후 다시 시도해 주세요.",
        )

    names = {code: (ko or en) for code, ko, en in rows}
    codes = list(names.keys())

    # 업비트 ticker 는 한 번에 여러 종목을 받는다 — 종목마다 부르지 않는다.
    # 그래도 URL 이 길어지므로 100종씩 끊는다.
    tickers = []
    try:
        for i in range(0, len(codes), 100):
            chunk = ",".join(codes[i:i + 100])
            req = urllib.request.Request(_UPBIT_TICKER + chunk,
                                         headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=8) as r:
                tickers.extend(json.load(r))
    except Exception as e:  # noqa: BLE001
        logger.warning("[top_markets] 업비트 시세 조회 실패: %s", e)
        raise HTTPException(
            status_code=503,
            detail="거래대금을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.",
        )

    picked = []
    for t in tickers:
        code = str(t.get("market", ""))
        amt = t.get("acc_trade_price_24h")
        if code not in names or not isinstance(amt, (int, float)):
            continue
        picked.append({"code": code, "name": names[code], "src": "upbit",
                       "trade_amount_24h": float(amt)})
    if not picked:
        raise HTTPException(status_code=503, detail="거래대금 자료가 비어 있습니다.")

    picked.sort(key=lambda x: x["trade_amount_24h"], reverse=True)
    out = {
        "items": picked[:limit],
        "total_listed": len(names),
        "sort": "acc_trade_price_24h",
        "source": "업비트 공개 시세(24시간 누적 거래대금)",
        "asof": datetime.now(timezone.utc).isoformat(),
        "note": ("24시간 누적 거래대금 순입니다. 거래가 많다는 사실일 뿐 "
                 "추천·권유가 아닙니다."),
    }
    with _top_lock:
        _top_cache[key] = (now, out)
    return out


@router.get("/market-rules", summary="자산군별 주문 규칙(공개·랜딩 주문계획용)")
def market_rules():
    """무료체험 모의투자 계좌가 **실제로 쓰는** 수수료·세금·수량단위·최소주문금액.

    ★왜 엔드포인트로 여는가★
        랜딩이 "3회 나눠 매수" 라고만 말하고, 방문자 돈으로 그게 무슨 뜻인지는
        말하지 않았다. 1회 주문금액이 최소 주문금액에 못 미치거나(코인 5,000원)
        주식 1주 값에 못 미치면 **그 전략은 아예 실행되지 않는다.** 그 사실을
        랜딩에서 미리 알려주려면 숫자가 필요하다.

        그런데 랜딩에 손으로 적으면 요율을 고치는 순간 랜딩이 거짓이 된다
        (다운로드 버전이 32판 낡았던 것과 같은 사고다). 그래서 계좌가 쓰는
        설정(`paper_trading_service.MARKETS`)을 **그대로** 내보낸다.

    ★모의투자 계좌 규칙이라는 사실을 함께 준다★ 실계좌 수수료는 증권사·거래소와
    맺은 조건에 따라 다르다. 호출부가 그 단서를 빼고 쓰지 못하도록 note 에 담는다.
    """
    from app.services.paper_trading_service import MARKETS
    from app.services import market_hours as mh

    # 정규장 길이(초) — 분할 주문이 하루 장 안에 다 나갈 수 있는지 판단하는 데 쓴다.
    # ★market_hours 의 상수에서 계산한다★ 랜딩에 09:00~15:30 을 베껴 두면 시간표가
    #   바뀌는 날 랜딩만 옛말을 하게 된다.
    _KR_SEC = (mh._KR_CLOSE - mh._KR_OPEN) * 60
    _US_SEC = (mh._US_CLOSE - mh._US_OPEN) * 60

    out = {}
    for src, key in _RULE_SRC_TO_MARKET.items():
        cfg = MARKETS.get(key)
        if cfg is None:          # 자산군이 빠지면 지어내지 않고 그 칸만 비운다
            continue
        always = key in mh.ALWAYS_OPEN
        sess = mh.session(key if not always else "crypto")
        out[src] = {
            "market": key,
            "label": cfg["label"],
            # ── 거래시간 ──────────────────────────────────────────────
            # 분할 매수는 '초' 단위 시간 분할이라, 횟수×간격이 정규장보다 길면
            # 하루 안에 다 나가지 못한다. 그 판단에 필요한 사실만 담는다.
            "always_open": always,
            "session_seconds": (0 if always else (_US_SEC if key == "us_stock" else _KR_SEC)),
            "schedule": sess.schedule,
            "session_caveat": sess.caveat,
            "currency": cfg.get("currency", "KRW"),
            "commission_rate": float(cfg["commission_rate"]),
            "sell_tax_rate": float(cfg["sell_tax_rate"]),
            "integer_qty": bool(cfg["integer_qty"]),
            "min_order_amount": float(cfg["min_order_amount"]),
            "seed_cash": float(cfg["seed_cash"]),
            "leverage": float(cfg.get("leverage", 1.0)),
        }

    # ── 청산 규칙 ────────────────────────────────────────────────────────
    # ★랜딩이 사실과 다르게 말하고 있었다★ '추적 손절(트레일링)' 을 고르면 랜딩이
    #   목표·손절을 화면에서 **감췄다**. 그런데 엔진은 트레일링을 켜도 목표·손절을
    #   **먼저** 평가한다(scheduled_strategy_engine._exit_reason). 트레일링은 그 위에
    #   더해지는 선택 기능이지 대체가 아니다. 감추면 "손절이 없다" 로 읽혀 위험 인식이
    #   어긋난다 — 그래서 사실을 여기서 그대로 내보낸다.
    from app.api.routes.scheduled_strategy import ScheduledStrategyCreate as _SSC

    import typing as _t

    def _optional(ann) -> bool:
        return type(None) in _t.get_args(ann)

    _f = _SSC.model_fields
    def _rng(name: str) -> dict:
        f = _f[name]
        meta = {type(m).__name__: m for m in f.metadata}
        return {
            "default": f.default,
            "min": getattr(meta.get("Ge"), "ge", None),
            "max": getattr(meta.get("Le"), "le", None),
        }

    def _rng_of(name: str):
        """(min, max) — Field 의 ge/le 를 그대로 읽는다(베끼지 않는다)."""
        meta = {type(m).__name__: m for m in _f[name].metadata}
        return (getattr(meta.get("Ge"), "ge", None), getattr(meta.get("Le"), "le", None))

    exit_rules = {
        "take_profit_default": float(_f["take_profit_pct"].default),
        "stop_loss_default": float(_f["stop_loss_pct"].default),
        # ★목표·손절은 '끌 수 있는 것' 이 아니다★ 두 필드는 Optional 이 아니라 늘 값이 있다
        #   (트레일링만 Optional[float]=None 이다). 랜딩이 '목표 도달 시 청산' 을 고르면
        #   손절 줄을 감췄는데, 엔진은 그때도 손절을 평가한다 — 감추면 "손절이 없다" 로 읽힌다.
        "take_profit_always_set": not _optional(_f["take_profit_pct"].annotation),
        "stop_loss_always_set": not _optional(_f["stop_loss_pct"].annotation),
        # 트레일링은 선택값이고 **기본값이 없다**(nullable) — 직접 정해야 한다.
        "trailing_optional": _f["trailing_arm_pct"].default is None,
        "trailing_arm_default": _f["trailing_arm_pct"].default,
        "trailing_distance_default": _f["trailing_distance_pct"].default,
        # 엔진이 실제로 보는 순서. 화면이 순서를 바꿔 말하면 위험 인식이 어긋난다.
        "order": ["take_profit", "stop_loss", "trailing"],
        "note": ("추적 손절(트레일링)은 목표·손절을 대체하지 않습니다. 목표와 손절이 먼저 "
                 "평가되고, 트레일링은 그 위에 더해지는 선택 기능입니다."),
        "both_note": ("예약매매는 목표와 손절이 둘 다 설정되는 값입니다 — 한쪽만 두는 방식이 "
                      "아닙니다."),
        "how": ("진입 후 최고가가 진입가 대비 '발동 %' 이상 오르면 트레일링이 켜지고, "
                "현재가가 최고가 대비 '거리 %' 아래로 내려오면 청산합니다."),
        # ── 절반매도 · 반복매매 ────────────────────────────────────────
        # ★랜딩에 없던 두 가지★ 예약매매는 (1) 평단 대비 +N% 에서 **절반만** 팔고 나머지를
        #   계속 들고 갈 수 있고(half_sell_pct), (2) 전량 청산 뒤 같은 조건으로 **다시
        #   감시를 시작**할 수 있다(recursive). 랜딩은 한 번 사고 끝나는 것처럼 보였다.
        "half_sell": {
            "default": _f["half_sell_pct"].default,
            "min": _rng_of("half_sell_pct")[0],
            "max": _rng_of("half_sell_pct")[1],
            "how": ("평단가 대비 +N% 에 닿으면 **절반만** 팔고 나머지는 계속 보유합니다. "
                    "한 번만 실행되며, 남은 절반은 목표·손절·추적 규칙을 그대로 따릅니다."),
        },
        # ★자동보유선은 매도를 통째로 전담한다★ 켜면 정규 목표(TP)·절반매도·추적 손절을
        #   모두 건너뛰고, **보유선도 보지 않는다** — 급락 안전장치로 stop_loss 만 병행한다
        #   (`_check_exit_condition` 앞단의 auto_hold 분기: 끝에서 `return` 으로 정규 매도
        #   로직을 스킵). 화면이 이걸 모르면 "목표 +2%" 나 "보유선 -10%" 를 켜 둔 채
        #   그 값들이 쓰이는 것처럼 말하게 된다.
        "auto_hold": {
            "default": _f["auto_hold_enabled"].default,
            "first": _rng("auto_hold_first_pct"),
            "step": _rng("auto_hold_step_pct"),
            "scale": _rng("auto_hold_scale_pct"),
            "replaces": ["take_profit", "half_sell", "trailing", "hold_line"],
            "safety": "stop_loss",
            "how": ("첫 목표 +N% 에 닿으면 **남은 보유의 일부(scale%)** 를 팔고 목표가를 "
                    "step% 만큼 올립니다. 이걸 계단처럼 반복하다가, **직전 목표가까지 "
                    "되밀리면 남은 전량을 청산**합니다."),
            "risk": ("켜면 목표·절반매도·추적 손절·보유선이 **쓰이지 않습니다**. "
                     "급락 대비로는 손절만 함께 작동합니다."),
        },
        # ★보유선은 손절을 **대체**한다★ 트레일링(더해짐)과 정반대다.
        #   엔진: hold_line_pct 가 있으면 그 값으로 끊고, **없을 때만** stop_loss 를 본다
        #   (`_check_exit_condition` 의 if/elif). 화면이 이걸 모르면 보유선 -10% 를 켜 두고도
        #   "손절 -1.5%" 라고 적어 **손실 한도를 6배 작게** 말하게 된다.
        "hold_line": {
            "default": _f["hold_line_pct"].default,
            "min": _rng_of("hold_line_pct")[0],
            "max": _rng_of("hold_line_pct")[1],
            "replaces": "stop_loss",
            "how": ("진입가 대비 -N% 를 **하드 스탑**으로 씁니다. 설정하면 위의 손절 대신 "
                    "이 선에서 끊습니다."),
            "risk": ("손절을 **대체**하므로 한 번에 잃을 수 있는 금액이 그만큼 커집니다. "
                     "보유선을 넓게 잡을수록 버티는 폭이 커지지만 손실 한도도 커집니다."),
        },
        # ★청산도 나눠 나갈 수 있다★ 랜딩은 '분할 매수' 만 보여 주고 청산은 한 번에
        #   끝나는 것처럼 적었다. 엔진은 `split_sell_count` 가 1보다 크면 남은 수량을
        #   남은 조각 수로 나눠 판다(`_split_sell_tranche`).
        "split_sell": {
            "count_default": _f["split_sell_count"].default,
            "count_min": _rng_of("split_sell_count")[0],
            "count_max": _rng_of("split_sell_count")[1],
            "interval_default": _f["split_sell_interval_sec"].default,
            "interval_min": _rng_of("split_sell_interval_sec")[0],
            "interval_max": _rng_of("split_sell_interval_sec")[1],
            "how": ("청산 신호가 나면 남은 수량을 **남은 조각 수로 나눠** 정한 간격마다 "
                    "팝니다. 마지막 조각은 잔량을 모두 팝니다."),
        },
        "recursive": {
            "default": _f["recursive"].default,
            "cycles_default": _f["recursive_max_cycles"].default,
            "cycles_min": _rng_of("recursive_max_cycles")[0],
            "cycles_max": _rng_of("recursive_max_cycles")[1],
            "how": ("전량 청산한 뒤 만료 전이고 사이클 여유가 있으면 **같은 조건으로 다시** "
                    "진입을 기다립니다. 횟수 0 은 만료까지 제한 없음입니다."),
        },
    }

    # ── 차수 물타기(DCA) ──────────────────────────────────────────────────
    # ★랜딩이 제품보다 좁게 보여 주고 있었다★ 랜딩의 '분할 매수' 는 **시간 분할**이고,
    #   각주에 "가격이 내릴 때마다가 아니라" 라고까지 적어 뒀다. 그런데 예약매매에는
    #   **가격이 내릴 때마다 추가 매수하는 차수 물타기**가 실제로 있다. 방문자는 그
    #   기능이 없다고 읽게 된다.
    # 범위는 스키마에서 그대로 읽는다 — 랜딩에 베껴 두면 스키마가 바뀔 때 어긋난다.
    dca_rules = {
        "tiers": _rng("dca_max_tiers"),
        "drop_pct": _rng("dca_drop_pct"),
        "multiplier": _rng("dca_multiplier"),
        # 엔진이 실제로 보는 기준. 화면이 '진입가 대비' 라고 잘못 말하지 않도록.
        "trigger_base": "last_fill",
        "how": ("직전 **체결가** 대비 하락% 만큼 더 내리면 다음 차수를 매수합니다. "
                "차수마다 금액은 배수만큼 커집니다(2차 = 배수¹, 3차 = 배수²)."),
        "risk": ("차수가 늘수록 투입 금액이 커집니다. 가격이 계속 내리면 손실도 함께 "
                 "커집니다 — 시간 분할과는 다른 방식입니다."),
    }

    # ── 진입 조건 ────────────────────────────────────────────────────────
    # ★랜딩은 지표 6종만 보여 준다★ 그런데 예약매매의 **기본 진입 조건**은 지표가 아니라
    #   `price_below` — "가격이 얼마 아래로 오면 산다" 다. 초보자가 가장 먼저 떠올리는
    #   방식인데 랜딩에는 아예 없다.
    # 허용값은 스키마의 정규식에서 그대로 읽는다(베껴 두면 스키마가 바뀔 때 어긋난다).
    import re as _re

    _ent = _f["entry_condition_type"]
    _pat = ""
    for m in _ent.metadata:
        _pat = getattr(m, "pattern", "") or _pat
    _types = [t for t in _re.findall(r"[a-z_]+", _pat.strip("^$()")) if t]
    entry_rules = {
        "types": _types,
        "default": _ent.default,
        "price_types": [t for t in _types if t.startswith("price_")],
        "note": ("예약매매의 기본 진입 조건은 지표가 아니라 지정가(price_below)입니다. "
                 "가격이 정한 값 아래로 오면 매수합니다."),
    }

    return {
        "rules": out,
        "exit": exit_rules,
        "dca": dca_rules,
        "entry": entry_rules,
        "note": ("무료체험 모의투자 계좌가 쓰는 규칙입니다. 실계좌 수수료·세금은 "
                 "증권사·거래소와 맺으신 조건에 따라 다릅니다."),
    }


@router.get("/daily-candles", summary="국내주식 일봉(공개·랜딩 조건 확인용)")
def daily_candles(
    code: str = Query(..., description="종목코드/티커 — 화이트리스트에 있는 값만"),
    days: int = Query(90, ge=20, le=MAX_DAYS, description="필요 일수"),
    market: str = Query("kr_stock", description="kr_stock | us_stock | global_spot | global_futures | coin_krw"),
):
    """대표 종목의 일봉을 돌려준다.

    실패 시 **가짜 데이터를 만들지 않고** 503 과 사유를 준다(§178).
    """
    table = {
        "kr_stock": ALLOWED,
        "us_stock": US_ALLOWED,
        "global_spot": GLOBAL_ALLOWED,
        "global_futures": GLOBAL_ALLOWED,
        "coin_krw": COIN_ALLOWED,
    }.get(market)
    if table is None:
        raise HTTPException(status_code=400, detail=f"허용되지 않은 시장: {market}")
    name = table.get(code)
    if name is None:
        # 국내주식만은 화이트리스트를 넘어 **상장목록에 실재하는 코드**면 허용한다.
        #   랜딩이 대표 5종목만 확인할 수 있으면 "내가 아는 종목"을 볼 수 없다.
        #   임의 문자열 대행이 아니라 KRX 상장목록으로 검증하므로, 존재하지 않는
        #   코드는 여전히 400 이다. 이름도 상장목록이 주는 사실을 그대로 쓴다.
        if market == "kr_stock":
            try:
                from app.services.kr_stock_search import resolve_name
                name = resolve_name(code)
            except Exception:
                name = None
        elif market == "us_stock":
            # 국내와 같은 원칙 — 상장목록에 실재하는 심볼이면 연다. 없는 심볼은 400.
            name = _us_name(code)
        elif market == "coin_krw":
            # 업비트 원화마켓은 실측 286종이다. 칩 4개에 묶어 둘 이유가 없다.
            name = _coin_name(code)
        elif market in ("global_spot", "global_futures"):
            # 5자산군을 내세우면서 글로벌만 BTCUSDT 하나일 이유가 없다.
            name = _global_listed_name(code, market == "global_futures")
        if name is None:
            if market in ("global_spot", "global_futures") and not _global_listing_ready(market == "global_futures"):
                raise HTTPException(
                    status_code=503,
                    detail="글로벌 종목 목록을 준비하는 중입니다. 잠시 후 다시 시도해 주세요.",
                )
            if market == "coin_krw" and not _coin_listing_ready():
                raise HTTPException(
                    status_code=503,
                    detail="코인 목록을 준비하는 중입니다. 잠시 후 다시 시도해 주세요.",
                )
            if market in ("kr_stock", "us_stock") and not _listing_ready(market == "us_stock"):
                # 목록을 못 가져온 상태 — 없는 종목이라고 단정하지 않는다.
                raise HTTPException(
                    status_code=503,
                    detail="종목 목록을 준비하는 중입니다. 잠시 후 다시 시도해 주세요.",
                )
            raise HTTPException(status_code=400, detail=f"허용되지 않은 종목코드: {code}")

    rows = _fetch(code, days, market)
    if not rows:
        # 조달 실패를 성공처럼 위장하지 않는다.
        raise HTTPException(
            status_code=503,
            detail="시세를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.",
        )

    sliced = rows[-min(days, len(rows)):]
    return {
        "code": code,
        "market": market,
        "name": name,
        "count": len(sliced),
        "candles": sliced,
        "source": _source_label(market, code),
        "disclaimer": "과거 일봉 데이터이며, 조건 성립 여부를 확인하는 용도입니다. 투자 권유가 아니며 수익을 보장하지 않습니다.",
    }


_SEARCH_DEADLINE_SEC = 8.0     # 방문자가 기다려 줄 수 있는 상한


def _global_listed_name(symbol: str, futures: bool) -> Optional[str]:
    """글로벌 심볼 → 표시 이름. 목록에 없으면 ``None``."""
    try:
        from app.services.global_market_search import resolve_name
        return resolve_name(symbol, futures)
    except Exception:
        return None


def _global_listing_ready(futures: bool) -> bool:
    try:
        from app.services.global_market_search import listing_ready
        return bool(listing_ready(futures))
    except Exception:
        return False


def _coin_listing_ready() -> bool:
    """코인 목록을 지금 조회할 수 있는가 — '없는 종목' 과 '확인 불가' 를 나누기 위해."""
    try:
        from app.services.coin_market_search import search as _s
        return bool((_s("", 1) or {}).get("available"))
    except Exception:
        return False


def _coin_name(code: str) -> Optional[str]:
    """코인 코드 → 한글명. 목록에 없으면 ``None``."""
    try:
        from app.services.coin_market_search import resolve_name
        return resolve_name(code)
    except Exception:
        return None


def _listing_ready(us: bool) -> bool:
    """상장목록을 지금 조회할 수 있는가.

    ★없는 것과 확인할 수 없는 것은 다르다★ 목록이 아직 안 데워졌을 때 멀쩡한 종목을
    '허용되지 않은 종목코드(400)' 로 거절하면 거짓말이 된다. 그때는 503 으로
    '준비 중' 이라고 알려야 방문자가 잠시 뒤 다시 시도한다.
    """
    try:
        if us:
            from app.services.us_stock_search import search as _s
        else:
            from app.services.kr_stock_search import search as _s
        return bool((_s("", 1) or {}).get("available"))
    except Exception:
        return False


def _us_name(symbol: str) -> Optional[str]:
    """해외 심볼 → 회사명. 상장목록에 없으면 ``None`` (이름을 지어내지 않는다)."""
    try:
        from app.services.us_stock_search import search as us_search
        out = us_search(symbol, 5) or {}
        for it in out.get("items") or []:
            if str(it.get("code", "")).upper() == symbol.upper():
                return it.get("name")
    except Exception:
        return None
    return None


def _warm_listing() -> None:
    """상장목록을 백그라운드로 한 번 불러 캐시를 채운다.

    ★왜★ 첫 검색이 KRX 전 종목을 새로 받아오느라 60~90초 걸린다(실측 60.8초·91초).
    그 시간을 **첫 방문자가** 뒤집어쓴다. 데드라인 덕에 '준비 중' 이라고 알리기는 하지만,
    애초에 그 화면을 볼 일이 없게 만드는 편이 낫다.

    서버가 뜬 직후 한 번만 돈다. 실패해도 아무 일도 일어나지 않는다 —
    다음 검색이 평소대로 조달을 시도한다. 상장목록 모듈 자체는 다른 레인 소관이라
    건드리지 않고, 여기서 **먼저 호출**하기만 한다.
    """
    def _run() -> None:
        try:
            from app.services.kr_stock_search import search as kr_search
            got = kr_search("삼성", 1)
            n = len((got or {}).get("items") or [])
            logger.info("[public_candles] 국내 상장목록 예열 완료 (표본 %d건)", n)
        except Exception as e:  # noqa: BLE001
            logger.info("[public_candles] 국내 상장목록 예열 실패 — 첫 검색이 대신 받아온다: %s", e)
        try:
            # 해외도 같이 데운다. 이쪽은 서비스가 자체 warm_up 을 제공한다.
            from app.services.us_stock_search import warm_up as us_warm
            us_warm()
            logger.info("[public_candles] 해외 상장목록 예열 요청 완료")
            from app.services.coin_market_search import warm_up as coin_warm
            coin_warm()
            from app.services.global_market_search import warm_up as gl_warm
            gl_warm()
            logger.info("[public_candles] 코인·글로벌 목록 예열 요청 완료")
        except Exception as e:  # noqa: BLE001
            logger.info("[public_candles] 상장목록 예열 실패 — 첫 검색이 대신 받아온다: %s", e)

    threading.Thread(target=_run, name="warm-krx-listing", daemon=True).start()


_warm_listing()


def _search_with_deadline(q: str, limit: int, us: bool = False):
    """종목 검색을 데드라인 안에서 실행. 초과하면 ``None``.

    ★왜★ 상장목록 캐시가 식으면 첫 요청이 KRX 전 종목을 새로 받아 온다. 실측으로
    90초가 넘게 걸린 적이 있는데, 그동안 방문자 화면에는 아무 반응이 없다.
    "검색이 고장 났다" 로 보인다. 그래서 기다리지 않고 '준비 중' 이라고 알린다.

    포기해도 백그라운드 스레드는 계속 돌아 목록 캐시를 채운다. 그래서 잠시 뒤
    다시 치면 바로 나온다 — 헛수고가 아니다.
    """
    if us:
        from app.services.us_stock_search import search as _search
    else:
        from app.services.kr_stock_search import search as _search

    box: Dict[str, object] = {}

    def _run() -> None:
        try:
            box["out"] = _search(q, limit)
        except Exception as e:  # noqa: BLE001
            box["err"] = e

    th = threading.Thread(target=_run, daemon=True)
    th.start()
    th.join(_SEARCH_DEADLINE_SEC)
    if th.is_alive() or "err" in box:
        return None
    return box.get("out")


@router.get("/stock-search", summary="국내주식 종목 검색(공개·랜딩 조건 확인용)")
def stock_search(
    q: str = Query("", max_length=40, description="종목명 일부 · 6자리 코드 · 해외 심볼"),
    limit: int = Query(8, ge=1, le=20),
    market: str = Query("all", description="all | kr | us"),
):
    """랜딩 방문자(비회원)가 조건 확인할 종목을 찾는다.

    모의투자 검색과 **같은 상장목록**을 쓴다(코드·종목명은 불변 사실이라 지어낼 여지가 없다).
    정렬은 이름 앞부분 일치 우선, 같으면 시가총액 순 — 상장목록이 주는 사실이지
    인기순·추천순 같은 주관적 순위가 아니다.

    목록을 못 가져오면 빈 결과와 사유를 준다(§178). 결과 수는 최대 20개로 묶어
    전 종목 목록을 통째로 퍼가는 용도로 쓰이지 않게 한다.
    """
    # 한 입력창에서 국내·해외를 함께 찾는다. 어느 쪽 종목인지 `src` 로 알려 줘야
    # 랜딩이 올바른 시세 경로(kr_stock / us_stock)로 조회할 수 있다.
    def _global_side(query: str, lim: int, want: bool):
        if not want:
            return [], True, ""
        try:
            from app.services.global_market_search import search as gl_search
            got = gl_search(query, lim) or {}
        except Exception:
            return [], False, "글로벌 종목 목록을 준비하는 중입니다. 잠시 후 다시 시도해 주세요."
        its = got.get("items") or []
        for it in its:
            it["src"] = "futures" if it.get("futures") else "spot"
        return its, bool(got.get("available", True)), (got.get("reason") or "")

    def _coin_side(query: str, lim: int, want: bool):
        if not want:
            return [], True, ""
        try:
            from app.services.coin_market_search import search as coin_search
            got = coin_search(query, lim) or {}
        except Exception:
            return [], False, "코인 목록을 준비하는 중입니다. 잠시 후 다시 시도해 주세요."
        its = got.get("items") or []
        for it in its:
            it["src"] = "upbit"
        return its, bool(got.get("available", True)), (got.get("reason") or "")

    def _side(use_us: bool, want: bool):
        """(items, ok, reason) — 안 물어본 쪽은 ok=True 로 둔다."""
        if not want:
            return [], True, ""
        got = _search_with_deadline(q, limit, us=use_us)
        if got is None:
            return [], False, "종목 목록을 준비하는 중입니다. 잠시 후 다시 시도해 주세요."
        items = got.get("items") or []
        for it in items:
            it["src"] = "us" if use_us else "kr"
        ok = got.get("available", True)
        return items, bool(ok), (got.get("reason") or "")

    kr_items, kr_ok, kr_reason = _side(False, market in ("all", "kr"))
    us_items, us_ok, us_reason = _side(True, market in ("all", "us"))
    coin_items, coin_ok, coin_reason = _coin_side(q, limit, market in ("all", "coin"))
    gl_items, gl_ok, gl_reason = _global_side(q, limit, market in ("all", "global"))

    # ★그냥 이어 붙이면 앞 목록이 자리를 다 먹는다★ 'SOL' 을 치면 코인·해외가 8칸을
    #   채워 글로벌 현물/선물이 한 칸도 못 들어갔다(실측). 번갈아 담아 각 자산군이
    #   적어도 한 자리는 갖게 한다. 정렬 근거를 만들지 않고 자리만 공평하게 나눈다.
    buckets = [kr_items, coin_items, us_items, gl_items]
    items = []
    for i in range(limit):
        for b in buckets:
            if i < len(b):
                items.append(b[i])
                if len(items) >= limit:
                    break
        if len(items) >= limit:
            break

    # ★한쪽이 준비 안 됐는데 '결과 없음' 으로 보이면 거짓말이다★
    #   찾은 게 하나도 없고 어느 한쪽이라도 목록을 못 가져왔으면 그 사실을 그대로 알린다.
    if not items and not (kr_ok and us_ok and coin_ok and gl_ok):
        return {"items": [], "available": False,
                "reason": (kr_reason or coin_reason or us_reason or gl_reason
                           or "종목 목록을 준비하는 중입니다. 잠시 후 다시 시도해 주세요."),
                "disclaimer": "상장 종목 목록이며, 특정 종목을 추천하거나 권유하지 않습니다."}

    out = {
        "items": items,
        "available": True,
        "reason": "" if items else "검색 결과가 없습니다.",
        # 한쪽만 준비 중일 때는 찾은 것을 보여 주되 그 사실을 숨기지 않는다.
        "partial": (not kr_ok) or (not us_ok) or (not coin_ok) or (not gl_ok),
    }
    out["disclaimer"] = "상장 종목 목록이며, 특정 종목을 추천하거나 권유하지 않습니다."
    return out


@router.get("/daily-candles/markets", summary="조건 확인에 쓸 수 있는 국내 종목 목록")
def markets():
    """랜딩이 종목 칩을 그릴 때 쓰는 목록. 서버가 단일 출처다."""
    return {
        "markets": [{"code": c, "name": n} for c, n in ALLOWED.items()],
        "kr_stock": [{"code": c, "name": n} for c, n in ALLOWED.items()],
        "us_stock": [{"code": c, "name": n} for c, n in US_ALLOWED.items()],
        "global_spot": [{"code": c, "name": n} for c, n in GLOBAL_ALLOWED.items()],
        "global_futures": [{"code": c, "name": n} for c, n in GLOBAL_ALLOWED.items()],
        "coin_krw": [{"code": c, "name": n} for c, n in COIN_ALLOWED.items()],
    }
