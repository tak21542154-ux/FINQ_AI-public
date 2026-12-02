"""
글로벌(USDT 선물·현물) 코인 실시간 호가·시세 WebSocket 허브 — `/ws/futures`
=================================================================================

★`/ws/coin`(`app/ws/broker_hub.py` · `CoinRealtimeManager`)가 아키텍처 템플릿이다★
UI 연결 관리 → 심볼당 upstream task 1개 → 구독자 0명이면 5초 대기 → 끊기면 재연결 →
공개 스키마로 변환해 브로드캐스트. 이 파일은 그 철학을 그대로 따르되, KR 코인과
**결정적으로 다른 두 점**만 추가로 다룬다(2026-11-03, 토니 지시).

★차이 ① — 거래소가 2개뿐이고 순서가 있다★
`alpha-desktop/src/lib/quoteExchange.ts`의 `GLOBAL_QUOTE_EXCHANGES = ['binance','okx']`
와 **같은 순서**를 쓴다(`global_exchange_try_order` — 그 파일의 `exchangeTryOrder`와
같은 철학: 바이낸스 우선, 직전에 값을 준 거래소를 앞으로 당김). 그 파일의 실측
(2026-08-28)대로 **바이낸스가 이 백엔드(AWS 서울)에서 네트워크 레벨로 막혀 있을
가능성**이 있다 — 그래서 클라이언트는 거래소를 지정하지 않고, 서버가 내부
fallback 순서로 고른다(REST `globalExchangeTryOrder`와 같은 철학). 실제로 어느
거래소가 데이터를 줬는지는 응답의 `exchange` 필드로 밝힌다(값과 라벨이 늘 같은
거래소를 가리켜야 한다 — `quoteExchange.ts` 머리말과 같은 §178 근거).

★차이 ② — §178: 죽은 거래소를 매번 빠르게 두드리지 않는다★
바이낸스가 막혀 있는 전례가 있으므로, 심볼별로 **거래소마다 독립된 지수 백오프**
(`app/services/realtime_quote_streamer.py`가 이미 쓰는 `ws_reconnect.BackoffPolicy`
재사용 — 새 백오프를 짓지 않는다)를 둔다. 바이낸스는 실패가 쌓일수록 최대 5분
간격으로만 재시도하고, 그동안 그 심볼은 OKX로 서빙한다. OKX 는 평소 정상이므로
짧은 백오프(최대 30초)만 둔다. 한 심볼의 바이낸스 실패가 다른 심볼이나 OKX 시도에
영향을 주지 않는다 — 실패 상태를 **심볼×거래소** 단위로 따로 센다.

★ccxt Pro 확인(2026-11-03, docs.ccxt.com/docs/pro-manual, 추측 0건)★
  · `import ccxt.pro as ccxtpro` — 메인 `ccxt` 패키지에 무료로 포함(설치된 버전
    4.5.90 에서 `hasattr(ccxtpro, 'binance')`/`'okx'` 둘 다 `True` 로 직접 확인).
  · `watch_ticker(symbol, params={})` · `watch_order_book(symbol, limit=None,
    params={})` — 로컬 설치본의 `inspect.signature` 로 시그니처까지 직접 대조했다.
  · 끊기면 **다음 `watch_*` 호출이 자동으로 재연결을 시도**한다(문서 명시) — 그래서
    이 파일은 연결 객체를 매 실패마다 새로 만들지 않고 `REST futures.py`의
    `_public_ex` 캐시와 같은 결로 **거래소당 하나**를 계속 재사용한다.
  · 실측(이 샌드박스에서, 2026-11-03): OKX·바이낸스 **둘 다** `watch_ticker`·
    `watch_order_book` 이 `BTC/USDT:USDT` 로 정상 응답했다. ★운영 서버(AWS 서울)
    에서는 바이낸스가 과거 REST 공개 API 에서 500 을 낸 전례가 있어 다를 수
    있다★ — 이 샌드박스가 붙는다고 운영도 붙는다고 단정하지 않는다(그래서 이
    모듈의 전제 자체가 "바이낸스가 막혀도 자연히 OKX로 넘어간다"다).

★REST(`app/api/routes/futures.py`)와 짝을 맞춘다 — 한 글자도 건드리지 않았다★
  · 심볼 포맷: ccxt 통일 심볼(현물 `BTC/USDT`, 무기한 선물 `BTC/USDT:USDT`).
    시장 판별은 REST 가 이미 쓰는 순수 함수 `market_type_for`(콜론 유무)를
    **그대로 가져와 쓴다**(중복 구현 금지 — 두 벌이면 언젠가 갈라진다).
  · 호가 모양: REST `/api/futures/orderbook`과 같은 `{price, quantity}`(KR 코인
    WS의 `{price, size}`와는 다르다 — 이 파일은 REST 글로벌 선물의 짝이므로 그
    쪽 모양을 따른다). 단수는 토니 지시대로 KR 과 같은 **10단**으로 통일한다
    (REST 글로벌은 기본 15단이지만, 이 WS 는 실시간 푸시용으로 10단 정책을 쓴다).
  · 시세 필드: `watch_ticker` 가 돌려주는 ccxt 통일 ticker dict 를 그대로 쓴다
    (last/bid/ask/high/low/percentage/baseVolume/quoteVolume) — REST 티커 라우트도
    그 dict 를 가공 없이 그대로 돌려주므로(`"ticker": ticker`), 데스크톱이 이미
    그 필드명으로 파싱하는 코드(`coinmarket.ts`의 `last`·`percentage`·
    `quoteVolume`·`high`·`low`)와 바로 맞는다 — KR 의 `price`/`change_rate`/
    `volume_24h` 이름으로 새로 바꾸면 그 파싱 코드와 갈라진다.
"""

