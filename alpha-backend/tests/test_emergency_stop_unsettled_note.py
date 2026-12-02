"""긴급정지(/stop)가 «증권사에 내 주문이 남았다» 를 말하는가.

★고친 문제★ (2026-09-14 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ¹)
    [일시정지]·[중지] 는 멈춘 전략이 증권사에 남긴 미체결 주문을 한 문장으로
    말한다. 그런데 **가장 센 말인 긴급정지만 침묵했다** — `emergency_stop_all`
    이 `stop_instance` 의 응답 dict 를 통째로 버리고 인스턴스 id 만 담았기
    때문이다. 게다가 그 뒤 사용자 단위 sweep 이 멈추는 «인스턴스에 안 걸린
    전략» 의 미체결은 아예 세지도 않았다.

    → 고객은 /stop 을 눌러 「안전하게 정지했습니다」를 읽고 창을 닫는데,
      실돈 지정가 주문은 증권사에 그대로 살아 있었다.
"""

import asyncio

import pytest

from app.engine.scheduled_strategy_engine import (
    instance_emergency_stop_unsettled_note,
    instance_pause_unsettled_note,
)
from app.services import trade_telegram_notifier as tn


class TestSentence:
    def test_same_shape_as_pause_only_the_verb_differs(self):
        """★표 하나로 묶은 것이 실제로 한 벌인가★ 말만 갈리고 얼개는 같아야 한다."""
        report = {"strategies": 2, "uncounted": 0, "acked": 3, "submitting": 0}
        emergency = instance_emergency_stop_unsettled_note(report)
        pause = instance_pause_unsettled_note(report)
        assert emergency and pause
        assert emergency.replace("긴급정지", "일시정지") == pause

    def test_says_it_does_not_cancel_broker_orders(self):
        note = instance_emergency_stop_unsettled_note(
            {"strategies": 1, "uncounted": 0, "acked": 2, "submitting": 1}
        )
        assert "긴급정지는 이미 낸 주문을 취소하지 않습니다" in note
        assert "2건" in note and "1건" in note

    def test_uncounted_is_not_reported_as_zero(self):
        """★못 센 것과 없는 것은 다르다★ (§178)"""
        note = instance_emergency_stop_unsettled_note(
            {"strategies": 3, "uncounted": 3, "acked": 0, "submitting": 0}
        )
        assert "확인하지 못했습니다" in note

    def test_silent_when_nothing_to_say(self):
        assert instance_emergency_stop_unsettled_note(
            {"strategies": 2, "uncounted": 0, "acked": 0, "submitting": 0}
        ) is None
        assert instance_emergency_stop_unsettled_note(
            {"strategies": 0, "uncounted": 0, "acked": 0, "submitting": 0}
        ) is None


class TestTelegramMessage:
    def test_unchanged_when_there_is_no_note(self):
        """할 말이 없으면 종전과 글자 하나 다르지 않다."""
        before = tn._format_emergency_stop_msg([1], [], "사유")
        assert "⚠️ 긴급정지" not in before
        assert "실행중 전략을 안전하게 정지했습니다." in before

    def test_note_is_shown_and_closing_line_stops_claiming_safety(self):
        msg = tn._format_emergency_stop_msg([1], [], "사유", "긴급정지는 이미 낸 주문을 취소하지 않습니다 — X")
        assert "긴급정지는 이미 낸 주문을 취소하지 않습니다 — X" in msg
        # 미체결이 남았는데 「안전하게 정지했습니다」로 끝나면 거짓이다.
        assert "안전하게 정지했습니다" not in msg
        assert "증권사에 이미 낸 주문은 그대로입니다" in msg


class _Row:
    def __init__(self, sid, status="running", user_id=7):
        self.id = sid
        self.user_id = user_id
        self.status = status
        self.note = ""


class _Query:
    def __init__(self, rows, boom=False):
        self._rows = rows
        self._boom = boom

    def filter(self, *a, **k):
        return self

    def all(self):
        if self._boom:
            raise RuntimeError("세션이 깨졌다")
        return self._rows


