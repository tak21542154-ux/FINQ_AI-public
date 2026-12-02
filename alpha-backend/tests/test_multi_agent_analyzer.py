"""
MultiAgentAnalyzer 단위 테스트
tests/test_multi_agent_analyzer.py

★§178 재작성 (2026-08-06)★
이 모듈은 전부 난수 위에서 돌고 있었고, 기존 테스트는 그 난수 동작을 고정하고
있었다(예: `test_price_fields_positive` 는 `eps*per*난수` 로 만든 '현재가'가
0보다 큰지 검사했다 — 값이 어디서 왔는지는 묻지 않았다). 제거된 결함:

  · fundamental — STOCK_META 하드코딩 × rng.uniform → PER/PBR/ROE/EPS 생성
  · sentiment   — rng.randint(800,8000) 게시글 수, rng.gauss 긍정비율
  · news        — 문구 풀에서 rng.choices 로 **실재하지 않는 헤드라인** 생성
  · technical   — eps*10 에서 시작하는 rng.gauss 난수 워크 60일치 주가,
                  예외 시 rng.randint(2,6) 득표 + 고정 근거문("MACD 골든크로스…")
  · trader      — current_price = eps*per*난수, target_price/stop_loss = 난수 배수
  · risk        — volatility/beta 난수, max_position_pct(포지션 조언)

현재 계약: 기술적 분석만 FDR 실데이터로 수행, 나머지는 available=False + 사유,
집계에서 제외, 목표가·손절가 미제공.

커버리지: 헬퍼 3 / 미연동 분석가 9 / 기술적 8 / 토론 7 / 결정 8 / 리스크 8 /
          파이프라인 8 / 난수근절 2
"""

import asyncio
import ast
import inspect

import pytest

import app.ai.multi_agent_analyzer as maa
from app.ai.multi_agent_analyzer import (
    MultiAgentAnalyzer,
    fundamental_analyst,
    sentiment_analyst,
    news_analyst,
    technical_analyst,
    bull_bear_debate,
    trader_decision,
    risk_assessment,
    _get_meta,
    _seed,
    STOCK_META,
)


# ──────────────────────────────────────────────────────────────────────────────
# 헬퍼
# ──────────────────────────────────────────────────────────────────────────────

def run(coro):
    """asyncio.run 헬퍼"""
    return asyncio.run(coro)


_CLOSES = [70000.0 + (i % 15) * 100 for i in range(120)]
_QUOTE = {"price": 71000.0, "change_pct": 1.0, "volume": 1_000_000.0}


@pytest.fixture(autouse=True)
def stub_market_data(monkeypatch):
    """FDR 실데이터 조회를 결정적 스텁으로 격리(네트워크 의존 제거).

    "데이터 없으면 미연동" 규약은 `TestUnavailablePaths` 에서 별도로 고정한다.
    """
    monkeypatch.setattr(maa, "real_closes_sync", lambda code, *a, **k: list(_CLOSES))
    monkeypatch.setattr(maa, "real_quote_sync", lambda code, *a, **k: dict(_QUOTE))


@pytest.fixture
def no_market_data(monkeypatch):
    """실데이터가 전혀 없는 상황."""
    monkeypatch.setattr(maa, "real_closes_sync", lambda code, *a, **k: None)
    monkeypatch.setattr(maa, "real_quote_sync", lambda code, *a, **k: None)


# ══════════════════════════════════════════════════════════════════════════════
# 1. 헬퍼 함수 (_get_meta, _seed)
# ══════════════════════════════════════════════════════════════════════════════

class TestHelpers:
    def test_get_meta_known_code(self):
        meta = _get_meta("005930")
        assert meta["name"] == "삼성전자"
        assert meta["sector"] == "반도체"

    def test_get_meta_unknown_code_default(self):
        meta = _get_meta("999999")
        assert meta["name"] == "알 수 없음"
        assert meta["sector"] == "기타"

    def test_seed_deterministic(self):
        assert _seed("005930") == _seed("005930")
        assert 0 <= _seed("005930") < 1000


