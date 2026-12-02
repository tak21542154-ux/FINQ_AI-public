"""
test_gnuboard_admin.py — 그누보드 어드민 통합 API 단위 테스트

테스트 구성:
  - 헬퍼 함수 (_detect_sns / _spam_score / _fmt_dt)
  - get_gnu_db 503 핸들링
  - 회원 관리 (list / get / update)
  - 게시판 관리 (list boards / list posts / create / delete)
  - 통계 (stats)
  - 체험신청 (inquiries / spam delete)

Mock 전략: FastAPI dependency_overrides + MagicMock SQLAlchemy Session
           GNU DB 세션 자체를 대체하여 실제 MySQL 연결 없이 완전 격리
"""

import os
import sys
from datetime import datetime
from typing import Any, Dict
from unittest.mock import MagicMock, patch, PropertyMock

import pytest

# ────────────────────────────────────────────────────────────────────────────
# 헬퍼 임포트 (DB 없이 순수 로직 테스트)
# ────────────────────────────────────────────────────────────────────────────

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.api.routes.gnuboard_admin import (
    _detect_sns,
    _spam_score,
    _fmt_dt,
)

# ────────────────────────────────────────────────────────────────────────────
# FastAPI TestClient 셋업
# ────────────────────────────────────────────────────────────────────────────

from fastapi.testclient import TestClient
from fastapi import FastAPI
from app.api.routes.gnuboard_admin import router as gnu_router, get_gnu_db
from app.api.deps import get_current_admin
from app.models.models import User as UserModel


def _make_app():
    app = FastAPI()
    app.include_router(gnu_router)
    return app


def _mock_admin():
    admin = MagicMock(spec=UserModel)
    admin.id = 1
    admin.is_admin = True
    return admin


def _make_row(**kwargs) -> MagicMock:
    """SQLAlchemy row._mapping 처럼 동작하는 Mock 행 생성."""
    row = MagicMock()
    row._mapping = kwargs
    return row


def _make_mock_db():
    """Mock SQLAlchemy Session 생성."""
    db = MagicMock()
    return db


def _make_client_with_db(mock_db):
    """DB를 오버라이드한 TestClient 반환."""
    app = _make_app()
    app.dependency_overrides[get_gnu_db] = lambda: mock_db
    app.dependency_overrides[get_current_admin] = _mock_admin
    return TestClient(app)


# ============================================================================
# 1. 헬퍼 함수 테스트 (순수 Python)
# ============================================================================

class TestDetectSns:
    def test_kakao_prefix(self):
        assert _detect_sns("kakao_12345") == "kakao"

    def test_naver_prefix(self):
        assert _detect_sns("naver_abcde") == "naver"

    def test_google_prefix(self):
        assert _detect_sns("google_xyz") == "google"

    def test_facebook_prefix(self):
        assert _detect_sns("facebook_user") == "facebook"

    def test_regular_user_no_sns(self):
        assert _detect_sns("regular_user") is None

    def test_empty_string(self):
        assert _detect_sns("") is None


class TestSpamScore:
    def test_clean_content_zero(self):
        row = {"wr_content": "정상 게시글입니다.", "wr_subject": "문의드립니다", "wr_ip": "1.2.3.4"}
        score = _spam_score(row)
        assert score == 0

    def test_spam_keyword_increases_score(self):
        row = {"wr_content": "casino free money 대출 도박", "wr_subject": "광고", "wr_ip": "1.2.3.4"}
        score = _spam_score(row)
        assert score > 0

    def test_max_score_capped_at_100(self):
        spam = " ".join(["viagra casino loan http www. .com click here free money 대출 도박 성인 비아그라"] * 5)
        row = {"wr_content": spam, "wr_subject": spam, "wr_ip": "1.2.3.4"}
        score = _spam_score(row)
        assert score <= 100

    def test_empty_content(self):
        row = {"wr_content": "", "wr_subject": "", "wr_ip": "1.2.3.4"}
        assert _spam_score(row) == 0

    def test_missing_keys_no_crash(self):
        row = {}
        score = _spam_score(row)
        assert 0 <= score <= 100


