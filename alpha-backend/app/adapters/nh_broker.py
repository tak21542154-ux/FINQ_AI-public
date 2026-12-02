"""NH투자증권 OpenAPI 어댑터
문서: https://apidocs.nhqv.com/
"""
import httpx
from .broker_base import BrokerAdapter, OrderResult, AccountBalance, StockQuote

BASE_URL = "https://openapi.nhqv.com"
MOCK_URL = "https://openapi.nhqv.com"  # 모의투자: tr_id 접두어로 구분 (VTTC vs TTTC)


class NHBroker(BrokerAdapter):
    """NH투자증권 REST OpenAPI 어댑터"""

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
            json={
                "grant_type": "client_credentials",
                "appkey": app_key,
                "appsecret": app_secret,
            },
        )
        if res.status_code == 200:
            self.token = res.json().get("access_token", "")
            return bool(self.token)
        return False

    async def disconnect(self) -> None:
        await self.client.aclose()

    def _headers(self, tr_id: str) -> dict:
        return {
            "authorization": f"Bearer {self.token}",
            "appkey": self.app_key,
            "appsecret": self.app_secret,
            "tr_id": tr_id,
            "Content-Type": "application/json; charset=utf-8",
        }

    def _tr(self, real_id: str) -> str:
        """모의투자는 V 접두어, 실전은 T 접두어"""
        if self.is_mock:
            return "V" + real_id[1:] if real_id.startswith("T") else real_id
        return real_id

    async def get_balance(self) -> AccountBalance:
        tr_id = self._tr("TTTC8434R")
        cano = self.account_no[:8]
        acnt = self.account_no[8:] if len(self.account_no) > 8 else "01"

        res = await self.client.get(
            f"{self.base}/uapi/domestic-stock/v1/trading/inquire-balance",
            headers=self._headers(tr_id),
            params={
                "CANO": cano, "ACNT_PRDT_CD": acnt,
                "AFHR_FLPR_YN": "N", "OFL_YN": "", "INQR_DVSN": "02",
                "UNPR_DVSN": "01", "FUND_STTL_ICLD_YN": "N",
                "FNCG_AMT_AUTO_RDPT_YN": "N", "PRCS_DVSN": "00",
                "CTX_AREA_FK100": "", "CTX_AREA_NK100": "",
            },
        )
        data = res.json()
        output2 = data.get("output2", [{}])[0] if data.get("output2") else {}
        return AccountBalance(
            total_asset=float(output2.get("tot_evlu_amt", 0) or 0),
            available_cash=float(output2.get("dnca_tot_amt", 0) or 0),
            stock_value=float(output2.get("scts_evlu_amt", 0) or 0),
            total_pnl=float(output2.get("evlu_pfls_smtl_amt", 0) or 0),
            pnl_rate=0.0,
        )

    async def get_holdings(self) -> list:
        tr_id = self._tr("TTTC8434R")
        cano = self.account_no[:8]
        acnt = self.account_no[8:] if len(self.account_no) > 8 else "01"

        res = await self.client.get(
            f"{self.base}/uapi/domestic-stock/v1/trading/inquire-balance",
            headers=self._headers(tr_id),
            params={
                "CANO": cano, "ACNT_PRDT_CD": acnt,
                "AFHR_FLPR_YN": "N", "OFL_YN": "", "INQR_DVSN": "02",
                "UNPR_DVSN": "01", "FUND_STTL_ICLD_YN": "N",
                "FNCG_AMT_AUTO_RDPT_YN": "N", "PRCS_DVSN": "00",
                "CTX_AREA_FK100": "", "CTX_AREA_NK100": "",
            },
        )
        data = res.json()
        holdings = []
        for item in data.get("output1", []):
            holdings.append({
                "code": item.get("pdno", ""),
                "name": item.get("prdt_name", ""),
                "qty": int(item.get("hldg_qty", 0) or 0),
                "avg_price": float(item.get("pchs_avg_pric", 0) or 0),
                "current_price": float(item.get("prpr", 0) or 0),
                "pnl": float(item.get("evlu_pfls_amt", 0) or 0),
                "pnl_rate": float(item.get("evlu_pfls_rt", 0) or 0),
            })
        return holdings

    async def buy(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        tr_id = self._tr("TTTC0802U")
        cano = self.account_no[:8]
        acnt = self.account_no[8:] if len(self.account_no) > 8 else "01"
        ord_dvsn = "00" if order_type == "지정가" else "01"

        res = await self.client.post(
            f"{self.base}/uapi/domestic-stock/v1/trading/order-cash",
            headers=self._headers(tr_id),
            json={
                "CANO": cano, "ACNT_PRDT_CD": acnt,
                "PDNO": code, "ORD_DVSN": ord_dvsn,
                "ORD_QTY": str(qty), "ORD_UNPR": str(int(price)),
            },
        )
        data = res.json()
        if data.get("rt_cd") == "0":
            return OrderResult(success=True, order_no=data.get("output", {}).get("ODNO", ""),
                               filled_qty=qty, filled_price=price)
        return OrderResult(success=False, message=data.get("msg1", "주문 실패"))

    async def sell(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        tr_id = self._tr("TTTC0801U")
        cano = self.account_no[:8]
        acnt = self.account_no[8:] if len(self.account_no) > 8 else "01"
        ord_dvsn = "00" if order_type == "지정가" else "01"

        res = await self.client.post(
            f"{self.base}/uapi/domestic-stock/v1/trading/order-cash",
            headers=self._headers(tr_id),
            json={
                "CANO": cano, "ACNT_PRDT_CD": acnt,
                "PDNO": code, "ORD_DVSN": ord_dvsn,
                "ORD_QTY": str(qty), "ORD_UNPR": str(int(price)),
                "SLL_TYPE": "01",
            },
        )
        data = res.json()
        if data.get("rt_cd") == "0":
            return OrderResult(success=True, order_no=data.get("output", {}).get("ODNO", ""),
                               filled_qty=qty, filled_price=price)
        return OrderResult(success=False, message=data.get("msg1", "주문 실패"))

    async def modify_order(self, order_no: str, qty: int, price: float) -> OrderResult:
        tr_id = self._tr("TTTC0803U")
        cano = self.account_no[:8]
        acnt = self.account_no[8:] if len(self.account_no) > 8 else "01"

        res = await self.client.post(
            f"{self.base}/uapi/domestic-stock/v1/trading/order-rvsecncl",
            headers=self._headers(tr_id),
            json={
                "CANO": cano, "ACNT_PRDT_CD": acnt,
                "KRX_FWDG_ORD_ORGNO": "", "ORGN_ODNO": order_no,
                "ORD_DVSN": "00", "RVSE_CNCL_DVSN_CD": "01",
                "ORD_QTY": str(qty), "ORD_UNPR": str(int(price)),
                "QTY_ALL_ORD_YN": "N",
            },
        )
        data = res.json()
        if data.get("rt_cd") == "0":
            return OrderResult(success=True, order_no=order_no, message="정정 완료")
        return OrderResult(success=False, message=data.get("msg1", "정정 실패"))

    async def cancel_order(self, order_no: str) -> OrderResult:
        tr_id = self._tr("TTTC0803U")
        cano = self.account_no[:8]
        acnt = self.account_no[8:] if len(self.account_no) > 8 else "01"

        res = await self.client.post(
            f"{self.base}/uapi/domestic-stock/v1/trading/order-rvsecncl",
            headers=self._headers(tr_id),
            json={
                "CANO": cano, "ACNT_PRDT_CD": acnt,
                "KRX_FWDG_ORD_ORGNO": "", "ORGN_ODNO": order_no,
                "ORD_DVSN": "00", "RVSE_CNCL_DVSN_CD": "02",
                "ORD_QTY": "0", "ORD_UNPR": "0",
                "QTY_ALL_ORD_YN": "Y",
            },
        )
        data = res.json()
        if data.get("rt_cd") == "0":
            return OrderResult(success=True, order_no=order_no, message="취소 완료")
        return OrderResult(success=False, message=data.get("msg1", "취소 실패"))

    async def get_quote(self, code: str) -> StockQuote:
        res = await self.client.get(
            f"{self.base}/uapi/domestic-stock/v1/quotations/inquire-price",
            headers=self._headers("FHKST01010100"),
            params={"FID_COND_MRKT_DIV_CD": "J", "FID_INPUT_ISCD": code},
        )
        data = res.json().get("output", {})
        return StockQuote(
            code=code,
            name=data.get("hts_kor_isnm", ""),
            price=float(data.get("stck_prpr", 0) or 0),
            change=float(data.get("prdy_vrss", 0) or 0),
            change_rate=float(data.get("prdy_ctrt", 0) or 0),
            volume=int(data.get("acml_vol", 0) or 0),
            open_price=float(data.get("stck_oprc", 0) or 0),
            high=float(data.get("stck_hgpr", 0) or 0),
            low=float(data.get("stck_lwpr", 0) or 0),
        )

    async def get_orderbook(self, code: str) -> dict:
        res = await self.client.get(
            f"{self.base}/uapi/domestic-stock/v1/quotations/inquire-asking-price-exp-ccn",
            headers=self._headers("FHKST01010200"),
            params={"FID_COND_MRKT_DIV_CD": "J", "FID_INPUT_ISCD": code},
        )
        data = res.json().get("output1", {})
        asks = [{"price": float(data.get(f"askp{i}", 0) or 0), "qty": int(data.get(f"askp_rsqn{i}", 0) or 0)} for i in range(1, 6)]
        bids = [{"price": float(data.get(f"bidp{i}", 0) or 0), "qty": int(data.get(f"bidp_rsqn{i}", 0) or 0)} for i in range(1, 6)]
        return {"code": code, "asks": asks, "bids": bids}
