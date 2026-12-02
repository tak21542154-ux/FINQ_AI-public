"""고객 불만·환불요청·오류신고 추적 — 어드민 조회/처리 API 테스트 (2026-10-18).

페퍼 포츠 요원이 출시 전 필수로 짚은 항목: "고객 불만·환불요청을 체계적으로
수집·추적하는 구조가 없다". 조사 결과 완전히 새로운 표가 필요한 것이 아니라
이미 있던 `support.py`(앱 안 오류신고·건의 게시판, `SupportPost`)에 유형
(complaint·refund) 과 운영자 전용 처리 메모(`admin_note`)만 보태면 됐다 — 이
테스트는 그 확장과, 운영자가 그것을 보고 처리하는 새 엔드포인트
(`GET /api/admin/feedback` · `PATCH /api/admin/feedback/{id}`)를 검증한다.

검증 항목:
  POST /api/support/posts (유형 확장 확인)
    1. kind="complaint" → 저장·조회 가능 (불만)
    2. kind="refund" → 저장·조회 가능 (환불요청)
  GET /api/admin/feedback
    3. 글이 하나도 없으면 빈 목록(§178 — 가짜로 채우지 않는다)
    4. 전체 목록 조회 → kind_label/status_label 표시
    5. status 필터
    6. kind 필터
    7. 알 수 없는 status/kind → 400
    8. 운영자가 아니면 403
  PATCH /api/admin/feedback/{id}
    9. 상태만 변경
    10. 메모만 변경 (상태는 그대로)
    11. 둘 다 비어 있으면 400 (§178 — 아무 일도 안 했는데 200을 돌려주지 않는다)
    12. 알 수 없는 상태 → 400
    13. 없는 글 → 404
    14. 운영자가 아니면 403
"""
import pytest

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_current_admin, get_current_user
from app.db.database import Base, get_db
from app.models.models import SupportPost, User
from app.api.routes.admin import router as admin_router
from app.api.routes.support import router as support_router


# ── fixtures ─────────────────────────────────────────────────────────────────
@pytest.fixture
def db_engine():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    yield engine
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


@pytest.fixture
def SessionLocal(db_engine):
    return sessionmaker(bind=db_engine)


@pytest.fixture
def current():
    """요청 주체 전환 홀더 — current["user"] = User."""
    return {"user": None}


@pytest.fixture
def app(db_engine, SessionLocal, current):
    app = FastAPI()
    app.include_router(admin_router)
    app.include_router(support_router)

    def _get_db():
        s = SessionLocal()
        try:
            yield s
        finally:
            s.close()

    def _admin():
        u = current["user"]
        if u is None or not u.is_admin:
            from fastapi import HTTPException
            raise HTTPException(403, "관리자 권한이 필요합니다.")
        return u

    app.dependency_overrides[get_db] = _get_db
    app.dependency_overrides[get_current_user] = lambda: current["user"]
    app.dependency_overrides[get_current_admin] = _admin
    yield app
    app.dependency_overrides.clear()


@pytest.fixture
def client(app):
    with TestClient(app) as c:
        yield c


@pytest.fixture
def users(SessionLocal):
    """고객 A + 운영자 ADMIN."""
    s = SessionLocal()
    made = {}
    for key, name, is_admin in (("cust", "custA", False), ("admin", "boss", True)):
        u = User(username=name, email=f"{name}@example.com",
                 hashed_password="x", is_admin=is_admin)
        s.add(u)
        made[key] = u
    s.commit()
    for u in made.values():
        s.refresh(u)
    s.expunge_all()
    s.close()
    return made


def _make_post(SessionLocal, *, user_id, kind="bug", status="received", title="t", content="c"):
    s = SessionLocal()
    p = SupportPost(user_id=user_id, kind=kind, title=title, content=content,
                     status=status, reply_count=0)
    s.add(p)
    s.commit()
    s.refresh(p)
    s.expunge_all()
    s.close()
    return p


# ══════════════════════════════════════════════════════════════════════════════
# POST /api/support/posts — 유형 확장 확인 (complaint·refund)
# ══════════════════════════════════════════════════════════════════════════════

class TestSupportKindExpansion:
    def test_complaint_kind_accepted(self, client, current, users):
        current["user"] = users["cust"]
        resp = client.post("/api/support/posts", json={
            "kind": "complaint", "title": "불만입니다", "content": "서비스가 느립니다",
        })
        assert resp.status_code == 200
        body = resp.json()
        assert body["kind"] == "complaint"
        assert body["kind_label"] == "불만"
        assert body["status"] == "received"

    def test_refund_kind_accepted(self, client, current, users):
        current["user"] = users["cust"]
        resp = client.post("/api/support/posts", json={
            "kind": "refund", "title": "환불요청", "content": "환불해주세요 부탁드립니다",
        })
        assert resp.status_code == 200
        body = resp.json()
        assert body["kind"] == "refund"
        assert body["kind_label"] == "환불요청"


# ══════════════════════════════════════════════════════════════════════════════
# GET /api/admin/feedback
# ══════════════════════════════════════════════════════════════════════════════

