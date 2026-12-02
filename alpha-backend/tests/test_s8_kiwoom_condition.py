"""S8 — 키움 조건검색 WebSocket 클라이언트 테스트 (2026-07 매매 안정성 스프린트).

§11.1 확정 프로토콜(전부 단일 WS 세션, trnm: LOGIN/CNSRLST/CNSRREQ/CNSRCLR/
PING/REAL)을 mock WS(서버 역할 가짜 객체)로 전 흐름 검증:
  접속(LOGIN 인증) → 목록조회(ka10171) → 일반검색(ka10172) →
  실시간 등록+편입/이탈 push(ka10173) → 해제(ka10174) →
  ★끊김 → S7 ws_reconnect 재연결 → 실시간 조건 재등록 프레임 실전송★

절대 규칙 준수: 라이브 키움 서버 접속 없음(가짜 ws_connect 주입, 앱키 불필요).
스키마 근거: 공식 가이드 원문(openapi.kiwoom.com, apiId=ka10171~74) —
어댑터 모듈 docstring 에 필드 표 전문 기록.
"""
from __future__ import annotations

import asyncio
import json
import time
from typing import Any, Dict, List

import pytest

from app.adapters.kiwoom_condition_ws import (
    ConditionRealtimeEvent,
    KiwoomConditionError,
    KiwoomConditionNotConnected,
    KiwoomConditionWSClient,
    MOCK_WS_URL,
    _parse_change_rate,
    _parse_padded_int,
    _strip_code_prefix,
)
from app.services.ws_reconnect import BackoffPolicy

# 테스트용 초고속 백오프 (jitter 0 → 결정론)
FAST = BackoffPolicy(initial=0.01, factor=2.0, max_delay=0.03, jitter_ratio=0.0)

# ka10172 응답 data 샘플 — 공식 필드 표(모듈 docstring) 형식 그대로
SAMPLE_HIT = {
    "9001": "A005930",
    "302": "삼성전자",
    "10": "000075000",
    "25": "2",
    "11": "000001200",
    "12": "00001500",  # 공식 예시: '00001500' = +1.50%
    "13": "0012345678",
    "16": "000074000",
    "17": "000075500",
    "18": "000073800",
}


class FakeClosed(Exception):
    """가짜 WS 끊김 (recv 에서 발생 → 감독자가 세션 종료로 집계)."""


class FakeWS:
    """가짜 WebSocket 연결 — 키움 서버 역할은 FakeKiwoomServer 가 수행."""

    def __init__(self, server: "FakeKiwoomServer") -> None:
        self._server = server
        self._queue: "asyncio.Queue[Any]" = asyncio.Queue()
        self.sent: List[Dict[str, Any]] = []  # 클라이언트 → 서버 프레임 기록
        self.closed = False

    async def send(self, raw: str) -> None:
        if self.closed:
            raise FakeClosed("send on closed ws")
        frame = json.loads(raw)
        self.sent.append(frame)
        self._server.on_client_frame(self, frame)

    async def recv(self) -> str:
        item = await self._queue.get()
        if isinstance(item, Exception):
            raise item
        return item

    # 서버 → 클라이언트
    def push(self, msg: Dict[str, Any]) -> None:
        self._queue.put_nowait(json.dumps(msg))

    def drop(self) -> None:
        """서버측 끊김 시뮬레이션 — 이후 recv 가 FakeClosed."""
        self._queue.put_nowait(FakeClosed("simulated_drop"))

    def close(self) -> None:  # 클라이언트 _close_conn 이 호출(동기)
        self.closed = True
        self._queue.put_nowait(FakeClosed("closed_by_client"))


