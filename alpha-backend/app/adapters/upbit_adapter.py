"""업비트 거래소 어댑터"""
import uuid
import hashlib
import json
import asyncio
import logging
from datetime import datetime, timezone, timedelta
from typing import Optional, List, Callable
from urllib.parse import urlencode

import jwt          # PyJWT
import httpx
import websockets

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
from app.services.order_error_text import order_submit_failure_message
from app.services.order_number_text import to_order_str

logger = logging.getLogger(__name__)

REST_BASE = "https://api.upbit.com/v1"
WS_URL    = "wss://api.upbit.com/websocket/v1"


class UpbitAdapter(CryptoExchangeAdapter):
    """업비트 REST + WebSocket 어댑터"""

    def __init__(self):
        self._access_key: str = ""
        self._secret_key: str = ""
        self._client: Optional[httpx.AsyncClient] = None
        self._ws_task: Optional[asyncio.Task] = None

    # ── 내부 헬퍼 ─────────────────────────────────────────────────────

    def _make_jwt(self, query_params: Optional[dict] = None) -> str:
        payload = {
            "access_key": self._access_key,
            "nonce": str(uuid.uuid4()),
        }
        if query_params:
            query_string = urlencode(query_params, doseq=True).encode()
            m = hashlib.sha512()
            m.update(query_string)
            payload["query_hash"] = m.hexdigest()
            payload["query_hash_alg"] = "SHA512"
        return jwt.encode(payload, self._secret_key, algorithm="HS256")

    def _auth_headers(self, query_params: Optional[dict] = None) -> dict:
        token = self._make_jwt(query_params)
        return {"Authorization": f"Bearer {token}"}

    def _ensure_client(self) -> None:
        """HTTP client lazy init — connect() 미호출 상태에서도 안전.

        v10 (2026-05-13): UnifiedRegistry.get_adapter 가 connect 없이 어댑터를
        반환하는 경우가 있어 _client = None 인 채로 매매 호출 → NoneType 에러.
        """
        if self._client is None:
            self._client = httpx.AsyncClient(timeout=10.0)

    async def _get(self, path: str, params: Optional[dict] = None, auth: bool = False) -> dict | list:
        self._ensure_client()
        headers = self._auth_headers(params) if auth else {}
        r = await self._client.get(f"{REST_BASE}{path}", params=params, headers=headers)
        r.raise_for_status()
        return r.json()

    async def _post(self, path: str, body: dict) -> dict:
        self._ensure_client()
        headers = self._auth_headers(body)
        r = await self._client.post(f"{REST_BASE}{path}", json=body, headers=headers)
        r.raise_for_status()
        return r.json()

    async def _delete(self, path: str, params: dict) -> dict:
        self._ensure_client()
        headers = self._auth_headers(params)
        r = await self._client.delete(f"{REST_BASE}{path}", params=params, headers=headers)
        r.raise_for_status()
        return r.json()

    # ── 연결 ──────────────────────────────────────────────────────────

    async def connect(self, access_key: str, secret_key: str) -> bool:
        self._access_key = access_key
        self._secret_key = secret_key
        self._client = httpx.AsyncClient(timeout=10.0)
        # 잔고 조회로 인증 확인
        try:
            await self.get_balance()
            logger.info("Upbit connected")
            return True
        except Exception as e:
            logger.error(f"Upbit connect failed: {e}")
            return False

    async def disconnect(self) -> None:
        if self._ws_task and not self._ws_task.done():
            self._ws_task.cancel()
        if self._client:
            await self._client.aclose()
        logger.info("Upbit disconnected")

    # ── 시세 조회 ─────────────────────────────────────────────────────

    async def get_ticker(self, market: str) -> CryptoTicker:
        data = await self._get("/ticker", params={"markets": market})
        d = data[0]
        return CryptoTicker(
            market=d["market"],
            trade_price=float(d["trade_price"]),
            opening_price=float(d["opening_price"]),
            high_price=float(d["high_price"]),
            low_price=float(d["low_price"]),
            prev_closing_price=float(d["prev_closing_price"]),
            change_rate=float(d.get("signed_change_rate", 0)),
            acc_trade_volume_24h=float(d.get("acc_trade_volume_24h", 0)),
            acc_trade_price_24h=float(d.get("acc_trade_price_24h", 0)),
            timestamp=int(d.get("timestamp", 0)),
        )

    async def get_orderbook(self, market: str) -> CryptoOrderbook:
        data = await self._get("/orderbook", params={"markets": market})
        d = data[0]
        units = [
            OrderbookUnit(
                ask_price=float(u["ask_price"]),
                bid_price=float(u["bid_price"]),
                ask_size=float(u["ask_size"]),
                bid_size=float(u["bid_size"]),
            )
            for u in d.get("orderbook_units", [])
        ]
        return CryptoOrderbook(
            market=d["market"],
            timestamp=int(d.get("timestamp", 0)),
            total_ask_size=float(d.get("total_ask_size", 0)),
            total_bid_size=float(d.get("total_bid_size", 0)),
            orderbook_units=units,
        )

    # ── 잔고 조회 ─────────────────────────────────────────────────────

    async def get_balance(self, currency: Optional[str] = None) -> List[CryptoBalance]:
        data = await self._get("/accounts", auth=True)
        balances = [
            CryptoBalance(
                currency=item["currency"],
                # 업비트 `/v1/accounts` 의 `balance` 는 **주문가능** 금액/수량이고
                # `locked` 는 그와 별도다. `balance` 의 뜻은 그대로 둔다 — 매매 엔진이
                # 이 값을 주문 가능액으로 쓰고 있고 거기서는 맞다.
                balance=float(item["balance"]),
                locked=float(item["locked"]),
                avg_buy_price=float(item.get("avg_buy_price", 0)),
                # 화면이 쓸 총 보유는 따로 싣는다(안 실으면 묶인 돈이 사라진다).
                total=float(item["balance"]) + float(item["locked"]),
            )
            for item in data
        ]
        if currency:
            balances = [b for b in balances if b.currency == currency.upper()]
        return balances

    # ── 수수료 조회 (READ-ONLY) ───────────────────────────────────────

    async def get_trading_fee(self, market: str) -> dict:
        """이 계정의 실제 매수/매도 수수료율 — `GET /v1/orders/chance`(주문 가능 정보).

        ★계정마다 다르다★ 등급·이벤트에 따라 거래소 공시 기본값과 달라질 수 있어
        `/v1/accounts` 에는 없고 이 엔드포인트에만 있다(Private API·업비트 공식 문서).
        모르는 칸을 아는 척하지 않는다 — 못 읽으면 `None`.
        """
        data = await self._get("/orders/chance", params={"market": market}, auth=True)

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

    # ── 입출금 내역 (READ-ONLY) ───────────────────────────────────────

    async def get_transfer_history(self, days: int = 90, size: int = 100) -> List[dict]:
        """입금 + 출금 내역 통합 조회 (READ-ONLY — 주문/출금 실행 없음).

        업비트 공식 API:
        - GET /v1/deposits  (입금 리스트 조회)
        - GET /v1/withdraws (출금 리스트 조회)
        시간범위 파라미터가 없어 최신 size 건을 조회 후 days 이내만 필터.

        반환: 정규화 dict 리스트(최신순) — coinone 어댑터와 동일 스키마.
          {type: "deposit"|"withdrawal", currency, amount, fee, status,
           timestamp(UTC ISO8601), tx_id}
        """
        size = min(max(size, 1), 100)
        cutoff = datetime.now(timezone.utc) - timedelta(days=max(days, 1))

        def _norm(item: dict, ttype: str) -> Optional[dict]:
            if not isinstance(item, dict):
                return None
            created = str(item.get("created_at", "") or "")
            dt: Optional[datetime] = None
            try:
                dt = datetime.fromisoformat(created)
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
            except ValueError:
                dt = None
            if dt is not None and dt < cutoff:
                return None
            return {
                "type": ttype,
                "currency": str(item.get("currency", "") or "").upper(),
                "amount": float(item.get("amount", 0) or 0),
                "fee": float(item.get("fee", 0) or 0),
                "status": str(item.get("state", "") or ""),
                # UTC 로 정규화 — 여러 거래소 결과 문자열 정렬 호환
                "timestamp": dt.astimezone(timezone.utc).isoformat() if dt else created,
                "tx_id": str(item.get("txid", "") or item.get("uuid", "")),
            }

        transfers: List[dict] = []
        deposits = await self._get(
            "/deposits", params={"limit": size, "order_by": "desc"}, auth=True
        )
        for item in deposits or []:
            n = _norm(item, "deposit")
            if n:
                transfers.append(n)
        withdraws = await self._get(
            "/withdraws", params={"limit": size, "order_by": "desc"}, auth=True
        )
        for item in withdraws or []:
            n = _norm(item, "withdrawal")
            if n:
                transfers.append(n)

        transfers.sort(key=lambda t: t["timestamp"], reverse=True)
        return transfers

    # ── 주문 ──────────────────────────────────────────────────────────

    async def buy_market(self, market: str, amount_krw: float) -> CryptoOrderResult:
        body = {
            "market": market,
            "side": "bid",
            "price": to_order_str(amount_krw),
            "ord_type": "price",
        }
        return await self._place_order(body)

    async def buy_limit(self, market: str, price: float, volume: float) -> CryptoOrderResult:
        body = {
            "market": market,
            "side": "bid",
            "volume": to_order_str(volume),
            "price": to_order_str(price),
            "ord_type": "limit",
        }
        return await self._place_order(body)

    async def sell_market(self, market: str, volume: float) -> CryptoOrderResult:
        body = {
            "market": market,
            "side": "ask",
            "volume": to_order_str(volume),
            "ord_type": "market",
        }
        return await self._place_order(body)

    async def sell_limit(self, market: str, price: float, volume: float) -> CryptoOrderResult:
        body = {
            "market": market,
            "side": "ask",
            "volume": to_order_str(volume),
            "price": to_order_str(price),
            "ord_type": "limit",
        }
        return await self._place_order(body)

    async def _place_order(self, body: dict) -> CryptoOrderResult:
        try:
            d = await self._post("/orders", body)
            return CryptoOrderResult(
                success=True,
                order_id=d.get("uuid", ""),
                market=d.get("market", ""),
                side=d.get("side", ""),
                ord_type=d.get("ord_type", ""),
                price=float(d.get("price") or 0),
                volume=float(d.get("volume") or 0),
                state=d.get("state", "wait"),
            )
        except Exception as e:
            # ★예외 원문(영어·요청 URL)을 고객 화면에 싣지 않는다 — 그리고
            #   «타임아웃을 실패로 단정하지 않는다»(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴²ⓐ″).
            #   이 자리는 예외를 삼켜 200 + `ok:false` 로 나가므로 라우트의 `except`
            #   갈래(정직한 문구)를 못 지난다. 판정은 `order_submit_failure_message`
            #   한 벌이고, 원문은 서버 로그에만 남긴다.
            logger.exception("[업비트] 주문 제출 예외 — 원문은 로그에만 남긴다")
            # ★(2026-10-28) 타임아웃·끊김은 실패가 아니라 «접수 여부 불명»★ — 엔진이
            #   이 표식을 보고 `submitting` 으로 남겨 재주문하지 않는다(이중주문 차단).
            if is_ambiguous_network_error(e):
                return CryptoOrderResult(success=False, message=AMBIGUOUS_ORDER_MESSAGE)
            return CryptoOrderResult(
                success=False, message=order_submit_failure_message(e),
            )

    # ── 주문 관리 ─────────────────────────────────────────────────────

    async def cancel_order(self, order_id: str) -> CryptoOrderResult:
        try:
            params = {"uuid": order_id}
            d = await self._delete("/order", params)
            return CryptoOrderResult(
                success=True,
                order_id=d.get("uuid", ""),
                state=d.get("state", "cancel"),
            )
        except Exception as e:
            return CryptoOrderResult(success=False, message=str(e))

    async def get_open_orders(self, market: Optional[str] = None) -> List[CryptoOpenOrder]:
        params: dict = {"state": "wait"}
        if market:
            params["market"] = market
        data = await self._get("/orders", params=params, auth=True)
        return [
            CryptoOpenOrder(
                order_id=d.get("uuid", ""),
                market=d.get("market", ""),
                side=d.get("side", ""),
                ord_type=d.get("ord_type", ""),
                price=float(d.get("price") or 0),
                volume=float(d.get("volume") or 0),
                remaining_volume=float(d.get("remaining_volume") or 0),
                created_at=d.get("created_at", ""),
                state=d.get("state", ""),
            )
            for d in data
        ]

    # ── WebSocket ─────────────────────────────────────────────────────

    async def subscribe_ticker(
        self,
        markets: List[str],
        callback: Callable[[CryptoTicker], None],
    ) -> None:
        """실시간 시세 구독 (백그라운드 Task로 실행)"""
        self._ws_task = asyncio.create_task(
            self._ws_loop(markets, callback)
        )

    async def _ws_loop(self, markets: List[str], callback: Callable) -> None:
        subscribe_msg = json.dumps([
            {"ticket": str(uuid.uuid4())},
            {"type": "ticker", "codes": markets},
        ])
        while True:
            try:
                async with websockets.connect(WS_URL) as ws:
                    await ws.send(subscribe_msg)
                    logger.info(f"Upbit WS subscribed: {markets}")
                    async for raw in ws:
                        try:
                            data = json.loads(raw)
                            ticker = CryptoTicker(
                                market=data.get("code", ""),
                                trade_price=float(data.get("trade_price", 0)),
                                opening_price=float(data.get("opening_price", 0)),
                                high_price=float(data.get("high_price", 0)),
                                low_price=float(data.get("low_price", 0)),
                                prev_closing_price=float(data.get("prev_closing_price", 0)),
                                change_rate=float(data.get("signed_change_rate", 0)),
                                acc_trade_volume_24h=float(data.get("acc_trade_volume_24h", 0)),
                                acc_trade_price_24h=float(data.get("acc_trade_price_24h", 0)),
                                timestamp=int(data.get("timestamp", 0)),
                            )
                            callback(ticker)
                        except Exception as e:
                            logger.warning(f"Upbit WS parse error: {e}")
            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error(f"Upbit WS error: {e}, reconnecting in 5s...")
                await asyncio.sleep(5)
