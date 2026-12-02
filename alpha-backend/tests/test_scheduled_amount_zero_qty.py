# -*- coding: utf-8 -*-
"""‹가격이상› + 금액 사이즈가 **어떤 가격에 발화해도 0주** 인 전략을 등록에서 막는다.

★근거는 소스다(추측 0건 · 2026-10-03 · 조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊌)★
  ⑴ ‹가격이상› 발화는 `current_price >= entry_value` 다
     (`scheduled_strategy_engine._entry_met_sync`) ⇒ ★체결가는 진입 가격 이상★.
  ⑵ 금액 단위(`krw`·`usdt`)의 수량은 `qty = size_value / current_price`(`_calc_qty`)
     — 가격이 커질수록 수량은 작아진다.
  ⑶ `_STOCK_LIKE` 는 그 뒤 `int(qty)` 로 내린다 ⇒ ★사이즈 < 진입 가격 이면 0주★.
  ⑷ 분할매수 회는 엔진이 사이즈를 횟수로 ★나눈 뒤★ 센다
     (`_split_buy_tranche`: `tranche_size = entry_size_value / count`).
  ⑸ 종전 서버 그물은 `entry_size_value <= 0` 과 `shares` 1 미만 둘뿐이었다 —
     ⟨국내주식 · 가격이상 70,000 · KRW 50,000⟩ 은 ★그대로 통과했다★.
     PC·폰 화면은 이것을 이미 막는데(`scheduledEntryAmountZeroQtyError`)
     ★화면이 없는 길★(웹훅 등록·웹훅 발화·API 직호출·어드민)은 그물이 0개였다.

여기서 세는 것은 **거절 사유를 내는 순수 판정 한 벌**이다(DB·세션 0건).
그 한 벌이 `register_scheduled_strategy`(REST 등록 + 웹훅 발화)와
`webhooks._check_config_semantics`(웹훅 등록) 양쪽에 걸려 있다.
"""
import pytest

from app.api.routes.scheduled_strategy import (
    scheduled_amount_zero_qty_reason as reason,
    scheduled_shares_below_one_reason,
)
from app.engine.scheduled_strategy_engine import _STOCK_LIKE
from app.services.asset_class_label import asset_class_qty_unit

#: 등록 스키마가 받는 일곱 자산군 (`ScheduledStrategyCreate.asset_class`).
ALL_ASSET_CLASSES = ("stock", "us_stock", "crypto", "spot", "futures", "kr_futures", "kr_options")
#: 엔진이 `int()` 로 내리는 넷 — 금액 사이즈가 0주가 될 수 있는 자산군.
FLOORED = ("stock", "us_stock", "kr_futures", "kr_options")
#: 스키마가 받는 진입 조건 전부 (`entry_condition_type` pattern).
ALL_ENTRY_TYPES = (
    "price_below", "price_above", "rsi_below", "macd_cross_up",
    "ma_cross_up", "bb_lower", "market", "finq_condition",
)


# ── 막는 것: 사이즈 < 진입 가격 ──────────────────────────────────────────────

@pytest.mark.parametrize("ac", FLOORED)
@pytest.mark.parametrize("amount,trigger", [(50_000, 70_000), (1, 2), (69_999, 70_000)])
def test_amount_below_trigger_rejected(ac, amount, trigger):
    """체결가가 진입 가격 이상이므로 사이즈가 그보다 작으면 ★어떤 가격에도 0주★ 다."""
    r = reason(ac, "krw", amount, "price_above", trigger)
    assert r, f"{ac} {amount}원 / 가격이상 {trigger} 가 통과했다 — 등록되면 영영 진입하지 않는다"


@pytest.mark.parametrize("ac", FLOORED)
def test_amount_equal_to_trigger_passes(ac):
    """사이즈 == 진입 가격이면 수량 1 이 나간다 — 막으면 될 주문을 막는다."""
    assert reason(ac, "krw", 70_000, "price_above", 70_000) is None


@pytest.mark.parametrize("ac", FLOORED)
def test_amount_above_trigger_passes(ac):
    assert reason(ac, "krw", 200_000, "price_above", 70_000) is None


def test_reason_names_both_numbers():
    """고객이 고칠 두 수가 문장 안에 있다 — 사이즈와 진입 가격."""
    r = reason("stock", "krw", 50_000, "price_above", 70_000)
    assert "50,000원" in r and "70,000원" in r, r
    assert "사이즈는 진입 가격보다 커야 합니다" in r, r


