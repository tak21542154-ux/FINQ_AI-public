"""라이센스로 이어지지 못한 입금이 «목록» 으로 보이는가 (2026-09-16)

────────────────────────────────────────────────────────────────────────────
왜 필요한가
────────────────────────────────────────────────────────────────────────────
`user_not_found` 로 멎은 입금(돈은 들어왔고 라이센스는 안 나간 건)은 그 순간
텔레그램 한 통이 나가고 끝이었다. 밤·휴일에 그 한 통을 놓치면 **다시 볼 곳이
없다.** 행은 이미 `settlebank_payments` 에 남고 있었는데(`models/payment.py`)
그 행을 읽는 화면·API 가 0곳이었다.

여기서 재는 것:
  · 끝난 건(정상 연장·중복 웹훅·운영자가 닫은 건)은 목록에 «안» 나온다.
  · 운영자가 찾을 단서(금액·입금자·계정 후보)가 목록 한 줄에 다 실린다.
  · 「못 찾았다(`[]`)」와 「못 찾아봤다(`None`)」가 목록에서도 갈린다(§178).
  · 닫기는 **라이센스를 연장하지 않는다** — 그러면 같은 돈이 두 번 반영된다.
"""
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

import pytest

from app.services.virtual_account import (
    SETTLED_DEPOSIT_STATUSES,
    RESOLVED_DEPOSIT_STATUS,
    list_unresolved_deposits,
    resolve_deposit,
)


def _row(**over):
    r = MagicMock()
    r.order_no = "ORDER_X"
    r.status = "user_not_found"
    r.amount = 5_000_000
    r.grade = "gold"
    r.extend_days = 30
    r.bank_name = "국민"
    r.depositor_name = "홍길동"
    r.error_message = "customer_id=ghost 에 해당하는 사용자 없음"
    r.created_at = datetime(2026, 9, 16, 1, 0, tzinfo=timezone.utc)
    r.processed_at = datetime(2026, 9, 16, 1, 0, tzinfo=timezone.utc)
    for k, v in over.items():
        setattr(r, k, v)
    return r


def _db_with(rows):
    """query(...).filter(...).order_by(...).limit(...).all() 사슬을 흉내 낸다."""
    db = MagicMock()
    chain = db.query.return_value.filter.return_value.order_by.return_value.limit.return_value
    chain.all.return_value = rows
    return db


def _list(rows, candidates=None):
    db = _db_with(rows)
    with patch("app.services.virtual_account.find_depositor_candidates",
               return_value=candidates):
        return list_unresolved_deposits(db)


# ── 목록: 무엇이 실리는가 ──────────────────────────────────────────────────

class TestList:
    def test_ok_and_count(self):
        out = _list([_row(), _row(order_no="ORDER_Y")])
        assert out["ok"] is True
        assert out["count"] == 2
        assert len(out["items"]) == 2

    def test_empty_list_is_not_an_error(self):
        out = _list([])
        assert out["ok"] is True and out["count"] == 0 and out["items"] == []

    def test_row_carries_the_clues_operator_needs(self):
        item = _list([_row()])["items"][0]
        assert item["order_no"] == "ORDER_X"
        assert item["amount"] == 5_000_000
        assert item["depositor_name"] == "홍길동"
        assert item["grade"] == "gold"
        assert item["bank_name"] == "국민"
        assert "ghost" in item["error_message"]

    def test_timestamps_say_which_clock(self):
        """시간대 표기 없는 숫자만 남기면 받는 쪽이 자기 시계로 읽는다."""
        item = _list([_row()])["items"][0]
        assert "KST" in item["created_at"]
        assert "KST" in item["processed_at"]

    def test_candidates_are_attached(self):
        item = _list([_row()], candidates=[{"username": "hong", "full_name": "홍길동"}])["items"][0]
        assert item["name_candidates"] == [{"username": "hong", "full_name": "홍길동"}]

    def test_no_candidate_and_no_lookup_are_different(self):
        """§178 — `[]`(같은 이름 없음)과 `None`(조회 실패)을 뭉치지 않는다."""
        assert _list([_row()], candidates=[])["items"][0]["name_candidates"] == []
        assert _list([_row()], candidates=None)["items"][0]["name_candidates"] is None

    def test_limit_is_passed_to_query(self):
        db = _db_with([])
        with patch("app.services.virtual_account.find_depositor_candidates",
                   return_value=None):
            out = list_unresolved_deposits(db, limit=7)
        db.query.return_value.filter.return_value.order_by.return_value.limit.assert_called_once_with(7)
        assert out["limit"] == 7


