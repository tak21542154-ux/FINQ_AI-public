# -*- coding: utf-8 -*-
"""「📜 내 기록」의 「종목」 칸에 종목 아닌 것이 서지 않는다 (조각 ᵈʳᵛ-ᵉᵛᶠᵉᵃᵗˢʸᵐ · 2026-10-02).

★왜 이 파일이 따로 있나★ 이웃 `test_user_timeline.py` 는 `_event_title`·`_event_subtitle`
을 재는데, 「종목」 칸(`symbol`)을 **무엇으로 채우는가** 는 아무도 재지 않았다 — 그래서
`feature` 가 종목이 아닌 유형(가입·코파일럿·백테스트·증권사 연결)에서 내부 키가
고객 화면까지 그대로 흘렀다. 그 칸을 직접 재는 시험을 둔다.
"""
import pytest

from app.services.audit_service import (
    _NON_SYMBOL_FEATURE_EVENTS,
    _event_subtitle,
    _event_symbol,
    _event_title,
)


# ── 종목이 아닌 `feature` 는 빈 칸이다 ────────────────────────────────────────
@pytest.mark.parametrize("event_type, feature", [
    # `auth_service.py:120` — feature=user.username. ★가입한 고객 전원의 줄이다★
    ("onboarding_signup", "hong_gildong"),
    # `instances.py:415` — feature=data.broker_type
    ("onboarding_broker_added", "kis"),
    # `ai_copilot.py:162`
    ("onboarding_ai_used", "copilot"),
    # `routes/onboarding.py:334` — 클라이언트가 보낸 임의 값
    ("onboarding_paper_run", "paper"),
    # `ai_usage.AI_COPILOT_FEATURE`
    ("ai_copilot_call", "copilot.ask"),
])
def test_internal_feature_keys_never_land_in_symbol(event_type, feature):
    assert _event_symbol(event_type, feature, {}) == ""


def test_internal_key_does_not_reach_the_title_either():
    """`_event_title` 은 종목을 **제목 앞에** 붙인다 — 빈 칸이면 이름표만 선다."""
    sym = _event_symbol("ai_copilot_call", "copilot.ask", {})
    assert _event_title("ai_copilot_call", sym, {}) == "AI 코파일럿 질문"

    sym = _event_symbol("onboarding_signup", "hong_gildong", {})
    title = _event_title("onboarding_signup", sym, {})
    assert title == "가입 완료"
    assert "hong_gildong" not in title


def test_signup_username_is_not_leaked_anywhere_on_the_row():
    """가입 줄은 제목·종목·보충줄 **어디에도** 로그인 아이디를 적지 않는다."""
    uid = "hong_gildong"
    sym = _event_symbol("onboarding_signup", uid, {})
    assert uid not in sym
    assert uid not in _event_title("onboarding_signup", sym, {})
    assert uid not in _event_subtitle("onboarding_signup", {}, uid)


# ── 종목인 자리는 한 글자도 안 바뀐다 ─────────────────────────────────────────
@pytest.mark.parametrize("event_type", [
    "scheduled_register",       # scheduled_strategy.py:1205 — feature=body.symbol
    "onboarding_real_run",      # scheduled_strategy.py:1219 — feature=body.symbol
    "STRATEGY_PAUSE",           # record_audit — feature=payload["symbol"]
    "STRATEGY_RESUME",
    "STRATEGY_BUY_HALT",
    "INSTANCE_RESUME_STRATEGIES",
    "random_future_event",      # 표 밖의 유형도 종전처럼 원문 그대로다
])
def test_real_symbol_rows_unchanged(event_type):
    assert _event_symbol(event_type, "005930", {}) == "005930"


def test_meta_symbol_wins_over_feature():
    """종전처럼 `meta["symbol"]` 이 먼저다 — 그 길은 한 칸도 안 움직였다."""
    assert _event_symbol("scheduled_register", "feature-값", {"symbol": "BTC/USDT"}) == "BTC/USDT"


def test_meta_symbol_wins_even_for_non_symbol_event_types():
    """적는 쪽이 메타에 종목을 실어 주면 그것을 쓴다 — 빈 칸 규칙은 `feature` 에만 걸린다."""
    assert _event_symbol("ai_copilot_call", "copilot.ask", {"symbol": "005930"}) == "005930"


