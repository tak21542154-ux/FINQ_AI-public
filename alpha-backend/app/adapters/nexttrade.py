"""
넥스트레이드(NEXTRADE / NXT) 어댑터
====================================
한국 최초 ATS(대체거래소) — KRX 옆에서 병행 운영
운영시간: 프리마켓 08:00, 메인 09:00~15:20, 애프터마켓 15:40~20:00

구현 방식:
  - 직접 API 없음 → 기존 증권사 어댑터(키움/한투 등)를 래핑
  - NXT 전용 기능만 레이어로 추가:
      * 연장 거래 시간 판단
      * 중간가호가(MID_PRICE)
      * 스톱지정가호가(STOP_LIMIT) — 소프트웨어 구현
      * 시장 타입 감지 (PRE / MAIN / AFTER / CLOSED)

NOTE: alpha-backend 독립 버전 — trading-engine의 base 모듈 불필요.
      내부 타입 정의 포함.
"""
from __future__ import annotations

import asyncio
import datetime
import logging
import math
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from enum import Enum
from typing import Callable, Dict, List, Optional

logger = logging.getLogger(__name__)


# ── 공통 기반 타입 (로컬 정의 — trading-engine base 불필요) ──────────────────

@dataclass
class OrderRequest:
    symbol: str = ""
    side: str = ""          # "buy" | "sell"
    quantity: int = 0
    price: float = 0.0
    order_type: str = "limit"


@dataclass
class OrderResponse:
    success: bool = False
    order_id: str = ""
    message: str = ""


@dataclass
class OrderStatus:
    order_id: str = ""
    symbol: str = ""
    side: str = ""
    status: str = ""        # "pending" | "filled" | "partial" | "cancelled"
    quantity: int = 0
    price: float = 0.0
    message: str = ""


@dataclass
class Position:
    symbol: str = ""
    symbol_name: str = ""
    quantity: int = 0
    available_quantity: int = 0
    avg_purchase_price: float = 0.0
    current_price: float = 0.0
    purchase_amount: float = 0.0
    evaluation_amount: float = 0.0
    unrealized_pnl: float = 0.0
    unrealized_pnl_rate: float = 0.0


@dataclass
class Balance:
    total_asset: float = 0.0
    stock_value: float = 0.0
    available_cash: float = 0.0
    deposit: float = 0.0
    positions: List[Position] = field(default_factory=list)


@dataclass
class PriceData:
    current_price: float = 0.0
    change: float = 0.0
    change_rate: float = 0.0
    volume: int = 0


@dataclass
class OrderBookEntry:
    price: float = 0.0
    quantity: int = 0


@dataclass
class OrderBook:
    asks: List[OrderBookEntry] = field(default_factory=list)
    bids: List[OrderBookEntry] = field(default_factory=list)


class BrokerAdapter(ABC):
    """기반 브로커 어댑터 추상 클래스"""
    broker_name: str = "base"

    @abstractmethod
    async def connect(self, credentials: dict) -> bool: ...

    @abstractmethod
    async def disconnect(self) -> bool: ...

    @abstractmethod
    def is_connected(self) -> bool: ...

    @abstractmethod
    async def get_access_token(self) -> str: ...

    @abstractmethod
    async def place_order(self, order: OrderRequest) -> OrderResponse: ...

    @abstractmethod
    async def cancel_order(self, order_id: str, symbol: str) -> bool: ...

    @abstractmethod
    async def get_order_status(self, order_id: str) -> OrderStatus: ...

    @abstractmethod
    async def get_balance(self) -> Balance: ...

    @abstractmethod
    async def get_price(self, symbol: str) -> PriceData: ...

    @abstractmethod
    async def get_orderbook(self, symbol: str) -> OrderBook: ...

    async def subscribe_realtime(self, symbol: str, callback: Callable) -> None:
        pass

    async def unsubscribe_realtime(self, symbol: str) -> None:
        pass


# ── 열거형 ──────────────────────────────────────────────────────────────────

