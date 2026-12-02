"""
멀티 에이전트 트레이딩 분석 엔진 — 알파시스템

TauricResearch/TradingAgents 아키텍처 기반.
4개 분석가 병렬 실행 → 강세/약세 토론 → 최종 결정 → 리스크 평가.

★§178★ 이 모듈은 **전부 난수 위에서 돌고 있었다.** 재무지표는 하드코딩 값에
난수를 곱했고, 감성 분석은 게시글 수·긍정비율을 지어냈으며, 뉴스 분석은
문구 풀에서 뽑은 **실재하지 않는 헤드라인**을 실종목 호재/악재로 제시했다.
현재가·목표가·손절가도 `eps * per * 난수` 였다.

지금은:
  · 기술적 분석만 FDR 일봉 실데이터로 수행한다.
  · 재무/감성/뉴스는 `available=False` + 사유로 반환하고 집계에서 제외한다.
  · 목표가·손절가는 산출하지 않는다(특정 가격 제시 = 투자자문).
"""

import asyncio
import logging
import math
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.services.price_history import real_closes_sync, real_quote_sync

logger = logging.getLogger(__name__)

# ── 종목 메타 (종목명·섹터·시가총액 참고용) ────────────────────────────────────
#   ★per/pbr/roe/eps 는 옛 하드코딩 잔재다 — 분석에 쓰지 말 것(재무 미연동).

STOCK_META: Dict[str, Dict[str, Any]] = {
    "005930": {
        "name": "삼성전자",
        "sector": "반도체",
        "per": 12.3, "pbr": 1.4, "roe": 11.8, "eps": 6050,
        "market_cap": 450_000_000_000_000,  # 450조
    },
    "000660": {
        "name": "SK하이닉스",
        "sector": "반도체",
        "per": 9.8, "pbr": 1.7, "roe": 17.5, "eps": 8920,
        "market_cap": 120_000_000_000_000,
    },
    "035420": {
        "name": "NAVER",
        "sector": "인터넷",
        "per": 22.1, "pbr": 2.1, "roe": 9.6, "eps": 7430,
        "market_cap": 32_000_000_000_000,
    },
    "035720": {
        "name": "카카오",
        "sector": "인터넷",
        "per": 35.6, "pbr": 1.8, "roe": 5.1, "eps": 1230,
        "market_cap": 18_000_000_000_000,
    },
    "005490": {
        "name": "POSCO홀딩스",
        "sector": "철강",
        "per": 7.2, "pbr": 0.6, "roe": 8.3, "eps": 14500,
        "market_cap": 23_000_000_000_000,
    },
}

_DEFAULT_META = {
    "name": "알 수 없음",
    "sector": "기타",
    "per": 15.0, "pbr": 1.2, "roe": 10.0, "eps": 3000,
    "market_cap": 10_000_000_000_000,
}


def _get_meta(code: str) -> Dict[str, Any]:
    return STOCK_META.get(code, _DEFAULT_META)


def _seed(code: str) -> int:
    """종목코드로 결정적 랜덤 시드 생성"""
    return sum(ord(c) for c in code) % 1000


# ══════════════════════════════════════════════════════════════════════════════
# 4개 전문가 분석가
# ══════════════════════════════════════════════════════════════════════════════

def _unavailable(type_: str, label: str, reason: str) -> Dict[str, Any]:
    """실데이터 없음 — 분석가 결과를 '미연동'으로 반환한다.

    ★§178★ `available=False` 인 결과는 토론·최종판정 집계에서 **제외**된다.
    50점 같은 중립값으로 채우면 '없는 분석'이 결과에 영향을 주게 되므로
    `signal`/`score` 는 None 이다.
    """
    return {
        "type": type_,
        "label": label,
        "available": False,
        "reason": reason,
        "signal": None,
        "score": None,
        "data": {},
        "summary": f"{reason} — 분석에 반영하지 않았습니다.",
        "reasoning": reason,
    }


