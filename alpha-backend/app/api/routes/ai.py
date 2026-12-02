"""
AI API 라우터

엔드포인트:
  GET  /api/ai/recommendations          — 기술적 신호 종목 (FDR 일봉 실데이터)
  GET  /api/ai/scan                     — 실데이터 기술적 신호 스캐너 (코인+주식, 신규)
  GET  /api/ai/report/morning           — 장전 브리핑
  GET  /api/ai/report/closing           — 장 마감 요약
  GET  /api/ai/anomalies                — 이상 감지
  GET  /api/ai/optimization/history     — 최적화 이력
  POST /api/ai/deep-analysis/{code}     — 멀티 에이전트 심층 분석 (신규)
"""

import asyncio
import logging

from typing import List, Optional
from datetime import datetime, timezone

from fastapi import APIRouter, Query, HTTPException

from app.ai.stock_recommender import AIStockRecommender
from app.ai.anomaly_detector import AnomalyDetector
from app.ai.report_generator import ReportGenerator
from app.ai.strategy_optimizer import AIStrategyOptimizer
from app.ai.multi_agent_analyzer import MultiAgentAnalyzer
from app.ai.ensemble_signal import ensemble_engine
from app.ai import signal_scanner
from app.services.price_history import (
    fetch_index_changes,
    fetch_last_index_changes,
    fetch_ohlcv_map,
    real_closes_sync,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/ai", tags=["AI"])

# ── 싱글톤 인스턴스 ─────────────────────────────────────────────────────────────
_recommender = AIStockRecommender()
_detector = AnomalyDetector()
_report_gen = ReportGenerator()
_optimizer = AIStrategyOptimizer()
_multi_agent = MultiAgentAnalyzer()


# ── 실데이터 헬퍼 ─────────────────────────────────────────────────────────────
#   ★§178★ 이 라우터에는 `_mock_price_history()`(random.gauss 난수 워크)와
#   `_mock_volumes()` 가 있었고, 삼성전자 등 **실종목 코드**에 그 가짜 시계열로
#   BUY/SELL·이상감지·앙상블 판정을 붙여 응답했다. 전부 제거했다 — 되살리지 말 것.

def _real_closes_sync(code: str, days: int = 90) -> Optional[List[float]]:
    """FDR 일봉 종가 시계열(실데이터). 실패·부족 시 None.

    ★§178★ 난수/추정치로 대체하지 않는다. 데이터가 없으면 그 종목은 추천 대상에서
    제외한다(signal_scanner._scan_stock_sync 와 동일한 실데이터 규약).

    구현은 `app.services.price_history` 로 이관했다(스케줄러 등 다른 호출부와
    동일한 규약을 공유하기 위함). 이 이름은 호출부·테스트 호환을 위해 유지한다.
    """
    return real_closes_sync(code, days)


DEMO_STOCKS = [
    {"code": "005930", "name": "삼성전자"},
    {"code": "000660", "name": "SK하이닉스"},
    {"code": "035420", "name": "NAVER"},
    {"code": "035720", "name": "카카오"},
    {"code": "005490", "name": "POSCO홀딩스"},
]


# ── /api/ai/recommendations ───────────────────────────────────────────────────

@router.get("/recommendations")
async def get_recommendations(
    stock_codes: Optional[str] = Query(
        None,
        description="콤마 구분 종목코드 (예: 005930,000660). 미입력 시 기본 5개 종목",
    ),
):
    """
    AI 6시그널 앙상블 종목 추천.
    4/6 이상 강세 시그널 → BUY

    ⚠️ 정직 원칙(§178): FinanceDataReader 일봉 **실데이터**만 사용한다.
       과거에는 `_mock_price_history()`(random.gauss 난수 워크)로 만든 가짜 주가에
       BUY/SELL 판정을 내려 클라이언트에 반환했다 — 삼성전자 등 실종목에 난수 기반
       매매신호가 나가던 결함. 이제 실데이터 없는 종목은 `unavailable` 로 제외한다.
       **투자자문·수익보장·일임 아님** — 참고 지표.
    """
    if stock_codes:
        codes = [c.strip() for c in stock_codes.split(",") if c.strip()]
    else:
        codes = [s["code"] for s in DEMO_STOCKS]

    series = await asyncio.gather(
        *[asyncio.to_thread(_real_closes_sync, code) for code in codes]
    )

    stocks: List[dict] = []
    unavailable: List[str] = []
    for code, closes in zip(codes, series):
        if closes:
            stocks.append({"code": code, "prices": closes})
        else:
            unavailable.append(code)

    results = _recommender.recommend_batch(stocks) if stocks else []

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source": "fdr",
        "notice": (
            "FinanceDataReader 일봉 실데이터 기반 참고 지표입니다. "
            "투자권유·수익보장이 아니며, 투자 판단과 책임은 본인에게 있습니다."
        ),
        "total": len(results),
        "buy_count": sum(1 for r in results if r["action"] == "BUY"),
        "sell_count": sum(1 for r in results if r["action"] == "SELL"),
        "hold_count": sum(1 for r in results if r["action"] == "HOLD"),
        "unavailable": unavailable,
        "recommendations": results,
    }


