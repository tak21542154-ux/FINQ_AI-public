"""S10 — 브릿지 relay outbound-초기화 검증 (2026-07 매매 안정성 스프린트).

토폴로지 반전: 사용자 PC bridge_server 가 백엔드 릴레이
(WS /api/internal/bridge-relay/ws) 에 ★outbound 접속·세션 유지★ 하고,
백엔드가 주문/조회 요청을 그 세션으로 라우팅(req_id 매칭)한다.

검증 범위(스텁 — 실제 OCX 없음, 회장님 B-C 실기기 검증 전 단계):
  1. 허브 유닛: 세션 없음/타임아웃/끊김의 §178 정직 실패
     — ★규칙 6: DISCONNECTED/TIMEOUT = '접수 여부 불명(ambiguous)'.
       rejected/failed 로 단정하지 않는다★
  2. Day8 정합: 릴레이 세션 살아있으면 check_bridge_health 가
     '연결됨'으로 보고(시그니처 불변), 세션 없으면 기존 HTTP 경로 그대로.
  3. 통합(uvicorn 실서버 + websockets 스텁 브릿지, bridge_server.py 의
     relay 클라이언트와 동일 프로토콜): 인증(fail-closed/오토큰 거부) →
     outbound 접속 → 요청 왕복 → 강제 끊김 → 재접속.
"""
from __future__ import annotations

import asyncio
import contextlib
import json
from typing import Any, Dict, List, Optional

import pytest
import websockets

from app.services.bridge_relay import (
    BridgeRelayHub,
    check_bridge_health,
    get_relay_hub,
    relay_request,
    relay_router,
)

TOKEN = "s10-test-token"
# 리스너 없는 죽은 포트 — 인바운드 HTTP 폴백 경로 확인용 (기존 Day8 테스트와 동일)
DEAD_BRIDGE = "http://127.0.0.1:1"


# ═══════════════════════════════════════════════════════════════════
# 헬퍼
# ═══════════════════════════════════════════════════════════════════


class FakeWS:
    """허브 유닛 테스트용 가짜 WebSocket — send_text 만 흉내."""

    def __init__(self, fail_send: bool = False):
        self.sent: List[Dict[str, Any]] = []
        self.fail_send = fail_send

    async def send_text(self, text: str) -> None:
        if self.fail_send:
            raise ConnectionError("fake send failure")
        self.sent.append(json.loads(text))


@pytest.fixture(autouse=True)
def _clean_hub():
    """전역 허브 격리 — 테스트 간 세션 누수 방지."""
    get_relay_hub().clear()
    yield
    get_relay_hub().clear()


# ═══════════════════════════════════════════════════════════════════
# 1) 허브 유닛 — §178 정직 실패 + 규칙 6(접수 여부 불명)
# ═══════════════════════════════════════════════════════════════════


async def test_request_without_session_is_definite_honest_failure():
    """세션 자체가 없으면 전송 전이므로 '확정' 실패 (ambiguous 아님)."""
    hub = BridgeRelayHub()
    res = await hub.request("order.buy", {"code": "005930", "qty": 1})
    assert res["ok"] is False
    assert res["success"] is False
    assert res["msg_cd"] == "NO_BRIDGE_SESSION"
    assert res["ambiguous"] is False


async def test_request_timeout_is_ambiguous_not_rejected():
    """응답 없음 → TIMEOUT — ★접수 여부 불명★. rejected 단정 금지(규칙 6)."""
    hub = BridgeRelayHub()
    hub.register("b1", FakeWS(), {"connected": True})
    res = await hub.request("order.buy", {"code": "005930", "qty": 1}, timeout=0.2)
    assert res["ok"] is False
    assert res["msg_cd"] == "TIMEOUT"
    assert res["ambiguous"] is True
    assert "불명" in res["error"]  # 정직한 문구 — 실패 확정 아님


