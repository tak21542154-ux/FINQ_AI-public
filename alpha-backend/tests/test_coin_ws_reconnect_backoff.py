"""코인 WS upstream 재연결 백오프 (test_coin_ws_reconnect_backoff.py)

배경: `broker_hub.py`의 `_upbit_ws_loop`/`_bithumb_ws_loop`/`_coinone_ws_loop`가
연결 실패 시 지터 없는 고정 5초로 무한 재시도했다(2026-11-06 · 컨설턴트 피드백
③ "재연결 로직 부재" 점검 중 발견). `global_futures_hub.py`가 이미 쓰는
`ws_reconnect.BackoffPolicy`를 재사용해 지수 백오프 + jitter로 바꿨다.

이 테스트는 upstream `websockets.connect`가 계속 실패할 때:
1. 연속 실패 횟수가 `CoinRealtimeManager._fail_count`에 쌓이는지
2. 재시도 대기 시간이 매번 길어지다 상한(60초)에서 캡되는지
3. 연결이 성공하면 실패 카운터가 0으로 리셋되는지
를 확인한다. 실제 네트워크는 모킹한다 — 코인원/업비트/빗썸 서버에 진짜로 붙지 않는다.
"""

import asyncio
import pytest
from unittest.mock import AsyncMock, patch

from app.ws.broker_hub import CoinRealtimeManager, _KR_COIN_BACKOFF


class _StopLoop(Exception):
    """테스트에서 무한루프를 끝내는 전용 신호 — asyncio.CancelledError 와 혼동되지 않게."""


@pytest.mark.asyncio
async def test_upbit_loop_backoff_increases_then_caps():
    manager = CoinRealtimeManager()
    manager.coin_subscriptions["KRW-BTC"] = [object()]  # 구독자 있어야 루프가 진짜 연결을 시도한다

    sleep_delays: list[float] = []

    async def fake_sleep(delay):
        sleep_delays.append(delay)
        if len(sleep_delays) >= 4:
            raise _StopLoop()

    with patch("websockets.connect", side_effect=ConnectionRefusedError("boom")), \
         patch("asyncio.sleep", new=fake_sleep):
        with pytest.raises(_StopLoop):
            await manager._upbit_ws_loop("KRW-BTC")

    assert manager._fail_count["upbit:KRW-BTC"] == 4
    # 매 실패마다 대기가 늘어난다(지터 범위 안에서도 평균적으로 증가 추세) —
    # 상한(60초)은 넘지 않는다.
    assert all(0 <= d <= 60.0 for d in sleep_delays)
    assert sleep_delays[0] < sleep_delays[-1] or sleep_delays[-1] == 60.0


@pytest.mark.asyncio
async def test_fail_count_resets_on_successful_connect():
    manager = CoinRealtimeManager()
    manager._fail_count["bithumb:KRW-ETH"] = 3  # 지난 장애가 남아 있던 상태를 흉내낸다
    manager.coin_subscriptions["KRW-ETH"] = [object()]

    class _FakeUpstream:
        async def send(self, *_a, **_kw):
            return None

        def __aiter__(self):
            return self

        async def __anext__(self):
            raise StopAsyncIteration  # 메시지 없이 바로 스트림 종료 → 바깥 while True 가 재시도

    class _FakeConnectCtx:
        async def __aenter__(self):
            return _FakeUpstream()

        async def __aexit__(self, *exc):
            return False

    call_count = 0

    def fake_connect(*_a, **_kw):
        nonlocal call_count
        call_count += 1
        if call_count >= 2:
            # 기존 `except asyncio.CancelledError: break` 경로로 루프를 정상 종료시킨다
            # (일반 Exception 이면 재연결 실패로 집계돼 리셋 확인이 안 된다).
            raise asyncio.CancelledError()
        return _FakeConnectCtx()

    with patch("websockets.connect", side_effect=fake_connect):
        await manager._bithumb_ws_loop("KRW-ETH")  # break 로 정상 반환 — 예외 없음

    # 연결 성공(첫 바퀴)이 끝난 뒤 실패 카운터가 0으로 리셋됐다.
    assert manager._fail_count["bithumb:KRW-ETH"] == 0


def test_kr_coin_backoff_policy_shape():
    """정책 자체 — 2초 시작, 60초 상한. 바이낸스(해외)만큼 느슨하지 않아야 한다
    (국내 거래소는 네트워크 차단 전례가 없다 — global_futures_hub.py 의 바이낸스
    300초 상한과 다르게, 여기는 60초로 짧게 둔다)."""
    assert _KR_COIN_BACKOFF.initial == 2.0
    assert _KR_COIN_BACKOFF.max_delay == 60.0
    assert _KR_COIN_BACKOFF.delay(1) <= 60.0
    # 연속 실패가 커질수록 상한에 수렴한다
    assert _KR_COIN_BACKOFF.delay(20) == pytest.approx(60.0, rel=0.31)
