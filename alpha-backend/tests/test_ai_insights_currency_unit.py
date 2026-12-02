"""포트폴리오 AI 조언 — 달러 계좌만 쓰는 고객에게 금액을 「원」이라 말하던 것 회귀 고정.

★수정 전에 실제로 있었던 것(2026-09-04 실측, 조각 ㋿¹¹³)★
`ai_insights.py` 는 금액을 말하는 자리 9곳에서 전부 `fmt_won` 을 불러 `원` 을 붙였고,
`_fx_exposure` 머리주석은 「프론트가 넘기는 value 는 이미 원화로 환산된 평가액이다」
라고 적어 두었다. **그 전제가 거짓이다.** 데스크톱은
`UnifiedDashboard.tsx:589` 에서 `acDonut.slices[].value`(= `effAsset`)를 그대로 싣고,
그 값은 브로커 잔고의 **정산 통화 그대로**다(미국주식=USD · 글로벌 현물/선물=USDT ·
국내주식·코인 원화마켓=KRW — 같은 파일 `:268~277` 주석). 그래서 바이낸스 선물만
쓰는 고객은 $12,345 를

    "현재 1개 투자처, 총 12,345원 규모입니다."

라고 들었다. 화면의 다른 자리(타일 ㋿¹⁷ᵃ · 도넛 중앙 ㋿¹⁰⁰ · 비중 ㋿¹⁰⁸)는 이미
통화별로 갈라 놓았고 **AI 조언만 남아 있었다**(§178).

★이 파일이 못 박는 세 가지★
1. 통화가 하나면 그 통화 단위로 말한다(표기 규약은 데스크톱 `paperMoney` 와 같은 벌).
2. **환율을 지어내지 않는다** — 전액이 해외통화면 「1% 움직이면 N원」 대신 「약 1%」.
3. **통화가 섞이면 값을 먼저 맞춘다**(조각 ㋿¹¹⁴ 에서 이어 감) — 실측 환율이
   있으면 KRW 한 기준으로 환산해 비중·위험도를 참으로 만들고, 폴백 상수뿐이면
   환산하지 않는다. 단위만 고치면 틀린 값에 맞는 단위를 붙이는 꼴이 된다.
"""

import pytest

from app.api.routes import ai_insights
from app.api.routes.ai_insights import (
    _build_advice_prompt,
    _data_advice,
    _fx_sentence,
    _holdings_currency,
    fmt_money,
    fmt_won,
)
from app.schemas.schemas import PortfolioHolding


def H(name: str, ac: str, value: float, pnl: float = 0.0) -> PortfolioHolding:
    return PortfolioHolding(name=name, asset_class=ac, value=value, pnl_pct=pnl)


# ── 통화 판정 ────────────────────────────────────────────────────────────────

@pytest.mark.parametrize(
    "asset_class,currency",
    [("stock", "KRW"), ("crypto", "KRW"), ("us_stock", "USD"), ("spot", "USDT"), ("futures", "USDT")],
)
def test_single_asset_class_gives_its_currency(asset_class, currency):
    assert _holdings_currency([H("x", asset_class, 1_000)]) == currency


def test_same_currency_from_two_asset_classes_is_still_one_currency():
    """★자산군이 갈려도 통화가 같으면 하나다★ 키움 + 업비트 원화마켓."""
    assert _holdings_currency([H("삼성전자", "stock", 1_000), H("BTC", "crypto", 500)]) == "KRW"
    assert _holdings_currency([H("BTC", "spot", 1_000), H("ETH-PERP", "futures", 500)]) == "USDT"


def test_mixed_currencies_give_none():
    assert _holdings_currency([H("삼성전자", "stock", 1_000), H("테슬라", "us_stock", 500)]) is None