@pytest.mark.parametrize("ac,unit", [
    ("stock", "주"), ("us_stock", "주"), ("kr_futures", "계약"), ("kr_options", "계약"),
])
def test_reason_speaks_the_accounts_own_unit(ac, unit):
    """사유문은 ★그 계좌의 단위★ 로 말한다 — 선물 1 은 1주가 아니라 1계약이다."""
    r = reason(ac, "krw", 1, "price_above", 2)
    assert f"1{unit} 미만" in r, r
    assert asset_class_qty_unit(ac) == unit


@pytest.mark.parametrize("ac,unit,josa", [
    ("stock", "주", "로"), ("kr_futures", "계약", "으로"), ("kr_options", "계약", "으로"),
])
def test_zero_qty_josa_follows_the_unit(ac, unit, josa):
    """「0주 으로」 가 아니라 「0주로」·「0계약으로」 — 받침을 보고 고른다."""
    r = reason(ac, "krw", 1, "price_above", 2)
    assert f"0{unit}{josa} 내려가" in r, r


@pytest.mark.parametrize("st,ac,label", [
    ("krw", "stock", "원"),
    ("krw", "kr_futures", "원"),
    ("usdt", "us_stock", "USD($)"),
    ("usdt", "kr_futures", "USDT"),
])
def test_amount_unit_label_matches_the_screen(st, ac, label):
    """금액 단위 글자는 ★화면이 칸 옆에 이미 찍는 그 글자★ 다(`dcaSizeUnit`)."""
    r = reason(ac, st, 1, "price_above", 2)
    assert f"1{label} 이면" in r, r


# ── 분할매수: 엔진이 «나눈 뒤» 센다 ──────────────────────────────────────────

@pytest.mark.parametrize("ac", FLOORED)
def test_split_makes_every_tranche_zero(ac):
    """⟨200,000원 · 가격이상 70,000 · 5회⟩ → 한 조각 40,000원 ⇒ 모든 조각 0주."""
    r = reason(ac, "krw", 200_000, "price_above", 70_000, 5)
    assert r, "분할 몫이 진입 가격보다 작은데 통과했다"
    assert "한 조각도 진입하지 않습니다" in r, r


def test_split_reason_shows_the_engines_arithmetic():
    """문장이 엔진의 셈을 그대로 보여 준다 — 「200,000원 ÷ 5회 = 한 조각 40,000원」."""
    r = reason("stock", "krw", 200_000, "price_above", 70_000, 5)
    assert "200,000원 ÷ 5회 = 한 조각 40,000원" in r, r
    assert "분할매수 횟수 × 진입 가격" in r, r


@pytest.mark.parametrize("ac", FLOORED)
def test_split_quotient_at_or_above_trigger_passes(ac):
    """한 조각이 진입 가격 이상이면 수량 1 이 나간다 — 막지 않는다."""
    assert reason(ac, "krw", 200_000, "price_above", 70_000, 2) is None   # 100,000 >= 70,000
    assert reason(ac, "krw", 140_000, "price_above", 70_000, 2) is None   # 70,000 == 70,000


def test_not_count_times_trigger_but_the_quotient():
    """「횟수 × 가격 이상」 이 아니라 ★몫★ 으로 센다 — 엔진이 그 순서로 센다.

    `140,001원 ÷ 2회 = 70,000.5원` ⇒ `int(70000.5/70000) = 1` 로 ★실제로 나간다★.
    """
    assert reason("stock", "krw", 140_001, "price_above", 70_000, 2) is None


@pytest.mark.parametrize("count", [None, 0, 1, -3, "", "1"])
def test_single_or_nonpositive_count_is_treated_as_one(count):
    """못 읽은 횟수·1 이하는 1 로 본다 — 지어낸 횟수로 막지 않는다(§178).

    1 로 보면 종전 한 줄 문장이 그대로 나온다(분할 문장이 아니다).
    """
    r = reason("stock", "krw", 50_000, "price_above", 70_000, count)
    assert r and "÷" not in r, r


@pytest.mark.parametrize("count", ["두번", "2.5", object()])
def test_unreadable_count_is_not_invented(count):
    """`int()` 가 못 읽는 횟수로는 판정하지 않는다 — 스키마가 먼저 422 로 잡는다."""
    assert reason("stock", "krw", 50_000, "price_above", 70_000, count) is None


