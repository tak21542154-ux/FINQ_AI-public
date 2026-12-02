"""운영자 답변 → 글쓴이 단말 푸시 (게시판 조각 ⓖ-2, 2026-09-06).

배지(PC·폰)는 앱이 떠 있을 때만 「답이 왔다」를 말한다. 앱을 끈 고객에게 닿는
통로는 푸시뿐이고, 없던 것은 '운영자 답변을 그 통로에 태우는 자리' 였다.

여기서 못박는 것:
  1. 운영자가 답하면 **글쓴이의 활성 토큰**으로 나간다
  2. 고객이 스스로 덧붙인 설명은 푸시를 만들지 않는다(자기 폰에 자기 글을 알리지 않는다)
  3. 운영자가 자기 글에 덧붙인 것도 운영자 답변이 아니다 → 푸시 없음
  4. 받는 사람은 언제나 글쓴이다 — 답한 운영자에게 가지 않는다
  5. 비활성 토큰은 쓰지 않는다 · 토큰이 없으면 no_device 로 건너뛴다(§178)
  6. 「시스템 알림」을 끈 고객에게는 보내지 않는다
  7. 발송이 실패해도 답글은 200 이고, 응답에 발송 여부를 담지 않는다(§178)
  8. 잠금화면 본문에 **답글 내용을 싣지 않는다**
"""
import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_current_admin, get_current_user
from app.api.routes import push as push_routes
from app.api.routes.support import router as support_router
from app.db.database import Base, get_db
from app.models.models import DeviceToken, User
from app.services import support_push


@pytest.fixture
def SessionLocal():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False},
                           poolclass=StaticPool)
    Base.metadata.create_all(bind=engine)
    yield sessionmaker(bind=engine)
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


@pytest.fixture
def current():
    return {"user": None}


@pytest.fixture
def sent(monkeypatch):
    """firebase 를 부르지 않는다 — 무엇을 들고 갔는지만 받아 적는다."""
    calls = []

    def _fake(tokens, title, body, data=None, image_url=None):
        calls.append({"tokens": list(tokens), "title": title, "body": body, "data": data})
        return {"success_count": len(tokens), "failure_count": 0, "responses": [], "error": None}

    monkeypatch.setattr(support_push.firebase_service, "send_batch_push", _fake)
    return calls


@pytest.fixture
def app(SessionLocal, current):
    app = FastAPI()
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
    s = SessionLocal()
    made = {}
    for key, name, is_admin in (("a", "custA", False), ("admin", "boss", True)):
        u = User(username=name, email=f"{name}@example.com", hashed_password="x",
                 is_admin=is_admin)
        s.add(u)
        made[key] = u
    s.commit()
    for u in made.values():
        s.refresh(u)
    s.expunge_all()
    s.close()
    return made


@pytest.fixture(autouse=True)
def clean_prefs():
    push_routes._user_prefs.clear()
    yield
    push_routes._user_prefs.clear()


def _as(current, users, key):
    current["user"] = users[key]


def _token(SessionLocal, user_id, token, active=True, platform="android"):
    s = SessionLocal()
    s.add(DeviceToken(user_id=user_id, token=token, platform=platform, is_active=active))
    s.commit()
    s.close()


def _new_post(client, current, users, title="주문 버튼이 안 눌립니다"):
    _as(current, users, "a")
    r = client.post("/api/support/posts",
                    json={"kind": "bug", "title": title, "content": "눌러도 아무 일이 없습니다"})
    assert r.status_code == 200
    return r.json()["id"]


# ── 1·4·8 ────────────────────────────────────────────────────────────────────
def test_운영자_답변은_글쓴이_단말로_간다(client, current, users, SessionLocal, sent):
    _token(SessionLocal, users["a"].id, "tok-A1")
    _token(SessionLocal, users["admin"].id, "tok-ADMIN")
    pid = _new_post(client, current, users)

    _as(current, users, "admin")
    r = client.post(f"/api/support/posts/{pid}/replies", json={"content": "확인했습니다"})
    assert r.status_code == 200
    assert r.json()["is_staff"] is True

    assert len(sent) == 1
    # 4. 답한 운영자에게 가지 않는다
    assert sent[0]["tokens"] == ["tok-A1"]
    assert sent[0]["data"] == {"type": "support_reply", "post_id": str(pid)}
    # 8. 답글 내용은 잠금화면에 싣지 않는다
    assert "확인했습니다" not in sent[0]["body"]
    assert "주문 버튼이 안 눌립니다" in sent[0]["body"]


# ── 2 ────────────────────────────────────────────────────────────────────────
def test_고객이_덧붙인_설명은_푸시를_만들지_않는다(client, current, users, SessionLocal, sent):
    _token(SessionLocal, users["a"].id, "tok-A1")
    pid = _new_post(client, current, users)
    _as(current, users, "a")
    r = client.post(f"/api/support/posts/{pid}/replies", json={"content": "이렇게 하면 재현됩니다"})
    assert r.status_code == 200
    assert r.json()["is_staff"] is False
    assert sent == []


