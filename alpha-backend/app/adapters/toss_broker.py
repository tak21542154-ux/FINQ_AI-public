"""토스증권 OpenAPI 어댑터
문서: https://openapi.tossinvest.com/
"""
import httpx
from .broker_base import BrokerAdapter, OrderResult, AccountBalance, StockQuote

BASE_URL = "https://openapi.tossinvest.com"
MOCK_URL = "https://openapi.tossinvest.com/sandbox"  # 모의투자(샌드박스)


class TossBroker(BrokerAdapter):
    """토스증권 REST OpenAPI 어댑터"""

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
            f"{self.base}/api/v1/oauth2/token",
            headers={"Content-Type": "application/json"},
            json={
                "grant_type": "client_credentials",
                "appKey": app_key,
                "appSecret": app_secret,
            },
        )
        if res.status_code == 200:
            self.token = res.json().get("accessToken", "")
            return bool(self.token)
        return False

    async def disconnect(self) -> None:
        await self.client.aclose()

    def _headers(self) -> dict:
        return {
            "Authorization": f"Bearer {self.token}",
            "appKey": self.app_key,
            "Content-Type": "application/json; charset=utf-8",
        }

    async def get_balance(self) -> AccountBalance:
        """계좌 잔고 조회. 조회 실패는 '0원' 이 아니다 — 사유를 담아 올려 보낸다(§178).

        ★조회 실패를 「0원」 으로 말하지 않는다(§178)★ 종전에는 `res.json()` 을
        ★`status_code` 를 보지 않고★ 읽어 `data.get("data", {})` 로 떨어뜨렸다 —
        토스 거절 본문(401/403)에는 `data` 가 아예 없으니 ★총자산·예수금·주식평가·
        평가손익이 모두 0원★ 이 되었다. 고객은 그것을 「살 돈이 없다」로 읽는다.
        한투가 2026-08-24 에 고친 그 거짓말이고(예수금 4억 6,455만원 계좌가 「0원」
        으로 보고된 실측) · 키움 `1600374f5` · LS `189173d69` · Alpaca `d7d3a387e` ·
        DB `ce4a5a165` 가 닫은 자리다 — ★그 여섯 중 토스가 마지막이다★.

        ★이 자리는 토큰이 없어도 요청이 나간다★ 토스 실전 경로는 `Authorization`
        없이 401 이고 `/sandbox` 경로는 403 「요청한 API 경로를 지원하지 않습니다」다
        (`unified_registry.py` 의 실측 주석). 그런데도 어댑터는 ★인스턴스에
        매달린다★ — 모의는 `get_adapter_async` 가 connect 실패를 `logger.warning`
        으로 넘기고 그대로 돌려주며, 실전은 `get_or_connect` 의 `ConnectionError`
        뒤 `instance_manager` 가 `broker_factory.get_broker` 로 다시 만들어 붙인다
        (아래 `get_holdings` 와 ★같은 셈★ · `bd15fa69e`). 즉 ★이 거짓말은 고객
        화면에 닿는다★.

        ★이 거짓말이 닿는 곳 — 받는 쪽은 진작부터 예외를 기다렸다★
          · `GET /api/instances/{id}/stock-balance` 는 `except Exception` 에서 칸을
            비우고 `open_orders_error_reason(e)` 로 사유를 적는다 — 0원을 주면 그
            사유 자리가 영영 비고 「0원」 이 사실처럼 적힌다.
          · `instance_manager._validate_broker_cached` 는 ★예외만을★ 「키가 죽었다」
            로 읽는다 → 0원을 주면 토큰을 못 받은 계좌가 '유효' 로 통과해 인스턴스가
            「실행중」 으로 서서 조건만 감시하고 주문은 전부 실패한다.
          · `instance_sync_engine._fetch_balance` 도 예외만 「못 물었다」로 세어
            재시도 간격을 잡는다.
          · 잔고 % 로 사이즈를 잡는 전략은 0원으로 계산해 ★영영 진입하지 않는다★.
          · `broker_auth.py:244` 의 주석이 「사유는 이어지는 `get_balance()` 가
            예외로 말한다」 라고 ★이미 적고 있었다★.

        ★판정은 이 파일이 이미 쓰는 한 줄이다 — 새 규약 0개★ 아래
        `get_holdings`(`bd15fa69e`)가 ★같은 주소꼴·같은 본문꼴★ 에서 이미
        ⟪HTTP 200 + `data` 블록⟫ 을 성공으로 읽는다. ★`code` 는 판정에 넣지 않았다★
        — 주문 넷이 `code == "0"` ★or★ `status in (200, 201)` 이라 ⟪성공 본문이
        `code` 를 싣는가⟫ 를 모른다(§178 · `get_holdings` 와 같은 사유).

        ★0 이 맞는 답인 회는 0 그대로다★ 200 이고 `data` 블록이 있는데 칸이 비었으면
        조회는 성공이다 — 그 회의 0 은 참이다(종전과 한 글자도 같다).
        """
        res = await self.client.get(
            f"{self.base}/api/v1/accounts/{self.account_no}/balance",
            headers=self._headers(),
        )
        out = self._balance_body(res)
        try:
            return AccountBalance(
                total_asset=float(out.get("totalAsset", 0) or 0),
                available_cash=float(out.get("availableCash", 0) or 0),
                stock_value=float(out.get("stockValue", 0) or 0),
                total_pnl=float(out.get("totalPnl", 0) or 0),
                pnl_rate=float(out.get("pnlRate", 0) or 0),
            )
        except (TypeError, ValueError) as exc:
            # 200 이고 블록도 있는데 금액 칸이 숫자가 아니다 — 0 으로 넘겨짚지 않는다.
            raise RuntimeError(
                "토스증권 잔고 조회 실패 — 응답의 금액 칸을 숫자로 읽지 못했습니다"
            ) from exc

    @staticmethod
    def _balance_body(res) -> dict:
        """잔고 응답에서 **읽을 수 있는 `data` 블록**만 낸다 — 못 읽으면 사유를 올린다.

        ★본문을 그대로 메시지에 싣지 않는다★ 잔고 응답에는 계좌 숫자가 들어 있고,
        사유는 라우트(`open_orders_error_reason`)를 거쳐 고객 화면에 그대로 적힌다.
        그래서 담는 것은 ★HTTP 상태와 증권사가 준 사유 문구(`message`)★ 뿐이다.
        키움(`1600374f5`)·LS(`189173d69`)·DB(`ce4a5a165`) 의 같은 이름 같은 꼴이다.
        """
        status = getattr(res, "status_code", None)
        body: dict = {}
        try:
            parsed = res.json()
            if isinstance(parsed, dict):
                body = parsed
        except Exception:  # noqa: BLE001 — 본문이 JSON 이 아닌 회(403/502 HTML 등)
            body = {}
        if status != 200:
            msg = body.get("message") or body.get("code") or "사유 미상"
            raise RuntimeError(
                f"토스증권 잔고 조회 실패 — {msg} "
                f"(HTTP {status if status is not None else '응답에 없음'})")
        # ★거절 본문에는 `data` 가 없다 — 그 회를 「0원」 으로 말하지 않는다★
        if "data" not in body:
            msg = body.get("message")
            raise RuntimeError(
                "토스증권 잔고 조회 실패 — 응답에 data 블록이 없습니다"
                + (f" — {msg}" if msg else ""))
        out = body.get("data")
        if not isinstance(out, dict):
            raise RuntimeError(
                "토스증권 잔고 조회 실패 — 응답의 data 블록이 객체가 아닙니다")
        return out

    async def get_holdings(self):
        """보유 종목 조회. 조회 실패 시 None(§178 — []와 구분).

        ★«못 물었다» 를 «보유 0건» 으로 말하지 않는다(§178)★ 종전에는 `res.json()` 을
        ★`status_code` 를 보지 않고★ 바로 읽어 `data.get("data", [])` 로 떨어뜨렸다 —
        이 어댑터의 거절 본문에는 `data` 가 아예 없으니 ★미보유와 똑같은 `[]`★ 가
        됐다. 받는 쪽은 그 `[]` 를 「물어봤고 보유가 없다」로 읽는다
        (`account.py get_holdings` 는 실패를 `None`/예외로만 세어
        `X-Holdings-Unreachable` 에 싣고, `[]` 는 그 수에 안 들어간다) — 그래서 폰
        계좌 탭은 남은 목록을 ★전부★ 로 읽고 0건이면 「아직 체결된 종목이
        없습니다」라고 ★단정★ 했다. 한투·키움(`37d015080`)·Alpaca(`e01fa9f08`)·
        LS(`26e8bec5c`)·DB(`f8f282ed1`)·키움브리지(`24972279b`)가 닫은 그 거짓말이다.

        ★이 자리는 토큰이 없어도 요청이 나간다★ 토스 실전 경로는 `Authorization`
        없이 401 이고 `/sandbox` 경로는 403 「요청한 API 경로를 지원하지 않습니다」다
        (`unified_registry.py` 의 실측 주석). 그런데 두 경우 모두 어댑터는
        ★인스턴스에 매달린다★ — 모의는 `get_adapter_async` 가 connect 실패를
        `logger.warning` 으로 넘기고 그대로 돌려주며, 실전은 `get_or_connect` 의
        `ConnectionError` 뒤 `instance_manager` 가 `broker_factory.get_broker` 로
        다시 만들어 붙인다. 즉 ★이 거짓말은 고객 화면에 닿는다★.

        ★`[]` 는 한 자도 안 바뀐다★ 200 + `data` 가 ★있고 비었으면★ 그 0 은 참으로
        보유가 0줄이다(「물어봤고 보유가 없다」).
        """
        try:
            res = await self.client.get(
                f"{self.base}/api/v1/accounts/{self.account_no}/holdings",
                headers=self._headers(),
            )
        except Exception:  # noqa: BLE001 — 네트워크·타임아웃: 못 물었다(§178)
            return None
        if getattr(res, "status_code", None) != 200:
            return None
        try:
            data = res.json()
        except Exception:  # noqa: BLE001 — 본문이 JSON 이 아닌 회(403/502 HTML 등)
            return None
        if not isinstance(data, dict):
            return None
        # ★거절 본문에는 `data` 가 없다 — 그 회를 「보유 0건」 으로 말하지 않는다★
        if "data" not in data:
            return None
        rows = data.get("data")
        if rows is None or not isinstance(rows, list):
            return None
        holdings = []
        for item in rows:
            if not isinstance(item, dict):
                return None
            holdings.append({
                "code": item.get("ticker", ""),
                "name": item.get("name", ""),
                "qty": int(item.get("quantity", 0) or 0),
                "avg_price": float(item.get("avgPrice", 0) or 0),
                "current_price": float(item.get("currentPrice", 0) or 0),
                "pnl": float(item.get("pnl", 0) or 0),
                "pnl_rate": float(item.get("pnlRate", 0) or 0),
            })
        return holdings

    async def buy(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        order_tp = "LIMIT" if order_type == "지정가" else "MARKET"
        res = await self.client.post(
            f"{self.base}/api/v1/orders",
            headers=self._headers(),
            json={
                "accountNo": self.account_no,
                "ticker": code,
                "side": "BUY",
                "orderType": order_tp,
                "quantity": qty,
                "price": int(price),
            },
        )
        data = res.json()
        if data.get("code") == "0" or res.status_code in (200, 201):
            out = data.get("data", {})
            return OrderResult(success=True, order_no=out.get("orderId", ""),
                               filled_qty=qty, filled_price=price)
        return OrderResult(success=False, message=data.get("message", "주문 실패"))

    async def sell(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        order_tp = "LIMIT" if order_type == "지정가" else "MARKET"
        res = await self.client.post(
            f"{self.base}/api/v1/orders",
            headers=self._headers(),
            json={
                "accountNo": self.account_no,
                "ticker": code,
                "side": "SELL",
                "orderType": order_tp,
                "quantity": qty,
                "price": int(price),
            },
        )
        data = res.json()
        if data.get("code") == "0" or res.status_code in (200, 201):
            out = data.get("data", {})
            return OrderResult(success=True, order_no=out.get("orderId", ""),
                               filled_qty=qty, filled_price=price)
        return OrderResult(success=False, message=data.get("message", "주문 실패"))

    async def modify_order(self, order_no: str, qty: int, price: float) -> OrderResult:
        res = await self.client.patch(
            f"{self.base}/api/v1/orders/{order_no}",
            headers=self._headers(),
            json={
                "accountNo": self.account_no,
                "quantity": qty,
                "price": int(price),
            },
        )
        data = res.json()
        if data.get("code") == "0" or res.status_code == 200:
            return OrderResult(success=True, order_no=order_no, message="정정 완료")
        return OrderResult(success=False, message=data.get("message", "정정 실패"))

    async def cancel_order(self, order_no: str) -> OrderResult:
        res = await self.client.delete(
            f"{self.base}/api/v1/orders/{order_no}",
            headers=self._headers(),
            params={"accountNo": self.account_no},
        )
        data = res.json()
        if data.get("code") == "0" or res.status_code == 200:
            return OrderResult(success=True, order_no=order_no, message="취소 완료")
        return OrderResult(success=False, message=data.get("message", "취소 실패"))

    async def get_quote(self, code: str) -> StockQuote:
        res = await self.client.get(
            f"{self.base}/api/v1/market/price/{code}",
            headers=self._headers(),
        )
        data = res.json().get("data", {})
        return StockQuote(
            code=code,
            name=data.get("name", ""),
            price=float(data.get("price", 0) or 0),
            change=float(data.get("change", 0) or 0),
            change_rate=float(data.get("changeRate", 0) or 0),
            volume=int(data.get("volume", 0) or 0),
            open_price=float(data.get("openPrice", 0) or 0),
            high=float(data.get("highPrice", 0) or 0),
            low=float(data.get("lowPrice", 0) or 0),
        )

    async def get_orderbook(self, code: str) -> dict:
        res = await self.client.get(
            f"{self.base}/api/v1/market/orderbook/{code}",
            headers=self._headers(),
        )
        data = res.json().get("data", {})
        asks = [{"price": float(a.get("price", 0) or 0), "qty": int(a.get("quantity", 0) or 0)} for a in data.get("asks", [])[:5]]
        bids = [{"price": float(b.get("price", 0) or 0), "qty": int(b.get("quantity", 0) or 0)} for b in data.get("bids", [])[:5]]
        return {"code": code, "asks": asks, "bids": bids}
