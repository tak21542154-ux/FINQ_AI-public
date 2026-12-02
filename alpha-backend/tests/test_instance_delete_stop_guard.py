"""DELETE /api/instances/{id} — ★멈추지 못한 계좌는 지우지 않는다★ (2026-09-09)

★고객이 겪던 일★ 계좌를 [삭제] 하면 목록에서 사라지고 앱은 「삭제됐다」고 했다.
그런데 `instance_manager.stop_instance` 는 **못 멈춰도 예외를 던지지 않는다** —
엔진 task 가 5초 안에 안 끊겼거나 코인 봇(WILD_SNIPER)이 아직 도는 갈래에서
`status:'stop_failed'` 를 값으로 낸다. 삭제 갈래는 그 값을 보지 않았다.

그래서 세 가지가 한꺼번에 무너졌다:
  ⑴ 실계좌에서는 계속 주문이 나가는데 화면은 「삭제됨」이다(§178 가짜 성공).
  ⑵ 정지 실패 표시(`instance_stop_notice`)를 담아 둘 인스턴스 행이 사라져
     경고를 띄울 자리 자체가 없어진다 — 직전 회차가 넣은 안내가 지워진다.
  ⑶ `stop_instance` 는 소유 확인(`_get_owned`)을 하므로 행이 없으면 고객이
     [정지] 를 다시 눌러도 닿지 못한다 — **앱에서 멈출 방법이 영영 사라진다.**

여기서 못박는 것: 멈춘 것을 확인한 회에만 지운다.
"""
import pytest
from unittest.mock import MagicMock, AsyncMock, patch
from fastapi.testclient import TestClient
from datetime import datetime, timezone


def _make_instance(db_id: int = 7, status: str = "running"):
    inst = MagicMock()
    inst.id = db_id
    inst.user_id = 1
    inst.name = "테스트 인스턴스"
    inst.broker_type = "binance"
    inst.account_no = "123456789012"
    inst.is_mock = False
    inst.status = status
    inst.config = {}
    inst.created_at = datetime(2026, 9, 9, 0, 0, 0, tzinfo=timezone.utc)
    inst.instance_strategies = []
    return inst


def _delete(mock_user, inst, stop_side_effect=None, stop_return=None):
    """DELETE 를 한 번 부르고 (응답, db) 를 돌려준다."""
    from main import app
    from app.api.deps import get_current_user, get_db

    db = MagicMock()
    db.query.return_value.filter.return_value.first.return_value = inst

    app.dependency_overrides[get_current_user] = lambda: mock_user
    app.dependency_overrides[get_db] = lambda: db
    try:
        stop = AsyncMock(side_effect=stop_side_effect, return_value=stop_return)
        with patch("app.api.routes.instances.instance_manager.stop_instance", stop):
            with TestClient(app) as client:
                resp = client.delete(f"/api/instances/{inst.id}")
    finally:
        app.dependency_overrides.clear()
    return resp, db