class _DB:
    """질의 네 갈래를 **인자 모양으로** 갈라 답한다 — 순서에 기대지 않는다.

      · `query(TradingInstance)`                      → 러닝 인스턴스 목록
      · `query(ScheduledStrategy.id, .instance_id)`   → 정지 «전» 스냅샷
      · `query(ScheduledStrategy.id)`                 → 정지 실패 계좌 확인
      · `query(ScheduledStrategy)`                    → 사용자 단위 sweep
    """

    def __init__(self, instances, strategies, active=None, verified=None, boom=()):
        self._instances = instances
        self._strategies = strategies
        self._active = active or []      # [(strategy_id, instance_id), ...]
        self._verified = verified or []  # [(strategy_id,), ...] — 지금 'paused' 인 것
        self._boom = set(boom)
        self.committed = 0

    def query(self, *a, **k):
        if len(a) >= 2:
            return _Query(self._active, "active" in self._boom)
        first = a[0] if a else None
        if isinstance(first, type):
            if "Instance" in first.__name__:
                return _Query(self._instances)
            return _Query(self._strategies, "sweep" in self._boom)
        return _Query(self._verified, "verify" in self._boom)

    def commit(self):
        self.committed += 1

    def rollback(self):
        pass

    def close(self):
        pass


class _Manager:
    """`stop_instance` 가 [중지] 와 같은 응답을 돌려준다. `raises` 는 예외로 죽는 계좌."""

    def __init__(self, paused_by_instance, raises=()):
        self._map = paused_by_instance
        self._raises = set(raises)
        self.calls = []

    async def stop_instance(self, db, instance_id, user_id):
        self.calls.append(instance_id)
        if instance_id in self._raises:
            raise RuntimeError("봇 정지 실패")
        return {
            "status": "stopped",
            "instance_id": instance_id,
            "paused_strategies": self._map.get(instance_id, []),
        }


def _run(db, manager):
    return asyncio.run(
        tn.emergency_stop_all(user_id=7, manager=manager, db=db, notify=False)
    )


class TestAggregation:
    def test_counts_instance_strategies_and_sweep_strategies_once(self, monkeypatch):
        """★계좌를 건너 한 문장★ — 인스턴스가 멈춘 전략과 sweep 이 멈춘 전략을
        같은 합계에 넣고, 중복은 한 번만 센다."""
        seen = {}

        def _report(db, ids):
            seen["ids"] = list(ids)
            return {"strategies": len(ids), "uncounted": 0,
                    "acked": 4, "submitting": 0}

        monkeypatch.setattr(
            "app.engine.scheduled_strategy_engine.instance_pause_unsettled_report",
            _report,
        )
        db = _DB([_Row(11), _Row(12)], [_Row(30, "running")])
        manager = _Manager({11: [10, 20], 12: [20, 21]})

        out = _run(db, manager)

        # 20 은 두 계좌 응답에 모두 있었지만 한 번만 센다. 30 은 sweep 몫.
        assert seen["ids"] == [10, 20, 21, 30]
        assert "증권사에 낸 주문 4건" in out["open_orders_note"]
        assert out["stopped"] == [11, 12]

    def test_note_is_empty_when_nothing_was_halted(self, monkeypatch):
        """★없는 것을 말하지 않는다★ 멈춘 전략이 없으면 세지도 않는다."""
        called = []
        monkeypatch.setattr(
            "app.engine.scheduled_strategy_engine.instance_pause_unsettled_report",
            lambda db, ids: called.append(ids) or {},
        )
        out = _run(_DB([], []), _Manager({}))
        assert out["open_orders_note"] == ""
        assert called == []

    def test_counting_failure_does_not_break_the_stop_and_is_not_silent(
        self, monkeypatch
    ):
        """★긴급정지가 이것 때문에 실패하면 안 된다★ — 그리고 못 센 사실은 말한다."""

        def _boom(db, ids):
            raise RuntimeError("원장 조회 실패")

        monkeypatch.setattr(
            "app.engine.scheduled_strategy_engine.instance_pause_unsettled_report",
            _boom,
        )
        out = _run(_DB([_Row(11)], []), _Manager({11: [10, 11]}))
        assert out["status"] == "stopped"
        assert out["stopped"] == [11]
        assert "확인하지 못했습니다" in out["open_orders_note"]

    def test_result_always_carries_the_field(self):
        out = _run(_DB([], []), _Manager({}))
        assert "open_orders_note" in out


