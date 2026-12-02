"""
증권 뉴스 크롤러 + 감성 분석
2026-05-25

기능:
1. 네이버 금융, 한경, 매경 증권뉴스 크롤링
2. 종목별 뉴스 필터링
3. GPT-4 기반 감성 분석 (긍정/중립/부정)
4. 종목별 감성 점수 집계
"""
import asyncio
from typing import List, Dict
from datetime import datetime, timedelta
from scrapling import Fetcher, StealthFetcher
from bs4 import BeautifulSoup
import re
import logging
from openai import OpenAI
import json
import os

logger = logging.getLogger(__name__)
client = OpenAI(api_key=os.getenv("OPENAI_API_KEY", ""))


class Newscrawler:
    """증권 뉴스 크롤러"""
    
    def __init__(self):
        self.fetcher = Fetcher()
        self.sources = {
            "naver_finance": "https://finance.naver.com/news/news_list.naver?mode=LSS2D&section_id=101&section_id2=258",
            "hankyung": "https://www.hankyung.com/finance/stock",
            "mk": "https://www.mk.co.kr/news/stock/"
        }
    
    async def crawl_latest_news(self, hours: int = 24, limit: int = 100) -> List[Dict]:
        """
        최근 N시간 이내 뉴스 수집
        
        Returns:
            [
                {
                    "title": "삼성전자, 신형 반도체 공개...",
                    "content": "...",
                    "source": "naver_finance",
                    "published_at": "2026-05-25 10:30",
                    "url": "https://..."
                },
                ...
            ]
        """
        all_news = []
        
        # 네이버 금융 뉴스
        naver_news = await self._crawl_naver_finance(limit=limit//3)
        all_news.extend(naver_news)
        
        # 한경 뉴스
        hankyung_news = await self._crawl_hankyung(limit=limit//3)
        all_news.extend(hankyung_news)
        
        # 매경 뉴스
        mk_news = await self._crawl_mk(limit=limit//3)
        all_news.extend(mk_news)
        
        # 시간 필터링
        cutoff_time = datetime.now() - timedelta(hours=hours)
        filtered = [
            news for news in all_news
            if datetime.fromisoformat(news["published_at"]) >= cutoff_time
        ]
        
        logger.info(f"뉴스 크롤링 완료: {len(filtered)}개 (최근 {hours}시간)")
        return filtered[:limit]
    
    async def _crawl_naver_finance(self, limit: int = 30) -> List[Dict]:
        """네이버 금융 뉴스"""
        try:
            response = self.fetcher.get(self.sources["naver_finance"])
            soup = BeautifulSoup(response.content, "html.parser")
            
            news_list = []
            items = soup.select(".newsList .articleSubject")[:limit]
            
            for item in items:
                title = item.get_text(strip=True)
                url = "https://finance.naver.com" + item.get("href", "")
                
                # 상세 페이지 크롤링 (간단히)
                detail_resp = self.fetcher.get(url)
                detail_soup = BeautifulSoup(detail_resp.content, "html.parser")
                
                content_elem = detail_soup.select_one(".articleCont")
                content = content_elem.get_text(strip=True)[:500] if content_elem else ""
                
                date_elem = detail_soup.select_one(".article_info .t11")
                published_at = datetime.now().isoformat()  # 실제로는 파싱 필요
                
                news_list.append({
                    "title": title,
                    "content": content,
                    "source": "naver_finance",
                    "published_at": published_at,
                    "url": url
                })
            
            return news_list
        
        except Exception as e:
            logger.error(f"네이버 금융 크롤링 실패: {e}")
            return []
    
    async def _crawl_hankyung(self, limit: int = 30) -> List[Dict]:
        """한국경제 뉴스"""
        # TODO: 실제 구현 (구조 분석 필요)
        return []
    
    async def _crawl_mk(self, limit: int = 30) -> List[Dict]:
        """매일경제 뉴스"""
        # TODO: 실제 구현
        return []
    
    def extract_stock_mentions(self, text: str) -> List[str]:
        """
        텍스트에서 종목명 추출
        
        예: "삼성전자와 SK하이닉스가..." → ["삼성전자", "SK하이닉스"]
        """
        # 간단한 패턴 (실제로는 종목 DB와 매칭 필요)
        common_stocks = [
            "삼성전자", "SK하이닉스", "네이버", "카카오", "LG에너지솔루션",
            "현대차", "기아", "POSCO", "삼성바이오로직스", "셀트리온",
            "삼성SDI", "LG화학", "현대모비스", "KB금융", "신한지주"
        ]
        
        mentions = []
        for stock in common_stocks:
            if stock in text:
                mentions.append(stock)
        
        return mentions


class SentimentAnalyzer:
    """뉴스 감성 분석"""
    
    def __init__(self):
        self.model = "gpt-4-turbo-preview"
    
    async def analyze_news_sentiment(self, news_item: Dict) -> Dict:
        """
        뉴스 감성 분석
        
        Returns:
            {
                "sentiment": "positive" | "neutral" | "negative",
                "score": 0.8,  # -1.0 (매우 부정) ~ +1.0 (매우 긍정)
                "confidence": 0.9,
                "key_points": ["반도체 수요 증가", "실적 개선 전망"]
            }
        """
        try:
            prompt = f"""다음 증권 뉴스의 감성을 분석해주세요.

제목: {news_item['title']}
내용: {news_item['content'][:300]}

JSON 형식으로 응답:
{{
  "sentiment": "positive" | "neutral" | "negative",
  "score": -1.0 ~ +1.0 사이 숫자,
  "confidence": 0.0 ~ 1.0 사이 숫자,
  "key_points": ["핵심 포인트 1", "핵심 포인트 2"]
}}"""
            
            response = client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "system", "content": "당신은 증권 뉴스 감성 분석 전문가입니다."},
                    {"role": "user", "content": prompt}
                ],
                temperature=0.2,
                response_format={"type": "json_object"}
            )
            
            result = json.loads(response.choices[0].message.content)
            # ★§178★ 분석이 실제로 됐음을 명시한다. 아래 실패 경로와 구분되어야 한다.
            result["analyzed"] = True
            return result
        
        except Exception as e:
            logger.error(f"감성 분석 실패: {e}")
            # ★§178 — 실패를 '중립'으로 위장하지 않는다★
            # 종전에는 실패해도 {neutral, 0.0} 을 돌려줘서, 집계부가 이를 정상 분석 결과와
            # 똑같이 세었다. 그 결과 분석이 전부 실패해도 "뉴스 N건 분석 = 중립" 처럼 보였다.
            # analyzed=False 를 붙여 집계에서 제외할 수 있게 한다(기존 키는 하위호환 위해 유지).
            return {
                "sentiment": "neutral",
                "score": 0.0,
                "confidence": 0.0,
                "key_points": [],
                "analyzed": False,
                "error": f"{type(e).__name__}: {e}"[:200],
            }
    
    async def batch_analyze(self, news_list: List[Dict]) -> List[Dict]:
        """뉴스 일괄 감성 분석"""
        tasks = [self.analyze_news_sentiment(news) for news in news_list]
        results = await asyncio.gather(*tasks)
        
        # 원본 뉴스에 감성 결과 추가
        for news, sentiment in zip(news_list, results):
            news["sentiment"] = sentiment
        
        return news_list


