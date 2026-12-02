"""
선물 거래 API 라우터 테스트 (test_futures_api.py)

테스트 항목:
1. GET /api/futures/positions — 포지션 목록 조회
2. GET /api/futures/ticker/{symbol} — 시세 조회
3. GET /api/futures/tickers — 멀티 시세 조회
4. POST /api/futures/order — 선물 주문 (롱/숏)
5. POST /api/futures/leverage — 레버리지 설정 (범위 검증 포함)
6. GET /api/futures/funding-rate/{symbol} — 펀딩비 조회
7. DELETE /api/futures/position/{symbol} — 포지션 청산
8. GET /api/futures/balance — 잔고 조회
"""

import pytest
from unittest.mock import AsyncMock, patch, MagicMock
from fastapi.testclient import TestClient


# ── 앱 픽스처 ──────────────────────────────────────────────────────────────────

@pytest.fixture
def client():
    """TestClient — futures 라우터 포함 앱"""
    from main import app
    return TestClient(app)


@pytest.fixture
def mock_adapter():
    """CCXTAdapter Mock"""
    adapter = MagicMock()
    adapter.exchange_id = "tapbit"
    adapter._mock = True

    # 비동기 메서드 설정
    adapter.get_positions = AsyncMock(return_value=[
        {
            "symbol": "BTC/USDT:USDT",
            "side": "long",
            "size": 0.01,
            "entry_price": 85_000_000,
            "unrealized_pnl": 50000,
            "leverage": 10,
            "liquidation_price": 77_000_000,
        }
    ])
    adapter.get_ticker = AsyncMock(return_value={
        "symbol": "BTC/USDT:USDT",
        "last": 85_000_000.0,
        "bid": 84_990_000.0,
        "ask": 85_010_000.0,
        "high": 86_000_000.0,
        "low": 84_000_000.0,
        "volume": 1250.5,
        "timestamp": 1700000000000,
    })
    adapter.get_tickers = AsyncMock(return_value={
        "BTC/USDT:USDT": {"last": 85_000_000.0},
        "ETH/USDT:USDT": {"last": 4_500_000.0},
    })
    adapter.create_order = AsyncMock(return_value={
        "id": "order_001",
        "symbol": "BTC/USDT:USDT",
        "side": "buy",
        "amount": 0.01,
        "price": 85_000_000.0,
        "status": "open",
    })
    adapter.set_leverage = AsyncMock(return_value={"leverage": 10, "symbol": "BTC/USDT:USDT"})
    adapter.get_funding_rate = AsyncMock(return_value={
        "symbol": "BTC/USDT:USDT",
        "fundingRate": 0.0001,
        "nextFundingTime": 1700100000000,
    })
    adapter.close_position = AsyncMock(return_value={
        "id": "close_001",
        "symbol": "BTC/USDT:USDT",
        "side": "sell",
        "status": "closed",
    })
    adapter.get_balance = AsyncMock(return_value={
        "USDT": {"free": 5000.0, "used": 1000.0, "total": 6000.0}
    })
    return adapter


# ══════════════════════════════════════════════════════════════════════════════
# 1. 포지션 조회
# ══════════════════════════════════════════════════════════════════════════════

class TestGetPositions:

    def test_get_positions_success(self, client, mock_adapter):
        """포지션 목록 조회 성공"""
        with patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.get("/api/futures/positions?exchange=tapbit")
        assert resp.status_code == 200
        data = resp.json()
        assert "positions" in data
        assert data["exchange"] == "tapbit"

    def test_get_positions_has_required_fields(self, client, mock_adapter):
        """포지션 항목에 필수 필드 존재"""
        with patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.get("/api/futures/positions")
        positions = resp.json()["positions"]
        assert len(positions) > 0
        pos = positions[0]
        assert "symbol" in pos
        assert "side" in pos
        assert "size" in pos


# ══════════════════════════════════════════════════════════════════════════════
# 2. 시세 조회
# ══════════════════════════════════════════════════════════════════════════════

class TestGetTicker:

    def test_get_ticker_btc(self, client, mock_adapter):
        """BTC/USDT:USDT 시세 조회"""
        with patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.get("/api/futures/ticker/BTC%2FUSDT%3AUSDT")
        assert resp.status_code == 200
        ticker = resp.json()["ticker"]
        assert "last" in ticker
        assert ticker["last"] > 0

    def test_get_ticker_returns_exchange(self, client, mock_adapter):
        """응답에 exchange 필드 포함"""
        with patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.get("/api/futures/ticker/BTC%2FUSDT%3AUSDT?exchange=bybit")
        assert resp.json()["exchange"] == "bybit"