# ── /api/ai/scan — 실데이터 기술적 신호 스캐너 (코인+주식) ─────────────────────

@router.get("/scan")
async def get_ai_scan(
    force: bool = Query(False, description="캐시 무시하고 재스캔 (기본 60초 캐시)"),
):
    """
    실데이터 기술적 신호 스캐너 — "기술적 신호 기반 참고 후보".

    ⚠️ 정직 원칙(§178): 실데이터(업비트 공개 REST · FinanceDataReader)만 사용.
       난수/가짜 없음. **투자자문·수익보장·일임 아님.** 주문/체결 코드 없음(READ-ONLY).

    - 코인: 업비트 KRW 마켓 거래대금 상위 ~20종 일봉
    - 주식: KOSPI/KOSDAQ 유동성 상위 ~30종 일봉(FDR)
    - 지표: RSI(14) · MA5/20 골든크로스 · 거래량 급증 · 단기 모멘텀
      → 매수 매력도 score(0~1), action='BUY'|'WATCH'
    - 상위 ~10 후보 반환. 실데이터 없는 종목은 제외(정직). 결과 60초 캐시.
    """
    try:
        return await signal_scanner.scan(force=force)
    except Exception as exc:
        logger.exception("ai_scan error: %s", exc)
        raise HTTPException(status_code=503, detail="신호 스캐너 데이터 연결 안 됨")


# ── /api/ai/report/morning ────────────────────────────────────────────────────

