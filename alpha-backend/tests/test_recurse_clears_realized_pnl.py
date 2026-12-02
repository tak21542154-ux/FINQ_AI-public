# -*- coding: utf-8 -*-
"""반복매매 재무장이 «번 돈» 도 비우는가 (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴ᵇ³ᵃ²ᵅ¹²).

★고친 문제★
    `_maybe_recurse` 는 사이클마다 행을 되돌리며 `exit_fill_qty`(판 수량)·
    `exit_fill_price`·`auto_hold_level`·`split_sell_done` 을 **비웠는데**
    `realized_pnl`·`realized_pnl_pct` 두 칸만 안 비웠다.

    전량청산 갈래는 `s.realized_pnl = pnl` 로 **덮어써서** 우연히 맞았다.
    그런데 조각 갈래(분할매도·자동보유선 계단)는 규약이 `+=` 다 —
    2사이클의 첫 조각이 **1사이클에서 번 돈 위에** 얹혔다.
    30주를 두 사이클 굴린 고객의 카드·거래내역·통계는
    「실현손익 +240,000원」(두 사이클 합)을 «이번 매매» 라고 적으면서
    수량은 바로 위에서 비운 30주(이번 사이클 몫)를 적었다 — 율
    (`realized_pnl / (진입가 × 판 수량)`)은 그래서 **어느 사이클의 것도
    아닌 수**가 된다(5.56% → 11.11%).

여기서 못질하는 계약:
  · 재무장은 `realized_pnl`·`realized_pnl_pct` 를 **새 행과 같은 0.0 으로** 되돌린다
    (같은 자리에서 이미 비우는 `exit_fill_qty` 와 짝이 맞아야 한다)
  · 2사이클의 조각 청산은 **제 사이클 돈만** 적는다
  · 반복매매가 아닌 행 · 사이클 한도를 다 쓴 마지막 행은 **한 글자도 안 바뀐다**
    (마지막 사이클의 실현손익이 행에 남아 있어야 통계가 그 매매를 센다)
"""

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
import app.models.models as m
import app.engine.scheduled_strategy_engine as eng


class _Res:
    def __init__(self, success=True, order_no="R1", filled_qty=0, filled_price=0):
        self.message = "정상처리"
        self.success = success
        self.order_no = order_no
        self.filled_qty = filled_qty
        self.filled_price = filled_price


@pytest.fixture
def db_env(monkeypatch):
    """★재무장을 진짜로 돌린다★ — 이 시험의 대상이 그 함수다."""
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(eng, "SessionLocal", Session)
    monkeypatch.setattr(eng, "_notify", AsyncMock())
    monkeypatch.setattr(eng, "_audit_real_order", MagicMock())
    monkeypatch.setattr(eng, "_trade_log", MagicMock())
    monkeypatch.setattr(eng, "_reserve_or_skip", lambda *a, **k: 1)
    monkeypatch.setattr(eng, "_finalize_execution", MagicMock())
    monkeypatch.setattr(eng, "_unsettled_exit_boundary", lambda *a, **k: None)
    yield Session
    engine.dispose()


def _seed(Session, **over):
    db = Session()
    try:
        u = m.User(username="rcyc_user", email="rcyc@t.com", hashed_password="x",
                   is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        fields = dict(
            user_id=u.id, instance_id=1, asset_class="stock",
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="market",
            entry_size_type="shares", entry_size_value=30,
            take_profit_pct=5.0, stop_loss_pct=5.0, use_market_exit=True,
            split_sell_count=3, split_sell_done=0, split_sell_interval_sec=0,
            recursive=True,
            status="exiting", entry_fill_qty=30, entry_fill_price=72000.0,
            entry_filled_at=now - timedelta(hours=2),
            expires_at=now + timedelta(days=3), user_consent_at=now,
            last_check_note="조건 감시 중",
        )
        fields.update(over)
        s = m.ScheduledStrategy(**fields)
        db.add(s)
        db.commit()
        db.refresh(s)
        db.expunge(s)
        return s
    finally:
        db.close()


def _row(Session, sid):
    db = Session()
    try:
        return db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == sid).first()
    finally:
        db.close()


def _rearm_by_hand(Session, sid):
    """2사이클 진입 체결 — 엔진의 진입 갈래가 채우는 칸만 사람 손으로 채운다."""
    db = Session()
    try:
        s = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == sid).first()
        s.status = "exiting"
        s.entry_fill_qty = 30
        s.entry_fill_price = 72000.0
        s.entry_filled_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(s)
        db.expunge(s)
        return s
    finally:
        db.close()


async def _sell_piece(s, px, *, first=False):
    broker = MagicMock()
    broker.sell = MagicMock(return_value=_Res(filled_qty=10, filled_price=px))
    await eng._split_sell_tranche(s, broker, px, "take_profit", first)


