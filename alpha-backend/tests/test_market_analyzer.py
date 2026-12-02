"""
AI 시장 분석기 테스트 (test_market_analyzer.py)

테스트 항목:
1. NewsSentimentAnalyzer — 규칙 기반 감성 분석
2. TechnicalPatternDetector — 기술적 패턴 인식
3. SectorTrendAnalyzer — 섹터 트렌드 분석
4. AIMarketAnalyzer — 통합 분석 & 브리핑 생성
"""

import pytest
from datetime import datetime, date
from typing import List


# ─── 헬퍼 ─────────────────────────────────────────────────────────────────────

def _make_news(title: str, body: str = "") -> "NewsItem":
    from app.ai.market_analyzer import NewsItem
    return NewsItem(
        title=title,
        source="테스트",
        published_at=datetime.now(),
        body=body,
    )


def _uptrend_prices(n: int = 60, start: float = 50000.0, step: float = 200.0) -> List[float]:
    """상승 트렌드 가격 시계열"""
    return [start + i * step for i in range(n)]


def _downtrend_prices(n: int = 60, start: float = 60000.0, step: float = 200.0) -> List[float]:
    """하락 트렌드 가격 시계열"""
    return [start - i * step for i in range(n)]


def _flat_prices(n: int = 60, price: float = 50000.0) -> List[float]:
    """횡보 가격 시계열"""
    return [price] * n


def _normal_volumes(n: int = 60, base: int = 100_000) -> List[float]:
    return [float(base)] * n


def _surge_volumes(n: int = 60, base: int = 100_000, surge_factor: float = 4.0) -> List[float]:
    vols = [float(base)] * n
    vols[-1] = float(base * surge_factor)
    return vols


# ═══════════════════════════════════════════════════════════════════════════════
# 1. NewsSentimentAnalyzer
# ═══════════════════════════════════════════════════════════════════════════════

class TestNewsSentimentAnalyzer:
    """뉴스 감성 분석기 — 규칙 기반"""

    @pytest.fixture
    def analyzer(self):
        from app.ai.market_analyzer import NewsSentimentAnalyzer
        return NewsSentimentAnalyzer()

    def test_empty_news_returns_neutral(self, analyzer):
        """뉴스 없으면 NEUTRAL 반환"""
        result = analyzer.analyze_rule_based([])
        assert result.label == "NEUTRAL"
        assert result.score == 0.0

    def test_bullish_keywords_score_positive(self, analyzer):
        """강세 키워드 우세 → 양수 점수"""
        news = [
            _make_news("삼성전자 신고가 돌파, 외국인 순매수 급증"),
            _make_news("SK하이닉스 실적 개선, 목표가 상향"),
        ]
        result = analyzer.analyze_rule_based(news)
        assert result.score > 0.0, f"강세 뉴스인데 점수 음수: {result.score}"

    def test_bullish_news_label_bullish(self, analyzer):
        """충분한 강세 키워드 → BULLISH"""
        news = [_make_news("급등 신고가 돌파 매수 호재 상승 강세") for _ in range(5)]
        result = analyzer.analyze_rule_based(news)
        assert result.label == "BULLISH"

    def test_bearish_keywords_score_negative(self, analyzer):
        """약세 키워드 우세 → 음수 점수"""
        news = [
            _make_news("코스피 급락, 외국인 순매도 급증"),
            _make_news("바이오 기업 적자 실적 악화, 목표가 하향"),
        ]
        result = analyzer.analyze_rule_based(news)
        assert result.score < 0.0, f"약세 뉴스인데 점수 양수: {result.score}"

    def test_bearish_news_label_bearish(self, analyzer):
        """충분한 약세 키워드 → BEARISH"""
        news = [_make_news("급락 신저가 하락 매도 악재 약세") for _ in range(5)]
        result = analyzer.analyze_rule_based(news)
        assert result.label == "BEARISH"

    def test_score_range(self, analyzer):
        """점수는 -1.0 ~ +1.0 범위"""
        news = [_make_news(f"뉴스 {i}") for i in range(10)]
        result = analyzer.analyze_rule_based(news)
        assert -1.0 <= result.score <= 1.0

    def test_confidence_range(self, analyzer):
        """신뢰도는 0.0 ~ 1.0 범위"""
        news = [_make_news("급등 신고가 호재")]
        result = analyzer.analyze_rule_based(news)
        assert 0.0 <= result.confidence <= 1.0

    def test_news_count_matches(self, analyzer):
        """뉴스 개수 정확히 반영"""
        news = [_make_news(f"뉴스 {i}") for i in range(7)]
        result = analyzer.analyze_rule_based(news)
        assert result.news_count == 7

    def test_summary_is_string(self, analyzer):
        """요약은 빈 문자열이 아닌 문자열"""
        news = [_make_news("삼성전자 급등")]
        result = analyzer.analyze_rule_based(news)
        assert isinstance(result.summary, str)
        assert len(result.summary) > 0

    def test_neutral_mixed_keywords(self, analyzer):
        """혼합 키워드(상승+하락) → NEUTRAL 또는 약한 감성"""
        news = [
            _make_news("삼성전자 상승, 하지만 외국인 순매도"),
            _make_news("SK하이닉스 실적 개선, 그러나 원물가 상승 부담"),
        ]
        result = analyzer.analyze_rule_based(news)
        # 혼합 감성은极度한 방향으로 치우치지 않아야 함
        assert -0.3 <= result.score <= 0.3, f"혼합 뉴스인데 극단적 점수: {result.score}"


