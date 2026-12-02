"""인스턴스와 함께 멈춘 전략 **일괄 재개** 검증 (2026-09-06).

★무엇을 못박는가★
1. 계좌 정지/일시정지로 멈춘 전략(`[instance_stop]`)만 되살린다.
2. 서킷브레이커·긴급정지·고객이 직접 멈춘 전략은 **켜지 않고 건수로 밝힌다**.
3. 인스턴스가 running 이 아니면 **아무것도 켜지 않는다** — 예약매매 루프는
   `TradingInstance.status` 를 보지 않으므로, 멈춘 계좌의 전략을 켜면 화면은
   '중지' 인데 실계좌로 주문이 나간다(§178).
4. 복귀 상태 규칙은 전략 한 건 재개와 **같은 함수 한 벌**을 쓴다.
"""
import pytest
from fastapi import HTTPException

from app.engine.scheduled_strategy_engine import (
    clear_pause_markers,
    resume_strategies_for_instance,
    resume_strategy_row,
)
from app.api.routes.instances import resume_instance_strategies


class _Strat:
    def __init__(self, sid, note, status="paused", entry_fill_qty=0, exit_reason=None):
        self.id = sid
        self.user_id = 7
        self.instance_id = 12
        self.status = status
        self.note = note
        self.entry_fill_qty = entry_fill_qty
        self.exit_reason = exit_reason
        self.consecutive_failures = 3 if exit_reason == "circuit_breaker" else 0
        self.symbol = "005930"


class _Inst:
    def __init__(self, status="running"):
        self.id = 12
        self.user_id = 7
        self.status = status


class _DB:
    """query(...).filter(...)...all()/first() 만 쓰는 최소 스텁."""

    def __init__(self, rows, inst=None):
        self._rows = rows
        self._inst = inst
        self.commits = 0

    def query(self, *a, **k):
        return self

    def filter(self, *a, **k):
        return self

    def all(self):
        return self._rows

    def first(self):
        return self._inst

    def commit(self):
        self.commits += 1


class _User:
    id = 7


INSTANCE_NOTE = ("[paused_from=pending_entry] [instance_stop] 인스턴스 일시정지 "
                 "(2026-09-06T00:00:00+00:00) — 인스턴스 정지와 함께 자동 일시정지됨. 재개는 수동.")


def _run_route(rows, inst_status="running"):
    db = _DB(rows, _Inst(inst_status))
    return resume_instance_strategies(12, current_user=_User(), db=db), db


# ── 되살리는 대상 ──────────────────────────────────────────────────────────

def test_instance_paused_strategies_resume():
    rows = [_Strat(1, INSTANCE_NOTE),
            _Strat(2, INSTANCE_NOTE.replace("pending_entry", "entered"), entry_fill_qty=10)]
    res, db = _run_route(rows)
    assert res["ok"] is True
    assert res["resumed"] == [1, 2]
    assert rows[0].status == "pending_entry"
    assert rows[1].status == "entered"
    assert res["resumed_to"] == {"pending_entry": 1, "entered": 1}
    assert db.commits == 1


def test_resumed_note_has_no_stale_pause_text():
    """재개한 뒤에도 「인스턴스 정지와 함께 자동 일시정지됨」이 남으면 지금 멈춘 것처럼 보인다."""
    rows = [_Strat(1, "고객 메모\n" + INSTANCE_NOTE)]
    _run_route(rows)
    assert "instance_stop" not in (rows[0].note or "")
    assert "자동 일시정지됨" not in (rows[0].note or "")
    assert "paused_from" not in (rows[0].note or "")
    assert rows[0].note == "고객 메모"       # 고객이 쓴 것은 지우지 않는다


# ── 켜지 않는 것 ───────────────────────────────────────────────────────────

def test_circuit_breaker_is_not_resumed_but_counted():
    rows = [_Strat(1, "[paused_from=entered] [circuit_breaker] 3회 최종실패 자동정지",
                   entry_fill_qty=5, exit_reason="circuit_breaker")]
    res, db = _run_route(rows)
    assert res["resumed"] == []
    assert res["skipped"]["circuit_breaker"] == 1
    assert rows[0].status == "paused"        # ★실계좌에서 같은 실패를 반복하지 않는다★
    assert db.commits == 0


def test_emergency_stop_is_not_resumed_but_counted():
    rows = [_Strat(1, "[paused_from=entered] [emergency_stop] 긴급정지", entry_fill_qty=5)]
    res, _ = _run_route(rows)
    assert res["resumed"] == []
    assert res["skipped"]["emergency_stop"] == 1
    assert rows[0].status == "paused"


