"""AI 스캐너 — FDR 동시성 상한·전체 타임아웃 (2026-10-28 운영 멎음 조사)."""
import asyncio

from app.ai import signal_scanner as sc


def test_constants():
    assert 1 <= sc.STOCK_SCAN_CONCURRENCY <= 8
    assert 20 <= sc.SCAN_TIMEOUT_SEC <= 120


def test_stock_scan_is_bounded(monkeypatch):
    peak = {"now": 0, "max": 0}
    def fake_sync(code, name):
        import time
        peak["now"] += 1; peak["max"] = max(peak["max"], peak["now"])
        time.sleep(0.05)
        peak["now"] -= 1
        return {"code": code, "name": name, "score": 0.1, "action": "WATCH"}
    monkeypatch.setattr(sc, "_scan_stock_sync", fake_sync)
    monkeypatch.setattr(sc, "STOCK_UNIVERSE", [(f"{i:06d}", f"s{i}") for i in range(12)])
    monkeypatch.setattr(sc, "STOCK_UNIVERSE_SIZE", 12)
    monkeypatch.setattr(sc, "_stock_scan_sema", None)
    out = asyncio.run(sc._scan_all_stocks())
    assert len(out) == 12
    assert peak["max"] <= sc.STOCK_SCAN_CONCURRENCY


def test_scan_timeout_returns_cache_or_raises(monkeypatch):
    async def slow():
        await asyncio.sleep(5)
        return []
    monkeypatch.setattr(sc, "_scan_all_coins", slow)
    monkeypatch.setattr(sc, "_scan_all_stocks", slow)
    monkeypatch.setattr(sc, "SCAN_TIMEOUT_SEC", 0.05)
    monkeypatch.setattr(sc, "_cache", {"data": None, "ts": 0})
    try:
        asyncio.run(sc.scan(force=True))
        raise AssertionError("타임아웃이 올라와야 한다")
    except asyncio.TimeoutError:
        pass
    cached = {"items": [], "total": 0}
    monkeypatch.setattr(sc, "_cache", {"data": cached, "ts": 0})
    assert asyncio.run(sc.scan(force=True)) is cached
