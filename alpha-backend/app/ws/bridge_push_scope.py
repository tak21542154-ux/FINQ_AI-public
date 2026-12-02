"""키움 브리지 push 메시지의 **발송 범위** 판정 한 벌 (2026-09-30).

★무엇이 나가고 있었나(소스로 셌다 · 추측 0건)★
사용자 PC 의 `broker_bridge/bridge_server.py` 가 쏘는 메시지를 백엔드가 세 자리에서
`ws_manager.broadcast_all` 로 **그대로** 흘려보내고 있었다 ::

  · `api/routes/bridge_internal.py`  — HTTP batch push(`POST /api/internal/bridge-push`)
  · `services/bridge_relay.py`       — S10 outbound 릴레이 수신 루프
  · `services/bridge_relay.py`       — 하위호환 인바운드(:5001) forward 루프

그 메시지에는 **한 고객의 주문·보유가 그대로** 들어 있다(`bridge_server.py` 로 확인) ::

  · `chejan` `gubun="order"`(`:631`) — `order_no` · `orig_order_no` · `code` · `name` ·
    `order_type`(매수/매도) · `order_status` · `order_qty` · `order_price` ·
    `exec_qty` · `exec_price` · `remain_qty`
  · `chejan` `gubun="balance"`(`:680`) — `code` · `name` · `qty` · `avg_price` ·
    `current_price` · `profit`
  · `balance`(`:1410`) — `get_full_balance()` 전문(계좌 잔고 전체)

★이 저장소는 **같은 값에 대해 같은 규칙을 이미 정해 두었다**★
`ws/realtime.py:105` 가 체결 알림에 「여기서 `broadcast_all` 을 쓰면 한 사람의
**주문번호·종목·수량·단가**가 로그인도 안 한 연결을 포함해 그때 붙어 있던 전원에게
나간다」고 적고 `send_to_user` 한 벌을 세워 두었다. 위 목록은 그 문장이 열거한 값과
**글자까지 같은 등급**인데 브리지 경로만 그 한 벌을 안 쓰고 있었다 — 새 판정을 짓지
않고 그것을 쓴다(`instance_sync_engine._broadcast_snapshot` 이 같은 이유로 먼저 고쳐졌다).

★「모든 소켓」에는 비로그인 연결이 들어 있다★ `/ws/realtime` 은 토큰 없이도 붙고
(`_resolve_ws_user_id` 가 무효 토큰을 익명으로 통과시킨다), 폰 주 소켓도 최근까지
토큰을 안 싣고 맺었다.

★좁혀도 고객 화면은 한 픽셀도 안 바뀐다 — 세고 나서 적는다(2026-09-30 · `git grep`)★
`chejan`·`balance` 를 **백엔드 소켓에서** 읽는 화면이 세 기기 다 **0곳**이다 ::
  · PC 백엔드 소켓(`hooks/useBackendWS.ts`)이 가르는 타입은 `connected` ·
    `community_event` · `community_notify` · `instance_sync` · `quote` · `orderbook`
    — `chejan`·`balance` **0건**.
  · PC 가 `chejan` 을 읽는 자리(`hooks/useBridgeWS.ts:183`)는 `BRIDGE_WS_BASE`,
    곧 **그 고객 자신의 PC 에 있는 브리지**다(localhost) — 이 경로가 아니다.
  · 폰 주 소켓(`src/services/websocket.ts`)은 `connected`·`quote`·`execution` ·
    `strategy`·`instance_sync` — `chejan`·`balance` **0건**.
  · 어드민(`alpha-admin-web/src`)은 `chejan` **0건**.
즉 이 방송은 **아무도 안 읽는데 남의 주문과 잔고만 흘리고 있었다.**

★주인을 모르면 «아무에게도» 안 보낸다(§178)★ 브리지 프로토콜은 지금 주인을 싣지
않는다(`register` 가 주는 것은 `bridge_id`·`account_no`·`accounts` 뿐이고
`bridge_id ↔ user` 매핑은 **0건**이다 · `git grep` 으로 셌다). 그래서 지금은 이
값들이 **아무에게도 안 간다** — 위에서 센 대로 읽는 화면이 0곳이라 잃는 것이 없다.
주인을 넘기면 그 사람의 인증 연결로만 간다(`route_bridge_push(owner_user_id=...)`).

★시세는 종전대로 전원에게 간다★ `quote`·`orderbook`·`market_status`·`connection` 은
공개 값이다. 여기까지 끊으면 비로그인 고객이 볼 것까지 잃는다.

★모르는 타입은 «막지 않고» 종전대로 보내되 로그에 남긴다★ 브리지 프로토콜은 전방
호환을 일부러 지킨다(`bridge_internal.py` 의 「type 별 data 구조 동일하게 forward」).
새 타입을 이 파일이 미리 사유(私有)로 단정하는 것은 **세지 않은 것을 단정하는 일**이라
하지 않는다 — 대신 경고를 남겨 다음 회차가 **세어서** 분류하게 한다.
"""
from __future__ import annotations

