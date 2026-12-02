"""선물 거래 API 라우터 — 탭비트/바이비트/바이낸스/OKX"""
from __future__ import annotations

import logging
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from app.adapters.ccxt_adapter import MOCK_BALANCE, MOCK_POSITIONS, CCXTAdapter
from app.api.deps import get_current_user
from app.models.models import User

router = APIRouter(prefix="/api/futures", tags=["Futures"])
logger = logging.getLogger(__name__)

# ── 어댑터 인스턴스 캐시 (실서버에선 DI/설정 파일로 교체) ──────────────────────
_adapters: Dict[str, CCXTAdapter] = {}


def _get_adapter(exchange: str = "tapbit") -> CCXTAdapter:
    """exchange별 CCXTAdapter 반환 (mock 모드)"""
    if exchange not in _adapters:
        _adapters[exchange] = CCXTAdapter(exchange_id=exchange)
    return _adapters[exchange]


# ── 계좌 질문(포지션·잔고)은 ⟪흉내로 답하지 않는다⟫ (2026-10-15) ──────────────
# ★왜 있는가 — 2026-10-15 에 소스로 셌다(추측 0건)★
#   이 라우트의 `_get_adapter` 는 `CCXTAdapter(exchange_id=exchange)` 를 **키 없이**
#   만든다. 그러면 `CCXTAdapter.__init__` 의 `self._mock = not CCXT_AVAILABLE or
#   not api_key` 가 **언제나 True** 라, `get_balance()` 는 `MOCK_BALANCE`
#   (`total 5,000 USDT` · `free 4,823.45`)를, `get_positions()` 는 `MOCK_POSITIONS`
#   (빈 목록)를 돌려준다.
#   ⟪시세⟫ 는 흉내여도 공개 API 실데이터로 바뀌었지만(`MOCK_TICKER` 제거, 2026-08-17)
#   ⟪계좌⟫ 는 그 길이 없다 — 남의 잔고를 키 없이 알 방법은 없다.
#   그래서 이 두 라우트는 **답을 못 얻었다는 사실 자체를 값으로 낸다** —
#   `/tickers`·`/candles`·`/orderbook` 이 이미 쓰는 규약(`source:"none"` +
#   `available:False` + `reason`)과 **같은 모양**이다(화면이 한 벌로 읽는다).
#
# ★왜 `_mock` 을 묻지 않고 ⟪돌려받은 것이 그 상수인가⟫ 를 보는가★
#   막아야 하는 것은 ⟪흉내 상태⟫ 가 아니라 **그 상수가 고객 화면으로 가는 것**이다.
#   어댑터가 진짜 거래소 응답을 들고 왔다면 그것은 흉내가 아니다 — 상태 깃발로
#   가리면 그 회까지 함께 가려 ⟪있는 잔고⟫ 를 「모른다」 고 적게 된다.
#   (이 잣대가 깨지는 날은 어댑터가 상수의 **사본**을 돌려주기 시작하는 날인데,
#    `tests/test_futures_account_honesty.py` 가 ★진짜 어댑터를 지나는 회로★
#    `available:False` 를 잠가 그날 빨강이 된다.)
ACCOUNT_UNAVAILABLE_REASON = (
    "이 거래소에 연결된 API 키가 없어 선물 계좌를 조회할 수 없습니다."
)


def account_answer(value: Any, placeholder: Any) -> Optional[Dict[str, Any]]:
    """돌려받은 것이 ⟪인메모리 흉내 상수⟫ 면 «못 얻었다» 를 낸다. 아니면 `None`.

    ★`is` 로 본다(`==` 가 아니다)★ 흉내 상수와 **값이 같은 실잔고**(예: 정확히
    5,000 USDT)를 가린다면 그것이 곧 ⟪있는 것을 없다고 적는 일⟫ 이다.
    """
    if value is placeholder:
        return {
            "source": "none",
            "available": False,
            "reason": ACCOUNT_UNAVAILABLE_REASON,
        }
    return None