async def test_disconnect_marks_pending_ambiguous():
    """요청 대기 중 끊김 → DISCONNECTED — 접수 여부 불명으로 즉시 해제."""
    hub = BridgeRelayHub()
    session = hub.register("b1", FakeWS(), {"connected": True})
    task = asyncio.create_task(
        hub.request("order.sell", {"code": "005930", "qty": 1}, timeout=5.0))
    await asyncio.sleep(0.05)  # 요청이 pending 에 등록될 시간
    assert len(session.pending) == 1
    hub.unregister(session, reason="test_forced")
    res = await asyncio.wait_for(task, 2.0)
    assert res["ok"] is False
    assert res["msg_cd"] == "DISCONNECTED"
    assert res["ambiguous"] is True
    assert "불명" in res["error"]


async def test_send_failure_is_ambiguous():
    """전송 자체가 예외 — 버퍼 탑승 가능성 배제 불가 → 불명 처리."""
    hub = BridgeRelayHub()
    hub.register("b1", FakeWS(fail_send=True), {"connected": True})
    res = await hub.request("order.buy", {"code": "005930", "qty": 1}, timeout=1.0)
    assert res["ok"] is False
    assert res["msg_cd"] == "DISCONNECTED"
    assert res["ambiguous"] is True


async def test_reregister_same_bridge_id_replaces_session():
    """같은 bridge_id 재접속 → 이전 세션 pending 불명 처리 + 새 세션으로 교체."""
    hub = BridgeRelayHub()
    old = hub.register("b1", FakeWS(), {"connected": True})
    task = asyncio.create_task(hub.request("quote", {"code": "005930"}, timeout=5.0))
    await asyncio.sleep(0.05)
    new = hub.register("b1", FakeWS(), {"connected": True})
    res = await asyncio.wait_for(task, 2.0)
    assert res["msg_cd"] == "DISCONNECTED"
    assert hub.get_session("b1") is new
    assert old.alive is False


async def test_response_matching_and_malformed_data():
    """req_id 매칭 응답 수신 + 형식 오류 데이터의 정직 처리."""
    hub = BridgeRelayHub()
    ws = FakeWS()
    session = hub.register("b1", ws, {"connected": True})

    async def _responder():
        # 허브가 보낸 request 를 읽어 req_id 매칭 응답을 되돌려준다
        while not ws.sent:
            await asyncio.sleep(0.01)
        req = ws.sent[-1]
        assert req["type"] == "request" and req["op"] == "quote"
        hub.handle_response(session, {
            "type": "response", "req_id": req["req_id"],
            "data": {"ok": True, "price": 71000},
        })

    responder = asyncio.create_task(_responder())
    res = await hub.request("quote", {"code": "005930"}, timeout=2.0)
    await responder
    assert res == {"ok": True, "price": 71000}

    # 매칭 없는 req_id → False (늦게 온 응답은 버린다 — 이중 처리 금지)
    assert hub.handle_response(session, {"req_id": "nope", "data": {}}) is False

    # data 가 dict 가 아니면 성공으로 둔갑시키지 않는다 (§178)
    async def _bad_responder():
        while len(ws.sent) < 2:
            await asyncio.sleep(0.01)
        req = ws.sent[-1]
        hub.handle_response(session, {"req_id": req["req_id"], "data": "gibberish"})

    bad = asyncio.create_task(_bad_responder())
    res2 = await hub.request("quote", {"code": "005930"}, timeout=2.0)
    await bad
    assert res2["ok"] is False
    assert "형식 오류" in res2["error"]


# ═══════════════════════════════════════════════════════════════════
# 2) Day8 정합 — check_bridge_health (시그니처 불변)
# ═══════════════════════════════════════════════════════════════════


async def test_health_reports_connected_via_alive_relay_session():
    """릴레이 세션이 살아있으면 인바운드 HTTP 없이 '연결됨' 보고 (S10 핵심 정합)."""
    hub = get_relay_hub()
    hub.register("user-pc-1", FakeWS(), {
        "connected": True, "account_no": "8122798311", "accounts": ["8122798311"],
    })
    status = await check_bridge_health(DEAD_BRIDGE, timeout=0.5)
    assert status["running"] is True
    assert status["connected"] is True
    assert status["account_no"] == "8122798311"
    assert status["via"] == "outbound-relay"
    assert status["reason"] is None


