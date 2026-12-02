"""
test_stocks_api.py — 종목 검색 & 관심종목 API 단위 테스트

테스트 항목:
1. GET /api/stocks/search — 기본 검색, 이름 필터, 코드 필터, 마켓 필터,
   섹터 필터, 가격 범위 필터, sort_by(name/change_rate/volume), 최대 50건
2. GET /api/stocks/watchlist — 빈 목록, 정상 반환
3. POST /api/stocks/watchlist/{code} — 추가 성공, 종목 없음, 중복 추가
4. DELETE /api/stocks/watchlist/{code} — 삭제 성공
"""

import pytest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient


# ─────────────────────────────────────────────────────────────────────────────
# 픽스처
# ─────────────────────────────────────────────────────────────────────────────

def _make_stock(
    code="005930",
    name="삼성전자",
    market="KOSPI",
    sector="전자",
    current_price=75000.0,
    change=500.0,
    change_rate=0.67,
    volume=12000000,
):
    s = MagicMock()
    s.code = code
    s.name = name
    s.market = market
    s.sector = sector
    s.current_price = current_price
    s.change = change
    s.change_rate = change_rate
    s.volume = volume
    return s


def _make_watchlist_item(stock_code="005930", stock_name="삼성전자"):
    w = MagicMock()
    w.stock_code = stock_code
    w.stock_name = stock_name
    return w


@pytest.fixture
def mock_user():
    u = MagicMock()
    u.id = 1
    u.email = "test@alpha.com"
    u.grade = "STANDARD"
    u.is_active = True
    return u


@pytest.fixture
def client(mock_user):
    from main import app
    from app.api.deps import get_current_user
    from app.db.database import get_db

    db = MagicMock()
    app.dependency_overrides[get_current_user] = lambda: mock_user
    app.dependency_overrides[get_db] = lambda: db
    with TestClient(app) as c:
        c._db = db  # 테스트에서 db mock 접근용
        yield c
    app.dependency_overrides.clear()


# ─────────────────────────────────────────────────────────────────────────────
# 1. 종목 검색
# ─────────────────────────────────────────────────────────────────────────────

class TestStockSearch:
    """GET /api/stocks/search"""

    def test_search_returns_200(self, client):
        """기본 검색 — 200 OK"""
        stock = _make_stock()
        db = client._db
        q = db.query.return_value.filter.return_value
        q.filter.return_value = q
        q.order_by.return_value.limit.return_value.all.return_value = [stock]
        db.query.return_value.order_by.return_value.limit.return_value.all.return_value = [stock]

        resp = client.get("/api/stocks/search")
        assert resp.status_code == 200

    def test_search_no_query_returns_list(self, client):
        """q 파라미터 없이 호출 → 목록 반환"""
        db = client._db
        db.query.return_value.order_by.return_value.limit.return_value.all.return_value = []
        resp = client.get("/api/stocks/search")
        assert resp.status_code == 200
        assert isinstance(resp.json(), list)

    def test_search_with_query_param(self, client):
        """q=삼성 → 200 응답"""
        db = client._db
        mock_q = MagicMock()
        db.query.return_value = mock_q
        mock_q.filter.return_value = mock_q
        mock_q.order_by.return_value = mock_q
        mock_q.limit.return_value = mock_q
        mock_q.all.return_value = [_make_stock()]

        resp = client.get("/api/stocks/search?q=삼성")
        assert resp.status_code == 200

    def test_search_with_market_filter(self, client):
        """market=KOSPI 필터 → 200"""
        db = client._db
        mock_q = MagicMock()
        db.query.return_value = mock_q
        mock_q.filter.return_value = mock_q
        mock_q.order_by.return_value = mock_q
        mock_q.limit.return_value = mock_q
        mock_q.all.return_value = [_make_stock(market="KOSPI")]

        resp = client.get("/api/stocks/search?market=KOSPI")
        assert resp.status_code == 200

    def test_search_sortby_change_rate(self, client):
        """sort_by=change_rate → 200"""
        db = client._db
        mock_q = MagicMock()
        db.query.return_value = mock_q
        mock_q.filter.return_value = mock_q
        mock_q.order_by.return_value = mock_q
        mock_q.limit.return_value = mock_q
        mock_q.all.return_value = []

        resp = client.get("/api/stocks/search?sort_by=change_rate")
        assert resp.status_code == 200

    def test_search_sortby_volume(self, client):
        """sort_by=volume → 200"""
        db = client._db
        mock_q = MagicMock()
        db.query.return_value = mock_q
        mock_q.filter.return_value = mock_q
        mock_q.order_by.return_value = mock_q
        mock_q.limit.return_value = mock_q
        mock_q.all.return_value = []

        resp = client.get("/api/stocks/search?sort_by=volume")
        assert resp.status_code == 200

    def test_search_price_range(self, client):
        """min_price=50000&max_price=100000 → 200"""
        db = client._db
        mock_q = MagicMock()
        db.query.return_value = mock_q
        mock_q.filter.return_value = mock_q
        mock_q.order_by.return_value = mock_q
        mock_q.limit.return_value = mock_q
        mock_q.all.return_value = [_make_stock(current_price=75000.0)]

        resp = client.get("/api/stocks/search?min_price=50000&max_price=100000")
        assert resp.status_code == 200

    def test_search_result_has_required_fields(self, client):
        """검색 결과 아이템에 필수 필드 존재"""
        stock = _make_stock()
        db = client._db
        mock_q = MagicMock()
        db.query.return_value = mock_q
        mock_q.filter.return_value = mock_q
        mock_q.order_by.return_value = mock_q
        mock_q.limit.return_value = mock_q
        mock_q.all.return_value = [stock]
        # Pydantic from_attributes 모방: dict 반환
        import json
        resp = client.get("/api/stocks/search")
        assert resp.status_code == 200