def test_default_count_keeps_the_old_sentence():
    """6번째 인자를 안 주는 호출은 1 회로 보고 ★한 줄 문장★ 을 낸다."""
    assert reason("stock", "krw", 50_000, "price_above", 70_000) == \
        reason("stock", "krw", 50_000, "price_above", 70_000, 1)


# ── 막지 않는 것(§178 — 지어낸 규칙을 걸지 않는다) ──────────────────────────

@pytest.mark.parametrize("ac", FLOORED)
def test_price_below_is_never_blocked(ac):
    """‹가격이하› 는 체결가가 진입 가격 ★이하★ 라 수량이 오히려 커진다."""
    assert reason(ac, "krw", 50_000, "price_below", 70_000) is None
    assert reason(ac, "krw", 50_000, "price_below", 70_000, 5) is None


@pytest.mark.parametrize("et", [t for t in ALL_ENTRY_TYPES if t != "price_above"])
def test_only_price_above_is_provable_at_registration(et):
    """다른 조건들은 발화 가격을 등록 시점에 알 수 없다 — 막지 않는다."""
    assert reason("stock", "krw", 1, et, 70_000) is None
    assert reason("stock", "krw", 1, et, 70_000, 5) is None


@pytest.mark.parametrize("ac", ["crypto", "spot", "futures"])
def test_fractional_qty_accounts_are_never_blocked(ac):
    """코인·글로벌은 `int()` 가 없어 0.7개가 그대로 나간다 — 막으면 될 주문을 막는다."""
    assert reason(ac, "krw", 50_000, "price_above", 70_000) is None
    assert reason(ac, "usdt", 10, "price_above", 70_000, 5) is None
    assert ac not in _STOCK_LIKE


@pytest.mark.parametrize("st", ["shares", "percent_balance", "", None])
def test_other_size_types_are_left_to_their_own_nets(st):
    """`shares` 는 형제 함수가, `percent_balance` 는 ÷잔고 라서 모른다."""
    assert reason("stock", st, 1, "price_above", 70_000) is None


@pytest.mark.parametrize("amount", [0, -1, -200_000])
@pytest.mark.parametrize("trigger", [0, -70_000, 70_000])
def test_zero_or_negative_is_left_to_the_old_net(amount, trigger):
    """0 이하는 종전 그물(「진입 사이즈는 0보다 커야 합니다.」)이 먼저 잡는다 —
    같은 회에 두 마디를 하지 않는다."""
    assert reason("stock", "krw", amount, "price_above", trigger) is None


def test_zero_trigger_is_left_to_the_entry_value_guard():
    """진입 가격 0 은 `_entry_value_guard` 가 잡는다."""
    assert reason("stock", "krw", 50_000, "price_above", 0) is None


@pytest.mark.parametrize("bad", [None, "", "일십만"])
def test_unreadable_numbers_are_not_invented(bad):
    assert reason("stock", "krw", bad, "price_above", 70_000) is None
    assert reason("stock", "krw", 50_000, "price_above", bad) is None


@pytest.mark.parametrize("ac", ALL_ASSET_CLASSES)
def test_case_and_spacing_do_not_open_the_gate(ac):
    """자산군·사이즈 타입·조건 이름의 대소문자·공백이 그물을 비껴가지 않는다."""
    blocked = ac in FLOORED
    r = reason(f"  {ac.upper()} ", " KRW ", 50_000, " PRICE_ABOVE ", 70_000)
    assert bool(r) == blocked, (ac, r)


# ── 형제 함수와 갈라지지 않는다 ──────────────────────────────────────────────

def test_sibling_shares_net_untouched():
    """형제 `scheduled_shares_below_one_reason` 의 답은 0글자 바뀌지 않았다."""
    assert "수량은 1주 이상이어야 합니다" in scheduled_shares_below_one_reason("stock", "shares", 0.5)
    assert scheduled_shares_below_one_reason("stock", "krw", 0.5) is None


def test_the_two_nets_never_speak_at_once():
    """한 값에 두 함수가 같이 말하지 않는다 — `shares` 와 금액은 배타다."""
    for st in ("shares", "krw", "usdt"):
        a = scheduled_shares_below_one_reason("stock", st, 0.5, 5)
        b = reason("stock", st, 0.5, "price_above", 70_000, 5)
        assert not (a and b), (st, a, b)
