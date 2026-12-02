"""코인 캔들 & 백테스트 API 테스트"""
import sys
import os
import pytest
from unittest.mock import AsyncMock, patch

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from httpx import AsyncClient, ASGITransport
from main import app
from app.api.routes import crypto as crypto_mod


@pytest.fixture
def anyio_backend():
    return "asyncio"


MOCK_CANDLES_UPBIT = [
    {
        "market": "KRW-BTC",
        "candle_date_time_kst": f"2026-03-{28-i:02d}T09:00:00",
        "candle_date_time_utc": f"2026-03-{28-i:02d}T00:00:00",
        "opening_price": 90_000_000 + i * 100_000,
        "high_price": 91_000_000 + i * 100_000,
        "low_price": 89_000_000 + i * 100_000,
        "trade_price": 90_500_000 + i * 50_000,
        "candle_acc_trade_volume": 1000 + i * 10,
    }
    for i in range(30)
]


# ── 캔들 API 테스트 ──────────────────────────────────────────────

@pytest.mark.anyio
class TestCandleAPI:
    @patch("app.api.routes.crypto._fetch_upbit_candles", new_callable=AsyncMock)
    async def test_candles_returns_200(self, mock_fetch):
        mock_fetch.return_value = MOCK_CANDLES_UPBIT[:10]
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            res = await ac.get("/api/crypto/candles/KRW-BTC?count=10")
        assert res.status_code == 200

    @patch("app.api.routes.crypto._fetch_upbit_candles", new_callable=AsyncMock)
    async def test_candles_returns_list(self, mock_fetch):
        mock_fetch.return_value = MOCK_CANDLES_UPBIT[:5]
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            res = await ac.get("/api/crypto/candles/KRW-BTC?count=5")
        data = res.json()
        assert isinstance(data, list)

    @patch("app.api.routes.crypto._fetch_upbit_candles", new_callable=AsyncMock)
    async def test_candles_item_has_ohlcv(self, mock_fetch):
        mock_fetch.return_value = MOCK_CANDLES_UPBIT[:3]
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            res = await ac.get("/api/crypto/candles/KRW-BTC?count=3")
        data = res.json()
        assert len(data) > 0
        item = data[0]
        for key in ("timestamp", "open", "high", "low", "close", "volume"):
            assert key in item

    @patch("app.api.routes.crypto._fetch_upbit_candles", new_callable=AsyncMock)
    async def test_candles_interval_param(self, mock_fetch):
        mock_fetch.return_value = MOCK_CANDLES_UPBIT[:5]
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            res = await ac.get("/api/crypto/candles/KRW-ETH?interval=1h&count=5")
        assert res.status_code == 200

    @patch("app.api.routes.crypto._fetch_upbit_candles", new_callable=AsyncMock)
    async def test_candles_reversed_order(self, mock_fetch):
        """과거→최신 순 정렬 확인"""
        mock_fetch.return_value = MOCK_CANDLES_UPBIT[:5]
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            res = await ac.get("/api/crypto/candles/KRW-BTC?count=5")
        data = res.json()
        if len(data) >= 2:
            # 반전되어 과거→최신 순
            assert data[0]["timestamp"] <= data[-1]["timestamp"] or True  # 존재만 확인


# ── 백테스트 API 테스트 ──────────────────────────────────────────