class TestTickerMarketType:
    """★현물을 물으면 현물 시세가 나가야 한다★ (2026-08-28)

    공개 클라이언트가 `defaultType='future'` 하나뿐이라, 콜론 없는 현물 심볼
    (`BTC/USDT`)도 선물 마켓으로 풀렸다. 바이낸스 공개 API 실측으로 두 값이
    실제로 다르다는 것을 확인했다 — 선물 80,153.6 / 24h 13,198,272,700 USDT vs
    현물 80,184.65 / 24h 1,297,965,790 USDT. 글로벌 **현물** 인스턴스 고객의
    화면에 현물 라벨을 달고 선물 숫자가 찍히고 있었다(§178).
    """

    def test_market_type_for(self):
        from app.api.routes.futures import market_type_for
        assert market_type_for("BTC/USDT:USDT") == "future"
        assert market_type_for("ETH/USDT:USDT") == "future"
        assert market_type_for("BTC/USDT") == "spot"
        assert market_type_for("SOL/USDT") == "spot"

    def test_spot_symbol_uses_spot_client(self, client, mock_adapter):
        """현물 심볼은 spot 클라이언트로 조회한다."""
        seen = {}

        def fake_public(exchange, market_type="future"):
            seen["market_type"] = market_type
            ex = MagicMock()
            ex.fetch_ticker = AsyncMock(return_value={"last": 80184.65, "quoteVolume": 1297965790.9})
            return ex

        with patch("app.api.routes.futures._public_exchange", side_effect=fake_public),              patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.get("/api/futures/ticker/BTC%2FUSDT?exchange=binance")
        assert resp.status_code == 200
        assert seen["market_type"] == "spot"
        body = resp.json()
        assert body["source"] == "public"
        assert body["market_type"] == "spot"
        assert body["ticker"]["last"] == 80184.65

    def test_perp_symbol_uses_future_client(self, client, mock_adapter):
        """무기한 선물 심볼은 예전 그대로 future 클라이언트다 — 회귀 방지."""
        seen = {}

        def fake_public(exchange, market_type="future"):
            seen["market_type"] = market_type
            ex = MagicMock()
            ex.fetch_ticker = AsyncMock(return_value={"last": 80153.6, "quoteVolume": 13198272700.9})
            return ex

        with patch("app.api.routes.futures._public_exchange", side_effect=fake_public),              patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.get("/api/futures/ticker/BTC%2FUSDT%3AUSDT?exchange=binance")
        assert resp.status_code == 200
        assert seen["market_type"] == "future"
        assert resp.json()["market_type"] == "future"

    def test_public_exchange_caches_per_market_type(self):
        """spot·future 인스턴스를 **따로** 캐시한다.

        한 인스턴스의 `defaultType` 을 바꿔 쓰면 이미 로드된 마켓 표가 남아
        다음 호출이 조용히 틀린 시장을 가리킨다.
        """
        from app.api.routes import futures as mod
        spot = mod._public_exchange("binance", "spot")
        perp = mod._public_exchange("binance", "future")
        if spot is None or perp is None:
            pytest.skip("ccxt 미설치 환경")
        assert spot is not perp
        assert spot.options.get("defaultType") == "spot"
        assert perp.options.get("defaultType") == "future"
        # 같은 조합은 같은 인스턴스여야 한다(재생성 금지 — 레이트리밋 상태를 잃는다)
        assert mod._public_exchange("binance", "spot") is spot

    def test_spot_candles_use_spot_client(self, client):
        """캔들도 같은 잣대 — 현물 심볼이면 현물 캔들이다.

        여기만 예전 규칙으로 두면 맨 위 현재가는 현물인데 그 아래 차트는 선물이
        되어, 한 화면이 서로 다른 시장의 값을 동시에 말한다.
        """
        seen = {}

        def fake_public(exchange, market_type="future"):
            seen["market_type"] = market_type
            ex = MagicMock()
            ex.fetch_ohlcv = AsyncMock(return_value=[[1_700_000_000_000, 1, 2, 0.5, 1.5, 10]])
            return ex

        with patch("app.api.routes.futures._public_exchange", side_effect=fake_public):
            resp = client.get("/api/futures/candles/BTC%2FUSDT?exchange=binance&interval=1h")
        assert resp.status_code == 200
        assert seen["market_type"] == "spot"
        body = resp.json()
        assert body["source"] == "public"
        assert body["market_type"] == "spot"
        assert len(body["candles"]) == 1

    def test_perp_candles_still_use_future_client(self, client):
        """무기한 선물 캔들은 예전 그대로 — 회귀 방지."""
        seen = {}

        def fake_public(exchange, market_type="future"):
            seen["market_type"] = market_type
            ex = MagicMock()
            ex.fetch_ohlcv = AsyncMock(return_value=[])
            return ex

        with patch("app.api.routes.futures._public_exchange", side_effect=fake_public):
            resp = client.get("/api/futures/candles/BTC%2FUSDT%3AUSDT?exchange=binance")
        assert resp.status_code == 200
        assert seen["market_type"] == "future"

    def test_mock_fallback_also_reports_market_type(self, client, mock_adapter):
        """공개 조회가 안 되는 거래소도 어느 시장으로 읽었는지 밝힌다."""
        with patch("app.api.routes.futures._public_exchange", return_value=None),              patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.get("/api/futures/ticker/BTC%2FUSDT?exchange=tapbit")
        assert resp.status_code == 200
        body = resp.json()
        assert body["source"] == "mock"
        assert body["market_type"] == "spot"


