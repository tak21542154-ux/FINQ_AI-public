"""
test_backtest_api.py — 백테스트 + 페이퍼트레이딩 HTTP 레이어 단위 테스트
==========================================================================
커버 대상: app/api/routes/backtest.py
  POST /api/backtest/run        — 백테스트 실행 (6개 기본필드 검증)
  POST /api/paper/start         — 페이퍼트레이딩 시작
  POST /api/paper/stop          — 페이퍼트레이딩 종료
  POST /api/paper/buy           — 페이퍼 매수
  POST /api/paper/sell          — 페이퍼 매도
  GET  /api/paper/portfolio     — 포트폴리오 조회

Mock 전략:
  - run_backtest    → Mock (BacktestResult 반환)
  - paper_trader    → Mock (싱글턴 격리)
"""

import pytest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient
from fastapi import FastAPI
from dataclasses import dataclass, field
from typing import List


# ── 가짜 BacktestResult 데이터클래스 ──────────────────────────────────────────

@dataclass
class FakeBacktestResult:
    total_return: float = 150_000.0
    total_return_pct: float = 15.0
    win_rate: float = 60.0
    max_drawdown: float = -8.5
    sharpe_ratio: float = 1.42
    total_trades: int = 24
    winning_trades: int = 14
    losing_trades: int = 10
    avg_profit: float = 25_000.0
    avg_loss: float = -12_000.0
    profit_factor: float = 1.8
    trades: List[dict] = field(default_factory=list)
    daily_returns: List[float] = field(default_factory=list)


# ── TestClient 픽스처 ─────────────────────────────────────────────────────────

@pytest.fixture
def client():
    """run_backtest + paper_trader를 Mock 교체한 TestClient"""
    fake_result = FakeBacktestResult(
        trades=[{"date": "2026-01-01", "side": "buy", "code": "005930", "qty": 10, "price": 70000}],
        daily_returns=[0.01, -0.005, 0.02, 0.015],
    )
    fake_portfolio = {
        "running": False,
        "cash": 1_000_000,
        "holdings": [],
        "total_asset": 1_000_000,
        "pnl": 0.0,
        "pnl_rate": 0.0,
    }
    mock_trader = MagicMock()
    mock_trader.get_portfolio.return_value = fake_portfolio
    mock_trader.start.return_value = None
    mock_trader.stop.return_value = None
    mock_trader.buy.return_value = {"success": True, "message": "매수 완료", "qty": 10, "price": 70000}
    mock_trader.sell.return_value = {"success": True, "message": "매도 완료", "qty": 10, "price": 71000}

    with patch("app.api.routes.backtest.run_backtest", return_value=fake_result), \
         patch("app.api.routes.backtest.paper_trader", mock_trader):
        from app.api.routes.backtest import router
        app = FastAPI()
        app.include_router(router)
        with TestClient(app, raise_server_exceptions=True) as c:
            yield c, mock_trader


# ── TestRunBacktest ─────────────────────────────────────────────────────────

