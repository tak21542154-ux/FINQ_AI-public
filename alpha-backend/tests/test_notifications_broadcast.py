"""브리핑·마감 요약·이상 변동이 앱 알림함에 남는지 못박는 테스트 (BACKLOG ⓜ).

지금까지 `ai_scheduler` 는 이 셋을 **푸시만** 하고 아무 데도 저장하지 않아,
푸시를 놓치거나 지운 고객은 앱 어디에서도 다시 볼 수 없었다.

여기서 못박는 것:
  1. 세 파이프라인이 **푸시 토큰이 하나도 없어도** 전체 공지 행을 남긴다.
  2. 저장이 실패하면 성공을 위장하지 않는다(§178) — rollback + False.
  3. `/api/notifications` 가 저장된 알림을 감사 로그와 **시간순으로 합쳐서** 준다.
  4. 앱이 아는 5가지 타입 밖으로 나가지 않는다(폰 아이콘·색 테이블이 못박혀 있다).
"""
import os
import sys
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.ai.ai_scheduler import (  # noqa: E402
    BROADCAST_ANOMALY,
    BROADCAST_BRIEFING,
    BROADCAST_CLOSING,
    save_broadcast_message,
)
from app.api.routes.notifications import (  # noqa: E402
    _MESSAGE_TYPE_MAP,
    _message_to_notification,
    _sort_key,
    router as notifications_router,
)

# 폰 알림 화면(`alpha-mobile/app/notifications.tsx`)의 ICON/COLOR 테이블
APP_KNOWN_TYPES = {"execution", "target", "stop_loss", "system", "signal"}


# ─────────────────────────────────────────────────────────────────────────────
# 1. save_broadcast_message
# ─────────────────────────────────────────────────────────────────────────────

class TestSaveBroadcastMessage:
    def test_saves_broadcast_row_and_commits(self):
        db = MagicMock()
        assert save_broadcast_message(db, BROADCAST_BRIEFING, "제목", "본문") is True

        saved = db.add.call_args[0][0]
        assert saved.user_id is None          # 특정 고객이 아니라 전체 공지
        assert saved.message_type == BROADCAST_BRIEFING
        assert saved.title == "제목"
        assert saved.content == "본문"
        db.commit.assert_called_once()

    def test_failure_is_not_faked_as_success(self):
        """§178 — 저장 실패를 True 로 돌려주지 않는다."""
        db = MagicMock()
        db.commit.side_effect = RuntimeError("DB down")

        assert save_broadcast_message(db, BROADCAST_CLOSING, "제목", "본문") is False
        db.rollback.assert_called_once()

    def test_message_types_are_mapped_to_app_known_types(self):
        for kind in (BROADCAST_BRIEFING, BROADCAST_CLOSING, BROADCAST_ANOMALY):
            assert _MESSAGE_TYPE_MAP[kind] in APP_KNOWN_TYPES
        assert set(_MESSAGE_TYPE_MAP.values()) <= APP_KNOWN_TYPES


# ─────────────────────────────────────────────────────────────────────────────
# 2. 세 파이프라인이 토큰 0개여도 남긴다
# ─────────────────────────────────────────────────────────────────────────────

@pytest.fixture
def _no_tokens_db():
    """DeviceToken 조회가 0건인 Session Mock"""
    db = MagicMock()
    db.query.return_value.join.return_value.filter.return_value.all.return_value = []
    db.query.return_value.join.return_value.filter.return_value.limit.return_value.all.return_value = []
    # 장 마감 알림은 고객별로 나간다(2026-09-17) — 토큰이 0건이어도 «고객» 은 있다.
    db.query.return_value.filter.return_value.all.return_value = [(1,)]
    return db


def _saved_types(db):
    return [c[0][0].message_type for c in db.add.call_args_list]