@router.get("/report/morning")
async def get_morning_report():
    """
    오늘의 장전 브리핑 (기술적 신호 종목 + 근거)

    ⚠️ 정직 원칙(§178): FDR 일봉 **실데이터**만 사용한다. 과거에는
       `_mock_price_history()`(random.gauss)로 만든 가짜 주가에 BUY/SELL 을
       매기고, KOSPI/KOSDAQ 지수 등락률까지 하드코딩 상수(0.35 / 0.18)로
       채워 실제 시장 브리핑처럼 반환했다.
    """
    codes = [s["code"] for s in DEMO_STOCKS]
    ohlcv = await fetch_ohlcv_map(codes)
    unavailable = [c for c in codes if c not in ohlcv]

    if not ohlcv:
        return {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "source": "unavailable",
            "notice": "시세 실데이터를 가져오지 못했습니다 — 추정치로 대체하지 않습니다.",
            "unavailable": unavailable,
            "top_recommendations": [],
            "anomalies": [],
        }

    recommendations = _recommender.recommend_batch(
        [{"code": c, "prices": v["closes"]} for c, v in ohlcv.items()]
    )
    anomalies = _detector.detect_batch(
        [
            {"code": c, "prices": v["closes"], "volumes": v["volumes"]}
            for c, v in ohlcv.items()
        ]
    )

    # ★지수는 이제 실제로 잰다(2026-09-17)★ 스케줄러 장전 브리핑과 **같은 함수**를
    #   쓴다 — 두 곳이 각자 조회하면 앱 화면과 푸시가 다른 지수를 적는다. 장전에는
    #   「오늘 지수」가 없으므로 **직전 거래일 마감**이고, 그 날짜를 `as_of` 로
    #   함께 내보낸다. 못 재면 `None` 이라 예전과 같은 「미연동」이다(§178).
    index_changes = await fetch_last_index_changes()

    briefing = _report_gen.generate_morning_briefing(
        recommendations=recommendations,
        market_data=index_changes,
        anomalies=anomalies,
    )
    briefing["source"] = "fdr"
    briefing["indices_available"] = bool(index_changes)
    briefing["index_as_of"] = (index_changes or {}).get("as_of")
    briefing["kospi_return_pct"] = (index_changes or {}).get("kospi")
    briefing["kosdaq_return_pct"] = (index_changes or {}).get("kosdaq")
    # ★잰 지수만 이름을 부른다★ 코스피만 쟀는데 「KOSPI·KOSDAQ 실데이터」라고
    #   적으면 없는 값까지 잰 것처럼 읽힌다(§178).
    _measured = [n for k, n in (("kospi", "KOSPI"), ("kosdaq", "KOSDAQ"))
                 if (index_changes or {}).get(k) is not None]
    _index_notice = (
        f"지수({'·'.join(_measured)}) 등락률은 {briefing['index_as_of']} 마감 "
        "FinanceDataReader 실데이터입니다."
        if _measured else
        "지수(KOSPI·KOSDAQ) 등락률은 미연동입니다."
    )
    briefing["notice"] = (
        "FinanceDataReader 일봉 실데이터 기반 참고 지표입니다. "
        "투자권유·수익보장이 아니며, 투자 판단과 책임은 본인에게 있습니다. "
        + _index_notice
    )
    briefing["unavailable"] = unavailable
    return briefing


# ── /api/ai/report/closing ────────────────────────────────────────────────────

@router.get("/report/closing")
async def get_closing_report(
    strategy_id: Optional[str] = Query(None, description="전략 ID (최적화 결과 조회용)"),
):
    """
    오늘의 장 마감 요약

    ⚠️ 정직 원칙(§178): 과거에는 포트폴리오 수익률을 `random.gauss(0.5, 1.5)` 로
       뽑고, 수익 종목/손실 종목까지 하드코딩("005930 +2.3%")해서 마치 오늘의
       실제 성과인 것처럼 반환했다. 지수 등락률도 난수였고, "FOMC 의사록 발표"
       같은 내일 일정도 고정 문자열이었다. **계좌 손익 집계가 붙기 전까지
       수치를 만들어내지 않는다.**
    """
    # 최적화 이력 가져오기 (이건 실제 저장된 값)
    optim_result = None
    if strategy_id:
        history = _optimizer.get_history(strategy_id=strategy_id, limit=1)
        if history:
            optim_result = history[0]

    # ★지수는 이제 실제로 잰다(2026-09-17)★ 스케줄러 장 마감 요약과 **같은 함수**를
    #   쓴다 — 두 곳이 각자 조회하면 앱 화면과 텔레그램이 다른 지수를 적는다.
    #   못 재면 `None` 이라 예전과 같은 「미연동」 으로 돌아간다(§178).
    index_changes = await fetch_index_changes()

    report = _report_gen.generate_closing_report(
        portfolio_data=None,
        market_data=index_changes,
        optimization_result=optim_result,
        tomorrow_events=None,
    )
    # 포트폴리오 손익은 여전히 미연동이다 — 0% 는 '손익 없음'으로 읽혀 오해를
    # 부르므로 None 으로 비운다(빈 상태 + 사유). 지수 두 항목은 위에서 잰 값이
    # 그대로 들어가고, 못 잰 항목은 ReportGenerator 가 이미 None 으로 둔다.
    report["portfolio_return_pct"] = None
    report["portfolio_available"] = False
    report["indices_available"] = bool(index_changes)
    report["source"] = "fdr" if index_changes else "unavailable"
    if index_changes:
        report["notice"] = (
            "지수(KOSPI·KOSDAQ) 등락률은 FinanceDataReader 종가 실데이터입니다. "
            "당일 포트폴리오 손익·내일 일정은 아직 연동되지 않았습니다. "
            "추정치로 대체하지 않습니다."
        )
    else:
        report["notice"] = (
            "당일 포트폴리오 손익·지수 등락률·내일 일정은 아직 연동되지 않았습니다. "
            "추정치로 대체하지 않습니다."
        )
    return report


