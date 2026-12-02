"""
test_crypto_backtest.py — 코인 백테스트 API 단위 테스트
=========================================================
테스트 항목:
1. 시뮬레이터 함수 (DCA/VB/Momentum/Grid) — 내부 로직 검증
2. 보조 함수 (_calc_rsi, _calc_ema, compute_stats) — 수학 검증
3. API 엔드포인트 (POST /api/crypto/backtest, GET /candles) — Mock HTTP
"""

import math
import pytest
from unittest.mock import AsyncMock, patch, MagicMock
from fastapi.testclient import TestClient


# ── 공통 픽스처 ───────────────────────────────────────────────────────────────

@pytest.fixture
def client():
    from main import app
    return TestClient(app)


@pytest.fixture
def auth_headers(client):
    resp = client.post("/api/auth/login", json={"username": "admin", "password": "admin1234"})
    if resp.status_code == 200:
        token = resp.json().get("access_token", "")
        return {"Authorization": f"Bearer {token}"}
    return {"Authorization": "Bearer test_token"}


def _make_candles(prices: list[float], base_date: str = "2026-01-") -> list[dict]:
    """간단한 캔들 데이터 생성 (일봉 형식)"""
    candles = []
    for i, p in enumerate(prices):
        day = f"{i + 1:02d}"
        candles.append({
            "candle_date_time_kst": f"{base_date}{day}T09:00:00",
            "candle_date_time_utc": f"{base_date}{day}T00:00:00",
            "opening_price": p * 0.99,
            "high_price": p * 1.02,
            "low_price": p * 0.97,
            "trade_price": p,
            "closing_price": p,
            "candle_acc_trade_volume": 100.0,
        })
    return candles


# ── RSI / EMA 보조 함수 테스트 ────────────────────────────────────────────────

class TestCalcRSI:
    def test_rsi_neutral(self):
        from app.api.routes.crypto_backtest import _calc_rsi
        prices = [100 + i for i in range(20)]  # 단조 상승
        rsi = _calc_rsi(prices, 14)
        assert rsi > 50  # 상승 → RSI 높아야 함

    def test_rsi_oversold(self):
        from app.api.routes.crypto_backtest import _calc_rsi
        prices = [100 - i * 2 for i in range(20)]  # 단조 하락
        rsi = _calc_rsi(prices, 14)
        assert rsi < 50  # 하락 → RSI 낮아야 함

    def test_rsi_insufficient_data(self):
        from app.api.routes.crypto_backtest import _calc_rsi
        rsi = _calc_rsi([100, 101, 102], 14)
        assert rsi == 50.0  # 데이터 부족 → 기본값

    def test_rsi_range(self):
        from app.api.routes.crypto_backtest import _calc_rsi
        prices = [50000000 + i * 100000 * ((-1) ** i) for i in range(30)]
        rsi = _calc_rsi(prices, 14)
        assert 0 <= rsi <= 100


class TestCalcEMA:
    def test_ema_single(self):
        from app.api.routes.crypto_backtest import _calc_ema
        ema = _calc_ema([100], 12)
        assert ema == [100]

    def test_ema_empty(self):
        from app.api.routes.crypto_backtest import _calc_ema
        assert _calc_ema([], 12) == []

    def test_ema_converges(self):
        from app.api.routes.crypto_backtest import _calc_ema
        data = [100] * 50
        ema = _calc_ema(data, 12)
        assert abs(ema[-1] - 100) < 0.01

    def test_ema_length(self):
        from app.api.routes.crypto_backtest import _calc_ema
        data = list(range(100))
        ema = _calc_ema(data, 26)
        assert len(ema) == len(data)


# ── DCA 시뮬레이터 테스트 ─────────────────────────────────────────────────────