def test_manual_pause_is_not_resumed_but_counted():
    """고객이 그 전략 하나만 직접 멈춘 것은 남의 뜻이다 — 묶어서 뒤집지 않는다."""
    rows = [_Strat(1, "[paused_from=pending_entry] 사용자 일시정지")]
    res, _ = _run_route(rows)
    assert res["resumed"] == []
    assert res["skipped"]["manual_pause"] == 1
    assert rows[0].status == "paused"


def test_mixed_reports_every_bucket():
    rows = [_Strat(1, INSTANCE_NOTE),
            _Strat(2, "[paused_from=entered] [circuit_breaker] 실패", exit_reason="circuit_breaker"),
            _Strat(3, "[paused_from=pending_entry] 사용자 일시정지")]
    res, _ = _run_route(rows)
    assert res["resumed"] == [1]
    assert res["skipped"] == {"circuit_breaker": 1, "emergency_stop": 0, "manual_pause": 1}
    assert res["paused_total"] == 3


# ── 인스턴스가 안 돌 때 ────────────────────────────────────────────────────

@pytest.mark.parametrize("st", ["paused", "stopped", "error"])
def test_not_running_resumes_nothing(st):
    rows = [_Strat(1, INSTANCE_NOTE)]
    res, db = _run_route(rows, inst_status=st)
    assert res["ok"] is False
    assert res["reason"] == "instance_not_running"
    assert res["instance_status"] == st
    assert res["resumed"] == []
    assert rows[0].status == "paused"        # ★화면은 '중지' 인데 주문이 나가면 안 된다★
    assert db.commits == 0


def test_unknown_instance_404():
    db = _DB([], None)
    with pytest.raises(HTTPException) as ei:
        resume_instance_strategies(999, current_user=_User(), db=db)
    assert ei.value.status_code == 404


# ── 복귀 규칙(전략 한 건 재개와 같은 함수) ─────────────────────────────────

def test_resume_strategy_row_marker_wins():
    s = _Strat(1, "[paused_from=entered] x", entry_fill_qty=0)
    assert resume_strategy_row(s) == "entered"


def test_resume_strategy_row_fallback_uses_fill_qty():
    """마커가 없으면 보유 포지션을 방치하지 않는다."""
    assert resume_strategy_row(_Strat(1, "마커 유실", entry_fill_qty=5)) == "entered"
    assert resume_strategy_row(_Strat(2, "마커 유실", entry_fill_qty=0)) == "pending_entry"


def test_resume_strategy_row_resets_circuit_breaker_counter():
    s = _Strat(1, "[paused_from=entered] [circuit_breaker] 실패", exit_reason="circuit_breaker")
    resume_strategy_row(s)
    assert s.consecutive_failures == 0
    assert s.exit_reason is None


def test_clear_pause_markers_empty_becomes_none():
    assert clear_pause_markers(INSTANCE_NOTE) is None
    assert clear_pause_markers(None) is None


# ── 긴급정지 표식이 영영 남던 것 (2026-09-25) ──────────────────────────────

EMERGENCY_NOTE = ("[paused_from=entered] [emergency_stop] 사용자 긴급정지 "
                  "— 긴급정지로 자동 일시정지됨. 재개는 수동.")


def test_clear_pause_markers_strips_emergency_stop():
    """재개한 뒤에도 표식이 남으면 다음 일괄 재개가 그 전략을 영영 건너뛴다."""
    assert clear_pause_markers("고객 메모\n" + EMERGENCY_NOTE) == "고객 메모"
    assert clear_pause_markers(EMERGENCY_NOTE) is None


def test_clear_pause_markers_keeps_webhook_marker():
    """`[webhook#N]` 은 동시 활성 상한을 세는 글자다 — 같이 지우면 상한이 무너진다."""
    note = "[webhook#12] 오픈 트리거 발화\n" + EMERGENCY_NOTE
    assert clear_pause_markers(note) == "[webhook#12] 오픈 트리거 발화"


def test_resumed_emergency_strategy_is_resumed_again_after_instance_stop():
    """긴급정지 → 손수 재개 → 계좌 [중지] → 계좌 [시작] 이면 다시 켜져야 한다.

    ★고치기 전★ 손수 재개해도 note 에 `[emergency_stop]` 이 남아, 그 뒤 계좌를
    켤 때마다 그 전략만 `skipped.emergency_stop` 으로 세지고 영영 안 켜졌다.
    """
    s = _Strat(1, EMERGENCY_NOTE, entry_fill_qty=5)
    assert resume_strategy_row(s) == "entered"          # 고객이 손수 재개
    assert "emergency_stop" not in (s.note or "")

    s.status = "paused"                                  # 계좌 [중지] 로 함께 멈춤
    s.note = (s.note or "") + "\n" + INSTANCE_NOTE
    res, _ = _run_route([s])
    assert res["resumed"] == [1]
    assert res["skipped"]["emergency_stop"] == 0
