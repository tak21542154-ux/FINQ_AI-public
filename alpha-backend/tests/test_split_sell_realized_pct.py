# -*- coding: utf-8 -*-
"""분할매도로 끝난 매매가 **자기 수익률을 맞게 적는가.**

★고친 문제(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴ᵇ³ᵃ²ᵅ²)★
    `_split_sell_tranche` 는 마지막 조각에서
    `realized_pnl_pct = (fill_px - entry_px) / entry_px * 100` 을 적었다 —
    **마지막 조각의 체결가 하나**로 매매 전체의 율을 정한 것이다.
    분할매도는 조각마다 체결가가 다르다. 진입 72,000 에 산 30주를
    72,000·74,000·76,000 에 10주씩 판 회는 실제 2.78% 인데 화면에는 **5.56%**
    로 찍혔다(카드·거래내역·통계 평균·카페24 푸시가 모두 이 값을 쓴다).

    → 앞 회차(`07c3cfe49`)가 계단 갈래에 넣은 «판 수량 가중평균» 을 여기서도
      쓴다(`_blend_exit_pct` 한 벌). 진입가 하나에서 갈라져 나온 조각들이라
      이 평균은 `realized_pnl / (진입가 × 판 수량 합)` 과 **같은 값**이다.

    ★안 적는 회도 못질한다★ ⑴ 한 주도 안 나간 0주 조각. ⑵ `exit_fill_qty` 칸이
      생기기 전에 이미 분할을 밟던 행(NULL 인데 회차는 1 이상) — 앞 조각을 못
      세었으므로 남은 조각만으로 낸 율을 적으면 과장이다. 둘 다 종전 값 그대로.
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
    def __init__(self, success=True, order_no="S1", filled_qty=0, filled_price=0):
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


def _seed(Session, *, qty=30, count=3, done=0, entry_px=72000.0,
          exit_fill_qty=None, realized_pnl_pct=0.0, realized_pnl=0.0):
    db = Session()
    try:
        u = m.User(username="sspct_user", email="sspct@t.com", hashed_password="x",
                   is_active=True, is_admin=False)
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
            exit_fill_qty=exit_fill_qty, realized_pnl_pct=realized_pnl_pct,
            realized_pnl=realized_pnl,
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


async def _sell_piece(s, px, *, first=False):
    broker = MagicMock()
    broker.sell = MagicMock(return_value=_Res(filled_qty=10, filled_price=px))
    await eng._split_sell_tranche(s, broker, px, "take_profit", first)


class TestTheRateFollowsEveryPiece:
    @pytest.mark.asyncio
    async def test_three_pieces_are_weighted_by_quantity(self, db_env):
        """★고친 자리★ 마지막 조각의 율이 아니라 실제로 번 율이다."""
        s = _seed(db_env, qty=30, count=3)

        await _sell_piece(s, 72000.0, first=True)
        await _sell_piece(s, 74000.0)
        await _sell_piece(s, 76000.0)

        row = _row(db_env, s.id)
        assert row.status == "exited"
        assert row.exit_fill_qty == pytest.approx(30)
        last_piece_pct = (76000.0 - 72000.0) / 72000.0 * 100   # 5.555…%
        assert row.realized_pnl_pct != pytest.approx(last_piece_pct)
        # (0% × 10 + 2.777…% × 10 + 5.555…% × 10) / 30
        assert row.realized_pnl_pct == pytest.approx(2.7777777, rel=1e-5)

    @pytest.mark.asyncio
    async def test_the_rate_matches_the_amount_it_reports(self, db_env):
        """★같은 행의 두 수가 어긋나면 안 된다★ 율 = 실현손익 / (진입가 × 판 수량)."""
        s = _seed(db_env, qty=30, count=3)

        await _sell_piece(s, 72000.0, first=True)
        await _sell_piece(s, 74000.0)
        await _sell_piece(s, 76000.0)

        row = _row(db_env, s.id)
        expected = row.realized_pnl / (row.entry_fill_price * row.exit_fill_qty) * 100
        assert row.realized_pnl_pct == pytest.approx(expected, rel=1e-9)

    @pytest.mark.asyncio
    async def test_a_mid_split_piece_already_carries_the_rate(self, db_env):
        """아직 안 끝난 분할도 «지금까지 판 몫» 의 율을 적는다 — `realized_pnl` 과 같은 규약."""
        s = _seed(db_env, qty=30, count=3)

        await _sell_piece(s, 75600.0, first=True)   # +5%

        row = _row(db_env, s.id)
        assert row.status == "exiting"
        assert row.realized_pnl_pct == pytest.approx(5.0)

    @pytest.mark.asyncio
    async def test_a_losing_split_is_written_negative(self, db_env):
        """★잃은 회를 0.00% 로 적지 않는다★"""
        s = _seed(db_env, qty=30, count=3)

        await _sell_piece(s, 68400.0, first=True)   # -5%
        await _sell_piece(s, 68400.0)
        await _sell_piece(s, 68400.0)

        row = _row(db_env, s.id)
        assert row.status == "exited"
        assert row.realized_pnl_pct == pytest.approx(-5.0)

    @pytest.mark.asyncio
    async def test_a_single_piece_split_is_unchanged(self, db_env):
        """★한 조각으로 끝나는 회는 종전과 같은 수다★ 가중평균이 그 값을 안 바꾼다."""
        s = _seed(db_env, qty=30, count=1)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=30, filled_price=75600.0))

        await eng._split_sell_tranche(s, broker, 75600.0, "take_profit", True)

        row = _row(db_env, s.id)
        assert row.status == "exited"
        assert row.realized_pnl_pct == pytest.approx(5.0)


class TestWhatItRefusesToWrite:
    @pytest.mark.asyncio
    async def test_a_row_that_started_splitting_before_the_column_is_left_alone(self, db_env):
        """★옛 행은 앞 조각을 못 세었다(§178)★ 남은 조각만으로 낸 율은 과장이다."""
        s = _seed(db_env, qty=10, count=3, done=2, exit_fill_qty=None)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=10, filled_price=76000.0))

        await eng._split_sell_tranche(s, broker, 76000.0, "take_profit", False)

        row = _row(db_env, s.id)
        assert row.status == "exited"
        assert (row.realized_pnl_pct or 0) == 0.0, (
            "앞 조각을 못 센 행에 남은 조각의 율을 적었다 — 과장이다"
        )
        # 값 자체(원액)는 종전 규약 그대로 적힌다.
        assert row.realized_pnl == pytest.approx((76000.0 - 72000.0) * 10)

    @pytest.mark.asyncio
    async def test_a_zero_quantity_piece_writes_no_rate(self, db_env):
        """★한 주도 안 판 조각에 «그 값에 팔았다면» 의 율을 적지 않는다(§178)★

        보유 0주로 분할이 마감되는 회. 종전에는 마지막 조각이라는 이유로
        현재가 기준 율이 그대로 적혔다 — 나간 주문이 한 건도 없는 회다.
        """
        s = _seed(db_env, qty=0, count=3, done=2, exit_fill_qty=0.0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=0, filled_price=0))

        await eng._split_sell_tranche(s, broker, 79200.0, "take_profit", False)

        row = _row(db_env, s.id)
        assert row.status == "exited"
        assert broker.sell.call_count == 0
        assert (row.realized_pnl_pct or 0) == 0.0, (
            "주문이 한 건도 안 나간 회에 +10% 를 적었다 — 가짜 성공이다"
        )


class TestBothBranchesShareOneRule:
    def test_the_blend_helper_is_the_only_copy(self):
        """★파수꾼★ 계단·분할이 각자 평균을 다시 짜면 두 화면이 다른 수를 적는다."""
        import inspect
        src = inspect.getsource(eng)
        assert src.count("_blend_exit_pct(") >= 3, "가중평균 호출부가 사라졌다"
        # 「마지막 조각의 체결가로 율을 적는」 옛 줄이 되살아나지 않았는지.
        assert "s.realized_pnl_pct = (fill_px - entry_px) / entry_px * 100" not in src
