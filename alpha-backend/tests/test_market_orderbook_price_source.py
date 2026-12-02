"""호가 응답의 `current_price` 가 «어디서» 왔는지 말한다 — 일봉 종가에 「실시세」를 달지 않게.

★왜 있는 시험인가 (2026-09-17 · 소스로 셌다)★
`GET /api/market/orderbook/{code}` 는 현재가를 두 곳에서 얻는다.
  ⑴ 키움 브리지가 준 체결가(`currentPrice`) — 방금 값이다.
  ⑵ 브리지가 없으면 **FinanceDataReader 일봉 종가**(`DataReader(code)` 의 `Close`)
     — 마지막 거래일 종가이지 지금 값이 아니다.
그런데 응답에는 그 구별이 **한 칸도 없었다.** 그래서 폰(`useLivePrice.ts`)은 이
라우트가 200 이면 무조건 `priceSource: 'realtime'` 을 세웠고, 시세 탭 머리에
초록 「실시세」 배지가 떴다. 브리지가 영영 없는 클라우드 고객(AWS)에게는 **언제나**
⑵ 갈래이므로, **어제 종가 위에 「실시세」** 가 붙은 화면을 보고 그대로 지정가를 냈다.

여기서 지키는 것:
  · 브리지 체결가로 답한 회는 `price_source == "bridge"`.
  · FDR 일봉 종가로 답한 회는 `price_source == "fdr_daily"` — 호가가 실호가든
    스냅샷이든 빈 호가든, **현재가의 출처는 현재가의 출처다**(호가 출처와 다른 칸).
  · 지어내지 않는다 — 값이 무엇인지 모르는 갈래를 `bridge` 로 적지 않는다.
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
def _clean_snapshot():
    from app.api.routes import market as m
    m._last_orderbook.clear()
    yield
    m._last_orderbook.clear()


BRIDGE_BOOK = {
    "asks": [{"price": 70100.0, "quantity": 10}],
    "bids": [{"price": 70000.0, "quantity": 20}],
    "currentPrice": 70050.0,
}
BRIDGE_BOOK_NO_PRICE = {"asks": BRIDGE_BOOK["asks"], "bids": BRIDGE_BOOK["bids"]}
KIS_EMPTY = {"available": False, "asks": [], "bids": [],
             "notice": "KIS API 키 미설정 — 실시간 호가를 제공할 수 없습니다"}
KIS_BOOK = {"available": True, "notice": "",
            "asks": [{"price": 70100.0, "qty": 10.0}],
            "bids": [{"price": 70000.0, "qty": 20.0}]}


def _fdr_close(value: float = 69500.0):
    """FDR 일봉 종가 갈래 — `_cached` 를 통째로 갈음한다(네트워크 없음)."""
    from app.api.routes import market as m
    return patch.object(m, "_cached", side_effect=lambda key, ttl, producer: value)


class TestPriceSource:
    def test_bridge_price_is_labeled_bridge(self, client):
        from app.api.routes import market as m
        with patch.object(m, "_bridge_get", return_value=BRIDGE_BOOK):
            data = client.get("/api/market/orderbook/005930").json()
        assert data["current_price"] == 70050.0
        assert data["price_source"] == "bridge"

    def test_fdr_close_is_not_called_realtime(self, client):
        """★이 회차의 핵심★ 브리지가 없으면 현재가는 일봉 종가다 — 그렇게 말해야 한다."""
        from app.api.routes import market as m
        with patch.object(m, "_bridge_get", return_value=None), \
             patch("app.adapters.hantu_broker.fetch_orderbook", return_value=KIS_EMPTY), \
             _fdr_close():
            data = client.get("/api/market/orderbook/005930").json()
        assert data["current_price"] == 69500.0
        assert data["price_source"] == "fdr_daily", \
            "일봉 종가를 브리지 체결가와 구별하지 않으면 화면이 「실시세」라고 말한다(§178)"

    def test_kis_book_does_not_make_price_realtime(self, client):
        """호가는 KIS 가 채워도 **현재가는 여전히 일봉 종가**다 — 두 칸은 다른 것을 말한다."""
        from app.api.routes import market as m
        with patch.object(m, "_bridge_get", return_value=None), \
             patch("app.adapters.hantu_broker.fetch_orderbook", return_value=KIS_BOOK), \
             _fdr_close():
            data = client.get("/api/market/orderbook/005930").json()
        assert data["orderbook_source"] == "kis"
        assert data["price_source"] == "fdr_daily"

    def test_bridge_book_without_price_falls_back_to_fdr(self, client):
        """브리지가 호가만 주고 체결가를 안 준 회 — 현재가는 FDR 이다. `bridge` 라고 적지 않는다."""
        from app.api.routes import market as m
        with patch.object(m, "_bridge_get", return_value=BRIDGE_BOOK_NO_PRICE), \
             _fdr_close():
            data = client.get("/api/market/orderbook/005930").json()
        assert data["orderbook_source"] == "bridge"
        assert data["price_source"] == "fdr_daily"

    def test_snapshot_branch_also_labels_price(self, client):
        """스냅샷(지난 호가) 회에도 현재가 출처를 싣는다 — 그 회의 현재가도 일봉 종가다."""
        from app.api.routes import market as m
        with patch.object(m, "_bridge_get", return_value=BRIDGE_BOOK):
            client.get("/api/market/orderbook/005930")  # 스냅샷 적립
        with patch.object(m, "_bridge_get", return_value=None), \
             patch("app.adapters.hantu_broker.fetch_orderbook", return_value=KIS_EMPTY), \
             _fdr_close():
            data = client.get("/api/market/orderbook/005930").json()
        assert data["stale"] is True and data["orderbook_source"] == "snapshot"
        assert data["price_source"] == "fdr_daily"
