"""코인원 공개 웹소켓 주소·유휴 PING (2026-11-14 운영 실측).

예전 주소 `wss://pub-api.coinone.co.kr/ws` 는 DNS 에 없는 이름이라 운영 로그에
"No address associated with hostname" 재연결이 끝없이 쌓였다. 공식 주소는
`wss://stream.coinone.co.kr`, 서버는 마지막 PING 뒤 30분이면 연결을 끊는다.
"""
import asyncio
import json

from app.adapters import coinone_adapter as ca


def test_public_ws_url_is_official_stream_host():
    assert ca.WS_PUBLIC_URL == "wss://stream.coinone.co.kr"


def test_hub_uses_the_same_url_constant():
    from app.ws import broker_hub
    assert broker_hub.COINONE_WS_URL == ca.WS_PUBLIC_URL


def test_ping_interval_is_well_under_idle_timeout():
    assert 0 < ca.WS_PING_INTERVAL_SEC <= 30 * 60 / 2


def test_ping_message_shape():
    assert json.loads(ca.WS_PING_MSG) == {"request_type": "PING"}


class _FakeWs:
    def __init__(self):
        self.sent = []

    async def send(self, m):
        self.sent.append(m)


def test_keepalive_sends_ping_and_stops_with_block():
    ws = _FakeWs()

    async def run():
        async with ca.ws_keepalive_running(ws, interval=0.01) as task:
            await asyncio.sleep(0.05)
        await asyncio.sleep(0.03)
        return task

    task = asyncio.run(run())
    assert task.done()
    assert ws.sent and all(m == ca.WS_PING_MSG for m in ws.sent)
    n = len(ws.sent)
    assert n >= 2