# ── 무엇이 «끝난 건» 인가 ──────────────────────────────────────────────────

class TestSettledStatuses:
    def test_extended_and_duplicate_and_resolved_are_settled(self):
        """정상 연장·중복 웹훅·운영자가 닫은 건은 목록에 뜨면 안 된다."""
        assert "license_extended" in SETTLED_DEPOSIT_STATUSES
        assert "duplicate" in SETTLED_DEPOSIT_STATUSES
        assert RESOLVED_DEPOSIT_STATUS in SETTLED_DEPOSIT_STATUSES

    def test_user_not_found_is_not_settled(self):
        """이게 빠지면 목록이 늘 비어 이 항목 전체가 무의미해진다."""
        assert "user_not_found" not in SETTLED_DEPOSIT_STATUSES
        assert "pending" not in SETTLED_DEPOSIT_STATUSES
        assert "error" not in SETTLED_DEPOSIT_STATUSES


# ── 닫기 ──────────────────────────────────────────────────────────────────

def _db_find(row):
    db = MagicMock()
    db.query.return_value.filter.return_value.first.return_value = row
    return db


class TestResolve:
    def test_marks_resolved_and_commits(self):
        row = _row()
        db = _db_find(row)
        out = resolve_deposit(db, "ORDER_X", memo="수기 연장 완료", resolved_by="admin")
        assert out["ok"] is True
        assert row.status == RESOLVED_DEPOSIT_STATUS
        assert out["previous_status"] == "user_not_found"
        db.commit.assert_called_once()

    def test_who_and_why_is_kept_on_the_row(self):
        row = _row()
        resolve_deposit(_db_find(row), "ORDER_X", memo="수기 연장 완료", resolved_by="admin")
        assert "admin" in row.error_message
        assert "수기 연장 완료" in row.error_message
        assert "ghost" in row.error_message  # 원래 사유를 지우지 않는다

    def test_does_not_extend_any_license(self):
        """★같은 돈이 두 번 반영될 길을 내지 않는다★ 연장은 manual_extend 가 한다."""
        import app.services.virtual_account as va
        src = __import__("inspect").getsource(va.resolve_deposit)
        assert "extend_or_issue_license" not in src
        assert "manual_extend(" not in src

    def test_message_does_not_claim_extension(self):
        """§178 — 「연장했습니다」로 읽히면 운영자가 연장을 건너뛴다."""
        out = resolve_deposit(_db_find(_row()), "ORDER_X", resolved_by="admin")
        assert "연장" in out["message"]  # 별도라는 말이 들어 있어야 한다
        assert "별도" in out["message"]

    def test_unknown_order_no_is_reported(self):
        out = resolve_deposit(_db_find(None), "NOPE")
        assert out["ok"] is False and out["status"] == "not_found"
        assert "NOPE" in out["message"]

    def test_already_settled_is_refused(self):
        row = _row(status="license_extended")
        db = _db_find(row)
        out = resolve_deposit(db, "ORDER_X")
        assert out["ok"] is False
        assert row.status == "license_extended"  # 덮어쓰지 않는다
        db.commit.assert_not_called()

    def test_unknown_resolver_is_not_invented(self):
        """누가 닫았는지 모르면 «모른다» 고 적는다 — 아무 이름이나 적지 않는다."""
        row = _row()
        resolve_deposit(_db_find(row), "ORDER_X")
        assert "알 수 없음" in row.error_message


# ── 라우트가 실제로 이 함수들을 부르는가 ──────────────────────────────────

class TestRoutesAreWired:
    def test_routes_exist(self):
        from app.api.routes.payment import router
        paths = {r.path for r in router.routes}
        assert "/api/payment/admin/unresolved-deposits" in paths
        assert "/api/payment/admin/unresolved-deposits/{order_no}/resolve" in paths

    def test_routes_require_admin(self):
        """어드민 게이트가 빠지면 남의 입금자명이 그대로 샌다."""
        import inspect
        from app.api.routes import payment as mod
        for fn in (mod.admin_unresolved_deposits, mod.admin_resolve_deposit):
            assert "get_current_admin" in inspect.getsource(fn)

    def test_limit_is_capped(self):
        """limit=999999 로 운영 DB 를 통째로 긁지 못하게 한다."""
        import inspect
        src = inspect.getsource(__import__("app.api.routes.payment",
                                           fromlist=["x"]).admin_unresolved_deposits)
        assert "min(" in src
