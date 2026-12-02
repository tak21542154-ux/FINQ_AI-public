"""앱 안 오류신고·건의 게시판 서버 테스트 (2026-09-06).

이 게시판이 '폼' 이 아니라 '게시판' 이려면 **왕복**이 성립해야 한다 —
고객이 자기 글을 다시 찾고, 거기 달린 운영자 답변을 읽고, 덧붙일 수 있어야 한다.
아래는 그 왕복과, 그 과정에서 지켜야 할 두 가지(남의 글 은닉 · §178 상태 조작 금지)를
못박는다.

검증 항목:
  POST /api/support/posts
    1. 작성 → 상태는 언제나 `received`, 답글 0
    2. 유형이 목록에 없으면 400 (지어낸 유형을 저장하지 않는다)
    3. 제목·내용이 너무 짧으면 400
  GET /api/support/posts
    4. 내 글만 보인다 (남의 글 0건)
    5. 운영자 scope=all → 전체 + user_id 노출, 일반 사용자의 scope=all → 403
    6. status 필터 · 알 수 없는 status → 400
  GET /api/support/posts/{id}
    7. 본인 글 → 본문 + 답글 시간순
    8. 남의 글 → **404**(403 이 아니다 — 존재를 알리지 않는다)
    9. 운영자는 남의 글도 본다
  POST /api/support/posts/{id}/replies
    10. 고객 답글 → is_staff=False, reply_count 증가
    11. 운영자 답글 → is_staff=True, 그래도 **상태는 그대로 received**(§178)
    12. 운영자가 자기 글에 단 답글은 운영자 답변이 아니다
    13. 남의 글에 답글 → 404
  PATCH /api/support/posts/{id}/status
    14. 운영자만 변경 가능 · 알 수 없는 상태 400 · 없는 글 404

인메모리 SQLite + get_current_user override 로 검증(다른 라우터 테스트와 같은 방식).
"""
from datetime import datetime, timedelta, timezone

import pytest

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_current_admin, get_current_user
from app.db.database import Base, get_db
from app.models.models import SupportPost, SupportReply, User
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
    """고객 A·B + 운영자 ADMIN."""
    s = SessionLocal()
    made = {}
    for key, name, is_admin in (("a", "custA", False), ("b", "custB", False), ("admin", "boss", True)):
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


def _as(current, users, key):
    current["user"] = users[key]


def _write(client, *, kind="bug", title="로그인이 안 됩니다", content="비밀번호를 맞게 넣어도 튕깁니다"):
    return client.post("/api/support/posts", json={
        "kind": kind, "title": title, "content": content,
        "app_version": "1.0.35", "platform": "desktop",
    })


# ── 1~3. 작성 ────────────────────────────────────────────────────────────────
def test_create_post_starts_as_received(client, current, users):
    _as(current, users, "a")
    r = _write(client)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["kind"] == "bug"
    assert body["kind_label"] == "오류 신고"
    # ★상태를 지어내지 않는다★ 새 글은 언제나 접수다.
    assert body["status"] == "received"
    assert body["status_label"] == "접수"
    assert body["reply_count"] == 0
    assert body["content"] == "비밀번호를 맞게 넣어도 튕깁니다"
    assert body["app_version"] == "1.0.35"
    # 본인 조회에는 작성자 id 를 담지 않는다(필요 없다).
    assert "user_id" not in body


def test_create_post_rejects_unknown_kind(client, current, users):
    _as(current, users, "a")
    r = _write(client, kind="칭찬")
    assert r.status_code == 400
    assert "알 수 없는 유형" in r.json()["detail"]


@pytest.mark.parametrize("title,content", [("짧", "충분히 긴 내용입니다"), ("제목은 충분", "짧다")])
def test_create_post_rejects_too_short(client, current, users, title, content):
    _as(current, users, "a")
    r = _write(client, title=title, content=content)
    assert r.status_code == 400


# ── 4~6. 목록 ────────────────────────────────────────────────────────────────
def test_list_shows_only_my_posts(client, current, users):
    _as(current, users, "a")
    _write(client, title="A 의 글")
    _as(current, users, "b")
    _write(client, title="B 의 글")

    _as(current, users, "a")
    body = client.get("/api/support/posts").json()
    assert body["total"] == 1
    assert [p["title"] for p in body["posts"]] == ["A 의 글"]
    # 목록에는 본문을 싣지 않는다(목록은 목록이다).
    assert "content" not in body["posts"][0]


def test_admin_scope_all_sees_everyone(client, current, users):
    _as(current, users, "a")
    _write(client, title="A 의 글")
    _as(current, users, "b")
    _write(client, title="B 의 글")

    _as(current, users, "admin")
    body = client.get("/api/support/posts?scope=all").json()
    assert body["total"] == 2
    # 운영자 화면은 누구 글인지 알아야 답을 한다.
    assert all("user_id" in p for p in body["posts"])


def test_customer_cannot_request_scope_all(client, current, users):
    _as(current, users, "a")
    _write(client)
    _as(current, users, "b")
    assert client.get("/api/support/posts?scope=all").status_code == 403


def test_list_status_filter(client, current, users, SessionLocal):
    _as(current, users, "a")
    pid = _write(client, title="첫 글").json()["id"]
    _write(client, title="둘째 글")

    _as(current, users, "admin")
    client.patch(f"/api/support/posts/{pid}/status", json={"status": "done"})

    _as(current, users, "a")
    done = client.get("/api/support/posts?status=done").json()
    assert [p["id"] for p in done["posts"]] == [pid]
    received = client.get("/api/support/posts?status=received").json()
    assert pid not in [p["id"] for p in received["posts"]]

    assert client.get("/api/support/posts?status=답변완료").status_code == 400