class TestDeleteBlockedWhenStopFailed:
    """봇·엔진이 아직 도는데 지우려 하면 막는다."""

    def test_sniper_still_running_returns_409_and_keeps_row(self, mock_user):
        from app.services.instance_manager import SNIPER_STOP_FAILED_REASON

        inst = _make_instance(status="running")
        resp, db = _delete(mock_user, inst, stop_return={
            "status": "stop_failed",
            "instance_id": 7,
            "reason": SNIPER_STOP_FAILED_REASON,
            "sniper": {"checked": True, "still_running": True},
        })

        assert resp.status_code == 409
        # ★행이 남아야 한다★ 지우면 다시 멈출 방법이 사라진다.
        db.delete.assert_not_called()

    def test_engine_timeout_returns_409_and_keeps_row(self, mock_user):
        """코인 봇이 아니라 엔진 task 가 안 끊긴 갈래도 같은 한 벌이다."""
        from app.services.instance_manager import STOP_TIMEOUT_REASON

        inst = _make_instance(status="running")
        resp, db = _delete(mock_user, inst, stop_return={
            "status": "stop_failed",
            "instance_id": 7,
            "reason": STOP_TIMEOUT_REASON,
        })

        assert resp.status_code == 409
        db.delete.assert_not_called()

    def test_409_body_carries_the_real_reason(self, mock_user):
        """★사유를 버리지 않는다★ 폰·PC 는 `detail` 을 그대로 화면에 띄운다."""
        from app.services.instance_manager import (
            DELETE_STOP_FAILED_REASON, SNIPER_STOP_FAILED_REASON,
        )

        inst = _make_instance(status="running")
        resp, _ = _delete(mock_user, inst, stop_return={
            "status": "stop_failed", "reason": SNIPER_STOP_FAILED_REASON,
        })

        detail = resp.json()["detail"]
        assert DELETE_STOP_FAILED_REASON in detail
        # 무엇이 아직 도는지(코인 봇)를 고객이 알아야 스나이퍼 화면으로 갈 수 있다.
        assert "WILD_SNIPER" in detail

    def test_reason_missing_still_says_it_did_not_delete(self, mock_user):
        """사유가 비어 있어도 «안 지웠다» 는 사실은 말한다 — 지어내지는 않는다."""
        from app.services.instance_manager import DELETE_STOP_FAILED_REASON

        inst = _make_instance(status="running")
        resp, db = _delete(mock_user, inst, stop_return={"status": "stop_failed"})

        assert resp.status_code == 409
        assert resp.json()["detail"] == DELETE_STOP_FAILED_REASON
        db.delete.assert_not_called()

    def test_stop_raising_is_not_treated_as_stopped(self, mock_user):
        """★모르면 지우지 않는다(§178)★ 예전에는 `except: pass` 로 삼키고 지웠다."""
        from app.services.instance_manager import DELETE_STOP_UNKNOWN_REASON

        inst = _make_instance(status="running")
        resp, db = _delete(mock_user, inst, stop_side_effect=RuntimeError("DB 끊김"))

        assert resp.status_code == 409
        assert resp.json()["detail"] == DELETE_STOP_UNKNOWN_REASON
        db.delete.assert_not_called()

    def test_no_secret_or_raw_exception_text_in_body(self, mock_user):
        """예외 본문을 그대로 흘리지 않는다 — 고객에게 보일 말만 나간다."""
        inst = _make_instance(status="running")
        resp, _ = _delete(mock_user, inst,
                          stop_side_effect=RuntimeError("postgres://u:pw@h/db 끊김"))
        assert "postgres://" not in resp.text


class TestDeleteStillWorksWhenActuallyStopped:
    """★막기만 하면 안 된다★ 정말 멈춘 계좌는 그대로 지워져야 한다."""

    def test_running_but_stopped_cleanly_is_deleted(self, mock_user):
        inst = _make_instance(status="running")
        resp, db = _delete(mock_user, inst, stop_return={
            "status": "stopped", "instance_id": 7,
            "sniper": {"checked": True, "still_running": False},
        })

        assert resp.status_code == 204
        db.delete.assert_called_once_with(inst)
        db.commit.assert_called()

    def test_already_stopped_instance_never_calls_stop(self, mock_user):
        """이미 멈춘 계좌는 정지를 부르지도 않는다(예전과 같다)."""
        inst = _make_instance(status="stopped")
        resp, db = _delete(mock_user, inst, stop_return={"status": "stop_failed"})

        assert resp.status_code == 204
        db.delete.assert_called_once_with(inst)

    def test_paused_instance_is_deleted(self, mock_user):
        """일시정지도 'running' 이 아니다 — 예전 동작을 바꾸지 않는다."""
        inst = _make_instance(status="paused")
        resp, db = _delete(mock_user, inst)

        assert resp.status_code == 204
        db.delete.assert_called_once_with(inst)


class TestReasonLiteralsAreShared:
    """문구를 라우터에서 새로 짓지 않는다 — 정지 갈래와 같은 리터럴을 쓴다."""

    def test_route_does_not_invent_its_own_wording(self):
        import inspect
        from app.api.routes import instances as mod

        src = inspect.getsource(mod.delete_instance)
        assert "DELETE_STOP_FAILED_REASON" in src
        assert "DELETE_STOP_UNKNOWN_REASON" in src
        # 결과를 «값으로» 확인해야 한다 — 예외만 보면 안 된다.
        assert "stop_failed" in src

    def test_constants_are_not_empty(self):
        from app.services.instance_manager import (
            DELETE_STOP_FAILED_REASON, DELETE_STOP_UNKNOWN_REASON,
        )
        assert DELETE_STOP_FAILED_REASON.strip()
        assert DELETE_STOP_UNKNOWN_REASON.strip()
        assert DELETE_STOP_FAILED_REASON != DELETE_STOP_UNKNOWN_REASON