class TestStopFailedAccounts:
    """★정지에 «실패» 한 계좌일수록 미체결이 남는다★ (BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ¹ᵃ)

    `stop_instance` 가 예외로 죽으면 `paused_strategies` 를 못 받는다. 그런데 그
    함수는 예외 **전에** 전략을 'paused' 로 커밋했을 수 있고, 그렇게 멈춘 전략은
    뒤 sweep(`ACTIVE_STATUSES`)도 못 본다 — 둘 다 놓치면 그 계좌의 미체결은
    아무 데서도 세이지 않았다.
    """

    def _patch_report(self, monkeypatch, seen):
        def _report(db, ids):
            seen["ids"] = list(ids)
            return {"strategies": len(ids), "uncounted": 0,
                    "acked": 5, "submitting": 0}

        monkeypatch.setattr(
            "app.engine.scheduled_strategy_engine.instance_pause_unsettled_report",
            _report,
        )

    def test_strategies_paused_before_the_exception_are_counted(self, monkeypatch):
        """예외 전에 이미 멈춰진 전략(10)은 합계에 들어간다 — 예전엔 통째로 빠졌다."""
        seen = {}
        self._patch_report(monkeypatch, seen)
        db = _DB(
            [_Row(11)],
            [],                          # sweep 이 잡을 것은 없다
            active=[(10, 11), (20, 11)],  # 멈추기 «전» 에 돌던 전략
            verified=[(10,)],             # 예외 전에 'paused' 로 커밋된 것
        )
        out = _run(db, _Manager({}, raises={11}))

        assert out["failed"] == [11] and out["stopped"] == []
        assert seen["ids"] == [10]
        assert "증권사에 낸 주문 5건" in out["open_orders_note"]

    def test_still_active_strategies_are_left_to_the_sweep_and_counted_once(
        self, monkeypatch
    ):
        """아직 안 멈춘 전략은 여기서 세지 않는다 — sweep 이 잡고, 합계엔 한 번만."""
        seen = {}
        self._patch_report(monkeypatch, seen)
        db = _DB(
            [_Row(11)],
            [_Row(20, "running"), _Row(21, "running")],  # sweep 몫
            active=[(20, 11), (21, 11)],
            verified=[(20,)],  # 20 은 예외 전에 멈췄고, sweep 도 같은 id 를 본다
        )
        out = _run(db, _Manager({}, raises={11}))

        assert seen["ids"] == [20, 21]  # 20 이 두 번 세이지 않는다

    def test_verification_failure_is_not_reported_as_zero(self, monkeypatch):
        """★못 센 것을 «없다» 로 바꾸지 않는다★ (§178) 확인 질의가 터진 갈래."""
        called = []
        monkeypatch.setattr(
            "app.engine.scheduled_strategy_engine.instance_pause_unsettled_report",
            lambda db, ids: called.append(list(ids)) or {},
        )
        db = _DB([_Row(11)], [], active=[(10, 11), (20, 11)], boom=("verify",))
        out = _run(db, _Manager({}, raises={11}))

        assert out["status"] == "stopped"   # 긴급정지 자체는 이것 때문에 실패하지 않는다
        assert out["failed"] == [11]
        assert called == []                 # 셀 수 있는 전략이 없으니 원장을 안 뒤진다
        assert "2건" in out["open_orders_note"]
        assert "확인하지 못했습니다" in out["open_orders_note"]

    def test_snapshot_failure_does_not_break_the_stop(self):
        """스냅샷을 못 읽어도 긴급정지는 끝까지 간다(§178: 지어내지 않는다)."""
        db = _DB([_Row(11)], [], boom=("active",))
        out = _run(db, _Manager({}, raises={11}))

        assert out["status"] == "stopped" and out["failed"] == [11]
        assert out["open_orders_note"] == ""

    def test_successful_accounts_are_unchanged(self, monkeypatch):
        """성공한 계좌 갈래는 종전과 똑같다 — 스냅샷이 있어도 두 번 세지 않는다."""
        seen = {}
        self._patch_report(monkeypatch, seen)
        db = _DB([_Row(11)], [], active=[(10, 11)], verified=[(10,)])
        out = _run(db, _Manager({11: [10]}))

        assert out["stopped"] == [11] and out["failed"] == []
        assert seen["ids"] == [10]


