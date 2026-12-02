"""코인원 거래소 어댑터

코인원 공식 API v2.1 규격 기준.
- Public : https://docs.coinone.co.kr/reference/tickers (public/v2/...)
- Private: https://docs.coinone.co.kr/reference/find-balance (v2.1/...)
  · payload = base64( json( {access_token, nonce, ...} ) )
  · nonce   = UUID v4 문자열
  · sign    = HMAC-SHA512(payload, SECRET_KEY).hexdigest()  (secret 은 원문 그대로)
"""
import hmac
import hashlib
import json
import base64
import time
import uuid
import logging
import asyncio
import contextlib
from datetime import datetime, timezone
from typing import Optional, List, Callable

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

REST_BASE = "https://api.coinone.co.kr"

# ★공개 웹소켓 주소 — 한 벌로 둔다(2026-11-14 운영 실측)★ 예전 주소
# `wss://pub-api.coinone.co.kr/ws` 는 **DNS 에 없는 이름**이라 운영 로그에
# "[Errno -5] No address associated with hostname" 이 끝없이 쌓였고 코인원 실시간
# 시세·호가가 한 번도 붙지 않았다. 공식 문서(docs.coinone.co.kr/reference/public-websocket-1)
# 의 주소는 `wss://stream.coinone.co.kr` — 2026-11-14 실접속으로 CONNECTED·SUBSCRIBED·
# DATA(TICKER)·PONG 을 받아 확인했다.
WS_PUBLIC_URL = "wss://stream.coinone.co.kr"
#: 서버는 마지막 PING 뒤 30분이면 유휴 연결로 끊는다(같은 문서). 넉넉히 10분마다 보낸다.
WS_PING_INTERVAL_SEC = 600
WS_PING_MSG = '{"request_type":"PING"}'


async def ws_keepalive(ws, interval: float = WS_PING_INTERVAL_SEC) -> None:
    """코인원 공개 웹소켓 유휴 종료 방지 — 연결이 살아 있는 동안 PING 을 보낸다."""
    while True:
        await asyncio.sleep(interval)
        await ws.send(WS_PING_MSG)


@contextlib.asynccontextmanager
async def ws_keepalive_running(ws, interval: float = WS_PING_INTERVAL_SEC):
    """`async with connect(...) as ws, ws_keepalive_running(ws):` — 블록을 나가면 PING 도 멈춘다."""
    task = asyncio.create_task(ws_keepalive(ws, interval))
    try:
        yield task
    finally:
        task.cancel()
        try:
            await task
        except (asyncio.CancelledError, Exception):
            pass
DEFAULT_QUOTE = "KRW"


def parse_coinone_market(market: str) -> tuple[str, str]:
    """'KRW-BTC' → ('KRW', 'BTC'). 단일 심볼('BTC')이면 quote=KRW 로 간주.

    모듈 레벨 함수 — 인스턴스 상태(토큰/시크릿) 없이 순수 변환만 하므로
    `CoinoneAdapter` 밖(예: `app/ws/broker_hub.py`)에서도 재사용 가능.
    """
    parts = market.split("-")
    if len(parts) == 2:
        return parts[0].upper(), parts[1].upper()
    return DEFAULT_QUOTE, market.upper()