# ══════════════════════════════════════════════════════════════════════════════
# 2. 미연동 분석가 (fundamental / sentiment / news)
# ══════════════════════════════════════════════════════════════════════════════

class TestUnwiredAnalysts:
    """★핵심★ 데이터원이 없는 분석가는 수치를 만들어내지 않는다."""

    @pytest.mark.parametrize(
        "fn,type_",
        [
            (fundamental_analyst, "fundamental"),
            (sentiment_analyst, "sentiment"),
            (news_analyst, "news"),
        ],
    )
    def test_reports_unavailable(self, fn, type_):
        r = run(fn("005930"))
        assert r["type"] == type_
        assert r["available"] is False
        assert r["reason"]

    @pytest.mark.parametrize(
        "fn", [fundamental_analyst, sentiment_analyst, news_analyst]
    )
    def test_no_score_or_signal(self, fn):
        """50점 같은 중립값으로 채우면 '없는 분석'이 결론에 영향을 준다."""
        r = run(fn("000660"))
        assert r["signal"] is None
        assert r["score"] is None

    @pytest.mark.parametrize(
        "fn", [fundamental_analyst, sentiment_analyst, news_analyst]
    )
    def test_no_fabricated_data_payload(self, fn):
        """PER·게시글 수·헤드라인 등 지어낸 수치가 남아있으면 안 된다."""
        r = run(fn("035420"))
        assert r["data"] == {}

    def test_news_has_no_headlines(self):
        """실재하지 않는 뉴스 헤드라인은 허위 정보다 — 완전히 제거."""
        r = run(news_analyst("005930"))
        assert "good_headlines" not in r["data"]
        assert "bad_headlines" not in r["data"]


# ══════════════════════════════════════════════════════════════════════════════
# 3. technical_analyst — 유일하게 실데이터로 동작하는 분석가
# ══════════════════════════════════════════════════════════════════════════════

class TestTechnicalAnalyst:
    def test_returns_required_keys(self):
        r = run(technical_analyst("005930"))
        for k in ("type", "signal", "score", "available"):
            assert k in r

    def test_type_is_technical(self):
        assert run(technical_analyst("005930"))["type"] == "technical"

    def test_available_with_real_data(self):
        r = run(technical_analyst("005930"))
        assert r["available"] is True
        assert r["signal"] in ("BULLISH", "BEARISH", "NEUTRAL")

    def test_score_range(self):
        r = run(technical_analyst("035420"))
        assert 0 <= r["score"] <= 100

    def test_uses_supplied_series(self):
        """스텁 종가 길이가 그대로 반영된다 = 내부에서 지어내지 않았다."""
        r = run(technical_analyst("005930"))
        assert r["data"]["closes_used"] == len(_CLOSES)

    def test_deterministic(self):
        assert run(technical_analyst("005930"))["signal"] == (
            run(technical_analyst("005930"))["signal"]
        )

    def test_unavailable_without_real_data(self, no_market_data):
        """★핵심★ 실데이터 없으면 난수 폴백 대신 미연동."""
        r = run(technical_analyst("005930"))
        assert r["available"] is False
        assert r["score"] is None
        assert "조회 실패" in r["reason"]

    def test_calculation_failure_does_not_fabricate(self, monkeypatch):
        """지표 계산이 터져도 rng.randint 득표수를 만들지 않는다."""
        import app.ai.stock_recommender as sr

        def _boom(*a, **k):
            raise RuntimeError("지표 계산 폭발")

        monkeypatch.setattr(sr.AIStockRecommender, "recommend", _boom)
        r = run(technical_analyst("005930"))
        assert r["available"] is False
        assert r["score"] is None


# ══════════════════════════════════════════════════════════════════════════════
# 4. bull_bear_debate
# ══════════════════════════════════════════════════════════════════════════════

