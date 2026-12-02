"""모의투자 전략매매 평가 루프 — 화면을 열지 않아도 전략이 상시 평가되는가.

★왜 이 루프가 생겼나★ 전략 평가가 `get_portfolio()` 호출 시점에만 일어났다
(`app/services/paper_trading_service.py::get_portfolio` 안에서
`evaluate_for_portfolio(db, user_id, market)` 를 부른다). 사용자가 화면을
열어야만 진입·DCA·익절·손절·트레일링이 판정된다는 뜻이라, 화면을 닫아 두면
전략이 멈춰 있다가 다음에 화면을 열 때 몰아서 처리된다. 완전히 같은 문제를
이미 풀어놓은 형제 모듈 `paper_pending_scheduler.py`(예약주문 체결·강제청산)의
테스트 구조(`test_paper_pending_scheduler.py`)를 그대로 따른다.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from app.engine import paper_strategy_engine as pse
from app.models.paper_strategy import PaperScheduledStrategy
from app.services import market_hours as mh
from app.services import paper_strategy_scheduler as sched

U_A, U_B = 990_501, 990_502
MARKET = "kr_stock"
FUTURE_EXPIRY = datetime.now(timezone.utc) + timedelta(days=1)


@pytest.fixture
def db():
    from app.db.database import Base, SessionLocal, engine
    Base.metadata.create_all(bind=engine)
    s = SessionLocal()
    try:
        yield s
    finally:
        s.rollback()
        s.close()


@pytest.fixture(autouse=True)
def _clean_slate():
    """이 파일이 쓰는 테스트 유저의 전략을 매번 깨끗하게 되돌린다."""
    from app.db.database import SessionLocal

    def _purge():
        db = SessionLocal()
        try:
            db.query(PaperScheduledStrategy).filter(
                PaperScheduledStrategy.user_id.in_([U_A, U_B])
            ).delete(synchronize_session=False)
            db.commit()
        finally:
            db.close()

    _purge()
    yield
    _purge()


def _make_strategy(db, user_id: int, market: str = MARKET, *,
                    symbol: str = "005930", status: str = "pending_entry") -> PaperScheduledStrategy:
    row = PaperScheduledStrategy(
        user_id=user_id, market=market, symbol=symbol, status=status,
        expires_at=FUTURE_EXPIRY,
    )
    db.add(row)
    db.commit()
    return row


# ── _accounts_with_active_strategies ────────────────────────────────────────

class TestAccountScan:
    def test_empty_when_no_strategies(self, db):
        """활성 전략이 아예 없으면 빈 리스트 — 스윕 비용이 0이어야 한다."""
        targets = sched._accounts_with_active_strategies()
        assert not any(u == U_A for u, _m in targets)

    def test_picks_up_pending_entry_and_entered(self, db):
        _make_strategy(db, U_A, status="pending_entry")
        targets = sched._accounts_with_active_strategies()
        assert (U_A, MARKET) in targets

        _make_strategy(db, U_B, symbol="000660", status="entered")
        targets = sched._accounts_with_active_strategies()
        assert (U_B, MARKET) in targets

    def test_ignores_terminal_statuses(self, db):
        """exited/expired/cancelled 는 더 평가할 대상이 아니다."""
        for status in ("exited", "expired", "cancelled"):
            _make_strategy(db, U_A, symbol=f"sym-{status}", status=status)
        targets = sched._accounts_with_active_strategies()
        assert (U_A, MARKET) not in targets

    def test_distinct_even_with_multiple_active_rows(self, db):
        """같은 계좌에 활성 전략이 여러 개여도 (user_id, market) 은 한 번만."""
        _make_strategy(db, U_A, symbol="005930", status="pending_entry")
        _make_strategy(db, U_A, symbol="000660", status="entered")
        targets = sched._accounts_with_active_strategies()
        assert targets.count((U_A, MARKET)) == 1


# ── sweep_once ───────────────────────────────────────────────────────────────

@pytest.mark.asyncio
class TestSweep:
    async def test_no_active_strategies_is_cheap(self, db, monkeypatch):
        """활성 전략이 없으면 evaluate_for_portfolio 조차 부르지 않는다."""
        monkeypatch.setattr(sched, "_accounts_with_active_strategies", lambda: [])

        calls = []
        async def _counting(db_, user_id, market):
            calls.append((user_id, market))
        monkeypatch.setattr(pse, "evaluate_for_portfolio", _counting)

        assert await sched.sweep_once() == 0
        assert calls == []

    async def test_evaluates_each_target_once(self, db, monkeypatch):
        """대상이 둘이면 각각 한 번씩 evaluate_for_portfolio 를 부른다."""
        monkeypatch.setattr(mh, "is_open", lambda m, now=None: True)
        monkeypatch.setattr(
            sched, "_accounts_with_active_strategies",
            lambda: [(U_A, MARKET), (U_B, MARKET)],
        )

        calls = []
        async def _counting(db_, user_id, market):
            calls.append((user_id, market))
        monkeypatch.setattr(pse, "evaluate_for_portfolio", _counting)

        n = await sched.sweep_once()
        assert n == 2
        assert sorted(calls) == [(U_A, MARKET), (U_B, MARKET)]

    async def test_closed_market_is_skipped(self, db, monkeypatch):
        """자산군이 닫혀 있으면 평가 자체를 건너뛴다."""
        monkeypatch.setattr(mh, "is_open", lambda m, now=None: False)
        monkeypatch.setattr(
            sched, "_accounts_with_active_strategies",
            lambda: [(U_A, MARKET)],
        )

        calls = []
        async def _counting(db_, user_id, market):
            calls.append((user_id, market))
        monkeypatch.setattr(pse, "evaluate_for_portfolio", _counting)

        assert await sched.sweep_once() == 0
        assert calls == []

    async def test_one_broken_account_does_not_stop_others(self, db, monkeypatch):
        """한 계좌 평가가 터져도 나머지 계좌는 계속 처리된다."""
        monkeypatch.setattr(mh, "is_open", lambda m, now=None: True)
        monkeypatch.setattr(
            sched, "_accounts_with_active_strategies",
            lambda: [(U_A, MARKET), (U_B, MARKET)],
        )

        calls = []
        async def _flaky(db_, user_id, market):
            if user_id == U_A:
                raise RuntimeError("일부러 터뜨림")
            calls.append((user_id, market))
        monkeypatch.setattr(pse, "evaluate_for_portfolio", _flaky)

        n = await sched.sweep_once()
        assert n == 1, "멀쩡한 계좌는 처리돼야 한다"
        assert calls == [(U_B, MARKET)]