async def test_health_relay_session_without_ocx_login_is_honest():
    """세션은 있으나 키움 OCX 미로그인 → connected=False + 사유 정직 노출."""
    get_relay_hub().register("user-pc-1", FakeWS(), {"connected": False})
    status = await check_bridge_health(DEAD_BRIDGE, timeout=0.5)
    assert status["running"] is True
    assert status["connected"] is False
    assert status["reason"]  # 로그인 대기 사유


async def test_health_falls_back_to_http_when_no_relay_session():
    """세션 없음 → 기존 Day8 인바운드 HTTP 경로 그대로 (죽은 브릿지 = 정직 다운)."""
    status = await check_bridge_health(DEAD_BRIDGE, timeout=0.5)
    assert status["running"] is False
    assert status["connected"] is False
    assert status["reason"]


# ═══════════════════════════════════════════════════════════════════
# 3) 통합 — uvicorn 실서버 + 스텁 브릿지(outbound 접속→왕복→끊김→재접속)
# ═══════════════════════════════════════════════════════════════════


@pytest.fixture
async def relay_server(monkeypatch):
    """relay_router 를 실제 uvicorn 서버로 기동 — 실 WS 핸드셰이크/프레임 검증.

    토큰은 접속 시점에 env 에서 읽으므로(monkeypatch) 테스트별 제어 가능.
    """
    import uvicorn
    from fastapi import FastAPI

    monkeypatch.setenv("BRIDGE_INTERNAL_TOKEN", TOKEN)
    app = FastAPI()
    app.include_router(relay_router)
    config = uvicorn.Config(app, host="127.0.0.1", port=0,
                            log_level="warning", lifespan="off")
    server = uvicorn.Server(config)
    task = asyncio.create_task(server.serve())
    for _ in range(200):
        if server.started:
            break
        await asyncio.sleep(0.02)
    assert server.started, "uvicorn 기동 실패"
    port = server.servers[0].sockets[0].getsockname()[1]
    yield f"ws://127.0.0.1:{port}/api/internal/bridge-relay/ws"
    server.should_exit = True
    with contextlib.suppress(asyncio.TimeoutError):
        await asyncio.wait_for(task, 5)


class StubBridge:
    """스텁 브릿지 — bridge_server.run_relay_client 와 동일 프로토콜/재접속 패턴.

    (실제 bridge_server.py 는 PyQt5/OCX 를 module import 하는 고객 PC 단독
    실행 파일이라 테스트에서 import 불가 — 프로토콜 계약을 스텁으로 실측한다.)
    """

    def __init__(self, url: str, token: str = TOKEN, bridge_id: str = "stub-1",
                 connected: bool = True, reconnect: bool = True,
                 account_no: str = "8122798311"):
        self.url = url
        self.token = token
        self.bridge_id = bridge_id
        self.connected = connected
        self.account_no = account_no
        self.reconnect = reconnect
        self.orders: List[Dict[str, Any]] = []
        self.connect_count = 0
        self.registered = asyncio.Event()
        self._stop = False
        self._ws: Optional[Any] = None
        self._task: Optional[asyncio.Task] = None

    async def _session(self, ws) -> None:
        await ws.send(json.dumps({
            "type": "register", "token": self.token, "bridge_id": self.bridge_id,
            "connected": self.connected, "account_no": self.account_no,
            "accounts": [self.account_no], "version": "stub-s10",
        }, ensure_ascii=False))
        ack = json.loads(await asyncio.wait_for(ws.recv(), 5))
        if not (ack.get("type") == "registered" and ack.get("ok")):
            raise ConnectionError(f"register 거부: {ack}")
        self.connect_count += 1
        self.registered.set()
        async for raw in ws:
            msg = json.loads(raw)
            if msg.get("type") != "request":
                continue
            op = msg.get("op")
            prm = msg.get("params") or {}
            if op == "hang":
                continue  # 응답 안 함 — 타임아웃 검증용
            if op == "quote":
                data = {"ok": True, "code": prm.get("code"),
                        "price": 71200, "name": "스텁종목"}
            elif op == "order.buy":
                self.orders.append(prm)
                data = {"ok": True, "order_no": f"STUB{len(self.orders):04d}"}
            else:
                data = {"ok": False, "error": f"unknown op: {op}"}
            await ws.send(json.dumps(
                {"type": "response", "req_id": msg.get("req_id"), "data": data},
                ensure_ascii=False))

    async def _run(self) -> None:
        # bridge_server 재접속 루프의 고속 축약판 (백오프 0.1s 고정)
        while not self._stop:
            try:
                async with websockets.connect(self.url) as ws:
                    self._ws = ws
                    await self._session(ws)
            except Exception:
                pass
            self._ws = None
            self.registered.clear()
            if not self.reconnect:
                return
            if not self._stop:
                await asyncio.sleep(0.1)

    def start(self) -> None:
        self._task = asyncio.create_task(self._run())

    async def wait_registered(self, timeout: float = 5.0) -> None:
        await asyncio.wait_for(self.registered.wait(), timeout)

    async def kill_connection(self) -> None:
        """강제 끊김 — 세션 소켓만 닫는다(재접속 루프는 유지)."""
        ws = self._ws
        if ws is not None:
            await ws.close()

    async def stop(self) -> None:
        self._stop = True
        ws = self._ws
        if ws is not None:
            with contextlib.suppress(Exception):
                await ws.close()
        if self._task is not None:
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await self._task


