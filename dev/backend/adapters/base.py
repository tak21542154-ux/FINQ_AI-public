"""
증권사 API 어댑터 패턴 - 공통 인터페이스
"""

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Optional, List, Callable, Any, Dict
from datetime import datetime


@dataclass
class Order:
    """주문 객체"""
    symbol: str           # 종목코드 (ex: "005930")
    side: str             # "buy" | "sell"
    quantity: int
    price: float          # 0 = 시장가
    order_type: str       # "limit" | "market" | "conditional"
    broker: str = ""      # 증권사 식별자


@dataclass
class Balance:
    """계좌 잔고 객체"""
    total_asset: float          # 총 자산
    stock_value: float          # 주식 평가금액
    available_cash: float       # 매수 가능 현금
    positions: List[Dict]       # 보유 종목 리스트
    broker: str = ""            # 증권사 식별자


@dataclass
class OrderBook:
    """호가 객체"""
    symbol: str
    asks: List[tuple]   # 매도 호가 [(price, qty), ...]
    bids: List[tuple]   # 매수 호가 [(price, qty), ...]
    broker: str = ""


@dataclass
class OrderStatus:
    """주문 상태 객체"""
    order_id: str
    symbol: str
    side: str
    quantity: int
    filled: int
    price: float
    status: str         # "pending", "filled", "cancelled", "rejected"
    broker: str = ""


class BrokerAdapter(ABC):
    """모든 증권사 어댑터의 공통 인터페이스"""

    @abstractmethod
    def connect(self, credentials: dict) -> bool:
        """증권사 API 연결"""
        pass

    @abstractmethod
    def disconnect(self) -> bool:
        """연결 해제"""
        pass

    @abstractmethod
    def is_connected(self) -> bool:
        """연결 상태 확인"""
        pass

    @abstractmethod
    def place_order(self, order: Order) -> str:
        """주문 실행 - order_id 반환"""
        pass

    @abstractmethod
    def cancel_order(self, order_id: str) -> bool:
        """주문 취소"""
        pass

    @abstractmethod
    def get_order_status(self, order_id: str) -> OrderStatus:
        """주문 상태 조회"""
        pass

    @abstractmethod
    def get_balance(self) -> Balance:
        """계좌 잔고 조회"""
        pass

    @abstractmethod
    def get_price(self, symbol: str) -> float:
        """현재가 조회"""
        pass

    @abstractmethod
    def get_orderbook(self, symbol: str) -> OrderBook:
        """호가 조회"""
        pass

    @abstractmethod
    def subscribe_realtime(self, symbol: str, callback: Callable) -> None:
        """실시간 시세 구독"""
        pass

    @abstractmethod
    def unsubscribe_realtime(self, symbol: str) -> None:
        """실시간 시세 구독 해제"""
        pass

    @abstractmethod
    def get_account_info(self) -> Dict[str, Any]:
        """계정 정보 조회"""
        pass
