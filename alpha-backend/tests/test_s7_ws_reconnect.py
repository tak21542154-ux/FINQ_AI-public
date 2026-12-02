"""S7 — WS 재연결 공용 유틸 테스트 (2026-07 매매 안정성 스프린트).

python-kis 패턴(09 문서 §1·§4, 확인 3-0) 검증:
  끊김 감지 → 지수 백오프+jitter 재연결 → 끊기기 전 구독 목록 자동 재등록.
mock WS(가짜 connect 가 N회 실패 후 성공)로 끊김→재연결→재구독 흐름을 실측.

§178: 연결 상태 정직 노출(끊김 은폐 금지) 검증 포함.
"""
from __future__ import annotations

import asyncio
import time

import pytest

from app.services.ws_reconnect import BackoffPolicy, ReconnectingWSClient

# 테스트용 초고속 백오프 (jitter 0 → 결정론)
FAST = BackoffPolicy(initial=0.01, factor=2.0, max_delay=0.03, jitter_ratio=0.0)


# ── BackoffPolicy ───────────────────────────────────────────────────


def test_backoff_deterministic_without_jitter():
    p = BackoffPolicy(initial=1.0, factor=2.0, max_delay=30.0, jitter_ratio=0.0)
    assert p.delay(1) == 1.0
    assert p.delay(2) == 2.0
    assert p.delay(3) == 4.0
    # 상한 캡 — 무한 증가 방지
    assert p.delay(10) == 30.0
    assert p.delay(1000) == 30.0


def test_backoff_jitter_bounded_by_max_delay():
    p = BackoffPolicy(initial=1.0, factor=2.0, max_delay=30.0, jitter_ratio=0.3)
    for attempt in range(1, 60):
        d = p.delay(attempt)
        assert 0.0 <= d <= 30.0, f"attempt={attempt} delay={d} 상한 초과"


def test_backoff_jitter_varies():
    p = BackoffPolicy(initial=4.0, factor=2.0, max_delay=30.0, jitter_ratio=0.3)
    samples = {p.delay(2) for _ in range(30)}
    assert len(samples) > 1, "jitter 가 적용되지 않음"


# ── 끊김 → 재연결 → 재구독 (mock WS) ────────────────────────────────


async def test_connect_fails_n_times_then_succeeds():
    """가짜 connect 가 2회 실패 후 성공 — 백오프 재연결로 결국 연결돼야 한다."""
    attempts = {"n": 0}
    connected_evt = asyncio.Event()
    release = asyncio.Event()

    async def connect():
        attempts["n"] += 1
        if attempts["n"] <= 2:
            raise ConnectionError("mock connect fail")
        return object()

    async def session(conn):
        connected_evt.set()
        await release.wait()
        return "released"

    client = ReconnectingWSClient(
        name="t-nfail", connect=connect, run_session=session, backoff=FAST,
    )
    task = asyncio.create_task(client.run())
    await asyncio.wait_for(connected_evt.wait(), 3)

    assert attempts["n"] == 3
    assert client.connected is True
    st = client.get_status()
    assert st["consecutive_failures"] == 0  # 성공 시 리셋
    assert st["connect_count"] == 1
    assert st["reconnect_count"] >= 2  # 실패 2회만큼 백오프 대기

    await client.shutdown()
    release.set()
    await asyncio.wait_for(task, 3)
    assert client.connected is False  # 종료 후 연결된 척 금지 (§178)


async def test_resubscribe_restores_pre_disconnect_subscriptions():
    """★핵심★ 끊기기 전 구독 목록이 재연결 시 자동 재등록되는지."""
    resub_calls: list[set] = []
    reconnected = asyncio.Event()
    release = asyncio.Event()
    session_no = {"n": 0}

    async def connect():
        return object()

    async def resubscribe(conn, subs):
        resub_calls.append(set(subs.keys()))

    async def session(conn):
        session_no["n"] += 1
        if session_no["n"] == 1:
            client.subscribe("000660")  # 연결 유지 중 구독 추가
            return "simulated_drop"     # 끊김 시뮬레이션
        reconnected.set()
        await release.wait()
        return "end"

    client = ReconnectingWSClient(
        name="t-resub", connect=connect, run_session=session,
        resubscribe=resubscribe, backoff=FAST,
    )
    client.subscribe("005930")  # 최초 연결 전 구독

    task = asyncio.create_task(client.run())
    await asyncio.wait_for(reconnected.wait(), 3)

    # 1차 연결: 사전 구독 1건 복원 / 2차(재연결): 끊기기 전 2건 전부 재등록
    assert resub_calls[0] == {"005930"}
    assert resub_calls[1] == {"005930", "000660"}
    st = client.get_status()
    assert st["connect_count"] == 2
    assert st["last_disconnect_reason"] == "simulated_drop"

    await client.shutdown()
    release.set()
    await asyncio.wait_for(task, 3)