# ── ⟪쓰기⟫(주문·레버리지·청산·취소)는 ⟪흉내 성공⟫ 을 내지 않는다 (2026-10-15) ──
# ★왜 있는가 — 2026-10-15 에 소스로 셌다(추측 0건)★
#   위 `_get_adapter` 가 어댑터를 **키 없이** 만들어 `_mock` 이 언제나 True 다.
#   그러면 어댑터의 ⟪쓰기⟫ 넷이 **아무것도 하지 않고 성공 모양**을 돌려준다 ::
#     · `create_order()`    → `{"id":"mock-order-001","status":"open","mock":True}`
#     · `set_leverage()`    → `{"symbol":…,"leverage":…,"mock":True}`
#     · `close_position()`  → `{"symbol":…,"status":"closed","mock":True}`
#     · `cancel_order()`    → `{"id":…,"status":"canceled","mock":True}`
#   종전 네 라우트는 그것을 **그대로 200** 으로 실었다. 웹 선물 화면은 `res.ok` 와
#   `data.order?.id` 만 읽어 ★「✅ 롱 주문 완료 (mock-order-001)」★ 이라고 적는다 —
#   `mock: True` 는 ★0글자★ 읽는다. 거래소에 걸리지도 않은 주문을 고객이
#   ⟪걸렸다⟫ 고 읽으면, 그 자리에서 한 번 더 내거나 그 포지션을 믿고 다음 결정을
#   한다. ★가짜 성공은 가짜 데이터보다 나쁘다(§178).★
#
# ★선물 주문을 ⟪여는⟫ 일이 아니다 — ⟪닫는⟫ 일이다★
#   어댑터가 진짜 키를 들고 있는 회(=실제로 거래소에 나간 회)의 응답에는 `mock`
#   칸이 ★없다★(ccxt 통일 주문 dict 에 그 이름은 없다 — 우리가 붙인 칸이다).
#   그래서 이 잣대는 ⟪실주문 경로⟫ 를 한 줄도 건드리지 않는다.
#
# ★왜 `_mock` 깃발을 묻지 않는가★ `account_answer` 와 같은 결이다 — 막아야 하는
#   것은 ⟪흉내 상태⟫ 가 아니라 **그 응답이 성공으로 적히는 것**이다. 돌려받은
#   것을 보면 어댑터가 어떻게 바뀌어도 이 문이 닫혀 있다.
ORDER_UNAVAILABLE_REASON = (
    "이 거래소에 연결된 API 키가 없어 선물 주문을 낼 수 없습니다. "
    "선물 주문은 아직 제공하지 않습니다."
)
# ★사유를 ⟪행동별로⟫ 적는다 — 고객이 누른 버튼의 말로 답한다★
#   데스크톱은 레버리지 버튼에서 이 라우트를 ⟪실계좌 거래소 코드⟫ 로 부른다
#   (`coinmarket.ts setFuturesLeverage` → `CoinOrderPanel` 토스트). 거기에
#   「선물 주문을 낼 수 없습니다」 가 뜨면 ⟪누른 것과 다른 말⟫ 이 된다.
#   (그 화면은 종전에도 `result.mock` 을 읽어 정직하게 알렸다 — 이제 그 판단이
#    서버에 있고, 화면은 `!r.ok` 갈래에서 이 사유를 그대로 적는다.)
LEVERAGE_UNAVAILABLE_REASON = (
    "이 거래소에 연결된 API 키가 없어 레버리지를 실계좌에 적용할 수 없습니다."
)
CLOSE_UNAVAILABLE_REASON = (
    "이 거래소에 연결된 API 키가 없어 포지션을 청산할 수 없습니다."
)
CANCEL_UNAVAILABLE_REASON = (
    "이 거래소에 연결된 API 키가 없어 주문을 취소할 수 없습니다."
)


def reject_mock_write(result: Any, reason: str = ORDER_UNAVAILABLE_REASON) -> None:
    """어댑터가 ⟪흉내 성공⟫ 을 돌려준 회면 ★503 + 사유★ 를 낸다(§178).

    ⟪아무것도 하지 않았다⟫ 를 ⟪했다⟫ 고 적지 않기 위한 한 벌이다. 이 라우트의
    네 ⟪쓰기⟫ 가 전부 이것을 지난다 — 사유만 ⟪누른 버튼의 말⟫ 로 갈라 적는다.
    """
    if isinstance(result, dict) and result.get("mock") is True:
        raise HTTPException(status_code=503, detail=reason)


