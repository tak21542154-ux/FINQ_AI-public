"""긴급정지 — '다 멈춰' 를 눌렀을 때 실제로 매매가 멈추는가.

★고친 문제 (이번 검토에서 가장 심각)★
    예약매매 엔진은 `ScheduledStrategy.status` 만 보고 돈다.
    `TradingInstance.status` 는 **엔진 어디에서도 확인하지 않는다**(0곳).

    한편 정지 경로들은 인스턴스만 건드렸다:
      · `emergency_stop_all()` — running 인스턴스만 'stopped' 로
      · `stop_instance()`      — 해당 인스턴스만 'stopped' 로

    → **고객이 긴급정지를 눌러도 예약매매 전략은 계속 실주문을 냈다.**
      "다 멈춰" 라고 했는데 정작 매매하는 주체가 안 멈춘 것이다.

★왜 엔진에 "running 일 때만 매매" 규칙을 넣지 않았나★
    신규 인스턴스 기본 상태가 'stopped' 다(models.py). 그 규칙을 넣으면
    **한 번도 시작하지 않은 인스턴스의 전략까지 멈춰** 지금 잘 돌고 있는
    고객 전략을 죽인다. 그래서 '고객이 멈추라고 지시한 것' 만 확실히 멈춘다.
"""

import inspect


class TestEmergencyStopWiring:
    def test_emergency_stop_pauses_strategies(self):
        from app.services import trade_telegram_notifier as tn

        src = inspect.getsource(tn.emergency_stop_all)
        assert "ScheduledStrategy" in src, (
            "긴급정지가 예약매매 전략을 건드리지 않는다 — 전략이 계속 주문한다"
        )
        assert '"paused"' in src

    def test_result_reports_paused_strategies(self):
        """★인스턴스만 세면 '다 멈췄다' 가 거짓이 된다★ (§178)"""
        from app.services import trade_telegram_notifier as tn

        src = inspect.getsource(tn.emergency_stop_all)
        assert '"paused_strategies"' in src, "무엇을 멈췄는지 결과에 없다"

    def test_strategy_stop_failure_is_not_silent(self):
        """여기서 실패하면 전략이 계속 주문할 수 있다 — 조용히 넘기면 안 된다."""
        from app.services import trade_telegram_notifier as tn

        src = inspect.getsource(tn.emergency_stop_all)
        tail = src.split("ScheduledStrategy", 1)[1]
        assert "logger.error" in tail
        assert "strategy_stop_error" in tail

    def test_covers_user_scope_not_just_running_instances(self):
        """인스턴스 정지가 실패했거나 애초에 running 이 아니었던 전략도 잡아야 한다."""
        from app.services import trade_telegram_notifier as tn

        src = inspect.getsource(tn.emergency_stop_all)
        assert "ScheduledStrategy.user_id == user_id" in src


class TestManualStopWiring:
    def test_stop_instance_pauses_strategies(self):
        from app.services.instance_manager import InstanceManager

        src = inspect.getsource(InstanceManager.stop_instance)
        assert "pause_strategies_for_instance" in src, (
            "인스턴스를 멈춰도 그 인스턴스의 전략은 계속 주문한다"
        )


class TestPauseHelper:
    def _src(self):
        from app.engine.scheduled_strategy_engine import pause_strategies_for_instance

        return inspect.getsource(pause_strategies_for_instance)

    def test_uses_paused_not_cancelled(self):
        """★되돌릴 수 있어야 한다★ 긴급정지는 종료가 아니다."""
        src = self._src()
        assert '"paused"' in src
        assert '"cancelled"' not in src, "cancelled 는 종료 상태 — 재개할 수 없다"

    def test_leaves_resume_marker(self):
        """resume 엔드포인트가 복귀 상태를 판단하는 기존 규약을 따른다."""
        assert "paused_from=" in self._src()

    def test_only_active_strategies_are_touched(self):
        """이미 끝난 전략(exited/cancelled)을 되살리면 안 된다."""
        assert "ACTIVE_STATUSES" in self._src()

    def test_failure_is_loud(self):
        src = self._src()
        assert "logger.error" in src
        assert "계속 주문할 수 있다" in src, "위험도가 로그에 드러나야 한다"

    def test_records_reason_for_customer(self):
        assert "_record_check" in self._src()


class TestDeliberateScopeChoice:
    """★의도적 선택을 고정한다★

    엔진에 "인스턴스가 running 일 때만 매매" 를 넣지 않았다. 신규 인스턴스
    기본값이 'stopped' 라 한 번도 시작하지 않은 인스턴스의 전략까지 죽기 때문이다.
    나중에 그 규칙을 넣으려면 기본 상태 문제를 먼저 해결해야 한다.
    """

    def test_new_instance_defaults_to_stopped(self):
        from app.models.models import TradingInstance

        assert TradingInstance.__table__.columns["status"].default.arg == "stopped"


class TestEmergencyStopNeverDerails:
    """★긴급정지는 어떤 경우에도 중단되면 안 된다★

    전략 일시정지 단계에서 예외가 나면, 이미 성공한 **인스턴스 정지 결과마저**
    호출부에 전달되지 않는다. 고객은 "정지 실패" 로 보게 되고, 실제로 무엇이
    멈췄는지 알 수 없다.

    실제로 기존 테스트(_FakeSession 스텁)가 이 결함을 잡아냈다:
    예외 처리 안에서 `session.rollback()` 이 또 터지면서 원래 오류를 덮었다.
    **예외 처리 안에서 나는 예외가 원래 오류를 덮는 것**이 가장 나쁘다.
    """

    def test_rollback_failure_is_contained(self):
        from app.services import trade_telegram_notifier as tn

        src = inspect.getsource(tn.emergency_stop_all)
        after = src.split("except Exception as exc", 1)[1]
        assert "try:" in after and "session.rollback()" in after, (
            "롤백이 보호되지 않는다 — 롤백 실패가 긴급정지 전체를 죽인다"
        )

    def test_error_is_reported_not_raised(self):
        """실패를 삼키되 **결과에 담아** 호출부가 알 수 있게 한다(§178)."""
        from app.services import trade_telegram_notifier as tn

        src = inspect.getsource(tn.emergency_stop_all)
        assert "strategy_stop_error" in src
        assert "raise" not in src.split("strategy_stop_error", 1)[1][:200]
