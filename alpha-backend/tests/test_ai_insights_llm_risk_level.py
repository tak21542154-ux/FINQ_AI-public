"""LLM 이 돌려준 위험도 라벨을 그대로 고객 배지에 싣던 구멍.

★고치기 전에 확인한 결함★ `portfolio_advice` 는 파싱한 `risk_level` 을 아무 검사
없이 `risk_level or "보통"` 으로 응답에 실었다. 즉 모델이 무엇을 적어 보내든 그대로
데스크톱 배지가 됐고(`UnifiedDashboard.tsx:427` 은 '높음'·'낮음'만 색으로 갈라 본다),
전 재산을 한 종목에 넣은 고객(규칙 판정 '높음')에게 '낮음' 이 찍히는 것을 막는
장치가 **하나도 없었다**.

여기서 못 박는 것:
- 라벨은 언제나 낮음/보통/높음 셋 중 하나로 나간다 — 키 유무로 형식이 갈리지 않는다.
- 모델이 규칙 판정보다 **낮은** 위험도를 말하면 규칙을 따른다(§178 — 계산으로
  확인되는 위험을 낮춰 말하지 않는다). 반대 방향(더 높게)은 막지 않는다.
- 규칙을 따를 때는 모델이 뭐라 했는지 요약에 [해석] 로 남긴다 — 가리지 않는다.
- 못 읽는 값일 때 지어낸 '보통' 대신 규칙 판정을 쓴다.
"""
import pytest

from app.api.routes.ai_insights import (
    _data_advice,
    _normalize_risk_level,
    _reconcile_risk_level,
    portfolio_advice,
)
from app.schemas.schemas import PortfolioAdviceReq, PortfolioHolding


def h(name: str, ac: str, value: float, pnl: float = 0.0) -> PortfolioHolding:
    return PortfolioHolding(name=name, asset_class=ac, value=value, pnl_pct=pnl)


# 전 재산을 국내주식 한 종목에 — 규칙 판정은 '높음'(HHI 10,000 → 가산 최대).
SINGLE = [h("삼성전자", "stock", 10_000_000.0)]
# 국내주식 20종목 균등 — 규칙 판정은 '보통'(HHI 500 → 가산 0).
SPREAD = [h(f"종목{i}", "stock", 500_000.0) for i in range(20)]


class TestNormalize:
    def test_our_three_labels_pass_through(self):
        for label in ("낮음", "보통", "높음"):
            assert _normalize_risk_level(label) == label

    def test_korean_variants(self):
        """프롬프트로 시켰다고 모델이 늘 따르지는 않는다 — 흔들린 한글 표기."""
        assert _normalize_risk_level("매우 높음") == "높음"
        assert _normalize_risk_level("다소 높은 편") == "높음"
        assert _normalize_risk_level("상") == "높음"
        assert _normalize_risk_level("매우 낮음") == "낮음"
        assert _normalize_risk_level("하") == "낮음"
        assert _normalize_risk_level("중간") == "보통"
        assert _normalize_risk_level("중") == "보통"

    def test_english_variants(self):
        assert _normalize_risk_level("High") == "높음"
        assert _normalize_risk_level("MODERATE") == "보통"
        assert _normalize_risk_level("medium") == "보통"
        assert _normalize_risk_level("low risk") == "낮음"

    def test_unreadable_is_none_not_a_guess(self):
        """모르면 모른다고 한다 — 여기서 지어내면 배지가 거짓이 된다."""
        assert _normalize_risk_level("") is None
        assert _normalize_risk_level("   ") is None
        assert _normalize_risk_level("N/A") is None
        assert _normalize_risk_level("알 수 없음") is None


class TestReconcile:
    def test_lower_than_rule_is_pulled_up_and_disclosed(self):
        level, note = _reconcile_risk_level("낮음", "높음")
        assert level == "높음"
        assert note is not None
        assert "[해석]" in note
        assert "낮음" in note and "높음" in note  # 모델이 뭐라 했는지 가리지 않는다

    def test_higher_than_rule_is_kept(self):
        """우리 규칙이 못 보는 것을 모델이 볼 수 있다 — 높게 보는 것은 막지 않는다."""
        level, note = _reconcile_risk_level("높음", "보통")
        assert level == "높음"
        assert note is None

    def test_same_as_rule_says_nothing_extra(self):
        level, note = _reconcile_risk_level("보통", "보통")
        assert level == "보통"
        assert note is None

    def test_unreadable_falls_back_to_the_rule_not_to_보통(self):
        """기존 기본값 '보통' 은 홀딩을 한 번도 안 본 숫자였다."""
        level, note = _reconcile_risk_level("???", "높음")
        assert level == "높음"
        assert note is None  # 주장이 없었으니 반박할 것도 없다


