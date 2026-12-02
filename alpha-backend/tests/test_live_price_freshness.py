"""v14 명세서 3.2.2 — live_price_cache 신선도/시퀀스/헬스 테스트.

검증 대상:
- LivePrice.sequence 단조증가
- _freshness() fresh/aging/stale 분류
- get_health_summary() 카운트 정확성
- /api/live-prices/health 엔드포인트
- /api/live-prices/{symbol}/resync 엔드포인트
- get_freshness() missing/fresh/stale
"""
import os
import sys
import time

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import main  # noqa: E402
from app.services import live_price_cache as cache  # noqa: E402

client = TestClient(main.app)


@pytest.fixture(autouse=True)
def clear_cache():
    """각 테스트 전후 캐시 비우기."""
    cache.clear()
    cache._sequence_counters.clear()
    yield
    cache.clear()
    cache._sequence_counters.clear()


# ─── _freshness 분류 ──────────────────────────────────────────────


def test_freshness_fresh():
    assert cache._freshness(0.0) == "fresh"
    assert cache._freshness(2.5) == "fresh"
    assert cache._freshness(4.9) == "fresh"


def test_freshness_aging():
    assert cache._freshness(5.0) == "aging"
    assert cache._freshness(15.0) == "aging"
    assert cache._freshness(29.9) == "aging"


def test_freshness_stale():
    assert cache._freshness(30.0) == "stale"
    assert cache._freshness(60.0) == "stale"
    assert cache._freshness(3600.0) == "stale"


# ─── 시퀀스 카운터 ────────────────────────────────────────────────


def test_sequence_monotonic_increase():
    """같은 종목 연속 업데이트 시 sequence 단조증가."""
    cache.update_price("005930", 60000)
    p1 = cache.get_price("005930")
    assert p1 is not None
    assert p1.sequence == 1

    cache.update_price("005930", 60100)
    p2 = cache.get_price("005930")
    assert p2.sequence == 2

    cache.update_price("005930", 60050)
    p3 = cache.get_price("005930")
    assert p3.sequence == 3


def test_sequence_per_symbol_independent():
    """종목별 시퀀스 독립."""
    cache.update_price("005930", 60000)
    cache.update_price("000660", 130000)
    cache.update_price("005930", 60100)

    p1 = cache.get_price("005930")
    p2 = cache.get_price("000660")
    assert p1.sequence == 2
    assert p2.sequence == 1


# ─── get_freshness ────────────────────────────────────────────────


def test_get_freshness_missing():
    assert cache.get_freshness("NONEXIST") == "missing"


def test_get_freshness_fresh_just_after_update():
    cache.update_price("005930", 60000)
    assert cache.get_freshness("005930") == "fresh"


def test_get_freshness_stale_by_backdating(monkeypatch):
    """updated_at 강제 과거 → stale."""
    cache.update_price("005930", 60000)
    p = cache.get_price("005930")
    # 60초 전으로 시각 변경
    p.updated_at = time.time() - 60.0
    assert cache.get_freshness("005930") == "stale"


def test_get_freshness_aging_by_backdating():
    cache.update_price("005930", 60000)
    p = cache.get_price("005930")
    p.updated_at = time.time() - 15.0  # 15초 전
    assert cache.get_freshness("005930") == "aging"


# ─── get_health_summary ───────────────────────────────────────────


def test_health_empty():
    s = cache.get_health_summary()
    assert s["total"] == 0
    assert s["fresh"] == 0
    assert s["aging"] == 0
    assert s["stale"] == 0
    assert s["stale_symbols"] == []


def test_health_mixed():
    cache.update_price("005930", 60000)
    cache.update_price("000660", 130000)
    cache.update_price("035720", 50000)

    # 000660 → aging (10초 전), 035720 → stale (60초 전)
    cache.get_price("000660").updated_at = time.time() - 10.0
    cache.get_price("035720").updated_at = time.time() - 60.0

    s = cache.get_health_summary()
    assert s["total"] == 3
    assert s["fresh"] == 1
    assert s["aging"] == 1
    assert s["stale"] == 1
    assert "035720" in s["stale_symbols"]
    assert "000660" not in s["stale_symbols"]
    assert "005930" not in s["stale_symbols"]
    assert s["oldest_age_sec"] >= 60.0


