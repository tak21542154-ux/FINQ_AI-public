"""모의투자 글로벌 시장 시세 — 해외주식 / 글로벌 현물 / 글로벌 선물.

국내주식은 `paper_market`, 코인 원화마켓은 `paper_market_crypto` 가 담당한다.
이 모듈은 나머지 3자산군을 맡는다.

★왜 필요한가★ 실제 제품은 5자산군(국내주식·코인원화·해외주식·글로벌현물·글로벌선물)을
매매하는데 모의투자는 앞의 둘만 지원했다. 체험 고객이 5개 중 3개를 아예 만져볼 수
없었다. 실전 전환을 결정하기 전에 만져보라고 있는 것이 모의투자인데, 정작 판단
근거가 될 자산군을 못 써 본다.

★키가 필요 없다★ 셋 다 공개 데이터로 조달한다 — 해외주식은 Yahoo Finance 공개
차트 엔드포인트, 현물·선물은 거래소 공개 API(ccxt). 체험 고객은 증권사 계좌도
거래소 키도 없으므로 이게 전제 조건이다.

★실패는 None★ 시세를 못 받으면 스냅샷을 만들지 않는다. 호출부는 체결을 지어내지
않고 사유를 보여준다(§178).
"""
from __future__ import annotations

import asyncio
import logging
import time
from datetime import datetime, timezone
from typing import Optional

from app.engine.paper_fill import BookLevel, MarketSnapshot

logger = logging.getLogger(__name__)

# ★한 거래소만 믿으면 고객 환경에서 통째로 안 나온다★
#   여기는 원래 바이낸스 하나만 두드렸다. 개발 PC(국내망)에서는 잘 되니 문제로
#   보이지 않았지만, **제품이 도는 곳은 Render(미국 리전)** 이고 바이낸스는 그 IP 를
#   막는다. 그래서 고객이 모의투자에서 글로벌 현물·선물 종목을 고르면 시세·호가가
#   통째로 `available=false` 였다.
#
#   ★실측(2026-08-26, 운영 백엔드 alpha-system-backend.onrender.com)★
#     · `/api/public/daily-candles?market=global_spot`    → 시세원 '바이낸스 퍼블릭데이터'
#       (= `api.binance.com` 을 못 써서 다음 후보로 내려갔다)
#     · `/api/public/daily-candles?market=global_futures` → 시세원 'OKX'
#       (= `fapi.binance.com` 도, 바이빗도 못 써서 OKX 까지 내려갔다)
#     같은 시각 개발 PC(국내망)에서는 바이낸스 현물·선물 모두 정상(78,900 / 78,880).
#   랜딩 일봉(`public_candles._GLOBAL_SOURCES`)은 이미 이 사실을 알고 여러 시세원을
#   순서대로 시도하고 있었다. 모의투자 시세만 그 교훈을 못 받았다.
#
#   ★거래소마다 선물 타입 이름이 다르다★ 바이낸스는 'future', OKX·바이빗의 무기한은
#   'swap' 이다. 심볼은 ccxt 통합 표기(BTC/USDT · BTC/USDT:USDT)라 그대로 통한다.
SPOT_EXCHANGES = (("binance", "spot"), ("okx", "spot"), ("bybit", "spot"))
FUTURES_EXCHANGES = (("binance", "future"), ("okx", "swap"), ("bybit", "swap"))

#: 후보 한 곳을 기다리는 상한(초). 막힌 거래소에서 오래 붙들려 있으면 화면이 그만큼
#: 멈춘다. 세 곳을 다 돌아도 사람이 기다릴 만한 시간 안에 끝나야 한다.
_ATTEMPT_TIMEOUT_SEC = 8.0

#: 자산군별로 **마지막에 성공한 거래소**. 다음 호출은 여기부터 시도한다 —
#: 막힌 곳을 매번 처음부터 두드리면 요청마다 그 시간을 고스란히 버린다.
#: 그 거래소가 나중에 실패하면 다시 전체 후보를 돈다(스스로 회복한다).
_preferred: dict = {}


#: Yahoo 마지막 체결시각이 이보다 오래면 지연 시세로 표시한다(초).
YAHOO_LIVE_MAX_AGE_SEC = 60.0