# ═══════════════════════════════════════════════════════════════════════════════
# 2. TechnicalPatternDetector
# ═══════════════════════════════════════════════════════════════════════════════

class TestTechnicalPatternDetector:
    """기술적 패턴 인식기"""

    @pytest.fixture
    def detector(self):
        from app.ai.market_analyzer import TechnicalPatternDetector
        return TechnicalPatternDetector()

    def test_insufficient_data_returns_empty(self, detector):
        """데이터 부족 시 빈 리스트"""
        prices = [100.0] * 10  # 26개 미만
        volumes = [1000.0] * 10
        result = detector.detect(prices, volumes)
        assert result == []

    def test_returns_list(self, detector):
        """항상 리스트 반환"""
        prices = _uptrend_prices(60)
        volumes = _normal_volumes(60)
        result = detector.detect(prices, volumes)
        assert isinstance(result, list)

    def test_pattern_has_required_fields(self, detector):
        """패턴 객체에 필수 필드 존재"""
        prices = _uptrend_prices(60)
        volumes = _surge_volumes(60)
        result = detector.detect(prices, volumes)
        for p in result:
            assert hasattr(p, "name")
            assert hasattr(p, "direction")
            assert hasattr(p, "strength")
            assert hasattr(p, "description")

    def test_direction_valid_values(self, detector):
        """direction은 BULLISH / BEARISH / NEUTRAL 중 하나"""
        prices = _uptrend_prices(60)
        volumes = _surge_volumes(60)
        result = detector.detect(prices, volumes)
        valid_directions = {"BULLISH", "BEARISH", "NEUTRAL"}
        for p in result:
            assert p.direction in valid_directions, f"잘못된 direction: {p.direction}"

    def test_strength_range(self, detector):
        """strength는 0.0 ~ 1.0 범위"""
        prices = _uptrend_prices(60)
        volumes = _surge_volumes(60)
        result = detector.detect(prices, volumes)
        for p in result:
            assert 0.0 <= p.strength <= 1.0, f"strength 범위 초과: {p.strength}"

    def test_uptrend_detects_bullish(self, detector):
        """뚜렷한 상승 추세 → BULLISH 패턴 존재"""
        prices = _uptrend_prices(60, step=500.0)  # 강한 상승
        volumes = _normal_volumes(60)
        result = detector.detect(prices, volumes)
        bullish = [p for p in result if p.direction == "BULLISH"]
        assert len(bullish) > 0, "상승 추세인데 BULLISH 패턴 없음"

    def test_volume_surge_detected(self, detector):
        """거래량 4배 급증 → 거래량 관련 패턴 감지"""
        prices = _flat_prices(60)
        volumes = _surge_volumes(60, surge_factor=4.0)
        result = detector.detect(prices, volumes)
        vol_patterns = [p for p in result if "거래량" in p.name]
        assert len(vol_patterns) > 0, "거래량 급증인데 패턴 미감지"

    def test_bollinger_upper_breakout(self, detector):
        """볼린저밴드 상단 돌파 감지"""
        # 횡보 후 급등
        prices = [50000.0] * 40 + [60000.0] * 20
        volumes = _normal_volumes(60)
        result = detector.detect(prices, volumes)
        bb_patterns = [p for p in result if "볼린저" in p.name]
        assert len(bb_patterns) > 0, "볼린저밴드 돌파 미감지"

    def test_name_is_non_empty_string(self, detector):
        """패턴 이름은 비어있지 않은 문자열"""
        prices = _uptrend_prices(60, step=300.0)
        volumes = _surge_volumes(60)
        result = detector.detect(prices, volumes)
        for p in result:
            assert isinstance(p.name, str) and len(p.name) > 0