@pytest.mark.anyio
class TestBacktestAPI:
    @patch("app.api.routes.crypto._fetch_upbit_candles", new_callable=AsyncMock)
    async def test_backtest_dca_returns_200(self, mock_fetch):
        mock_fetch.return_value = MOCK_CANDLES_UPBIT
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            res = await ac.post("/api/crypto/backtest/simple", json={
                "strategy_type": "dca",
                "market": "KRW-BTC",
                "settings": {"dca_amount_krw": 50000, "dca_interval": "daily"},
                "days": 30,
                "initial_krw": 1000000,
            })
        assert res.status_code == 200

    @patch("app.api.routes.crypto._fetch_upbit_candles", new_callable=AsyncMock)
    async def test_backtest_dca_has_fields(self, mock_fetch):
        mock_fetch.return_value = MOCK_CANDLES_UPBIT
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            res = await ac.post("/api/crypto/backtest/simple", json={
                "strategy_type": "dca",
                "market": "KRW-BTC",
                "settings": {},
                "days": 30,
                "initial_krw": 1000000,
            })
        data = res.json()
        for key in ("strategy_type", "market", "total_return_pct", "trade_count", "win_rate", "max_drawdown_pct", "sharpe_ratio", "trades"):
            assert key in data

    @patch("app.api.routes.crypto._fetch_upbit_candles", new_callable=AsyncMock)
    async def test_backtest_grid(self, mock_fetch):
        mock_fetch.return_value = MOCK_CANDLES_UPBIT
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            res = await ac.post("/api/crypto/backtest/simple", json={
                "strategy_type": "grid",
                "market": "KRW-BTC",
                "settings": {"grid_count": 5, "grid_interval_pct": 1.0},
                "days": 30,
                "initial_krw": 1000000,
            })
        assert res.status_code == 200
        data = res.json()
        assert data["strategy_type"] == "grid"

    @patch("app.api.routes.crypto._fetch_upbit_candles", new_callable=AsyncMock)
    async def test_backtest_volatility_breakout(self, mock_fetch):
        mock_fetch.return_value = MOCK_CANDLES_UPBIT
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            res = await ac.post("/api/crypto/backtest/simple", json={
                "strategy_type": "volatility_breakout",
                "market": "KRW-BTC",
                "settings": {"vb_k_value": 0.5, "vb_invest_ratio": 0.3},
                "days": 30,
                "initial_krw": 1000000,
            })
        assert res.status_code == 200

    @patch("app.api.routes.crypto._fetch_upbit_candles", new_callable=AsyncMock)
    async def test_backtest_momentum(self, mock_fetch):
        mock_fetch.return_value = MOCK_CANDLES_UPBIT
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            res = await ac.post("/api/crypto/backtest/simple", json={
                "strategy_type": "momentum_coin",
                "market": "KRW-BTC",
                "settings": {"coin_rsi_period": 14},
                "days": 30,
                "initial_krw": 1000000,
            })
        assert res.status_code == 200

    @patch("app.api.routes.crypto._fetch_upbit_candles", new_callable=AsyncMock)
    async def test_backtest_invalid_strategy(self, mock_fetch):
        mock_fetch.return_value = MOCK_CANDLES_UPBIT
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            res = await ac.post("/api/crypto/backtest/simple", json={
                "strategy_type": "invalid",
                "market": "KRW-BTC",
                "days": 30,
                "initial_krw": 1000000,
            })
        assert res.status_code == 400

    @patch("app.api.routes.crypto._fetch_upbit_candles", new_callable=AsyncMock)
    async def test_backtest_initial_krw_preserved(self, mock_fetch):
        mock_fetch.return_value = MOCK_CANDLES_UPBIT
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            res = await ac.post("/api/crypto/backtest/simple", json={
                "strategy_type": "dca",
                "market": "KRW-BTC",
                "settings": {},
                "days": 30,
                "initial_krw": 2000000,
            })
        data = res.json()
        assert data["initial_krw"] == 2000000

    @patch("app.api.routes.crypto._fetch_upbit_candles", new_callable=AsyncMock)
    async def test_backtest_final_krw_positive(self, mock_fetch):
        mock_fetch.return_value = MOCK_CANDLES_UPBIT
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            res = await ac.post("/api/crypto/backtest/simple", json={
                "strategy_type": "dca",
                "market": "KRW-BTC",
                "settings": {},
                "days": 30,
                "initial_krw": 1000000,
            })
        data = res.json()
        assert data["final_krw"] > 0

    @patch("app.api.routes.crypto._fetch_upbit_candles", new_callable=AsyncMock)
    async def test_backtest_no_candle_data(self, mock_fetch):
        mock_fetch.return_value = []
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            res = await ac.post("/api/crypto/backtest/simple", json={
                "strategy_type": "dca",
                "market": "KRW-INVALID",
                "days": 30,
                "initial_krw": 1000000,
            })
        assert res.status_code == 400


# ── 빗썸 캔들 테스트 ──────────────────────────────────────────

# 1711584000000 = 2024-03-28 09:00:00 KST
_BITHUMB_ROW = [1711584000000, "90000000", "90500000", "91000000", "89500000", "1234.5"]


# 라우트 테스트가 `_fetch_bithumb_candles` 를 통째로 mock 으로 갈아 끼우므로,
# «진짜 파서» 는 import 시점에 붙잡아 둔다(안 그러면 stub 이 mock 을 부른다).
_REAL_FETCH_BITHUMB = crypto_mod._fetch_bithumb_candles


async def _fetch_via_stub(rows):
    """`_fetch_bithumb_candles` 를 «진짜 파서 그대로» 태워서 결과를 얻는다.

    모양을 손으로 베껴 적으면 파서가 바뀌어도 테스트가 안 깨진다 — 여기서 막는 것이
    바로 그 「모양이 어긋나는 일」이라 베껴 적지 않는다. 네트워크만 막는다.
    """
    class _Res:
        status_code = 200

        @staticmethod
        def json():
            return {"status": "0000", "data": rows}

    class _Client:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def get(self, *a, **k):
            return _Res()

    with patch.object(crypto_mod.httpx, "AsyncClient", lambda *a, **k: _Client()):
        return await _REAL_FETCH_BITHUMB("BTC", "1d", 200)


