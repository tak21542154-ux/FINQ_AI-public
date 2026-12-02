"""종목 종합 AI 서술 분석 테스트 (신규, AI백엔드 트랙).

검증 포인트:
  1) 엔드포인트 동작(POST/GET) — 실데이터 캔들은 monkeypatch 로 주입(네트워크 없이).
  2) disclaimer 필수 포함(법적) — 모든 경로.
  3) AI 미연동 시 규칙기반 폴백(source='rule'), 가짜 예측 없음.
  4) AI 연동 시 LLM 서술(source='ai'), 고지 자동 보강.
  5) 실데이터 없을 때 각 섹션 정직 빈상태(available=False, 가짜 금지).
  6) 데이터<21봉 정직 표기.
"""
import asyncio

import pytest
from fastapi.testclient import TestClient

from app.ai import stock_analysis_ai as svc


DISCLAIMER = "투자 참고용이며 매수추천·투자자문이 아닙니다."


def _uptrend(n=60, start=10000.0, step=80.0):
    return [start + i * step for i in range(n)]


def _volumes(n=60, base=100000.0):
    return [base + (i % 5) * 5000 for i in range(n)]


@pytest.fixture(autouse=True)
def _clear_cache():
    svc._cache.clear()
    yield
    svc._cache.clear()


# ── 자산군 판별 ──────────────────────────────────────────────────────────────
def test_detect_asset_class():
    assert svc.detect_asset_class("005930") == "stock"
    assert svc.detect_asset_class("KRW-BTC") == "coin"
    assert svc.detect_asset_class("005930", "coin") == "coin"  # 명시 우선
    assert svc.detect_asset_class("KRW-ETH", None) == "coin"


# ── 기술적 섹션 정직성 ────────────────────────────────────────────────────────
def test_technical_empty_when_no_candles():
    sec = svc.build_technical_section([], [])
    assert sec["available"] is False
    assert sec["indicators"] == {}
    assert "없" in sec["note"]


def test_technical_honest_when_too_few_candles():
    sec = svc.build_technical_section(_uptrend(n=10), _volumes(n=10))
    assert sec["available"] is False
    assert "부족" in sec["note"]  # 21봉 미만 정직 표기


def test_technical_available_with_real_indicators():
    sec = svc.build_technical_section(_uptrend(), _volumes())
    assert sec["available"] is True
    ind = sec["indicators"]
    assert ind["rsi"] is not None
    assert ind["ma5"] is not None
    assert ind["last_close"] == round(_uptrend()[-1], 2)
    assert isinstance(sec["interpretation"], list) and sec["interpretation"]


# ── 재무 섹션 정직성 ──────────────────────────────────────────────────────────
def test_fundamental_not_applicable_for_coin():
    sec = svc.build_fundamental_section("KRW-BTC", "coin", user=None)
    assert sec["available"] is False
    assert "코인" in sec["note"]


def test_fundamental_stock(monkeypatch):
    class _Fin:
        name = "삼성전자"
        per = 12.4
        eps = 5000
        pbr = 1.3
        bps = 40000
        roe = 8.7
        dividend_yield = 2.1
        market_cap = 4321000

    monkeypatch.setattr("app.api.routes.market.get_financials", lambda code, user: _Fin())
    sec = svc.build_fundamental_section("005930", "stock", user=None)
    assert sec["available"] is True
    assert sec["metrics"]["per"] == 12.4
    assert any("PER" in x for x in sec["interpretation"])


def test_fundamental_empty_when_all_none(monkeypatch):
    class _Fin:
        name = ""
        per = eps = pbr = bps = roe = dividend_yield = market_cap = None

    monkeypatch.setattr("app.api.routes.market.get_financials", lambda code, user: _Fin())
    sec = svc.build_fundamental_section("999999", "stock", user=None)
    assert sec["available"] is False  # 가짜로 채우지 않음


# ── 호가 잔량 우위 서술 ───────────────────────────────────────────────────────
def test_orderbook_dominance_buy_side():
    sec = svc._orderbook_dominance(70000.0, bid_qty=1000, ask_qty=200, has_book=True)
    assert sec["available"] is True
    assert sec["dominance"] == "매수 잔량 우위"
    assert sec["summary"]