class TestNotify:
    def test_sent_message_carries_the_note(self, monkeypatch):
        sent = {}

        monkeypatch.setattr(tn, "_resolve_chat_id", lambda uid: "chat-1")

        async def _send(chat_id, text):
            sent["text"] = text
            return True

        monkeypatch.setattr(tn, "_send_async", _send)
        monkeypatch.setattr(
            "app.engine.scheduled_strategy_engine.instance_pause_unsettled_report",
            lambda db, ids: {"strategies": len(ids), "uncounted": 0,
                             "acked": 0, "submitting": 2},
        )
        db = _DB([_Row(11)], [])
        out = asyncio.run(
            tn.emergency_stop_all(user_id=7, manager=_Manager({11: [10]}),
                                  db=db, notify=True)
        )
        assert out["notified"] is True
        assert "전송 결과가 확정되지 않았습니다" in sent["text"]
        assert "안전하게 정지했습니다" not in sent["text"]


@pytest.mark.parametrize("bad", [None, "nope", 123])
def test_old_manager_without_dict_response_still_works(bad):
    """응답이 dict 가 아닌 매니저(옛 구현·테스트 더블)에서도 터지지 않는다."""

    class _M:
        async def stop_instance(self, db, instance_id, user_id):
            return bad

    out = _run(_DB([_Row(11)], []), _M())
    assert out["stopped"] == [11]
    assert out["open_orders_note"] == ""


class _FailingManager:
    """`stop_instance` 가 **예외 없이** `status:'stop_failed'` 를 «값으로» 내는 매니저.

    실제 `stop_instance` 의 두 갈래 그대로다 — 엔진 task 가 5초 안에 안 끊겼거나
    (`STOP_TIMEOUT_REASON`), 코인 봇이 아직 도는 갈래(`SNIPER_STOP_FAILED_REASON`).
    """

    def __init__(self, fail_reasons, paused_by_instance=None):
        self._fail = dict(fail_reasons)
        self._map = paused_by_instance or {}

    async def stop_instance(self, db, instance_id, user_id):
        out = {"instance_id": instance_id,
               "paused_strategies": self._map.get(instance_id, [])}
        if instance_id in self._fail:
            out["status"] = "stop_failed"
            out["reason"] = self._fail[instance_id]
            return out
        out["status"] = "stopped"
        return out