# ── /api/ai/anomalies ─────────────────────────────────────────────────────────

@router.get("/anomalies")
async def get_anomalies(
    stock_codes: Optional[str] = Query(
        None,
        description="콤마 구분 종목코드. 미입력 시 기본 5개 종목",
    ),
    severity: Optional[str] = Query(
        None,
        description="심각도 필터 (HIGH|MEDIUM|LOW)",
    ),
):
    """
    실시간 이상 감지 — 거래량 급증 / 가격 급변 / 연관 동반 움직임

    ⚠️ 정직 원칙(§178): FDR 일봉 **실데이터**만 사용한다. 과거에는
       `_mock_price_history()` + `_mock_volumes()` 난수로 만든 시계열에
       이상 감지를 돌려, 실종목 코드에 '급변 신호'를 붙여 반환했다.
    """
    if stock_codes:
        codes = [c.strip() for c in stock_codes.split(",") if c.strip()]
    else:
        codes = [s["code"] for s in DEMO_STOCKS]

    ohlcv = await fetch_ohlcv_map(codes)
    unavailable = [c for c in codes if c not in ohlcv]

    stocks = [
        {"code": c, "prices": v["closes"], "volumes": v["volumes"]}
        for c, v in ohlcv.items()
    ]

    # 연관 종목 맵
    peer_lookup = {}
    for s in stocks:
        peer_lookup[s["code"]] = [
            p for p in stocks if p["code"] != s["code"]
        ][:3]

    all_anomalies = _detector.detect_batch(stocks, peer_lookup=peer_lookup) if stocks else []

    # 심각도 필터
    if severity:
        all_anomalies = [a for a in all_anomalies if a["severity"] == severity.upper()]

    return {
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "source": "fdr" if stocks else "unavailable",
        "unavailable": unavailable,
        "total_anomalies": len(all_anomalies),
        "high_count": sum(1 for a in all_anomalies if a["severity"] == "HIGH"),
        "medium_count": sum(1 for a in all_anomalies if a["severity"] == "MEDIUM"),
        "anomalies": all_anomalies,
    }


# ── /api/ai/optimization/history ─────────────────────────────────────────────

@router.get("/optimization/history")
async def get_optimization_history(
    strategy_id: Optional[str] = Query(None, description="전략 ID 필터"),
    limit: int = Query(20, ge=1, le=100, description="최대 조회 수"),
):
    """
    AI 전략 최적화 이력 조회
    """
    history = _optimizer.get_history(strategy_id=strategy_id, limit=limit)
    return {
        "total": len(history),
        "strategy_id": strategy_id,
        "history": history,
    }


# ── /api/ai/optimization/run (수동 트리거) ────────────────────────────────────

@router.post("/optimization/run")
async def run_optimization(
    strategy_id: str = Query("default", description="최적화할 전략 ID"),
    stock_code: Optional[str] = Query(
        None, description="백테스트에 쓸 종목코드(6자리). 미입력 시 실행 불가"
    ),
):
    """
    AI 전략 최적화 수동 실행

    ⚠️ 정직 원칙(§178): 백테스트는 **실 가격 데이터가 있어야만** 수행된다.
       과거에는 데이터 없이도 `random.gauss` 로 샤프·승률·수익률을 만들어
       '최적화 결과'로 반환했다. 이제 종목코드로 FDR 일봉을 받아 실제로
       돌리며, 데이터가 없으면 `available: false` + 사유를 반환한다.
    """
    price_data = None
    if stock_code:
        closes = await asyncio.to_thread(real_closes_sync, stock_code, 180, 60)
        if closes:
            price_data = [{"close": c} for c in closes]

    result = _optimizer.optimize(
        strategy_id=strategy_id,
        current_params={
            "drop_rate": 5.0,
            "multiplier": 1.0,
            "max_rounds": 4,
            "target_rate": 5.0,
            "stop_loss": -20.0,
            "hold_ratio": 50.0,
            "split_count": 10,
        },
        price_data=price_data,
    )
    if not result.get("available"):
        result.setdefault(
            "hint", "stock_code 파라미터로 6자리 종목코드를 지정하면 실데이터로 실행됩니다."
        )
    return result