def _candidates(market: str) -> list:
    """시도 순서. 마지막 성공 거래소를 맨 앞으로 올린다."""
    chain = list(SPOT_EXCHANGES if market == "spot" else FUTURES_EXCHANGES)
    pref = _preferred.get(market)
    if pref in chain:
        chain.remove(pref)
        chain.insert(0, pref)
    return chain

#: 호가 조회 깊이. 체결 판정에는 최상단만 쓰지만 화면이 여러 단을 보여준다.
DEPTH_LIMIT = 10


def _levels(rows, side: str, limit: int = DEPTH_LIMIT) -> tuple:
    """ccxt 호가([[price, size], ...]) → BookLevel 튜플. 비면 빈 튜플.

    ★평면 튜플이 아니라 BookLevel 이어야 한다★ 체결 엔진(`_walk_book`)이 `lv.price`
    로 접근한다. (price, size) 로 넘기면 AttributeError 로 주문이 통째로 실패한다.
    """
    out = []
    for row in (rows or [])[:limit]:
        try:
            price, size = float(row[0]), float(row[1])
        except (TypeError, ValueError, IndexError):
            continue
        if price > 0 and size > 0:
            out.append(BookLevel(price=price, qty=size))
    # 매도호가는 낮은 가격부터, 매수호가는 높은 가격부터 소진된다.
    out.sort(key=lambda lv: lv.price, reverse=(side == "bid"))
    return tuple(out)


async def _try_exchange(exchange_id: str, default_type: str, code: str):
    """거래소 한 곳에서 현재가를 받아 본다. 못 받으면 ``None`` — 지어내지 않는다."""
    from app.adapters.public_market import public_ticker

    try:
        t = await asyncio.wait_for(
            public_ticker(exchange_id, code, default_type), _ATTEMPT_TIMEOUT_SEC)
    except Exception as e:  # noqa: BLE001 — 타임아웃 포함
        # ★왜 안 됐는지 남긴다★ 그냥 넘어가면 '왜 후보를 다 못 썼는지' 를 알 길이
        #   없다. 실제로 이 침묵 때문에 '지역 차단' 과 '심볼 오타' 를 혼동했다.
        logger.info("[paper_global] %s(%s) 시세 실패 — %s: %s",
                    exchange_id, default_type, code, e or type(e).__name__)
        return None
    if not t:
        logger.info("[paper_global] %s(%s) 시세 없음 — %s", exchange_id, default_type, code)
    return t


async def _ccxt_snapshot(code: str, market: str) -> Optional[MarketSnapshot]:
    """ccxt 공개 API 로 현물/선물 스냅샷. **되는 거래소를 찾을 때까지** 시도한다.

    Args:
        code:   ccxt 통합 심볼(BTC/USDT · BTC/USDT:USDT)
        market: 'spot' | 'futures'
    """
    from app.adapters.public_market import public_orderbook

    exchange_id = default_type = ""
    t = None
    for exchange_id, default_type in _candidates(market):
        t = await _try_exchange(exchange_id, default_type, code)
        if t:
            break
    if not t:
        return None
    price = float(t.get("last") or t.get("close") or 0)
    if price <= 0:
        return None

    # 되는 곳을 찾았으면 기억해 둔다 — 다음 요청은 막힌 곳부터 두드리지 않는다.
    _preferred[market] = (exchange_id, default_type)

    # 호가는 없어도 현재가로 체결할 수 있으므로 여기서 통째로 포기하지 않는다.
    # 못 받았다는 사실은 has_depth 로 드러난다.
    bids = asks = ()
    try:
        ob = await asyncio.wait_for(
            public_orderbook(exchange_id, code, DEPTH_LIMIT, default_type),
            _ATTEMPT_TIMEOUT_SEC)
    except Exception:  # noqa: BLE001 — 타임아웃 포함
        ob = None
    if ob:
        bids = _levels(ob.get("bids"), "bid")
        asks = _levels(ob.get("asks"), "ask")

    return MarketSnapshot(
        code=code,
        last_price=price,
        bids=bids,
        asks=asks,
        source=f"{exchange_id}_{default_type}",
        ts=float(t.get("timestamp") or 0) / 1000 or time.time(),
        delayed=False,
        change_pct=_opt_float(t.get("percentage")),
        volume=_opt_float(t.get("baseVolume")),
        open_price=_opt_float(t.get("open")),
        high=_opt_float(t.get("high")),
        low=_opt_float(t.get("low")),
        prev_close=_opt_float(t.get("previousClose")),
    )


