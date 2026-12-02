"""커뮤니티 작성자 차단 테스트 (2026-07-12) — 모바일 스토어 UGC 요건(Apple 1.2).

검증 항목:
  POST /api/community/posts/{id}/block-author
    1. 차단 성공 → {"blocked": true} + community_blocks 행 생성
    2. 자기 자신(내 글 작성자) 차단 → 400
    3. AI 글(작성자 없음) 차단 → 400
    4. 없는 글 → 404
    5. 멱등 — 두 번 차단해도 행 1개 + {"blocked": true}
  DELETE /api/community/posts/{id}/block-author
    6. 해제 → {"blocked": false} + 행 삭제, 재해제도 멱등
  GET /api/community/blocks
    7. 개수만 반환 (익명 원칙 — 상대 정보 미노출)
  DELETE /api/community/blocks
    13. 전부 해제 → {"removed": n, "count": 0} + 남의 차단은 안 건드림, 재호출 멱등
    14. 해제 뒤 목록/상세가 되돌아온다 (그 글 번호를 몰라도 풀린다)
  필터 효과:
    8. 목록 — 차단 작성자의 글 제외, AI 글(user_id NULL)은 유지 ★NOT IN NULL 함정★
    9. 상세 — 차단 작성자의 글은 404 은닉
    10. 상세 댓글 — 차단 작성자의 댓글 제외, AI/타인 댓글 유지
    11. 비로그인(익명) 조회 — 필터 없음(공개 계약 유지)
    12. 응답에 user_id 미노출 (익명성 원칙)

인메모리 SQLite + get_current_user/get_current_viewer override 로 검증.
"""
import pytest

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base, get_db
from app.api.deps import get_current_user, get_current_viewer
from app.models.models import User, CommunityPost, CommunityComment, CommunityBlock
from app.core.security import get_password_hash
from app.api.routes.community import router as community_router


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
    """요청 주체 전환 홀더 — current["user"] = User | None."""
    return {"user": None}


@pytest.fixture
def app(db_engine, SessionLocal, current):
    app = FastAPI()
    app.include_router(community_router)

    def _get_db():
        s = SessionLocal()
        try:
            yield s
        finally:
            s.close()

    # conftest 의 FastAPI __init__ 패치가 심은 override 를 테스트 전용으로 대체
    app.dependency_overrides[get_db] = _get_db
    app.dependency_overrides[get_current_user] = lambda: current["user"]
    app.dependency_overrides[get_current_viewer] = lambda: current["user"]
    yield app
    app.dependency_overrides.clear()


@pytest.fixture
def client(app):
    with TestClient(app) as c:
        yield c


@pytest.fixture
def seed(SessionLocal):
    """유저 3명(A/B/C) + 글 4개 + 댓글 3개.

    글: A글(post_a), C글(post_c), AI글(post_ai, user_id NULL), B글(post_b)
    post_c 의 댓글: A댓글 / C댓글 / AI댓글
    """
    s = SessionLocal()
    try:
        users = {}
        for name in ("usera", "userb", "userc"):
            u = User(username=name, email=f"{name}@example.com",
                     hashed_password=get_password_hash("pw"), full_name=name)
            s.add(u)
            s.flush()
            users[name] = u.id

        def _post(uid, title, is_ai=False):
            p = CommunityPost(user_id=uid, nickname="익명", category="자유",
                              symbol="", title=title, content="내용", is_ai=is_ai)
            s.add(p)
            s.flush()
            return p.id

        ids = {
            "post_a": _post(users["usera"], "A의 글"),
            "post_c": _post(users["userc"], "C의 글"),
            "post_ai": _post(None, "AI 시황 브리핑", is_ai=True),
            "post_b": _post(users["userb"], "B의 글"),
        }
        for uid, nick, text, is_ai in (
            (users["usera"], "익명A", "A의 댓글", False),
            (users["userc"], "익명C", "C의 댓글", False),
            (None, "AI 애널리스트", "AI의 댓글", True),
        ):
            s.add(CommunityComment(post_id=ids["post_c"], user_id=uid,
                                   nickname=nick, content=text, is_ai=is_ai))
        s.commit()

        detached = {}
        for name, uid in users.items():
            u = s.query(User).filter(User.id == uid).first()
            s.expunge(u)
            detached[name] = u
        return {"users": detached, "uids": users, **ids}
    finally:
        s.close()