class TestRulePathIsTheReference:
    def test_single_holding_rule_level_is_high(self):
        assert _data_advice(SINGLE, 10_000_000.0).risk_level == "높음"

    def test_spread_rule_level_is_normal(self):
        assert _data_advice(SPREAD, 10_000_000.0).risk_level == "보통"


class _FakeClient:
    """LLM 경로를 실제로 태운다 — 이 PC 에 키가 없어도 배선을 잴 수 있다."""

    def __init__(self, payload: str):
        self.payload = payload

    def is_available(self) -> bool:
        return True

    async def complete(self, *args, **kwargs):
        return {"text": self.payload}


@pytest.fixture
def fake_llm(monkeypatch):
    def _install(payload: str):
        from app.ai import anthropic_client

        client = _FakeClient(payload)
        monkeypatch.setattr(anthropic_client, "is_available", client.is_available)
        monkeypatch.setattr(anthropic_client, "complete", client.complete)

    return _install


def _json(risk: str) -> str:
    return (
        '{"tendency": "균형형", "summary": "[사실] 한 종목에 100% 입니다.", '
        f'"suggestions": ["[해석] 분산 관점에서 점검을 고려해 볼 수 있습니다."], "risk_level": "{risk}"}}'
    )


class TestLlmPathWiring:
    @pytest.mark.asyncio
    async def test_llm_cannot_downgrade_a_single_holding_customer(self, fake_llm):
        """전 재산이 한 종목인 고객에게 모델이 '낮음' 을 보내도 화면은 '높음' 이다."""
        fake_llm(_json("낮음"))
        res = await portfolio_advice(
            PortfolioAdviceReq(holdings=SINGLE, total=10_000_000.0), current_user=None
        )
        assert res.source == "ai"
        assert res.risk_level == "높음"
        assert "낮음" in res.summary  # 모델이 뭐라 했는지 요약에 남는다
        assert "[해석]" in res.summary

    @pytest.mark.asyncio
    async def test_english_label_is_normalized_before_it_reaches_the_badge(self, fake_llm):
        """데스크톱 배지는 '높음'·'낮음'만 색으로 갈라 본다 — 'High' 가 그대로 가면 안 된다."""
        fake_llm(_json("High"))
        res = await portfolio_advice(
            PortfolioAdviceReq(holdings=SPREAD, total=10_000_000.0), current_user=None
        )
        assert res.risk_level == "높음"

    @pytest.mark.asyncio
    async def test_unreadable_label_uses_the_rule_verdict(self, fake_llm):
        fake_llm(_json("N/A"))
        res = await portfolio_advice(
            PortfolioAdviceReq(holdings=SINGLE, total=10_000_000.0), current_user=None
        )
        assert res.risk_level == "높음"

    @pytest.mark.asyncio
    async def test_agreeing_model_changes_nothing(self, fake_llm):
        """모델이 규칙과 같은 말을 하면 요약에 군더더기가 붙지 않는다."""
        fake_llm(_json("보통"))
        res = await portfolio_advice(
            PortfolioAdviceReq(holdings=SPREAD, total=10_000_000.0), current_user=None
        )
        assert res.risk_level == "보통"
        assert "표시하지 않습니다" not in res.summary

    @pytest.mark.asyncio
    async def test_model_may_see_more_risk_than_our_rules(self, fake_llm):
        fake_llm(_json("높음"))
        res = await portfolio_advice(
            PortfolioAdviceReq(holdings=SPREAD, total=10_000_000.0), current_user=None
        )
        assert res.risk_level == "높음"
        assert "표시하지 않습니다" not in res.summary

    @pytest.mark.asyncio
    async def test_compliance_no_directive_wording_in_the_note(self, fake_llm):
        """올려 붙인 문구가 '몇 종목으로 늘려라' 같은 지시가 되면 투자자문 오인이다."""
        fake_llm(_json("낮음"))
        res = await portfolio_advice(
            PortfolioAdviceReq(holdings=SINGLE, total=10_000_000.0), current_user=None
        )
        for word in ("매수하", "매도하", "늘리세요", "줄이세요", "추천합니다", "자동매매"):
            assert word not in res.summary