# ── 7~9. 상세 ────────────────────────────────────────────────────────────────
def test_detail_returns_content_and_replies_in_order(client, current, users):
    _as(current, users, "a")
    pid = _write(client).json()["id"]
    client.post(f"/api/support/posts/{pid}/replies", json={"content": "추가로 겪은 것"})
    _as(current, users, "admin")
    client.post(f"/api/support/posts/{pid}/replies", json={"content": "확인 중입니다"})

    _as(current, users, "a")
    body = client.get(f"/api/support/posts/{pid}").json()
    assert body["content"].startswith("비밀번호")
    assert [r["content"] for r in body["replies"]] == ["추가로 겪은 것", "확인 중입니다"]
    assert [r["author_label"] for r in body["replies"]] == ["작성자", "운영자"]


def test_other_customers_post_is_hidden_as_404(client, current, users):
    _as(current, users, "a")
    pid = _write(client).json()["id"]
    _as(current, users, "b")
    r = client.get(f"/api/support/posts/{pid}")
    # ★403 이면 '그 번호의 글이 있다' 는 사실이 새어 나간다★
    assert r.status_code == 404


def test_admin_can_read_any_post(client, current, users):
    _as(current, users, "a")
    pid = _write(client).json()["id"]
    _as(current, users, "admin")
    body = client.get(f"/api/support/posts/{pid}").json()
    assert body["id"] == pid
    assert body["user_id"] == users["a"].id


# ── 10~13. 답글 ──────────────────────────────────────────────────────────────
def test_customer_reply_counts_and_is_not_staff(client, current, users):
    _as(current, users, "a")
    pid = _write(client).json()["id"]
    r = client.post(f"/api/support/posts/{pid}/replies", json={"content": "이렇게 하면 재현됩니다"})
    assert r.status_code == 200
    assert r.json()["is_staff"] is False
    assert client.get(f"/api/support/posts/{pid}").json()["reply_count"] == 1


def test_admin_reply_does_not_move_status(client, current, users):
    _as(current, users, "a")
    pid = _write(client).json()["id"]
    _as(current, users, "admin")
    reply = client.post(f"/api/support/posts/{pid}/replies", json={"content": "확인했습니다"}).json()
    assert reply["is_staff"] is True

    _as(current, users, "a")
    body = client.get(f"/api/support/posts/{pid}").json()
    assert body["reply_count"] == 1
    # ★답이 달린 것과 해결된 것은 다르다(§178)★
    assert body["status"] == "received"


def test_admin_reply_on_own_post_is_not_staff_answer(client, current, users):
    _as(current, users, "admin")
    pid = _write(client, title="내가 겪은 오류").json()["id"]
    reply = client.post(f"/api/support/posts/{pid}/replies", json={"content": "덧붙입니다"}).json()
    assert reply["is_staff"] is False
    assert reply["author_label"] == "작성자"


def test_reply_on_someone_elses_post_is_404(client, current, users):
    _as(current, users, "a")
    pid = _write(client).json()["id"]
    _as(current, users, "b")
    r = client.post(f"/api/support/posts/{pid}/replies", json={"content": "남의 글에 답글"})
    assert r.status_code == 404


def test_empty_reply_rejected(client, current, users):
    _as(current, users, "a")
    pid = _write(client).json()["id"]
    assert client.post(f"/api/support/posts/{pid}/replies", json={"content": "   "}).status_code == 400


# ── 14. 상태 변경 ────────────────────────────────────────────────────────────
def test_status_update_admin_only(client, current, users):
    _as(current, users, "a")
    pid = _write(client).json()["id"]
    assert client.patch(f"/api/support/posts/{pid}/status", json={"status": "done"}).status_code == 403

    _as(current, users, "admin")
    body = client.patch(f"/api/support/posts/{pid}/status", json={"status": "in_progress"}).json()
    assert body["status"] == "in_progress"
    assert body["status_label"] == "처리 중"


def test_status_update_rejects_unknown_and_missing(client, current, users):
    _as(current, users, "a")
    pid = _write(client).json()["id"]
    _as(current, users, "admin")
    assert client.patch(f"/api/support/posts/{pid}/status", json={"status": "해결됨"}).status_code == 400
    assert client.patch("/api/support/posts/999999/status", json={"status": "done"}).status_code == 404


def test_status_is_stored_not_derived(client, current, users, SessionLocal):
    """DB 에 실제로 남는지 — 응답만 그럴듯한 것이 아니다."""
    _as(current, users, "a")
    pid = _write(client).json()["id"]
    _as(current, users, "admin")
    client.patch(f"/api/support/posts/{pid}/status", json={"status": "done"})

    s = SessionLocal()
    try:
        assert s.query(SupportPost).filter(SupportPost.id == pid).first().status == "done"
    finally:
        s.close()


# ── ⑤ 새 글 접수 알림 ─────────────────────────────────────────────────────────
# ★아무도 안 보는 게시판은 게시판이 아니다★ 고객이 앱에서 오류를 신고해도 운영자가
# 그것을 알 방법이 DB 조회뿐이면, 홈페이지 폼에 적고 답을 못 받던 것과 같다.
# 아래는 "알린다" 와 "알림이 글을 망치지 않는다" 를 함께 못박는다.

