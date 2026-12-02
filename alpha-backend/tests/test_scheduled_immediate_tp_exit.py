# -*- coding: utf-8 -*-
"""목표 수익률(TP)이 **음수**인 전략을 등록에서 막는다 — 진입 직후 곧바로 청산된다.

★형제 둘과 반대 방향의 같은 병이다(조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊎ · 2026-10-03)★
`scheduled_shares_below_one_reason`·`scheduled_amount_zero_qty_reason` 가 막은 것은
★조건에 닿아도 주문 0건★ 인 값이었다. 이것은 ★주문이 두 건 나간다★ — 산 뒤 첫
점검에 그대로 팔리고, 카드·알림은 「익절」 이라 적는다(수수료만 나가는 왕복).

★근거는 소스다(추측 0건)★
  ⑴ `if change_pct >= (strategy.take_profit_pct or 999): return "take_profit"`
     (`scheduled_strategy_engine._check_exit_condition`) — ★손절과 달리 `abs()` 가
     없다★(손절은 `-abs(...)`).
  ⑵ `change_pct = (current_price - entry) / entry * 100` 이라 진입 체결 직후 0 근처다
     ⇒ 음수 문턱은 ★첫 점검에서 이미 참★.
  ⑶ 참이면 `_execute_exit(..., "take_profit")` 로 남은 전량이 나간다.
  ⑷ `0` 은 `or 999` 가 걸려 익절이 ★영원히 평가되지 않는다★ — 즉시 청산이 아니다.
  ⑸ `auto_hold_enabled` 를 켠 회는 엔진이 그 가지에서 `return` 으로 정규 매도 로직을
     건너뛴다 ⇒ 음수 TP 가 한 번도 읽히지 않는다.
  ⑹ 스키마 `take_profit_pct: float = 2.0` 에는 `ge=` 가 ★없다★ —
     이웃 `half_sell_pct`·`hold_line_pct` 는 `ge=0.1` 이다.

여기서 세는 것은 거절 사유를 내는 순수 판정 한 벌이다(DB·세션 0건). 그 한 벌이
`register_scheduled_strategy`(REST 등록 + 웹훅 발화)와
`webhooks._check_config_semantics`(웹훅 등록) 양쪽에 걸려 있다.
"""
import inspect

import pytest

from app.api.routes.scheduled_strategy import (
    ScheduledStrategyCreate,
    register_scheduled_strategy,
    scheduled_immediate_tp_exit_reason as reason,
)


# ── 막는다 — 음수는 어떤 크기든 즉시 청산이다 ────────────────────────────────

@pytest.mark.parametrize("tp", [-0.01, -0.1, -1, -1.5, -2.0, -5, -100, -999.9])
def test_negative_tp_is_blocked(tp):
    msg = reason(tp)
    assert msg, f"TP {tp} 는 진입 직후 청산되는데 사유가 없다"
    assert "목표 수익률(TP)은 0보다 커야 합니다" in msg


def test_message_names_the_value_the_customer_typed():
    #: 고객이 적은 그 숫자를 되읽어 준다 — 어느 칸인지 찾을 수 있어야 한다.
    assert "-5%" in reason(-5)
    assert "-1.5%" in reason(-1.5)


def test_message_says_why_and_what_to_type():
    msg = reason(-5)
    #: 왜 — 「첫 점검에 곧바로 익절로 전량 청산」
    assert "익절" in msg and "청산" in msg
    #: 실손실이라는 사실 — 수수료만 나가는 왕복
    assert "왕복" in msg
    #: 무엇을 적을지 — 형제 문장들과 같은 꼴
    assert "부호 없이 2 처럼 입력하세요" in msg


def test_message_is_korean_only_no_backend_field_name():
    #: 백엔드 칸 이름(`take_profit_pct`)을 고객에게 내보내지 않는다.
    #:   화면 라벨은 「TP」 이고 폼이 그렇게 적는다.
    assert "take_profit_pct" not in reason(-5)


# ── 막지 않는다 (§178 — 증명되는 쪽만 막는다) ────────────────────────────────

@pytest.mark.parametrize("tp", [0, 0.0, -0.0, 0.01, 0.1, 1, 1.5, 2.0, 100, 1000])
def test_zero_and_positive_pass(tp):
    #: `0` 은 엔진의 `or 999` 가 걸려 익절이 **영원히 안 걸린다** — 즉시 청산이
    #: 아니고, 보유선만으로 끊겠다는 고객이 실제로 있다. 상한도 세지 않는다.
    assert reason(tp) is None


@pytest.mark.parametrize("tp", [-0.01, -5, -100])
def test_auto_hold_on_passes(tp):
    #: 자동보유선을 켠 회는 엔진이 정규 매도 로직을 통째로 건너뛴다 —
    #: 읽히지 않는 값으로 등록을 죽이지 않는다.
    assert reason(tp, True) is None


@pytest.mark.parametrize("tp", [-0.01, -5, -100])
def test_auto_hold_off_still_blocked(tp):
    for off in (False, None, 0, ""):
        assert reason(tp, off), f"auto_hold={off!r} 는 꺼진 것이다"


@pytest.mark.parametrize("bad", [None, "", "  ", "abc", "-", ".", object()])
def test_unreadable_value_passes(bad):
    #: 못 읽은 값을 지어내 막지 않는다 — 스키마(`float`)가 먼저 422 로 잡는다.
    assert reason(bad) is None


@pytest.mark.parametrize("raw", ["-5", "-1.5"])
def test_numeric_string_is_still_counted(raw):
    #: 문자열로 들어와도 `float()` 가 읽히면 센다 — 웹훅 JSON 이 그 꼴로 온다.
    assert reason(raw)


def test_negative_stop_loss_is_not_this_function_s_business():
    #: 손절은 엔진이 `-abs()` 로 부호를 붙여 같은 크기로 돈다 — 고칠 것이 0줄이다.
    #: 이 함수는 손절을 인자로 받지도 않는다.
    params = inspect.signature(reason).parameters
    assert "stop_loss" not in " ".join(params)


# ── 두 자리에 걸려 있는가 ────────────────────────────────────────────────────

def test_wired_into_the_shared_registration_logic():
    src = inspect.getsource(register_scheduled_strategy)
    assert "scheduled_immediate_tp_exit_reason" in src


def test_wired_into_webhook_registration():
    from app.api.routes import webhooks
    src = inspect.getsource(webhooks._check_config_semantics)
    assert "scheduled_immediate_tp_exit_reason" in src


def test_schema_still_has_no_ge_on_tp():
    #: 스키마에 `ge=` 를 달면 고객이 읽는 것은 파이단틱 영문 422 다 —
    #: 그래서 그물은 ★한국어 사유를 내는 이 함수★ 쪽에 두었다. 전제가 바뀌면 센다.
    f = ScheduledStrategyCreate.model_fields["take_profit_pct"]
    assert not getattr(f, "metadata", None), "TP 에 제약이 생겼다 — 이 그물의 전제를 다시 읽어라"


# ── 엔진 셈과 경계가 맞는가 ──────────────────────────────────────────────────

@pytest.mark.parametrize("tp", [-10, -1, -0.01, 0, 0.01, 1, 10])
def test_boundary_matches_the_engine(tp):
    """엔진이 «진입 직후 참» 이 되는 값과 이 그물이 막는 값이 같은가.

    엔진: `change_pct >= (tp or 999)` · 진입 직후 `change_pct == 0`.
    """
    threshold = tp or 999
    fires_at_entry = 0 >= threshold
    assert bool(reason(tp)) == fires_at_entry