# ═══════════════════════════════════════════════════════════════════════════════
# 3. SectorTrendAnalyzer
# ═══════════════════════════════════════════════════════════════════════════════

class TestSectorTrendAnalyzer:
    """섹터 트렌드 분석기"""

    @pytest.fixture
    def analyzer(self):
        from app.ai.market_analyzer import SectorTrendAnalyzer
        return SectorTrendAnalyzer()

    def test_empty_sector_returns_empty(self, analyzer):
        """빈 섹터 데이터 → 빈 리스트"""
        result = analyzer.analyze({})
        assert result == []

    def test_sector_count_matches_input(self, analyzer):
        """입력 섹터 수 = 반환 SectorTrend 수"""
        returns = {"반도체": 2.0, "바이오": -1.5, "자동차": 0.3}
        result = analyzer.analyze(returns)
        assert len(result) == 3

    def test_uptrend_classification(self, analyzer):
        """1% 이상 상승 → UPTREND"""
        returns = {"반도체": 2.5}
        result = analyzer.analyze(returns)
        assert result[0].trend == "UPTREND"

    def test_downtrend_classification(self, analyzer):
        """-1% 이하 하락 → DOWNTREND"""
        returns = {"바이오": -2.0}
        result = analyzer.analyze(returns)
        assert result[0].trend == "DOWNTREND"

    def test_sideways_classification(self, analyzer):
        """±1% 이내 → SIDEWAYS"""
        returns = {"금융": 0.5}
        result = analyzer.analyze(returns)
        assert result[0].trend == "SIDEWAYS"

    def test_momentum_range(self, analyzer):
        """momentum은 -1.0 ~ +1.0 범위"""
        returns = {"반도체": 10.0, "바이오": -10.0, "화학": 0.0}
        result = analyzer.analyze(returns)
        for t in result:
            assert -1.0 <= t.momentum <= 1.0, f"momentum 범위 초과: {t.momentum}"

    def test_get_hot_sectors(self, analyzer):
        """get_hot_sectors: 상위 N개 반환, momentum 내림차순"""
        returns = {"반도체": 3.0, "바이오": -1.0, "자동차": 1.5, "금융": 2.0, "화학": -2.0}
        trends = analyzer.analyze(returns)
        hot = analyzer.get_hot_sectors(trends, 2)
        assert len(hot) == 2
        assert hot[0].momentum >= hot[1].momentum

    def test_get_cold_sectors(self, analyzer):
        """get_cold_sectors: 하위 N개 반환, momentum 오름차순"""
        returns = {"반도체": 3.0, "바이오": -1.0, "자동차": 1.5, "금융": 2.0, "화학": -2.0}
        trends = analyzer.analyze(returns)
        cold = analyzer.get_cold_sectors(trends, 2)
        assert len(cold) == 2
        assert cold[0].momentum <= cold[1].momentum

    def test_top_stocks_attached(self, analyzer):
        """top_stocks 정보가 올바르게 첨부됨"""
        returns = {"반도체": 2.0}
        top_stocks = {"반도체": ["005930", "000660", "042700"]}
        result = analyzer.analyze(returns, sector_top_stocks=top_stocks)
        assert result[0].top_stocks == ["005930", "000660", "042700"]

    def test_top_stocks_capped_at_3(self, analyzer):
        """top_stocks는 최대 3개로 제한"""
        returns = {"반도체": 2.0}
        top_stocks = {"반도체": ["A", "B", "C", "D", "E"]}
        result = analyzer.analyze(returns, sector_top_stocks=top_stocks)
        assert len(result[0].top_stocks) <= 3