@pytest.fixture
def sent(monkeypatch):
    """텔레그램 대신 호출 인자만 모은다 — 테스트가 밖으로 나가지 않는다."""
    calls = []

    def _fake(**kwargs):
        calls.append(kwargs)
        return True

    monkeypatch.setattr("app.api.routes.support.send_support_post_alert", _fake)
    return calls


def test_new_post_notifies_staff(client, current, users, sent):
    _as(current, users, "a")
    pid = _write(client).json()["id"]

    assert len(sent) == 1
    c = sent[0]
    assert c["post_id"] == pid
    assert c["is_followup"] is False
    assert c["kind_label"] == "오류 신고"
    assert c["title"] == "로그인이 안 됩니다"
    assert c["platform"] == "desktop" and c["app_version"] == "1.0.35"
    assert c["user_id"] == users["a"].id
    # ★개인정보 최소화★ 알림 한 줄에 연락처를 흘리지 않는다.
    assert "email" not in c and "phone" not in c


def test_customer_followup_notifies_as_followup(client, current, users, sent):
    _as(current, users, "a")
    pid = _write(client).json()["id"]
    sent.clear()

    client.post(f"/api/support/posts/{pid}/replies", json={"content": "재부팅해도 같습니다"})
    assert len(sent) == 1
    assert sent[0]["is_followup"] is True
    assert sent[0]["post_id"] == pid
    assert "재부팅" in sent[0]["content"]


def test_staff_reply_does_not_notify(client, current, users, sent):
    """운영자가 답한 것을 운영자에게 알리지 않는다."""
    _as(current, users, "a")
    pid = _write(client).json()["id"]
    sent.clear()

    _as(current, users, "admin")
    client.post(f"/api/support/posts/{pid}/replies", json={"content": "확인 중입니다"})
    assert sent == []


def test_admin_own_post_does_not_notify(client, current, users, sent):
    _as(current, users, "admin")
    assert _write(client).status_code == 200
    assert sent == []


def test_alert_failure_does_not_break_the_post(client, current, users, monkeypatch, SessionLocal):
    """★알림이 죽어도 접수는 접수다★ 텔레그램이 터졌다고 고객 신고를 잃지 않는다."""
    def _boom(**_kwargs):
        raise RuntimeError("telegram down")

    monkeypatch.setattr("app.api.routes.support.send_support_post_alert", _boom)
    _as(current, users, "a")
    res = _write(client)
    assert res.status_code == 200
    pid = res.json()["id"]
    # 응답에 발송 여부를 담지 않는다(§178) — "알렸다" 고 말하지 않는다.
    assert "notified" not in res.json()

    s = SessionLocal()
    try:
        assert s.query(SupportPost).filter(SupportPost.id == pid).first() is not None
    finally:
        s.close()


def test_alert_message_escapes_customer_text(monkeypatch):
    """★꺾쇠가 든 오류 제보가 조용히 사라지지 않게★

    HTML parse_mode 로 보내므로 `<class 'KeyError'>` 같은 원문을 그대로 실으면
    텔레그램이 400 으로 거절한다 — 하필 가장 중요한 제보가 안 온다.
    """
    from app.services import telegram_alert as ta

    box = {}
    def _capture(msg):
        box["msg"] = msg
        return True

    monkeypatch.setattr(ta, "send_telegram_alert", _capture)

    ok = ta.send_support_post_alert(
        post_id=7, kind_label="오류 신고", title="<class 'KeyError'> 발생",
        content="주문 시 a < b & c 로그가 납니다", app_version="1.0.35",
        platform="desktop", user_id=3,
    )
    msg = box["msg"]
    assert ok is True
    assert "&lt;class 'KeyError'&gt;" in msg and "a &lt; b &amp; c" in msg
    # 태그로 오해될 원문이 그대로 남아 있지 않다.
    assert "<class" not in msg
    assert "#7" in msg and "user_id" in msg and "desktop · 1.0.35" in msg


def test_alert_message_clips_long_body(monkeypatch):
    from app.services import telegram_alert as ta

    box = {}
    def _capture(msg):
        box["msg"] = msg
        return True

    monkeypatch.setattr(ta, "send_telegram_alert", _capture)
    ta.send_support_post_alert(post_id=1, kind_label="건의", title="긴 글",
                               content="가" * 1000)
    body = box["msg"].split("\n")[-1]
    assert body.endswith("…") and len(body) == ta.SUPPORT_CONTENT_PREVIEW + 1


# ── 17. 운영자 답변 수(`staff_reply_count`) ──────────────────────────────────
# ★왜 합계와 따로 세는가★ `reply_count` 에는 고객이 스스로 덧붙인 설명도 들어간다.
#   그 수만 보고 화면이 「답변이 왔다」고 말하면, 두 번 덧붙인 고객은 답이 온 줄 알고
#   열었다가 제 글만 본다(§178). 「답이 왔는가」를 말할 수 있는 값은 이것뿐이다.
def test_new_post_has_no_staff_reply(client, current, users):
    _as(current, users, "a")
    body = _write(client).json()
    assert body["reply_count"] == 0
    assert body["staff_reply_count"] == 0


