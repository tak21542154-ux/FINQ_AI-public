"""코인 모의투자용 시장 스냅샷 조달 — **실데이터 전용**.

주식(`paper_market.py`)과 같은 계약을 코인에 적용한다. 같은 체결 엔진
(`app/engine/paper_fill.py`)을 쓰므로 호가 소진·부분체결·미체결 규칙이 동일하다.

★왜 필요했나 (구 구현의 문제)★
    코인 모의투자(`SpotCCXTAdapter._mock`)는 **시장을 통째로 지어냈다.**

        MOCK_TICKER = {"BTC/USDT": {"last": 67_500.0, ...}, ...}   # 갱신 안 되는 3종목
        MOCK_BALANCE = {"USDT": {"free": 10_000.0}, ...}           # 항상 같은 값
        asks = [[price + i*0.5, 0.1 + i*0.01] ...]                 # 기계적 가짜 호가
        create_order → {"status": "closed", "filled": amount}      # 무조건 전량 체결

    즉 ①가격이 실제와 무관하고 ②아무리 사고팔아도 잔고가 변하지 않으며
    ③잔고를 넘겨도 전량 체결됐다. 매매 연습이 전혀 되지 않는 껍데기였다.

★조달 방식★
    업비트 **공개 REST API** — 인증·API 키가 필요 없다.
      · `/v1/ticker`    현재가·전일종가·등락률·거래량·고가/저가/시가
      · `/v1/orderbook` **실제 호가 15호가** (주식과 달리 실호가를 항상 받는다)
    실패하면 ``None`` — **여기서 값을 지어내지 않는다(§178).**
"""

from __future__ import annotations

import logging
import time
from typing import Dict, List, Optional

import httpx

from app.engine.paper_fill import BookLevel, MarketSnapshot

logger = logging.getLogger(__name__)

UPBIT_REST = "https://api.upbit.com/v1"

#: 공개 API 응답 대기 상한(초). 초과하면 체결을 만들지 않고 ``None``.
TIMEOUT_SEC = 6.0

#: 코인 거래 수수료(업비트 원화마켓 기본 0.05%). 매수·매도 모두 부과.
#: ★증권거래세는 없다★ — 주식 기본값(0.15%)을 그대로 쓰면 손익이 크게 틀어진다.
CRYPTO_COMMISSION_RATE = 0.0005
CRYPTO_SELL_TAX_RATE = 0.0


def _levels(units: List[dict], side: str) -> tuple:
    """업비트 호가 units → BookLevel 튜플.

    업비트는 한 항목에 매도/매수 호가를 함께 담는다:
        {"ask_price":.., "ask_size":.., "bid_price":.., "bid_size":..}
    """
    out: List[BookLevel] = []
    for u in units or []:
        try:
            price = float(u[f"{side}_price"])
            size = float(u[f"{side}_size"])
        except (KeyError, TypeError, ValueError):
            continue
        if price > 0 and size > 0:
            out.append(BookLevel(price=price, qty=size))
    # 매도호가는 낮은 가격부터, 매수호가는 높은 가격부터 소진된다.
    out.sort(key=lambda lv: lv.price, reverse=(side == "bid"))
    return tuple(out)


def get_crypto_snapshot(market: str) -> Optional[MarketSnapshot]:
    """코인 시장 스냅샷(실데이터). 실패 시 ``None``.

    Args:
        market: 업비트 마켓 코드. 예) ``KRW-BTC``

    ★반환이 ``None`` 이면 호출부는 체결을 만들지 말고 사유를 보여줘야 한다.★
    """
    try:
        with httpx.Client(timeout=TIMEOUT_SEC) as client:
            t = client.get(f"{UPBIT_REST}/ticker", params={"markets": market})
            t.raise_for_status()
            rows = t.json()
            if not rows:
                return None
            d = rows[0]

            # 호가는 별도 엔드포인트. 실패해도 현재가로는 체결할 수 있으므로
            # 여기서 통째로 포기하지 않는다(그 사실은 has_depth 로 드러난다).
            asks: tuple = ()
            bids: tuple = ()
            try:
                ob = client.get(f"{UPBIT_REST}/orderbook", params={"markets": market})
                ob.raise_for_status()
                obrows = ob.json()
                if obrows:
                    units = obrows[0].get("orderbook_units") or []
                    asks = _levels(units, "ask")
                    bids = _levels(units, "bid")
            except Exception as e:  # noqa: BLE001
                logger.debug("[paper_crypto] 호가 조회 실패 %s: %s", market, e)

        price = float(d.get("trade_price") or 0)
        if price <= 0:
            return None

        prev = d.get("prev_closing_price")
        rate = d.get("signed_change_rate")
        return MarketSnapshot(
            code=market,
            last_price=price,
            bids=bids,
            asks=asks,
            source="upbit_public",
            ts=time.time(),
            # 업비트 공개 시세는 실시간이다 — 지연이라고 말하지 않는다.
            delayed=False,
            change_pct=round(float(rate) * 100.0, 2) if rate is not None else None,
            volume=float(d["acc_trade_volume_24h"]) if d.get("acc_trade_volume_24h") else None,
            open_price=float(d["opening_price"]) if d.get("opening_price") else None,
            high=float(d["high_price"]) if d.get("high_price") else None,
            low=float(d["low_price"]) if d.get("low_price") else None,
            prev_close=float(prev) if prev else None,
        )
    except Exception as e:  # noqa: BLE001
        logger.info("[paper_crypto] 실시세 없음 — 체결 보류 %s: %s", market, e)
        return None