def test_zero_value_row_does_not_flip_to_mixed():
    """평가액 0 인 줄은 화면에 금액을 못 만든다 — 그 줄 때문에 종전(원)으로 되돌아가면
    실제로 보이는 달러 금액이 다시 원이라 찍힌다."""
    assert _holdings_currency([H("BTC-PERP", "futures", 1_000), H("빈 계좌", "stock", 0)]) == "USDT"


def test_no_holdings_gives_none():
    assert _holdings_currency([]) is None


# ── 표기 ─────────────────────────────────────────────────────────────────────

def test_money_text_matches_desktop_convention():
    """데스크톱 `paperMoney`(backend.ts:3181) 와 같은 벌이다 — 두 화면이 갈리면 안 된다."""
    assert fmt_money(12_345.6, "USD") == "$12,345.60"
    assert fmt_money(12_345.6, "USDT") == "$12,345.60"
    assert fmt_money(12_345.6, "KRW") == "12,346원"


def test_unknown_currency_keeps_the_old_text():
    assert fmt_money(12_345.6, None) == fmt_won(12_345.6) == "12,346원"


# ── 고객이 실제로 읽는 자리 ──────────────────────────────────────────────────

def test_dollar_only_customer_is_not_told_won():
    r = _data_advice([H("BTC-PERP", "futures", 12_345.0, 3.0)], 12_345.0)
    assert "$12,345.00" in r.summary
    assert "12,345원" not in r.summary


def test_won_only_customer_reads_exactly_what_they_read_before():
    """★되던 말을 뺏지 않는다★ 원화 계좌만 쓰는 고객의 문장은 한 글자도 안 바뀐다."""
    r = _data_advice([H("삼성전자", "stock", 1_000_000.0, 1.0)], 1_000_000.0)
    assert "1,000,000원" in r.summary
    assert "$" not in r.summary


# ── 통화가 섞인 고객(조각 ㋿¹¹⁴) — 값을 먼저 맞춘다 ──────────────────────────
#
# ★수정 전에 실제로 있었던 것★ 키움 1,000만원 + 바이낸스 선물 $10,000 인 고객은
# 페이로드가 `10,000,000` 과 `10,000` 으로 와서 그냥 더해졌다. 선물이 **0.1%** 로
# 잡혀 `_AC_RISK` 가중평균이 국내주식(0.5) 쪽으로 눌리고 위험도가 '낮음'·성향이
# '방어형' 으로 나갔다. 실제 선물 노출은 절반이 넘는다 — **계산으로 확인되는 위험을
# 낮춰 말한 것**이라 §178 과 정면으로 어긋난다.

_MIXED = [H("삼성전자", "stock", 10_000_000.0, 1.0), H("BTC-PERP", "futures", 10_000.0, 5.0)]


@pytest.fixture
def live_rate(monkeypatch):
    """실측 환율이 있는 상태(1 USD = 1,400원). ★테스트가 망을 타지 않는다★"""
    monkeypatch.setattr(ai_insights, "get_usd_krw_with_source", lambda: (1400.0, "live"))


@pytest.fixture
def fallback_only(monkeypatch):
    """환율을 아무 데서도 못 구해 상수만 있는 상태 — 환산하면 안 되는 갈래."""
    monkeypatch.setattr(ai_insights, "get_usd_krw_with_source", lambda: (1350.0, "fallback"))


def test_mixed_customer_futures_weight_is_no_longer_understated(live_rate):
    """$10,000 는 1,400만원이다 — 선물이 0.1% 가 아니라 과반이어야 한다."""
    r = _data_advice(_MIXED, 10_010_000.0)
    assert "코인 선물 58.3%" in r.summary        # 14,000,000 / 24,000,000
    assert "국내주식 41.7%" in r.summary
    assert "0.1%" not in r.summary


def test_mixed_customer_risk_is_not_downplayed(live_rate):
    """★여기가 이 조각의 이유다★ 위험을 낮춰 말하던 것이 사라진다."""
    before_bug = _data_advice(_MIXED, 10_010_000.0)
    assert before_bug.risk_level != "낮음"
    assert before_bug.tendency != "방어형"