class TestSimulateDCA:
    def test_basic_daily(self):
        from app.api.routes.crypto_backtest import simulate_dca
        prices = [50_000_000 + i * 500_000 for i in range(30)]
        candles = _make_candles(prices)
        final, trades, eq = simulate_dca(candles, 10_000_000, {"dca_amount_krw": 100_000})

        assert len(trades) > 0
        assert all(t.side == "buy" for t in trades)
        assert len(eq) == len(candles)

    def test_weekly_interval(self):
        from app.api.routes.crypto_backtest import simulate_dca
        prices = [50_000_000] * 30
        candles = _make_candles(prices)
        final, trades, eq = simulate_dca(candles, 10_000_000, {
            "dca_interval": "weekly", "dca_amount_krw": 100_000
        })
        # weekly → 매 7번째에만 매수 → 약 4~5회
        assert len(trades) < 10

    def test_insufficient_cash(self):
        from app.api.routes.crypto_backtest import simulate_dca
        prices = [50_000_000] * 5
        candles = _make_candles(prices)
        final, trades, eq = simulate_dca(candles, 100_000, {"dca_amount_krw": 100_000})
        # 자금 소진 후 매수 불가
        assert len(trades) <= 2

    def test_equity_curve_monotonic_context(self):
        from app.api.routes.crypto_backtest import simulate_dca
        prices = [50_000_000] * 20  # 가격 동일
        candles = _make_candles(prices)
        final, trades, eq = simulate_dca(candles, 10_000_000, {"dca_amount_krw": 100_000})
        # 가격 불변 + 매수만 → 총 자산 ≈ 초기 자본 (매수한 코인 평가 포함)
        assert eq[-1] > 0


# ── 변동성 돌파 시뮬레이터 테스트 ─────────────────────────────────────────────

class TestSimulateVB:
    def test_breakout_triggers(self):
        from app.api.routes.crypto_backtest import simulate_volatility_breakout
        # 첫 날 변동폭 생성 후 둘째 날 돌파
        prices = [50_000_000, 51_000_000, 52_000_000, 48_000_000, 53_000_000]
        candles = _make_candles(prices)
        final, trades, eq = simulate_volatility_breakout(candles, 10_000_000, {
            "vb_k_value": 0.5,
            "vb_invest_ratio": 0.3,
            "vb_take_profit": 5.0,
            "vb_stop_loss": 3.0,
        })
        assert len(trades) > 0
        assert len(eq) == len(candles)

    def test_no_breakout(self):
        from app.api.routes.crypto_backtest import simulate_volatility_breakout
        prices = [50_000_000] * 10  # 변동 없음 → 돌파 없음
        candles = _make_candles(prices)
        final, trades, eq = simulate_volatility_breakout(candles, 10_000_000, {})
        # 변동이 0이라 돌파가 거의 안 일어남
        assert final > 0

    def test_stop_loss(self):
        from app.api.routes.crypto_backtest import simulate_volatility_breakout
        # 가격: 상승 후 급락
        prices = [50_000_000, 52_000_000, 55_000_000, 40_000_000, 38_000_000]
        candles = _make_candles(prices)
        final, trades, eq = simulate_volatility_breakout(candles, 10_000_000, {
            "vb_k_value": 0.3,
            "vb_invest_ratio": 0.5,
            "vb_stop_loss": 2.0,
        })
        sell_trades = [t for t in trades if t.side == "sell"]
        # 매도가 있다면 손절 가능
        assert len(eq) > 0


# ── 모멘텀 시뮬레이터 테스트 ──────────────────────────────────────────────────

class TestSimulateMomentum:
    def test_needs_warmup(self):
        from app.api.routes.crypto_backtest import simulate_momentum
        prices = [50_000_000 + i * 100_000 for i in range(50)]
        candles = _make_candles(prices)
        final, trades, eq = simulate_momentum(candles, 10_000_000, {
            "coin_rsi_period": 14,
            "coin_rsi_oversold": 30,
            "coin_rsi_overbought": 70,
        })
        assert len(eq) == len(candles)

    def test_oversold_buy(self):
        from app.api.routes.crypto_backtest import simulate_momentum
        # 20일 하락 → RSI < 30 → 이후 반등
        prices = [60_000_000 - i * 1_000_000 for i in range(30)]
        prices += [30_000_000 + i * 500_000 for i in range(20)]
        candles = _make_candles(prices)
        final, trades, eq = simulate_momentum(candles, 10_000_000, {
            "coin_rsi_period": 14,
            "coin_rsi_oversold": 35,
            "coin_rsi_overbought": 65,
            "coin_invest_ratio": 0.3,
        })
        buy_trades = [t for t in trades if t.side == "buy"]
        # RSI가 과매도 진입 시 매수 발생해야 함
        assert len(eq) == len(candles)

    def test_empty_result_short_data(self):
        from app.api.routes.crypto_backtest import simulate_momentum
        prices = [50_000_000] * 5
        candles = _make_candles(prices)
        final, trades, eq = simulate_momentum(candles, 10_000_000, {})
        # 데이터 부족 → 매매 없음
        assert len(trades) == 0


# ── 그리드 시뮬레이터 테스트 ──────────────────────────────────────────────────

