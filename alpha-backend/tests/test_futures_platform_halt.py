"""코인 선물 경로의 플랫폼 긴급정지 (WO-K1 / Q-172, 2026-10-28).

정지 확인이 없던 두 곳:
  · `POST /api/futures/order` (수동 선물 주문) → 정지 시 503, 어댑터 호출 0회.
  · 선물 전략 러너의 신규 진입(`_open_position`) → 정지 시 진입 건너뜀, 주문 0회.
청산(`_close_position`)은 막지 않는다 — 정지 중 청산 허용 여부는 토니 결정(B-14).
"""
import asyncio
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.engine.futures_strategy_engine import (
    FuturesStrategyConfig, FuturesStrategyRunner, Side,
)
from main import app

client = TestClient(app)

_HALT = "app.services.platform_halt.is_halted_for"


def test_route_returns_503_and_never_touches_adapter_when_halted():
    adapter = AsyncMock()
    with patch(_HALT, return_value=(True, "긴급정지(코인 선물) — 점검")), \
         patch("app.api.routes.futures._get_adapter", return_value=adapter):
        r = client.post("/api/futures/order", json={"side": "buy", "amount": 0.01, "price": 50000})
    assert r.status_code == 503, r.text
    assert "긴급정지" in r.json()["detail"]
    adapter.create_order.assert_not_called()
    adapter.set_leverage.assert_not_called()


def test_route_fails_closed_when_halt_unreadable():
    adapter = AsyncMock()
    with patch(_HALT, side_effect=RuntimeError("db down")), \
         patch("app.api.routes.futures._get_adapter", return_value=adapter):
        r = client.post("/api/futures/order", json={"side": "buy", "amount": 0.01, "price": 50000})
    assert r.status_code == 503
    adapter.create_order.assert_not_called()


def test_route_passes_through_when_not_halted():
    adapter = AsyncMock()
    adapter.create_order.return_value = {"id": "1", "status": "open"}
    with patch(_HALT, return_value=(False, "")), \
         patch("app.api.routes.futures._get_adapter", return_value=adapter), \
         patch("app.api.routes.futures.reject_mock_write", lambda r: None):
        r = client.post("/api/futures/order", json={"side": "buy", "amount": 0.01, "price": 50000})
    assert r.status_code == 200, r.text
    adapter.create_order.assert_awaited_once()


def _runner(dry_run=False):
    adapter = AsyncMock()
    cfg = FuturesStrategyConfig(dry_run=dry_run, live_consent=True, user_id=1)
    return FuturesStrategyRunner(cfg, adapter=adapter), adapter


def test_engine_skips_new_entry_when_halted():
    runner, adapter = _runner()
    with patch(_HALT, return_value=(True, "긴급정지(전체 자산군)")):
        asyncio.run(runner._open_position(50000.0, Side.LONG))
    adapter.futures_order.assert_not_called()
    assert runner.position is None


def test_engine_fails_closed_when_halt_unreadable():
    runner, adapter = _runner()
    with patch(_HALT, side_effect=RuntimeError("db down")):
        asyncio.run(runner._open_position(50000.0, Side.SHORT))
    adapter.futures_order.assert_not_called()
    assert runner.position is None


def test_engine_opens_when_not_halted():
    runner, adapter = _runner()
    with patch(_HALT, return_value=(False, "")):
        asyncio.run(runner._open_position(50000.0, Side.LONG))
    adapter.futures_order.assert_awaited_once()
    assert runner.position is not None


def test_dry_run_is_not_gated():
    runner, adapter = _runner(dry_run=True)
    with patch(_HALT, side_effect=AssertionError("dry-run 은 정지 조회를 하지 않는다")):
        asyncio.run(runner._open_position(50000.0, Side.LONG))
    assert runner.position is not None