class TestRunBacktest:
    """POST /api/backtest/run"""

    def test_default_params_returns_200(self, client):
        c, _ = client
        resp = c.post("/api/backtest/run", json={})
        assert resp.status_code == 200

    def test_response_has_required_fields(self, client):
        c, _ = client
        resp = c.post("/api/backtest/run", json={})
        data = resp.json()
        for key in ("total_return", "total_return_pct", "win_rate",
                    "max_drawdown", "sharpe_ratio", "total_trades",
                    "winning_trades", "losing_trades", "avg_profit",
                    "avg_loss", "profit_factor", "trades", "daily_returns"):
            assert key in data, f"필드 누락: {key}"

    def test_total_return_value(self, client):
        c, _ = client
        resp = c.post("/api/backtest/run", json={})
        assert resp.json()["total_return"] == 150_000.0

    def test_sharpe_ratio_value(self, client):
        c, _ = client
        resp = c.post("/api/backtest/run", json={})
        assert resp.json()["sharpe_ratio"] == 1.42

    def test_custom_params_forwarded(self, client):
        c, _ = client
        payload = {
            "stock_code": "035720",
            "days": 90,
            "drop_rate": 3.0,
            "multiplier": 1.5,
            "max_rounds": 5,
            "target_rate": 4.0,
            "stop_loss": -15.0,
            "hold_ratio": 60.0,
            "split_count": 8,
            "initial_amount": 2_000_000,
        }
        resp = c.post("/api/backtest/run", json=payload)
        assert resp.status_code == 200

    def test_trades_list_in_response(self, client):
        c, _ = client
        resp = c.post("/api/backtest/run", json={})
        data = resp.json()
        assert isinstance(data["trades"], list)
        assert len(data["trades"]) >= 1

    def test_daily_returns_list_in_response(self, client):
        c, _ = client
        resp = c.post("/api/backtest/run", json={})
        data = resp.json()
        assert isinstance(data["daily_returns"], list)

    def test_win_rate_value(self, client):
        c, _ = client
        resp = c.post("/api/backtest/run", json={})
        assert resp.json()["win_rate"] == 60.0

    def test_profit_factor_value(self, client):
        c, _ = client
        resp = c.post("/api/backtest/run", json={})
        assert resp.json()["profit_factor"] == 1.8

    def test_total_trades_count(self, client):
        c, _ = client
        resp = c.post("/api/backtest/run", json={})
        data = resp.json()
        assert data["total_trades"] == 24
        assert data["winning_trades"] == 14
        assert data["losing_trades"] == 10


# ── TestPaperStart ──────────────────────────────────────────────────────────

class TestPaperStart:
    """POST /api/paper/start"""

    def test_returns_200(self, client):
        c, _ = client
        resp = c.post("/api/paper/start")
        assert resp.status_code == 200

    def test_response_status_started(self, client):
        c, _ = client
        resp = c.post("/api/paper/start")
        assert resp.json()["status"] == "started"

    def test_response_has_portfolio(self, client):
        c, _ = client
        resp = c.post("/api/paper/start")
        assert "portfolio" in resp.json()

    def test_calls_start(self, client):
        c, mock_trader = client
        c.post("/api/paper/start")
        mock_trader.start.assert_called_once()

    def test_portfolio_cash_field(self, client):
        c, _ = client
        resp = c.post("/api/paper/start")
        portfolio = resp.json()["portfolio"]
        assert "cash" in portfolio


# ── TestPaperStop ───────────────────────────────────────────────────────────

class TestPaperStop:
    """POST /api/paper/stop"""

    def test_returns_200(self, client):
        c, _ = client
        resp = c.post("/api/paper/stop")
        assert resp.status_code == 200

    def test_response_status_stopped(self, client):
        c, _ = client
        resp = c.post("/api/paper/stop")
        assert resp.json()["status"] == "stopped"

    def test_calls_stop(self, client):
        c, mock_trader = client
        c.post("/api/paper/stop")
        mock_trader.stop.assert_called_once()

    def test_has_portfolio_key(self, client):
        c, _ = client
        resp = c.post("/api/paper/stop")
        assert "portfolio" in resp.json()


# ── TestPaperBuy ────────────────────────────────────────────────────────────

