# -*- coding: utf-8 -*-
"""서버가 정정한 정지를 고객이 자기가 껐다고 오해하던 문제 (2026-08-27).

`767e0ee4` 로 백엔드 재시작 뒤 '가동중' 거짓말은 사라졌다. 그런데 그 정정은
**말없이** 일어난다 — 고객 화면에는 '중지' 만 남는다. 유료 고객이 보는 것:

  · 어제까지 매매하던 인스턴스가 오늘 '중지' 다.
  · 자기는 정지를 누른 적이 없다. 그래서 **자기가 잘못 눌렀다고 믿거나,
    원래 그런 줄 알고 며칠을 그대로 둔다.**
  · 언제부터 주문이 안 나갔는지 알 방법이 아무 데도 없다.

여기서 고정하는 것은 **고객이 "내가 멈춘 게 아니다" 를 화면에서 읽는가** 다.
동시에 §178 — 서버가 모르는 것(실제로 멈춘 시각)을 안다고 말하지 않는다.
"""

import pytest

from app.services.instance_manager import (
    SYSTEM_STOP_AT_KEY,
    SYSTEM_STOP_FROM_KEY,
    clear_system_stop,
    instance_manager,
    system_stop_notice,
)


class _Inst:
    def __init__(self, iid=1, status="running", config=None):
        self.id = iid
        self.status = status
        self.config = config


class _DB:
    def __init__(self):
        self.commits = 0

    def commit(self):
        self.commits += 1


@pytest.fixture
def mgr():
    saved = dict(instance_manager._runtime)
    instance_manager._runtime.clear()
    yield instance_manager
    instance_manager._runtime.clear()
    instance_manager._runtime.update(saved)


# ── 정정이 표시를 남긴다 ────────────────────────────────────────────────────

class TestReconcileLeavesMark:
    def test_running_to_stopped_leaves_mark(self, mgr):
        inst = _Inst(status="running")
        mgr.reconcile_dead_runtimes(_DB(), [inst])
        assert inst.status == "stopped"
        assert inst.config[SYSTEM_STOP_AT_KEY]
        assert inst.config[SYSTEM_STOP_FROM_KEY] == "running"

    def test_paused_records_paused_not_running(self, mgr):
        """일시정지였던 것을 '가동중이었다' 고 말하면 그것도 거짓이다."""
        inst = _Inst(status="paused")
        mgr.reconcile_dead_runtimes(_DB(), [inst])
        assert inst.config[SYSTEM_STOP_FROM_KEY] == "paused"
        assert "일시정지" in system_stop_notice(inst)

    def test_alive_instance_gets_no_mark(self, mgr):
        """살아 있는 인스턴스는 건드리지 않는다."""
        class _RT:
            class _T:
                @staticmethod
                def done():
                    return False
            _task = _T()
        mgr._runtime[1] = _RT()
        inst = _Inst(status="running")
        mgr.reconcile_dead_runtimes(_DB(), [inst])
        assert inst.status == "running"
        assert not (inst.config or {})

    def test_existing_config_is_preserved(self, mgr):
        """고객 설정을 지우면 인스턴스가 다르게 동작한다 — 표시만 얹는다."""
        inst = _Inst(status="running", config={"max_position": 3})
        mgr.reconcile_dead_runtimes(_DB(), [inst])
        assert inst.config["max_position"] == 3

    def test_config_dict_is_replaced_not_mutated(self, mgr):
        """★JSON 컬럼은 통째로 재대입해야 저장된다★ 제자리 수정은 DB 에 안 남는다."""
        original = {"max_position": 3}
        inst = _Inst(status="running", config=original)
        mgr.reconcile_dead_runtimes(_DB(), [inst])
        assert inst.config is not original
        assert SYSTEM_STOP_AT_KEY not in original


# ── 고객이 읽는 한 줄 ───────────────────────────────────────────────────────