# ── 공개 시세 (2026-07): 키 없이도 실시세 제공 — 시세/펀딩만, 주문 불가 ────────
# 이전엔 키 없는 어댑터가 mock 으로 떨어져 공개 라우트가 가짜 시세를 반환했음.
_public_ex: Dict[str, Any] = {}
# 우리 거래소 코드 → ccxt 거래소 id. ★우리 코드와 ccxt id 는 같지 않다★
#
# ★왜 이 표가 더 길어졌나 — 실측 2026-10-01, 추측 0건★
# `SPOT_BROKERS`(글로벌 현물)는 여섯인데, 그중 **셋**(`binance_spot`·`bybit_spot`·
# `okx_spot`)이 이 표에 없었다. 그러면 `_public_exchange` 가 `hasattr(ccxt, "okx_spot")`
# 을 묻고 **False** 라서 `None` 을 돌려준다 — 시세·캔들은 빈 채로, 호가는
# `source='none'` + 「okx_spot 공개 시세 클라이언트를 만들 수 없습니다」 로 나갔다.
# (`coinbase`·`kraken`·`kucoin` 은 ccxt id 와 코드가 같아 그냥 통과한다 — 그래서
#  여섯 중 셋만 깨져 있었다.)
#
# ★그리고 그 셋 중 `okx_spot` 은 «오늘 고객에게 그대로 간다»★ 데스크톱
# `coinmarket.ts exchangeIdFor` 는 `binance_spot`→`binance` · `bybit_spot`→`bybit`
# 두 줄만 접고 `okx_spot` 은 `default` 로 **그대로 보낸다**. 그래서 OKX 현물
# 계좌 고객만 호가창이 통째로 비어 있었다(바이낸스 현물·바이비트 현물은 보였다).
# ★서버가 고쳐야 하는 이유★ 배포된 데스크톱은 1.0.34 다 — 여기서 접으면
# **이미 깔려 있는 앱**에도 지금 바로 닿는다.
#
# ★ccxt 로 직접 확인했다(2026-10-01)★ `okx`/spot·`okx`/future·`binance`/spot·
# `bybit`/spot 네 조합 모두 `fetch_order_book` 이 실호가 5단계를 돌려줬다.
# 시장(현물/선물)은 이 표가 아니라 `market_type_for(symbol)` 이 고른다 —
# 그래서 한 줄로 접어도 현물 심볼에는 현물 값이 간다.
_PUBLIC_ID_MAP = {
    "binance_futures": "binance",
    "binance_spot": "binance",
    "bybit_spot": "bybit",
    "okx_spot": "okx",
    # ccxt 에 거래소 자체가 없다 — 접을 곳이 없으므로 «없음» 을 명시해 둔다.
    # (이 값이 `None` 이면 `_public_exchange` 가 곧바로 `None` 을 돌려준다.)
    "tapbit": None,
}


# 거래소가 **받아 주는 호가 단계 수** — ★거래소마다 다르고, 안 맞으면 거절한다★
#
# ★왜 이 표가 있나 — 운영에서 직접 재서 셌다(2026-10-01 · 추측 0건)★
# 고객 화면(PC `coinmarket.ts fetchGlobalOrderbookResult` · 폰 `useLivePrice.ts`)은
# **둘 다 `limit=15`** 를 보낸다. 그 값을 ccxt 에 그대로 넘기면 두 자리가 거절됐다 ::
#   · `binance` + 무기한(`BTC/USDT:USDT`) → `{"code":-4021,"msg":"15 is not valid
#     depth limit"}` — ★글로벌 **선물** 고객의 호가창이 통째로 비어 있었다★
#     (`binance_futures` 는 `_PUBLIC_ID_MAP` 으로 `binance` 로 접히므로 같은 자리다.)
#   · `kucoin` 현물·선물 양쪽 → `kucoin fetchOrderBook() limit argument must be
#     20 or 100` — ★쿠코인 현물 고객의 호가창이 통째로 비어 있었다★
# 같은 `limit=15` 로 `bybit`·`okx`·`coinbase`·`kraken`·`binance` **현물**은 전부
# `source='public'` 15단으로 통과했다 — 그래서 **정확히 이 둘만** 표에 적는다.
#
# ★받아 주는 값도 운영에서 쟀다★ `binance` 무기한은 5·10·20·50 네 값 모두
# `source='public'` 로 그 단수만큼 돌려줬고, `kucoin` 은 20 이 통과했다.
# (바이낸스 선물 공개 depth 는 5·10·20·50·100·500·1000 만 받는다 — 우리 라우트
#  상한이 50 이므로 그 아래만 적으면 충분하다.)
#
# ★고객 화면의 단수는 안 변한다★ 아래 `_levels` 가 응답을 `[:limit]` 로 잘라
# **요청한 단수 그대로** 돌려준다 — 15 를 물으면 15단이 간다(20단이 아니다).
# ★서버가 고쳐야 하는 이유★ 배포된 데스크톱은 1.0.34 다 — 여기서 올려 물으면
# **이미 깔려 있는 앱**에도 바로 닿는다(앱 재배포 0회).
_DEPTH_LIMITS: Dict[str, tuple] = {
    "binance:future": (5, 10, 20, 50),
    "kucoin:spot": (20, 100),
    "kucoin:future": (20, 100),
}


def ccxt_depth_limit(ccxt_id: str, market_type: str, limit: int) -> int:
    """거래소가 받아 주는 호가 단계 수로 **올려** 맞춘다(없으면 그대로).

    ★올림만 한다★ 내리면 고객이 물은 단수보다 **적게** 돌려주게 된다 —
    호가창이 비는 것만 못하지만 그래도 「15단을 물었는데 10단이 왔다」다.
    물은 값보다 큰 값이 표에 없을 때만(=요청이 표의 최댓값보다 클 때) 최댓값을 쓴다.
    """
    allowed = _DEPTH_LIMITS.get(f"{ccxt_id}:{market_type}")
    if not allowed:
        return limit
    for a in allowed:
        if a >= limit:
            return a
    return allowed[-1]