async def _run_one_cycle(s):
    """분할 3조각으로 한 사이클을 끝낸다 — 30주 × (0 · +2,000 · +4,000) = +60,000원."""
    await _sell_piece(s, 72000.0, first=True)
    await _sell_piece(s, 74000.0)
    await _sell_piece(s, 76000.0)


class TestRearmClearsTheMoney:
    @pytest.mark.asyncio
    async def test_rearm_clears_both_money_columns(self, db_env):
        """★고친 자리★ 판 수량을 비우는 그 자리에서 번 돈도 비운다."""
        s = _seed(db_env, status="exited", realized_pnl=60000.0, realized_pnl_pct=2.777,
                  exit_fill_qty=30.0, exit_fill_price=76000.0,
                  exit_filled_at=datetime.now(timezone.utc))

        await eng._maybe_recurse(s, 76000.0)

        row = _row(db_env, s.id)
        assert row.status == "pending_entry"
        assert row.exit_fill_qty is None
        assert (row.realized_pnl or 0) == 0.0, "재무장했는데 지난 사이클의 돈이 남아 있다"
        assert (row.realized_pnl_pct or 0) == 0.0

    @pytest.mark.asyncio
    async def test_second_cycle_reports_only_its_own_money(self, db_env):
        """1사이클 +60,000 을 번 행이 2사이클에도 +60,000 을 적어야 한다 — 합이 아니다."""
        s = _seed(db_env, recursive_max_cycles=2)

        await _run_one_cycle(s)                      # 엔진이 스스로 재무장한다(사이클 1)
        mid = _row(db_env, s.id)
        assert mid.status == "pending_entry" and mid.cycle_count == 1

        s2 = _rearm_by_hand(db_env, s.id)
        await _run_one_cycle(s2)                     # 한도를 다 써 재무장하지 않는다

        row = _row(db_env, s.id)
        assert row.status == "exited"
        assert row.exit_fill_qty == pytest.approx(30)
        assert row.realized_pnl == pytest.approx(60000.0), \
            "2사이클이 1사이클에서 번 돈 위에 더했다"

    @pytest.mark.asyncio
    async def test_second_cycle_rate_matches_its_own_amount(self, db_env):
        """★같은 행의 두 수가 어긋나면 안 된다★ 율 = 실현손익 / (진입가 × 판 수량)."""
        s = _seed(db_env, recursive_max_cycles=2)
        await _run_one_cycle(s)
        s2 = _rearm_by_hand(db_env, s.id)
        await _run_one_cycle(s2)

        row = _row(db_env, s.id)
        expected = row.realized_pnl / (row.entry_fill_price * row.exit_fill_qty) * 100
        assert row.realized_pnl_pct == pytest.approx(expected, rel=1e-9)
        assert row.realized_pnl_pct == pytest.approx(2.7777777, rel=1e-5)


class TestWhatMustNotChange:
    @pytest.mark.asyncio
    async def test_a_plain_strategy_keeps_its_money(self, db_env):
        """반복매매가 아닌 행은 이 함수가 첫 줄에서 돌아선다 — 0줄이다."""
        s = _seed(db_env, recursive=False, status="exited",
                  realized_pnl=60000.0, realized_pnl_pct=2.777, exit_fill_qty=30.0)

        await eng._maybe_recurse(s, 76000.0)

        row = _row(db_env, s.id)
        assert row.status == "exited"
        assert row.realized_pnl == pytest.approx(60000.0)
        assert row.exit_fill_qty == pytest.approx(30.0)

    @pytest.mark.asyncio
    async def test_the_last_cycle_survives_the_cycle_limit(self, db_env):
        """★마지막 사이클의 돈은 행에 남아야 한다★ 안 남으면 통계가 그 매매를 못 센다."""
        s = _seed(db_env, status="exited", recursive_max_cycles=2, cycle_count=1,
                  realized_pnl=60000.0, realized_pnl_pct=2.777, exit_fill_qty=30.0)

        await eng._maybe_recurse(s, 76000.0)

        row = _row(db_env, s.id)
        assert row.status == "exited", "한도를 다 썼는데 재무장했다"
        assert row.cycle_count == 2
        assert row.realized_pnl == pytest.approx(60000.0)
        assert row.realized_pnl_pct == pytest.approx(2.777)

    @pytest.mark.asyncio
    async def test_an_expired_row_is_left_alone(self, db_env):
        """만료된 행도 재무장하지 않는다 — 번 돈 그대로."""
        s = _seed(db_env, status="exited",
                  expires_at=datetime.now(timezone.utc) - timedelta(minutes=1),
                  realized_pnl=60000.0, realized_pnl_pct=2.777, exit_fill_qty=30.0)

        await eng._maybe_recurse(s, 76000.0)

        row = _row(db_env, s.id)
        assert row.status == "exited"
        assert row.realized_pnl == pytest.approx(60000.0)