async def _kis_us_snapshot(code: str) -> Optional[MarketSnapshot]:
    """KIS 해외주식 현재가. 키가 없거나 못 찾으면 ``None`` → Yahoo 로 내려간다.

    ★왜 KIS 를 먼저 보나★ Yahoo 공개 차트가 주던 값이 **전일 종가**였다.
    2026-08-24 18:38 실측: Yahoo AAPL 309.35 = KIS 가 주는 base(전일종가) 309.35 와
    정확히 일치했고 KIS 의 last 는 310.73 이었다. 국내에서 FDR 일봉을 쓰던 것과
    같은 구조다.

    ★실시간으로 표시한다 (2026-10-29 00:34 KST 장중 실측 · 토니: "시세지연이라고 뜨면 어떤 고객이 좋아하겠냐")★
    예전에는 «응답만으로 실시간인지 모른다» 며 늘 지연으로 표시했다. 장중에 쟀다 —
    TSLA KIS 402.011 · Yahoo 402.01(Yahoo 체결시각 2초 전), NVDA KIS 217.57 · Yahoo 217.50(12초 전),
    15초 간격 4회 조회에서 402.105 → 402.025 → 402.09 → 402.11 로 계속 움직였다. 15분 지연
    시세라면 Yahoo 실시간 체결가와 이렇게 붙어 다닐 수 없다 → 실시간으로 본다.

    ★호가는 없다★ 이 TR 은 호가창을 주지 않는다. 지어내지 않는다.
    """
    from app.adapters.hantu_broker import fetch_overseas_quote
    from app.services.us_stock_search import exchange_of

    # 상장목록이 거래소를 알면 넘긴다 — 모르면 KIS 가 3개를 순차로 두드린다.
    excd = await asyncio.to_thread(exchange_of, code)
    q = await asyncio.to_thread(fetch_overseas_quote, code, excd)
    if not q or not q.get("available") or float(q.get("price") or 0) <= 0:
        # ★왜 안 됐는지 남긴다★ 그냥 None 을 돌려주면 Yahoo(전일 종가)로 조용히
        #   내려가고, 로그에는 아무 흔적이 없다. 실제로 그것 때문에 'KIS 미설정'
        #   과 '토큰 1분 제한' 을 여러 번 혼동했다.
        logger.info("[paper_global] KIS 해외 시세 미사용 — %s: %s",
                    code, (q or {}).get("notice") or "사유 없음")
        return None
    return MarketSnapshot(
        code=code,
        last_price=float(q["price"]),
        bids=(),
        asks=(),
        source=f"kis_overseas_{(q.get('exchange') or '').lower()}".rstrip("_"),
        ts=time.time(),
        delayed=False,
        change_pct=_opt_float(q.get("change_pct")),
        volume=_opt_float(q.get("volume")),
        open_price=_opt_float(q.get("open")),
        high=_opt_float(q.get("high")),
        low=_opt_float(q.get("low")),
        prev_close=_opt_float(q.get("prev_close")),
    )