class TestNoticeReachesCustomer:
    def test_notice_says_customer_did_not_stop_it(self, mgr):
        inst = _Inst(status="running")
        mgr.reconcile_dead_runtimes(_DB(), [inst])
        notice = system_stop_notice(inst)
        assert "멈춘 것이 아닙니다" in notice
        assert "시작" in notice          # 다시 켜는 방법을 말한다

    def test_notice_does_not_claim_the_exact_stop_time(self, mgr):
        """서버는 언제 죽었는지 모른다 — 확인 시각만 안다(§178)."""
        inst = _Inst(status="running")
        mgr.reconcile_dead_runtimes(_DB(), [inst])
        notice = system_stop_notice(inst)
        assert "확인" in notice
        assert "앞설 수" in notice

    def test_no_mark_means_no_notice(self):
        """고객이 직접 누른 정지에는 아무 말도 하지 않는다."""
        assert system_stop_notice(_Inst(status="stopped", config={})) == ""
        assert system_stop_notice(_Inst(status="stopped", config=None)) == ""

    def test_running_instance_never_shows_the_notice(self, mgr):
        """다시 켠 뒤에도 표시가 남아 있다면 화면이 거짓을 말한다."""
        inst = _Inst(status="running", config={SYSTEM_STOP_AT_KEY: "2026-08-27T10:00:00+09:00"})
        assert system_stop_notice(inst) == ""

    def test_broken_timestamp_still_tells_the_truth(self):
        """시각을 못 읽어도 '내가 멈춘 게 아니다' 는 남아야 한다 — 지어내지 않는다."""
        inst = _Inst(status="stopped", config={SYSTEM_STOP_AT_KEY: "쓰레기값"})
        notice = system_stop_notice(inst)
        assert "멈춘 것이 아닙니다" in notice


# ── 고객이 버튼을 누르면 표시가 사라진다 ────────────────────────────────────

class TestCustomerActionClearsMark:
    def test_clear_removes_both_keys(self):
        inst = _Inst(status="stopped", config={
            SYSTEM_STOP_AT_KEY: "2026-08-27T10:00:00+09:00",
            SYSTEM_STOP_FROM_KEY: "running",
            "max_position": 3,
        })
        assert clear_system_stop(inst) is True
        assert SYSTEM_STOP_AT_KEY not in inst.config
        assert SYSTEM_STOP_FROM_KEY not in inst.config
        assert inst.config["max_position"] == 3
        assert system_stop_notice(inst) == ""

    def test_clear_is_a_noop_without_mark(self):
        inst = _Inst(status="stopped", config={"max_position": 3})
        assert clear_system_stop(inst) is False

    def test_start_and_stop_clear_the_mark(self):
        """★배선 확인★ 헬퍼만 있고 호출부가 없으면 표시가 영원히 남는다."""
        import inspect
        from app.services import instance_manager as m
        for fn in (m.InstanceManager.start_instance, m.InstanceManager.stop_instance):
            assert "clear_system_stop" in inspect.getsource(fn), fn.__name__


# ── 화면까지 내려가는가 ─────────────────────────────────────────────────────

class TestResponseCarriesNotice:
    def test_to_response_includes_stop_notice(self, mgr):
        from app.api.routes.instances import _to_response
        inst = _Inst(status="running")
        inst.name = "키움 실계좌"
        inst.broker_type = "kiwoom"
        inst.account_no = "123"
        inst.is_mock = False
        inst.created_at = None
        inst.instance_strategies = []
        mgr.reconcile_dead_runtimes(_DB(), [inst])
        body = _to_response(inst)
        assert "멈춘 것이 아닙니다" in body["stop_notice"]

    def test_to_response_is_empty_string_when_nothing_to_say(self, mgr):
        from app.api.routes.instances import _to_response
        inst = _Inst(status="stopped", config={})
        inst.name = "키움 실계좌"
        inst.broker_type = "kiwoom"
        inst.account_no = "123"
        inst.is_mock = False
        inst.created_at = None
        inst.instance_strategies = []
        assert _to_response(inst)["stop_notice"] == ""


# ── 만료·정지로 잠긴 계정에도 표시가 붙는가 (2026-09-06 조각 ⓞ-3) ────────────
#
# 고객이 누르지 않았는데 멈추는 자리는 재시작 말고 하나가 더 있다 —
# 라이선스 만료·어드민 정지(`license_service.stop_user_trading`). 거기에는
# 표시가 **아예 안 붙어** 화면에 '중지' 만 남았다. 유료 고객이 보는 것:
#
#   · 갱신하고 다시 로그인했더니 인스턴스가 '중지' 다.
#   · 자기는 정지를 누른 적이 없다 → 자기가 껐다고 믿거나 그대로 둔다.
#   · 예약매매는 **취소**돼 있는데(되살아나지 않는다) 그 말도 어디에도 없다.
#
# 동시에 §178 — 재시작 갈래의 문구("서버가 재시작되면서")를 그대로 붙이면
# 사유가 거짓이 된다. 그래서 사유 칸을 두고 갈래마다 아는 것만 말한다.

from app.services.instance_manager import (  # noqa: E402
    SYSTEM_STOP_ACCOUNT_LOCKED,
    SYSTEM_STOP_CANCELLED_KEY,
    SYSTEM_STOP_REASON_KEY,
    mark_system_stop_account_locked,
)


