# -*- coding: utf-8 -*-
"""지표 진입 조건을 **일봉 소스가 없는 계좌**에 걸면 엔진이 영영 발동하지 않는다.

★형제 다섯과 같은 가족이고, 이것은 ㊓(종가 토글)과 같은 병이다
(조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊕ · 2026-10-03)★
㊁·㊆ 가 막은 것은 ⟪조건에 닿아도 주문 0건⟫ 인 사이즈 · ㊎·㊑ 가 막은 것은
⟪사자마자 전량 청산⟫ 되는 음수 · ㊓ 와 이것은 ⟪고객이 산 규칙 자체가 한 번도
평가되지 않는⟫ 회다.

★근거는 소스다(추측 0건)★
  ⑴ `scheduled_strategy_engine:489` —
     `_INDICATOR_ENTRIES = {"rsi_below","macd_cross_up","ma_cross_up","bb_lower"}`
     `_entry_met` 는 그 넷에 `_recent_closes` 를 부르고 ★못 받으면 「지표 판정 보류」
     로그 한 줄을 남기고 False★ 다(`:556~563`) — 폴링마다 같고 ★영원히 False★ 다.
  ⑵ `_recent_closes` 의 조달 길은 셋뿐이다(`:407~460`) —
     ⒜ `("stock","us_stock")` → FinanceDataReader ·
     ⒝ 어댑터 `get_candles`/`get_ohlcv`/`fetch_ohlcv` ·
     ⒞ `_daily_closes_via_chart` → `PREVIEW_CHART_MARKET[asset_class]`.
  ⑶ ⒝ 는 ★0건★ 이다(아래 `test_no_adapter_implements_a_candle_method` 가 센다).
  ⑷ ⒞ 의 표는 다섯 칸뿐 — `kr_futures`·`kr_options` 가 ★없다.★
  ⑸ ⇒ 국내 선물·옵션에 지표를 걸면 어떤 종목·임계값이어도 판정이 0회고, 전략은
     만료까지 `pending_entry`(화면 「감시중」)로 앉아 있다. 주문 0건이다.
  ⑹ ★서버 그물이 0줄이었다★ 스키마 pattern 은 지표 넷을 전부 받고 자산군을 보지
     않는다. `_entry_value_guard` 는 ‹값› 만 보고 ‹계좌› 를 보지 않는다.

★같은 서버가 미리보기에서는 이미 거절한다★ `/preview` 는 국내 선물·옵션을 통째로
막는다(`_kr_derivative_block_reason`) — 일봉이 없다는 것을 알고 말하면서, 바로 그
사실에 기대는 등록만 「등록 완료」 를 돌려줬다.

★PC 폼도 이 그물에 걸린다★ 형제 ㊓ 와 다른 점이다. `SCHEDULED_ENTRY_TYPES` 는
자산군을 보지 않고 일곱 버튼을 전부 그린다(`ScheduledStrategyPanel.tsx:1188`) —
국내 선물·옵션 계좌에서도 「RSI 과매도」 를 고를 수 있었다.

여기서 세는 것은 거절 사유를 내는 순수 판정 한 벌이다(DB·세션 0건).
"""
import inspect

import pytest

from app.api.routes.scheduled_strategy import (
    PREVIEW_CHART_MARKET,
    ScheduledStrategyCreate,
    register_scheduled_strategy,
    scheduled_indicator_no_candles_reason as reason,
)
from app.engine.scheduled_preview import INDICATOR_ENTRIES

#: 일봉을 받아올 길이 0개인 자산군 — `PREVIEW_CHART_MARKET` 에 없는 전부.
_NO_CANDLES = ("kr_futures", "kr_options")
#: 일봉이 실제로 오는 다섯 — 지표가 돈다.
_HAS_CANDLES = ("stock", "us_stock", "crypto", "spot", "futures")
#: 지표가 아닌 진입 조건 — 현재가·조건검색으로 판정한다.
_NON_INDICATOR = ("price_below", "price_above", "market", "finq_condition",
                  "condition_search")

_INDICATORS = sorted(INDICATOR_ENTRIES)


# ── 막는다 — 종가를 받아올 길이 0개면 지표는 한 번도 판정되지 않는다 ─────────