def _analyses(signals, score=60):
    types = ["fundamental", "sentiment", "news", "technical"]
    return [
        {
            "type": types[i % 4],
            "signal": s,
            "score": score,
            "available": True,
            "label": f"분석가{i}",
        }
        for i, s in enumerate(signals)
    ]


def _unwired(type_="news"):
    return {
        "type": type_, "signal": None, "score": None,
        "available": False, "reason": "미연동", "label": "미연동",
    }


class TestBullBearDebate:
    def test_returns_required_keys(self):
        r = run(bull_bear_debate(_analyses(["BULLISH", "BEARISH", "BULLISH", "NEUTRAL"]), code="005930"))
        for k in ("bullish_count", "bearish_count", "debate_result", "conclusion", "usable_count"):
            assert k in r

    def test_bullish_majority(self):
        r = run(bull_bear_debate(_analyses(["BULLISH", "BULLISH", "BULLISH", "BEARISH"]), code="005930"))
        assert r["bullish_count"] == 3
        assert r["bearish_count"] == 1
        assert r["debate_result"] == "BULL_WIN"

    def test_bearish_majority(self):
        r = run(bull_bear_debate(
            _analyses(["BEARISH", "BEARISH", "BEARISH", "BULLISH"], score=30), code="000660"
        ))
        assert r["debate_result"] == "BEAR_WIN"

    def test_unwired_analysts_excluded_from_counts(self):
        """★핵심★ 미연동 분석가는 분모에도 강세/약세 집계에도 들어가지 않는다."""
        analyses = _analyses(["BULLISH"]) + [_unwired("sentiment"), _unwired("news")]
        r = run(bull_bear_debate(analyses, code="005930"))
        assert r["usable_count"] == 1
        assert r["bullish_count"] == 1
        assert "1개" in r["conclusion"]

    def test_all_unwired_yields_no_verdict(self):
        """반영 가능한 분석이 0개면 결론을 만들지 않는다."""
        r = run(bull_bear_debate([_unwired("fundamental"), _unwired("news")], code="005930"))
        assert r["debate_result"] == "UNAVAILABLE"
        assert r["avg_analysis_score"] is None
        assert r["usable_count"] == 0

    def test_no_baseless_buy_argument_when_no_signal(self):
        """근거가 없을 때 '현재 가격은 매수 적기' 같은 권유를 넣지 않는다."""
        r = run(bull_bear_debate(_analyses(["NEUTRAL", "NEUTRAL"]), code="005930"))
        joined = " ".join(r["bull"]["arguments"] + r["bear"]["arguments"])
        assert "매수 적기" not in joined
        assert "장기 성장 스토리" not in joined

    def test_conclusion_is_string(self):
        r = run(bull_bear_debate(_analyses(["BULLISH", "NEUTRAL"]), code="005930"))
        assert isinstance(r["conclusion"], str) and r["conclusion"]


# ══════════════════════════════════════════════════════════════════════════════
# 5. trader_decision
# ══════════════════════════════════════════════════════════════════════════════

def _debate(bullish=3, bearish=0, avg=70.0, result="BULL_WIN", usable=4):
    return {
        "debate_result": result,
        "avg_analysis_score": avg,
        "bullish_count": bullish,
        "bearish_count": bearish,
        "usable_count": usable,
        "conclusion": "강세 우위",
    }


