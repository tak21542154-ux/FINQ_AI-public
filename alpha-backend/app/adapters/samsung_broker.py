"""삼성증권 POP OpenAPI 어댑터
문서: https://openapi.samsungpop.com/
"""
import httpx
from .broker_base import BrokerAdapter, OrderResult, AccountBalance, StockQuote

BASE_URL = "https://openapi.samsungpop.com"
MOCK_URL = "https://openapi.samsungpop.com/mock"  # 모의투자


class SamsungBroker(BrokerAdapter):
    """삼성증권 POP OpenAPI 어댑터"""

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

    def _headers(self, cont_yn: str = "N") -> dict:
        return {
            "Authorization": f"Bearer {self.token}",
            "appkey": self.app_key,
            "appsecret": self.app_secret,
            "cont_yn": cont_yn,
            "Content-Type": "application/json; charset=utf-8",
        }

    async def get_balance(self) -> AccountBalance:
        res = await self.client.get(
            f"{self.base}/v1/account/balance",
            headers=self._headers(),
            params={"acnt_no": self.account_no},
        )
        data = res.json()
        out = data.get("output", {})
        return AccountBalance(
            total_asset=float(out.get("tot_evlt_amt", 0) or 0),
            available_cash=float(out.get("ord_able_amt", 0) or 0),
            stock_value=float(out.get("stk_evlt_amt", 0) or 0),
            total_pnl=float(out.get("evlt_pfls_amt", 0) or 0),
            pnl_rate=float(out.get("evlt_pfls_rt", 0) or 0),
        )

    async def get_holdings(self) -> list:
        res = await self.client.get(
            f"{self.base}/v1/account/holdings",
            headers=self._headers(),
            params={"acnt_no": self.account_no},
        )
        data = res.json()
        holdings = []
        for item in data.get("output", []):
            holdings.append({
                "code": item.get("stk_cd", ""),
                "name": item.get("stk_nm", ""),
                "qty": int(item.get("hld_qty", 0) or 0),
                "avg_price": float(item.get("pchs_avg_prc", 0) or 0),
                "current_price": float(item.get("cur_prc", 0) or 0),
                "pnl": float(item.get("evlt_pfls_amt", 0) or 0),
                "pnl_rate": float(item.get("evlt_pfls_rt", 0) or 0),
            })
        return holdings

    async def buy(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        ord_tp = "00" if order_type == "지정가" else "01"
        res = await self.client.post(
            f"{self.base}/v1/order/buy",
            headers=self._headers(),
            json={
                "acnt_no": self.account_no,
                "stk_cd": code,
                "ord_qty": qty,
                "ord_prc": int(price),
                "ord_tp": ord_tp,
            },
        )
        data = res.json()
        if data.get("return_code") == "0":
            return OrderResult(success=True, order_no=data.get("ord_no", ""),
                               filled_qty=qty, filled_price=price)
        return OrderResult(success=False, message=data.get("return_msg", "주문 실패"))

    async def sell(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        ord_tp = "00" if order_type == "지정가" else "01"
        res = await self.client.post(
            f"{self.base}/v1/order/sell",
            headers=self._headers(),
            json={
                "acnt_no": self.account_no,
                "stk_cd": code,
                "ord_qty": qty,
                "ord_prc": int(price),
                "ord_tp": ord_tp,
            },
        )
        data = res.json()
        if data.get("return_code") == "0":
            return OrderResult(success=True, order_no=data.get("ord_no", ""),
                               filled_qty=qty, filled_price=price)
        return OrderResult(success=False, message=data.get("return_msg", "주문 실패"))

    async def modify_order(self, order_no: str, qty: int, price: float) -> OrderResult:
        res = await self.client.post(
            f"{self.base}/v1/order/modify",
            headers=self._headers(),
            json={
                "acnt_no": self.account_no,
                "org_ord_no": order_no,
                "ord_qty": qty,
                "ord_prc": int(price),
                "mdfy_cncl_tp": "1",
            },
        )
        data = res.json()
        if data.get("return_code") == "0":
            return OrderResult(success=True, order_no=order_no, message="정정 완료")
        return OrderResult(success=False, message=data.get("return_msg", "정정 실패"))

    async def cancel_order(self, order_no: str) -> OrderResult:
        res = await self.client.post(
            f"{self.base}/v1/order/cancel",
            headers=self._headers(),
            json={
                "acnt_no": self.account_no,
                "org_ord_no": order_no,
                "mdfy_cncl_tp": "2",
            },
        )
        data = res.json()
        if data.get("return_code") == "0":
            return OrderResult(success=True, order_no=order_no, message="취소 완료")
        return OrderResult(success=False, message=data.get("return_msg", "취소 실패"))

    async def get_quote(self, code: str) -> StockQuote:
        res = await self.client.get(
            f"{self.base}/v1/market/price",
            headers=self._headers(),
            params={"stk_cd": code},
        )
        data = res.json().get("output", {})
        return StockQuote(
            code=code,
            name=data.get("stk_nm", ""),
            price=float(data.get("cur_prc", 0) or 0),
            change=float(data.get("dif_prc", 0) or 0),
            change_rate=float(data.get("dif_rt", 0) or 0),
            volume=int(data.get("trde_qty", 0) or 0),
            open_price=float(data.get("open_prc", 0) or 0),
            high=float(data.get("hgh_prc", 0) or 0),
            low=float(data.get("low_prc", 0) or 0),
        )

    async def get_orderbook(self, code: str) -> dict:
        res = await self.client.get(
            f"{self.base}/v1/market/orderbook",
            headers=self._headers(),
            params={"stk_cd": code},
        )
        data = res.json().get("output", {})
        asks = [{"price": float(data.get(f"ask_prc{i}", 0) or 0), "qty": int(data.get(f"ask_qty{i}", 0) or 0)} for i in range(1, 6)]
        bids = [{"price": float(data.get(f"bid_prc{i}", 0) or 0), "qty": int(data.get(f"bid_qty{i}", 0) or 0)} for i in range(1, 6)]
        return {"code": code, "asks": asks, "bids": bids}