class TestStopFailedIsNotCountedAsStopped:
    """★§178★ 멈추지 못한 계좌를 「정지됨」으로 세지 않는다.

    (BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ¹ᵃ¹) `stop_instance` 는 못 멈춰도 **예외를 던지지
    않는다**. 예전에는 응답의 `status` 를 보지 않고 무조건 `stopped` 에 담았다 —
    실계좌에서는 계속 주문이 나가는데 고객은 「전부 멈췄다」를 읽었다.
    """

    def test_stop_failed_goes_to_failed_not_stopped(self):
        db = _DB([_Row(11), _Row(12)], [])
        out = _run(db, _FailingManager({12: "봇이 아직 돕니다"}))
        assert out["stopped"] == [11]
        assert out["failed"] == [12]
        assert out["count"] == 1
        assert out["stop_failed_reasons"][12] == "봇이 아직 돕니다"

    def test_paused_strategies_of_a_failed_stop_are_still_counted(self, monkeypatch):
        """★실패한 계좌가 이미 멈춘 전략은 미체결 합계에서 빠지면 안 된다★

        그 갈래도 `paused_strategies` 를 싣고 돌아온다 — 실패로 옮겼다고 버리지 않는다.
        """
        seen = {}

        def _report(db, ids):
            seen["ids"] = list(ids)
            return {"strategies": len(ids), "uncounted": 0,
                    "acked": 3, "submitting": 0}

        monkeypatch.setattr(
            "app.engine.scheduled_strategy_engine.instance_pause_unsettled_report",
            _report,
        )
        db = _DB([_Row(11)], [])
        out = _run(db, _FailingManager({11: "엔진이 안 끊겼습니다"}, {11: [40, 41]}))
        assert out["failed"] == [11] and out["stopped"] == []
        assert seen["ids"] == [40, 41]
        assert "증권사에 낸 주문 3건" in out["open_orders_note"]

    def test_message_says_what_is_still_running_per_reason(self):
        """「정지 실패 2건」만으로는 고객이 무엇을 해야 할지 모른다."""
        msg = tn._format_emergency_stop_msg(
            [1], [2, 3, 4], "사유",
            failed_reasons={2: "봇이 아직 돕니다", 3: "봇이 아직 돕니다"},
        )
        assert "정지 실패: <b>3</b>건" in msg
        # 같은 사유는 한 줄로 묶는다.
        assert "<code>2, 3</code>: 봇이 아직 돕니다" in msg
        # 4 번은 사유를 «모른다» — 지어내지 않는다.
        assert "4</code>:" not in msg

    def test_message_unchanged_when_reasons_are_not_given(self):
        """옛 호출부는 글자 하나 달라지지 않는다."""
        before = tn._format_emergency_stop_msg([1], [2], "사유")
        assert "정지 실패: <b>1</b>건" in before
        assert "   • <code>2</code>:" not in before


class _PoisonableDB(_DB):
    """SQLAlchemy 세션의 «롤백 대기» 를 흉내낸다 — 실물과 같은 규칙이다.

    `stop_instance` 안의 `db.commit()` 이 터지면 실제 세션은 `is_active` 가 False 가
    되고 **롤백을 부르기 전까지 모든 질의가 `PendingRollbackError` 로 터진다.**
    """

    def __init__(self, *a, rollback_fails=False, **k):
        super().__init__(*a, **k)
        self.is_active = True
        self.rollbacks = 0
        self._rollback_fails = rollback_fails

    def poison(self):
        """커밋이 터진 직후 상태 — 롤백 전까지 아무 질의도 못 받는다."""
        self.is_active = False

    def query(self, *a, **k):
        if not self.is_active:
            raise RuntimeError("PendingRollbackError: 롤백 전까지 쓸 수 없다")
        return super().query(*a, **k)

    def commit(self):
        if not self.is_active:
            raise RuntimeError("PendingRollbackError: 롤백 전까지 쓸 수 없다")
        return super().commit()

    def rollback(self):
        self.rollbacks += 1
        if self._rollback_fails:
            raise RuntimeError("롤백도 실패했다")
        self.is_active = True


class _CommitBoomManager:
    """`stop_instance` 가 **커밋에서** 터지는 매니저 — 세션을 깨 놓고 예외를 던진다.

    건강한 계좌도 실물처럼 **세션을 먼저 읽는다**(`db.query`) — 앞 계좌가 세션을
    깨 놓았으면 바로 그 자리에서 터진다.
    """

    def __init__(self, poisons=(), raises=(), paused_by_instance=None):
        self._poisons = set(poisons)
        self._raises = set(raises)
        self._map = paused_by_instance or {}
        self.calls = []

    async def stop_instance(self, db, instance_id, user_id):
        self.calls.append(instance_id)
        db.query(_Row)                      # 실물처럼 인스턴스를 먼저 읽는다
        if instance_id in self._poisons:
            db.poison()                     # db.commit() 이 터진 직후와 같다
            raise RuntimeError("db.commit() 이 터졌다")
        if instance_id in self._raises:
            raise RuntimeError("봇 정지 실패")   # 세션은 멀쩡하다
        return {"status": "stopped", "instance_id": instance_id,
                "paused_strategies": self._map.get(instance_id, [])}


