"""
브릿지 WebSocket 허브 — v4 아키텍처 핵심 모듈
=================================================
브릿지(Windows PC) ──WSS──► /ws/broker   (실시간 데이터 PUSH)
웹UI(Browser)       ──WSS──► /ws/ui      (실시간 데이터 구독)

흐름:
  키움 OnRealData → 브릿지 → /ws/broker → 메모리 캐시 → /ws/ui 브로드캐스트
  웹UI 주문 → POST /api/order → /ws/broker → 브릿지 → 키움 SendOrder

★`/ws/broker` 는 «인증이 0건» 이었다 — 그래서 잠갔다(2026-09-30)★
`connect_broker(ws, token)` 은 `token` 을 **검사하지 않고** 받아 dict 키로만 썼다.
그 뜻은 이렇다(전부 소스로 확인 · 추측 0건) ::

  · 누구든 `wss://…/ws/broker?token=아무글자` 로 붙어 `quote`·`orderbook` 을 밀어
    넣으면 `cache.update_quote` 가 **프로세스 전역 캐시**를 그 값으로 덮는다.
  · `execution`·`order_result` 를 밀어 넣으면 `broadcast_execution` ·
    `broadcast_order_result` 가 그것을 **`/ws/ui` 연결 전원**에게 뿌린다.
    `/ws/ui` 는 `connect_ui(ws)` — ★토큰 인자가 아예 없다★ — 이므로 그 전원에
    **로그인하지 않은 브라우저가 들어 있다.**
  · 그 값을 읽는 화면이 실제로 있다 — `alpha-web-trading/src/hooks/useLiveData.ts`
    가 `case "execution"` 으로 받아 화면 상태에 넣는다(`:152`·`:388`).

즉 이 경로는 ⑴ 가짜 시세·가짜 체결을 아무나 고객 화면에 밀어 넣을 수 있는 자리이자
(§178 — 가짜 데이터 금지) ⑵ 한 고객의 체결이 인증 없는 전원에게 나가는 자리였다.

★새 규칙을 짓지 않았다 — 이 저장소가 브리지 유입에 **이미 쓰는 한 벌**을 쓴다★
`api/routes/bridge_internal.py::_check_token` 과 `services/bridge_relay.py::
_expected_token` 이 둘 다 `BRIDGE_INTERNAL_TOKEN` 을 **fail-closed**(미설정 시
엔드포인트 비활성)로 본다. `/ws/broker` 만 그 한 벌을 안 쓰고 있었다.

★고객이 잃는 것이 0건이다 — 세고 나서 적는다(2026-09-30 · `git grep`)★
이 엔드포인트에 **접속하는 코드가 저장소에 0곳**이다. 고객 PC 브리지
(`broker_bridge/bridge_server.py`)가 쓰는 길은 `/api/internal/bridge-relay/ws`(릴레이)와
`POST /api/internal/bridge-push`(HTTP)뿐이고 `ws/broker` 는 **0건**이다. 그래서 잠가도
지금 흐르는 실데이터가 끊기지 않는다 — 끊기는 것은 «아무나 밀어 넣던 길» 뿐이다.

★`send_to_broker` 의 키를 `token` 에서 떼 놓았다★ 토큰이 전 고객 공용이 되면
`token` 을 키로 쓰던 dict 는 브리지 둘째가 붙을 때 첫째를 닫아 버린다
(`connect_broker` 의 「기존 연결 교체」). 그래서 키는 `bridge_id`(질의 인자)로 받는다
— 릴레이가 이미 쓰는 이름 그대로다(`bridge_relay` 의 `bridge_id`).
★그 다음 조각이 `execution`·`order_result` 의 **주인**을 세웠다(2026-09-30 ·
조각 `ᵈʳᵛ-ᵘⁱˢᶜᵒᵖᵉ`)★ 유입을 잠가도 **경로**는 남아 있었다 — `broadcast_execution` ·
`broadcast_order_result` 가 「주인 개념 0건」으로 `/ws/ui` **연결 전원**에게 뿌렸고
그 전원에는 토큰 인자가 아예 없는(=로그인 안 한) 연결이 들어 있었다. 그래서
`BRIDGE_INTERNAL_TOKEN` 을 쥔 브리지가 이 길로 붙기 시작하면 **그 사람의 체결이
인증 없는 전원에게** 갈 자리였다.

  · `/ws/broker` 가 `account_no`·`accounts` 를 받는다 — 릴레이 `register` 가 이미
    주는 이름 그대로다(`bridge_server.py:1634`).
  · 그 계좌번호로 **세션마다 한 번** `ws/bridge_push_owner.resolve_bridge_owner` 를
    불러 주인을 집는다(체결은 초당 여러 건이라 메시지마다 DB 를 두드리면 안 된다).
  · `execution`·`order_result` 는 `ws/bridge_push_scope.route_bridge_push` 로
    **그 주인의 인증 연결에만** 간다. ★주인을 모르면 «아무에게도» 안 보낸다★ —
    전체 방송으로 되돌리면 그것이 바로 고치려던 그 결함이다(§178).
  · 그 「인증 연결」은 `/ws/realtime` 의 per-user 표다(`ws/realtime.py` 의
    `send_to_user`). ★폰이 이미 그 채널에서 `execution` 을 읽는다★
    (`alpha-mobile/src/services/websocket.ts`) — 새 채널을 짓지 않았다.

★`/ws/ui` 에는 토큰을 붙이지 않았다 — 세고 나서 정했다★ 이 조각 뒤로 그 채널에
남는 타입은 `snapshot`·`quote`·`orderbook`·`subscribed`/`unsubscribed`·`pong` 뿐이고
**전부 공개 시세**다. 사유(私有) 값이 0건인 채널에 인증을 걸면 비로그인 고객이 볼
시세까지 잃는다(`ws/realtime.py` 가 같은 까닭으로 「연결 거부 금지」를 적어 두었다).
남은 것(웹 화면이 제 체결을 보려면 `/ws/realtime` 로 옮겨야 한다)은 BACKLOG 에 적었다.
"""

import asyncio
import json
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Set

from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query

from app.adapters.coinone_adapter import (
    WS_PUBLIC_URL as COINONE_WS_URL,
    parse_coinone_market,
    ws_keepalive_running as coinone_keepalive,
)
from app.services.ws_reconnect import BackoffPolicy