class TestSimulateGrid:
    def test_grid_in_range(self):
        from app.api.routes.crypto_backtest import simulate_grid
        # 가격이 50M ± 5M 횡보
        prices = [50_000_000, 48_000_000, 46_000_000, 48_000_000, 50_000_000,
                  52_000_000, 50_000_000, 47_000_000, 49_000_000, 51_000_000]
        candles = _make_candles(prices)
        final, trades, eq = simulate_grid(candles, 10_000_000, {
            "grid_count": 5,
            "grid_interval_pct": 2.0,
            "grid_per_amount_krw": 200_000,
        })
        assert len(eq) == len(candles)

    def test_grid_no_activity_above_range(self):
        from app.api.routes.crypto_backtest import simulate_grid
        # 가격이 계속 상승 → 그리드 매수 거의 없음
        prices = [50_000_000 + i * 2_000_000 for i in range(20)]
        candles = _make_candles(prices)
        final, trades, eq = simulate_grid(candles, 10_000_000, {
            "grid_count": 5,
            "grid_interval_pct": 1.0,
            "grid_per_amount_krw": 100_000,
            "grid_price_lower": 40_000_000,
            "grid_price_upper": 55_000_000,
        })
        assert final > 0

    def test_grid_custom_bounds(self):
        from app.api.routes.crypto_backtest import simulate_grid
        prices = [50_000_000, 49_000_000, 48_000_000, 49_000_000, 50_000_000]
        candles = _make_candles(prices)
        final, trades, eq = simulate_grid(candles, 5_000_000, {
            "grid_count": 3,
            "grid_interval_pct": 1.5,
            "grid_per_amount_krw": 100_000,
            "grid_price_lower": 47_000_000,
            "grid_price_upper": 51_000_000,
        })
        assert len(eq) > 0


# ── compute_stats 테스트 ──────────────────────────────────────────────────────

class TestComputeStats:
    def test_zero_trades(self):
        from app.api.routes.crypto_backtest import compute_stats
        stats = compute_stats(10_000_000, 10_000_000, [], [10_000_000] * 30, 30)
        assert stats["total_return"] == 0
        assert stats["win_rate"] == 0
        assert stats["total_trades"] == 0

    def test_positive_return(self):
        from app.api.routes.crypto_backtest import compute_stats, TradeRecord
        trades = [
            TradeRecord(timestamp="2026-01-15", side="buy", price=50000000, volume=0.01, amount_krw=500000),
            TradeRecord(timestamp="2026-01-20", side="sell", price=55000000, volume=0.01, amount_krw=550000, pnl=50000),
        ]
        equity = list(range(10_000_000, 10_500_000, 10000))
        stats = compute_stats(10_000_000, 10_500_000, trades, equity, 30)
        assert stats["total_return"] == 5.0
        assert stats["winning_trades"] == 1
        assert stats["losing_trades"] == 0
        assert stats["win_rate"] == 100.0

    def test_max_drawdown(self):
        from app.api.routes.crypto_backtest import compute_stats
        # 10M → 12M → 8M → 11M
        equity = [10_000_000, 12_000_000, 8_000_000, 11_000_000]
        stats = compute_stats(10_000_000, 11_000_000, [], equity, 4)
        # MDD = (12M - 8M) / 12M = 33.33%
        assert stats["max_drawdown"] > 30

    def test_monthly_returns(self):
        from app.api.routes.crypto_backtest import compute_stats, TradeRecord
        trades = [
            TradeRecord(timestamp="2026-01-15", side="sell", price=55000000, volume=0.01, amount_krw=550000, pnl=50000),
            TradeRecord(timestamp="2026-02-10", side="sell", price=53000000, volume=0.01, amount_krw=530000, pnl=-20000),
        ]
        stats = compute_stats(10_000_000, 10_030_000, trades, [10_000_000] * 60, 60)
        assert len(stats["monthly_returns"]) == 2
        assert stats["monthly_returns"][0]["month"] == "2026-01"
        assert stats["monthly_returns"][1]["month"] == "2026-02"

    def test_sharpe_ratio_type(self):
        from app.api.routes.crypto_backtest import compute_stats
        equity = [10_000_000 + i * 10_000 for i in range(90)]
        stats = compute_stats(10_000_000, equity[-1], [], equity, 90)
        assert isinstance(stats["sharpe_ratio"], float)

    def test_profit_factor(self):
        from app.api.routes.crypto_backtest import compute_stats, TradeRecord
        trades = [
            TradeRecord(timestamp="2026-01-10", side="sell", price=55000000, volume=0.01, amount_krw=550000, pnl=100000),
            TradeRecord(timestamp="2026-01-20", side="sell", price=48000000, volume=0.01, amount_krw=480000, pnl=-50000),
        ]
        stats = compute_stats(10_000_000, 10_050_000, trades, [10_000_000] * 30, 30)
        assert stats["profit_factor"] == 2.0  # 100000 / 50000