@pytest.mark.parametrize("ac", _NO_CANDLES)
@pytest.mark.parametrize("t", _INDICATORS)
def test_every_indicator_blocked_on_every_candleless_asset_class(ac, t):
    msg = reason(ac, t)
    assert msg, f"{ac}/{t} 는 엔진이 영영 판정하지 못하는데 사유가 없다"
    assert "아직 돌지 않습니다" in msg


@pytest.mark.parametrize("t,word", [
    ("rsi_below", "RSI"),
    ("macd_cross_up", "MACD"),
    ("ma_cross_up", "이동평균"),
    ("bb_lower", "볼린저"),
])
def test_message_names_the_condition_the_customer_picked(t, word):
    #: 「지표 조건은 안 됩니다」 로 뭉개지 않는다 — 고객이 ★무엇을 걸었는지★ 되돌려준다.
    msg = reason("kr_futures", t)
    assert msg and msg.startswith(f"{word} 진입 조건은")


@pytest.mark.parametrize("ac,label", [("kr_futures", "국내 선물"),
                                      ("kr_options", "국내 옵션")])
def test_message_names_the_account_in_customer_words(ac, label):
    #: 자산군 이름은 앱이 이미 가진 한 벌(`_ac_label` → `ASSET_CLASS_NAMES`)의 그 글자다.
    assert label in reason(ac, "rsi_below")


def test_message_does_not_leak_internal_field_names():
    msg = reason("kr_futures", "rsi_below")
    for tok in ("asset_class", "entry_condition_type", "rsi_below", "kr_futures",
                "PREVIEW_CHART_MARKET", "_recent_closes"):
        assert tok not in msg


def test_message_tells_what_actually_happens_and_what_to_do_instead():
    #: §178 — 「안 됩니다」 로 끝내지 않는다. 왜 0건인지와 ⟪무엇으로 등록하면 되는지⟫.
    msg = reason("kr_options", "bb_lower")
    assert "과거 일봉을 받아올 곳이 없어" in msg
    assert "주문 0건" in msg
    assert "감시중" in msg
    assert "가격이하·가격이상·즉시 진입으로 등록하세요" in msg


# ── 막지 않는다(§178) ────────────────────────────────────────────────────────

@pytest.mark.parametrize("ac", _HAS_CANDLES)
@pytest.mark.parametrize("t", _INDICATORS)
def test_asset_classes_with_a_daily_candle_source_pass(ac, t):
    #: 그 다섯은 FDR·`_chart_impl` 로 종가가 실제로 온다 — 되는 것을 막지 않는다.
    assert reason(ac, t) is None


@pytest.mark.parametrize("ac", _NO_CANDLES + _HAS_CANDLES)
@pytest.mark.parametrize("t", _NON_INDICATOR)
def test_non_indicator_conditions_pass_everywhere(ac, t):
    #: 가격 조건은 현재가만 본다(`_check_entry_condition`) — 국내 선물·옵션도
    #: `_get_current_price` 가 `get_quote` 로 현재가를 받는다(`engine:359`).
    #: 조건검색 계열은 종가 시계열이 아니라 조건검색 엔진으로 간다.
    assert reason(ac, t) is None


@pytest.mark.parametrize("ac", [None, "", "   "])
def test_unreadable_asset_class_is_not_blocked(ac):
    #: 못 읽은 자산군을 지어내 막지 않는다 — 인스턴스 정합 검증이 먼저 말한다.
    assert reason(ac, "rsi_below") is None


@pytest.mark.parametrize("t", [None, "", "   "])
def test_unreadable_condition_is_not_blocked(t):
    assert reason("kr_futures", t) is None


def test_unknown_condition_is_not_assumed_to_be_an_indicator():
    #: 표에 없는 이름을 지표라고 단정하지 않는다 — 스키마가 먼저 422 로 말한다.
    assert reason("kr_futures", "some_future_condition") is None


def test_whitespace_is_tolerated_on_both_sides():
    assert reason(" kr_futures ", " rsi_below ")
    assert reason(" stock ", " rsi_below ") is None


# ── 판정의 근거는 사본이 아니라 ★엔진이 실제로 보는 그 표★ 다 ───────────────

def test_the_gate_reads_the_engine_s_own_candle_market_table():
    #: 사본을 만들면 일봉 소스가 하나 늘 때 한쪽만 고쳐져 갈린다.
    src = inspect.getsource(reason)
    assert "PREVIEW_CHART_MARKET" in src
    assert "INDICATOR_ENTRIES" in src