# ★새 백오프를 짓지 않는다★ `global_futures_hub.py`가 쓰는 같은 벌(`ws_reconnect.
# BackoffPolicy`)을 재사용한다. 국내 거래소는 해외처럼 네트워크 레벨로 막힌 전례가
# 없어 상한을 짧게(60초) 둔다 — 그래도 끊길 때마다 고정 5초로 무한히 두드리던
# 종전 방식(지터 없음)보다는 거래소 서버를 덜 괴롭힌다(2026-11-06 · 컨설턴트 피드백
# ③ 재연결 로직 보완).
_KR_COIN_BACKOFF = BackoffPolicy(initial=2.0, factor=2.0, max_delay=60.0, jitter_ratio=0.3)

logger = logging.getLogger(__name__)

router = APIRouter()


# ── 브리지 유입 인증 판정 (순수 함수) ─────────────────────────────────────────
INGEST_OK = "ok"
INGEST_DISABLED = "disabled_no_token"   # 서버에 토큰 미설정 → 엔드포인트 비활성
INGEST_INVALID = "invalid_token"        # 토큰 불일치

#: 닫을 때 쓰는 WS close 코드 — `services/bridge_relay.py` 와 같은 값을 쓴다.
CLOSE_DISABLED = 4403
CLOSE_INVALID = 4401


def broker_ingest_verdict(provided: Optional[str], expected: Optional[str]) -> str:
    """`/ws/broker` 유입을 받아도 되는지 판정한다.

    돌려주는 값 :: `INGEST_OK` · `INGEST_DISABLED` · `INGEST_INVALID`.

    ★순수 함수다★ — 소켓·env·DB 를 모른다(시험이 여기를 못 박는다).
    ★fail-closed★ 서버에 토큰이 없으면 **받지 않는다.** 이 경로로 들어온 값은
    프로세스 전역 시세 캐시를 덮고 `/ws/ui` 전원에게 뿌려지므로, 「설정을 안 했으면
    열어 둔다」는 곧 「아무나 가짜 데이터를 넣게 둔다」와 같은 말이다(§178).
    `bridge_internal._check_token` 이 같은 까닭으로 같은 선택을 해 두었다.
    """
    exp = (expected or "").strip()
    if not exp:
        return INGEST_DISABLED
    if (provided or "").strip() != exp:
        return INGEST_INVALID
    return INGEST_OK


def parse_accounts_param(raw: Optional[str]) -> List[str]:
    """`?accounts=` 를 계좌번호 목록으로 돌려준다. 빈 칸은 버린다.

    ★순수 함수다★ — 소켓·DB 를 모른다.
    ★왜 쉼표인가★ 릴레이 `register` 는 JSON 이라 `accounts` 를 리스트로 주지만
    (`bridge_server.py:1634`) WS 질의 인자는 문자열 하나다. 키움 계좌번호에는 쉼표가
    없으므로(숫자·하이픈) 쉼표로 가른다. 여기서 표기를 고치지는 않는다 —
    정규화는 `bridge_push_owner.normalize_account_no` **한 벌**이 한다.
    """
    if not raw:
        return []
    return [part.strip() for part in str(raw).split(",") if part.strip()]


def _expected_ingest_token() -> str:
    """브리지 유입 토큰 — `bridge_internal`·`bridge_relay` 와 **같은 env** 를 본다."""
    import os as _os
    return _os.environ.get("BRIDGE_INTERNAL_TOKEN", "").strip()


# ── 메모리 캐시 ────────────────────────────────────────────────────────────────
class BrokerDataCache:
    """실시간 시세/호가 메모리 캐시 (Redis 없이 간단하게)"""

    def __init__(self):
        # {"005930": {"price": 72000, "change": 1.2, ...}}
        self.quotes: Dict[str, Dict[str, Any]] = {}
        # {"005930": {"asks": [...], "bids": [...]}}
        self.orderbooks: Dict[str, Dict[str, Any]] = {}
        # 마지막 업데이트 시각
        self.last_updated: Dict[str, datetime] = {}

    def update_quote(self, code: str, data: Dict[str, Any]):
        self.quotes[code] = data
        self.last_updated[f"quote:{code}"] = datetime.now(timezone.utc)

    def update_orderbook(self, code: str, asks: List, bids: List):
        self.orderbooks[code] = {"asks": asks, "bids": bids}
        self.last_updated[f"ob:{code}"] = datetime.now(timezone.utc)

    def get_quote(self, code: str) -> Optional[Dict[str, Any]]:
        return self.quotes.get(code)

    def get_orderbook(self, code: str) -> Optional[Dict[str, Any]]:
        return self.orderbooks.get(code)

    def snapshot(self) -> Dict[str, Any]:
        """전체 캐시 스냅샷 (UI 최초 연결 시 전송용)"""
        return {
            "quotes": self.quotes,
            "orderbooks": self.orderbooks,
        }


cache = BrokerDataCache()