class FakeKiwoomServer:
    """키움 조건검색 WS 서버 흉내 — 공식 스키마 형식으로 응답."""

    def __init__(self) -> None:
        self.connections: List[FakeWS] = []
        self.login_ok = True
        self.conditions = [
            {"seq": "0", "name": "급등주"},
            {"seq": "1", "name": "골든크로스"},
        ]
        self.fail_seqs: set = set()  # return_code=1 로 거절할 조건식

    def make_connect(self):
        async def _connect(url: str, token: str) -> FakeWS:
            ws = FakeWS(self)
            self.connections.append(ws)
            return ws

        return _connect

    def on_client_frame(self, ws: FakeWS, frame: Dict[str, Any]) -> None:
        trnm = frame.get("trnm")
        if trnm == "LOGIN":
            if self.login_ok:
                ws.push({"trnm": "LOGIN", "return_code": 0, "return_msg": ""})
            else:
                ws.push(
                    {"trnm": "LOGIN", "return_code": 8005, "return_msg": "로그인 실패"}
                )
        elif trnm == "CNSRLST":
            ws.push(
                {
                    "trnm": "CNSRLST",
                    "return_code": 0,
                    "return_msg": "",
                    "data": [dict(c) for c in self.conditions],
                }
            )
        elif trnm == "CNSRREQ":
            seq = str(frame.get("seq", ""))
            if seq in self.fail_seqs:
                ws.push(
                    {
                        "trnm": "CNSRREQ",
                        "seq": seq,
                        "return_code": 1,
                        "return_msg": "조건검색 실패",
                    }
                )
                return
            if frame.get("search_type") == "0":  # ka10172 일반
                ws.push(
                    {
                        "trnm": "CNSRREQ",
                        "seq": seq,
                        "cont_yn": "N",
                        "next_key": "",
                        "return_code": 0,
                        "data": [dict(SAMPLE_HIT)],
                    }
                )
            else:  # ka10173 실시간 — 조회 데이터(jmcode 스냅샷)
                ws.push(
                    {
                        "trnm": "CNSRREQ",
                        "seq": seq,
                        "return_code": 0,
                        "data": [{"jmcode": "A005930"}, {"jmcode": "A000660"}],
                    }
                )
        elif trnm == "CNSRCLR":
            ws.push(
                {
                    "trnm": "CNSRCLR",
                    "seq": str(frame.get("seq", "")),
                    "return_code": 0,
                    "return_msg": "",
                }
            )
        # PING echo 는 응답하지 않음 — ws.sent 기록으로 검증

    def push_real(
        self, ws: FakeWS, seq: str, code: str = "A005930", ins: str = "I"
    ) -> None:
        """편입/이탈 push (공식 실시간 데이터 표: type/name/values, FID 841/9001/843/20/907/9081)."""
        ws.push(
            {
                "trnm": "REAL",
                "data": [
                    {
                        "type": "02",
                        "name": "조건검색",
                        "values": {
                            "841": seq,
                            "9001": code,
                            "843": ins,
                            "20": "153059",
                            "907": "2",
                            "9081": "1",
                        },
                    }
                ],
            }
        )


async def _wait_until(pred, timeout: float = 3.0, what: str = "condition") -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if pred():
            return
        await asyncio.sleep(0.01)
    raise AssertionError(f"{timeout}s 내에 충족 안 됨: {what}")


def _make_client(server: FakeKiwoomServer, **kw) -> KiwoomConditionWSClient:
    return KiwoomConditionWSClient(
        token="FAKE-TOKEN",
        is_mock=True,
        ws_connect=server.make_connect(),
        backoff=FAST,
        request_timeout=2.0,
        **kw,
    )


# ── 파서 단위 (공식 원문 형식) ───────────────────────────────────────


def test_parse_padded_int_official_format():
    assert _parse_padded_int("000075000") == 75000
    assert _parse_padded_int("-0001500") == -1500
    assert _parse_padded_int("") is None
    assert _parse_padded_int("abc") is None  # 파싱 불가 → None (임의값 조작 금지)


def test_parse_change_rate_official_example():
    # 공식 원문 예시: '00001500' = +1.50%, '-0001500' = -1.50%
    assert _parse_change_rate("00001500") == pytest.approx(1.50)
    assert _parse_change_rate("-0001500") == pytest.approx(-1.50)
    assert _parse_change_rate("") is None


def test_strip_code_prefix():
    # 접두어 A:주식 / J:ELW / Q:ETN (공식)
    assert _strip_code_prefix("A005930") == "005930"
    assert _strip_code_prefix("J123456") == "123456"
    assert _strip_code_prefix("Q654321") == "654321"
    assert _strip_code_prefix("005930") == "005930"  # 접두어 없으면 그대로


def test_realtime_event_ins_del_parsing():
    base = {"841": "1", "9001": "A005930", "20": "153059", "907": "2", "9081": "1"}
    ev_i = ConditionRealtimeEvent.from_values({**base, "843": "I"})
    assert ev_i.inserted is True and ev_i.code == "005930" and ev_i.seq == "1"
    ev_d = ConditionRealtimeEvent.from_values({**base, "843": "D"})
    assert ev_d.inserted is False
    # 공식 열거값 미확정('843') — 알 수 없는 값은 단정하지 않고 None + raw 보존 (§178)
    ev_x = ConditionRealtimeEvent.from_values({**base, "843": "X"})
    assert ev_x.inserted is None
    assert ev_x.raw_ins_del == "X"
    assert ev_x.received_at.tzinfo is not None  # tz-aware(UTC)


# ── 접속/LOGIN ──────────────────────────────────────────────────────


