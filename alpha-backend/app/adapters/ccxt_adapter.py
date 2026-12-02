"""CCXT 기반 통합 어댑터 — 탭비트/바이비트/바이낸스/OKX 선물 지원"""
from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

try:
    import ccxt.async_support as ccxt_async
    CCXT_AVAILABLE = True
except ImportError:
    CCXT_AVAILABLE = False

from app.adapters.public_market import (  # noqa: E402
    public_orderbook,
    public_ticker,
    public_tickers,
)

logger = logging.getLogger(__name__)

# ── Mock 데이터 (API 키 없거나 CCXT 없을 때 fallback) ────────────────────────
# ★MOCK_TICKER 제거 (2026-08-17)★
#   API 키가 없을 때 시세를 하드코딩 상수로 지어내던 표였다. 갱신되지 않아
#   시간이 갈수록 실제와 벌어지는데도 고객 화면에는 비트코인 실시세로 보였다.
#   지금은 거래소 **공개 API**(키 불필요)로 실시세를 받는다 — app/adapters/public_market.py
#   모의투자는 '주문이 밖으로 안 나가는 것'이지 '시장이 가짜인 것'이 아니다.
#: 모의 계좌의 초기 포지션 — **비어 있다.**
#: 예전에는 여기에 "BTC 롱 0.01계약, 평가손익 +$14.32" 가 박혀 있어서,
#: 사용자가 **연 적도 없는 포지션이 수익 중인 것처럼** 보였다(§178).
#: 포지션은 사용자가 실제로 진입했을 때만 생겨야 한다.
MOCK_POSITIONS: List[Dict[str, Any]] = []

MOCK_BALANCE: Dict[str, Any] = {
    "USDT": {"free": 4823.45, "used": 176.55, "total": 5000.0},
    "total": {"USDT": 5000.0},
}