def test_orderbook_empty_book_price_only():
    sec = svc._orderbook_dominance(70000.0, bid_qty=0, ask_qty=0, has_book=False)
    assert sec["available"] is True  # 현재가는 있음
    assert sec["summary"] == []      # 호가 잔량은 정직 빈상태


def test_orderbook_no_data():
    sec = svc._orderbook_dominance(None, 0, 0, has_book=False)
    assert sec["available"] is False


# ── 규칙기반 코멘트 (AI 미연동) ────────────────────────────────────────────────
def test_rule_comment_has_disclaimer():
    tech = svc.build_technical_section(_uptrend(), _volumes())
    fund = {"available": False, "note": "코인은 재무제표 해당 없음", "interpretation": []}
    book = {"available": True, "note": "", "summary": ["매수 잔량 우위 (매수 70% / 매도 30%)"]}
    txt = svc._rule_comment("삼성전자", "005930", tech, fund, book)
    assert DISCLAIMER in txt
    assert "AI 미연동" in txt


# ── 전체 analyze: AI 미연동 폴백 ───────────────────────────────────────────────
def _run(coro):
    return asyncio.new_event_loop().run_until_complete(coro)


def test_analyze_rule_fallback_stock(monkeypatch):
    monkeypatch.setattr(svc, "_fetch_stock_candles", lambda code: (_uptrend(), _volumes()))

    class _Fin:
        name = "삼성전자"
        per = 12.4; eps = 5000; pbr = 1.3; bps = 40000; roe = 8.7
        dividend_yield = 2.1; market_cap = 4321000

    monkeypatch.setattr("app.api.routes.market.get_financials", lambda code, user: _Fin())
    monkeypatch.setattr("app.api.routes.market.get_orderbook",
                        lambda code, user: (_ for _ in ()).throw(_http503()))
    # AI 미연동
    monkeypatch.setattr("app.ai.anthropic_client.is_available", lambda: False)

    out = _run(svc.analyze("005930", "stock", user=None))
    assert out["code"] == "005930"
    assert out["name"] == "삼성전자"
    assert out["source"] == "rule"
    assert out["disclaimer"] == DISCLAIMER
    assert out["technical"]["available"] is True
    assert out["fundamental"]["available"] is True
    assert DISCLAIMER in out["ai_comment"]


def _http503():
    from fastapi import HTTPException
    return HTTPException(status_code=503, detail="시세 데이터 연결 안 됨 (현재가)")


def test_analyze_ai_path(monkeypatch):
    monkeypatch.setattr(svc, "_fetch_stock_candles", lambda code: (_uptrend(), _volumes()))

    class _Fin:
        name = "테스트종목"
        per = 10.0; eps = 1000; pbr = 0.9; bps = 12000; roe = 9.0
        dividend_yield = 1.5; market_cap = 50000

    monkeypatch.setattr("app.api.routes.market.get_financials", lambda code, user: _Fin())
    monkeypatch.setattr("app.api.routes.market.get_orderbook",
                        lambda code, user: (_ for _ in ()).throw(_http503()))
    monkeypatch.setattr("app.ai.anthropic_client.is_available", lambda: True)

    async def _fake_complete(*a, **k):
        return {"text": "기술적으로 상승 흐름이 관찰됩니다.", "tokens_in": 1, "tokens_out": 1}

    monkeypatch.setattr("app.ai.anthropic_client.complete", _fake_complete)

    out = _run(svc.analyze("005930", "stock", user=None))
    assert out["source"] == "ai"
    # LLM 응답에 고지 없으면 자동 보강
    assert DISCLAIMER in out["ai_comment"]


def test_analyze_all_empty_honest(monkeypatch):
    """캔들·재무·호가 모두 없을 때 정직 빈상태(가짜 금지)."""
    monkeypatch.setattr(svc, "_fetch_stock_candles", lambda code: ([], []))

    class _Fin:
        name = ""
        per = eps = pbr = bps = roe = dividend_yield = market_cap = None

    monkeypatch.setattr("app.api.routes.market.get_financials", lambda code, user: _Fin())
    monkeypatch.setattr("app.api.routes.market.get_orderbook",
                        lambda code, user: (_ for _ in ()).throw(_http503()))
    monkeypatch.setattr("app.ai.anthropic_client.is_available", lambda: False)

    out = _run(svc.analyze("999999", "stock", user=None))
    assert out["technical"]["available"] is False
    assert out["fundamental"]["available"] is False
    assert out["orderbook"]["available"] is False
    assert out["disclaimer"] == DISCLAIMER  # 고지는 언제나 포함


