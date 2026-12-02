"""키움 OCX bridge → alpha-backend ws_manager relay (v18.2 — 2026-05-22).

핵심 문제 해결:
- bridge_server.py 가 ws://localhost:5001 으로 키움 실데이터 push
- 하지만 alpha-backend 와 단절돼 있어서 프론트 (admin-web, mobile) 가 키움 데이터 못 받음
- 데스크톱 EXE 도 5001 에 직접 연결하지만 실패 시 fallback 없음

이 relay 는:
1. alpha-backend lifespan 시작 시 ws://localhost:5001 에 client 로 connect
2. bridge 에서 받은 quote/orderbook/chejan/market_status 메시지를
   alpha-backend 의 ws_manager 로 **범위에 맞게** forward
   (★`chejan`·`balance` 는 전체 방송이 아니라 주인만★ — `ws/bridge_push_scope`)
3. 결과: 모든 프론트(EXE/admin-web/mobile)가 alpha-backend 단일 channel 통해
   키움 실데이터 + alpha-backend 자체 데이터 모두 받음

연결 끊김 시 1s → 2s → 4s → 8s → 30s 백오프로 무한 재연결 (bridge 가
나중에 시작돼도 자동 연결).

──────────────────────────────────────────────────────────────────────
S10 (2026-07 매매 안정성 스프린트) — outbound 릴레이 완성:

기존 구조(백엔드 → 사용자 PC 인바운드 HTTP/WS 호출, KIWOOM_BRIDGE_URL :5000)는
NAT/방화벽 뒤의 사용자 PC 에 도달할 수 없다. S10 은 방향을 뒤집는다:

  사용자 PC bridge_server.py ──(outbound WS 접속·세션 유지)──▶ 백엔드 릴레이

- 엔드포인트: `WS /api/internal/bridge-relay/ws` (relay_router — run_bridge_relay
  가 lifespan 에서 main.app 에 idempotent 하게 mount)
- 인증: BRIDGE_INTERNAL_TOKEN (bridge_internal.py 와 동일 토큰).
  ★fail-closed★ — 토큰 미설정 시 엔드포인트 자체가 접속 거부.
- 라우팅: 백엔드가 `BridgeRelayHub.request()` 로 주문/조회 요청을 살아있는
  세션에 보내고 req_id 매칭으로 응답을 기다린다. 타임아웃/끊김은 §178 정직
  실패로 반환 — 단, ★주문류의 끊김/타임아웃은 '접수 여부 불명(ambiguous)'★
  이다. msg_cd=DISCONNECTED/TIMEOUT 을 rejected/failed 로 단정하지 말 것
  (대사는 S3 reconciliation 의 몫).
- Day8 정합: `check_bridge_health()` 는 시그니처 불변 — 릴레이 세션이 살아
  있으면 인바운드 HTTP :5000 확인 없이 '연결됨'으로 정직 보고한다
  (unified_registry.execution_location / scheduled_strategy_engine 의
  브릿지 미연결 정직 스킵과 모순 없음: 세션이 실제로 살아있는 경우에만).
- 기존 인바운드(:5001 forward) 루프는 하위호환으로 유지.
"""
from __future__ import annotations

import asyncio
import json
import logging
import time
import uuid
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

# bridge ws 주소 (Windows 측 키움 OCX bridge). 환경변수로 override 가능.
import os
BRIDGE_WS_URL = os.environ.get("KIWOOM_BRIDGE_WS", "ws://127.0.0.1:5001")
BRIDGE_HTTP_URL = os.environ.get("KIWOOM_BRIDGE_HTTP", "http://127.0.0.1:5000")

# 재연결 백오프 (초)
_BACKOFF = [1, 2, 4, 8, 16, 30]

# 상태 — 외부 호출자 (admin /health 등) 가 참조
_state = {
    "connected": False,
    "url": BRIDGE_WS_URL,
    "last_msg_at": None,
    "messages_received": 0,
    "last_error": None,
    "reconnect_count": 0,
}


def get_relay_status() -> Dict[str, Any]:
    """현재 relay 상태 — admin/health endpoint 에서 참조.

    S10: 기존 키(인바운드 :5001 forward 상태)는 그대로 유지하고,
    outbound 세션 목록을 `outbound_sessions` 키로 추가(additive).
    """
    status = dict(_state)
    try:
        status["outbound_sessions"] = get_relay_hub().sessions_status()
    except Exception:  # noqa: BLE001 — 상태 조회가 본 기능을 깨면 안 됨
        status["outbound_sessions"] = []
    return status