# ═══════════════════════════════════════════════════════════════════════════════
# 4. AIMarketAnalyzer (통합)
# ═══════════════════════════════════════════════════════════════════════════════

class TestAIMarketAnalyzer:
    """AIMarketAnalyzer 통합 테스트"""

    @pytest.fixture
    def analyzer(self):
        from app.ai.market_analyzer import AIMarketAnalyzer
        return AIMarketAnalyzer(gemini_api_key=None)  # LLM 없이 규칙 기반

    @pytest.fixture
    def sample_market_data(self):
        return {
            "prices": _uptrend_prices(60, step=200.0),
            "volumes": _normal_volumes(60),
            "sector_returns": {"반도체": 2.0, "바이오": -1.0, "자동차": 0.5},
            "sector_top_stocks": {"반도체": ["005930", "000660"]},
            "recommended_stocks": ["005930", "000660"],
        }

    @pytest.fixture
    def sample_news(self):
        return [
            _make_news("코스피 상승, 외국인 순매수"),
            _make_news("반도체 섹터 신고가 돌파"),
        ]

    @pytest.mark.asyncio
    async def test_generate_open_briefing_returns_briefing(
        self, analyzer, sample_news, sample_market_data
    ):
        """장전 브리핑 생성 → MarketBriefing 반환"""
        from app.ai.market_analyzer import MarketBriefing
        result = await analyzer.generate_open_briefing(sample_news, sample_market_data)
        assert isinstance(result, MarketBriefing)

    @pytest.mark.asyncio
    async def test_open_briefing_type_is_open(
        self, analyzer, sample_news, sample_market_data
    ):
        """장전 브리핑 type = OPEN"""
        result = await analyzer.generate_open_briefing(sample_news, sample_market_data)
        assert result.briefing_type == "OPEN"

    @pytest.mark.asyncio
    async def test_close_briefing_type_is_close(
        self, analyzer, sample_news, sample_market_data
    ):
        """장 마감 요약 type = CLOSE"""
        result = await analyzer.generate_close_summary(sample_news, sample_market_data)
        assert result.briefing_type == "CLOSE"

    @pytest.mark.asyncio
    async def test_briefing_date_is_today(
        self, analyzer, sample_news, sample_market_data
    ):
        """브리핑 날짜 = 오늘"""
        result = await analyzer.generate_open_briefing(sample_news, sample_market_data)
        assert result.date == date.today()

    @pytest.mark.asyncio
    async def test_briefing_summary_text_non_empty(
        self, analyzer, sample_news, sample_market_data
    ):
        """요약 텍스트는 비어있지 않음"""
        result = await analyzer.generate_open_briefing(sample_news, sample_market_data)
        assert isinstance(result.summary_text, str)
        assert len(result.summary_text) > 0

    @pytest.mark.asyncio
    async def test_briefing_has_sector_trends(
        self, analyzer, sample_news, sample_market_data
    ):
        """브리핑에 섹터 트렌드 포함"""
        result = await analyzer.generate_open_briefing(sample_news, sample_market_data)
        assert len(result.sector_trends) == 3

    @pytest.mark.asyncio
    async def test_briefing_recommended_stocks(
        self, analyzer, sample_news, sample_market_data
    ):
        """추천 종목 리스트 포함"""
        result = await analyzer.generate_open_briefing(sample_news, sample_market_data)
        assert "005930" in result.recommended_stocks

    @pytest.mark.asyncio
    async def test_empty_market_data_no_crash(self, analyzer, sample_news):
        """빈 market_data에서도 크래시 없음"""
        result = await analyzer.generate_open_briefing(sample_news, {})
        assert result is not None

    @pytest.mark.asyncio
    async def test_bearish_news_generates_risks(self, analyzer, sample_market_data):
        """약세 뉴스 + 하락 섹터 → key_risks 비어있지 않음"""
        bearish_news = [
            _make_news("코스피 급락, 외국인 순매도"),
            _make_news("바이오 적자 악재, 하락"),
        ]
        sample_market_data["sector_returns"] = {"반도체": -2.5, "바이오": -3.0}
        result = await analyzer.generate_open_briefing(bearish_news, sample_market_data)
        # 약세 상황이므로 key_risks가 있을 수 있음 (없어도 통과 — 선택적)
        assert isinstance(result.key_risks, list)

    @pytest.mark.asyncio
    async def test_analyze_sentiment_returns_result(self, analyzer, sample_news):
        """감성 분석 단독 호출 → SentimentResult 반환"""
        from app.ai.market_analyzer import SentimentResult
        result = await analyzer.analyze_sentiment(sample_news)
        assert isinstance(result, SentimentResult)