# ── `backtest_run` — 「{경로} · {종목}」 에서 종목만 꺼낸다 ────────────────────
def test_backtest_feature_yields_only_the_symbol():
    """`backtest_usage.backtest_run_feature` 가 조립한 꼴 그대로 넣어 잰다."""
    from app.services.backtest_usage import backtest_run_feature

    assert _event_symbol("backtest_run", backtest_run_feature("backtest.simulate", "005930"), {}) == "005930"
    assert _event_symbol("backtest_run", backtest_run_feature("crypto.backtest", "KRW-BTC"), {}) == "KRW-BTC"


def test_backtest_route_name_is_never_called_a_symbol():
    """종목을 모르는 회차에는 경로만 적힌다 — 경로 이름을 종목이라고 적지 않는다(§178)."""
    from app.services.backtest_usage import backtest_run_feature

    assert _event_symbol("backtest_run", backtest_run_feature("backtest.simulate"), {}) == ""
    assert _event_symbol("backtest_run", "backtest.strategy", {}) == ""


def test_backtest_title_shows_the_symbol_not_the_route():
    sym = _event_symbol("backtest_run", "backtest.simulate · 005930", {})
    assert _event_title("backtest_run", sym, {}) == "005930 백테스트 실행"


# ── 증권사 연결 — 종목 칸에서 내린 값을 보충줄이 이름으로 받는다 ──────────────
@pytest.mark.parametrize("code, expected", [
    ("kis", "한국투자증권"),
    ("kiwoom", "키움증권"),
    ("upbit", "업비트"),
    ("binance", "바이낸스"),
])
def test_broker_added_subtitle_names_the_broker(code, expected):
    """이름은 랜딩이 쓰는 레지스트리 한 벌(`public_candles._BROKER_LABEL`)이 정한다."""
    assert _event_subtitle("onboarding_broker_added", {}, code) == expected


def test_broker_added_subtitle_uses_the_shared_registry_object():
    """새 표를 세우지 않았다 — 같은 객체를 부른다(갈리면 이 시험이 깨진다)."""
    from app.api.routes.public_candles import _BROKER_LABEL

    for code, label in _BROKER_LABEL.items():
        assert _event_subtitle("onboarding_broker_added", {}, code) == label


@pytest.mark.parametrize("code", ["mock", "db_broker"])
def test_broker_added_subtitle_hides_internal_brokers(code):
    """`_BROKER_HIDDEN` 이 «화면에 안 낸다» 고 적어 둔 값은 여기서도 빈 칸이다."""
    assert _event_subtitle("onboarding_broker_added", {}, code) == ""


def test_broker_added_subtitle_invents_nothing_for_unknown_codes():
    """레지스트리 밖의 코드는 이름을 지어내지 않고 빈 칸이다(§178)."""
    assert _event_subtitle("onboarding_broker_added", {}, "no_such_broker_9") == ""
    assert _event_subtitle("onboarding_broker_added", {}, "") == ""
    assert _event_subtitle("onboarding_broker_added", {}, None) == ""


def test_broker_added_subtitle_is_case_insensitive():
    assert _event_subtitle("onboarding_broker_added", {}, "KIS") == "한국투자증권"


def test_broker_added_subtitle_prefers_meta_over_feature():
    assert _event_subtitle("onboarding_broker_added", {"broker_type": "upbit"}, "kis") == "업비트"


# ── 시그니처 — 세 번째 칸은 선택이다(이웃 시험 열다섯 곳이 두 칸으로 부른다) ──
def test_event_subtitle_third_arg_is_optional():
    assert _event_subtitle("random_event", {}) == ""
    assert _event_subtitle("scheduled_register", {"asset_class": "us_stock"}) == "해외주식"


def test_non_symbol_event_table_is_not_empty():
    """표가 비면 이 조각이 되돌려진 것이다 — 그 회차를 알아차리게 한다."""
    assert "onboarding_signup" in _NON_SYMBOL_FEATURE_EVENTS
    assert "ai_copilot_call" in _NON_SYMBOL_FEATURE_EVENTS
