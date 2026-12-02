# -*- coding: utf-8 -*-
"""트레일링 **거리**가 음수인 전략을 등록에서 막는다 — 트레일링이 거꾸로 돈다.

★형제 `scheduled_immediate_tp_exit_reason` 과 같은 병이다(조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊑ ·
2026-10-03)★ «주문 0건» 이 아니라 «주문 2건» 쪽이다 — 발동에 닿는 첫 점검에 남은
전량이 나가고, 거리는 ★한 번도 읽히지 않는 것과 같다.★

★근거는 소스다(추측 0건)★
  ⑴ `scheduled_strategy_engine._check_exit_condition:796~801`
     `if strategy.trailing_arm_pct and strategy.trailing_distance_pct and high_price > 0:`
     `    if gain_pct >= strategy.trailing_arm_pct:`
     `        trail_floor = high_price * (1 - strategy.trailing_distance_pct / 100)`
     `        if current_price <= trail_floor: return "trailing_stop"`
  ⑵ 거리가 음수면 `trail_floor = high × (1 + |거리|/100)` 이라 그 선이 ★고점보다 위★ 다.
     `current_price <= high` 이므로 `current_price <= trail_floor` 는 ★항상 참★ 이다.
  ⑶ 발동까지 음수면 `gain_pct >= arm` 이 진입 직후부터 참이라 ★사자마자 전량 청산★ 이고,
     `recursive` 를 켠 전략은 만료까지 되풀이한다.
  ⑷ 발동 0·거리 0 은 엔진의 `and` 게이트가 트레일링을 ★통째로 끈다★ — 즉시 청산이 아니다.
  ⑸ `auto_hold_enabled` 를 켠 회는 그 가지 끝 `return` 으로 정규 매도 로직을 건너뛴다
     (`:4683`) ⇒ `_check_exit_condition` 이 불리지 않아 트레일링이 읽히지 않는다.
  ⑹ 스키마 `trailing_distance_pct: Optional[float] = None` 에는 `ge=` 가 ★없다★ —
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
    scheduled_inverted_trailing_reason as reason,
)


# ── 막는다 — 거리가 음수면 어떤 크기든 트레일링이 거꾸로 돈다 ────────────────

@pytest.mark.parametrize("dist", [-0.01, -0.1, -0.3, -1, -1.5, -2.0, -5, -100, -999.9])
def test_negative_distance_is_blocked(dist):
    msg = reason(1.0, dist)
    assert msg, f"거리 {dist} 는 고점보다 위에 선을 놓는데 사유가 없다"
    assert "트레일링 거리는 0보다 커야 합니다" in msg


@pytest.mark.parametrize("arm", [-5, -0.5, 0.01, 0.5, 1, 5, 100])
def test_blocked_for_every_nonzero_arm(arm):
    #: 발동이 0 이 아니면 엔진의 `and` 게이트를 통과한다 — 양수든 음수든 거리를 읽는다.
    assert reason(arm, -2.0), f"발동 {arm} 은 게이트를 통과하는데 거리 -2 가 안 막혔다"


def test_message_names_the_field_in_customer_words():
    msg = reason(1.0, -2.0)
    #: 고객이 화면에서 읽는 말이어야 한다 — 내부 필드명을 내보내지 않는다.
    assert "trailing_distance_pct" not in msg
    assert "발동 수익률에 닿는 순간" in msg
    assert "부호 없이 0.3 처럼 입력하세요" in msg


def test_message_shows_the_value_the_customer_typed():
    assert "-2%" in reason(1.0, -2.0)
    assert "-0.3%" in reason(1.0, -0.3)


# ── 막지 않는다(§178) ────────────────────────────────────────────────────────

@pytest.mark.parametrize("dist", [0.01, 0.3, 1, 1.5, 2.0, 5, 100, 999.9])
def test_positive_distance_passes(dist):
    assert reason(1.0, dist) is None


def test_zero_distance_passes_because_the_engine_turns_trailing_off():
    #: `and` 게이트에서 꺼진다 — 「안 걸림」 이고 즉시 청산이 아니다.
    #: PC·폰이 이미 말로 알린다(`trailingGate` 의 `off`).
    assert reason(1.0, 0) is None
    assert reason(1.0, 0.0) is None


@pytest.mark.parametrize("dist", [-2.0, -0.3, 0, 5])
def test_zero_arm_passes_because_the_distance_is_never_read(dist):
    #: 발동이 0 이면 `and` 게이트가 트레일링을 통째로 끈다 ⇒ 거리를 한 번도 읽지 않는다.
    #: 읽히지 않는 값으로 등록을 죽이지 않는다.
    assert reason(0, dist) is None
    assert reason(0.0, dist) is None


def test_negative_arm_alone_is_not_blocked():
    #: 거리가 양수면 트레일링은 ★실제로 돈다★ — 진입 직후부터 발동해 「고점 대비
    #: 거리%」 손절로 도는 것이고, 지어낸 결함이 아니다(PC·폰이 `negative_arm` 으로
    #: 말로 알린다).
    assert reason(-5.0, 2.0) is None
    assert reason(-0.5, 0.3) is None


@pytest.mark.parametrize("arm,dist", [(None, -2.0), (1.0, None), (None, None)])
def test_unreadable_values_are_not_blocked(arm, dist):
    #: `None` 은 트레일링을 안 쓰는 전략이다 — 엔진의 `and` 게이트가 끈다.
    assert reason(arm, dist) is None


def test_non_numeric_values_are_not_blocked():
    assert reason("많이", -2.0) is None
    assert reason(1.0, "조금") is None


def test_auto_hold_skips_this_net():
    #: 엔진이 그 가지 끝에서 `return` 으로 정규 매도 로직을 건너뛴다
    #: (`:4683` 「자동보유선 관리 중 — 정규 매도 로직 스킵」) ⇒ `_check_exit_condition`
    #: 이 한 번도 불리지 않아 트레일링이 읽히지 않는다. 형제 TP 그물과 같은 까닭이다.
    assert reason(1.0, -2.0, True) is None
    assert reason(-5.0, -2.0, True) is None
    #: 끈 회는 종전대로 막는다.
    assert reason(1.0, -2.0, False)


def test_upper_bound_is_not_invented():
    #: 「거리 500%」 는 «안 걸릴 뿐» 이고 실손실이 아니다.
    assert reason(1.0, 500.0) is None


def test_take_profit_is_not_this_function_s_business():
    #: TP 는 형제 `scheduled_immediate_tp_exit_reason` 몫이다 — 인자로 받지도 않는다.
    params = " ".join(inspect.signature(reason).parameters)
    assert "take_profit" not in params
    assert "stop_loss" not in params


# ── 엔진 셈과 경계가 맞는가 ──────────────────────────────────────────────────

@pytest.mark.parametrize("dist", [-0.01, -2.0, -50.0])
def test_floor_sits_above_the_high_exactly_when_blocked(dist):
    #: 엔진이 세는 그 식 그대로 — 막는 회는 `trail_floor > high` 이고,
    #: 그래서 `current_price <= trail_floor` 가 어떤 가격에서도 참이다.
    high = 70000.0
    trail_floor = high * (1 - dist / 100)
    assert trail_floor > high
    assert reason(1.0, dist)


@pytest.mark.parametrize("dist", [0.01, 2.0, 50.0])
def test_floor_sits_below_the_high_when_passed(dist):
    high = 70000.0
    trail_floor = high * (1 - dist / 100)
    assert trail_floor < high
    assert reason(1.0, dist) is None


# ── 두 자리에 걸려 있는가 ────────────────────────────────────────────────────

def test_wired_into_the_shared_registration_logic():
    src = inspect.getsource(register_scheduled_strategy)
    assert "scheduled_inverted_trailing_reason" in src


def test_wired_into_webhook_registration():
    from app.api.routes import webhooks
    src = inspect.getsource(webhooks._check_config_semantics)
    assert "scheduled_inverted_trailing_reason" in src


def test_schema_still_has_no_ge_on_trailing():
    #: 스키마에 `ge=` 를 달면 고객이 읽는 것은 파이단틱 영문 422 다 —
    #: 그래서 그물은 ★한국어 사유를 내는 이 함수★ 쪽에 두었다. 전제가 바뀌면 센다.
    for name in ("trailing_arm_pct", "trailing_distance_pct"):
        f = ScheduledStrategyCreate.model_fields[name]
        assert not getattr(f, "metadata", None), f"{name} 에 제약이 생겼다 — 전제를 다시 읽어라"


def test_sibling_nets_are_untouched():
    #: 형제 두 함수의 문장은 PC·폰 사본과 파리티가 걸려 있다 — 본문 0글자다.
    from app.api.routes.scheduled_strategy import (
        scheduled_immediate_tp_exit_reason,
        scheduled_shares_below_one_reason,
    )
    assert "목표 수익률(TP)은 0보다 커야 합니다" in (scheduled_immediate_tp_exit_reason(-5) or "")
    assert scheduled_shares_below_one_reason("stock", "shares", 0.5)
