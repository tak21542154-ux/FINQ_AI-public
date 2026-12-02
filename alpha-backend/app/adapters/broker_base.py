"""증권사 API 어댑터 베이스 클래스"""
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Optional


@dataclass
class OrderResult:
    success: bool
    order_no: str = ""
    message: str = ""
    filled_qty: int = 0
    filled_price: float = 0.0


@dataclass
class AccountBalance:
    total_asset: float = 0.0
    available_cash: float = 0.0
    stock_value: float = 0.0
    total_pnl: float = 0.0
    pnl_rate: float = 0.0

    # ── 「이 현금이 어느 칸의 값인가」 ────────────────────────────────────────
    # 증권사(또는 브리지)가 이름표를 함께 보내 준 경우 그 칸 이름. 모르면 None.
    # ★지어내지 않는다★ 어댑터가 실제로 받은 문자열만 담는다(§178).
    cash_field: Optional[str] = None
    # 이 경로가 이름표를 **실을 수 있는가**. True 인데 `cash_field` 가 None 이면
    # 「이름표를 못 받았다」는 사실 자체가 답이다 — 화면이 그 사실을 말할 수 있다.
    # 이름표를 아예 다루지 않는 어댑터는 False 그대로다(없는 사정을 만들지 않는다).
    cash_field_expected: bool = False


@dataclass
class StockQuote:
    code: str = ""
    name: str = ""
    price: float = 0.0
    change: float = 0.0
    change_rate: float = 0.0
    volume: int = 0
    open_price: float = 0.0
    high: float = 0.0
    low: float = 0.0


class BrokerAdapter(ABC):
    """증권사 API 어댑터 인터페이스"""

    @abstractmethod
    async def connect(self, app_key: str, app_secret: str, account_no: str) -> bool:
        """증권사 API 연결"""

    @abstractmethod
    async def disconnect(self) -> None:
        """연결 해제"""

    def is_connected(self) -> bool:
        """연결 상태 확인 (기본 구현 — 서브클래스에서 오버라이드 가능)"""
        return getattr(self, "connected", False)

    @abstractmethod
    async def get_balance(self) -> AccountBalance:
        """계좌 잔고 조회"""

    @abstractmethod
    async def get_holdings(self) -> list:
        """보유 종목 조회"""

    @abstractmethod
    async def buy(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        """매수 주문"""

    @abstractmethod
    async def sell(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        """매도 주문"""

    @abstractmethod
    async def modify_order(self, order_no: str, qty: int, price: float) -> OrderResult:
        """주문 정정"""

    @abstractmethod
    async def cancel_order(self, order_no: str) -> OrderResult:
        """주문 취소"""

    @abstractmethod
    async def get_quote(self, code: str) -> StockQuote:
        """실시간 시세 조회"""

    @abstractmethod
    async def get_orderbook(self, code: str) -> dict:
        """호가 조회"""
