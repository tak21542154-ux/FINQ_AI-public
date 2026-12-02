"""C2 마켓플레이스 템플릿 별점 테스트 — 평가/재평가 upsert/본인 400/범위 422/
목록·상세 필드/정렬 rating/미로그인/집계 정확성/등록 체인.

계약(데스크톱 UI 와 공유):
 - POST /api/marketplace/templates/{id}/rate  body {"stars": 1~5}
   → {"ok": true, "avg_rating": float, "rating_count": int, "my_stars": int}
   본인 템플릿 400 / 비공개·없는 템플릿 404 / stars 범위 밖 422.
 - 목록·상세에 avg_rating(float|null, 소수1자리) / rating_count(int) / my_stars(int|null).
 - sort=rating: avg desc → 동률 시 rating_count desc → recent.
§178: 통계는 template_ratings rows 실집계만 (자기 별점 금지, 캐시·조작 경로 없음).
전부 결정적(in-memory SQLite, 네트워크 ✗, 시간 의존 ✗).
"""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base, get_db
from app.api.deps import get_current_user
from app.models.models import User
from app.models.condition_models import UserCondition
from app.models.marketplace import StrategyTemplate, TemplateRating
from app.api.routes.marketplace import router as marketplace_router

VALID_RULES = [{"indicator": "rsi", "op": "<", "value": 30, "params": {"period": 14}}]


@pytest.fixture()
def api_ctx():
    """격리 FastAPI 앱 + in-memory SQLite + 사용자 4명(u1 소유 조건식 1개)."""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    session = TestSession()
    users = [
        User(username=f"rate_user{i}", email=f"r{i}@test.local", hashed_password="x", is_active=True)
        for i in (1, 2, 3, 4)
    ]
    session.add_all(users)
    session.commit()
    for u in users:
        session.refresh(u)
    u1, u2, u3, u4 = users

    cond = UserCondition(user_id=u1.id, name="u1 RSI 과매도", rules=VALID_RULES, universe="stock")
    session.add(cond)
    session.commit()
    session.refresh(cond)

    app = FastAPI()
    app.include_router(marketplace_router)

    def _get_db():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    current = {"user": u1}
    app.dependency_overrides[get_db] = _get_db
    app.dependency_overrides[get_current_user] = lambda: current["user"]

    client = TestClient(app)
    yield {
        "client": client, "app": app,
        "u1": u1, "u2": u2, "u3": u3, "u4": u4,
        "current": current, "cond": cond, "Session": TestSession,
    }
    session.close()


def _share(ctx, title="RSI 과매도 조건 공유"):
    """u1(소유자)로 템플릿 공유 → template id. 호출 후 current 는 u1."""
    ctx["current"]["user"] = ctx["u1"]
    r = ctx["client"].post("/api/marketplace/templates", json={
        "title": title, "source": {"kind": "condition", "id": ctx["cond"].id},
    })
    assert r.status_code == 200, r.text
    return r.json()["id"]


def _rate(ctx, as_user, tid, stars):
    ctx["current"]["user"] = ctx[as_user]
    return ctx["client"].post(f"/api/marketplace/templates/{tid}/rate", json={"stars": stars})