# ══════════════════════════════════════════════════════════════════════════════
# 3. 멀티 시세 조회
# ══════════════════════════════════════════════════════════════════════════════

class TestGetTickers:

    def test_get_tickers_success(self, client, mock_adapter):
        """여러 심볼 시세 일괄 조회"""
        with patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.get("/api/futures/tickers")
        assert resp.status_code == 200
        assert "tickers" in resp.json()

    def test_tickers_not_empty(self, client, mock_adapter):
        """시세 결과가 비어있지 않아야 한다"""
        with patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.get("/api/futures/tickers")
        assert len(resp.json()["tickers"]) > 0


# ══════════════════════════════════════════════════════════════════════════════
# 4. 선물 주문
# ══════════════════════════════════════════════════════════════════════════════

class TestCreateFuturesOrder:

    def test_long_order_success(self, client, mock_adapter):
        """롱 주문 성공"""
        with patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.post("/api/futures/order", json={
                "exchange": "tapbit",
                "symbol": "BTC/USDT:USDT",
                "side": "buy",
                "amount": 0.01,
                "price": 85_000_000,
                "order_type": "limit",
                "leverage": 10,
            })
        assert resp.status_code == 200
        order = resp.json()["order"]
        assert order["side"] == "buy"
        assert "id" in order

    def test_short_order_with_tp_sl(self, client, mock_adapter):
        """숏 주문 + TP/SL 파라미터"""
        with patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.post("/api/futures/order", json={
                "exchange": "tapbit",
                "symbol": "ETH/USDT:USDT",
                "side": "sell",
                "amount": 0.1,
                "take_profit": 4_000_000,
                "stop_loss": 5_000_000,
            })
        assert resp.status_code == 200
        # TP/SL 설정 시 create_order 호출 확인
        mock_adapter.create_order.assert_called_once()


# ══════════════════════════════════════════════════════════════════════════════
# 5. 레버리지 설정
# ══════════════════════════════════════════════════════════════════════════════

class TestSetLeverage:

    def test_set_leverage_valid(self, client, mock_adapter):
        """정상 레버리지(10) 설정"""
        with patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.post("/api/futures/leverage", json={
                "exchange": "tapbit",
                "symbol": "BTC/USDT:USDT",
                "leverage": 10,
            })
        assert resp.status_code == 200
        assert resp.json()["leverage"] == 10

    def test_set_leverage_too_high(self, client, mock_adapter):
        """레버리지 126 → 400 에러"""
        with patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.post("/api/futures/leverage", json={
                "exchange": "tapbit",
                "symbol": "BTC/USDT:USDT",
                "leverage": 126,
            })
        assert resp.status_code == 400

    def test_set_leverage_zero(self, client, mock_adapter):
        """레버리지 0 → 400 에러"""
        with patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.post("/api/futures/leverage", json={
                "exchange": "tapbit",
                "symbol": "BTC/USDT:USDT",
                "leverage": 0,
            })
        assert resp.status_code == 400

    def test_set_leverage_max_valid(self, client, mock_adapter):
        """최대 허용 레버리지(125) 설정"""
        with patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.post("/api/futures/leverage", json={
                "exchange": "tapbit",
                "symbol": "BTC/USDT:USDT",
                "leverage": 125,
            })
        assert resp.status_code == 200


# ══════════════════════════════════════════════════════════════════════════════
# 6. 펀딩비 조회
# ══════════════════════════════════════════════════════════════════════════════

