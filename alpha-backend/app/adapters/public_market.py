"""모의(mock) 코인 어댑터용 **공개 시세** 조달 — 인증 불필요.

★왜 필요한가 (§178)★
    코인 모의 어댑터들은 API 키가 없으면 시세를 **하드코딩 상수로 지어냈다.**

        ccxt_adapter.MOCK_TICKER      = {"BTC/USDT:USDT": {"last": 65432.10, ...}}
        spot_ccxt_adapter.MOCK_TICKER = {"BTC/USDT": {"last": 67_500.0, ...}}

    갱신되지 않는 숫자라 시간이 갈수록 실제와 벌어지는데도 고객 화면에는
    비트코인의 진짜 시세로 보였다. 모의투자는 **주문이 밖으로 안 나가는 것**이지
    **시장이 가짜인 것**이 아니다.

    거래소 공개 API 는 **API 키 없이** 현재가·호가를 준다. 모의 모드에서도
    시세만큼은 실데이터를 쓴다. 조회 실패 시 ``None`` — 지어내지 않는다.

주문·잔고는 여전히 인메모리(모의)다. 그것이 모의투자의 목적이다.
"""

from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

try:  # pragma: no cover - 설치 여부에 따라 갈림
    import ccxt.async_support as ccxt_async
    CCXT_AVAILABLE = True
except Exception:  # noqa: BLE001
    ccxt_async = None  # type: ignore
    CCXT_AVAILABLE = False


#: 거래소별 공개(키 없는) 클라이언트 캐시. 매 호출 생성은 낭비이고 rate limit 에 걸린다.
_public_clients: Dict[str, Any] = {}


def _client(exchange_id: str, default_type: str):
    """인증 없는 공개 클라이언트. ccxt 미설치·미지원 거래소면 ``None``."""
    if not CCXT_AVAILABLE:
        return None
    key = f"{exchange_id}:{default_type}"
    if key in _public_clients:
        return _public_clients[key]
    if not hasattr(ccxt_async, exchange_id):
        return None
    try:
        cls = getattr(ccxt_async, exchange_id)
        # apiKey 를 주지 않는다 — 공개 엔드포인트 전용.
        c = cls({"enableRateLimit": True, "options": {"defaultType": default_type}})
        _public_clients[key] = c
        return c
    except Exception as e:  # noqa: BLE001
        logger.debug("[public_market] 공개 클라이언트 생성 실패 %s: %s", exchange_id, e)
        return None


async def public_ticker(
    exchange_id: str, symbol: str, default_type: str = "spot"
) -> Optional[Dict[str, Any]]:
    """공개 현재가. 실패 시 ``None`` — 호출부는 값을 지어내면 안 된다."""
    c = _client(exchange_id, default_type)
    if c is None:
        return None
    try:
        return await c.fetch_ticker(symbol)
    except Exception as e:  # noqa: BLE001
        logger.debug("[public_market] 시세 조회 실패 %s %s: %s", exchange_id, symbol, e)
        return None


async def public_tickers(
    exchange_id: str, symbols: Optional[List[str]] = None, default_type: str = "spot"
) -> Optional[Dict[str, Any]]:
    """공개 다종목 시세. 실패 시 ``None``."""
    c = _client(exchange_id, default_type)
    if c is None:
        return None
    try:
        return await c.fetch_tickers(symbols)
    except Exception as e:  # noqa: BLE001
        logger.debug("[public_market] 다종목 시세 실패 %s: %s", exchange_id, e)
        return None


async def public_orderbook(
    exchange_id: str, symbol: str, limit: int = 20, default_type: str = "spot"
) -> Optional[Dict[str, Any]]:
    """공개 호가창. 실패 시 ``None``.

    ★기계적으로 만들어낸 호가(price ± i*0.5)를 반환하지 않는다.★
    호가를 못 받으면 화면이 "호가 미연동" 이라고 말해야 한다.
    """
    c = _client(exchange_id, default_type)
    if c is None:
        return None
    try:
        return await c.fetch_order_book(symbol, limit)
    except Exception as e:  # noqa: BLE001
        logger.debug("[public_market] 호가 조회 실패 %s %s: %s", exchange_id, symbol, e)
        return None


async def public_ohlcv(
    exchange_id: str, symbol: str, timeframe: str = "1d",
    limit: int = 200, default_type: str = "spot"
) -> Optional[List[list]]:
    """공개 일봉(OHLCV). 실패 시 ``None`` — 호출부는 시계열을 지어내면 안 된다.

    반환은 ccxt 원형 ``[[ms, open, high, low, close, volume], ...]`` 오름차순.
    현재가·호가와 **같은 공개 엔드포인트**라 키가 필요 없다.
    """
    c = _client(exchange_id, default_type)
    if c is None:
        return None
    try:
        rows = await c.fetch_ohlcv(symbol, timeframe, limit=limit)
    except Exception as e:  # noqa: BLE001
        logger.debug("[public_market] 일봉 조회 실패 %s %s: %s", exchange_id, symbol, e)
        return None
    return rows or None


async def close_all() -> None:
    """공개 클라이언트 정리(테스트·종료 훅용)."""
    for c in list(_public_clients.values()):
        try:
            await c.close()
        except Exception:  # noqa: BLE001
            pass
    _public_clients.clear()