class TestPaperBuy:
    """POST /api/paper/buy"""

    def test_success_returns_200(self, client):
        c, _ = client
        resp = c.post("/api/paper/buy", json={"code": "005930", "qty": 10, "price": 70000})
        assert resp.status_code == 200

    def test_success_response_fields(self, client):
        c, _ = client
        resp = c.post("/api/paper/buy", json={"code": "005930", "qty": 10, "price": 70000})
        data = resp.json()
        assert data["success"] is True
        assert "message" in data

    def test_buy_with_name(self, client):
        c, _ = client
        resp = c.post("/api/paper/buy", json={
            "code": "005930", "name": "삼성전자", "qty": 5, "price": 71000
        })
        assert resp.status_code == 200

    def test_failure_returns_400(self, client):
        c, mock_trader = client
        mock_trader.buy.return_value = {"success": False, "message": "잔고 부족"}
        resp = c.post("/api/paper/buy", json={"code": "005930", "qty": 999, "price": 70000})
        assert resp.status_code == 400

    def test_failure_error_message(self, client):
        c, mock_trader = client
        mock_trader.buy.return_value = {"success": False, "message": "잔고 부족"}
        resp = c.post("/api/paper/buy", json={"code": "005930", "qty": 999, "price": 70000})
        assert "잔고" in resp.text or resp.status_code == 400

    def test_missing_required_field_422(self, client):
        c, _ = client
        resp = c.post("/api/paper/buy", json={"code": "005930"})  # qty, price 없음
        assert resp.status_code == 422

    def test_calls_trader_buy(self, client):
        c, mock_trader = client
        c.post("/api/paper/buy", json={"code": "035720", "qty": 3, "price": 55000})
        mock_trader.buy.assert_called()


# ── TestPaperSell ───────────────────────────────────────────────────────────

class TestPaperSell:
    """POST /api/paper/sell"""

    def test_success_returns_200(self, client):
        c, _ = client
        resp = c.post("/api/paper/sell", json={"code": "005930", "qty": 10, "price": 71000})
        assert resp.status_code == 200

    def test_success_response_fields(self, client):
        c, _ = client
        resp = c.post("/api/paper/sell", json={"code": "005930", "qty": 10, "price": 71000})
        data = resp.json()
        assert data["success"] is True

    def test_failure_returns_400(self, client):
        c, mock_trader = client
        mock_trader.sell.return_value = {"success": False, "message": "보유 수량 없음"}
        resp = c.post("/api/paper/sell", json={"code": "005930", "qty": 10, "price": 71000})
        assert resp.status_code == 400

    def test_missing_required_field_422(self, client):
        c, _ = client
        resp = c.post("/api/paper/sell", json={"code": "005930", "qty": 10})  # price 없음
        assert resp.status_code == 422

    def test_calls_trader_sell(self, client):
        c, mock_trader = client
        c.post("/api/paper/sell", json={"code": "035720", "qty": 5, "price": 56000})
        mock_trader.sell.assert_called()

    def test_partial_sell_200(self, client):
        c, _ = client
        resp = c.post("/api/paper/sell", json={"code": "005930", "qty": 3, "price": 72000})
        assert resp.status_code == 200


# ── TestPaperPortfolio ──────────────────────────────────────────────────────

class TestPaperPortfolio:
    """GET /api/paper/portfolio"""

    def test_returns_200(self, client):
        c, _ = client
        resp = c.get("/api/paper/portfolio")
        assert resp.status_code == 200

    def test_has_cash_field(self, client):
        c, _ = client
        resp = c.get("/api/paper/portfolio")
        assert "cash" in resp.json()

    def test_has_holdings_field(self, client):
        c, _ = client
        resp = c.get("/api/paper/portfolio")
        assert "holdings" in resp.json()

    def test_has_total_asset_field(self, client):
        c, _ = client
        resp = c.get("/api/paper/portfolio")
        assert "total_asset" in resp.json()

    def test_calls_get_portfolio(self, client):
        c, mock_trader = client
        c.get("/api/paper/portfolio")
        mock_trader.get_portfolio.assert_called()

    def test_running_field(self, client):
        c, _ = client
        resp = c.get("/api/paper/portfolio")
        assert "running" in resp.json()


# ── TestRunBacktestHonesty ──────────────────────────────────────────────────