# ═══════════════════════════════════════════════════════════════════
# S10 — outbound 릴레이 (사용자 PC bridge → 백엔드 WS 세션)
# ═══════════════════════════════════════════════════════════════════

# 브릿지 register 첫 메시지 대기 한도 / 기본 요청 타임아웃(초)
RELAY_REGISTER_TIMEOUT = 10.0
RELAY_REQUEST_TIMEOUT = 15.0

# 브릿지가 push 하는 실데이터 타입 — 기존 인바운드 relay 와 동일하게
# ws_manager 로 forward (best-effort)
_FORWARD_TYPES = {"quote", "orderbook", "chejan", "market_status", "connection", "balance"}


def _ambiguous_failure(msg_cd: str, error: str) -> Dict[str, Any]:
    """★규칙 6★ — 끊김/타임아웃 = '접수 여부 불명'. rejected/failed 단정 금지.

    success/ok 는 §178 기본 False 지만, ambiguous=True 로 "실패 확정 아님" 을
    함께 노출한다. 호출측(S2 엔진)은 이를 ambiguous 로 기록해야 하며
    확정 대사는 S3 reconciliation 이 담당한다.
    """
    return {
        "ok": False,
        "success": False,
        "ambiguous": True,
        "msg_cd": msg_cd,
        "error": error,
    }


class BridgeRelaySession:
    """살아있는 outbound 브릿지 세션 1개 (WS 연결 1개)."""

    def __init__(self, bridge_id: str, websocket: Any, info: Dict[str, Any]):
        self.session_id = uuid.uuid4().hex[:12]
        self.bridge_id = bridge_id
        self.websocket = websocket
        self.info: Dict[str, Any] = dict(info)
        self.connected_at = time.time()
        self.last_seen = time.time()
        self.alive = True
        # req_id -> Future[응답 dict]
        self.pending: Dict[str, "asyncio.Future[Dict[str, Any]]"] = {}

    async def send_json(self, msg: Dict[str, Any]) -> None:
        await self.websocket.send_text(json.dumps(msg, ensure_ascii=False))

    def status(self) -> Dict[str, Any]:
        return {
            "session_id": self.session_id,
            "bridge_id": self.bridge_id,
            "alive": self.alive,
            "connected": bool(self.info.get("connected")),
            "account_no": self.info.get("account_no"),
            "accounts": self.info.get("accounts") or [],
            # ★운영 증거★ — 사유(私有) push 가 그 주인에게 가고 있는지 여기서 본다.
            #   `owner_user_id` 가 None 이면 `owner_reason` 이 왜인지 말한다.
            "owner_user_id": self.info.get("owner_user_id"),
            "owner_reason": self.info.get("owner_reason"),
            "connected_at": self.connected_at,
            "last_seen": self.last_seen,
            "pending_requests": len(self.pending),
        }


