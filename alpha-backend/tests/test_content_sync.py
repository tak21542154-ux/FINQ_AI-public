"""
test_content_sync.py — content_sync API 단위 테스트
그누보드 DB 연결 없이 Mock으로 완전 격리
"""
import pytest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient
from fastapi import FastAPI, HTTPException

from app.api.routes.content_sync import router, _fetch_board, BoardPost, BoardListResponse


# ─── TestClient 설정 ──────────────────────────────────────────────────────────
@pytest.fixture
def app():
    a = FastAPI()
    a.include_router(router)
    return a


@pytest.fixture
def client(app):
    return TestClient(app, raise_server_exceptions=False)


# ─── Mock 행(row) 헬퍼 ───────────────────────────────────────────────────────
def _mock_row(id=1, subject="테스트전략", content="내용", author="홍길동",
              views=42, created_at="2026-03-28 10:00:00", category="주식"):
    row = MagicMock()
    row._mapping = {
        "id": id, "subject": subject, "content": content,
        "author": author, "views": views, "created_at": created_at,
        "category": category,
    }
    return row


# ─── _get_gnuboard_engine 패치 픽스처 ────────────────────────────────────────
@pytest.fixture
def mock_engine():
    """그누보드 DB 엔진 완전 Mock 반환."""
    engine = MagicMock()
    conn = MagicMock()
    ctx = MagicMock()
    ctx.__enter__ = MagicMock(return_value=conn)
    ctx.__exit__ = MagicMock(return_value=False)
    engine.connect.return_value = ctx
    return engine, conn


# ═══════════════════════════════════════════════════════════════════════════════
# 1. BoardPost 모델 (3개)
# ═══════════════════════════════════════════════════════════════════════════════

class TestBoardPost:
    def test_all_fields(self):
        p = BoardPost(
            id=1, subject="전략A", content="설명", author="김철수",
            views=100, created_at="2026-01-01", category="주식",
        )
        assert p.id == 1
        assert p.subject == "전략A"
        assert p.views == 100

    def test_optional_fields_default_none(self):
        p = BoardPost(id=2, subject="전략B")
        assert p.content is None
        assert p.author is None
        assert p.category is None

    def test_views_default_zero(self):
        p = BoardPost(id=3, subject="전략C")
        assert p.views == 0


# ═══════════════════════════════════════════════════════════════════════════════
# 2. BoardListResponse 모델 (3개)
# ═══════════════════════════════════════════════════════════════════════════════

class TestBoardListResponse:
    def test_fields(self):
        r = BoardListResponse(total=50, page=1, limit=20, items=[])
        assert r.total == 50
        assert r.page == 1
        assert r.limit == 20
        assert r.items == []

    def test_items_list(self):
        p = BoardPost(id=1, subject="전략X")
        r = BoardListResponse(total=1, page=1, limit=20, items=[p])
        assert len(r.items) == 1
        assert r.items[0].id == 1

    def test_second_page(self):
        r = BoardListResponse(total=100, page=2, limit=20, items=[])
        assert r.page == 2


# ═══════════════════════════════════════════════════════════════════════════════
# 3. _fetch_board — 정상 조회 (5개)
# ═══════════════════════════════════════════════════════════════════════════════

