# -*- coding: utf-8 -*-
"""「📜 내 기록」의 전략 줄이 상태를 영문 내부 이름으로 적지 않는다
(조각 ᵈʳᵛ-ᵗˡˢᵗᵃᵗᶜᵒᵈᵉ · 2026-10-02).

★왜 이 파일이 따로 있나★ 이웃 `test_user_timeline.py` 의
`test_event_subtitle_strategy_with_id` 는 ★`"pending_entry" in s` 를 단언해 이 결함을
고정하고 있었다★ — 「원문 그대로 간다」 를 재는 시험이 있었으니 결함이 그 옆에서
살아남았다. 같은 꼴이 2026-09-27 `AMBIGUOUS_DISCONNECT` · 2026-10-02 `BLOCKED_` 에서도
있었다(그 시험들도 「그 접두만」 쟀다). 그래서 **상태 칸을 직접 재는** 파일을 둔다.

★무엇이 틀렸었나 — 소스로 셌다(추측 0건)★ `_event_subtitle` 의 `STRATEGY_` 갈래가
`meta["from"]`·`meta["to"]` 를 괄호에 **원문 그대로** 넣어 고객이 `전략 #11
(pending_entry)` 를 읽었다. 그 값을 싣는 자리는 둘뿐이다 ::
  · `routes/scheduled_strategy.py:1511` 일시정지 — `from=prev_status`
    (`:1490` 가드가 `pending_entry`·`entered` 로 좁힌다)
  · `routes/scheduled_strategy.py:1553` 재개 — `to=resume_to`
    (`engine.resume_strategy_row` 가 그 둘 중 하나를 돌려준다)
즉 ★전략을 일시정지·재개하는 고객 전원이 매번 읽던 글자★ 다.
"""
import pytest

from app.engine.scheduled_strategy_engine import (
    _STRATEGY_STATUS_LABELS,
    _strategy_status_label,
)
from app.services.audit_service import _event_subtitle


# ── 실제로 실리는 두 값 — 한글로 간다 ────────────────────────────────────────
# ★이 둘이 전부다★ 위 머리말이 센 자리 둘의 가능한 값이 이 둘뿐이다.
@pytest.mark.parametrize("raw, expected", [
    ("pending_entry", "감시중"),
    ("entered", "보유중"),
])
def test_일시정지_줄의_상태가_한글이다(raw, expected):
    s = _event_subtitle("STRATEGY_PAUSE", {"strategy_id": 11, "from": raw})
    assert s == f"전략 #11 ({expected})"
    assert raw not in s


@pytest.mark.parametrize("raw, expected", [
    ("pending_entry", "감시중"),
    ("entered", "보유중"),
])
def test_재개_줄의_상태가_한글이다(raw, expected):
    s = _event_subtitle("STRATEGY_RESUME", {"strategy_id": 11, "to": raw})
    assert s == f"전략 #11 ({expected})"
    assert raw not in s


# ── 말을 새로 짓지 않았다 — 같은 요청이 400 사유문에 쓰는 그 한 벌이다 ───────
def test_라우트_사유문과_같은_함수를_쓴다():
    """★두 벌이 갈리면 고객은 같은 상태를 두 낱말로 읽는다★

    같은 두 엔드포인트가 400 사유문에서 `_strategy_status_label(s.status)` 를 부른다
    (`scheduled_strategy.py:1491` 일시정지 불가 · `:1534` 일시정지 아님). 그 함수의
    결과와 타임라인 괄호 안이 **글자까지 같은지** 를 잰다.
    """
    for raw in ("pending_entry", "entered", "paused", "exited", "expired", "cancelled"):
        s = _event_subtitle("STRATEGY_PAUSE", {"strategy_id": 7, "from": raw})
        assert s == f"전략 #7 ({_strategy_status_label(raw)})"


def test_표_전수가_한글로_간다():
    """정본 표(`_STRATEGY_STATUS_LABELS`)의 모든 키가 영문으로 새지 않는다."""
    for raw, label in _STRATEGY_STATUS_LABELS.items():
        s = _event_subtitle("STRATEGY_RESUME", {"strategy_id": 1, "to": raw})
        assert label in s
        assert raw not in s


# ── §178 — 모르는 상태에 뜻을 지어내지 않는다 ────────────────────────────────
def test_표_밖의_상태는_저장값_그대로다():
    """새 상태가 생겨도 **없는 말**을 적지 않는다 — 저장값이 그대로 간다.

    `_strategy_status_label` 과 같은 잣대다(그 시험 `test_scheduled_status_label.py`).
    """
    s = _event_subtitle("STRATEGY_PAUSE", {"strategy_id": 3, "from": "some_new_status"})
    assert s == "전략 #3 (some_new_status)"


def test_상태가_없으면_괄호를_안_연다():
    """`STRATEGY_BUY_HALT`·`STRATEGY_BUY_RESUME` 은 `from`·`to` 를 안 싣는다
    (`scheduled_strategy.py:1595`·`:1634` — 일부러 안 싣는다)."""
    assert _event_subtitle("STRATEGY_BUY_HALT", {"strategy_id": 11}) == "전략 #11"
    assert _event_subtitle("STRATEGY_BUY_RESUME", {"strategy_id": 11}) == "전략 #11"


def test_전략_번호가_없는_줄도_한글이다():
    """`strategy_id` 가 없으면 종전처럼 상태만 적는다 — 그 자리도 한글이다."""
    assert _event_subtitle("STRATEGY_PAUSE", {"from": "entered"}) == "보유중"
    assert _event_subtitle("STRATEGY_PAUSE", {}) == ""


# ── 다른 갈래는 0픽셀도 안 움직인다 ──────────────────────────────────────────
def test_제_갈래가_있는_유형은_안_건드린다():
    """`STRATEGY_` 로 시작해도 **먼저** 제 갈래를 타는 둘은 그대로다.

    ★거래소 갈래의 «이름표» 는 2026-10-02 에 따로 붙었다(조각 ᵈʳᵛ-ᵗˡᵛⁿᵘˡᵃᵇᵉˡ)★
    이 시험이 재는 것은 「상태 이름표가 이 갈래를 **가로채지 않는다**」 는 것이다 —
    그래서 `_strategy_status_label` 이 끼어들지 않았음(「감시중」·「보유중」 0건)을
    본다. 거래소 이름 전수는 `test_timeline_venue_label.py` 가 잰다.
    """
    assert _event_subtitle(
        "STRATEGY_VENUE_RETARGET", {"from_venue": "auto", "to_venue": "nxt"}
    ) == "거래소 자동 라우팅 (SOR) → 넥스트레이드"
    assert _event_subtitle(
        "STRATEGY_ENTRY_CONDITION_RETARGET", {"to_condition_name": "돌파 A"}
    ) == "진입 조건 → 돌파 A"


def test_전략_밖의_유형은_안_건드린다():
    assert _event_subtitle("INSTANCE_RESUME_STRATEGIES", {"resumed": [1, 2]}) == "재개 2건"
    assert _event_subtitle("random_event", {"from": "pending_entry"}) == ""