class CoinoneAdapter(CryptoExchangeAdapter):
    """코인원 REST 어댑터 (v2.1 API)"""

    def __init__(self):
        self._access_token: str = ""
        self._secret_key: str = ""
        self._client: Optional[httpx.AsyncClient] = None

    # ── 내부 헬퍼 ─────────────────────────────────────────────────────

    def _make_payload(self, params: dict) -> str:
        """payload = base64(JSON) — 코인원 v2.1 인증 방식.

        nonce 는 UUID v4 (밀리초 timestamp 아님). access_token/nonce 를
        주입한 새 dict 를 만들어 호출측 params 원본을 오염시키지 않는다.
        """
        body = dict(params)
        body["access_token"] = self._access_token
        body["nonce"] = str(uuid.uuid4())
        return base64.b64encode(json.dumps(body).encode("utf-8")).decode("utf-8")

    def _sign(self, encoded_payload: str) -> str:
        """HMAC-SHA512 서명 (secret 은 원문 그대로 사용 — v2.1 규격)."""
        return hmac.new(
            self._secret_key.encode("utf-8"),
            encoded_payload.encode("utf-8"),
            hashlib.sha512,
        ).hexdigest()

    def _private_headers(self, encoded_payload: str) -> dict:
        return {
            "Content-Type": "application/json",
            "X-COINONE-PAYLOAD": encoded_payload,
            "X-COINONE-SIGNATURE": self._sign(encoded_payload),
        }

    def _ensure_client(self) -> None:
        """HTTP client lazy init (UnifiedRegistry 가 connect 없이 어댑터 반환 시 안전)."""
        if self._client is None:
            self._client = httpx.AsyncClient(timeout=10.0)

    async def _public_get(self, path: str, params: Optional[dict] = None) -> dict:
        self._ensure_client()
        r = await self._client.get(f"{REST_BASE}{path}", params=params)
        r.raise_for_status()
        return r.json()

    async def _private_post(self, path: str, params: dict) -> dict:
        """v2.1 private 요청.

        코인원은 base64 payload 를 body 로 그대로 전송한다. Content-Type 이
        application/json 이므로 payload(문자열)를 content 로 보낸다.
        """
        self._ensure_client()
        encoded = self._make_payload(params)
        headers = self._private_headers(encoded)
        r = await self._client.post(
            f"{REST_BASE}{path}",
            content=encoded,
            headers=headers,
        )
        r.raise_for_status()
        return r.json()

    def _parse_market(self, market: str) -> tuple[str, str]:
        """'KRW-BTC' → ('KRW', 'BTC'). 단일 심볼('BTC')이면 quote=KRW 로 간주."""
        return parse_coinone_market(market)

    # ── 연결 ──────────────────────────────────────────────────────────

    async def connect(self, access_key: str, secret_key: str) -> bool:
        """코인원: access_key = access_token. 잔고 조회로 키/서명 검증."""
        self._access_token = access_key
        self._secret_key = secret_key
        self._client = httpx.AsyncClient(timeout=10.0)
        try:
            await self.get_balance()
            logger.info("Coinone connected")
            return True
        except Exception as e:
            logger.error(f"Coinone connect failed: {e}")
            return False

    async def disconnect(self) -> None:
        if self._client:
            await self._client.aclose()
        logger.info("Coinone disconnected")

    # ── 시세 조회 ─────────────────────────────────────────────────────

    async def get_ticker(self, market: str) -> CryptoTicker:
        """public/v2 개별 티커 조회.

        GET /public/v2/ticker_new/{quote}/{target}?additional_data=true
        → {"tickers": [{last, first, high, low, quote_volume, ...}]}
        """
        quote, target = self._parse_market(market)
        data = await self._public_get(
            f"/public/v2/ticker_new/{quote}/{target}",
            params={"additional_data": "true"},
        )
        tickers = data.get("tickers", [])
        t = tickers[0] if tickers else {}
        return self._ticker_from(market, t, int(data.get("server_time", 0) or 0))

    @staticmethod
    def _ticker_from(market: str, t: dict, server_time: int = 0) -> CryptoTicker:
        """코인원 티커 한 칸 → `CryptoTicker`. ★단일 조회와 전체 조회가 같은 벌을 쓴다★

        `/public/v2/ticker_new/{quote}/{target}` 과 `/public/v2/ticker_new/{quote}` 의
        칸은 필드가 같다(2026-09-11 실측 — `additional_data=true` 를 붙이면 전체
        조회에도 `yesterday_last` 가 온다). 파싱을 두 벌로 두면 같은 화면의
        위(목록)와 아래(단일)가 서로 다른 값을 말하게 된다.
        """
        last = float(t.get("last", 0) or 0)
        # additional_data=true 시 yesterday_last 제공. 없으면 first(당일 시가)로 대체.
        prev_close = float(t.get("yesterday_last", 0) or 0) or float(t.get("first", 0) or 0)
        return CryptoTicker(
            market=market,
            trade_price=last,
            opening_price=float(t.get("first", 0) or 0),
            high_price=float(t.get("high", 0) or 0),
            low_price=float(t.get("low", 0) or 0),
            prev_closing_price=prev_close,
            change_rate=(last - prev_close) / prev_close if prev_close else 0.0,
            acc_trade_volume_24h=float(t.get("target_volume", 0) or 0),
            acc_trade_price_24h=float(t.get("quote_volume", 0) or 0),
            timestamp=int(server_time or t.get("timestamp", 0) or 0),
        )

    async def get_tickers(self, market_list: List[str]) -> dict:
        """여러 종목을 **한 번에**. `/public/v2/ticker_new/{quote}` 한 번으로 받는다.

        ★실측(2026-09-11)★ 코인원 전체 조회는 364종을 0.17초에 준다.
        종목마다 따로 부르면 종목 수만큼 요청이 나가고, 5초 폴링이라 고객 한 명이
        1분에 거래소를 종목수×12 번 두드리게 된다.
        ★거래소에 없는 종목은 넣지 않는다★ 응답에 그 칸이 아예 없다 — 빈 칸을
        만들어 ₩0 을 시세라고 말하지 않는다(§178).
        ★기준통화가 섞여 있으면 기본 구현으로 돌아간다★ 전체 조회는 한 통화만 준다.
        """
        pairs = [self._parse_market(m) for m in market_list]
        quotes = {q for q, _ in pairs}
        if len(quotes) != 1:
            return await super().get_tickers(market_list)
        quote = quotes.pop()
        data = await self._public_get(
            f"/public/v2/ticker_new/{quote}",
            params={"additional_data": "true"},
        )
        server_time = int(data.get("server_time", 0) or 0)
        by_symbol = {
            str(t.get("target_currency", "")).upper(): t
            for t in data.get("tickers", [])
            if isinstance(t, dict)
        }
        out = {}
        for market, (_, target) in zip(market_list, pairs):
            t = by_symbol.get(target.upper())
            if t is None:
                continue
            out[market] = self._ticker_from(market, t, server_time)
        return out

    async def get_orderbook(self, market: str) -> CryptoOrderbook:
        """public/v2 호가 조회.

        GET /public/v2/orderbook/{quote}/{target}?size=15
        → {"bids": [{price, qty}], "asks": [{price, qty}]}
        """
        quote, target = self._parse_market(market)
        data = await self._public_get(
            f"/public/v2/orderbook/{quote}/{target}",
            params={"size": 15},
        )
        asks_raw = data.get("asks", [])[:15]
        bids_raw = data.get("bids", [])[:15]
        max_len = max(len(asks_raw), len(bids_raw))
        units = []
        for i in range(max_len):
            ask = asks_raw[i] if i < len(asks_raw) else {}
            bid = bids_raw[i] if i < len(bids_raw) else {}
            units.append(OrderbookUnit(
                ask_price=float(ask.get("price", 0) or 0),
                bid_price=float(bid.get("price", 0) or 0),
                ask_size=float(ask.get("qty", 0) or 0),
                bid_size=float(bid.get("qty", 0) or 0),
            ))
        return CryptoOrderbook(
            market=market,
            timestamp=int(data.get("timestamp", 0) or 0),
            total_ask_size=sum(float(a.get("qty", 0) or 0) for a in asks_raw),
            total_bid_size=sum(float(b.get("qty", 0) or 0) for b in bids_raw),
            orderbook_units=units,
        )

    # ── 잔고 조회 ─────────────────────────────────────────────────────

    async def get_balance(self, currency: Optional[str] = None) -> List[CryptoBalance]:
        """v2.1 전체 잔고 조회.

        POST /v2.1/account/balance/all
        → {"result":"success","error_code":"0",
           "balances":[{currency, available, limit, average_price}]}
        available = 가용 잔고, limit = 주문에 걸린(묶인) 잔고.
        """
        data = await self._private_post("/v2.1/account/balance/all", {})
        if data.get("result") != "success":
            raise RuntimeError(
                f"Coinone balance error: result={data.get('result')} "
                f"error_code={data.get('error_code')} "
                f"error_msg={data.get('error_msg', '')}"
            )
        result = []
        for item in data.get("balances", []):
            if not isinstance(item, dict):
                continue
            coin = str(item.get("currency", "")).upper()
            if not coin:
                continue
            if currency and coin != currency.upper():
                continue
            avail = float(item.get("available", 0) or 0)
            locked = float(item.get("limit", 0) or 0)
            result.append(CryptoBalance(
                currency=coin,
                balance=avail + locked,           # 총 보유 = 가용 + 묶인
                locked=locked,
                avg_buy_price=float(item.get("average_price", 0) or 0),
            ))
        return result

    async def get_trading_fee(self, market: str) -> dict:
        """이 계정의 실제 매매 수수료율 — `POST /v2.1/account/trade_fee`(공식 문서,
        2026-10-18 확인: https://docs.coinone.co.kr/reference/find-all-trade-fees).

        ★업비트의 `get_trading_fee`와 다른 응답 모양★ 코인원은 한 번에 **모든
        거래쌍**의 `{quote_currency, target_currency, maker, taker}` 배열을 주므로
        여기서 요청한 `market` 과 맞는 한 쌍을 찾아야 한다. 맞는 쌍이 없으면
        모르는 칸을 아는 척하지 않고 `None`(§178).

        ★taker 를 양쪽에 쓴다★ 이 값을 쓰는 화면([100%] 매수·매도 버튼)은 **즉시
        체결**을 노리므로 메이커(오더북에 걸려 기다리는 주문) 수수료가 아니라
        테이커 수수료가 맞다 — 둘이 다른 계정에서 메이커 값을 쓰면 수수료를
        낮게 잡아 또 잔액부족이 날 수 있다.
        """
        data = await self._private_post("/v2.1/account/trade_fee", {})
        if data.get("result") != "success":
            return {"bid_fee": None, "ask_fee": None}

        quote, target = self._parse_market(market)

        def _rate(v) -> Optional[float]:
            if v is None or isinstance(v, bool):
                return None
            try:
                f = float(v)
            except (TypeError, ValueError):
                return None
            return f if 0.0 <= f < 1.0 else None

        for row in data.get("fee_rates", []) or []:
            if not isinstance(row, dict):
                continue
            if (str(row.get("quote_currency", "")).upper() == quote
                    and str(row.get("target_currency", "")).upper() == target):
                taker = _rate(row.get("taker"))
                return {"bid_fee": taker, "ask_fee": taker}
        return {"bid_fee": None, "ask_fee": None}

    # ── 입출금 내역 (READ-ONLY) ───────────────────────────────────────

    async def get_transfer_history(self, days: int = 90, size: int = 100) -> List[dict]:
        """KRW + 코인 입출금 내역 통합 조회 (READ-ONLY — 주문/출금 실행 없음).

        코인원 v2.1 공식 API (docs.coinone.co.kr):
        - POST /v2.1/transaction/krw/history   (KRW 입출금, 응답 키: transactions)
        - POST /v2.1/transaction/coin/history  (코인 입출금, 응답 키: transaction)
        제약: 시간 범위 최대 90일, size 1~100. _private_post 재사용.

        반환: 정규화 dict 리스트(최신순).
          {type: "deposit"|"withdrawal", currency, amount, fee, status,
           timestamp(UTC ISO8601), tx_id}
        """
        now_ms = int(time.time() * 1000)
        from_ms = now_ms - min(max(days, 1), 90) * 86_400_000
        base_params = {
            "from_ts": from_ms,
            "to_ts": now_ms,
            "size": min(max(size, 1), 100),
        }

        def _norm(item: dict, currency_fallback: str) -> Optional[dict]:
            if not isinstance(item, dict):
                return None
            ttype = str(item.get("type", "")).upper()
            if ttype not in ("DEPOSIT", "WITHDRAWAL"):
                return None
            ts_ms = int(item.get("created_at", 0) or 0)
            ts_iso = (
                datetime.fromtimestamp(ts_ms / 1000, tz=timezone.utc).isoformat()
                if ts_ms else ""
            )
            return {
                "type": "deposit" if ttype == "DEPOSIT" else "withdrawal",
                "currency": str(item.get("currency", "") or currency_fallback).upper(),
                "amount": float(item.get("amount", 0) or 0),
                "fee": float(item.get("fee", 0) or 0),
                "status": str(item.get("status", "") or ""),
                "timestamp": ts_iso,
                "tx_id": str(item.get("txid", "") or item.get("id", "")),
            }

        transfers: List[dict] = []

        # 1) KRW 입출금
        krw = await self._private_post("/v2.1/transaction/krw/history", dict(base_params))
        if krw.get("result") != "success":
            raise RuntimeError(f"Coinone KRW history error: {self._error_message(krw)}")
        for item in krw.get("transactions", []) or []:
            n = _norm(item, "KRW")
            if n:
                transfers.append(n)

        # 2) 코인 입출금 — 공식 응답 키는 'transaction'(단수). 방어적으로 복수형도 처리.
        coin = await self._private_post("/v2.1/transaction/coin/history", dict(base_params))
        if coin.get("result") != "success":
            raise RuntimeError(f"Coinone coin history error: {self._error_message(coin)}")
        for item in (coin.get("transaction") or coin.get("transactions") or []):
            n = _norm(item, "")
            if n:
                transfers.append(n)

        transfers.sort(key=lambda t: t["timestamp"], reverse=True)
        return transfers

    # ── 주문 ──────────────────────────────────────────────────────────

    async def buy_market(self, market: str, amount_krw: float) -> CryptoOrderResult:
        """시장가 매수 — v2.1 은 amount(지불 KRW 금액) 기준."""
        quote, target = self._parse_market(market)
        params = {
            "quote_currency": quote,
            "target_currency": target,
            "side": "BUY",
            "type": "MARKET",
            "amount": to_order_str(amount_krw),
        }
        return await self._place_order(market, "bid", params)


    # ── 코인원 호가단위 ─────────────────────────────────────────────────────
    # ★2026-09-07 실계좌에서 드러남★ 지정가 주문이 두 겹으로 막혀 있었다:
    #   ① error_code=163 "post_only is required for LIMIT order" — v2.1 은 LIMIT 에
    #      post_only 를 **필수**로 받는다. 우리는 아예 안 보내 모든 지정가가 거부됐다.
    #   ② error_code=310 "Unavailable price unit" — 가격을 호가단위로 맞춰야 한다.
    # 둘 다 '주문이 안 나간다'로만 보여 원인을 가리기 쉽다.
    @staticmethod
    def _tick_size(price: float) -> float:
        """코인원 KRW 마켓 호가단위(2024~ 기준)."""
        p = float(price)
        for limit, tick in ((1, 0.0001), (10, 0.001), (100, 0.01), (1_000, 0.1),
                            (10_000, 1), (100_000, 10), (1_000_000, 100),
                            (10_000_000, 1_000)):
            if p < limit:
                return tick
        return 10_000.0

    @classmethod
    def _align_price(cls, price: float) -> float:
        """호가단위로 내림 — 올리면 의도보다 비싸게 산다."""
        tick = cls._tick_size(price)
        aligned = (float(price) // tick) * tick
        return round(aligned, 8) if tick < 1 else float(int(aligned))

    async def buy_limit(self, market: str, price: float, volume: float) -> CryptoOrderResult:
        quote, target = self._parse_market(market)
        params = {
            "quote_currency": quote,
            "target_currency": target,
            "side": "BUY",
            "type": "LIMIT",
            "price": to_order_str(self._align_price(price)),
            "qty": to_order_str(volume),
            # v2.1 필수 — 없으면 error_code=163 으로 전량 거부된다.
            # False = 일반 지정가(즉시 체결 가능하면 체결). 지정가 매매의 기본 기대다.
            "post_only": False,
        }
        return await self._place_order(market, "bid", params)

    async def sell_market(self, market: str, volume: float) -> CryptoOrderResult:
        """시장가 매도 — v2.1 은 qty(매도 수량) 기준."""
        quote, target = self._parse_market(market)
        params = {
            "quote_currency": quote,
            "target_currency": target,
            "side": "SELL",
            "type": "MARKET",
            "qty": to_order_str(volume),
        }
        return await self._place_order(market, "ask", params)

    async def sell_limit(self, market: str, price: float, volume: float) -> CryptoOrderResult:
        quote, target = self._parse_market(market)
        params = {
            "quote_currency": quote,
            "target_currency": target,
            "side": "SELL",
            "type": "LIMIT",
            "price": to_order_str(self._align_price(price)),
            "qty": to_order_str(volume),
            # v2.1 필수 — 없으면 error_code=163 으로 전량 거부된다.
            # False = 일반 지정가(즉시 체결 가능하면 체결). 지정가 매매의 기본 기대다.
            "post_only": False,
        }
        return await self._place_order(market, "ask", params)

    @staticmethod
    def _error_message(data: dict) -> str:
        """실패 응답의 원문 메시지 보존 (§178 — 잔고부족/권한없음 등 그대로 전달)."""
        msg = f"error_code={data.get('error_code')}"
        error_msg = data.get("error_msg") or data.get("errorMsg") or ""
        if error_msg:
            msg += f" {error_msg}"
        return msg

    async def _place_order(self, market: str, side: str, params: dict) -> CryptoOrderResult:
        """POST /v2.1/order — 성공 시 {result:success, order_id:...}."""
        try:
            data = await self._private_post("/v2.1/order", params)
            # ★코인원도 거절을 **200** 으로 준다★ 이 갈래는
            #   `order_submit_failure_message` 를 한 번도 안 지나므로, 여태 고객이 읽은
            #   것은 `_error_message` 의 「error_code=108 …」 였다 — **코드가 앞에 서서**
            #   읽을 말이 뒤로 밀리고 앞머리(「거래소가 거절했습니다」)도 없었다
            #   (조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹ᵇ²). 판정(`result == "success"`)은 그대로다.
            #   ★`_error_message` 는 남는다★ 잔고·체결내역 조회가 `raise` 문구로 아직
            #   쓴다(이 파일의 `RuntimeError(...)` 셋) — 그쪽은 고객 화면이 아니다.
            success = data.get("result") == "success"
            return CryptoOrderResult(
                success=success,
                order_id=str(data.get("order_id", "")),
                market=market,
                side=side,
                message=(
                    "ok" if success
                    else order_rejected_body_message(data, data.get("error_code"))
                ),
            )
        except Exception as e:
            # ★예외 원문(영어·요청 URL)을 고객 화면에 싣지 않는다 — 그리고
            #   «타임아웃을 실패로 단정하지 않는다»(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴²ⓐ″).
            #   이 자리는 예외를 삼켜 200 + `ok:false` 로 나가므로 라우트의 `except`
            #   갈래(정직한 문구)를 못 지난다. 판정은 `order_submit_failure_message`
            #   한 벌이고, 원문은 서버 로그에만 남긴다.
            logger.exception("[코인원] 주문 제출 예외 — 원문은 로그에만 남긴다")
            # ★(2026-10-28) 타임아웃·끊김은 실패가 아니라 «접수 여부 불명»★ — 엔진이
            #   이 표식을 보고 `submitting` 으로 남겨 재주문하지 않는다(이중주문 차단).
            if is_ambiguous_network_error(e):
                return CryptoOrderResult(success=False, message=AMBIGUOUS_ORDER_MESSAGE)
            return CryptoOrderResult(
                success=False, message=order_submit_failure_message(e),
            )

    # ── 주문 관리 ─────────────────────────────────────────────────────

    async def cancel_order(self, order_id: str, market: str = "KRW-BTC", side: str = "bid") -> CryptoOrderResult:
        """POST /v2.1/order/cancel — order_id + quote/target currency 필수."""
        quote, target = self._parse_market(market)
        params = {
            "order_id": order_id,
            "quote_currency": quote,
            "target_currency": target,
        }
        try:
            data = await self._private_post("/v2.1/order/cancel", params)
            success = data.get("result") == "success"
            return CryptoOrderResult(
                success=success,
                order_id=order_id,
                state="cancel",
                message="ok" if success else self._error_message(data),
            )
        except Exception as e:
            return CryptoOrderResult(success=False, message=str(e))

    async def get_open_orders(self, market: Optional[str] = None) -> List[CryptoOpenOrder]:
        """POST /v2.1/order/active_orders → {"result":"success","active_orders":[...]}

        ★조회 실패를 「0건」이라 말하지 않는다★ 코인원은 실패도 **HTTP 200** 으로
        준다(실측: 빈 payload → 200 `{"result":"error","error_code":"120"}`). 그래서
        `raise_for_status()` 는 통과하고, 종전 코드는 본문 `result` 를 안 본 채
        `active_orders` 가 없으니 **빈 목록**을 돌려줬다. 그리드는 «목록에서 사라진
        주문 = 체결» 로 읽어(`coin_strategy_engine.py:324`) 반대편 **실주문**을 낸다
        — 키가 끊긴 고객의 조회 실패 한 번이 실주문 여러 건이 됐다. 빗썸과 같은 자리다.

        ★「자료 없음」 코드는 코인원에 없다(실측)★ 공식 에러코드표 전체(4~3018)에
        빗썸 5600 같은 「자료가 없다」 코드가 **0건**이다. 그러므로 `result != success`
        는 전부 진짜 실패로 읽어도 멀쩡한 고객을 막지 않는다. 미체결이 없는 계좌는
        `result=success` + 빈 배열로 온다(공식 예시).

        응답 키는 `active_orders` 와 `open_orders` 를 **둘 다** 받는다 — 공식 문서의
        같은 기능 라우트(`/v2.1/order/open_orders`)는 `open_orders` 로 적고 있고,
        이 라우트도 실존한다(실측: 없는 경로는 404, 이 둘은 200). 키 이름이 갈려도
        고객의 미체결이 조용히 «0건» 이 되면 안 된다.

        두 호출자는 모두 `try/except` 안이라(`:324`·`:382`) 던지면 그 주기를 한 번
        건너뛰고 다음 주기에 다시 묻는다.
        """
        if market:
            quote, target = self._parse_market(market)
        else:
            quote, target = DEFAULT_QUOTE, "BTC"
        data = await self._private_post(
            "/v2.1/order/active_orders",
            {"quote_currency": quote, "target_currency": target},
        )
        if data.get("result") != "success":
            raise RuntimeError(f"Coinone open orders error: {self._error_message(data)}")
        orders = data.get("active_orders")
        if orders is None:
            orders = data.get("open_orders")
        if orders is None:
            raise RuntimeError(
                "Coinone open orders error: result=success 인데 응답에 "
                "active_orders/open_orders 가 없다 — 미체결을 못 읽었다"
            )
        return [
            CryptoOpenOrder(
                order_id=str(o.get("order_id", "")),
                market=f"{o.get('quote_currency', quote)}-{o.get('target_currency', target)}",
                side="bid" if str(o.get("side", "")).upper() == "BUY" else "ask",
                ord_type=str(o.get("type", "LIMIT")).lower(),
                price=float(o.get("price", 0) or 0),
                volume=float(o.get("original_qty", 0) or 0),
                remaining_volume=float(o.get("remain_qty", 0) or 0),
                created_at=str(o.get("ordered_at", "")),
                state="wait",
            )
            for o in orders
        ]

    # ── WebSocket (stub) ──────────────────────────────────────────────

    async def subscribe_ticker(
        self,
        markets: List[str],
        callback: Callable[[CryptoTicker], None],
    ) -> None:
        """코인원 WebSocket 시세 구독 (`WS_PUBLIC_URL`)"""
        import websockets

        async def _ws_loop():
            url = WS_PUBLIC_URL
            # _parse_market → (quote, target); WS 는 target 심볼(coin_type)만 사용
            pairs = [self._parse_market(m) for m in markets]
            subscribe_msgs = [
                json.dumps({
                    "request_type": "SUBSCRIBE",
                    "channel": "TICKER",
                    "topic": {"quote_currency": quote, "target_currency": target},
                })
                for quote, target in pairs
            ]
            while True:
                try:
                    async with websockets.connect(url) as ws, ws_keepalive_running(ws):
                        for msg in subscribe_msgs:
                            await ws.send(msg)
                        logger.info(f"Coinone WS subscribed: {markets}")
                        async for raw in ws:
                            try:
                                data = json.loads(raw)
                                if data.get("response_type") != "DATA":
                                    continue
                                content = data.get("data", {})
                                quote = content.get("quote_currency", "KRW")
                                coin = content.get("target_currency") or content.get("coin_type", "")
                                market_id = f"{quote}-{coin}"
                                last = float(content.get("last", 0) or 0)
                                yesterday = float(content.get("yesterday_last", last) or last)
                                ticker = CryptoTicker(
                                    market=market_id,
                                    trade_price=last,
                                    opening_price=float(content.get("first", 0) or 0),
                                    high_price=float(content.get("high", 0) or 0),
                                    low_price=float(content.get("low", 0) or 0),
                                    prev_closing_price=yesterday,
                                    change_rate=(last - yesterday) / yesterday if yesterday else 0.0,
                                    acc_trade_volume_24h=float(content.get("target_volume", 0)
                                                               or content.get("volume", 0) or 0),
                                )
                                callback(ticker)
                            except Exception as e:
                                logger.warning(f"Coinone WS parse error: {e}")
                except asyncio.CancelledError:
                    break
                except Exception as e:
                    logger.error(f"Coinone WS error: {e}, reconnecting in 5s...")
                    await asyncio.sleep(5)

        asyncio.create_task(_ws_loop())