async def fundamental_analyst(code: str) -> Dict[str, Any]:
    """재무 데이터 분석(PER/PBR/ROE/EPS) — **미연동**.

    ★§178★ 과거엔 `STOCK_META` 하드코딩 값에 `rng.uniform(0.9, 1.1)` 을 곱해
    PER·PBR·ROE·EPS 를 만들어내고, 그 위에서 "PER 12.3배로 저평가 구간 진입"
    같은 해설까지 생성했다. 실제 재무제표 연동(DART·증권사 재무 API)이 없으면
    재무 분석은 불가능하다 — 숫자를 지어내는 대신 없다고 말한다.
    """
    await asyncio.sleep(0)  # 비동기 호환
    return _unavailable(
        "fundamental",
        "📊 펀더멘털 분석",
        "재무제표 데이터 미연동 (DART·증권사 재무 API 연동 필요)",
    )


async def sentiment_analyst(code: str) -> Dict[str, Any]:
    """커뮤니티/SNS 감성 분석 — **미연동**.

    ★§178★ 과거엔 `rng.randint(800, 8000)` 으로 게시글 수를, `rng.gauss` 로
    긍정 비율을 만들어 "커뮤니티 게시글 3,241건 분석 — 긍정 62%" 라고
    **분석한 적 없는 통계**를 서술했다.
    """
    await asyncio.sleep(0)
    return _unavailable(
        "sentiment",
        "💬 감성 분석",
        "커뮤니티·SNS 텍스트 수집 미연동",
    )


async def news_analyst(code: str) -> Dict[str, Any]:
    """뉴스 분석 — **미연동**.

    ★§178★ 과거엔 사전 정의된 문구 풀에서 `rng.choices` 로 골라
    **실재하지 않는 뉴스 헤드라인**을 실종목(삼성전자 등)의 호재/악재로
    제시했다. 이는 단순 목업을 넘어 허위 정보에 해당한다 — 즉시 제거했고
    실제 뉴스 API(구글 뉴스 RSS·네이버 뉴스) 연동 전까지 되살리지 말 것.
    """
    await asyncio.sleep(0)
    return _unavailable(
        "news",
        "📰 뉴스 분석",
        "뉴스 수집 미연동 (뉴스 API 연동 필요)",
    )


async def technical_analyst(code: str) -> Dict[str, Any]:
    """기술적 분석 — 6시그널 앙상블. **FDR 일봉 실데이터만 사용.**

    ★§178★ 과거엔 `eps * 10` 을 시작값으로 `rng.gauss(0, 0.012)` 난수 워크를 돌려
    60일치 가짜 주가를 만들고 거기에 6시그널을 태웠다. 게다가 예외 시 폴백은
    `rng.randint(2, 6)` 로 득표수를 뽑고 "MACD 골든크로스 + RSI 상승 추세 확인"
    이라는 **근거 문장까지 고정 출력**했다. 이제 실데이터가 없으면 미연동으로
    반환한다.
    """
    closes = await asyncio.to_thread(real_closes_sync, code)
    if not closes:
        return _unavailable(
            "technical",
            "📈 기술적 분석 (6시그널)",
            f"{code} 일봉 실데이터 조회 실패",
        )

    try:
        from app.ai.stock_recommender import AIStockRecommender

        result = AIStockRecommender().recommend(code, closes)
    except Exception as exc:
        # 난수 폴백 금지 — 계산 자체가 실패하면 '분석 없음'이다.
        logger.warning("technical_analyst 계산 실패 %s: %s", code, exc)
        return _unavailable(
            "technical", "📈 기술적 분석 (6시그널)", f"기술적 지표 계산 실패: {exc}"
        )

    signal_map = {"BUY": "BULLISH", "SELL": "BEARISH", "HOLD": "NEUTRAL"}
    return {
        "type": "technical",
        "label": "📈 기술적 분석 (6시그널)",
        "available": True,
        "signal": signal_map.get(result.get("action", "HOLD"), "NEUTRAL"),
        "score": round(result.get("confidence", 0.5) * 100, 1),
        "data": {
            "action": result.get("action"),
            "confidence": result.get("confidence"),
            "vote_count": result.get("vote_count"),
            "signals": result.get("signals", []),
            "closes_used": len(closes),
        },
        "summary": (
            f"6시그널 {result.get('vote_count', 0)}/6 강세 — "
            # ★앙상블이 준 값은 «동의율» 이다(`ensemble_signal.EnsembleResult`)★
            #   여섯 신호 중 같은 편에 선 비율이지 「맞을 확률」이 아니다.
            f"{result.get('action', 'HOLD')} (동의율 {result.get('confidence', 0):.0%})"
        ),
        "reasoning": result.get("reasoning", "기술적 지표 분석 완료"),
    }