class NXTMarket(str, Enum):
    """넥스트레이드 시장 구분"""
    PRE_MARKET   = "pre"     # 프리마켓   08:00 ~ 08:50
    MAIN_MARKET  = "main"    # 메인마켓   09:00 ~ 15:20
    AFTER_MARKET = "after"   # 애프터마켓 15:40 ~ 20:00
    CLOSED       = "closed"  # 거래 불가

    @classmethod
    def from_now(cls, tz: str = "Asia/Seoul") -> "NXTMarket":
        """현재 시각 기준으로 NXT 시장 타입 반환"""
        try:
            import zoneinfo
            now = datetime.datetime.now(tz=zoneinfo.ZoneInfo(tz))
        except ImportError:
            now = datetime.datetime.now()
        h, m = now.hour, now.minute
        t = h * 60 + m

        if 8 * 60 <= t < 8 * 60 + 50:
            return cls.PRE_MARKET
        if 9 * 60 <= t <= 15 * 60 + 20:
            return cls.MAIN_MARKET
        if 15 * 60 + 40 <= t < 20 * 60:
            return cls.AFTER_MARKET
        return cls.CLOSED


class NXTOrderType(str, Enum):
    MARKET     = "market"      # 시장가
    LIMIT      = "limit"       # 지정가 (기본)
    MID_PRICE  = "mid_price"   # 중간가호가 ← NXT 전용
    STOP_LIMIT = "stop_limit"  # 스톱지정가 ← NXT 전용 (소프트웨어)


# ── 스톱주문 데이터 ──────────────────────────────────────────────────────────

@dataclass
class StopOrder:
    """스톱지정가 주문 (소프트웨어 구현)"""
    stop_id: str
    symbol: str
    qty: int
    stop_price: float      # 트리거 가격
    limit_price: float     # 실제 체결 지정가
    is_buy: bool
    created_at: datetime.datetime = field(default_factory=datetime.datetime.now)


# ── 넥스트레이드 어댑터 ──────────────────────────────────────────────────────

