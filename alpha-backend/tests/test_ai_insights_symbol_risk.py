"""종목 집중도가 위험도 판정에 실리는지 — `_AC_RISK` 는 자산군만 봤다.

★고치기 전에 실측한 결함★ `risk_score` 가 자산군 가중평균 하나뿐이라, 자산군이
같으면 종목이 몇 곳이든 같은 값이 나왔다. 전 재산을 국내주식 **한 종목**에 넣은
고객과 **20종목**에 고르게 나눈 고객이 화면에서 똑같이 '균형형 · 위험도 보통' 을
받았다. 단일종목 100% 는 HHI 가 낼 수 있는 최대 집중(10,000)인데도 그랬다.

여기서 못 박는 것:
- 분산된 고객(HHI < 2,500 = 유효 4곳)의 판정은 **한 글자도 안 바뀐다**.
- 단일 투자처 100% 는 자산군이 무엇이든 위험도 '높음' 이다.
- 화면 문구가 숫자의 정체를 속이지 않는다(§178) — 가산이 붙은 값을
  '자산군 위험 가중평균' 이라고 부르지 않는다.
- 컴플라이언스: 몇 종목으로 늘리라는 지시성 표현을 만들지 않는다.
"""
import pytest

from app.api.routes import ai_insights
from app.api.routes.ai_insights import (
    _CONC_UPLIFT_MAX,
    _HHI_CONCENTRATED,
    _concentration_uplift,
    _data_advice,
)
from app.schemas.schemas import PortfolioHolding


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


def evenly(prefix: str, ac: str, n: int, total: float = 1_000_000.0):
    return [h(f"{prefix}{i}", ac, total / n) for i in range(n)]


class TestUpliftCurve:
    def test_diversified_gets_no_uplift(self):
        """판정선(2,500 = 유효 4곳) 아래에서는 0 — 종전 판정을 그대로 둔다."""
        assert _concentration_uplift(500.0) == 0.0
        assert _concentration_uplift(_HHI_CONCENTRATED) == 0.0

    def test_single_holding_gets_the_maximum(self):
        """HHI 10,000(=한 곳)은 이 지표의 최대치다."""
        assert _concentration_uplift(10_000.0) == pytest.approx(_CONC_UPLIFT_MAX)

    def test_uplift_is_monotone(self):
        """쏠릴수록 커진다 — 중간에 뒤집히지 않는다."""
        vals = [_concentration_uplift(x) for x in (2500, 4000, 6000, 8000, 10_000)]
        assert vals == sorted(vals)
        assert vals[0] == 0.0 and vals[-1] == _CONC_UPLIFT_MAX

    def test_never_exceeds_maximum(self):
        """HHI 는 10,000 을 넘을 수 없지만, 넘어와도 가산이 폭주하지 않는다."""
        assert _concentration_uplift(99_999.0) == pytest.approx(_CONC_UPLIFT_MAX)


class TestClassificationNowSeesSymbolConcentration:
    def test_single_stock_is_no_longer_the_same_as_twenty(self):
        """★이 회차가 없애는 결함★ 두 고객이 같은 위험도를 받던 일."""
        one = _data_advice([h("삼성전자", "stock", 1_000_000.0)], 1_000_000.0)
        twenty = _data_advice(evenly("S", "stock", 20), 1_000_000.0)
        assert (one.tendency, one.risk_level) != (twenty.tendency, twenty.risk_level)

    def test_single_holding_is_high_risk_regardless_of_asset_class(self):
        """한 투자처에 100% 면 자산군이 무엇이든 '높음' 이다."""
        for ac in ("stock", "us_stock", "crypto"):
            res = _data_advice([h("한종목", ac, 1_000_000.0)], 1_000_000.0)
            assert res.risk_level == "높음", ac

    def test_diversified_stock_portfolio_is_unchanged(self):
        """★되던 말을 뺏지 않는다★ 20종목 분산은 종전 그대로 '보통'."""
        res = _data_advice(evenly("S", "stock", 20), 1_000_000.0)
        assert (res.tendency, res.risk_level) == ("균형형", "보통")

    def test_multi_asset_diversified_still_defensive(self):
        """자산군까지 갈린 분산 고객은 종전대로 방어형·낮음이다(가산 0)."""
        many = evenly("S", "stock", 6, 600_000.0) + evenly("U", "us_stock", 4, 400.0)
        res = _data_advice(many, 1_000_000.0)
        assert (res.tendency, res.risk_level) == ("방어형", "낮음")


class TestWordingStaysHonest:
    def test_uplifted_score_is_not_called_a_weighted_average(self):
        """§178 — 가산이 붙은 값을 '자산군 위험 가중평균' 이라고 부르지 않는다."""
        res = _data_advice([h("삼성전자", "stock", 1_000_000.0)], 1_000_000.0)
        assert "자산군 위험 가중평균 0.50" in res.summary
        assert "종목 집중도 가산" in res.summary

    def test_no_uplift_keeps_the_old_sentence(self):
        """가산이 0 이면 문구도 종전과 같다 — 없는 말을 덧붙이지 않는다."""
        res = _data_advice(evenly("S", "stock", 20), 1_000_000.0)
        assert "종목 집중도 가산" not in res.summary

    def test_single_stock_is_not_told_that_risky_asset_classes_are_large(self):
        """국내주식 한 종목 고객에게 '고위험 자산군 비중이 크다' 고 말하면 거짓이다."""
        res = _data_advice([h("삼성전자", "stock", 1_000_000.0)], 1_000_000.0)
        joined = " ".join(res.suggestions)
        assert "고위험 자산군" not in joined
        assert "HHI" in joined  # 대신 종목 집중도로 이유를 낸다

    def test_high_risk_asset_class_sentence_survives(self):
        """실제로 고위험 자산군이 큰 고객에게는 종전 문장이 그대로 간다."""
        res = _data_advice(evenly("C", "crypto", 20), 1_000_000.0)
        joined = " ".join(res.suggestions)
        assert "고위험 자산군" in joined


class TestCompliance:
    def test_no_prescriptive_diversification_instruction(self):
        """몇 종목으로 늘리라고 말하지 않는다(투자자문·일임 금지)."""
        for holdings in (
            [h("삼성전자", "stock", 1_000_000.0)],
            evenly("S", "stock", 20),
            evenly("C", "crypto", 3),
        ):
            res = _data_advice(holdings, 1_000_000.0)
            text = res.summary + " " + " ".join(res.suggestions)
            for banned in ("종목 수를 늘리", "개 이상으로", "매수하세요", "매도하세요", "수익률이 예상"):
                assert banned not in text
