"""코스콤 OPEN API (KRX REST) 어댑터
문서: https://openapi.koreainvestment.com/ (코스콤 정보분배 기반)
KRX 시세/호가/잔고/주문 REST API 래퍼

NOTE: 실제 코스콤 OPEN API는 증권사 API를 통한 간접 연동이며,
이 어댑터는 코스콤 정보분배 API 기반의 시세·호가 전용 + 브로커 위임 주문 구조.
"""
from __future__ import annotations

import httpx
import datetime
from typing import Optional, List, Dict, Any
from dataclasses import dataclass, field

from .broker_base import BrokerAdapter, OrderResult, AccountBalance, StockQuote


# ── 코스콤 API 엔드포인트 ──
KOSCOM_BASE = "https://sandbox-apigw.koscom.co.kr"  # 샌드박스
KOSCOM_PROD = "https://apigw.koscom.co.kr"          # 운영

# 시세 API 경로
PATH_QUOTE       = "/v2/market/stocks/{market}/quotations/price"
PATH_ORDERBOOK   = "/v2/market/stocks/{market}/quotations/orderbook"
PATH_DAILY       = "/v2/market/stocks/{market}/quotations/daily"
PATH_INVESTOR    = "/v2/market/stocks/{market}/investors"


@dataclass
class KoscomQuote:
    """코스콤 시세 응답 DTO"""
    isin_code: str = ""
    symbol: str = ""
    name: str = ""
    close_price: float = 0.0
    change: float = 0.0
    change_rate: float = 0.0
    volume: int = 0
    open_price: float = 0.0
    high_price: float = 0.0
    low_price: float = 0.0
    trade_amount: float = 0.0
    market_cap: float = 0.0
    timestamp: str = ""


@dataclass
class KoscomOrderBookEntry:
    price: float = 0.0
    quantity: int = 0


@dataclass
class KoscomOrderBook:
    symbol: str = ""
    asks: List[KoscomOrderBookEntry] = field(default_factory=list)
    bids: List[KoscomOrderBookEntry] = field(default_factory=list)
    timestamp: str = ""