async def _us_stock_snapshot(code: str) -> Optional[MarketSnapshot]:
    """해외주식 스냅샷 — KIS 우선, 실패하면 Yahoo 공개 차트.

    ★호가는 없다★ 두 소스 모두 호가창을 주지 않는다. bids/asks 를 비워 두면
    체결 엔진이 현재가 기준으로 처리하고 화면은 '호가 미연동' 으로 표시한다 —
    없는 호가를 price ± 스프레드로 지어내지 않는다.
    """
    from app.services.yahoo_quote import fetch_us_quote

    kis = await _kis_us_snapshot(code)
    if kis is not None:
        return kis

    q = await asyncio.to_thread(fetch_us_quote, code)
    if not q:
        return None
    price = float(q.get("price") or 0)
    if price <= 0:
        return None

    # ★지연 여부는 체결시각으로 판정한다★ Yahoo 는 마지막 체결시각(`ts`)을 준다. 그 시각이
    #   1분 안이면 실시간이고, 없거나 오래됐으면(장 마감·지연 피드) 지연으로 표시한다.
    #   예전엔 늘 지연이라 적었는데, 장중 실측에서 체결시각이 2~12초 전이었다(2026-10-29).
    yts = float(q.get("ts") or 0)
    return MarketSnapshot(
        code=code,
        last_price=price,
        bids=(),
        asks=(),
        source="yahoo",
        ts=yts or time.time(),
        delayed=not (yts and (time.time() - yts) <= YAHOO_LIVE_MAX_AGE_SEC),
        change_pct=_opt_float(q.get("change_pct")),
        volume=_opt_float(q.get("volume")),
        open_price=_opt_float(q.get("open")),
        high=_opt_float(q.get("high")),
        low=_opt_float(q.get("low")),
        prev_close=_opt_float(q.get("prev_close")),
    )


def _opt_float(v) -> Optional[float]:
    """숫자면 float, 아니면 None. **0 으로 메우지 않는다** — 없는 값과 0 은 다르다."""
    if v is None or v == "":
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _utc_day(ms) -> str:
    """ccxt 일봉 타임스탬프(ms)를 ``YYYY-MM-DD`` 로. 못 읽으면 빈 문자열.

    ★UTC 로 읽는다★ 거래소 일봉은 UTC 자정에 끊긴다 — 서버 로컬시각으로 바꾸면
    봉이 실제로 덮는 하루와 라벨이 어긋난다. 빈 문자열은 화면이 라벨을 비우는
    신호다. 없는 날짜를 **지어내지 않는다**(§178).
    """
    try:
        return datetime.fromtimestamp(float(ms) / 1000.0, tz=timezone.utc).strftime("%Y-%m-%d")
    except (TypeError, ValueError, OSError, OverflowError):
        return ""


async def get_global_snapshot(code: str, market: str) -> Optional[MarketSnapshot]:
    """글로벌 시장 스냅샷. 실패 시 ``None``.

    Args:
        code:   us_stock 은 티커(AAPL), spot 은 BTC/USDT, futures 는 BTC/USDT:USDT
        market: 'us_stock' | 'spot' | 'futures'
    """
    try:
        if market == "us_stock":
            return await _us_stock_snapshot(code.upper().strip())
        if market in ("spot", "futures"):
            return await _ccxt_snapshot(code, market)
    except Exception as e:  # noqa: BLE001 — 조회 실패는 '체결 불가'이지 예외 전파 대상이 아니다
        logger.debug("[paper_global] %s %s 스냅샷 실패: %s", market, code, e)
    return None


#: 해외주식 연습 유니버스. 거래소 API 로 목록을 받아오려면 키가 필요하므로,
#: 체험용으로는 거래대금 상위 대형주를 고정 목록으로 둔다. 종목명은 불변 사실이라
#: 하드코딩해도 §178 문제가 없다(시세는 절대 하드코딩하지 않는다).
US_STOCK_UNIVERSE = [
    ("AAPL", "애플"), ("MSFT", "마이크로소프트"), ("NVDA", "엔비디아"),
    ("GOOGL", "알파벳"), ("AMZN", "아마존"), ("META", "메타"),
    ("TSLA", "테슬라"), ("AVGO", "브로드컴"), ("AMD", "AMD"),
    ("NFLX", "넷플릭스"), ("COST", "코스트코"), ("JPM", "JP모건"),
    ("V", "비자"), ("WMT", "월마트"), ("KO", "코카콜라"),
    ("DIS", "디즈니"), ("INTC", "인텔"), ("PLTR", "팔란티어"),
    ("UBER", "우버"), ("SBUX", "스타벅스"),
]


