"""서킷브레이커(S4) 정지 → 수동 재개 시 실패카운터 리셋 + 상태 복귀 검증.

resume_scheduled 를 함수로 직접 호출(라우팅/override 플러밍 회피).
"""
import pytest
from unittest.mock import patch
from fastapi import HTTPException

from app.api.routes.scheduled_strategy import resume_scheduled


class _Strat:
    def __init__(self, **kw):
        self.id = 1; self.user_id = 7; self.status = "paused"
        self.consecutive_failures = 3; self.exit_reason = "circuit_breaker"
        self.note = "[paused_from=entered] [circuit_breaker] 3회 최종실패 자동정지 — 수동 재개 필요"
        self.entry_fill_qty = 10; self.symbol = "005930"
        self.symbol_name = "삼성전자"; self.instance_id = 1
        self.__dict__.update(kw)


class _DB:
    def __init__(self, strat): self._s = strat
    def query(self, *a, **k): return self
    def filter(self, *a, **k): return self
    def first(self): return self._s
    def commit(self): pass
    def refresh(self, o): pass


class _User:
    id = 7


def _run(strat):
    # audit import 실패는 엔드포인트 내부 except 가 처리(pre-existing, graceful).
    # _to_dict 는 다수 ORM 필드를 참조하므로 응답 직렬화만 스텁(재개 뮤테이션은 그 전에 수행됨).
    with patch("app.api.routes.scheduled_strategy._to_dict",
               side_effect=lambda s: {"status": s.status}):
        return resume_scheduled(1, current_user=_User(), db=_DB(strat))


def test_cb_resume_resets_failures_clears_reason_restores_status():
    strat = _Strat()
    _run(strat)
    assert strat.status == "entered"           # [paused_from=entered] 마커로 정밀 복귀
    assert strat.consecutive_failures == 0     # ★CB 카운터 리셋(안 하면 즉시 재정지)★
    assert strat.exit_reason is None           # circuit_breaker 해제
    assert "circuit_breaker" not in (strat.note or "")
    assert "paused_from" not in (strat.note or "")


def test_manual_pause_resume_no_counter_touch():
    """일반 일시정지(circuit_breaker 아님) 재개는 카운터를 건드리지 않는다."""
    strat = _Strat(exit_reason=None, consecutive_failures=0,
                   note="[paused_from=pending_entry] 사용자 일시정지")
    _run(strat)
    assert strat.status == "pending_entry"
    assert strat.consecutive_failures == 0


def test_resume_rejects_non_paused():
    strat = _Strat(status="entered", exit_reason=None)
    with pytest.raises(HTTPException) as ei:
        _run(strat)
    assert ei.value.status_code == 400


def test_resume_fallback_without_marker():
    """마커 없으면 entry_fill_qty>0 → entered fallback."""
    strat = _Strat(note="[circuit_breaker] 마커 유실", entry_fill_qty=5)
    _run(strat)
    assert strat.status == "entered"
    assert strat.consecutive_failures == 0