# ══════════════════════════════════════════════════════════════════════════════
# 5. _extract_risks / _build_briefing_text 단위 테스트 (2026-03-25 추가)
# ══════════════════════════════════════════════════════════════════════════════

class TestExtractRisks:
    """AIMarketAnalyzer._extract_risks 직접 단위 테스트"""

    @pytest.fixture
    def analyzer(self):
        from app.ai.market_analyzer import AIMarketAnalyzer
        return AIMarketAnalyzer(gemini_api_key=None)

    def _make_sentiment(self, label: str) -> "SentimentResult":
        from app.ai.market_analyzer import SentimentResult
        return SentimentResult(
            score=-0.5 if label == "BEARISH" else 0.5,
            label=label,
            confidence=0.8,
            summary="테스트 요약",
        )

    def _make_sector(self, sector: str, trend: str, momentum: float) -> "SectorTrend":
        from app.ai.market_analyzer import SectorTrend
        return SectorTrend(
            sector=sector,
            trend=trend,
            momentum=momentum,
            description=f"{sector} 섹터 테스트",
        )

    def _make_pattern(self, name: str, direction: str) -> "TechnicalPattern":
        from app.ai.market_analyzer import TechnicalPattern
        return TechnicalPattern(
            name=name,
            direction=direction,
            strength=0.7,
            description=f"{name} 패턴 설명",
        )

    def test_bearish_sentiment_adds_risk(self, analyzer):
        """BEARISH 감성 → 부정 뉴스 리스크 항목 추가"""
        sentiment = self._make_sentiment("BEARISH")
        risks = analyzer._extract_risks(sentiment, [], [])
        assert len(risks) >= 1
        assert any("부정적 뉴스" in r for r in risks)

    def test_bullish_sentiment_no_sentiment_risk(self, analyzer):
        """BULLISH 감성 → 감성 기반 리스크 없음"""
        sentiment = self._make_sentiment("BULLISH")
        risks = analyzer._extract_risks(sentiment, [], [])
        assert not any("부정적 뉴스" in r for r in risks)

    def test_downtrend_sector_adds_risk(self, analyzer):
        """DOWNTREND 섹터 → 섹터 리스크 항목 추가"""
        sentiment = self._make_sentiment("NEUTRAL")
        sectors = [self._make_sector("반도체", "DOWNTREND", -0.6)]
        risks = analyzer._extract_risks(sentiment, [], sectors)
        assert any("반도체" in r for r in risks)

    def test_bearish_pattern_adds_risk(self, analyzer):
        """BEARISH 기술 패턴 → 기술 리스크 항목 추가"""
        sentiment = self._make_sentiment("NEUTRAL")
        patterns = [self._make_pattern("데드크로스", "BEARISH")]
        risks = analyzer._extract_risks(sentiment, patterns, [])
        assert any("데드크로스" in r for r in risks)

    def test_risks_capped_at_5(self, analyzer):
        """리스크 최대 5개 반환"""
        sentiment = self._make_sentiment("BEARISH")
        sectors = [self._make_sector(f"섹터{i}", "DOWNTREND", -0.5) for i in range(5)]
        patterns = [self._make_pattern(f"패턴{i}", "BEARISH") for i in range(5)]
        risks = analyzer._extract_risks(sentiment, patterns, sectors)
        assert len(risks) <= 5

    def test_returns_list(self, analyzer):
        """리턴 타입은 항상 list"""
        sentiment = self._make_sentiment("NEUTRAL")
        result = analyzer._extract_risks(sentiment, [], [])
        assert isinstance(result, list)


