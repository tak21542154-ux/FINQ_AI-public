"""자동 시작이 실패했을 때 «앱을 껐을 때도» 고객에게 알리는가 (2026-09-06 ⓔ/ⓖ).

★고친 문제★ `auto_start` 는 고객이 누른 적이 없는 갈래다. 실패 사유는 인스턴스
카드에 적히지만 **앱을 열어 그 화면까지 가야** 보인다 — 즉 못 뜬 줄도 모른 채 장이
지나갔다. 여기서는 「못 떴다」가 실제로 단말로 나가는지, 그리고 **보내지 못했을 때
보냈다고 말하지 않는지**(§178)를 못박는다.
"""
import pytest
from unittest.mock import MagicMock, patch

from app.services.instance_start_push import (
    PUSH_TITLE,
    auto_start_failure_message,
    send_auto_start_failure_push,
)


class TestMessage:
    def test_one_instance_names_it(self):
        msg = auto_start_failure_message(instances=[{"id": 7, "name": "코인 1호"}])
        assert msg["title"] == PUSH_TITLE
        assert "「코인 1호」" in msg["body"]
        assert "자동으로 시작되지 못했습니다" in msg["body"]
        assert msg["data"] == {"type": "instance_auto_start_failed",
                               "instance_id": "7", "count": "1"}

    def test_many_instances_are_one_message(self):
        """여러 대가 함께 못 뜨는 날이 있다 — 잠금화면을 같은 말로 덮지 않는다."""
        msg = auto_start_failure_message(instances=[
            {"id": 1, "name": "A"}, {"id": 2, "name": "B"}, {"id": 3, "name": "C"},
        ])
        assert "「A」 외 2개" in msg["body"]
        assert msg["data"]["count"] == "3"

    def test_no_name_is_not_invented(self):
        """이름을 모르면 지어내지 않고 번호로 부른다(§178)."""
        msg = auto_start_failure_message(instances=[{"id": 12, "name": ""}])
        assert "#12 인스턴스" in msg["body"]

    def test_long_name_is_cut_not_dropped(self):
        msg = auto_start_failure_message(instances=[{"id": 1, "name": "가" * 100}])
        assert "…" in msg["body"] and len(msg["body"]) < 200

    def test_nothing_to_say_is_not_a_message(self):
        assert auto_start_failure_message(instances=[]) is None
        assert auto_start_failure_message(instances=None) is None

    def test_reason_is_not_on_the_lock_screen(self):
        """사유는 예외 문자열에서 온다 — 무엇이 섞일지 모르므로 싣지 않는다."""
        msg = auto_start_failure_message(instances=[{"id": 1, "name": "A"}])
        assert "앱에서 사유를 확인해 주세요" in msg["body"]


class TestSendTruthfully:
    def test_sends_when_there_is_a_device(self):
        with patch("app.services.firebase_service.send_batch_push",
                   return_value={"success_count": 2, "failure_count": 0, "error": None}) as p:
            res = send_auto_start_failure_push(
                tokens=["a", "b"], instances=[{"id": 1, "name": "A"}])
        assert res == {"sent": 2, "failed": 0, "skipped": None, "error": None}
        assert p.call_args.kwargs["title"] == PUSH_TITLE

    def test_no_device_is_not_success(self):
        with patch("app.services.firebase_service.send_batch_push") as p:
            res = send_auto_start_failure_push(
                tokens=[], instances=[{"id": 1, "name": "A"}])
        assert res["skipped"] == "no_device" and res["sent"] == 0
        p.assert_not_called()

    def test_category_off_is_respected(self):
        """고객이 「시스템 알림」을 껐으면 보내지 않는다 — 끈 것은 고객의 선택이다."""
        with patch("app.services.firebase_service.send_batch_push") as p:
            res = send_auto_start_failure_push(
                tokens=["a"], instances=[{"id": 1, "name": "A"}], category_enabled=False)
        assert res["skipped"] == "category_off"
        p.assert_not_called()

    def test_firebase_not_configured_is_a_failure(self):
        with patch("app.services.firebase_service.send_batch_push",
                   return_value={"success_count": 0, "failure_count": 1,
                                 "error": "Firebase 미초기화"}):
            res = send_auto_start_failure_push(
                tokens=["a"], instances=[{"id": 1, "name": "A"}])
        assert res["sent"] == 0 and res["error"] == "Firebase 미초기화"

    def test_exception_is_not_swallowed_into_success(self):
        with patch("app.services.firebase_service.send_batch_push",
                   side_effect=RuntimeError("network down")):
            res = send_auto_start_failure_push(
                tokens=["a"], instances=[{"id": 1, "name": "A"}])
        assert res["sent"] == 0 and "network down" in res["error"]


def _db_with_tokens(tokens):
    db = MagicMock()
    db.query.return_value.filter.return_value.all.return_value = [(t,) for t in tokens]
    return db


