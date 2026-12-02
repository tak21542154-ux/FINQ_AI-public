"""
키움증권 OpenAPI+ REST 어댑터
문서: https://openapi.kiwoom.com/
"""

import time
import uuid
import httpx
from .broker_base import BrokerAdapter, OrderResult, AccountBalance, StockQuote
from .oauth_token_life import token_expiry_from
from .http_reject_kind import http_reject_error

BASE_URL = "https://openapi.kiwoom.com:10000"
MOCK_URL = "https://openapi.kiwoom.com:10000"  # 모의투자 동일 엔드포인트, tr_cd 구분


class KiwoomBroker(BrokerAdapter):
    """
    키움증권 REST OpenAPI 어댑터
    """

    def __init__(self, is_mock: bool = False):
        self.is_mock = is_mock
        self.base = MOCK_URL if is_mock else BASE_URL
        self.token = ""
        # 증권사가 말해 준 만료 시각(epoch 초) · 0.0 = ⟪모른다⟫
        self.token_expires_at = 0.0
        self.app_key = ""
        self.app_secret = ""
        self.account_no = ""
        self.client = httpx.AsyncClient(timeout=10)

    async def connect(self, app_key: str, app_secret: str, account_no: str) -> bool:
        """증권사 API 연결"""
        self.app_key = app_key
        self.app_secret = app_secret
        self.account_no = account_no

        if self.is_mock:
            return True

        res = await self.client.post(
            f"{self.base}/oauth2/token",
            data={
                "grant_type": "client_credentials",
                "appkey": app_key,
                "secretkey": app_secret,
            },
        )
        if res.status_code == 200:
            body = res.json()
            if not isinstance(body, dict):
                # 꼴을 모르는 답을 「발급됐다」 로 읽지 않는다(§178).
                return False
            self.token = body.get("token", "")
            self.token_expires_at = token_expiry_from(body, time.time())
            return bool(self.token)
        return False

    def is_connected(self) -> bool:
        """오버라이드 — 토큰 보유 + ★증권사가 말해 준★ 만료 전.

        ★종전엔 언제나 False 였다★ 이 어댑터는 `self.connected` 를 한 번도
        세우지 않아 `BrokerAdapter.is_connected` 의
        `getattr(self, "connected", False)` 가 ⟪영원히 False⟫ 였다. 그래서
        `broker_registry.get_or_connect` 는 ★전략 점검마다★ 세션을 버리고
        (`연결 끊김 — 재연결 시도`) 어댑터를 새로 만들어 ★토큰을 다시 발급★
        했다 — 엔진은 점검마다 `get_adapter_async` 를 부르고
        (`scheduled_strategy_engine.py:4200`) 국내주식 실전 openapi 는
        `unified_registry.py:535` 에서 `get_or_connect` 로 내려온다.
        `"kiwoom"` 은 `STOCK_NO_ENDPOINT` 에 없어 어댑터가 실제로 만들어진다
        (= 고객 경로다). 발급 상한에 걸린 회는 `connect()` 가 False →
        `ConnectionError("증권사 연결 실패: kiwoom …")` 로 그 점검이 통째로
        죽었고, 버려진 `httpx.AsyncClient` 는 닫히지 않고 쌓였다.

        ★형제 어댑터가 2026-10-04 에 닫은 바로 그 구멍이다★
        `db_broker`·`ebest_broker` 가 같은 한 벌로 닫혔는데(`a0bcffd53`)
        그 회차의 셈에서 ★이 파일이 빠져 있었다★.

        ★만료를 모르는 회는 0글자 안 바뀐다★ 발급 응답이 `expires_in` 을 말해
        주지 않으면 `token_expires_at` 이 0.0 이고 여기서 False 다 — 종전처럼
        매번 다시 발급한다(죽은 토큰을 들고 있는 것보다 낫다 §178).
        모의(`is_mock`)는 토큰을 0개 받으므로 종전과 같이 False 다.
        """
        if not self.token:
            return False
        if self.token_expires_at <= 0:
            return False
        return time.time() < self.token_expires_at

    async def disconnect(self) -> None:
        """연결 해제"""
        await self.client.aclose()
        # ★닫은 연결을 「연결됨」 으로 말하지 않는다★ `client` 가 닫혔으므로 이
        #   어댑터로는 한 건도 못 나간다 — 토큰을 지워 `is_connected()` 가 False 다.
        self.token = ""
        self.token_expires_at = 0.0

    def _headers(self, tr_cd: str) -> dict:
        """헤더 구성"""
        return {
            "authorization": f"Bearer {self.token}",
            "appkey": self.app_key,
            "secretkey": self.app_secret,
            "tr_cd": tr_cd,
            "Content-Type": "application/json; charset=utf-8",
        }

    async def get_balance(self) -> AccountBalance:
        """계좌 잔고 조회. 조회 실패는 '0원' 이 아니다 — 사유를 담아 올려 보낸다(§178).

        ★조회 실패를 '0원' 으로 말하지 않는다(§178)★ 종전에는 HTTP 가 200 이 아니면
        `AccountBalance()`(예수금 0원·총평가 0원)를 돌려줬다. 한투 어댑터가 이미 고친
        것과 **같은 거짓말**이다(`hantu_broker.get_balance` — 2026-08-24 에 예수금
        4억 6,455만원 계좌가 '0원' 으로 보고된 자리). 키움에서 이 거짓말이 닿는 곳 ::
          · 잔고 화면이 「0원」 을 **사실처럼** 적는다(라우트는 예외를 받으면 칸을
            비우고 증권사가 알려 온 사유를 적게 이미 되어 있다 — `instances.py`
            `_empty(open_orders_error_reason(e))`).
          · `instance_manager._validate_broker_cached` 가 **죽은 키·만료 토큰을
            '유효' 로 읽는다** → 인스턴스가 「실행중」 으로 서서 조건만 감시하고
            주문은 전부 실패한다.
          · 잔고 % 로 사이즈를 잡는 전략이 0원으로 계산해 **영영 진입하지 않는다**.
        """
        if self.is_mock:
            return AccountBalance(
                total_asset=10_000_000.0,
                available_cash=10_000_000.0,
                stock_value=0.0,
                total_pnl=0.0,
                pnl_rate=0.0,
            )

        tr_cd = "opw00004"
        res = await self.client.post(
            f"{self.base}/api/dostk/acnt",
            headers=self._headers(tr_cd),
            json={},
        )
        data = self._balance_body(res)
        # 공식: return_code 정상:0, 나머지:에러 (`kiwoom_condition_ws._raise_if_error`
        #   가 같은 규약을 같은 문장으로 쓴다). ★칸이 없으면 없다고만 말한다★ —
        #   「return_code 가 0 이었다」 고 지어내지 않는다(§178).
        code = data.get("return_code")
        if code is not None and code not in (0, "0"):
            raise RuntimeError(
                f"키움 잔고 조회 실패 — {data.get('return_msg') or '사유 미상'} "
                f"(return_code={code!r})")
        return AccountBalance(
            total_asset=data.get("total_asset", 0.0),
            available_cash=data.get("available_cash", 0.0),
            stock_value=data.get("stock_value", 0.0),
            total_pnl=data.get("total_pnl", 0.0),
            pnl_rate=data.get("pnl_rate", 0.0),
        )

    @staticmethod
    def _balance_body(res) -> dict:
        """잔고 응답에서 **읽을 수 있는 본문**만 낸다 — 못 읽으면 사유를 올려 보낸다.

        ★본문을 그대로 메시지에 싣지 않는다★ 잔고 응답에는 계좌 숫자가 들어 있고,
        사유는 라우트(`open_orders_error_reason`)를 거쳐 고객 화면에 그대로 적힌다.
        그래서 담는 것은 **HTTP 상태와 증권사가 준 사유 문구**뿐이다.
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
            msg = body.get("return_msg") or body.get("msg1") or "사유 미상"
            # ★⟪키움이 자격증명을 거절한 회⟫ 를 목록이 적게 한다 (2026-10-14)★
            #   종전에는 ★모든★ 실패가 `RuntimeError` 였다 ⇒
            #   `instance_sync_engine._sync_one` 의 잣대
            #   (`upstream_error_kind(exc) == "auth"`)가 ★언제나 `unknown`★ 이라,
            #   [시작] 때는 통한 키움 계좌의 앱키가 ⟪도는 중에⟫ 폐기·변경되거나
            #   IP 허용 목록이 바뀌어도 계좌 목록은 그 계좌를 ★멀쩡한 계좌와 한
            #   픽셀도 다르지 않게★ 그렸다 — 고객은 주문이 전부 거절될 때까지
            #   그것을 몰랐다(한투가 `c2edfb7c6` 로 닫은 자리의 키움 몫이다).
            #   ★고객이 읽는 문구는 한 글자도 안 바뀐다★ 갈래만 갈랐다.
            #   ★`return_code` 갈래는 아직 0줄이다(§178)★ 키움은 거절을 200 +
            #   `return_code` 로 주는 회도 있는데(아래 `get_holdings` 주석의 실측),
            #   ⟪그 중 어느 값이 자격증명 거절인가⟫ 를 적은 것이 이 저장소에
            #   ★0건★ 이다 — 추측으로 고르면 멀쩡한 계좌에 없는 병을 적으므로
            #   그 갈래는 종전과 한 바이트도 같다(BACKLOG ㊁⁷⑴).
            raise http_reject_error(
                f"키움 잔고 조회 실패 — {msg} "
                f"(HTTP {status if status is not None else '응답에 없음'})",
                status)
        return body

    async def get_holdings(self):
        """보유 종목 조회. 조회 실패 시 None(§178 — []와 구분).

        ★«못 물었다» 를 «보유 0건» 으로 말하지 않는다(§178)★ 종전에는 HTTP 가 200 이
        아니면 `[]` 를 돌려줬고, 200 + `return_code` 에러(키움은 거절도 200 으로 준다 —
        바로 위 `get_balance` 와 `kiwoom_condition_ws._raise_if_error` 가 같은 규약을
        쓴다)도 `data.get("list", [])` 가 비어 ★같은 `[]`★ 였다. 받는 쪽은 그 `[]` 를
        「물어봤고 보유가 없다」로 읽는다 — `account.py get_holdings` 는 실패를
        `None`/예외로만 세어(`X-Holdings-Unreachable`) 화면이 「못 물어본 계좌가 N개」를
        말하게 하는데, `[]` 는 그 수에 안 들어간다. 그래서 폰 계좌 탭은 남은 목록을
        ★전부★ 로 읽고 0건이면 「아직 체결된 종목이 없습니다」라고 ★단정★ 했다.
        한투가 이미 쓰는 규약(`hantu_broker.get_holdings` — 「조회 실패 시 None
        (§178 — []와 구분)」)을 키움도 그대로 쓴다.
        ★`[]` 는 한 자도 안 바뀐다★ 그것은 「물어봤고 보유가 없다」다.
        """
        if self.is_mock:
            return [
                {
                    "code": "005930",
                    "name": "삼성전자",
                    "qty": 10,
                    "avg_price": 74800,
                    "current_price": 74800,
                    "pnl": 0,
                },
                {
                    "code": "000660",
                    "name": "SK하이닉스",
                    "qty": 5,
                    "avg_price": 182000,
                    "current_price": 182000,
                    "pnl": 0,
                },
            ]

        tr_cd = "opw11004"
        try:
            res = await self.client.post(
                f"{self.base}/api/dostk/acnt",
                headers=self._headers(tr_cd),
                json={},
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
        # 공식: return_code 정상:0, 나머지:에러(`get_balance` 와 같은 한 줄).
        # ★칸이 없으면 없다고만 본다★ — 「0 이었다」 고 지어내지 않는다(§178).
        code = data.get("return_code")
        if code is not None and code not in (0, "0"):
            return None
        # ★`list` 칸이 없는 회는 종전과 똑같이 「보유 없음」 이다★ 키움이 미보유를
        #   어떤 꼴로 주는지(빈 배열인지 칸이 없는지)는 ★실응답으로 본 적이 없어★
        #   모른다 — 모르는 것을 실패로 바꿔 세면 멀쩡한 빈 계좌가 「못 물었다」가 된다.
        rows = data.get("list") or []
        if not isinstance(rows, list):
            return None
        holdings = []
        for item in rows:
            if not isinstance(item, dict):
                return None
            holdings.append(
                {
                    "code": item.get("code", ""),
                    "name": item.get("name", ""),
                    "qty": item.get("qty", 0),
                    "avg_price": item.get("avg_price", 0),
                    "current_price": item.get("cur_price", 0),
                    "pnl": item.get("pnl", 0),
                }
            )
        return holdings

    async def buy(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        """매수 주문"""
        if self.is_mock:
            return OrderResult(
                success=True,
                order_no=f"MOCK-{uuid.uuid4().hex[:8].upper()}",
                filled_qty=qty,
                filled_price=price,
            )

        tr_cd = "opw11004"
        res = await self.client.post(
            f"{self.base}/api/dostk/acnt",
            headers=self._headers(tr_cd),
            json={
                "code": code,
                "qty": qty,
                "price": price,
                "order_type": order_type,
            },
        )
        if res.status_code == 200:
            data = res.json()
            return OrderResult(
                success=True,
                order_no=data.get("order_no", ""),
                filled_qty=data.get("filled_qty", 0),
                filled_price=data.get("filled_price", 0),
            )
        return OrderResult(success=False, order_no="", filled_qty=0, filled_price=0)

    async def sell(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        """매도 주문"""
        if self.is_mock:
            return OrderResult(
                success=True,
                order_no=f"MOCK-{uuid.uuid4().hex[:8].upper()}",
                filled_qty=qty,
                filled_price=price,
            )

        tr_cd = "opw11005"
        res = await self.client.post(
            f"{self.base}/api/dostk/acnt",
            headers=self._headers(tr_cd),
            json={
                "code": code,
                "qty": qty,
                "price": price,
                "order_type": order_type,
            },
        )
        if res.status_code == 200:
            data = res.json()
            return OrderResult(
                success=True,
                order_no=data.get("order_no", ""),
                filled_qty=data.get("filled_qty", 0),
                filled_price=data.get("filled_price", 0),
            )
        return OrderResult(success=False, order_no="", filled_qty=0, filled_price=0)

    async def modify_order(self, order_no: str, qty: int, price: float) -> OrderResult:
        """주문 정정"""
        if self.is_mock:
            return OrderResult(success=True, order_no=order_no, filled_qty=qty, filled_price=price)

        tr_cd = "opw11006"
        res = await self.client.post(
            f"{self.base}/api/dostk/acnt",
            headers=self._headers(tr_cd),
            json={
                "order_no": order_no,
                "qty": qty,
                "price": price,
            },
        )
        if res.status_code == 200:
            data = res.json()
            return OrderResult(
                success=True,
                order_no=order_no,
                filled_qty=data.get("filled_qty", 0),
                filled_price=data.get("filled_price", 0),
            )
        return OrderResult(success=False, order_no=order_no, filled_qty=0, filled_price=0)

    async def cancel_order(self, order_no: str) -> OrderResult:
        """주문 취소"""
        if self.is_mock:
            return OrderResult(success=True, order_no=order_no, filled_qty=0, filled_price=0)

        tr_cd = "opw11007"
        res = await self.client.post(
            f"{self.base}/api/dostk/acnt",
            headers=self._headers(tr_cd),
            json={
                "order_no": order_no,
            },
        )
        if res.status_code == 200:
            data = res.json()
            return OrderResult(
                success=True,
                order_no=order_no,
                filled_qty=data.get("filled_qty", 0),
                filled_price=data.get("filled_price", 0),
            )
        return OrderResult(success=False, order_no=order_no, filled_qty=0, filled_price=0)

    async def _get_quote_legacy(self, code: str) -> StockQuote:
        """[deprecated] 아래 get_quote(OPW20007 기반)로 대체됨 — 중복 정의로 이 메서드는
        파이썬에서 가려져 호출되지 않음. MOCK_STOCKS 미정의 NameError 제거 위해 보존만."""
        if self.is_mock:
            return StockQuote(
                code=code,
                name="Mock",
                price=50000,
                change=0,
                change_rate=0,
                volume=0,
                open_price=0,
                high=0,
                low=0,
            )

        tr_cd = "opw11004"
        res = await self.client.post(
            f"{self.base}/api/dostk/acnt",
            headers=self._headers(tr_cd),
            json={
                "code": code,
            },
        )
        if res.status_code == 200:
            data = res.json()
            return StockQuote(
                code=code,
                name=data.get("name", ""),
                price=data.get("price", 0),
                change=data.get("change", 0),
                change_rate=data.get("change_rate", 0),
                volume=data.get("volume", 0),
                open_price=data.get("open_price", 0),
                high=data.get("high", 0),
                low=data.get("low", 0),
            )
        return StockQuote(
            code=code,
            name="Mock",
            price=50000,
            change=0,
            change_rate=0,
            volume=0,
            open_price=0,
            high=0,
            low=0,
        )

    async def get_orderbook(self, code: str) -> dict:
        """호가 조회"""
        if self.is_mock:
            return {
                "code": code,
                "asks": [
                    {"price": 50000, "qty": 1000},
                    {"price": 50100, "qty": 2000},
                ],
                "bids": [
                    {"price": 49900, "qty": 1500},
                    {"price": 49800, "qty": 2500},
                ],
            }

        tr_cd = "opw11003"
        res = await self.client.post(
            f"{self.base}/api/dostk/acnt",
            headers=self._headers(tr_cd),
            json={
                "code": code,
            },
        )
        if res.status_code == 200:
            data = res.json()
            return {
                "code": code,
                "asks": [
                    {"price": data.get("ask1", 0), "qty": data.get("ask1_qty", 0)},
                    {"price": data.get("ask2", 0), "qty": data.get("ask2_qty", 0)},
                ],
                "bids": [
                    {"price": data.get("bid1", 0), "qty": data.get("bid1_qty", 0)},
                    {"price": data.get("bid2", 0), "qty": data.get("bid2_qty", 0)},
                ],
            }
        return {
            "code": code,
            "asks": [],
            "bids": [],
        }

    @staticmethod
    def _num(v):
        """금액·수량 칸을 숫자로 읽는다 — 못 읽으면 None(0 으로 넘겨짚지 않는다).

        키움 응답은 같은 칸을 숫자로도 문자열로도 준다(`"75,000"`). 종전 `int(...)`
        는 그런 회에 `ValueError` 를 날려, 고객 화면에 증권사 사유가 아니라
        파이썬 오류 문구가 적힐 자리였다.
        """
        if v is None or isinstance(v, bool):
            return None
        if isinstance(v, (int, float)):
            return float(v)
        try:
            return float(str(v).replace(",", "").strip())
        except (TypeError, ValueError):
            return None

    async def get_quote(self, code: str) -> StockQuote:
        """실시간 시세 조회 (키움 OPW20007 TR).

        ★조회 실패를 「현재가 0원」 으로 조용히 말하지 않는다(§178)★ 종전에는
        ⑴ HTTP 가 200 이 아니면 호가로 폴백하고 그 호가도 비면 **현재가 0원**을,
        ⑵ 키움이 **거절도 HTTP 200 으로 주는** 규약(바로 위 `get_balance`·
          `get_holdings` 와 `kiwoom_condition_ws._raise_if_error` 가 같은 규약을
          쓴다) 때문에 200 + `return_code` 에러에서도 `cur_pr` 가 없어 **같은
          0원**을 돌려줬다. 어느 쪽도 서버에 사유를 **한 글자도** 남기지 않았다.
        ★0원이 닿는 곳★ 예약매매 엔진이 그 0 을 '시세 없음' 으로 읽어
        (`scheduled_strategy_engine._get_current_price` → `current_price <= 0`)
        그 회차 점검을 통째로 건너뛰고, 고객 화면에는 「시세를 가져오지 못해
        이번 점검을 건너뛰었습니다.」 ★한 줄만★ 찍혔다 — 종목코드가 틀렸는지
        키가 죽었는지 증권사가 막았는지 고객이 알 길이 없었다.
        ★그래서 사유를 올려 보낸다★ 엔진은 예외를 이미 받고 있고(같은 자리에서
        점검을 건너뛴다 — 매매 판단은 한 줄도 안 바뀐다), 이제 그 사유를 점검
        기록에 적는다.
        ★가짜 가격은 0개다★ 호가 폴백이 **쓸 수 있는 값**을 주는 회는 종전과
        똑같이 그 값을 쓴다 — 없을 때 0원을 사실처럼 말하지 않을 뿐이다.
        ★실자금 주문 경로 0줄★ `buy`·`sell`·`modify_order`·`cancel_order` 는
        이 메서드를 부르지 않는다(가격을 인자로 받는다).
        """
        if self.is_mock:
            ob = await self.get_orderbook(code)
            best_ask = ob["asks"][0]["price"] if ob.get("asks") else 50000
            return StockQuote(
                code=code,
                name="Mock",
                price=best_ask,
                change=0,
                change_rate=0.0,
                volume=0,
                open_price=0,
                high=0,
                low=0,
            )

        tr_cd = "OPW20007"
        res = await self.client.post(
            f"{self.base}/api/dostk/mrkcond",
            headers=self._headers(tr_cd),
            json={"stk_cd": code},
        )
        status = getattr(res, "status_code", None)
        body: dict = {}
        try:
            parsed = res.json()
        except Exception:  # noqa: BLE001 — 본문이 JSON 이 아닌 회(502 HTML 등)
            parsed = None
        if isinstance(parsed, dict):
            body = parsed

        if status == 200:
            if parsed is not None and not isinstance(parsed, dict):
                raise RuntimeError(
                    f"키움 시세 조회 실패 — 응답 본문이 시세가 아닙니다 (종목 {code})")
            if parsed is None:
                raise RuntimeError(
                    f"키움 시세 조회 실패 — 응답 본문을 읽을 수 없습니다 (종목 {code})")
            # 공식: return_code 정상:0, 나머지:에러. ★칸이 없으면 없다고만 본다★ —
            #   「0 이었다」 고 지어내지 않는다(§178 · `get_balance` 와 같은 한 줄).
            rc = body.get("return_code")
            if rc is not None and rc not in (0, "0"):
                raise RuntimeError(
                    f"키움 시세 조회 실패 — {body.get('return_msg') or '사유 미상'} "
                    f"(return_code={rc!r})")
            price = self._num(body.get("cur_pr"))
            if price is None:
                # ★0원은 어떤 종목의 현재가도 아니다★ 보유 수량의 0 과 달리 여기서
                #   0 은 '맞는 답' 일 수가 없어, 칸이 없으면 실패로 센다.
                raise RuntimeError(
                    f"키움 시세 조회 실패 — 현재가 칸(cur_pr)이 응답에 없습니다 "
                    f"(종목 {code})")
            return StockQuote(
                code=code,
                name=body.get("stk_nm", ""),
                price=price,
                change=self._num(body.get("pred_pre")) or 0,
                change_rate=self._num(body.get("flu_rt")) or 0.0,
                volume=int(self._num(body.get("trde_qty")) or 0),
                open_price=self._num(body.get("opn_pr")) or 0,
                high=self._num(body.get("hgh_pr")) or 0,
                low=self._num(body.get("low_pr")) or 0,
            )

        # 호가에서 현재가 폴백 — ★쓸 수 있는 값이 오면 종전과 똑같이 그것을 쓴다★
        try:
            ob = await self.get_orderbook(code)
        except Exception:  # noqa: BLE001 — 폴백이 실패해도 사유는 원래 거절이다
            ob = {}
        asks = (ob or {}).get("asks") or []
        first = asks[0] if asks else None
        best_ask = self._num(first.get("price")) if isinstance(first, dict) else None
        if best_ask is not None and best_ask > 0:
            return StockQuote(
                code=code,
                name="",
                price=best_ask,
                change=0,
                change_rate=0.0,
                volume=0,
                open_price=0,
                high=0,
                low=0,
            )
        raise RuntimeError(
            f"키움 시세 조회 실패 — "
            f"{body.get('return_msg') or body.get('msg1') or '사유 미상'} "
            f"(HTTP {status if status is not None else '응답에 없음'})"
        )