# ─── API 엔드포인트 ───────────────────────────────────────────────


def test_health_endpoint_empty():
    r = client.get("/api/live-prices/health")
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 0


def test_health_endpoint_with_data():
    cache.update_price("005930", 60000)
    r = client.get("/api/live-prices/health")
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 1
    assert body["fresh"] == 1


def test_symbol_endpoint_returns_sequence_and_freshness():
    cache.update_price("005930", 60000, volume=10000)
    r = client.get("/api/live-prices/005930")
    assert r.status_code == 200
    body = r.json()
    assert body["symbol"] == "005930"
    assert body["price"] == 60000
    assert body["sequence"] == 1
    assert body["freshness"] == "fresh"
    assert "age_seconds" in body


def test_symbol_endpoint_404():
    r = client.get("/api/live-prices/NONEXIST")
    assert r.status_code == 404


def test_resync_endpoint_returns_freshness():
    """resync 호출이 freshness 정보 포함하는지 (KIS WS 실패해도 응답은 성공)."""
    cache.update_price("005930", 60000)
    r = client.post("/api/live-prices/005930/resync")
    assert r.status_code == 200
    body = r.json()
    assert body["symbol"] == "005930"
    assert "ok" in body
    assert body["freshness"] in ("fresh", "aging", "stale", "missing")


def test_resync_for_missing_symbol():
    """캐시에 없는 종목 resync — missing 표시."""
    r = client.post("/api/live-prices/UNKNOWN/resync")
    assert r.status_code == 200
    assert r.json()["freshness"] == "missing"


def test_resync_requires_admin_auth():
    """무인증 호출은 거부된다(Q-188) — KIS WS 재구독 남용 방지.

    테스트명이 `_auth` 로 끝나 conftest 의 전역 인증 override 가 적용되지
    않는다(real_auth 힌트) — 실제 get_current_admin 의존성이 그대로 걸린다.
    """
    r = client.post("/api/live-prices/005930/resync")
    assert r.status_code in (401, 403), r.text


# ─── v14 polish — 자동 복구 cron ──────────────────────────────────


def test_recovery_stats_initial_state():
    from app.services.live_price_cache import get_recovery_stats
    s = get_recovery_stats()
    assert "ticks" in s
    assert "total_resync_attempts" in s
    assert "total_resync_successes" in s


def test_run_stale_recovery_loop_one_tick(monkeypatch):
    """1 tick 만 실행 시 — stale 종목 발견 + resync 시도 + 통계 갱신."""
    import asyncio
    import time as _t

    # 캐시에 stale 종목 직접 등록
    cache.update_price("005930", 60000)
    cache.get_price("005930").updated_at = _t.time() - 60.0

    # request_resync 를 mock — 항상 True 반환
    monkeypatch.setattr(cache, "request_resync", lambda sym: True)

    # 짧은 interval 로 task 띄우고 즉시 cancel
    async def run_once():
        task = asyncio.create_task(cache.run_stale_recovery_loop(interval_sec=0.1))
        await asyncio.sleep(0.3)  # 최소 1~2 tick
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass

    asyncio.run(run_once())

    stats = cache.get_recovery_stats()
    assert stats["ticks"] >= 1
    # 1번 이상 stale 발견 + resync 시도
    assert stats["total_resync_attempts"] >= 1
    assert stats["total_resync_successes"] >= 1


def test_run_stale_recovery_loop_no_stale(monkeypatch):
    """stale 종목 0개 — tick 만 증가, resync 호출 안 함."""
    import asyncio

    # 캐시에 fresh 종목만
    cache.update_price("005930", 60000)

    # resync 호출 추적
    calls: list = []
    monkeypatch.setattr(cache, "request_resync", lambda sym: (calls.append(sym), True)[1])

    initial = cache.get_recovery_stats()["total_resync_attempts"]

    async def run_once():
        task = asyncio.create_task(cache.run_stale_recovery_loop(interval_sec=0.1))
        await asyncio.sleep(0.25)
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass

    asyncio.run(run_once())

    stats = cache.get_recovery_stats()
    assert stats["ticks"] >= 1
    assert stats["total_resync_attempts"] == initial  # 변화 없음
    assert calls == []  # resync 호출 0건
