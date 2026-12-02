"""계좌 [일시정지] 뒤에 증권사에 남는 주문을 고객에게 말해 주는 한 벌.

BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ² — `pause_strategies_for_instance` 는 그 계좌의 예약매매
전략을 한꺼번에 'paused' 로 두지만 **증권사에 이미 나간 지정가 주문은 그대로 살아
있다.** 취소 경로는 이미 그 사실을 말하는데(`scheduled_cancel_unsettled_note`)
일시정지 응답에는 「전략 N건도 함께 멈췄습니다」밖에 없었다.

★「취소됐지만」으로 시작하면 안 된다★ 일시정지는 되돌릴 수 있다.
★못 센 전략을 「0건」으로 합치지 않는다(§178).★
"""
from app.engine.scheduled_strategy_engine import (
    instance_pause_unsettled_note,
    instance_pause_unsettled_report,
    instance_stop_unsettled_note,
)


class _Row:
    def __init__(self, status):
        self.status = status


class _DB:
    """전략 id → 미확정 행 목록. 값이 예외면 그 전략은 «못 센다»."""

    def __init__(self, by_id):
        self._by_id = by_id
        self._sid = None

    # `find_unsettled_executions` 가 쓰는 만큼만 흉내낸다.
    def query(self, *_a, **_k):
        return self

    def filter(self, *args, **_k):
        # 두 번째 조건에 전략 id 비교가 들어온다 — 흉내 세션은 순서를 모른다.
        for a in args:
            right = getattr(a, "right", None)
            val = getattr(right, "value", None)
            if isinstance(val, int):
                self._sid = val
        return self

    def order_by(self, *_a, **_k):
        return self

    def all(self):
        v = self._by_id.get(self._sid, [])
        if isinstance(v, Exception):
            raise v
        return v


# ── 합계를 내는 쪽 ────────────────────────────────────────────────────────────

def test_report_sums_across_strategies():
    db = _DB({1: [_Row("acked"), _Row("submitting")], 2: [_Row("acked")]})
    r = instance_pause_unsettled_report(db, [1, 2])
    assert r == {"strategies": 2, "uncounted": 0, "acked": 2, "submitting": 1}


def test_report_counts_uncountable_strategies_separately():
    """못 센 전략은 0 으로 합치지 않는다 — 「없다」와 「모른다」는 다른 사실이다."""
    db = _DB({1: [_Row("acked")], 2: RuntimeError("db down")})
    r = instance_pause_unsettled_report(db, [1, 2])
    assert r["acked"] == 1
    assert r["uncounted"] == 1


def test_report_of_empty_list_is_all_zero():
    assert instance_pause_unsettled_report(_DB({}), []) == {
        "strategies": 0, "uncounted": 0, "acked": 0, "submitting": 0,
    }


# ── 문장을 만드는 쪽 ──────────────────────────────────────────────────────────

def test_no_strategy_paused_says_nothing():
    """멈춘 전략이 없으면 종전 응답과 글자 하나 다르지 않아야 한다."""
    assert instance_pause_unsettled_note(
        {"strategies": 0, "uncounted": 0, "acked": 0, "submitting": 0}
    ) is None


def test_all_counted_and_nothing_left_says_nothing():
    assert instance_pause_unsettled_note(
        {"strategies": 3, "uncounted": 0, "acked": 0, "submitting": 0}
    ) is None


def test_acked_is_reported_with_count():
    note = instance_pause_unsettled_note(
        {"strategies": 2, "uncounted": 0, "acked": 4, "submitting": 0}
    )
    assert "4건" in note
    # 일시정지는 되돌릴 수 있다 — 「취소됐」로 시작하면 전략이 끝난 것으로 읽힌다.
    assert "취소됐" not in note
    assert "일시정지는 이미 낸 주문을 취소하지 않습니다" in note


def test_both_kinds_are_reported():
    note = instance_pause_unsettled_note(
        {"strategies": 2, "uncounted": 0, "acked": 2, "submitting": 3}
    )
    assert "2건" in note and "3건" in note


def test_submitting_only_does_not_claim_broker_accepted():
    note = instance_pause_unsettled_note(
        {"strategies": 1, "uncounted": 0, "acked": 0, "submitting": 1}
    )
    assert "전송 결과가 확정되지 않았습니다" in note


def test_uncounted_only_does_not_claim_zero():
    note = instance_pause_unsettled_note(
        {"strategies": 2, "uncounted": 2, "acked": 0, "submitting": 0}
    )
    assert "확인하지 못했습니다" in note
    assert "0건" not in note


def test_uncounted_is_added_even_when_some_were_counted():
    note = instance_pause_unsettled_note(
        {"strategies": 3, "uncounted": 1, "acked": 2, "submitting": 0}
    )
    assert "2건" in note
    assert "전략 1건은 남은 주문을 확인하지 못했습니다." in note


def test_garbage_input_says_nothing():
    assert instance_pause_unsettled_note(None) is None
    assert instance_pause_unsettled_note("acked") is None
    # bool 은 숫자로 받아 주지 않는다(`_unsettled_count` 규칙).
    assert instance_pause_unsettled_note(
        {"strategies": True, "uncounted": 0, "acked": 1, "submitting": 0}
    ) is None


# ── [중지] 도 같은 자리를 말한다 (BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ) ────────────────────
#
# `stop_instance` 는 일시정지와 **같은** `pause_strategies_for_instance` 를 부른다 —
# 전략 상태만 바뀌고 증권사에 나간 지정가 주문은 그대로다. 그런데 더 센 말인 [중지] 가
# 침묵하고 있었다. 세는 규칙(report)은 갈래와 무관하므로 한 벌 그대로 쓴다.


def test_stop_note_does_not_call_itself_a_pause():
    """[중지] 문장이 「일시정지」로 시작하면 되돌릴 수 있는 것처럼 읽힌다."""
    note = instance_stop_unsettled_note(
        {"strategies": 2, "uncounted": 0, "acked": 4, "submitting": 0}
    )
    assert "중지는 이미 낸 주문을 취소하지 않습니다" in note
    assert "일시정지" not in note
    assert "취소됐" not in note
    assert "4건" in note


def test_stop_note_keeps_the_same_body_as_pause():
    """머리말만 다르다 — 본문을 두 벌로 적어 두면 한쪽만 고쳐진다."""
    report = {"strategies": 3, "uncounted": 1, "acked": 2, "submitting": 3}
    stop = instance_stop_unsettled_note(report)
    pause = instance_pause_unsettled_note(report)
    assert stop.replace("중지", "일시정지") == pause


def test_stop_note_uncounted_only_does_not_claim_zero():
    note = instance_stop_unsettled_note(
        {"strategies": 2, "uncounted": 2, "acked": 0, "submitting": 0}
    )
    assert "확인하지 못했습니다" in note
    assert "중지는 이미 낸 주문을 취소하지 않습니다" in note
    assert "0건" not in note


def test_stop_note_says_nothing_when_there_is_nothing_to_say():
    """할 말이 없으면 칸 자체가 없다 — 옛 응답과 글자 하나 다르지 않다."""
    assert instance_stop_unsettled_note(
        {"strategies": 0, "uncounted": 0, "acked": 0, "submitting": 0}
    ) is None
    assert instance_stop_unsettled_note(
        {"strategies": 3, "uncounted": 0, "acked": 0, "submitting": 0}
    ) is None
    assert instance_stop_unsettled_note(None) is None