class TestListFeedback:
    def test_empty_list_when_no_posts(self, client, current, users):
        """§178 — 접수된 글이 없으면 빈 목록을 그대로 돌려준다(가짜로 채우지 않는다)."""
        current["user"] = users["admin"]
        resp = client.get("/api/admin/feedback")
        assert resp.status_code == 200
        body = resp.json()
        assert body["total"] == 0
        assert body["items"] == []

    def test_list_all(self, client, current, users, SessionLocal):
        current["user"] = users["admin"]
        _make_post(SessionLocal, user_id=users["cust"].id, kind="complaint", title="불만1", content="느려요")
        _make_post(SessionLocal, user_id=users["cust"].id, kind="refund", title="환불1", content="환불요청합니다")
        resp = client.get("/api/admin/feedback")
        assert resp.status_code == 200
        body = resp.json()
        assert body["total"] == 2
        kinds = {item["kind"] for item in body["items"]}
        assert kinds == {"complaint", "refund"}
        labels = {item["kind_label"] for item in body["items"]}
        assert labels == {"불만", "환불요청"}

    def test_filter_by_status(self, client, current, users, SessionLocal):
        current["user"] = users["admin"]
        _make_post(SessionLocal, user_id=users["cust"].id, kind="complaint", status="received")
        _make_post(SessionLocal, user_id=users["cust"].id, kind="refund", status="done")
        resp = client.get("/api/admin/feedback", params={"status": "done"})
        assert resp.status_code == 200
        body = resp.json()
        assert body["total"] == 1
        assert body["items"][0]["status"] == "done"

    def test_filter_by_kind(self, client, current, users, SessionLocal):
        current["user"] = users["admin"]
        _make_post(SessionLocal, user_id=users["cust"].id, kind="complaint")
        _make_post(SessionLocal, user_id=users["cust"].id, kind="bug")
        resp = client.get("/api/admin/feedback", params={"kind": "complaint"})
        assert resp.status_code == 200
        body = resp.json()
        assert body["total"] == 1
        assert body["items"][0]["kind"] == "complaint"

    def test_unknown_status_400(self, client, current, users):
        current["user"] = users["admin"]
        resp = client.get("/api/admin/feedback", params={"status": "nope"})
        assert resp.status_code == 400

    def test_unknown_kind_400(self, client, current, users):
        current["user"] = users["admin"]
        resp = client.get("/api/admin/feedback", params={"kind": "nope"})
        assert resp.status_code == 400

    def test_non_admin_forbidden(self, client, current, users):
        current["user"] = users["cust"]
        resp = client.get("/api/admin/feedback")
        assert resp.status_code == 403


# ══════════════════════════════════════════════════════════════════════════════
# PATCH /api/admin/feedback/{id}
# ══════════════════════════════════════════════════════════════════════════════

class TestUpdateFeedback:
    def test_update_status_only(self, client, current, users, SessionLocal):
        current["user"] = users["admin"]
        p = _make_post(SessionLocal, user_id=users["cust"].id, kind="refund")
        resp = client.patch(f"/api/admin/feedback/{p.id}", json={"status": "in_progress"})
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "in_progress"
        assert body["admin_note"] is None

    def test_update_note_only_keeps_status(self, client, current, users, SessionLocal):
        current["user"] = users["admin"]
        p = _make_post(SessionLocal, user_id=users["cust"].id, kind="complaint", status="received")
        resp = client.patch(f"/api/admin/feedback/{p.id}", json={"admin_note": "환불팀에 전달함"})
        assert resp.status_code == 200
        body = resp.json()
        assert body["admin_note"] == "환불팀에 전달함"
        assert body["status"] == "received"

    def test_update_both(self, client, current, users, SessionLocal):
        current["user"] = users["admin"]
        p = _make_post(SessionLocal, user_id=users["cust"].id, kind="refund")
        resp = client.patch(f"/api/admin/feedback/{p.id}", json={
            "status": "done", "admin_note": "환불 처리 완료",
        })
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "done"
        assert body["admin_note"] == "환불 처리 완료"

    def test_empty_body_400(self, client, current, users, SessionLocal):
        """§178 — 상태도 메모도 없으면 아무 일도 안 한 것이다. 200으로 속이지 않는다."""
        current["user"] = users["admin"]
        p = _make_post(SessionLocal, user_id=users["cust"].id)
        resp = client.patch(f"/api/admin/feedback/{p.id}", json={})
        assert resp.status_code == 400

    def test_unknown_status_400(self, client, current, users, SessionLocal):
        current["user"] = users["admin"]
        p = _make_post(SessionLocal, user_id=users["cust"].id)
        resp = client.patch(f"/api/admin/feedback/{p.id}", json={"status": "nope"})
        assert resp.status_code == 400

    def test_not_found_404(self, client, current, users):
        current["user"] = users["admin"]
        resp = client.patch("/api/admin/feedback/99999", json={"status": "done"})
        assert resp.status_code == 404

    def test_non_admin_forbidden(self, client, current, users, SessionLocal):
        p = _make_post(SessionLocal, user_id=users["cust"].id)
        current["user"] = users["cust"]
        resp = client.patch(f"/api/admin/feedback/{p.id}", json={"status": "done"})
        assert resp.status_code == 403
