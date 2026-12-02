# -*- coding: utf-8 -*-
"""반복매매의 «끝난 사이클» 이 장 마감 알림에 남는가 (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴ᵇ³ᵃ²ᵅ¹²ᵃ).

★고친 문제★
    반복매매는 청산하자마자 재무장된다(`_maybe_recurse`) — 그때 행은
    `status = "pending_entry"` 로 돌아가고 `exit_filled_at` 은 `None`,
    `realized_pnl` 은 `0.0` 이 된다.
    그런데 15:30 장 마감 집계(`compute_closing_pnl`)는 `status == "exited"` 이고
    `exit_filled_at` 이 구간 안인 행만 센다. 즉 **끝난 사이클은 재무장되는 그
    순간 집계에서 사라졌다** — 반복매매만 돌리는 고객은 오늘 다섯 번을 청산하고도
    매일 15:30 에 「어제 15:30 이후 청산된 예약매매·코인 봇 거래 없음」 을 받았다.
    (봇만 켜 둔 고객·코인만 돌리는 고객을 고친 `7c1c6891c`·`a05b29bc7` 와 **같은
    꼴**의 구멍이다.)

여기서 못박는 계약:
  ① 재무장은 지우기 전에 그 사이클을 `TradeLog`(`cycle_exit`) 한 행으로 남긴다.
     남기는 값은 **지워지기 전의** 실현손익이다.
  ② 재무장하지 않는 갈래(반복매매 아님 · 사이클 한도 소진 · 만료)는 그 행을
     **안 쓴다** — 그 사이클은 `exited` 로 남아 종전대로 세어지므로, 쓰면 한
     사이클이 두 번 세어진다.
  ③ 장 마감 집계가 그 행을 함께 센다 — 건수·금액·통화·모의/실계좌 갈래까지.
  ④ 구간(어제 15:30~오늘 15:30) 밖·다른 사람의 행은 안 센다.
"""

from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from unittest.mock import AsyncMock, MagicMock

import app.engine.scheduled_strategy_engine as eng
import app.models.models as m
import app.services.trade_log_service as tls
from app.db.database import Base
from app.models.trade_log import CYCLE_EXIT_EVENT, TradeLog
from app.services.closing_pnl import (
    BOT_LABEL,
    PAPER_PREFIX,
    SCHEDULED_LABEL,
    WINDOW_LABEL,
    closing_pnl_line,
    compute_closing_pnl,
)

TODAY = date(2026, 9, 17)
NOON = datetime(2026, 9, 17, 3, 0, tzinfo=timezone.utc)          # KST 12:00 — 구간 안
LAST_WEEK = datetime(2026, 9, 10, 3, 0, tzinfo=timezone.utc)     # 구간 밖


@pytest.fixture
def db_env(monkeypatch):
    """★재무장과 감사 기록을 둘 다 진짜로 돌린다★ — 이 시험의 대상이 그 잇는 자리다.

    `record_trade` 는 제 세션을 여는 것이 규약이라(호출부 트랜잭션에 개입하지
    않는다) 여기서도 그 세션만 같은 인메모리 엔진으로 갈아 끼운다.
    """
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(eng, "SessionLocal", Session)
    monkeypatch.setattr(tls, "SessionLocal", Session)
    monkeypatch.setattr(eng, "_notify", AsyncMock())
    monkeypatch.setattr(eng, "_audit_real_order", MagicMock())
    yield Session
    engine.dispose()


