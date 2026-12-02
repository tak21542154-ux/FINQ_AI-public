"""코인 현물(SPOT) 어댑터 — ccxt spot 모드 (v10.2 — 2026-05-13)

기존 CCXTAdapter 는 `defaultType: "future"` (선물).
이 어댑터는 `defaultType: "spot"` 으로 동일 ccxt id (binance/bybit/okx/coinbase)
에서 현물 매매. UnifiedRegistry 가 asset_class="spot" 시 자동 라우팅.

KRX/한국 거래소와 분리 — global 거래소 통일 인터페이스로 미국/유럽 거주자 대응.
"""
from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

try:
    import ccxt.async_support as ccxt_async  # type: ignore
    CCXT_AVAILABLE = True
except ImportError:
    CCXT_AVAILABLE = False
    ccxt_async = None  # type: ignore

from app.adapters.public_market import (  # noqa: E402
    public_orderbook,
    public_ticker,
    public_tickers,
)

logger = logging.getLogger(__name__)


# ★MOCK_TICKER 제거 (2026-08-17)★
#   API 키가 없을 때 시세를 하드코딩 3종목(BTC 67,500 / ETH 3,450 / SOL 152.7)으로
#   지어내던 표였다. 갱신되지 않아 시간이 갈수록 실제와 벌어지는데도 고객 화면에는
#   실시세로 보였다. 지금은 거래소 **공개 API**(키 불필요)로 받는다.
#   → app/adapters/public_market.py

#: 모의 계좌 초기 잔고. 시드 자금 자체는 모의투자의 정상 요소다
#: (실제 계좌처럼 매매하면 이 값이 움직여야 한다는 점이 중요하다).
MOCK_BALANCE = {
    "USDT": {"free": 10_000.0, "used": 0.0, "total": 10_000.0},
    "BTC": {"free": 0.05, "used": 0.0, "total": 0.05},
}


