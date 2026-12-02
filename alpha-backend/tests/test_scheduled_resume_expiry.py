"""일시정지한 예약 전략을 **유효기간이 지난 뒤 재개**할 때의 정직성 (2026-10-04 · ᵈʳᵛ-ʳˢᵐᵉˣᵖ).

★무엇을 못박는가★
1. `paused` 는 `ACTIVE_STATUSES` 에 **없다** — 엔진이 평가하지 않으므로 일시정지
   중에는 만료 판정도 돌지 않는다. 그런데 `expires_at` 은 절대 시각이라 그동안에도
   지나간다. 이 두 사실이 겹치는 자리가 이 조각이다.
2. 유효기간이 지난 `pending_entry` 복귀는 **200 「재개됨」 을 돌려주지 않는다** —
   400 과 ⟪유효기간이 지났다⟫ 는 사유를 돌려준다. 종전에는 200 을 받은 직후
   엔진이 `expired` 로 떨구며 「진입 조건 … 미충족 → 자동 취소」 쪽지를 보냈다.
3. ★보유분(`entered`)은 막지 않는다★ 만료는 신규 매수만 막고 손절·익절은 계속
   관리한다(`_expired_blocks_buy`) — 그 전략의 재개는 지금도 옳은 일이다.
4. ★행을 바꾸지 않는다(§178)★ 막힌 회에도 status 는 `paused` 그대로다.
5. 복귀 자리 판정은 `resume_strategy_row` 와 **같은 함수 한 벌**을 쓴다.
6. 고객에게 가는 문장에 영문 내부 이름·금액·손익이 **0글자**다.
"""
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException

from app.engine.scheduled_strategy_engine import (
    ACTIVE_STATUSES,
    resume_strategy_row,
    scheduled_resume_expiry_block,
    scheduled_resume_target,
)

NOW = datetime(2026, 10, 4, 3, 0, tzinfo=timezone.utc)   # 12:00 KST
PAST = NOW - timedelta(days=2)
FUTURE = NOW + timedelta(days=3)


class _Strat:
    def __init__(self, note="[paused_from=pending_entry]", status="paused",
                 entry_fill_qty=0, expires_at=PAST, exit_reason=None):
        self.id = 31
        self.user_id = 7
        self.instance_id = 12
        self.status = status
        self.note = note
        self.entry_fill_qty = entry_fill_qty
        self.expires_at = expires_at
        self.exit_reason = exit_reason
        self.consecutive_failures = 0
        self.symbol = "005930"
        self.symbol_name = "삼성전자"


# ── 1. 전제: paused 는 엔진이 보지 않는다(이 결함이 성립하는 까닭) ─────────────
def test_paused_is_not_evaluated_by_engine():
    assert "paused" not in ACTIVE_STATUSES
    assert "pending_entry" in ACTIVE_STATUSES


# ── 2. 막는 회 ────────────────────────────────────────────────────────────────
def test_blocks_when_expired_and_returning_to_pending_entry():
    msg = scheduled_resume_expiry_block(_Strat(), now=NOW)
    assert msg is not None
    assert "유효기간" in msg and "지났" in msg
    # ★일시정지 중에도 흐른다는 사실을 말한다★ 이것이 고객이 모르던 그 한 가지다.
    assert "일시정지" in msg
    # ★고칠 방법을 반드시 한 마디 적는다★
    assert "새로 등록" in msg
    # ★만료 시각을 KST 로 적는다★ PAST = 10/02 12:00 KST
    assert "10/02 12:00" in msg


def test_blocks_when_marker_missing_and_nothing_held():
    """마커가 없고 보유도 0 이면 복귀 자리는 pending_entry 다 — 같은 규칙으로 막는다."""
    msg = scheduled_resume_expiry_block(_Strat(note="", entry_fill_qty=0), now=NOW)
    assert msg is not None


def test_block_does_not_touch_the_row():
    """★값을 바꾸지 않는다(§178)★ 막아도 행은 paused 그대로다 — 고객이 직접 고를 수 있다."""
    s = _Strat()
    before = (s.status, s.note, s.expires_at)
    assert scheduled_resume_expiry_block(s, now=NOW) is not None
    assert (s.status, s.note, s.expires_at) == before


# ── 3. 막지 않는 회 ───────────────────────────────────────────────────────────
def test_allows_when_not_yet_expired():
    assert scheduled_resume_expiry_block(_Strat(expires_at=FUTURE), now=NOW) is None