# ══════════════════════════════════════════════════════════════════════════════
# 강세/약세 토론
# ══════════════════════════════════════════════════════════════════════════════

async def bull_bear_debate(analyses: List[Dict[str, Any]], code: str = "") -> Dict[str, Any]:
    """
    강세(Bull) / 약세(Bear) 리서처 토론.
    LLM 연동 시 ClawRouter 무료 모델 사용, 없으면 규칙 기반 Mock.
    """
    await asyncio.sleep(0)
    meta = _get_meta(code)

    # ★§178★ 미연동 분석가(available=False)는 집계에서 제외한다. 중립 50점으로
    #   채우면 '수행되지 않은 분석'이 결론에 영향을 주게 된다.
    usable = [a for a in analyses if a.get("available") and a.get("score") is not None]
    bullish_count = sum(1 for a in usable if a.get("signal") == "BULLISH")
    bearish_count = sum(1 for a in usable if a.get("signal") == "BEARISH")
    avg_score = (
        sum(a["score"] for a in usable) / len(usable) if usable else None
    )

    # 각 분석 유형별 요약 추출
    analysis_map = {a["type"]: a for a in analyses}
    fund = analysis_map.get("fundamental", {})
    senti = analysis_map.get("sentiment", {})
    news = analysis_map.get("news", {})
    tech = analysis_map.get("technical", {})

    # Bull 논거 구성
    bull_args = []
    if fund.get("signal") == "BULLISH":
        bull_args.append(f"밸류에이션 매력: {fund.get('summary', '')}")
    if senti.get("signal") == "BULLISH":
        bull_args.append(f"긍정적 투자 심리: {senti.get('data', {}).get('positive_ratio', 0):.0%} 긍정")
    if news.get("signal") == "BULLISH":
        good = news.get("data", {}).get("good_headlines", [])
        if good:
            bull_args.append(f"호재 뉴스: {good[0]}")
    if tech.get("signal") == "BULLISH":
        bull_args.append(f"기술적 모멘텀: {tech.get('summary', '')}")
    if not bull_args:
        # ★§178★ 과거엔 "현재 가격은 매수 적기" 같은 **근거 없는 매수 권유**를
        #   기본 논거로 채워 넣었다. 논거가 없으면 없다고 쓴다.
        bull_args = ["집계된 강세 신호 없음"]

    # Bear 논거 구성
    bear_args = []
    if fund.get("signal") == "BEARISH":
        bear_args.append(f"고평가 우려: {fund.get('summary', '')}")
    if senti.get("signal") == "BEARISH":
        bear_args.append(f"부정적 시장 심리: {senti.get('data', {}).get('negative_ratio', 0):.0%} 부정")
    if news.get("signal") == "BEARISH":
        bad = news.get("data", {}).get("bad_headlines", [])
        if bad:
            bear_args.append(f"악재 뉴스: {bad[0]}")
    if tech.get("signal") == "BEARISH":
        bear_args.append(f"기술적 약세 신호: {tech.get('summary', '')}")
    if not bear_args:
        bear_args = ["집계된 약세 신호 없음"]

    # 토론 결론 — 반영 가능한 분석이 하나도 없으면 결론을 내지 않는다.
    if avg_score is None:
        return {
            "bull": {"label": "🐂 강세 리서처", "arguments": bull_args, "summary": "판단 불가"},
            "bear": {"label": "🐻 약세 리서처", "arguments": bear_args, "summary": "판단 불가"},
            "debate_result": "UNAVAILABLE",
            "bullish_count": 0,
            "bearish_count": 0,
            "usable_count": 0,
            "avg_analysis_score": None,
            "conclusion": "반영 가능한 분석이 없습니다 — 판단을 생성하지 않았습니다.",
        }

    bull_wins = bullish_count > bearish_count or avg_score > 55
    debate_conclusion = "BULL_WIN" if bull_wins else ("BEAR_WIN" if bearish_count > bullish_count else "DRAW")

    return {
        "bull": {
            "label": "🐂 강세 리서처",
            "arguments": bull_args,
            "summary": " ".join(bull_args[:2]),
        },
        "bear": {
            "label": "🐻 약세 리서처",
            "arguments": bear_args,
            "summary": " ".join(bear_args[:2]),
        },
        "debate_result": debate_conclusion,
        "bullish_count": bullish_count,
        "bearish_count": bearish_count,
        # ★분모는 '4'가 아니라 실제 반영된 분석 수★ — 미연동 분석가를 세면
        #   수행되지 않은 분석까지 근거인 것처럼 보인다.
        "usable_count": len(usable),
        "avg_analysis_score": round(avg_score, 1),
        "conclusion": (
            f"반영된 분석 {len(usable)}개 중 강세 {bullish_count}개 / 약세 {bearish_count}개 → "
            f"{'강세 우위' if bull_wins else '약세 우위' if bearish_count > bullish_count else '균형'}"
        ),
    }


