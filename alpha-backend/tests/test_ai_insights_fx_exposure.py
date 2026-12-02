"""포트폴리오 조언 — 해외 자산의 환율 노출도를 말하지 않던 것 회귀 고정.

★수정 전에 실제로 있었던 것(2026-08-28 실측)★ 코드 전체에 `환율 노출`·`fx_exposure`
가 0건이었다. 해외 손익을 원화로 환산하고 적용 환율을 밝히는 데까지는 했지만
(`d83ecbc2`·`c451f4c6`), **원화 환산 평가액이 환율에 얼마나 흔들리는지**는 어느
화면도 말하지 않았다. 그래서 해외주식·코인선물 비중이 큰 고객은

    "해외주식 60%, 국내주식 40% 로 분산되어 있습니다"

만 듣고, 종목이 올라도 환율로 까먹을 수 있다는 것을 알 방법이 없었다.

이 파일은 그 한 줄이 다시 사라지지 않게 고정한다.

★두 가지를 특히 못 박는다★
1. **다시 환산하지 않는다** — 프론트가 넘기는 `value` 는 이미 원화 환산값이다.
   환율을 한 번 더 곱하면 노출 금액이 1,350배가 된다.
2. **코인(KR)은 해외통화가 아니다** — 업비트 원화마켓은 KRW 로 값이 매겨진다.

※ 컴플라이언스: 환헤지·비중 조정 지시는 투자자문이다. '지금 구조의 산수' 까지만.
"""

import pytest

from app.api.routes import ai_insights
from app.api.routes.ai_insights import (
    _FX_EXPOSED_MAJORITY,
    _build_advice_prompt,
    _data_advice,
    _fx_exposure,
    _fx_sentence,
)
from app.schemas.schemas import PortfolioHolding


def H(name: str, ac: str, value: float, pnl: float = 0.0) -> PortfolioHolding:
    return PortfolioHolding(name=name, asset_class=ac, value=value, pnl_pct=pnl)


# ── ★환율을 못 박는다★ (조각 ㋿¹¹⁴) ─────────────────────────────────────────
# 통화가 섞인 보유는 `_to_common_basis` 가 **실측 환율**로 KRW 한 기준에 맞춘 뒤
# 집계된다. 테스트가 망을 타면 안 되고(느리고 흔들린다), 기대값도 못 적는다 —
# 1 USD = 1,000원 으로 못 박는다. 그래서 아래 해외 보유의 금액은 **달러**다
# (예: $6,000 = 6,000,000원) — 종전 숫자를 1,000 으로 나눈 것이고, 환산 뒤
# 원화 금액·비중은 종전과 **똑같다**. 프론트가 정산 통화 그대로 보낸다는
# 사실(㋿¹¹³ 실측)을 테스트 데이터에도 반영한 것이다.
@pytest.fixture(autouse=True)
def _pinned_fx_rate(monkeypatch):
    monkeypatch.setattr(ai_insights, "get_usd_krw_with_source", lambda: (1000.0, "env"))


# ── _fx_exposure — 어느 자산군이 해외통화인가 ────────────────────────────────

@pytest.mark.parametrize(
    "asset_class,currency",
    [
        ("us_stock", "USD"),
        ("spot", "USDT"),
        ("futures", "USDT"),
    ],
)
def test_foreign_asset_classes_are_exposed(asset_class, currency):
    pct, krw, curs = _fx_exposure([H("x", asset_class, 1_000_000)], 1_000_000)
    assert pct == pytest.approx(100.0)
    assert krw == pytest.approx(1_000_000)
    assert curs == [currency]


@pytest.mark.parametrize("asset_class", ["stock", "crypto"])
def test_krw_quoted_asset_classes_are_not_exposed(asset_class):
    """★코인(KR)을 해외통화로 세면 안 된다★ 업비트 원화마켓은 KRW 표기다."""
    pct, krw, curs = _fx_exposure([H("x", asset_class, 1_000_000)], 1_000_000)
    assert pct == 0.0
    assert krw == 0.0
    assert curs == []


def test_mixed_currencies_are_listed_sorted():
    hs = [H("테슬라", "us_stock", 3_000_000), H("BTC 선물", "futures", 1_000_000)]
    pct, krw, curs = _fx_exposure(hs, 10_000_000)
    assert pct == pytest.approx(40.0)
    assert krw == pytest.approx(4_000_000)
    assert curs == ["USD", "USDT"]


def test_total_zero_does_not_divide_by_zero():
    pct, krw, _ = _fx_exposure([H("x", "us_stock", 0)], 0)
    assert pct == 0.0
    assert krw == 0.0


