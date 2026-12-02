"""일별 실현손익에 «청산 건수» 가 실리는가 — BACKLOG ᶜᵖⁿ-b⁵ᵃ¹ᵇ′ᵇ.

배경(2026-09-18): PC [수익추이] 탭은 창의 빈 상태를 **금액 하나**로 갈랐다
(`rows.some(r => r.profit !== 0 || r.cumulative !== 0)`). 그런데 0 원 청산은 실제로
난다 — 본전에 청산했거나(수수료 0 인 모의 체결) `realized_pnl` 이 아직 NULL 이라
`float(None or 0.0)` 로 접힌 행이다. 그 창에서 화면은 「이 집계 구간에는 청산이
없습니다」라고 **단정**했고, 바로 옆 [수익현황] 탭은 같은 응답을 놓고
`paper_exit_count` 로 「… 모의투자 청산 2건 … 포함」 이라 적었다 — 한 화면의 두 탭이
서로 반대되는 말을 했다(§178).

이 파일은 백엔드가 그 둘을 가를 재료(`exit_count`)를 실제로 내는지를 잠근다.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
from app.models.models import Account, ScheduledStrategy, User
from app.services.profit_aggregator import compute_user_daily_profit

KST = timezone(timedelta(hours=9))


@pytest.fixture
def db():
    eng = create_engine("sqlite://")
    Base.metadata.create_all(eng)
    s = sessionmaker(bind=eng)()
    yield s
    s.close()


@pytest.fixture
def user(db):
    u = User(email="c@x.com", username="c", hashed_password="x")
    db.add(u)
    db.commit()
    db.add(Account(user_id=u.id, account_number="A1", invested_amount=10_000_000))
    db.commit()
    return u


def _kst_today_start() -> datetime:
    return datetime.now(KST).replace(hour=0, minute=0, second=0, microsecond=0)


def _exit(db, user, pnl, when_kst, asset_class="stock"):
    naive_utc = when_kst.astimezone(timezone.utc).replace(tzinfo=None)
    db.add(ScheduledStrategy(
        user_id=user.id, instance_id=1, symbol="005930", asset_class=asset_class,
        status="exited", realized_pnl=pnl,
        exit_filled_at=naive_utc, expires_at=naive_utc, user_consent_at=naive_utc,
    ))
    db.commit()


def _by_date(recs):
    return {r["date"]: r for r in recs}


TODAY = _kst_today_start().date().isoformat()


class TestExitCountIsCarried:
    def test_every_record_has_the_field(self, db, user):
        """구버전 화면이 «필드가 없다» 와 «0 건» 을 헷갈리지 않게, 늘 실려 나간다."""
        recs = compute_user_daily_profit(db, user.id, days=5)
        assert len(recs) == 5
        assert all("exit_count" in r for r in recs)

    def test_no_exit_day_is_zero(self, db, user):
        recs = _by_date(compute_user_daily_profit(db, user.id, days=3))
        assert recs[TODAY]["exit_count"] == 0

    def test_counts_exits_on_that_day(self, db, user):
        now = _kst_today_start() + timedelta(hours=10)
        _exit(db, user, 50_000, now)
        _exit(db, user, -20_000, now + timedelta(minutes=5))
        recs = _by_date(compute_user_daily_profit(db, user.id, days=3))
        assert recs[TODAY]["exit_count"] == 2
        assert recs[TODAY]["profit"] == 30_000


class TestZeroWonIsStillAnExit:
    """★이 회차의 핵심★ 금액 0 은 「청산이 없었다」가 아니다."""

    def test_break_even_exit_counts(self, db, user):
        """본전에 청산 — 금액 0, 건수 1."""
        _exit(db, user, 0.0, _kst_today_start() + timedelta(hours=10))
        rec = _by_date(compute_user_daily_profit(db, user.id, days=3))[TODAY]
        assert rec["profit"] == 0
        assert rec["exit_count"] == 1, "금액이 0 이어도 청산은 있었다"

    def test_null_realized_pnl_counts(self, db, user):
        """`realized_pnl` 이 아직 NULL 인 행 — 금액은 0 으로 접히지만 청산은 일어났다."""
        _exit(db, user, None, _kst_today_start() + timedelta(hours=11))
        rec = _by_date(compute_user_daily_profit(db, user.id, days=3))[TODAY]
        assert rec["profit"] == 0
        assert rec["exit_count"] == 1

    def test_offsetting_exits_count_both(self, db, user):
        """서로 상쇄돼 합이 0 인 날 — 화면이 빈 상태로 빠지던 바로 그 창이다."""
        now = _kst_today_start() + timedelta(hours=10)
        _exit(db, user, 100_000, now)
        _exit(db, user, -100_000, now + timedelta(minutes=1))
        rec = _by_date(compute_user_daily_profit(db, user.id, days=3))[TODAY]
        assert rec["profit"] == 0
        assert rec["cumulative"] == 0
        assert rec["exit_count"] == 2


class TestCountIsNotTheMoney:
    def test_exit_count_includes_paper(self, db, user):
        """★`paper_exit_count` 는 `exit_count` 의 부분집합이다★ 둘을 더하면 두 번 센다."""
        _exit(db, user, 0.0, _kst_today_start() + timedelta(hours=10))
        rec = _by_date(compute_user_daily_profit(db, user.id, days=3))[TODAY]
        paper = rec["paper_exit_count"]
        assert rec["exit_count"] == 1
        # 이 계좌는 모의가 아니다(TradingInstance 가 없다) — 가른 값은 0 이어야 한다.
        assert paper in (0, None)
        if isinstance(paper, int):
            assert paper <= rec["exit_count"]

    def test_yesterday_and_today_are_separate_buckets(self, db, user):
        today0 = _kst_today_start()
        _exit(db, user, 0.0, today0 + timedelta(hours=10))
        _exit(db, user, 0.0, today0 - timedelta(hours=2))  # 어제 22:00 KST
        recs = _by_date(compute_user_daily_profit(db, user.id, days=3))
        yesterday = (today0 - timedelta(days=1)).date().isoformat()
        assert recs[TODAY]["exit_count"] == 1
        assert recs[yesterday]["exit_count"] == 1


class TestScheme:
    def test_response_schema_carries_it(self):
        """라우트는 `ProfitRecord(**r)` 로 싣는다 — 스키마에 칸이 없으면 조용히 사라진다."""
        from app.schemas.schemas import ProfitRecord
        m = ProfitRecord(
            date=TODAY, profit=0.0, profit_rate=0.0, cumulative=0.0, exit_count=2,
        )
        assert m.exit_count == 2
        assert m.model_dump()["exit_count"] == 2

    def test_old_backend_shape_is_none_not_zero(self):
        """★없는 것과 0 건은 다른 말이다★ 안 실어 보내면 `None` 이어야 한다(§178)."""
        from app.schemas.schemas import ProfitRecord
        m = ProfitRecord(date=TODAY, profit=0.0, profit_rate=0.0, cumulative=0.0)
        assert m.exit_count is None
