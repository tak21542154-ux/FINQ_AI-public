"""코인 거래소 공통 인터페이스"""
import asyncio
import logging
from abc import ABC, abstractmethod
from typing import Optional, List, Callable, Dict
from dataclasses import dataclass, field


@dataclass
class CryptoBalance:
    currency: str = ""
    balance: float = 0.0          # 거래소가 준 원본 — ★거래소마다 뜻이 다르다★
    locked: float = 0.0           # 주문 중 묶인 수량
    avg_buy_price: float = 0.0    # 평균 매수가
    # 총 보유(= 가용 + 묶인). 어댑터가 채운다. None 이면 `balance` 가 이미 총 보유다.
    #
    # ★왜 필드를 따로 두나★ `balance` 의 뜻이 어댑터마다 갈려 있었다:
    #   · 코인원(`coinone_adapter.py`) — `available + limit` = 총 보유
    #   · 빗썸(`bithumb_adapter.py`)   — `total_{coin}`      = 총 보유
    #   · 업비트(`upbit_adapter.py`)   — `/v1/accounts` 의 `balance` 는 **주문가능**이고
    #     `locked` 는 그와 **별도**다(총 보유 = balance + locked). 업비트만 반대였다.
    #   그래서 업비트 고객이 지정가 주문을 걸어 두면 묶인 예수금·묶인 코인이 잔고
    #   화면에서 통째로 사라졌고, `available = balance - locked` 로 **두 번** 빠졌다.
    # `balance` 를 손보지 않는 이유: 매매 엔진(`coin_strategy_engine.py`)이 이 값을
    #   `available_krw`·`volume` 이라는 이름으로 **주문 금액·매도 수량**에 쓴다.
    #   거기서 뜻이 바뀌면 실자금 주문이 바뀐다 — 읽기 전용 화면만 고치려고 필드를
    #   더한다. 화면 쪽은 `total_holding()` 을 써라.
    total: Optional[float] = None


def total_holding(b: "CryptoBalance") -> float:
    """가용 + 묶인 = 총 보유. 어댑터가 `total` 을 안 채웠으면 `balance` 를 쓴다.

    잔고를 **보여 주는** 경로만 쓴다(주문 산정에 쓰지 마라 — 묶인 돈은 못 쓴다).
    """
    # ★숫자일 때만 인정한다★ 이 경로는 어댑터가 아닌 오브젝트(테스트 더미·목)도
    #   흘러든다. 숫자가 아닌 것을 float() 하면 조용히 엉뚱한 금액이 화면에 찍힌다
    #   (MagicMock 은 float() 이 1.0 이다) — 그건 §178 의 가짜 데이터다.
    t = getattr(b, "total", None)
    if isinstance(t, (int, float)) and not isinstance(t, bool):
        return float(t)
    return float(getattr(b, "balance", 0) or 0)


def available_amount(b: "CryptoBalance") -> float:
    """주문에 쓸 수 있는 양 = 총 보유 − 묶인. 주문 금액·매도 수량 산정은 이걸 쓴다.

    ★왜 (2026-11-06)★ 매매 엔진이 `balance` 를 «가용» 으로 읽었는데, 코인원·빗썸은
    `balance` 가 **총 보유**(묶인 포함)다. 그래서 미체결 주문이 걸린 고객은 매수 금액이
    묶인 돈까지 쳐서 커지고 거래소가 «잔고 부족» 으로 거절했다. 화면(`crypto.py`)은
    이미 `total_holding − locked` 로 계산한다 — 같은 규칙을 한 곳에 둔다.
    """
    locked = getattr(b, "locked", 0)
    if not isinstance(locked, (int, float)) or isinstance(locked, bool):
        locked = 0.0
    return max(0.0, total_holding(b) - float(locked or 0))


@dataclass
class CryptoTicker:
    market: str = ""              # e.g. "KRW-BTC"
    trade_price: float = 0.0      # 현재가
    opening_price: float = 0.0
    high_price: float = 0.0
    low_price: float = 0.0
    prev_closing_price: float = 0.0
    change_rate: float = 0.0      # 전일 대비 변화율
    acc_trade_volume_24h: float = 0.0
    acc_trade_price_24h: float = 0.0
    timestamp: int = 0


@dataclass
class OrderbookUnit:
    ask_price: float = 0.0
    bid_price: float = 0.0
    ask_size: float = 0.0
    bid_size: float = 0.0


@dataclass
class CryptoOrderbook:
    market: str = ""
    timestamp: int = 0
    total_ask_size: float = 0.0
    total_bid_size: float = 0.0
    orderbook_units: List[OrderbookUnit] = field(default_factory=list)