def _user(Session, username="rec_user"):
    db = Session()
    try:
        u = m.User(username=username, email=f"{username}@t.com", hashed_password="x",
                   is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        return u.id
    finally:
        db.close()


def _instance(Session, user_id, instance_id=1, is_mock=False):
    db = Session()
    try:
        db.add(m.TradingInstance(id=instance_id, user_id=user_id, name="계좌",
                                 broker_type="kis", asset_class="stock",
                                 account_no="X", status="running", is_mock=is_mock))
        db.commit()
        return instance_id
    finally:
        db.close()


def _exited_row(Session, user_id, instance_id=1, *, pnl=60000.0, asset_class="stock",
                recursive=True, max_cycles=0, cycle_count=0, exit_at=None):
    """청산이 막 끝난(=재무장 직전) 반복매매 한 행."""
    db = Session()
    try:
        now = datetime.now(timezone.utc)
        s = m.ScheduledStrategy(
            user_id=user_id, instance_id=instance_id, asset_class=asset_class,
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="market", entry_size_type="shares", entry_size_value=30,
            status="exited", recursive=recursive, recursive_max_cycles=max_cycles,
            cycle_count=cycle_count,
            entry_fill_qty=30, entry_fill_price=72000.0,
            exit_fill_qty=30.0, exit_fill_price=76000.0,
            exit_filled_at=exit_at or now,
            realized_pnl=pnl, realized_pnl_pct=2.777,
            expires_at=now + timedelta(days=3), user_consent_at=now,
        )
        db.add(s)
        db.commit()
        db.refresh(s)
        db.expunge(s)
        return s
    finally:
        db.close()


def _cycle_rows(Session, user_id):
    db = Session()
    try:
        return (db.query(TradeLog)
                .filter(TradeLog.user_id == user_id,
                        TradeLog.event == CYCLE_EXIT_EVENT)
                .all())
    finally:
        db.close()


def _backdate(Session, when):
    """감사 원장 행의 시각을 옮긴다 — 구간 경계를 재는 자리에 쓴다."""
    db = Session()
    try:
        for row in db.query(TradeLog).filter(TradeLog.event == CYCLE_EXIT_EVENT).all():
            row.created_at = when
        db.commit()
    finally:
        db.close()


# ── ① 지우기 전에 남긴다 ──────────────────────────────────────────────────────


class TestRearmLeavesTheCycleBehind:
    @pytest.mark.asyncio
    async def test_rearm_writes_the_finished_cycle_to_the_ledger(self, db_env):
        """★핵심★ 행에서 지우는 그 값이 장부에는 남아야 한다."""
        uid = _user(db_env)
        _instance(db_env, uid)
        s = _exited_row(db_env, uid, pnl=60000.0)

        await eng._maybe_recurse(s, 76000.0)

        rows = _cycle_rows(db_env, uid)
        assert len(rows) == 1, "재무장했는데 끝난 사이클이 어디에도 안 남았다"
        assert rows[0].strategy_id == s.id
        assert rows[0].instance_id == 1
        assert rows[0].asset_class == "stock"
        assert rows[0].meta_json and "60000" in rows[0].meta_json.replace(".0", "")

    @pytest.mark.asyncio
    async def test_the_row_itself_is_still_wiped(self, db_env):
        """앞 회차가 못박은 «한 행은 한 사이클» 은 그대로다 — 이 회차가 되돌리지 않았다."""
        uid = _user(db_env)
        _instance(db_env, uid)
        s = _exited_row(db_env, uid, pnl=60000.0)

        await eng._maybe_recurse(s, 76000.0)

        db = db_env()
        try:
            row = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == s.id).first()
            assert row.status == "pending_entry"
            assert (row.realized_pnl or 0) == 0.0
        finally:
            db.close()

    @pytest.mark.asyncio
    async def test_mock_account_is_recorded_as_mock(self, db_env):
        """★재무장 자리에는 브로커가 없다★ 없다고 실계좌라고 적으면 연습이
        감사 원장에 실거래로 남는다(§178)."""
        uid = _user(db_env)
        _instance(db_env, uid, is_mock=True)
        s = _exited_row(db_env, uid)

        await eng._maybe_recurse(s, 76000.0)

        assert _cycle_rows(db_env, uid)[0].is_mock is True


class TestWhatMustNotBeWrittenTwice:
    @pytest.mark.asyncio
    async def test_a_plain_strategy_writes_nothing(self, db_env):
        """반복매매가 아닌 행은 `exited` 로 남는다 — 장부에까지 적으면 두 번 세어진다."""
        uid = _user(db_env)
        _instance(db_env, uid)
        s = _exited_row(db_env, uid, recursive=False)

        await eng._maybe_recurse(s, 76000.0)

        assert _cycle_rows(db_env, uid) == []

    @pytest.mark.asyncio
    async def test_the_last_cycle_writes_nothing(self, db_env):
        """사이클 한도를 다 쓴 행도 `exited` 로 남는다 — 같은 이유로 안 적는다."""
        uid = _user(db_env)
        _instance(db_env, uid)
        s = _exited_row(db_env, uid, max_cycles=2, cycle_count=1)

        await eng._maybe_recurse(s, 76000.0)

        assert _cycle_rows(db_env, uid) == []

    @pytest.mark.asyncio
    async def test_an_expired_strategy_writes_nothing(self, db_env):
        """만료된 행도 재무장하지 않고 `exited` 로 남는다."""
        uid = _user(db_env)
        _instance(db_env, uid)
        s = _exited_row(db_env, uid)
        db = db_env()
        try:
            row = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == s.id).first()
            row.expires_at = datetime.now(timezone.utc) - timedelta(days=1)
            db.commit()
        finally:
            db.close()

        await eng._maybe_recurse(s, 76000.0)

        assert _cycle_rows(db_env, uid) == []


# ── ③ 장 마감 집계가 그 행을 센다 ────────────────────────────────────────────


