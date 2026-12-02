"""
뉴스/공시 API 단위 테스트 (test_info_api.py)

테스트 항목:
  GET /api/info/news           — 뉴스 목록 전체
  GET /api/info/news?q=삼성    — 키워드 검색
  GET /api/info/news?stock_code=005930 — 종목코드 필터
  GET /api/info/news?limit=5   — limit 파라미터
  GET /api/info/disclosure     — 공시 목록 전체
  GET /api/info/disclosure?stock_code=005930 — 종목코드 필터
  GET /api/info/disclosure?limit=3 — limit 파라미터
  인증 없이 접근 시 401
"""
import pytest
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


# ── 헬퍼: 뉴스 목(Mock) ──────────────────────────────────────────────────────

def _make_news(id: int, title: str = "테스트 뉴스", source: str = "연합뉴스",
               stock_code: str | None = None):
    news = MagicMock()
    news.id = id
    news.title = title
    news.summary = f"요약_{id}"
    news.source = source
    news.url = f"https://news.example.com/{id}"
    news.related_stocks = [stock_code] if stock_code else []
    news.published_at = datetime(2026, 3, 28, 10, 0, 0, tzinfo=timezone.utc)
    return news


def _make_disclosure(id: int, stock_code: str = "005930",
                     stock_name: str = "삼성전자",
                     title: str = "공시 제목"):
    d = MagicMock()
    d.id = id
    d.stock_code = stock_code
    d.stock_name = stock_name
    d.title = title
    d.disclosure_type = "주요사항보고서"
    d.submitted_at = datetime(2026, 3, 28, 9, 0, 0, tzinfo=timezone.utc)
    d.url = f"https://dart.fss.or.kr/{id}"
    return d


def _make_user():
    user = MagicMock()
    user.id = 1
    user.email = "tony@alphasystem.kr"
    return user


# ── 공통 패치 컨텍스트 ────────────────────────────────────────────────────────

def _auth_override():
    from app.api.deps import get_current_user
    from app.db.database import get_db

    def override_user():
        return _make_user()

    def override_db():
        yield MagicMock()

    app.dependency_overrides[get_current_user] = override_user
    app.dependency_overrides[get_db] = override_db


def _clear_overrides():
    app.dependency_overrides.clear()


# ════════════════════════════════════════════════════════════════════════════
# 뉴스 API
# ════════════════════════════════════════════════════════════════════════════

