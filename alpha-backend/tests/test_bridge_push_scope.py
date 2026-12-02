"""브리지 push 발송 범위 — 남의 주문·잔고가 전원에게 나가지 않는다 (2026-09-30).

★이 시험이 못 박는 사실★ 사용자 PC 브리지가 쏘는 `chejan`·`balance` 에는 한 고객의
주문번호·종목·수량·단가·보유가 들어 있고(`broker_bridge/bridge_server.py:631·680·1410`),
종전에는 그것이 `broadcast_all` 로 **접속한 모든 소켓**(비로그인 연결 포함)에 나갔다.
시세는 종전대로 전원에게 간다 — 끊으면 비로그인 고객이 볼 것까지 잃는다.
"""
import pytest

from app.ws.bridge_push_scope import (
    OWNER_BRIDGE_TYPES,
    PUBLIC_BRIDGE_TYPES,
    SCOPE_OWNER,
    SCOPE_PUBLIC,
    SCOPE_UNKNOWN,
    bridge_push_scope,
    route_bridge_push,
)


class _FakeWs:
    """broadcast_all / send_to_user 를 따로 세는 가짜 매니저."""

    def __init__(self):
        self.broadcast: list = []
        self.to_user: list = []

    async def broadcast_all(self, msg):
        self.broadcast.append(msg)

    async def send_to_user(self, user_id, msg):
        self.to_user.append((user_id, msg))


# ── 판정(순수 함수) ────────────────────────────────────────────────

@pytest.mark.parametrize("t", sorted(OWNER_BRIDGE_TYPES))
def test_owner_types_are_owner_scope(t):
    assert bridge_push_scope(t) == SCOPE_OWNER


@pytest.mark.parametrize("t", sorted(PUBLIC_BRIDGE_TYPES))
def test_public_types_stay_public(t):
    assert bridge_push_scope(t) == SCOPE_PUBLIC


def test_owner_set_is_exactly_the_four_counted_types():
    """★남은 것이 정확히 그 넷★ — 늘거나 줄면 이 시험이 먼저 깨져 근거를 다시 대게 한다.

    ★넷이 된 근거(2026-09-30 · 조각 `ᵈʳᵛ-ᵘⁱˢᶜᵒᵖᵉ` · `git grep` 으로 셌다)★
      · `chejan`·`balance` — 고객 PC 브리지가 쏘는 값(`bridge_server.py:631·680·1410`).
      · `execution`·`order_result` — `/ws/broker` 허브의 프로토콜(`broker_hub.py`).
        실린 값이 `chejan` 과 **같은 등급**이다(주문번호·종목·매수/매도·수량·단가).
        종전에는 이 둘이 `/ws/ui` **연결 전원**에게 갔다 — 그 엔드포인트는 토큰 인자가
        아예 없어 로그인 안 한 브라우저가 그 「전원」에 들었다.
    ★릴레이·HTTP push 쪽 거동은 안 바뀐다★ 브리지가 쏘는 타입에 `execution` ·
    `order_result` 는 **0건**이다 — 그래서 종전에 전원에게 가던 값이 하나도 줄지 않는다.
    """
    assert OWNER_BRIDGE_TYPES == {"chejan", "balance", "execution", "order_result"}


def test_public_and_owner_do_not_overlap():
    assert not (PUBLIC_BRIDGE_TYPES & OWNER_BRIDGE_TYPES)


@pytest.mark.parametrize("t", [None, "", "   ", "새타입"])
def test_unclassified_type_is_unknown(t):
    assert bridge_push_scope(t) == SCOPE_UNKNOWN


def test_scope_ignores_surrounding_whitespace():
    assert bridge_push_scope("  chejan  ") == SCOPE_OWNER


# ── 보내는 쪽 ──────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_chejan_order_is_not_broadcast_when_owner_unknown():
    """★이 회차가 없앤 그 값이다★ 주문번호·수량·단가가 전원에게 나가지 않는다."""
    ws = _FakeWs()
    msg = {"type": "chejan", "gubun": "order", "order_no": "0001234",
           "code": "005930", "name": "삼성전자", "order_qty": 10,
           "order_price": 71000, "exec_qty": 10, "exec_price": 71000}
    assert await route_bridge_push(msg, ws) == "dropped_no_owner"
    assert ws.broadcast == []
    assert ws.to_user == []


@pytest.mark.asyncio
async def test_chejan_balance_is_not_broadcast_when_owner_unknown():
    ws = _FakeWs()
    msg = {"type": "chejan", "gubun": "balance", "code": "005930",
           "qty": 10, "avg_price": 70000, "profit": 10000}
    assert await route_bridge_push(msg, ws) == "dropped_no_owner"
    assert ws.broadcast == []


@pytest.mark.asyncio
async def test_balance_is_not_broadcast_when_owner_unknown():
    ws = _FakeWs()
    assert await route_bridge_push({"type": "balance", "data": {"cash": 1_000_000}},
                                   ws) == "dropped_no_owner"
    assert ws.broadcast == []


@pytest.mark.asyncio
async def test_owner_types_go_only_to_owner_when_known():
    """주인을 알면 그 사람의 인증 연결로만 간다 — 전체 방송은 0건이다."""
    ws = _FakeWs()
    msg = {"type": "chejan", "order_no": "0001234"}
    assert await route_bridge_push(msg, ws, owner_user_id=42) == "owner"
    assert ws.broadcast == []
    assert ws.to_user == [(42, msg)]


@pytest.mark.asyncio
@pytest.mark.parametrize("t", sorted(PUBLIC_BRIDGE_TYPES))
async def test_public_types_still_reach_everyone(t):
    """★시세는 끊지 않는다★ 비로그인 고객이 보는 값이다."""
    ws = _FakeWs()
    assert await route_bridge_push({"type": t, "code": "005930"}, ws) == "broadcast"
    assert len(ws.broadcast) == 1
    assert ws.to_user == []


@pytest.mark.asyncio
async def test_public_type_is_broadcast_even_when_owner_known():
    """주인을 알아도 시세를 그 사람에게만 좁히지 않는다(좁히면 남이 못 본다)."""
    ws = _FakeWs()
    assert await route_bridge_push({"type": "quote"}, ws, owner_user_id=7) == "broadcast"
    assert len(ws.broadcast) == 1
    assert ws.to_user == []


@pytest.mark.asyncio
async def test_unknown_type_is_still_forwarded_not_silently_dropped():
    """★전방호환★ 모르는 타입을 막지 않는다 — 막으면 브리지 새 기능이 조용히 죽는다.

    (경고는 남긴다 — 다음 회차가 «세어서» 분류하게 하려는 것이다.)
    """
    ws = _FakeWs()
    assert await route_bridge_push({"type": "무엇인가_새것"}, ws) == "broadcast"
    assert len(ws.broadcast) == 1