class TestClosingCountsTheFinishedCycles:
    @pytest.mark.asyncio
    async def test_a_recursive_only_customer_no_longer_gets_nothing(self, db_env):
        """★고객이 겪던 일★ 오늘 청산했는데 「청산된 거래 없음」 을 받던 자리."""
        uid = _user(db_env)
        _instance(db_env, uid)
        s = _exited_row(db_env, uid, pnl=60000.0)
        await eng._maybe_recurse(s, 76000.0)
        _backdate(db_env, NOON)

        db = db_env()
        try:
            pnl = compute_closing_pnl(db, uid, day=TODAY)
        finally:
            db.close()

        assert pnl is not None
        assert pnl.count == 1
        line = closing_pnl_line(pnl)
        assert f"{SCHEDULED_LABEL} 청산 1건" in line
        assert "+60,000원" in line
        assert f"청산된 {SCHEDULED_LABEL}·{BOT_LABEL} 거래 없음" not in line

    @pytest.mark.asyncio
    async def test_two_cycles_are_two_not_four(self, db_env):
        """★한 사이클은 정확히 한 번★ 재무장한 사이클 + 한도를 다 쓴 마지막 사이클."""
        uid = _user(db_env)
        _instance(db_env, uid)
        first = _exited_row(db_env, uid, pnl=60000.0, max_cycles=2, cycle_count=0)
        await eng._maybe_recurse(first, 76000.0)        # 사이클 1 — 재무장(장부로)
        _backdate(db_env, NOON)

        db = db_env()
        try:                                            # 사이클 2 — 한도 소진(행에 남음)
            row = db.query(m.ScheduledStrategy).filter(
                m.ScheduledStrategy.id == first.id).first()
            row.status = "exited"
            row.realized_pnl = 40000.0
            row.exit_filled_at = NOON
            db.commit()
            db.expunge(row)
        finally:
            db.close()
        await eng._maybe_recurse(first, 76000.0)        # 한도 소진 → 아무것도 안 적는다

        db = db_env()
        try:
            pnl = compute_closing_pnl(db, uid, day=TODAY)
        finally:
            db.close()

        assert pnl.count == 2, "사이클이 두 번 세어졌거나 한 번이 사라졌다"
        assert closing_pnl_line(pnl).count("100,000") == 1

    @pytest.mark.asyncio
    async def test_mock_cycles_stand_in_their_own_line(self, db_env):
        """연습으로 번 돈을 「실현손익」 한 줄에 더하지 않는다."""
        uid = _user(db_env)
        _instance(db_env, uid, is_mock=True)
        s = _exited_row(db_env, uid, pnl=60000.0)
        await eng._maybe_recurse(s, 76000.0)
        _backdate(db_env, NOON)

        db = db_env()
        try:
            pnl = compute_closing_pnl(db, uid, day=TODAY)
        finally:
            db.close()

        assert pnl.buckets == ()
        assert pnl.paper_buckets and pnl.paper_buckets[0].pnl == pytest.approx(60000.0)
        assert PAPER_PREFIX + SCHEDULED_LABEL in closing_pnl_line(pnl)

    @pytest.mark.asyncio
    async def test_a_cycle_from_last_week_is_not_todays(self, db_env):
        """구간 밖은 안 센다 — 옛 사이클을 오늘로 끌어오지 않는다."""
        uid = _user(db_env)
        _instance(db_env, uid)
        s = _exited_row(db_env, uid, pnl=60000.0)
        await eng._maybe_recurse(s, 76000.0)
        _backdate(db_env, LAST_WEEK)

        db = db_env()
        try:
            pnl = compute_closing_pnl(db, uid, day=TODAY)
        finally:
            db.close()

        assert pnl.count == 0
        assert WINDOW_LABEL in closing_pnl_line(pnl)

    @pytest.mark.asyncio
    async def test_another_customers_cycle_is_not_mine(self, db_env):
        uid = _user(db_env)
        other = _user(db_env, "other_user")
        _instance(db_env, other, instance_id=2)
        s = _exited_row(db_env, other, instance_id=2, pnl=60000.0)
        await eng._maybe_recurse(s, 76000.0)
        _backdate(db_env, NOON)

        db = db_env()
        try:
            assert compute_closing_pnl(db, uid, day=TODAY).count == 0
            assert compute_closing_pnl(db, other, day=TODAY).count == 1
        finally:
            db.close()

    @pytest.mark.asyncio
    async def test_a_coin_cycle_is_counted_in_its_own_currency(self, db_env):
        """통화를 섞어 더하지 않는다 — 자산군이 코인이면 USDT 칸이다."""
        uid = _user(db_env)
        _instance(db_env, uid)
        s = _exited_row(db_env, uid, pnl=45.2, asset_class="spot")
        await eng._maybe_recurse(s, 76000.0)
        _backdate(db_env, NOON)

        db = db_env()
        try:
            pnl = compute_closing_pnl(db, uid, day=TODAY)
        finally:
            db.close()

        assert [b.currency for b in pnl.buckets] == ["USDT"]
        assert "+45.20 USDT" in closing_pnl_line(pnl)