def _as(current, seed, name):
    current["user"] = seed["users"][name] if name else None


# ── 1. 차단 성공 ─────────────────────────────────────────────────────────────
def test_block_author_success(client, current, seed, SessionLocal):
    _as(current, seed, "userb")
    r = client.post(f"/api/community/posts/{seed['post_a']}/block-author")
    assert r.status_code == 200
    assert r.json() == {"blocked": True}

    s = SessionLocal()
    try:
        rows = s.query(CommunityBlock).filter(CommunityBlock.user_id == seed["uids"]["userb"]).all()
        assert len(rows) == 1
        assert rows[0].blocked_user_id == seed["uids"]["usera"]
    finally:
        s.close()


# ── 2. 자기차단 400 ──────────────────────────────────────────────────────────
def test_block_self_400(client, current, seed):
    _as(current, seed, "usera")
    r = client.post(f"/api/community/posts/{seed['post_a']}/block-author")
    assert r.status_code == 400
    assert "자기 자신" in r.json()["detail"]


# ── 3. AI 글 400 ─────────────────────────────────────────────────────────────
def test_block_ai_post_400(client, current, seed):
    _as(current, seed, "userb")
    r = client.post(f"/api/community/posts/{seed['post_ai']}/block-author")
    assert r.status_code == 400
    assert "AI" in r.json()["detail"]


# ── 4. 없는 글 404 ───────────────────────────────────────────────────────────
def test_block_missing_post_404(client, current, seed):
    _as(current, seed, "userb")
    assert client.post("/api/community/posts/99999/block-author").status_code == 404
    assert client.delete("/api/community/posts/99999/block-author").status_code == 404


# ── 5. 멱등 차단 ─────────────────────────────────────────────────────────────
def test_block_idempotent(client, current, seed, SessionLocal):
    _as(current, seed, "userb")
    url = f"/api/community/posts/{seed['post_a']}/block-author"
    assert client.post(url).json() == {"blocked": True}
    assert client.post(url).json() == {"blocked": True}  # unique 충돌 없이 성공 유지

    s = SessionLocal()
    try:
        n = s.query(CommunityBlock).filter(
            CommunityBlock.user_id == seed["uids"]["userb"],
            CommunityBlock.blocked_user_id == seed["uids"]["usera"],
        ).count()
        assert n == 1
    finally:
        s.close()


# ── 6. 차단 해제(멱등) ───────────────────────────────────────────────────────
def test_unblock_and_idempotent(client, current, seed, SessionLocal):
    _as(current, seed, "userb")
    url = f"/api/community/posts/{seed['post_a']}/block-author"
    client.post(url)

    r = client.delete(url)
    assert r.status_code == 200 and r.json() == {"blocked": False}

    s = SessionLocal()
    try:
        assert s.query(CommunityBlock).filter(
            CommunityBlock.user_id == seed["uids"]["userb"]).count() == 0
    finally:
        s.close()

    # 이미 해제된 상태에서 재해제 → 멱등
    assert client.delete(url).json() == {"blocked": False}

    # 해제 후 글이 다시 보인다
    titles = [p["title"] for p in client.get("/api/community/posts").json()["posts"]]
    assert "A의 글" in titles


# ── 7. 차단 개수 ─────────────────────────────────────────────────────────────
def test_blocks_count_only(client, current, seed):
    _as(current, seed, "userb")
    assert client.get("/api/community/blocks").json() == {"count": 0}

    client.post(f"/api/community/posts/{seed['post_a']}/block-author")
    client.post(f"/api/community/posts/{seed['post_c']}/block-author")

    body = client.get("/api/community/blocks").json()
    assert body == {"count": 2}  # 개수 외 어떤 상대 정보도 없다


# ── 8. 목록 필터 — 차단 글 제외 + AI 글 유지 ─────────────────────────────────
def test_list_hides_blocked_author_keeps_ai(client, current, seed):
    _as(current, seed, "userb")
    client.post(f"/api/community/posts/{seed['post_a']}/block-author")

    body = client.get("/api/community/posts").json()
    titles = [p["title"] for p in body["posts"]]
    assert "A의 글" not in titles                 # 차단 작성자의 글 제외
    assert "AI 시황 브리핑" in titles              # user_id NULL — NOT IN 함정 회피
    assert "C의 글" in titles and "B의 글" in titles
    assert body["total"] == 3