async def _wait_for(predicate, timeout: float = 5.0, interval: float = 0.02):
    deadline = asyncio.get_running_loop().time() + timeout
    while asyncio.get_running_loop().time() < deadline:
        if predicate():
            return True
        await asyncio.sleep(interval)
    return False


async def test_outbound_connect_roundtrip_disconnect_reconnect(relay_server):
    """S10 완료판정 시나리오: outbound 접속 → 요청 왕복 → 강제 끊김 → 재접속."""
    hub = get_relay_hub()
    stub = StubBridge(relay_server)
    stub.start()
    try:
        # 1) outbound 접속·세션 등록
        await stub.wait_registered()
        assert await _wait_for(lambda: hub.has_session("stub-1"))

        # 2) 요청 왕복 — 조회
        res = await relay_request("quote", {"code": "005930"}, timeout=5.0)
        assert res["ok"] is True
        assert res["price"] == 71200

        # 2') 요청 왕복 — 주문(스텁) : 파라미터가 그대로 전달되는지
        res = await relay_request(
            "order.buy", {"code": "005930", "qty": 1, "price": 71000,
                          "order_type": "00"}, timeout=5.0)
        assert res["ok"] is True
        assert res["order_no"] == "STUB0001"
        assert stub.orders == [{"code": "005930", "qty": 1, "price": 71000,
                                "order_type": "00"}]

        # Day8 정합 — 릴레이 세션 살아있음 = '연결됨'
        health = await check_bridge_health(DEAD_BRIDGE, timeout=0.5)
        assert health["running"] is True and health["connected"] is True

        first_session_id = hub.get_session("stub-1").session_id

        # 3) 강제 끊김 → 스텁이 스스로 재접속 (bridge_server 백오프 루프와 동일)
        await stub.kill_connection()
        await stub.wait_registered(timeout=10.0)
        assert stub.connect_count >= 2
        assert await _wait_for(
            lambda: (hub.get_session("stub-1") is not None
                     and hub.get_session("stub-1").session_id != first_session_id))

        # 4) 재접속 세션으로 다시 왕복
        res = await relay_request("quote", {"code": "000660"}, timeout=5.0)
        assert res["ok"] is True and res["code"] == "000660"
    finally:
        await stub.stop()


async def test_request_timeout_over_real_ws_is_ambiguous(relay_server):
    """실 WS 세션에서 무응답 op → TIMEOUT(접수 여부 불명) — 이후 세션은 계속 사용 가능."""
    stub = StubBridge(relay_server)
    stub.start()
    try:
        await stub.wait_registered()
        res = await relay_request("hang", {}, timeout=0.3)
        assert res["ok"] is False
        assert res["msg_cd"] == "TIMEOUT"
        assert res["ambiguous"] is True
        # 타임아웃이 세션을 죽이면 안 된다 — 같은 세션으로 정상 왕복
        res2 = await relay_request("quote", {"code": "005930"}, timeout=5.0)
        assert res2["ok"] is True
    finally:
        await stub.stop()