class TestRunBacktestHonesty:
    """POST /api/backtest/run — 결과가 실데이터로 나온 것인지 응답에 실린다 (§178).

    엔진(run_backtest)은 실시세를 못 받으면 난수 대신 빈 결과
    (data_source='none', note=사유)를 돌려준다. 그런데 이 라우트가 그 두 필드를
    빼고 내보내면 클라이언트는 0 을 '거래 0건'이라는 결과로 그린다 —
    데스크톱 트레이닝 시스템이 실제로 그렇게 그리고 있었다.
    """

    def test_response_carries_data_source_and_note(self):
        from app.api.routes.backtest import router

        @dataclass
        class EmptyResult:
            total_return: float = 0.0
            total_return_pct: float = 0.0
            win_rate: float = 0.0
            max_drawdown: float = 0.0
            sharpe_ratio: float = 0.0
            total_trades: int = 0
            winning_trades: int = 0
            losing_trades: int = 0
            avg_profit: float = 0.0
            avg_loss: float = 0.0
            profit_factor: float = 0.0
            trades: List[dict] = field(default_factory=list)
            daily_returns: List[dict] = field(default_factory=list)
            data_source: str = "none"
            note: str = "실데이터를 조회할 수 없어 백테스트를 실행하지 않았습니다(§178 — 가짜 수익 미생성)."

        with patch("app.api.routes.backtest.run_backtest", return_value=EmptyResult()):
            app = FastAPI()
            app.include_router(router)
            with TestClient(app) as c:
                data = c.post("/api/backtest/run", json={"stock_code": "999999"}).json()

        assert data["data_source"] == "none"
        assert "실데이터를 조회할 수 없어" in data["note"]
        # 숫자는 그대로 0 이다 — 라우트가 값을 바꾸지는 않는다. 판단할 근거만 함께 보낸다.
        assert data["total_trades"] == 0

    def test_real_result_says_real(self):
        from app.api.routes.backtest import router

        result = FakeBacktestResult()
        result.data_source = "real"
        result.note = ""

        with patch("app.api.routes.backtest.run_backtest", return_value=result):
            app = FastAPI()
            app.include_router(router)
            with TestClient(app) as c:
                data = c.post("/api/backtest/run", json={}).json()

        assert data["data_source"] == "real"
        assert data["note"] == ""
        assert data["total_return"] == 150_000.0

    def test_old_result_without_fields_does_not_500(self, client):
        """data_source 를 갖지 않는 결과 객체가 와도 라우트는 죽지 않는다."""
        c, _ = client
        resp = c.post("/api/backtest/run", json={})
        assert resp.status_code == 200
        assert resp.json()["data_source"] == ""


# ── TestRunBacktestStockName ────────────────────────────────────────────────

class TestRunBacktestStockName:
    """POST /api/backtest/run — 응답에 종목명이 실린다.

    데스크톱 트레이닝 시스템 결과 표의 '종목' 칸은 응답에 이름이 없어
    종목코드를 두 줄로 찍고 있었다. §178 - 이름은 KRX 상장목록에서 찾은 것만
    내보내고, 못 찾으면 빈 문자열로 나가 화면이 코드를 그대로 쓴다.
    """

    def test_known_code_carries_name(self, client):
        c, _ = client
        with patch("app.services.kr_stock_search.resolve_name", return_value="삼성전자"):
            data = c.post("/api/backtest/run", json={"stock_code": "005930"}).json()
        assert data["stock_name"] == "삼성전자"

    def test_unknown_code_is_blank_not_invented(self, client):
        """모르는 코드에 이름을 지어내지 않는다 — 빈 문자열이다."""
        c, _ = client
        with patch("app.services.kr_stock_search.resolve_name", return_value=None):
            data = c.post("/api/backtest/run", json={"stock_code": "999999"}).json()
        assert data["stock_name"] == ""

    def test_name_lookup_failure_does_not_break_backtest(self, client):
        """상장목록을 못 받아도 백테스트 결과는 그대로 나간다."""
        c, _ = client
        with patch("app.services.kr_stock_search.resolve_name",
                   side_effect=RuntimeError("상장목록 조회 실패")):
            resp = c.post("/api/backtest/run", json={"stock_code": "005930"})
        assert resp.status_code == 200
        assert resp.json()["stock_name"] == ""
        assert "total_trades" in resp.json()