class TestTraderDecision:
    def test_returns_required_keys(self):
        r = run(trader_decision(_debate(), _analyses(["BULLISH"] * 4), code="005930"))
        for k in ("action", "confidence", "current_price", "reasoning", "decided_at"):
            assert k in r

    def test_action_and_confidence_valid(self):
        r = run(trader_decision(_debate(), _analyses(["BULLISH"] * 4), code="005930"))
        assert r["action"] in ("BUY", "SELL", "HOLD")
        assert 0 <= r["confidence"] <= 1

    def test_no_target_price_or_stop_loss(self):
        """★컴플라이언스★ 특정 가격 제시는 투자자문 — 제공하지 않는다."""
        r = run(trader_decision(_debate(), _analyses(["BULLISH"] * 4), code="005930"))
        for banned in ("target_price", "stop_loss", "upside_pct", "downside_pct"):
            assert banned not in r, f"'{banned}' 가 되살아났다"

    def test_current_price_comes_from_real_quote(self):
        """★핵심★ eps*per 곱셈이 아니라 실시세여야 한다."""
        r = run(trader_decision(_debate(), _analyses(["BULLISH"] * 4), code="005930"))
        assert r["current_price"] == int(_QUOTE["price"])
        assert r["price_available"] is True

    def test_current_price_none_when_quote_missing(self, no_market_data):
        r = run(trader_decision(_debate(), _analyses(["BULLISH"] * 4), code="005930"))
        assert r["current_price"] is None
        assert r["price_available"] is False

    def test_no_verdict_when_nothing_usable(self):
        r = run(trader_decision(
            _debate(avg=None, result="UNAVAILABLE", usable=0), [_unwired()], code="005930"
        ))
        assert r["action"] == "UNAVAILABLE"
        assert r["confidence"] is None

    def test_bearish_input_yields_valid_action(self):
        r = run(trader_decision(
            _debate(bullish=0, bearish=4, avg=25.0, result="BEAR_WIN"),
            _analyses(["BEARISH"] * 4, score=25), code="000660",
        ))
        assert r["action"] in ("BUY", "SELL", "HOLD")

    def test_reasoning_names_unwired_analysts(self):
        """근거 문단이 어떤 분석이 빠졌는지 밝혀야 한다."""
        r = run(trader_decision(
            _debate(usable=1), _analyses(["BULLISH"]) + [_unwired("news")], code="005930"
        ))
        assert "미연동" in r["reasoning"]


# ══════════════════════════════════════════════════════════════════════════════
# 6. risk_assessment
# ══════════════════════════════════════════════════════════════════════════════

def _decision(action="BUY", confidence=0.75):
    return {"action": action, "confidence": confidence, "current_price": 70000}


class TestRiskAssessment:
    def test_returns_required_keys(self):
        r = run(risk_assessment(_decision(), "005930", _analyses(["BULLISH"] * 4, score=65)))
        for k in ("risk_level", "risk_label", "risk_score", "description", "factors"):
            assert k in r

    def test_risk_level_and_score_valid(self):
        r = run(risk_assessment(_decision(), "005930", _analyses(["BULLISH"] * 4, score=65)))
        assert r["risk_level"] in ("low", "medium", "high")
        assert 0 <= r["risk_score"] <= 100

    def test_low_confidence_raises_risk(self):
        low = run(risk_assessment(_decision(confidence=0.2), "005930", _analyses(["BULLISH"] * 4, score=65)))
        high = run(risk_assessment(_decision(confidence=0.9), "005930", _analyses(["BULLISH"] * 4, score=65)))
        assert low["risk_score"] >= high["risk_score"]

    def test_volatility_is_measured_not_random(self):
        """★핵심★ 같은 종가 시계열이면 변동성이 항상 같아야 한다(난수였다면 달라졌다)."""
        a = run(risk_assessment(_decision(), "005930", _analyses(["BULLISH"] * 4, score=65)))
        b = run(risk_assessment(_decision(), "005930", _analyses(["BULLISH"] * 4, score=65)))
        assert a["volatility_20d"] == b["volatility_20d"]
        assert a["volatility_20d"] is not None

    def test_beta_reported_unavailable(self):
        """베타는 지수 회귀가 필요 — 난수로 만들지 않는다."""
        r = run(risk_assessment(_decision(), "005930", _analyses(["BULLISH"] * 4, score=65)))
        assert r["beta"] is None
        assert r["beta_reason"]

    def test_no_position_sizing_advice(self):
        """★컴플라이언스★ 포지션 비중 권고는 투자자문 — 제공하지 않는다."""
        r = run(risk_assessment(_decision(), "005930", _analyses(["BULLISH"] * 4, score=65)))
        assert "max_position_pct" not in r
        assert "권장" not in (r["description"] or "")

    def test_volatility_none_without_series(self, no_market_data):
        r = run(risk_assessment(_decision(), "005930", _analyses(["BULLISH"] * 4, score=65)))
        assert r["volatility_20d"] is None
        assert any("산출 불가" in f for f in r["factors"])

    def test_unavailable_when_no_usable_analysis(self):
        r = run(risk_assessment(
            {"action": "UNAVAILABLE", "confidence": None}, "005930", [_unwired()]
        ))
        assert r["available"] is False
        assert r["risk_score"] is None