async def test_wrong_token_rejected(relay_server):
    """오토큰 register → 세션 미등록 + 접속 종료 (4401)."""
    hub = get_relay_hub()
    stub = StubBridge(relay_server, token="wrong-token", reconnect=False)
    stub.start()
    await asyncio.sleep(0.5)
    assert stub.connect_count == 0
    assert hub.get_session() is None
    await stub.stop()


async def test_fail_closed_when_token_unset(relay_server, monkeypatch):
    """BRIDGE_INTERNAL_TOKEN 미설정 → 엔드포인트 fail-closed(접속 거부)."""
    monkeypatch.delenv("BRIDGE_INTERNAL_TOKEN", raising=False)
    hub = get_relay_hub()
    stub = StubBridge(relay_server, reconnect=False)
    stub.start()
    await asyncio.sleep(0.5)
    assert stub.connect_count == 0
    assert hub.get_session() is None
    await stub.stop()


async def test_status_message_updates_session_info(relay_server):
    """status 메시지로 OCX 로그인 상태 갱신 — 늦은 로그인 시나리오."""
    hub = get_relay_hub()
    stub = StubBridge(relay_server, connected=False)
    stub.start()
    try:
        await stub.wait_registered()
        assert await _wait_for(lambda: hub.has_session("stub-1"))
        assert hub.is_connected() is False  # 세션은 있으나 OCX 미로그인

        # 브릿지가 로그인 완료를 status 로 보고
        await stub._ws.send(json.dumps(
            {"type": "status", "connected": True, "account_no": "8122798311"}))
        assert await _wait_for(lambda: hub.is_connected())
        health = await check_bridge_health(DEAD_BRIDGE, timeout=0.5)
        assert health["connected"] is True
    finally:
        await stub.stop()


# ═══════════════════════════════════════════════════════════════════
# 4) 주인 배선 — 남의 체결이 남에게 가지 않는다 (2026-09-30)
#    앞 조각(`test_bridge_push_scope.py`)이 `chejan`·`balance` 를 전체 방송에서
#    뗐지만 «주인을 아는 자리»가 0곳이라 아무에게도 안 갔다. 이제 register 가
#    계좌번호로 주인을 풀어(`ws/bridge_push_owner`) 그 사람에게만 보낸다.
# ═══════════════════════════════════════════════════════════════════


class _CountingWsManager:
    """broadcast_all / send_to_user 를 따로 세는 가짜 ws 매니저."""

    def __init__(self):
        self.broadcast: List[Dict[str, Any]] = []
        self.to_user: List[Any] = []

    async def broadcast_all(self, msg):
        self.broadcast.append(msg)

    async def send_to_user(self, user_id, msg):
        self.to_user.append((user_id, msg))

    def received_by(self, user_id):
        return [m for uid, m in self.to_user if uid == user_id]


@pytest.fixture
def owner_wiring(monkeypatch):
    """계좌번호 → user_id 를 «DB 없이» 실측 경로 그대로 물린다.

    `_query_rows` 만 갈아끼우므로 정규화·판정(`pick_owner`)·세션 저장·forward 는
    실제 코드가 돈다. 운영 DB 에 붙지 않도록 `SessionLocal` 도 막는다.
    """
    import app.db.database as database
    import app.ws.bridge_push_owner as owner_mod
    import app.ws.realtime as realtime

    table = {"8122798311": 11, "8199990001": 22}

    class _NullSession:
        def close(self):
            pass

    monkeypatch.setattr(database, "SessionLocal", lambda: _NullSession())
    monkeypatch.setattr(
        owner_mod, "_query_rows",
        lambda db, in_list: [(table[a], a) for a in in_list if a in table],
    )
    fake = _CountingWsManager()
    monkeypatch.setattr(realtime, "manager", fake)
    return fake


async def test_register_resolves_owner_from_account_no(relay_server, owner_wiring):
    """register 의 계좌번호로 주인이 풀려 세션에 담긴다 — 운영에서 볼 증거."""
    hub = get_relay_hub()
    stub = StubBridge(relay_server, bridge_id="pc-a", account_no="8122798311")
    stub.start()
    try:
        await stub.wait_registered()
        assert await _wait_for(lambda: hub.has_session("pc-a"))
        status = hub.get_session("pc-a").status()
        assert status["owner_user_id"] == 11
        assert status["owner_reason"] == "ok"
    finally:
        await stub.stop()