# ── 연결 관리 ──────────────────────────────────────────────────────────────────
class BrokerHubManager:
    """
    브릿지 연결과 웹UI 연결을 관리하는 허브.

    브릿지 연결: token(사용자 ID 혹은 라이센스 키) 기반으로 등록
    웹UI 연결: 리스트로 관리, 종목 구독 지원
    """

    def __init__(self):
        # token → WebSocket (브릿지 연결)
        self.broker_connections: Dict[str, WebSocket] = {}
        # 웹UI 연결 목록
        self.ui_connections: List[WebSocket] = []
        # 웹UI 종목 구독: {"005930": [ws1, ws2]}
        self.ui_subscriptions: Dict[str, List[WebSocket]] = {}
        # bridge_id → 그 브리지의 주인(user_id). 주인을 못 찾은 회는 None 이다.
        # ★세션마다 한 번만 채운다★ 체결은 초당 여러 건이라 메시지마다 DB 를 두드리면
        #   안 된다(`bridge_push_owner.resolve_bridge_owner` 의 「언제 부르는가」).
        self.broker_owners: Dict[str, Optional[int]] = {}
        # bridge_id → 주인 조회 사유(`bridge_push_owner.RESOLVE_*`). 운영 실측용이다 —
        # 회원번호·계좌번호는 담지 않는다(`/api/v1/broker/status` 는 공개다).
        self.broker_owner_reasons: Dict[str, str] = {}

    # ── 브릿지 연결 ──────────────────────────────────────────────────────────

    async def connect_broker(self, ws: WebSocket, token: str,
                             owner_user_id: Optional[int] = None,
                             owner_reason: str = ""):
        """브리지 연결을 등록한다. `token` 은 **연결 키**(`bridge_id`)다.

        `owner_user_id` 는 이 브리지의 주인 — `execution`·`order_result` 가 갈 곳이다.
        생략하면 주인 없음(그 회는 사유(私有) 값이 아무에게도 안 간다).
        """
        await ws.accept()
        old = self.broker_connections.get(token)
        if old:
            # 기존 연결 교체 (재연결 시)
            try:
                await old.close()
            except Exception:
                pass
        self.broker_connections[token] = ws
        self.broker_owners[token] = owner_user_id
        if owner_reason:
            self.broker_owner_reasons[token] = owner_reason
        logger.info(
            "[BrokerHub] 브릿지 연결: %s (총 %d개 · 주인 %s)",
            token, len(self.broker_connections),
            "확인" if owner_user_id is not None else f"미확인({owner_reason or '-'})",
        )

    def disconnect_broker(self, token: str):
        self.broker_connections.pop(token, None)
        self.broker_owners.pop(token, None)
        self.broker_owner_reasons.pop(token, None)
        logger.info(f"[BrokerHub] 브릿지 해제: {token}")

    def owner_of(self, conn_key: str) -> Optional[int]:
        """그 브리지의 주인(user_id). 모르면 `None`."""
        return self.broker_owners.get(conn_key)

    async def send_to_broker(self, token: str, message: Dict[str, Any]) -> bool:
        """서버 → 브릿지 명령 전송 (주문 등)"""
        ws = self.broker_connections.get(token)
        if not ws:
            logger.warning(f"[BrokerHub] 브릿지 없음: {token}")
            return False
        try:
            await ws.send_text(json.dumps(message, ensure_ascii=False))
            return True
        except Exception as e:
            logger.error(f"[BrokerHub] 브릿지 전송 실패 {token}: {e}")
            self.disconnect_broker(token)
            return False

    # ── 웹UI 연결 ──────────────────────────────────────────────────────────────

    async def connect_ui(self, ws: WebSocket):
        await ws.accept()
        self.ui_connections.append(ws)
        logger.info(f"[BrokerHub] 웹UI 연결 (총 {len(self.ui_connections)}개)")
        # 현재 캐시 스냅샷 즉시 전송
        await self._send_ui(ws, {"type": "snapshot", "data": cache.snapshot()})

    def disconnect_ui(self, ws: WebSocket):
        if ws in self.ui_connections:
            self.ui_connections.remove(ws)
        for code in list(self.ui_subscriptions.keys()):
            if ws in self.ui_subscriptions[code]:
                self.ui_subscriptions[code].remove(ws)
        logger.info(f"[BrokerHub] 웹UI 해제 (총 {len(self.ui_connections)}개)")

    def subscribe_ui(self, ws: WebSocket, code: str):
        if code not in self.ui_subscriptions:
            self.ui_subscriptions[code] = []
        if ws not in self.ui_subscriptions[code]:
            self.ui_subscriptions[code].append(ws)

    def unsubscribe_ui(self, ws: WebSocket, code: str):
        if code in self.ui_subscriptions and ws in self.ui_subscriptions[code]:
            self.ui_subscriptions[code].remove(ws)

    # ── 브로드캐스트 ──────────────────────────────────────────────────────────

    async def broadcast_quote(self, code: str, data: Dict[str, Any]):
        """종목 구독자에게 시세 전송"""
        cache.update_quote(code, data)
        msg = {"type": "quote", "code": code, "data": data}
        subscribers = self.ui_subscriptions.get(code, [])
        await self._broadcast(subscribers, msg)

    async def broadcast_orderbook(self, code: str, asks: List, bids: List):
        """종목 구독자에게 호가 전송"""
        cache.update_orderbook(code, asks, bids)
        msg = {"type": "orderbook", "code": code, "asks": asks, "bids": bids}
        subscribers = self.ui_subscriptions.get(code, [])
        await self._broadcast(subscribers, msg)

    async def send_to_owner(self, msg_type: str, data: Dict[str, Any],
                            owner_user_id: Optional[int]) -> str:
        """`execution`·`order_result` 를 **그 주인의 인증 연결에만** 보낸다.

        돌려주는 값 :: `"owner"`(보냈다) · `"dropped_no_owner"`(주인을 몰라 안 보냈다).

        ★종전에는 `/ws/ui` 연결 전원에게 갔다★ 그 채널은 `connect_ui(ws)` — 토큰
        인자가 아예 없다 — 이므로 그 전원에 **로그인하지 않은 브라우저**가 들어 있었다.
        실린 값은 주문번호·종목·매수/매도·수량·단가·체결수량·미체결잔량이다.
        ★새 판정을 짓지 않았다★ `ws/bridge_push_scope.route_bridge_push` 와
        `ws/realtime.py` 의 per-user 표를 그대로 쓴다 — 릴레이·HTTP push 가 같은 값에
        이미 쓰는 한 벌이다. `dropped_no_owner` 는 실패가 아니라 정직한 사실이다(§178).
        """
        from app.ws.bridge_push_scope import route_bridge_push
        from app.ws.realtime import manager as ws_manager

        return await route_bridge_push(
            {"type": msg_type, "data": data}, ws_manager, owner_user_id=owner_user_id,
        )

    async def _broadcast(self, targets: List[WebSocket], message: Dict[str, Any]):
        dead = []
        raw = json.dumps(message, ensure_ascii=False)
        for ws in list(targets):
            success = await self._send_raw(ws, raw)
            if not success:
                dead.append(ws)
        for ws in dead:
            self.disconnect_ui(ws)

    async def _send_ui(self, ws: WebSocket, message: Dict[str, Any]) -> bool:
        return await self._send_raw(ws, json.dumps(message, ensure_ascii=False))

    async def _send_raw(self, ws: WebSocket, raw: str) -> bool:
        try:
            await ws.send_text(raw)
            return True
        except Exception:
            return False

    def status(self) -> Dict[str, Any]:
        return {
            "broker_connections": list(self.broker_connections.keys()),
            "ui_connections": len(self.ui_connections),
            "cached_quotes": list(cache.quotes.keys()),
            # ★회원번호·계좌번호는 안 싣는다★ 이 라우트는 공개다(의존성 0건).
            #   운영이 「주인을 찾았는가」만 잴 수 있으면 된다.
            "broker_owner_resolved": {
                key: (self.broker_owners.get(key) is not None)
                for key in self.broker_connections
            },
            "broker_owner_reasons": {
                key: self.broker_owner_reasons.get(key, "")
                for key in self.broker_connections
            },
        }