class TestPipelinesLeaveTrace:
    @pytest.mark.asyncio
    async def test_morning_briefing_saved_without_tokens(self, _no_tokens_db):
        from app.ai.ai_scheduler import _DEFAULT_WATCH_STOCKS, default_morning_handler

        closes = {c: [60000.0 + i * 10 for i in range(60)] for c in _DEFAULT_WATCH_STOCKS}
        with patch("app.ai.ai_scheduler.fetch_closes_map", AsyncMock(return_value=closes)), \
             patch("app.ai.ai_scheduler.SessionLocal", return_value=_no_tokens_db), \
             patch("app.ai.ai_scheduler.send_batch_push") as push, \
             patch("app.ai.ai_scheduler.send_telegram_alert", MagicMock()):
            await default_morning_handler()

        push.assert_not_called()                       # 토큰이 없으니 푸시는 안 나간다
        assert BROADCAST_BRIEFING in _saved_types(_no_tokens_db)   # 그래도 남는다

    @pytest.mark.asyncio
    async def test_closing_report_saved_without_tokens(self, _no_tokens_db):
        from app.ai.ai_scheduler import default_closing_handler

        with patch("app.ai.ai_scheduler.SessionLocal", return_value=_no_tokens_db), \
             patch("app.ai.ai_scheduler.send_batch_push") as push, \
             patch("app.ai.ai_scheduler.send_telegram_alert", MagicMock()):
            await default_closing_handler()

        push.assert_not_called()
        assert BROADCAST_CLOSING in _saved_types(_no_tokens_db)

    @pytest.mark.asyncio
    async def test_anomaly_saved_without_tokens(self, _no_tokens_db):
        from app.ai.ai_scheduler import default_signal_handler

        detector = MagicMock()
        detector.detect.return_value = {"is_anomaly": True, "stock_code": "005930"}
        closes = {"005930": [60000.0 + i * 10 for i in range(60)]}
        with patch("app.ai.ai_scheduler.fetch_closes_map", AsyncMock(return_value=closes)), \
             patch("app.ai.ai_scheduler.AnomalyDetector", return_value=detector), \
             patch("app.ai.ai_scheduler.SessionLocal", return_value=_no_tokens_db), \
             patch("app.ai.ai_scheduler.send_batch_push") as push:
            await default_signal_handler()

        push.assert_not_called()
        assert BROADCAST_ANOMALY in _saved_types(_no_tokens_db)

    @pytest.mark.asyncio
    async def test_nothing_saved_when_no_anomaly(self, _no_tokens_db):
        """이상이 없으면 알림함에도 아무것도 안 남는다(없는 신호를 만들지 않는다)."""
        from app.ai.ai_scheduler import default_signal_handler

        detector = MagicMock()
        detector.detect.return_value = {"is_anomaly": False}
        closes = {"005930": [60000.0 + i * 10 for i in range(60)]}
        with patch("app.ai.ai_scheduler.fetch_closes_map", AsyncMock(return_value=closes)), \
             patch("app.ai.ai_scheduler.AnomalyDetector", return_value=detector), \
             patch("app.ai.ai_scheduler.SessionLocal", return_value=_no_tokens_db), \
             patch("app.ai.ai_scheduler.send_batch_push"):
            await default_signal_handler()

        _no_tokens_db.add.assert_not_called()


# ─────────────────────────────────────────────────────────────────────────────
# 3. /api/notifications 가 합쳐서 준다
# ─────────────────────────────────────────────────────────────────────────────

def _msg(mid, mtype, title, content, created):
    m = MagicMock()
    m.id, m.message_type, m.title, m.content, m.created_at = mid, mtype, title, content, created
    return m


def _client(rows, audit_records, raise_on_query=False):
    from app.api import deps
    from app.db.database import get_db

    db = MagicMock()
    if raise_on_query:
        db.query.side_effect = RuntimeError("DB down")
    else:
        (db.query.return_value.filter.return_value.filter.return_value
           .order_by.return_value.limit.return_value.all.return_value) = rows

    user = MagicMock()
    user.id = 7

    app = FastAPI()
    app.dependency_overrides[deps.get_current_user] = lambda: user
    app.dependency_overrides[get_db] = lambda: db
    app.include_router(notifications_router)
    patcher = patch("app.api.routes.notifications.get_audit_logs", return_value=audit_records)
    patcher.start()
    return TestClient(app), patcher


class TestNotificationsMerge:
    def test_stored_messages_appear_in_list(self):
        now = datetime.now(timezone.utc)
        rows = [_msg(3, "BRIEFING", "📊 장전 브리핑", "시장 감성: 🟡 중립", now)]
        client, patcher = _client(rows, [])
        try:
            body = client.get("/api/notifications").json()
        finally:
            patcher.stop()

        assert body["count"] == 1
        item = body["items"][0]
        assert item["id"] == "msg_3"
        assert item["title"] == "📊 장전 브리핑"
        assert item["type"] in APP_KNOWN_TYPES

    def test_merged_newest_first(self):
        now = datetime.now(timezone.utc)
        rows = [_msg(3, "ANOMALY", "⚡ 이상 변동 감지", "005930", now)]
        audit = [{
            "timestamp": (now - timedelta(hours=2)).isoformat(),
            "action": "BUY", "symbol": "000660", "qty": 1, "price": 100.0,
            "result": "SUCCESS",
        }]
        client, patcher = _client(rows, audit)
        try:
            body = client.get("/api/notifications").json()
        finally:
            patcher.stop()

        assert [i["id"] for i in body["items"]][0] == "msg_3"   # 최신이 위
        assert len(body["items"]) == 2
        assert "partial" not in body

    def test_db_failure_is_declared_not_hidden(self):
        """§178 — 저장된 알림을 못 읽었으면 '전부 보여줬다' 고 하지 않는다."""
        client, patcher = _client([], [], raise_on_query=True)
        try:
            body = client.get("/api/notifications").json()
        finally:
            patcher.stop()

        assert body["partial"] is True
        assert "빠져" in body["missing"]


class TestConverters:
    def test_unknown_message_type_falls_back_to_system(self):
        item = _message_to_notification(
            _msg(1, "WHATEVER", "제목", "본문", datetime.now(timezone.utc))
        )
        assert item["type"] == "system"

    def test_missing_timestamp_sorts_last(self):
        assert _sort_key({"timestamp": None}) < _sort_key(
            {"timestamp": datetime(2020, 1, 1, tzinfo=timezone.utc).isoformat()}
        )

    def test_naive_timestamp_is_treated_as_utc(self):
        assert _sort_key({"timestamp": "2026-01-01T00:00:00"}).tzinfo is not None
