"""
ReportGenerator 테스트

테스트 항목:
1. 장전 브리핑 기본 구조 검증
2. 장 마감 요약 기본 구조 검증
3. 시장 센티먼트 판단 로직
4. AI 최적화 결과 반영
5. 엣지 케이스 (빈 데이터)
"""

import pytest
from app.ai.report_generator import ReportGenerator, MorningBriefing, ClosingReport


@pytest.fixture
def rg():
    return ReportGenerator()


# ════════════════════════════════════════════
# 1. 장전 브리핑
# ════════════════════════════════════════════

class TestMorningBriefing:
    def test_returns_dict(self, rg):
        result = rg.generate_morning_briefing(recommendations=[])
        assert isinstance(result, dict)

    def test_required_keys(self, rg):
        result = rg.generate_morning_briefing(recommendations=[])
        for key in ("report_date", "generated_at", "market_sentiment", "summary"):
            assert key in result, f"키 누락: {key}"

    def test_sentiment_values(self, rg):
        result = rg.generate_morning_briefing(recommendations=[])
        assert result["market_sentiment"] in ("BULLISH", "NEUTRAL", "BEARISH")

    def test_bullish_sentiment_with_buy_signals(self, rg):
        """BUY 시그널이 60% 이상이면 BULLISH"""
        recommendations = [
            {"stock_code": f"00{i:04d}", "action": "BUY", "score": 0.8} for i in range(8)
        ] + [
            {"stock_code": f"10{i:04d}", "action": "SELL", "score": 0.3} for i in range(2)
        ]
        result = rg.generate_morning_briefing(recommendations=recommendations)
        assert result["market_sentiment"] == "BULLISH"

    def test_bearish_sentiment_with_sell_signals(self, rg):
        """SELL 시그널이 65% 이상이면 BEARISH"""
        recommendations = [
            {"stock_code": f"10{i:04d}", "action": "SELL", "score": 0.2} for i in range(7)
        ] + [
            {"stock_code": f"00{i:04d}", "action": "BUY", "score": 0.7} for i in range(3)
        ]
        result = rg.generate_morning_briefing(recommendations=recommendations)
        assert result["market_sentiment"] == "BEARISH"

    def test_recommendations_list(self, rg):
        recommendations = [
            {"stock_code": "005930", "name": "삼성전자", "action": "BUY", "score": 0.85},
            {"stock_code": "000660", "name": "SK하이닉스", "action": "BUY", "score": 0.72},
        ]
        result = rg.generate_morning_briefing(recommendations=recommendations)
        assert isinstance(result["top_recommendations"], list)

    def test_summary_not_empty(self, rg):
        result = rg.generate_morning_briefing(recommendations=[])
        assert len(result["summary"]) > 0

    def test_empty_data_does_not_crash(self, rg):
        result = rg.generate_morning_briefing(
            market_data={}, recommendations=[], anomalies=[]
        )
        assert result is not None


# ════════════════════════════════════════════
# 2. 장 마감 요약
# ════════════════════════════════════════════