# 싱글턴
hub = BrokerHubManager()


# ── WebSocket 엔드포인트 ────────────────────────────────────────────────────────

@router.websocket("/ws/broker")
async def broker_websocket(
    websocket: WebSocket,
    token: str = Query(..., description="브릿지 유입 토큰 — env BRIDGE_INTERNAL_TOKEN"),
    bridge_id: str = Query("", description="브릿지 식별자(연결 키). 없으면 bridge-default"),
    account_no: str = Query("", description="대표 계좌번호 — execution 의 주인을 찾는 데 쓴다"),
    accounts: str = Query("", description="계좌번호 목록(쉼표 구분). 릴레이 register 와 같은 이름"),
):
    """
    브릿지(Windows PC) 전용 WebSocket 엔드포인트.

    ★인증: `BRIDGE_INTERNAL_TOKEN` — 미설정 시 fail-closed(접속 거부)★
    까닭은 이 파일 머리에 적었다 — 종전에는 `token` 을 **검사하지 않아** 누구든
    가짜 시세·가짜 체결을 전역 캐시와 `/ws/ui` 전원에게 밀어 넣을 수 있었다.

    브릿지 → 서버 메시지 형식:
      { "type": "quote",      "code": "005930", "data": {...} }
      { "type": "orderbook",  "code": "005930", "asks": [...], "bids": [...] }
      { "type": "execution",  "data": {...} }
      { "type": "order_result", "data": {...} }
      { "type": "ping" }

    서버 → 브릿지 메시지 형식 (주문 명령):
      { "type": "order_buy",  "code": "005930", "qty": 10, "price": 72000 }
      { "type": "order_sell", "code": "005930", "qty": 10, "price": 72000 }
      { "type": "pong" }

    ★`execution`·`order_result` 는 «주인»에게만 간다★ `account_no`·`accounts` 로
    **연결 때 한 번** 주인을 찾아(`resolve_bridge_owner`) 그 사람의 인증 연결로만
    보낸다. 계좌번호를 안 주거나 주인을 못 찾으면 **아무에게도 안 보낸다** —
    종전처럼 `/ws/ui` 전원에게 뿌리지 않는다(§178 · 파일 머리 참고).
    `quote`·`orderbook` 은 공개 시세라 종전대로 종목 구독자 전원에게 간다.
    """
    verdict = broker_ingest_verdict(token, _expected_ingest_token())
    if verdict != INGEST_OK:
        # ★accept 하지 않는다★ — 받고 나서 끊으면 그 사이에 들어온 프레임이 캐시를
        #   덮을 수 있다. 토큰 값은 로그에 남기지 않는다(시크릿 출력 금지).
        if verdict == INGEST_DISABLED:
            logger.error(
                "[BrokerHub] BRIDGE_INTERNAL_TOKEN 미설정 — /ws/broker 유입 "
                "비활성(fail-closed)"
            )
            await websocket.close(code=CLOSE_DISABLED)
        else:
            logger.warning("[BrokerHub] /ws/broker 토큰 불일치 — 접속 거부")
            await websocket.close(code=CLOSE_INVALID)
        return

    # 연결 키는 토큰이 아니라 `bridge_id` 다 — 토큰은 전 고객 공용이라 키로 쓰면
    # 브리지 둘째가 붙을 때 첫째를 닫는다(파일 머리 참고).
    conn_key = (bridge_id or "").strip() or "bridge-default"

    # ★주인은 **여기서 한 번만** 찾는다★ 체결은 초당 여러 건이라 메시지마다 DB 를
    #   두드리면 안 된다. DB 가 죽어 있으면 `lookup_failed` 로 떨어지고 주인은 None
    #   이다 — 그 회는 사유(私有) 값이 «아무에게도» 안 가고 시세는 종전대로 흐른다
    #   (접속을 끊지 않는다 — 운영 DB 쿼터 초과가 실제로 있었다).
    from app.ws.bridge_push_owner import resolve_bridge_owner
    owner_reason, owner_user_id = resolve_bridge_owner(
        account_no=account_no or None,
        accounts=parse_accounts_param(accounts),
    )

    await hub.connect_broker(websocket, conn_key,
                             owner_user_id=owner_user_id, owner_reason=owner_reason)
    try:
        await websocket.send_text(json.dumps({
            "type": "connected",
            "message": f"브릿지 연결 성공 — bridge_id: {conn_key}",
            # ★계좌번호·회원번호는 되돌려 싣지 않는다★ 브리지가 「내 체결이 주인에게
            #   가는가」를 알 수 있으면 된다. 안 가면 그 까닭(사유)을 준다.
            "owner_resolved": owner_user_id is not None,
            "owner_reason": owner_reason,
        }, ensure_ascii=False))

        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                await websocket.send_text(json.dumps({"type": "error", "message": "잘못된 JSON"}))
                continue

            msg_type = msg.get("type")

            if msg_type == "quote":
                code = msg.get("code", "")
                data = msg.get("data", {})
                if code and data:
                    await hub.broadcast_quote(code, data)

            elif msg_type == "orderbook":
                code = msg.get("code", "")
                asks = msg.get("asks", [])
                bids = msg.get("bids", [])
                if code:
                    await hub.broadcast_orderbook(code, asks, bids)

            elif msg_type in ("execution", "order_result"):
                # ★전원에게 뿌리지 않는다★ 주인의 인증 연결에만 간다.
                await hub.send_to_owner(msg_type, msg.get("data", {}), owner_user_id)

            elif msg_type == "ping":
                await websocket.send_text(json.dumps({"type": "pong"}))

            else:
                await websocket.send_text(json.dumps({
                    "type": "error",
                    "message": f"알 수 없는 type: {msg_type}"
                }))

    except WebSocketDisconnect:
        hub.disconnect_broker(conn_key)
    except Exception as e:
        logger.error(f"[BrokerHub] 브릿지 예외 {conn_key}: {e}")
        hub.disconnect_broker(conn_key)


