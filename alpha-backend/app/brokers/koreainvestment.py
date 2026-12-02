"""
한국투자증권 REST API 구현체

공식 문서: https://apiportal.koreainvestment.com
- OAuth 2.0 토큰 인증
- 실시간 시세 조회
- 주식 주문 (매수/매도)
- 잔고 조회
- 체결 내역 조회
"""

import httpx
import hashlib
import hmac
import json
from typing import Dict, List, Optional, Any
from datetime import datetime, timedelta
import logging

from .base import (
    BaseBroker,
    BrokerError,
    BrokerAuthError,
    BrokerAPIError,
    OrderSide,
    OrderType,
    TradingMode,
)

logger = logging.getLogger(__name__)


class KoreaInvestmentBroker(BaseBroker):
    """
    한국투자증권 REST API 구현체
    
    API 버전: v1
    지원 기능:
    - OAuth 2.0 인증
    - 국내 주식 시세 조회
    - 국내 주식 주문/취소
    - 잔고 조회
    - 주문/체결 내역 조회
    """
    
    # API 엔드포인트
    BASE_URL_REAL = "https://openapi.koreainvestment.com:9443"
    BASE_URL_PAPER = "https://openapivts.koreainvestment.com:29443"
    
    # API 경로
    PATH_TOKEN = "/oauth2/tokenP"
    PATH_HASHKEY = "/uapi/hashkey"
    
    # 국내주식 API
    PATH_CURRENT_PRICE = "/uapi/domestic-stock/v1/quotations/inquire-price"
    PATH_ORDER = "/uapi/domestic-stock/v1/trading/order-cash"
    PATH_CANCEL_ORDER = "/uapi/domestic-stock/v1/trading/order-rvsecncl"
    PATH_BALANCE = "/uapi/domestic-stock/v1/trading/inquire-balance"
    PATH_DAILY_ORDERS = "/uapi/domestic-stock/v1/trading/inquire-daily-ccld"
    
    # 거래 ID (TR_ID)
    TR_ID_BUY_ORDER_REAL = "TTTC0802U"      # 실전 매수
    TR_ID_BUY_ORDER_PAPER = "VTTC0802U"     # 모의 매수
    TR_ID_SELL_ORDER_REAL = "TTTC0801U"     # 실전 매도
    TR_ID_SELL_ORDER_PAPER = "VTTC0801U"    # 모의 매도
    TR_ID_CANCEL_REAL = "TTTC0803U"         # 실전 취소
    TR_ID_CANCEL_PAPER = "VTTC0803U"        # 모의 취소
    TR_ID_BALANCE_REAL = "TTTC8434R"        # 실전 잔고
    TR_ID_BALANCE_PAPER = "VTTC8434R"       # 모의 잔고
    TR_ID_ORDERS_REAL = "TTTC8001R"         # 실전 주문내역
    TR_ID_ORDERS_PAPER = "VTTC8001R"        # 모의 주문내역
    
    def __init__(
        self,
        app_key: str,
        app_secret: str,
        account_no: str,
        trading_mode: TradingMode = TradingMode.PAPER,
        max_retries: int = 3,
        timeout: int = 30,
    ):
        """
        Args:
            app_key: 한국투자증권 앱 키
            app_secret: 한국투자증권 앱 시크릿
            account_no: 계좌번호 (8자리-2자리 형식, 예: "12345678-01")
            trading_mode: 거래 모드 (PAPER=모의투자, REAL=실전투자)
            max_retries: API 호출 최대 재시도 횟수
            timeout: API 호출 타임아웃 (초)
        """
        super().__init__(app_key, app_secret, account_no, trading_mode)
        
        self.base_url = self.BASE_URL_PAPER if trading_mode == TradingMode.PAPER else self.BASE_URL_REAL
        self.max_retries = max_retries
        self.timeout = timeout
        
        # 계좌번호 파싱 (CANO + ACNT_PRDT_CD)
        if "-" in account_no:
            self.cano, self.acnt_prdt_cd = account_no.split("-")
        else:
            # "1234567801" 형식인 경우 앞 8자리, 뒤 2자리로 분리
            if len(account_no) >= 10:
                self.cano = account_no[:8]
                self.acnt_prdt_cd = account_no[8:10]
            else:
                raise ValueError(f"Invalid account number format: {account_no}")
    
    async def authenticate(self) -> str:
        """
        OAuth 2.0 토큰 발급
        
        Returns:
            str: 액세스 토큰
            
        Raises:
            BrokerAuthError: 인증 실패 시
        """
        url = f"{self.base_url}{self.PATH_TOKEN}"
        
        payload = {
            "grant_type": "client_credentials",
            "appkey": self.app_key,
            "appsecret": self.app_secret,
        }
        
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.post(url, json=payload)
                response.raise_for_status()
                
                data = response.json()
                
                if "access_token" not in data:
                    raise BrokerAuthError(f"Token not found in response: {data}")
                
                self._access_token = data["access_token"]
                
                # 토큰 만료시간 설정 (24시간 - 10분 버퍼)
                expires_in = int(data.get("expires_in", 86400))
                self._token_expires_at = datetime.now() + timedelta(seconds=expires_in - 600)
                
                logger.info(f"[KIS] Authentication successful. Token expires at {self._token_expires_at}")
                
                return self._access_token
                
        except httpx.HTTPStatusError as e:
            error_msg = f"HTTP {e.response.status_code}: {e.response.text}"
            logger.error(f"[KIS] Auth failed: {error_msg}")
            raise BrokerAuthError(error_msg)
        except Exception as e:
            logger.error(f"[KIS] Auth exception: {e}")
            raise BrokerAuthError(f"Authentication failed: {e}")
    
    async def _get_hashkey(self, data: Dict) -> str:
        """
        한국투자증권 해시키 생성 (주문 시 필요)
        
        Args:
            data: 요청 body
            
        Returns:
            str: 해시키
        """
        url = f"{self.base_url}{self.PATH_HASHKEY}"
        
        headers = {
            "appkey": self.app_key,
            "appsecret": self.app_secret,
            "Content-Type": "application/json",
        }
        
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.post(url, headers=headers, json=data)
                response.raise_for_status()
                result = response.json()
                return result.get("HASH", "")
        except Exception as e:
            logger.warning(f"[KIS] Hashkey generation failed: {e}")
            return ""
    
    async def _api_call(
        self,
        method: str,
        path: str,
        tr_id: str,
        params: Optional[Dict] = None,
        body: Optional[Dict] = None,
        retry_count: int = 0,
    ) -> Dict[str, Any]:
        """
        한국투자증권 API 공통 호출 함수
        
        Args:
            method: HTTP 메서드 (GET, POST)
            path: API 경로
            tr_id: 거래 ID (TR_ID)
            params: 쿼리 파라미터
            body: 요청 body
            retry_count: 현재 재시도 횟수
            
        Returns:
            Dict: API 응답
            
        Raises:
            BrokerAPIError: API 호출 실패 시
        """
        await self._ensure_authenticated()
        
        url = f"{self.base_url}{path}"
        
        headers = {
            "content-type": "application/json; charset=utf-8",
            "authorization": f"Bearer {self._access_token}",
            "appkey": self.app_key,
            "appsecret": self.app_secret,
            "tr_id": tr_id,
        }
        
        # POST 주문 요청 시 해시키 추가
        if method.upper() == "POST" and body:
            hashkey = await self._get_hashkey(body)
            if hashkey:
                headers["hashkey"] = hashkey
        
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                if method.upper() == "GET":
                    response = await client.get(url, headers=headers, params=params)
                else:
                    response = await client.post(url, headers=headers, json=body)
                
                response.raise_for_status()
                data = response.json()
                
                # 응답 코드 확인
                rt_cd = data.get("rt_cd", "1")
                msg1 = data.get("msg1", "")
                
                if rt_cd != "0":
                    # 에러 응답
                    error_msg = f"API Error [{rt_cd}]: {msg1}"
                    logger.error(f"[KIS] {error_msg}")
                    raise BrokerAPIError(error_msg, code=rt_cd, raw_response=data)
                
                return data
                
        except httpx.HTTPStatusError as e:
            error_msg = f"HTTP {e.response.status_code}: {e.response.text}"
            logger.error(f"[KIS] API call failed: {error_msg}")
            
            # 재시도 로직
            if retry_count < self.max_retries:
                logger.info(f"[KIS] Retrying... ({retry_count + 1}/{self.max_retries})")
                await self._ensure_authenticated()  # 토큰 재발급 시도
                return await self._api_call(method, path, tr_id, params, body, retry_count + 1)
            
            raise BrokerAPIError(error_msg, raw_response=None)
            
        except Exception as e:
            logger.error(f"[KIS] API exception: {e}")
            raise BrokerAPIError(f"API call failed: {e}")
    
    async def get_current_price(self, symbol: str) -> Dict[str, Any]:
        """
        실시간 현재가 조회
        
        Args:
            symbol: 종목코드 (6자리, 예: "005930")
            
        Returns:
            Dict: 현재가 정보
        """
        params = {
            "FID_COND_MRKT_DIV_CODE": "J",  # 주식
            "FID_INPUT_ISCD": symbol,
        }
        
        data = await self._api_call(
            method="GET",
            path=self.PATH_CURRENT_PRICE,
            tr_id="FHKST01010100",
            params=params,
        )
        
        output = data.get("output", {})
        
        return {
            "symbol": symbol,
            "price": float(output.get("stck_prpr", 0)),  # 현재가
            "change": float(output.get("prdy_vrss", 0)),  # 전일대비
            "change_rate": float(output.get("prdy_ctrt", 0)),  # 전일대비율
            "volume": int(output.get("acml_vol", 0)),  # 누적 거래량
            "high": float(output.get("stck_hgpr", 0)),  # 고가
            "low": float(output.get("stck_lwpr", 0)),  # 저가
            "open": float(output.get("stck_oprc", 0)),  # 시가
            "timestamp": datetime.now(),
        }
    
    async def place_order(
        self,
        symbol: str,
        side: OrderSide,
        quantity: int,
        order_type: OrderType = OrderType.MARKET,
        price: Optional[float] = None,
    ) -> Dict[str, Any]:
        """
        주식 주문
        
        Args:
            symbol: 종목코드
            side: 매수/매도
            quantity: 주문 수량
            order_type: 주문 유형 (시장가/지정가)
            price: 주문가격 (지정가 주문 시 필수)
            
        Returns:
            Dict: 주문 결과
        """
        # 주문가격 결정
        if order_type == OrderType.MARKET:
            order_price = "0"  # 시장가는 0
        elif price is not None:
            order_price = str(int(price))
        else:
            raise BrokerAPIError("Price is required for limit orders")
        
        # TR_ID 결정
        if side == OrderSide.BUY:
            tr_id = self.TR_ID_BUY_ORDER_PAPER if self.trading_mode == TradingMode.PAPER else self.TR_ID_BUY_ORDER_REAL
        else:
            tr_id = self.TR_ID_SELL_ORDER_PAPER if self.trading_mode == TradingMode.PAPER else self.TR_ID_SELL_ORDER_REAL
        
        body = {
            "CANO": self.cano,
            "ACNT_PRDT_CD": self.acnt_prdt_cd,
            "PDNO": symbol,  # 종목코드
            "ORD_DVSN": "01" if order_type == OrderType.MARKET else "00",  # 01=시장가, 00=지정가
            "ORD_QTY": str(quantity),
            "ORD_UNPR": order_price,
        }
        
        data = await self._api_call(
            method="POST",
            path=self.PATH_ORDER,
            tr_id=tr_id,
            body=body,
        )
        
        output = data.get("output", {})
        
        return {
            "order_id": output.get("ODNO", ""),  # 주문번호
            "symbol": symbol,
            "side": side.value,
            "quantity": quantity,
            "price": float(order_price) if order_price != "0" else None,
            "order_type": order_type.value,
            "status": "pending",  # 초기 상태
            "message": data.get("msg1", ""),
            "timestamp": datetime.now(),
        }
    
    async def cancel_order(self, order_id: str, symbol: str, quantity: int = 0) -> Dict[str, Any]:
        """
        주문 취소
        
        Args:
            order_id: 주문번호
            symbol: 종목코드
            quantity: 취소 수량 (0=전량 취소)
            
        Returns:
            Dict: 취소 결과
        """
        tr_id = self.TR_ID_CANCEL_PAPER if self.trading_mode == TradingMode.PAPER else self.TR_ID_CANCEL_REAL
        
        body = {
            "CANO": self.cano,
            "ACNT_PRDT_CD": self.acnt_prdt_cd,
            "KRX_FWDG_ORD_ORGNO": "",  # 원주문 조직번호
            "ORGN_ODNO": order_id,  # 원주문번호
            "ORD_DVSN": "00",  # 지정가
            "RVSE_CNCL_DVSN_CD": "02",  # 02=취소
            "ORD_QTY": str(quantity) if quantity > 0 else "0",
            "ORD_UNPR": "0",
            "QTY_ALL_ORD_YN": "Y" if quantity == 0 else "N",
        }
        
        data = await self._api_call(
            method="POST",
            path=self.PATH_CANCEL_ORDER,
            tr_id=tr_id,
            body=body,
        )
        
        return {
            "order_id": order_id,
            "status": "cancelled",
            "message": data.get("msg1", ""),
            "timestamp": datetime.now(),
        }
    
    async def get_balance(self) -> Dict[str, Any]:
        """
        잔고 조회
        
        Returns:
            Dict: 잔고 정보
        """
        tr_id = self.TR_ID_BALANCE_PAPER if self.trading_mode == TradingMode.PAPER else self.TR_ID_BALANCE_REAL
        
        params = {
            "CANO": self.cano,
            "ACNT_PRDT_CD": self.acnt_prdt_cd,
            "AFHR_FLPR_YN": "N",  # 시간외단일가여부
            "OFL_YN": "",  # 오프라인여부
            "INQR_DVSN": "02",  # 조회구분 (01=대출일별, 02=종목별)
            "UNPR_DVSN": "01",  # 단가구분
            "FUND_STTL_ICLD_YN": "N",  # 펀드결제분포함여부
            "FNCG_AMT_AUTO_RDPT_YN": "N",  # 융자금액자동상환여부
            "PRCS_DVSN": "01",  # 처리구분 (00=전일매매포함, 01=전일매매미포함)
            "CTX_AREA_FK100": "",  # 연속조회검색조건100
            "CTX_AREA_NK100": "",  # 연속조회키100
        }
        
        data = await self._api_call(
            method="GET",
            path=self.PATH_BALANCE,
            tr_id=tr_id,
            params=params,
        )
        
        output1 = data.get("output1", [])  # 보유 종목 리스트
        output2 = data.get("output2", [{}])[0]  # 계좌 요약
        
        positions = []
        for item in output1:
            if int(item.get("hldg_qty", 0)) > 0:  # 보유수량이 있는 경우만
                positions.append({
                    "symbol": item.get("pdno", ""),
                    "name": item.get("prdt_name", ""),
                    "quantity": int(item.get("hldg_qty", 0)),
                    "avg_price": float(item.get("pchs_avg_pric", 0)),
                    "current_price": float(item.get("prpr", 0)),
                    "profit_loss": float(item.get("evlu_pfls_amt", 0)),
                    "profit_loss_rate": float(item.get("evlu_pfls_rt", 0)),
                })
        
        return {
            "cash": float(output2.get("dnca_tot_amt", 0)),  # 예수금총액
            "total_asset": float(output2.get("tot_evlu_amt", 0)),  # 총평가금액
            "total_equity": float(output2.get("scts_evlu_amt", 0)),  # 유가증권평가금액
            "profit_loss": float(output2.get("evlu_pfls_smtl_amt", 0)),  # 평가손익합계
            "profit_loss_rate": float(output2.get("tot_evlu_pfls_amt", 0)),  # 총평가손익금액
            "positions": positions,
            "timestamp": datetime.now(),
        }
    
    async def get_orders(
        self,
        symbol: Optional[str] = None,
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
    ) -> List[Dict[str, Any]]:
        """
        주문 내역 조회
        
        Args:
            symbol: 종목코드 (선택)
            start_date: 조회 시작일
            end_date: 조회 종료일
            
        Returns:
            List[Dict]: 주문 내역
        """
        tr_id = self.TR_ID_ORDERS_PAPER if self.trading_mode == TradingMode.PAPER else self.TR_ID_ORDERS_REAL
        
        # 날짜 기본값 (오늘)
        today = datetime.now().strftime("%Y%m%d")
        start_dt = start_date.strftime("%Y%m%d") if start_date else today
        end_dt = end_date.strftime("%Y%m%d") if end_date else today
        
        params = {
            "CANO": self.cano,
            "ACNT_PRDT_CD": self.acnt_prdt_cd,
            "INQR_STRT_DT": start_dt,
            "INQR_END_DT": end_dt,
            "SLL_BUY_DVSN_CD": "00",  # 00=전체, 01=매도, 02=매수
            "INQR_DVSN": "00",  # 00=역순, 01=정순
            "PDNO": symbol if symbol else "",  # 종목코드
            "CCLD_DVSN": "00",  # 00=전체, 01=체결, 02=미체결
            "ORD_GNO_BRNO": "",
            "ODNO": "",
            "INQR_DVSN_3": "00",
            "INQR_DVSN_1": "",
            "CTX_AREA_FK100": "",
            "CTX_AREA_NK100": "",
        }
        
        data = await self._api_call(
            method="GET",
            path=self.PATH_DAILY_ORDERS,
            tr_id=tr_id,
            params=params,
        )
        
        output = data.get("output", [])
        
        orders = []
        for item in output:
            orders.append({
                "order_id": item.get("odno", ""),
                "symbol": item.get("pdno", ""),
                "name": item.get("prdt_name", ""),
                "side": "buy" if item.get("sll_buy_dvsn_cd", "") == "02" else "sell",
                "quantity": int(item.get("ord_qty", 0)),
                "price": float(item.get("ord_unpr", 0)),
                "executed_quantity": int(item.get("tot_ccld_qty", 0)),
                "executed_amount": float(item.get("tot_ccld_amt", 0)),
                "status": item.get("ord_dvsn_name", ""),
                "timestamp": datetime.strptime(item.get("ord_tmd", "000000"), "%H%M%S"),
            })
        
        return orders
    
    async def get_executions(
        self,
        symbol: Optional[str] = None,
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
    ) -> List[Dict[str, Any]]:
        """
        체결 내역 조회
        
        Note: 한국투자증권 API는 주문/체결 내역을 통합 조회하므로
        get_orders에서 체결된 항목만 필터링하여 반환합니다.
        
        Args:
            symbol: 종목코드
            start_date: 조회 시작일
            end_date: 조회 종료일
            
        Returns:
            List[Dict]: 체결 내역
        """
        orders = await self.get_orders(symbol, start_date, end_date)
        
        # 체결 수량이 있는 주문만 필터링
        executions = []
        for order in orders:
            if order.get("executed_quantity", 0) > 0:
                executions.append({
                    "execution_id": order.get("order_id", ""),
                    "order_id": order.get("order_id", ""),
                    "symbol": order.get("symbol", ""),
                    "side": order.get("side", ""),
                    "quantity": order.get("executed_quantity", 0),
                    "price": order.get("price", 0),
                    "amount": order.get("executed_amount", 0),
                    "fee": 0,  # 수수료는 별도 API 필요
                    "timestamp": order.get("timestamp", datetime.now()),
                })
        
        return executions