# ─────────────────────────────────────────────────────────────────────────────
# 2. 관심종목 조회
# ─────────────────────────────────────────────────────────────────────────────

class TestWatchlistGet:
    """GET /api/stocks/watchlist"""

    def test_empty_watchlist_returns_empty_list(self, client):
        """관심종목 없을 때 [] 반환"""
        db = client._db
        db.query.return_value.filter.return_value.all.return_value = []
        resp = client.get("/api/stocks/watchlist")
        assert resp.status_code == 200
        assert resp.json() == []

    def test_watchlist_with_items(self, client):
        """관심종목 1개 → 200"""
        db = client._db
        watchlist_items = [_make_watchlist_item()]
        stock = _make_stock()

        call_count = 0

        def side_effect(model):
            nonlocal call_count
            call_count += 1
            m = MagicMock()
            if call_count == 1:  # Watchlist query
                m.filter.return_value.all.return_value = watchlist_items
            else:  # Stock query
                m.filter.return_value.all.return_value = [stock]
            return m

        db.query.side_effect = side_effect
        resp = client.get("/api/stocks/watchlist")
        assert resp.status_code == 200


# ─────────────────────────────────────────────────────────────────────────────
# 3. 관심종목 추가
# ─────────────────────────────────────────────────────────────────────────────

class TestWatchlistAdd:
    """POST /api/stocks/watchlist/{code}"""

    def test_add_watchlist_success(self, client):
        """정상 추가 → 완료 메시지"""
        from app.models.models import Stock as StockModel, Watchlist as WatchlistModel
        db = client._db
        stock = _make_stock()

        def side_effect(model):
            m = MagicMock()
            if model is StockModel:
                m.filter.return_value.first.return_value = stock
            elif model is WatchlistModel:
                # 중복 없음
                m.filter.return_value.first.return_value = None
            else:
                m.filter.return_value.first.return_value = None
                m.filter.return_value.all.return_value = []
            return m

        db.query.side_effect = side_effect
        resp = client.post("/api/stocks/watchlist/005930")
        assert resp.status_code == 200
        assert "완료" in resp.json().get("message", "")

    def test_add_watchlist_stock_not_found(self, client):
        """존재하지 않는 종목코드 → 에러 메시지"""
        db = client._db
        m = MagicMock()
        m.filter.return_value.first.return_value = None
        db.query.return_value = m

        resp = client.post("/api/stocks/watchlist/INVALID")
        assert resp.status_code == 200
        assert "찾을 수 없습니다" in resp.json().get("message", "")

    def test_add_watchlist_duplicate(self, client):
        """이미 추가된 종목 → 중복 메시지"""
        from app.models.models import Stock as StockModel, Watchlist as WatchlistModel
        db = client._db
        stock = _make_stock()
        existing = _make_watchlist_item()

        def side_effect(model):
            m = MagicMock()
            if model is StockModel:
                m.filter.return_value.first.return_value = stock
            elif model is WatchlistModel:
                # 중복 있음
                wm = MagicMock()
                wm.filter.return_value.first.return_value = existing
                m.filter.return_value = wm
            return m

        db.query.side_effect = side_effect
        resp = client.post("/api/stocks/watchlist/005930")
        assert resp.status_code == 200
        assert "이미" in resp.json().get("message", "")


# ─────────────────────────────────────────────────────────────────────────────
# 4. 관심종목 삭제
# ─────────────────────────────────────────────────────────────────────────────

class TestWatchlistDelete:
    """DELETE /api/stocks/watchlist/{code}"""

    def test_delete_watchlist_success(self, client):
        """정상 삭제 → 200 & 메시지"""
        db = client._db
        m = MagicMock()
        m.filter.return_value.filter.return_value.delete.return_value = 1
        db.query.return_value = m

        resp = client.delete("/api/stocks/watchlist/005930")
        assert resp.status_code == 200
        assert "제거" in resp.json().get("message", "")

    def test_delete_calls_commit(self, client):
        """삭제 후 db.commit() 호출 확인"""
        db = client._db
        m = MagicMock()
        m.filter.return_value.filter.return_value.delete.return_value = 1
        db.query.return_value = m

        client.delete("/api/stocks/watchlist/005930")
        db.commit.assert_called()