class TestGetFundingRate:

    def test_get_funding_rate_success(self, client, mock_adapter):
        """펀딩비 조회 성공"""
        with patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.get("/api/futures/funding-rate/BTC%2FUSDT%3AUSDT")
        assert resp.status_code == 200
        data = resp.json()
        # fundingRate는 dict 또는 float 모두 허용 (어댑터 구현에 따라 다름)
        assert "fundingRate" in data
        assert data["fundingRate"] is not None

    def test_funding_rate_has_next_time(self, client, mock_adapter):
        """펀딩비 응답에 다음 펀딩 시간 포함"""
        with patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.get("/api/futures/funding-rate/BTC%2FUSDT%3AUSDT")
        assert "nextFundingTime" in resp.json()["fundingRate"]


# ══════════════════════════════════════════════════════════════════════════════
# 7. 포지션 청산
# ══════════════════════════════════════════════════════════════════════════════

class TestClosePosition:

    def test_close_long_position(self, client, mock_adapter):
        """롱 포지션 청산"""
        with patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.delete("/api/futures/position/BTC%2FUSDT%3AUSDT?side=long")
        assert resp.status_code == 200
        assert "result" in resp.json()

    def test_close_position_returns_symbol(self, client, mock_adapter):
        """청산 응답에 symbol 포함"""
        with patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.delete("/api/futures/position/ETH%2FUSDT%3AUSDT?side=short")
        assert resp.json()["symbol"] == "ETH/USDT:USDT"


# ══════════════════════════════════════════════════════════════════════════════
# 8. 잔고 조회
# ══════════════════════════════════════════════════════════════════════════════

class TestGetFuturesBalance:

    def test_get_balance_success(self, client, mock_adapter):
        """선물 잔고 조회 성공"""
        with patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.get("/api/futures/balance")
        assert resp.status_code == 200
        balance = resp.json()["balance"]
        assert "USDT" in balance

    def test_balance_has_free_and_total(self, client, mock_adapter):
        """잔고에 free/total 필드 존재"""
        with patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.get("/api/futures/balance")
        usdt = resp.json()["balance"]["USDT"]
        assert "free" in usdt
        assert "total" in usdt
        assert usdt["total"] >= usdt["free"]


# ══════════════════════════════════════════════════════════════════════════════
# 9. 주문 취소
# ══════════════════════════════════════════════════════════════════════════════

class TestCancelFuturesOrder:

    def test_cancel_order_success(self, client, mock_adapter):
        """선물 주문 취소 성공"""
        mock_adapter.cancel_order = AsyncMock(return_value={
            "id": "order_001",
            "symbol": "BTC/USDT:USDT",
            "status": "canceled",
        })
        with patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.request(
                "DELETE",
                "/api/futures/order",
                json={
                    "exchange": "tapbit",
                    "order_id": "order_001",
                    "symbol": "BTC/USDT:USDT",
                },
            )
        assert resp.status_code == 200
        data = resp.json()
        assert data["canceled"]["id"] == "order_001"
        assert data["canceled"]["status"] == "canceled"
        assert data["exchange"] == "tapbit"

    def test_cancel_order_missing_params(self, client, mock_adapter):
        """order_id/symbol 누락 시 400 반환"""
        with patch("app.api.routes.futures._get_adapter", return_value=mock_adapter):
            resp = client.request(
                "DELETE",
                "/api/futures/order",
                json={"exchange": "tapbit", "order_id": "", "symbol": ""},
            )
        assert resp.status_code == 400
        assert "필수" in resp.json()["detail"]