class BridgeRelayHub:
    """백엔드 상주 릴레이 허브 — 세션 등록/요청 라우팅/상태 조회.

    - 세션은 bridge_id 로 키잉(같은 bridge_id 재접속 시 이전 세션 교체).
    - request(): req_id 매칭 응답 대기. 타임아웃/끊김 시 정직 실패
      (★단, ambiguous — 접수 여부 불명. 규칙 6★).
    """

    def __init__(self) -> None:
        self._sessions: Dict[str, BridgeRelaySession] = {}

    # ── 세션 수명주기 ────────────────────────────────────────────
    def register(self, bridge_id: str, websocket: Any,
                 info: Dict[str, Any]) -> BridgeRelaySession:
        old = self._sessions.get(bridge_id)
        if old is not None:
            # 같은 bridge_id 재접속 — 이전 세션의 pending 을 불명 처리 후 교체
            self._fail_pending(old, "DISCONNECTED",
                               "브릿지 세션 교체 — 접수 여부 불명(단정 금지)")
            old.alive = False
        session = BridgeRelaySession(bridge_id, websocket, info)
        self._sessions[bridge_id] = session
        logger.info(
            f"[bridge-relay] ✅ outbound 세션 등록: bridge_id={bridge_id} "
            f"session={session.session_id} connected={info.get('connected')}"
        )
        return session

    def unregister(self, session: BridgeRelaySession,
                   reason: str = "disconnected") -> None:
        session.alive = False
        self._fail_pending(
            session, "DISCONNECTED",
            f"브릿지 연결 끊김({reason}) — 접수 여부 불명(rejected 단정 금지)",
        )
        current = self._sessions.get(session.bridge_id)
        if current is session:
            self._sessions.pop(session.bridge_id, None)
        logger.warning(
            f"[bridge-relay] outbound 세션 해제: bridge_id={session.bridge_id} "
            f"session={session.session_id} reason={reason}"
        )

    def _fail_pending(self, session: BridgeRelaySession,
                      msg_cd: str, error: str) -> None:
        for req_id, fut in list(session.pending.items()):
            if not fut.done():
                fut.set_result(_ambiguous_failure(msg_cd, error))
        session.pending.clear()

    # ── 조회 ─────────────────────────────────────────────────────
    def get_session(self, bridge_id: Optional[str] = None
                    ) -> Optional[BridgeRelaySession]:
        """bridge_id 지정 시 해당 세션, 미지정 시 살아있는 아무 세션(단일 브릿지 배포)."""
        if bridge_id:
            s = self._sessions.get(bridge_id)
            return s if (s is not None and s.alive) else None
        for s in self._sessions.values():
            if s.alive:
                return s
        return None

    def is_connected(self, bridge_id: Optional[str] = None) -> bool:
        """릴레이 세션이 살아있고 브릿지가 키움 OCX 로그인까지 됐는가."""
        s = self.get_session(bridge_id)
        return bool(s is not None and s.info.get("connected"))

    def has_session(self, bridge_id: Optional[str] = None) -> bool:
        return self.get_session(bridge_id) is not None

    def sessions_status(self) -> List[Dict[str, Any]]:
        return [s.status() for s in self._sessions.values()]

    def clear(self) -> None:
        """모든 세션 제거 — 테스트 격리용."""
        for s in list(self._sessions.values()):
            self._fail_pending(s, "DISCONNECTED", "허브 초기화 — 접수 여부 불명")
            s.alive = False
        self._sessions.clear()

    # ── 요청 라우팅 ──────────────────────────────────────────────
    async def request(self, op: str, params: Optional[Dict[str, Any]] = None,
                      bridge_id: Optional[str] = None,
                      timeout: float = RELAY_REQUEST_TIMEOUT) -> Dict[str, Any]:
        """주문/조회 요청을 살아있는 세션으로 보내고 req_id 매칭 응답을 기다린다.

        §178 정직 실패:
        - 세션 없음     → msg_cd=NO_BRIDGE_SESSION (전송 전이므로 확정 실패)
        - 전송 중 끊김  → msg_cd=DISCONNECTED, ambiguous=True (접수 여부 불명)
        - 응답 타임아웃 → msg_cd=TIMEOUT,      ambiguous=True (접수 여부 불명)
        """
        session = self.get_session(bridge_id)
        if session is None:
            return {
                "ok": False,
                "success": False,
                "ambiguous": False,  # 전송 자체가 안 됐으므로 확정 실패
                "msg_cd": "NO_BRIDGE_SESSION",
                "error": "브릿지 릴레이 세션 없음 — 사용자 PC 에서 bridge_server 실행 필요",
            }

        req_id = uuid.uuid4().hex
        loop = asyncio.get_running_loop()
        fut: "asyncio.Future[Dict[str, Any]]" = loop.create_future()
        session.pending[req_id] = fut
        try:
            await session.send_json(
                {"type": "request", "req_id": req_id, "op": op,
                 "params": dict(params or {})}
            )
        except Exception as e:  # noqa: BLE001
            session.pending.pop(req_id, None)
            # 전송 실패 — 소켓 버퍼에 실렸을 가능성을 배제 못 하므로 불명 처리
            return _ambiguous_failure(
                "DISCONNECTED",
                f"릴레이 전송 실패({type(e).__name__}) — 접수 여부 불명(단정 금지)",
            )
        try:
            resp = await asyncio.wait_for(fut, timeout=timeout)
        except asyncio.TimeoutError:
            return _ambiguous_failure(
                "TIMEOUT",
                f"릴레이 응답 {timeout:.0f}s 초과 — 접수 여부 불명(단정 금지)",
            )
        finally:
            session.pending.pop(req_id, None)
        return resp

    def handle_response(self, session: BridgeRelaySession,
                        msg: Dict[str, Any]) -> bool:
        """브릿지의 response 메시지를 req_id 매칭 Future 에 전달."""
        req_id = str(msg.get("req_id") or "")
        fut = session.pending.get(req_id)
        if fut is None or fut.done():
            logger.debug(f"[bridge-relay] 매칭 없는 응답 req_id={req_id} (타임아웃 후 도착?)")
            return False
        data = msg.get("data")
        if not isinstance(data, dict):
            data = {"ok": False, "success": False,
                    "error": f"브릿지 응답 형식 오류: {type(data).__name__}"}
        fut.set_result(data)
        return True