class NextTradeAdapter(BrokerAdapter):
    """
    넥스트레이드 래퍼 어댑터

    사용법::
        from app.adapters.nexttrade import NextTradeAdapter, NXTOrderType

        kiwoom = KiwoomAdapter()
        nxt = NextTradeAdapter(underlying=kiwoom)
        await nxt.connect(credentials)

        # 중간가호가 매수
        await nxt.place_nxt_order(symbol="005930", qty=10,
                                   order_type=NXTOrderType.MID_PRICE, is_buy=True)

        # 스톱 손절 (15,000원 이하 → 14,900원 지정 매도)
        stop_id = await nxt.place_stop_order("005930", qty=10,
                                              stop_price=15000, limit_price=14900,
                                              is_buy=False)
    """

    broker_name = "nexttrade"

    def __init__(
        self,
        underlying: BrokerAdapter,
        poll_interval: float = 1.0,      # 스톱 모니터링 주기(초)
    ):
        self._broker = underlying
        self._poll_interval = poll_interval
        self._stop_orders: Dict[str, StopOrder] = {}
        self._monitor_task: Optional[asyncio.Task] = None
        self._connected = False
        logger.info("[NXT] NextTradeAdapter 초기화 — 기반 브로커: %s", underlying.broker_name)

    # ─────────────────────────────────────────────────────────────────────────
    # BrokerAdapter 필수 구현
    # ─────────────────────────────────────────────────────────────────────────

    async def connect(self, credentials: dict) -> bool:
        result = await self._broker.connect(credentials)
        if result:
            self._connected = True
            self._monitor_task = asyncio.create_task(self._stop_monitor_loop())
            logger.info("[NXT] 연결 완료 (%s 기반)", self._broker.broker_name)
        return result

    async def disconnect(self) -> bool:
        self._connected = False
        if self._monitor_task and not self._monitor_task.done():
            self._monitor_task.cancel()
            try:
                await self._monitor_task
            except asyncio.CancelledError:
                pass
        return await self._broker.disconnect()

    def is_connected(self) -> bool:
        return self._connected and self._broker.is_connected()

    async def get_access_token(self) -> str:
        return await self._broker.get_access_token()

    async def place_order(self, order: OrderRequest) -> OrderResponse:
        """일반 주문 위임 (기본 limit/market)"""
        return await self._broker.place_order(order)

    async def cancel_order(self, order_id: str, symbol: str) -> bool:
        """스톱주문 또는 일반 주문 취소"""
        if order_id in self._stop_orders:
            del self._stop_orders[order_id]
            logger.info("[NXT] 스톱주문 취소: %s", order_id)
            return True
        return await self._broker.cancel_order(order_id, symbol)

    async def get_order_status(self, order_id: str) -> OrderStatus:
        if order_id in self._stop_orders:
            so = self._stop_orders[order_id]
            return OrderStatus(
                order_id=order_id,
                symbol=so.symbol,
                side="buy" if so.is_buy else "sell",
                status="pending",
                quantity=so.qty,
                price=so.stop_price,
                message="NXT 스톱주문 대기 중",
            )
        return await self._broker.get_order_status(order_id)

    async def get_balance(self) -> Balance:
        bal = await self._broker.get_balance()
        logger.debug("[NXT] 잔고 조회 — 시장: %s", NXTMarket.from_now().value)
        return bal

    async def get_price(self, symbol: str) -> PriceData:
        return await self._broker.get_price(symbol)

    async def get_orderbook(self, symbol: str) -> OrderBook:
        return await self._broker.get_orderbook(symbol)

    async def subscribe_realtime(
        self,
        symbol: str,
        callback: Callable[[dict], None],
    ) -> None:
        await self._broker.subscribe_realtime(symbol, callback)

    async def unsubscribe_realtime(self, symbol: str) -> None:
        await self._broker.unsubscribe_realtime(symbol)

    # ─────────────────────────────────────────────────────────────────────────
    # NXT 전용 공개 메서드
    # ─────────────────────────────────────────────────────────────────────────

    def get_market_status(self) -> dict:
        """현재 NXT 시장 상태 반환"""
        market = NXTMarket.from_now()
        return {
            "market": market.value,
            "active": market != NXTMarket.CLOSED,
            "is_extended": market in (NXTMarket.PRE_MARKET, NXTMarket.AFTER_MARKET),
            "description": {
                NXTMarket.PRE_MARKET:   "프리마켓 (08:00~08:50)",
                NXTMarket.MAIN_MARKET:  "메인마켓 (09:00~15:20)",
                NXTMarket.AFTER_MARKET: "애프터마켓 (15:40~20:00)",
                NXTMarket.CLOSED:       "거래 불가",
            }[market],
        }

    async def place_nxt_order(
        self,
        symbol: str,
        qty: int,
        order_type: NXTOrderType = NXTOrderType.LIMIT,
        price: float = 0.0,
        is_buy: bool = True,
    ) -> OrderResponse:
        """
        NXT 주문 — order_type에 따라 자동 분기

        Args:
            symbol: 종목코드
            qty: 수량
            order_type: LIMIT / MARKET / MID_PRICE / STOP_LIMIT
            price: 지정가 (LIMIT/STOP_LIMIT 사용 시)
            is_buy: True=매수, False=매도
        """
        market = NXTMarket.from_now()
        if market == NXTMarket.CLOSED:
            return OrderResponse(success=False, message="현재 NXT 거래 불가 시간입니다")

        if order_type == NXTOrderType.MID_PRICE:
            return await self._place_mid_price_order(symbol, qty, is_buy)

        if order_type == NXTOrderType.STOP_LIMIT:
            raise ValueError("STOP_LIMIT은 place_stop_order()를 사용하세요")

        order = OrderRequest(
            symbol=symbol,
            side="buy" if is_buy else "sell",
            quantity=qty,
            price=price,
            order_type=order_type.value,
        )
        return await self._broker.place_order(order)

    async def place_stop_order(
        self,
        symbol: str,
        qty: int,
        stop_price: float,
        limit_price: float,
        is_buy: bool = False,       # 기본값: 손절 매도
    ) -> str:
        """
        스톱지정가호가 등록 (소프트웨어 에뮬레이션)

        현재가가 stop_price에 도달하면 limit_price로 주문 실행.
        손절 자동화에 활용.

        Returns:
            stop_id (취소 시 사용)
        """
        ts = datetime.datetime.now().strftime("%H%M%S%f")[:12]
        stop_id = f"STOP_{symbol}_{ts}"
        so = StopOrder(
            stop_id=stop_id,
            symbol=symbol,
            qty=qty,
            stop_price=stop_price,
            limit_price=limit_price,
            is_buy=is_buy,
        )
        self._stop_orders[stop_id] = so
        logger.info(
            "[NXT] 스톱주문 등록: %s %s %d주 — 트리거:%.0f → 지정:%.0f",
            "매수" if is_buy else "매도", symbol, qty, stop_price, limit_price,
        )
        return stop_id

    def list_stop_orders(self) -> list:
        """등록된 스톱주문 목록"""
        return [
            {
                "stop_id": so.stop_id,
                "symbol": so.symbol,
                "side": "buy" if so.is_buy else "sell",
                "qty": so.qty,
                "stop_price": so.stop_price,
                "limit_price": so.limit_price,
                "created_at": so.created_at.isoformat(),
            }
            for so in self._stop_orders.values()
        ]

    # ─────────────────────────────────────────────────────────────────────────
    # 내부 메서드
    # ─────────────────────────────────────────────────────────────────────────

    async def _place_mid_price_order(
        self, symbol: str, qty: int, is_buy: bool
    ) -> OrderResponse:
        """중간가호가: (최우선매도호가 + 최우선매수호가) / 2"""
        try:
            ob = await self._broker.get_orderbook(symbol)
            if not ob.asks or not ob.bids:
                return OrderResponse(success=False, message="호가 데이터 없음")
            mid_price = (ob.asks[0].price + ob.bids[0].price) / 2
            mid_price = self._round_to_tick(mid_price)
            order = OrderRequest(
                symbol=symbol,
                side="buy" if is_buy else "sell",
                quantity=qty,
                price=mid_price,
                order_type="limit",
            )
            logger.info("[NXT] 중간가호가 %s %d주 @ %.0f", symbol, qty, mid_price)
            return await self._broker.place_order(order)
        except Exception as e:
            logger.error("[NXT] 중간가호가 오류: %s", e)
            return OrderResponse(success=False, message=str(e))

    async def _stop_monitor_loop(self):
        """스톱주문 가격 모니터링 루프"""
        logger.info("[NXT] 스톱주문 모니터 시작 (주기: %.1fs)", self._poll_interval)
        while self._connected:
            if self._stop_orders:
                triggered = []
                for stop_id, so in list(self._stop_orders.items()):
                    try:
                        price_data = await self._broker.get_price(so.symbol)
                        cur = price_data.current_price
                        if so.is_buy and cur >= so.stop_price:
                            triggered.append((stop_id, so, cur))
                        elif not so.is_buy and cur <= so.stop_price:
                            triggered.append((stop_id, so, cur))
                    except Exception as e:
                        logger.warning("[NXT] 가격 조회 실패 %s: %s", so.symbol, e)

                for stop_id, so, cur in triggered:
                    logger.info(
                        "[NXT] 🔔 스톱 트리거! %s 현재가=%.0f 트리거=%.0f → %s 주문",
                        so.symbol, cur, so.stop_price, "매수" if so.is_buy else "매도"
                    )
                    order = OrderRequest(
                        symbol=so.symbol,
                        side="buy" if so.is_buy else "sell",
                        quantity=so.qty,
                        price=so.limit_price,
                        order_type="limit",
                    )
                    result = await self._broker.place_order(order)
                    if result.success:
                        del self._stop_orders[stop_id]
                        logger.info("[NXT] 스톱주문 체결 성공: %s", stop_id)
                    else:
                        logger.error("[NXT] 스톱주문 체결 실패: %s — %s", stop_id, result.message)

            await asyncio.sleep(self._poll_interval)

    @staticmethod
    def _round_to_tick(price: float) -> float:
        """한국 주식 호가 단위에 맞춰 반올림"""
        if price < 1_000:
            unit = 1
        elif price < 5_000:
            unit = 5
        elif price < 10_000:
            unit = 10
        elif price < 50_000:
            unit = 50
        elif price < 100_000:
            unit = 100
        elif price < 500_000:
            unit = 500
        else:
            unit = 1_000
        return math.floor(price / unit + 0.5) * unit
