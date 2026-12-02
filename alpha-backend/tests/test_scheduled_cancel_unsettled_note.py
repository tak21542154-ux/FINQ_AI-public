"""예약매매 [취소] 뒤에 증권사에 남는 주문을 고객에게 말해 주는 한 벌.

BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ — 코인 그리드 [중지] 는 미체결을 취소까지 하고 실패를
말해 주는데(`coin_stop_cancel_note`), 예약매매 [취소] 는 `status='cancelled'` 한 줄에
취소 호출 0건이었다. 기본 주문은 지정가라 증권사에 주문이 살아 남는다.
★못 센 것을 「0건」으로 바꿔 읽지 않는다(§178).★
"""
from app.engine.scheduled_strategy_engine import (
    scheduled_cancel_unsettled_note,
    scheduled_unsettled_report,
)


class _Row:
    def __init__(self, status):
        self.status = status


class _DB:
    """`find_unsettled_executions` 가 쓰는 만큼만 흉내낸 세션."""

    def __init__(self, rows=None, raise_exc=None):
        self._rows = rows or []
        self._raise = raise_exc

    def query(self, *_a, **_k):
        if self._raise:
            raise self._raise
        return self

    def filter(self, *_a, **_k):
        return self

    def order_by(self, *_a, **_k):
        return self

    def all(self):
        return self._rows


# ── 표를 만드는 쪽 ────────────────────────────────────────────────────────────

def test_report_counts_acked_and_submitting():
    db = _DB([_Row("acked"), _Row("acked"), _Row("submitting")])
    r = scheduled_unsettled_report(db, 7)
    assert r == {"checked": True, "acked": 2, "submitting": 1, "error": None}


def test_report_empty_is_checked_with_zeros():
    r = scheduled_unsettled_report(_DB([]), 7)
    assert r["checked"] is True and r["acked"] == 0 and r["submitting"] == 0


def test_report_ignores_other_statuses():
    db = _DB([_Row("filled"), _Row("rejected"), _Row(None), _Row("acked")])
    r = scheduled_unsettled_report(db, 7)
    assert r["acked"] == 1 and r["submitting"] == 0


def test_report_failure_is_not_zero():
    """조회가 깨지면 «모른다» 다 — checked 가 False 로 남고 사유가 적힌다."""
    r = scheduled_unsettled_report(_DB(raise_exc=RuntimeError("db gone")), 7)
    assert r["checked"] is False
    assert "db gone" in r["error"]


# ── 문장을 만드는 쪽 ──────────────────────────────────────────────────────────

def test_note_is_none_when_nothing_unsettled():
    assert scheduled_cancel_unsettled_note(
        {"checked": True, "acked": 0, "submitting": 0, "error": None}) is None


def test_note_names_acked_count():
    note = scheduled_cancel_unsettled_note(
        {"checked": True, "acked": 3, "submitting": 0, "error": None})
    assert note is not None
    assert "3건" in note
    # ★예약 취소가 주문을 취소하지 않는다는 사실을 반드시 말한다★
    assert "이미 낸 주문을 취소하지 않습니다" in note


def test_note_names_both_counts():
    note = scheduled_cancel_unsettled_note(
        {"checked": True, "acked": 2, "submitting": 1, "error": None})
    assert note is not None and "2건" in note and "1건" in note


def test_note_for_submitting_only_does_not_claim_unfilled():
    note = scheduled_cancel_unsettled_note(
        {"checked": True, "acked": 0, "submitting": 2, "error": None})
    assert note is not None
    assert "전송 결과가" in note and "2건" in note


def test_note_when_not_checked_asks_to_verify():
    for report in (
        {"checked": False, "acked": 0, "submitting": 0, "error": None},
        {"checked": True, "acked": 0, "submitting": 0, "error": "boom"},
    ):
        note = scheduled_cancel_unsettled_note(report)
        assert note is not None
        assert "확인하지 못했습니다" in note


def test_note_is_none_for_non_report():
    for bad in (None, "취소됨", 3, [], ()):
        assert scheduled_cancel_unsettled_note(bad) is None


def test_note_does_not_read_bool_as_count():
    """`acked=True` 는 «1건» 이 아니다 — 숫자가 아니면 세지 않는다."""
    assert scheduled_cancel_unsettled_note(
        {"checked": True, "acked": True, "submitting": False, "error": None}) is None