class TestFmtDt:
    def test_none_returns_none(self):
        assert _fmt_dt(None) is None

    def test_datetime_object(self):
        dt = datetime(2026, 3, 28, 23, 30, 0)
        result = _fmt_dt(dt)
        assert result == "2026-03-28 23:30"

    def test_string_truncated(self):
        result = _fmt_dt("2026-03-28 23:30:59")
        assert result == "2026-03-28 23:30"

    def test_short_string(self):
        result = _fmt_dt("2026-03")
        assert len(result) <= 16


# ============================================================================
# 2. get_gnu_db — GNUBOARD_DB_URL 미설정 시 503
# ============================================================================

class TestGetGnuDb503:
    def test_no_db_url_returns_503(self):
        """GNUBOARD_DB_URL 미설정 시 모든 엔드포인트가 503 반환."""
        with patch.dict(os.environ, {}, clear=False):
            # 환경변수 제거
            os.environ.pop("GNUBOARD_DB_URL", None)

            app = _make_app()
            # get_current_admin만 오버라이드 (get_gnu_db는 실제 로직 사용)
            app.dependency_overrides[get_current_admin] = _mock_admin

            # _gnu_engine 전역 상태 초기화
            import app.api.routes.gnuboard_admin as gnu_mod
            original_engine = gnu_mod._gnu_engine
            original_session = gnu_mod._GnuSession
            gnu_mod._gnu_engine = None
            gnu_mod._GnuSession = None

            try:
                client = TestClient(app, raise_server_exceptions=False)
                res = client.get("/api/gnuboard/members")
                assert res.status_code == 503
            finally:
                gnu_mod._gnu_engine = original_engine
                gnu_mod._GnuSession = original_session


# ============================================================================
# 3. 회원 관리
# ============================================================================

class TestListGnuMembers:
    def _make_member_row(self, mb_id="user1", level=3, point=100, sns_prefix=""):
        return _make_row(
            mb_id=f"{sns_prefix}{mb_id}",
            mb_name="홍길동",
            mb_email="test@test.com",
            mb_nick="닉네임",
            mb_hp="010-1234-5678",
            mb_level=level,
            mb_point=point,
            mb_datetime=datetime(2026, 1, 1),
            mb_last_login=datetime(2026, 3, 1),
            mb_ip="127.0.0.1",
            mb_leave_date="",
            mb_intercept_date="",
        )

    def test_list_members_returns_200(self):
        db = _make_mock_db()
        # scalar() 첫 호출 = count, 두 번째 = 실제 행
        execute_result = MagicMock()
        execute_result.scalar.return_value = 1
        execute_result.fetchall.return_value = [self._make_member_row()]
        db.execute.return_value = execute_result

        client = _make_client_with_db(db)
        res = client.get("/api/gnuboard/members")
        assert res.status_code == 200
        data = res.json()
        assert data["total"] == 1
        assert len(data["items"]) == 1
        assert data["items"][0]["mb_id"] == "user1"

    def test_list_members_empty(self):
        db = _make_mock_db()
        execute_result = MagicMock()
        execute_result.scalar.return_value = 0
        execute_result.fetchall.return_value = []
        db.execute.return_value = execute_result

        client = _make_client_with_db(db)
        res = client.get("/api/gnuboard/members")
        assert res.status_code == 200
        assert res.json()["total"] == 0
        assert res.json()["items"] == []

    def test_list_members_sns_detection(self):
        db = _make_mock_db()
        execute_result = MagicMock()
        execute_result.scalar.return_value = 1
        execute_result.fetchall.return_value = [self._make_member_row(sns_prefix="kakao_")]
        db.execute.return_value = execute_result

        client = _make_client_with_db(db)
        res = client.get("/api/gnuboard/members")
        assert res.status_code == 200
        assert res.json()["items"][0]["sns"] == "kakao"

    def test_list_members_pagination(self):
        db = _make_mock_db()
        execute_result = MagicMock()
        execute_result.scalar.return_value = 50
        execute_result.fetchall.return_value = [self._make_member_row() for _ in range(20)]
        db.execute.return_value = execute_result

        client = _make_client_with_db(db)
        res = client.get("/api/gnuboard/members?page=2&page_size=20")
        assert res.status_code == 200
        data = res.json()
        assert data["page"] == 2
        assert data["total"] == 50
        assert data["total_pages"] == 3


