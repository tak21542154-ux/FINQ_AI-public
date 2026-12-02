"""대신증권 CYBOS REST API 어댑터
문서: https://www.creontrade.com/g.ds?m=9505&p=8840
"""
import httpx
from .broker_base import BrokerAdapter, OrderResult, AccountBalance, StockQuote

BASE_URL = "https://openapi.ds.co.kr"
MOCK_URL = "https://openapi.ds.co.kr"  # 모의투자: 동일 URL, mock 계좌 구분


class DaishinBroker(BrokerAdapter):
    """대신증권 REST API 어댑터"""

    def __init__(self, is_mock: bool = True):
        self.is_mock = is_mock
        self.base = MOCK_URL if is_mock else BASE_URL
        self.token = ""
        self.app_key = ""
        self.app_secret = ""
        self.account_no = ""
        self.client = httpx.AsyncClient(timeout=10)

    async def connect(self, app_key: str, app_secret: str, account_no: str) -> bool:
        self.app_key = app_key
        self.app_secret = app_secret
        self.account_no = account_no

        res = await self.client.post(
            f"{self.base}/oauth2/token",
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            data={
                "grant_type": "client_credentials",
                "client_id": app_key,
                "client_secret": app_secret,
            },
        )
        if res.status_code == 200:
            self.token = res.json().get("access_token", "")
            return bool(self.token)
        return False

    async def disconnect(self) -> None:
        await self.client.aclose()

    def _headers(self) -> dict:
        return {
            "Authorization": f"Bearer {self.token}",
            "Content-Type": "application/json; charset=utf-8",
        }

    async def get_balance(self) -> AccountBalance:
        res = await self.client.get(
            f"{self.base}/v1/account/balance",
            headers=self._headers(),
            params={"account_no": self.account_no, "is_mock": "Y" if self.is_mock else "N"},
        )
        data = res.json()
        out = data.get("data", {})
        return AccountBalance(
            total_asset=float(out.get("total_asset", 0) or 0),
            available_cash=float(out.get("available_cash", 0) or 0),
            stock_value=float(out.get("stock_value", 0) or 0),
            total_pnl=float(out.get("total_pnl", 0) or 0),
            pnl_rate=float(out.get("pnl_rate", 0) or 0),
        )

    async def get_holdings(self) -> list:
        res = await self.client.get(
            f"{self.base}/v1/account/holdings",
            headers=self._headers(),
            params={"account_no": self.account_no, "is_mock": "Y" if self.is_mock else "N"},
        )
        data = res.json()
        holdings = []
        for item in data.get("data", []):
            holdings.append({
                "code": item.get("stock_code", ""),
                "name": item.get("stock_name", ""),
                "qty": int(item.get("hold_qty", 0) or 0),
                "avg_price": float(item.get("avg_price", 0) or 0),
                "current_price": float(item.get("current_price", 0) or 0),
                "pnl": float(item.get("pnl_amount", 0) or 0),
                "pnl_rate": float(item.get("pnl_rate", 0) or 0),
            })
        return holdings

    async def buy(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        ord_type = "L" if order_type == "지정가" else "M"
        res = await self.client.post(
            f"{self.base}/v1/order/buy",
            headers=self._headers(),
            json={
                "account_no": self.account_no,
                "stock_code": code,
                "order_qty": qty,
                "order_price": int(price),
                "order_type": ord_type,
                "is_mock": self.is_mock,
            },
        )
        data = res.json()
        if data.get("result_code") == "0":
            return OrderResult(success=True, order_no=data.get("order_no", ""),
                               filled_qty=qty, filled_price=price)
        return OrderResult(success=False, message=data.get("result_msg", "주문 실패"))

    async def sell(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        ord_type = "L" if order_type == "지정가" else "M"
        res = await self.client.post(
            f"{self.base}/v1/order/sell",
            headers=self._headers(),
            json={
                "account_no": self.account_no,
                "stock_code": code,
                "order_qty": qty,
                "order_price": int(price),
                "order_type": ord_type,
                "is_mock": self.is_mock,
            },
        )
        data = res.json()
        if data.get("result_code") == "0":
            return OrderResult(success=True, order_no=data.get("order_no", ""),
                               filled_qty=qty, filled_price=price)
        return OrderResult(success=False, message=data.get("result_msg", "주문 실패"))

    async def modify_order(self, order_no: str, qty: int, price: float) -> OrderResult:
        res = await self.client.post(
            f"{self.base}/v1/order/modify",
            headers=self._headers(),
            json={
                "account_no": self.account_no,
                "org_order_no": order_no,
                "order_qty": qty,
                "order_price": int(price),
                "is_mock": self.is_mock,
            },
        )
        data = res.json()
        if data.get("result_code") == "0":
            return OrderResult(success=True, order_no=order_no, message="정정 완료")
        return OrderResult(success=False, message=data.get("result_msg", "정정 실패"))

    async def cancel_order(self, order_no: str) -> OrderResult:
        res = await self.client.post(
            f"{self.base}/v1/order/cancel",
            headers=self._headers(),
            json={
                "account_no": self.account_no,
                "org_order_no": order_no,
                "is_mock": self.is_mock,
            },
        )
        data = res.json()
        if data.get("result_code") == "0":
            return OrderResult(success=True, order_no=order_no, message="취소 완료")
        return OrderResult(success=False, message=data.get("result_msg", "취소 실패"))

    async def get_quote(self, code: str) -> StockQuote:
        res = await self.client.get(
            f"{self.base}/v1/market/quote",
            headers=self._headers(),
            params={"stock_code": code},
        )
        data = res.json().get("data", {})
        return StockQuote(
            code=code,
            name=data.get("stock_name", ""),
            price=float(data.get("current_price", 0) or 0),
            change=float(data.get("price_change", 0) or 0),
            change_rate=float(data.get("change_rate", 0) or 0),
            volume=int(data.get("volume", 0) or 0),
            open_price=float(data.get("open_price", 0) or 0),
            high=float(data.get("high_price", 0) or 0),
            low=float(data.get("low_price", 0) or 0),
        )

    async def get_orderbook(self, code: str) -> dict:
        res = await self.client.get(
            f"{self.base}/v1/market/orderbook",
            headers=self._headers(),
            params={"stock_code": code},
        )
        data = res.json().get("data", {})
        asks = [{"price": float(data.get(f"ask_price_{i}", 0) or 0), "qty": int(data.get(f"ask_qty_{i}", 0) or 0)} for i in range(1, 6)]
        bids = [{"price": float(data.get(f"bid_price_{i}", 0) or 0), "qty": int(data.get(f"bid_qty_{i}", 0) or 0)} for i in range(1, 6)]
        return {"code": code, "asks": asks, "bids": bids}
