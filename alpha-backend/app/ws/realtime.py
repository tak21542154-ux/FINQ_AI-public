"""
WebSocket 실시간 데이터 브로드캐스트
- 실시간 시세 (quote)
- 실시간 체결 알림 (execution — 주문을 낸 본인에게만, ?token= 인증 연결)
- 실시간 전략 상태 업데이트 (strategy)
- 커뮤니티 이벤트 (community_event: new_post/new_comment/like)
- per-user 개인 알림 (community_notify — 내 글에 댓글 등, ?token= 인증 연결만)
"""

import json
import logging
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

logger = logging.getLogger(__name__)

router = APIRouter()


class ConnectionManager:
    """WebSocket 연결 관리자"""

    def __init__(self):
        # 전체 연결 목록
        self.active_connections: List[WebSocket] = []
        # 종목별 구독 테이블: {"005930": [ws1, ws2, ...]}
        self.quote_subscribers: Dict[str, List[WebSocket]] = {}
        # 인증 연결 매핑: user_id → [ws1, ws2, ...] (멀티 기기 허용)
        self.user_connections: Dict[int, List[WebSocket]] = {}

    async def connect(self, websocket: WebSocket, user_id: Optional[int] = None):
        """연결 수락. user_id 가 주어지면 per-user 라우팅 테이블에도 등록.

        기존 호출부(무인증)와 100% 하위호환 — user_id 생략 시 익명 연결.
        """
        await websocket.accept()
        self.active_connections.append(websocket)
        if user_id is not None:
            self.user_connections.setdefault(user_id, []).append(websocket)
        logger.info(f"[WS] 연결됨. 현재 {len(self.active_connections)}명")

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)
        # 구독 테이블에서도 제거
        for code in list(self.quote_subscribers.keys()):
            if websocket in self.quote_subscribers[code]:
                self.quote_subscribers[code].remove(websocket)
            if not self.quote_subscribers[code]:
                del self.quote_subscribers[code]
        # per-user 매핑에서도 제거 (빈 리스트는 엔트리 삭제)
        for uid in list(self.user_connections.keys()):
            if websocket in self.user_connections[uid]:
                self.user_connections[uid].remove(websocket)
            if not self.user_connections[uid]:
                del self.user_connections[uid]
        logger.info(f"[WS] 연결 종료. 현재 {len(self.active_connections)}명")

    def subscribe_quote(self, websocket: WebSocket, code: str):
        if code not in self.quote_subscribers:
            self.quote_subscribers[code] = []
        if websocket not in self.quote_subscribers[code]:
            self.quote_subscribers[code].append(websocket)

    def unsubscribe_quote(self, websocket: WebSocket, code: str):
        if code in self.quote_subscribers and websocket in self.quote_subscribers[code]:
            self.quote_subscribers[code].remove(websocket)

    # ── 브로드캐스트 ──────────────────────────────────────────────

    async def broadcast_all(self, message: Dict[str, Any]):
        """전체 연결에 메시지 전송"""
        data = json.dumps(message, ensure_ascii=False)
        dead: List[WebSocket] = []
        for ws in list(self.active_connections):
            try:
                await ws.send_text(data)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)

    async def broadcast_quote(self, code: str, quote_data: Dict[str, Any]):
        """특정 종목 구독자에게 시세 전송"""
        subscribers = self.quote_subscribers.get(code, [])
        if not subscribers:
            return
        message = {"type": "quote", "code": code, "data": quote_data}
        data = json.dumps(message, ensure_ascii=False)
        dead: List[WebSocket] = []
        for ws in list(subscribers):
            try:
                await ws.send_text(data)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)

    async def send_execution_to_owner(self, user_id: Optional[int],
                                      execution_data: Dict[str, Any]):
        """주문 이벤트(생성·정정·취소)를 **그 주문을 낸 사람에게만** 보낸다.

        ★전체 브로드캐스트가 아니다★ `/ws/realtime` 은 토큰 없이도 붙을 수 있는
        엔드포인트라(`_resolve_ws_user_id` 가 무효 토큰을 익명으로 통과시킨다),
        여기서 `broadcast_all` 을 쓰면 한 사람의 주문번호·종목·수량·단가가
        **로그인도 안 한 연결을 포함해 그때 붙어 있던 전원**에게 그대로 나간다.
        주인만 받도록 `send_to_user` 로 보낸다(연결이 없으면 조용히 no-op).

        `user_id` 는 **보내는 길**이지 실어 보낼 내용이 아니다 — 받는 쪽은 이미
        자기 자신이므로 회원번호를 되돌려 싣지 않는다.
        """
        if user_id is None:
            # 주인을 모르는 이벤트는 보내지 않는다. 전원에게 뿌리는 것보다
            # 아무에게도 안 가는 쪽이 안전하다(§178 — 조용히 넓히지 않는다).
            logger.warning("[WS] 주인 없는 체결 이벤트 — 발송하지 않음: %s",
                           execution_data.get("event"))
            return
        await self.send_to_user(user_id, {"type": "execution", "data": execution_data})

    async def broadcast_strategy(self, strategy_data: Dict[str, Any]):
        """실시간 전략 상태 업데이트 전체 브로드캐스트"""
        await self.broadcast_all({"type": "strategy", "data": strategy_data})

    async def broadcast_community(self, message: Dict[str, Any]):
        """커뮤니티 이벤트(new_post/new_comment/like) 전체 브로드캐스트.

        message 는 완성된 페이로드({"type":"community_event", ...})를 그대로 전달.
        """
        await self.broadcast_all(message)

    async def send_to_user(self, user_id: int, message: Dict[str, Any]):
        """특정 사용자의 모든 인증 연결(멀티 기기)에 메시지 전송.

        연결이 없으면 조용히 no-op. 죽은 연결은 정리한다.
        """
        sockets = self.user_connections.get(user_id, [])
        if not sockets:
            return
        data = json.dumps(message, ensure_ascii=False)
        dead: List[WebSocket] = []
        for ws in list(sockets):
            try:
                await ws.send_text(data)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)

    async def send_personal(self, websocket: WebSocket, message: Dict[str, Any]):
        """개별 클라이언트에 메시지 전송"""
        try:
            await websocket.send_text(json.dumps(message, ensure_ascii=False))
        except Exception as e:
            logger.warning(f"[WS] 개별 전송 실패: {e}")