class SpotCCXTAdapter:
    """글로벌 거래소 현물 — ccxt spot 모드."""

    SUPPORTED = {"binance", "bybit", "okx", "coinbase", "kraken", "kucoin"}

    def __init__(
        self,
        exchange_id: str = "binance",
        api_key: str = "",
        secret: str = "",
        passphrase: str = "",
        is_mock: Optional[bool] = None,
    ) -> None:
        """is_mock 3-상태 (2026-07 실매매 안전화 — ccxt_adapter 와 동일 정책):
          None=레거시(키 없으면 mock) / True=testnet 또는 인메모리 mock / False=엄격 실전.
        """
        self.exchange_id = exchange_id
        self.is_mock = is_mock
        self.exchange: Any = None
        self._mock = not CCXT_AVAILABLE or not api_key
        #: ★«sandbox(testnet) 로 실제로 붙었는가» — 값으로 낸다(2026-09-18)★
        #:   `is_mock`(=모의 인스턴스인가)·`_mock`(=인메모리 흉내인가) 둘 중 어느
        #:   것도 이 사실을 말해 주지 못한다. 모의 인스턴스에 키가 있고 거래소가
        #:   sandbox 를 지원하면 주문은 **testnet 에 진짜로 걸린다** — 그 계좌의
        #:   미체결을 「모의라 없다」고 답하면 걸린 주문을 없는 것으로 읽는다(§178).
        #:   `set_sandbox_mode(True)` 가 **예외 없이 끝난 회에만** True 다.
        self.is_sandbox: bool = False

        if is_mock is False:
            # 실전: 조용한 폴백 금지
            if not CCXT_AVAILABLE:
                raise RuntimeError("ccxt 미설치 — 현물 실거래 불가")
            if not hasattr(ccxt_async, exchange_id):
                raise ValueError(f"ccxt 미지원 거래소: {exchange_id} (실거래 불가)")
            if not api_key:
                raise ValueError(f"{exchange_id} 실거래 모드에 API 키 누락")

        if CCXT_AVAILABLE and api_key and hasattr(ccxt_async, exchange_id):
            exchange_class = getattr(ccxt_async, exchange_id)
            config: Dict[str, Any] = {
                "apiKey": api_key,
                "secret": secret,
                "enableRateLimit": True,
                "options": {"defaultType": "spot"},
            }
            if passphrase:
                config["password"] = passphrase
            self.exchange = exchange_class(config)
            self._mock = False
            if is_mock is True:
                try:
                    self.exchange.set_sandbox_mode(True)
                    self.is_sandbox = True
                    logger.info(f"SpotCCXTAdapter sandbox(testnet) 활성: {exchange_id}")
                except Exception as e:
                    logger.warning(
                        f"SpotCCXTAdapter {exchange_id} sandbox 미지원({e}) — "
                        f"모의 인스턴스는 인메모리 mock 으로 동작")
                    self.exchange = None
                    self._mock = True
                    self.is_sandbox = False
            else:
                logger.info(f"SpotCCXTAdapter initialized: {exchange_id} (spot)")
        elif CCXT_AVAILABLE and api_key:
            logger.warning(f"Exchange not found in CCXT: {exchange_id}. Using mock.")
            self._mock = True
        else:
            logger.info(f"SpotCCXTAdapter running in mock mode for: {exchange_id}")

    async def close(self) -> None:
        if self.exchange:
            try:
                await self.exchange.close()
            except Exception:
                pass

    # ── 잔고 ───────────────────────────────────────────────────────────────
    async def get_balance(self) -> Dict[str, Any]:
        if self._mock:
            return MOCK_BALANCE
        # 실거래 모드: 실패 시 가짜 잔고(MOCK_BALANCE) 반환 금지 — 예외 전파.
        # (percent_balance 사이징이 가짜 1만 USDT 기준으로 실주문 내는 사고 차단)
        try:
            return await self.exchange.fetch_balance({"type": "spot"})
        except Exception as e:
            logger.error(f"get_balance error: {e}")
            raise

    # ── 시세 ───────────────────────────────────────────────────────────────
    async def get_ticker(self, symbol: str) -> Dict[str, Any]:
        if self._mock:
            # ★모의여도 시세는 실데이터★ 거래소 공개 API 는 키 없이 현재가를 준다.
            #   예전에는 MOCK_TICKER(하드코딩 3종목)를 돌려줘, 갱신되지 않는 숫자가
            #   고객 화면에 실시세처럼 표시됐다(§178).
            t = await public_ticker(self.exchange_id, symbol, "spot")
            if t:
                return t
            raise RuntimeError(f"{symbol} 시세를 가져오지 못했습니다 (공개 API 응답 없음)")
        # 실거래 모드: 실패 시 가짜 시세 반환 금지 — 예외 전파
        try:
            return await self.exchange.fetch_ticker(symbol)
        except Exception as e:
            logger.error(f"get_ticker error: {e}")
            raise

    async def get_tickers(self, symbols: Optional[List[str]] = None) -> Dict[str, Any]:
        if self._mock:
            t = await public_tickers(self.exchange_id, symbols, "spot")
            if t is not None:
                return t
            raise RuntimeError("시세를 가져오지 못했습니다 (공개 API 응답 없음)")
        # 실거래 모드: 실패 시 가짜 시세 반환 금지 — 예외 전파
        try:
            return await self.exchange.fetch_tickers(symbols)
        except Exception as e:
            logger.error(f"get_tickers error: {e}")
            raise

    async def get_orderbook(self, symbol: str, limit: int = 20) -> Dict[str, Any]:
        if self._mock:
            # ★가짜 호가 생성 금지★ 예전에는 price ± i*0.5 로 호가창을 그려냈다.
            ob = await public_orderbook(self.exchange_id, symbol, limit, "spot")
            if ob:
                return ob
            return {"symbol": symbol, "asks": [], "bids": [], "timestamp": None,
                    "available": False,
                    "reason": "실시간 호가를 가져오지 못했습니다."}
        try:
            return await self.exchange.fetch_order_book(symbol, limit)
        except Exception as e:
            logger.error(f"get_orderbook error: {e}")
            return {"symbol": symbol, "asks": [], "bids": [], "timestamp": None}

    # ── 주문 ───────────────────────────────────────────────────────────────
    async def _mock_fill_price(
        self, symbol: str, price: Optional[float]
    ) -> Optional[float]:
        """인메모리 모의 엔진이 **이 주문을 채운 단가**. 못 재면 ``None``.

        ★지어내지 않는다(§178)★
          · 지정가 — 엔진은 그 가격에 즉시 채운다(`status:"closed"`). 그러므로
            체결단가는 **요청한 그 수** 다. 옮겨 적는 것이 아니라 엔진이 쓴 수다.
          · 시장가 — 요청에 가격이 없다. 모의여도 시세는 실데이터이므로
            (`get_ticker` 와 **같은 공개 API**) 지금 시세로 채운다. 공개 API 가
            답하지 않으면 **모른다** — 0 으로 접으면 「0원에 체결」 이 된다.
        """
        if isinstance(price, (int, float)) and not isinstance(price, bool):
            p = float(price)
            if p > 0 and p == p and p not in (float("inf"), float("-inf")):
                return p
        try:
            t = await public_ticker(self.exchange_id, symbol, "spot")
        except Exception as e:  # noqa: BLE001
            logger.debug("[SpotMock] 체결단가 조회 실패 %s: %s", symbol, e)
            return None
        if not isinstance(t, dict):
            return None
        for key in ("last", "close"):
            raw = t.get(key)
            if isinstance(raw, bool) or not isinstance(raw, (int, float)):
                continue
            v = float(raw)
            if v > 0 and v == v and v not in (float("inf"), float("-inf")):
                return v
        logger.debug("[SpotMock] 공개 시세에 체결단가로 쓸 수 있는 값이 없다 %s", symbol)
        return None

    async def create_order(
        self,
        symbol: str,
        side: str,
        amount: float,
        price: Optional[float] = None,
        order_type: str = "limit",
        params: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """현물 주문 — 시장가 / 지정가."""
        if self._mock:
            out: Dict[str, Any] = {
                "id": f"mock-spot-{side}-{symbol}",
                "symbol": symbol,
                "side": side,
                "type": order_type,
                "amount": amount,
                "price": price,
                "status": "closed",
                "filled": amount,
                "mock": True,
            }
            # ★체결단가를 «재서» 적는다(2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹ᵃ²)★
            #   여태 이 답에는 체결단가가 **한 곳도** 없었다(`price` 는 «요청한
            #   지정가» 이고 시장가 회에는 0/None 이다). 그래서 «접수 즉시 체결»
            #   이라고 답해 놓고 「얼마에」 를 아무도 말하지 못했고, 호출부가
            #   `price` 를 그대로 단가로 옮겨 적어 **시장가 모의 현물 주문의 체결
            #   알림이 「가격 $0.00 · 금액 $0.00」 으로** 나갔다(§178).
            #   못 재면 키 자체를 넣지 않는다 — 0 은 «잰 값» 이 아니다.
            fill_px = await self._mock_fill_price(symbol, price)
            if fill_px is not None:
                out["average"] = fill_px
            return out
        try:
            return await self.exchange.create_order(
                symbol, order_type, side, amount, price, params or {}
            )
        except Exception as e:
            logger.error(f"create_order error: {e}")
            raise

    async def cancel_order(self, order_id: str, symbol: str) -> Dict[str, Any]:
        if self._mock:
            return {"id": order_id, "symbol": symbol, "status": "canceled", "mock": True}
        try:
            return await self.exchange.cancel_order(order_id, symbol)
        except Exception as e:
            logger.error(f"cancel_order error: {e}")
            raise

    async def get_orders(self, symbol: Optional[str] = None) -> List[Dict[str, Any]]:
        """거래소에 «걸려 있는» 주문 목록(ccxt 통합 dict). 주문·취소 0줄.

        ★실패를 `[]` 로 뭉개지 않는다(§178 · 2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ²ᶜ)★
        종전에는 `except` 안에서 `[]` 를 돌려줬다. 그 `[]` 는 화면에 그대로
        「걸린 주문이 없습니다」로 나간다 — 거래소 조회가 **실패한** 회에도
        그렇게 적혔다. 고객이 걸어 둔 지정가를 없는 것으로 읽고 같은 주문을
        한 번 더 내면 **실자금 이중주문**이다. 「물어봤고 없다」와 「물어보지
        못했다」는 다른 말이라, 그대로 올려 보내고 라우트가 `items: null` 과
        사유(`error: …`)로 적는다.

        ★선물 어댑터(`CCXTAdapter.get_orders`)와 같은 규칙 한 벌★ 같은 화면에
        뜨는 값이 자산군에 따라 다른 뜻을 가지면 그 화면을 읽을 수 없다.
        """
        if self._mock:
            # 모의 어댑터에는 거래소에 걸린 주문이 «잰 적 자체가 없다».
            # `[]` 로 답하면 재지 않은 사실을 말하는 것이라 올려 보낸다
            # (라우트는 부르기 전에 `_mock` 을 먼저 보고 `mock_adapter` 로 적는다).
            raise RuntimeError("mock 어댑터 — 거래소 미체결을 조회한 적이 없다")
        try:
            return await self.exchange.fetch_open_orders(symbol)
        except Exception as e:
            logger.error(f"get_orders error: {e}")
            raise
