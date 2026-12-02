"""세션이 만료된 회, 커뮤니티가 «차단 필터를 끈 답» 을 200 으로 내주지 않는다.

★고객이 겪던 것★ 커뮤니티 목록/상세는 비로그인 공개 조회라 인증이 «선택» 이었고,
그 선택 의존성(`get_current_user_optional`)은 토큰이 무효인 회를 **조용히 익명으로**
떨어뜨렸다. 액세스 토큰은 60분짜리라(`config.py`) 앱을 한 시간 넘게 켜 둔 고객이
커뮤니티를 열면 오류 한 줄 없이 **차단해 둔 작성자의 글이 다시 보였다** — 양쪽 앱의
「401 이면 재발급 한 번」은 401 이 안 오니 돌지 않았다.

여기서 못 박는 것:
  1. 토큰을 **안 실은** 회(진짜 비로그인) → 200 · 공개 뷰. 한 글자도 안 바뀐다.
  2. 만료된 토큰 → 401 (앱의 재발급 갈래가 돈다)
  3. `tv`(토큰 버전)가 어긋난 토큰 — 비번을 바꾼 뒤의 옛 토큰 → 401
  4. 망가진 토큰 → 401
  5. 성한 토큰 → 200 이고 **차단 필터가 실제로 걸린다**
  6. 상세(`/posts/{id}`)도 같은 문을 쓴다
"""
from datetime import timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.security import create_access_token, get_password_hash
from app.db.database import Base, get_db
from app.models.models import CommunityBlock, CommunityPost, User
from app.api.routes.community import router as community_router


@pytest.fixture
def db_engine():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    yield engine
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


@pytest.fixture
def SessionLocal(db_engine):
    return sessionmaker(bind=db_engine)


@pytest.fixture
def app(SessionLocal):
    """의존성 override 를 `get_db` 하나만 둔다 — 인증은 **진짜 토큰으로** 뚫는다."""
    a = FastAPI()
    a.include_router(community_router)

    def _get_db():
        s = SessionLocal()
        try:
            yield s
        finally:
            s.close()

    a.dependency_overrides[get_db] = _get_db
    yield a
    a.dependency_overrides.clear()


@pytest.fixture
def client(app):
    with TestClient(app) as c:
        yield c


@pytest.fixture
def seed(SessionLocal):
    """고객(me) 1명 + 남(other) 1명 · 글 2개 · me 가 other 를 차단해 둔 상태."""
    s = SessionLocal()
    try:
        me = User(username="me", email="me@example.com",
                  hashed_password=get_password_hash("pw"), full_name="me")
        other = User(username="other", email="other@example.com",
                     hashed_password=get_password_hash("pw"), full_name="other")
        s.add_all([me, other])
        s.flush()
        mine = CommunityPost(user_id=me.id, nickname="익명", category="자유",
                             symbol="", title="내 글", content="c")
        theirs = CommunityPost(user_id=other.id, nickname="익명", category="자유",
                               symbol="", title="차단한 사람 글", content="c")
        s.add_all([mine, theirs])
        s.flush()
        s.add(CommunityBlock(user_id=me.id, blocked_user_id=other.id))
        s.commit()
        return {"me": me.id, "other": other.id,
                "mine": mine.id, "theirs": theirs.id,
                "tv": int(getattr(me, "token_version", 0) or 0)}
    finally:
        s.close()


def _auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _titles(body) -> list[str]:
    return [p["title"] for p in body["posts"]]


# ── 1. 진짜 비로그인은 그대로다 ──────────────────────────────────────────────
def test_no_token_still_public_200(client, seed):
    r = client.get("/api/community/posts")
    assert r.status_code == 200
    # 차단은 «요청자» 의 것이라 비로그인에는 안 걸린다(기존 공개 계약).
    assert set(_titles(r.json())) == {"내 글", "차단한 사람 글"}


# ── 2~4. 토큰을 실었는데 서버가 못 받는 회 → 401 ─────────────────────────────
def test_expired_token_is_401_not_silent_anonymous(client, seed):
    expired = create_access_token(
        {"sub": str(seed["me"]), "username": "me", "tv": seed["tv"]},
        expires_delta=timedelta(minutes=-5),
    )
    r = client.get("/api/community/posts", headers=_auth(expired))
    assert r.status_code == 401, (
        "만료 토큰이 200 이면 앱의 재발급 갈래가 안 돌고 차단 필터가 조용히 꺼진다"
    )


def test_stale_token_version_is_401(client, seed):
    # 비번을 바꾼 뒤의 옛 토큰 — 서명은 성하지만 `tv` 가 어긋난다.
    stale = create_access_token(
        {"sub": str(seed["me"]), "username": "me", "tv": seed["tv"] + 1}
    )
    r = client.get("/api/community/posts", headers=_auth(stale))
    assert r.status_code == 401


def test_garbage_token_is_401(client, seed):
    r = client.get("/api/community/posts", headers=_auth("not-a-jwt"))
    assert r.status_code == 401


# ── 5~6. 성한 토큰은 그대로 돌고, 차단 필터가 실제로 걸린다 ──────────────────
def test_valid_token_applies_block_filter(client, seed):
    good = create_access_token(
        {"sub": str(seed["me"]), "username": "me", "tv": seed["tv"]}
    )
    r = client.get("/api/community/posts", headers=_auth(good))
    assert r.status_code == 200
    assert _titles(r.json()) == ["내 글"]


def test_post_detail_uses_the_same_gate(client, seed):
    good = create_access_token(
        {"sub": str(seed["me"]), "username": "me", "tv": seed["tv"]}
    )
    expired = create_access_token(
        {"sub": str(seed["me"]), "username": "me", "tv": seed["tv"]},
        expires_delta=timedelta(minutes=-5),
    )
    path = f"/api/community/posts/{seed['theirs']}"
    # 성한 토큰: 차단한 작성자의 글은 404 로 은닉된다(기존 규칙).
    assert client.get(path, headers=_auth(good)).status_code == 404
    # 만료 토큰: 그 글을 200 으로 보여 주지 않는다 — 401 이다.
    assert client.get(path, headers=_auth(expired)).status_code == 401
    # 비로그인: 공개 조회 그대로.
    assert client.get(path).status_code == 200
