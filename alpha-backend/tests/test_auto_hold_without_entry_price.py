# -*- coding: utf-8 -*-
"""진입 체결가를 모르는 행이 «자동보유선 부분매도» 될 때 손익을 «짓지» 않는가
(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴ᵇ³ᵃ²ᵅ⁵¹ᵃ · `_execute_auto_hold_scale` 갈래).

★고친 문제★
    앞 두 회차가 전량청산(`a5295b1c1`)·절반매도(`cddfe5d30`)에서 닫은 것과
    **같은 병**인데 계단 갈래는 0줄이었다 —
    `realized = (fill_px - strategy.entry_fill_price) * sell_qty`.
    `entry_fill_price` 는 `Column(Float, default=0.0)` 이고 이 저장소에는
    «체결 사실은 확인됐지만 ★가격은 모른다★» 는 상태가 명시적으로 있다
    (`_sync_strategy_fill` 의 `price_known = fill_price > 0`).

    계단은 앞 둘보다 한 겹 더 크다 — **계단마다 다시 불리므로 조각 수만큼
    부푼다.** 30% 씩 두 계단이면 매도대금이 두 번 더해진다.

여기서 못질하는 계약:
  · 진입가를 모르면 `realized_pnl` 을 **건드리지 않는다**(지어내지 않는다 · §178)
  · 매도 자체는 종전과 똑같이 체결되고 보유 차감·`auto_hold_level`·
    `exit_fill_qty`·잔량 소진 시 `exited` 전이는 그대로 적힌다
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


def _seed(Session, *, qty=40, scale=30.0, level=0, entry_px=0.0, **over):
    db = Session()
    try:
        u = m.User(username="ah_noentry", email="ah_noentry@t.com",
                   hashed_password="x", is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        fields = dict(
            user_id=u.id, instance_id=1, asset_class="stock",
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="market",
            entry_size_type="shares", entry_size_value=50,
            take_profit_pct=5.0, stop_loss_pct=5.0, use_market_exit=True,
            auto_hold_enabled=True, auto_hold_level=level, auto_hold_scale_pct=scale,
            status="exiting", entry_fill_qty=qty, entry_fill_price=entry_px,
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


def _sell(px, qty):
    broker = MagicMock()
    broker.sell = MagicMock(return_value=_Res(filled_qty=qty, filled_price=px))
    return broker


class TestEntryPriceZero:
    """«수량은 알고 가격은 모른다»(`price_known = fill_price > 0` 갈래)인 행."""

    @pytest.mark.asyncio
    async def test_money_is_not_invented(self, db_env):
        """40주의 30% = 12주를 74,000 에 팔면 +888,000원이 «번 돈» 으로 적혔다."""
        s = _seed(db_env, qty=40, scale=30.0, entry_px=0.0)
        ok = await eng._execute_auto_hold_scale(s, _sell(74000.0, 12), 74000.0, 0)

        assert ok is True
        row = _row(db_env, s.id)
        assert row.realized_pnl in (None, 0.0), (
            "매도대금 888,000원 전부가 «번 돈» 으로 적혔다"
        )

    @pytest.mark.asyncio
    async def test_it_does_not_pile_up_step_by_step(self, db_env):
        """★계단은 여러 번 불린다★ 조각 수만큼 부풀던 자리다."""
        s = _seed(db_env, qty=40, scale=30.0, entry_px=0.0)
        await eng._execute_auto_hold_scale(s, _sell(74000.0, 12), 74000.0, 0)
        await eng._execute_auto_hold_scale(s, _sell(76000.0, 8), 76000.0, 1)

        row = _row(db_env, s.id)
        assert row.realized_pnl in (None, 0.0), "두 계단치 매도대금이 겹쳐 쌓였다"
        assert row.auto_hold_level == 2, "계단은 정상으로 올라가야 한다"

    @pytest.mark.asyncio
    async def test_the_sell_itself_still_lands(self, db_env):
        """★손익을 못 재는 것과 매도가 안 된 것은 다르다★"""
        s = _seed(db_env, qty=40, scale=30.0, entry_px=0.0)
        await eng._execute_auto_hold_scale(s, _sell(74000.0, 12), 74000.0, 0)

        row = _row(db_env, s.id)
        assert row.entry_fill_qty == pytest.approx(28), "판 12주가 보유에서 안 빠졌다"
        assert row.auto_hold_level == 1
        assert row.exit_fill_qty == pytest.approx(12), "판 수량 합이 안 적혔다"

    @pytest.mark.asyncio
    async def test_the_last_step_still_closes_the_trade(self, db_env):
        """잔량 소진 계단 — 손익을 못 재도 «청산됨» 은 그대로 적힌다."""
        s = _seed(db_env, qty=40, scale=100.0, entry_px=0.0)
        ok = await eng._execute_auto_hold_scale(s, _sell(74000.0, 40), 74000.0, 0)

        assert ok is True
        row = _row(db_env, s.id)
        assert row.status == "exited"
        assert row.exit_reason == "auto_hold_done"
        assert row.exit_fill_price == pytest.approx(74000.0), (
            "청산 체결가가 안 적히면 체결 목록에서 이 행이 통째로 사라진다"
        )
        assert row.realized_pnl in (None, 0.0)

    @pytest.mark.asyncio
    async def test_prior_realized_money_is_kept(self, db_env):
        """앞서 «잰» 돈은 진입가를 모르는 이번 계단 때문에 부풀지 않는다."""
        s = _seed(db_env, qty=40, scale=30.0, entry_px=0.0, realized_pnl=80000.0)
        await eng._execute_auto_hold_scale(s, _sell(74000.0, 12), 74000.0, 0)

        row = _row(db_env, s.id)
        assert row.realized_pnl == pytest.approx(80000), "앞서 잰 +80,000원이 부풀었다"

    @pytest.mark.asyncio
    async def test_the_reason_is_written_where_the_customer_reads(self, db_env):
        s = _seed(db_env, qty=40, scale=30.0, entry_px=0.0)
        await eng._execute_auto_hold_scale(s, _sell(74000.0, 12), 74000.0, 0)

        note = _row(db_env, s.id).last_check_note or ""
        assert "진입 체결가" in note
        assert "산출" in note
        # 매도가 실패했다고 읽히면 안 된다.
        assert "체결되지 않아" not in note
        assert "보낼 수 없습니다" not in note

    @pytest.mark.asyncio
    async def test_the_push_does_not_carry_an_invented_number(self, db_env):
        """알림 본문에 「실현 +888,000」 이 박혀 나가던 자리다."""
        s = _seed(db_env, qty=40, scale=30.0, entry_px=0.0)
        await eng._execute_auto_hold_scale(s, _sell(74000.0, 12), 74000.0, 0)

        body = eng._notify.await_args.args[1]
        assert "888,000" not in body, "매도대금이 «실현» 으로 알림에 찍혔다"
        assert "산출" in body

    @pytest.mark.asyncio
    async def test_the_rate_stays_untouched(self, db_env):
        """율은 이미 `entry_px_row > 0` 가드가 있었다 — 그대로인지 못질한다."""
        s = _seed(db_env, qty=40, scale=30.0, entry_px=0.0)
        await eng._execute_auto_hold_scale(s, _sell(74000.0, 12), 74000.0, 0)

        assert (_row(db_env, s.id).realized_pnl_pct or 0.0) == pytest.approx(0.0)


class TestEntryPriceNone:
    """메모리 위의 `None` — 행에는 `default=0.0` 이 채워지지만 공짜로 덮어 둔다."""

    @pytest.mark.asyncio
    async def test_in_memory_none_does_not_lose_the_sell(self, db_env):
        s = _seed(db_env, qty=40, scale=30.0, entry_px=0.0)
        s.entry_fill_price = None          # 세션에서 떨어져 나온 객체
        ok = await eng._execute_auto_hold_scale(s, _sell(74000.0, 12), 74000.0, 0)

        assert ok is True, "매도는 체결됐는데 실패로 끝났다(TypeError 를 삼켰다)"
        row = _row(db_env, s.id)
        assert row.entry_fill_qty == pytest.approx(28), (
            "보유가 안 줄어 다음 사이클이 같은 계단을 또 판다"
        )
        assert row.auto_hold_level == 1
        assert row.realized_pnl in (None, 0.0)


class TestEntryPriceKnownIsUnchanged:
    """★진입가를 아는 회는 한 글자도 안 달라진다★"""

    @pytest.mark.asyncio
    async def test_profit_step_unchanged(self, db_env):
        s = _seed(db_env, qty=40, scale=30.0, entry_px=70000.0)
        ok = await eng._execute_auto_hold_scale(s, _sell(74000.0, 12), 74000.0, 0)

        assert ok is True
        row = _row(db_env, s.id)
        assert row.realized_pnl == pytest.approx(48000)   # (74,000-70,000)×12
        assert row.entry_fill_qty == pytest.approx(28)
        assert row.auto_hold_level == 1
        assert "진입 체결가" not in (row.last_check_note or "")
        assert "실현 +48,000" in eng._notify.await_args.args[1]

    @pytest.mark.asyncio
    async def test_loss_step_unchanged(self, db_env):
        s = _seed(db_env, qty=40, scale=30.0, entry_px=70000.0, realized_pnl=1000.0)
        await eng._execute_auto_hold_scale(s, _sell(68000.0, 12), 68000.0, 0)

        row = _row(db_env, s.id)
        assert row.realized_pnl == pytest.approx(1000 - 24000)

    @pytest.mark.asyncio
    async def test_the_rate_is_still_written(self, db_env):
        """앞 회차(`b409e2a72` 계열)가 붙인 가중평균 율이 살아 있는지."""
        s = _seed(db_env, qty=40, scale=30.0, entry_px=70000.0)
        await eng._execute_auto_hold_scale(s, _sell(74000.0, 12), 74000.0, 0)

        row = _row(db_env, s.id)
        assert row.realized_pnl_pct == pytest.approx(4000 / 70000 * 100, rel=1e-6)
