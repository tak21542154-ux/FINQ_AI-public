"""국내주식 호가 — 브릿지가 없는 클라우드에서도 KIS 10호가로 채운다.

★왜 있는 시험인가★ 2026-09-17 09:04 장중 실측에서, 정규장이 열려 있고 현재가는
실시세로 오는데도 폰 시세 탭의 호가가 **비어 있었다.** `GET /api/market/orderbook/{code}`
가 호가를 **키움 브릿지에서만** 가져왔기 때문이다. 브릿지는 윈도우 PC 에서 도는
프로세스라 AWS 운영에는 **영영 없다** — 클라우드 고객에게 국내주식 호가는 항상
빈 화면이었다.

여기서 지키는 것:
  · 브릿지가 없으면 KIS 10호가를 쓴다(`orderbook_source == "kis"`).
  · 브릿지가 있으면 KIS 를 **부르지 않는다**(요청 한도를 현재가와 나눠 쓴다).
  · KIS 도 못 주면 **빈 호가 + 사유**다 — 값을 지어내지 않는다(§178).
  · 종목코드 꼴이 아니면 KIS 를 부르지 않는다(거절이 뻔한 호출로 한도를 깎지 않는다).
"""

import pytest
from unittest.mock import patch
from fastapi.testclient import TestClient


@pytest.fixture
def client(mock_user):
    from main import app
    from app.api.deps import get_current_user
    app.dependency_overrides[get_current_user] = lambda: mock_user
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture(autouse=True)
def _no_snapshot_no_network():
    """스냅샷과 현재가를 고정한다 — 이 시험은 «호가를 어디서 얻는가» 만 본다."""
    from app.api.routes import market as m
    m._last_orderbook.clear()
    m._cache.clear() if hasattr(m, "_cache") else None
    with patch.object(m, "_cached", side_effect=lambda key, ttl, producer: 70000.0):
        yield
    m._last_orderbook.clear()


KIS_BOOK = {
    "available": True,
    "notice": "",
    "asks": [{"price": 70100.0, "qty": 10}, {"price": 70200.0, "qty": 20}],
    "bids": [{"price": 70000.0, "qty": 30}, {"price": 69900.0, "qty": 40}],
}


def _patch_kis(book):
    """라우트는 호출 시점에 `app.adapters.hantu_broker` 에서 가져온다 — 모듈 속성을 갈아끼운다."""
    return patch("app.adapters.hantu_broker.fetch_orderbook", return_value=book)


class TestBridgeAbsentUsesKis:
    def test_kis_orderbook_fills_when_bridge_missing(self, client):
        from app.api.routes import market as m
        with patch.object(m, "_bridge_get", return_value=None), _patch_kis(KIS_BOOK):
            data = client.get("/api/market/orderbook/005930").json()
        assert data["orderbook_source"] == "kis"
        assert [a["price"] for a in data["asks"]] == [70100.0, 70200.0]
        assert [b["price"] for b in data["bids"]] == [70000.0, 69900.0]
        assert data["stale"] is False

    def test_quantities_survive(self, client):
        from app.api.routes import market as m
        with patch.object(m, "_bridge_get", return_value=None), _patch_kis(KIS_BOOK):
            data = client.get("/api/market/orderbook/005930").json()
        assert data["asks"][0]["quantity"] == 10
        assert data["bids"][0]["quantity"] == 30


class TestBridgeWins:
    def test_kis_not_called_when_bridge_has_book(self, client):
        from app.api.routes import market as m
        bridge = {"asks": [{"price": 500.0, "quantity": 1}],
                  "bids": [{"price": 499.0, "quantity": 2}],
                  "currentPrice": 499.5}
        with patch.object(m, "_bridge_get", return_value=bridge), _patch_kis(KIS_BOOK) as kis:
            data = client.get("/api/market/orderbook/005930").json()
        assert kis.call_count == 0, "브릿지가 이미 호가를 줬는데 KIS 한도를 깎았다"
        assert data["orderbook_source"] == "bridge"
        assert data["asks"][0]["price"] == 500.0


class TestHonestWhenEmpty:
    def test_reason_travels_when_kis_unavailable(self, client):
        """빈 호가는 그대로 비워 보내되, «왜» 비었는지는 싣는다."""
        from app.api.routes import market as m
        unavailable = {"available": False, "asks": [], "bids": [],
                       "notice": "KIS API 키 미설정 — 실시간 호가를 제공할 수 없습니다"}
        with patch.object(m, "_bridge_get", return_value=None), _patch_kis(unavailable):
            data = client.get("/api/market/orderbook/005930").json()
        assert data["asks"] == [] and data["bids"] == []
        assert data["orderbook_source"] == "none"
        assert "미설정" in (data["orderbook_notice"] or "")

    def test_no_synthetic_levels_on_exception(self, client):
        """KIS 가 터져도 호가를 지어내지 않는다 — 현재가는 계속 준다."""
        from app.api.routes import market as m
        with patch.object(m, "_bridge_get", return_value=None), \
             patch("app.adapters.hantu_broker.fetch_orderbook", side_effect=RuntimeError("boom")):
            resp = client.get("/api/market/orderbook/005930")
        data = resp.json()
        assert resp.status_code == 200
        assert data["asks"] == [] and data["bids"] == []
        assert data["orderbook_source"] == "none"
        assert data["current_price"] == 70000.0

    def test_notice_is_none_when_book_is_real(self, client):
        """값이 있으면 붙일 말이 없다 — 멀쩡한 호가 위에 경고를 띄우지 않는다."""
        from app.api.routes import market as m
        with patch.object(m, "_bridge_get", return_value=None), _patch_kis(KIS_BOOK):
            data = client.get("/api/market/orderbook/005930").json()
        assert data["orderbook_notice"] is None


class TestCodeShapeGuard:
    @pytest.mark.parametrize("code", ["AAPL", "00593", "0059300", "00593A"])
    def test_kis_not_called_for_non_domestic_code(self, client, code):
        from app.api.routes import market as m
        with patch.object(m, "_bridge_get", return_value=None), _patch_kis(KIS_BOOK) as kis:
            client.get(f"/api/market/orderbook/{code}")
        assert kis.call_count == 0, f"{code} 는 국내 종목코드 꼴이 아닌데 KIS 를 불렀다"