# ═════════════════════════════════════════════════════════════════════════════
# 1) 평가 (POST /templates/{id}/rate)
# ═════════════════════════════════════════════════════════════════════════════
class TestRate:
    def test_rate_response_contract(self, api_ctx):
        """타인 템플릿 평가 — 응답 계약 {ok, avg_rating, rating_count, my_stars} 정확히."""
        tid = _share(api_ctx)
        r = _rate(api_ctx, "u2", tid, 4)
        assert r.status_code == 200, r.text
        assert r.json() == {"ok": True, "avg_rating": 4.0, "rating_count": 1, "my_stars": 4}

    def test_rerate_upserts_single_row(self, api_ctx):
        """재평가 upsert — 행 추가 ✗, 기존 행 갱신 (사용자당 템플릿 1행 UNIQUE)."""
        tid = _share(api_ctx)
        assert _rate(api_ctx, "u2", tid, 5).status_code == 200
        r = _rate(api_ctx, "u2", tid, 2)
        assert r.status_code == 200
        assert r.json() == {"ok": True, "avg_rating": 2.0, "rating_count": 1, "my_stars": 2}

        db = api_ctx["Session"]()
        rows = db.query(TemplateRating).filter(
            TemplateRating.template_id == tid,
            TemplateRating.user_id == api_ctx["u2"].id,
        ).all()
        assert len(rows) == 1 and rows[0].stars == 2
        db.close()

    def test_rate_own_template_400(self, api_ctx):
        """본인 템플릿 평가 400 — 자기 별점으로 통계 부풀리기 금지(§178)."""
        tid = _share(api_ctx)
        r = _rate(api_ctx, "u1", tid, 5)
        assert r.status_code == 400
        db = api_ctx["Session"]()
        assert db.query(TemplateRating).count() == 0  # 행도 생성 ✗
        db.close()

    @pytest.mark.parametrize("stars", [0, 6, -1, 100])
    def test_rate_stars_out_of_range_422(self, api_ctx, stars):
        tid = _share(api_ctx)
        assert _rate(api_ctx, "u2", tid, stars).status_code == 422

    def test_rate_missing_stars_422(self, api_ctx):
        tid = _share(api_ctx)
        api_ctx["current"]["user"] = api_ctx["u2"]
        r = api_ctx["client"].post(f"/api/marketplace/templates/{tid}/rate", json={})
        assert r.status_code == 422

    def test_rate_nonexistent_404(self, api_ctx):
        assert _rate(api_ctx, "u2", 999999, 3).status_code == 404

    def test_rate_private_template_404(self, api_ctx):
        """soft delete(비공개) 템플릿은 타인 평가 불가 — 404."""
        tid = _share(api_ctx)
        assert api_ctx["client"].delete(f"/api/marketplace/templates/{tid}").status_code == 200
        assert _rate(api_ctx, "u2", tid, 5).status_code == 404

    def test_rate_without_token_unauthorized(self, api_ctx):
        """미로그인(무토큰) 평가 차단 — 401/403 (HTTPBearer 미들웨어에 따라 다름)."""
        tid = _share(api_ctx)
        bare_app = FastAPI()
        bare_app.include_router(marketplace_router)  # 인증 override ✗ — 실제 인증 경로
        bare_client = TestClient(bare_app)
        r = bare_client.post(f"/api/marketplace/templates/{tid}/rate", json={"stars": 5})
        assert r.status_code in (401, 403), r.text


# ═════════════════════════════════════════════════════════════════════════════
# 2) 목록/상세 필드 (하위호환 — 기존 필드 불변 + avg_rating/rating_count/my_stars 추가)
# ═════════════════════════════════════════════════════════════════════════════
class TestFields:
    def test_list_includes_rating_fields(self, api_ctx):
        """목록 아이템 — 무평가 시 avg null/count 0/my null, 평가 후 실집계·사용자별 my_stars."""
        tid = _share(api_ctx)
        c = api_ctx["client"]

        item = c.get("/api/marketplace/templates").json()["items"][0]
        assert item["avg_rating"] is None
        assert item["rating_count"] == 0
        assert item["my_stars"] is None

        assert _rate(api_ctx, "u2", tid, 5).status_code == 200
        assert _rate(api_ctx, "u3", tid, 4).status_code == 200

        api_ctx["current"]["user"] = api_ctx["u2"]
        item = c.get("/api/marketplace/templates").json()["items"][0]
        assert item["avg_rating"] == 4.5 and item["rating_count"] == 2 and item["my_stars"] == 5

        api_ctx["current"]["user"] = api_ctx["u4"]  # 미평가 사용자 — 통계는 보이고 my 만 null
        item = c.get("/api/marketplace/templates").json()["items"][0]
        assert item["avg_rating"] == 4.5 and item["rating_count"] == 2 and item["my_stars"] is None

    def test_detail_includes_rating_fields(self, api_ctx):
        tid = _share(api_ctx)
        assert _rate(api_ctx, "u2", tid, 3).status_code == 200
        api_ctx["current"]["user"] = api_ctx["u2"]
        body = api_ctx["client"].get(f"/api/marketplace/templates/{tid}").json()
        assert body["avg_rating"] == 3.0 and body["rating_count"] == 1 and body["my_stars"] == 3
        # 기존 상세 계약 불변 — payload/notice 유지
        assert body["payload"] == {"rules": VALID_RULES, "universe": "stock"}
        assert "투자자문·추천이 아닙니다" in body["notice"]

    def test_list_summary_keys_backward_compat(self, api_ctx):
        """기존 필드 전부 유지 + 신규 3필드만 추가 (계약 잠금)."""
        _share(api_ctx)
        item = api_ctx["client"].get("/api/marketplace/templates").json()["items"][0]
        assert set(item.keys()) == {
            "id", "title", "description", "template_type", "asset_class",
            "owner_name", "clone_count", "created_at", "is_mine",
            "avg_rating", "rating_count", "my_stars",
        }