@dataclass
class CryptoOrderResult:
    success: bool = False
    order_id: str = ""
    market: str = ""
    side: str = ""                # "bid" | "ask"
    ord_type: str = ""            # "market" | "limit"
    price: float = 0.0
    volume: float = 0.0
    state: str = ""               # "wait" | "done" | "cancel"
    message: str = ""


@dataclass
class CryptoOpenOrder:
    order_id: str = ""
    market: str = ""
    side: str = ""
    ord_type: str = ""
    price: float = 0.0
    volume: float = 0.0
    remaining_volume: float = 0.0
    created_at: str = ""
    state: str = ""


class CryptoExchangeAdapter(ABC):
    """코인 거래소 API 어댑터 공통 인터페이스"""

    # ── 연결 ──────────────────────────────────────────────────────────
    @abstractmethod
    async def connect(self, access_key: str, secret_key: str) -> bool:
        """거래소 API 연결 및 인증 초기화"""

    @abstractmethod
    async def disconnect(self) -> None:
        """연결 해제 및 WebSocket 종료"""

    # ── 시세 조회 ─────────────────────────────────────────────────────
    @abstractmethod
    async def get_ticker(self, market: str) -> CryptoTicker:
        """현재가 조회 (e.g. market="KRW-BTC")"""

    async def get_tickers(self, markets: List[str]) -> Dict[str, CryptoTicker]:
        """여러 종목의 현재가를 **한 번에** 조회. 키는 넘긴 `market` 문자열 그대로.

        ★왜 이 메서드가 있나(2026-09-11 실측)★ 목록 시세(`/api/crypto/tickers`)는
        종목 수만큼 `get_ticker` 를 동시에 불렀다. 빗썸 공개 API 실측 —
        8종을 따로 부르면 **8요청 · 1.25초**, 전체 한 번(`/public/ticker/ALL_KRW`)이면
        **1요청 · 0.21초**였다. 5초마다 도는 폴링이라 고객 한 명이 1분에 빗썸을
        96번 두드리고 있었고, 그중 하나만 실패해도 그 종목만 바에서 조용히 빠졌다.
        ★기본 구현은 종전과 같다★ 묶어 받는 공개 API 가 없는 거래소는 이 기본
        구현이 예전처럼 종목별로 부른다. 실패한 종목은 **빠질 뿐** 다른 종목을
        끌어내리지 않는다(예전 `_fetch_adapter_tickers` 의 판단 그대로).
        """
        got = await asyncio.gather(
            *[self.get_ticker(m) for m in markets], return_exceptions=True
        )
        out: Dict[str, CryptoTicker] = {}
        for market, t in zip(markets, got):
            if isinstance(t, BaseException):
                logging.getLogger(__name__).warning(
                    f"[crypto] {type(self).__name__} 시세 실패 {market}: {t}"
                )
                continue
            out[market] = t
        return out

    @abstractmethod
    async def get_orderbook(self, market: str) -> CryptoOrderbook:
        """호가창 조회"""

    # ── 잔고 조회 ─────────────────────────────────────────────────────
    @abstractmethod
    async def get_balance(self, currency: Optional[str] = None) -> List[CryptoBalance]:
        """잔고 조회. currency 지정 시 해당 코인만 반환"""

    # ── 주문 ──────────────────────────────────────────────────────────
    @abstractmethod
    async def buy_market(self, market: str, amount_krw: float) -> CryptoOrderResult:
        """시장가 매수 (KRW 금액 기준)"""

    @abstractmethod
    async def buy_limit(self, market: str, price: float, volume: float) -> CryptoOrderResult:
        """지정가 매수"""

    @abstractmethod
    async def sell_market(self, market: str, volume: float) -> CryptoOrderResult:
        """시장가 매도 (수량 기준)"""

    @abstractmethod
    async def sell_limit(self, market: str, price: float, volume: float) -> CryptoOrderResult:
        """지정가 매도"""

    # ── 주문 관리 ─────────────────────────────────────────────────────
    @abstractmethod
    async def cancel_order(self, order_id: str) -> CryptoOrderResult:
        """주문 취소"""

    @abstractmethod
    async def get_open_orders(self, market: Optional[str] = None) -> List[CryptoOpenOrder]:
        """미체결 주문 목록 조회"""

    # ── WebSocket ─────────────────────────────────────────────────────
    @abstractmethod
    async def subscribe_ticker(
        self,
        markets: List[str],
        callback: Callable[[CryptoTicker], None],
    ) -> None:
        """실시간 시세 구독 (WebSocket). callback은 ticker 수신 시 호출됨"""
