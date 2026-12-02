"""websocket_chat.py(종목별 실시간 채팅) 영속화 회귀 테스트.

이 라우터는 아직 main.py 에 등록되지 않은 준비 단계 코드다(§178) — 실제 활성
실시간 이벤트 시스템은 `app/ws/realtime.py`(test_community_ws.py 참조)이며 서로 다른 기능.

수정 전에는 채팅 메시지/채팅방/신고가 전부 TODO 상태로 저장되지 않고 사라졌다
(재시작하면 히스토리 전멸, /chat/rooms 는 항상 total_messages=0/last_message=None,
/chat/report 는 아무것도 남기지 않음). 이번 변경은 이미 정의돼 있던
ChatRoom/ChatMessage/ChatReport 모델을 실제로 채워 넣는 **추가 전용** 기능 구현이다.

전부 결정적(in-memory SQLite, 네트워크 ✗, 시간 의존 ✗). 실자금/체결 코드 미접촉.
"""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base, get_db
from app.models.models import User
from app.api import websocket_chat as chat_module
from app.api.websocket_chat import (
    router as chat_router,
    ChatRoom,
    ChatMessage,
    ChatReport,
    save_chat_message,
)


@pytest.fixture()
def chat_ctx():
    """격리 FastAPI 앱 + in-memory SQLite + 사용자 1명."""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    session = TestSession()
    user = User(
        username="chulsoo",
        email="chulsoo@example.com",
        hashed_password="x",
    )
    session.add(user)
    session.commit()
    session.refresh(user)

    app = FastAPI()
    app.include_router(chat_router)

    def _get_db():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _get_db

    client = TestClient(app)
    yield {"client": client, "user": user, "Session": TestSession, "engine": engine}
    session.close()


def test_chat_rooms_default_to_zero_before_any_message(chat_ctx):
    """메시지가 없으면 total_messages=0·last_message=None (가짜 수치 없음)."""
    resp = chat_ctx["client"].get("/chat/rooms")
    assert resp.status_code == 200
    rooms = resp.json()
    assert len(rooms) == 5
    for room in rooms:
        assert room["total_messages"] == 0
        assert room["last_message"] is None
        assert room["online_count"] == 0


def test_save_chat_message_persists_and_updates_room_count(chat_ctx):
    """메시지를 저장하면 DB에 남고, 채팅방 total_messages 가 갱신된다."""
    db = chat_ctx["Session"]()
    try:
        user_id = chat_ctx["user"].id
        msg = save_chat_message(db, "005930", user_id, "삼성전자 오늘 반등할까요?")
        assert msg.id is not None
        assert msg.content == "삼성전자 오늘 반등할까요?"

        room = db.query(ChatRoom).filter(ChatRoom.room_id == "005930").first()
        assert room is not None
        assert room.room_name == "삼성전자"
        assert room.total_messages == 1

        # 두 번째 메시지 → 카운트 누적
        save_chat_message(db, "005930", user_id, "두번째 메시지")
        db.refresh(room)
        assert room.total_messages == 2
    finally:
        db.close()


def test_chat_rooms_reflect_saved_messages(chat_ctx):
    """저장된 메시지가 있으면 /chat/rooms 가 실제 개수/마지막 메시지를 반환한다."""
    db = chat_ctx["Session"]()
    try:
        save_chat_message(db, "005930", chat_ctx["user"].id, "안녕하세요")
    finally:
        db.close()

    resp = chat_ctx["client"].get("/chat/rooms")
    rooms = {r["room_id"]: r for r in resp.json()}
    assert rooms["005930"]["total_messages"] == 1
    assert rooms["005930"]["last_message"]["content"] == "안녕하세요"
    # 메시지 없는 방은 여전히 정직하게 0/None
    assert rooms["000660"]["total_messages"] == 0
    assert rooms["000660"]["last_message"] is None