# 프로세스 전역 허브 (main lifespan 과 WS 엔드포인트가 공유)
_relay_hub = BridgeRelayHub()


def get_relay_hub() -> BridgeRelayHub:
    return _relay_hub


async def relay_request(op: str, params: Optional[Dict[str, Any]] = None,
                        bridge_id: Optional[str] = None,
                        timeout: float = RELAY_REQUEST_TIMEOUT) -> Dict[str, Any]:
    """모듈 레벨 편의 함수 — 브로커/엔진에서 outbound 세션으로 요청 라우팅."""
    return await get_relay_hub().request(op, params, bridge_id=bridge_id,
                                         timeout=timeout)


# ── WS 엔드포인트 (relay_router — run_bridge_relay 가 main.app 에 mount) ──
try:
    from fastapi import APIRouter, WebSocket, WebSocketDisconnect

    relay_router: Optional[Any] = APIRouter()
except ImportError:  # pragma: no cover — fastapi 없는 환경(브릿지 단독 등)
    relay_router = None
    WebSocket = Any  # type: ignore[assignment,misc]


def _expected_token() -> str:
    import os as _os
    return _os.environ.get("BRIDGE_INTERNAL_TOKEN", "").strip()


def _attach_owner(info: Dict[str, Any]) -> Optional[int]:
    """세션 정보의 계좌번호로 **그 브리지의 주인**을 풀어 `info` 에 담는다.

    담는 칸 :: `owner_user_id`(못 찾으면 `None`) · `owner_reason`(까닭 · 운영 증거).
    ★이 값이 `chejan`·`balance` 를 그 사람에게만 보내는 유일한 근거다★ 여러 user 에
    걸린 계좌번호는 «아무에게도» 안 보낸다(`ws/bridge_push_owner.pick_owner`).
    """
    try:
        from app.ws.bridge_push_owner import resolve_bridge_owner
        reason, owner_user_id = resolve_bridge_owner(
            info.get("account_no"), info.get("accounts"))
    except Exception as exc:  # noqa: BLE001 — 주인을 못 풀어도 릴레이는 살아야 한다
        logger.warning(f"[bridge-relay] 주인 확인 실패 — 사유 push 미발송: {exc}")
        reason, owner_user_id = "lookup_failed", None
    info["owner_user_id"] = owner_user_id
    info["owner_reason"] = reason
    logger.info(f"[bridge-relay] 주인 판정: {reason} (user_id={owner_user_id})")
    return owner_user_id


async def _forward_push(msg: Dict[str, Any],
                        owner_user_id: Optional[int] = None) -> None:
    """브릿지 push 를 backend ws_manager 로 **범위에 맞게** forward — best effort.

    ★전체 방송이 아니다★ `chejan`·`balance` 는 한 고객의 주문번호·종목·수량·단가·
    보유라 그 주인의 인증 연결로만 간다(`ws/bridge_push_scope` — 까닭은 그 파일에).
    시세(`quote`·`orderbook`·`market_status`·`connection`)는 종전대로 전원에게 간다.
    ★주인은 세션이 안다★ 릴레이 `register`(그리고 계좌가 바뀌는 `status`)가 계좌번호로
    한 번 풀어 `session.info["owner_user_id"]` 에 담아 둔다
    (`ws/bridge_push_owner.resolve_bridge_owner` — 까닭·한계는 그 파일에).
    ★그래도 모르면 아무에게도 안 보낸다★ 계좌번호가 여러 user 에 걸려 있거나 DB 가
    죽어 있으면 주인은 `None` 이고, 그 회는 사유(私有) push 가 나가지 않는다(§178).
    """
    try:
        from app.ws.realtime import manager as ws_manager
        from app.ws.bridge_push_scope import route_bridge_push
        forwarded = dict(msg)
        forwarded.setdefault("source", "kiwoom_bridge_relay")
        await route_bridge_push(forwarded, ws_manager, owner_user_id=owner_user_id)
    except Exception as e:  # noqa: BLE001
        logger.debug(f"[bridge-relay] push forward 실패: {e}")


