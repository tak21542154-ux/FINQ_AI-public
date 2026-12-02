"""빗썸 거래소 어댑터"""
import hmac
import hashlib
import time
import urllib
import uuid
import logging
import asyncio
from urllib.parse import urlencode
from typing import Optional, List, Callable

import jwt          # PyJWT
import httpx

from .crypto_base import (
    CryptoExchangeAdapter,
    CryptoBalance,
    CryptoTicker,
    CryptoOrderbook,
    OrderbookUnit,
    CryptoOrderResult,
    CryptoOpenOrder,
)
from app.services.order_ambiguity import (  # noqa: E402
    AMBIGUOUS_ORDER_MESSAGE, is_ambiguous_network_error,
)
from app.services.order_error_text import (
    order_rejected_body_message, order_submit_failure_message,
)
from app.services.order_number_text import to_order_str

logger = logging.getLogger(__name__)

REST_BASE = "https://api.bithumb.com"

#: 빗썸이 «성공» 이라 말하는 본문 코드.
BITHUMB_OK_STATUS = "0000"

#: 빗썸이 «이 키를 받지 않겠다» 고 말하는 본문 코드.
#: ★여기 없는 코드는 키 이야기를 하지 않는다★ 5100(Bad Request)·5400(Database Fail)·
#: 5900(Unknown Error) 같은 것을 「키가 틀렸다」로 읽으면 키가 멀쩡한 고객을 막는다.
BITHUMB_KEY_REJECT_STATUSES = frozenset({"5300"})  # 5300 = Invalid Apikey

#: 빗썸이 «돌려줄 자료가 없다» 고 말할 때 쓰는 본문 코드.
#: 공식 문서상 5600 은 «CUSTOM NOTICE» — 상황별 안내문을 싣는 자리이고, 조회 계열에서
#: 「거래 체결 내역이 존재하지 않습니다」가 이 코드로 온다. 그래서 **빈 목록**으로 읽는다.
#: ★이것만 빈 목록이다★ 나머지 실패 코드를 빈 목록으로 읽으면, 키가 끊긴 고객에게
#: 「미체결 0건」이라 말하게 된다(§178 — 실패를 성공으로 위장하지 않는다).
BITHUMB_NO_DATA_STATUSES = frozenset({"5600"})


class BithumbAPIError(RuntimeError):
    """빗썸이 HTTP 200 에 실어 보낸 «실패» 를 예외로 세운다.

    ★빗썸은 인증이 틀려도 HTTP 200 을 준다★ 본문 `status` 만이 결과를 말한다.
    그래서 `raise_for_status()` 는 아무것도 걸러 주지 못하고, 본문을 안 보면
    빈 잔고를 «조회 성공» 으로 읽게 된다(§178 — 실패를 성공으로 위장하지 않는다).

    `is_auth_rejected` — 거래소가 키 자체를 거부했다고 «단정해도 되는» 경우에만 True.
    """

    def __init__(self, status: str, message: str = "", endpoint: str = ""):
        self.status = str(status or "")
        self.exchange_message = message or ""
        self.endpoint = endpoint
        self.is_auth_rejected = self.status in BITHUMB_KEY_REJECT_STATUSES
        super().__init__(
            f"Bithumb {endpoint or 'API'} error: status={self.status}"
            + (f" message={self.exchange_message}" if self.exchange_message else "")
        )