# ── 엔드포인트 (TestClient) ───────────────────────────────────────────────────
@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(svc, "_fetch_stock_candles", lambda code: (_uptrend(), _volumes()))

    class _Fin:
        name = "삼성전자"
        per = 12.4; eps = 5000; pbr = 1.3; bps = 40000; roe = 8.7
        dividend_yield = 2.1; market_cap = 4321000

    monkeypatch.setattr("app.api.routes.market.get_financials", lambda code, user: _Fin())
    monkeypatch.setattr("app.api.routes.market.get_orderbook",
                        lambda code, user: (_ for _ in ()).throw(_http503()))
    monkeypatch.setattr("app.ai.anthropic_client.is_available", lambda: False)
    from main import app
    return TestClient(app)


def test_endpoint_post(client):
    r = client.post("/api/ai/stock-analysis", json={"code": "005930", "asset_class": "stock"})
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["code"] == "005930"
    # 최상위 disclaimer 필드는 전역 DisclaimerMiddleware 가 법적 고지로 덮어씀(비어있지 않음).
    assert data["disclaimer"] and "자문" in data["disclaimer"]
    # 서비스 고유 고지 문구는 ai_comment 에 그대로 유지된다(미들웨어 대상 아님).
    assert DISCLAIMER in data["ai_comment"]
    assert data["source"] == "rule"
    assert "technical" in data and "fundamental" in data and "orderbook" in data


def test_endpoint_get(client):
    r = client.get("/api/ai/stock-analysis/005930?asset_class=stock")
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["code"] == "005930"
    assert data["disclaimer"] and "자문" in data["disclaimer"]
    assert DISCLAIMER in data["ai_comment"]


# ── 투자 관점(페르소나) 렌즈 ───────────────────────────────────────────────────
def test_resolve_perspective_unknown_falls_back_to_none():
    assert svc.resolve_perspective(None) is None
    assert svc.resolve_perspective("") is None
    assert svc.resolve_perspective("존재하지않는관점") is None
    assert svc.resolve_perspective("BUFFETT") == "buffett"  # 대소문자 무관


def test_analyze_with_perspective_tags_result_and_cache_key(monkeypatch):
    monkeypatch.setattr(svc, "_fetch_stock_candles", lambda code: (_uptrend(), _volumes()))

    class _Fin:
        name = "삼성전자"
        per = 12.4; eps = 5000; pbr = 1.3; bps = 40000; roe = 8.7
        dividend_yield = 2.1; market_cap = 4321000

    monkeypatch.setattr("app.api.routes.market.get_financials", lambda code, user: _Fin())
    monkeypatch.setattr("app.api.routes.market.get_orderbook",
                        lambda code, user: (_ for _ in ()).throw(_http503()))
    monkeypatch.setattr("app.ai.anthropic_client.is_available", lambda: False)

    out = _run(svc.analyze("005930", "stock", user=None, perspective="buffett"))
    assert out["perspective"] == {"id": "buffett", "label": svc.PERSPECTIVES["buffett"]["label"]}
    # AI 미연동이어도 관점을 요청했다는 사실은 코멘트에 정직하게 남는다.
    assert "워런 버핏" in out["ai_comment"]

    out_default = _run(svc.analyze("005930", "stock", user=None))
    assert out_default["perspective"] is None


def test_endpoint_post_with_perspective(client):
    r = client.post(
        "/api/ai/stock-analysis",
        json={"code": "005930", "asset_class": "stock", "perspective": "lynch"},
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["perspective"] == {"id": "lynch", "label": svc.PERSPECTIVES["lynch"]["label"]}


def test_endpoint_get_with_unknown_perspective_falls_back(client):
    r = client.get("/api/ai/stock-analysis/005930?asset_class=stock&perspective=nope")
    assert r.status_code == 200, r.text
    assert r.json()["perspective"] is None