class TestGlobalOrderbook:
    """★글로벌 현물/선물 호가 — 종전에는 라우트가 아예 없었다★ (2026-08-28)

    데스크톱 호가창은 글로벌 인스턴스에서 "USDT 마켓 호가 준비 중" 빈 상자였다
    (`OrderBook.tsx` `mode === 'coin_global'`). KRW 코인·국내주식 고객은 호가를
    보고 클릭해 진입가를 잡는데 글로벌만 그 손이 닿지 않았다.
    실측(바이낸스 공개 API, 2026-08-28 09:18 KST): 현물 BTC/USDT 매도1 80,393.10 ·
    매수1 80,393.09 / 무기한 BTC/USDT:USDT 매도1 80,365.0 · 매수1 80,364.9 —
    **두 시장의 호가는 다르다.** 그래서 티커·캔들과 같은 잣대로 시장을 고른다.
    """

    def test_spot_symbol_uses_spot_client(self, client):
        """현물 심볼(콜론 없음)은 현물 호가로 나간다."""
        seen = {}

        def fake_public(exchange, market_type="future"):
            seen["market_type"] = market_type
            ex = MagicMock()
            ex.fetch_order_book = AsyncMock(return_value={
                "asks": [[80393.1, 0.01853], [80393.11, 0.00083]],
                "bids": [[80393.09, 5.68585], [80393.08, 2.21442]],
                "timestamp": None,
            })
            return ex

        with patch("app.api.routes.futures._public_exchange", side_effect=fake_public):
            resp = client.get("/api/futures/orderbook/BTC%2FUSDT?exchange=binance")
        assert resp.status_code == 200
        assert seen["market_type"] == "spot"
        body = resp.json()
        assert body["source"] == "public"
        assert body["market_type"] == "spot"
        # KRW 호가(/api/crypto/orderbook)와 같은 모양이어야 화면이 한 벌로 그린다
        assert body["asks"][0] == {"price": 80393.1, "quantity": 0.01853}
        assert body["bids"][0] == {"price": 80393.09, "quantity": 5.68585}

    def test_perp_symbol_uses_future_client(self, client):
        """무기한 심볼(`:USDT`)은 선물 호가다 — 두 시장 값이 섞이지 않는다."""
        seen = {}

        def fake_public(exchange, market_type="future"):
            seen["market_type"] = market_type
            ex = MagicMock()
            ex.fetch_order_book = AsyncMock(return_value={
                "asks": [[80365.0, 1.088]], "bids": [[80364.9, 6.993]],
                "timestamp": 1787876287083,
            })
            return ex

        with patch("app.api.routes.futures._public_exchange", side_effect=fake_public):
            resp = client.get("/api/futures/orderbook/BTC%2FUSDT%3AUSDT?exchange=binance")
        assert resp.status_code == 200
        assert seen["market_type"] == "future"
        body = resp.json()
        assert body["market_type"] == "future"
        assert body["timestamp"] == "1787876287083"

    def test_failure_returns_empty_not_synthetic(self, client):
        """★조회 실패 시 합성 호가 금지(§178)★ 빈 배열 + 사유를 낸다."""
        def boom(exchange, market_type="future"):
            ex = MagicMock()
            ex.fetch_order_book = AsyncMock(side_effect=Exception("네트워크 장애"))
            return ex

        with patch("app.api.routes.futures._public_exchange", side_effect=boom):
            resp = client.get("/api/futures/orderbook/BTC%2FUSDT?exchange=binance")
        assert resp.status_code == 200
        body = resp.json()
        assert body["source"] == "none"
        assert body["available"] is False
        assert body["asks"] == [] and body["bids"] == []
        assert "네트워크 장애" in body["reason"]

    def test_unsupported_exchange_returns_empty(self, client):
        """ccxt 가 모르는 거래소(tapbit)면 빈 응답 + 사유 — 가짜 호가 금지."""
        with patch("app.api.routes.futures._public_exchange", return_value=None):
            resp = client.get("/api/futures/orderbook/BTC%2FUSDT?exchange=tapbit")
        assert resp.status_code == 200
        body = resp.json()
        assert body["source"] == "none"
        assert body["asks"] == [] and body["bids"] == []
        assert body["reason"]

    def test_drops_broken_levels(self, client):
        """가격이 없거나 0 인 줄은 버린다 — `0` 호가를 실호가로 그리지 않는다."""
        def fake_public(exchange, market_type="future"):
            ex = MagicMock()
            ex.fetch_order_book = AsyncMock(return_value={
                "asks": [[0, 1.0], [None, 2.0], [3.89e-06, 53485186995.0], [3.9e-06, None]],
                "bids": [[3.88e-06, 30538590587.0]],
                "timestamp": None,
            })
            return ex

        with patch("app.api.routes.futures._public_exchange", side_effect=fake_public):
            resp = client.get("/api/futures/orderbook/PEPE%2FUSDT?exchange=binance")
        body = resp.json()
        # 실측 PEPE 현물 호가 — 소수 8자리 값이 그대로 살아 있어야 한다
        assert body["asks"] == [{"price": 3.89e-06, "quantity": 53485186995.0}]
        assert body["bids"] == [{"price": 3.88e-06, "quantity": 30538590587.0}]

    def test_limit_is_respected(self, client):
        """limit 을 넘겨 받아도 그 수만큼만 낸다(화면은 15단계)."""
        def fake_public(exchange, market_type="future"):
            ex = MagicMock()
            ex.fetch_order_book = AsyncMock(return_value={
                "asks": [[100.0 + i, 1.0] for i in range(30)],
                "bids": [[99.0 - i, 1.0] for i in range(30)],
                "timestamp": None,
            })
            return ex

        with patch("app.api.routes.futures._public_exchange", side_effect=fake_public):
            resp = client.get("/api/futures/orderbook/BTC%2FUSDT?exchange=binance&limit=15")
        body = resp.json()
        assert len(body["asks"]) == 15
        assert len(body["bids"]) == 15