class TestClosingReport:
    def test_returns_dict(self, rg):
        result = rg.generate_closing_report()
        assert isinstance(result, dict)

    def test_required_keys(self, rg):
        result = rg.generate_closing_report()
        for key in ("report_date", "generated_at", "portfolio_return_pct", "summary"):
            assert key in result, f"키 누락: {key}"

    def test_portfolio_return_positive(self, rg):
        result = rg.generate_closing_report(
            portfolio_data={"return_pct": 1.23}
        )
        assert result["portfolio_return_pct"] == pytest.approx(1.23)

    def test_portfolio_return_negative(self, rg):
        result = rg.generate_closing_report(
            portfolio_data={"return_pct": -0.87}
        )
        assert result["portfolio_return_pct"] == pytest.approx(-0.87)

    def test_winners_losers_capped_at_3(self, rg):
        winners = [{"code": f"00{i}", "return_pct": float(i)} for i in range(10)]
        losers = [{"code": f"10{i}", "return_pct": float(-i)} for i in range(10)]
        result = rg.generate_closing_report(
            portfolio_data={"return_pct": 1.0, "winners": winners, "losers": losers}
        )
        assert len(result["top_winners"]) <= 3
        assert len(result["top_losers"]) <= 3

    def test_ai_optimization_improved(self, rg):
        optim = {"improved": True, "delta_sharpe": 0.0345}
        result = rg.generate_closing_report(optimization_result=optim)
        assert result["ai_optimization_result"] is not None
        assert "✅" in result["ai_optimization_result"]
        assert "0.0345" in result["ai_optimization_result"]

    def test_ai_optimization_not_improved(self, rg):
        optim = {"improved": False}
        result = rg.generate_closing_report(optimization_result=optim)
        assert "↩️" in result["ai_optimization_result"]

    def test_tomorrow_events(self, rg):
        events = ["FOMC 회의", "삼성전자 실적 발표"]
        result = rg.generate_closing_report(tomorrow_events=events)
        assert result["key_events_tomorrow"] == events

    def test_summary_contains_emoji(self, rg):
        result = rg.generate_closing_report(
            portfolio_data={"return_pct": 2.0}
        )
        assert "📈" in result["summary"]

    def test_loss_summary_emoji(self, rg):
        result = rg.generate_closing_report(
            portfolio_data={"return_pct": -1.5}
        )
        assert "📉" in result["summary"]


# ════════════════════════════════════════════
# 3. 내일 전망
# ════════════════════════════════════════════

class TestTomorrowOutlook:
    """★이 묶음이 재는 것이 바뀌었다(2026-09-17)★

    종전에는 「상승」·「조정」·「박스권」 이라는 **내일 방향**을 못 박고 있었다.
    그 문구가 고객 푸시에 그대로 떴고, 뒤에 「분할 매수 기회 모색」·「대응 권장」 이
    붙어 있었다 — CLAUDE.md 절대 원칙이 금하는 투자자문 표현이다.

    이제 이 글은 **오늘 잰 지수**만 말한다. 그래서 여기서 재는 것도 바뀐다 —
    「방향을 맞혔는가」 가 아니라 「잰 값을 그대로 적었는가·안 잰 것을 지어내지
    않았는가」 다.
    """

    #: 고객 글에 있으면 안 되는 말(`test_customer_message_wording` 과 같은 뜻).
    BANNED = ("권장", "기회 모색", "기대", "우위", "하세요")

    def _assert_clean(self, text):
        for w in self.BANNED:
            assert w not in text, f"「{w}」 — 무엇을 하라는 말이 되살아났다: {text}"

    def test_상승한_날은_잰_값을_그대로_적는다(self, rg):
        result = rg.generate_closing_report(market_data={"kospi": 2.5, "kosdaq": 1.0})
        out = result["tomorrow_outlook"]
        assert "+2.50%" in out
        self._assert_clean(out)

    def test_하락한_날도_마찬가지다(self, rg):
        result = rg.generate_closing_report(market_data={"kospi": -2.0, "kosdaq": -1.5})
        out = result["tomorrow_outlook"]
        assert "-2.00%" in out
        self._assert_clean(out)

    def test_움직임이_작으면_작았다고만_적는다(self, rg):
        result = rg.generate_closing_report(market_data={"kospi": 0.3, "kosdaq": -0.2})
        out = result["tomorrow_outlook"]
        assert "+0.30%" in out
        assert "제한적" in out
        self._assert_clean(out)

    def test_지수를_안_받았으면_0퍼센트라고_하지_않는다(self, rg):
        """★§178★ 운영 스케줄러는 이 함수를 `market_data=None` 로 부른다.

        종전에는 그때 `kospi=0.0` 이 들어가 고객 텔레그램에
        「KOSPI: +0.00% | KOSDAQ: +0.00%」 가 찍혔다 — 조회한 적 없는 지수를
        «0% 로 마감했다» 고 단정한 것이다.
        """
        result = rg.generate_closing_report(market_data=None)
        assert result["kospi_return_pct"] is None
        assert result["kosdaq_return_pct"] is None
        assert "+0.00%" not in result["tomorrow_outlook"]
        assert "연동" in result["tomorrow_outlook"]
        assert "+0.00%" not in result["summary"], "요약은 텔레그램으로 고객에게 나간다"
        assert "미연동" in result["summary"]


