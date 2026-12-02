"""주문 타임아웃 = «접수 여부 불명» — 재주문 금지 (WO-B2, 2026-10-28).

★왜★ KIS `ReadTimeout`·업비트 예외가 `failed/rejected` 로 적혀 예약매매가 다음 주기에
같은 주문을 다시 냈다(최대 3회). 증권사에는 이미 접수됐을 수 있는 주문이다.
"""
import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest

from app.services.order_ambiguity import (
    AMBIGUOUS_MARK,
    AMBIGUOUS_ORDER_MESSAGE,
    is_ambiguous_network_error,
)


def _req():
    return httpx.Request("POST", "https://example.invalid/orders")


# ── 판정 한 벌 ────────────────────────────────────────────────────────────

@pytest.mark.parametrize("exc", [
    httpx.ReadTimeout("t", request=_req()),
    httpx.WriteTimeout("t", request=_req()),
    httpx.ReadError("r", request=_req()),
    httpx.RemoteProtocolError("server disconnected", request=_req()),
    RuntimeError("… 주문 접수 여부 불명 …"),
])
def test_reached_server_maybe_is_ambiguous(exc):
    assert is_ambiguous_network_error(exc) is True


@pytest.mark.parametrize("exc", [
    httpx.ConnectTimeout("c", request=_req()),
    httpx.ConnectError("c", request=_req()),
    httpx.PoolTimeout("p", request=_req()),
    ValueError("잔고 부족"),
])
def test_never_sent_is_not_ambiguous(exc):
    assert is_ambiguous_network_error(exc) is False


def test_message_carries_the_mark_the_engine_reads():
    assert AMBIGUOUS_MARK in AMBIGUOUS_ORDER_MESSAGE


# ── KIS `_send_order` ─────────────────────────────────────────────────────

def test_hantu_read_timeout_returns_disconnected_marker(monkeypatch):
    from app.adapters.hantu_broker import HantuBroker

    b = HantuBroker(is_mock=True)
    calls = {"n": 0}

    async def _post(*a, **k):
        calls["n"] += 1
        raise httpx.ReadTimeout("timed out", request=_req())

    monkeypatch.setattr(b.client, "post", _post)
    monkeypatch.setattr(b, "_order_headers", AsyncMock(return_value={}))
    data = asyncio.run(b._send_order("/x", "TR", {}))
    assert data["rt_cd"] == "1"
    assert data["msg_cd"] == "DISCONNECTED"
    assert AMBIGUOUS_MARK in data["msg1"]
    assert calls["n"] == 1, "불명 응답은 재전송하지 않는다"


def test_hantu_connect_error_still_raises(monkeypatch):
    """연결 자체가 안 된 것은 보내지지 않았음이 확실 — 종전대로 예외(→ failed, 재시도 허용)."""
    from app.adapters.hantu_broker import HantuBroker

    b = HantuBroker(is_mock=True)

    async def _post(*a, **k):
        raise httpx.ConnectError("refused", request=_req())

    monkeypatch.setattr(b.client, "post", _post)
    monkeypatch.setattr(b, "_order_headers", AsyncMock(return_value={}))
    with pytest.raises(httpx.ConnectError):
        asyncio.run(b._send_order("/x", "TR", {}))


# ── 코인 어댑터 ───────────────────────────────────────────────────────────

@pytest.mark.parametrize("modname,cls", [
    ("app.adapters.upbit_adapter", "UpbitAdapter"),
])
def test_crypto_timeout_is_ambiguous_message(monkeypatch, modname, cls):
    import importlib
    mod = importlib.import_module(modname)
    a = getattr(mod, cls)()

    async def _post(*args, **kwargs):
        raise httpx.ReadTimeout("timed out", request=_req())

    monkeypatch.setattr(a, "_post", _post)
    res = asyncio.run(a._place_order({"market": "KRW-BTC", "side": "bid"}))
    assert res.success is False
    assert res.message == AMBIGUOUS_ORDER_MESSAGE


def test_crypto_connect_error_is_plain_failure(monkeypatch):
    from app.adapters.upbit_adapter import UpbitAdapter
    a = UpbitAdapter()

    async def _post(*args, **kwargs):
        raise httpx.ConnectError("refused", request=_req())

    monkeypatch.setattr(a, "_post", _post)
    res = asyncio.run(a._place_order({"market": "KRW-BTC", "side": "bid"}))
    assert res.success is False
    assert AMBIGUOUS_MARK not in res.message


# ── 엔진: 예외 경로가 submitting 을 유지한다 ──────────────────────────────

def test_engine_treats_read_timeout_exception_as_ambiguous():
    from app.engine import scheduled_strategy_engine as eng
    assert eng._is_ambiguous_network_error(httpx.ReadTimeout("t", request=_req())) is True
    assert eng._is_ambiguous_network_error(ValueError("x")) is False
    # 어댑터가 돌려주는 결과도 같은 글자로 읽힌다
    assert eng._is_disconnect_result(SimpleNamespace(message=AMBIGUOUS_ORDER_MESSAGE)) is True
    assert eng._is_disconnect_result({"msg_cd": "DISCONNECTED"}) is True


def test_finalize_execution_keeps_submitting_on_timeout(monkeypatch):
    """`_finalize_execution(error=ReadTimeout)` → status 는 submitting 그대로, 메모만 남는다."""
    from app.engine import scheduled_strategy_engine as eng

    row = SimpleNamespace(status="submitting", error_message=None, strategy_id=1,
                          broker_order_no=None, updated_at=None)

    class _Q:
        def __init__(self, r): self.r = r
        def filter(self, *a, **k): return self
        def first(self): return self.r

    class _DB:
        def __init__(self, r): self.r = r
        def query(self, *a, **k): return _Q(self.r)
        def commit(self): pass
        def close(self): pass

    monkeypatch.setattr(eng, "SessionLocal", lambda: _DB(row))
    monkeypatch.setattr(eng, "_apply_circuit_breaker", lambda *a, **k: None)
    monkeypatch.setattr(eng, "_spawn_fill_poll", lambda *a, **k: None)

    eng._finalize_execution(42, error=httpx.ReadTimeout("t", request=_req()))
    assert row.status == "submitting"
    assert "AMBIGUOUS_TIMEOUT" in row.error_message

    row2 = SimpleNamespace(status="submitting", error_message=None, strategy_id=1,
                           broker_order_no=None, updated_at=None)
    monkeypatch.setattr(eng, "SessionLocal", lambda: _DB(row2))
    eng._finalize_execution(43, error=httpx.ConnectError("c", request=_req()))
    assert row2.status == "failed"
