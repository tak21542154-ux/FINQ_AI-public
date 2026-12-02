"""모의투자용 시장 스냅샷 조달 — **실데이터 전용**.

`app/engine/paper_fill.py` 는 순수 계산만 한다. 그 입력(`MarketSnapshot`)을
실제 시장에서 가져오는 것이 이 모듈의 역할이다.

★조달 우선순위★
    ① `live_price_cache` — KIS WebSocket 실시간 체결가(+가능하면 호가)
    ② `hantu_broker.fetch_quote` — KIS REST 현재가(**장중에만**)
       WS 는 구독 종목 수 제한이 있어 구독하지 않은 종목은 캐시가 영영 빈다.
       그러면 ③ 으로 떨어져 **장중인데 전일 종가로 체결**됐다(2026-08-24 실측).
       REST 는 종목 제한이 없다 — ① 과 대체가 아니라 보완이다.
    ③ `price_history.real_quote_sync` — FinanceDataReader 일봉 종가
       (실데이터지만 **실시간이 아니다** → `delayed=True` 로 표시해 화면이
        "지연 시세 기준" 이라고 말할 수 있게 한다)
    ④ 없음 → ``None``. **여기서 절대 값을 지어내지 않는다(§178).**
       호출부(`simulate_fill`)는 ``None`` 을 받으면 체결을 만들지 않는다.

★호가창★
    실시간 호가는 KIS WS 구독이 있어야 들어온다. 없으면 `bids`/`asks` 를 비워
    보내고, 체결 엔진이 `FillModel.LAST_PRICE` 로 처리하며 그 사실을 결과에
    남긴다. **호가를 난수로 만들어 채우지 않는다** — 구 `MockBroker` 가
    `random.randint(1000, 30000)` 으로 잔량을 지어내던 것이 바로 그 문제였다.
"""

from __future__ import annotations

import logging
import time
from dataclasses import replace
from typing import Optional

from app.engine.paper_fill import BookLevel, MarketSnapshot

logger = logging.getLogger(__name__)

#: 실시간 캐시가 이보다 오래되면 실시간으로 취급하지 않는다(초).
LIVE_MAX_AGE_SEC = 60.0

#: KIS 조회 캐시 수명(초). 스냅샷은 시세 폴링·주문마다 불리므로 캐시가 없으면
#: KIS 초당 요청 제한에 바로 걸린다. 체결 정밀도와 호출량의 절충점.
DEPTH_TTL_SEC = 3.0
#: 조회 실패는 **더 오래** 기억한다. 실패도 3초만 기억하면 KIS 가 느릴 때
#: 3초마다 10초짜리 타임아웃을 새로 물고, 시세 조달 전체가 그만큼 멈춘다.
DEPTH_FAIL_TTL_SEC = 60.0
_depth_cache: dict = {}
_quote_cache: dict = {}


def _kr_market_open() -> bool:
    """국내 정규장 여부. 판정이 터지면 **닫힌 것으로 본다**.

    ★왜 보수적으로 닫는가★ 여기서 True 로 잘못 열면 장외 가격을 '실시간' 이라고
    말하게 된다. 거래시간 모듈이 죽었다고 시세 조달까지 죽어서도 안 되므로,
    예외는 삼키되 KIS 조회는 하지 않는다.
    """
    try:
        from app.services.market_hours import is_open
        return bool(is_open("kr_stock"))
    except Exception:  # noqa: BLE001
        return False


def _cached(cache: dict, code: str, fetch):
    """성공은 짧게·실패는 길게 기억하는 TTL 캐시."""
    now = time.time()
    hit = cache.get(code)
    if hit:
        ts, value = hit
        if (now - ts) < (DEPTH_TTL_SEC if value else DEPTH_FAIL_TTL_SEC):
            return value
    try:
        value = fetch()
    except Exception:  # noqa: BLE001
        value = None
    cache[code] = (now, value)
    return value