def market_type_for(symbol: str) -> str:
    """심볼 모양 → ccxt `defaultType`. 무기한 선물은 `BASE/QUOTE:SETTLE` 이다.

    ★2026-08-28: 이 갈래가 없어서 현물을 물어도 선물 시세가 나갔다★
    공개 클라이언트가 `defaultType='future'` 하나뿐이라, ccxt 는 `BTC/USDT`
    (콜론 없는 **현물** 심볼)도 선물 마켓으로 풀었다. 실측(바이낸스 공개 API,
    2026-08-28 KST)으로 두 값이 실제로 다르다는 것을 확인했다:
      · `defaultType='future'` 로 `BTC/USDT` → last **80,153.6** ·
        24h 거래대금 **13,198,272,700 USDT** (= `BTC/USDT:USDT` 무기한과 같은 값)
      · `defaultType='spot'`  로 `BTC/USDT` → last **80,184.65** ·
        24h 거래대금 **1,297,965,790 USDT**
      · SOL/USDT 도 같다 — 선물 108.87 / 4,215,518,150 vs 현물 108.98 / 544,162,538
    즉 글로벌 **현물** 인스턴스 고객의 화면(데스크톱 시세정보 패널)에는 현물
    라벨을 달고 **선물 가격과 선물 거래대금**이 찍히고 있었다(§178).
    숫자를 만들어 내는 것은 아니지만 **다른 시장의 숫자를 그 시장 것이라고
    말한 것**이라 결과는 같다 — 고객이 그 값으로 현물 주문가를 정한다.
    """
    return "future" if ":" in symbol else "spot"


def _public_exchange(exchange: str, market_type: str = "future"):
    """키 없는 공개 시세용 ccxt 인스턴스 (fetch_ticker 등 public 전용).

    `market_type` 별로 **따로** 캐시한다 — 한 인스턴스의 `defaultType` 을 나중에
    바꾸면 이미 로드된 마켓 표가 남아 다음 호출이 조용히 틀린 시장을 가리킨다.
    """
    try:
        import ccxt.async_support as ccxt_async
    except ImportError:
        return None
    ex_id = _PUBLIC_ID_MAP.get(exchange, exchange)
    if not ex_id or not hasattr(ccxt_async, ex_id):
        return None
    key = f"{ex_id}:{market_type}"
    if key not in _public_ex:
        cls = getattr(ccxt_async, ex_id)
        _public_ex[key] = cls({"enableRateLimit": True,
                               "options": {"defaultType": market_type}})
    return _public_ex[key]


# ── 요청 모델 ──────────────────────────────────────────────────────────────────

class FuturesOrderRequest(BaseModel):
    exchange: str = "tapbit"
    symbol: str = "BTC/USDT:USDT"
    side: str              # "buy" (롱) | "sell" (숏)
    amount: float
    price: Optional[float] = None
    order_type: str = "limit"
    leverage: Optional[int] = None
    margin_mode: Optional[str] = "cross"    # "cross" | "isolated"
    take_profit: Optional[float] = None
    stop_loss: Optional[float] = None


class LeverageRequest(BaseModel):
    exchange: str = "tapbit"
    symbol: str = "BTC/USDT:USDT"
    leverage: int = 10


# ── 엔드포인트 ────────────────────────────────────────────────────────────────