#: 원화마켓 전 종목 캐시(코드·한글명·영문명). 상장 목록은 분 단위로 바뀌지 않으므로
#: 검색 한 글자마다 업비트를 다시 두드릴 이유가 없다.
_KRW_UNIVERSE_TTL_SEC = 300.0
_krw_universe: Dict[str, object] = {"at": 0.0, "rows": []}


#: 목록 조회가 실패했을 때 **화면에 그대로 띄우는** 문장.
#: ★예외 문자열을 올려 보내지 않는다★ `httpx` 예외에는 요청 URL 이 그대로 붙는다
#: (`... for url 'https://api.upbit.com/...'`). 고객에게 우리 호출 대상을 흘리지 않고,
#: 지어낸 원인도 말하지 않는다 — '거래소에 물었고 못 받았다' 는 사실만 말한다.
_LIST_FAIL_REASON = "거래소(업비트) 종목 목록을 받지 못했습니다. 잠시 후 다시 시도해 주세요."


def _krw_universe_result() -> tuple[List[Dict[str, str]], str]:
    """원화마켓 **전 종목**과 **왜 없는지**.

    Returns:
        ``(rows, reason)``. ``reason`` 이 ``""`` 이면 **조회 자체는 성공했다** —
        그때의 빈 목록은 '거래소에 그런 종목이 없다' 는 뜻이다.
        ``reason`` 이 있으면 **못 물어본 것**이다(둘을 같은 모양으로 접지 않는다, §178).
    """
    now = time.time()
    cached = _krw_universe.get("rows") or []
    if cached and now - float(_krw_universe.get("at") or 0) < _KRW_UNIVERSE_TTL_SEC:
        return cached, ""  # type: ignore[return-value]
    try:
        with httpx.Client(timeout=TIMEOUT_SEC) as client:
            r = client.get(f"{UPBIT_REST}/market/all", params={"isDetails": "false"})
            r.raise_for_status()
            raw = [m for m in r.json() if str(m.get("market", "")).startswith("KRW-")]
    except Exception as e:  # noqa: BLE001
        logger.info("[paper_crypto] 마켓 목록 조회 실패: %s", e)
        # 있으면 묵은 목록이라도 준다 — 그때는 **보여줄 것이 있으므로** 사유를 말하지 않는다.
        return (cached, "") if cached else ([], _LIST_FAIL_REASON)  # type: ignore[return-value]
    rows = [
        {
            "code": m["market"],
            "name": m.get("korean_name") or m["market"],
            # 영문명도 들고 있어야 'ripple' 로 검색해 XRP 를 찾을 수 있다.
            "english_name": m.get("english_name") or "",
        }
        for m in raw
    ]
    _krw_universe["rows"] = rows
    _krw_universe["at"] = now
    return rows, ""


def _fetch_krw_universe() -> List[Dict[str, str]]:
    """원화마켓 **전 종목**. 실패 시 빈 목록 — 지어내지 않는다(§178).

    사유가 필요한 자리는 `_krw_universe_result()` 를 직접 쓴다.
    """
    return _krw_universe_result()[0]


def krw_market_exists(code: str) -> Optional[bool]:
    """이 코드가 업비트 원화마켓에 **실제로 있는가**.

    Returns:
        ``True``/``False`` — 목록을 받았고 있다/없다.
        ``None``           — 목록 자체를 못 받았다. **모른다는 뜻이지 없다는 뜻이 아니다.**

    ★``None`` 을 '없음'으로 해석하면 안 된다★ 업비트가 잠깐 막히거나 느린 동안
    멀쩡한 등록이 전부 거절된다. 모를 때는 통과시키고 사유를 남기는 쪽이 맞다.

    ★모양이 아니라 목록으로 보는 이유★ 'AAPL' 을 코인으로 넣으면 'KRW-AAPL' 이
    되는데 모양만으로는 'KRW-BTC' 와 구분되지 않는다. 상장 목록만이 사실이다.
    """
    rows = _fetch_krw_universe()
    if not rows:
        return None
    c = (code or "").strip().upper()
    return any(m["code"] == c for m in rows)