# ══════════════════════════════════════════════════════════════════════════════
# 트레이더 최종 결정
# ══════════════════════════════════════════════════════════════════════════════

async def trader_decision(debate: Dict[str, Any], analyses: List[Dict[str, Any]], code: str = "") -> Dict[str, Any]:
    """
    토론 결과 + 분석을 종합하여 BUY/SELL/HOLD 판정.

    ★§178 + 컴플라이언스★ 과거엔
      · `current_price = eps * per * rng.uniform(0.95, 1.05)` — 시세를 조회하지도
        않고 **재무 하드코딩값의 곱**으로 '현재가'를 만들어냈다.
      · `target_price = current_price * (1 + rng.uniform(0.07, 0.15))`,
        `stop_loss = ...` — 그 가짜 현재가에 난수 배수를 곱해 **목표가·손절가**를
        제시했다. 상승여력 %까지 붙었다.
    현재가는 FDR 실시세로 대체했고, **목표가·손절가는 산출하지 않는다** —
    특정 가격을 제시하는 것은 투자자문에 해당해 컴플라이언스 원칙에 어긋난다.
    """
    result = debate.get("debate_result", "DRAW")
    avg_score = debate.get("avg_analysis_score")
    bullish = debate.get("bullish_count", 0)
    bearish = debate.get("bearish_count", 0)

    if avg_score is None:
        return {
            "action": "UNAVAILABLE",
            "confidence": None,
            "current_price": None,
            "reasoning": "반영 가능한 분석이 없어 판정을 생성하지 않았습니다.",
            "decided_at": datetime.now(timezone.utc).isoformat(),
        }

    # 행동 결정
    if result == "BULL_WIN" and bullish >= 3:
        action = "BUY"
        confidence = min(0.95, 0.60 + avg_score / 200)
    elif result == "BEAR_WIN" and bearish >= 3:
        action = "SELL"
        confidence = min(0.95, 0.60 + (100 - avg_score) / 200)
    elif avg_score >= 65:
        action = "BUY"
        confidence = min(0.90, 0.55 + avg_score / 250)
    elif avg_score <= 35:
        action = "SELL"
        confidence = min(0.90, 0.55 + (100 - avg_score) / 250)
    else:
        action = "HOLD"
        confidence = 0.45

    # 현재가 — 실시세만. 없으면 None(추정치로 채우지 않는다).
    quote = await asyncio.to_thread(real_quote_sync, code)
    current_price = int(quote["price"]) if quote else None

    usable_n = debate.get("usable_count", 0)
    reasoning_parts = [f"반영된 분석 {usable_n}개: 강세 {bullish} / 약세 {bearish}"]
    for a in analyses:
        if a.get("available") and a.get("score") is not None:
            reasoning_parts.append(
                f"{a.get('label', '')}: {a.get('signal', '')} ({a['score']:.0f}점)"
            )
        else:
            reasoning_parts.append(f"{a.get('label', '')}: 미연동 — {a.get('reason', '')}")
    reasoning_parts.append(debate.get("conclusion", ""))

    return {
        "action": action,
        "confidence": round(confidence, 3),
        "current_price": current_price,
        "price_available": current_price is not None,
        # target_price / stop_loss 는 의도적으로 제공하지 않는다(투자자문 회피).
        "reasoning": "\n".join(reasoning_parts),
        "decided_at": datetime.now(timezone.utc).isoformat(),
    }


# ══════════════════════════════════════════════════════════════════════════════
# 리스크 평가
# ══════════════════════════════════════════════════════════════════════════════