import asyncio
import json
import logging
import time
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.api.routes.futures import market_type_for
from app.services.ws_reconnect import BackoffPolicy

logger = logging.getLogger(__name__)

router = APIRouter()


# ── 거래소 후보·순서 (순수 함수) ──────────────────────────────────────────────
#: 데스크톱 `quoteExchange.ts GLOBAL_QUOTE_EXCHANGES` 와 **같은 값·같은 순서**다.
#: 갈라지면 REST 폴백과 WS 가 서로 다른 거래소를 우선한다.
GLOBAL_QUOTE_EXCHANGES = ("binance", "okx")


def global_exchange_try_order(preferred: Optional[str]) -> List[str]:
    """시도 순서를 낸다 — 바이낸스가 먼저, 직전 성공 거래소가 있으면 그게 먼저다.

    ★순수 함수다★ — `quoteExchange.ts exchangeTryOrder`와 같은 철학(죽은 거래소를
    매 시도마다 먼저 두드리면 그 타임아웃만큼 갱신이 밀린다).
    """
    rest = [e for e in GLOBAL_QUOTE_EXCHANGES if e != preferred]
    if preferred in GLOBAL_QUOTE_EXCHANGES:
        return [preferred] + rest
    return rest


def pick_attempt_exchange(order: List[str], now: float, next_retry_at: Dict[str, float]) -> str:
    """이번 시도에 쓸 거래소 하나를 고른다 — 쿨다운(백오프 대기) 중인 후보는 건너뛴다.

    ★순수 함수다★ `next_retry_at`: {거래소: 그 거래소를 다시 시도해도 되는 monotonic
    시각}. 전부 쿨다운 중이면(바이낸스·OKX 둘 다 실패) 가장 먼저 풀리는 후보를 낸다
    — `None`을 내지 않는다(호출측이 매번 거래소 하나는 쥐고 있어야 한다).
    """
    for ex in order:
        if now >= next_retry_at.get(ex, 0.0):
            return ex
    return min(order, key=lambda ex: next_retry_at.get(ex, 0.0))