if relay_router is not None:

    @relay_router.websocket("/api/internal/bridge-relay/ws")
    async def bridge_relay_ws(websocket: "WebSocket") -> None:
        """사용자 PC bridge_server 의 outbound 접속 수신 엔드포인트.

        프로토콜(JSON text):
          bridge→backend: {"type":"register","token","bridge_id","connected",
                           "account_no","accounts",...}   (접속 직후 1회, 필수)
          backend→bridge: {"type":"registered","ok":true}
          backend→bridge: {"type":"request","req_id","op","params"}
          bridge→backend: {"type":"response","req_id","data":{...}}
          bridge→backend: {"type":"status","connected":...}  (주기 갱신)
          양방향 ping/pong.

        인증: BRIDGE_INTERNAL_TOKEN — ★미설정 시 fail-closed(접속 거부)★.
        """
        expected = _expected_token()
        if not expected:
            logger.error(
                "[bridge-relay] BRIDGE_INTERNAL_TOKEN 미설정 — outbound 릴레이 "
                "비활성(fail-closed)"
            )
            await websocket.close(code=4403)
            return

        await websocket.accept()

        # 1) register 첫 메시지 (토큰 검증)
        try:
            raw = await asyncio.wait_for(
                websocket.receive_text(), timeout=RELAY_REGISTER_TIMEOUT)
            reg = json.loads(raw)
        except Exception:  # noqa: BLE001 — 타임아웃/형식 오류/조기 끊김
            await websocket.close(code=4400)
            return
        if reg.get("type") != "register" or str(reg.get("token") or "") != expected:
            logger.warning("[bridge-relay] 잘못된 register/토큰 — 접속 거부")
            await websocket.close(code=4401)
            return

        bridge_id = str(reg.get("bridge_id") or "").strip() or "bridge-default"
        info = {
            "connected": bool(reg.get("connected")),
            "account_no": reg.get("account_no"),
            "accounts": reg.get("accounts") or [],
            "version": reg.get("version"),
        }
        # ★주인을 «여기서 한 번» 푼다★ 체결(`chejan`)은 초당 여러 건이라 메시지마다
        #   DB 를 두드리면 안 된다(`instance_sync_engine` 이 같은 까닭으로 주인을 루프
        #   밖에서 집어 둔 선례가 있다). 못 찾으면 사유(私有) push 가 안 나가고 시세는
        #   종전대로 흐른다 — 접속은 끊지 않는다.
        _attach_owner(info)
        hub = get_relay_hub()
        session = hub.register(bridge_id, websocket, info)
        try:
            await session.send_json(
                {"type": "registered", "ok": True, "bridge_id": bridge_id,
                 "session_id": session.session_id}
            )
        except Exception:  # noqa: BLE001
            hub.unregister(session, reason="registered_ack_send_failed")
            return

        # 2) 수신 루프
        reason = "closed_by_remote"
        try:
            while True:
                raw = await websocket.receive_text()
                session.last_seen = time.time()
                try:
                    msg = json.loads(raw)
                except Exception:  # noqa: BLE001
                    continue
                mtype = msg.get("type")
                if mtype == "response":
                    hub.handle_response(session, msg)
                elif mtype == "status":
                    session.info["connected"] = bool(msg.get("connected"))
                    before = (session.info.get("account_no"),
                              session.info.get("accounts"))
                    if msg.get("account_no") is not None:
                        session.info["account_no"] = msg.get("account_no")
                    if msg.get("accounts") is not None:
                        session.info["accounts"] = msg.get("accounts")
                    # ★늦은 OCX 로그인★ — register 때는 계좌가 비어 있고 `status` 에서
                    #   비로소 온다(`bridge_server.py` 의 `_status_pusher`). 그때 다시
                    #   풀지 않으면 그 고객은 세션이 끝날 때까지 제 체결을 못 받는다.
                    if (session.info.get("account_no"),
                            session.info.get("accounts")) != before:
                        _attach_owner(session.info)
                elif mtype == "ping":
                    try:
                        await session.send_json({"type": "pong"})
                    except Exception:  # noqa: BLE001
                        pass
                elif mtype == "pong":
                    pass
                elif mtype in _FORWARD_TYPES:
                    await _forward_push(
                        msg, owner_user_id=session.info.get("owner_user_id"))
                # 그 외 타입은 무시 (프로토콜 전방호환)
        except WebSocketDisconnect:
            reason = "ws_disconnect"
        except Exception as e:  # noqa: BLE001
            reason = f"recv_error: {type(e).__name__}"
        finally:
            hub.unregister(session, reason=reason)