class TestGetGnuMember:
    def test_get_member_found(self):
        db = _make_mock_db()
        row = _make_row(
            mb_id="user1",
            mb_name="홍길동",
            mb_email="test@test.com",
            mb_nick="닉",
            mb_hp="010",
            mb_level=3,
            mb_point=500,
            mb_datetime=datetime(2026, 1, 1),
            mb_last_login=None,
            mb_ip="1.1.1.1",
            mb_leave_date="",
            mb_intercept_date="",
        )
        execute_result = MagicMock()
        execute_result.fetchone.return_value = row
        db.execute.return_value = execute_result

        client = _make_client_with_db(db)
        res = client.get("/api/gnuboard/members/user1")
        assert res.status_code == 200
        assert res.json()["mb_id"] == "user1"
        assert res.json()["mb_level"] == 3

    def test_get_member_not_found(self):
        db = _make_mock_db()
        execute_result = MagicMock()
        execute_result.fetchone.return_value = None
        db.execute.return_value = execute_result

        client = _make_client_with_db(db)
        res = client.get("/api/gnuboard/members/nobody")
        assert res.status_code == 404


class TestUpdateGnuMember:
    def test_update_level_success(self):
        db = _make_mock_db()
        execute_result = MagicMock()
        db.execute.return_value = execute_result

        client = _make_client_with_db(db)
        res = client.put("/api/gnuboard/members/user1", json={"mb_level": 5})
        assert res.status_code == 200
        assert res.json()["ok"] is True

    def test_update_level_out_of_range(self):
        db = _make_mock_db()
        client = _make_client_with_db(db)
        res = client.put("/api/gnuboard/members/user1", json={"mb_level": 11})
        assert res.status_code == 400

    def test_update_intercept_date(self):
        db = _make_mock_db()
        db.execute.return_value = MagicMock()
        client = _make_client_with_db(db)
        res = client.put("/api/gnuboard/members/user1", json={"mb_intercept_date": "20991231"})
        assert res.status_code == 200

    def test_update_no_fields_400(self):
        db = _make_mock_db()
        client = _make_client_with_db(db)
        res = client.put("/api/gnuboard/members/user1", json={})
        assert res.status_code == 400


# ============================================================================
# 4. 게시판 관리
# ============================================================================

class TestListGnuBoards:
    def test_list_boards_returns_200(self):
        db = _make_mock_db()
        board_row = _make_row(
            bo_table="free",
            bo_subject="자유게시판",
            bo_count_write=42,
            bo_count_comment=10,
            bo_use_search=1,
            bo_order=1,
        )
        execute_result = MagicMock()
        execute_result.fetchall.return_value = [board_row]
        db.execute.return_value = execute_result

        client = _make_client_with_db(db)
        res = client.get("/api/gnuboard/boards")
        assert res.status_code == 200
        data = res.json()
        assert len(data) == 1
        assert data[0]["bo_table"] == "free"

    def test_list_boards_empty(self):
        db = _make_mock_db()
        execute_result = MagicMock()
        execute_result.fetchall.return_value = []
        db.execute.return_value = execute_result

        client = _make_client_with_db(db)
        res = client.get("/api/gnuboard/boards")
        assert res.status_code == 200
        assert res.json() == []