def test_mixed_customer_total_is_the_converted_sum(live_rate):
    r = _data_advice(_MIXED, 10_010_000.0)
    assert "총 24,000,000원" in r.summary
    assert "10,010,000원" not in r.summary


def test_mixed_customer_is_told_which_rate_was_used(live_rate):
    """★환산했다고 밝히지 않으면 고객이 검증할 수 없다★(§178)"""
    r = _data_advice(_MIXED, 10_010_000.0)
    assert "1 USD = 1,400.00원" in r.summary
    assert "실시간 시세" in r.summary


# ── 환율을 못 구하는 시간대(조각 ㋿¹¹⁵) — 맞출 수 없으면 계산하지 않는다 ─────────
#
# ★㋿¹¹⁴ 가 남겨 둔 자리다★ 폴백 상수뿐이면 환산하지 않고 **종전 갈래로 돌아갔는데**,
# 그 종전 갈래가 결함 그 자체였다 — 위의 `_MIXED` 고객이 「총 10,010,000원 · 코인 선물
# 0.1% · 위험도 '낮음' · 성향 '방어형'」 을 그대로 받았다. 환율 API 가 죽은 시간대의
# 고객만 위험이 낮게 적힌 화면을 보는 셈이다(§178).

def test_fallback_constant_is_never_used_as_a_rate(fallback_only):
    """★지어내지 않는다★ 폴백 상수는 환율로도, 금액으로도 쓰이지 않는다."""
    r = _data_advice(_MIXED, 10_010_000.0)
    assert "1 USD =" not in r.summary
    assert "1,350" not in r.summary


def test_no_rate_does_not_report_a_mixed_total(fallback_only):
    """★고친 것★ 환율이 없으면 더한 합을 말하지 않는다(종전: 「총 10,010,000원」)."""
    r = _data_advice(_MIXED, 10_010_000.0)
    assert "10,010,000" not in r.summary
    assert "총 평가금액" not in r.summary or "계산하지 않았습니다" in r.summary


def test_no_rate_does_not_downplay_risk(fallback_only):
    """★이 조각의 이유★ 위험도·성향을 **내지 않는다**(종전: '낮음'·'방어형')."""
    r = _data_advice(_MIXED, 10_010_000.0)
    assert r.risk_level == "-"
    assert r.tendency == "판정 보류"
    assert "0.1%" not in r.summary
    assert "방어형" not in r.summary


def test_no_rate_still_tells_per_currency_subtotals(fallback_only):
    """★말할 수 있는 것까지는 말한다★ 통화별 소계는 환율과 무관하게 참이다."""
    r = _data_advice(_MIXED, 10_010_000.0)
    assert "원화 10,000,000원(1곳)" in r.summary
    assert "USDT $10,000.00(1곳)" in r.summary


def test_no_rate_says_why_it_cannot_say_more(fallback_only):
    """★사유를 안 적으면 고객은 화면이 고장 난 줄로 읽는다★ 배지·집중도·제안이 통째로
    빠지기 때문이다."""
    r = _data_advice(_MIXED, 10_010_000.0)
    assert "환율을 구하지 못해" in r.summary
    assert "복구되면" in r.summary


def test_no_rate_keeps_the_compliance_disclaimer(fallback_only):
    r = _data_advice(_MIXED, 10_010_000.0)
    assert any("본인 책임" in s for s in r.suggestions)


def test_live_rate_customer_is_untouched_by_the_no_rate_path(live_rate):
    """실측 환율이 있으면 ㋿¹¹⁴ 갈래 그대로 — 되던 말을 뺏지 않는다."""
    r = _data_advice(_MIXED, 10_010_000.0)
    assert r.tendency != "판정 보류" and r.risk_level != "-"
    assert "총 24,000,000원" in r.summary