#: 자산군별 **전 종목** 캐시(거래대금 내림차순). 목록과 검색이 같은 것을 본다.
#: ★왜 캐시하나★ 티커 전량 조회는 응답이 크고 느리다. 검색은 한 글자마다 부르므로
#: 캐시가 없으면 타이핑이 그대로 거래소 호출이 된다(운영은 그 위에 후보 체인까지 돈다).
_UNIVERSE_TTL_SEC = 60.0
_universe: dict = {}


#: 목록 조회가 실패했을 때 **화면에 그대로 띄우는** 문장.
#: ★예외 문자열을 올려 보내지 않는다★ ccxt 예외에는 거래소 응답 본문과 요청 URL 이
#: 섞여 들어온다. 고객에게 우리 호출 대상을 흘리지 않고, 지어낸 원인도 말하지 않는다.
_LIST_FAIL_REASON = "거래소 공개 API 에서 종목 목록을 받지 못했습니다. 잠시 후 다시 시도해 주세요."


async def _global_universe(market: str) -> list:
    """'spot'|'futures' 의 거래대금 상위 정렬 전 종목 ``[(vol, symbol), ...]``.

    조회 실패 시 **빈 목록** — 지어내지 않는다(§178).
    사유가 필요한 자리는 `_global_universe_result()` 를 직접 쓴다.
    """
    return (await _global_universe_result(market))[0]


async def _global_universe_result(market: str) -> tuple[list, str]:
    """전 종목과 **왜 없는지**.

    Returns:
        ``(picked, reason)``. ``reason`` 이 ``""`` 이면 **조회 자체는 성공했다** —
        그때의 빈 목록은 거래소에 해당 마켓이 없다는 뜻이다. ``reason`` 이 있으면
        **후보 거래소 전부에 물었지만 못 받았다**는 뜻이다(둘을 접지 않는다, §178).
    """
    from app.adapters.public_market import public_tickers

    now = time.time()
    hit = _universe.get(market)
    if hit and now - hit[0] < _UNIVERSE_TTL_SEC:
        return hit[1], ""

    # 시세와 같은 이유로 여기도 후보를 돈다 — 목록을 못 받으면 고객은 글로벌
    # 자산군에서 **고를 종목이 하나도 없다.** 운영(미국 리전)에서 바이낸스가
    # 막히면 이 목록이 통째로 비어 있었다.
    rows = None
    for exchange_id, default_type in _candidates(market):
        try:
            rows = await asyncio.wait_for(
                public_tickers(exchange_id, None, default_type), _ATTEMPT_TIMEOUT_SEC * 3)
        except Exception as e:  # noqa: BLE001 — 타임아웃 포함
            logger.info("[paper_global] %s(%s) 종목목록 실패: %s",
                        exchange_id, default_type, e or type(e).__name__)
            rows = None
        if rows:
            _preferred[market] = (exchange_id, default_type)
            break
    if not rows:
        # 있으면 묵은 목록이라도 준다 — 그때는 **보여줄 것이 있으므로** 사유를 말하지 않는다.
        return (hit[1], "") if hit else ([], _LIST_FAIL_REASON)

    # 거래대금(quoteVolume) 상위로 정렬 — 유동성 없는 종목으로 연습하면 체결이
    # 비현실적이 된다. USDT 마켓만 남긴다(계좌 통화가 USD 기준이라).
    picked = []
    for sym, t in rows.items():
        if not isinstance(t, dict):
            continue
        if market == "spot" and not sym.endswith("/USDT"):
            continue
        if market == "futures" and not sym.endswith("/USDT:USDT"):
            continue
        # ★거래대금을 안 주는 거래소가 있다★ 실측: OKX 무기한(swap) 티커에는
        #   quoteVolume 이 없다. 그대로 두면 전부 0 이 되어 **종목명 역순**으로
        #   정렬됐고(ZRX·ZRO·ZORA…), 고객은 유동성 없는 종목을 맨 위에서 만난다.
        #   그럴 때는 체결수량 × 현재가로 직접 환산한다(값을 지어내는 게 아니라
        #   거래소가 준 두 값의 곱이다).
        vol = _opt_float(t.get("quoteVolume"))
        if not vol:
            base, last = _opt_float(t.get("baseVolume")), _opt_float(t.get("last"))
            vol = (base or 0.0) * (last or 0.0)
        picked.append((vol or 0.0, sym))

    picked.sort(reverse=True)
    _universe[market] = (now, picked)
    return picked, ""