# ══════════════════════════════════════════════════════════════════════════════
# 7. MultiAgentAnalyzer.analyze 전체 파이프라인
# ══════════════════════════════════════════════════════════════════════════════

class TestMultiAgentAnalyzerPipeline:
    def test_analyze_returns_top_level_keys(self):
        r = run(MultiAgentAnalyzer().analyze("005930"))
        for k in ("code", "name", "sector", "analyzed_at", "analyses",
                  "debate", "decision", "risk", "summary", "source", "notice"):
            assert k in r, f"'{k}' 누락"

    def test_analyze_code_matches(self):
        r = run(MultiAgentAnalyzer().analyze("005930"))
        assert r["code"] == "005930"
        assert r["name"] == "삼성전자"

    def test_analyses_contains_four_agents(self):
        analyses = run(MultiAgentAnalyzer().analyze("000660"))["analyses"]
        for key in ("fundamental", "sentiment", "news", "technical"):
            assert key in analyses

    def test_only_technical_is_available(self):
        analyses = run(MultiAgentAnalyzer().analyze("000660"))["analyses"]
        assert analyses["technical"]["available"] is True
        for key in ("fundamental", "sentiment", "news"):
            assert analyses[key]["available"] is False

    def test_notice_declares_scope_and_disclaimer(self):
        r = run(MultiAgentAnalyzer().analyze("035420"))
        assert r["source"] == "fdr"
        assert "수익보장이 아니" in r["notice"]
        assert "목표가·손절가는 제공하지 않습니다" in r["notice"]

    def test_summary_has_no_target_price(self):
        s = run(MultiAgentAnalyzer().analyze("005490"))["summary"]
        assert "목표" not in s["price_summary"]
        assert "현재" in s["price_summary"]

    def test_pipeline_survives_total_data_outage(self, no_market_data):
        """★핵심★ 실데이터가 전무해도 가짜 판정을 만들지 않고 완주한다."""
        r = run(MultiAgentAnalyzer().analyze("005930"))
        assert r["source"] == "unavailable"
        assert r["decision"]["action"] == "UNAVAILABLE"
        assert r["decision"]["current_price"] is None
        assert r["risk"]["available"] is False

    def test_unknown_code_completes(self):
        r = run(MultiAgentAnalyzer().analyze("999999"))
        assert r["code"] == "999999"


# ══════════════════════════════════════════════════════════════════════════════
# 8. 난수 근절 (구조적 검사)
# ══════════════════════════════════════════════════════════════════════════════

class TestNoRandomness:
    def test_no_random_calls_in_executable_code(self):
        """주석의 결함 이력 설명과 실제 호출을 구분하기 위해 AST 로 본다."""
        tree = ast.parse(inspect.getsource(maa))
        offenders = [
            ast.unparse(n.func)
            for n in ast.walk(tree)
            if isinstance(n, ast.Call)
            and isinstance(n.func, ast.Attribute)
            and ast.unparse(n.func).split(".")[0] in ("random", "rng")
        ]
        assert offenders == [], f"난수 호출 잔존: {offenders}"

    def test_random_module_not_imported(self):
        assert not hasattr(maa, "random"), "random 모듈 import 가 남아있다"