def test_customer_followup_is_not_counted_as_staff_reply(client, current, users):
    _as(current, users, "a")
    pid = _write(client).json()["id"]
    for text in ("이렇게 하면 재현됩니다", "화면도 첨부합니다"):
        client.post(f"/api/support/posts/{pid}/replies", json={"content": text})

    detail = client.get(f"/api/support/posts/{pid}").json()
    assert detail["reply_count"] == 2
    # 합계는 2 인데 운영자 답변은 0 이다 — 이 둘이 갈리는 것이 이 값의 존재 이유다.
    assert detail["staff_reply_count"] == 0

    row = next(p for p in client.get("/api/support/posts").json()["posts"] if p["id"] == pid)
    assert row["reply_count"] == 2 and row["staff_reply_count"] == 0


def test_staff_reply_is_counted_for_customer_list_and_detail(client, current, users):
    _as(current, users, "a")
    pid = _write(client).json()["id"]
    client.post(f"/api/support/posts/{pid}/replies", json={"content": "추가 설명입니다"})
    _as(current, users, "admin")
    client.post(f"/api/support/posts/{pid}/replies", json={"content": "확인했습니다"})

    _as(current, users, "a")
    detail = client.get(f"/api/support/posts/{pid}").json()
    assert detail["reply_count"] == 2 and detail["staff_reply_count"] == 1

    row = next(p for p in client.get("/api/support/posts").json()["posts"] if p["id"] == pid)
    assert row["staff_reply_count"] == 1


def test_admin_reply_on_own_post_is_not_counted(client, current, users):
    """운영자가 «자기» 문의에 덧붙인 것은 답변이 아니다 — `add_reply` 의 규칙과 같다."""
    _as(current, users, "admin")
    pid = _write(client, title="내가 겪은 오류").json()["id"]
    client.post(f"/api/support/posts/{pid}/replies", json={"content": "덧붙입니다"})
    assert client.get(f"/api/support/posts/{pid}").json()["staff_reply_count"] == 0


def test_admin_scope_all_counts_each_post_separately(client, current, users):
    """목록은 글마다 제 것을 센다 — 한 글의 답변이 옆 글에 묻어 가지 않는다."""
    _as(current, users, "a")
    answered = _write(client, title="답을 받은 글").json()["id"]
    _write(client, title="아직 답이 없는 글")
    _as(current, users, "b")
    other = _write(client, title="다른 고객 글").json()["id"]

    _as(current, users, "admin")
    client.post(f"/api/support/posts/{answered}/replies", json={"content": "답변 1"})
    client.post(f"/api/support/posts/{answered}/replies", json={"content": "답변 2"})
    client.post(f"/api/support/posts/{other}/replies", json={"content": "답변"})

    got = {p["title"]: p["staff_reply_count"]
           for p in client.get("/api/support/posts?scope=all").json()["posts"]}
    assert got == {"답을 받은 글": 2, "아직 답이 없는 글": 0, "다른 고객 글": 1}


def test_status_update_response_keeps_staff_reply_count(client, current, users):
    _as(current, users, "a")
    pid = _write(client).json()["id"]
    _as(current, users, "admin")
    client.post(f"/api/support/posts/{pid}/replies", json={"content": "확인했습니다"})
    body = client.patch(f"/api/support/posts/{pid}/status", json={"status": "in_progress"}).json()
    assert body["staff_reply_count"] == 1


# ── 15~16. 미답변만 보기 · 오래 기다린 순 (BACKLOG 조각 ⓘ-1·ⓘ-2) ─────────────
# 운영자 목록은 한 장(최대 50건)만 온다. 거르기·정렬이 화면에만 있으면 **그 한 장
# 안에서만** 걸러져 뒷장의 미답변이 없는 것처럼 보이고, 최신순 고정에서는 가장
# 오래 답을 못 받은 글이 언제나 맨 뒷장이라 운영자 눈에 영영 안 띈다.

def test_answered_false_returns_only_posts_without_staff_reply(client, current, users):
    _as(current, users, "a")
    unanswered = _write(client, title="아직 답이 없는 글").json()["id"]
    answered = _write(client, title="답을 받은 글").json()["id"]
    _as(current, users, "admin")
    client.post(f"/api/support/posts/{answered}/replies", json={"content": "확인했습니다"})

    body = client.get("/api/support/posts?scope=all&answered=false").json()
    assert [p["id"] for p in body["posts"]] == [unanswered]
    # ★total 도 걸러진 뒤의 수다★ 이것이 화면이 「이 페이지」 대신 전체를 말할 수 있는 근거다.
    assert body["total"] == 1


def test_answered_true_returns_only_posts_with_staff_reply(client, current, users):
    _as(current, users, "a")
    _write(client, title="아직 답이 없는 글")
    answered = _write(client, title="답을 받은 글").json()["id"]
    _as(current, users, "admin")
    client.post(f"/api/support/posts/{answered}/replies", json={"content": "확인했습니다"})

    body = client.get("/api/support/posts?scope=all&answered=true").json()
    assert [p["id"] for p in body["posts"]] == [answered]
    assert body["total"] == 1


def test_answered_omitted_filters_nothing(client, current, users):
    """기본 동작은 그대로다 — 안 주면 전부 온다(있던 화면이 안 바뀐다)."""
    _as(current, users, "a")
    _write(client, title="글 1")
    _write(client, title="글 2")
    _as(current, users, "admin")
    body = client.get("/api/support/posts?scope=all").json()
    assert body["total"] == 2


