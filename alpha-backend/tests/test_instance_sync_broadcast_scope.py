"""잔고 스냅샷(`instance_sync`)은 **그 계좌 주인에게만** 간다 (2026-09-30).

★무엇이 나가고 있었나(소스로 셌다 · 추측 0건)★
  `instance_sync_engine._broadcast_snapshot` 은 `ws_manager.broadcast_all` 이었다.
  그 스냅샷에는 `holdings`(종목코드·종목명·수량·평균단가·현재가·평가금액·평가손익)와
  총자산·손익률이 들어 있고, 루프는 인스턴스마다 1~3초에 한 번 돈다. 즉 **한 고객의
  보유 종목이 접속한 모든 소켓으로 초당 여러 번 나갔다.**
  폰의 주 소켓(`alpha-mobile/src/services/websocket.ts`)은 토큰을 한 글자도 싣지 않고
  맺었으므로, 그 「모든 소켓」에는 **로그인하지 않은 연결까지** 들어 있었다.

★이 저장소가 같은 값에 대해 이미 정한 규칙이다★ `app/ws/realtime.py` 의
  `send_execution_to_owner` 주석 :: 「여기서 `broadcast_all` 을 쓰면 한 사람의
  주문번호·종목·수량·단가가 [남에게도] 간다」. 잔고 스냅샷은 같은 등급의 값이다.
"""
from __future__ import annotations

import pytest

from app.services import instance_sync_engine as engine


class _SpyManager:
    def __init__(self) -> None:
        self.to_user: list[tuple[int, dict]] = []
        self.to_all: list[dict] = []

    async def send_to_user(self, user_id: int, message: dict) -> None:
        self.to_user.append((user_id, message))

    async def broadcast_all(self, message: dict) -> None:
        self.to_all.append(message)


@pytest.fixture()
def spy(monkeypatch):
    import app.ws.realtime as realtime
    m = _SpyManager()
    monkeypatch.setattr(realtime, "manager", m)
    return m


_SNAP = {"instance_id": 11, "asset": 1_000_000.0,
         "holdings": [{"code": "005930", "name": "삼성전자", "qty": 3}], "ts": 1.0}


@pytest.mark.asyncio
async def test_snapshot_goes_only_to_the_owner(spy):
    await engine._broadcast_snapshot(_SNAP, 42)
    assert spy.to_user == [(42, {"type": "instance_sync", "data": _SNAP})]
    # ★전체 방송은 한 건도 없어야 한다★ 이것이 고친 결함 그 자체다.
    assert spy.to_all == []


@pytest.mark.asyncio
async def test_unknown_owner_sends_to_nobody(spy):
    """주인을 모르면 «전체 방송으로 되돌리지» 않는다 — 그러면 고친 것이 없다(§178)."""
    await engine._broadcast_snapshot(_SNAP, None)
    assert spy.to_user == []
    assert spy.to_all == []


@pytest.mark.asyncio
async def test_send_failure_is_swallowed(spy, monkeypatch):
    """전송이 터져도 sync 루프를 멈추지 않는다(종전과 같은 잣대)."""
    async def _boom(*_a, **_k):
        raise RuntimeError("소켓 없음")
    monkeypatch.setattr(spy, "send_to_user", _boom)
    await engine._broadcast_snapshot(_SNAP, 42)   # 예외가 새어 나오지 않는다


def test_due_pairs_keep_instance_and_owner_together(monkeypatch):
    """짝이 어긋나면 남의 잔고가 남에게 간다 — 순서를 못 박는다.

    주기에 닿지 않은 인스턴스가 **사이에** 끼어 있어도 남은 짝이 밀리지 않아야 한다.
    """
    due_ids = {1, 3}
    monkeypatch.setattr(engine, "_is_due", lambda inst_id, interval, now: inst_id in due_ids)
    jobs = [(1, 1.0, 101), (2, 1.0, 102), (3, 3.0, 103)]
    assert engine._due_with_owner(jobs, 0.0) == [(1, 101), (3, 103)]


def test_due_pairs_keep_unknown_owner_as_none(monkeypatch):
    """주인을 못 읽은 행도 **빼지 않는다** — 빼면 sync 자체가 안 돌아 값이 낡는다."""
    monkeypatch.setattr(engine, "_is_due", lambda *_a: True)
    assert engine._due_with_owner([(5, 1.0, None)], 0.0) == [(5, None)]
