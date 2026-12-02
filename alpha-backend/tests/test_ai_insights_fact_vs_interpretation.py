"""AI 조언에 [사실]/[해석] 구분 — 고객이 확인된 값과 우리 판단을 갈라 읽는다.

지금까지 요약 한 문단에 "국내주식 60.0%"(홀딩에서 그대로 읽은 값)와
"공격형으로 분류됩니다"(우리 규칙이 내린 판단)가 섞여 나갔다.
BACKLOG 'AI 분석·조언에 [사실]/[해석] 구분이 없다' 조각 ①.
"""
from __future__ import annotations

import pytest

from app.api.routes import ai_insights
from app.api.routes.ai_insights import (
    _ADVICE_SYSTEM,
    _FACT,
    _INTERP,
    _data_advice,
    _empty_advice,
    _ensure_labeled,
)
from app.schemas.schemas import PortfolioHolding

_DISCLAIMER_MARKS = ("참고용", "본인 책임")


def h(name: str, ac: str, value: float, pnl: float = 0.0) -> PortfolioHolding:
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


MIXED = [h("삼성전자", "stock", 6_000_000, 5.0), h("테슬라", "us_stock", 4_000, -3.0)]
DIVERSIFIED = [h(f"S{i}", "stock", 100_000.0) for i in range(6)] + [
    h(f"U{i}", "us_stock", 100.0) for i in range(4)
]
RISKY = [h("BTC", "crypto", 700_000.0, -10.0), h("ETH-PERP", "futures", 300.0, 4.0)]


def _fact_block(summary: str) -> str:
    return summary.split(_INTERP)[0]


def _interp_block(summary: str) -> str:
    return summary.split(_INTERP, 1)[1]


class TestSummaryIsSplit:
    def test_summary_opens_with_fact_and_carries_interpretation(self):
        s = _data_advice(MIXED, 10_000_000).summary
        assert s.startswith(_FACT)
        assert _INTERP in s

    def test_measured_numbers_are_in_the_fact_block(self):
        """홀딩에서 읽은 값 — 비중·투자처 수·평가손익·환율 노출."""
        fact = _fact_block(_data_advice(MIXED, 10_000_000).summary)
        for measured in ("2개 투자처", "국내주식 60.0%", "「삼성전자」", "해외통화"):
            assert measured in fact, f"사실 블록에 없다: {measured}"

    def test_classification_is_not_presented_as_fact(self):
        """★이 항목이 없애려는 결함★ 성향·위험도는 우리 판단이지 관측값이 아니다."""
        s = _data_advice(MIXED, 10_000_000).summary
        assert "분류됩니다" not in _fact_block(s)
        assert "분류됩니다" in _interp_block(s)

    def test_interpretation_shows_what_it_judged_on(self):
        """"공격형입니다" 만 던지면 고객이 검증할 수 없다 — 판정 근거를 같이 낸다."""
        interp = _interp_block(_data_advice(MIXED, 10_000_000).summary)
        assert "위험 가중평균" in interp
        assert "HHI" in interp
        assert "예측한 것이 아닙니다" in interp

    def test_labels_appear_exactly_once_each(self):
        s = _data_advice(MIXED, 10_000_000).summary
        assert s.count(_FACT) == 1
        assert s.count(_INTERP) == 1

    def test_empty_portfolio_gets_no_label(self):
        """§178 — 보유가 없으면 빈 요약이다. 라벨만 남겨 내용이 있는 척하지 않는다."""
        assert _empty_advice().summary == ""


class TestSuggestionsAreSplit:
    @pytest.mark.parametrize("holdings", [MIXED, DIVERSIFIED, RISKY])
    def test_every_suggestion_is_labeled_except_the_disclaimer(self, holdings):
        res = _data_advice(holdings, sum(x.value for x in holdings))
        assert res.suggestions
        for s in res.suggestions:
            if any(m in s for m in _DISCLAIMER_MARKS):
                continue
            assert _FACT in s or _INTERP in s, f"라벨 없는 제안: {s}"

    def test_disclaimer_stays_unlabeled(self):
        """고지는 관측값도 판단도 아니다 — 라벨을 붙이면 사실 여부를 묻게 된다."""
        res = _data_advice(MIXED, 10_000_000)
        disclaimer = [s for s in res.suggestions if "본인 책임" in s]
        assert len(disclaimer) == 1
        assert _FACT not in disclaimer[0] and _INTERP not in disclaimer[0]

    def test_mixed_suggestion_puts_the_number_under_fact_and_the_call_under_interp(self):
        res = _data_advice(MIXED, 10_000_000)
        conc = next(s for s in res.suggestions if "「삼성전자」" in s)
        assert conc.index(_FACT) < conc.index(_INTERP)
        assert "「삼성전자」" in conc[: conc.index(_INTERP)]
        assert "고려해볼 수 있습니다" in conc[conc.index(_INTERP) :]

    def test_diversified_customer_keeps_the_old_message(self):
        """★되던 말을 뺏지 않는다★ 라벨만 붙었을 뿐 문장은 그대로다."""
        joined = " ".join(_data_advice(DIVERSIFIED, 1_000_000.0).suggestions)
        assert "자산군이 2개로 분산되어 있습니다" in joined

    def test_high_risk_suggestion_states_the_measured_average(self):
        res = _data_advice(RISKY, 1_000_000.0)
        risky = next(s for s in res.suggestions if "고위험 자산군" in s)
        assert "위험 가중평균" in risky[: risky.index(_INTERP)]


class TestLlmPathIsLabeledToo:
    def test_prompt_orders_the_model_to_label_each_sentence(self):
        assert _FACT in _ADVICE_SYSTEM and _INTERP in _ADVICE_SYSTEM

    def test_unlabeled_model_text_falls_to_interpretation(self):
        """★모르면 [해석] 쪽★ 우리가 대조하지 않은 문장을 [사실] 로 덮지 않는다."""
        assert _ensure_labeled("포트폴리오가 공격적입니다.") == f"{_INTERP} 포트폴리오가 공격적입니다."

    @pytest.mark.parametrize("already", ["[사실] 비중 60%.", "[해석] 공격적입니다."])
    def test_already_labeled_text_is_left_alone(self, already):
        assert _ensure_labeled(already) == already

    def test_empty_model_text_stays_empty(self):
        assert _ensure_labeled("   ") == ""


class TestCompliance:
    @pytest.mark.parametrize("holdings", [MIXED, DIVERSIFIED, RISKY])
    def test_labeling_did_not_introduce_prescriptive_wording(self, holdings):
        res = _data_advice(holdings, sum(x.value for x in holdings))
        blob = res.summary + " " + " ".join(res.suggestions)
        for banned in ("줄이세요", "늘리세요", "매수", "매도", "목표", "예상 수익", "수익률 전망", "환헤지"):
            assert banned not in blob, f"지시성 표현 잔존: {banned}"