class TestRunnerWiring:
    @pytest.mark.asyncio
    async def test_failed_instances_reach_the_owner(self):
        from app.services import auto_start_runner as mod

        with patch("app.api.routes.push.is_category_enabled", return_value=True), \
             patch("app.services.instance_start_push.send_auto_start_failure_push",
                   return_value={"sent": 1, "failed": 0, "skipped": None,
                                 "error": None}) as send:
            out = await mod._notify_failures(
                _db_with_tokens(["tok"]),
                [{"user_id": 5, "id": 1, "name": "A"},
                 {"user_id": 5, "id": 2, "name": "B"}],
            )
        assert list(out) == [5]
        # ★한 사람에게 한 번★ 두 대가 못 떠도 알림은 하나다.
        assert send.call_count == 1
        assert send.call_args.kwargs["instances"] == [{"id": 1, "name": "A"},
                                                      {"id": 2, "name": "B"}]

    @pytest.mark.asyncio
    async def test_each_owner_gets_only_their_own(self):
        from app.services import auto_start_runner as mod

        seen = {}

        def _send(*, tokens, instances, category_enabled=True):
            seen[len(seen)] = [i["id"] for i in instances]
            return {"sent": 1, "failed": 0, "skipped": None, "error": None}

        with patch("app.api.routes.push.is_category_enabled", return_value=True), \
             patch("app.services.instance_start_push.send_auto_start_failure_push",
                   side_effect=_send):
            await mod._notify_failures(
                _db_with_tokens(["tok"]),
                [{"user_id": 1, "id": 10, "name": "A"},
                 {"user_id": 2, "id": 20, "name": "B"}],
            )
        assert sorted(seen.values()) == [[10], [20]]

    @pytest.mark.asyncio
    async def test_category_off_does_not_read_tokens(self):
        from app.services import auto_start_runner as mod

        db = _db_with_tokens(["tok"])
        with patch("app.api.routes.push.is_category_enabled", return_value=False), \
             patch("app.services.instance_start_push.send_auto_start_failure_push",
                   return_value={"sent": 0, "failed": 0, "skipped": "category_off",
                                 "error": None}) as send:
            await mod._notify_failures(db, [{"user_id": 5, "id": 1, "name": "A"}])
        assert send.call_args.kwargs["tokens"] == []
        assert send.call_args.kwargs["category_enabled"] is False

    @pytest.mark.asyncio
    async def test_nothing_failed_sends_nothing(self):
        from app.services import auto_start_runner as mod
        with patch("app.services.instance_start_push.send_auto_start_failure_push") as send:
            assert await mod._notify_failures(MagicMock(), []) == {}
        send.assert_not_called()

    @pytest.mark.asyncio
    async def test_push_failure_does_not_break_auto_start(self):
        """★알림이 깨져도 자동 시작 결과는 사실 그대로다★"""
        from app.services import auto_start_runner as mod

        insts = [MagicMock(id=i, user_id=1, name=f"i{i}") for i in (1, 2)]
        db = MagicMock()
        db.query.return_value.filter.return_value.all.return_value = insts

        async def _start(db, iid, uid, *, auto=False):
            return {"status": "error", "reason": "키 없음"}

        with patch("app.db.database.SessionLocal", return_value=db), \
             patch("app.services.instance_manager.instance_manager.start_instance",
                   side_effect=_start), \
             patch("app.services.auto_start_runner._notify_failures",
                   side_effect=RuntimeError("push exploded")):
            stats = await mod.run_auto_start_once(delay_sec=0)
        # 알림이 터졌다고 started 를 늘려 적지 않는다. errors 도 그대로 2다.
        assert stats == {"started": 0, "skipped": 0, "errors": 2, "locked": 0}

    @pytest.mark.asyncio
    async def test_only_failed_instances_are_notified(self):
        """뜬 것을 못 떴다고 알리지 않는다."""
        from app.services import auto_start_runner as mod

        results = {1: {"status": "started"},
                   2: {"status": "error", "reason": "키 없음"},
                   3: {"status": "already_running"}}

        async def _start(db, iid, uid, *, auto=False):
            return results[iid]

        insts = [MagicMock(id=i, user_id=9, name=f"i{i}") for i in (1, 2, 3)]
        db = MagicMock()
        db.query.return_value.filter.return_value.all.return_value = insts
        captured = {}

        async def _notify(_db, failures):
            captured["failures"] = failures
            return {}

        with patch("app.db.database.SessionLocal", return_value=db), \
             patch("app.services.instance_manager.instance_manager.start_instance",
                   side_effect=_start), \
             patch("app.services.auto_start_runner._notify_failures", side_effect=_notify):
            stats = await mod.run_auto_start_once(delay_sec=0)
        assert stats == {"started": 1, "skipped": 1, "errors": 1, "locked": 0}
        # `MagicMock(name=...)` 은 mock 자신의 이름이라 값 비교가 안 된다 — 번호로 센다.
        assert [(f["user_id"], f["id"]) for f in captured["failures"]] == [(9, 2)]