async def test_chejan_goes_to_owner_only_and_quote_still_broadcasts(
        relay_server, owner_wiring):
    """★고객이 이제 제 체결을 백엔드 소켓으로 받는다 — 시세는 종전대로 전원에게★"""
    hub = get_relay_hub()
    stub = StubBridge(relay_server, bridge_id="pc-a", account_no="8122798311")
    stub.start()
    try:
        await stub.wait_registered()
        assert await _wait_for(lambda: hub.has_session("pc-a"))

        await stub._ws.send(json.dumps(
            {"type": "chejan", "gubun": "order", "data": {"order_no": "A0001"}}))
        assert await _wait_for(lambda: owner_wiring.received_by(11))
        assert owner_wiring.received_by(11)[0]["data"]["order_no"] == "A0001"
        # 사유(私有) 값은 전체 방송으로 한 건도 나가지 않는다.
        assert owner_wiring.broadcast == []

        await stub._ws.send(json.dumps(
            {"type": "quote", "data": {"code": "005930", "price": 71200}}))
        assert await _wait_for(lambda: owner_wiring.broadcast)
        assert owner_wiring.broadcast[0]["type"] == "quote"
    finally:
        await stub.stop()


async def test_two_bridges_do_not_cross(relay_server, owner_wiring):
    """★ⓓ 두 계정을 동시에 붙여 서로의 주문번호가 상대에게 0건임을 본다★

    이 연작이 없애려는 결함이 바로 이것이다 — 내 주문번호·수량·단가가 남의 연결로
    나가던 일. 한쪽 체결이 상대 user 에게 **한 건도** 가지 않아야 한다.
    """
    hub = get_relay_hub()
    a = StubBridge(relay_server, bridge_id="pc-a", account_no="8122798311")
    b = StubBridge(relay_server, bridge_id="pc-b", account_no="8199990001")
    a.start()
    b.start()
    try:
        await a.wait_registered()
        await b.wait_registered()
        assert await _wait_for(
            lambda: hub.has_session("pc-a") and hub.has_session("pc-b"))

        await a._ws.send(json.dumps(
            {"type": "chejan", "data": {"order_no": "A0001", "qty": 10}}))
        await b._ws.send(json.dumps(
            {"type": "balance", "data": {"total": 12345678}}))
        assert await _wait_for(
            lambda: owner_wiring.received_by(11) and owner_wiring.received_by(22))

        mine = owner_wiring.received_by(11)
        theirs = owner_wiring.received_by(22)
        assert [m["data"]["order_no"] for m in mine] == ["A0001"]
        assert all("order_no" not in (m.get("data") or {}) for m in theirs)
        assert all(m["type"] != "balance" for m in mine)
        assert owner_wiring.broadcast == []
    finally:
        await a.stop()
        await b.stop()


async def test_late_ocx_login_resolves_owner_on_status(relay_server, owner_wiring):
    """★늦은 OCX 로그인★ register 때 계좌가 없어도 `status` 에서 주인이 풀린다.

    다시 풀지 않으면 그 고객은 세션이 끝날 때까지 제 체결을 못 받는다.
    """
    hub = get_relay_hub()
    stub = StubBridge(relay_server, bridge_id="pc-late",
                      connected=False, account_no="")
    stub.start()
    try:
        await stub.wait_registered()
        assert await _wait_for(lambda: hub.has_session("pc-late"))
        session = hub.get_session("pc-late")
        assert session.status()["owner_user_id"] is None
        assert session.status()["owner_reason"] == "no_account"

        await stub._ws.send(json.dumps(
            {"type": "status", "connected": True, "account_no": "8199990001"}))
        assert await _wait_for(lambda: session.info.get("owner_user_id") == 22)

        await stub._ws.send(json.dumps(
            {"type": "balance", "data": {"total": 999}}))
        assert await _wait_for(lambda: owner_wiring.received_by(22))
        assert owner_wiring.broadcast == []
    finally:
        await stub.stop()
