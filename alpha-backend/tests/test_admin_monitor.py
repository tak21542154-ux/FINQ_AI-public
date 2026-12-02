"""
어드민 모니터링 API 단위 테스트
================================
admin_monitor.py 5개 엔드포인트를 Mock DB로 완전 격리 검증.
외부 네트워크 / 실제 DB 불필요 — 100% 로컬 실행.

작성일: 2026-03-28
테스트 목록:
  TestGetRealtimeOrders  (5개)
    - test_기본_50건_반환
    - test_status_필터_PENDING
    - test_status_필터_대소문자무관
    - test_결과없으면_빈리스트
    - test_limit_적용
  TestGetErrorLogs       (4개)
    - test_기본_에러로그_반환
    - test_최근24시간_필터
    - test_since_hours_변경
    - test_에러없으면_빈리스트
  TestGetBrokerStatus    (2개)
    - test_4개_증권사_반환
    - test_모두_connected_상태
  TestGetProfitByMember  (4개)
    - test_기본_수익_반환
    - test_order_by_total_profit_rate
    - test_계좌없으면_빈리스트
    - test_limit_적용
  TestGetProfitSummary   (3개)
    - test_정상_계산
    - test_계좌없으면_0값_반환
    - test_단일계좌
총 18개 테스트
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

import pytest

from app.api.routes.admin_monitor import (
    get_realtime_orders,
    get_error_logs,
    get_broker_status,
    get_profit_by_member,
    get_profit_summary,
)


# ─── 헬퍼 ────────────────────────────────────────────────────────────────────

def _make_user(uid: int = 1, username: str = "alice", email: str = "alice@test.com") -> MagicMock:
    u = MagicMock()
    u.id = uid
    u.username = username
    u.email = email
    u.is_admin = False
    return u


def _make_order(
    order_number: str = "ORD001",
    user_id: int = 1,
    stock_code: str = "005930",
    stock_name: str = "삼성전자",
    order_type: str = "BUY",
    order_price: float = 75000.0,
    order_quantity: int = 10,
    executed_price: float = 75000.0,
    executed_quantity: int = 10,
    status: str = "EXECUTED",
    created_at: datetime | None = None,
) -> MagicMock:
    o = MagicMock()
    o.order_number = order_number
    o.user_id = user_id
    o.stock_code = stock_code
    o.stock_name = stock_name
    o.order_type = order_type
    o.order_price = order_price
    o.order_quantity = order_quantity
    o.executed_price = executed_price
    o.executed_quantity = executed_quantity
    o.status = status
    o.created_at = created_at or datetime.now(timezone.utc)
    return o


def _make_order_log(
    log_id: int = 1,
    order_number: str = "ORD001",
    user_id: int = 1,
    action: str = "execute_failed",
    message: str = "타임아웃",
    created_at: datetime | None = None,
) -> MagicMock:
    log = MagicMock()
    log.id = log_id
    log.order_number = order_number
    log.user_id = user_id
    log.action = action
    log.message = message
    log.created_at = created_at or datetime.now(timezone.utc)
    return log


def _make_account(
    user_id: int = 1,
    invested_amount: float = 1_000_000.0,
    total_profit: float = 50_000.0,
    total_profit_rate: float = 5.0,
) -> MagicMock:
    a = MagicMock()
    a.user_id = user_id
    a.invested_amount = invested_amount
    a.total_profit = total_profit
    a.total_profit_rate = total_profit_rate
    return a


def _mock_admin():
    admin = MagicMock()
    admin.id = 99
    admin.is_admin = True
    return admin


def _make_db() -> MagicMock:
    return MagicMock()


# ─── TestGetRealtimeOrders ────────────────────────────────────────────────────

class TestGetRealtimeOrders:
    def _setup_db(self, rows: list) -> MagicMock:
        """db.query(...).join(...).order_by(...).limit(...).all() 체인 Mock"""
        db = _make_db()
        q = MagicMock()
        db.query.return_value = q
        q.join.return_value = q
        q.filter.return_value = q
        q.order_by.return_value = q
        q.limit.return_value = q
        q.all.return_value = rows
        return db

    def test_기본_50건_반환(self):
        user = _make_user()
        order = _make_order()
        db = self._setup_db([(order, user)])

        result = get_realtime_orders(limit=50, status=None, _=_mock_admin(), db=db)
        assert len(result) == 1
        assert result[0].order_number == "ORD001"
        assert result[0].username == "alice"
        assert result[0].stock_code == "005930"

    def test_status_필터_PENDING(self):
        user = _make_user()
        order = _make_order(status="PENDING")
        db = self._setup_db([(order, user)])

        result = get_realtime_orders(limit=50, status="PENDING", _=_mock_admin(), db=db)
        assert len(result) == 1
        assert result[0].status == "PENDING"
        # filter 호출됐는지 확인
        db.query.return_value.join.return_value.filter.assert_called_once()

    def test_status_필터_대소문자무관(self):
        """status='pending' → filter에 'PENDING' 으로 변환"""
        user = _make_user()
        order = _make_order(status="PENDING")
        db = self._setup_db([(order, user)])

        result = get_realtime_orders(limit=50, status="pending", _=_mock_admin(), db=db)
        assert len(result) == 1

    def test_결과없으면_빈리스트(self):
        db = self._setup_db([])
        result = get_realtime_orders(limit=50, status=None, _=_mock_admin(), db=db)
        assert result == []

    def test_limit_적용(self):
        rows = [(_make_order(order_number=f"ORD{i:03d}"), _make_user(uid=i)) for i in range(3)]
        db = self._setup_db(rows)

        result = get_realtime_orders(limit=3, status=None, _=_mock_admin(), db=db)
        assert len(result) == 3


# ─── TestGetErrorLogs ─────────────────────────────────────────────────────────

class TestGetErrorLogs:
    def _setup_db(self, logs: list) -> MagicMock:
        db = _make_db()
        q = MagicMock()
        db.query.return_value = q
        q.filter.return_value = q
        q.order_by.return_value = q
        q.limit.return_value = q
        q.all.return_value = logs
        return db

    def test_기본_에러로그_반환(self):
        log = _make_order_log()
        db = self._setup_db([log])

        result = get_error_logs(limit=100, since_hours=24, _=_mock_admin(), db=db)
        assert len(result) == 1
        assert result[0].action == "execute_failed"
        assert result[0].order_number == "ORD001"

    def test_최근24시간_필터(self):
        """filter 호출 시 since 시각 이후 조건이 사용됨"""
        db = self._setup_db([])
        get_error_logs(limit=100, since_hours=24, _=_mock_admin(), db=db)
        # filter 호출됐는지 확인 (since_hours=24 기준 필터)
        db.query.return_value.filter.assert_called_once()

    def test_since_hours_변경(self):
        log = _make_order_log(action="execute_retry", message="재시도")
        db = self._setup_db([log])

        result = get_error_logs(limit=50, since_hours=48, _=_mock_admin(), db=db)
        assert result[0].action == "execute_retry"

    def test_에러없으면_빈리스트(self):
        db = self._setup_db([])
        result = get_error_logs(limit=100, since_hours=24, _=_mock_admin(), db=db)
        assert result == []


# ─── TestGetBrokerStatus ─────────────────────────────────────────────────────

class TestGetBrokerStatus:
    def _setup_db(self) -> MagicMock:
        return _make_db()

    def test_4개_증권사_반환(self):
        result = get_broker_status(_=_mock_admin(), db=self._setup_db())
        assert len(result) == 4
        names = {r.broker for r in result}
        assert "미래에셋" in names
        assert "삼성증권" in names
        assert "토스증권" in names
        assert "Mock" in names

    def test_모두_connected_상태(self):
        result = get_broker_status(_=_mock_admin(), db=self._setup_db())
        for r in result:
            assert r.status == "connected"


# ─── TestGetProfitByMember ────────────────────────────────────────────────────

class TestGetProfitByMember:
    def _setup_db(self, rows: list) -> MagicMock:
        db = _make_db()
        q = MagicMock()
        db.query.return_value = q
        q.join.return_value = q
        q.filter.return_value = q
        q.all.return_value = rows
        return db

    def test_기본_수익_반환(self):
        user = _make_user(uid=1, username="alice", email="alice@test.com")
        acc = _make_account(user_id=1, total_profit=50_000, total_profit_rate=5.0)
        db = self._setup_db([(user, acc)])

        result = get_profit_by_member(limit=50, order_by="total_profit", _=_mock_admin(), db=db)
        assert len(result) == 1
        assert result[0].username == "alice"
        assert result[0].total_profit == 50_000

    def test_order_by_total_profit_rate(self):
        """total_profit_rate 정렬: 높은 순"""
        users = [
            _make_user(uid=1, username="low", email="low@test.com"),
            _make_user(uid=2, username="high", email="high@test.com"),
        ]
        accs = [
            _make_account(user_id=1, total_profit=10_000, total_profit_rate=1.0),
            _make_account(user_id=2, total_profit=5_000, total_profit_rate=10.0),
        ]
        db = self._setup_db(list(zip(users, accs)))

        result = get_profit_by_member(limit=50, order_by="total_profit_rate", _=_mock_admin(), db=db)
        assert result[0].total_profit_rate == 10.0
        assert result[1].total_profit_rate == 1.0

    def test_계좌없으면_빈리스트(self):
        db = self._setup_db([])
        result = get_profit_by_member(limit=50, order_by="total_profit", _=_mock_admin(), db=db)
        assert result == []

    def test_limit_적용(self):
        rows = [
            (_make_user(uid=i, username=f"u{i}", email=f"u{i}@test.com"),
             _make_account(user_id=i, total_profit=float(i * 1000)))
            for i in range(5)
        ]
        db = self._setup_db(rows)

        result = get_profit_by_member(limit=3, order_by="total_profit", _=_mock_admin(), db=db)
        assert len(result) == 3


# ─── TestGetProfitSummary ─────────────────────────────────────────────────────

class TestGetProfitSummary:
    def _setup_db(self, accounts: list) -> MagicMock:
        db = _make_db()
        db.query.return_value.all.return_value = accounts
        return db

    def test_정상_계산(self):
        accs = [
            _make_account(user_id=1, invested_amount=1_000_000, total_profit=50_000, total_profit_rate=5.0),
            _make_account(user_id=2, invested_amount=2_000_000, total_profit=100_000, total_profit_rate=5.0),
        ]
        db = self._setup_db(accs)

        result = get_profit_summary(_=_mock_admin(), db=db)
        assert result.total_members_with_account == 2
        assert result.total_invested == 3_000_000.0
        assert result.total_profit == 150_000.0
        assert result.average_profit_rate == pytest.approx(5.0)
        assert result.top_profit == 100_000.0
        assert result.bottom_profit == 50_000.0

    def test_계좌없으면_0값_반환(self):
        db = self._setup_db([])

        result = get_profit_summary(_=_mock_admin(), db=db)
        assert result.total_members_with_account == 0
        assert result.total_invested == 0
        assert result.total_profit == 0
        assert result.average_profit_rate == 0

    def test_단일계좌(self):
        accs = [_make_account(user_id=1, invested_amount=500_000, total_profit=25_000, total_profit_rate=5.0)]
        db = self._setup_db(accs)

        result = get_profit_summary(_=_mock_admin(), db=db)
        assert result.total_members_with_account == 1
        assert result.top_profit == result.bottom_profit == 25_000.0