def _from_live_cache(code: str) -> Optional[MarketSnapshot]:
    try:
        from app.services import live_price_cache
    except Exception:  # pragma: no cover - import 실패는 운영에서만 의미
        return None

    lp = live_price_cache.get_price(code)
    if lp is None or not lp.price or lp.price <= 0:
        return None
    age = time.time() - (lp.updated_at or 0)
    if age > LIVE_MAX_AGE_SEC:
        # 캐시는 있으나 낡았다 — 실시간이라고 말하지 않는다.
        return None
    vol = getattr(lp, "volume", None)
    return MarketSnapshot(
        code=code,
        last_price=float(lp.price),
        source=lp.source or "live_cache",
        ts=float(lp.updated_at or time.time()),
        delayed=False,
        # 실시간 캐시는 체결가·거래량만 준다. 등락률·시고저는 알 수 없으므로
        # **None 으로 둔다** — 0 으로 채우면 "보합"이라는 거짓이 된다.
        volume=float(vol) if vol else None,
    )


def _from_daily_close(code: str) -> Optional[MarketSnapshot]:
    """FDR 일봉 종가. 실데이터지만 실시간이 아니므로 지연으로 표시한다."""
    try:
        from app.services.price_history import real_quote_sync
    except Exception:  # pragma: no cover
        return None

    q = real_quote_sync(code)
    if not q or not q.get("price"):
        return None
    return MarketSnapshot(
        code=code,
        last_price=float(q["price"]),
        source="fdr_daily",
        ts=time.time(),
        delayed=True,
        # 일봉에서 함께 나온 값만 담는다 — 없는 항목은 None 그대로.
        change_pct=q.get("change_pct"),
        volume=q.get("volume"),
        open_price=q.get("open"),
        high=q.get("high"),
        low=q.get("low"),
        prev_close=q.get("prev_close"),
    )


def _kis_depth(code: str) -> Optional[dict]:
    """KIS 실시간 10호가. 없으면 ``None`` — 그러면 현재가 단일가로 체결된다.

    ★왜 여기서 가져오나★ 국내주식은 호가창 없이 현재가로만 체결됐다. 시장가가
    현재가에 정확히 체결되면 **모의가 실전보다 유리해진다** — 실제로는 호가를
    소진하며 불리하게 체결된다. 코인은 업비트 30호가를 쓰는데 국내만 없었다.

    ★장중에만 부른다★ 장외에도 시간외 매매 호가가 올 때가 있지만(실측: 08:37
    시간외 종가매매 중 3단계), 우리 모의는 정규장만 체결하므로 그 호가로 체결하면
    안 된다. 쓰지도 않을 것을 위해 매번 KIS 를 두드리는 것도 낭비다.
    거래시간 판정이 실패하면(예외) 조회하지 않는다 — 시세 조달이 거래시간 모듈
    때문에 죽으면 안 된다.

    ★키가 없으면 조용히 없는 것으로 둔다★ 운영에 KIS 키가 없을 수 있다. 그때는
    이 함수가 계속 None 을 돌려주고 동작은 예전과 같다(§178: 지어내지 않는다).
    """
    if not _kr_market_open():
        return None

    def _fetch():
        from app.adapters.hantu_broker import fetch_orderbook
        book = fetch_orderbook(code)
        if book and book.get("available"):
            return book
        logger.info("[paper_market] KIS 호가 미사용 — %s: %s",
                    code, (book or {}).get("notice") or "사유 없음")
        return None

    return _cached(_depth_cache, code, _fetch)