def test_single_currency_customer_is_untouched_by_the_no_rate_path(fallback_only):
    """통화가 하나면 환율이 없어도 종전 그대로다(환산할 것이 없다)."""
    r = _data_advice([H("BTC-PERP", "futures", 12_345.0, 1.0)], 12_345.0)
    assert r.tendency != "판정 보류"
    assert "$12,345.00" in r.summary


def test_mixed_prompt_feeds_the_same_basis_to_the_model(live_rate):
    """규칙 요약과 LLM 컨텍스트가 갈리면 같은 고객이 다른 숫자를 본다."""
    prompt = _build_advice_prompt(_MIXED, 10_010_000.0)
    assert "1 USD = 1,400.00원" in prompt
    assert "총 평가금액: 24,000,000원" in prompt
    assert "$" not in prompt


def test_fallback_prompt_does_not_claim_a_conversion(fallback_only):
    prompt = _build_advice_prompt(_MIXED, 10_010_000.0)
    assert "1 USD =" not in prompt


def test_single_currency_customer_never_asks_for_a_rate(monkeypatch):
    """★환산이 필요 없는 고객은 환율 조회조차 하지 않는다★ 원화 전용·달러 전용은
    그 통화 그대로가 이미 참이다(망·캐시를 건드릴 이유가 없다)."""
    def boom():
        raise AssertionError("통화가 하나인데 환율을 조회했다")

    monkeypatch.setattr(ai_insights, "get_usd_krw_with_source", boom)
    assert "1,000,000원" in _data_advice([H("삼성전자", "stock", 1_000_000.0, 1.0)], 1_000_000.0).summary
    assert "$12,345.00" in _data_advice([H("BTC-PERP", "futures", 12_345.0, 1.0)], 12_345.0).summary


# ── ★환율을 지어내지 않는다★ ────────────────────────────────────────────────

def test_all_foreign_states_a_ratio_not_an_invented_won_amount():
    txt = _fx_sentence(100.0, 12_345.0, ["USDT"], "USDT")
    assert "$12,345.00" in txt
    assert "약 1% 달라집니다" in txt
    assert "123원" not in txt and "123.45원" not in txt


def test_mixed_keeps_the_old_amount_sentence():
    txt = _fx_sentence(60.0, 6_000_000, ["USD"])
    assert "6,000,000원" in txt and "60,000원" in txt


def test_no_exposure_sentence_is_unchanged():
    assert "원화로 값이 매겨져" in _fx_sentence(0.0, 0.0, [], "KRW")


# ── LLM 컨텍스트도 같은 단위여야 한다 ────────────────────────────────────────

def test_prompt_feeds_the_right_unit_to_the_model():
    """표만 바꾸면 모델이 습관대로 「원」 이라 쓴다 — 문장으로도 못 박는다."""
    prompt = _build_advice_prompt([H("BTC-PERP", "futures", 12_345.0, 3.0)], 12_345.0)
    assert "$12,345.00" in prompt
    assert "12,345원" not in prompt
    assert "원화로 환산해 말하지 말 것" in prompt


def test_prompt_for_won_customer_is_unchanged():
    prompt = _build_advice_prompt([H("삼성전자", "stock", 1_000_000.0, 1.0)], 1_000_000.0)
    assert "1,000,000원" in prompt
    assert "$" not in prompt


# ── 컴플라이언스 — 단위를 고치면서 지시성 표현이 들어가지 않았다 ─────────────

_PRESCRIPTIVE = ["환헤지", "헤지하", "매수하", "매도하", "목표 비중", "줄이세요", "늘리세요"]


def test_dollar_customer_wording_is_not_prescriptive():
    r = _data_advice([H("BTC-PERP", "futures", 12_345.0, -8.0)], 12_345.0)
    blob = r.summary + " ".join(r.suggestions)
    for bad in _PRESCRIPTIVE:
        assert bad not in blob, f"지시성 표현이 들어갔다: {bad}"