class TestGetNews:
    """GET /api/info/news"""

    def setup_method(self):
        _auth_override()

    def teardown_method(self):
        _clear_overrides()

    def test_returns_news_list(self):
        """뉴스 목록 정상 반환"""
        news_list = [_make_news(i) for i in range(1, 4)]
        with patch("app.api.routes.info.get_db"), \
             patch("app.api.routes.info.get_current_user"):
            from app.db.database import get_db as real_db
            mock_db = MagicMock()
            mock_query = MagicMock()
            mock_query.filter.return_value = mock_query
            mock_query.order_by.return_value = mock_query
            mock_query.limit.return_value = mock_query
            mock_query.__iter__ = lambda self: iter(news_list)
            mock_query.all.return_value = news_list
            mock_db.query.return_value = mock_query

            def override_db_inner():
                yield mock_db

            app.dependency_overrides[real_db] = override_db_inner

            res = client.get("/api/info/news")
            assert res.status_code == 200
            data = res.json()
            assert isinstance(data, list)
            assert len(data) == 3
            assert data[0]["id"] == 1
            assert "title" in data[0]
            assert "source" in data[0]

    def test_keyword_search_q(self):
        """?q=삼성 키워드 검색"""
        filtered = [_make_news(1, title="삼성전자 실적 발표")]
        with patch("app.api.routes.info.get_db"), \
             patch("app.api.routes.info.get_current_user"):
            from app.db.database import get_db as real_db
            mock_db = MagicMock()
            mock_q = MagicMock()
            mock_q.filter.return_value = mock_q
            mock_q.order_by.return_value = mock_q
            mock_q.limit.return_value = mock_q
            mock_q.all.return_value = filtered
            mock_db.query.return_value = mock_q

            def override_db_inner():
                yield mock_db

            app.dependency_overrides[real_db] = override_db_inner

            res = client.get("/api/info/news?q=삼성")
            assert res.status_code == 200
            data = res.json()
            assert isinstance(data, list)

    def test_stock_code_filter(self):
        """?stock_code=005930 필터"""
        news_list = [_make_news(1, stock_code="005930")]
        with patch("app.api.routes.info.get_db"), \
             patch("app.api.routes.info.get_current_user"):
            from app.db.database import get_db as real_db
            mock_db = MagicMock()
            mock_q = MagicMock()
            mock_q.filter.return_value = mock_q
            mock_q.order_by.return_value = mock_q
            mock_q.limit.return_value = mock_q
            mock_q.all.return_value = news_list
            mock_db.query.return_value = mock_q

            def override_db_inner():
                yield mock_db

            app.dependency_overrides[real_db] = override_db_inner

            res = client.get("/api/info/news?stock_code=005930")
            assert res.status_code == 200

    def test_limit_parameter(self):
        """?limit=5 — limit 5개 제한"""
        news_list = [_make_news(i) for i in range(1, 6)]
        with patch("app.api.routes.info.get_db"), \
             patch("app.api.routes.info.get_current_user"):
            from app.db.database import get_db as real_db
            mock_db = MagicMock()
            mock_q = MagicMock()
            mock_q.filter.return_value = mock_q
            mock_q.order_by.return_value = mock_q
            mock_q.limit.return_value = mock_q
            mock_q.all.return_value = news_list
            mock_db.query.return_value = mock_q

            def override_db_inner():
                yield mock_db

            app.dependency_overrides[real_db] = override_db_inner

            res = client.get("/api/info/news?limit=5")
            assert res.status_code == 200
            data = res.json()
            assert len(data) <= 5

    def test_empty_news_list(self):
        """뉴스 없을 때 빈 배열 반환"""
        with patch("app.api.routes.info.get_db"), \
             patch("app.api.routes.info.get_current_user"):
            from app.db.database import get_db as real_db
            mock_db = MagicMock()
            mock_q = MagicMock()
            mock_q.filter.return_value = mock_q
            mock_q.order_by.return_value = mock_q
            mock_q.limit.return_value = mock_q
            mock_q.all.return_value = []
            mock_db.query.return_value = mock_q

            def override_db_inner():
                yield mock_db

            app.dependency_overrides[real_db] = override_db_inner

            res = client.get("/api/info/news")
            assert res.status_code == 200
            assert res.json() == []

    def test_news_fields_shape(self):
        """뉴스 응답 필드 구조 검증"""
        news_list = [_make_news(1, title="AI 기술주 급등")]
        with patch("app.api.routes.info.get_db"), \
             patch("app.api.routes.info.get_current_user"):
            from app.db.database import get_db as real_db
            mock_db = MagicMock()
            mock_q = MagicMock()
            mock_q.filter.return_value = mock_q
            mock_q.order_by.return_value = mock_q
            mock_q.limit.return_value = mock_q
            mock_q.all.return_value = news_list
            mock_db.query.return_value = mock_q

            def override_db_inner():
                yield mock_db

            app.dependency_overrides[real_db] = override_db_inner

            res = client.get("/api/info/news")
            assert res.status_code == 200
            item = res.json()[0]
            for field in ("id", "title", "source", "published_at"):
                assert field in item, f"필드 '{field}' 누락"


# ════════════════════════════════════════════════════════════════════════════
# 공시 API
# ════════════════════════════════════════════════════════════════════════════

