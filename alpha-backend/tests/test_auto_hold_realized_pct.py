# -*- coding: utf-8 -*-
"""계단매도(자동보유선)로 끝난 매매가 **수익률을 적는가.**

★고친 문제(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴ᵇ³ᵃ²ᵅ)★
    `realized_pnl_pct` 는 전량청산(`_execute_exit`)·분할매도(`_split_sell_tranche`)
    에만 적혔다. 계단 갈래(`_execute_auto_hold_scale`)는 `realized_pnl`(원액)만
    더하고 율은 **기본값 0.0 그대로** 남아, 예약매매 카드·거래내역·통계 평균·
    카페24 푸시가 **벌었는데도 「0.00%」** 로 적었다(§178).

    막혀 있던 이유는 「정직한 율의 분모(원래 진입수량)가 행에 안 남는다」 였다 —
    계단이 `entry_fill_qty` 를 조각마다 깎아 내리기 때문이다. 앞 회차
    (`b409e2a72`)가 `exit_fill_qty`(이 사이클에 판 수량 합)를 남기면서 재료가
    한 행 안에 다 모였다.

    → 조각마다 **판 수량으로 가중한 평균**을 적는다. 진입가 하나에서 갈라져 나온
      조각들이라 이 평균은 `realized_pnl / (진입가 × 판 수량 합)` 과 같은 값이다.
      «마지막 조각의 율» 로 적는 것은 계단에선 틀린 수다(조각마다 가격이 다르다).

    ★안 적는 회도 못질한다★ 진입가가 없는 행, 그리고 `exit_fill_qty` 칸이 생기기
      전에 이미 계단을 밟던 행(NULL 인데 단계는 1 이상)은 앞 조각을 못 세었으므로
      종전(0.0) 그대로 둔다 — 남은 조각만으로 낸 율을 그 매매의 수익률이라
      적으면 과장이다.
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
    """브로커 OrderResult 흉내. `filled_qty`·`filled_price` 가 있으면 «확정»."""

    def __init__(self, success=True, order_no="A1", filled_qty=0, filled_price=0):
        self.message = "정상처리"
        self.success = success
        self.order_no = order_no
        self.filled_qty = filled_qty
        self.filled_price = filled_price


@pytest.fixture
def db_env(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(eng, "SessionLocal", Session)
    monkeypatch.setattr(eng, "_notify", AsyncMock())
    monkeypatch.setattr(eng, "_maybe_recurse", AsyncMock())
    monkeypatch.setattr(eng, "_audit_real_order", MagicMock())
    monkeypatch.setattr(eng, "_trade_log", MagicMock())
    monkeypatch.setattr(eng, "_reserve_or_skip", lambda *a, **k: 1)
    monkeypatch.setattr(eng, "_finalize_execution", MagicMock())
    yield Session
    engine.dispose()


def _seed(Session, *, qty=40, scale=100.0, level=0, entry_px=70000.0,
          exit_fill_qty=None, realized_pnl_pct=0.0):
    db = Session()
    try:
        u = m.User(username="ahpct_user", email="ahpct@t.com", hashed_password="x",
                   is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        s = m.ScheduledStrategy(
            user_id=u.id, instance_id=1, asset_class="stock",
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="market",
            entry_size_type="shares", entry_size_value=50,
            take_profit_pct=5.0, stop_loss_pct=5.0, use_market_exit=True,
            auto_hold_enabled=True, auto_hold_level=level, auto_hold_scale_pct=scale,
            status="exiting", entry_fill_qty=qty, entry_fill_price=entry_px,
            entry_filled_at=now - timedelta(hours=2),
            exit_fill_qty=exit_fill_qty, realized_pnl_pct=realized_pnl_pct,
            expires_at=now + timedelta(days=3), user_consent_at=now,
            last_check_note="조건 감시 중",
        )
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


class TestLadderWritesARate:
    @pytest.mark.asyncio
    async def test_single_step_ladder_writes_the_rate(self, db_env):
        """★한 조각으로 끝난 계단★ 벌었는데 0.00% 로 적히던 자리다."""
        s = _seed(db_env, qty=40, scale=100.0, level=0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=40, filled_price=74000.0))

        ok = await eng._execute_auto_hold_scale(s, broker, 74000.0, 1)

        assert ok is True
        row = _row(db_env, s.id)
        assert row.status == "exited"
        assert row.realized_pnl_pct == pytest.approx((74000.0 - 70000.0) / 70000.0 * 100)
        assert (row.realized_pnl_pct or 0) != 0.0, "계단이 끝났는데 율이 0.00% 로 남았다"

    @pytest.mark.asyncio
    async def test_two_steps_are_weighted_by_quantity(self, db_env):
        """★조각마다 가격이 다르다★ 마지막 조각의 율로 적으면 틀린 수가 나간다."""
        s = _seed(db_env, qty=40, scale=50.0, level=0)
        broker = MagicMock()

        broker.sell = MagicMock(return_value=_Res(filled_qty=20, filled_price=72000.0))
        await eng._execute_auto_hold_scale(s, broker, 72000.0, 1)

        s.auto_hold_scale_pct = 100.0  # 마지막 계단이 잔량을 소진시킨다
        broker.sell = MagicMock(return_value=_Res(filled_qty=20, filled_price=76000.0))
        await eng._execute_auto_hold_scale(s, broker, 76000.0, 2)

        row = _row(db_env, s.id)
        assert row.status == "exited"
        assert row.exit_fill_qty == pytest.approx(40)
        assert row.realized_pnl == pytest.approx((72000 - 70000) * 20 + (76000 - 70000) * 20)
        # 마지막 조각만 보면 8.57% — 실제로 번 율은 그 절반가량이다.
        last_piece_pct = (76000.0 - 70000.0) / 70000.0 * 100
        assert row.realized_pnl_pct != pytest.approx(last_piece_pct)
        assert row.realized_pnl_pct == pytest.approx(5.714285714, rel=1e-6)

    @pytest.mark.asyncio
    async def test_the_rate_matches_the_amount_it_reports(self, db_env):
        """★같은 행의 두 수가 서로 어긋나면 안 된다★ 율 = 실현손익 / (진입가 × 판 수량)."""
        s = _seed(db_env, qty=40, scale=50.0, level=0)
        broker = MagicMock()

        broker.sell = MagicMock(return_value=_Res(filled_qty=20, filled_price=72000.0))
        await eng._execute_auto_hold_scale(s, broker, 72000.0, 1)
        s.auto_hold_scale_pct = 100.0
        broker.sell = MagicMock(return_value=_Res(filled_qty=20, filled_price=76000.0))
        await eng._execute_auto_hold_scale(s, broker, 76000.0, 2)

        row = _row(db_env, s.id)
        expected = row.realized_pnl / (row.entry_fill_price * row.exit_fill_qty) * 100
        assert row.realized_pnl_pct == pytest.approx(expected, rel=1e-9)

    @pytest.mark.asyncio
    async def test_a_losing_ladder_is_written_negative(self, db_env):
        """★잃은 회를 0.00% 로 적지 않는다★"""
        s = _seed(db_env, qty=40, scale=100.0, level=0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=40, filled_price=66500.0))

        await eng._execute_auto_hold_scale(s, broker, 66500.0, 1)

        row = _row(db_env, s.id)
        assert row.realized_pnl_pct == pytest.approx(-5.0)

    @pytest.mark.asyncio
    async def test_a_mid_ladder_step_already_carries_the_rate(self, db_env):
        """아직 안 끝난 계단도 «지금까지 판 몫» 의 율을 적는다 — `realized_pnl` 과 같은 규약."""
        s = _seed(db_env, qty=40, scale=50.0, level=0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=20, filled_price=72000.0))

        await eng._execute_auto_hold_scale(s, broker, 72000.0, 1)

        row = _row(db_env, s.id)
        assert row.status != "exited"
        assert row.realized_pnl_pct == pytest.approx((72000.0 - 70000.0) / 70000.0 * 100)


class TestWhatItRefusesToWrite:
    @pytest.mark.asyncio
    async def test_a_row_that_started_stepping_before_the_column_is_left_alone(self, db_env):
        """★옛 행은 앞 조각을 못 세었다(§178)★ 남은 조각만으로 낸 율은 과장이다."""
        s = _seed(db_env, qty=40, scale=100.0, level=1, exit_fill_qty=None)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=40, filled_price=74000.0))

        await eng._execute_auto_hold_scale(s, broker, 74000.0, 2)

        row = _row(db_env, s.id)
        assert row.status == "exited"
        assert (row.realized_pnl_pct or 0) == 0.0, (
            "앞 조각을 못 센 행에 남은 조각의 율을 적었다 — 과장이다"
        )
        # 값 자체(원액·수량)는 종전 규약 그대로 적힌다.
        assert row.realized_pnl == pytest.approx((74000.0 - 70000.0) * 40)

    @pytest.mark.asyncio
    async def test_no_entry_price_means_no_rate(self, db_env):
        """진입가가 없으면 분모가 없다 — 못 재는 회는 안 적는다."""
        s = _seed(db_env, qty=40, scale=100.0, level=0, entry_px=0.0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=40, filled_price=74000.0))

        await eng._execute_auto_hold_scale(s, broker, 74000.0, 1)

        row = _row(db_env, s.id)
        assert (row.realized_pnl_pct or 0) == 0.0


class TestRecursiveCycles:
    @pytest.mark.asyncio
    async def test_a_new_cycle_replaces_the_previous_rate(self, db_env):
        """★지난 사이클 값 위에 더하지 않는다★ 재무장은 `exit_fill_qty` 를 비운다."""
        s = _seed(db_env, qty=40, scale=100.0, level=0,
                  exit_fill_qty=None, realized_pnl_pct=99.0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=40, filled_price=74000.0))

        await eng._execute_auto_hold_scale(s, broker, 74000.0, 1)

        row = _row(db_env, s.id)
        assert row.realized_pnl_pct == pytest.approx((74000.0 - 70000.0) / 70000.0 * 100)
        assert row.realized_pnl_pct != pytest.approx(99.0)