async def risk_assessment(decision: Dict[str, Any], code: str, analyses: List[Dict[str, Any]]) -> Dict[str, Any]:
    """리스크 평가: low / medium / high.

    ★§178★ 과거엔 `volatility = rng.uniform(1.5, 4.5)`, `beta = rng.uniform(0.7, 1.8)`
    로 **난수 위험지표**를 만들어 리스크 점수를 계산하고, "높은 변동성 (3.8%)" 처럼
    측정한 적 없는 수치를 근거로 제시했다. 변동성은 실종가로 계산하고, 베타는
    지수 대비 회귀가 필요해 미연동으로 남긴다(점수에도 반영하지 않는다).

    컴플라이언스: '포지션 크기 축소 권장'·`max_position_pct` 같은 **투자 조언**은
    제공하지 않는다.
    """
    meta = _get_meta(code)

    confidence = decision.get("confidence")
    usable = [a for a in analyses if a.get("available") and a.get("score") is not None]
    action = decision.get("action", "HOLD")

    if not usable or confidence is None:
        return {
            "available": False,
            "reason": "반영 가능한 분석이 없어 리스크를 평가하지 않았습니다.",
            "risk_level": None,
            "risk_label": None,
            "risk_score": None,
            "description": None,
            "factors": [],
            "volatility_20d": None,
            "beta": None,
            "beta_reason": "베타 미연동 (지수 대비 회귀 필요)",
        }

    avg_score = sum(a["score"] for a in usable) / len(usable)

    # 20일 변동성 — 실종가에서 계산(일간 수익률 표준편차 %). 없으면 None.
    closes = await asyncio.to_thread(real_closes_sync, code)
    volatility: Optional[float] = None
    if closes and len(closes) >= 21:
        window = closes[-21:]
        rets = [
            (window[i] / window[i - 1] - 1.0)
            for i in range(1, len(window))
            if window[i - 1]
        ]
        if len(rets) >= 2:
            mean = sum(rets) / len(rets)
            var = sum((r - mean) ** 2 for r in rets) / (len(rets) - 1)
            volatility = math.sqrt(var) * 100.0

    market_cap = meta.get("market_cap", 10_000_000_000_000)

    # 리스크 점수 — 측정된 항목만 반영한다(베타는 미연동이라 제외).
    risk_score = 50.0
    if volatility is not None:
        risk_score += (volatility - 3) * 10
    risk_score -= (confidence - 0.5) * 20
    risk_score -= (avg_score - 50) * 0.2
    if market_cap < 5_000_000_000_000:
        risk_score += 10
    if action == "HOLD":
        risk_score -= 5

    risk_score = max(0, min(100, risk_score))

    if risk_score < 35:
        level, label = "low", "낮음"
        description = "관측된 변동성이 낮은 구간입니다."
    elif risk_score < 65:
        level, label = "medium", "중간"
        description = "통상적인 수준의 시장 변동성이 관측됩니다."
    else:
        level, label = "high", "높음"
        description = "변동성이 큰 구간입니다. 손실 위험이 높습니다."

    risk_factors = []
    if volatility is not None and volatility > 3.5:
        risk_factors.append(f"높은 변동성 ({volatility:.1f}%)")
    if market_cap < 5_000_000_000_000:
        risk_factors.append("소형주 유동성 리스크")
    if volatility is None:
        risk_factors.append("변동성 산출 불가 (일봉 실데이터 없음)")
    if not risk_factors:
        risk_factors.append("특이 리스크 관측되지 않음")

    return {
        "available": True,
        "risk_level": level,
        "risk_label": label,
        "risk_score": round(risk_score, 1),
        "description": description,
        "factors": risk_factors,
        "volatility_20d": round(volatility, 2) if volatility is not None else None,
        "beta": None,
        "beta_reason": "베타 미연동 (지수 대비 회귀 필요)",
    }


# ══════════════════════════════════════════════════════════════════════════════
# 메인 파이프라인
# ══════════════════════════════════════════════════════════════════════════════