@router.websocket("/ws/ui")
async def ui_websocket(websocket: WebSocket):
    """
    웹UI(브라우저) 전용 WebSocket 엔드포인트.
    연결 즉시 현재 캐시 스냅샷을 전송하고, 실시간 업데이트를 구독 가능.

    웹UI → 서버 메시지:
      { "action": "subscribe",   "code": "005930" }
      { "action": "unsubscribe", "code": "005930" }
      { "action": "ping" }

    서버 → 웹UI 메시지:
      { "type": "snapshot",    "data": {...} }     ← 최초 연결 시
      { "type": "quote",       "code": "...", "data": {...} }
      { "type": "orderbook",   "code": "...", "asks": [...], "bids": [...] }
      { "type": "pong" }

    ★`execution`·`order_result` 는 **이 채널로 안 간다**(2026-09-30)★ 한 고객의
    주문번호·종목·수량·단가라서 주인의 인증 연결(`/ws/realtime`)로만 보낸다 —
    이 엔드포인트는 토큰 인자가 아예 없어 「전원」에 로그인 안 한 연결이 든다.
    그래서 여기 남는 것은 **전부 공개 시세**이고, 그 까닭으로 인증을 걸지 않는다
    (걸면 비로그인 고객이 볼 시세까지 잃는다 · 파일 머리 참고).
    """
    await hub.connect_ui(websocket)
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
                code = msg.get("code", "")
                if code:
                    hub.subscribe_ui(websocket, code)
                    # 현재 캐시된 데이터 즉시 전송
                    q = cache.get_quote(code)
                    ob = cache.get_orderbook(code)
                    if q:
                        await websocket.send_text(json.dumps(
                            {"type": "quote", "code": code, "data": q}, ensure_ascii=False))
                    if ob:
                        await websocket.send_text(json.dumps(
                            {"type": "orderbook", "code": code,
                             "asks": ob["asks"], "bids": ob["bids"]}, ensure_ascii=False))
                    await websocket.send_text(json.dumps({"type": "subscribed", "code": code}))

            elif action == "unsubscribe":
                code = msg.get("code", "")
                if code:
                    hub.unsubscribe_ui(websocket, code)
                    await websocket.send_text(json.dumps({"type": "unsubscribed", "code": code}))

            elif action == "ping":
                await websocket.send_text(json.dumps({"type": "pong"}))

            else:
                await websocket.send_text(json.dumps({
                    "type": "error",
                    "message": f"알 수 없는 action: {action}"
                }))

    except WebSocketDisconnect:
        hub.disconnect_ui(websocket)
    except Exception as e:
        logger.error(f"[BrokerHub] 웹UI 예외: {e}")
        hub.disconnect_ui(websocket)


@router.get("/api/v1/broker/status")
async def broker_hub_status():
    """브릿지 허브 상태 조회 (어드민용)"""
    return hub.status()


# ── 코인 실시간 시세 WebSocket ───────────────────────────────────────────────

def coinone_message_to_broadcast(data: Dict[str, Any], market: str) -> Optional[Dict[str, Any]]:
    """코인원 WS `response_type=DATA` 메시지 → 공개 브로드캐스트 스키마 변환.

    ★순수 함수다★ — 실제 WebSocket 연결 없이 유닛 테스트 가능(업비트/빗썸 루프와
    달리 파싱을 별도로 뗀 이유 — `_coinone_ws_loop` 는 이 함수를 호출만 한다).

    필드명 출처(추측 0건 — 전부 공식 문서 확인) ::
      · TICKER    — https://docs.coinone.co.kr/reference/public-websocket-ticker
        `data`: quote_currency·target_currency·timestamp·first·high·low·last·
        quote_volume·target_volume·yesterday_first/high/low/last 등.
      · ORDERBOOK — https://docs.coinone.co.kr/reference/public-websocket-orderbook
        `data`: quote_currency·target_currency·timestamp·id·
        asks/bids: [{"price": "string", "qty": "string"}] (가격·수량 모두 문자열).
        문서에 최대 호가 단수가 명시돼 있지 않다 — 다른 두 거래소(업비트·빗썸)와
        맞추기 위해 이 함수가 10단으로 자른다(지어낸 상한이 아니라 우리 쪽 정책).
    """
    if data.get("response_type") != "DATA":
        return None
    channel = data.get("channel", "")
    content = data.get("data", {})

    if channel == "TICKER":
        last = float(content.get("last", 0) or 0)
        yesterday = float(content.get("yesterday_last", last) or last)
        return {
            "type": "coin_ticker",
            "market": market,
            "price": last,
            "change_rate": (last - yesterday) / yesterday if yesterday else 0.0,
            # ★거래대금, 거래량 아님★ `target_volume`은 코인 수량이다 — 코인원은
            # 거래대금을 `quote_volume`으로 준다(REST 어댑터 `coinone_adapter.py:184`
            # 가 이미 같은 필드를 쓴다). REST(`crypto.py`)의 volume24h 와 단위를 맞춘다.
            "volume_24h": float(content.get("quote_volume", 0) or 0),
            "high": float(content.get("high", 0) or 0),
            "low": float(content.get("low", 0) or 0),
            "timestamp": int(content.get("timestamp", 0) or 0),
        }
    elif channel == "ORDERBOOK":
        # ★최우선 호가부터 정렬한 뒤 자른다(2026-11-14 실측)★ 코인원 웹소켓은 매도호가를
        #   **높은 값부터**(REST 는 낮은 값부터) 보낸다. 정렬 없이 앞 10개를 자르면 현재가에서
        #   가장 먼 매도 10단이 잡혀 호가창 가운데가 비고(매수 최우선과 큰 괴리) 순서도
        #   거꾸로 그려졌다. 업비트 `orderbook_units` 와 같은 꼴 — 매도 오름차순·매수 내림차순.
        def _px(row: Dict[str, Any]) -> float:
            return float(row.get("price", 0) or 0)
        asks_raw = sorted(content.get("asks", []) or [], key=_px)
        bids_raw = sorted(content.get("bids", []) or [], key=_px, reverse=True)
        return {
            "type": "coin_orderbook",
            "market": market,
            "total_ask_size": sum(float(a.get("qty", 0) or 0) for a in asks_raw),
            "total_bid_size": sum(float(b.get("qty", 0) or 0) for b in bids_raw),
            "asks": [
                {"price": float(a.get("price", 0) or 0), "size": float(a.get("qty", 0) or 0)}
                for a in asks_raw[:10]
            ],
            "bids": [
                {"price": float(b.get("price", 0) or 0), "size": float(b.get("qty", 0) or 0)}
                for b in bids_raw[:10]
            ],
            "timestamp": int(content.get("timestamp", 0) or 0),
        }
    return None