class TestListGnuPosts:
    def _post_row(self, wr_id=1):
        return _make_row(
            wr_id=wr_id,
            wr_is_comment=0,
            wr_title="테스트 제목",
            wr_content="테스트 내용",
            mb_id="user1",
            wr_name="홍길동",
            wr_email="test@test.com",
            wr_datetime=datetime(2026, 3, 1),
            wr_hit=5,
            wr_good=1,
            wr_bad=0,
            wr_ip="127.0.0.1",
        )

    def test_list_posts_success(self):
        db = _make_mock_db()
        count_result = MagicMock()
        count_result.scalar.return_value = 1
        rows_result = MagicMock()
        rows_result.fetchall.return_value = [self._post_row()]
        db.execute.side_effect = [count_result, rows_result]

        client = _make_client_with_db(db)
        res = client.get("/api/gnuboard/boards/free/posts")
        assert res.status_code == 200
        data = res.json()
        assert data["total"] == 1
        assert len(data["items"]) == 1

    def test_list_posts_board_not_found(self):
        db = _make_mock_db()
        db.execute.side_effect = Exception("Table not found")

        client = _make_client_with_db(db)
        res = client.get("/api/gnuboard/boards/nonexistent/posts")
        assert res.status_code == 404

    def test_list_posts_empty(self):
        db = _make_mock_db()
        count_result = MagicMock()
        count_result.scalar.return_value = 0
        rows_result = MagicMock()
        rows_result.fetchall.return_value = []
        db.execute.side_effect = [count_result, rows_result]

        client = _make_client_with_db(db)
        res = client.get("/api/gnuboard/boards/free/posts")
        assert res.status_code == 200
        assert res.json()["total"] == 0


class TestCreateGnuPost:
    def test_create_post_success(self):
        db = _make_mock_db()
        insert_result = MagicMock()
        insert_result.lastrowid = 99
        db.execute.return_value = insert_result

        client = _make_client_with_db(db)
        res = client.post("/api/gnuboard/boards/free/posts", json={
            "wr_subject": "신규 게시글",
            "wr_content": "내용입니다.",
            "mb_id": "admin",
            "wr_name": "관리자",
        })
        assert res.status_code == 201
        data = res.json()
        assert data["ok"] is True
        assert data["wr_id"] == 99

    def test_create_post_db_error(self):
        db = _make_mock_db()
        db.execute.side_effect = Exception("DB connection failed")

        client = _make_client_with_db(db)
        res = client.post("/api/gnuboard/boards/free/posts", json={
            "wr_subject": "글",
            "wr_content": "내용",
        })
        assert res.status_code == 500


class TestDeleteGnuPost:
    def test_delete_post_success(self):
        db = _make_mock_db()
        parent_result = MagicMock()
        parent_result.rowcount = 0
        delete_result = MagicMock()
        delete_result.rowcount = 1
        board_result = MagicMock()
        db.execute.side_effect = [parent_result, delete_result, board_result]

        client = _make_client_with_db(db)
        res = client.delete("/api/gnuboard/boards/free/posts/1")
        assert res.status_code == 200
        assert res.json()["ok"] is True
        assert res.json()["deleted_wr_id"] == 1

    def test_delete_post_not_found(self):
        db = _make_mock_db()
        parent_result = MagicMock()
        parent_result.rowcount = 0
        delete_result = MagicMock()
        delete_result.rowcount = 0  # 삭제된 행 없음
        db.execute.side_effect = [parent_result, delete_result]

        client = _make_client_with_db(db)
        res = client.delete("/api/gnuboard/boards/free/posts/999")
        assert res.status_code == 404

    def test_delete_post_db_error(self):
        db = _make_mock_db()
        db.execute.side_effect = Exception("Table lock")

        client = _make_client_with_db(db)
        res = client.delete("/api/gnuboard/boards/free/posts/1")
        assert res.status_code == 500


# ============================================================================
# 5. 통계
# ============================================================================

class TestGnuStats:
    def test_stats_success(self):
        db = _make_mock_db()
        # 순서대로: total_members, active, kakao, naver, google, boards, today_posts, total_visitors, today_visitors
        scalar_values = [100, 90, 20, 15, 5, 500, 3, 10000, 150]
        call_count = [0]

        def side_effect(*args, **kwargs):
            res = MagicMock()
            res.scalar.return_value = scalar_values[min(call_count[0], len(scalar_values) - 1)]
            call_count[0] += 1
            return res

        db.execute.side_effect = side_effect

        client = _make_client_with_db(db)
        res = client.get("/api/gnuboard/stats")
        assert res.status_code == 200
        data = res.json()
        assert data["total_members"] == 100
        assert data["active_members"] == 90
        assert data["sns_kakao"] == 20

    def test_stats_visitor_exception_handled(self):
        """방문자 통계 쿼리 실패 시에도 200 반환 (예외 내부 처리)."""
        db = _make_mock_db()
        scalar_values = [50, 45, 10, 8, 3, 200, 1]
        call_count = [0]

        def side_effect(*args, **kwargs):
            idx = call_count[0]
            call_count[0] += 1
            if idx < len(scalar_values):
                res = MagicMock()
                res.scalar.return_value = scalar_values[idx]
                return res
            raise Exception("g5_visit_sum not found")

        db.execute.side_effect = side_effect

        client = _make_client_with_db(db)
        res = client.get("/api/gnuboard/stats")
        assert res.status_code == 200
        data = res.json()
        assert data["total_visitors"] == 0
        assert data["today_visitors"] == 0