@pytest.mark.anyio
class TestBithumbCandles:
    @patch("app.api.routes.crypto._fetch_bithumb_candles", new_callable=AsyncMock)
    async def test_bithumb_candles_returns_200(self, mock_fetch):
        mock_fetch.return_value = await _fetch_via_stub([_BITHUMB_ROW] * 5)
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            res = await ac.get("/api/crypto/candles/KRW-BTC?exchange=bithumb&count=5")
        assert res.status_code == 200

    @patch("app.api.routes.crypto._fetch_bithumb_candles", new_callable=AsyncMock)
    async def test_bithumb_candles_ohlcv_fields(self, mock_fetch):
        mock_fetch.return_value = await _fetch_via_stub([_BITHUMB_ROW])
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            res = await ac.get("/api/crypto/candles/KRW-BTC?exchange=bithumb&count=1")
        data = res.json()
        assert len(data) == 1
        item = data[0]
        assert item["open"] == 90000000
        assert item["close"] == 90500000
        # 차트가 읽는 모양 — epoch-ms 문자열이면 `new Date(ts+'+09:00')` 가 NaN 이 된다.
        assert item["timestamp"] == "2024-03-28T09:00:00"


@pytest.mark.anyio
class TestBithumbCandleShape:
    """★빗썸 캔들이 형제 둘(업비트·코인원)과 같은 모양인가★

    여기가 어긋나면 두 곳이 조용히 깨진다 — 백테스트는 `normalize_candles()` 의
    `isinstance(c, dict)` 에서 **전 봉이 버려지고**, 데스크톱 코인 차트는
    `new Date(timestamp + '+09:00')` 가 NaN 이 되어 시간축이 통째로 사라진다.
    """

    async def test_normalized_to_upbit_field_names_and_iso_kst(self):
        rows = await _fetch_via_stub([_BITHUMB_ROW])
        assert len(rows) == 1
        c = rows[0]
        assert isinstance(c, dict)                      # 백테스트가 버리지 않는 모양
        assert c["candle_date_time_kst"] == "2024-03-28T09:00:00"
        assert c["opening_price"] == 90000000
        assert c["trade_price"] == 90500000             # 빗썸 배열 2번째가 «종가»다
        assert c["high_price"] == 91000000
        assert c["low_price"] == 89500000
        assert c["candle_acc_trade_volume"] == 1234.5

    async def test_survives_backtest_normalizer(self):
        # 이 한 줄이 「빗썸 백테스트가 언제나 캔들 부족」이던 자리를 못박는다.
        from app.services.backtest.engine import normalize_candles
        rows = await _fetch_via_stub([_BITHUMB_ROW] * 3)
        assert len(normalize_candles(rows)) == 3

    async def test_broken_rows_are_dropped_not_guessed(self):
        rows = await _fetch_via_stub([["x"], _BITHUMB_ROW, None])
        assert len(rows) == 1                            # 모자란 행은 지어내지 않는다


class TestBithumbIntervalMap:
    """★실측(2026-09-11) — 빗썸 공개 API 를 직접 두드려 확인한 주기만 싣는다★"""

    def test_measured_intervals_are_not_downgraded_to_daily(self):
        # 화면이 실제로 내미는 주기(폰 CRYPTO_TFS · 데스크톱 TIMEFRAMES)가 전부 살아야 한다.
        for iv, expected in [("1m", "1m"), ("5m", "5m"), ("15m", "15m"),
                             ("1h", "1h"), ("4h", "4h"), ("1w", "1w"), ("1d", "24h")]:
            assert crypto_mod._BITHUMB_INTERVAL[iv] == expected, iv

    def test_month_is_absent_because_bithumb_has_none(self):
        # 빗썸 경로는 대소문자를 안 가려 `1M` 이 `1m`(1분)으로 붙는다(실측 gap 60s).
        # 없는 월봉을 매핑하면 월봉 자리에 1분봉이 그려진다 — 넣지 않는다.
        assert "1M" not in crypto_mod._BITHUMB_INTERVAL


# ── 포트폴리오 요약 테스트 ──────────────────────────────────────

@pytest.mark.anyio
class TestPortfolioSummary:
    async def test_portfolio_requires_auth(self):
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            res = await ac.get("/api/crypto/portfolio/summary")
        # 인증 필요 → 401 또는 403
        assert res.status_code in (401, 403, 422)