async def list_global_markets(market: str, limit: int = 40) -> list:
    """자산군별 거래 가능 종목. 조회 실패 시 **빈 목록** — 지어내지 않는다(§178)."""
    return (await list_global_markets_result(market, limit))["items"]  # type: ignore[return-value]


async def list_global_markets_result(market: str, limit: int = 40) -> dict:
    """자산군별 거래 가능 종목 **+ 왜 비었는지**.

    ★왜 있나★ 종전에는 라우트가 `available: bool(rows)` 로만 답해서 화면이
    **'거래소에 못 물어봤다'** 와 **'물어봤는데 0건'** 을 구분할 수 없었다.
    `reason` 은 고정 문장이다 — 예외 문자열에는 거래소 응답 본문·URL 이 섞인다.
    형식은 같은 파일의 `search_global_markets` 와 한 벌이다.
    """
    if market == "us_stock":
        # 고정 유니버스라 실패 갈래가 없다 — 사유를 말할 일이 없다.
        return {"items": [{"code": c, "name": n} for c, n in US_STOCK_UNIVERSE[:limit]],
                "available": True, "reason": ""}

    if market not in ("spot", "futures"):
        return {"items": [], "available": False,
                "reason": "이 자산군의 종목 목록은 제공하지 않습니다."}

    picked, reason = await _global_universe_result(market)
    return {
        "items": [{"code": s, "name": s.split("/")[0]} for _, s in picked[:limit]],
        "available": bool(picked),
        "reason": reason,
    }


async def search_global_markets(market: str, q: str, limit: int = 30) -> dict:
    """글로벌 현물·선물 **전 종목** 검색(베이스 티커 기준).

    ★왜 필요한가★ 목록은 거래대금 상위 40개에서 잘린다. 거래소 USDT 마켓은 그보다
    훨씬 많고, 자기가 아는 페어가 그 40개 밖이면 모의투자에서 **아예 고를 수 없었다.**
    국내·해외주식에는 이미 있던 검색이 글로벌 현물·선물에만 없었다.

    ★정렬★ 앞부분 일치 우선, 같으면 거래대금 큰 순 — 거래소가 준 사실이다.
    """
    # ★'후보 거래소 전부에 못 물어봤다' 와 '물어봤는데 0건' 을 접지 않는다
    #   (§178 · 조각 ㋿¹²⁸)★ 종전에는 `if not picked:` 한 줄로 둘 다
    #   「불러오지 못했습니다」였다 — 거래소는 정상 응답인데 USDT 마켓이 0건인
    #   경우(후보 체인이 그런 거래소로 넘어갔을 때)에도 장애처럼 읽혔다.
    #   실패했을 때만 단축 반환하고, 성공한 0건은 아래 검색 경로로 흘려보낸다
    #   (그 끝에 이미 「'q' 에 해당하는 종목이 없습니다」가 있다 — 새 문구 0개).
    picked, reason = await _global_universe_result(market)
    if reason:
        return {"items": [], "available": False, "reason": reason}

    needle = (q or "").strip().lower()
    if not needle:
        return {"items": [{"code": s, "name": s.split("/")[0]} for _, s in picked[:limit]],
                "available": bool(picked), "reason": ""}

    hits = []
    for rank, (vol, sym) in enumerate(picked):
        base = sym.split("/")[0].lower()
        if needle not in base:
            continue
        hits.append((0 if base.startswith(needle) else 1, rank, sym))

    hits.sort()
    return {
        "items": [{"code": s, "name": s.split("/")[0]} for _, _, s in hits[:limit]],
        "available": True,
        "reason": "" if hits else f"'{q}' 에 해당하는 종목이 없습니다.",
    }


