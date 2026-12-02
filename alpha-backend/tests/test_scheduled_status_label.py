"""전략 상태 이름표 — 고객이 읽는 사유문이 `status=expired` 가 아닌지 잰다.

★무엇을 재는가★ 예약매매 라우트가 400 으로 돌려보내는 `detail` 은 **그대로 고객
화면에 뜬다**(PC `toastError(apiErrorText(e))` · 폰 `Alert.alert(..., apiErrorText(e))`).
그 문장들이 전략 상태를 `status=expired` 라는 **영어 내부 이름**으로 말하고 있었다 —
같은 전략의 같은 상태를 PC·폰 배지는 이미 「만료」로 적는 자리다.

★닿는 자리인 것을 쟀다(추측 0건)★ 화면은 **마지막으로 받아 둔 목록**으로 손잡이를
그린다(폰 `scheduled.tsx` 의 `retargetable` · PC `StrategyRunList` 의
`canRetargetCondition`). 상태는 그동안 서버에서 바뀐다 — 조건식이 지워진 전략은
영영 진입하지 않으므로 엔진이 만기에 `pending_entry → expired` 로 넘긴다
(`scheduled_strategy_engine._evaluate_one`). 그 뒤에 누르면 이 사유문이 뜬다.

★새 어휘를 짓지 않았는지도 잰다★ 폰 `src/lib/scheduledPausedView.ts` 의
`STATUS_LABELS`(= `scheduledStatusLabel` 한 벌)와 **같은 글자**여야 한다.
"""

from __future__ import annotations

import inspect
from pathlib import Path

from app.engine.scheduled_strategy_engine import _strategy_status_label
from app.api.routes import scheduled_strategy as route

_REPO = Path(__file__).resolve().parents[2]
_MOBILE_LABELS = _REPO / "alpha-mobile" / "src" / "lib" / "scheduledPausedView.ts"
_ROUTE_SRC = Path(inspect.getsourcefile(route)).read_text(encoding="utf-8")


# ── 갈래별 말 ────────────────────────────────────────────────────────────────

def test_statuses_read_as_korean():
    assert _strategy_status_label("pending_entry") == "감시중"
    assert _strategy_status_label("entered") == "보유중"
    assert _strategy_status_label("paused") == "일시정지"
    assert _strategy_status_label("exited") == "청산완료"
    assert _strategy_status_label("expired") == "만료"
    assert _strategy_status_label("cancelled") == "취소"


def test_split_order_statuses_read_as_korean():
    """★2026-09-27 · 조각 ᵈʳᵛ-ˢᵖˡⁱᵗˡᵃᵇ★ 분할매수·분할매도가 도는 동안의 두 상태.

    이 표를 처음 적을 때는 화면 어느 표에도 그 말이 없어 **저장값 그대로** 뒀다.
    같은 회차가 화면 네 표에 그 두 낱말을 넣었으므로 이제 여기서도 한글로 말한다
    (아래 `test_labels_are_the_words_the_phone_badge_already_uses` 가 대조한다).
    """
    assert _strategy_status_label("entering") == "분할매수중"
    assert _strategy_status_label("exiting") == "분할매도중"


def test_unknown_status_keeps_the_stored_value_exactly():
    """지어내지 않는다(§178) — 표에 없는 상태는 저장값 그대로다."""
    assert _strategy_status_label("some_new_status") == "some_new_status"
    assert _strategy_status_label("entering_soon") == "entering_soon"


def test_blank_status_says_nothing():
    assert _strategy_status_label("") == ""
    assert _strategy_status_label(None) == ""
    assert _strategy_status_label("  expired  ") == "만료"


# ── 폰 한 벌과 같은 말인가(소스를 읽어 대조한다) ─────────────────────────────

def test_labels_are_the_words_the_phone_badge_already_uses():
    assert _MOBILE_LABELS.exists(), f"화면 소스가 없다: {_MOBILE_LABELS}"
    src = _MOBILE_LABELS.read_text(encoding="utf-8")
    for internal, word in (
        ("pending_entry", "감시중"),
        ("entered", "보유중"),
        ("entering", "분할매수중"),
        ("exiting", "분할매도중"),
        ("paused", "일시정지"),
        ("exited", "청산완료"),
        ("expired", "만료"),
        ("cancelled", "취소"),
    ):
        assert f"{internal}: '{word}'" in src, f"화면에 없는 말을 지어냈다: {internal}={word}"


# ── 라우트가 실제로 이 이름표를 쓰는가 ───────────────────────────────────────

def test_customer_routes_do_not_leak_the_internal_status_name():
    """고객 라우트 다섯 자리에 `(status=…)` 가 한 곳도 남지 않았다."""
    for fn in (
        route.cancel_scheduled,
        route.pause_scheduled,
        route.resume_scheduled,
        route.retarget_venue,
        route.retarget_entry_condition,
    ):
        src = inspect.getsource(fn)
        assert "(status={s.status})" not in src, fn.__name__
        assert "_strategy_status_label(s.status)" in src, fn.__name__


def test_admin_force_cancel_is_left_alone_on_purpose():
    """운영자 채널이다 — 고객 화면이 아니므로 이 조각 밖이다(§178: 안 고친 것을 적는다)."""
    src = inspect.getsource(route.admin_force_cancel)
    assert "(status={s.status})" in src


def test_retarget_tells_the_entry_condition_in_the_customers_words():
    """`(진입 조건: price_below)` 였던 자리 — 엔진의 이름표 한 벌을 쓴다."""
    src = inspect.getsource(route.retarget_entry_condition)
    assert "_entry_condition_label(s.entry_condition_type, s.entry_value)" in src
    assert "{s.entry_condition_type}" not in src


def test_route_borrows_the_labels_instead_of_copying_them():
    """이름표를 라우트가 따로 적으면 엔진·화면과 갈린다 — import 한 벌로 쓴다."""
    assert "_strategy_status_label," in _ROUTE_SRC
    assert "_entry_condition_label," in _ROUTE_SRC
    assert "_STRATEGY_STATUS_LABELS" not in _ROUTE_SRC


def test_the_rest_of_each_sentence_is_unchanged():
    """줄의 나머지를 한 글자도 안 바꿨다 — 고객이 읽던 문장이 그대로다."""
    for sentence in (
        "이미 종료된 전략입니다 ",
        "이 상태에서는 일시정지 불가 ",
        "일시정지 상태가 아닙니다 ",
        "진입을 기다리는 전략만 조건식을 다시 지정할 수 있습니다 ",
        "이미 진입했거나 멈춘 전략의 진입 조건은 바꾸지 않습니다.",
        "이 전략은 조건검색식으로 진입하는 전략이 아닙니다 ",
    ):
        assert sentence in _ROUTE_SRC, sentence