def test_customer_followup_is_not_an_answer(client, current, users):
    """★고객이 덧붙인 설명은 답변이 아니다★ 답을 조를수록 응대된 글이 되면 안 된다."""
    _as(current, users, "a")
    pid = _write(client, title="답을 세 번 조른 글").json()["id"]
    for _ in range(3):
        client.post(f"/api/support/posts/{pid}/replies", json={"content": "아직인가요"})

    _as(current, users, "admin")
    body = client.get("/api/support/posts?scope=all&answered=false").json()
    assert [p["id"] for p in body["posts"]] == [pid]
    assert body["posts"][0]["reply_count"] == 3          # 답글은 셋인데
    assert body["posts"][0]["staff_reply_count"] == 0    # 답변은 0건이다


def test_admin_self_reply_on_own_post_is_not_an_answer(client, current, users):
    """운영자가 자기 글에 덧붙인 것은 운영자 답변이 아니다(`is_staff=False` 로 저장된다)."""
    _as(current, users, "admin")
    pid = _write(client, title="운영자가 직접 쓴 글").json()["id"]
    client.post(f"/api/support/posts/{pid}/replies", json={"content": "메모"})
    body = client.get("/api/support/posts?scope=all&answered=false").json()
    assert [p["id"] for p in body["posts"]] == [pid]


def test_answered_filter_does_not_leak_other_customers_posts(client, current, users):
    """거르기가 본인 글 제한을 뚫지 않는다 — 남의 미답변 글이 딸려 오면 안 된다."""
    _as(current, users, "b")
    _write(client, title="다른 고객의 미답변 글")
    _as(current, users, "a")
    mine = _write(client, title="내 미답변 글").json()["id"]

    body = client.get("/api/support/posts?answered=false").json()
    assert [p["id"] for p in body["posts"]] == [mine]
    assert body["total"] == 1


def test_answered_filter_is_independent_of_status(client, current, users):
    """★status 와 섞지 않는다(§178)★ 「완료」로 바꿔 뒀어도 답을 안 달았으면 미답변이다."""
    _as(current, users, "a")
    pid = _write(client, title="완료로 바꿔 뒀지만 답은 없는 글").json()["id"]
    _as(current, users, "admin")
    client.patch(f"/api/support/posts/{pid}/status", json={"status": "done"})

    body = client.get("/api/support/posts?scope=all&answered=false").json()
    assert [p["id"] for p in body["posts"]] == [pid]


def test_answered_filter_combines_with_status_filter(client, current, users):
    _as(current, users, "a")
    plain = _write(client, title="접수 · 미답변").json()["id"]
    done = _write(client, title="완료 · 미답변").json()["id"]
    _as(current, users, "admin")
    client.patch(f"/api/support/posts/{done}/status", json={"status": "done"})

    body = client.get("/api/support/posts?scope=all&answered=false&status=received").json()
    assert [p["id"] for p in body["posts"]] == [plain]


def test_sort_waiting_puts_oldest_first(client, current, users):
    _as(current, users, "a")
    first = _write(client, title="가장 오래 기다린 글").json()["id"]
    _write(client, title="중간 글")
    last = _write(client, title="방금 쓴 글").json()["id"]

    _as(current, users, "admin")
    ids = [p["id"] for p in client.get("/api/support/posts?scope=all&sort=waiting").json()["posts"]]
    assert ids[0] == first and ids[-1] == last


def test_sort_default_is_newest_first(client, current, users):
    """기본은 그대로 최신순이다 — 안 주면 있던 화면의 순서가 안 바뀐다."""
    _as(current, users, "a")
    first = _write(client, title="먼저 쓴 글").json()["id"]
    last = _write(client, title="나중에 쓴 글").json()["id"]
    _as(current, users, "admin")
    ids = [p["id"] for p in client.get("/api/support/posts?scope=all").json()["posts"]]
    assert ids == [last, first]


def test_sort_waiting_survives_paging(client, current, users):
    """★뒷장으로 밀리던 글이 첫 장에 온다★ 이 조각의 목적 그 자체다."""
    _as(current, users, "a")
    ids = [_write(client, title=f"글 {i}").json()["id"] for i in range(5)]
    _as(current, users, "admin")
    page1 = client.get("/api/support/posts?scope=all&sort=waiting&page=1&size=2").json()
    page2 = client.get("/api/support/posts?scope=all&sort=waiting&page=2&size=2").json()
    assert [p["id"] for p in page1["posts"]] == ids[:2]
    assert [p["id"] for p in page2["posts"]] == ids[2:4]
    assert page1["total"] == 5


def test_unknown_sort_is_rejected(client, current, users):
    """지어낸 정렬을 조용히 최신순으로 처리하지 않는다 — 화면이 틀린 순서를 믿게 된다."""
    _as(current, users, "a")
    _write(client)
    _as(current, users, "admin")
    assert client.get("/api/support/posts?scope=all&sort=oldest").status_code == 422


def test_answered_filter_does_not_duplicate_posts(client, current, users):
    """★EXISTS 로 거른다★ 조인이면 답글 수만큼 글이 중복돼 total 이 부푼다."""
    _as(current, users, "a")
    pid = _write(client, title="답변이 여러 건 달린 글").json()["id"]
    _as(current, users, "admin")
    for _ in range(3):
        client.post(f"/api/support/posts/{pid}/replies", json={"content": "답변"})

    body = client.get("/api/support/posts?scope=all&answered=true").json()
    assert [p["id"] for p in body["posts"]] == [pid]
    assert body["total"] == 1


# ── 17. 답을 기다리는 글 (BACKLOG 조각 ⓘ-4) ──────────────────────────────────
# `answered=false` 는 「운영자 답변이 하나라도 있는가」만 본다. 그래서 운영자가 한 번
# 답한 뒤 **고객이 다시 물은 글**은 답변이 있으므로 「미답변만」에서 통째로 빠진다 —
# 답을 기다리는 사람이 목록에서 사라지는 자리였다. `pending` 은 «마지막으로 말을 건
# 쪽» 만 본다.

