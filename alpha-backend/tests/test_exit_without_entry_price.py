# -*- coding: utf-8 -*-
"""진입 체결가를 모르는 행이 청산될 때 손익을 «짓지» 않는가
(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴ᵇ³ᵃ²ᵅ²¹ 의 «원액» 쪽 · `_execute_exit` 갈래).

★고친 문제★
    `_execute_exit` 는 진입가를 **한 번도 검사하지 않고** 손익을 냈다:

        pnl     = (exit_px - strategy.entry_fill_price) * qty
        pnl_pct = (exit_px - strategy.entry_fill_price) / max(entry, 1e-9) * 100

    `entry_fill_price` 는 `Column(Float, default=0.0)` 이고 «체결 사실은 확인됐지만
    ★가격은 모른다★» 는 상태가 이 저장소에 **명시적으로 있다**
    (`_sync_strategy_fill` 의 `price_known = fill_price > 0` — 잔고 교차확인 같은
    보조 신호로 확정된 진입은 수량만 알고 가격은 0 으로 남는다).
    그런 행이 74,000 에 20주 청산되면 화면에 이렇게 찍혔다:

        실현손익  +1,480,000원   ← 매도대금 **전부**가 «번 돈» 이 된다
        수익률    +7,400,000,000,000,000.00%   ← 1e-9 로 나눈 수

    카드·거래내역·통계 평균·장 마감 알림·홈페이지가 모두 이 두 칸을 읽는다.

여기서 못질하는 계약:
  · 진입가가 0 이면 **원액도 율도 안 적는다**(지어내지 않는다 · §178)
  · 청산 자체는 종전과 똑같이 체결되고 `exited`·판 수량·청산가는 그대로 적힌다
  · 못 잰 사유를 고객이 읽을 자리(`last_check_note`)에 적는다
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
    monkeypatch.setattr(eng, "_audit_real_order", MagicMock())
    monkeypatch.setattr(eng, "_trade_log", MagicMock())
    monkeypatch.setattr(eng, "_reserve_or_skip", lambda *a, **k: 1)
    monkeypatch.setattr(eng, "_finalize_execution", MagicMock())
    monkeypatch.setattr(eng, "_unsettled_exit_boundary", lambda *a, **k: None)
    monkeypatch.setattr(eng, "_maybe_recurse", AsyncMock())
    yield Session
    engine.dispose()


def _seed(Session, **over):
    db = Session()
    try:
        u = m.User(username="noentry_user", email="noentry@t.com", hashed_password="x",
                   is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        fields = dict(
            user_id=u.id, instance_id=1, asset_class="stock",
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="market",
            entry_size_type="shares", entry_size_value=20,
            take_profit_pct=5.0, stop_loss_pct=5.0, use_market_exit=True,
            status="exiting", entry_fill_qty=20,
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


def _sell(px):
    broker = MagicMock()
    broker.sell = MagicMock(return_value=_Res(filled_qty=20, filled_price=px))
    return broker


class TestEntryPriceUnknown:
    """진입 체결가가 0 인 행(«수량은 알고 가격은 모른다»)이 전량청산되는 회."""

    @pytest.mark.asyncio
    async def test_money_is_not_invented(self, db_env):
        s = _seed(db_env, entry_fill_price=0.0)
        ok = await eng._execute_exit(s, _sell(74000.0), 74000.0, "expired")

        assert ok is True
        row = _row(db_env, s.id)
        assert row.realized_pnl in (None, 0.0), (
            "매도대금 1,480,000원 전부가 «번 돈» 으로 적혔다"
        )

    @pytest.mark.asyncio
    async def test_rate_is_not_invented(self, db_env):
        s = _seed(db_env, entry_fill_price=0.0)
        await eng._execute_exit(s, _sell(74000.0), 74000.0, "expired")

        row = _row(db_env, s.id)
        assert row.realized_pnl_pct in (None, 0.0), (
            "1e-9 로 나눈 수(7.4e15 %)가 수익률 칸에 적혔다"
        )

    @pytest.mark.asyncio
    async def test_the_exit_itself_still_lands(self, db_env):
        """★손익을 못 재는 것과 청산이 안 된 것은 다르다★ 주문은 그대로 나간다."""
        s = _seed(db_env, entry_fill_price=0.0)
        ok = await eng._execute_exit(s, _sell(74000.0), 74000.0, "expired")

        assert ok is True
        row = _row(db_env, s.id)
        assert row.status == "exited"
        assert row.exit_fill_price == pytest.approx(74000.0)
        assert row.exit_fill_qty == pytest.approx(20)
        assert row.exit_reason == "expired"
        assert row.exit_filled_at is not None

    @pytest.mark.asyncio
    async def test_the_reason_is_written_where_the_customer_reads(self, db_env):
        """빈칸만 남기지 않는다 — 왜 못 적었는지를 카드에 적는다(§178)."""
        s = _seed(db_env, entry_fill_price=0.0)
        await eng._execute_exit(s, _sell(74000.0), 74000.0, "expired")

        note = _row(db_env, s.id).last_check_note or ""
        assert "진입 체결가" in note
        assert "산출" in note or "미연동" in note
        # 청산이 실패했다고 읽히면 안 된다.
        assert "체결되지 않아" not in note

    @pytest.mark.asyncio
    async def test_prior_tranche_money_is_kept_not_overwritten(self, db_env):
        """앞 조각이 «잰» 돈은 진입가를 모르는 마지막 몫 때문에 지워지지 않는다."""
        s = _seed(db_env, entry_fill_price=0.0, auto_hold_level=1,
                  realized_pnl=80000.0, realized_pnl_pct=5.71, exit_fill_qty=20.0)
        await eng._execute_exit(s, _sell(74000.0), 74000.0, "stop_loss")

        row = _row(db_env, s.id)
        assert row.realized_pnl == pytest.approx(80000), "앞 조각의 +80,000원이 바뀌었다"
        assert row.realized_pnl_pct == pytest.approx(5.71), "앞 조각의 율이 바뀌었다"
        assert row.exit_fill_qty == pytest.approx(40), "판 수량은 재는 값이라 그대로 더한다"


class TestEntryPriceKnownIsUnchanged:
    """★진입가를 아는 회는 한 글자도 안 달라진다★"""

    @pytest.mark.asyncio
    async def test_plain_exit_unchanged(self, db_env):
        s = _seed(db_env, entry_fill_price=70000.0)
        await eng._execute_exit(s, _sell(74000.0), 74000.0, "take_profit")

        row = _row(db_env, s.id)
        assert row.realized_pnl == pytest.approx(80000)      # (74,000-70,000)×20
        assert row.realized_pnl_pct == pytest.approx(5.714286, abs=1e-5)
        assert row.exit_fill_qty == pytest.approx(20)
        assert "진입 체결가" not in (row.last_check_note or "")

    @pytest.mark.asyncio
    async def test_loss_exit_unchanged(self, db_env):
        s = _seed(db_env, entry_fill_price=70000.0)
        await eng._execute_exit(s, _sell(68000.0), 68000.0, "stop_loss")

        row = _row(db_env, s.id)
        assert row.realized_pnl == pytest.approx(-40000)
        assert row.realized_pnl_pct == pytest.approx(-2.857143, abs=1e-5)
