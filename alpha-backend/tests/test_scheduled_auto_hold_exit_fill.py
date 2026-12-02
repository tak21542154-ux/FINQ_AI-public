# -*- coding: utf-8 -*-
"""계단매도(자동보유선)로 끝난 청산이 **화면에 뜨는가.**

★고친 문제(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴ᵇ³ᵃ²)★
    `_execute_auto_hold_scale` 은 잔량이 소진되면 `status='exited'` 와
    `exit_filled_at` 만 채우고 **`exit_fill_price` 는 안 채웠다.** 체결 목록
    라우트(`api/routes/instances.py`)의 청산 행 조건이
    `exit_fill_price > 0` 이라, 계단으로 끝난 청산은 「0 으로 적힌다」 가
    아니라 **세 화면 어디에도 행 자체가 안 떴다** — 고객 눈에는 마지막
    조각이 팔린 적이 없는 것처럼 보였다.

    전량청산(`_execute_exit`)·분할매도(`_split_sell_tranche`)는 이미 같은
    자리에서 체결가를 적는다. 계단만 빠져 있었다.

    → 계단이 끝난 회에 **마지막 조각의 체결가**를 적는다. 확정가인지
      가정가인지도 같이 적는다(`exit_fill_confirmed`·`exit_fill_source`) —
      값만 적고 출처를 숨기면 미체결 지정가가 «확정 체결» 로 읽힌다(§178).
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


def _seed(Session, *, asset_class="stock", qty=40, scale=100.0):
    db = Session()
    try:
        u = m.User(username="ahxf_user", email="ahxf@t.com", hashed_password="x",
                   is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        s = m.ScheduledStrategy(
            user_id=u.id, instance_id=1, asset_class=asset_class,
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="market",
            entry_size_type="shares", entry_size_value=50,
            take_profit_pct=5.0, stop_loss_pct=5.0, use_market_exit=True,
            auto_hold_enabled=True, auto_hold_level=1, auto_hold_scale_pct=scale,
            status="exiting", entry_fill_qty=qty, entry_fill_price=70000.0,
            entry_filled_at=now - timedelta(hours=2),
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


class TestLadderExitIsVisible:
    @pytest.mark.asyncio
    async def test_exhausted_ladder_writes_the_exit_fill_price(self, db_env):
        """★이 줄이 없으면 청산 행이 통째로 사라진다★"""
        s = _seed(db_env)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=40, filled_price=74000.0))

        ok = await eng._execute_auto_hold_scale(s, broker, 74000.0, 1)

        assert ok is True
        row = _row(db_env, s.id)
        assert row.status == "exited"
        assert row.exit_filled_at is not None
        assert (row.exit_fill_price or 0) > 0, (
            "계단이 끝났는데 체결가가 비어 있다 — 라우트의 `exit_fill_price > 0` 에 "
            "걸려 세 화면 어디에도 이 청산이 안 뜬다"
        )
        assert row.exit_fill_price == pytest.approx(74000.0)

    @pytest.mark.asyncio
    async def test_the_fills_route_condition_now_passes(self, db_env):
        """★화면이 실제로 쓰는 조건 그대로 재 본다★(`instances.py` 청산 행)"""
        s = _seed(db_env)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=40, filled_price=74000.0))

        await eng._execute_auto_hold_scale(s, broker, 74000.0, 1)

        row = _row(db_env, s.id)
        assert row.exit_filled_at and (row.exit_fill_price or 0) > 0

    @pytest.mark.asyncio
    async def test_confirmed_fill_is_marked_confirmed(self, db_env):
        s = _seed(db_env)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=40, filled_price=74000.0))

        await eng._execute_auto_hold_scale(s, broker, 74000.0, 1)

        row = _row(db_env, s.id)
        assert row.exit_fill_confirmed is True
        assert row.exit_fill_source in ("broker", "paper")

    @pytest.mark.asyncio
    async def test_ack_only_is_not_called_a_confirmed_fill(self, db_env):
        """★접수를 체결로 단정하지 않는다(§178)★ 가격은 적되 «가정» 임을 같이 적는다."""
        s = _seed(db_env)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())  # 접수만 왔다(체결량·체결가 없음)

        await eng._execute_auto_hold_scale(s, broker, 74000.0, 1)

        row = _row(db_env, s.id)
        assert row.status == "exited"
        assert row.exit_fill_price == pytest.approx(74000.0)  # fallback=현재가
        assert row.exit_fill_confirmed is False
        assert row.exit_fill_source == "assumed_ack"

    @pytest.mark.asyncio
    async def test_partial_step_does_not_write_an_exit(self, db_env):
        """★아직 안 끝난 계단은 청산이 아니다★ 30% 판 회에 청산 행이 생기면 거짓이다."""
        s = _seed(db_env, qty=40, scale=30.0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=12, filled_price=74000.0))

        ok = await eng._execute_auto_hold_scale(s, broker, 74000.0, 1)

        assert ok is True
        row = _row(db_env, s.id)
        assert row.status != "exited"
        assert row.entry_fill_qty == 28
        assert (row.exit_fill_price or 0) == 0, "안 끝난 계단에 청산 체결가가 적혔다"
        assert row.exit_filled_at is None

    @pytest.mark.asyncio
    async def test_crypto_dust_exhaustion_also_writes_the_price(self, db_env):
        """코인은 dust(1e-8) 로 소진 판정한다 — 그 갈래도 같은 줄을 지나야 한다."""
        s = _seed(db_env, asset_class="crypto", qty=0.5, scale=100.0)
        broker = MagicMock()
        broker.sell_market = MagicMock(return_value=_Res(filled_qty=0.5, filled_price=95_000_000.0))

        ok = await eng._execute_auto_hold_scale(s, broker, 95_000_000.0, 1)

        assert ok is True
        row = _row(db_env, s.id)
        assert row.status == "exited"
        assert row.exit_fill_price == pytest.approx(95_000_000.0)

    @pytest.mark.asyncio
    async def test_realized_pnl_is_unchanged_by_this_fix(self, db_env):
        """★값은 한 글자도 안 바뀐다★ `_fill_confirmation` 의 가격은 `_fill_price` 와 같다."""
        s = _seed(db_env)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=40, filled_price=74000.0))

        await eng._execute_auto_hold_scale(s, broker, 74000.0, 1)

        row = _row(db_env, s.id)
        assert row.realized_pnl == pytest.approx((74000.0 - 70000.0) * 40)
