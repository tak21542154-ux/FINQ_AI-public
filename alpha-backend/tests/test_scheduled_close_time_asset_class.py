# -*- coding: utf-8 -*-
"""종가매수·종가매도를 **국내주식이 아닌 계좌**에 걸면 엔진이 그 값을 읽지 않는다.

★형제 넷과 같은 가족이고, 막는 까닭만 다르다(조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊓ · 2026-10-03)★
㊁·㊆ 가 막은 것은 ⟪조건에 닿아도 주문 0건⟫ 인 사이즈 · ㊎·㊑ 가 막은 것은
⟪사자마자 전량 청산⟫ 되는 음수. 이것은 ⟪켜 둔 토글이 통째로 무동작⟫ 인 회다.

★근거는 소스다(추측 0건)★
  ⑴ `scheduled_strategy_engine:4631` —
     `if (strategy.sell_at_close and strategy.asset_class == "stock"`
     `        and _is_past_close_kst(strategy.close_time_kst)):`
     ⇒ 국내주식이 아니면 `close_time` 청산이 ★한 번도 평가되지 않는다.★
  ⑵ `:4332` — `if getattr(strategy, "buy_at_close", False) and strategy.asset_class == "stock":`
     ⇒ 국내주식이 아니면 마감 창(마감~+15분) 갈래로 가지 않고 보통 진입 조건
     평가로 흘러간다. 「마감 때 산다」 가 ★조건이 맞는 아무 시각★ 이 된다.
  ⑶ `:2288` — `_entry_ot = "market" if getattr(strategy, "buy_at_close", False) else "limit"`
     이 줄엔 자산군 갈림이 ★0줄★ 이다 ⇒ 비-국내주식 회는 마감에 사지도 않으면서
     주문만 지정가에서 시장가로 바뀐다. 고객이 고른 것 둘 중 ★하나도 맞지 않는다.★
  ⑷ 스키마는 자산군을 보지 않는다 — `sell_at_close: bool = False` ·
     `buy_at_close: bool = False`. 공용 등록 로직에 있던 갈림은 ★둘이 동시에 켜진
     회★ 하나뿐이고(「함께 사용할 수 없습니다」) 그 문장은 0글자도 안 바뀐다.

★걸리는 길은 화면이 없는 길이다★ PC·폰 폼은 스스로 거짓을 실어 보낸다
(`StrategyForm.tsx:874` 의 `isStock && sellAtClose` · `scheduled-new.tsx:1080` 의
`assetClass === 'stock' ? sellAtClose : false`) — 그래서 두 폼은 이 그물에 한 번도
걸리지 않는다. 걸리는 것은 웹훅 등록·웹훅 발화·API 직호출·어드민이고,
★웹훅은 이 사실을 들을 자리가 끝까지 0곳★ 이다(목록의 ⚠ 고지는 전략 행이 생긴
뒤에만 읽히는데 웹훅은 발화할 때까지 그 행이 없다).

여기서 세는 것은 거절 사유를 내는 순수 판정 한 벌이다(DB·세션 0건).
"""
import inspect

import pytest

from app.api.routes.scheduled_strategy import (
    ScheduledStrategyCreate,
    register_scheduled_strategy,
    scheduled_close_time_ignored_reason as reason,
)

#: 엔진 두 갈래가 `== "stock"` 으로 거르는 나머지 전부.
_NON_STOCK = ("us_stock", "crypto", "spot", "futures", "kr_futures", "kr_options")


# ── 막는다 — 국내주식이 아니면 그 토글은 한 번도 읽히지 않는다 ───────────────

@pytest.mark.parametrize("ac", _NON_STOCK)
def test_sell_at_close_blocked_on_every_non_stock_asset_class(ac):
    msg = reason(ac, True, False)
    assert msg, f"{ac} 의 종가청산은 엔진이 읽지 않는데 사유가 없다"
    assert "종가청산(장 마감 전량 청산)은 국내주식에서만 돕니다" in msg


@pytest.mark.parametrize("ac", _NON_STOCK)
def test_buy_at_close_blocked_on_every_non_stock_asset_class(ac):
    msg = reason(ac, False, True)
    assert msg, f"{ac} 의 종가매수는 엔진이 읽지 않는데 사유가 없다"
    assert "종가매수(장 마감 시각 시장가 진입)는 국내주식에서만 돕니다" in msg


@pytest.mark.parametrize("ac,label", [
    ("us_stock", "해외주식"),
    ("crypto", "코인(원화마켓)"),
    ("kr_futures", "국내 선물"),
])
def test_message_names_the_account_in_customer_words(ac, label):
    #: 자산군 이름은 앱이 이미 가진 한 벌(`_ac_label`)의 그 글자다 — 새 낱말 0개.
    assert label in reason(ac, True, False)
    assert label in reason(ac, False, True)


def test_message_does_not_leak_internal_field_names():
    for msg in (reason("crypto", True, False), reason("crypto", False, True)):
        assert "sell_at_close" not in msg
        assert "buy_at_close" not in msg
        assert "asset_class" not in msg
        assert "close_time_kst" not in msg


