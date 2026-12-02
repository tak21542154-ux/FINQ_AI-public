"""포트폴리오 조언 — 종목 쏠림이 자산군 뒤에 숨던 것 회귀 고정.

`_data_advice` 의 집중도 판정은 `_aggregate`(=`h.asset_class` 로만 묶음) 하나만
보고 `top_pct >= 70` 으로 갈랐다. 그래서 **자산군이 갈릴수록 종목 쏠림이 숨었다**:

    국내주식 60%(삼성전자 한 종목) + 해외주식 40%(테슬라 한 종목)
      → 최대 자산군 비중 60% < 70 → 쏠리지 않음
      → risk_score 0.5 ≤ 0.55 → **방어형 · 위험도 낮음**
      → 조언 "자산군이 2개로 분산되어 있습니다"

전 재산이 두 종목에 있는 고객이 '분산돼 있다'는 말을 들었다. 이 파일은 그 말이
다시 나오지 않게 고정한다. 판정선은 종목 단위 HHI 2,500(동일비중 4곳).

※ 컴플라이언스: 조언 문구는 '현재 구조' 만 말해야 한다 — 목표 비중·수익 예측 금지.
"""

import pytest

from app.api.routes import ai_insights
from app.api.routes.ai_insights import (
    _HHI_CONCENTRATED,
    _build_advice_prompt,
    _data_advice,
    _symbol_concentration,
)
from app.schemas.schemas import PortfolioHolding


def h(name: str, ac: str, value: float, pnl_pct: float = 0.0) -> PortfolioHolding:
    return PortfolioHolding(name=name, asset_class=ac, value=value, pnl_pct=pnl_pct)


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


# 문제의 구조 — 자산군은 둘로 갈렸지만 종목은 둘뿐이다.
TWO_SYMBOLS = [
    h("삼성전자", "stock", 600_000.0),
    h("테슬라", "us_stock", 400.0),
]


class TestSymbolConcentration:
    def test_hhi_reflects_every_holding_not_just_the_top(self):
        """★1위만 보면 2·3위 쏠림을 놓친다★ 35/33/32 는 1위가 35%뿐이지만 3곳이 전부다."""
        even3 = [h("A", "stock", 35.0), h("B", "stock", 33.0), h("C", "stock", 32.0)]
        _, _, top_pct, top3, hhi, count = _symbol_concentration(even3, 100.0)
        assert top_pct == pytest.approx(35.0)
        assert top3 == pytest.approx(100.0)
        assert count == 3
        # 35² + 33² + 32² = 1225 + 1089 + 1024 = 3338 → 고집중
        assert hhi == pytest.approx(3338.0)
        assert hhi >= _HHI_CONCENTRATED

    def test_ten_equal_holdings_are_not_concentrated(self):
        """★막는 쪽으로 넘기지 않는다★ 10곳 동일비중은 HHI 1,000 — 고집중이 아니다."""
        ten = [h(f"S{i}", "stock", 10.0) for i in range(10)]
        *_, hhi, count = _symbol_concentration(ten, 100.0)
        assert count == 10
        assert hhi == pytest.approx(1000.0)
        assert hhi < _HHI_CONCENTRATED

    def test_same_symbol_in_two_accounts_is_merged(self):
        """같은 종목이 실계좌·모의로 두 줄 오면 합친다 — 안 합치면 쏠림을 과소평가한다."""
        split = [
            h("삼성전자", "stock", 300_000.0),
            h("삼성전자", "stock", 300_000.0),
            h("테슬라", "us_stock", 400_000.0),
        ]
        name, ac, top_pct, _, hhi, count = _symbol_concentration(split, 1_000_000.0)
        assert count == 2, "같은 종목 두 줄이 두 곳으로 세어졌다"
        assert (name, ac) == ("삼성전자", "stock")
        assert top_pct == pytest.approx(60.0)
        assert hhi == pytest.approx(60.0**2 + 40.0**2)


class TestDataAdviceSeesSymbolConcentration:
    def test_two_symbols_across_two_asset_classes_is_not_called_diversified(self):
        """★핵심 회귀★ 두 종목뿐인데 '자산군이 2개로 분산' 이라고 하면 안 된다."""
        res = _data_advice(TWO_SYMBOLS, 1_000_000.0)
        joined = " ".join(res.suggestions)
        assert "분산되어 있습니다" not in joined
        assert "삼성전자" in joined, "쏠린 곳의 이름을 말해야 고객이 무엇을 볼지 안다"
        assert "60.0%" in joined

    def test_two_symbols_are_not_classified_defensive(self):
        """전 재산이 두 종목에 있는 구조를 '방어형·낮음' 으로 분류하지 않는다."""
        res = _data_advice(TWO_SYMBOLS, 1_000_000.0)
        assert res.tendency != "방어형"
        assert res.risk_level != "낮음"

    def test_summary_reports_symbol_level_numbers(self):
        res = _data_advice(TWO_SYMBOLS, 1_000_000.0)
        assert "투자처 단위로는" in res.summary
        assert "HHI" in res.summary
        assert "「삼성전자」" in res.summary

    def test_diversified_portfolio_keeps_the_old_message(self):
        """★되던 말을 뺏지 않는다★ 실제로 분산된 고객은 전과 같은 조언을 받는다."""
        many = [h(f"S{i}", "stock", 100_000.0) for i in range(6)] + [
            h(f"U{i}", "us_stock", 100.0) for i in range(4)
        ]
        res = _data_advice(many, 1_000_000.0)
        joined = " ".join(res.suggestions)
        assert "자산군이 2개로 분산되어 있습니다" in joined
        assert res.tendency == "방어형" and res.risk_level == "낮음"

    def test_asset_class_concentration_still_reported(self):
        """자산군 쏠림 문장은 그대로다 — 종목 문장이 그것을 대체하지 않는다."""
        res = _data_advice(
            [h("삼성전자", "stock", 900_000.0)] + [h(f"U{i}", "us_stock", 25.0) for i in range(4)],
            1_000_000.0,
        )
        joined = " ".join(res.suggestions)
        assert "국내주식 비중이 90.0%" in joined
        assert "「삼성전자」" in joined

    def test_no_target_weight_is_prescribed(self):
        """컴플라이언스 — 조언은 현재 구조만 말한다(목표 비중·수익 예측 금지)."""
        res = _data_advice(TWO_SYMBOLS, 1_000_000.0)
        joined = res.summary + " " + " ".join(res.suggestions)
        for banned in ("줄이세요", "늘리세요", "매수", "매도", "목표", "예상 수익", "수익률 전망"):
            assert banned not in joined, f"지시성 표현 잔존: {banned}"


class TestLlmPromptCarriesConcentration:
    def test_prompt_includes_symbol_level_hhi(self):
        """LLM 도 같은 사실을 봐야 한다 — 자산군 표만 주면 똑같이 '분산' 이라고 읽는다."""
        prompt = _build_advice_prompt(TWO_SYMBOLS, 1_000_000.0)
        assert "투자처 단위 집중도" in prompt
        assert "HHI" in prompt
        assert "고집중" in prompt

    def test_prompt_hhi_covers_holdings_beyond_the_top_20_list(self):
        """목록은 상위 20개로 잘리지만 HHI 는 전 종목을 반영한다."""
        many = [h(f"S{i}", "stock", 1_000.0) for i in range(30)]
        prompt = _build_advice_prompt(many, 30_000.0)
        assert "총 30곳" in prompt
        assert "고집중 아님" in prompt
