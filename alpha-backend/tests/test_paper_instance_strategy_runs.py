"""모의투자 인스턴스로 등록한 전략이 «실전처럼» 돈다 (2026-11-14 토니 지적).

1) 코인 모의 어댑터에 엔진이 찾는 시세 메서드(`get_ticker`)가 없어 가격이 늘 None —
   전략이 영원히 「시세를 가져오지 못해 이번 점검을 건너뛰었습니다」에 머물렀다.
2) 서버 재시작(배포) 뒤 화면 조회가 모의 인스턴스를 runtime_lost 로 내리고 전략까지
   일시정지했다(운영 05:34 · 인스턴스 #9 · 전략 #11). 모의는 서버가 부팅 때 다시 켠다.
"""
import asyncio
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest

from app.adapters.mock_broker import PaperCryptoBroker
from app.engine.scheduled_strategy_engine import _get_current_price
from app.services import auto_start_runner as asr
from app.services.instance_manager import (
    InstanceManager, SYSTEM_STOP_REASON_KEY, SYSTEM_STOP_RUNTIME_LOST,
)


def _broker_with_price(price):
    b = PaperCryptoBroker()
    snap = None if price is None else SimpleNamespace(last_price=price)

    async def fake_snapshot(code):
        return snap
    b._snapshot_for = fake_snapshot
    return b


# ── 1) 시세 ──────────────────────────────────────────────────────────────────

def test_paper_crypto_broker_has_ticker_for_engine():
    b = _broker_with_price(91_718_000.0)
    t = asyncio.run(b.get_ticker("KRW-BTC"))
    assert t["trade_price"] == 91_718_000.0


def test_engine_reads_price_from_paper_crypto_broker():
    b = _broker_with_price(91_718_000.0)
    assert asyncio.run(_get_current_price(b, "crypto", "KRW-BTC")) == 91_718_000.0


def test_no_price_is_reported_not_faked():
    b = _broker_with_price(None)
    err: dict = {}
    assert asyncio.run(_get_current_price(b, "crypto", "KRW-BTC", err)) is None
    assert "실시세" in err.get("reason", "")


# ── 2) 재시작 뒤 모의 인스턴스 ──────────────────────────────────────────────

def _inst(iid, *, mock, status="running", config=None):
    return SimpleNamespace(id=iid, is_mock=mock, status=status, config=config or {},
                           user_id=1, name=f"i{iid}")


@pytest.fixture
def mgr(monkeypatch):
    m = InstanceManager()
    monkeypatch.setattr(m, "is_runtime_alive", lambda iid: False)
    import app.engine.scheduled_strategy_engine as eng
    monkeypatch.setattr(eng, "pause_strategies_for_instance", lambda db, iid, reason: [])
    import app.services.instance_sync_engine as ise
    monkeypatch.setattr(ise, "forget_instance", lambda iid: None)
    prev = getattr(m, "paper_boot_resume_done", False)
    yield m
    m.paper_boot_resume_done = prev


def test_mock_instance_not_stopped_before_boot_resume(mgr):
    mgr.paper_boot_resume_done = False
    mock, live = _inst(9, mock=True), _inst(7, mock=False)
    stale = mgr.reconcile_dead_runtimes(MagicMock(), [mock, live])
    assert stale == [7]               # 실계좌는 종전대로 사실대로 내린다
    assert mock.status == "running"   # 모의는 부팅 재가동을 기다린다


def test_mock_instance_stopped_after_boot_resume_if_still_dead(mgr):
    mgr.paper_boot_resume_done = True
    mock = _inst(9, mock=True)
    assert mgr.reconcile_dead_runtimes(MagicMock(), [mock]) == [9]
    assert mock.status == "stopped"


def test_resume_targets_only_mock_running_or_server_stopped():
    lost = {SYSTEM_STOP_REASON_KEY: SYSTEM_STOP_RUNTIME_LOST}
    assert asr._is_paper_resume_target(_inst(1, mock=True))
    assert asr._is_paper_resume_target(_inst(2, mock=True, status="stopped", config=lost))
    # 고객이 직접 끈 모의(서버 정지 표식 없음)는 켜지 않는다
    assert not asr._is_paper_resume_target(_inst(3, mock=True, status="stopped"))
    # 실계좌는 어떤 경우에도 켜지 않는다
    assert not asr._is_paper_resume_target(_inst(4, mock=False))
    assert not asr._is_paper_resume_target(_inst(5, mock=False, status="stopped", config=lost))