def list_krw_markets(limit: int = 30) -> List[Dict[str, str]]:
    """원화마켓 종목 목록(코드·한글명). 실패 시 빈 목록 — 지어내지 않는다."""
    return list_krw_markets_result(limit)["items"]  # type: ignore[return-value]


def list_krw_markets_result(limit: int = 30) -> Dict[str, object]:
    """원화마켓 종목 목록 **+ 왜 비었는지**.

    ★왜 있나★ 종전에는 라우트가 `available: bool(rows)` 로만 답해서 화면이
    **'거래소에 못 물어봤다'** 와 **'물어봤는데 0건'** 을 구분할 수 없었다.
    그래서 드롭다운은 「받지 못했습니다」까지만 말하고 **왜** 인지는 못 말했다.

    `reason` 은 고정 문장이다(`_LIST_FAIL_REASON`) — 예외 문자열을 실어 보내면
    요청 URL 이 그대로 고객 화면에 뜬다. 형식은 같은 파일의 `search_krw_markets`
    와 한 벌이다.
    """
    rows, reason = _krw_universe_result()
    return {
        "items": [{"code": m["code"], "name": m["name"]} for m in rows[:limit]],
        "available": bool(rows),
        "reason": reason,
    }


def search_krw_markets(q: str, limit: int = 30) -> Dict[str, object]:
    """원화마켓 **전 종목** 검색(한글명·영문명·티커).

    ★왜 필요한가★ 목록은 앞에서 60개를 자른다. 업비트 원화마켓은 그보다 훨씬
    많고, 자기가 아는 코인이 목록에 없으면 모의투자에서 **아예 만져볼 수 없었다.**
    국내·해외주식에는 이미 있던 검색이 코인에만 없었다.

    ★정렬★ 티커/이름 앞부분 일치 우선, 같으면 이름 가나다순. 거래대금·인기순 같은
    주관적 순위를 지어내지 않는다 — 업비트 상장 목록에는 그런 값이 없다.
    """
    # ★'못 물어봤다' 와 '물어봤는데 0건' 을 접지 않는다(§178 · 조각 ㋿¹²⁸)★
    # 종전에는 `if not rows:` 한 줄로 둘 다 「불러오지 못했습니다」였다 — 업비트
    # 원화마켓이 실제로 0건인 경우(거래소는 정상 응답)에도 장애처럼 읽혔다.
    # 실패했을 때만 단축 반환하고, 성공한 0건은 아래 검색 경로로 그대로 흘려보낸다
    # (그 끝에 이미 「'q' 에 해당하는 … 없습니다」가 있다 — 새 문구를 만들지 않는다).
    rows, reason = _krw_universe_result()
    if reason:
        return {"items": [], "available": False, "reason": reason}

    needle = (q or "").strip().lower()
    if not needle:
        return {"items": [{"code": m["code"], "name": m["name"]} for m in rows[:limit]],
                "available": bool(rows), "reason": ""}

    hits = []
    for m in rows:
        ticker = m["code"].split("-", 1)[-1].lower()   # 'KRW-BTC' → 'btc'
        name, eng = m["name"].lower(), m["english_name"].lower()
        fields = (ticker, name, eng)
        if not any(needle in f for f in fields if f):
            continue
        starts = 0 if any(f.startswith(needle) for f in fields if f) else 1
        hits.append((starts, m["name"], m))

    hits.sort(key=lambda h: (h[0], h[1]))
    return {
        "items": [{"code": m["code"], "name": m["name"]} for _, _, m in hits[:limit]],
        "available": True,
        "reason": "" if hits else f"'{q}' 에 해당하는 원화마켓 종목이 없습니다.",
    }


def describe_source(snap: Optional[MarketSnapshot]) -> str:
    """화면에 그대로 띄울 수 있는 시세 출처 문구."""
    if snap is None:
        return "실시간 시세 없음"
    if snap.has_depth:
        return "업비트 실시간 호가 기준"
    return "업비트 실시간 현재가 기준(호가 미연동)"


