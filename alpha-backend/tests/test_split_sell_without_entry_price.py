# -*- coding: utf-8 -*-
"""진입 체결가를 모르는 행이 «분할매도» 될 때 손익을 «짓지» 않는가
(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴ᵇ³ᵃ²ᵅ⁵¹ᵇ).

★고친 문제★
    앞 세 회차가 전량청산(`a5295b1c1`)·절반매도(`cddfe5d30`)·자동보유선 계단
    (`3a123d47d`)에서 같은 병을 닫았지만 분할매도는 0줄이었다. 그런데 여기는
    **병세가 다르다** — `_split_sell_tranche` 는

        entry_px = strategy.entry_fill_price or current_price

    라 진입가가 0 이면 **조회가(current_price)로 슬쩍 대체**된다. 그래서
      ⑴ `realized_piece` 가 «체결가 − 조회가»(슬리피지 몇 푼)가 되고,
      ⑵ 율 갈래의 `entry_px > 0` 가드가 **한 번도 안 걸려** 그 몇 푼이
         `realized_pnl_pct` 에까지 섞인다.
    앞 셋과 달리 «작은 거짓말» 이라 화면에서 눈에 안 띄는 대신 **조각마다**
    쌓인다 — 고객은 진입가를 모르는 매매를 「실현 +4,000원 · +0.54%」 처럼
    잰 것으로 읽는다(§178).

여기서 못질하는 계약:
  · 진입가를 모르면 `realized_pnl`·`realized_pnl_pct` 를 **건드리지 않는다**
  · 매도 자체는 종전과 똑같이 나가고 보유 차감·`split_sell_done`·
    `exit_fill_qty`·마지막 조각의 `exited` 전이는 그대로 적힌다
  · 못 잰 사유를 고객이 읽을 자리(`last_check_note`)와 알림 본문에 적는다
  · 진입가를 아는 회는 **한 글자도 안 달라진다**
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
    def __init__(self, success=True, order_no="SS1", filled_qty=0, filled_price=0):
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


def _seed(Session, *, qty=30, count=3, done=0, entry_px=0.0,
          exit_fill_qty=None, realized_pnl=0.0, realized_pnl_pct=0.0):
    db = Session()
    try:
        u = m.User(username="ssnep_user", email="ssnep@t.com",
                   hashed_password="x", is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        s = m.ScheduledStrategy(
            user_id=u.id, instance_id=1, asset_class="stock",
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="market",
            entry_size_type="shares", entry_size_value=30,
            take_profit_pct=5.0, stop_loss_pct=5.0, use_market_exit=True,
            split_sell_count=count, split_sell_done=done, split_sell_interval_sec=0,
            status="exiting", entry_fill_qty=qty, entry_fill_price=entry_px,
            entry_filled_at=now - timedelta(hours=2),
            exit_fill_qty=exit_fill_qty, realized_pnl=realized_pnl,
            realized_pnl_pct=realized_pnl_pct,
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


async def _sell_piece(s, *, quote, fill, first=False, qty=10):
    """조회가 `quote` 로 낸 조각이 `fill` 에 체결된다(둘이 달라야 병세가 보인다)."""
    broker = MagicMock()
    broker.sell = MagicMock(return_value=_Res(filled_qty=qty, filled_price=fill))
    await eng._split_sell_tranche(s, broker, quote, "take_profit", first)
    return broker


class TestPnlIsNotInvented:
    """진입가를 모르는 회 — 슬리피지를 «실현손익» 이라 적지 않는다."""

    @pytest.mark.asyncio
    async def test_slippage_is_not_written_as_realized_pnl(self, db_env):
        """★고친 자리★ (체결가 − 조회가) × 수량이 `realized_pnl` 에 들어갔다."""
        s = _seed(db_env, qty=30, count=3, entry_px=0.0)

        await _sell_piece(s, quote=74000.0, fill=74400.0, first=True)

        row = _row(db_env, s.id)
        # 고치기 전: (74400 - 74000) × 10 = +4,000
        assert row.realized_pnl == pytest.approx(0.0)

    @pytest.mark.asyncio
    async def test_it_piles_up_piece_by_piece(self, db_env):
        """조각마다 다시 더해진다 — 절반매도와 달리 이 수는 회차만큼 커진다."""
        s = _seed(db_env, qty=30, count=3, entry_px=0.0)

        await _sell_piece(s, quote=74000.0, fill=74400.0, first=True)
        await _sell_piece(s, quote=75000.0, fill=75500.0)
        await _sell_piece(s, quote=76000.0, fill=76600.0)

        row = _row(db_env, s.id)
        # 고치기 전: 4,000 + 5,000 + 6,000 = +15,000
        assert row.realized_pnl == pytest.approx(0.0)

    @pytest.mark.asyncio
    async def test_the_rate_guard_actually_trips_now(self, db_env):
        """★이 갈래만의 병★ `entry_px` 가 조회가로 채워져 율 가드가 안 걸렸다."""
        s = _seed(db_env, qty=30, count=3, entry_px=0.0)

        await _sell_piece(s, quote=74000.0, fill=74400.0, first=True)

        row = _row(db_env, s.id)
        # 고치기 전: (74400-74000)/74000*100 = 0.54% 가 섞였다
        assert row.realized_pnl_pct == pytest.approx(0.0)

    @pytest.mark.asyncio
    async def test_money_already_measured_is_left_alone(self, db_env):
        """앞서 «잰» 돈이 행에 있으면 지우지 않는다 — 못 잰 것과 0원은 다르다."""
        s = _seed(db_env, qty=30, count=3, entry_px=0.0, realized_pnl=123456.0)

        await _sell_piece(s, quote=74000.0, fill=74400.0, first=True)

        assert _row(db_env, s.id).realized_pnl == pytest.approx(123456.0)


class TestTheSaleItselfIsUnchanged:
    """손익을 못 재는 것과 «매도가 안 된 것» 은 다르다."""

    @pytest.mark.asyncio
    async def test_holding_and_counters_still_move(self, db_env):
        s = _seed(db_env, qty=30, count=3, entry_px=0.0)

        await _sell_piece(s, quote=74000.0, fill=74400.0, first=True)

        row = _row(db_env, s.id)
        assert row.split_sell_done == 1
        assert row.entry_fill_qty == pytest.approx(20)
        assert row.exit_fill_qty == pytest.approx(10)
        assert row.status == "exiting"
        assert row.exit_reason == "take_profit"

    @pytest.mark.asyncio
    async def test_last_piece_still_exits(self, db_env):
        s = _seed(db_env, qty=10, count=1, entry_px=0.0)

        await _sell_piece(s, quote=74000.0, fill=74400.0, first=True, qty=10)

        row = _row(db_env, s.id)
        assert row.status == "exited"
        assert row.exit_fill_price == pytest.approx(74400.0)
        assert row.exit_filled_at is not None


class TestTheCustomerIsToldWhy:
    """빈칸만 남기지 않는다."""

    @pytest.mark.asyncio
    async def test_check_note_says_it_could_not_be_measured(self, db_env):
        s = _seed(db_env, qty=30, count=3, entry_px=0.0)

        await _sell_piece(s, quote=74000.0, fill=74400.0, first=True)

        note = _row(db_env, s.id).last_check_note or ""
        assert "진입 체결가" in note
        assert "실현손익" in note
        assert "1/3" in note

    @pytest.mark.asyncio
    async def test_notify_body_has_no_invented_number(self, db_env):
        s = _seed(db_env, qty=30, count=3, entry_px=0.0)

        await _sell_piece(s, quote=74000.0, fill=74400.0, first=True)

        body = eng._notify.await_args.args[1]
        assert "실현 +" not in body
        assert "실현 -" not in body
        assert "산출" in body

    @pytest.mark.asyncio
    async def test_audit_and_trade_log_do_not_carry_a_number(self, db_env):
        s = _seed(db_env, qty=30, count=3, entry_px=0.0)

        await _sell_piece(s, quote=74000.0, fill=74400.0, first=True)

        result = eng._audit_real_order.call_args.kwargs["result"]
        assert "pnl=미산출" in result
        meta = eng._trade_log.call_args.kwargs["meta"]
        assert meta["realized_pnl"] is None


class TestMeasuredRunsAreUntouched:
    """진입가를 아는 회는 한 글자도 안 달라진다(§178 의 반대쪽)."""

    @pytest.mark.asyncio
    async def test_realized_pnl_and_pct_are_still_written(self, db_env):
        s = _seed(db_env, qty=30, count=3, entry_px=72000.0)

        await _sell_piece(s, quote=74000.0, fill=74400.0, first=True)

        row = _row(db_env, s.id)
        assert row.realized_pnl == pytest.approx((74400.0 - 72000.0) * 10)
        assert row.realized_pnl_pct == pytest.approx((74400.0 - 72000.0) / 72000.0 * 100)

    @pytest.mark.asyncio
    async def test_notify_still_carries_the_number(self, db_env):
        s = _seed(db_env, qty=30, count=3, entry_px=72000.0)

        await _sell_piece(s, quote=74000.0, fill=74400.0, first=True)

        body = eng._notify.await_args.args[1]
        assert "실현 +24,000" in body
        result = eng._audit_real_order.call_args.kwargs["result"]
        assert "pnl=+24000" in result
        assert _row(db_env, s.id).last_check_note == "조건 감시 중"


class TestZeroQtyPieceIsUnchanged:
    """한 주도 안 나간 조각은 이 회차가 건드리지 않는다."""

    @pytest.mark.asyncio
    async def test_zero_piece_keeps_its_own_reason(self, db_env):
        # 보유 2주를 3조각으로 → 1회차는 int(2/3)==0 주
        s = _seed(db_env, qty=2, count=3, entry_px=0.0)

        await _sell_piece(s, quote=74000.0, fill=74400.0, first=True)

        row = _row(db_env, s.id)
        note = row.last_check_note or ""
        assert "못 미쳐" in note
        assert "진입 체결가" not in note
        assert row.realized_pnl == pytest.approx(0.0)
        eng._notify.assert_not_awaited()