class TestBrokenSessionDoesNotStopTheStop:
    """★계좌 하나의 커밋 실패가 긴급정지 전체를 못 멈추게 만들면 안 된다★

    (BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ¹ᵃ²) `stop_instance` 가 `db.commit()` 에서 터지면
    세션은 롤백 전까지 질의를 못 받는다. 예전에는 루프가 그 세션을 그대로 들고
    다음 계좌로 가서, 남은 계좌와 sweep 이 **전부** 덩달아 못 멈췄다.
    """

    def _patch_report(self, monkeypatch):
        monkeypatch.setattr(
            "app.engine.scheduled_strategy_engine.instance_pause_unsettled_report",
            lambda db, ids: {"strategies": len(list(ids)), "uncounted": 0,
                             "acked": 0, "submitting": 0},
        )

    def test_remaining_accounts_are_still_stopped(self, monkeypatch):
        """첫 계좌가 세션을 깨도 뒤의 두 계좌는 실제로 멈춘다."""
        self._patch_report(monkeypatch)
        db = _PoisonableDB([_Row(11), _Row(12), _Row(13)], [])
        manager = _CommitBoomManager(poisons={11})

        out = _run(db, manager)

        assert out["failed"] == [11]
        assert out["stopped"] == [12, 13]
        assert db.rollbacks == 1

    def test_sweep_still_pauses_strategies_not_attached_to_an_instance(
        self, monkeypatch
    ):
        """★가장 나쁜 갈래★ — 인스턴스에 안 걸린 전략이 하나도 안 멈추던 자리다."""
        self._patch_report(monkeypatch)
        db = _PoisonableDB([_Row(11)], [_Row(30, "running"), _Row(31, "running")])

        out = _run(db, _CommitBoomManager(poisons={11}))

        assert out["failed"] == [11]
        assert out["paused_strategies"] == [30, 31]
        assert out["strategy_stop_error"] == ""

    def test_healthy_session_is_not_rolled_back(self, monkeypatch):
        """멀쩡한 세션은 건드리지 않는다 — 다른 계좌의 커밋 대기분을 버리지 않는다."""
        self._patch_report(monkeypatch)
        db = _PoisonableDB([_Row(11), _Row(12)], [])

        out = _run(db, _CommitBoomManager(raises={11}))

        assert out["failed"] == [11] and out["stopped"] == [12]
        assert db.rollbacks == 0

    def test_rollback_failure_does_not_derail_and_is_not_silent(self, monkeypatch):
        """롤백마저 실패해도 긴급정지는 결과를 돌려준다 — 그리고 «멈췄다» 고 하지 않는다."""
        self._patch_report(monkeypatch)
        db = _PoisonableDB([_Row(11), _Row(12)], [_Row(30, "running")],
                           rollback_fails=True)

        out = _run(db, _CommitBoomManager(poisons={11}))

        assert out["failed"] == [11, 12]
        assert out["stopped"] == []
        assert out["paused_strategies"] == []      # 멈추지 못한 것을 세지 않는다(§178)
        assert out["strategy_stop_error"] != ""    # 못 멈춘 사실을 남긴다