class TestFetchBoard:
    def test_returns_items(self, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=(3,))),
            MagicMock(fetchall=MagicMock(return_value=[
                _mock_row(1, "A"), _mock_row(2, "B"), _mock_row(3, "C"),
            ])),
        ]
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            result = _fetch_board("strategy", page=1, limit=20)
        assert result.total == 3
        assert len(result.items) == 3
        assert result.items[0].subject == "A"

    def test_empty_board(self, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=(0,))),
            MagicMock(fetchall=MagicMock(return_value=[])),
        ]
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            result = _fetch_board("notice", page=1, limit=20)
        assert result.total == 0
        assert result.items == []

    def test_pagination_offset(self, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=(50,))),
            MagicMock(fetchall=MagicMock(return_value=[_mock_row(21, "page2")])),
        ]
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            result = _fetch_board("strategy", page=2, limit=20)
        assert result.page == 2
        assert result.limit == 20

    def test_search_param(self, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=(1,))),
            MagicMock(fetchall=MagicMock(return_value=[_mock_row(1, "검색결과")])),
        ]
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            result = _fetch_board("strategy", search="검색")
        assert result.items[0].subject == "검색결과"

    def test_category_param(self, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=(1,))),
            MagicMock(fetchall=MagicMock(return_value=[_mock_row(1, "카테고리필터", category="코인")])),
        ]
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            result = _fetch_board("profit", category="코인")
        assert result.items[0].category == "코인"

    def test_db_exception_raises_http500(self, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = Exception("DB 연결 오류")
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            with pytest.raises(HTTPException) as exc_info:
                _fetch_board("strategy")
        assert exc_info.value.status_code == 500


# ═══════════════════════════════════════════════════════════════════════════════
# 4. GET /api/content/strategies (5개)
# ═══════════════════════════════════════════════════════════════════════════════

class TestGetStrategies:
    def test_success_200(self, client, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=(2,))),
            MagicMock(fetchall=MagicMock(return_value=[
                _mock_row(1, "전략A"), _mock_row(2, "전략B"),
            ])),
        ]
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            resp = client.get("/api/content/strategies")
        assert resp.status_code == 200
        data = resp.json()
        assert data["total"] == 2
        assert len(data["items"]) == 2

    def test_default_pagination(self, client, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=(0,))),
            MagicMock(fetchall=MagicMock(return_value=[])),
        ]
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            resp = client.get("/api/content/strategies")
        assert resp.status_code == 200
        data = resp.json()
        assert data["page"] == 1
        assert data["limit"] == 20

    def test_custom_page_limit(self, client, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=(100,))),
            MagicMock(fetchall=MagicMock(return_value=[_mock_row()])),
        ]
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            resp = client.get("/api/content/strategies?page=3&limit=10")
        assert resp.status_code == 200
        assert resp.json()["page"] == 3

    def test_search_query(self, client, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=(1,))),
            MagicMock(fetchall=MagicMock(return_value=[_mock_row(5, "RSI전략")])),
        ]
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            resp = client.get("/api/content/strategies?search=RSI")
        assert resp.status_code == 200
        assert resp.json()["items"][0]["subject"] == "RSI전략"

    def test_db_error_returns_500(self, client, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = Exception("timeout")
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            resp = client.get("/api/content/strategies")
        assert resp.status_code == 500


# ═══════════════════════════════════════════════════════════════════════════════
# 5. GET /api/content/notices (4개)
# ═══════════════════════════════════════════════════════════════════════════════

class TestGetNotices:
    def test_success(self, client, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=(1,))),
            MagicMock(fetchall=MagicMock(return_value=[_mock_row(1, "공지1")])),
        ]
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            resp = client.get("/api/content/notices")
        assert resp.status_code == 200

    def test_empty(self, client, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=(0,))),
            MagicMock(fetchall=MagicMock(return_value=[])),
        ]
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            resp = client.get("/api/content/notices")
        assert resp.json()["total"] == 0

    def test_search(self, client, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=(1,))),
            MagicMock(fetchall=MagicMock(return_value=[_mock_row(1, "점검공지")])),
        ]
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            resp = client.get("/api/content/notices?search=점검")
        assert resp.status_code == 200

    def test_db_error(self, client, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = Exception("연결실패")
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            resp = client.get("/api/content/notices")
        assert resp.status_code == 500


# ═══════════════════════════════════════════════════════════════════════════════
# 6. GET /api/content/reviews (4개)
# ═══════════════════════════════════════════════════════════════════════════════

class TestGetReviews:
    def test_success(self, client, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=(5,))),
            MagicMock(fetchall=MagicMock(return_value=[_mock_row(i, f"후기{i}") for i in range(1, 6)])),
        ]
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            resp = client.get("/api/content/reviews")
        assert resp.status_code == 200
        assert len(resp.json()["items"]) == 5

    def test_limit_enforced(self, client, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=(200,))),
            MagicMock(fetchall=MagicMock(return_value=[_mock_row(i, f"R{i}") for i in range(1, 6)])),
        ]
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            resp = client.get("/api/content/reviews?limit=5")
        assert resp.json()["limit"] == 5

    def test_single_item(self, client, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=(1,))),
            MagicMock(fetchall=MagicMock(return_value=[_mock_row(99, "최고후기")])),
        ]
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            resp = client.get("/api/content/reviews")
        assert resp.json()["items"][0]["subject"] == "최고후기"

    def test_db_error(self, client, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = Exception("timeout")
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            resp = client.get("/api/content/reviews")
        assert resp.status_code == 500


# ═══════════════════════════════════════════════════════════════════════════════
# 7. GET /api/content/profits (4개)
# ═══════════════════════════════════════════════════════════════════════════════

class TestGetProfits:
    def test_success(self, client, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=(3,))),
            MagicMock(fetchall=MagicMock(return_value=[_mock_row(1, "수익인증1")])),
        ]
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            resp = client.get("/api/content/profits")
        assert resp.status_code == 200

    def test_category_filter(self, client, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=(1,))),
            MagicMock(fetchall=MagicMock(return_value=[_mock_row(1, "코인수익", category="코인")])),
        ]
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            resp = client.get("/api/content/profits?category=코인")
        assert resp.json()["items"][0]["category"] == "코인"

    def test_empty(self, client, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=(0,))),
            MagicMock(fetchall=MagicMock(return_value=[])),
        ]
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            resp = client.get("/api/content/profits")
        assert resp.json()["total"] == 0

    def test_db_error(self, client, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = Exception("오류")
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            resp = client.get("/api/content/profits")
        assert resp.status_code == 500


# ═══════════════════════════════════════════════════════════════════════════════
# 8. GET /api/content/health (3개)
# ═══════════════════════════════════════════════════════════════════════════════

class TestContentHealth:
    def test_db_connected(self, client, mock_engine):
        engine, conn = mock_engine
        conn.execute.return_value = MagicMock()
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            resp = client.get("/api/content/health")
        assert resp.status_code == 200
        assert resp.json()["status"] == "ok"

    def test_db_disconnected(self, client, mock_engine):
        engine, conn = mock_engine
        conn.execute.side_effect = Exception("연결불가")
        with patch("app.api.routes.content_sync._get_gnuboard_engine", return_value=engine):
            resp = client.get("/api/content/health")
        assert resp.status_code == 503

    def test_gnuboard_url_missing(self, client):
        with patch("app.api.routes.content_sync._get_gnuboard_engine",
                   side_effect=HTTPException(status_code=503, detail="GNUBOARD_DB_URL 환경변수가 설정되지 않았습니다.")):
            resp = client.get("/api/content/health")
        assert resp.status_code == 503


# ═══════════════════════════════════════════════════════════════════════════════
# 9. _get_gnuboard_engine — 싱글턴 + 환경변수 없음 (3개)
# ═══════════════════════════════════════════════════════════════════════════════

class TestGetGnuboardEngine:
    def test_no_env_var_raises_503(self):
        import app.api.routes.content_sync as cs
        original = cs._gn_engine
        cs._gn_engine = None
        try:
            with patch.dict("os.environ", {}, clear=False):
                import os
                env_backup = os.environ.pop("GNUBOARD_DB_URL", None)
                try:
                    with pytest.raises(HTTPException) as exc_info:
                        cs._get_gnuboard_engine()
                    assert exc_info.value.status_code == 503
                finally:
                    if env_backup:
                        os.environ["GNUBOARD_DB_URL"] = env_backup
        finally:
            cs._gn_engine = original

    def test_singleton_returns_same_engine(self):
        import app.api.routes.content_sync as cs
        original = cs._gn_engine
        mock_eng = MagicMock()
        cs._gn_engine = mock_eng
        try:
            result = cs._get_gnuboard_engine()
            assert result is mock_eng
        finally:
            cs._gn_engine = original

    def test_creates_engine_from_env(self):
        import app.api.routes.content_sync as cs
        original = cs._gn_engine
        cs._gn_engine = None
        try:
            with patch.dict("os.environ", {"GNUBOARD_DB_URL": "sqlite:///:memory:"}):
                with patch("app.api.routes.content_sync.create_engine") as mock_create:
                    mock_create.return_value = MagicMock()
                    engine = cs._get_gnuboard_engine()
                    mock_create.assert_called_once()
                    assert engine is not None
        finally:
            cs._gn_engine = original