async def test_start_login_and_honest_status():
    server = FakeKiwoomServer()
    client = _make_client(server)
    await client.start(timeout=3.0)
    try:
        assert client.connected is True
        st = client.get_status()
        assert st["logged_in"] is True
        assert st["is_mock"] is True
        assert st["url"] == MOCK_WS_URL
        # 첫 프레임은 LOGIN 인증(토큰)
        first = server.connections[0].sent[0]
        assert first == {"trnm": "LOGIN", "token": "FAKE-TOKEN"}
    finally:
        await client.stop()
    # §178: 종료 후 연결된 척 금지
    assert client.connected is False


async def test_login_rejected_is_honest_failure():
    server = FakeKiwoomServer()
    server.login_ok = False
    # give-up 있는 감독자 — 무한 재시도 방지
    client = _make_client(server, max_consecutive_failures=2)
    with pytest.raises(KiwoomConditionError):
        await client.start(timeout=2.0)
    assert client.connected is False


async def test_request_while_not_connected_fails_honestly():
    server = FakeKiwoomServer()
    client = _make_client(server)
    with pytest.raises(KiwoomConditionNotConnected):
        await client.get_condition_list()


# ── ka10171 목록 / ka10172 일반 검색 ────────────────────────────────


async def test_condition_list_ka10171():
    server = FakeKiwoomServer()
    client = _make_client(server)
    await client.start(timeout=3.0)
    try:
        exprs = await client.get_condition_list()
        assert [(e.seq, e.name) for e in exprs] == [("0", "급등주"), ("1", "골든크로스")]
        # 요청 프레임은 trnm 만 (공식: 요청 Body 는 trnm 뿐)
        frame = [f for f in server.connections[0].sent if f.get("trnm") == "CNSRLST"][0]
        assert frame == {"trnm": "CNSRLST"}
    finally:
        await client.stop()


async def test_search_general_ka10172():
    server = FakeKiwoomServer()
    client = _make_client(server)
    await client.start(timeout=3.0)
    try:
        res = await client.search("0")
        # 요청 프레임 — 공식 필드 그대로
        frame = [f for f in server.connections[0].sent if f.get("trnm") == "CNSRREQ"][0]
        assert frame == {
            "trnm": "CNSRREQ",
            "seq": "0",
            "search_type": "0",
            "stex_tp": "K",
            "cont_yn": "N",
            "next_key": "",
        }
        assert res.seq == "0" and res.cont_yn == "N"
        hit = res.hits[0]
        assert hit.raw_code == "A005930" and hit.code == "005930"
        assert hit.name == "삼성전자"
        assert hit.price == 75000
        assert hit.change_sign == "2"  # 2:상승
        assert hit.change == 1200
        assert hit.change_rate == pytest.approx(1.50)
        assert hit.volume == 12345678
        assert hit.open_price == 74000 and hit.high == 75500 and hit.low == 73800
        assert hit.raw == SAMPLE_HIT  # 원본 정직 보존
    finally:
        await client.stop()


async def test_search_pagination_fields_passed():
    server = FakeKiwoomServer()
    client = _make_client(server)
    await client.start(timeout=3.0)
    try:
        await client.search("1", cont_yn="Y", next_key="NK123")
        frame = [f for f in server.connections[0].sent if f.get("trnm") == "CNSRREQ"][0]
        assert frame["cont_yn"] == "Y" and frame["next_key"] == "NK123"
    finally:
        await client.stop()


async def test_search_error_return_code_raises():
    server = FakeKiwoomServer()
    server.fail_seqs.add("9")
    client = _make_client(server)
    await client.start(timeout=3.0)
    try:
        with pytest.raises(KiwoomConditionError, match="return_code=1"):
            await client.search("9")
    finally:
        await client.stop()


# ── ka10173 실시간 등록 + REAL push / ka10174 해제 ──────────────────


async def test_realtime_register_snapshot_and_push_events():
    server = FakeKiwoomServer()
    client = _make_client(server)
    await client.start(timeout=3.0)
    events: List[ConditionRealtimeEvent] = []
    try:
        snap = await client.register_realtime("1", events.append)

        # 공식 주의문: 실시간 조회 전 CNSRLST 선행 필수 — 자동 선행됐는지
        ws = server.connections[0]
        trnms = [f["trnm"] for f in ws.sent]
        assert trnms.index("CNSRLST") < trnms.index("CNSRREQ")
        reg = [f for f in ws.sent if f.get("trnm") == "CNSRREQ"][0]
        assert reg == {"trnm": "CNSRREQ", "seq": "1", "search_type": "1", "stex_tp": "K"}

        # 등록 시점 스냅샷(jmcode)
        assert snap.raw_codes == ["A005930", "A000660"]
        assert snap.codes == ["005930", "000660"]

        # 편입 push → 콜백
        server.push_real(ws, "1", code="A005930", ins="I")
        await _wait_until(lambda: len(events) == 1, what="편입 push 수신")
        assert events[0].inserted is True
        assert events[0].code == "005930" and events[0].seq == "1"

        # 이탈 push
        server.push_real(ws, "1", code="A005930", ins="D")
        await _wait_until(lambda: len(events) == 2, what="이탈 push 수신")
        assert events[1].inserted is False
    finally:
        await client.stop()