# 싱글턴 ConnectionManager
manager = ConnectionManager()


# ── WebSocket 엔드포인트 ────────────────────────────────────────

# ── 핸드셰이크의 `auth` 칸 ──────────────────────────────────────
# ★무엇이 거짓이었나(2026-09-24 · 조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ′²¹¹ᵇ¹-⑵¹ⓐ · 소스로 셌다)★
#   이 엔드포인트는 «토큰을 못 풀었다» 를 `None` 으로 떨어뜨리고도 핸드셰이크에는
#   「핀큐AI 실시간 연결 성공」을 그대로 보냈다. 액세스 토큰은 60분짜리라
#   (`config.py`) 앱을 오래 켜 두면 닿고, 그 뒤 재연결이 한 번 일어나면
#   (졸았다 깬 PC · 네트워크 끊김 · 서버 재시작) **그 연결은 영영 익명**이다.
#   익명 연결에는 `execution`(내가 낸 주문의 체결)과 `community_notify`(내 글에
#   달린 댓글)가 **한 건도 안 간다** — 그런데 화면에는 「연결 성공」만 떠 있다.
#   그래서 이 칸을 붙인다. **연결을 거부하지 않는다** — 시세는 공개라 끊으면
#   고객이 볼 것까지 잃는다(위 docstring 의 「연결 거부 금지」 그대로다).
#
# 세 갈래를 가른다 ::
#   `user`           — 토큰을 풀어 user_id 를 얻었다(종전과 같다).
#   `anonymous`      — 토큰이 **아예 안 실렸다**. 비로그인 시세 구독이라 정상이다.
#   `token_rejected` — 토큰이 실렸는데 **못 썼다**. 재발급을 한 번 해 볼 자리다.
WS_AUTH_USER = "user"
WS_AUTH_ANONYMOUS = "anonymous"
WS_AUTH_TOKEN_REJECTED = "token_rejected"


def _resolve_ws_user_id(token: Optional[str]) -> Optional[int]:
    """?token=<JWT access> 쿼리 파라미터에서 user_id 를 해석한다.

    HTTP 라우트의 get_current_user 와 동일한 디코딩 로직(app.core.security.decode_token,
    type=access 검사)을 재사용. 무효/만료/형식오류 토큰은 None(익명) — 연결 거부 금지
    (시세 구독 하위호환).
    """
    if not token:
        return None
    try:
        from app.core.security import decode_token
        payload = decode_token(token)
        if payload and payload.get("type") == "access" and payload.get("sub") is not None:
            return int(payload["sub"])
    except Exception as e:  # noqa: BLE001
        logger.debug(f"[WS] 토큰 해석 실패 — 익명 연결로 진행: {e}")
    return None