def test_reasked_post_is_pending_even_though_it_was_answered(client, current, users):
    """★이 조각이 고치는 바로 그 글★ 답을 받고 다시 물은 글."""
    _as(current, users, "a")
    pid = _write(client, title="답을 받고 다시 물은 글").json()["id"]
    _as(current, users, "admin")
    client.post(f"/api/support/posts/{pid}/replies", json={"content": "확인했습니다"})
    _as(current, users, "a")
    client.post(f"/api/support/posts/{pid}/replies", json={"content": "그래도 안 됩니다"})

    _as(current, users, "admin")
    # 옛 조건으로는 «답이 간 글» 이라 미답변 목록에서 빠진다 — 그 사실을 못박는다.
    answered = client.get("/api/support/posts?scope=all&answered=false").json()
    assert [p["id"] for p in answered["posts"]] == []
    # 새 조건은 잡아낸다.
    body = client.get("/api/support/posts?scope=all&pending=true").json()
    assert [p["id"] for p in body["posts"]] == [pid]
    assert body["total"] == 1
    assert body["posts"][0]["awaiting_reply"] is True
    # ★답변 수는 그대로 1 이다★ 두 값이 서로 다른 것을 말한다.
    assert body["posts"][0]["staff_reply_count"] == 1


def test_pending_true_includes_posts_with_no_reply_at_all(client, current, users):
    _as(current, users, "a")
    pid = _write(client, title="아무도 안 본 글").json()["id"]
    _as(current, users, "admin")
    body = client.get("/api/support/posts?scope=all&pending=true").json()
    assert [p["id"] for p in body["posts"]] == [pid]


def test_pending_false_is_posts_the_staff_answered_last(client, current, users):
    _as(current, users, "a")
    done = _write(client, title="답이 마지막인 글").json()["id"]
    _write(client, title="아직 안 본 글")
    _as(current, users, "admin")
    client.post(f"/api/support/posts/{done}/replies", json={"content": "확인했습니다"})

    body = client.get("/api/support/posts?scope=all&pending=false").json()
    assert [p["id"] for p in body["posts"]] == [done]
    assert body["total"] == 1
    assert body["posts"][0]["awaiting_reply"] is False


def test_pending_omitted_filters_nothing(client, current, users):
    """안 주면 동작이 그대로다 — 있던 화면·앱이 안 바뀐다."""
    _as(current, users, "a")
    _write(client, title="글 1")
    _write(client, title="글 2")
    _as(current, users, "admin")
    assert client.get("/api/support/posts?scope=all").json()["total"] == 2


def test_customer_followup_after_answer_reopens_pending(client, current, users):
    """운영자 답변 → 고객 재질문 → 운영자 답변으로 다시 닫힌다(공이 오간다)."""
    _as(current, users, "a")
    pid = _write(client, title="주고받는 글").json()["id"]
    _as(current, users, "admin")
    client.post(f"/api/support/posts/{pid}/replies", json={"content": "확인했습니다"})
    assert client.get("/api/support/posts?scope=all&pending=true").json()["total"] == 0
    _as(current, users, "a")
    client.post(f"/api/support/posts/{pid}/replies", json={"content": "그래도 안 됩니다"})
    _as(current, users, "admin")
    assert client.get("/api/support/posts?scope=all&pending=true").json()["total"] == 1
    client.post(f"/api/support/posts/{pid}/replies", json={"content": "다시 확인했습니다"})
    assert client.get("/api/support/posts?scope=all&pending=true").json()["total"] == 0


def test_admin_self_reply_on_own_post_does_not_close_pending(client, current, users):
    """★운영자가 자기 글에 덧붙인 것은 운영자 답변이 아니다★ `is_staff` 규칙 그대로."""
    _as(current, users, "admin")
    pid = _write(client, title="운영자 자기 글").json()["id"]
    client.post(f"/api/support/posts/{pid}/replies", json={"content": "메모를 덧붙임"})
    body = client.get("/api/support/posts?scope=all&pending=true").json()
    assert [p["id"] for p in body["posts"]] == [pid]


def test_pending_is_independent_of_status(client, current, users):
    """★상태와 섞지 않는다(§178)★ 「완료」로 바꿔 두고 답은 안 단 글이 가장 놓치기 쉽다."""
    _as(current, users, "a")
    pid = _write(client, title="완료로 바뀐 미답변 글").json()["id"]
    _as(current, users, "admin")
    client.patch(f"/api/support/posts/{pid}/status", json={"status": "done"})
    body = client.get("/api/support/posts?scope=all&pending=true").json()
    assert [p["id"] for p in body["posts"]] == [pid]


def test_pending_filter_does_not_duplicate_posts(client, current, users):
    """답글이 여러 개라도 글이 두 번 실리면 안 된다(조인이 아니라 EXISTS)."""
    _as(current, users, "a")
    pid = _write(client, title="답글이 많은 글").json()["id"]
    for _ in range(3):
        client.post(f"/api/support/posts/{pid}/replies", json={"content": "아직인가요"})
    _as(current, users, "admin")
    body = client.get("/api/support/posts?scope=all&pending=true").json()
    assert [p["id"] for p in body["posts"]] == [pid]
    assert body["total"] == 1