async def test_unregister_ka10174_stops_callbacks():
    server = FakeKiwoomServer()
    client = _make_client(server)
    await client.start(timeout=3.0)
    events: List[ConditionRealtimeEvent] = []
    try:
        await client.register_realtime("0", events.append)
        await client.unregister_realtime("0")
        ws = server.connections[0]
        clr = [f for f in ws.sent if f.get("trnm") == "CNSRCLR"]
        assert clr == [{"trnm": "CNSRCLR", "seq": "0"}]
        assert client.get_status()["realtime_seqs"] == []

        # 해제 후 push 는 콜백으로 전달되지 않아야 함
        server.push_real(ws, "0", ins="I")
        await asyncio.sleep(0.05)
        assert events == []
    finally:
        await client.stop()


async def test_async_callback_supported():
    server = FakeKiwoomServer()
    client = _make_client(server)
    await client.start(timeout=3.0)
    got = asyncio.Event()

    async def on_event(ev: ConditionRealtimeEvent) -> None:
        got.set()

    try:
        await client.register_realtime("1", on_event)
        server.push_real(server.connections[0], "1")
        await asyncio.wait_for(got.wait(), 2.0)
    finally:
        await client.stop()


# ── PING keepalive ──────────────────────────────────────────────────


async def test_ping_is_echoed_verbatim():
    server = FakeKiwoomServer()
    client = _make_client(server)
    await client.start(timeout=3.0)
    try:
        ws = server.connections[0]
        ping = {"trnm": "PING"}
        ws.push(ping)
        await _wait_until(
            lambda: any(f == ping for f in ws.sent), what="PING echo"
        )
    finally:
        await client.stop()


# ── ★핵심★ 끊김 → 재연결 → 실시간 조건 재등록 (S7 재사용) ─────────


async def test_reconnect_resends_realtime_registration_frames():
    server = FakeKiwoomServer()
    client = _make_client(server)
    await client.start(timeout=3.0)
    events: List[ConditionRealtimeEvent] = []
    try:
        await client.register_realtime("1", events.append)
        ws1 = server.connections[0]

        # 서버측 끊김
        ws1.drop()
        await _wait_until(lambda: len(server.connections) >= 2, what="재연결")
        ws2 = server.connections[1]

        # 새 연결에서 LOGIN → ★실시간 조건 재등록 프레임 실제 전송★
        await _wait_until(
            lambda: any(
                f.get("trnm") == "CNSRREQ" and f.get("search_type") == "1"
                for f in ws2.sent
            ),
            what="재등록 CNSRREQ 프레임",
        )
        assert ws2.sent[0] == {"trnm": "LOGIN", "token": "FAKE-TOKEN"}
        re_reg = [f for f in ws2.sent if f.get("trnm") == "CNSRREQ"][0]
        assert re_reg == {
            "trnm": "CNSRREQ", "seq": "1", "search_type": "1", "stex_tp": "K",
        }

        # 재연결 후 push 도 기존 콜백으로 계속 수신
        await _wait_until(lambda: client.connected, what="세션 재가동")
        server.push_real(ws2, "1", ins="I")
        await _wait_until(lambda: len(events) == 1, what="재연결 후 push 수신")
        assert events[0].inserted is True
    finally:
        await client.stop()


async def test_pending_request_fails_honestly_on_disconnect():
    """끊김 시 대기 중 요청은 '접수 여부 불명' 정직 실패 — 가짜 성공 금지."""
    server = FakeKiwoomServer()
    client = _make_client(server)
    await client.start(timeout=3.0)
    try:
        ws = server.connections[0]

        # 응답 없는 요청 상태를 만들기 위해 서버 응답을 막는다
        server.fail_seqs  # (미사용 — 명시적 no-op)
        orig = server.on_client_frame

        def silent(ws_, frame):  # CNSRLST 에 무응답
            if frame.get("trnm") == "CNSRLST":
                return
            orig(ws_, frame)

        server.on_client_frame = silent  # type: ignore[method-assign]
        req = asyncio.create_task(client.get_condition_list())
        await asyncio.sleep(0.05)  # 요청 전송까지 대기
        ws.drop()
        with pytest.raises(KiwoomConditionError, match="DISCONNECTED"):
            await asyncio.wait_for(req, 2.0)
    finally:
        await client.stop()