# ── /api/ai/deep-analysis/{code} — 멀티 에이전트 심층 분석 ────────────────────

@router.post("/deep-analysis/{code}")
async def deep_analysis(code: str):
    """
    멀티 에이전트 심층 분석 (TradingAgents 아키텍처).

    - 4개 전문가 분석가 병렬 실행 (펀더멘털 / 감성 / 뉴스 / 기술적)
    - 강세(Bull) / 약세(Bear) 리서처 토론
    - 트레이더 최종 BUY/SELL/HOLD 결정 + 목표가/손절가
    - 리스크 평가 (low/medium/high)

    소요 시간: ~1초 (Mock 데이터 기반, LLM 연동 시 30~60초)
    """
    if not code or not code.strip():
        raise HTTPException(status_code=400, detail="종목코드를 입력하세요.")

    code = code.strip().zfill(6)  # 6자리 패딩

    try:
        result = await _multi_agent.analyze(code)
    except Exception as exc:
        logger.exception("deep_analysis error for %s: %s", code, exc)
        raise HTTPException(status_code=500, detail=f"분석 중 오류 발생: {str(exc)}")

    # 앙상블 시그널 추가 평가 — 실데이터가 없으면 생략한다(난수 주가 금지, §178).
    try:
        prices = await asyncio.to_thread(real_closes_sync, code)
        if not prices:
            raise ValueError(f"{code} 일봉 실데이터 없음 — 앙상블 평가 생략")
        ens = ensemble_engine.evaluate(prices)
        ensemble_data = {
            "vote": ens.final_vote.value,
            "confidence": round(ens.confidence, 3),
            "buy_votes": ens.buy_votes,
            "sell_votes": ens.sell_votes,
            "neutral_votes": ens.neutral_votes,
            "signals": [
                {"name": s.name, "vote": s.vote.value, "strength": round(s.strength, 3), "reason": s.reason}
                for s in ens.signals
            ],
            "summary": ens.summary,
        }
    except Exception:
        ensemble_data = None

    # API 응답 정형화
    decision = result["decision"]
    risk = result["risk"]
    debate = result["debate"]
    analyses = result["analyses"]

    return {
        "ok": True,
        "code": result["code"],
        "name": result["name"],
        "sector": result["sector"],
        "analyzed_at": result["analyzed_at"],
        "elapsed_ms": result["elapsed_ms"],
        # 4개 분석가 결과
        "analyses": [
            analyses["fundamental"],
            analyses["sentiment"],
            analyses["news"],
            analyses["technical"],
        ],
        # 강세/약세 토론
        "debate": {
            "bull": debate["bull"],
            "bear": debate["bear"],
            "conclusion": debate["conclusion"],
            "result": debate["debate_result"],
        },
        # 최종 결정
        "decision": decision["action"],
        "confidence": decision["confidence"],
        "current_price": decision["current_price"],
        "target_price": decision["target_price"],
        "stop_loss": decision["stop_loss"],
        "upside_pct": decision["upside_pct"],
        "downside_pct": decision["downside_pct"],
        "reasoning": decision["reasoning"],
        # 리스크
        "risk_level": risk["risk_level"],
        "risk_label": risk["risk_label"],
        "risk_score": risk["risk_score"],
        "risk_factors": risk["factors"],
        # 모바일 요약 카드
        "summary": result["summary"],
        # 6시그널 앙상블
        "ensemble": ensemble_data,
    }