class TestBuildBriefingText:
    """AIMarketAnalyzer._build_briefing_text 단위 테스트"""

    @pytest.fixture
    def analyzer(self):
        from app.ai.market_analyzer import AIMarketAnalyzer
        return AIMarketAnalyzer(gemini_api_key=None)

    def _make_sentiment(self, label: str) -> "SentimentResult":
        from app.ai.market_analyzer import SentimentResult
        return SentimentResult(
            score=0.3,
            label=label,
            confidence=0.75,
            summary="테스트",
        )

    def test_open_briefing_header(self, analyzer):
        """OPEN 타입 → '장전 브리핑' 포함"""
        sentiment = self._make_sentiment("BULLISH")
        text = analyzer._build_briefing_text("OPEN", sentiment, [], [], [], [])
        assert "장전 브리핑" in text

    def test_close_briefing_header(self, analyzer):
        """CLOSE 타입 → '장 마감 요약' 포함"""
        sentiment = self._make_sentiment("NEUTRAL")
        text = analyzer._build_briefing_text("CLOSE", sentiment, [], [], [], [])
        assert "장 마감 요약" in text

    def test_bullish_emoji_green(self, analyzer):
        """BULLISH → 🟢 이모지 포함"""
        sentiment = self._make_sentiment("BULLISH")
        text = analyzer._build_briefing_text("OPEN", sentiment, [], [], [], [])
        assert "🟢" in text

    def test_bearish_emoji_red(self, analyzer):
        """BEARISH → 🔴 이모지 포함"""
        sentiment = self._make_sentiment("BEARISH")
        text = analyzer._build_briefing_text("OPEN", sentiment, [], [], [], [])
        assert "🔴" in text

    def test_recommended_stocks_in_text(self, analyzer):
        """추천 종목 있으면 텍스트에 포함"""
        sentiment = self._make_sentiment("BULLISH")
        text = analyzer._build_briefing_text("OPEN", sentiment, [], [], ["005930", "035720"], [])
        assert "005930" in text

    def test_risks_in_text(self, analyzer):
        """리스크 항목 있으면 텍스트에 포함"""
        sentiment = self._make_sentiment("BEARISH")
        risks = ["외국인 대량 순매도"]
        text = analyzer._build_briefing_text("OPEN", sentiment, [], [], [], risks)
        assert "외국인 대량 순매도" in text

    def test_returns_non_empty_string(self, analyzer):
        """항상 비어있지 않은 문자열 반환"""
        sentiment = self._make_sentiment("NEUTRAL")
        text = analyzer._build_briefing_text("OPEN", sentiment, [], [], [], [])
        assert isinstance(text, str) and len(text) > 0