class MultiAgentAnalyzer:
    """
    멀티 에이전트 트레이딩 분석 엔진.

    사용법:
        analyzer = MultiAgentAnalyzer()
        result = await analyzer.analyze("005930")
    """

    async def analyze(self, code: str) -> Dict[str, Any]:
        """
        전체 파이프라인 실행:
        4개 분석가 병렬 실행 → 강세/약세 토론 → 최종 결정 → 리스크 평가
        """
        started_at = datetime.now()
        meta = _get_meta(code)
        logger.info("MultiAgentAnalyzer.analyze start: %s (%s)", code, meta["name"])

        # ── 1단계: 4개 분석가 병렬 실행 ─────────────────────────────────────
        fundamental_res, sentiment_res, news_res, technical_res = await asyncio.gather(
            fundamental_analyst(code),
            sentiment_analyst(code),
            news_analyst(code),
            technical_analyst(code),
        )

        analyses = [fundamental_res, sentiment_res, news_res, technical_res]

        # ── 2단계: 강세/약세 토론 ────────────────────────────────────────────
        debate = await bull_bear_debate(analyses, code=code)

        # ── 3단계: 최종 결정 ─────────────────────────────────────────────────
        decision = await trader_decision(debate, analyses, code=code)

        # ── 4단계: 리스크 평가 ───────────────────────────────────────────────
        risk = await risk_assessment(decision, code, analyses)

        elapsed_ms = int((datetime.now() - started_at).total_seconds() * 1000)

        return {
            "code": code,
            "name": meta["name"],
            "sector": meta["sector"],
            "analyzed_at": started_at.isoformat(),
            "elapsed_ms": elapsed_ms,
            # 4개 분석가 결과
            "analyses": {
                "fundamental": fundamental_res,
                "sentiment": sentiment_res,
                "news": news_res,
                "technical": technical_res,
            },
            # 토론
            "debate": debate,
            # 어떤 분석이 실제로 반영됐는지 응답에 명시한다(§178).
            "source": "fdr" if technical_res.get("available") else "unavailable",
            "notice": (
                "기술적 지표(FDR 일봉 실데이터)만 반영된 참고 자료입니다. "
                "재무·감성·뉴스 분석은 미연동이며, 목표가·손절가는 제공하지 않습니다. "
                "투자권유·수익보장이 아니며, 투자 판단과 책임은 본인에게 있습니다."
            ),
            # 최종 결정 — target_price/stop_loss 는 제공하지 않는다(투자자문 회피).
            "decision": {
                "action": decision["action"],
                "confidence": decision["confidence"],
                "current_price": decision["current_price"],
                "price_available": decision.get("price_available", False),
                "reasoning": decision["reasoning"],
                "decided_at": decision["decided_at"],
            },
            # 리스크
            "risk": risk,
            # 요약 (모바일 카드용)
            "summary": _build_summary(code, meta, analyses, debate, decision, risk),
        }

    # ── 모듈 레벨 함수 래퍼 (테스트 편의) ─────────────────────────────────────
    fundamental_analyst = staticmethod(fundamental_analyst)
    sentiment_analyst = staticmethod(sentiment_analyst)
    news_analyst = staticmethod(news_analyst)
    technical_analyst = staticmethod(technical_analyst)
    bull_bear_debate = staticmethod(bull_bear_debate)
    trader_decision = staticmethod(trader_decision)
    risk_assessment = staticmethod(risk_assessment)


def _build_summary(code, meta, analyses, debate, decision, risk) -> Dict[str, Any]:
    """모바일 카드용 요약 데이터.

    ★§178★ 과거 `price_summary` 는 "현재 74,400원 → 목표 82,300원 (+10.6%)" 처럼
    **난수로 만든 현재가와 목표가**를 표시했다. 이제 현재가만, 그것도 실시세가
    있을 때만 쓴다. `signal_summary` 분모도 '4'가 아니라 실제 반영된 분석 수다.
    """
    action_emoji = {"BUY": "🟢", "SELL": "🔴", "HOLD": "🟡"}.get(decision["action"], "⚪")
    risk_emoji = {"low": "🟢", "medium": "🟡", "high": "🔴"}.get(risk.get("risk_level"), "⚪")

    conf = decision.get("confidence")
    usable_n = debate.get("usable_count", 0)
    price = decision.get("current_price")

    return {
        "action_text": f"{action_emoji} {decision['action']}",
        "confidence_pct": f"{conf:.0%}" if conf is not None else "산출 불가",
        "risk_text": (
            f"{risk_emoji} 리스크 {risk['risk_label']}"
            if risk.get("available") else "⚪ 리스크 평가 불가"
        ),
        "signal_summary": (
            f"반영 분석 {usable_n}개 — 강세 {debate.get('bullish_count', 0)} · "
            f"약세 {debate.get('bearish_count', 0)}"
        ),
        "price_summary": (
            f"현재 {price:,}원" if price is not None else "현재가 조회 불가"
        ),
    }