# ── 9. 상세 — 차단 작성자의 글 404 ───────────────────────────────────────────
def test_detail_blocked_author_404(client, current, seed):
    _as(current, seed, "userb")
    client.post(f"/api/community/posts/{seed['post_a']}/block-author")

    assert client.get(f"/api/community/posts/{seed['post_a']}").status_code == 404
    # 다른 글은 정상
    assert client.get(f"/api/community/posts/{seed['post_c']}").status_code == 200


# ── 10. 상세 댓글 필터 — 차단 작성자 댓글 제외, AI/타인 유지 ─────────────────
def test_detail_filters_blocked_comments(client, current, seed):
    _as(current, seed, "userb")
    client.post(f"/api/community/posts/{seed['post_a']}/block-author")  # A 차단

    body = client.get(f"/api/community/posts/{seed['post_c']}").json()
    texts = [c["content"] for c in body["comments"]]
    assert "A의 댓글" not in texts   # 차단 작성자의 댓글 제외
    assert "C의 댓글" in texts       # 타인 댓글 유지
    assert "AI의 댓글" in texts      # AI 댓글(user_id NULL) 유지


# ── 11. 비로그인 조회 — 필터 없음 ────────────────────────────────────────────
def test_anonymous_list_unfiltered(client, current, seed, SessionLocal):
    # userb 가 A 를 차단해 둔 상태라도
    _as(current, seed, "userb")
    client.post(f"/api/community/posts/{seed['post_a']}/block-author")

    # 익명 요청에는 차단 필터가 적용되지 않는다 (공개 계약 유지)
    _as(current, seed, None)
    body = client.get("/api/community/posts").json()
    assert body["total"] == 4
    assert client.get(f"/api/community/posts/{seed['post_a']}").status_code == 200


# ── 12. 익명성 — 응답에 user_id 미노출 ───────────────────────────────────────
def test_no_user_id_exposed(client, current, seed):
    _as(current, seed, "userb")
    listing = client.get("/api/community/posts").json()
    for p in listing["posts"]:
        assert "user_id" not in p
    detail = client.get(f"/api/community/posts/{seed['post_c']}").json()
    assert "user_id" not in detail
    for c in detail["comments"]:
        assert "user_id" not in c
    r = client.post(f"/api/community/posts/{seed['post_a']}/block-author")
    assert set(r.json().keys()) == {"blocked"}


# ── 13. 전부 해제 — 내 것만, 멱등 ────────────────────────────────────────────
def test_clear_all_blocks(client, current, seed, SessionLocal):
    # userc 도 A 를 차단해 둔다 — 남의 차단을 같이 지우면 안 된다
    _as(current, seed, "userc")
    client.post(f"/api/community/posts/{seed['post_a']}/block-author")

    # userb 는 A·C 둘을 차단
    _as(current, seed, "userb")
    client.post(f"/api/community/posts/{seed['post_a']}/block-author")
    client.post(f"/api/community/posts/{seed['post_c']}/block-author")
    assert client.get("/api/community/blocks").json()["count"] == 2

    r = client.delete("/api/community/blocks")
    assert r.status_code == 200
    # 익명 원칙 — 응답에 상대 정보는 없다(개수뿐)
    assert r.json() == {"removed": 2, "count": 0}
    assert client.get("/api/community/blocks").json()["count"] == 0

    # 멱등 — 없는데 또 불러도 성공
    assert client.delete("/api/community/blocks").json() == {"removed": 0, "count": 0}

    # 남의 차단(userc → A)은 그대로 남아 있다
    with SessionLocal() as s:
        assert s.query(CommunityBlock).filter(
            CommunityBlock.user_id == seed["uids"]["userc"]).count() == 1


# ── 14. 전부 해제 뒤 — 글 번호를 몰라도 목록/상세가 돌아온다 ─────────────────
def test_clear_all_restores_visibility(client, current, seed):
    _as(current, seed, "userb")
    client.post(f"/api/community/posts/{seed['post_a']}/block-author")
    assert client.get(f"/api/community/posts/{seed['post_a']}").status_code == 404

    client.delete("/api/community/blocks")   # 글 번호를 쓰지 않는다

    assert client.get(f"/api/community/posts/{seed['post_a']}").status_code == 200
    titles = [p["title"] for p in client.get("/api/community/posts").json()["posts"]]
    assert "A의 글" in titles
