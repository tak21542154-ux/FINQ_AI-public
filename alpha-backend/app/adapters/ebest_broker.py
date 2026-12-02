"""이베스트투자증권 xingAPI REST 어댑터
문서: https://openapi.ls-sec.co.kr/
"""
import time

import httpx
from .broker_base import BrokerAdapter, OrderResult, AccountBalance, StockQuote
from .oauth_token_life import token_expiry_from
# ★⟪HTTP 로 자격증명을 거절한 회⟫ 를 가르는 한 벌★ `http_reject_kind.py`.
#   키움(`ab3251a59`)·DB금융투자(`64281d681`) 가 쓰는 그 한 벌 그대로다 —
#   사본을 만들면 ⟪증권사마다 다른 말을 하는 계좌 목록⟫ 이 된다.
from .http_reject_kind import http_reject_error

BASE_URL = "https://openapi.ls-sec.co.kr:8080"
MOCK_URL = "https://openapi.ls-sec.co.kr:9090"  # 모의투자


class EbestBroker(BrokerAdapter):
    """이베스트투자증권 xingAPI REST 어댑터"""

    def __init__(self, is_mock: bool = True):
        self.is_mock = is_mock
        self.base = MOCK_URL if is_mock else BASE_URL
        self.token = ""
        # ★증권사가 말해 준 만료 시각(epoch 초) · 0.0 = ⟪모른다⟫★
        #   `is_connected()` 가 이 값만 믿는다 — 기본값을 지어내지 않는다(§178).
        self.token_expires_at: float = 0.0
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
                "appkey": app_key,
                "appsecretkey": app_secret,
                "scope": "oob",
            },
        )
        if res.status_code == 200:
            body = res.json()
            if not isinstance(body, dict):
                # 꼴을 모르는 답을 「발급됐다」 로 읽지 않는다(§178).
                return False
            self.token = body.get("access_token", "")
            self.token_expires_at = token_expiry_from(body, time.time())
            return bool(self.token)
        return False

    def is_connected(self) -> bool:
        """오버라이드 — 토큰 보유 + ★증권사가 말해 준★ 만료 전.

        ★종전엔 언제나 False 였다★ 이 어댑터는 `self.connected` 를 한 번도
        세우지 않아 `BrokerAdapter.is_connected` 의
        `getattr(self, "connected", False)` 가 ⟪영원히 False⟫ 였다. 그래서
        `broker_registry.get_or_connect` 는 ★점검마다★ 세션을 버리고
        (`연결 끊김 — 재연결 시도`) 어댑터를 새로 만들어 ★토큰을 다시 발급★
        했다 — 엔진은 전략 점검마다 `get_adapter_async` 를 부른다
        (`scheduled_strategy_engine.py:4200`). 발급 상한에 걸린 회는
        `connect()` 가 False → `ConnectionError("증권사 연결 실패: ebest …")` 로
        그 점검이 통째로 죽고, 버려진 `httpx.AsyncClient` 는 닫히지 않고 쌓였다.

        ★만료를 모르는 회는 0글자 안 바뀐다★ 발급 응답이 `expires_in` 을 말해
        주지 않으면 `token_expires_at` 이 0.0 이고 여기서 False 다 — 종전처럼
        매번 다시 발급한다(죽은 토큰을 들고 있는 것보다 낫다 §178).
        """
        if not self.token:
            return False
        if self.token_expires_at <= 0:
            return False
        return time.time() < self.token_expires_at

    async def disconnect(self) -> None:
        await self.client.aclose()
        # ★닫은 연결을 「연결됨」 으로 말하지 않는다★ `client` 가 닫혔으므로 이
        #   어댑터로는 한 건도 못 나간다 — 토큰을 지워 `is_connected()` 가 False 다.
        self.token = ""
        self.token_expires_at = 0.0

    def _headers(self, tr_cd: str, content_type: str = "application/json") -> dict:
        return {
            "authorization": f"Bearer {self.token}",
            "tr_cd": tr_cd,
            "tr_cont": "N",
            "Content-Type": content_type,
        }

    async def get_balance(self) -> AccountBalance:
        # CSPAQ12200: 계좌 잔고 조회
        res = await self.client.post(
            f"{self.base}/stock/accno",
            headers=self._headers("CSPAQ12200"),
            json={
                "CSPAQ12200InBlock1": {
                    "RecCnt": 1,
                    "AcntNo": self.account_no,
                    "Pwd": "",
                    "BalCreTp": "0",
                }
            },
        )
        data = self._balance_body(res)
        out = data.get("CSPAQ12200OutBlock2")
        if not isinstance(out, dict) or not out:
            # ★요약 블록이 없는 답을 「0원」 으로 말하지 않는다(§178)★
            #   거절 본문에는 이 블록이 없다. 종전에는 `.get(..., {})` 가 빈 dict 로
            #   떨어져 총자산·예수금·평가손익이 **모두 0원** 이 되었다 — 고객은
            #   「살 돈이 없다」로 읽는다. 한투가 2026-08-24 에 고친 그 거짓말이다.
            raise RuntimeError(
                f"LS증권 잔고 조회 실패 — {data.get('rsp_msg') or '사유 미상'} "
                f"(응답에 CSPAQ12200OutBlock2 없음)")
        try:
            return AccountBalance(
                total_asset=float(out.get("TotAmt", 0) or 0),
                available_cash=float(out.get("MnyOrdAbleAmt", 0) or 0),
                stock_value=float(out.get("BalEvalAmt", 0) or 0),
                total_pnl=float(out.get("EvalPnlAmt", 0) or 0),
                pnl_rate=float(out.get("EvalPnlRt", 0) or 0),
            )
        except (TypeError, ValueError) as exc:
            # 200 이고 블록도 있는데 금액 칸이 숫자가 아니다 — 0 으로 넘겨짚지 않는다.
            raise RuntimeError(
                "LS증권 잔고 조회 실패 — 응답의 금액 칸을 숫자로 읽지 못했습니다"
            ) from exc

    @staticmethod
    def _balance_body(res) -> dict:
        """잔고 응답에서 **읽을 수 있는 본문**만 낸다 — 못 읽으면 사유를 올려 보낸다.

        ★종전에는 `status_code` 를 0번 봤다★ `res.json()` 을 바로 읽어 401·500 의
        본문이 그대로 「0원」 이 되었다(키움 `1600374f5`·Alpaca `d7d3a387e` 와
        같은 거짓말이다).

        ★본문을 그대로 메시지에 싣지 않는다★ 잔고 응답에는 계좌 숫자가 들어 있고,
        사유는 라우트(`open_orders_error_reason`)를 거쳐 고객 화면에 그대로 적힌다.
        그래서 담는 것은 **HTTP 상태와 증권사가 준 사유 문구(`rsp_msg`)**뿐이다
        (키움·Alpaca 어댑터 `_balance_body` 와 같은 꼴).

        ★⟪LS증권이 자격증명을 거절한 회⟫ 를 목록이 적게 한다 (2026-10-14)★
        종전에는 ★모든★ 실패가 `RuntimeError` 였다 ⇒
        `instance_sync_engine._sync_one` 의 잣대(`upstream_error_kind(exc) ==
        "auth"`)가 ★언제나 `unknown`★ 이라, [시작] 때는 통한 LS증권 계좌의 앱키가
        ⟪도는 중에⟫ 폐기·변경되거나 IP 허용 목록이 바뀌어도 계좌 목록은 그 계좌를
        ★멀쩡한 계좌와 한 픽셀도 다르지 않게★ 그렸다 — 고객은 주문이 전부 거절될
        때까지 그것을 몰랐다. 한투가 `c2edfb7c6` · 키움이 `ab3251a59` ·
        DB금융투자가 `64281d681` 로 닫은 자리의 ★LS증권 몫★ 이다.

        ★이 어댑터는 그 거절을 받을 수 있다 — 소스로 셌다★ `is_connected()` 는
        ⟪증권사가 말해 준 만료 전⟫ 이면 True 라(`a0bcffd53`), 그 시각 전에 키가
        폐기되거나 IP 허용 목록이 바뀐 회에는 ★낡은 토큰을 그대로 실어 보내고★
        게이트웨이가 401·403 으로 거절한다.

        ★고객이 읽는 문구는 한 글자도 안 바뀐다★ 갈래만 갈랐다.
        ★200 으로 받은 거절은 이 조각에 0줄이다(§178)★ 200 + 요약 블록이 없는 답
        중 ⟪어느 `rsp_cd` 가 자격증명 거절인가⟫ 를 LS 실응답으로 적은 것이 이
        저장소에 ★0건★ 이다 — 한투의 `EGW00121` 은 KIS 게이트웨이 실측이고 LS
        게이트웨이가 같은 꼴을 쓰는지 ★본 적이 없다★. 추측으로 고르면 멀쩡한
        계좌에 없는 병을 적으므로 그 갈래는 종전과 한 바이트도 같다.
        """
        status = getattr(res, "status_code", None)
        body: dict = {}
        try:
            parsed = res.json()
            if isinstance(parsed, dict):
                body = parsed
        except Exception:  # noqa: BLE001 — 본문이 JSON 이 아닌 회(502 HTML 등)
            body = {}
        if status != 200:
            # LS 오류 본문은 이 파일의 주문 경로가 이미 읽는 `rsp_msg` 꼴이다.
            msg = body.get("rsp_msg") or body.get("msg1") or "사유 미상"
            raise http_reject_error(
                f"LS증권 잔고 조회 실패 — {msg} "
                f"(HTTP {status if status is not None else '응답에 없음'})",
                status)
        return body

    async def get_holdings(self):
        """보유 종목 조회. 조회 실패 시 None(§178 — []와 구분).

        ★«못 물었다» 를 «보유 0건» 으로 말하지 않는다(§178)★ 종전에는 `res.json()` 을
        ★`status_code` 도 보지 않고★ 바로 읽어 `data.get("CSPAQ12200OutBlock3", [])`
        로 떨어뜨렸다 — 401·500 의 거절 본문에는 그 바깥이 없으니 ★미보유와 똑같은
        `[]`★ 가 됐다. 받는 쪽은 그 `[]` 를 「물어봤고 보유가 없다」로 읽는다
        (`account.py get_holdings` 는 실패를 `None`/예외로만 세어
        `X-Holdings-Unreachable` 에 싣고, `[]` 는 그 수에 안 들어간다) — 그래서 폰
        계좌 탭은 남은 목록을 ★전부★ 로 읽고 0건이면 「아직 체결된 종목이 없습니다」
        라고 ★단정★ 했다. 한투·키움·Alpaca 가 이미 쓰는 규약을 LS 도 그대로 쓴다.

        ★«바깥이 없는 것» 과 «바깥은 있고 보유가 0줄인 것» 을 가린다★ 보유 목록
        (`...OutBlock3`)과 잔고 요약(`...OutBlock2`)은 ★같은 TR(CSPAQ12200)의 같은
        응답★ 이다 — 바로 위 `get_balance` 가 요약 바깥이 없는 답을 「0원」 으로 말하지
        않고 사유로 올린다(`189173d69`). 그 바깥이 있으면 ★조회는 성공한 것★ 이고,
        그 회에 `...OutBlock3` 가 없거나 비어 있으면 ★참으로 보유가 0줄★ 이다.
        ★`[]` 는 한 자도 안 바뀐다★ 그것은 「물어봤고 보유가 없다」다.
        """
        try:
            res = await self.client.post(
                f"{self.base}/stock/accno",
                headers=self._headers("CSPAQ12200"),
                json={
                    "CSPAQ12200InBlock1": {
                        "RecCnt": 1,
                        "AcntNo": self.account_no,
                        "Pwd": "",
                        "BalCreTp": "0",
                    }
                },
            )
        except Exception:  # noqa: BLE001 — 네트워크·타임아웃: 못 물었다(§178)
            return None
        if getattr(res, "status_code", None) != 200:
            return None
        try:
            data = res.json()
        except Exception:  # noqa: BLE001 — 본문이 JSON 이 아닌 회(502 HTML 등)
            return None
        if not isinstance(data, dict):
            return None
        # ★요약 바깥이 있어야 「물어봤다」다★ — 거절 본문에는 이 블록이 없다
        #   (`get_balance` 가 같은 한 줄로 「0원」 거짓말을 막는 자리다).
        summary = data.get("CSPAQ12200OutBlock2")
        if not isinstance(summary, dict) or not summary:
            return None
        rows = data.get("CSPAQ12200OutBlock3") or []
        if not isinstance(rows, list):
            return None
        holdings = []
        for item in rows:
            if not isinstance(item, dict):
                return None
            holdings.append({
                "code": item.get("IsuNo", "").lstrip("A"),
                "name": item.get("IsuNm", ""),
                "qty": int(item.get("BalQty", 0) or 0),
                "avg_price": float(item.get("AvrPrc", 0) or 0),
                "current_price": float(item.get("CurPrc", 0) or 0),
                "pnl": float(item.get("EvalPnlAmt", 0) or 0),
                "pnl_rate": float(item.get("EvalPnlRt", 0) or 0),
            })
        return holdings

    async def buy(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        ord_prc_ptn_cd = "00" if order_type == "지정가" else "03"
        res = await self.client.post(
            f"{self.base}/stock/order",
            headers=self._headers("CSPAT00601"),
            json={
                "CSPAT00601InBlock1": {
                    "AcntNo": self.account_no,
                    "InptPwd": "",
                    "IsuNo": f"A{code}",
                    "OrdQty": qty,
                    "OrdPrc": price,
                    "BnsTpCode": "2",  # 2=매수
                    "OrdprcPtnCode": ord_prc_ptn_cd,
                    "MgntrnCode": "000",
                    "LoanDt": "",
                    "OrdCndiTpCode": "0",
                }
            },
        )
        data = res.json()
        out = data.get("CSPAT00601OutBlock2", {})
        if out.get("OrdNo"):
            return OrderResult(success=True, order_no=str(out.get("OrdNo", "")),
                               filled_qty=qty, filled_price=price)
        return OrderResult(success=False, message=data.get("rsp_msg", "주문 실패"))

    async def sell(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        ord_prc_ptn_cd = "00" if order_type == "지정가" else "03"
        res = await self.client.post(
            f"{self.base}/stock/order",
            headers=self._headers("CSPAT00601"),
            json={
                "CSPAT00601InBlock1": {
                    "AcntNo": self.account_no,
                    "InptPwd": "",
                    "IsuNo": f"A{code}",
                    "OrdQty": qty,
                    "OrdPrc": price,
                    "BnsTpCode": "1",  # 1=매도
                    "OrdprcPtnCode": ord_prc_ptn_cd,
                    "MgntrnCode": "000",
                    "LoanDt": "",
                    "OrdCndiTpCode": "0",
                }
            },
        )
        data = res.json()
        out = data.get("CSPAT00601OutBlock2", {})
        if out.get("OrdNo"):
            return OrderResult(success=True, order_no=str(out.get("OrdNo", "")),
                               filled_qty=qty, filled_price=price)
        return OrderResult(success=False, message=data.get("rsp_msg", "주문 실패"))

    async def modify_order(self, order_no: str, qty: int, price: float) -> OrderResult:
        res = await self.client.post(
            f"{self.base}/stock/order",
            headers=self._headers("CSPAT00701"),
            json={
                "CSPAT00701InBlock1": {
                    "OrgOrdNo": order_no,
                    "AcntNo": self.account_no,
                    "InptPwd": "",
                    "IsuNo": "",
                    "OrdQty": qty,
                    "OrdPrc": price,
                    "OrdprcPtnCode": "00",
                    "MktprcTpCode": "0",
                    "OrdCndiTpCode": "0",
                }
            },
        )
        data = res.json()
        out = data.get("CSPAT00701OutBlock2", {})
        if out.get("OrdNo"):
            return OrderResult(success=True, order_no=order_no, message="정정 완료")
        return OrderResult(success=False, message=data.get("rsp_msg", "정정 실패"))

    async def cancel_order(self, order_no: str) -> OrderResult:
        res = await self.client.post(
            f"{self.base}/stock/order",
            headers=self._headers("CSPAT00801"),
            json={
                "CSPAT00801InBlock1": {
                    "OrgOrdNo": order_no,
                    "AcntNo": self.account_no,
                    "InptPwd": "",
                    "IsuNo": "",
                    "OrdQty": 0,
                }
            },
        )
        data = res.json()
        out = data.get("CSPAT00801OutBlock2", {})
        if out.get("OrdNo"):
            return OrderResult(success=True, order_no=order_no, message="취소 완료")
        return OrderResult(success=False, message=data.get("rsp_msg", "취소 실패"))

    async def get_quote(self, code: str) -> StockQuote:
        res = await self.client.post(
            f"{self.base}/stock/market-data",
            headers=self._headers("t1102"),
            json={"t1102InBlock": {"shcode": code}},
        )
        data = res.json().get("t1102OutBlock", {})
        return StockQuote(
            code=code,
            name=data.get("hname", ""),
            price=float(data.get("price", 0) or 0),
            change=float(data.get("change", 0) or 0),
            change_rate=float(data.get("diff", 0) or 0),
            volume=int(data.get("volume", 0) or 0),
            open_price=float(data.get("open", 0) or 0),
            high=float(data.get("high", 0) or 0),
            low=float(data.get("low", 0) or 0),
        )

    async def get_orderbook(self, code: str) -> dict:
        res = await self.client.post(
            f"{self.base}/stock/market-data",
            headers=self._headers("t1호가"),
            json={"t1호가InBlock": {"shcode": code}},
        )
        data = res.json()
        asks = [{"price": float(data.get(f"offerho{i}", 0) or 0), "qty": int(data.get(f"offercnt{i}", 0) or 0)} for i in range(1, 6)]
        bids = [{"price": float(data.get(f"bidho{i}", 0) or 0), "qty": int(data.get(f"bidcnt{i}", 0) or 0)} for i in range(1, 6)]
        return {"code": code, "asks": asks, "bids": bids}