def test_chat_history_returns_persisted_messages_with_username(chat_ctx):
    """히스토리 조회는 실제 저장된 메시지 + username 을 오래된 순으로 반환한다."""
    db = chat_ctx["Session"]()
    try:
        save_chat_message(db, "005930", chat_ctx["user"].id, "첫 메시지")
        save_chat_message(db, "005930", chat_ctx["user"].id, "두번째 메시지")
    finally:
        db.close()

    resp = chat_ctx["client"].get("/chat/history/005930")
    assert resp.status_code == 200
    body = resp.json()
    assert body["room_id"] == "005930"
    assert body["has_more"] is False
    assert [m["content"] for m in body["messages"]] == ["첫 메시지", "두번째 메시지"]
    assert body["messages"][0]["username"] == "chulsoo"


def test_chat_history_empty_room_is_honest_empty_list(chat_ctx):
    """메시지가 없는 방은 빈 리스트를 반환한다(가짜 데이터 없음)."""
    resp = chat_ctx["client"].get("/chat/history/999999")
    assert resp.status_code == 200
    body = resp.json()
    assert body["messages"] == []
    assert body["has_more"] is False


def test_chat_history_same_timestamp_still_sorts_by_insert_order(chat_ctx):
    """★같은 순간에 저장된 메시지도 저장 순서대로 나온다(2026-10-17)★

    `created_at` 기본값은 파이썬 `datetime.now()` 라 빠르게 연달아 온 메시지
    둘이 같은 값을 받을 수 있다(실측 — 전수 시험에서 간헐적으로 순서가
    뒤집혔다). 여기서는 그 동점 상황을 직접 만들어, 정렬이 `id`(삽입 순서)
    로 깨지는지 확인한다 — 운에 맡기지 않는다.
    """
    db = chat_ctx["Session"]()
    try:
        m1 = save_chat_message(db, "005930", chat_ctx["user"].id, "먼저 온 메시지")
        m2 = save_chat_message(db, "005930", chat_ctx["user"].id, "나중에 온 메시지")
        # ★동점을 강제로 만든다★ 둘의 created_at 을 같은 값으로 맞춘다.
        m1.created_at = m2.created_at
        db.commit()
    finally:
        db.close()

    resp = chat_ctx["client"].get("/chat/history/005930")
    assert resp.status_code == 200
    body = resp.json()
    # id 가 더 작은(먼저 저장된) 쪽이 여전히 먼저 나와야 한다.
    assert [m["content"] for m in body["messages"]] == ["먼저 온 메시지", "나중에 온 메시지"]


def test_chat_history_pagination_has_more(chat_ctx):
    """limit 보다 메시지가 많으면 has_more=True."""
    db = chat_ctx["Session"]()
    try:
        for i in range(3):
            save_chat_message(db, "005930", chat_ctx["user"].id, f"메시지{i}")
    finally:
        db.close()

    resp = chat_ctx["client"].get("/chat/history/005930", params={"limit": 2})
    body = resp.json()
    assert len(body["messages"]) == 2
    assert body["has_more"] is True


def test_report_message_persists_report_and_increments_count(chat_ctx):
    """신고하면 ChatReport 가 남고, 메시지의 report_count/is_reported 가 갱신된다."""
    db = chat_ctx["Session"]()
    try:
        msg = save_chat_message(db, "005930", chat_ctx["user"].id, "부적절한 내용")
        msg_id = msg.id
    finally:
        db.close()

    resp = chat_ctx["client"].post(
        "/chat/report",
        params={"message_id": msg_id, "reason": "abuse", "reporter_id": chat_ctx["user"].id},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "reported"
    assert body["report_count"] == 1

    db = chat_ctx["Session"]()
    try:
        stored = db.query(ChatMessage).filter(ChatMessage.id == msg_id).first()
        assert stored.is_reported is True
        assert stored.report_count == 1
        report = db.query(ChatReport).filter(ChatReport.message_id == msg_id).first()
        assert report is not None
        assert report.reason == "abuse"
    finally:
        db.close()


def test_report_unknown_message_returns_not_found(chat_ctx):
    """존재하지 않는 메시지를 신고하면 정직하게 not_found."""
    resp = chat_ctx["client"].post(
        "/chat/report",
        params={"message_id": 999999, "reason": "spam", "reporter_id": chat_ctx["user"].id},
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "not_found"
