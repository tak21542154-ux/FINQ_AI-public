"""
AI 시장 분석 (AIMarketAnalyzer)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
서버사이드 AI 시장 분석 — AI_TRADING_SPEC.md §4-② 구현

기능:
  • 뉴스/공시 감성 분석 (LLM 기반)
  • 기술적 패턴 인식 (규칙 기반 + 통계)
  • 섹터/테마 트렌드 분석
  • 일일 장전 브리핑, 장 마감 요약 생성

비용: gemini-flash-lite 활용 → ~$0.01/일/고객
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import datetime, date
from typing import Any, Dict, List, Optional

import httpx

logger = logging.getLogger(__name__)


# ─── 데이터 클래스 ────────────────────────────────────────────────────────────

@dataclass
class NewsItem:
    title: str
    source: str
    published_at: datetime
    url: str = ""
    body: str = ""


@dataclass
class SentimentResult:
    score: float          # -1.0 (극도 부정) ~ +1.0 (극도 긍정)
    label: str            # BULLISH / NEUTRAL / BEARISH
    confidence: float     # 0.0 ~ 1.0
    summary: str          # 한 줄 요약
    news_count: int = 0


@dataclass
class TechnicalPattern:
    name: str             # 패턴명 (e.g. "골든크로스", "볼린저밴드 돌파")
    direction: str        # BULLISH / BEARISH / NEUTRAL
    strength: float       # 0.0 ~ 1.0
    description: str


@dataclass
class SectorTrend:
    sector: str
    trend: str            # UPTREND / DOWNTREND / SIDEWAYS
    momentum: float       # -1.0 ~ +1.0
    top_stocks: List[str] = field(default_factory=list)
    description: str = ""


@dataclass
class MarketBriefing:
    """장전 브리핑 / 장 마감 요약 통합 리포트"""
    date: date
    briefing_type: str            # OPEN / CLOSE
    overall_sentiment: SentimentResult
    technical_patterns: List[TechnicalPattern]
    sector_trends: List[SectorTrend]
    recommended_stocks: List[str]
    key_risks: List[str]
    summary_text: str
    generated_at: datetime = field(default_factory=datetime.now)


# ─── 감성 분석 ────────────────────────────────────────────────────────────────

class NewsSentimentAnalyzer:
    """
    뉴스 감성 분석기
    실제 프로덕션에서는 LLM API (gemini-flash-lite) 호출.
    LLM 미설정 시 규칙 기반 폴백.
    """

    # 강세 키워드
    BULLISH_KEYWORDS = [
        "급등", "신고가", "돌파", "매수", "호재", "상승", "강세",
        "흑자", "실적 개선", "목표가 상향", "외국인 순매수", "기관 매수",
        "신규 계약", "수주", "IPO", "합병", "인수", "배당 확대",
    ]
    # 약세 키워드
    BEARISH_KEYWORDS = [
        "급락", "신저가", "하락", "매도", "악재", "하락", "약세",
        "적자", "실적 악화", "목표가 하향", "외국인 순매도", "기관 매도",
        "상장폐지", "감자", "횡령", "배임", "소송", "리콜",
    ]

    def analyze_rule_based(self, news_items: List[NewsItem]) -> SentimentResult:
        """규칙 기반 감성 분석 (LLM 폴백)"""
        if not news_items:
            return SentimentResult(
                score=0.0, label="NEUTRAL", confidence=0.5,
                summary="분석할 뉴스가 없습니다.", news_count=0
            )

        bullish_count = 0
        bearish_count = 0

        for item in news_items:
            text = (item.title + " " + item.body).lower()
            b = sum(1 for kw in self.BULLISH_KEYWORDS if kw in text)
            br = sum(1 for kw in self.BEARISH_KEYWORDS if kw in text)
            bullish_count += b
            bearish_count += br

        total = bullish_count + bearish_count
        if total == 0:
            score = 0.0
        else:
            score = (bullish_count - bearish_count) / total

        if score >= 0.2:
            label = "BULLISH"
            summary = f"긍정적 뉴스 우세 (강세 {bullish_count}건 vs 약세 {bearish_count}건)"
        elif score <= -0.2:
            label = "BEARISH"
            summary = f"부정적 뉴스 우세 (약세 {bearish_count}건 vs 강세 {bullish_count}건)"
        else:
            label = "NEUTRAL"
            summary = f"뉴스 중립 (강세 {bullish_count}건, 약세 {bearish_count}건)"

        confidence = min(0.9, 0.5 + abs(score) * 0.5)

        return SentimentResult(
            score=score,
            label=label,
            confidence=confidence,
            summary=summary,
            news_count=len(news_items),
        )

    async def analyze_with_llm(
        self,
        news_items: List[NewsItem],
        api_key: Optional[str] = None,
    ) -> SentimentResult:
        """
        LLM 감성 분석 (gemini-flash-lite 또는 gpt-oss-120b 무료 모델).
        API 키 없으면 규칙 기반으로 폴백.
        """
        if not api_key or not news_items:
            return self.analyze_rule_based(news_items)

        headlines = "\n".join(
            f"- {item.title}" for item in news_items[:20]  # 최대 20개
        )
        prompt = (
            "당신은 한국 주식 시장 전문 애널리스트입니다.\n"
            "다음 뉴스 헤드라인들을 보고 오늘 시장 감성을 분석하세요.\n\n"
            f"뉴스:\n{headlines}\n\n"
            "JSON 형식으로 응답하세요:\n"
            '{"score": 0.0~1.0 (1=극도긍정, -1=극도부정), "label": "BULLISH/NEUTRAL/BEARISH", '
            '"confidence": 0.0~1.0, "summary": "한 줄 요약(한국어)"}'
        )

        try:
            async with httpx.AsyncClient(timeout=10) as client:
                resp = await client.post(
                    "https://generativelanguage.googleapis.com/v1beta/models/"
                    "gemini-1.5-flash-latest:generateContent",
                    params={"key": api_key},
                    json={"contents": [{"parts": [{"text": prompt}]}]},
                )
                resp.raise_for_status()
                text = (
                    resp.json()
                    .get("candidates", [{}])[0]
                    .get("content", {})
                    .get("parts", [{}])[0]
                    .get("text", "")
                )
                import json, re
                m = re.search(r"\{.*\}", text, re.DOTALL)
                if m:
                    data = json.loads(m.group())
                    return SentimentResult(
                        score=float(data.get("score", 0.0)),
                        label=data.get("label", "NEUTRAL"),
                        confidence=float(data.get("confidence", 0.5)),
                        summary=data.get("summary", ""),
                        news_count=len(news_items),
                    )
        except Exception as e:
            logger.warning("LLM 감성 분석 실패, 규칙 기반 폴백: %s", e)

        return self.analyze_rule_based(news_items)


# ─── 기술적 패턴 인식 ─────────────────────────────────────────────────────────

class TechnicalPatternDetector:
    """기술적 패턴 인식 — 규칙 기반 (LLM 불필요, $0)"""

    def detect(self, prices: List[float], volumes: List[float]) -> List[TechnicalPattern]:
        """
        prices: 최근 종가 리스트 (오래된 → 최신 순)
        volumes: 최근 거래량 리스트 (동일 순서)
        """
        patterns: List[TechnicalPattern] = []

        if len(prices) < 26:
            return patterns

        # 1. EMA 골든/데드크로스
        ema_pattern = self._ema_crossover(prices)
        if ema_pattern:
            patterns.append(ema_pattern)

        # 2. 볼린저밴드 패턴
        bb_pattern = self._bollinger_band(prices)
        if bb_pattern:
            patterns.append(bb_pattern)

        # 3. 거래량 급증
        vol_pattern = self._volume_surge(volumes)
        if vol_pattern:
            patterns.append(vol_pattern)

        # 4. 추세 (20일 추세선 기울기)
        trend_pattern = self._trend_slope(prices)
        if trend_pattern:
            patterns.append(trend_pattern)

        return patterns

    def _ema(self, prices: List[float], period: int) -> List[float]:
        k = 2.0 / (period + 1)
        ema = [prices[0]]
        for p in prices[1:]:
            ema.append(p * k + ema[-1] * (1 - k))
        return ema

    def _ema_crossover(self, prices: List[float]) -> Optional[TechnicalPattern]:
        ema7 = self._ema(prices, 7)
        ema26 = self._ema(prices, 26)

        # 현재와 이전 차이로 크로스 감지
        cur_diff = ema7[-1] - ema26[-1]
        prev_diff = ema7[-2] - ema26[-2]

        if prev_diff < 0 < cur_diff:
            return TechnicalPattern(
                name="EMA 골든크로스",
                direction="BULLISH",
                strength=0.75,
                description=f"EMA7({ema7[-1]:.0f})이 EMA26({ema26[-1]:.0f})을 상향 돌파",
            )
        elif prev_diff > 0 > cur_diff:
            return TechnicalPattern(
                name="EMA 데드크로스",
                direction="BEARISH",
                strength=0.75,
                description=f"EMA7({ema7[-1]:.0f})이 EMA26({ema26[-1]:.0f})을 하향 이탈",
            )
        return None

    def _bollinger_band(self, prices: List[float], period: int = 20) -> Optional[TechnicalPattern]:
        import statistics
        if len(prices) < period:
            return None

        recent = prices[-period:]
        ma = sum(recent) / period
        std = statistics.stdev(recent)
        upper = ma + 2 * std
        lower = ma - 2 * std
        current = prices[-1]

        band_width = (upper - lower) / ma  # 밴드폭 비율

        if current > upper:
            return TechnicalPattern(
                name="볼린저밴드 상단 돌파",
                direction="BULLISH",
                strength=0.65,
                description=f"현재가({current:.0f}) > 상단밴드({upper:.0f}) — 강세 모멘텀",
            )
        elif current < lower:
            return TechnicalPattern(
                name="볼린저밴드 하단 이탈",
                direction="BEARISH",
                strength=0.65,
                description=f"현재가({current:.0f}) < 하단밴드({lower:.0f}) — 약세 또는 과매도",
            )
        elif band_width < 0.04:
            # 밴드 압축 → 큰 움직임 예고
            return TechnicalPattern(
                name="볼린저밴드 압축",
                direction="NEUTRAL",
                strength=0.60,
                description=f"밴드폭 {band_width*100:.1f}% — 변동성 확대 임박",
            )
        return None

    def _volume_surge(self, volumes: List[float], lookback: int = 20) -> Optional[TechnicalPattern]:
        if len(volumes) < lookback + 1:
            return None

        avg_vol = sum(volumes[-lookback - 1:-1]) / lookback
        current_vol = volumes[-1]

        if avg_vol == 0:
            return None

        ratio = current_vol / avg_vol
        if ratio >= 3.0:
            return TechnicalPattern(
                name="거래량 급증",
                direction="BULLISH",
                strength=min(1.0, (ratio - 3) / 5 + 0.6),
                description=f"거래량 평소 대비 {ratio:.1f}배 급증 — 세력 개입 가능성",
            )
        elif ratio >= 2.0:
            return TechnicalPattern(
                name="거래량 증가",
                direction="BULLISH",
                strength=0.50,
                description=f"거래량 평소 대비 {ratio:.1f}배 증가",
            )
        return None

    def _trend_slope(self, prices: List[float], period: int = 20) -> Optional[TechnicalPattern]:
        """최근 20일 선형회귀 기울기로 추세 판단"""
        if len(prices) < period:
            return None

        y = prices[-period:]
        n = period
        x_mean = (n - 1) / 2
        y_mean = sum(y) / n

        numerator = sum((i - x_mean) * (y[i] - y_mean) for i in range(n))
        denominator = sum((i - x_mean) ** 2 for i in range(n))
        slope = numerator / denominator if denominator != 0 else 0

        slope_pct = slope / y_mean * 100  # 일별 변화율 %

        if slope_pct >= 0.3:
            return TechnicalPattern(
                name="상승 추세",
                direction="BULLISH",
                strength=min(1.0, slope_pct / 1.0),
                description=f"20일 추세선 기울기 +{slope_pct:.2f}%/일 — 뚜렷한 상승 추세",
            )
        elif slope_pct <= -0.3:
            return TechnicalPattern(
                name="하락 추세",
                direction="BEARISH",
                strength=min(1.0, abs(slope_pct) / 1.0),
                description=f"20일 추세선 기울기 {slope_pct:.2f}%/일 — 하락 추세 지속",
            )
        return None


# ─── 섹터 트렌드 분석 ─────────────────────────────────────────────────────────

class SectorTrendAnalyzer:
    """
    섹터/테마 트렌드 분석
    실제 데이터는 한국 증시 API (한투/키움 등) 에서 수신.
    여기서는 인터페이스 + 데모 구현.
    """

    KOSPI_SECTORS = [
        "반도체", "2차전지", "바이오", "자동차", "금융",
        "화학", "철강", "건설", "엔터테인먼트", "IT서비스",
    ]

    def analyze(
        self,
        sector_returns: Dict[str, float],  # {섹터명: 등락률%}
        sector_top_stocks: Optional[Dict[str, List[str]]] = None,
    ) -> List[SectorTrend]:
        """
        sector_returns: {"반도체": 2.3, "바이오": -1.1, ...}
        sector_top_stocks: {"반도체": ["005930", "000660"], ...}
        """
        trends: List[SectorTrend] = []

        for sector, ret in sorted(sector_returns.items(), key=lambda x: x[1], reverse=True):
            momentum = max(-1.0, min(1.0, ret / 5.0))  # ±5% → ±1.0 정규화

            if ret >= 1.0:
                trend = "UPTREND"
            elif ret <= -1.0:
                trend = "DOWNTREND"
            else:
                trend = "SIDEWAYS"

            top = (sector_top_stocks or {}).get(sector, [])
            desc = f"{sector} 섹터 {'+' if ret >= 0 else ''}{ret:.1f}% — {trend}"

            trends.append(SectorTrend(
                sector=sector,
                trend=trend,
                momentum=momentum,
                top_stocks=top[:3],
                description=desc,
            ))

        return trends

    def get_hot_sectors(self, trends: List[SectorTrend], top_n: int = 3) -> List[SectorTrend]:
        """상위 N개 강세 섹터 반환"""
        return sorted(trends, key=lambda t: t.momentum, reverse=True)[:top_n]

    def get_cold_sectors(self, trends: List[SectorTrend], top_n: int = 3) -> List[SectorTrend]:
        """하위 N개 약세 섹터 반환"""
        return sorted(trends, key=lambda t: t.momentum)[:top_n]


# ─── 통합 시장 분석기 ─────────────────────────────────────────────────────────

class AIMarketAnalyzer:
    """
    AI 시장 분석 통합 클래스 (AI_TRADING_SPEC.md §4-② 완전 구현)

    사용법:
        analyzer = AIMarketAnalyzer(gemini_api_key="...")
        briefing = await analyzer.generate_open_briefing(news_items, market_data)
    """

    def __init__(self, gemini_api_key: Optional[str] = None):
        self.sentiment_analyzer = NewsSentimentAnalyzer()
        self.pattern_detector = TechnicalPatternDetector()
        self.sector_analyzer = SectorTrendAnalyzer()
        self.gemini_api_key = gemini_api_key

    async def analyze_sentiment(self, news_items: List[NewsItem]) -> SentimentResult:
        """뉴스 감성 분석 (LLM 또는 규칙 기반)"""
        return await self.sentiment_analyzer.analyze_with_llm(
            news_items, self.gemini_api_key
        )

    def analyze_patterns(
        self, prices: List[float], volumes: List[float]
    ) -> List[TechnicalPattern]:
        """기술적 패턴 인식"""
        return self.pattern_detector.detect(prices, volumes)

    def analyze_sectors(
        self,
        sector_returns: Dict[str, float],
        sector_top_stocks: Optional[Dict[str, List[str]]] = None,
    ) -> List[SectorTrend]:
        """섹터 트렌드 분석"""
        return self.sector_analyzer.analyze(sector_returns, sector_top_stocks)

    async def generate_open_briefing(
        self,
        news_items: List[NewsItem],
        market_data: Dict[str, Any],
    ) -> MarketBriefing:
        """
        08:30 장전 브리핑 생성
        market_data = {
            "prices": [...],
            "volumes": [...],
            "sector_returns": {"반도체": 1.2, ...},
            "recommended_stocks": ["005930", ...],
        }
        """
        sentiment = await self.analyze_sentiment(news_items)
        patterns = self.analyze_patterns(
            market_data.get("prices", []),
            market_data.get("volumes", []),
        )
        sector_trends = self.analyze_sectors(
            market_data.get("sector_returns", {}),
            market_data.get("sector_top_stocks"),
        )
        recommended = market_data.get("recommended_stocks", [])

        # 주요 위험 요소 추출
        risks = self._extract_risks(sentiment, patterns, sector_trends)

        summary = self._build_briefing_text(
            "OPEN", sentiment, patterns, sector_trends, recommended, risks
        )

        return MarketBriefing(
            date=date.today(),
            briefing_type="OPEN",
            overall_sentiment=sentiment,
            technical_patterns=patterns,
            sector_trends=sector_trends,
            recommended_stocks=recommended,
            key_risks=risks,
            summary_text=summary,
        )

    async def generate_close_summary(
        self,
        news_items: List[NewsItem],
        market_data: Dict[str, Any],
    ) -> MarketBriefing:
        """
        15:30 장 마감 요약 생성
        market_data 추가 필드: "daily_return", "tomorrow_outlook"
        """
        sentiment = await self.analyze_sentiment(news_items)
        patterns = self.analyze_patterns(
            market_data.get("prices", []),
            market_data.get("volumes", []),
        )
        sector_trends = self.analyze_sectors(
            market_data.get("sector_returns", {}),
            market_data.get("sector_top_stocks"),
        )
        risks = self._extract_risks(sentiment, patterns, sector_trends)
        summary = self._build_briefing_text(
            "CLOSE", sentiment, patterns, sector_trends, [], risks
        )

        return MarketBriefing(
            date=date.today(),
            briefing_type="CLOSE",
            overall_sentiment=sentiment,
            technical_patterns=patterns,
            sector_trends=sector_trends,
            recommended_stocks=[],
            key_risks=risks,
            summary_text=summary,
        )

    # ── 내부 헬퍼 ──────────────────────────────────────────────────────────────

    def _extract_risks(
        self,
        sentiment: SentimentResult,
        patterns: List[TechnicalPattern],
        sector_trends: List[SectorTrend],
    ) -> List[str]:
        risks = []
        if sentiment.label == "BEARISH":
            risks.append(f"부정적 뉴스 우세: {sentiment.summary}")
        cold = self.sector_analyzer.get_cold_sectors(sector_trends, 2)
        for s in cold:
            if s.trend == "DOWNTREND":
                risks.append(f"{s.sector} 섹터 하락세 ({s.description})")
        bearish_patterns = [p for p in patterns if p.direction == "BEARISH"]
        for p in bearish_patterns:
            risks.append(f"기술적 위험: {p.name} — {p.description}")
        return risks[:5]  # 최대 5개

    def _build_briefing_text(
        self,
        btype: str,
        sentiment: SentimentResult,
        patterns: List[TechnicalPattern],
        sector_trends: List[SectorTrend],
        recommended: List[str],
        risks: List[str],
    ) -> str:
        now_str = datetime.now().strftime("%Y-%m-%d %H:%M")
        header = "📊 장전 브리핑" if btype == "OPEN" else "📋 장 마감 요약"
        emoji = "🟢" if sentiment.label == "BULLISH" else ("🔴" if sentiment.label == "BEARISH" else "🟡")

        lines = [
            f"{header} ({now_str})",
            "",
            f"{emoji} 시장 감성: {sentiment.label} (신뢰도 {sentiment.confidence*100:.0f}%)",
            f"   {sentiment.summary}",
            "",
        ]

        if patterns:
            lines.append("📈 기술적 패턴:")
            for p in patterns[:3]:
                d_emoji = "🔺" if p.direction == "BULLISH" else ("🔻" if p.direction == "BEARISH" else "⏺")
                lines.append(f"   {d_emoji} {p.name}: {p.description}")
            lines.append("")

        hot_sectors = self.sector_analyzer.get_hot_sectors(sector_trends, 3)
        if hot_sectors:
            lines.append("🔥 강세 섹터:")
            for s in hot_sectors:
                lines.append(f"   • {s.description}")
            lines.append("")

        if recommended:
            lines.append(f"⭐ AI 추천 종목: {', '.join(recommended[:5])}")
            lines.append("")

        if risks:
            lines.append("⚠️ 주요 위험:")
            for r in risks[:3]:
                lines.append(f"   • {r}")

        return "\n".join(lines)
