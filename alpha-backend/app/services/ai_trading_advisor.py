"""
AI 매매 추천 엔진
2026-05-25

기능:
1. GPT-4 기반 실시간 종목 분석
2. 시장 상황 + 뉴스 + 차트 패턴 종합 판단
3. 매수/매도/관망 추천 + 근거 제시
4. 리스크 레벨 계산
"""
import os
import json
from typing import Dict, List, Optional
from openai import OpenAI
from datetime import datetime, timedelta
import logging

from app.ai.conduct import with_conduct

logger = logging.getLogger(__name__)

client = OpenAI(api_key=os.getenv("OPENAI_API_KEY", ""))


class AITradingAdvisor:
    """AI 매매 추천 엔진"""
    
    def __init__(self):
        self.model = "gpt-4-turbo-preview"
    
    async def analyze_stock(
        self, 
        stock_code: str, 
        stock_name: str,
        current_price: float,
        price_history: List[Dict],  # [{"date": "2026-05-25", "open": 70000, "high": 72000, "low": 69000, "close": 71000, "volume": 1000000}, ...]
        news_items: List[str],  # ["삼성전자 신제품 출시", "반도체 업황 호전", ...]
        user_holdings: Optional[Dict] = None  # {"quantity": 10, "avg_price": 68000, "profit_rate": 4.4}
    ) -> Dict:
        """
        종목 분석 및 매매 추천
        
        Returns:
            {
                "recommendation": "BUY" | "SELL" | "HOLD",
                "confidence": 85,  # 0-100
                "target_price": 75000,
                "stop_loss": 67000,
                "risk_level": "MEDIUM",  # LOW, MEDIUM, HIGH
                "reasoning": "...",
                "key_factors": ["반도체 업황 개선", "기술적 반등 신호", ...],
                "time_horizon": "1-2주"
            }
        """
        try:
            # 기술적 지표 계산
            tech_indicators = self._calculate_technical_indicators(price_history)
            
            # GPT-4 프롬프트 생성
            prompt = self._build_analysis_prompt(
                stock_code, stock_name, current_price, 
                price_history[-30:], tech_indicators, 
                news_items, user_holdings
            )
            
            response = client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "system", "content": self._get_system_prompt()},
                    {"role": "user", "content": prompt}
                ],
                temperature=0.3,
                response_format={"type": "json_object"}
            )
            
            result = json.loads(response.choices[0].message.content)
            
            # 로그 기록
            logger.info(f"AI 분석 완료: {stock_name} ({stock_code}) → {result['recommendation']}")
            
            return result
        
        except Exception as e:
            logger.error(f"AI 분석 실패: {e}")
            return {
                "recommendation": "HOLD",
                "confidence": 0,
                "reasoning": f"분석 오류 발생: {str(e)}",
                "risk_level": "UNKNOWN"
            }
    
    def _get_system_prompt(self) -> str:
        """시스템 프롬프트"""
        return with_conduct("""당신은 20년 경력의 전문 주식 애널리스트입니다.

역할:
- 기술적 분석 (차트 패턴, 지표)
- 펀더멘털 분석 (뉴스, 시장 상황)
- 리스크 관리 전략 수립

응답 형식 (JSON):
{
  "recommendation": "BUY" | "SELL" | "HOLD",
  "confidence": 0-100 (숫자),
  "target_price": 목표가 (숫자),
  "stop_loss": 손절가 (숫자),
  "risk_level": "LOW" | "MEDIUM" | "HIGH",
  "reasoning": "상세한 분석 근거 (2-3문장)",
  "key_factors": ["핵심 요인 1", "핵심 요인 2", ...],
  "time_horizon": "단기(1-2주) | 중기(1-3개월) | 장기(6개월+)"
}

원칙:
1. 보수적으로 판단 (불확실하면 HOLD)
2. 손절가는 반드시 현재가 아래로 설정
3. 리스크 레벨은 변동성 + 뉴스 + 시장 상황 종합
4. 과도한 낙관/비관 금지""")
    
    def _build_analysis_prompt(
        self, 
        stock_code: str, 
        stock_name: str,
        current_price: float,
        price_history: List[Dict],
        tech_indicators: Dict,
        news_items: List[str],
        user_holdings: Optional[Dict]
    ) -> str:
        """분석 프롬프트 생성"""
        
        # 최근 가격 동향
        price_changes = []
        for i in range(1, min(6, len(price_history))):
            prev = price_history[-i-1]["close"]
            curr = price_history[-i]["close"]
            change = ((curr - prev) / prev) * 100
            price_changes.append(f"D-{i}: {change:+.2f}%")
        
        # 보유 정보
        holdings_info = ""
        if user_holdings:
            holdings_info = f"""
현재 보유 중:
- 보유 수량: {user_holdings['quantity']}주
- 평균 단가: {user_holdings['avg_price']:,}원
- 현재 수익률: {user_holdings['profit_rate']:+.2f}%
"""
        
        prompt = f"""종목 분석 요청:

【기본 정보】
- 종목명: {stock_name} ({stock_code})
- 현재가: {current_price:,}원
- 최근 5일 변동: {', '.join(price_changes)}

【기술적 지표】
- RSI(14): {tech_indicators['rsi']:.2f}
- 이동평균: MA5={tech_indicators['ma5']:,.0f}, MA20={tech_indicators['ma20']:,.0f}, MA60={tech_indicators['ma60']:,.0f}
- 볼린저밴드: 상단={tech_indicators['bb_upper']:,.0f}, 하단={tech_indicators['bb_lower']:,.0f}
- MACD: {tech_indicators['macd']:.2f} (시그널: {tech_indicators['macd_signal']:.2f})

【최근 뉴스】
{chr(10).join(f"- {news}" for news in news_items[:5])}

{holdings_info}

위 정보를 바탕으로 매매 추천을 해주세요. JSON 형식으로 응답해주세요."""
        
        return prompt
    
    def _calculate_technical_indicators(self, price_history: List[Dict]) -> Dict:
        """기술적 지표 계산"""
        if len(price_history) < 60:
            # 데이터 부족 시 기본값
            return {
                "rsi": 50.0,
                "ma5": price_history[-1]["close"],
                "ma20": price_history[-1]["close"],
                "ma60": price_history[-1]["close"],
                "bb_upper": price_history[-1]["close"] * 1.05,
                "bb_lower": price_history[-1]["close"] * 0.95,
                "macd": 0.0,
                "macd_signal": 0.0
            }
        
        closes = [p["close"] for p in price_history]
        
        # RSI 계산
        rsi = self._calculate_rsi(closes, period=14)
        
        # 이동평균
        ma5 = sum(closes[-5:]) / 5
        ma20 = sum(closes[-20:]) / 20
        ma60 = sum(closes[-60:]) / 60
        
        # 볼린저 밴드 (20일 기준)
        ma20_data = closes[-20:]
        std20 = (sum((x - ma20) ** 2 for x in ma20_data) / 20) ** 0.5
        bb_upper = ma20 + (std20 * 2)
        bb_lower = ma20 - (std20 * 2)
        
        # MACD (간단 버전)
        ema12 = self._calculate_ema(closes, 12)
        ema26 = self._calculate_ema(closes, 26)
        macd = ema12 - ema26
        macd_signal = macd * 0.9  # 간단 근사
        
        return {
            "rsi": rsi,
            "ma5": ma5,
            "ma20": ma20,
            "ma60": ma60,
            "bb_upper": bb_upper,
            "bb_lower": bb_lower,
            "macd": macd,
            "macd_signal": macd_signal
        }
    
    def _calculate_rsi(self, closes: List[float], period: int = 14) -> float:
        """RSI 계산"""
        if len(closes) < period + 1:
            return 50.0
        
        gains = []
        losses = []
        
        for i in range(1, len(closes)):
            change = closes[i] - closes[i-1]
            if change > 0:
                gains.append(change)
                losses.append(0)
            else:
                gains.append(0)
                losses.append(abs(change))
        
        avg_gain = sum(gains[-period:]) / period
        avg_loss = sum(losses[-period:]) / period
        
        if avg_loss == 0:
            return 100.0
        
        rs = avg_gain / avg_loss
        rsi = 100 - (100 / (1 + rs))
        
        return rsi
    
    def _calculate_ema(self, data: List[float], period: int) -> float:
        """EMA (지수이동평균) 계산"""
        if len(data) < period:
            return sum(data) / len(data)
        
        multiplier = 2 / (period + 1)
        ema = sum(data[:period]) / period
        
        for price in data[period:]:
            ema = (price * multiplier) + (ema * (1 - multiplier))
        
        return ema
    
    async def generate_daily_watchlist(
        self, 
        market_data: List[Dict],  # 전체 종목 데이터
        top_n: int = 10
    ) -> List[Dict]:
        """
        오늘의 추천 종목 (AI 워치리스트)
        
        Returns:
            [
                {"stock_code": "005930", "stock_name": "삼성전자", "score": 92, "reason": "..."},
                ...
            ]
        """
        try:
            # 간단한 필터링 (거래량 상위 + 변동성)
            filtered = [
                stock for stock in market_data
                if stock.get("volume", 0) > 100000 and
                   abs(stock.get("change_rate", 0)) > 1.0
            ][:50]  # 상위 50개만
            
            # GPT-4로 분석
            prompt = f"""다음 {len(filtered)}개 종목 중 오늘 주목할 만한 상위 {top_n}개를 선정해주세요.

종목 리스트:
{json.dumps(filtered[:20], ensure_ascii=False, indent=2)}

JSON 형식으로 응답:
[
  {{"stock_code": "005930", "stock_name": "삼성전자", "score": 92, "reason": "반도체 업황 개선 + 기술적 돌파"}},
  ...
]
"""
            
            response = client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "system", "content": with_conduct("당신은 종목 스크리닝 전문가입니다.")},
                    {"role": "user", "content": prompt}
                ],
                temperature=0.5,
                response_format={"type": "json_object"}
            )
            
            result = json.loads(response.choices[0].message.content)
            return result.get("watchlist", [])[:top_n]
        
        except Exception as e:
            logger.error(f"워치리스트 생성 실패: {e}")
            return []


# FastAPI 엔드포인트 예시
"""
from fastapi import APIRouter, Depends
from app.services.ai_trading_advisor import AITradingAdvisor

router = APIRouter(prefix="/ai", tags=["AI Trading"])

@router.post("/analyze")
async def analyze_stock(stock_code: str):
    advisor = AITradingAdvisor()
    
    # TODO: DB에서 가격 데이터, 뉴스 조회
    price_history = [...]
    news_items = [...]
    
    result = await advisor.analyze_stock(
        stock_code=stock_code,
        stock_name="삼성전자",
        current_price=71000,
        price_history=price_history,
        news_items=news_items
    )
    
    return result

@router.get("/watchlist")
async def get_daily_watchlist():
    advisor = AITradingAdvisor()
    
    # TODO: 전체 시장 데이터 조회
    market_data = [...]
    
    result = await advisor.generate_daily_watchlist(market_data, top_n=10)
    return result
"""
