"""ai_stock_analysis.py — 종목 종합 AI 서술 분석 라우터 (신규, AI백엔드 트랙 소유)
================================================================================
종목 하나에 대해 기술적·기본적(재무)·호가를 종합한 ★서술형 분석★을 반환한다.

★ 법적 고지: 서술형 분석만 제공한다. 일임/자문/수익보장/매수추천이 아니다.
  모든 응답에 disclaimer("투자 참고용이며 매수추천·투자자문이 아닙니다")를 포함한다.
  실데이터 없으면 각 섹션은 정직하게 '빈 상태'(가짜 생성 금지, §178).
  AI(anthropic 키) 미연동이면 규칙기반 요약 + source='rule'("AI 미연동").

엔드포인트:
  - POST /api/ai/stock-analysis   body: {code, asset_class?}
  - GET  /api/ai/stock-analysis/{code}?asset_class=stock|coin
인증: get_current_user (기존 패턴). 서비스에서 120초 캐시로 과호출 방지.
"""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.api.deps import get_current_user
from app.models.models import User
from app.ai import stock_analysis_ai

router = APIRouter(prefix="/api/ai", tags=["AI-종목분석"])


class StockAnalysisRequest(BaseModel):
    code: str
    # 'stock' | 'coin' | 'crypto'(국내 원화) | 'spot' | 'futures'(글로벌 USDT).
    # 미지정 시 코드로 추론. ★프런트는 이 값을 `asset` 이라는 이름으로도 보낸다★
    # (`backend.ts` 가 오래 그렇게 보내 왔다) — 둘 다 받아야 값이 버려지지 않는다.
    asset_class: Optional[str] = None
    asset: Optional[str] = None
    name: Optional[str] = None
    # 글로벌(USDT) 인스턴스만 싣는다 — ccxt 통일 심볼('BTC/USDT', 'BTC/USDT:USDT')과
    # 거래소 id. 있으면 업비트가 아니라 그 거래소 공개 실데이터를 본다.
    symbol: Optional[str] = None
    exchange: Optional[str] = None
    # 투자 관점(페르소나) 렌즈 id — `stock_analysis_ai.PERSPECTIVES` 참조
    # ('buffett'|'lynch'|'munger'|'livermore'|'soros'|'bogle'|'graham'|'marks').
    # 빈값·미지원 값은 기본 종합 분석으로 접힌다(응답 `perspective`=null 로 정직 표기).
    perspective: Optional[str] = None


@router.post("/stock-analysis", summary="종목 종합 AI 서술 분석 (기술적·재무·호가)")
async def post_stock_analysis(
    req: StockAnalysisRequest,
    current_user: User = Depends(get_current_user),
):
    """종목 실데이터(기술적·재무·호가)를 종합한 서술형 분석.
    매수추천·투자자문 아님. 데이터/AI 없으면 정직 폴백(§178).
    """
    return await stock_analysis_ai.analyze(
        req.code,
        req.asset_class or req.asset,
        current_user,
        symbol=req.symbol,
        exchange=req.exchange,
        perspective=req.perspective,
    )


@router.get("/stock-analysis/{code}", summary="종목 종합 AI 서술 분석 (GET)")
async def get_stock_analysis(
    code: str,
    asset_class: Optional[str] = None,
    symbol: Optional[str] = None,
    exchange: Optional[str] = None,
    perspective: Optional[str] = None,
    current_user: User = Depends(get_current_user),
):
    """POST 와 동일. code 로 조회, asset_class 미지정 시 코드로 추론."""
    return await stock_analysis_ai.analyze(
        code, asset_class, current_user, symbol=symbol, exchange=exchange,
        perspective=perspective,
    )