async def test_session_error_reported_honestly():
    """세션 예외 = 끊김 — 사유를 상태에 정직하게 남기고 재연결한다 (§178)."""
    first = {"done": False}
    back_up = asyncio.Event()
    release = asyncio.Event()

    async def connect():
        return object()

    async def session(conn):
        if not first["done"]:
            first["done"] = True
            raise RuntimeError("socket exploded")
        back_up.set()
        await release.wait()
        return None

    client = ReconnectingWSClient(
        name="t-honest", connect=connect, run_session=session, backoff=FAST,
    )
    task = asyncio.create_task(client.run())
    await asyncio.wait_for(back_up.wait(), 3)

    st = client.get_status()
    reason = st["last_disconnect_reason"] or ""
    assert "session_error" in reason and "socket exploded" in reason
    assert st["last_disconnect_at"] is not None

    await client.shutdown()
    release.set()
    await asyncio.wait_for(task, 3)


async def test_shutdown_wakes_backoff_wait():
    """긴 백오프 대기 중이라도 shutdown() 이 즉시 깨워 종료한다 (취소 지원)."""

    async def connect():
        raise ConnectionError("always down")

    async def session(conn):
        return None

    client = ReconnectingWSClient(
        name="t-shutdown", connect=connect, run_session=session,
        backoff=BackoffPolicy(initial=30.0, factor=2.0, max_delay=30.0, jitter_ratio=0.0),
    )
    task = asyncio.create_task(client.run())
    for _ in range(200):  # 첫 실패 → 백오프 대기 진입까지 폴링
        if client.get_status()["consecutive_failures"] >= 1:
            break
        await asyncio.sleep(0.01)

    t0 = time.monotonic()
    await client.shutdown()
    await asyncio.wait_for(task, 3)
    assert time.monotonic() - t0 < 2.0  # 30초 대기 없이 즉시 종료

    st = client.get_status()
    assert st["shutdown"] is True
    assert st["connected"] is False
    assert st["last_error"]  # 실패 사유 정직 보존


async def test_give_up_after_max_consecutive_failures():
    """무한루프 방지 — 연속 실패 상한 도달 시 give-up 하고 상태에 정직 표기."""

    async def connect():
        raise ConnectionError("always down")

    async def session(conn):
        return None

    client = ReconnectingWSClient(
        name="t-giveup", connect=connect, run_session=session,
        backoff=FAST, max_consecutive_failures=3,
    )
    await asyncio.wait_for(client.run(), 3)  # 스스로 종료해야 함

    st = client.get_status()
    assert st["gave_up"] is True
    assert st["connected"] is False
    assert st["consecutive_failures"] == 3


async def test_resubscribe_failure_counts_as_failure_and_retries():
    """재구독 실패도 연결 실패로 집계 — 성공한 척 금지 (§178)."""
    resub_fail_once = {"done": False}
    ok = asyncio.Event()
    release = asyncio.Event()

    async def connect():
        return object()

    async def resubscribe(conn, subs):
        if not resub_fail_once["done"]:
            resub_fail_once["done"] = True
            raise RuntimeError("resub fail")

    async def session(conn):
        ok.set()
        await release.wait()
        return None

    client = ReconnectingWSClient(
        name="t-resubfail", connect=connect, run_session=session,
        resubscribe=resubscribe, backoff=FAST,
    )
    client.subscribe("005930")
    task = asyncio.create_task(client.run())
    await asyncio.wait_for(ok.wait(), 3)

    st = client.get_status()
    assert st["connect_count"] == 1  # 재구독 실패한 1차는 '연결 성공' 으로 안 침
    assert client.connected is True

    await client.shutdown()
    release.set()
    await asyncio.wait_for(task, 3)