#: 코인원 공유 연결 태스크 키(종목과 무관하게 하나).
COINONE_TASK_KEY = "coinone"


class CoinRealtimeManager:
    """코인 실시간 호가/시세 WebSocket 허브"""

    def __init__(self):
        self.coin_ui_connections: List[WebSocket] = []
        self.coin_subscriptions: Dict[str, List[WebSocket]] = {}  # "KRW-BTC" → [ws1, ws2]
        self._upstream_tasks: Dict[str, asyncio.Task] = {}
        # "exchange:market" → 연속 실패 횟수. 연결 성공 시 0으로 리셋(§178 — 지난
        # 장애를 다음 백오프 계산에 남기지 않는다).
        self._fail_count: Dict[str, int] = {}
        # ★코인원은 연결 «하나»에 모든 종목을 싣는다(2026-11-14)★ 코인원은 IP 당 연결
        # 20개까지만 받고 넘으면 4290 으로 끊는다(공식 문서 public-websocket-1). 예전에는
        # 종목마다 연결을 하나씩 열고 보던 화면이 닫혀도 닫지 않아, 서로 다른 종목이
        # 20개 쌓이면 21번째부터 실시간이 끊길 수 있었다. 2026-11-14 실측으로 연결 하나에
        # 5종목 TICKER·ORDERBOOK 동시 수신과 UNSUBSCRIBE(→ UNSUBSCRIBED, 데이터 멎음)를
        # 확인했다. 이 집합은 «코인원으로 구독된» 마켓이고, 구독자가 0명이 되면 빠진다.
        self._coinone_markets: Set[str] = set()
        self._coinone_dirty = asyncio.Event()

    def _coinone_wanted(self) -> Set[str]:
        """지금 코인원에서 받아야 하는 마켓 — 구독자가 1명 이상 남은 것만."""
        return {m for m in self._coinone_markets if self.coin_subscriptions.get(m)}

    def unsubscribe(self, ws: WebSocket, market: str) -> None:
        subs = self.coin_subscriptions.get(market)
        if subs and ws in subs:
            subs.remove(ws)
        self._coinone_dirty.set()

    async def connect_ui(self, ws: WebSocket):
        await ws.accept()
        self.coin_ui_connections.append(ws)
        logger.info(f"[CoinWS] UI 연결 (총 {len(self.coin_ui_connections)}개)")

    def disconnect_ui(self, ws: WebSocket):
        if ws in self.coin_ui_connections:
            self.coin_ui_connections.remove(ws)
        for market in list(self.coin_subscriptions.keys()):
            if ws in self.coin_subscriptions[market]:
                self.coin_subscriptions[market].remove(ws)
        self._coinone_dirty.set()  # 코인원 공유 연결이 빈 종목을 UNSUBSCRIBE 하게
        logger.info(f"[CoinWS] UI 해제 (총 {len(self.coin_ui_connections)}개)")

    async def subscribe(self, ws: WebSocket, market: str, exchange: str = "upbit"):
        if market not in self.coin_subscriptions:
            self.coin_subscriptions[market] = []
        if ws not in self.coin_subscriptions[market]:
            self.coin_subscriptions[market].append(ws)
        # upstream WebSocket 시작 (exchange별)
        await self._ensure_upstream(market, exchange)

    async def _ensure_upstream(self, market: str, exchange: str = "upbit"):
        """거래소 WebSocket upstream 연결 (업비트·빗썸은 마켓별 1개, 코인원은 전체 1개)"""
        if exchange == "coinone":
            self._coinone_markets.add(market)
            self._coinone_dirty.set()
            task = self._upstream_tasks.get(COINONE_TASK_KEY)
            if task is None or task.done():
                self._upstream_tasks[COINONE_TASK_KEY] = asyncio.create_task(
                    self._coinone_shared_loop())
            return
        key = f"{exchange}:{market}"
        if key in self._upstream_tasks and not self._upstream_tasks[key].done():
            return
        if exchange == "bithumb":
            self._upstream_tasks[key] = asyncio.create_task(self._bithumb_ws_loop(market))
        else:
            self._upstream_tasks[key] = asyncio.create_task(self._upbit_ws_loop(market))

    async def _upbit_ws_loop(self, market: str):
        """업비트 WebSocket에서 실시간 데이터 수신 → 구독자에게 브로드캐스트"""
        import websockets as ws_lib

        subscribe_msg = json.dumps([
            {"ticket": f"alpha-coin-{market}"},
            {"type": "ticker", "codes": [market]},
            {"type": "orderbook", "codes": [market]},
        ])
        fail_key = f"upbit:{market}"

        while True:
            subs = self.coin_subscriptions.get(market, [])
            if not subs:
                await asyncio.sleep(5)
                continue

            try:
                async with ws_lib.connect("wss://api.upbit.com/websocket/v1") as upstream:
                    await upstream.send(subscribe_msg)
                    self._fail_count[fail_key] = 0
                    logger.info(f"[CoinWS] 업비트 upstream 연결: {market}")

                    async for raw in upstream:
                        try:
                            data = json.loads(raw)
                            msg_type = data.get("type", "")

                            if msg_type == "ticker":
                                broadcast = {
                                    "type": "coin_ticker",
                                    "market": data.get("code", market),
                                    "price": float(data.get("trade_price", 0)),
                                    "change_rate": float(data.get("signed_change_rate", 0)),
                                    # ★거래대금, 거래량 아님★ REST(`crypto.py`)의 volume24h 와 단위를
                                    # 맞춘다 — `acc_trade_volume_24h`(코인 수량)를 쓰면 거래대금 칸에
                                    # 코인 개수가 찍혀 자릿수가 통째로 틀린다(업비트 WS 틱 스키마 기준,
                                    # `upbit_adapter.py:395` 가 이미 같은 필드를 쓴다).
                                    "volume_24h": float(data.get("acc_trade_price_24h", 0)),
                                    "high": float(data.get("high_price", 0)),
                                    "low": float(data.get("low_price", 0)),
                                    "timestamp": int(data.get("timestamp", 0)),
                                }
                            elif msg_type == "orderbook":
                                units = data.get("orderbook_units", [])
                                broadcast = {
                                    "type": "coin_orderbook",
                                    "market": data.get("code", market),
                                    "total_ask_size": float(data.get("total_ask_size", 0)),
                                    "total_bid_size": float(data.get("total_bid_size", 0)),
                                    "asks": [
                                        {"price": float(u.get("ask_price", 0)), "size": float(u.get("ask_size", 0))}
                                        for u in units[:10]
                                    ],
                                    "bids": [
                                        {"price": float(u.get("bid_price", 0)), "size": float(u.get("bid_size", 0))}
                                        for u in units[:10]
                                    ],
                                    "timestamp": int(data.get("timestamp", 0)),
                                }
                            else:
                                continue

                            # 구독자에게 브로드캐스트
                            raw_out = json.dumps(broadcast, ensure_ascii=False)
                            dead = []
                            for client_ws in list(self.coin_subscriptions.get(market, [])):
                                try:
                                    await client_ws.send_text(raw_out)
                                except Exception:
                                    dead.append(client_ws)
                            for d in dead:
                                self.disconnect_ui(d)

                        except Exception as e:
                            logger.warning(f"[CoinWS] parse error: {e}")

            except asyncio.CancelledError:
                break
            except Exception as e:
                self._fail_count[fail_key] = self._fail_count.get(fail_key, 0) + 1
                delay = _KR_COIN_BACKOFF.delay(self._fail_count[fail_key])
                logger.error(f"[CoinWS] upstream error {market}: {e}, {delay:.1f}초 후 재연결(연속 {self._fail_count[fail_key]}회)")
                await asyncio.sleep(delay)

    async def _bithumb_ws_loop(self, market: str):
        """빗썸 WebSocket에서 실시간 데이터 수신 → 구독자에게 브로드캐스트"""
        import websockets as ws_lib

        # KRW-BTC → BTC_KRW
        symbol = market.replace("KRW-", "") + "_KRW"
        subscribe_msg = json.dumps({
            "type": "ticker",
            "symbols": [symbol],
            "tickTypes": ["MID"],
        })
        fail_key = f"bithumb:{market}"

        while True:
            subs = self.coin_subscriptions.get(market, [])
            if not subs:
                await asyncio.sleep(5)
                continue

            try:
                async with ws_lib.connect("wss://pubwss.bithumb.com/pub/ws") as upstream:
                    await upstream.send(subscribe_msg)
                    # 호가도 구독
                    await upstream.send(json.dumps({
                        "type": "orderbookdepth",
                        "symbols": [symbol],
                    }))
                    self._fail_count[fail_key] = 0
                    logger.info(f"[CoinWS] 빗썸 upstream 연결: {market}")

                    async for raw in upstream:
                        try:
                            data = json.loads(raw)
                            msg_type = data.get("type", "")

                            if msg_type == "ticker":
                                content = data.get("content", {})
                                broadcast = {
                                    "type": "coin_ticker",
                                    "market": market,
                                    "price": float(content.get("closePrice", 0)),
                                    "change_rate": float(content.get("chgRate", 0)) / 100,
                                    # ★거래대금, 거래량 아님★ `volume`은 코인 수량이다 — 빗썸은
                                    # 거래대금을 별도 `value` 필드로 준다(`bithumb_adapter.py:499`
                                    # 가 이미 같은 필드를 쓴다). REST(`crypto.py`)의 volume24h 와
                                    # 단위를 맞춘다.
                                    "volume_24h": float(content.get("value", 0)),
                                    "high": float(content.get("highPrice", 0)),
                                    "low": float(content.get("lowPrice", 0)),
                                    "timestamp": int(content.get("tickType", 0)) if content.get("tickType", "").isdigit() else 0,
                                }
                            elif msg_type == "orderbookdepth":
                                content = data.get("content", {})
                                asks_raw = content.get("asks", [])
                                bids_raw = content.get("bids", [])
                                broadcast = {
                                    "type": "coin_orderbook",
                                    "market": market,
                                    "total_ask_size": sum(float(a.get("quantity", 0)) for a in asks_raw),
                                    "total_bid_size": sum(float(b.get("quantity", 0)) for b in bids_raw),
                                    "asks": [
                                        {"price": float(a.get("price", 0)), "size": float(a.get("quantity", 0))}
                                        for a in asks_raw[:10]
                                    ],
                                    "bids": [
                                        {"price": float(b.get("price", 0)), "size": float(b.get("quantity", 0))}
                                        for b in bids_raw[:10]
                                    ],
                                    "timestamp": 0,
                                }
                            else:
                                continue

                            raw_out = json.dumps(broadcast, ensure_ascii=False)
                            dead = []
                            for client_ws in list(self.coin_subscriptions.get(market, [])):
                                try:
                                    await client_ws.send_text(raw_out)
                                except Exception:
                                    dead.append(client_ws)
                            for d in dead:
                                self.disconnect_ui(d)

                        except Exception as e:
                            logger.warning(f"[CoinWS] 빗썸 parse error: {e}")

            except asyncio.CancelledError:
                break
            except Exception as e:
                self._fail_count[fail_key] = self._fail_count.get(fail_key, 0) + 1
                delay = _KR_COIN_BACKOFF.delay(self._fail_count[fail_key])
                logger.error(f"[CoinWS] 빗썸 upstream error {market}: {e}, {delay:.1f}초 후 재연결(연속 {self._fail_count[fail_key]}회)")
                await asyncio.sleep(delay)

    @staticmethod
    def _coinone_topic_msgs(request_type: str, market: str) -> List[str]:
        quote, target = parse_coinone_market(market)
        return [
            json.dumps({
                "request_type": request_type,
                "channel": channel,
                "topic": {"quote_currency": quote, "target_currency": target},
            })
            for channel in ("TICKER", "ORDERBOOK")
        ]

    async def _coinone_sync(self, upstream, sent: Set[str]) -> None:
        """구독 집합 맞추기 — 받아야 할 종목은 SUBSCRIBE, 다 떠난 종목은 UNSUBSCRIBE.

        `_coinone_dirty` 가 울릴 때마다(구독·해제·UI 끊김) 차이만 보낸다. 받을 종목이
        하나도 없으면 연결을 닫는다 — 아무도 안 보는 연결로 IP 당 20칸을 잡지 않는다.
        """
        while True:
            self._coinone_dirty.clear()
            wanted = self._coinone_wanted()
            self._coinone_markets.intersection_update(wanted)
            for m in sorted(wanted - sent):
                for msg in self._coinone_topic_msgs("SUBSCRIBE", m):
                    await upstream.send(msg)
                sent.add(m)
                logger.info(f"[CoinWS] 코인원 구독: {m} (총 {len(sent)}종목)")
            for m in sorted(sent - wanted):
                for msg in self._coinone_topic_msgs("UNSUBSCRIBE", m):
                    await upstream.send(msg)
                sent.discard(m)
                logger.info(f"[CoinWS] 코인원 구독 해제: {m} (총 {len(sent)}종목)")
            if not wanted:
                await upstream.close()
                return
            await self._coinone_dirty.wait()

    async def _coinone_shared_loop(self):
        """코인원 WebSocket **한 연결**로 구독 중인 모든 종목을 받아 구독자에게 브로드캐스트.

        마켓 표기 변환은 `parse_coinone_market` 을, 메시지 변환은 순수 함수
        `coinone_message_to_broadcast` 를 그대로 쓴다(중복 구현 금지). 받는 메시지의
        `quote_currency`·`target_currency` 로 어느 종목인지 가른다.
        받을 종목이 없으면 태스크가 끝나고, 다음 구독이 `_ensure_upstream` 에서 다시 띄운다.
        """
        import websockets as ws_lib

        fail_key = COINONE_TASK_KEY
        while True:
            if not self._coinone_wanted():
                self._coinone_markets.clear()
                logger.info("[CoinWS] 코인원 구독 종목 0개 — 공유 연결 종료")
                return
            try:
                # 주소·PING 은 어댑터와 한 벌(`coinone_adapter.WS_PUBLIC_URL` 머리말 참고 —
                # 예전 `pub-api.coinone.co.kr/ws` 는 DNS 에 없는 이름이었다).
                async with ws_lib.connect(COINONE_WS_URL) as upstream, \
                        coinone_keepalive(upstream):
                    self._fail_count[fail_key] = 0
                    logger.info("[CoinWS] 코인원 upstream 연결(공유)")
                    sent: Set[str] = set()
                    sync = asyncio.create_task(self._coinone_sync(upstream, sent))
                    try:
                        async for raw in upstream:
                            try:
                                data = json.loads(raw)
                                rtype = data.get("response_type")
                                if rtype == "ERROR":
                                    logger.warning(f"[CoinWS] 코인원 오류 응답: {data}")
                                    continue
                                if rtype != "DATA":
                                    continue
                                content = data.get("data") or {}
                                market = (f"{content.get('quote_currency', '')}-"
                                          f"{content.get('target_currency', '')}").upper()
                                if market not in sent:
                                    continue
                                broadcast = coinone_message_to_broadcast(data, market)
                                if broadcast is None:
                                    continue

                                raw_out = json.dumps(broadcast, ensure_ascii=False)
                                dead = []
                                for client_ws in list(self.coin_subscriptions.get(market, [])):
                                    try:
                                        await client_ws.send_text(raw_out)
                                    except Exception:
                                        dead.append(client_ws)
                                for d in dead:
                                    self.disconnect_ui(d)

                            except Exception as e:
                                logger.warning(f"[CoinWS] 코인원 parse error: {e}")
                    finally:
                        sync.cancel()
                        try:
                            await sync
                        except (asyncio.CancelledError, Exception):
                            pass
                # 연결이 닫혔다. 우리가 닫은 것(받을 종목 0개)이면 위에서 끝난다.
                # 받을 종목이 남았는데 닫혔으면 서버가 끊은 것 — 쉬었다가 다시 붙는다.
                if self._coinone_wanted():
                    raise ConnectionError("코인원이 연결을 닫았습니다")
            except asyncio.CancelledError:
                break
            except Exception as e:
                self._fail_count[fail_key] = self._fail_count.get(fail_key, 0) + 1
                delay = _KR_COIN_BACKOFF.delay(self._fail_count[fail_key])
                logger.error(f"[CoinWS] 코인원 upstream error: {e}, {delay:.1f}초 후 재연결(연속 {self._fail_count[fail_key]}회)")
                await asyncio.sleep(delay)

    def status(self) -> Dict[str, Any]:
        return {
            "coin_ui_connections": len(self.coin_ui_connections),
            "coin_subscriptions": {m: len(s) for m, s in self.coin_subscriptions.items()},
            "upstream_tasks": list(self._upstream_tasks.keys()),
            "coinone_markets": sorted(self._coinone_wanted()),
        }