_router_mounted = False


def mount_relay_router(app: Any) -> bool:
    """relay_router 를 FastAPI app 에 idempotent 하게 mount.

    main.py 수정 금지(전 트랙 소유) 제약 하에서, 이미 lifespan 이 호출하는
    run_bridge_relay() 진입 시점에 mount 한다. FastAPI 는 기동 후 라우트
    추가를 허용한다(라우팅은 접속 시점 평가).
    """
    global _router_mounted
    if relay_router is None:
        logger.error("[bridge-relay] fastapi 미설치 — outbound 릴레이 mount 불가")
        return False
    if _router_mounted:
        return True
    try:
        app.include_router(relay_router)
        _router_mounted = True
        logger.info("[bridge-relay] outbound 릴레이 WS 엔드포인트 mount: "
                    "/api/internal/bridge-relay/ws")
        return True
    except Exception as e:  # noqa: BLE001
        logger.error(f"[bridge-relay] relay_router mount 실패: {e}")
        return False


async def check_bridge_health(bridge_url: Optional[str] = None,
                              timeout: float = 3.0) -> Dict[str, Any]:
    """사용자 PC OCX Bridge(HTTP, 기본 localhost:5000) 가동/로그인 상태를 정직하게 확인.

    v20 (Day8, 2026-07-08) — 하이브리드 실행 경로 상태표시/엔진 차단용.

    §178 정직 원칙: 가짜 성공 금지 — 미가동/미연결은 running=False / connected=False 로
    정직하게 노출하고 사유(reason)를 담는다. 프론트·엔진이 "OCX 브릿지 미가동" 을 명확히
    표시·차단할 수 있도록 한다(브릿지 없이 실주문이 조용히 성공처럼 보이면 안 됨).

    반환: {running, connected, url, account_no, accounts, reason}
      - running:   bridge HTTP 서버(localhost:5000) 응답 여부(가동)
      - connected: bridge 가 키움 OCX 에 로그인까지 됐는지(/health.connected)

    S10: outbound 릴레이 세션이 살아있으면 그 세션이 곧 "사용자 PC 브릿지
    연결됨"의 실증이므로 인바운드 HTTP 확인 없이 릴레이 상태를 정직 보고한다
    (NAT/방화벽 뒤에서는 인바운드 :5000 이 원천 불가 — Day8 정합).
    시그니처/기존 반환 키 불변, `via` 키만 additive.
    """
    relay_session = get_relay_hub().get_session()
    if relay_session is not None:
        info = relay_session.info
        ocx_connected = bool(info.get("connected"))
        return {
            "running": True,
            "connected": ocx_connected,
            "url": f"relay:{relay_session.bridge_id}",
            "account_no": info.get("account_no"),
            "accounts": info.get("accounts") or [],
            "reason": None if ocx_connected else (
                "릴레이 접속됨 · 키움 OCX 로그인 대기(영웅문 로그인 필요)"
            ),
            "via": "outbound-relay",
        }

    url = (bridge_url or BRIDGE_HTTP_URL).rstrip("/")
    base: Dict[str, Any] = {
        "running": False, "connected": False, "url": url,
        "account_no": None, "accounts": [], "reason": None,
    }
    try:
        import httpx
    except ImportError:
        base["reason"] = "httpx 미설치 — pip install httpx"
        return base
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            r = await client.get(f"{url}/health")
            r.raise_for_status()
            data = r.json()
    except Exception as e:  # noqa: BLE001
        base["reason"] = (
            "OCX 브릿지 미가동 — 사용자 PC 에서 `실행_키움.bat` 실행 필요 "
            f"({type(e).__name__})"
        )
        return base
    connected = bool(data.get("connected"))
    return {
        "running": bool(data.get("ok", True)),
        "connected": connected,
        "url": url,
        "account_no": data.get("account_no"),
        "accounts": data.get("accounts") or [],
        "reason": None if connected else "브릿지 가동됨 · 키움 OCX 로그인 대기(영웅문 로그인 필요)",
    }


