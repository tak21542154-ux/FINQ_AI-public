"""DB금융투자증권 API 어댑터
문서: https://openapi.db-fi.com/
"""
import time

import httpx
from .broker_base import BrokerAdapter, OrderResult, AccountBalance, StockQuote
from .oauth_token_life import token_expiry_from
# ★⟪HTTP 로 자격증명을 거절한 회⟫ 를 가르는 한 벌★ `http_reject_kind.py`.
#   키움(`ab3251a59`)이 세운 그 한 벌이다 — 베껴 쓰면 ⟪증권사마다 다른 말을
#   하는 계좌 목록⟫ 이 된다(그 모듈의 주석이 왜 한 벌인지 적는다).
from .http_reject_kind import http_reject_error

BASE_URL = "https://openapi.db-fi.com"
MOCK_URL = "https://openapi.db-fi.com/sandbox"


class DBBroker(BrokerAdapter):
    """DB금융투자증권 OpenAPI 어댑터"""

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

        res = await self.client.post(f"{self.base}/oauth2/token", json={
            "grant_type": "client_credentials",
            "appkey": app_key,
            "appsecret": app_secret,
        })
        if res.status_code == 200:
            body = res.json()
            if not isinstance(body, dict):
                # 꼴을 모르는 답을 「발급됐다」 로 읽지 않는다(§178).
                return False
            self.token = body.get("access_token", "")
            self.token_expires_at = token_expiry_from(body, time.time())
            # ★종전엔 `access_token` 이 0글자인 200 도 「연결 성공」 이었다★
            #   그러면 `broker_registry.get_or_connect` 가 `ConnectionError` 를
            #   안 올려, 고객 계좌가 「연결됨」 으로 선 채 모든 조회가 401 로
            #   떨어졌다. 형제 `HantuBroker._issue_token` 과 같은 한 줄이다.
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
        `connect()` 가 False → `ConnectionError("증권사 연결 실패: db …")` 로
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

    def _headers(self, tr_id: str) -> dict:
        return {
            "authorization": f"Bearer {self.token}",
            "appkey": self.app_key,
            "appsecret": self.app_secret,
            "tr_id": tr_id,
            "Content-Type": "application/json; charset=utf-8",
        }

    async def get_balance(self) -> AccountBalance:
        """계좌 잔고 조회. 조회 실패는 '0원' 이 아니다 — 사유를 담아 올려 보낸다(§178).

        ★조회 실패를 「0원」 으로 말하지 않는다(§178)★ 종전에는 `res.json()` 을
        ★`status_code` 도 `rt_cd` 도 보지 않고★ 읽어 `data.get("output2", [{}])[0]`
        로 떨어뜨렸다 — 이 어댑터는 KIS 규약(`TTTC3320R`)이고 거절 본문에는
        `output2` 가 아예 없으니 ★총자산·예수금·주식평가·평가손익이 모두 0원★ 이
        되었다. 고객은 그것을 「살 돈이 없다」로 읽는다. 한투가 2026-08-24 에 고친
        그 거짓말이다(예수금 4억 6,455만원 계좌가 「0원」으로 보고된 실측) ·
        키움 `1600374f5` · LS `189173d69` · Alpaca `d7d3a387e` 와 같은 자리다.

        ★이 거짓말이 닿는 곳 — 받는 쪽은 진작부터 예외를 기다렸다★
          · `GET /api/instances/{id}/stock-balance`(`instances.py:1977`)는
            `except Exception` 에서 칸을 비우고 `open_orders_error_reason(e)` 로
            사유를 적는다 — 0원을 주면 그 사유 자리가 영영 비고 「0원」 이 사실처럼
            적힌다.
          · `instance_manager._validate_broker_cached`(`:1625`)는 ★예외만을★
            「키가 죽었다」로 읽는다 → 0원을 주면 죽은 앱키·만료 토큰이 '유효' 로
            통과해 인스턴스가 「실행중」 으로 서서 조건만 감시하고 주문은 전부
            실패한다.
          · `instance_sync_engine._fetch_balance`(`:466`)도 예외만 「못 물었다」로
            세어 재시도 간격을 잡는다.
          · 잔고 % 로 사이즈를 잡는 전략은 0원으로 계산해 ★영영 진입하지 않는다★.

        ★판정은 이 파일이 이미 쓰는 한 줄이다 — 새 규약 0개★ 같은 파일의
        `buy`·`sell`·`modify_order`·`cancel_order` 가 모두 `rt_cd == "0"` 을 성공으로
        읽고 사유를 `msg1` 에서 꺼낸다(`db_broker.py` 주문 네 자리) · 그리고
        `get_holdings`(`f8f282ed1`)가 ★같은 TR·같은 주소★ 에서 이미 `rt_cd == "0"`
        을 성공으로 읽는다(INQR_DVSN 만 다르다).

        ★0 이 맞는 답인 회는 0 그대로다★ `rt_cd == "0"` 이고 요약 블록이 있는데
        칸이 비었으면 조회는 성공이다 — 그 회의 0 은 참이다.
        """
        tr_id = "VTTS3320R" if self.is_mock else "TTTC3320R"
        cano = self.account_no[:8]
        acnt = self.account_no[8:]

        res = await self.client.get(
            f"{self.base}/uapi/domestic-stock/v1/trading/inquire-balance",
            headers=self._headers(tr_id),
            params={"CANO": cano, "ACNT_PRDT_CD": acnt, "INQR_DVSN": "02"},
        )
        data = self._balance_body(res)
        # ★거절 본문에는 `output2` 가 없다 — 그 회를 「0원」 으로 말하지 않는다★
        if str(data.get("rt_cd", "")) != "0":
            raise RuntimeError(
                f"DB금융투자 잔고 조회 실패 — {data.get('msg1') or '사유 미상'} "
                f"(rt_cd={data.get('rt_cd')!r})")
        rows = data.get("output2")
        if not isinstance(rows, list) or not rows or not isinstance(rows[0], dict):
            # 200 + rt_cd 0 인데 요약 블록이 없다 — 모양을 모르는 답이다.
            raise RuntimeError(
                "DB금융투자 잔고 조회 실패 — 응답에 output2 요약 블록이 없습니다")
        output2 = rows[0]

        try:
            return AccountBalance(
                total_asset=float(output2.get("tot_evlu_amt", 0)),
                available_cash=float(output2.get("dnca_tot_amt", 0)),
                stock_value=float(output2.get("scts_evlu_amt", 0)),
                total_pnl=float(output2.get("evlu_pfls_smtl_amt", 0)),
                pnl_rate=0.0,
            )
        except (TypeError, ValueError) as exc:
            # 200 이고 블록도 있는데 금액 칸이 숫자가 아니다 — 0 으로 넘겨짚지 않는다.
            raise RuntimeError(
                "DB금융투자 잔고 조회 실패 — 응답의 금액 칸을 숫자로 읽지 못했습니다"
            ) from exc

    @staticmethod
    def _balance_body(res) -> dict:
        """잔고 응답에서 **읽을 수 있는 본문**만 낸다 — 못 읽으면 사유를 올려 보낸다.

        ★본문을 그대로 메시지에 싣지 않는다★ 잔고 응답에는 계좌 숫자가 들어 있고,
        사유는 라우트(`open_orders_error_reason`)를 거쳐 고객 화면에 그대로 적힌다.
        그래서 담는 것은 ★HTTP 상태와 증권사가 준 사유 문구(`msg1`)★ 뿐이다.
        키움(`1600374f5`)·LS(`189173d69`) 의 같은 이름 같은 꼴이다.

        ★⟪DB금융투자가 자격증명을 거절한 회⟫ 를 목록이 적게 한다 (2026-10-14)★
        종전에는 ★모든★ 실패가 `RuntimeError` 였다 ⇒
        `instance_sync_engine._sync_one` 의 잣대(`upstream_error_kind(exc) ==
        "auth"`)가 ★언제나 `unknown`★ 이라, [시작] 때는 통한 DB금융투자 계좌의
        앱키가 ⟪도는 중에⟫ 폐기·변경되거나 IP 허용 목록이 바뀌어도 계좌 목록은
        그 계좌를 ★멀쩡한 계좌와 한 픽셀도 다르지 않게★ 그렸다 — 고객은 주문이
        전부 거절될 때까지 그것을 몰랐다. 한투가 `c2edfb7c6` · 키움이
        `ab3251a59` 로 닫은 자리의 ★DB금융투자 몫★ 이다.

        ★이 어댑터는 그 거절을 받을 수 있다 — 소스로 셌다★ `is_connected()` 는
        ⟪증권사가 말해 준 만료 전⟫ 이면 True 라(`a0bcffd53`), 그 시각 전에 키가
        폐기되거나 IP 허용 목록이 바뀐 회에는 ★낡은 토큰을 그대로 실어 보내고★
        게이트웨이가 401·403 으로 거절한다.

        ★고객이 읽는 문구는 한 글자도 안 바뀐다★ 갈래만 갈랐다.
        ★`rt_cd` 갈래는 이 조각에 0줄이다(§178)★ 200 + `rt_cd != "0"` 거절 중
        ⟪어느 `msg_cd` 가 자격증명 거절인가⟫ 를 DB금융투자 실응답으로 적은 것이
        이 저장소에 ★0건★ 이다 — 한투가 `auth` 로 올리는 회는 ⟪갓 발급받은
        토큰을 그 자리에서 다시 토큰류(`EGW00121`)로 거절한 회⟫ 하나인데, 그
        코드는 KIS 게이트웨이 실측이고 DB금융투자 게이트웨이가 같은 코드를
        쓰는지 ★본 적이 없다★. 추측으로 고르면 멀쩡한 계좌에 없는 병을 적으므로
        그 갈래는 종전과 한 바이트도 같다.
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
            msg = body.get("msg1") or body.get("msg_cd") or "사유 미상"
            raise http_reject_error(
                f"DB금융투자 잔고 조회 실패 — {msg} "
                f"(HTTP {status if status is not None else '응답에 없음'})",
                status)
        return body

    async def get_holdings(self):
        """보유 종목 조회. 조회 실패 시 None(§178 — []와 구분).

        ★«못 물었다» 를 «보유 0건» 으로 말하지 않는다(§178)★ 종전에는 `res.json()` 을
        ★`status_code` 도 `rt_cd` 도 보지 않고★ 바로 읽어 `data.get("output1", [])`
        로 떨어뜨렸다 — 이 어댑터는 KIS 규약(`TTTC3320R`)이고 거절 본문에는
        `output1` 이 아예 없으니 ★미보유와 똑같은 `[]`★ 가 됐다. 받는 쪽은 그 `[]` 를
        「물어봤고 보유가 없다」로 읽는다(`account.py get_holdings` 는 실패를
        `None`/예외로만 세어 `X-Holdings-Unreachable` 에 싣고, `[]` 는 그 수에 안
        들어간다) — 그래서 폰 계좌 탭은 남은 목록을 ★전부★ 로 읽고 0건이면
        「아직 체결된 종목이 없습니다」라고 ★단정★ 했다.

        ★판정은 이 파일이 이미 쓰는 한 줄이다 — 새 규약 0개★ 같은 파일의
        `buy`·`sell`·`modify_order`·`cancel_order` 가 모두 `rt_cd == "0"` 을 성공으로
        읽는다(`db_broker.py:108·127·148·170`). 한투(`hantu_broker.get_holdings`)·
        키움(`37d015080`)·Alpaca(`e01fa9f08`)·LS(`26e8bec5c`)가 쓰는 규약과 같다.
        ★`[]` 는 한 자도 안 바뀐다★ `rt_cd == "0"` 인데 `output1` 이 없거나 비어
        있으면 ★참으로 보유가 0줄★ 이다(「물어봤고 보유가 없다」).
        """
        tr_id = "VTTS3320R" if self.is_mock else "TTTC3320R"
        cano = self.account_no[:8]
        acnt = self.account_no[8:]

        try:
            res = await self.client.get(
                f"{self.base}/uapi/domestic-stock/v1/trading/inquire-balance",
                headers=self._headers(tr_id),
                params={"CANO": cano, "ACNT_PRDT_CD": acnt, "INQR_DVSN": "01"},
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
        # ★거절 본문에는 `output1` 이 없다 — 그 회를 「보유 0건」 으로 말하지 않는다★
        if str(data.get("rt_cd", "")) != "0":
            return None
        rows = data.get("output1") or []
        if not isinstance(rows, list):
            return None
        holdings = []
        for item in rows:
            if not isinstance(item, dict):
                return None
            holdings.append({
                "code": item.get("pdno", ""),
                "name": item.get("prdt_name", ""),
                "qty": int(item.get("hldg_qty", 0)),
                "avg_price": float(item.get("pchs_avg_pric", 0)),
                "cur_price": float(item.get("prpr", 0)),
                "pnl": float(item.get("evlu_pfls_amt", 0)),
                "pnl_rate": float(item.get("evlu_pfls_rt", 0)),
            })
        return holdings

    async def buy(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        tr_id = "VTTS0802U" if self.is_mock else "TTTC0802U"
        cano = self.account_no[:8]
        acnt = self.account_no[8:]
        ord_dvsn = "00" if order_type == "지정가" else "01"

        res = await self.client.post(
            f"{self.base}/uapi/domestic-stock/v1/trading/order-cash",
            headers=self._headers(tr_id),
            json={"CANO": cano, "ACNT_PRDT_CD": acnt, "PDNO": code,
                  "ORD_DVSN": ord_dvsn, "ORD_QTY": str(qty), "ORD_UNPR": str(int(price))},
        )
        data = res.json()
        if data.get("rt_cd") == "0":
            return OrderResult(success=True, order_no=data.get("output", {}).get("ODNO", ""),
                               filled_qty=qty, filled_price=price)
        return OrderResult(success=False, message=data.get("msg1", "주문 실패"))

    async def sell(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        tr_id = "VTTS0801U" if self.is_mock else "TTTC0801U"
        cano = self.account_no[:8]
        acnt = self.account_no[8:]
        ord_dvsn = "00" if order_type == "지정가" else "01"

        res = await self.client.post(
            f"{self.base}/uapi/domestic-stock/v1/trading/order-cash",
            headers=self._headers(tr_id),
            json={"CANO": cano, "ACNT_PRDT_CD": acnt, "PDNO": code,
                  "ORD_DVSN": ord_dvsn, "ORD_QTY": str(qty), "ORD_UNPR": str(int(price)),
                  "SLL_TYPE": "01"},
        )
        data = res.json()
        if data.get("rt_cd") == "0":
            return OrderResult(success=True, order_no=data.get("output", {}).get("ODNO", ""),
                               filled_qty=qty, filled_price=price)
        return OrderResult(success=False, message=data.get("msg1", "주문 실패"))

    async def modify_order(self, order_no: str, qty: int, price: float,
                           org_branch_no: str = "") -> OrderResult:
        """정정 주문 (order-rvsecncl, RVSE_CNCL_DVSN_CD=01). 실패 시 정직하게 success=False."""
        tr_id = "VTTS0803U" if self.is_mock else "TTTC0803U"
        cano = self.account_no[:8]
        acnt = self.account_no[8:]
        res = await self.client.post(
            f"{self.base}/uapi/domestic-stock/v1/trading/order-rvsecncl",
            headers=self._headers(tr_id),
            json={"CANO": cano, "ACNT_PRDT_CD": acnt,
                  "KRX_FWDG_ORD_ORGNO": org_branch_no, "ORGN_ODNO": order_no,
                  "ORD_DVSN": "00", "RVSE_CNCL_DVSN_CD": "01",
                  "ORD_QTY": str(int(qty)), "ORD_UNPR": str(int(price)),
                  "QTY_ALL_ORD_YN": "N"},
        )
        data = res.json()
        if data.get("rt_cd") == "0":
            return OrderResult(success=True,
                               order_no=data.get("output", {}).get("ODNO", order_no),
                               filled_qty=0, filled_price=price,
                               message="정정 접수")
        return OrderResult(success=False, order_no=order_no,
                           message=data.get("msg1", "정정 실패"))

    async def cancel_order(self, order_no: str, org_branch_no: str = "") -> OrderResult:
        """취소 주문 (order-rvsecncl, RVSE_CNCL_DVSN_CD=02, 잔량 전부). 실패 시 success=False."""
        tr_id = "VTTS0803U" if self.is_mock else "TTTC0803U"
        cano = self.account_no[:8]
        acnt = self.account_no[8:]
        res = await self.client.post(
            f"{self.base}/uapi/domestic-stock/v1/trading/order-rvsecncl",
            headers=self._headers(tr_id),
            json={"CANO": cano, "ACNT_PRDT_CD": acnt,
                  "KRX_FWDG_ORD_ORGNO": org_branch_no, "ORGN_ODNO": order_no,
                  "ORD_DVSN": "00", "RVSE_CNCL_DVSN_CD": "02",
                  "ORD_QTY": "0", "ORD_UNPR": "0", "QTY_ALL_ORD_YN": "Y"},
        )
        data = res.json()
        if data.get("rt_cd") == "0":
            return OrderResult(success=True,
                               order_no=data.get("output", {}).get("ODNO", order_no),
                               message="취소 접수")
        return OrderResult(success=False, order_no=order_no,
                           message=data.get("msg1", "취소 실패"))

    async def get_quote(self, code: str) -> StockQuote:
        res = await self.client.get(
            f"{self.base}/uapi/domestic-stock/v1/quotations/inquire-price",
            headers=self._headers("FHKST01010100"),
            params={"FID_COND_MRKT_DIV_CD": "J", "FID_INPUT_ISCD": code},
        )
        data = res.json().get("output", {})
        return StockQuote(
            code=code, name=data.get("hts_kor_isnm", ""),
            price=float(data.get("stck_prpr", 0)),
            change=float(data.get("prdy_vrss", 0)),
            change_rate=float(data.get("prdy_ctrt", 0)),
            volume=int(data.get("acml_vol", 0)),
            open_price=float(data.get("stck_oprc", 0)),
            high=float(data.get("stck_hgpr", 0)),
            low=float(data.get("stck_lwpr", 0)),
        )

    async def get_orderbook(self, code: str) -> dict:
        res = await self.client.get(
            f"{self.base}/uapi/domestic-stock/v1/quotations/inquire-asking-price-exp-ccn",
            headers=self._headers("FHKST01010200"),
            params={"FID_COND_MRKT_DIV_CD": "J", "FID_INPUT_ISCD": code},
        )
        data = res.json().get("output1", {})
        asks = [{"price": float(data.get(f"askp{i}", 0)), "qty": int(data.get(f"askp_rsqn{i}", 0))} for i in range(1, 6)]
        bids = [{"price": float(data.get(f"bidp{i}", 0)), "qty": int(data.get(f"bidp_rsqn{i}", 0))} for i in range(1, 6)]
        return {"code": code, "asks": asks, "bids": bids}
