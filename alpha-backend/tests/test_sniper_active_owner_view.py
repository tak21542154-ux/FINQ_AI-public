"""`/api/sniper/active` 가 «누구의 어떤 계좌인가» 를 함께 준다.

지키는 것:
  1) 원래 칸(instance_id·running·positions·stats·config)은 한 개도 안 바뀐다.
  2) 계좌가 [정지] 인데 봇이 도는 회를 **표식으로** 드러낸다.
  3) 모르면 «정상» 이라고 하지 않는다 — 인스턴스 행이 없거나 조회를 못 하면
     None(모름)이고, 어긋남 집계에서도 빠진다(§178).
"""
import pytest

from app.services.sniper_admin_view import annotate_bots, count_inactive_instance_bots


def _bot(instance_id=1, running=True):
    return {
        "instance_id": instance_id,
        "running": running,
        "halted_reason": None,
        "tracked_symbols": ["BTC/USDT"],
        "positions": [],
        "stats": {"trades_total": 3, "pnl_today": 1.0},
        "config": {"api_key": "***"},
    }


def _info(status="running", username="hong", user_id=7, is_active=True, name="코인 계좌"):
    return {
        "instance_name": name,
        "instance_status": status,
        "user_id": user_id,
        "username": username,
        "user_is_active": is_active,
    }


class TestOriginalFieldsUntouched:
    def test_snapshot_fields_are_preserved(self):
        [out] = annotate_bots([_bot()], {1: _info()})
        for key in ("instance_id", "running", "halted_reason", "tracked_symbols",
                    "positions", "stats", "config"):
            assert out[key] == _bot()[key]

    def test_input_dict_is_not_mutated(self):
        original = _bot()
        annotate_bots([original], {1: _info()})
        assert "owner" not in original


class TestOwnerAttached:
    def test_owner_and_instance_status(self):
        [out] = annotate_bots([_bot()], {1: _info(status="running")})
        assert out["owner"] == {"user_id": 7, "username": "hong"}
        assert out["instance_name"] == "코인 계좌"
        assert out["instance_status"] == "running"
        assert out["account_locked"] is False

    def test_locked_account_is_flagged(self):
        [out] = annotate_bots([_bot()], {1: _info(is_active=False)})
        assert out["account_locked"] is True


class TestMismatch:
    def test_bot_running_on_stopped_instance(self):
        """계좌는 '중지' 인데 봇이 돈다 — 이 화면이 존재하는 이유다."""
        [out] = annotate_bots([_bot(running=True)], {1: _info(status="stopped")})
        assert out["bot_running_on_inactive_instance"] is True
        assert count_inactive_instance_bots([out]) == 1

    def test_running_instance_is_not_a_mismatch(self):
        [out] = annotate_bots([_bot(running=True)], {1: _info(status="running")})
        assert out["bot_running_on_inactive_instance"] is False
        assert count_inactive_instance_bots([out]) == 0

    def test_stopped_bot_on_stopped_instance_is_not_a_mismatch(self):
        """봇이 안 도는데 어긋났다고 하지 않는다(레지스트리는 멈춘 봇도 들고 있다)."""
        [out] = annotate_bots([_bot(running=False)], {1: _info(status="stopped")})
        assert out["bot_running_on_inactive_instance"] is False

    def test_paused_instance_counts_as_mismatch(self):
        [out] = annotate_bots([_bot()], {1: _info(status="paused")})
        assert out["bot_running_on_inactive_instance"] is True


class TestUnknownIsNotNormal:
    def test_missing_instance_row_is_unknown(self):
        [out] = annotate_bots([_bot(instance_id=99)], {1: _info()})
        assert out["owner"] is None
        assert out["instance_status"] is None
        assert out["account_locked"] is None
        assert out["bot_running_on_inactive_instance"] is None

    def test_lookup_failure_marks_every_bot_unknown(self):
        outs = annotate_bots([_bot(1), _bot(2)], None)
        assert all(o["bot_running_on_inactive_instance"] is None for o in outs)
        assert all(o["owner"] is None for o in outs)

    def test_unknown_is_excluded_from_the_count(self):
        """모르는 것을 어긋남으로도, 정상으로도 세지 않는다."""
        outs = annotate_bots([_bot(1), _bot(2)], {1: _info(status="stopped")})
        assert count_inactive_instance_bots(outs) == 1

    def test_user_row_missing_leaves_lock_unknown(self):
        """인스턴스는 있는데 소유자 행이 없다 — 잠겼다고도, 안 잠겼다고도 안 한다."""
        [out] = annotate_bots([_bot()], {1: _info(username=None, is_active=None)})
        assert out["account_locked"] is None
        assert out["owner"] == {"user_id": 7, "username": None}


class TestEmpty:
    def test_no_bots(self):
        assert annotate_bots([], {}) == []
        assert count_inactive_instance_bots([]) == 0
