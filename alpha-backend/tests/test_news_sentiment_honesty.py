"""뉴스 감성 집계의 §178 정직성 테스트 (2026-08-19).

지키려는 계약:
  1. GPT 분석이 실패한 뉴스는 점수 집계에서 **제외**한다.
  2. 분석 성공이 0건이면 `overall_score` 는 0.0(중립처럼 보임)이 아니라 **None** 이고,
     사유(`note`)를 함께 준다. 실패를 '중립'으로 위장하지 않는다.
  3. 관련 뉴스가 아예 없을 때도 마찬가지로 None + 사유.

※ 이 모듈은 현재 `scrapling` 의존성이 설치돼 있지 않아 import 되지 않고, main.py 에도
   등록되어 있지 않다(= 동작하지 않는 코드). 따라서 이 테스트는 **의존성이 갖춰지면**
   자동으로 돌아 회귀를 막는 용도이며, 그전까지는 정직하게 skip 된다(통과 위장 아님).
"""
import pytest

pytest.importorskip(
    "scrapling",
    reason="news_sentiment 모듈은 scrapling 미설치로 import 불가 — 의존성 도입 시 이 테스트가 활성화된다",
)

import asyncio  # noqa: E402

from app.services.news_sentiment import StockSentimentAggregator  # noqa: E402


def _news(title: str, analyzed: bool, score: float = 0.0, sentiment: str = "neutral"):
    return {
        "title": title,
        "content": title,
        "sentiment": {
            "sentiment": sentiment,
            "score": score,
            "confidence": 0.9 if analyzed else 0.0,
            "key_points": [],
            **({} if analyzed else {"analyzed": False, "error": "stub"}),
            **({"analyzed": True} if analyzed else {}),
        },
    }


def _run(agg, stock="삼성전자"):
    return asyncio.get_event_loop().run_until_complete(agg.get_stock_sentiment_score(stock))


def _patch(agg, crawled, analyzed_result):
    async def _crawl(hours=24, limit=100):
        return crawled

    async def _batch(news_list):
        return analyzed_result

    agg.crawler.crawl_latest_news = _crawl
    agg.analyzer.batch_analyze = _batch


def test_all_analysis_failed_returns_none_not_neutral():
    """전부 실패하면 0.0(중립)이 아니라 None + 사유."""
    agg = StockSentimentAggregator()
    raw = [{"title": "삼성전자 뉴스", "content": "삼성전자"} for _ in range(3)]
    _patch(agg, raw, [_news("삼성전자 뉴스", analyzed=False) for _ in range(3)])

    out = _run(agg)
    assert out["overall_score"] is None
    assert out["total_news"] == 0        # 성공 건수
    assert out["failed_count"] == 3
    assert out["note"]


def test_failed_items_excluded_from_score():
    """실패분은 평균에서 빠진다 — 성공분만으로 계산."""
    agg = StockSentimentAggregator()
    raw = [{"title": "삼성전자", "content": "삼성전자"} for _ in range(3)]
    _patch(agg, raw, [
        _news("삼성전자", analyzed=True, score=1.0, sentiment="positive"),
        _news("삼성전자", analyzed=True, score=0.0, sentiment="neutral"),
        _news("삼성전자", analyzed=False),
    ])

    out = _run(agg)
    assert out["overall_score"] == 0.5   # (1.0 + 0.0) / 2 — 실패분 제외
    assert out["total_news"] == 2
    assert out["failed_count"] == 1


def test_no_related_news_is_honest():
    """관련 뉴스가 없으면 점수를 만들지 않는다."""
    agg = StockSentimentAggregator()
    _patch(agg, [], [])

    out = _run(agg)
    assert out["overall_score"] is None
    assert out["total_news"] == 0
    assert out["note"]