async def _connect_once(websockets_mod) -> Optional[Any]:
    """단일 connect 시도. 성공 시 ws 객체 반환, 실패 시 None."""
    try:
        ws = await asyncio.wait_for(
            websockets_mod.connect(BRIDGE_WS_URL, ping_interval=20, ping_timeout=10),
            timeout=5.0,
        )
        _state["connected"] = True
        _state["last_error"] = None
        logger.info(f"[bridge-relay] ✅ connected {BRIDGE_WS_URL}")
        return ws
    except Exception as e:
        _state["connected"] = False
        _state["last_error"] = f"{type(e).__name__}: {e}"
        logger.debug(f"[bridge-relay] connect 실패: {e}")
        return None


async def _read_and_forward(ws, ws_manager) -> str:
    """ws 메시지를 받아 backend ws_manager 로 forward. 종료 시 사유 반환."""
    import time
    try:
        async for raw in ws:
            try:
                msg = json.loads(raw)
            except Exception:
                continue

            _state["messages_received"] += 1
            _state["last_msg_at"] = time.time()

            # bridge 메시지 그대로 forward — quote/orderbook/chejan/market_status/connection
            # 발신처 표시 추가 (admin 디버깅용)
            forwarded = dict(msg)
            forwarded.setdefault("source", "kiwoom_bridge")
            try:
                # ★전체 방송이 아니다★ — 위 `_forward_push` 와 같은 한 벌을 쓴다.
                #   `chejan`·`balance` 는 주인만. 이 루프도 주인을 모른다.
                from app.ws.bridge_push_scope import route_bridge_push
                await route_bridge_push(forwarded, ws_manager)
            except Exception as e:
                logger.warning(f"[bridge-relay] backend 전달 실패: {e}")
        return "closed_by_remote"
    except Exception as e:
        return f"read_err: {type(e).__name__}: {e}"


async def run_bridge_relay() -> None:
    """무한 loop — connect → forward → 끊김 시 백오프 후 재연결.

    main.py lifespan 에서 asyncio.create_task(run_bridge_relay()) 로 등록.
    bridge 가 안 떠 있어도 계속 재시도 (백엔드 시작 순서 무관).

    S10: 진입 시점에 outbound 릴레이 WS 엔드포인트를 main.app 에 mount
    (main.py 수정 금지 제약 — 기존 lifespan 호출 지점을 재사용).
    """
    # outbound 릴레이 엔드포인트 mount (인바운드 루프와 독립 — 실패해도 계속)
    try:
        import main as _main  # lifespan 시점엔 main 이 이미 import 완료
        mount_relay_router(_main.app)
    except Exception as e:  # noqa: BLE001
        logger.error(f"[bridge-relay] outbound 엔드포인트 mount 실패: {e}")

    try:
        import websockets
    except ImportError:
        logger.error("[bridge-relay] 'websockets' 패키지 미설치 — pip install websockets")
        return

    from app.ws.realtime import manager as ws_manager

    logger.info(f"[bridge-relay] 시작 (target={BRIDGE_WS_URL})")

    backoff_idx = 0
    while True:
        ws = await _connect_once(websockets)
        if ws is None:
            wait = _BACKOFF[min(backoff_idx, len(_BACKOFF) - 1)]
            _state["reconnect_count"] += 1
            await asyncio.sleep(wait)
            backoff_idx = min(backoff_idx + 1, len(_BACKOFF) - 1)
            continue

        # 연결 성공 → 백오프 리셋
        backoff_idx = 0

        try:
            close_reason = await _read_and_forward(ws, ws_manager)
            logger.info(f"[bridge-relay] 연결 종료: {close_reason}")
        finally:
            _state["connected"] = False
            try:
                await ws.close()
            except Exception:
                pass

        # 짧게 1초 대기 후 재시도
        await asyncio.sleep(1)