class BithumbAdapter(CryptoExchangeAdapter):
    """빗썸 REST 어댑터 (WebSocket subscribe_ticker는 stub)"""

    def __init__(self):
        self._access_key: str = ""
        self._secret_key: str = ""
        self._client: Optional[httpx.AsyncClient] = None

    # ── 내부 헬퍼 ─────────────────────────────────────────────────────

    def _hmac_sign(self, endpoint: str, params: dict, nonce: str) -> str:
        """HMAC-SHA512 서명 생성"""
        query = urllib.parse.urlencode(params)
        plain = f"{endpoint}\x00{query}\x00{nonce}"
        return hmac.new(
            self._secret_key.encode("utf-8"),
            plain.encode("utf-8"),
            hashlib.sha512,
        ).hexdigest()

    def _private_headers(self, endpoint: str, params: dict) -> dict:
        nonce = str(int(time.time() * 1000))
        signature = self._hmac_sign(endpoint, params, nonce)
        return {
            "Api-Key": self._access_key,
            "Api-Sign": signature,
            "Api-Nonce": nonce,
            "Content-Type": "application/x-www-form-urlencoded",
        }

    def _ensure_client(self) -> None:
        """HTTP client lazy init (v10 — UnifiedRegistry 가 connect 없이 어댑터 반환 시 안전)."""
        if self._client is None:
            self._client = httpx.AsyncClient(timeout=10.0)

    async def _public_get(self, path: str) -> dict:
        self._ensure_client()
        r = await self._client.get(f"{REST_BASE}{path}")
        r.raise_for_status()
        return r.json()

    async def _private_post(self, endpoint: str, params: dict) -> dict:
        self._ensure_client()
        headers = self._private_headers(endpoint, params)
        r = await self._client.post(
            f"{REST_BASE}{endpoint}",
            data=params,
            headers=headers,
        )
        r.raise_for_status()
        return r.json()

    def _make_jwt_v2(self, query_params: Optional[dict] = None) -> str:
        """빗썸 Open API 2.0(신버전) 인증 토큰 — ★업비트와 같은 꼴★(2026-10-18 공식
        문서 확인: https://apidocs.bithumb.com/docs/인증-토큰-생성하기).

        클레임은 업비트(`upbit_adapter.py:_make_jwt`)와 `access_key`·`nonce`(UUID)·
        `query_hash`·`query_hash_alg`(SHA512)까지 같고, **`timestamp`(ms) 가 하나
        더 있다** — 업비트 문서에는 없는 칸이라 베껴 쓰지 않고 여기서 따로 추가한다.
        구버전(HMAC, `_hmac_sign`)은 이 토큰을 쓰지 않는다 — 두 인증이 나란히 산다.
        """
        payload = {
            "access_key": self._access_key,
            "nonce": str(uuid.uuid4()),
            "timestamp": int(time.time() * 1000),
        }
        if query_params:
            query_string = urlencode(query_params, doseq=True).encode("utf-8")
            payload["query_hash"] = hashlib.sha512(query_string).hexdigest()
            payload["query_hash_alg"] = "SHA512"
        return jwt.encode(payload, self._secret_key, algorithm="HS256")

    async def _jwt_get(self, path: str, params: Optional[dict] = None) -> dict:
        """Open API 2.0(JWT Bearer) GET — 구버전 `_private_post`와 별도 경로."""
        self._ensure_client()
        token = self._make_jwt_v2(params)
        headers = {"Authorization": f"Bearer {token}"}
        r = await self._client.get(f"{REST_BASE}{path}", params=params, headers=headers)
        r.raise_for_status()
        return r.json()

    # ── 연결 ──────────────────────────────────────────────────────────

    async def connect(self, access_key: str, secret_key: str) -> bool:
        self._access_key = access_key
        self._secret_key = secret_key
        self._client = httpx.AsyncClient(timeout=10.0)
        try:
            await self.get_balance("KRW")
            logger.info("Bithumb connected")
            return True
        except Exception as e:
            logger.error(f"Bithumb connect failed: {e}")
            return False

    async def disconnect(self) -> None:
        if self._client:
            await self._client.aclose()
        logger.info("Bithumb disconnected")

    # ── 시세 조회 ─────────────────────────────────────────────────────

    def _parse_market(self, market: str) -> tuple[str, str]:
        """'KRW-BTC' → ('BTC', 'KRW')"""
        parts = market.split("-")
        if len(parts) == 2:
            return parts[1], parts[0]
        return market, "KRW"

    @staticmethod
    def _ticker_from(market: str, d: dict, date: int = 0) -> CryptoTicker:
        """빗썸 티커 한 칸 → `CryptoTicker`. ★단일 조회와 전체 조회가 같은 벌을 쓴다★

        `/public/ticker/{coin}_KRW` 와 `/public/ticker/ALL_KRW` 의 칸은 필드가
        같다(2026-09-11 실측 — 두 응답의 키를 대조했다). 파싱을 두 벌로 두면
        같은 화면의 위(목록)와 아래(단일)가 서로 다른 값을 말하게 된다.
        전체 조회의 칸에는 `date` 가 없어 응답 맨 위의 `date` 를 받아 쓴다.
        """
        return CryptoTicker(
            market=market,
            trade_price=float(d.get("closing_price", 0)),
            opening_price=float(d.get("opening_price", 0)),
            high_price=float(d.get("max_price", 0)),
            low_price=float(d.get("min_price", 0)),
            prev_closing_price=float(d.get("prev_closing_price", 0)),
            change_rate=float(d.get("fluctate_rate_24H", 0)) / 100,
            acc_trade_volume_24h=float(d.get("units_traded_24H", 0)),
            acc_trade_price_24h=float(d.get("acc_trade_value_24H", 0)),
            timestamp=int(d.get("date", date) or 0),
        )

    async def get_ticker(self, market: str) -> CryptoTicker:
        coin, currency = self._parse_market(market)
        data = await self._public_get(f"/public/ticker/{coin}_{currency}")
        return self._ticker_from(market, data.get("data", {}))

    async def get_tickers(self, market_list: List[str]) -> dict:
        """여러 종목을 **한 번에**. `/public/ticker/ALL_{quote}` 한 번으로 받는다.

        ★실측(2026-09-11)★ 8종을 따로 부르면 8요청·1.25초, 이 갈래는 1요청·0.21초.
        응답은 483종을 담고 있으므로 우리가 물은 종목만 골라 낸다.
        ★거래소에 없는 종목은 넣지 않는다★ `data` 에 그 심볼 칸이 아예 없다 —
        빈 칸을 만들어 ₩0 을 시세라고 말하지 않는다(§178).
        ★기준통화가 섞여 있으면 기본 구현으로 돌아간다★ ALL 은 한 통화만 준다.
        """
        pairs = [self._parse_market(m) for m in market_list]
        quotes = {c for _, c in pairs}
        if len(quotes) != 1:
            return await super().get_tickers(market_list)
        currency = quotes.pop()
        data = (await self._public_get(f"/public/ticker/ALL_{currency}")).get("data", {})
        date = int(data.get("date", 0) or 0) if isinstance(data.get("date"), (str, int)) else 0
        out = {}
        for market, (coin, _) in zip(market_list, pairs):
            d = data.get(coin.upper())
            if not isinstance(d, dict):
                continue
            out[market] = self._ticker_from(market, d, date)
        return out

    async def get_orderbook(self, market: str) -> CryptoOrderbook:
        coin, currency = self._parse_market(market)
        data = await self._public_get(f"/public/orderbook/{coin}_{currency}")
        d = data.get("data", {})
        asks = d.get("asks", [])
        bids = d.get("bids", [])
        max_len = max(len(asks), len(bids))
        units = []
        for i in range(max_len):
            ask = asks[i] if i < len(asks) else {}
            bid = bids[i] if i < len(bids) else {}
            units.append(OrderbookUnit(
                ask_price=float(ask.get("price", 0)),
                bid_price=float(bid.get("price", 0)),
                ask_size=float(ask.get("quantity", 0)),
                bid_size=float(bid.get("quantity", 0)),
            ))
        return CryptoOrderbook(
            market=market,
            timestamp=int(d.get("timestamp", 0)),
            orderbook_units=units,
        )

    # ── 잔고 조회 ─────────────────────────────────────────────────────

    async def get_balance(self, currency: Optional[str] = None) -> List[CryptoBalance]:
        cur = currency.upper() if currency else "ALL"
        params = {"currency": cur}
        data = await self._private_post("/info/balance", params)
        # ★빗썸은 키가 틀려도 HTTP 200 을 준다★ 본문 status 를 안 보면 `data` 가 비어
        # 「잔고 0원」이 되어, 조회 «실패» 가 조회 «성공» 으로 둔갑한다.
        status = str(data.get("status", ""))
        if status != BITHUMB_OK_STATUS:
            raise BithumbAPIError(status, str(data.get("message", "")), "/info/balance")
        d = data.get("data", {})

        if cur == "ALL":
            # available_{coin}, total_{coin} 형태로 전체 반환
            coins = set()
            for key in d:
                if key.startswith("available_"):
                    coins.add(key.replace("available_", "").upper())
            balances = []
            for coin in coins:
                balances.append(CryptoBalance(
                    currency=coin,
                    balance=float(d.get(f"total_{coin.lower()}", 0)),
                    locked=float(d.get(f"total_{coin.lower()}", 0))
                           - float(d.get(f"available_{coin.lower()}", 0)),
                    avg_buy_price=float(d.get(f"xcoin_last_{coin.lower()}", 0)),
                ))
            return balances
        else:
            c = cur.lower()
            return [CryptoBalance(
                currency=cur,
                balance=float(d.get(f"total_{c}", 0)),
                locked=float(d.get(f"total_{c}", 0)) - float(d.get(f"available_{c}", 0)),
                avg_buy_price=float(d.get(f"xcoin_last_{c}", 0)),
            )]

    # ── 수수료 조회 (READ-ONLY) ───────────────────────────────────────

    async def get_trading_fee(self, market: str) -> dict:
        """이 계정의 실제 매수/매도 수수료율 — `GET /v1/orders/chance`(Open API 2.0
        공식 문서, 2026-10-18 확인: https://apidocs.bithumb.com/reference/주문-가능-정보
        — 업비트와 ★같은 경로·같은 응답 모양★, `bid_fee`·`ask_fee` 그대로 온다).

        ★구버전(HMAC) 엔드포인트에는 이 정보가 없다★ 그래서 새 JWT 토큰(`_jwt_get`)
        으로만 묻는다 — 키·시크릿은 같다(발급 한 벌, 인증 방식만 둘).
        모르는 칸을 아는 척하지 않는다 — 못 읽거나 비율 범위(0~1) 밖이면 `None`
        (업비트 `get_trading_fee`의 `_rate` 와 같은 잣대, §178).
        """
        data = await self._jwt_get("/v1/orders/chance", params={"market": market})

        def _rate(key: str) -> Optional[float]:
            v = data.get(key) if isinstance(data, dict) else None
            if v is None or isinstance(v, bool):
                return None
            try:
                f = float(v)
            except (TypeError, ValueError):
                return None
            return f if 0.0 <= f < 1.0 else None

        return {"bid_fee": _rate("bid_fee"), "ask_fee": _rate("ask_fee")}

    # ── 주문 ──────────────────────────────────────────────────────────

    async def buy_market(self, market: str, amount_krw: float) -> CryptoOrderResult:
        coin, currency = self._parse_market(market)
        params = {
            "order_currency": coin,
            "payment_currency": currency,
            "type": "bid",
            "price": to_order_str(amount_krw),
            "units": "0",    # 시장가는 price 기준
        }
        return await self._place_order(market, params)

    async def buy_limit(self, market: str, price: float, volume: float) -> CryptoOrderResult:
        coin, currency = self._parse_market(market)
        params = {
            "order_currency": coin,
            "payment_currency": currency,
            "type": "bid",
            "price": to_order_str(price),
            "units": to_order_str(volume),
        }
        return await self._place_order(market, params)

    async def sell_market(self, market: str, volume: float) -> CryptoOrderResult:
        coin, currency = self._parse_market(market)
        params = {
            "order_currency": coin,
            "payment_currency": currency,
            "type": "ask",
            "price": "0",
            "units": to_order_str(volume),
        }
        return await self._place_order(market, params)

    async def sell_limit(self, market: str, price: float, volume: float) -> CryptoOrderResult:
        coin, currency = self._parse_market(market)
        params = {
            "order_currency": coin,
            "payment_currency": currency,
            "type": "ask",
            "price": to_order_str(price),
            "units": to_order_str(volume),
        }
        return await self._place_order(market, params)

    async def _place_order(self, market: str, params: dict) -> CryptoOrderResult:
        try:
            data = await self._private_post("/trade/place", params)
            d = data.get("data", {})
            # ★빗썸은 거절도 **200** 으로 준다★ 판정 칸(`status`)이 실패를 말하는 회는
            #   예외가 아니라 이 갈래로 내려오므로 `order_submit_failure_message` 를
            #   한 번도 안 지난다. 여태 `data["message"]` 를 **그대로** 실었는데 그 값이
            #   빈 문자열인 회가 있어 화면이 「매수 실패 — 」 로 끝났다 — 고객은 왜
            #   거절당했는지도, 우리 쪽 오류인지도 못 읽었다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹ᵇ²).
            #   판정(`status == "0000"`)은 **한 글자도 안 바꾼다** — 바꾸는 것은 말뿐이다.
            success = data.get("status") == "0000"
            return CryptoOrderResult(
                success=success,
                order_id=str(d.get("order_id", "")),
                market=market,
                side="bid" if params.get("type") == "bid" else "ask",
                message=(
                    data.get("message", "") if success
                    else order_rejected_body_message(data, data.get("status"))
                ),
            )
        except Exception as e:
            # ★예외 원문(영어·요청 URL)을 고객 화면에 싣지 않는다 — 그리고
            #   «타임아웃을 실패로 단정하지 않는다»(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴²ⓐ″).
            #   이 자리는 예외를 삼켜 200 + `ok:false` 로 나가므로 라우트의 `except`
            #   갈래(정직한 문구)를 못 지난다. 판정은 `order_submit_failure_message`
            #   한 벌이고, 원문은 서버 로그에만 남긴다.
            logger.exception("[빗썸] 주문 제출 예외 — 원문은 로그에만 남긴다")
            # ★(2026-10-28) 타임아웃·끊김은 실패가 아니라 «접수 여부 불명»★ — 엔진이
            #   이 표식을 보고 `submitting` 으로 남겨 재주문하지 않는다(이중주문 차단).
            if is_ambiguous_network_error(e):
                return CryptoOrderResult(success=False, message=AMBIGUOUS_ORDER_MESSAGE)
            return CryptoOrderResult(
                success=False, message=order_submit_failure_message(e),
            )

    # ── 주문 관리 ─────────────────────────────────────────────────────

    async def cancel_order(self, order_id: str, market: str = "", side: str = "bid") -> CryptoOrderResult:
        """빗썸 주문 취소 — market("KRW-BTC")과 side("bid"|"ask") 필요"""
        coin, currency = self._parse_market(market) if market else ("BTC", "KRW")
        params = {
            "type": side,
            "order_id": order_id,
            "order_currency": coin,
            "payment_currency": currency,
        }
        try:
            data = await self._private_post("/trade/cancel", params)
            return CryptoOrderResult(
                success=data.get("status") == "0000",
                order_id=order_id,
                state="cancel",
                message=data.get("message", ""),
            )
        except Exception as e:
            return CryptoOrderResult(success=False, message=str(e))

    async def get_open_orders(self, market: Optional[str] = None) -> List[CryptoOpenOrder]:
        coin, currency = self._parse_market(market) if market else ("BTC", "KRW")
        params = {
            "order_currency": coin,
            "payment_currency": currency,
            "type": "bid",
            "count": "100",
        }
        data = await self._private_post("/info/orders", params)
        # ★빗썸은 키가 끊겨도 HTTP 200 을 준다★ 본문 status 를 안 보면 실패가
        # 「미체결 0건」이 된다. 그리드 전략은 «목록에서 사라진 주문 = 체결» 로 읽어
        # 반대편 주문을 실제로 내므로, 모르는 것을 0건이라 말하면 실돈이 움직인다.
        status = str(data.get("status", ""))
        if status in BITHUMB_NO_DATA_STATUSES:
            return []
        if status != BITHUMB_OK_STATUS:
            raise BithumbAPIError(status, str(data.get("message", "")), "/info/orders")
        orders_raw = data.get("data", [])
        if isinstance(orders_raw, dict):
            orders_raw = list(orders_raw.values())
        return [
            CryptoOpenOrder(
                order_id=str(o.get("order_id", "")),
                market=f"{currency}-{coin}",
                side="bid" if o.get("type") == "bid" else "ask",
                ord_type="limit",
                price=float(o.get("price", 0)),
                volume=float(o.get("units", 0)),
                remaining_volume=float(o.get("units_remaining", 0)),
                created_at=str(o.get("order_date", "")),
                state="wait",
            )
            for o in orders_raw
        ]

    # ── WebSocket (stub) ──────────────────────────────────────────────

    async def subscribe_ticker(
        self,
        markets: List[str],
        callback: Callable[[CryptoTicker], None],
    ) -> None:
        """빗썸 WebSocket 시세 구독 (wss://pubwss.bithumb.com)"""
        import websockets, json

        async def _ws_loop():
            url = "wss://pubwss.bithumb.com/pub/ws"
            coins = [m.split("-")[1] if "-" in m else m for m in markets]
            subscribe_msg = json.dumps({
                "type": "ticker",
                "symbols": [f"{c}_KRW" for c in coins],
                "tickTypes": ["24H"],
            })
            while True:
                try:
                    async with websockets.connect(url) as ws:
                        await ws.send(subscribe_msg)
                        logger.info(f"Bithumb WS subscribed: {markets}")
                        async for raw in ws:
                            try:
                                data = json.loads(raw)
                                content = data.get("content", {})
                                if not content:
                                    continue
                                coin = content.get("symbol", "").replace("_KRW", "")
                                market_id = f"KRW-{coin}"
                                ticker = CryptoTicker(
                                    market=market_id,
                                    trade_price=float(content.get("closePrice", 0)),
                                    opening_price=float(content.get("openPrice", 0)),
                                    high_price=float(content.get("highPrice", 0)),
                                    low_price=float(content.get("lowPrice", 0)),
                                    prev_closing_price=float(content.get("prevClosePrice", 0)),
                                    change_rate=float(content.get("chgRate", 0)) / 100,
                                    acc_trade_volume_24h=float(content.get("volume", 0)),
                                    acc_trade_price_24h=float(content.get("value", 0)),
                                )
                                callback(ticker)
                            except Exception as e:
                                logger.warning(f"Bithumb WS parse error: {e}")
                except asyncio.CancelledError:
                    break
                except Exception as e:
                    logger.error(f"Bithumb WS error: {e}, reconnecting in 5s...")
                    await asyncio.sleep(5)

        asyncio.create_task(_ws_loop())