def test_pending_filter_does_not_leak_other_customers_posts(client, current, users):
    """거르기가 본인 글 범위를 넓히지 않는다."""
    _as(current, users, "b")
    _write(client, title="남의 글")
    _as(current, users, "a")
    mine = _write(client, title="내 글").json()["id"]
    body = client.get("/api/support/posts?pending=true").json()
    assert [p["id"] for p in body["posts"]] == [mine]
    assert body["total"] == 1


def test_pending_combines_with_status_filter(client, current, users):
    _as(current, users, "a")
    a = _write(client, title="접수 상태 미답변").json()["id"]
    b = _write(client, title="처리중 상태 미답변").json()["id"]
    _as(current, users, "admin")
    client.patch(f"/api/support/posts/{b}/status", json={"status": "in_progress"})
    body = client.get("/api/support/posts?scope=all&pending=true&status=received").json()
    assert [p["id"] for p in body["posts"]] == [a]


def test_awaiting_reply_is_reported_on_detail_and_status_update(client, current, users):
    """목록만이 아니라 상세·상태변경 응답도 같은 값을 말한다(화면이 대조할 수 있다)."""
    _as(current, users, "a")
    pid = _write(client, title="상세에서도 보이는가").json()["id"]
    assert client.get(f"/api/support/posts/{pid}").json()["awaiting_reply"] is True
    _as(current, users, "admin")
    client.post(f"/api/support/posts/{pid}/replies", json={"content": "확인했습니다"})
    assert client.get(f"/api/support/posts/{pid}").json()["awaiting_reply"] is False
    upd = client.patch(f"/api/support/posts/{pid}/status", json={"status": "done"}).json()
    assert upd["awaiting_reply"] is False


def test_new_post_response_says_it_awaits_reply(client, current, users):
    _as(current, users, "a")
    assert _write(client, title="방금 쓴 글").json()["awaiting_reply"] is True


# ── ⓘ-4′. '오래 기다린 순' 은 접수 순이 아니라 «고객이 마지막으로 말을 건 순» ──────
#
# 접수 순(`id asc`)으로 줄을 세우면, 운영자가 한 번 답한 뒤 고객이 다시 물은 글이
# **영영 맨 앞**에 남는다. 그 고객은 이미 한 번 답을 받았고 방금 다시 물었는데도,
# 사흘째 첫 답을 못 받은 사람보다 앞에 선다 — 「오래 기다린 순」이 정작 가장 오래
# 기다린 사람을 뒤로 미는 자리였다.

BASE = datetime(2026, 9, 1, 0, 0, 0, tzinfo=timezone.utc)


def _stamp_post(SessionLocal, post_id, when):
    """글의 접수 시각을 못박는다(`None` 이면 시각을 지운다 — 옛 줄 재현)."""
    s = SessionLocal()
    s.query(SupportPost).filter(SupportPost.id == post_id).update({"created_at": when})
    s.commit()
    s.close()


def _stamp_last_reply(SessionLocal, post_id, when):
    """그 글의 **가장 나중 답글**의 시각을 못박는다."""
    s = SessionLocal()
    rid = (s.query(SupportReply.id).filter(SupportReply.post_id == post_id)
             .order_by(SupportReply.id.desc()).first())[0]
    s.query(SupportReply).filter(SupportReply.id == rid).update({"created_at": when})
    s.commit()
    s.close()


def _ids(client, query):
    return [p["id"] for p in client.get(query).json()["posts"]]


def test_reasked_post_does_not_outrank_the_customer_who_never_got_an_answer(
        client, current, users, SessionLocal):
    """★이 조각의 목적 그 자체★ 오래 전에 올려 답을 받고 **방금 다시 물은** 글이,
    사흘째 첫 답을 못 받은 글보다 앞에 서면 안 된다."""
    _as(current, users, "a")
    old = _write(client, title="오래 전에 올렸고 답도 받았다").json()["id"]
    _stamp_post(SessionLocal, old, BASE)
    _as(current, users, "admin")
    client.post(f"/api/support/posts/{old}/replies", json={"content": "답변드립니다"})
    _stamp_last_reply(SessionLocal, old, BASE + timedelta(hours=1))

    _as(current, users, "b")
    never = _write(client, title="아직 한 번도 답을 못 받았다").json()["id"]
    _stamp_post(SessionLocal, never, BASE + timedelta(days=1))

    # 오래된 글의 고객이 «방금» 다시 묻는다.
    _as(current, users, "a")
    client.post(f"/api/support/posts/{old}/replies", json={"content": "아직인가요?"})
    _stamp_last_reply(SessionLocal, old, BASE + timedelta(days=3))

    _as(current, users, "admin")
    assert _ids(client, "/api/support/posts?scope=all&sort=waiting") == [never, old]


def test_staff_reply_time_does_not_move_the_queue_position(
        client, current, users, SessionLocal):
    """★재는 것은 «고객이» 말한 때다★ 운영자가 답한 시각을 섞으면 답을 할수록
    대기 시간이 짧아 보여, 조른 사람이 뒤로 밀린다."""
    _as(current, users, "a")
    first = _write(client, title="먼저 물었다").json()["id"]
    _stamp_post(SessionLocal, first, BASE)
    _as(current, users, "b")
    second = _write(client, title="나중에 물었다").json()["id"]
    _stamp_post(SessionLocal, second, BASE + timedelta(days=1))

    # 운영자가 «먼저 물은» 글에 아주 나중에 답한다 — 고객은 그 뒤로 말이 없다.
    _as(current, users, "admin")
    client.post(f"/api/support/posts/{first}/replies", json={"content": "확인 중입니다"})
    _stamp_last_reply(SessionLocal, first, BASE + timedelta(days=9))
    assert _ids(client, "/api/support/posts?scope=all&sort=waiting") == [first, second]