class TestStrategyStopErrorIsSpoken:
    """★§178 가짜 성공이 남아 있던 마지막 자리★ (2026-09-14 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ¹ᵃ²ᵃ)

    예약매매 일시정지 커밋이 통째로 터지면 그 전략들은 롤백되어 **계속 돈다.**
    백엔드는 그 사실을 `strategy_stop_error` 에 담아 두고 텔레그램 답장은 이미
    말하는데, **알림 메시지만** 한 글자도 말하지 않았다 — 「🛑 긴급정지 완료 …
    ℹ️ 실행중 전략을 안전하게 정지했습니다」 그대로 나갔다.
    """

    def test_message_says_strategies_may_still_be_running(self):
        msg = tn._format_emergency_stop_msg(
            [1], [], "사유", strategy_stop_error="PendingRollbackError: ...",
        )
        assert "예약 매매 일시정지 중 오류" in msg
        assert "계속 주문이 나갈 수 있습니다" in msg
        # ★여기서 「안전하게 정지했습니다」로 끝내면 거짓이다★
        assert "안전하게 정지했습니다" not in msg
        assert "멈추지 못했을 수 있습니다" in msg

    def test_raw_exception_text_is_not_sent_to_the_customer(self):
        """오류 원문에는 DB 경로·연결 문자열이 섞여 나갈 수 있다 — 싣지 않는다."""
        msg = tn._format_emergency_stop_msg(
            [1], [], "사유",
            strategy_stop_error="could not connect: postgresql://u:pw@10.0.0.1/db",
        )
        assert "postgresql://" not in msg and "pw@" not in msg

    def test_message_unchanged_when_there_was_no_error(self, monkeypatch):
        """옛 갈래는 글자 하나 달라지지 않는다.

        ★시계를 멈춘다 — 안 그러면 이 시험이 «가끔» 터진다★ (2026-09-17 실측)
        `_format_emergency_stop_msg` 는 본문에 `🕒 {ts} (UTC)` 를 넣고, `ts` 는
        `datetime.now(timezone.utc).isoformat()` 이다. 두 번 부르면 그 사이에
        시계가 움직일 수 있으므로 **두 메시지가 달라진다** — 비교하려는 것은
        「문구」인데 「시각」 때문에 깨진다.

        ★추측이 아니라 세어 봤다★ 이 PC 에서 20,000번 돌려 **137번(0.7%)** 달랐다.
        전수 pytest 는 9,900개를 26분 동안 돌리므로 그만큼 느려지고, 실제로
        09-16 22:00 전수에서 **이 시험 하나만** 실패했다(나머지 9,891개 통과).
        그 실패가 「전수 초록 확인 후 배포」 게이트를 막아 그날 고친 것들이
        운영에 못 나갔다.

        같은 값을 돌려주게 고정하면 시각과 무관하게 문구만 비교한다.
        """
        monkeypatch.setattr(tn, "_utc_now_iso", lambda: "2026-09-17T00:00:00+00:00")
        before = tn._format_emergency_stop_msg([1], [], "사유")
        after = tn._format_emergency_stop_msg([1], [], "사유", strategy_stop_error="")
        assert before == after
        assert "실행중 전략을 안전하게 정지했습니다." in after

    def test_open_orders_note_and_error_can_both_be_said(self):
        """둘 다 사실이면 둘 다 말한다 — 끝줄은 더 나쁜 쪽(못 멈춤)을 따른다."""
        msg = tn._format_emergency_stop_msg(
            [1], [], "사유",
            open_orders_note="긴급정지는 이미 낸 주문을 취소하지 않습니다 — X",
            strategy_stop_error="boom",
        )
        assert "긴급정지는 이미 낸 주문을 취소하지 않습니다" in msg
        assert "예약 매매 일시정지 중 오류" in msg
        assert "멈추지 못했을 수 있습니다" in msg

    def test_sent_notification_carries_it_end_to_end(self, monkeypatch):
        """★실제로 나가는 글자★ — 롤백마저 실패한 갈래에서 알림이 무엇을 말하는가."""
        sent = {}
        monkeypatch.setattr(tn, "_resolve_chat_id", lambda uid: "chat-1")

        async def _send(chat_id, text):
            sent["text"] = text
            return True

        monkeypatch.setattr(tn, "_send_async", _send)
        monkeypatch.setattr(
            "app.engine.scheduled_strategy_engine.instance_pause_unsettled_report",
            lambda db, ids: {"strategies": len(ids), "uncounted": 0,
                             "acked": 0, "submitting": 0},
        )
        db = _PoisonableDB([_Row(11), _Row(12)], [_Row(30, "running")],
                           rollback_fails=True)
        out = asyncio.run(
            tn.emergency_stop_all(user_id=7, manager=_CommitBoomManager(poisons={11}),
                                  db=db, notify=True)
        )

        assert out["strategy_stop_error"] != ""
        assert out["notified"] is True
        assert "계속 주문이 나갈 수 있습니다" in sent["text"]
        assert "안전하게 정지했습니다" not in sent["text"]