class StockSentimentAggregator:
    """종목별 감성 점수 집계"""
    
    def __init__(self):
        self.crawler = Newscrawler()
        self.analyzer = SentimentAnalyzer()
    
    async def get_stock_sentiment_score(
        self, 
        stock_name: str, 
        hours: int = 24
    ) -> Dict:
        """
        특정 종목의 감성 점수 집계
        
        Returns:
            {
                "stock_name": "삼성전자",
                "overall_score": 0.65,  # -1.0 ~ +1.0
                "sentiment_distribution": {"positive": 12, "neutral": 5, "negative": 2},
                "total_news": 19,
                "latest_news": [...]
            }
        """
        # 최근 뉴스 수집
        all_news = await self.crawler.crawl_latest_news(hours=hours, limit=100)
        
        # 종목 관련 뉴스 필터링
        stock_news = [
            news for news in all_news
            if stock_name in news["title"] or stock_name in news["content"]
        ]
        
        if not stock_news:
            # 관련 뉴스가 없으면 '중립(0.0)' 이 아니라 '데이터 없음(None)' 이다.
            return {
                "stock_name": stock_name,
                "overall_score": None,
                "sentiment_distribution": {"positive": 0, "neutral": 0, "negative": 0},
                "total_news": 0,
                "collected_news": 0,
                "failed_count": 0,
                "note": "해당 종목 관련 뉴스를 찾지 못했습니다.",
                "latest_news": []
            }
        
        # 감성 분석
        analyzed = await self.analyzer.batch_analyze(stock_news)
        
        # 집계 — ★분석에 실패한 뉴스는 점수에 넣지 않는다(§178)★
        sentiment_counts = {"positive": 0, "neutral": 0, "negative": 0}
        total_score = 0.0
        ok_count = 0
        failed_count = 0

        for news in analyzed:
            sent = news["sentiment"]
            if sent.get("analyzed") is False:
                failed_count += 1
                continue
            sentiment_counts[sent["sentiment"]] += 1
            total_score += sent["score"]
            ok_count += 1

        # 분석된 건이 하나도 없으면 점수를 만들어내지 않고 None 을 준다.
        # (종전에는 전부 실패해도 0.0 을 돌려줘 '중립'으로 읽혔다.)
        overall_score = round(total_score / ok_count, 2) if ok_count else None

        return {
            "stock_name": stock_name,
            "overall_score": overall_score,
            "sentiment_distribution": sentiment_counts,
            "total_news": ok_count,          # 실제로 분석에 성공한 건수
            "collected_news": len(analyzed),  # 수집된 건수(실패 포함)
            "failed_count": failed_count,
            "note": (
                "감성 분석에 모두 실패해 점수를 산출할 수 없습니다."
                if ok_count == 0 and failed_count > 0 else None
            ),
            "latest_news": analyzed[:5]  # 최근 5개만
        }
    
    async def get_market_sentiment_heatmap(self) -> Dict:
        """
        주요 종목 감성 히트맵
        
        Returns:
            {
                "updated_at": "2026-05-25 15:30",
                "stocks": [
                    {"name": "삼성전자", "score": 0.8, "rank": 1},
                    {"name": "SK하이닉스", "score": 0.6, "rank": 2},
                    ...
                ]
            }
        """
        # 주요 종목 리스트
        major_stocks = [
            "삼성전자", "SK하이닉스", "네이버", "카카오", "LG에너지솔루션",
            "현대차", "기아", "POSCO", "삼성바이오로직스", "셀트리온"
        ]
        
        # 병렬 분석
        tasks = [self.get_stock_sentiment_score(stock, hours=24) for stock in major_stocks]
        results = await asyncio.gather(*tasks)
        
        # 점수 순 정렬
        sorted_stocks = sorted(results, key=lambda x: x["overall_score"], reverse=True)
        
        for rank, stock in enumerate(sorted_stocks, start=1):
            stock["rank"] = rank
        
        return {
            "updated_at": datetime.now().isoformat(),
            "stocks": sorted_stocks
        }


# FastAPI 엔드포인트 예시
"""
from fastapi import APIRouter
from app.services.news_sentiment import StockSentimentAggregator

router = APIRouter(prefix="/sentiment", tags=["News Sentiment"])

@router.get("/stock/{stock_name}")
async def get_stock_sentiment(stock_name: str):
    aggregator = StockSentimentAggregator()
    result = await aggregator.get_stock_sentiment_score(stock_name, hours=24)
    return result

@router.get("/heatmap")
async def get_sentiment_heatmap():
    aggregator = StockSentimentAggregator()
    result = await aggregator.get_market_sentiment_heatmap()
    return result
"""