import logging
from typing import Any, Dict, Optional, Set

logger = logging.getLogger(__name__)

#: 공개 시세·상태 — 전원에게 보낸다(종전과 같다).
PUBLIC_BRIDGE_TYPES: Set[str] = {"quote", "orderbook", "market_status", "connection"}

#: ★한 고객의 주문·보유★ — 그 주인의 인증 연결에만 보낸다.
#:
#: ★`execution`·`order_result` 를 여기 넣었다(2026-09-30 · 조각 `ᵈʳᵛ-ᵘⁱˢᶜᵒᵖᵉ`)★
#: `/ws/broker` 허브가 쓰는 두 타입이다(`broker_hub.py` 의 프로토콜). 실린 값이
#: `chejan` 과 **같은 등급**이다 — 주문번호·종목·매수/매도·수량·단가다. 표를 두 벌로
#: 두면 한쪽만 좁혀지는 것이 바로 이 연작이 없애는 결함이므로 **한 벌**에 넣는다.
#: ★릴레이·HTTP push 의 거동은 안 바뀐다 — 세고 나서 적는다(`git grep`)★ 고객 PC
#: 브리지(`broker_bridge/bridge_server.py`)가 쏘는 타입은 `quote`·`orderbook`·
#: `market_status`·`chejan`·`balance`·`connection`·`snapshot`·`register`·`status`·
#: `response`·`ping`/`pong` 이고 `execution`·`order_result` 는 **0건**이다. 그래서
#: 이 두 줄로 종전에 전원에게 가던 값이 하나도 줄지 않는다(줄어드는 것은 허브 쪽이다).
OWNER_BRIDGE_TYPES: Set[str] = {"chejan", "balance", "execution", "order_result"}

SCOPE_PUBLIC = "public"
SCOPE_OWNER = "owner"
SCOPE_UNKNOWN = "unknown"

# 새 타입 경고를 타입마다 한 번만 남긴다(브리지는 초당 여러 건을 쏜다).
_warned_unknown: Set[str] = set()


def bridge_push_scope(msg_type: Optional[str]) -> str:
    """브리지 push 타입의 발송 범위를 돌려준다.

    `SCOPE_PUBLIC`(전원) · `SCOPE_OWNER`(주인만) · `SCOPE_UNKNOWN`(분류 전).
    ★순수 함수다★ — 소켓·DB 를 모른다.
    """
    if not msg_type:
        return SCOPE_UNKNOWN
    t = str(msg_type).strip()
    if t in OWNER_BRIDGE_TYPES:
        return SCOPE_OWNER
    if t in PUBLIC_BRIDGE_TYPES:
        return SCOPE_PUBLIC
    return SCOPE_UNKNOWN


async def route_bridge_push(
    msg: Dict[str, Any],
    ws_manager: Any,
    owner_user_id: Optional[int] = None,
) -> str:
    """브리지 push 한 건을 범위에 맞게 보낸다. **무엇을 했는지**를 돌려준다.

    돌려주는 값 :: `"broadcast"` · `"owner"` · `"dropped_no_owner"`.
    ★`dropped_no_owner` 는 실패가 아니라 «주인을 몰라 안 보냈다» 는 정직한 사실이다★
    """
    msg_type = msg.get("type")
    scope = bridge_push_scope(msg_type)

    if scope == SCOPE_OWNER:
        if owner_user_id is None:
            # 전체 방송으로 되돌리면 그것이 바로 고치려는 그 결함이다(§178).
            logger.warning(
                "[bridge] 주인을 몰라 '%s' 를 보내지 않았다 — 전체 방송하지 않는다",
                msg_type,
            )
            return "dropped_no_owner"
        await ws_manager.send_to_user(owner_user_id, msg)
        return "owner"

    if scope == SCOPE_UNKNOWN and msg_type not in _warned_unknown:
        _warned_unknown.add(str(msg_type))
        logger.warning(
            "[bridge] 분류되지 않은 push 타입 '%s' — 종전대로 전원에게 보냈다. "
            "사유(私有) 값이면 OWNER_BRIDGE_TYPES 에 넣어야 한다(세고 나서 정하라)",
            msg_type,
        )

    await ws_manager.broadcast_all(msg)
    return "broadcast"