class CCXTAdapter:
    """CCXT 기반 통합 어댑터 — 탭비트/바이비트/바이낸스/OKX 지원

    API 키가 없거나 CCXT 미설치 시 Mock 데이터로 동작.
    """

    SUPPORTED_EXCHANGES = {
        "tapbit": "tapbit",
        "bybit": "bybit",
        "binance": "binance",
        "binance_futures": "binance",  # UI 별칭 → ccxt id 매핑 (2026-07)
        "okx": "okx",
    }

    def __init__(
        self,
        exchange_id: str = "tapbit",
        api_key: str = "",
        secret: str = "",
        passphrase: str = "",
        is_mock: Optional[bool] = None,
    ) -> None:
        """is_mock 3-상태 (2026-07 실매매 안전화):
          - None  (레거시): 키 없으면 인메모리 mock — 기존 테스트/공개시세 경로 호환.
          - True  (모의 인스턴스): 키 있으면 거래소 testnet(sandbox), 불가하면 인메모리 mock.
                   어떤 경우에도 실서버 주문이 나가지 않는다.
          - False (실전 인스턴스): 엄격 모드 — ccxt 미설치/미지원 거래소/키 누락이면
                   즉시 예외. 조용한 mock 폴백으로 '가짜 체결'이 기록되는 사고 차단.
        """
        # UI 별칭(binance_futures 등) → 실제 ccxt id 정규화
        self.exchange_id = self.SUPPORTED_EXCHANGES.get(exchange_id, exchange_id)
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
            # 실전: 조용한 폴백 금지 — 문제는 생성 시점에 표면화
            if not CCXT_AVAILABLE:
                raise RuntimeError("ccxt 미설치 — 선물 실거래 불가")
            if not hasattr(ccxt_async, self.exchange_id):
                raise ValueError(f"ccxt 미지원 거래소: {exchange_id} (실거래 불가)")
            if not api_key:
                raise ValueError(f"{exchange_id} 실거래 모드에 API 키 누락")

        if CCXT_AVAILABLE and api_key and hasattr(ccxt_async, self.exchange_id):
            exchange_class = getattr(ccxt_async, self.exchange_id)
            config: Dict[str, Any] = {
                "apiKey": api_key,
                "secret": secret,
                "enableRateLimit": True,
                "options": {"defaultType": "future"},
            }
            if passphrase:
                config["password"] = passphrase
            self.exchange = exchange_class(config)
            self._mock = False
            if is_mock is True:
                # 모의 인스턴스 + 키 존재 → testnet 시도. 미지원이면 인메모리 mock 으로
                # 강등(실서버 주문 원천 차단).
                try:
                    self.exchange.set_sandbox_mode(True)
                    self.is_sandbox = True
                    logger.info(f"CCXTAdapter sandbox(testnet) 활성: {self.exchange_id}")
                except Exception as e:
                    logger.warning(
                        f"CCXTAdapter {self.exchange_id} sandbox 미지원({e}) — "
                        f"모의 인스턴스는 인메모리 mock 으로 동작")
                    self.exchange = None
                    self._mock = True
                    self.is_sandbox = False
            else:
                logger.info(f"CCXTAdapter initialized: {self.exchange_id}")
        elif CCXT_AVAILABLE and api_key:
            # 미지원 거래소 + 레거시/모의 → 인메모리 mock (실전은 위에서 이미 raise)
            logger.warning(f"Exchange not found in CCXT: {exchange_id}. Using mock.")
            self._mock = True
        else:
            logger.info(f"CCXTAdapter running in mock mode for: {self.exchange_id}")

    async def close(self) -> None:
        if self.exchange:
            try:
                await self.exchange.close()
            except Exception:
                pass

    # ── 잔고 ──────────────────────────────────────────────────────────

    async def get_balance(self) -> Dict[str, Any]:
        if self._mock:
            return MOCK_BALANCE
        # 실거래 모드: API 실패 시 가짜 잔고(MOCK_BALANCE) 반환 금지 — 예외 전파(정직한 실패)
        try:
            return await self.exchange.fetch_balance({"type": "future"})
        except Exception as e:
            logger.error(f"get_balance error: {e}")
            raise

    # ── 시세 ──────────────────────────────────────────────────────────

    async def get_ticker(self, symbol: str) -> Dict[str, Any]:
        if self._mock:
            # ★모의여도 시세는 실데이터★ 거래소 공개 API 는 키 없이 현재가를 준다.
            #   예전에는 MOCK_TICKER(하드코딩 상수)를 돌려줘, 고객 화면에 갱신되지
            #   않는 숫자가 비트코인 실시세처럼 표시됐다(§178).
            t = await public_ticker(self.exchange_id, symbol, "future")
            if t:
                return t
            raise RuntimeError(f"{symbol} 시세를 가져오지 못했습니다 (공개 API 응답 없음)")
        # 실거래 모드: 실패 시 가짜 시세(MOCK_TICKER) 반환 금지 — 예외 전파
        try:
            return await self.exchange.fetch_ticker(symbol)
        except Exception as e:
            logger.error(f"get_ticker error: {e}")
            raise

    async def get_tickers(self, symbols: Optional[List[str]] = None) -> Dict[str, Any]:
        if self._mock:
            t = await public_tickers(self.exchange_id, symbols, "future")
            if t is not None:
                return t
            raise RuntimeError("시세를 가져오지 못했습니다 (공개 API 응답 없음)")
        # 실거래 모드: 실패 시 가짜 시세 반환 금지 — 예외 전파
        try:
            return await self.exchange.fetch_tickers(symbols)
        except Exception as e:
            logger.error(f"get_tickers error: {e}")
            raise

    # ── 호가창 ────────────────────────────────────────────────────────

    async def get_orderbook(self, symbol: str, limit: int = 20) -> Dict[str, Any]:
        if self._mock:
            # ★가짜 호가 생성 금지★ 예전에는 price ± i*5 로 호가창을 그려냈다.
            #   실호가를 못 받으면 **빈 호가**를 돌려주고 화면이 그 사실을 말해야 한다.
            ob = await public_orderbook(self.exchange_id, symbol, limit, "future")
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

    # ── 주문 ──────────────────────────────────────────────────────────

    async def create_order(
        self,
        symbol: str,
        side: str,          # "buy" | "sell"
        amount: float,
        price: Optional[float] = None,
        order_type: str = "limit",
        params: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        if self._mock:
            return {
                "id": "mock-order-001",
                "symbol": symbol,
                "side": side,
                "type": order_type,
                "amount": amount,
                "price": price,
                "status": "open",
                "mock": True,
            }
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

    # ── 미체결 주문 (READ-ONLY) ───────────────────────────────────────

    async def get_orders(self, symbol: Optional[str] = None) -> List[Dict[str, Any]]:
        """거래소에 «걸려 있는» 주문 목록(ccxt 통합 dict). 주문·취소 0줄.

        ★왜 냈나(2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ²)★ `GET /api/instances/{id}/open-orders`
        는 이 메서드가 «없다»는 이유로 글로벌 선물(`futures`) 계좌에
        `unsupported_asset_class` 를 돌려주고 있었다. 고객은 탭비트·바이비트·
        바이낸스·OKX 선물 지정가를 걸어 놓고도 이 제품 안에서 그것을 볼 길이
        0곳이었다 — 거래소 앱을 따로 열어 대조해야 했다.

        ★이름을 `get_orders` 로 맞춘 이유★ 현물 어댑터(`SpotCCXTAdapter.get_orders`)
        와 **같은 이름**이라 라우트가 갈래를 나누지 않고 한 벌로 부른다.

        ★실패를 `[]` 로 뭉개지 않는다(§178)★ 「물어봤고 걸린 주문이 없다」와
        「물어보지 못했다」는 다른 말이다. 예외를 삼켜 빈 목록을 주면 거래소에
        걸려 있는 주문을 고객이 **없는 것으로** 읽고, 그대로 한 번 더 내면
        실자금 이중주문이다. 그래서 그대로 올린다 — 라우트가 `items: null` 과
        사유(`error: …`)로 적는다.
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

    # ── 선물 전용 ─────────────────────────────────────────────────────

    async def get_positions(self, symbols: Optional[List[str]] = None) -> List[Dict[str, Any]]:
        if self._mock:
            return MOCK_POSITIONS
        # 실거래 모드: 실패 시 가짜 포지션(MOCK_POSITIONS) 반환 금지 — 예외 전파
        try:
            raw = await self.exchange.fetch_positions(symbols)
            # 수량이 0인 포지션 제거
            return [p for p in raw if float(p.get("contracts", 0) or 0) != 0]
        except Exception as e:
            logger.error(f"get_positions error: {e}")
            raise

    async def set_leverage(self, symbol: str, leverage: int) -> Dict[str, Any]:
        if self._mock:
            return {"symbol": symbol, "leverage": leverage, "mock": True}
        try:
            return await self.exchange.set_leverage(leverage, symbol)
        except Exception as e:
            logger.error(f"set_leverage error: {e}")
            raise

    async def futures_order(
        self,
        symbol: str,
        side: str,               # "buy" | "sell"
        amount: float,
        take_profit: Optional[float] = None,
        stop_loss: Optional[float] = None,
        order_type: str = "market",
    ) -> Dict[str, Any]:
        """선물 진입 주문(시장가) + TP/SL 부착.

        선물 전략 엔진의 실거래 경로에서 호출. mock 모드에서는 가짜 체결을
        기록하지 않고 mock 플래그가 포함된 주문 딕셔너리를 반환한다(정직 원칙).
        """
        params: Dict[str, Any] = {}
        if take_profit is not None:
            params["takeProfitPrice"] = take_profit
        if stop_loss is not None:
            params["stopLossPrice"] = stop_loss
        return await self.create_order(
            symbol, side, amount,
            order_type=order_type,
            params=params,
        )

    async def get_funding_rate(self, symbol: str) -> Dict[str, Any]:
        if self._mock:
            # 펀딩비도 공개 시세에서 온다 — 임의값(0.0001)을 지어내지 않는다.
            t = await public_ticker(self.exchange_id, symbol, "future")
            if t and t.get("fundingRate") is not None:
                return {
                    "symbol": symbol,
                    "fundingRate": t.get("fundingRate"),
                    "fundingDatetime": t.get("datetime"),
                    "mock": True,
                }
            # 못 받으면 **None** — 0.0001 같은 그럴듯한 숫자로 메우면 손익 계산이 거짓이 된다.
            return {
                "symbol": symbol,
                "fundingRate": None,
                "fundingDatetime": None,
                "mock": True,
                "reason": "펀딩비를 가져오지 못했습니다.",
            }
        # 실거래 모드: 실패 시 임의 펀딩비 반환 금지 — 예외 전파
        try:
            return await self.exchange.fetch_funding_rate(symbol)
        except Exception as e:
            logger.error(f"get_funding_rate error: {e}")
            raise

    async def close_position(self, symbol: str, side: str) -> Dict[str, Any]:
        """포지션 청산 — 반대 방향 시장가 주문"""
        if self._mock:
            return {"symbol": symbol, "side": side, "status": "closed", "mock": True}
        try:
            # 현재 포지션 조회
            positions = await self.get_positions([symbol])
            pos = next((p for p in positions if p.get("symbol") == symbol), None)
            contracts = float(pos.get("contracts", 0) if pos else 0)
            if not pos or contracts == 0:
                return {"symbol": symbol, "message": "no open position"}

            close_side = "sell" if side.lower() == "long" else "buy"
            amount = abs(contracts)
            return await self.create_order(
                symbol, close_side, amount,
                order_type="market",
                params={"reduceOnly": True},
            )
        except Exception as e:
            logger.error(f"close_position error: {e}")
            raise

    async def get_mark_price(self, symbol: str) -> Dict[str, Any]:
        ticker = await self.get_ticker(symbol)
        return {
            "symbol": symbol,
            "markPrice": ticker.get("markPrice") or ticker.get("last", 0),
            "indexPrice": ticker.get("indexPrice") or ticker.get("last", 0),
        }