class TestGetDisclosure:
    """GET /api/info/disclosure"""

    def setup_method(self):
        _auth_override()

    def teardown_method(self):
        _clear_overrides()

    def test_returns_disclosure_list(self):
        """공시 목록 정상 반환"""
        disclosures = [_make_disclosure(i) for i in range(1, 4)]
        with patch("app.api.routes.info.get_db"), \
             patch("app.api.routes.info.get_current_user"):
            from app.db.database import get_db as real_db
            mock_db = MagicMock()
            mock_q = MagicMock()
            mock_q.filter.return_value = mock_q
            mock_q.order_by.return_value = mock_q
            mock_q.limit.return_value = mock_q
            mock_q.all.return_value = disclosures
            mock_db.query.return_value = mock_q

            def override_db_inner():
                yield mock_db

            app.dependency_overrides[real_db] = override_db_inner

            res = client.get("/api/info/disclosure")
            assert res.status_code == 200
            data = res.json()
            assert isinstance(data, list)
            assert len(data) == 3

    def test_stock_code_filter(self):
        """?stock_code=005930 — 삼성전자 공시만"""
        d = [_make_disclosure(1, stock_code="005930")]
        with patch("app.api.routes.info.get_db"), \
             patch("app.api.routes.info.get_current_user"):
            from app.db.database import get_db as real_db
            mock_db = MagicMock()
            mock_q = MagicMock()
            mock_q.filter.return_value = mock_q
            mock_q.order_by.return_value = mock_q
            mock_q.limit.return_value = mock_q
            mock_q.all.return_value = d
            mock_db.query.return_value = mock_q

            def override_db_inner():
                yield mock_db

            app.dependency_overrides[real_db] = override_db_inner

            res = client.get("/api/info/disclosure?stock_code=005930")
            assert res.status_code == 200
            data = res.json()
            assert isinstance(data, list)

    def test_limit_parameter(self):
        """?limit=3 — 3개 제한"""
        d = [_make_disclosure(i) for i in range(1, 4)]
        with patch("app.api.routes.info.get_db"), \
             patch("app.api.routes.info.get_current_user"):
            from app.db.database import get_db as real_db
            mock_db = MagicMock()
            mock_q = MagicMock()
            mock_q.filter.return_value = mock_q
            mock_q.order_by.return_value = mock_q
            mock_q.limit.return_value = mock_q
            mock_q.all.return_value = d
            mock_db.query.return_value = mock_q

            def override_db_inner():
                yield mock_db

            app.dependency_overrides[real_db] = override_db_inner

            res = client.get("/api/info/disclosure?limit=3")
            assert res.status_code == 200
            assert len(res.json()) <= 3

    def test_empty_disclosure_list(self):
        """공시 없을 때 빈 배열"""
        with patch("app.api.routes.info.get_db"), \
             patch("app.api.routes.info.get_current_user"):
            from app.db.database import get_db as real_db
            mock_db = MagicMock()
            mock_q = MagicMock()
            mock_q.filter.return_value = mock_q
            mock_q.order_by.return_value = mock_q
            mock_q.limit.return_value = mock_q
            mock_q.all.return_value = []
            mock_db.query.return_value = mock_q

            def override_db_inner():
                yield mock_db

            app.dependency_overrides[real_db] = override_db_inner

            res = client.get("/api/info/disclosure")
            assert res.status_code == 200
            assert res.json() == []

    def test_disclosure_fields_shape(self):
        """공시 응답 필드 구조 검증"""
        d = [_make_disclosure(1, title="유상증자 결정")]
        with patch("app.api.routes.info.get_db"), \
             patch("app.api.routes.info.get_current_user"):
            from app.db.database import get_db as real_db
            mock_db = MagicMock()
            mock_q = MagicMock()
            mock_q.filter.return_value = mock_q
            mock_q.order_by.return_value = mock_q
            mock_q.limit.return_value = mock_q
            mock_q.all.return_value = d
            mock_db.query.return_value = mock_q

            def override_db_inner():
                yield mock_db

            app.dependency_overrides[real_db] = override_db_inner

            res = client.get("/api/info/disclosure")
            assert res.status_code == 200
            item = res.json()[0]
            for field in ("id", "title", "submitted_at"):
                assert field in item, f"필드 '{field}' 누락"

    def test_disclosure_multiple_stocks(self):
        """여러 종목 공시 혼합 반환"""
        d = [
            _make_disclosure(1, stock_code="005930", stock_name="삼성전자"),
            _make_disclosure(2, stock_code="000660", stock_name="SK하이닉스"),
            _make_disclosure(3, stock_code="035420", stock_name="NAVER"),
        ]
        with patch("app.api.routes.info.get_db"), \
             patch("app.api.routes.info.get_current_user"):
            from app.db.database import get_db as real_db
            mock_db = MagicMock()
            mock_q = MagicMock()
            mock_q.filter.return_value = mock_q
            mock_q.order_by.return_value = mock_q
            mock_q.limit.return_value = mock_q
            mock_q.all.return_value = d
            mock_db.query.return_value = mock_q

            def override_db_inner():
                yield mock_db

            app.dependency_overrides[real_db] = override_db_inner

            res = client.get("/api/info/disclosure")
            assert res.status_code == 200
            data = res.json()
            assert len(data) == 3


# ════════════════════════════════════════════════════════════════════════════
# 인증 검사
# ════════════════════════════════════════════════════════════════════════════

class TestInfoAuthRequired:
    """인증 없이 접근 시 401"""

    def setup_method(self):
        _clear_overrides()

    def teardown_method(self):
        _clear_overrides()

    def test_news_requires_auth(self):
        """인증 없이 뉴스 조회 → 401/403"""
        res = client.get("/api/info/news")
        assert res.status_code in (401, 403)

    def test_disclosure_requires_auth(self):
        """인증 없이 공시 조회 → 401/403"""
        res = client.get("/api/info/disclosure")
        assert res.status_code in (401, 403)