def ws_auth_state(token: Optional[str], user_id: Optional[int]) -> str:
    """핸드셰이크에 실을 `auth` 값. 판정을 두 벌로 두지 않는다 —
    user_id 해석은 위 `_resolve_ws_user_id` 한 벌 것이고 이 함수는 그 결과만 읽는다.

    ★«토큰이 실렸다» 의 잣대★ 빈 문자열(`?token=`)은 **안 실린 것**으로 본다 —
    `_resolve_ws_user_id` 의 `if not token` 과 같은 잣대다(두 벌로 갈리면 그것이
    새 결함이다).
    """
    if user_id is not None:
        return WS_AUTH_USER
    if not token:
        return WS_AUTH_ANONYMOUS
    return WS_AUTH_TOKEN_REJECTED


@router.websocket("/ws/realtime")
async def websocket_realtime(websocket: WebSocket):
    """
    실시간 데이터 WebSocket 엔드포인트

    인증(옵션): ?token=<JWT access token> — 유효하면 user_id 매핑에 등록되어
      per-user 알림(community_notify)을 수신. 무효/부재 시 익명 연결 유지(하위호환).

    클라이언트 → 서버 메시지 형식:
      { "action": "subscribe_quote",   "code": "005930" }
      { "action": "unsubscribe_quote", "code": "005930" }
      { "action": "ping" }

    서버 → 클라이언트 메시지 형식:
      { "type": "quote",     "code": "005930", "data": {...} }
      { "type": "execution", "data": {...} }  (주문을 낸 본인의 인증 연결에만)
      { "type": "strategy",  "data": {...} }
      { "type": "community_event",  "event": "new_post|new_comment|like", ... }
      { "type": "community_notify", "reason": "comment_on_my_post", ... }  (인증 연결만)
      { "type": "connected", "auth": "user|anonymous|token_rejected" }
      { "type": "pong" }
      { "type": "error",     "message": "..." }
    """
    raw_token = websocket.query_params.get("token")
    user_id = _resolve_ws_user_id(raw_token)
    auth_state = ws_auth_state(raw_token, user_id)
    await manager.connect(websocket, user_id=user_id)
    if auth_state == WS_AUTH_TOKEN_REJECTED:
        # 토큰 원문은 한 글자도 안 남긴다(자격증명이다).
        logger.info("[WS] 토큰이 실렸으나 못 썼다 — 익명 연결로 진행(auth=token_rejected)")
    try:
        # 연결 성공 메시지
        # ★종전 두 칸은 한 글자도 안 바꿨다★ `type`·`message` 를 읽는 자리
        #   (PC `useBackendWS` · 폰 `useCommunityRealtime`)가 그대로 돌아야 한다.
        await manager.send_personal(websocket, {
            "type": "connected",
            "message": "핀큐AI 실시간 연결 성공",
            "auth": auth_state,
        })

        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                await manager.send_personal(websocket, {
                    "type": "error",
                    "message": "잘못된 JSON 형식"
                })
                continue

            action = msg.get("action")

            if action == "subscribe_quote" or action == "subscribe":
                code = msg.get("code", "")
                if code:
                    manager.subscribe_quote(websocket, code)
                    # 시세 스트리머에 종목 추가 (1초 폴링 대상)
                    try:
                        from app.services.realtime_quote_streamer import add_subscription
                        add_subscription(code)
                    except Exception:
                        pass
                    await manager.send_personal(websocket, {
                        "type": "subscribed",
                        "code": code
                    })

            elif action == "unsubscribe_quote":
                code = msg.get("code", "")
                if code:
                    manager.unsubscribe_quote(websocket, code)
                    await manager.send_personal(websocket, {
                        "type": "unsubscribed",
                        "code": code
                    })

            elif action == "ping":
                await manager.send_personal(websocket, {"type": "pong"})

            else:
                await manager.send_personal(websocket, {
                    "type": "error",
                    "message": f"알 수 없는 action: {action}"
                })

    except WebSocketDisconnect:
        # 정상적인 클라이언트 연결 종료
        manager.disconnect(websocket)
    except RuntimeError as e:
        # 핸드셰이크 미완료/연결 종료 직후 send·receive 시 발생하는 정상 종료 케이스
        # ("WebSocket is not connected. Need to call \"accept\" first." / "disconnect message")
        # ERROR 가 아니라 DEBUG 로 — 30초 주기 재연결/프로브로 인한 로그 폭주 방지.
        msg = str(e)
        if "accept" in msg or "disconnect" in msg.lower() or "not connected" in msg.lower():
            logger.debug(f"[WS] 연결 종료(정상): {msg}")
        else:
            logger.error(f"[WS] 런타임 예외: {msg}")
        manager.disconnect(websocket)
    except Exception as e:
        logger.error(f"[WS] 예외 발생: {e}")
        manager.disconnect(websocket)