class TestAccountLockedStop:
    def _locked(self, prev="running", cancelled=None):
        inst = _Inst(status=prev, config={"max_position": 3})
        mark_system_stop_account_locked(inst, prev, cancelled)
        inst.status = "stopped"
        return inst

    def test_lock_leaves_a_mark_with_its_reason(self):
        inst = self._locked()
        assert inst.config[SYSTEM_STOP_AT_KEY]
        assert inst.config[SYSTEM_STOP_FROM_KEY] == "running"
        assert inst.config[SYSTEM_STOP_REASON_KEY] == SYSTEM_STOP_ACCOUNT_LOCKED
        assert inst.config["max_position"] == 3      # 고객 설정은 그대로

    def test_notice_names_the_real_cause_not_a_restart(self):
        notice = system_stop_notice(self._locked())
        assert "멈춘 것이 아닙니다" in notice
        assert "만료" in notice
        assert "재시작" not in notice                 # ★다른 갈래의 사유다★

    def test_notice_does_not_hedge_a_time_the_server_knows(self):
        """서버가 스스로 끊은 시각이다 — '앞설 수 있습니다' 는 아는 것을 모른다고 하는 말."""
        assert "앞설 수" not in system_stop_notice(self._locked())

    def test_notice_tells_where_to_go(self):
        """앱 안에 갱신 화면이 없다 — 갈 곳을 안 적으면 고객은 멈춘 채로 남는다.

        ★2026-10-18 — 대표번호를 010-4694-5203 으로 교체했다★ 이 자리는 계정이
        잠긴 고객이 갈 수 있는 유일한 길이라 번호를 없애지 않고 바꿨다.
        """
        assert "010-4694-5203" in system_stop_notice(self._locked())

    def test_cancelled_strategies_are_not_called_paused(self):
        """취소된 전략은 '다시 켜면' 살아나지 않는다 — 재시작 갈래 문구를 쓰면 거짓."""
        notice = system_stop_notice(self._locked(cancelled=2))
        assert "2건" in notice and "취소" in notice
        assert "일시정지" not in notice

    def test_zero_is_said_but_unknown_is_not(self):
        """센 적이 없으면(None) 건수를 말하지 않는다 — '없었다' 도 확인한 말이다(§178)."""
        assert "없었습니다" in system_stop_notice(self._locked(cancelled=0))
        none_notice = system_stop_notice(self._locked(cancelled=None))
        assert "예약매매" not in none_notice
        assert SYSTEM_STOP_CANCELLED_KEY not in self._locked(cancelled=None).config

    def test_previous_status_is_told_as_it_was(self):
        assert "일시정지" in system_stop_notice(self._locked(prev="paused"))

    def test_clear_removes_the_reason_too(self):
        """남겨 두면 다시 켠 인스턴스가 '만료로 멈췄다' 고 계속 말한다."""
        inst = self._locked(cancelled=2)
        assert clear_system_stop(inst) is True
        assert SYSTEM_STOP_REASON_KEY not in inst.config
        assert SYSTEM_STOP_CANCELLED_KEY not in inst.config
        assert system_stop_notice(inst) == ""

    def test_old_mark_without_reason_still_reads_as_restart(self):
        """사유 칸이 생기기 전 표시 — 그때는 재시작 갈래뿐이었다."""
        inst = _Inst(status="stopped", config={
            SYSTEM_STOP_AT_KEY: "2026-08-27T10:00:00+09:00",
            SYSTEM_STOP_FROM_KEY: "running",
        })
        assert "재시작" in system_stop_notice(inst)

    def test_unknown_reason_does_not_invent_a_cause(self):
        """더 새 버전이 같은 DB 에 쓴 사유 — 모르면 사유를 지어내지 않는다(§178)."""
        inst = _Inst(status="stopped", config={
            SYSTEM_STOP_AT_KEY: "2026-08-27T10:00:00+09:00",
            SYSTEM_STOP_FROM_KEY: "running",
            SYSTEM_STOP_REASON_KEY: "something_new",
        })
        notice = system_stop_notice(inst)
        assert "멈춘 것이 아닙니다" in notice
        assert "재시작" not in notice and "만료" not in notice

    def test_expiry_path_is_actually_wired(self):
        """★배선 확인★ 헬퍼만 있고 호출부가 없으면 화면은 그대로 '중지' 뿐이다."""
        import inspect
        from app.services import license_service
        src = inspect.getsource(license_service.stop_user_trading)
        assert "mark_system_stop_account_locked" in src
