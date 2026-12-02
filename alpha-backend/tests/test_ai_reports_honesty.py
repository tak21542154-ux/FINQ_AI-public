"""`/api/ai/report/*` · `/api/ai/anomalies` §178 회귀 고정.

과거 결함 — 이 엔드포인트들은 전부 난수 위에서 돌아갔다:

  · `/report/morning`  — `_mock_price_history()`(random.gauss 워크)로 만든 가짜
    주가에 6시그널 BUY/SELL 을 매기고, KOSPI/KOSDAQ 등락률은 하드코딩 상수
    (0.35 / 0.18)를 실제 지수인 것처럼 실어 보냈다.
  · `/report/closing`  — 포트폴리오 수익률 `random.gauss(0.5, 1.5)`,
    수익종목 "005930 +2.3%" 하드코딩, 지수 등락률도 난수, 내일 일정은 고정
    문자열("FOMC 의사록 발표"). 오늘의 실제 성과처럼 보였다.
  · `/anomalies`       — 난수 시계열에 이상 감지를 돌려 실종목에 '급변 신호'.

이제 전부 FDR 일봉 실데이터만 쓰고, 없으면 빈 상태 + 사유를 준다.
"""

import ast
import inspect
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.routes import ai as ai_routes


@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(ai_routes.router)
    return TestClient(app)


def _ohlcv(n: int = 120, base: float = 70000.0) -> dict:
    closes = [base + (i % 15) * 100 for i in range(n)]
    return {
        "closes": closes,
        "opens": [c - 50 for c in closes],
        "highs": [c + 150 for c in closes],
        "lows": [c - 150 for c in closes],
        "volumes": [1_000_000.0 + i * 10 for i in range(n)],
    }


class TestNoFabricatedData:
    def test_no_random_calls_in_executable_code(self):
        """난수 호출이 실행 코드에 없어야 한다(주석의 이력 설명은 허용)."""
        tree = ast.parse(inspect.getsource(ai_routes))
        offenders = [
            ast.unparse(n.func)
            for n in ast.walk(tree)
            if isinstance(n, ast.Call)
            and isinstance(n.func, ast.Attribute)
            and ast.unparse(n.func).startswith("random.")
        ]
        assert offenders == [], f"난수 호출 잔존: {offenders}"

    def test_mock_helpers_are_gone(self):
        assert not hasattr(ai_routes, "_mock_price_history")
        assert not hasattr(ai_routes, "_mock_volumes")


class TestMorningReport:
    def test_empty_with_reason_when_no_real_data(self, client):
        with patch.object(ai_routes, "fetch_ohlcv_map", AsyncMock(return_value={})):
            r = client.get("/api/ai/report/morning")
        assert r.status_code == 200
        data = r.json()
        assert data["source"] == "unavailable"
        assert data["top_recommendations"] == []
        assert "추정치로 대체하지 않습니다" in data["notice"]
        assert set(data["unavailable"]) == {s["code"] for s in ai_routes.DEMO_STOCKS}

    def test_uses_real_series_and_declares_index_not_wired(self, client):
        with patch.object(
            ai_routes, "fetch_ohlcv_map", AsyncMock(return_value={"005930": _ohlcv()})
        ):
            r = client.get("/api/ai/report/morning")
        data = r.json()
        assert data["source"] == "fdr"
        assert "지수(KOSPI·KOSDAQ) 등락률은 미연동입니다" in data["notice"]
        # 조회 안 된 종목은 제외 사유로 남는다 — 조용히 지어내지 않는다.
        assert "000660" in data["unavailable"]

    def test_notice_negates_guarantee_rather_than_claiming_it(self, client):
        with patch.object(
            ai_routes, "fetch_ohlcv_map", AsyncMock(return_value={"005930": _ohlcv()})
        ):
            data = client.get("/api/ai/report/morning").json()
        assert "수익보장이 아니" in data["notice"]
        assert "수익을 보장" not in data["notice"]


class TestClosingReport:
    def test_does_not_invent_portfolio_return(self, client):
        """지수를 못 잰 회차(=`_no_real_index_fetch` 기본값)의 응답."""
        r = client.get("/api/ai/report/closing")
        assert r.status_code == 200
        data = r.json()
        assert data["portfolio_available"] is False
        # 0.0 조차 넣지 않는다 — '손익 0%' 로 오해되기 때문.
        assert data["portfolio_return_pct"] is None
        assert data["kospi_return_pct"] is None
        assert data["kosdaq_return_pct"] is None
        assert data["indices_available"] is False
        assert "지수 등락률" in data["notice"]

    def test_measured_indices_are_returned(self, client):
        """★2026-09-17★ 지수는 이제 실제로 잰다 — 잰 회차에는 값이 나와야 한다.

        여기까지 오면 «0% 를 안 적는다» 와 «값을 못 본다» 가 분리된다. 앞의 것은
        지키고 뒤의 것은 고친 것이 이 회차다.
        """
        with patch(
            "app.api.routes.ai.fetch_index_changes",
            AsyncMock(return_value={"kospi": 1.24, "kosdaq": -0.35}),
        ):
            data = client.get("/api/ai/report/closing").json()
        assert data["kospi_return_pct"] == 1.24
        assert data["kosdaq_return_pct"] == -0.35
        assert data["indices_available"] is True
        assert data["source"] == "fdr"
        # 포트폴리오 손익은 여전히 미연동이다 — 지수가 붙었다고 같이 채우지 않는다.
        assert data["portfolio_return_pct"] is None
        assert data["portfolio_available"] is False
        assert "FinanceDataReader" in data["notice"]

    def test_partially_measured_indices_do_not_fabricate_the_other(self, client):
        with patch(
            "app.api.routes.ai.fetch_index_changes",
            AsyncMock(return_value={"kospi": 1.24}),
        ):
            data = client.get("/api/ai/report/closing").json()
        assert data["kospi_return_pct"] == 1.24
        # 코스닥은 못 쟀다 — 0.0 이 아니라 빈 값이다.
        assert data["kosdaq_return_pct"] is None

    def test_no_hardcoded_winner_stocks(self, client):
        data = client.get("/api/ai/report/closing").json()
        assert data["top_winners"] == []
        assert data["top_losers"] == []

    def test_no_fabricated_tomorrow_events(self, client):
        data = client.get("/api/ai/report/closing").json()
        assert data["key_events_tomorrow"] == []


class TestAnomalies:
    def test_empty_with_reason_when_no_real_data(self, client):
        with patch.object(ai_routes, "fetch_ohlcv_map", AsyncMock(return_value={})):
            r = client.get("/api/ai/anomalies")
        assert r.status_code == 200
        data = r.json()
        assert data["source"] == "unavailable"
        assert data["anomalies"] == []
        assert data["total_anomalies"] == 0
        assert data["unavailable"]

    def test_only_available_codes_are_scanned(self, client):
        with patch.object(
            ai_routes,
            "fetch_ohlcv_map",
            AsyncMock(return_value={"005930": _ohlcv(), "000660": _ohlcv()}),
        ):
            data = client.get(
                "/api/ai/anomalies?stock_codes=005930,000660,999999"
            ).json()
        assert data["source"] == "fdr"
        assert data["unavailable"] == ["999999"]
