"""미래에셋증권 OpenAPI 어댑터
문서: https://securities.miraeasset.com/bbs/board/message/view.do?messageId=1481
"""
import httpx
from .broker_base import BrokerAdapter, OrderResult, AccountBalance, StockQuote

BASE_URL = "https://openapi.miraeasset.com"
MOCK_URL = "https://openapi.miraeasset.com/mock"  # 모의투자


class MiraeBroker(BrokerAdapter):
    """미래에셋증권 REST OpenAPI 어댑터"""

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
            f"{self.base}/oauth/token",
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

    def _headers(self, tr_cd: str = "") -> dict:
        h = {
            "Authorization": f"Bearer {self.token}",
            "appKey": self.app_key,
            "appSecret": self.app_secret,
            "Content-Type": "application/json; charset=utf-8",
        }
        if tr_cd:
            h["trCd"] = tr_cd
        return h

    async def get_balance(self) -> AccountBalance:
        res = await self.client.get(
            f"{self.base}/v1/account/balance",
            headers=self._headers(),
            params={
                "accountNo": self.account_no,
                "simulYn": "Y" if self.is_mock else "N",
            },
        )
        data = res.json()
        out = data.get("output", {})
        return AccountBalance(
            total_asset=float(out.get("totEvltAmt", 0) or 0),
            available_cash=float(out.get("ordAbleAmt", 0) or 0),
            stock_value=float(out.get("stkEvltAmt", 0) or 0),
            total_pnl=float(out.get("evltPflsAmt", 0) or 0),
            pnl_rate=float(out.get("evltPflsRt", 0) or 0),
        )

    async def get_holdings(self) -> list:
        res = await self.client.get(
            f"{self.base}/v1/account/holdings",
            headers=self._headers(),
            params={
                "accountNo": self.account_no,
                "simulYn": "Y" if self.is_mock else "N",
            },
        )
        data = res.json()
        holdings = []
        for item in data.get("output", []):
            holdings.append({
                "code": item.get("isinNo", ""),
                "name": item.get("stkNm", ""),
                "qty": int(item.get("holdQty", 0) or 0),
                "avg_price": float(item.get("avgPrc", 0) or 0),
                "current_price": float(item.get("curPrc", 0) or 0),
                "pnl": float(item.get("evltPflsAmt", 0) or 0),
                "pnl_rate": float(item.get("evltPflsRt", 0) or 0),
            })
        return holdings

    async def buy(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        ord_tp = "00" if order_type == "지정가" else "01"
        res = await self.client.post(
            f"{self.base}/v1/order/buy",
            headers=self._headers(),
            json={
                "accountNo": self.account_no,
                "isinNo": code,
                "ordQty": qty,
                "ordPrc": int(price),
                "ordTp": ord_tp,
                "simulYn": "Y" if self.is_mock else "N",
            },
        )
        data = res.json()
        if data.get("returnCode") == "0":
            return OrderResult(success=True, order_no=data.get("ordNo", ""),
                               filled_qty=qty, filled_price=price)
        return OrderResult(success=False, message=data.get("returnMsg", "주문 실패"))

    async def sell(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        ord_tp = "00" if order_type == "지정가" else "01"
        res = await self.client.post(
            f"{self.base}/v1/order/sell",
            headers=self._headers(),
            json={
                "accountNo": self.account_no,
                "isinNo": code,
                "ordQty": qty,
                "ordPrc": int(price),
                "ordTp": ord_tp,
                "simulYn": "Y" if self.is_mock else "N",
            },
        )
        data = res.json()
        if data.get("returnCode") == "0":
            return OrderResult(success=True, order_no=data.get("ordNo", ""),
                               filled_qty=qty, filled_price=price)
        return OrderResult(success=False, message=data.get("returnMsg", "주문 실패"))

    async def modify_order(self, order_no: str, qty: int, price: float) -> OrderResult:
        res = await self.client.post(
            f"{self.base}/v1/order/modify",
            headers=self._headers(),
            json={
                "accountNo": self.account_no,
                "orgOrdNo": order_no,
                "ordQty": qty,
                "ordPrc": int(price),
                "simulYn": "Y" if self.is_mock else "N",
            },
        )
        data = res.json()
        if data.get("returnCode") == "0":
            return OrderResult(success=True, order_no=order_no, message="정정 완료")
        return OrderResult(success=False, message=data.get("returnMsg", "정정 실패"))

    async def cancel_order(self, order_no: str) -> OrderResult:
        res = await self.client.post(
            f"{self.base}/v1/order/cancel",
            headers=self._headers(),
            json={
                "accountNo": self.account_no,
                "orgOrdNo": order_no,
                "simulYn": "Y" if self.is_mock else "N",
            },
        )
        data = res.json()
        if data.get("returnCode") == "0":
            return OrderResult(success=True, order_no=order_no, message="취소 완료")
        return OrderResult(success=False, message=data.get("returnMsg", "취소 실패"))

    async def get_quote(self, code: str) -> StockQuote:
        res = await self.client.get(
            f"{self.base}/v1/market/price",
            headers=self._headers(),
            params={"isinNo": code},
        )
        data = res.json().get("output", {})
        return StockQuote(
            code=code,
            name=data.get("stkNm", ""),
            price=float(data.get("curPrc", 0) or 0),
            change=float(data.get("prcChg", 0) or 0),
            change_rate=float(data.get("chgRt", 0) or 0),
            volume=int(data.get("trdVol", 0) or 0),
            open_price=float(data.get("opnPrc", 0) or 0),
            high=float(data.get("hghPrc", 0) or 0),
            low=float(data.get("lowPrc", 0) or 0),
        )

    async def get_orderbook(self, code: str) -> dict:
        res = await self.client.get(
            f"{self.base}/v1/market/orderbook",
            headers=self._headers(),
            params={"isinNo": code},
        )
        data = res.json().get("output", {})
        asks = [{"price": float(data.get(f"askPrc{i}", 0) or 0), "qty": int(data.get(f"askQty{i}", 0) or 0)} for i in range(1, 6)]
        bids = [{"price": float(data.get(f"bidPrc{i}", 0) or 0), "qty": int(data.get(f"bidQty{i}", 0) or 0)} for i in range(1, 6)]
        return {"code": code, "asks": asks, "bids": bids}