def test_waiting_ties_fall_back_to_receipt_order(client, current, users, SessionLocal):
    """같은 시각이면 접수 순으로 가른다 — 안 그러면 페이지를 넘길 때 같은 글이
    두 번 나오거나 통째로 빠진다."""
    _as(current, users, "a")
    ids = [_write(client, title=f"글 {i}").json()["id"] for i in range(3)]
    for i in ids:
        _stamp_post(SessionLocal, i, BASE)
    _as(current, users, "admin")
    assert _ids(client, "/api/support/posts?scope=all&sort=waiting") == ids


def test_waiting_puts_unknown_time_first_not_wherever_the_db_likes(
        client, current, users, SessionLocal):
    """★빈 시각의 자리를 DB 에 맡기지 않는다★ SQLite 는 앞, PostgreSQL 은 뒤라
    운영에서만 순서가 뒤집힌다. 모르는 글은 **앞**에 둔다 — 뒤로 보내면 영영
    눈에 안 띈다."""
    _as(current, users, "a")
    known = _write(client, title="시각을 아는 글").json()["id"]
    _stamp_post(SessionLocal, known, BASE)
    unknown = _write(client, title="시각이 없는 옛 글").json()["id"]
    _stamp_post(SessionLocal, unknown, None)
    _as(current, users, "admin")
    assert _ids(client, "/api/support/posts?scope=all&sort=waiting") == [unknown, known]


def test_recent_sort_is_untouched(client, current, users, SessionLocal):
    """기본(최신순)은 접수 순 그대로다 — 고객이 다시 물었다고 목록이 뒤섞이면
    운영자가 보던 화면이 이유 없이 흔들린다."""
    _as(current, users, "a")
    first = _write(client, title="먼저").json()["id"]
    _stamp_post(SessionLocal, first, BASE)
    second = _write(client, title="나중").json()["id"]
    _stamp_post(SessionLocal, second, BASE + timedelta(days=1))
    client.post(f"/api/support/posts/{first}/replies", json={"content": "다시 여쭙니다"})
    _stamp_last_reply(SessionLocal, first, BASE + timedelta(days=5))
    _as(current, users, "admin")
    assert _ids(client, "/api/support/posts?scope=all") == [second, first]


# ── last_customer_at — 화면이 순서의 근거를 보여 줄 수 있어야 한다 ────────────
def test_last_customer_at_is_the_post_time_when_nothing_was_added(client, current, users):
    _as(current, users, "a")
    body = _write(client).json()
    assert body["last_customer_at"] == body["created_at"]


def test_last_customer_at_moves_to_the_followup(client, current, users, SessionLocal):
    _as(current, users, "a")
    pid = _write(client).json()["id"]
    _stamp_post(SessionLocal, pid, BASE)
    client.post(f"/api/support/posts/{pid}/replies", json={"content": "이렇게도 해 봤습니다"})
    _stamp_last_reply(SessionLocal, pid, BASE + timedelta(days=2))
    row = client.get("/api/support/posts").json()["posts"][0]
    detail = client.get(f"/api/support/posts/{pid}").json()
    assert row["last_customer_at"] == detail["last_customer_at"]
    assert row["last_customer_at"] != row["created_at"]


def test_last_customer_at_ignores_staff_replies(client, current, users, SessionLocal):
    """운영자가 답한 시각은 「고객이 말을 건 때」가 아니다."""
    _as(current, users, "a")
    pid = _write(client).json()["id"]
    _stamp_post(SessionLocal, pid, BASE)
    _as(current, users, "admin")
    client.post(f"/api/support/posts/{pid}/replies", json={"content": "답변드립니다"})
    _stamp_last_reply(SessionLocal, pid, BASE + timedelta(days=4))
    row = client.get("/api/support/posts?scope=all").json()["posts"][0]
    assert row["last_customer_at"] == row["created_at"]


def test_last_customer_at_is_null_when_nothing_is_known(client, current, users, SessionLocal):
    """★모르면 지어내지 않는다(§178)★ 시각이 없는 옛 줄에 오늘 날짜를 채워 넣으면
    운영자가 「방금 온 글」로 읽는다."""
    _as(current, users, "a")
    pid = _write(client).json()["id"]
    _stamp_post(SessionLocal, pid, None)
    row = client.get("/api/support/posts").json()["posts"][0]
    assert row["last_customer_at"] is None


def test_status_change_response_keeps_last_customer_at(client, current, users, SessionLocal):
    _as(current, users, "a")
    pid = _write(client).json()["id"]
    _stamp_post(SessionLocal, pid, BASE)
    client.post(f"/api/support/posts/{pid}/replies", json={"content": "추가로 적습니다"})
    _stamp_last_reply(SessionLocal, pid, BASE + timedelta(days=2))
    detail = client.get(f"/api/support/posts/{pid}").json()
    _as(current, users, "admin")
    body = client.patch(f"/api/support/posts/{pid}/status", json={"status": "done"}).json()
    # 상태를 바꿔도 「고객이 마지막으로 말을 건 때」는 안 움직인다 — 운영자가 상태를
    # 눌렀다고 고객이 다시 말을 건 것이 아니다.
    assert body["last_customer_at"] == detail["last_customer_at"] != detail["created_at"]
