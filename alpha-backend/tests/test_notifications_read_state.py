"""알림 「읽음」 기준이 서버에 한 벌로 있는지 못박는 테스트 (BACKLOG ⓜ-1).

지금까지 읽음 상태는 폰 로컬(AsyncStorage `alpha_notifications_read_v2`)에만
있었다. 기기를 바꾸거나 앱을 다시 깔면 읽은 브리핑이 전부 다시 안 읽음으로
돌아왔고, PC 알림함에는 읽음이라는 개념 자체가 없었다.

여기서 못박는 것:
  1. 읽음 기준은 «시각» 하나다 — 전체 공지(`Message.user_id=None`) 행의
     `is_read` 를 켜면 모든 고객이 읽은 것이 되므로 쓰면 안 된다.
  2. 기준은 뒤로 가지 않는다. 되돌리는 것은 「읽음 초기화」의 일이다.
  3. 아직 오지 않은 알림을 미리 읽음 처리하지 않는다(기기 시계가 앞서 있어도).
  4. 저장 실패를 성공으로 위장하지 않는다(§178).
  5. 시각을 모르는 항목은 읽음이라 하지 않는다.
  6. 남의 설정 키를 지우지 않는다.
"""
import json
import os
import sys
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.api.routes.notifications import (  # noqa: E402
    _READ_KEY,
    _parse_ts,
    router as notifications_router,
)


class _SettingsRow:
    """UserSettings 한 행(테스트용) — data 는 JSON 문자열."""

    def __init__(self, data=None):
        self.user_id = 7
        self.data = json.dumps(data or {}, ensure_ascii=False)

    def as_dict(self):
        return json.loads(self.data)


def _msg(mid, mtype, title, content, created):
    m = MagicMock()
    m.id, m.message_type, m.title, m.content, m.created_at = mid, mtype, title, content, created
    return m


def _make_db(settings_row=None, message_rows=(), commit_error=None):
    db = MagicMock()

    msg_q = MagicMock()
    (msg_q.filter.return_value.filter.return_value
       .order_by.return_value.limit.return_value.all.return_value) = list(message_rows)

    set_q = MagicMock()
    set_q.filter.return_value.first.return_value = settings_row

    def _query(model):
        return set_q if getattr(model, "__name__", "") == "UserSettings" else msg_q

    db.query.side_effect = _query
    if commit_error is not None:
        db.commit.side_effect = commit_error
    return db


def _client(db, audit_records=()):
    from app.api import deps
    from app.db.database import get_db

    user = MagicMock()
    user.id = 7

    app = FastAPI()
    app.dependency_overrides[deps.get_current_user] = lambda: user
    app.dependency_overrides[get_db] = lambda: db
    app.include_router(notifications_router)
    patcher = patch(
        "app.api.routes.notifications.get_audit_logs", return_value=list(audit_records)
    )
    patcher.start()
    return TestClient(app), patcher


# ─────────────────────────────────────────────────────────────────────────────
# 1. _parse_ts — 모르면 None
# ─────────────────────────────────────────────────────────────────────────────

class TestParseTs:
    def test_naive_is_treated_as_utc(self):
        parsed = _parse_ts("2026-09-06T09:00:00")
        assert parsed is not None and parsed.tzinfo is not None

    def test_zulu_suffix(self):
        assert _parse_ts("2026-09-06T09:00:00Z") is not None

    @pytest.mark.parametrize("bad", [None, "", "어제", 12345, "2026-13-45"])
    def test_unreadable_is_none(self, bad):
        assert _parse_ts(bad) is None


# ─────────────────────────────────────────────────────────────────────────────
# 2. GET — read_at 과 항목별 read
# ─────────────────────────────────────────────────────────────────────────────

class TestGetReadFlags:
    def test_no_watermark_means_nothing_is_read(self):
        now = datetime.now(timezone.utc)
        db = _make_db(settings_row=None, message_rows=[_msg(3, "BRIEFING", "브리핑", "본문", now)])
        client, patcher = _client(db)
        try:
            body = client.get("/api/notifications").json()
        finally:
            patcher.stop()

        assert body["read_at"] is None
        assert all(item["read"] is False for item in body["items"])

    def test_older_than_watermark_is_read_newer_is_not(self):
        now = datetime.now(timezone.utc)
        row = _SettingsRow({_READ_KEY: (now - timedelta(hours=1)).isoformat()})
        rows = [
            _msg(1, "BRIEFING", "어제 것", "본문", now - timedelta(hours=5)),
            _msg(2, "CLOSING", "방금 것", "본문", now),
        ]
        db = _make_db(settings_row=row, message_rows=rows)
        client, patcher = _client(db)
        try:
            body = client.get("/api/notifications").json()
        finally:
            patcher.stop()

        by_id = {i["id"]: i for i in body["items"]}
        assert by_id["msg_1"]["read"] is True
        assert by_id["msg_2"]["read"] is False
        assert body["read_at"] is not None

    def test_item_without_timestamp_is_never_marked_read(self):
        """★시각을 모르면 읽음이라 하지 않는다★ 판단 근거가 없다."""
        now = datetime.now(timezone.utc)
        row = _SettingsRow({_READ_KEY: now.isoformat()})
        db = _make_db(settings_row=row, message_rows=[_msg(9, "PUSH", "제목", "본문", None)])
        client, patcher = _client(db)
        try:
            body = client.get("/api/notifications").json()
        finally:
            patcher.stop()

        assert body["items"][0]["timestamp"] is None
        assert body["items"][0]["read"] is False

    def test_audit_log_items_follow_the_same_watermark(self):
        """감사 로그는 DB 행이 없다 — 그래도 같은 기준으로 읽음이 된다."""
        now = datetime.now(timezone.utc)
        row = _SettingsRow({_READ_KEY: now.isoformat()})
        audit = [{
            "timestamp": (now - timedelta(hours=2)).isoformat(),
            "action": "BUY", "symbol": "005930", "qty": 5, "price": 60000.0,
            "result": "SUCCESS",
        }]
        db = _make_db(settings_row=row, message_rows=[])
        client, patcher = _client(db, audit)
        try:
            body = client.get("/api/notifications").json()
        finally:
            patcher.stop()

        assert body["items"][0]["id"].startswith("audit_")
        assert body["items"][0]["read"] is True


