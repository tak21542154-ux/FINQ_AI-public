"""S1 — 멱등 실행예약 계층 테스트 (OrderExecution + execution_idempotency_key + reserve_execution).

검증 항목:
  1. 키 결정론(같은 입력 = 같은 키, timestamp 무관) / 재료 변화 시 키 분리
  2. SQLite 유니크 제약 실동작 (직접 중복 insert → IntegrityError)
  3. reserve 조회-후-생성: 동일 키 2회 → 행 1개 + 두 번째 is_new=False
  4. IntegrityError 경합 브랜치: 사전조회가 못 본 행과 충돌 → 재조회 반환(신규 생성 아님)
  5. 동시성: 스레드 2개 동일 키 경합 → 행 1개, is_new=True 는 정확히 1개
"""
import threading
import time

import pytest
from sqlalchemy import create_engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
from app.models.models import OrderExecution, ScheduledStrategy, User  # noqa: F401 — FK 대상 테이블 등록
from app.services.order_reservation import (
    ExecutionReservation,
    execution_idempotency_key,
    reserve_execution,
)


# ── DB fixtures (인메모리 SQLite — 기존 test_admin_strategy.py 패턴) ─────────────

@pytest.fixture
def db_engine():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    yield engine
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


@pytest.fixture
def db_session(db_engine):
    Session = sessionmaker(bind=db_engine)
    session = Session()
    yield session
    session.close()


def _reserve_kwargs(**over):
    base = dict(
        strategy_id=1,
        user_id=1,
        action="BUY",
        boundary="entry",
        trading_day="2026-07-09",
        qty=10.0,
        req_price=70000.0,
    )
    base.update(over)
    return base


# ── 1. 키 결정론 ────────────────────────────────────────────────────────────────

class TestIdempotencyKey:
    def test_deterministic_same_inputs_same_key(self):
        k1 = execution_idempotency_key(1, "BUY", "entry", "2026-07-09", 10.0)
        time.sleep(0.01)  # 시간이 흘러도 키 불변 — timestamp 가 재료에 없음을 증명
        k2 = execution_idempotency_key(1, "BUY", "entry", "2026-07-09", 10.0)
        assert k1 == k2
        assert len(k1) == 64  # SHA256 hexdigest

    def test_action_case_normalized(self):
        assert execution_idempotency_key(1, "buy", "entry", "2026-07-09", 10.0) == \
            execution_idempotency_key(1, "BUY", "entry", "2026-07-09", 10.0)

    def test_different_material_different_key(self):
        base = execution_idempotency_key(1, "BUY", "entry", "2026-07-09", 10.0)
        assert execution_idempotency_key(2, "BUY", "entry", "2026-07-09", 10.0) != base
        assert execution_idempotency_key(1, "SELL", "entry", "2026-07-09", 10.0) != base
        # 실행경계가 다르면 다른 키 — 차수/분할/청산이 각각 고유 boundary
        assert execution_idempotency_key(1, "BUY", "dca_t2", "2026-07-09", 10.0) != base
        # 거래일이 다르면 다른 키 — 반복매매 재무장 후 다른 날 재진입은 정당한 재실행
        assert execution_idempotency_key(1, "BUY", "entry", "2026-07-10", 10.0) != base
        assert execution_idempotency_key(1, "BUY", "entry", "2026-07-09", 20.0) != base


# ── 2. SQLite 유니크 제약 실동작 ────────────────────────────────────────────────

class TestUniqueConstraint:
    def test_duplicate_key_insert_raises_integrity_error(self, db_session):
        key = execution_idempotency_key(1, "BUY", "entry", "2026-07-09", 10.0)
        db_session.add(OrderExecution(idempotency_key=key, **_reserve_kwargs()))
        db_session.commit()

        db_session.add(OrderExecution(idempotency_key=key, **_reserve_kwargs()))
        with pytest.raises(IntegrityError):
            db_session.commit()
        db_session.rollback()
        n = db_session.query(OrderExecution).filter_by(idempotency_key=key).count()
        assert n == 1


# ── 3. reserve 조회-후-생성 ─────────────────────────────────────────────────────