#: 업비트 일봉을 한 번에 받을 수 있는 최대 개수. ★넘겨도 오류가 아니라 조용히
#: 잘린다★ — count=365 로 물으면 200 개만 오고 응답은 200 OK 다(2026-08-26 실측).
#: 그래서 '1년' 을 그냥 물으면 6개월반짜리 차트가 1년으로 보인다.
UPBIT_CANDLE_PAGE = 200

#: 페이지 상한. days 최대 1000 이면 5장이면 닿는다. 무한루프 방지용 안전핀.
_MAX_PAGES = 6


def daily_candles_sync(market: str, days: int = 180) -> Optional[Dict[str, list]]:
    """원화마켓 일봉 OHLCV. 실패·부족 시 ``None`` — 시계열을 지어내지 않는다(§178).

    ★왜 있나★ 5개 자산군 중 코인 원화마켓만 차트가 "이 자산군은 일봉을 제공하지
    않습니다" 로 떨어지고 있었다. 그런데 업비트 ``/v1/candles/days`` 는 현재가·호가와
    똑같이 **키 없이** 준다(2026-08-26 실측: KRW-BTC/ETH/DOGE 180봉 정상).
    소스가 없던 게 아니라 부르지 않았을 뿐이다.

    두 가지를 반드시 처리한다:
      · **최신순으로 온다** — 그대로 그리면 차트가 좌우로 뒤집힌다.
      · **200개에서 조용히 잘린다** — 1년을 물어도 200봉만 오므로 ``to`` 로 이어 받는다.

    Args:
        market: 업비트 마켓 코드(``KRW-BTC``).
        days:   달력일. 코인은 24/7 이라 그대로 봉 수가 된다.

    Returns:
        ``{"dates","opens","highs","lows","closes","volumes","source"}`` — 앞 여섯은
        같은 길이, **오래된 것부터**. ``dates`` 는 봉의 **KST 거래일**
        (``YYYY-MM-DD``)이다 — 원화마켓을 보는 고객의 달력이 KST 다.
    """
    want = max(2, min(int(days or 180), 1000))
    rows: List[dict] = []
    cursor: Optional[str] = None

    try:
        with httpx.Client(timeout=TIMEOUT_SEC) as client:
            for _ in range(_MAX_PAGES):
                params: Dict[str, object] = {
                    "market": market,
                    "count": min(UPBIT_CANDLE_PAGE, want - len(rows)),
                }
                if cursor:
                    params["to"] = cursor
                r = client.get(f"{UPBIT_REST}/candles/days", params=params)
                r.raise_for_status()
                page = r.json() or []
                if not page:
                    break
                rows.extend(page)
                if len(rows) >= want:
                    break
                # 다음 장은 이 장의 **가장 오래된 봉보다 더 과거**를 준다.
                nxt = page[-1].get("candle_date_time_utc")
                if not nxt or nxt == cursor:
                    break  # 커서가 안 움직이면 같은 장을 무한히 다시 받는다.
                cursor = nxt
    except Exception as e:  # noqa: BLE001
        logger.info("[paper_crypto] 일봉 조회 실패 %s: %s", market, e)
        return None

    dates, opens, highs, lows, closes, volumes = [], [], [], [], [], []
    # 최신순 → 과거순으로 뒤집는다. 화면은 왼쪽이 과거다.
    for d in reversed(rows[:want]):
        try:
            o = float(d["opening_price"]); h = float(d["high_price"])
            low_ = float(d["low_price"]); c = float(d["trade_price"])
        except (KeyError, TypeError, ValueError):
            continue
        # 값이 빠진 봉은 **건너뛴다.** 0 으로 메우면 없던 급락이 생긴다.
        if o <= 0 or h <= 0 or low_ <= 0 or c <= 0:
            continue
        opens.append(o); highs.append(h); lows.append(low_); closes.append(c)
        # 날짜는 **같은 루프에서** 넣는다 — 건너뛴 봉을 빼먹으면 날짜가 어긋난다.
        # 못 읽으면 빈 문자열로 자리만 지킨다(지어내지 않는다, §178).
        stamp = d.get("candle_date_time_kst") or ""
        dates.append(stamp[:10] if len(stamp) >= 10 else "")
        try:
            volumes.append(float(d.get("candle_acc_trade_volume") or 0.0))
        except (TypeError, ValueError):
            volumes.append(0.0)

    # 봉 하나로는 추세가 아니다 — 화면도 2개 미만이면 그리지 않는다.
    if len(closes) < 2:
        return None
    return {
        "dates": dates,
        "opens": opens, "highs": highs, "lows": lows,
        "closes": closes, "volumes": volumes,
        "source": "upbit_public",
    }
