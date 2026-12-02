"""
legal_disclaimer.py 단위 테스트

DISCLAIMER_KO / DISCLAIMER_EN / DISCLAIMER_SHORT_KO / RISK_WARNING_KO /
AI_ANALYSIS_DISCLAIMER_KO / COIN_FUTURES_DISCLAIMER_KO / SAAS_DISCLAIMER_KO /
BACKTEST_DISCLAIMER_KO / TERMS_ITEMS_KO
- 비어있지 않음 (non-empty string / list)
- 핵심 키워드 포함 여부
- 타입 검증 (str / list[str])
- TERMS_ITEMS_KO 항목 개수 및 각 항목 str 보장
"""
import pytest


@pytest.fixture(scope="module")
def d():
    """legal_disclaimer 모듈 임포트"""
    from app.static import legal_disclaimer as ld
    return ld


# ── TestDisclaimerKo ─────────────────────────────────────────────────────────

class TestDisclaimerKo:
    """DISCLAIMER_KO 검증 (6가지 요건)"""

    def test_is_string(self, d):
        assert isinstance(d.DISCLAIMER_KO, str)

    def test_non_empty(self, d):
        assert len(d.DISCLAIMER_KO) > 0

    def test_contains_investment_keyword(self, d):
        assert "투자" in d.DISCLAIMER_KO

    def test_contains_responsibility_keyword(self, d):
        assert "책임" in d.DISCLAIMER_KO

    def test_contains_principal_loss(self, d):
        assert "원금" in d.DISCLAIMER_KO

    def test_contains_no_guarantee(self, d):
        assert "보장" in d.DISCLAIMER_KO


# ── TestDisclaimerEn ─────────────────────────────────────────────────────────

class TestDisclaimerEn:
    """DISCLAIMER_EN 검증 (5가지 요건)"""

    def test_is_string(self, d):
        assert isinstance(d.DISCLAIMER_EN, str)

    def test_non_empty(self, d):
        assert len(d.DISCLAIMER_EN) > 0

    def test_contains_investment_advice(self, d):
        assert "investment advice" in d.DISCLAIMER_EN.lower()

    def test_contains_sole_responsibility(self, d):
        assert "responsibility" in d.DISCLAIMER_EN.lower()

    def test_contains_past_performance(self, d):
        assert "past performance" in d.DISCLAIMER_EN.lower()


# ── TestDisclaimerShortKo ────────────────────────────────────────────────────

class TestDisclaimerShortKo:
    """DISCLAIMER_SHORT_KO 검증 (3가지 요건)"""

    def test_is_string(self, d):
        assert isinstance(d.DISCLAIMER_SHORT_KO, str)

    def test_non_empty(self, d):
        assert len(d.DISCLAIMER_SHORT_KO) > 0

    def test_short_length(self, d):
        """'Short' 버전이므로 80자 이내여야 함"""
        assert len(d.DISCLAIMER_SHORT_KO) <= 80


# ── TestRiskWarningKo ────────────────────────────────────────────────────────

class TestRiskWarningKo:
    """RISK_WARNING_KO 검증 (4가지 요건)"""

    def test_is_string(self, d):
        assert isinstance(d.RISK_WARNING_KO, str)

    def test_non_empty(self, d):
        assert len(d.RISK_WARNING_KO) > 0

    def test_starts_with_warning_emoji(self, d):
        assert d.RISK_WARNING_KO.startswith("⚠️")

    def test_contains_investment_risk(self, d):
        assert "위험" in d.RISK_WARNING_KO


# ── TestAiAnalysisDisclaimerKo ───────────────────────────────────────────────

class TestAiAnalysisDisclaimerKo:
    """AI_ANALYSIS_DISCLAIMER_KO 검증 (3가지 요건)"""

    def test_is_string(self, d):
        assert isinstance(d.AI_ANALYSIS_DISCLAIMER_KO, str)

    def test_non_empty(self, d):
        assert len(d.AI_ANALYSIS_DISCLAIMER_KO) > 0

    def test_contains_ai_keyword(self, d):
        assert "AI" in d.AI_ANALYSIS_DISCLAIMER_KO


# ── TestCoinFuturesDisclaimerKo ──────────────────────────────────────────────

class TestCoinFuturesDisclaimerKo:
    """COIN_FUTURES_DISCLAIMER_KO 검증 (4가지 요건)"""

    def test_is_string(self, d):
        assert isinstance(d.COIN_FUTURES_DISCLAIMER_KO, str)

    def test_non_empty(self, d):
        assert len(d.COIN_FUTURES_DISCLAIMER_KO) > 0

    def test_starts_with_warning_emoji(self, d):
        assert d.COIN_FUTURES_DISCLAIMER_KO.startswith("⚠️")

    def test_contains_excess_loss_warning(self, d):
        """원금 초과 손실 경고 포함"""
        assert "원금 초과" in d.COIN_FUTURES_DISCLAIMER_KO


# ── TestSaasDisclaimerKo ─────────────────────────────────────────────────────

class TestSaasDisclaimerKo:
    """SAAS_DISCLAIMER_KO 검증 (4가지 요건)"""

    def test_is_string(self, d):
        assert isinstance(d.SAAS_DISCLAIMER_KO, str)

    def test_non_empty(self, d):
        assert len(d.SAAS_DISCLAIMER_KO) > 0

    def test_contains_saas_keyword(self, d):
        assert "SaaS" in d.SAAS_DISCLAIMER_KO

    def test_no_asset_custody(self, d):
        """당사는 고객 자산을 보관하지 않음 강조"""
        assert "보관" in d.SAAS_DISCLAIMER_KO


# ── TestBacktestDisclaimerKo ─────────────────────────────────────────────────

class TestBacktestDisclaimerKo:
    """BACKTEST_DISCLAIMER_KO 검증 (3가지 요건)"""

    def test_is_string(self, d):
        assert isinstance(d.BACKTEST_DISCLAIMER_KO, str)

    def test_non_empty(self, d):
        assert len(d.BACKTEST_DISCLAIMER_KO) > 0

    def test_contains_simulation_keyword(self, d):
        assert "시뮬레이션" in d.BACKTEST_DISCLAIMER_KO


# ── TestTermsItemsKo ─────────────────────────────────────────────────────────

class TestTermsItemsKo:
    """TERMS_ITEMS_KO 검증 (6가지 요건)"""

    def test_is_list(self, d):
        assert isinstance(d.TERMS_ITEMS_KO, list)

    def test_non_empty_list(self, d):
        assert len(d.TERMS_ITEMS_KO) > 0

    def test_all_items_are_strings(self, d):
        for item in d.TERMS_ITEMS_KO:
            assert isinstance(item, str), f"항목이 str이 아님: {item!r}"

    def test_all_items_non_empty(self, d):
        for item in d.TERMS_ITEMS_KO:
            assert len(item.strip()) > 0, f"빈 항목 발견: {item!r}"

    def test_has_at_least_6_items(self, d):
        """법적 고지 항목은 최소 6개"""
        assert len(d.TERMS_ITEMS_KO) >= 6

    def test_contains_saas_item(self, d):
        """SaaS 관련 항목 포함 여부"""
        combined = " ".join(d.TERMS_ITEMS_KO)
        assert "SaaS" in combined