class TestReserveExecution:
    def test_first_reserve_creates_submitting_row(self, db_session):
        key = execution_idempotency_key(1, "BUY", "entry", "2026-07-09", 10.0)
        res = reserve_execution(db_session, key, **_reserve_kwargs())
        assert isinstance(res, ExecutionReservation)
        assert res.is_new is True
        assert res.execution.status == "submitting"
        assert res.execution.idempotency_key == key
        assert res.execution.action == "BUY"
        assert res.execution.boundary == "entry"
        assert res.execution.created_at is not None
        assert res.execution.updated_at is not None

    def test_second_reserve_same_key_returns_existing(self, db_session):
        key = execution_idempotency_key(1, "BUY", "entry", "2026-07-09", 10.0)
        r1 = reserve_execution(db_session, key, **_reserve_kwargs())
        r2 = reserve_execution(db_session, key, **_reserve_kwargs())
        assert r1.is_new is True
        assert r2.is_new is False
        assert r2.execution.id == r1.execution.id
        assert db_session.query(OrderExecution).count() == 1

    def test_different_boundary_creates_separate_rows(self, db_session):
        k_entry = execution_idempotency_key(1, "BUY", "entry", "2026-07-09", 10.0)
        k_dca = execution_idempotency_key(1, "BUY", "dca_t2", "2026-07-09", 10.0)
        r1 = reserve_execution(db_session, k_entry, **_reserve_kwargs(boundary="entry"))
        r2 = reserve_execution(db_session, k_dca, **_reserve_kwargs(boundary="dca_t2"))
        assert r1.is_new and r2.is_new
        assert db_session.query(OrderExecution).count() == 2


# ── 4. IntegrityError 경합 브랜치 (결정론적 재현) ────────────────────────────────

class _RaceyDb:
    """사전조회가 경쟁 트랜잭션의 행을 아직 못 본 상황을 결정론적으로 재현.

    첫 query(...).filter(...).first() 만 None 을 돌려주고(=사전조회가 놓침),
    이후 호출은 실제 세션에 위임 → reserve 는 insert 를 시도하다 유니크 충돌
    → IntegrityError 브랜치(재조회 반환)를 타게 된다.
    """

    class _EmptyQuery:
        def filter(self, *a, **k):
            return self

        def first(self):
            return None

    def __init__(self, real):
        self._real = real
        self._missed_first_lookup = False

    def query(self, *a, **k):
        if not self._missed_first_lookup:
            self._missed_first_lookup = True
            return self._EmptyQuery()
        return self._real.query(*a, **k)

    def __getattr__(self, name):
        return getattr(self._real, name)


class TestIntegrityErrorRace:
    def test_unique_collision_returns_existing_not_new(self, db_session):
        key = execution_idempotency_key(1, "SELL", "exit_take_profit", "2026-07-09", 5.0)
        winner = reserve_execution(
            db_session, key, **_reserve_kwargs(action="SELL", boundary="exit_take_profit", qty=5.0)
        )
        assert winner.is_new is True

        racey = _RaceyDb(db_session)
        loser = reserve_execution(
            racey, key, **_reserve_kwargs(action="SELL", boundary="exit_take_profit", qty=5.0)
        )
        assert loser.is_new is False              # 경합에서 진 쪽 — 신규 생성 아님
        assert loser.execution.id == winner.execution.id
        assert db_session.query(OrderExecution).count() == 1


# ── 5. 동시성 (스레드 2개, 파일 SQLite — 스레드별 독립 커넥션) ─────────────────────

class TestConcurrency:
    def test_two_threads_same_key_one_row(self, tmp_path):
        db_path = tmp_path / "s1_concurrency.db"
        engine = create_engine(
            f"sqlite:///{db_path}",
            connect_args={"check_same_thread": False, "timeout": 30},
        )
        Base.metadata.create_all(bind=engine)
        Session = sessionmaker(bind=engine)

        key = execution_idempotency_key(7, "BUY", "entry", "2026-07-09", 3.0)
        barrier = threading.Barrier(2)
        results: list = [None, None]
        errors: list = [None, None]

        def worker(idx: int):
            session = Session()
            try:
                barrier.wait(timeout=10)  # 두 스레드가 동시에 reserve 진입
                results[idx] = reserve_execution(
                    session, key, **_reserve_kwargs(strategy_id=7, qty=3.0)
                )
            except Exception as exc:  # noqa: BLE001 — 실패를 숨기지 않고 수집(§178)
                errors[idx] = exc
            finally:
                session.close()

        threads = [threading.Thread(target=worker, args=(i,)) for i in range(2)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=30)

        try:
            assert errors == [None, None], f"스레드 예외: {errors}"
            assert all(r is not None for r in results)
            new_flags = sorted(r.is_new for r in results)
            assert new_flags == [False, True]  # 정확히 한 스레드만 신규 생성
            check = Session()
            try:
                assert check.query(OrderExecution).filter_by(idempotency_key=key).count() == 1
            finally:
                check.close()
        finally:
            engine.dispose()