# ── 거래소별 백오프 정책 ───────────────────────────────────────────────────────
# ★새 백오프를 짓지 않는다★ `ws_reconnect.BackoffPolicy`(`realtime_quote_streamer.py`
# 가 이미 쓰는 한 벌)를 그대로 재사용한다. 바이낸스만 상한을 훨씬 길게 둔다 —
# 전례(2026-08-28 실측, `quoteExchange.ts` 머리말)로 이 백엔드 환경에서 네트워크
# 레벨로 막혀 있을 수 있다고 알고 있으므로, 막혀 있는 동안 그 사실을 알면서도
# 매번 빠르게 두드리지 않는다(§178 — 죽은 걸 알면서 도배하지 않는다).
_BACKOFF_POLICIES: Dict[str, BackoffPolicy] = {
    "binance": BackoffPolicy(initial=10.0, factor=2.0, max_delay=300.0, jitter_ratio=0.3),
    "okx": BackoffPolicy(initial=3.0, factor=2.0, max_delay=30.0, jitter_ratio=0.3),
}
_DEFAULT_BACKOFF = BackoffPolicy(initial=5.0, factor=2.0, max_delay=60.0, jitter_ratio=0.3)


def _backoff_for(exchange_id: str) -> BackoffPolicy:
    return _BACKOFF_POLICIES.get(exchange_id, _DEFAULT_BACKOFF)


# ── 메시지 변환 (순수 함수 — ccxt 네트워크 없이 유닛 테스트 가능) ───────────────

#: 호가 단수 — 토니 지시대로 KR 코인 WS(`coin_orderbook`)와 같은 10단 정책.
GLOBAL_ORDERBOOK_LEVELS = 10


def global_ticker_to_broadcast(ticker: Dict[str, Any], symbol: str, exchange_id: str) -> Dict[str, Any]:
    """ccxt 통일 ticker dict(`watch_ticker` 반환) → 공개 브로드캐스트 스키마.

    ★순수 함수다★ — 실제 WebSocket 연결 없이 유닛 테스트 가능
    (`coinone_message_to_broadcast`와 같은 결로 떼어 둔 이유).
    필드명은 REST `/api/futures/ticker`가 그대로 돌려주는 ccxt 통일 dict 와 같다
    (가공해서 새 이름을 붙이지 않는다 — 데스크톱이 이미 그 이름으로 읽는다).
    """
    def _num(key: str) -> Optional[float]:
        v = ticker.get(key)
        if v is None:
            return None
        try:
            return float(v)
        except (TypeError, ValueError):
            return None

    return {
        "type": "global_ticker",
        "symbol": ticker.get("symbol") or symbol,
        "exchange": exchange_id,
        "last": _num("last"),
        "bid": _num("bid"),
        "ask": _num("ask"),
        "high": _num("high"),
        "low": _num("low"),
        "percentage": _num("percentage"),
        "baseVolume": _num("baseVolume"),
        "quoteVolume": _num("quoteVolume"),
        "timestamp": ticker.get("timestamp"),
    }


def global_orderbook_to_broadcast(
    ob: Dict[str, Any], symbol: str, exchange_id: str, limit: int = GLOBAL_ORDERBOOK_LEVELS,
) -> Dict[str, Any]:
    """ccxt 통일 orderbook dict(`watch_order_book` 반환) → 공개 브로드캐스트 스키마.

    ★순수 함수다★ 레벨 모양은 REST `/api/futures/orderbook`의 `_levels`와 같다
    (`{price, quantity}` — KR 코인 WS의 `{price, size}`와는 다른 이름이다, 이
    파일 머리말의 "REST 와 짝을 맞춘다" 근거). 가격·수량이 없거나 0인 레벨은
    버린다 — 합성 호가를 만들지 않는다(§178).
    """
    def _levels(raw: Any) -> List[Dict[str, float]]:
        out: List[Dict[str, float]] = []
        for lv in (raw or [])[:limit]:
            if not lv or len(lv) < 2 or lv[0] is None or lv[1] is None:
                continue
            price, qty = float(lv[0]), float(lv[1])
            if price <= 0:
                continue
            out.append({"price": price, "quantity": qty})
        return out

    return {
        "type": "global_orderbook",
        "symbol": ob.get("symbol") or symbol,
        "exchange": exchange_id,
        "asks": _levels(ob.get("asks")),
        "bids": _levels(ob.get("bids")),
        "timestamp": ob.get("timestamp"),
    }