def _from_kis_rest(code: str) -> Optional[MarketSnapshot]:
    """장중 KIS REST 현재가. 없으면 ``None`` → 일봉으로 내려간다.

    ★왜 필요한가★ 실시간 시세가 WS 캐시에서만 왔다. 구독하지 않은 종목은 캐시가
    영영 비어 **장중인데 전일 종가로 체결**됐다(2026-08-24 09:07 실측: 출처
    fdr_daily · 일봉 266,500원 vs 실시간 263,750원). 어제 가격으로 오늘 매매한
    셈이다.

    ★장외에는 부르지 않는다★ 장외의 KIS 응답은 전일 종가이거나 시간외 가격이다.
    그걸 `delayed=False` 로 담으면 '실시간' 이라고 거짓말하게 된다.
    """
    if not _kr_market_open():
        return None

    def _fetch():
        from app.adapters.hantu_broker import fetch_quote
        q = fetch_quote(code)
        if q and q.get("available") and q.get("price", 0) > 0:
            return q
        # ★왜 안 됐는지 남긴다★ 그냥 None 이면 FDR 일봉으로 조용히 내려가고
        #   로그에는 흔적이 없다. 'KIS 미설정' 과 '토큰 1분 제한' 을 구분할 수 없다.
        logger.info("[paper_market] KIS 실시간 현재가 미사용 — %s: %s",
                    code, (q or {}).get("notice") or "사유 없음")
        return None

    q = _cached(_quote_cache, code, _fetch)
    if not q:
        return None
    return MarketSnapshot(
        code=code,
        last_price=float(q["price"]),
        source="kis_rest",
        ts=time.time(),
        delayed=False,
        # ★조회된 것만 채운다★ None 을 0 으로 바꾸면 '보합·거래량 0' 이 된다.
        change_pct=q.get("change_pct"),
        volume=q.get("volume"),
        open_price=q.get("open"),
        high=q.get("high"),
        low=q.get("low"),
    )


def _attach_depth(snap: MarketSnapshot, orderbook: Optional[dict]) -> MarketSnapshot:
    """외부에서 받은 실제 호가창을 스냅샷에 붙인다.

    `orderbook` 형식: ``{"bids": [{"price":, "qty":}, ...], "asks": [...]}``
    비었거나 형식이 다르면 **붙이지 않는다**(추정으로 채우지 않음).
    """
    if not orderbook:
        return snap

    def _levels(raw, reverse: bool):
        out = []
        for row in raw or []:
            try:
                p = float(row.get("price") or 0)
                q = int(row.get("qty") or row.get("quantity") or 0)
            except (TypeError, ValueError, AttributeError):
                continue
            if p > 0 and q > 0:
                out.append(BookLevel(price=p, qty=q))
        out.sort(key=lambda lv: lv.price, reverse=reverse)
        return tuple(out)

    bids = _levels(orderbook.get("bids"), reverse=True)   # 높은 가격부터
    asks = _levels(orderbook.get("asks"), reverse=False)  # 낮은 가격부터
    if not bids and not asks:
        return snap
    # ★replace 로 갈아끼운다★ — 새 필드(등락률·거래량·시고저)를 손으로 옮기다
    #   빠뜨리면 화면에서 값이 조용히 사라진다. 필드가 늘어도 안전하도록.
    return replace(snap, bids=bids, asks=asks)


def get_snapshot(code: str, orderbook: Optional[dict] = None) -> Optional[MarketSnapshot]:
    """모의투자 체결에 쓸 시장 스냅샷. 실데이터가 없으면 ``None``.

    Args:
        code: 종목코드
        orderbook: 실제 호가창(있으면). 없으면 현재가 단일가 모델로 체결된다.

    ★반환이 ``None`` 이면 호출부는 체결을 만들지 말고 사유를 사용자에게
     보여줘야 한다. 기본값·난수로 대체하는 순간 고객은 가짜 체결을 본다.★
    """
    snap = _from_live_cache(code) or _from_kis_rest(code) or _from_daily_close(code)
    if snap is None:
        logger.info("[paper_market] 실시세 없음 — 체결 보류: %s", code)
        return None
    return _attach_depth(snap, orderbook or _kis_depth(code))


def describe_source(snap: Optional[MarketSnapshot]) -> str:
    """화면에 그대로 띄울 수 있는 시세 출처 문구."""
    if snap is None:
        return "실시간 시세 없음"
    if snap.delayed:
        return "지연 시세(전일 종가 기준)"
    if snap.has_depth:
        return "실시간 호가 기준"
    return "실시간 현재가 기준(호가 미연동)"