coin_hub = CoinRealtimeManager()


@router.websocket("/ws/coin")
async def coin_websocket(websocket: WebSocket):
    """
    코인 실시간 시세/호가 WebSocket 엔드포인트.
    업비트 WebSocket을 upstream으로 연결하여 클라이언트에게 릴레이한다.

    클라이언트 → 서버:
      { "action": "subscribe",   "market": "KRW-BTC" }
      { "action": "unsubscribe", "market": "KRW-BTC" }
      { "action": "ping" }

    서버 → 클라이언트:
      { "type": "coin_ticker",    "market": "KRW-BTC", "price": ..., ... }
      { "type": "coin_orderbook", "market": "KRW-BTC", "asks": [...], "bids": [...] }
      { "type": "pong" }
    """
    await coin_hub.connect_ui(websocket)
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
                market = msg.get("market", "").upper()
                exchange = msg.get("exchange", "upbit").lower()
                if market:
                    await coin_hub.subscribe(websocket, market, exchange)
                    await websocket.send_text(json.dumps({"type": "subscribed", "market": market, "exchange": exchange}))

            elif action == "unsubscribe":
                market = msg.get("market", "").upper()
                if market and market in coin_hub.coin_subscriptions:
                    coin_hub.unsubscribe(websocket, market)
                    await websocket.send_text(json.dumps({"type": "unsubscribed", "market": market}))

            elif action == "ping":
                await websocket.send_text(json.dumps({"type": "pong"}))

            else:
                await websocket.send_text(json.dumps({
                    "type": "error",
                    "message": f"알 수 없는 action: {action}"
                }))

    except WebSocketDisconnect:
        coin_hub.disconnect_ui(websocket)
    except Exception as e:
        logger.error(f"[CoinWS] 예외: {e}")
        coin_hub.disconnect_ui(websocket)


@router.get("/api/v1/coin/ws/status")
async def coin_ws_status():
    """코인 WebSocket 허브 상태"""
    return coin_hub.status()
