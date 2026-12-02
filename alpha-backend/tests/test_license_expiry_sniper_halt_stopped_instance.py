"""만료 잠금이 **멈춰 있는 인스턴스 위에서 도는 코인 봇**을 놓치던 것.

2026-09-10 실측(BACKLOG 「잠긴 계정 자동 부활」의 남은 조각 ⓑ):
  · 코인 봇을 켜는 결로 `POST /api/sniper/{id}/start` 는 소유자·자산군만 보고
    (`routes/sniper.py::_check_ownership`) **인스턴스가 돌고 있을 것을 요구하지
    않으며** `TradingInstance.status` 를 바꾸지도 않는다.
  · 그래서 [정지] 로 내려둔 인스턴스 위에서 봇만 도는 상태가 만들어진다.
  · 그런데 `license_service.stop_user_trading` 은
    `status.in_(("running","paused"))` 인 인스턴스만 훑었다 — 그 봇은 한 번도
    안 잡혔고, **만료로 잠겨 로그인조차 못 하는 계정의 봇이 거래소에서 실자금
    주문을 계속 냈다.**

여기서 못박는 것:
  ① 멈춰 있는 인스턴스의 봇도 실제로 멈춘다.
  ② 그 인스턴스의 status 는 건드리지 않는다(이미 멈춰 있다 — 세는 값도 그대로).
  ③ 같은 봇을 두 번 세지 않는다(§178 — 세는 값이 사실이어야 한다).
  ④ 못 멈춘 것을 멈췄다고 하지 않는다.
"""
import pytest


class _Inst:
    def __init__(self, iid, status="running"):
        self.id = iid
        self.status = status


class _Query:
    """`filter` 의 인자를 실제로 해석한다 — 이 테스트가 재는 것이 «어떤 인스턴스를
    고르는가» 라서, 필터를 무시하는 가짜로는 아무것도 못 잰다."""

    def __init__(self, rows, active_only=None):
        self._rows = rows
        self._active_only = active_only

    def filter(self, *args, **_k):
        active = ("running", "paused")
        for a in args:
            txt = str(a)
            if "status" not in txt:
                continue
            # `~TradingInstance.status.in_(...)` 는 문자열로 NOT 을 포함한다.
            neg = txt.strip().startswith("(") and " NOT IN " in txt.upper()
            neg = neg or "NOT IN" in txt.upper()
            rows = [r for r in self._rows
                    if (r.status not in active) if neg] if neg else \
                   [r for r in self._rows if r.status in active]
            return _Query(rows)
        return self

    def all(self):
        return self._rows


class _DB:
    def __init__(self, instances):
        self._instances = instances

    def query(self, model):
        from app.models.models import TradingInstance
        if model is TradingInstance:
            return _Query(self._instances)
        return _Query([])


def _sniper(stopped=False, was_running=False, outcome=""):
    return {"checked": True, "was_running": was_running, "stopped": stopped,
            "still_running": was_running and not stopped, "open_positions": [],
            "outcome": outcome, "error": "", "halt_requested": False}


def _run_stop(monkeypatch, instances, sniper_results):
    from app.services import license_service

    monkeypatch.setattr(
        "app.services.instance_sync_engine.forget_instance", lambda *_a, **_k: None,
    )
    seen = []

    class _Mgr:
        def halt_runtime_sync(self, iid, **_k):
            return {"halted": False, "reason": "no_runtime"}

        def halt_sniper_sync(self, db, iid, **_k):
            seen.append(iid)
            return sniper_results[iid]

    monkeypatch.setattr(
        "app.services.instance_manager.instance_manager", _Mgr(), raising=False,
    )
    out = license_service.stop_user_trading(_DB(instances), user_id=1)
    return out, seen


def test_bot_on_a_stopped_instance_is_halted(monkeypatch):
    """★핵심★ 멈춰 있던 계좌의 봇도 끊는다 — 예전에는 여기서 실주문이 계속 나갔다."""
    stopped_inst = _Inst(61, status="stopped")
    out, seen = _run_stop(
        monkeypatch, [stopped_inst],
        {61: _sniper(stopped=True, was_running=True, outcome="halted")},
    )
    assert 61 in seen, "멈춰 있는 인스턴스를 아예 보지도 않았다"
    assert out["snipers_halted"] == 1


def test_stopped_instance_status_and_count_are_untouched(monkeypatch):
    """상태는 안 건드린다 — 이미 멈춰 있다. 세는 값을 부풀리지 않는다."""
    stopped_inst = _Inst(62, status="stopped")
    out, _ = _run_stop(
        monkeypatch, [stopped_inst],
        {62: _sniper(stopped=True, was_running=True, outcome="halted")},
    )
    assert stopped_inst.status == "stopped"
    assert out["instances_stopped"] == 0


def test_running_instance_bot_is_not_counted_twice(monkeypatch):
    """돌던 인스턴스는 위 갈래에서 이미 봤다 — 봇 하나가 둘로 세어지면 안 된다."""
    running = _Inst(71, status="running")
    out, seen = _run_stop(
        monkeypatch, [running],
        {71: _sniper(stopped=True, was_running=True, outcome="halted")},
    )
    assert seen.count(71) == 1
    assert out["snipers_halted"] == 1
    assert running.status == "stopped"


def test_surviving_bot_on_stopped_instance_is_a_failure(monkeypatch):
    """★가짜 성공 금지★ 못 멈췄으면 실패로 남긴다 — 봇이 계속 주문한다."""
    out, _ = _run_stop(
        monkeypatch, [_Inst(81, status="stopped")],
        {81: _sniper(was_running=True, outcome="still_running")},
    )
    assert out["snipers_halted"] == 0
    assert out["snipers_failed"] == 1


def test_no_bot_on_stopped_instance_is_not_a_failure(monkeypatch):
    """봇을 한 번도 안 켠 계좌는 실패가 아니다 — 없는 경보를 울리지 않는다."""
    out, _ = _run_stop(
        monkeypatch, [_Inst(91, status="stopped")],
        {91: _sniper(outcome="no_bot")},
    )
    assert out["snipers_failed"] == 0
    assert out["snipers_halted"] == 0


def test_second_sweep_failure_does_not_break_account_lock(monkeypatch):
    """봇 점검이 통째로 터져도 계정 잠금(인스턴스 정지)은 끝까지 간다."""
    from app.services import license_service

    monkeypatch.setattr(
        "app.services.instance_sync_engine.forget_instance", lambda *_a, **_k: None,
    )

    class _Mgr:
        def halt_runtime_sync(self, iid, **_k):
            return {"halted": True, "reason": "halted"}

        def halt_sniper_sync(self, db, iid, **_k):
            raise RuntimeError("boom")

    monkeypatch.setattr(
        "app.services.instance_manager.instance_manager", _Mgr(), raising=False,
    )
    running = _Inst(101, status="running")
    out = license_service.stop_user_trading(
        _DB([running, _Inst(102, status="stopped")]), user_id=1,
    )
    assert running.status == "stopped"
    assert out["instances_stopped"] == 1
    assert out["runtimes_halted"] == 1
    assert out["snipers_halted"] == 0
    assert out["snipers_failed"] == 0