# ── 심볼×거래소 실패/성공 상태 ─────────────────────────────────────────────────

@dataclass
class _SymbolExchangeState:
    """심볼 하나가 거래소별로 쌓은 실패 횟수·다음 재시도 가능 시각(monotonic)."""

    fail_count: Dict[str, int] = field(default_factory=dict)
    next_retry_at: Dict[str, float] = field(default_factory=dict)
    preferred: Optional[str] = None


# ── 연결 관리 ──────────────────────────────────────────────────────────────────

class GlobalFuturesRealtimeManager:
    """글로벌(USDT 선물·현물) 실시간 호가/시세 WebSocket 허브.

    ★`CoinRealtimeManager`(`broker_hub.py`)와 같은 뼈대★ UI 연결 목록, 심볼별
    구독자 목록, 심볼당 upstream task 1개. 다른 점은 upstream 이 ccxt.pro 로
    바이낸스→OKX 순서를 내부에서 시도하는 것뿐이다.
    """

    def __init__(self) -> None:
        self.ui_connections: List[WebSocket] = []
        self.subscriptions: Dict[str, List[WebSocket]] = {}  # "BTC/USDT:USDT" → [ws1, ws2]
        self._upstream_tasks: Dict[str, asyncio.Task] = {}
        self._state: Dict[str, _SymbolExchangeState] = {}
        # (ccxt_id, market_type) → ccxt.pro 거래소 인스턴스. REST `futures.py`의
        # `_public_ex` 캐시와 같은 결 — 거래소당 하나를 계속 재사용한다(ccxt.pro가
        # 끊기면 다음 watch_* 호출에서 스스로 재연결한다, 문서 확인).
        self._exchange_clients: Dict[str, Any] = {}

    # ── UI 연결 ──────────────────────────────────────────────────────────────

    async def connect_ui(self, ws: WebSocket) -> None:
        await ws.accept()
        self.ui_connections.append(ws)
        logger.info(f"[GlobalFuturesWS] UI 연결 (총 {len(self.ui_connections)}개)")

    def disconnect_ui(self, ws: WebSocket) -> None:
        if ws in self.ui_connections:
            self.ui_connections.remove(ws)
        for symbol in list(self.subscriptions.keys()):
            if ws in self.subscriptions[symbol]:
                self.subscriptions[symbol].remove(ws)
        logger.info(f"[GlobalFuturesWS] UI 해제 (총 {len(self.ui_connections)}개)")

    async def subscribe(self, ws: WebSocket, symbol: str) -> None:
        subs = self.subscriptions.setdefault(symbol, [])
        if ws not in subs:
            subs.append(ws)
        self._ensure_upstream(symbol)

    def unsubscribe(self, ws: WebSocket, symbol: str) -> None:
        subs = self.subscriptions.get(symbol)
        if subs and ws in subs:
            subs.remove(ws)

    # ── upstream (심볼당 1개) ───────────────────────────────────────────────

    def _ensure_upstream(self, symbol: str) -> None:
        task = self._upstream_tasks.get(symbol)
        if task is not None and not task.done():
            return
        self._upstream_tasks[symbol] = asyncio.create_task(self._global_ws_loop(symbol))

    def _get_exchange_client(self, exchange_id: str, market_type: str) -> Any:
        key = f"{exchange_id}:{market_type}"
        if key not in self._exchange_clients:
            import ccxt.pro as ccxtpro  # 전역 import 하지 않는다 — REST `futures.py`의
            # `_public_exchange`도 ImportError 를 대비해 지역 import 한다(같은 결).
            cls = getattr(ccxtpro, exchange_id)
            self._exchange_clients[key] = cls({
                "enableRateLimit": True,
                "options": {"defaultType": market_type},
            })
        return self._exchange_clients[key]

    def _record_failure(self, symbol: str, exchange_id: str, now: float) -> float:
        st = self._state.setdefault(symbol, _SymbolExchangeState())
        st.fail_count[exchange_id] = st.fail_count.get(exchange_id, 0) + 1
        delay = _backoff_for(exchange_id).delay(st.fail_count[exchange_id])
        st.next_retry_at[exchange_id] = now + delay
        return delay

    def _record_success(self, symbol: str, exchange_id: str) -> None:
        st = self._state.setdefault(symbol, _SymbolExchangeState())
        st.fail_count[exchange_id] = 0
        st.next_retry_at[exchange_id] = 0.0
        if st.preferred != exchange_id:
            logger.info(f"[GlobalFuturesWS] {symbol}: 거래소 전환 -> {exchange_id}")
        st.preferred = exchange_id

    async def _global_ws_loop(self, symbol: str) -> None:
        """심볼 하나의 upstream 감독 루프.

        매 회 ⑴ 구독자가 0명이면 5초 대기(`CoinRealtimeManager`와 같은 정책) ⑵
        바이낸스→OKX 순서(직전 성공 거래소 우선)에서 쿨다운 중이 아닌 거래소를
        골라 시도 ⑶ 실패하면 그 거래소만 백오프 걸고 **다음 후보를 그 자리에서
        바로** 시도(§178 — 살아 있는 OKX까지 같이 늦추지 않는다) ⑷ 전부 쿨다운
        중이면 가장 먼저 풀리는 시각까지만(최대 30초씩 쪼개) 대기.
        """
        market_type = market_type_for(symbol)
        st = self._state.setdefault(symbol, _SymbolExchangeState())
        while True:
            subs = self.subscriptions.get(symbol, [])
            if not subs:
                await asyncio.sleep(5)
                continue

            now = time.monotonic()
            order = global_exchange_try_order(st.preferred)
            exchange_id = pick_attempt_exchange(order, now, st.next_retry_at)
            remaining = st.next_retry_at.get(exchange_id, 0.0) - now
            if remaining > 0:
                # 전부 쿨다운 중이다(드묾 — 둘 다 실패) — 구독 해제를 바로 보도록
                # 길게 자지 않는다.
                await asyncio.sleep(min(remaining, 30.0))
                continue

            try:
                client = self._get_exchange_client(exchange_id, market_type)
                await self._stream_symbol(client, exchange_id, symbol)
            except asyncio.CancelledError:
                raise
            except Exception as e:  # noqa: BLE001
                delay = self._record_failure(symbol, exchange_id, time.monotonic())
                logger.warning(
                    f"[GlobalFuturesWS] {symbol} upstream {exchange_id} 오류: {e} — "
                    f"그 거래소는 {delay:.0f}s 뒤 재시도(다른 후보는 즉시 시도)"
                )
                continue

    async def _stream_symbol(self, client: Any, exchange_id: str, symbol: str) -> None:
        """한 거래소에서 ticker·orderbook 을 **동시에** 구독해 브로드캐스트한다.

        둘 중 하나라도 예외를 내면(연결 끊김 등) 다른 쪽도 취소하고 그 예외를
        올려 호출측(`_global_ws_loop`)이 거래소 전환·백오프를 결정하게 한다.
        구독자가 0명이 되면(끊김 아님) **예외 없이** 돌아가 호출측이 idle
        대기로 돌아가게 한다.
        """
        success_marked = {"done": False}

        def _mark_success() -> None:
            if not success_marked["done"]:
                self._record_success(symbol, exchange_id)
                success_marked["done"] = True

        async def ticker_loop() -> None:
            while True:
                if not self.subscriptions.get(symbol):
                    return
                ticker = await client.watch_ticker(symbol)
                _mark_success()
                await self._broadcast(symbol, global_ticker_to_broadcast(ticker, symbol, exchange_id))

        async def orderbook_loop() -> None:
            while True:
                if not self.subscriptions.get(symbol):
                    return
                ob = await client.watch_order_book(symbol, GLOBAL_ORDERBOOK_LEVELS)
                _mark_success()
                await self._broadcast(symbol, global_orderbook_to_broadcast(ob, symbol, exchange_id))

        tasks = [asyncio.create_task(ticker_loop()), asyncio.create_task(orderbook_loop())]
        try:
            done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        except asyncio.CancelledError:
            for t in tasks:
                t.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
            raise
        for t in pending:
            t.cancel()
        if pending:
            await asyncio.gather(*pending, return_exceptions=True)
        for t in done:
            exc = t.exception()
            if exc:
                raise exc

    async def _broadcast(self, symbol: str, message: Dict[str, Any]) -> None:
        raw = json.dumps(message, ensure_ascii=False)
        dead = []
        for ws in list(self.subscriptions.get(symbol, [])):
            try:
                await ws.send_text(raw)
            except Exception:
                dead.append(ws)
        for d in dead:
            self.disconnect_ui(d)

    def status(self) -> Dict[str, Any]:
        return {
            "ui_connections": len(self.ui_connections),
            "subscriptions": {s: len(v) for s, v in self.subscriptions.items()},
            "upstream_tasks": list(self._upstream_tasks.keys()),
            "preferred_exchange": {s: st.preferred for s, st in self._state.items()},
            "fail_count": {s: dict(st.fail_count) for s, st in self._state.items()},
        }


