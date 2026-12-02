"""GET /api/crypto/fee/{market} — 계정별 실제 수수료율 조회 (2026-10-18).

★왜 있나★ BACKLOG ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵇ — 국내 3사 수수료는 화면이 항상
「0.05% 가정」(`coinTradeFee.ts`)을 썼다. 등급·이벤트로 실제 요율이 더 높은
계정은 [100%] 매수가 잔액 부족으로 되돌아왔다. 업비트는 `/v1/orders/chance`
(주문 가능 정보)가 계정별 실제 요율을 준다 — 그 값을 이 라우트가 중계한다.

업비트·코인원(`POST /v2.1/account/trade_fee`)·빗썸(Open API 2.0, JWT —
`GET /v1/orders/chance`, BACKLOG ⓨ-1)을 지원한다.
"""
import pytest
from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient


@pytest.fixture
def client():
    from main import app
    return TestClient(app)


@pytest.fixture
def auth_headers(client):
    resp = client.post("/api/auth/login", json={"username": "admin", "password": "admin1234"})
    if resp.status_code == 200:
        return {"Authorization": f"Bearer {resp.json().get('access_token', '')}"}
    return {"Authorization": "Bearer test_token"}


class TestNoLinkedKey:
    def test_업비트_키가_없으면_known_false(self, client, auth_headers):
        with patch("app.api.routes.crypto._get_user_exchange_cred", return_value=None):
            resp = client.get(
                "/api/crypto/fee/BTC", headers=auth_headers, params={"exchange": "upbit"},
            )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["known"] is False
        assert body["taker"] is None
        assert "업비트" in body["reason"]


class TestUnsupportedExchange:
    @pytest.mark.parametrize("exchange", ["binance", "okx"])
    def test_지원하지_않는_거래소는_지어내지_않는다(self, client, auth_headers, exchange):
        """★§178★ 어댑터에 `get_trading_fee` 가 없는 거래소는 known=False여야
        한다 — 0.05% 고정값을 '실제 요율'이라고 말하면 안 된다."""
        resp = client.get(
            f"/api/crypto/fee/BTC", headers=auth_headers, params={"exchange": exchange},
        )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["known"] is False
        assert body["taker"] is None


class TestUpbitLinked:
    def test_실제_요율을_그대로_전달한다(self, client, auth_headers):
        fake_cred = object()
        with patch("app.api.routes.crypto._get_user_exchange_cred", return_value=fake_cred), \
             patch("app.api.routes.crypto._decrypt_exchange_keys", return_value=("ak", "sk")):
            mock_adapter = AsyncMock()
            mock_adapter.get_trading_fee.return_value = {"bid_fee": 0.0005, "ask_fee": 0.0005}
            with patch(
                "app.adapters.crypto_factory.get_crypto_exchange", return_value=mock_adapter,
            ):
                resp = client.get(
                    "/api/crypto/fee/BTC", headers=auth_headers, params={"exchange": "upbit"},
                )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["known"] is True
        assert body["taker"] == pytest.approx(0.0005)
        mock_adapter.connect.assert_awaited_once_with("ak", "sk")
        mock_adapter.disconnect.assert_awaited_once()

    def test_조회_실패해도_200_known_false(self, client, auth_headers):
        """거래소 쪽 장애가 주문 화면을 막으면 안 된다 — 가정값으로 조용히 물러난다."""
        fake_cred = object()
        with patch("app.api.routes.crypto._get_user_exchange_cred", return_value=fake_cred), \
             patch("app.api.routes.crypto._decrypt_exchange_keys", return_value=("ak", "sk")):
            mock_adapter = AsyncMock()
            mock_adapter.connect.side_effect = Exception("network down")
            with patch(
                "app.adapters.crypto_factory.get_crypto_exchange", return_value=mock_adapter,
            ):
                resp = client.get(
                    "/api/crypto/fee/BTC", headers=auth_headers, params={"exchange": "upbit"},
                )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["known"] is False
        assert body["taker"] is None
        mock_adapter.disconnect.assert_awaited_once()


class TestCoinoneLinked:
    """2026-10-18 — 코인원도 업비트와 같은 길로 실제 요율을 받는다(BACKLOG ⓨ-2)."""

    def test_실제_요율을_그대로_전달한다(self, client, auth_headers):
        fake_cred = object()
        with patch("app.api.routes.crypto._get_user_exchange_cred", return_value=fake_cred), \
             patch("app.api.routes.crypto._decrypt_exchange_keys", return_value=("ak", "sk")):
            mock_adapter = AsyncMock()
            mock_adapter.get_trading_fee.return_value = {"bid_fee": 0.002, "ask_fee": 0.002}
            with patch(
                "app.adapters.crypto_factory.get_crypto_exchange", return_value=mock_adapter,
            ):
                resp = client.get(
                    "/api/crypto/fee/BTC", headers=auth_headers, params={"exchange": "coinone"},
                )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["known"] is True
        assert body["taker"] == pytest.approx(0.002)
        mock_adapter.connect.assert_awaited_once_with("ak", "sk")
        mock_adapter.disconnect.assert_awaited_once()

    def test_키가_없으면_known_false(self, client, auth_headers):
        with patch("app.api.routes.crypto._get_user_exchange_cred", return_value=None):
            resp = client.get(
                "/api/crypto/fee/BTC", headers=auth_headers, params={"exchange": "coinone"},
            )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["known"] is False
        assert body["taker"] is None
        assert "코인원" in body["reason"]


class TestBithumbLinked:
    """2026-10-18 — 빗썸도 업비트와 같은 길로 실제 요율을 받는다(BACKLOG ⓨ-1,
    Open API 2.0 JWT — `bithumb_adapter.py:get_trading_fee`)."""

    def test_실제_요율을_그대로_전달한다(self, client, auth_headers):
        fake_cred = object()
        with patch("app.api.routes.crypto._get_user_exchange_cred", return_value=fake_cred), \
             patch("app.api.routes.crypto._decrypt_exchange_keys", return_value=("ak", "sk")):
            mock_adapter = AsyncMock()
            mock_adapter.get_trading_fee.return_value = {"bid_fee": 0.0025, "ask_fee": 0.0025}
            with patch(
                "app.adapters.crypto_factory.get_crypto_exchange", return_value=mock_adapter,
            ):
                resp = client.get(
                    "/api/crypto/fee/BTC", headers=auth_headers, params={"exchange": "bithumb"},
                )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["known"] is True
        assert body["taker"] == pytest.approx(0.0025)
        mock_adapter.connect.assert_awaited_once_with("ak", "sk")
        mock_adapter.disconnect.assert_awaited_once()

    def test_키가_없으면_known_false(self, client, auth_headers):
        with patch("app.api.routes.crypto._get_user_exchange_cred", return_value=None):
            resp = client.get(
                "/api/crypto/fee/BTC", headers=auth_headers, params={"exchange": "bithumb"},
            )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["known"] is False
        assert body["taker"] is None
        assert "빗썸" in body["reason"]