async def daily_candles(code: str, market: str, days: int = 180) -> Optional[dict]:
    """글로벌 현물·선물 일봉. 실패 시 ``None`` — 합성 시계열을 주지 않는다(§178).

    ★왜 있나★ 모의투자 차트가 현물·선물에서 "이 자산군은 일봉을 제공하지
    않습니다" 를 띄우고 있었다. 그 전제가 **틀렸다.** 현재가·호가를 받는 그
    공개 엔드포인트가 일봉도 준다(2026-08-26 실측: 바이낸스·OKX·바이빗 ×
    현물/무기한 6조합 전부 1d 봉 정상). 즉 소스가 없던 게 아니라 **묻지
    않았을 뿐이다.** 고객은 글로벌 종목을 고른 뒤 현재가만 보고 흐름을 못 봤다.

    시세·목록과 **같은 후보 체인**을 돈다 — 운영(Render 미국 리전)에서 바이낸스가
    막히는 것이 이 모듈의 전제이고, 차트만 한 곳을 믿으면 같은 함정에 다시 빠진다.

    Args:
        code:   ccxt 통합 심볼(BTC/USDT · BTC/USDT:USDT)
        market: 'spot' | 'futures'
        days:   달력일. 거래소 일봉은 24/7 이라 그대로 봉 수가 된다.

    Returns:
        ``{"dates","opens","highs","lows","closes","volumes","source"}`` — 앞 여섯은
        같은 길이. ``dates`` 는 봉의 **UTC 거래일**(``YYYY-MM-DD``)이다 — 거래소
        일봉의 경계가 UTC 자정이라 그 날짜가 봉의 정의 그대로다.
    """
    from app.adapters.public_market import public_ohlcv

    if market not in ("spot", "futures"):
        return None

    # 상한은 거래소 응답 한도(대개 1000~1500)를 넘지 않게 자른다.
    limit = max(30, min(int(days or 180), 1000))

    rows = None
    exchange_id = default_type = ""
    for exchange_id, default_type in _candidates(market):
        try:
            rows = await asyncio.wait_for(
                public_ohlcv(exchange_id, code, "1d", limit, default_type),
                _ATTEMPT_TIMEOUT_SEC)
        except Exception as e:  # noqa: BLE001 — 타임아웃 포함
            logger.info("[paper_global] %s(%s) 일봉 실패 — %s: %s",
                        exchange_id, default_type, code, e or type(e).__name__)
            rows = None
        if rows:
            # 시세와 같은 기억을 쓴다 — 막힌 곳을 매 요청 다시 두드리지 않는다.
            _preferred[market] = (exchange_id, default_type)
            break
    if not rows:
        return None

    dates, opens, highs, lows, closes, volumes = [], [], [], [], [], []
    for r in rows:
        try:
            o, h, low_, c = float(r[1]), float(r[2]), float(r[3]), float(r[4])
        except (TypeError, ValueError, IndexError):
            continue
        # 값이 빠진 봉은 **건너뛴다.** 0 으로 메우면 차트에 없던 급락이 생긴다.
        if o <= 0 or h <= 0 or low_ <= 0 or c <= 0:
            continue
        opens.append(o); highs.append(h); lows.append(low_); closes.append(c)
        volumes.append(_opt_float(r[5] if len(r) > 5 else None) or 0.0)
        # 날짜는 **같은 루프에서** 넣는다 — 건너뛴 봉을 빼먹으면 날짜가 어긋난다.
        dates.append(_utc_day(r[0] if r else None))

    # 봉 하나로는 추세가 아니다. 화면도 2개 미만이면 그리지 않는다.
    if len(closes) < 2:
        return None
    return {
        "dates": dates,
        "opens": opens, "highs": highs, "lows": lows,
        "closes": closes, "volumes": volumes,
        "source": f"{exchange_id}_{default_type}",
    }


def describe_source(snap: Optional[MarketSnapshot]) -> str:
    """화면에 그대로 띄울 출처 설명. 지연 여부를 숨기지 않는다."""
    if snap is None:
        return "시세 없음"
    if snap.source == "yahoo":
        return "Yahoo 공개시세(지연 가능)" + ("" if snap.has_depth else " · 호가 미연동")
    label = "실시간" if not snap.delayed else "지연"
    return f"{snap.source} {label}" + ("" if snap.has_depth else " · 호가 미연동")
