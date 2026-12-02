"""정지된(스냅샷) 호가가 «언제» 것인지 함께 보낸다.

★왜 있는 시험인가★ `_last_orderbook` 은 `{"asks":…,"bids":…}` 만 담았다. 그래서
실시간 호가가 끊기면 서버는 마지막 스냅샷을 `stale=True` 로 돌려주는데, 그것이
1분 전 것인지 **며칠 전 것인지** 아무도 몰랐다 — 프로세스가 안 죽으면 그 딕셔너리는
계속 살아 있다. 화면은 「지난 호가」라고만 말할 수 있었고, 고객은 그 줄을 눌러
전략 진입가로 넣는다(`OrderBook.tsx` `pickPrice`).

여기서 지키는 것:
  · 실호가를 받은 회에 시각을 남긴다(UTC ISO-8601, 오프셋 포함).
  · 스냅샷으로 나가는 회에 그 시각을 `orderbook_saved_at` 으로 싣는다.
  · 실시간 호가에는 붙이지 않는다 — 방금 값에 「기준 시각」을 달면 군더더기다.
  · 시각을 모르는 스냅샷(이 칸이 생기기 전에 담긴 것)은 `None` 이다 — 지어내지 않는다(§178).
"""

from datetime import datetime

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
def _fixed_price():
    """현재가는 고정한다 — 이 시험은 «스냅샷의 시각» 만 본다."""
    from app.api.routes import market as m
    m._last_orderbook.clear()
    with patch.object(m, "_cached", side_effect=lambda key, ttl, producer: 70000.0):
        yield
    m._last_orderbook.clear()


BRIDGE_BOOK = {
    "asks": [{"price": 70100.0, "quantity": 10}],
    "bids": [{"price": 70000.0, "quantity": 20}],
    "currentPrice": 70050.0,
}
KIS_EMPTY = {"available": False, "asks": [], "bids": [], "notice": "시세 키가 설정되지 않았습니다."}


def _patch_kis_empty():
    return patch("app.adapters.hantu_broker.fetch_orderbook", return_value=KIS_EMPTY)


class TestLiveBookStamps:
    def test_live_book_records_saved_at(self, client):
        from app.api.routes import market as m
        with patch.object(m, "_bridge_get", return_value=BRIDGE_BOOK):
            client.get("/api/market/orderbook/005930")
        saved = m._last_orderbook["005930"].get("saved_at")
        assert saved, "실호가를 받고도 시각을 안 남겼다 — 스냅샷이 언제 것인지 영영 모른다"
        # 오프셋이 붙은 ISO-8601 이어야 한다. 브라우저 `new Date()` 가 그대로 읽는다.
        parsed = datetime.fromisoformat(saved)
        assert parsed.tzinfo is not None, "시간대 없는 시각은 화면에서 몇 시간씩 어긋난다"

    def test_live_response_has_no_saved_at(self, client):
        """방금 받은 호가에는 「기준 시각」을 달지 않는다 — 붙일 말이 없다."""
        from app.api.routes import market as m
        with patch.object(m, "_bridge_get", return_value=BRIDGE_BOOK):
            data = client.get("/api/market/orderbook/005930").json()
        assert data["stale"] is False
        assert data["orderbook_saved_at"] is None


class TestSnapshotCarriesTime:
    def test_snapshot_reports_when_it_was_taken(self, client):
        from app.api.routes import market as m
        with patch.object(m, "_bridge_get", return_value=BRIDGE_BOOK):
            client.get("/api/market/orderbook/005930")
        saved = m._last_orderbook["005930"]["saved_at"]
        # 이제 실호가가 끊겼다 — 브릿지도 KIS 도 못 준다.
        with patch.object(m, "_bridge_get", return_value=None), _patch_kis_empty():
            data = client.get("/api/market/orderbook/005930").json()
        assert data["stale"] is True
        assert data["orderbook_source"] == "snapshot"
        assert data["orderbook_saved_at"] == saved, "스냅샷을 주면서 언제 것인지는 안 말했다"

    def test_unknown_time_stays_unknown(self, client):
        """이 칸이 생기기 전에 담긴 스냅샷 — 모르면 모른다고 한다(§178)."""
        from app.api.routes import market as m
        from app.schemas.schemas import OrderbookLevel
        m._last_orderbook["005930"] = {
            "asks": [OrderbookLevel(price=70100.0, quantity=10)],
            "bids": [OrderbookLevel(price=70000.0, quantity=20)],
        }
        with patch.object(m, "_bridge_get", return_value=None), _patch_kis_empty():
            data = client.get("/api/market/orderbook/005930").json()
        assert data["stale"] is True
        assert data["orderbook_saved_at"] is None
        assert len(data["asks"]) == 1, "시각을 모른다고 호가까지 버리면 안 된다"