def test_message_tells_what_actually_happens_instead():
    #: §178 — 「안 됩니다」 로 끝내지 않고 ⟪무엇이 대신 도는가⟫ 를 적는다.
    sell = reason("crypto", True, False)
    assert "저장된 익절·손절로만 청산됩니다" in sell
    assert "종가청산을 끄고 등록하세요" in sell
    buy = reason("crypto", False, True)
    assert "진입 조건이 맞는 아무 시각에 들어가며" in buy
    assert "지정가에서 시장가로 바뀝니다" in buy
    assert "종가매수를 끄고 등록하세요" in buy


def test_both_on_reports_the_sell_side_first():
    #: 공용 등록 로직에서는 ★둘 다 켜진 회★ 를 종전 문장이 먼저 막는다(0글자 바뀜).
    #: 그 문장이 없는 웹훅 등록에서는 이 함수가 말하는데, 둘 다 무동작이므로
    #: 어느 쪽을 적어도 참이다 — 순서를 고정해 문장이 흔들리지 않게 한다.
    assert "종가청산" in reason("crypto", True, True)


# ── 막지 않는다(§178) ────────────────────────────────────────────────────────

@pytest.mark.parametrize("sell,buy", [(True, False), (False, True), (True, True), (False, False)])
def test_domestic_stock_always_passes(sell, buy):
    #: 국내주식에서는 두 갈래가 ★실제로 돈다.★
    assert reason("stock", sell, buy) is None


@pytest.mark.parametrize("ac", ("stock",) + _NON_STOCK)
def test_both_off_passes_everywhere(ac):
    #: 엔진은 두 갈래 ★안에서만★ `close_time_kst` 를 읽는다 — 꺼진 회의 마감 시각은
    #: 아무 일도 하지 않는다. 읽히지 않는 값으로 등록을 죽이지 않는다.
    assert reason(ac, False, False) is None
    assert reason(ac) is None


@pytest.mark.parametrize("ac", [None, "", "   "])
def test_unreadable_asset_class_is_not_blocked(ac):
    #: 못 읽은 자산군을 지어내 막지 않는다 — 인스턴스 정합 검증이 먼저 말한다.
    assert reason(ac, True, False) is None
    assert reason(ac, False, True) is None


@pytest.mark.parametrize("falsy", [None, 0, "", False])
def test_falsy_toggles_are_not_blocked(falsy):
    assert reason("crypto", falsy, falsy) is None


def test_whitespace_padded_stock_passes():
    #: 엔진은 컬럼 값을 그대로 비교하지만, 사유문이 공백 한 칸으로 갈리지 않게 한다.
    assert reason(" stock ", True, False) is None


def test_close_time_is_not_this_function_s_business():
    #: 시각으로는 가르지 않는다 — 국내주식이면 돌고 아니면 안 돈다. 인자로 받지도 않는다.
    params = " ".join(inspect.signature(reason).parameters)
    assert "close_time" not in params


# ── 두 자리에 걸려 있는가 ────────────────────────────────────────────────────

def test_wired_into_the_shared_registration_logic():
    src = inspect.getsource(register_scheduled_strategy)
    assert "scheduled_close_time_ignored_reason" in src


def test_wired_into_webhook_registration():
    from app.api.routes import webhooks
    src = inspect.getsource(webhooks._check_config_semantics)
    assert "scheduled_close_time_ignored_reason" in src


def test_both_on_gate_still_runs_first_in_the_shared_logic():
    #: 종전 400 문구는 0글자다 — 그 갈림이 이 그물보다 ★앞★ 에 있어야 같은 문장이 나간다.
    src = inspect.getsource(register_scheduled_strategy)
    assert src.index("함께 사용할 수 없습니다") < src.index("scheduled_close_time_ignored_reason")


def test_schema_still_does_not_look_at_asset_class():
    #: 스키마에 제약을 달면 고객이 읽는 것은 파이단틱 영문이다 — 그래서 그물은
    #: ★한국어 사유를 내는 이 함수★ 쪽에 두었다. 전제가 바뀌면 센다.
    for name in ("sell_at_close", "buy_at_close"):
        f = ScheduledStrategyCreate.model_fields[name]
        assert f.default is False
        assert not getattr(f, "metadata", None), f"{name} 에 제약이 생겼다 — 전제를 다시 읽어라"


def test_the_two_flags_are_in_the_webhook_whitelist():
    #: 이 그물이 필요한 까닭 자체다 — 화이트리스트에 둘이 있으므로 고객이 보낼 수 있다.
    from app.api.routes.marketplace import STRATEGY_SETTING_FIELDS
    assert "sell_at_close" in STRATEGY_SETTING_FIELDS
    assert "buy_at_close" in STRATEGY_SETTING_FIELDS
    assert "asset_class" in STRATEGY_SETTING_FIELDS


def test_sibling_nets_are_untouched():
    #: 형제 넷의 문장은 PC·폰 사본과 파리티가 걸려 있다 — 본문 0글자다.
    from app.api.routes.scheduled_strategy import (
        scheduled_immediate_tp_exit_reason,
        scheduled_inverted_trailing_reason,
        scheduled_shares_below_one_reason,
    )
    assert "목표 수익률(TP)은 0보다 커야 합니다" in (scheduled_immediate_tp_exit_reason(-5) or "")
    assert "트레일링 거리는 0보다 커야 합니다" in (scheduled_inverted_trailing_reason(1.0, -2.0) or "")
    assert scheduled_shares_below_one_reason("stock", "shares", 0.5)