# ─────────────────────────────────────────────────────────────────────────────
# 3. POST /read-all
# ─────────────────────────────────────────────────────────────────────────────

class TestMarkAllRead:
    def test_creates_settings_row_when_absent(self):
        db = _make_db(settings_row=None)
        client, patcher = _client(db)
        try:
            body = client.post("/api/notifications/read-all", json={}).json()
        finally:
            patcher.stop()

        assert body["ok"] is True and body["changed"] is True
        assert _parse_ts(body["read_at"]) is not None
        added = db.add.call_args[0][0]
        assert json.loads(added.data)[_READ_KEY] == body["read_at"]
        db.commit.assert_called_once()

    def test_keeps_other_settings_keys(self):
        row = _SettingsRow({"stopLoss": 3, "theme": "dark"})
        db = _make_db(settings_row=row)
        client, patcher = _client(db)
        try:
            client.post("/api/notifications/read-all", json={})
        finally:
            patcher.stop()

        saved = row.as_dict()
        assert saved["stopLoss"] == 3 and saved["theme"] == "dark"
        assert _READ_KEY in saved

    def test_future_until_is_clamped_to_now(self):
        """★아직 오지 않은 알림을 미리 읽음 처리하지 않는다★"""
        future = datetime.now(timezone.utc) + timedelta(days=3)
        db = _make_db(settings_row=None)
        client, patcher = _client(db)
        try:
            body = client.post(
                "/api/notifications/read-all", json={"until": future.isoformat()}
            ).json()
        finally:
            patcher.stop()

        assert _parse_ts(body["read_at"]) < future

    def test_watermark_never_moves_backwards(self):
        now = datetime.now(timezone.utc)
        row = _SettingsRow({_READ_KEY: now.isoformat()})
        db = _make_db(settings_row=row)
        client, patcher = _client(db)
        try:
            body = client.post(
                "/api/notifications/read-all",
                json={"until": (now - timedelta(days=1)).isoformat()},
            ).json()
        finally:
            patcher.stop()

        assert body["ok"] is True and body["changed"] is False
        assert body["read_at"] == now.isoformat()
        db.commit.assert_not_called()

    def test_save_failure_is_not_faked_as_success(self):
        """§178 — 저장 못 했으면 「모두 읽음」이라 말하지 않는다."""
        db = _make_db(settings_row=None, commit_error=RuntimeError("DB down"))
        client, patcher = _client(db)
        try:
            body = client.post("/api/notifications/read-all", json={}).json()
        finally:
            patcher.stop()

        assert body["ok"] is False
        assert body["reason"] == "save_failed"
        assert body["read_at"] is None
        db.rollback.assert_called_once()


# ─────────────────────────────────────────────────────────────────────────────
# 4. POST /read-reset
# ─────────────────────────────────────────────────────────────────────────────

class TestResetRead:
    def test_removes_only_the_read_key(self):
        now = datetime.now(timezone.utc)
        row = _SettingsRow({_READ_KEY: now.isoformat(), "theme": "dark"})
        db = _make_db(settings_row=row)
        client, patcher = _client(db)
        try:
            body = client.post("/api/notifications/read-reset").json()
        finally:
            patcher.stop()

        assert body["ok"] is True and body["changed"] is True and body["read_at"] is None
        saved = row.as_dict()
        assert _READ_KEY not in saved and saved["theme"] == "dark"

    def test_noop_when_nothing_was_read(self):
        db = _make_db(settings_row=None)
        client, patcher = _client(db)
        try:
            body = client.post("/api/notifications/read-reset").json()
        finally:
            patcher.stop()

        assert body["ok"] is True and body["changed"] is False
        db.commit.assert_not_called()

    def test_save_failure_is_not_faked_as_success(self):
        now = datetime.now(timezone.utc)
        row = _SettingsRow({_READ_KEY: now.isoformat()})
        db = _make_db(settings_row=row, commit_error=RuntimeError("DB down"))
        client, patcher = _client(db)
        try:
            body = client.post("/api/notifications/read-reset").json()
        finally:
            patcher.stop()

        assert body["ok"] is False and body["reason"] == "save_failed"
        db.rollback.assert_called_once()