# ═════════════════════════════════════════════════════════════════════════════
# 3) 정렬 sort=rating (avg desc → rating_count desc → recent)
# ═════════════════════════════════════════════════════════════════════════════
class TestSortRating:
    def test_sort_rating_order(self, api_ctx):
        c = api_ctx["client"]
        ta = _share(api_ctx, title="A 조건")   # avg 5.0, count 2
        tb = _share(api_ctx, title="B 조건")   # avg 5.0, count 1 → 동률 시 count 로 A 가 앞
        tc = _share(api_ctx, title="C 조건")   # avg 3.0
        td = _share(api_ctx, title="D 조건")   # 무평가 (먼저 생성)
        te = _share(api_ctx, title="E 조건")   # 무평가 (나중 생성 → recent 로 D 보다 앞)

        assert _rate(api_ctx, "u2", ta, 5).status_code == 200
        assert _rate(api_ctx, "u3", ta, 5).status_code == 200
        assert _rate(api_ctx, "u2", tb, 5).status_code == 200
        assert _rate(api_ctx, "u2", tc, 3).status_code == 200

        body = c.get("/api/marketplace/templates", params={"sort": "rating"}).json()
        assert [i["id"] for i in body["items"]] == [ta, tb, tc, te, td]
        assert body["items"][0]["avg_rating"] == 5.0 and body["items"][0]["rating_count"] == 2
        assert body["items"][3]["avg_rating"] is None  # 무평가는 최하위

    def test_sort_recent_and_popular_unaffected_by_ratings(self, api_ctx):
        """기존 recent/popular 정렬 계약 불변 — 별점은 rating 정렬에만 영향."""
        c = api_ctx["client"]
        t1 = _share(api_ctx, title="첫번째")
        t2 = _share(api_ctx, title="두번째")
        # t1 에만 만점 별점 — recent/popular 순서를 바꾸면 안 된다
        assert _rate(api_ctx, "u2", t1, 5).status_code == 200
        # u2 가 t2 만 복제 → popular 는 clone_count 기준 t2 먼저
        assert c.post(f"/api/marketplace/templates/{t2}/clone").status_code == 200

        recent = c.get("/api/marketplace/templates", params={"sort": "recent"}).json()
        assert [i["id"] for i in recent["items"]] == [t2, t1]
        popular = c.get("/api/marketplace/templates", params={"sort": "popular"}).json()
        assert [i["id"] for i in popular["items"]] == [t2, t1]


# ═════════════════════════════════════════════════════════════════════════════
# 4) 집계 정확성 (§178 — 실제 rows 실집계, 소수 1자리)
# ═════════════════════════════════════════════════════════════════════════════
class TestAggregation:
    def test_aggregation_accuracy_and_rounding(self, api_ctx):
        """3명 평가 (5+4+4)/3=4.333… → 4.3 (소수1자리), 재평가 반영 시 재계산."""
        tid = _share(api_ctx)
        assert _rate(api_ctx, "u2", tid, 5).status_code == 200
        assert _rate(api_ctx, "u3", tid, 4).status_code == 200
        r = _rate(api_ctx, "u4", tid, 4)
        assert r.json() == {"ok": True, "avg_rating": 4.3, "rating_count": 3, "my_stars": 4}

        # 재평가 → (1+4+4)/3 = 3.0, count 불변
        r2 = _rate(api_ctx, "u2", tid, 1)
        assert r2.json() == {"ok": True, "avg_rating": 3.0, "rating_count": 3, "my_stars": 1}

        # DB rows 와 API 통계 일치 (조작 경로 없음 — 실집계 검증)
        db = api_ctx["Session"]()
        stars = sorted(x.stars for x in db.query(TemplateRating).filter(
            TemplateRating.template_id == tid).all())
        db.close()
        assert stars == [1, 4, 4]
        body = api_ctx["client"].get(f"/api/marketplace/templates/{tid}").json()
        assert body["avg_rating"] == round(sum(stars) / len(stars), 1)
        assert body["rating_count"] == len(stars)


# ═════════════════════════════════════════════════════════════════════════════
# 5) 통합 — main.py 라우터/테이블 등록 체인
# ═════════════════════════════════════════════════════════════════════════════
def test_main_registers_rate_route_and_rating_table():
    """main import 시 rate 라우트와 template_ratings 테이블이 create_all 대상으로 등록."""
    import main as main_module

    paths = {getattr(r, "path", None) for r in main_module.app.routes}
    assert "/api/marketplace/templates/{template_id}/rate" in paths
    assert "template_ratings" in Base.metadata.tables