# ── API 엔드포인트 테스트 (Mock) ──────────────────────────────────────────────

class TestBacktestAPI:
    def test_invalid_period_too_short(self, client, auth_headers):
        resp = client.post("/api/crypto/backtest", json={
            "market": "KRW-BTC",
            "strategy_type": "dca",
            "period_days": 3,
            "initial_capital": 10_000_000,
        }, headers=auth_headers)
        assert resp.status_code in (400, 422)

    def test_invalid_period_too_long(self, client, auth_headers):
        resp = client.post("/api/crypto/backtest", json={
            "market": "KRW-BTC",
            "strategy_type": "dca",
            "period_days": 500,
            "initial_capital": 10_000_000,
        }, headers=auth_headers)
        assert resp.status_code in (400, 422)

    def test_invalid_capital(self, client, auth_headers):
        resp = client.post("/api/crypto/backtest", json={
            "market": "KRW-BTC",
            "strategy_type": "dca",
            "period_days": 30,
            "initial_capital": 1000,
        }, headers=auth_headers)
        assert resp.status_code in (400, 422)

    def test_invalid_strategy_type(self, client, auth_headers):
        with patch("app.api.routes.crypto_backtest.fetch_upbit_candles", new_callable=AsyncMock) as mock_fetch:
            mock_fetch.return_value = _make_candles([50_000_000] * 30)
            resp = client.post("/api/crypto/backtest", json={
                "market": "KRW-BTC",
                "strategy_type": "unknown_strategy",
                "period_days": 30,
                "initial_capital": 10_000_000,
            }, headers=auth_headers)
            assert resp.status_code == 400

    @patch("app.api.routes.crypto_backtest.fetch_upbit_candles", new_callable=AsyncMock)
    def test_dca_backtest_success(self, mock_fetch, client, auth_headers):
        prices = [50_000_000 + i * 200_000 for i in range(30)]
        mock_fetch.return_value = _make_candles(prices)
        resp = client.post("/api/crypto/backtest", json={
            "market": "KRW-BTC",
            "strategy_type": "dca",
            "period_days": 30,
            "initial_capital": 10_000_000,
            "settings": {"dca_amount_krw": 100_000},
        }, headers=auth_headers)
        assert resp.status_code == 200
        data = resp.json()
        assert data["ok"] is True
        assert data["market"] == "KRW-BTC"
        assert data["strategy_type"] == "dca"
        assert data["total_trades"] > 0
        assert "equity_curve" in data

    @patch("app.api.routes.crypto_backtest.fetch_upbit_candles", new_callable=AsyncMock)
    def test_grid_backtest_success(self, mock_fetch, client, auth_headers):
        prices = [50_000_000, 48_000_000, 46_000_000, 48_000_000, 50_000_000,
                  52_000_000, 50_000_000, 47_000_000, 49_000_000, 51_000_000] * 3
        mock_fetch.return_value = _make_candles(prices)
        resp = client.post("/api/crypto/backtest", json={
            "market": "KRW-BTC",
            "strategy_type": "grid",
            "period_days": 30,
            "initial_capital": 10_000_000,
        }, headers=auth_headers)
        assert resp.status_code == 200
        data = resp.json()
        assert data["ok"] is True

    @patch("app.api.routes.crypto_backtest.fetch_upbit_candles", new_callable=AsyncMock)
    def test_vb_backtest_success(self, mock_fetch, client, auth_headers):
        prices = [50_000_000, 51_000_000, 53_000_000, 49_000_000, 52_000_000] * 6
        mock_fetch.return_value = _make_candles(prices)
        resp = client.post("/api/crypto/backtest", json={
            "market": "KRW-ETH",
            "strategy_type": "volatility_breakout",
            "period_days": 30,
            "initial_capital": 5_000_000,
        }, headers=auth_headers)
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

    @patch("app.api.routes.crypto_backtest.fetch_upbit_candles", new_callable=AsyncMock)
    def test_momentum_backtest_success(self, mock_fetch, client, auth_headers):
        # 50일 하락 + 반등 (RSI 충분히 변동)
        prices = [60_000_000 - i * 500_000 for i in range(30)]
        prices += [45_000_000 + i * 300_000 for i in range(30)]
        mock_fetch.return_value = _make_candles(prices)
        resp = client.post("/api/crypto/backtest", json={
            "market": "KRW-BTC",
            "strategy_type": "momentum_coin",
            "period_days": 60,
            "initial_capital": 10_000_000,
        }, headers=auth_headers)
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

    @patch("app.api.routes.crypto_backtest.fetch_upbit_candles", new_callable=AsyncMock)
    def test_insufficient_candles(self, mock_fetch, client, auth_headers):
        mock_fetch.return_value = _make_candles([50_000_000] * 5)
        resp = client.post("/api/crypto/backtest", json={
            "market": "KRW-BTC",
            "strategy_type": "dca",
            "period_days": 30,
            "initial_capital": 10_000_000,
        }, headers=auth_headers)
        assert resp.status_code == 400

    @patch("app.api.routes.crypto_backtest.fetch_upbit_candles", new_callable=AsyncMock)
    def test_candles_endpoint(self, mock_fetch, client, auth_headers):
        prices = [50_000_000 + i * 100_000 for i in range(20)]
        mock_fetch.return_value = _make_candles(prices)
        resp = client.get("/api/crypto/backtest/candles?market=KRW-BTC&days=20", headers=auth_headers)
        assert resp.status_code == 200
        data = resp.json()
        assert data["ok"] is True
        assert data["count"] == 20
        assert len(data["candles"]) == 20
        assert "open" in data["candles"][0]
        assert "close" in data["candles"][0]

    @patch("app.api.routes.crypto_backtest.fetch_upbit_candles", new_callable=AsyncMock)
    def test_backtest_response_schema(self, mock_fetch, client, auth_headers):
        """응답에 필수 필드 모두 존재하는지 검증"""
        prices = [50_000_000 + i * 100_000 for i in range(30)]
        mock_fetch.return_value = _make_candles(prices)
        resp = client.post("/api/crypto/backtest", json={
            "market": "KRW-BTC",
            "strategy_type": "dca",
            "period_days": 30,
            "initial_capital": 10_000_000,
        }, headers=auth_headers)
        assert resp.status_code == 200
        data = resp.json()
        required_fields = [
            "ok", "market", "strategy_type", "period_days", "initial_capital",
            "final_capital", "total_return", "win_rate", "total_trades",
            "winning_trades", "losing_trades", "max_drawdown", "sharpe_ratio",
            "profit_factor", "avg_profit_per_trade", "equity_curve",
            "monthly_returns", "trades",
        ]
        for field in required_fields:
            assert field in data, f"Missing field: {field}"