def test_unsubscribe_removed_from_snapshot():
    async def noop_connect():
        return object()

    async def noop_session(conn):
        return None

    client = ReconnectingWSClient(
        name="t-unsub", connect=noop_connect, run_session=noop_session,
    )
    client.subscribe("005930")
    client.subscribe("000660", payload={"tr": "H0STCNT0"})
    client.unsubscribe("005930")
    assert client.subscription_keys() == {"000660"}
    assert client.subscriptions_snapshot()["000660"] == {"tr": "H0STCNT0"}


# ── 적용 1호: realtime_quote_streamer 회귀 ──────────────────────────


def test_streamer_public_interface_preserved():
    """기존 공개 인터페이스 불변: add/get_subscriptions, bridge live, DEFAULT_CODES."""
    import app.services.realtime_quote_streamer as rqs

    # 기본 종목이 구독 진실원장(레지스트리)에 들어있음
    assert rqs.DEFAULT_CODES <= rqs.get_subscriptions()

    # 유효 코드만 추가 (기존 검증 로직 유지)
    rqs.add_subscription(" 123456 ")
    assert "123456" in rqs.get_subscriptions()
    before = rqs.get_subscriptions()
    rqs.add_subscription("12ab56")
    rqs.add_subscription("12345")
    rqs.add_subscription("")
    assert rqs.get_subscriptions() == before

    # bridge live 마킹 → 해당 종목 폴링 skip 판정
    rqs.mark_bridge_live("005930")
    assert rqs.is_bridge_live("005930") is True
    assert rqs.is_bridge_live("999999") is False


def test_streamer_status_exposed_honestly():
    """§178 — 스트리머 연결 상태 정직 노출 필드."""
    import app.services.realtime_quote_streamer as rqs

    st = rqs.get_streamer_status()
    for key in ("connected", "last_error", "reconnect_count", "last_disconnect_reason"):
        assert key in st
    assert isinstance(st["connected"], bool)


async def test_streamer_session_broadcasts_quotes(monkeypatch):
    """스트리머 e2e(mock): 장중 상태에서 quote/market_status broadcast — 기존 흐름 회귀 0."""
    import app.services.realtime_quote_streamer as rqs
    from app.ws.realtime import manager as ws_manager

    got_quote = asyncio.Event()
    messages: list[dict] = []

    async def fake_broadcast(msg):
        messages.append(msg)
        if msg.get("type") == "quote":
            got_quote.set()

    polled_codes: list[set] = []

    async def fake_fetch(client, codes):
        polled_codes.append(set(codes))
        return [{
            "code": "005930", "name": "삼성전자", "price": 70000, "change": 100,
            "changeRate": 0.14, "volume": 1000,
            "open": 69900, "high": 70100, "low": 69800, "prev": 69900,
        }]

    monkeypatch.setattr(ws_manager, "broadcast_all", fake_broadcast)
    # `_kr_market_state` 는 (state, is_open, reason) 3-튜플이다 — 사유는 휴장/수능일에만 붙는다.
    monkeypatch.setattr(rqs, "_kr_market_state", lambda *_a, **_k: ("regular", True, None))
    monkeypatch.setattr(rqs, "_fetch_naver_quote", fake_fetch)
    # 다른 테스트의 mark_bridge_live 잔재 제거 — bridge live 종목은 폴링에서 빠지는 게 정상 동작
    monkeypatch.setattr(rqs, "_bridge_live", {})

    task = asyncio.create_task(rqs.run_realtime_streamer())
    try:
        await asyncio.wait_for(got_quote.wait(), 5)
        assert rqs.streamer_client.connected is True  # 가동 중 상태 정직 표기
        quote = next(m for m in messages if m.get("type") == "quote")
        assert quote["code"] == "005930"
        assert quote["source"] == "naver"
        assert quote["marketState"] == "regular"
        assert any(m.get("type") == "market_status" for m in messages)
        # DEFAULT_CODES 구독이 레지스트리 경유로 폴링에 반영됨
        assert polled_codes and "005930" in polled_codes[0]
    finally:
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task

    # 취소(끊김) 후 연결된 척 금지 (§178)
    assert rqs.streamer_client.connected is False
