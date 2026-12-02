# -*- coding: utf-8 -*-
"""진입 체결가를 모르는 행이 «절반매도» 될 때 손익을 «짓지» 않는가
(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴ᵇ³ᵃ²ᵅ⁵¹ 의 ⑴ `_execute_half_sell` 갈래).

★고친 문제★
    앞 회차(`a5295b1c1`)가 전량청산(`_execute_exit`)에서 같은 병을 닫았지만
    절반매도는 **0줄**이었다. 여기는 병세가 둘로 갈린다:

      ⑴ `entry_fill_price == 0.0` → `realized = (fill_px - 0) * sell_qty` 라
         **매도대금 전부**가 `realized_pnl` 에 더해진다. 74,000 에 10주면
         「실현 +740,000원」 — 카드·거래내역·통계·장 마감 알림이 그 칸을 읽고,
         체결 알림(`_notify`) 본문에도 그 수가 **그대로 박혀** 나간다.

      ⑵ 조각 문서가 적은 `None` → `TypeError` 갈래는 **재 보니 DB 를 통해서는
         도달하지 않는다** — `Column(Float, default=0.0)` 이 INSERT 에서 0.0 으로
         채운다(`TestEntryPriceNone` 참고). 실제 병세는 ⑴ 한 가지다(§178).

여기서 못질하는 계약:
  · 진입가를 모르면 `realized_pnl` 을 **건드리지 않는다**(지어내지 않는다 · §178)
  · 매도 자체는 종전과 똑같이 체결되고 보유 차감·`half_sold` 는 그대로 적힌다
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
    def __init__(self, success=True, order_no="H1", filled_qty=0, filled_price=0):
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
    yield Session
    engine.dispose()


def _seed(Session, **over):
    db = Session()
    try:
        u = m.User(username="half_noentry", email="half_noentry@t.com",
                   hashed_password="x", is_active=True, is_admin=False)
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
            status="entered", entry_fill_qty=20,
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
    broker.sell = MagicMock(return_value=_Res(filled_qty=10, filled_price=px))
    return broker


class TestEntryPriceZero:
    """«수량은 알고 가격은 모른다»(`price_known = fill_price > 0` 갈래)인 행."""

    @pytest.mark.asyncio
    async def test_money_is_not_invented(self, db_env):
        s = _seed(db_env, entry_fill_price=0.0)
        ok = await eng._execute_half_sell(s, _sell(74000.0), 74000.0)

        assert ok is True
        row = _row(db_env, s.id)
        assert row.realized_pnl in (None, 0.0), (
            "매도대금 740,000원 전부가 «번 돈» 으로 적혔다"
        )

    @pytest.mark.asyncio
    async def test_the_sell_itself_still_lands(self, db_env):
        """★손익을 못 재는 것과 매도가 안 된 것은 다르다★"""
        s = _seed(db_env, entry_fill_price=0.0)
        await eng._execute_half_sell(s, _sell(74000.0), 74000.0)

        row = _row(db_env, s.id)
        assert row.entry_fill_qty == pytest.approx(10), "판 10주가 보유에서 안 빠졌다"
        assert row.half_sold is True

    @pytest.mark.asyncio
    async def test_prior_realized_money_is_kept(self, db_env):
        """앞서 «잰» 돈은 진입가를 모르는 이번 절반 때문에 부풀지 않는다."""
        s = _seed(db_env, entry_fill_price=0.0, realized_pnl=80000.0)
        await eng._execute_half_sell(s, _sell(74000.0), 74000.0)

        row = _row(db_env, s.id)
        assert row.realized_pnl == pytest.approx(80000), "앞서 잰 +80,000원이 부풀었다"

    @pytest.mark.asyncio
    async def test_the_reason_is_written_where_the_customer_reads(self, db_env):
        s = _seed(db_env, entry_fill_price=0.0)
        await eng._execute_half_sell(s, _sell(74000.0), 74000.0)

        note = _row(db_env, s.id).last_check_note or ""
        assert "진입 체결가" in note
        assert "산출" in note
        # 매도가 실패했다고 읽히면 안 된다.
        assert "체결되지 않아" not in note
        assert "오류가 나" not in note

    @pytest.mark.asyncio
    async def test_the_push_does_not_carry_an_invented_number(self, db_env):
        """알림 본문에도 그 수가 박혀 나갔다 — 「실현 +740,000」."""
        s = _seed(db_env, entry_fill_price=0.0)
        await eng._execute_half_sell(s, _sell(74000.0), 74000.0)

        body = eng._notify.await_args.args[1]
        assert "740,000" not in body, "매도대금이 «실현» 으로 알림에 찍혔다"
        assert "산출" in body


class TestEntryPriceNone:
    """`None` 갈래 — ★재 보니 DB 를 거치면 None 이 아니다★

    조각 문서(`ᵅ⁵¹`)는 ⑵ 로 「`entry_fill_price is None` → `TypeError` 가 나고
    바깥 `except` 가 삼켜 매도됐는데 DB 가 안 써진다」 를 적었다. 여기서 실제로
    `None` 을 넣어 재 보니 **그 경로는 DB 를 통해서는 도달하지 않는다** —
    `Column(Float, default=0.0)` 이라 SQLAlchemy 가 INSERT 때 0.0 으로 채우고,
    엔진이 보는 행은 언제나 DB 에서 온다. 즉 실제 병세는 ⑴ 한 가지다(§178 —
    확인한 만큼만 적는다).

    그래도 «메모리 위의 None» 까지 못질해 둔다. `strategy` 는 세션에서 떨어져
    나온 객체라(`db.expunge`) 호출부가 바뀌면 값을 잃을 수 있고, 고침은
    `float(x or 0)` 이라 공짜로 덮인다.
    """

    def test_the_db_normalizes_none_to_zero(self, db_env):
        """★적힌 근거를 되짚는다★ None 은 행에 저장되지 않는다."""
        s = _seed(db_env, entry_fill_price=None)
        assert _row(db_env, s.id).entry_fill_price == 0.0

    @pytest.mark.asyncio
    async def test_in_memory_none_does_not_lose_the_sell(self, db_env):
        s = _seed(db_env, entry_fill_price=0.0)
        s.entry_fill_price = None          # 세션에서 떨어져 나온 객체
        ok = await eng._execute_half_sell(s, _sell(74000.0), 74000.0)

        assert ok is True, "매도는 체결됐는데 실패로 끝났다(TypeError 를 삼켰다)"
        row = _row(db_env, s.id)
        assert row.entry_fill_qty == pytest.approx(10), (
            "보유가 안 줄어 다음 사이클이 같은 절반을 또 판다"
        )
        assert row.half_sold is True
        assert row.realized_pnl in (None, 0.0)


class TestEntryPriceKnownIsUnchanged:
    """★진입가를 아는 회는 한 글자도 안 달라진다★"""

    @pytest.mark.asyncio
    async def test_profit_half_sell_unchanged(self, db_env):
        s = _seed(db_env, entry_fill_price=70000.0)
        ok = await eng._execute_half_sell(s, _sell(74000.0), 74000.0)

        assert ok is True
        row = _row(db_env, s.id)
        assert row.realized_pnl == pytest.approx(40000)   # (74,000-70,000)×10
        assert row.entry_fill_qty == pytest.approx(10)
        assert row.half_sold is True
        assert "진입 체결가" not in (row.last_check_note or "")
        assert "실현 +40,000" in eng._notify.await_args.args[1]

    @pytest.mark.asyncio
    async def test_loss_half_sell_unchanged(self, db_env):
        s = _seed(db_env, entry_fill_price=70000.0, realized_pnl=1000.0)
        await eng._execute_half_sell(s, _sell(68000.0), 68000.0)

        row = _row(db_env, s.id)
        assert row.realized_pnl == pytest.approx(1000 - 20000)