# ── 3 ────────────────────────────────────────────────────────────────────────
def test_운영자가_자기_글에_덧붙인_것은_답변이_아니다(client, current, users, SessionLocal, sent):
    _token(SessionLocal, users["admin"].id, "tok-ADMIN")
    _as(current, users, "admin")
    pid = client.post("/api/support/posts",
                      json={"kind": "other", "title": "내부 메모", "content": "적어 둔다"}).json()["id"]
    r = client.post(f"/api/support/posts/{pid}/replies", json={"content": "덧붙임"})
    assert r.status_code == 200
    assert r.json()["is_staff"] is False
    assert sent == []


# ── 5 ────────────────────────────────────────────────────────────────────────
def test_비활성_토큰은_쓰지_않는다(client, current, users, SessionLocal, sent):
    _token(SessionLocal, users["a"].id, "tok-OLD", active=False)
    _token(SessionLocal, users["a"].id, "tok-NEW")
    pid = _new_post(client, current, users)
    _as(current, users, "admin")
    client.post(f"/api/support/posts/{pid}/replies", json={"content": "답"})
    assert sent[0]["tokens"] == ["tok-NEW"]


def test_토큰이_없으면_보내지_않고_사유를_남긴다():
    out = support_push.send_staff_reply_push(tokens=[], post_id=1, post_title="제목")
    assert out == {"sent": 0, "failed": 0, "skipped": "no_device", "error": None}


def test_등록된_단말이_없어도_답글은_저장된다(client, current, users, sent):
    pid = _new_post(client, current, users)
    _as(current, users, "admin")
    r = client.post(f"/api/support/posts/{pid}/replies", json={"content": "답"})
    assert r.status_code == 200
    assert sent == []          # firebase 를 부르지도 않았다
    _as(current, users, "a")
    assert client.get(f"/api/support/posts/{pid}").json()["replies"][0]["is_staff"] is True


# ── 6 ────────────────────────────────────────────────────────────────────────
def test_시스템_알림을_끈_고객에게는_보내지_않는다(client, current, users, SessionLocal, sent):
    _token(SessionLocal, users["a"].id, "tok-A1")
    push_routes._user_prefs[users["a"].id] = dict(push_routes.DEFAULT_PREFS, system=False)
    pid = _new_post(client, current, users)
    _as(current, users, "admin")
    assert client.post(f"/api/support/posts/{pid}/replies", json={"content": "답"}).status_code == 200
    assert sent == []


def test_카테고리가_꺼져_있으면_토큰이_있어도_건너뛴다():
    out = support_push.send_staff_reply_push(tokens=["t"], post_id=1, post_title="제목",
                                             category_enabled=False)
    assert out["skipped"] == "category_off"
    assert out["sent"] == 0


# ── 7 ────────────────────────────────────────────────────────────────────────
def test_발송이_실패해도_답글은_200_이고_응답에_발송여부가_없다(
        client, current, users, SessionLocal, monkeypatch):
    _token(SessionLocal, users["a"].id, "tok-A1")

    def _boom(**kwargs):
        raise RuntimeError("firebase 미설정")

    monkeypatch.setattr(support_push.firebase_service, "send_batch_push", _boom)
    pid = _new_post(client, current, users)
    _as(current, users, "admin")
    r = client.post(f"/api/support/posts/{pid}/replies", json={"content": "답"})
    assert r.status_code == 200
    body = r.json()
    assert "push" not in body and "notified" not in body and "sent" not in body


def test_firebase_실패는_성공으로_보고되지_않는다(monkeypatch):
    monkeypatch.setattr(
        support_push.firebase_service, "send_batch_push",
        lambda **kw: {"success_count": 0, "failure_count": 1, "responses": [],
                      "error": "Firebase 미초기화"})
    out = support_push.send_staff_reply_push(tokens=["t"], post_id=3, post_title="제목")
    assert out["sent"] == 0 and out["failed"] == 1
    assert out["error"] == "Firebase 미초기화"
    assert out["skipped"] is None


def test_발송_예외는_삼키고_실패로_돌려준다(monkeypatch):
    def _boom(**kwargs):
        raise RuntimeError("네트워크 끊김")
    monkeypatch.setattr(support_push.firebase_service, "send_batch_push", _boom)
    out = support_push.send_staff_reply_push(tokens=["t1", "t2"], post_id=3, post_title="제목")
    assert out == {"sent": 0, "failed": 2, "skipped": None, "error": "네트워크 끊김"}


# ── 문구 규칙 ────────────────────────────────────────────────────────────────
def test_제목이_없으면_지어내지_않고_글번호로_말한다():
    msg = support_push.staff_reply_push_message(post_id=42, post_title="   ")
    assert "#42" in msg["body"]
    assert "「」" not in msg["body"]


def test_긴_제목은_잘라도_말줄임을_남긴다():
    msg = support_push.staff_reply_push_message(post_id=1, post_title="가" * 200)
    assert "…" in msg["body"]
    assert len(msg["body"]) < 100


def test_data_는_전부_문자열이다():
    msg = support_push.staff_reply_push_message(post_id=9, post_title="제목")
    assert all(isinstance(v, str) for v in msg["data"].values())


def test_처리됐다고_넓혀_말하지_않는다():
    body = support_push.staff_reply_push_message(post_id=1, post_title="제목")["body"]
    for word in ("완료", "해결", "처리됐", "조치"):
        assert word not in body