@router.get("/positions")
async def get_positions(
    exchange: str = Query("tapbit"),
    symbols: Optional[str] = Query(None, description="콤마 구분 심볼 목록"),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """열린 포지션 목록 조회"""
    adapter = _get_adapter(exchange)
    sym_list = [s.strip() for s in symbols.split(",")] if symbols else None
    try:
        positions = await adapter.get_positions(sym_list)
        # ★「열린 포지션이 0개」 와 「물어보지 못했다」 는 다른 말이다(§178)★
        #   흉내 상수(`MOCK_POSITIONS`)는 **늘 빈 목록**이라, 그대로 내보내면 화면이
        #   그 둘을 같은 글자(「포지션 없음」)로 적는다.
        gap = account_answer(positions, MOCK_POSITIONS)
        if gap is not None:
            return {"exchange": exchange, "positions": [], **gap}
        return {"exchange": exchange, "positions": positions,
                "source": "exchange", "available": True}
    except Exception as e:
        logger.error(f"get_positions error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


def market_fee(markets: Optional[Dict[str, Any]], symbol: str) -> Dict[str, Any]:
    """이 마켓에 거래소가 **스스로 공시한** 테이커/메이커 요율. 모르면 None.

    ★새 숫자를 만들지 않는다(§178)★ 이 저장소에는 거래소별 수수료 표가 0줄이라,
    직전 조각(㋿¹⁹⁵ᶠ′³ᵇ¹)은 화면 라벨을 「0.05% 가정」으로 바꿔 두는 데서 멈췄다.
    유일하게 지어내지 않고 실제 요율을 얻는 길이 ccxt 의 마켓 표이고, 그 표는
    `fetch_ticker` 가 내부적으로 `load_markets()` 를 부르며 **이미 메모리에 올라와
    있다** — 그래서 이 함수는 요청을 한 건도 더 내지 않는다.

    ★요율은 마켓마다 다르다 — 거래소 하나로 뭉개면 그것이 곧 지어내기다★
    실측(2026-09-06, 공개 API·인증 없음): 바이낸스 현물 활성 2,154개 중 테이커가
    0.1% 인 마켓이 1,362개 · 0.05% 인 마켓이 792개다. 바이비트 현물 3,647개도
    0.06% 3,109개 · 0.1% 538개로 갈린다. 그래서 **심볼 단위로만** 낸다.

    ★ccxt 의 정적 기본값(`exchange.fees`)은 쓰지 않는다★ 같은 실측에서 업비트가
    0.25% 로 나왔는데 업비트 원화마켓 공시는 0.05% 다 — 라이브러리 기본값은
    낡을 수 있어 그것을 고객 화면의 요율이라 말하면 §178 위반이다. 거래소가
    응답으로 준 마켓 표(`load_markets`)의 값만 읽는다.
    """
    if not isinstance(markets, dict):
        return {"taker": None, "maker": None}
    m = markets.get(symbol)
    if not isinstance(m, dict):
        return {"taker": None, "maker": None}

    def _rate(key: str) -> Optional[float]:
        v = m.get(key)
        if v is None or isinstance(v, bool):
            return None
        try:
            f = float(v)
        except (TypeError, ValueError):
            return None
        # 비율이 아닌 값(음수·1 이상)은 우리가 읽은 칸이 그 칸이 아니라는 뜻이다.
        # 모르는 것을 아는 척하지 않는다.
        if not (0.0 <= f < 1.0):
            return None
        return f

    return {"taker": _rate("taker"), "maker": _rate("maker")}


@router.get("/ticker/{symbol:path}")
async def get_ticker(
    symbol: str,
    exchange: str = Query("tapbit"),
) -> Dict[str, Any]:
    """선물/현물 시세 조회 — 공개 ccxt(실시세) 우선, 불가 시 mock 폴백(source 표기).

    ★물어본 시장의 값을 낸다★ 심볼에 `:` 가 없으면 **현물**이다
    (`market_type_for` 주석에 실측 근거). 응답의 `market_type` 으로 어느 시장을
    읽었는지 함께 밝힌다 — 화면이 라벨을 고를 때 추측하지 않게 한다.
    """
    market_type = market_type_for(symbol)
    pub = _public_exchange(exchange, market_type)
    if pub is not None:
        try:
            ticker = await pub.fetch_ticker(symbol)
            # ★요청은 늘지 않는다★ `fetch_ticker` 가 내부적으로 `load_markets()` 를
            #   이미 불러 `pub.markets` 가 채워져 있다(조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′).
            fee = market_fee(getattr(pub, "markets", None), symbol)
            return {"exchange": exchange, "ticker": ticker,
                    "source": "public", "market_type": market_type,
                    "taker": fee["taker"], "maker": fee["maker"]}
        except Exception as e:
            logger.warning(f"public ticker 실패({exchange}/{symbol}/{market_type}): {e} — mock 폴백")
    adapter = _get_adapter(exchange)
    try:
        ticker = await adapter.get_ticker(symbol)
        return {"exchange": exchange, "ticker": ticker,
                "source": "mock", "market_type": market_type}
    except Exception as e:
        logger.error(f"get_ticker error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/tickers")
async def get_tickers(
    exchange: str = Query("tapbit"),
) -> Dict[str, Any]:
    """주요 선물 종목 시세 일괄 조회 — 공개 ccxt(실시세)만 사용.

    ★2026-08-17 변경★ 예전에는 공개 조회가 실패하면 어댑터의 **mock 폴백**으로
    갱신되지 않는 하드코딩 시세(BTC 65,432 등)를 돌려줬다. 화면에는 그것이
    실시세로 보였다(§178). 그 상수는 제거됐다.
    지금은 실패 시 **빈 목록 + 사유**를 돌려준다 — 바로 아래 캔들 엔드포인트와
    같은 규약(`source='none'`). 화면은 "시세를 가져오지 못했습니다" 라고 말해야 한다.
    """
    symbols = [
        "BTC/USDT:USDT", "ETH/USDT:USDT", "SOL/USDT:USDT",
        "BNB/USDT:USDT", "XRP/USDT:USDT",
    ]
    reason = ""
    pub = _public_exchange(exchange)
    if pub is not None:
        try:
            tickers = await pub.fetch_tickers(symbols)
            return {"exchange": exchange, "tickers": tickers, "source": "public"}
        except Exception as e:  # noqa: BLE001
            reason = f"공개 시세 조회 실패: {e}"
            logger.warning(f"public tickers 실패({exchange}): {e}")
    else:
        reason = f"{exchange} 공개 시세 클라이언트를 만들 수 없습니다."

    # 어댑터 경로도 공개 API 를 쓰므로, 여기까지 왔다면 실데이터가 없는 것이다.
    adapter = _get_adapter(exchange)
    try:
        tickers = await adapter.get_tickers(symbols)
        return {"exchange": exchange, "tickers": tickers, "source": "adapter"}
    except Exception as e:  # noqa: BLE001
        logger.info(f"[futures] 시세 미조회 — 빈 목록 반환: {e}")
        return {
            "exchange": exchange,
            "tickers": {},
            "source": "none",
            "available": False,
            "reason": reason or f"시세를 가져오지 못했습니다: {e}",
        }


# ── 캔들(OHLCV) — 데스크톱 자체 차트 렌더링용 (2026-07-11) ─────────────────────
# 트레이딩뷰 위젯 제거 → 회원이 이용 중인 거래소 공개 API(ccxt) 실캔들로 대체.
# 공개 시세만 사용(키 불필요) — 실패 시 mock 캔들 폴백 금지(§178), source='none' + 빈 배열.
_CANDLE_TIMEFRAMES = {"1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w"}


@router.get("/candles/{symbol:path}")
async def get_futures_candles(
    symbol: str,
    exchange: str = Query("binance"),
    interval: str = Query("1h", description=f"캔들 주기: {sorted(_CANDLE_TIMEFRAMES)}"),
    count: int = Query(120, ge=1, le=500, description="캔들 수 (최대 500)"),
) -> Dict[str, Any]:
    """선물/글로벌 현물 캔들(OHLCV) 조회 — 공개 ccxt 실데이터 전용 (READ-ONLY).

    심볼은 ccxt 통일 형식: 현물 'BTC/USDT', 무기한 'BTC/USDT:USDT'.
    반환 candles 는 과거→최신 순, time 은 epoch ms.
    """
    if interval not in _CANDLE_TIMEFRAMES:
        raise HTTPException(
            status_code=400,
            detail=f"interval 은 {sorted(_CANDLE_TIMEFRAMES)} 중 하나여야 합니다",
        )
    # ★티커와 같은 잣대★ 현물 심볼(`BTC/USDT`)은 현물 캔들이어야 한다. 여기만
    # 예전 규칙(`defaultType='future'`)으로 두면 맨 위 현재가는 현물인데 그 아래
    # 차트는 선물이 되어, 한 화면이 서로 다른 시장의 값을 동시에 말한다.
    market_type = market_type_for(symbol)
    pub = _public_exchange(exchange, market_type)
    if pub is not None:
        try:
            raw = await pub.fetch_ohlcv(symbol, timeframe=interval, limit=count)
            candles = [
                {
                    "time": int(c[0]),
                    "open": float(c[1]),
                    "high": float(c[2]),
                    "low": float(c[3]),
                    "close": float(c[4]),
                    "volume": float(c[5] or 0),
                }
                for c in (raw or [])
                if c and c[0]
            ]
            return {
                "exchange": exchange, "symbol": symbol, "interval": interval,
                "candles": candles, "source": "public", "market_type": market_type,
            }
        except Exception as e:
            logger.warning(f"public candles 실패({exchange}/{symbol}/{interval}): {e}")
    # 공개 시세 불가(미지원 거래소·네트워크 장애) — 가짜 캔들 생성 금지, 정직한 빈 응답
    return {
        "exchange": exchange, "symbol": symbol, "interval": interval,
        "candles": [], "source": "none", "market_type": market_type,
    }


# ── 호가(오더북) — 글로벌 현물/선물 (2026-08-28) ───────────────────────────────
# 종전에는 이 라우트가 없어서 데스크톱 호가창이 글로벌 인스턴스에서 통째로 빈
# 상태였다("USDT 마켓 호가 준비 중"). 고객은 KRW 코인·국내주식에서는 호가를 보고
# 클릭해 진입가를 잡는데, 글로벌 현물/선물만 그 손이 닿지 않았다.
# 공개 ccxt 실호가만 쓴다 — 실패 시 합성 호가 생성 금지(§178), source='none' + 빈 배열.


@router.get("/orderbook/{symbol:path}")
async def get_futures_orderbook(
    symbol: str,
    exchange: str = Query("binance"),
    limit: int = Query(15, ge=1, le=50, description="호가 단계 수 (최대 50)"),
) -> Dict[str, Any]:
    """선물/글로벌 현물 호가 조회 — 공개 ccxt 실데이터 전용 (READ-ONLY).

    심볼은 ccxt 통일 형식: 현물 'BTC/USDT', 무기한 'BTC/USDT:USDT'.
    ★티커·캔들과 같은 잣대★ 콜론 유무로 시장을 고른다(`market_type_for`) —
    한 화면 안에서 현재가는 현물인데 호가는 선물이 되는 일을 막는다.

    응답의 asks/bids 는 `{price, quantity}` 로, KRW 코인 호가
    (`/api/crypto/orderbook`)와 **같은 모양**이다 — 화면이 한 벌로 그린다.
    asks 는 낮은 가격부터, bids 는 높은 가격부터(ccxt 기본 정렬 그대로).
    """
    market_type = market_type_for(symbol)
    pub = _public_exchange(exchange, market_type)
    reason = ""
    if pub is not None:
        try:
            # ★거래소가 받아 주는 단수로 올려 묻는다★ 그대로 넘기면 바이낸스 무기한과
            # 쿠코인이 `limit=15` 를 **거절**해 호가창이 통째로 비었다(`_DEPTH_LIMITS`).
            # 접힌 ccxt id 는 객체에서 그대로 읽는다 — 표를 두 벌 두지 않는다.
            ask_limit = ccxt_depth_limit(getattr(pub, "id", exchange), market_type, limit)
            ob = await pub.fetch_order_book(symbol, limit=ask_limit)
            def _levels(raw: Any) -> list:
                out = []
                for lv in (raw or [])[:limit]:
                    # ccxt 레벨은 [price, amount] — 값이 없거나 0 인 줄은 버린다.
                    if not lv or len(lv) < 2 or lv[0] is None or lv[1] is None:
                        continue
                    price, qty = float(lv[0]), float(lv[1])
                    if price <= 0:
                        continue
                    out.append({"price": price, "quantity": qty})
                return out
            asks, bids = _levels(ob.get("asks")), _levels(ob.get("bids"))
            if asks or bids:
                return {
                    "exchange": exchange, "symbol": symbol, "market_type": market_type,
                    "asks": asks, "bids": bids,
                    "timestamp": str(ob.get("timestamp") or ""),
                    "source": "public",
                }
            reason = "호가가 비어 있습니다."
        except Exception as e:  # noqa: BLE001
            reason = f"공개 호가 조회 실패: {e}"
            logger.warning(f"public orderbook 실패({exchange}/{symbol}/{market_type}): {e}")
    else:
        reason = f"{exchange} 공개 시세 클라이언트를 만들 수 없습니다."

    # 공개 호가 불가(미지원 거래소·네트워크 장애) — 가짜 호가 생성 금지, 정직한 빈 응답
    return {
        "exchange": exchange, "symbol": symbol, "market_type": market_type,
        "asks": [], "bids": [], "timestamp": "",
        "source": "none", "available": False, "reason": reason,
    }


@router.post("/order")
async def create_futures_order(
    req: FuturesOrderRequest,
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """선물 주문 (롱/숏)"""
    # ★플랫폼 긴급정지(WO-K1 / Q-172, 2026-10-28)★ 이 경로만 정지 확인이 없었다 —
    #   어드민이 「코인 선물 정지」를 켜도 수동 선물 주문은 그대로 나갔다.
    #   읽기 실패는 통과로 보지 않는다(`is_halted_for` 가 예외를 올린다 → 503).
    from app.db.database import SessionLocal
    from app.services.platform_halt import is_halted_for
    _db = SessionLocal()
    try:
        # 수동 선물 주문은 방향(롱=buy·숏=sell)만 알고 «신규 진입이냐 청산이냐» 는 모른다 —
        # 그 방향 그대로 정지 모드에 대조한다(매수정지 중 숏 진입은 막히지 않는 한계가 있다).
        halted, halt_note = is_halted_for(_db, "futures", (req.side or "").lower())
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=503,
                            detail=f"긴급정지 상태를 확인하지 못해 주문을 보내지 않았습니다({type(exc).__name__}).")
    finally:
        _db.close()
    if halted:
        raise HTTPException(status_code=503, detail=halt_note)
    adapter = _get_adapter(req.exchange)
    try:
        # 레버리지 설정
        if req.leverage:
            await adapter.set_leverage(req.symbol, req.leverage)

        # TP/SL 파라미터
        params: Dict[str, Any] = {}
        if req.take_profit:
            params["takeProfitPrice"] = req.take_profit
        if req.stop_loss:
            params["stopLossPrice"] = req.stop_loss

        result = await adapter.create_order(
            symbol=req.symbol,
            side=req.side,
            amount=req.amount,
            price=req.price,
            order_type=req.order_type,
            params=params,
        )
    except Exception as e:
        logger.error(f"create_futures_order error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    # ★거래소에 걸리지 않은 주문을 ⟪완료⟫ 라고 적지 않는다(§178)★
    #  `try` **밖**에서 본다 — 안에서 올리면 바로 위 `except Exception` 이 삼켜
    #  ⟪500⟫ 으로 바꾼다(사유는 적히지만 상태가 거짓이 된다).
    reject_mock_write(result)
    return {"exchange": req.exchange, "order": result}


@router.post("/leverage")
async def set_leverage(
    req: LeverageRequest,
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """레버리지 설정"""
    if req.leverage < 1 or req.leverage > 125:
        raise HTTPException(status_code=400, detail="레버리지 범위: 1~125")
    adapter = _get_adapter(req.exchange)
    try:
        result = await adapter.set_leverage(req.symbol, req.leverage)
    except Exception as e:
        logger.error(f"set_leverage error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    # ★거래소에 닿지 않은 레버리지 변경을 ⟪바뀌었다⟫ 고 적지 않는다★
    #  이 값은 ⟪청산가⟫ 를 바꾸는 수다 — 바뀐 줄 알고 들어가면 그 거리가 틀린다.
    reject_mock_write(result, LEVERAGE_UNAVAILABLE_REASON)
    return {"exchange": req.exchange, "symbol": req.symbol, "leverage": req.leverage, "result": result}


@router.get("/funding-rate/{symbol:path}")
async def get_funding_rate(
    symbol: str,
    exchange: str = Query("tapbit"),
) -> Dict[str, Any]:
    """펀딩비 조회 — 공개 ccxt(실데이터) 우선, 불가 시 mock 폴백"""
    pub = _public_exchange(exchange)
    if pub is not None:
        try:
            rate = await pub.fetch_funding_rate(symbol)
            return {"exchange": exchange, "fundingRate": rate, "source": "public"}
        except Exception as e:
            logger.warning(f"public funding 실패({exchange}/{symbol}): {e} — mock 폴백")
    adapter = _get_adapter(exchange)
    try:
        rate = await adapter.get_funding_rate(symbol)
        return {"exchange": exchange, "fundingRate": rate, "source": "mock"}
    except Exception as e:
        logger.error(f"get_funding_rate error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/position/{symbol:path}")
async def close_position(
    symbol: str,
    exchange: str = Query("tapbit"),
    side: str = Query("long", description="long | short"),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """포지션 청산 (반대 방향 시장가 주문)"""
    adapter = _get_adapter(exchange)
    try:
        result = await adapter.close_position(symbol, side)
    except Exception as e:
        logger.error(f"close_position error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    # ★청산되지 않은 포지션을 ⟪청산됐다⟫ 고 적지 않는다 — 가장 비싼 거짓말이다★
    reject_mock_write(result, CLOSE_UNAVAILABLE_REASON)
    return {"exchange": exchange, "symbol": symbol, "result": result}


@router.get("/balance")
async def get_futures_balance(
    exchange: str = Query("tapbit"),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """선물 잔고 조회"""
    adapter = _get_adapter(exchange)
    try:
        balance = await adapter.get_balance()
        # ★흉내 잔고(5,000 USDT)를 고객의 잔고라고 적지 않는다(§178)★
        gap = account_answer(balance, MOCK_BALANCE)
        if gap is not None:
            return {"exchange": exchange, "balance": None, **gap}
        return {"exchange": exchange, "balance": balance,
                "source": "exchange", "available": True}
    except Exception as e:
        logger.error(f"get_balance error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


class CancelOrderRequest(BaseModel):
    exchange: str = "tapbit"
    order_id: str
    symbol: str


@router.delete("/order")
async def cancel_futures_order(
    req: CancelOrderRequest,
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """선물 주문 취소"""
    if not req.order_id or not req.symbol:
        raise HTTPException(status_code=400, detail="order_id와 symbol은 필수입니다")
    adapter = _get_adapter(req.exchange)
    try:
        result = await adapter.cancel_order(req.order_id, req.symbol)
    except Exception as e:
        logger.error(f"cancel_futures_order error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    # ★취소되지 않은 주문을 ⟪취소됐다⟫ 고 적지 않는다 — 걸린 주문이 그대로 남는다★
    reject_mock_write(result, CANCEL_UNAVAILABLE_REASON)
    return {"exchange": req.exchange, "canceled": result}
