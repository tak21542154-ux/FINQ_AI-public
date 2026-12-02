"""
증권사 API 추상 인터페이스

모든 증권사 구현체가 준수해야 할 표준 인터페이스를 정의합니다.
- 실시간 시세 조회
- 주문 (매수/매도)
- 잔고 조회
- 체결 내역 조회
"""

from abc import ABC, abstractmethod
from typing import Dict, List, Optional, Any
from enum import Enum
from datetime import datetime


class OrderSide(str, Enum):
    """주문 방향"""
    BUY = "buy"
    SELL = "sell"


class OrderType(str, Enum):
    """주문 유형"""
    MARKET = "market"  # 시장가
    LIMIT = "limit"    # 지정가


class TradingMode(str, Enum):
    """거래 모드"""
    PAPER = "paper"    # 모의투자
    REAL = "real"      # 실전투자


class BrokerError(Exception):
    """증권사 API 기본 에러"""
    pass


class BrokerAuthError(BrokerError):
    """인증 에러"""
    pass


class BrokerAPIError(BrokerError):
    """API 호출 에러"""
    def __init__(self, message: str, code: Optional[str] = None, raw_response: Optional[Dict] = None):
        super().__init__(message)
        self.code = code
        self.raw_response = raw_response


class BaseBroker(ABC):
    """
    증권사 API 추상 인터페이스
    
    모든 증권사 구현체는 이 클래스를 상속받아 구현해야 합니다.
    """
    
    def __init__(
        self,
        app_key: str,
        app_secret: str,
        account_no: str,
        trading_mode: TradingMode = TradingMode.PAPER,
    ):
        """
        Args:
            app_key: API 앱 키
            app_secret: API 시크릿
            account_no: 계좌번호
            trading_mode: 거래 모드 (모의투자 / 실전투자)
        """
        self.app_key = app_key
        self.app_secret = app_secret
        self.account_no = account_no
        self.trading_mode = trading_mode
        self._access_token: Optional[str] = None
        self._token_expires_at: Optional[datetime] = None
    
    @abstractmethod
    async def authenticate(self) -> str:
        """
        OAuth 인증을 수행하고 액세스 토큰을 발급받습니다.
        
        Returns:
            str: 액세스 토큰
            
        Raises:
            BrokerAuthError: 인증 실패 시
        """
        pass
    
    @abstractmethod
    async def get_current_price(self, symbol: str) -> Dict[str, Any]:
        """
        실시간 현재가 조회
        
        Args:
            symbol: 종목코드 (예: "005930" 삼성전자)
            
        Returns:
            Dict: {
                "symbol": str,
                "price": float,
                "change": float,  # 전일대비 등락
                "change_rate": float,  # 등락률
                "volume": int,  # 거래량
                "timestamp": datetime
            }
            
        Raises:
            BrokerAPIError: API 호출 실패 시
        """
        pass
    
    @abstractmethod
    async def place_order(
        self,
        symbol: str,
        side: OrderSide,
        quantity: int,
        order_type: OrderType = OrderType.MARKET,
        price: Optional[float] = None,
    ) -> Dict[str, Any]:
        """
        주문 실행
        
        Args:
            symbol: 종목코드
            side: 매수/매도 (OrderSide.BUY / OrderSide.SELL)
            quantity: 수량
            order_type: 주문 유형 (시장가/지정가)
            price: 주문가격 (지정가 주문 시 필수)
            
        Returns:
            Dict: {
                "order_id": str,  # 주문번호
                "symbol": str,
                "side": str,
                "quantity": int,
                "price": float,
                "order_type": str,
                "status": str,  # "pending", "filled", "rejected" 등
                "timestamp": datetime
            }
            
        Raises:
            BrokerAPIError: 주문 실패 시
        """
        pass
    
    @abstractmethod
    async def cancel_order(self, order_id: str, symbol: str) -> Dict[str, Any]:
        """
        주문 취소
        
        Args:
            order_id: 주문번호
            symbol: 종목코드
            
        Returns:
            Dict: {
                "order_id": str,
                "status": str,  # "cancelled"
                "timestamp": datetime
            }
            
        Raises:
            BrokerAPIError: 취소 실패 시
        """
        pass
    
    @abstractmethod
    async def get_balance(self) -> Dict[str, Any]:
        """
        잔고 조회
        
        Returns:
            Dict: {
                "cash": float,  # 현금 잔고
                "total_asset": float,  # 총 자산
                "total_equity": float,  # 총 평가금액
                "profit_loss": float,  # 평가손익
                "profit_loss_rate": float,  # 수익률
                "positions": List[Dict],  # 보유 종목 리스트
                "timestamp": datetime
            }
            
            positions 항목 형식: {
                "symbol": str,
                "name": str,  # 종목명
                "quantity": int,
                "avg_price": float,  # 평균 매입가
                "current_price": float,  # 현재가
                "profit_loss": float,  # 평가손익
                "profit_loss_rate": float  # 수익률
            }
            
        Raises:
            BrokerAPIError: 조회 실패 시
        """
        pass
    
    @abstractmethod
    async def get_orders(
        self,
        symbol: Optional[str] = None,
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
    ) -> List[Dict[str, Any]]:
        """
        주문 내역 조회
        
        Args:
            symbol: 종목코드 (선택, None이면 전체)
            start_date: 조회 시작일 (선택)
            end_date: 조회 종료일 (선택)
            
        Returns:
            List[Dict]: 주문 내역 리스트, 각 항목은 place_order 반환값과 동일한 형식
            
        Raises:
            BrokerAPIError: 조회 실패 시
        """
        pass
    
    @abstractmethod
    async def get_executions(
        self,
        symbol: Optional[str] = None,
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
    ) -> List[Dict[str, Any]]:
        """
        체결 내역 조회
        
        Args:
            symbol: 종목코드 (선택, None이면 전체)
            start_date: 조회 시작일 (선택)
            end_date: 조회 종료일 (선택)
            
        Returns:
            List[Dict]: 체결 내역 리스트, 각 항목: {
                "execution_id": str,
                "order_id": str,
                "symbol": str,
                "side": str,
                "quantity": int,
                "price": float,
                "amount": float,  # 체결금액
                "fee": float,  # 수수료
                "timestamp": datetime
            }
            
        Raises:
            BrokerAPIError: 조회 실패 시
        """
        pass
    
    async def _ensure_authenticated(self) -> None:
        """
        인증 토큰이 유효한지 확인하고, 만료되었으면 재인증합니다.
        """
        now = datetime.now()
        
        # 토큰이 없거나 만료된 경우 재인증
        if not self._access_token or not self._token_expires_at or now >= self._token_expires_at:
            await self.authenticate()