def test_negative_value_is_not_counted_as_exposure():
    """음수 평가액은 0 으로 본다 — 노출을 **과소**가 아니라 0 쪽으로만 민다."""
    pct, krw, _ = _fx_exposure([H("x", "us_stock", -5_000)], 1_000_000)
    assert krw == 0.0
    assert pct == 0.0


# ── ★다시 환산하지 않는다★ ──────────────────────────────────────────────────

def test_exposure_does_not_apply_fx_rate_again(monkeypatch):
    """환율이 바뀌어도 노출 **금액**은 그대로여야 한다.

    환산은 `_to_common_basis` 가 **집계 전에 한 번만** 한다(조각 ㋿¹¹⁴). 여기 들어온
    값은 이미 같은 단위라, 여기서 또 곱하면 6,000,000원짜리 해외주식이 81억이 되어
    고객에게 완전히 틀린 숫자가 나간다.
    """
    hs = [H("테슬라", "us_stock", 6_000_000), H("삼성전자", "stock", 4_000_000)]
    monkeypatch.setenv("FX_USD_KRW", "1000")
    before = _fx_exposure(hs, 10_000_000)
    monkeypatch.setenv("FX_USD_KRW", "2000")
    after = _fx_exposure(hs, 10_000_000)
    assert before == after
    assert before[1] == pytest.approx(6_000_000)


# ── 한 줄 문구 ───────────────────────────────────────────────────────────────

def test_sentence_states_one_percent_move_amount():
    txt = _fx_sentence(60.0, 6_000_000, ["USD"])
    assert "60.0%" in txt
    assert "6,000,000원" in txt
    assert "60,000원" in txt          # 1% = 60,000원
    assert "1%" in txt


def test_sentence_without_exposure_does_not_claim_no_effect_at_all():
    """★'영향이 없다' 라고 잘라 말하면 거짓이다★ 환산 변동이 없다는 뜻까지만."""
    txt = _fx_sentence(0.0, 0.0, [])
    assert "원화로 값이 매겨져" in txt
    assert "간접 영향은 별개" in txt


# ── 고객이 실제로 읽는 자리(summary / suggestions) ───────────────────────────

def test_summary_carries_fx_line_for_foreign_holdings():
    hs = [H("해외주식", "us_stock", 6_000, 5.0), H("국내주식", "stock", 4_000_000, -2.0)]
    r = _data_advice(hs, 10_000_000)
    assert "해외통화" in r.summary
    assert "60,000원" in r.summary


def test_summary_carries_fx_line_for_krw_only_holdings():
    r = _data_advice([H("국내주식", "stock", 1_000_000, 1.0)], 1_000_000)
    assert "원화로 값이 매겨져" in r.summary


def test_majority_exposure_adds_its_own_suggestion():
    hs = [H("해외주식", "us_stock", 6_000), H("국내주식", "stock", 4_000_000)]
    r = _data_advice(hs, 10_000_000)
    assert any("해외통화" in s and "환율" in s for s in r.suggestions)


def test_minority_exposure_does_not_add_the_suggestion():
    """과반 미만이면 제안까지 늘리지 않는다 — 요약 한 줄로 이미 말했다."""
    hs = [H("해외주식", "us_stock", 1_000), H("국내주식", "stock", 9_000_000)]
    r = _data_advice(hs, 10_000_000)
    assert not any("해외통화" in s for s in r.suggestions)
    assert "해외통화" in r.summary       # 요약에는 그대로 있다


def test_majority_threshold_is_fifty_percent():
    assert _FX_EXPOSED_MAJORITY == 50.0


# ── 컴플라이언스 ─────────────────────────────────────────────────────────────

_PRESCRIPTIVE = ["환헤지", "헤지하", "매수하", "매도하", "목표 비중", "줄이세요", "늘리세요"]


def test_fx_wording_is_not_prescriptive():
    hs = [H("해외주식", "us_stock", 8_000), H("국내주식", "stock", 2_000_000)]
    r = _data_advice(hs, 10_000_000)
    blob = r.summary + " ".join(r.suggestions)
    for bad in _PRESCRIPTIVE:
        assert bad not in blob, f"지시성 표현이 들어갔다: {bad}"


# ── LLM 프롬프트 ─────────────────────────────────────────────────────────────

def test_prompt_feeds_fx_exposure_to_the_model():
    """★자산군 표에는 통화가 없다★ 주지 않으면 모델은 환율을 한 마디도 하지 않는다."""
    hs = [H("해외주식", "us_stock", 6_000, 5.0), H("국내주식", "stock", 4_000_000, -2.0)]
    prompt = _build_advice_prompt(hs, 10_000_000)
    assert "환율 노출" in prompt
    assert "60.0%" in prompt
    assert "60,000원" in prompt
    assert "다시 환산하지 말 것" in prompt