def test_candleless_set_is_exactly_what_the_table_omits():
    #: 이 시험의 전제 자체 — 표에 없는 자산군이 늘거나 줄면 여기서 센다.
    allowed = set(ScheduledStrategyCreate.model_fields["asset_class"]
                  .metadata[0].pattern.strip("^$()").split("|"))
    assert set(_HAS_CANDLES) == set(PREVIEW_CHART_MARKET)
    assert allowed - set(PREVIEW_CHART_MARKET) == set(_NO_CANDLES)


def test_indicator_set_matches_the_engine():
    from app.engine.scheduled_strategy_engine import _INDICATOR_ENTRIES
    assert INDICATOR_ENTRIES == _INDICATOR_ENTRIES


def test_no_adapter_implements_a_candle_method():
    #: ⑶ 의 전제 — 어댑터가 캔들을 주기 시작하면 이 그물은 근거를 잃는다.
    #: 그날 이 시험이 빨개지고, 그때 이 함수를 다시 읽으면 된다.
    import pathlib
    root = pathlib.Path(inspect.getfile(register_scheduled_strategy)).parents[3]
    hits = []
    for d in ("adapters", "services"):
        for f in (root / "app" / d).rglob("*.py"):
            text = f.read_text(encoding="utf-8", errors="ignore")
            for meth in ("def get_candles", "def get_ohlcv", "def fetch_ohlcv("):
                if meth in text:
                    hits.append(f"{f.name}:{meth}")
    assert hits == [], f"어댑터가 캔들을 주기 시작했다 — 그물의 전제를 다시 읽어라: {hits}"


# ── 두 자리에 걸려 있는가 ────────────────────────────────────────────────────

def test_wired_into_the_shared_registration_logic():
    src = inspect.getsource(register_scheduled_strategy)
    assert "scheduled_indicator_no_candles_reason" in src


def test_wired_into_webhook_registration():
    from app.api.routes import webhooks
    src = inspect.getsource(webhooks._check_config_semantics)
    assert "scheduled_indicator_no_candles_reason" in src


def test_entry_value_guard_still_speaks_first():
    #: 종전 400 문구는 0글자다 — `_entry_value_guard` 가 이 그물보다 ★앞★ 에 선다.
    src = inspect.getsource(register_scheduled_strategy)
    assert src.index("_entry_value_guard") < src.index("scheduled_indicator_no_candles_reason")


def test_schema_still_accepts_every_indicator_for_every_asset_class():
    #: 스키마에 제약을 달면 고객이 읽는 것은 파이단틱 영문이다 — 그래서 그물은
    #: ★한국어 사유를 내는 이 함수★ 쪽에 두었다. 전제가 바뀌면 센다.
    pattern = ScheduledStrategyCreate.model_fields["entry_condition_type"].metadata[0].pattern
    for t in _INDICATORS:
        assert t in pattern


def test_the_two_fields_are_in_the_webhook_whitelist():
    #: 이 그물이 필요한 까닭 — 화이트리스트에 둘이 있으므로 고객이 보낼 수 있다.
    from app.api.routes.marketplace import STRATEGY_SETTING_FIELDS
    assert "entry_condition_type" in STRATEGY_SETTING_FIELDS
    assert "asset_class" in STRATEGY_SETTING_FIELDS


def test_sibling_nets_are_untouched():
    #: 형제 다섯의 문장은 PC·폰 사본과 파리티가 걸려 있다 — 본문 0글자다.
    from app.api.routes.scheduled_strategy import (
        scheduled_close_time_ignored_reason,
        scheduled_immediate_tp_exit_reason,
        scheduled_inverted_trailing_reason,
        scheduled_shares_below_one_reason,
    )
    assert "목표 수익률(TP)은 0보다 커야 합니다" in (scheduled_immediate_tp_exit_reason(-5) or "")
    assert "트레일링 거리는 0보다 커야 합니다" in (scheduled_inverted_trailing_reason(1.0, -2.0) or "")
    assert scheduled_shares_below_one_reason("stock", "shares", 0.5)
    assert "종가청산(장 마감 전량 청산)은 국내주식에서만 돕니다" in (
        scheduled_close_time_ignored_reason("crypto", True, False) or "")