class TestTitleDoesNotSaySuccessWhenItFailed:
    """★미리보기만 보는 고객★ (2026-09-14 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ¹ᵃ²ᵃ′)

    텔레그램 잠금화면·대화목록은 **첫 줄**만 보여 준다. 본문에 「계속 주문이
    나갈 수 있습니다」를 아무리 적어도, 첫 줄이 「긴급정지 완료」면 본문을 안 연
    고객은 성공으로 읽는다 — 긴급정지에서 가장 나쁜 거짓이다(§178).
    """

    def test_title_when_an_account_did_not_stop(self):
        msg = tn._format_emergency_stop_msg([1], [2], "사유")
        assert msg.splitlines()[0] == "🛑 <b>긴급정지 — 일부가 안 멈췄습니다</b>"

    def test_title_when_scheduled_strategies_may_still_run(self):
        msg = tn._format_emergency_stop_msg([1], [], "사유", strategy_stop_error="boom")
        assert msg.splitlines()[0] == "🛑 <b>긴급정지 — 예약 매매는 못 멈췄을 수 있습니다</b>"

    def test_failed_account_wins_the_title_when_both_are_true(self):
        """둘 다 사실이면 «계좌가 안 멈췄다» 가 첫 줄이다 — 본문은 둘 다 말한다."""
        msg = tn._format_emergency_stop_msg([1], [2], "사유", strategy_stop_error="boom")
        assert msg.splitlines()[0] == "🛑 <b>긴급정지 — 일부가 안 멈췄습니다</b>"
        assert "예약 매매 일시정지 중 오류" in msg

    def test_title_unchanged_when_everything_actually_stopped(self):
        """옛 갈래는 글자 하나 달라지지 않는다 — 미체결 안내만 붙은 경우도 같다."""
        assert tn._format_emergency_stop_msg([1], [], "사유").splitlines()[0] == (
            "🛑 <b>긴급정지 완료</b>")
        with_note = tn._format_emergency_stop_msg(
            [1], [], "사유", "긴급정지는 이미 낸 주문을 취소하지 않습니다 — X")
        # 전략은 실제로 멈췄다 — 「완료」는 거짓이 아니다(미체결은 본문이 말한다).
        assert with_note.splitlines()[0] == "🛑 <b>긴급정지 완료</b>"

    def test_sent_notification_title_carries_it_end_to_end(self, monkeypatch):
        """★실제로 나가는 첫 줄★ — 롤백마저 실패한 갈래."""
        sent = {}
        monkeypatch.setattr(tn, "_resolve_chat_id", lambda uid: "chat-1")

        async def _send(chat_id, text):
            sent["text"] = text
            return True

        monkeypatch.setattr(tn, "_send_async", _send)
        monkeypatch.setattr(
            "app.engine.scheduled_strategy_engine.instance_pause_unsettled_report",
            lambda db, ids: {"strategies": len(ids), "uncounted": 0,
                             "acked": 0, "submitting": 0},
        )
        db = _PoisonableDB([_Row(11), _Row(12)], [_Row(30, "running")],
                           rollback_fails=True)
        out = asyncio.run(
            tn.emergency_stop_all(user_id=7, manager=_CommitBoomManager(poisons={11}),
                                  db=db, notify=True)
        )

        assert out["notified"] is True
        assert "완료" not in sent["text"].splitlines()[0]
