# -*- coding: utf-8 -*-
"""조각을 판 뒤 걸린 전량청산이 «앞 조각» 을 지우지 않는가
(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴ᵇ³ᵃ²ᵅ¹).

★고친 문제★
    `_execute_exit` 는 `s.realized_pnl = pnl` · `s.exit_fill_qty = float(qty)` 로
    **덮어썼다.** 그 `pnl`·`qty` 는 그때 «남은 수량» 몫뿐이다. 계단(auto_hold)이나
    분할매도(split_sell)가 몇 조각을 판 뒤 손절·만료로 남은 전량이 이 함수로
    내려오면, 앞 조각에서 번 돈과 판 수량이 행에서 통째로 지워졌다 —
    40주 중 20주를 먼저 팔아 +80,000원을 번 매매가 손절로 끝나면 카드·거래내역·
    통계 평균에 그 80,000원이 **아예 없던 일**이 된다.

    두 조각 갈래는 이미 «더하기» 규약이다(`realized_pnl` 누적 ·
    `exit_fill_qty` 누적 · 율은 `_blend_exit_pct` 한 벌). 전량청산도 **같은
    규약**을 쓰게 했다.

여기서 못질하는 계약:
  · 조각을 밟은 뒤의 전량청산은 **더한다** (원액·판 수량·율 셋 다)
  · 율은 세 갈래가 **한 벌**(`_blend_exit_pct`)이고, 그 값은
    `realized_pnl / (진입가 × 판 수량 합)` 과 같다
  · 조각을 한 번도 안 밟은 회는 **한 글자도 안 달라진다**(덮어쓰기 그대로)
  · 앞 조각을 못 센 옛 행(`exit_fill_qty` NULL)은 율을 지어내지 않는다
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
        u = m.User(username="tranche_user", email="tranche@t.com", hashed_password="x",
                   is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        fields = dict(
            user_id=u.id, instance_id=1, asset_class="stock",
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="market",
            entry_size_type="shares", entry_size_value=40,
            take_profit_pct=5.0, stop_loss_pct=5.0, use_market_exit=True,
            status="exiting", entry_fill_qty=40, entry_fill_price=70000.0,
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


class TestLadderThenFullExit:
    """계단 한 조각을 판 뒤 손절이 걸린 회."""

    @pytest.mark.asyncio
    async def test_prior_step_profit_survives(self, db_env):
        s = _seed(db_env, auto_hold_enabled=True, auto_hold_level=0,
                  auto_hold_scale_pct=50.0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=20, filled_price=74000.0))

        await eng._execute_auto_hold_scale(s, broker, 74000.0, 1)
        mid = _row(db_env, s.id)
        assert mid.realized_pnl == pytest.approx(80000)   # (74,000-70,000)×20
        assert mid.exit_fill_qty == pytest.approx(20)

        # 폴링이 행을 다시 읽어 남은 보유로 전량청산을 내리는 자리.
        s.entry_fill_qty = 20
        s.auto_hold_level = mid.auto_hold_level
        broker.sell = MagicMock(return_value=_Res(filled_qty=20, filled_price=68000.0))
        ok = await eng._execute_exit(s, broker, 68000.0, "stop_loss")

        assert ok is True
        row = _row(db_env, s.id)
        assert row.status == "exited"
        assert row.realized_pnl == pytest.approx(40000), (
            "앞 계단에서 번 +80,000원이 지워지고 마지막 몫(-40,000원)만 남았다"
        )
        assert row.exit_fill_qty == pytest.approx(40), "판 수량도 20주로 지워졌다"

    @pytest.mark.asyncio
    async def test_rate_matches_the_money(self, db_env):
        """★율은 원액과 같은 말을 해야 한다★ = realized_pnl/(진입가×판 수량)."""
        s = _seed(db_env, auto_hold_enabled=True, auto_hold_level=0,
                  auto_hold_scale_pct=50.0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=20, filled_price=74000.0))
        await eng._execute_auto_hold_scale(s, broker, 74000.0, 1)

        s.entry_fill_qty = 20
        s.auto_hold_level = _row(db_env, s.id).auto_hold_level
        broker.sell = MagicMock(return_value=_Res(filled_qty=20, filled_price=68000.0))
        await eng._execute_exit(s, broker, 68000.0, "stop_loss")

        row = _row(db_env, s.id)
        expected = row.realized_pnl / (70000.0 * row.exit_fill_qty) * 100
        assert row.realized_pnl_pct == pytest.approx(expected)
        assert row.realized_pnl_pct == pytest.approx(1.42857, abs=1e-4)


class TestSplitSellThenFullExit:
    """분할매도 한 조각을 판 뒤 만료가 걸린 회 — 같은 규약이다."""

    @pytest.mark.asyncio
    async def test_prior_tranche_survives(self, db_env):
        s = _seed(db_env, split_sell_count=2, split_sell_done=0,
                  split_sell_interval_sec=0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=20, filled_price=74000.0))
        await eng._split_sell_tranche(s, broker, 74000.0, "take_profit", True)
        mid = _row(db_env, s.id)
        assert mid.realized_pnl == pytest.approx(80000)

        s.entry_fill_qty = 20
        s.split_sell_done = mid.split_sell_done
        broker.sell = MagicMock(return_value=_Res(filled_qty=20, filled_price=68000.0))
        await eng._execute_exit(s, broker, 68000.0, "expired")

        row = _row(db_env, s.id)
        assert row.realized_pnl == pytest.approx(40000)
        assert row.exit_fill_qty == pytest.approx(40)
        assert row.exit_reason == "expired"


class TestPlainFullExitIsUnchanged:
    """★조각을 안 밟은 회는 한 글자도 안 달라진다★"""

    @pytest.mark.asyncio
    async def test_overwrites_as_before(self, db_env):
        s = _seed(db_env, realized_pnl=999999.0, realized_pnl_pct=77.0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=40, filled_price=74000.0))

        await eng._execute_exit(s, broker, 74000.0, "take_profit")

        row = _row(db_env, s.id)
        assert row.realized_pnl == pytest.approx(160000)   # (74,000-70,000)×40
        assert row.realized_pnl_pct == pytest.approx(5.714285, abs=1e-5)
        assert row.exit_fill_qty == pytest.approx(40)


class TestStraddledRowDoesNotInventARate:
    """앞 조각을 못 센 옛 행 — 원액은 쌓되 율은 지어내지 않는다."""

    @pytest.mark.asyncio
    async def test_old_row_keeps_piece_rate(self, db_env):
        # `exit_fill_qty` 칸이 생기기 전에 이미 계단을 밟던 행: NULL 인데 단계는 1.
        s = _seed(db_env, entry_fill_qty=20, auto_hold_enabled=True,
                  auto_hold_level=1, exit_fill_qty=None, realized_pnl=80000.0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=20, filled_price=68000.0))

        await eng._execute_exit(s, broker, 68000.0, "stop_loss")

        row = _row(db_env, s.id)
        assert row.realized_pnl == pytest.approx(40000), "행에 이미 있던 원액은 쌓인다"
        assert row.realized_pnl_pct == pytest.approx(-2.857142, abs=1e-5), (
            "앞 조각의 판 수량을 모르므로 이 조각의 율을 그대로 적는다"
        )
        assert row.exit_fill_qty == pytest.approx(20), "못 센 앞 조각을 0 으로 지어내지 않는다"


class TestAllThreeBranchesShareOneRule:
    """세 갈래가 «같은 한 벌» 을 쓰는지 — 따로 두면 화면마다 다른 수를 적는다."""

    def test_full_exit_uses_the_shared_blender(self):
        import inspect
        src = inspect.getsource(eng._execute_exit)
        assert "_blend_exit_pct" in src, (
            "전량청산이 제 손으로 율을 계산하면 조각 갈래와 갈라진다"
        )