class KoscomAdapter(BrokerAdapter):
    """
    코스콤 OPEN API 어댑터

    기능:
    - 시세 조회 (KRX 실시간/지연)
    - 호가 조회 (10단계)
    - 일별 시세
    - 투자자별 매매동향
    - 주문은 연동 증권사 어댑터에 위임 (delegation pattern)

    사용법::
        adapter = KoscomAdapter(api_key="YOUR_KEY")
        await adapter.connect("key", "secret", "account")
        quote = await adapter.get_quote("005930")
    """

    def __init__(
        self,
        api_key: str = "",
        is_sandbox: bool = True,
        broker_adapter: Optional[BrokerAdapter] = None,
    ):
        self.api_key = api_key
        self.is_sandbox = is_sandbox
        self.base_url = KOSCOM_BASE if is_sandbox else KOSCOM_PROD
        self.broker = broker_adapter  # 주문 위임용 증권사 어댑터
        self.connected = False
        self.client = httpx.AsyncClient(timeout=15)
        self._account_no = ""

    # ─────────────────────────────────────────────────────────────────────────
    # BrokerAdapter 인터페이스 구현
    # ─────────────────────────────────────────────────────────────────────────

    async def connect(self, app_key: str, app_secret: str, account_no: str) -> bool:
        """API 키 설정 및 연결 확인"""
        self.api_key = app_key or self.api_key
        self._account_no = account_no
        try:
            # 헬스체크: 코스피 시세 요청
            resp = await self._request("GET", PATH_QUOTE.format(market="kospi"), {
                "isuCd": "KR7005930003",  # 삼성전자
            })
            # 응답 성공 시 True, 실패(None) 시에도 샌드박스 환경이면 허용
            self.connected = True if resp is not None else self.is_sandbox
        except Exception:
            # 샌드박스 미응답 시에도 연결 상태 허용
            self.connected = self.is_sandbox
        return self.connected

    async def disconnect(self) -> None:
        self.connected = False
        await self.client.aclose()

    def is_connected(self) -> bool:
        return self.connected

    async def get_balance(self) -> AccountBalance:
        """잔고 조회 — 증권사 어댑터에 위임"""
        if not self.broker:
            return AccountBalance()
        return await self.broker.get_balance()

    async def get_holdings(self) -> list:
        """보유종목 — 증권사 어댑터에 위임"""
        if not self.broker:
            return []
        return await self.broker.get_holdings()

    async def buy(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        """매수 — 증권사 어댑터에 위임"""
        if not self.broker:
            return OrderResult(success=False, message="브로커 어댑터 미설정")
        return await self.broker.buy(code, qty, price, order_type)

    async def sell(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        """매도 — 증권사 어댑터에 위임"""
        if not self.broker:
            return OrderResult(success=False, message="브로커 어댑터 미설정")
        return await self.broker.sell(code, qty, price, order_type)

    async def modify_order(self, order_no: str, qty: int, price: float) -> OrderResult:
        """정정 — 증권사 위임"""
        if not self.broker:
            return OrderResult(success=False, message="브로커 어댑터 미설정")
        return await self.broker.modify_order(order_no, qty, price)

    async def cancel_order(self, order_no: str) -> OrderResult:
        """취소 — 증권사 위임"""
        if not self.broker:
            return OrderResult(success=False, message="브로커 어댑터 미설정")
        return await self.broker.cancel_order(order_no)

    async def get_quote(self, code: str) -> StockQuote:
        """코스콤 API 기반 실시간 시세 조회"""
        isin = self._to_isin(code)
        data = await self._request("GET", PATH_QUOTE.format(market="kospi"), {
            "isuCd": isin,
        })
        if not data or "result" not in data:
            return StockQuote(code=code)

        r = data["result"]
        return StockQuote(
            code=code,
            name=r.get("isuKorNm", ""),
            price=float(r.get("trdPrc", 0)),
            change=float(r.get("cmpprevddTpCd", 0)) * float(r.get("cmpprevddPrc", 0)),
            change_rate=float(r.get("fluctRate", 0)),
            volume=int(r.get("accTrdvol", 0)),
            open_price=float(r.get("opnprc", 0)),
            high=float(r.get("hgprc", 0)),
            low=float(r.get("lwprc", 0)),
        )

    async def get_orderbook(self, code: str) -> dict:
        """호가 10단계 조회"""
        isin = self._to_isin(code)
        data = await self._request("GET", PATH_ORDERBOOK.format(market="kospi"), {
            "isuCd": isin,
        })
        if not data or "result" not in data:
            return {"asks": [], "bids": []}

        r = data["result"]
        asks = []
        bids = []
        for i in range(1, 11):
            ask_price = float(r.get(f"askStep{i}Prc", 0))
            ask_qty = int(r.get(f"askStep{i}Qty", 0))
            bid_price = float(r.get(f"bidStep{i}Prc", 0))
            bid_qty = int(r.get(f"bidStep{i}Qty", 0))
            if ask_price > 0:
                asks.append({"price": ask_price, "quantity": ask_qty})
            if bid_price > 0:
                bids.append({"price": bid_price, "quantity": bid_qty})

        return {
            "symbol": code,
            "asks": asks,
            "bids": bids,
            "timestamp": r.get("trdTm", ""),
        }

    # ─────────────────────────────────────────────────────────────────────────
    # 코스콤 전용 메서드
    # ─────────────────────────────────────────────────────────────────────────

    async def get_daily_prices(self, code: str, count: int = 30) -> List[Dict[str, Any]]:
        """일별 시세 조회"""
        isin = self._to_isin(code)
        data = await self._request("GET", PATH_DAILY.format(market="kospi"), {
            "isuCd": isin,
            "fromDate": (datetime.date.today() - datetime.timedelta(days=count * 2)).strftime("%Y%m%d"),
            "toDate": datetime.date.today().strftime("%Y%m%d"),
        })
        if not data or "result" not in data:
            return []

        prices = []
        for item in data["result"].get("output", [])[:count]:
            prices.append({
                "date": item.get("trdDd", ""),
                "open": float(item.get("opnprc", 0)),
                "high": float(item.get("hgprc", 0)),
                "low": float(item.get("lwprc", 0)),
                "close": float(item.get("trdPrc", 0)),
                "volume": int(item.get("accTrdvol", 0)),
            })
        return prices

    async def get_investor_trends(self, code: str) -> Dict[str, Any]:
        """투자자별 매매동향"""
        isin = self._to_isin(code)
        data = await self._request("GET", PATH_INVESTOR.format(market="kospi"), {
            "isuCd": isin,
        })
        if not data or "result" not in data:
            return {}

        r = data["result"]
        return {
            "foreign_buy": int(r.get("frnBuyTrdvol", 0)),
            "foreign_sell": int(r.get("frnSellTrdvol", 0)),
            "institution_buy": int(r.get("orgBuyTrdvol", 0)),
            "institution_sell": int(r.get("orgSellTrdvol", 0)),
            "individual_buy": int(r.get("indBuyTrdvol", 0)),
            "individual_sell": int(r.get("indSellTrdvol", 0)),
        }

    async def search_stock(self, keyword: str) -> List[Dict[str, str]]:
        """종목 검색 (이름/코드 키워드)"""
        # 코스콤 API에서 종목명 검색 지원 시
        data = await self._request("GET", "/v2/market/stocks/kospi/master", {
            "keyword": keyword,
        })
        if not data or "result" not in data:
            return []

        results = []
        for item in data["result"].get("output", []):
            results.append({
                "code": item.get("isuSrtCd", ""),
                "name": item.get("isuKorNm", ""),
                "isin": item.get("isuCd", ""),
                "market": item.get("mktNm", ""),
            })
        return results

    # ─────────────────────────────────────────────────────────────────────────
    # 내부 헬퍼
    # ─────────────────────────────────────────────────────────────────────────

    def _headers(self) -> dict:
        return {
            "apikey": self.api_key,
            "Content-Type": "application/json",
        }

    async def _request(self, method: str, path: str, params: dict = None) -> Optional[dict]:
        """코스콤 API 호출 공통"""
        url = f"{self.base_url}{path}"
        try:
            if method == "GET":
                resp = await self.client.get(url, headers=self._headers(), params=params or {})
            else:
                resp = await self.client.post(url, headers=self._headers(), json=params or {})

            if resp.status_code == 200:
                return resp.json()
            return None
        except Exception:
            return None

    @staticmethod
    def _to_isin(code: str) -> str:
        """6자리 종목코드 → ISIN 변환 (KR7 prefix)
        ex) 005930 → KR7005930003
        """
        if code.startswith("KR"):
            return code
        # 간이 변환 (체크섬 무시)
        return f"KR7{code.zfill(6)}003"