# ============================================================================
# 6. 체험신청 (Inquiries)
# ============================================================================

class TestListGnuInquiries:
    def _inquiry_row(self, wr_id=1, content="정상 문의입니다."):
        return _make_row(
            wr_id=wr_id,
            wr_subject="체험신청",
            wr_content=content,
            wr_name="김고객",
            wr_email="customer@test.com",
            wr_hp="010-0000-0000",
            wr_datetime=datetime(2026, 3, 28),
            wr_ip="123.456.7.8",
            mb_id="",
        )

    def test_list_inquiries_success(self):
        db = _make_mock_db()
        count_result = MagicMock()
        count_result.scalar.return_value = 2
        rows_result = MagicMock()
        rows_result.fetchall.return_value = [
            self._inquiry_row(wr_id=1, content="정상 문의"),
            self._inquiry_row(wr_id=2, content="정상 문의2"),
        ]
        db.execute.side_effect = [count_result, rows_result]

        client = _make_client_with_db(db)
        res = client.get("/api/gnuboard/inquiries")
        assert res.status_code == 200
        data = res.json()
        assert data["total"] == 2
        assert len(data["items"]) == 2

    def test_spam_score_detected(self):
        db = _make_mock_db()
        count_result = MagicMock()
        count_result.scalar.return_value = 1
        rows_result = MagicMock()
        rows_result.fetchall.return_value = [
            self._inquiry_row(wr_id=1, content="casino 대출 도박 viagra http://spam.com")
        ]
        db.execute.side_effect = [count_result, rows_result]

        client = _make_client_with_db(db)
        res = client.get("/api/gnuboard/inquiries?spam_threshold=20")
        assert res.status_code == 200
        data = res.json()
        assert data["spam_count"] >= 1
        assert data["items"][0]["spam_score"] > 0

    def test_inquiries_board_not_found(self):
        db = _make_mock_db()
        db.execute.side_effect = Exception("g5_write_online doesn't exist")

        client = _make_client_with_db(db)
        res = client.get("/api/gnuboard/inquiries")
        assert res.status_code == 404


# ============================================================================
# 7. 스팸 삭제
# ============================================================================

class TestDeleteSpamInquiries:
    def test_dry_run_returns_count(self):
        db = _make_mock_db()
        count_result = MagicMock()
        count_result.scalar.return_value = 7
        db.execute.return_value = count_result

        client = _make_client_with_db(db)
        res = client.delete("/api/gnuboard/inquiries/spam?dry_run=true")
        assert res.status_code == 200
        data = res.json()
        assert data["dry_run"] is True
        assert data["would_delete"] == 7

    def test_actual_delete_success(self):
        db = _make_mock_db()
        count_result = MagicMock()
        count_result.scalar.return_value = 3
        db.execute.return_value = count_result

        client = _make_client_with_db(db)
        res = client.delete("/api/gnuboard/inquiries/spam?dry_run=false")
        assert res.status_code == 200
        data = res.json()
        assert data["ok"] is True
        assert data["deleted"] == 3

    def test_no_spam_found(self):
        db = _make_mock_db()
        count_result = MagicMock()
        count_result.scalar.return_value = 0
        db.execute.return_value = count_result

        client = _make_client_with_db(db)
        res = client.delete("/api/gnuboard/inquiries/spam")
        assert res.status_code == 200
        data = res.json()
        assert data["ok"] is True
        assert data["deleted"] == 0

    def test_db_error_returns_500(self):
        db = _make_mock_db()
        db.execute.side_effect = Exception("DB locked")

        client = _make_client_with_db(db)
        res = client.delete("/api/gnuboard/inquiries/spam")
        assert res.status_code == 500