def test_allows_when_no_expiry_set():
    assert scheduled_resume_expiry_block(_Strat(expires_at=None), now=NOW) is None


@pytest.mark.parametrize("note,qty", [
    ("[paused_from=entered]", 0),   # 마커가 보유였다고 말한다
    ("", 3),                        # 마커가 없어도 보유가 있으면 entered 로 복귀한다
])
def test_allows_entered_resume_even_when_expired(note, qty):
    """만료는 **신규 매수만** 막는다 — 보유분의 손절·익절 관리를 끊으면 더 위험하다."""
    assert scheduled_resume_expiry_block(
        _Strat(note=note, entry_fill_qty=qty), now=NOW) is None


def test_naive_expiry_is_read_as_utc():
    """SQLite 는 tz-naive 로 저장한다 — 보정 없이 비교하면 예외로 재개가 통째로 죽는다."""
    s = _Strat(expires_at=PAST.replace(tzinfo=None))
    assert scheduled_resume_expiry_block(s, now=NOW) is not None
    s2 = _Strat(expires_at=FUTURE.replace(tzinfo=None))
    assert scheduled_resume_expiry_block(s2, now=NOW) is None


@pytest.mark.parametrize("broken", ["2026-10-02", 0, object()])
def test_unreadable_expiry_does_not_block(broken):
    """★해석 못 하는 값에는 입을 다문다★ 손상된 날짜 하나로 [재개] 를 막는 쪽이 더 나쁘다."""
    assert scheduled_resume_expiry_block(_Strat(expires_at=broken), now=NOW) is None


# ── 4. 규칙이 한 벌인지 ───────────────────────────────────────────────────────
@pytest.mark.parametrize("note,qty,expected", [
    ("[paused_from=pending_entry]", 0, "pending_entry"),
    ("[paused_from=entered]", 0, "entered"),
    ("", 0, "pending_entry"),
    ("", 5, "entered"),
    ("[paused_from=garbage]", 5, "entered"),
])
def test_resume_target_is_the_same_rule_resume_strategy_row_uses(note, qty, expected):
    assert scheduled_resume_target(_Strat(note=note, entry_fill_qty=qty)) == expected
    s = _Strat(note=note, entry_fill_qty=qty)
    assert resume_strategy_row(s) == expected
    assert s.status == expected


def test_resume_strategy_row_still_clears_markers_and_cb_counter():
    """떼어내면서 종전 동작이 빠지지 않았는지 — 마커 정리·서킷브레이커 리셋."""
    s = _Strat(note="[paused_from=entered] [circuit_breaker]",
               entry_fill_qty=2, exit_reason="circuit_breaker")
    s.consecutive_failures = 3
    assert resume_strategy_row(s) == "entered"
    assert "paused_from" not in (s.note or "")
    assert s.consecutive_failures == 0
    assert s.exit_reason is None


# ── 5. 고객에게 가는 문장 ─────────────────────────────────────────────────────
def test_message_has_no_english_internal_names_or_money():
    msg = scheduled_resume_expiry_block(_Strat(), now=NOW)
    for banned in ("expires_at", "pending_entry", "paused", "expired", "status"):
        assert banned not in msg
    for banned in ("원", "손익", "수익률", "%"):
        assert banned not in msg
    # 컴플라이언스 — '자동매매' 금지(시스템 트레이딩)
    assert "자동매매" not in msg and "자동 매매" not in msg


# ── 6. 라우트가 그 문장을 400 으로 돌려주는지(배선) ────────────────────────────
def test_route_raises_400_with_that_sentence():
    import inspect
    from app.api.routes import scheduled_strategy as mod

    body = inspect.getsource(mod.resume_scheduled)
    #: ★배선이 끊기면 순수 함수 시험은 그대로 초록이다★ 라우트가 이 판정을
    #:   «부르는지» 와 «400 으로 돌려주는지» 를 소스에서 못박는다.
    assert "scheduled_resume_expiry_block(s)" in body
    assert "HTTPException(400, expiry_msg)" in body
    #: 복귀 자리 규칙을 라우트가 다시 적지 않는다(마커 regex 가 여기 없어야 한다).
    assert "paused_from" not in body


def test_route_gate_runs_before_the_row_is_changed():
    """문이 `resume_strategy_row` **앞**에 서야 한다 — 뒤면 이미 행이 바뀐 뒤다."""
    import inspect
    from app.api.routes import scheduled_strategy as mod

    body = inspect.getsource(mod.resume_scheduled)
    assert body.index("scheduled_resume_expiry_block(s)") < body.index("resume_strategy_row(s)")