global_futures_hub = GlobalFuturesRealtimeManager()


# ── WebSocket 엔드포인트 ────────────────────────────────────────────────────────

@router.websocket("/ws/futures")
async def global_futures_websocket(websocket: WebSocket):
    """
    글로벌(USDT 선물·현물) 코인 실시간 시세/호가 WebSocket 엔드포인트.

    바이낸스를 upstream 으로 먼저 시도하고, 실패(연결 불가·심볼 없음 등)하면
    OKX 로 자동 전환한다 — 클라이언트는 거래소를 지정하지 않는다(서버가 내부
    fallback 순서로 고른다, REST `globalExchangeTryOrder`와 같은 철학).

    클라이언트 → 서버:
      { "action": "subscribe",   "symbol": "BTC/USDT:USDT" }
      { "action": "unsubscribe", "symbol": "BTC/USDT:USDT" }
      { "action": "ping" }

    서버 → 클라이언트:
      { "type": "subscribed"/"unsubscribed", "symbol": "..." }
      { "type": "global_ticker",    "symbol": "...", "exchange": "binance"|"okx",
        "last": ..., "bid": ..., "ask": ..., "high": ..., "low": ...,
        "percentage": ..., "baseVolume": ..., "quoteVolume": ..., "timestamp": ... }
      { "type": "global_orderbook", "symbol": "...", "exchange": "binance"|"okx",
        "asks": [{"price":...,"quantity":...} x10], "bids": [...x10], "timestamp": ... }
      { "type": "pong" }

    ★`exchange` 필드를 꼭 싣는다★ 화면이 "어느 거래소 값인지" 표시해야 한다
    (REST 응답도 그렇게 한다 — 이 파일 머리말 참고).
    """
    await global_futures_hub.connect_ui(websocket)
    try:
        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                await websocket.send_text(json.dumps({"type": "error", "message": "잘못된 JSON"}))
                continue

            action = msg.get("action")

            if action == "subscribe":
                symbol = (msg.get("symbol") or "").strip()
                if symbol:
                    await global_futures_hub.subscribe(websocket, symbol)
                    await websocket.send_text(json.dumps({"type": "subscribed", "symbol": symbol}))

            elif action == "unsubscribe":
                symbol = (msg.get("symbol") or "").strip()
                if symbol:
                    global_futures_hub.unsubscribe(websocket, symbol)
                    await websocket.send_text(json.dumps({"type": "unsubscribed", "symbol": symbol}))

            elif action == "ping":
                await websocket.send_text(json.dumps({"type": "pong"}))

            else:
                await websocket.send_text(json.dumps({
                    "type": "error",
                    "message": f"알 수 없는 action: {action}",
                }))

    except WebSocketDisconnect:
        global_futures_hub.disconnect_ui(websocket)
    except Exception as e:  # noqa: BLE001
        logger.error(f"[GlobalFuturesWS] 예외: {e}")
        global_futures_hub.disconnect_ui(websocket)


@router.get("/api/v1/futures/ws/status")
async def global_futures_ws_status():
    """글로벌 선물 WebSocket 허브 상태 (어드민용) — `/api/v1/coin/ws/status`와 같은 결."""
    return global_futures_hub.status()