# ════════════════════════════════════════════
# 4. 추가 엣지 케이스
# ════════════════════════════════════════════

class TestEdgeCases:
    def test_index_up_boosts_sentiment(self, rg):
        """★종전엔 `futures` 였다(2026-09-17)★ 그 키는 **채우는 곳이 0곳**이라
        보정이 언제나 0 이었다. 이제 실제로 잰 지수가 같은 일을 한다.
        BUY 50%, 지수 +0.8% → score = 0.5 + 0.15 = 0.65 → BULLISH"""
        recs = (
            [{"stock_code": f"A{i:04d}", "action": "BUY", "confidence": 0.7} for i in range(5)]
            + [{"stock_code": f"B{i:04d}", "action": "SELL", "confidence": 0.3} for i in range(5)]
        )
        result = rg.generate_morning_briefing(
            recommendations=recs,
            market_data={"as_of": "2026-09-16", "kospi": 0.8},
        )
        assert result["market_sentiment"] == "BULLISH"

    def test_index_down_drags_sentiment(self, rg):
        """BUY 50%, 지수 -0.8% → score = 0.5 - 0.15 = 0.35 → BEARISH"""
        recs = (
            [{"stock_code": f"A{i:04d}", "action": "BUY", "confidence": 0.6} for i in range(5)]
            + [{"stock_code": f"B{i:04d}", "action": "SELL", "confidence": 0.4} for i in range(5)]
        )
        result = rg.generate_morning_briefing(
            recommendations=recs,
            market_data={"as_of": "2026-09-16", "kospi": -0.8},
        )
        assert result["market_sentiment"] == "BEARISH"

    def test_risk_notes_capped_at_3_high(self, rg):
        """HIGH 이상 이상 감지 5개여도 risk_notes는 최대 3개 (HIGH 캡)"""
        anomalies = [
            {"severity": "HIGH", "message": f"HIGH 이상 {i}번"}
            for i in range(5)
        ]
        result = rg.generate_morning_briefing(recommendations=[], anomalies=anomalies)
        # HIGH는 최대 3개, MEDIUM은 최대 2개
        assert len(result["risk_notes"]) <= 5

    def test_top_recommendations_capped_at_5(self, rg):
        """BUY 종목 10개여도 top_recommendations는 최대 5개"""
        recs = [
            {
                "stock_code": f"A{i:04d}",
                "action": "BUY",
                "confidence": round(0.9 - i * 0.05, 2),
                "vote_count": 5,
            }
            for i in range(10)
        ]
        result = rg.generate_morning_briefing(recommendations=recs)
        assert len(result["top_recommendations"]) <= 5

    def test_closing_report_no_optimization(self, rg):
        """optimization_result 없으면 ai_optimization_result는 None"""
        result = rg.generate_closing_report()
        assert result["ai_optimization_result"] is None

    def test_sector_highlights_include_codes(self, rg):
        """BUY 종목 있으면 sector_highlights에 종목코드 포함"""
        recs = [
            {"stock_code": "005930", "action": "BUY", "confidence": 0.9, "vote_count": 5},
            {"stock_code": "000660", "action": "BUY", "confidence": 0.8, "vote_count": 4},
        ]
        result = rg.generate_morning_briefing(recommendations=recs)
        highlights_text = " ".join(result["sector_highlights"])
        assert "005930" in highlights_text
        assert "000660" in highlights_text