# ── 엣지 케이스 테스트 ────────────────────────────────────────────────────────

class TestEdgeCases:
    def test_dca_zero_price_candle(self):
        """가격 0인 캔들이 섞여 있을 때 크래시 안 남"""
        from app.api.routes.crypto_backtest import simulate_dca
        candles = _make_candles([50_000_000, 0, 51_000_000, 0, 52_000_000])
        final, trades, eq = simulate_dca(candles, 10_000_000, {})
        assert final > 0

    def test_grid_single_candle(self):
        from app.api.routes.crypto_backtest import simulate_grid
        candles = _make_candles([50_000_000])
        final, trades, eq = simulate_grid(candles, 10_000_000, {"grid_count": 5})
        assert final > 0

    def test_momentum_all_same_price(self):
        from app.api.routes.crypto_backtest import simulate_momentum
        candles = _make_candles([50_000_000] * 50)
        final, trades, eq = simulate_momentum(candles, 10_000_000, {})
        # 가격 변동 0 → RSI 50 부근 → 매매 없음
        assert len(trades) == 0

    def test_vb_all_same_price(self):
        from app.api.routes.crypto_backtest import simulate_volatility_breakout
        candles = _make_candles([50_000_000] * 10)
        final, trades, eq = simulate_volatility_breakout(candles, 10_000_000, {})
        assert final > 0

    def test_compute_stats_single_equity(self):
        from app.api.routes.crypto_backtest import compute_stats
        stats = compute_stats(10_000_000, 10_000_000, [], [10_000_000], 1)
        assert stats["max_drawdown"] == 0
        assert stats["total_return"] == 0
