# -*- coding: utf-8 -*-
"""청산 줄이 «몇 주를 팔았는지» 를 적는가 (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴ᵇ³ᵃ¹).

★고친 문제★
    체결 목록 라우트(`api/routes/instances.py`)는 청산 행의 수량을
    `entry_fill_qty`(=**남은 보유**)로 적었다. 전량청산은 그 값이 그대로
    남아 맞았지만, **분할매도·계단매도**는 조각마다 그 칸을 깎아 내려
    청산이 끝난 순간 0 이다 — 화면은 앞 회차(`e5d4a432d`)부터 0 을
    「—」 로 적으므로, 고객은 **몇 주가 팔렸는지 영영 못 본다.**

    엔진은 그 수량을 조각마다 손에 쥐고 있었다(`sell_qty`). 담을 칸이
    없었을 뿐이다 → `ScheduledStrategy.exit_fill_qty` 를 두고 세 갈래
    (전량청산·분할매도·계단매도)가 모두 «이 회에 판 수량» 을 적는다.

여기서 못질하는 계약:
  · 분할·계단은 **조각마다 더한다** (마지막 조각만 적으면 1/N 만 팔린 것처럼 보인다)
  · 전량청산도 같은 칸을 채운다 (세 갈래가 한 규약)
  · 옛 행은 `NULL` 이고 라우트는 **종전 규약(진입 수량)** 그대로 적는다 —
    없는 값을 0 으로 지어내지 않는다(§178)
  · 반복매매 재무장은 이 칸을 **비운다** (다음 사이클이 지난 회 위에 더하면 거짓)
"""

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
import app.models.models as m
import app.engine.scheduled_strategy_engine as eng
from app.api.routes.instances import get_recent_fills
from app.models.models import TradingInstance as TradingInstanceModel


class _Res:
    """브로커 OrderResult 흉내. `filled_qty`·`filled_price` 가 있으면 «확정»."""

    def __init__(self, success=True, order_no="A1", filled_qty=0, filled_price=0):
        self.message = "정상처리"
        self.success = success
        self.order_no = order_no
        self.filled_qty = filled_qty
        self.filled_price = filled_price


def _base_env(monkeypatch):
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
    return engine, Session


@pytest.fixture
def db_env(monkeypatch):
    """재무장은 가려 둔 환경 — 청산 한 회만 재는 시험들이 쓴다."""
    engine, Session = _base_env(monkeypatch)
    monkeypatch.setattr(eng, "_maybe_recurse", AsyncMock())
    yield Session
    engine.dispose()


@pytest.fixture
def db_env_recurse(monkeypatch):
    """★재무장을 진짜로 돌린다★ 그 자리가 이 칸을 비우는지 보는 시험이 쓴다."""
    engine, Session = _base_env(monkeypatch)
    yield Session
    engine.dispose()


def _seed(Session, **over):
    db = Session()
    try:
        u = m.User(username="exq_user", email="exq@t.com", hashed_password="x",
                   is_active=True, is_admin=False)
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


# ── 엔진: 세 갈래가 모두 «판 수량» 을 적는다 ────────────────────────────────

class TestEngineRecordsWhatWasSold:
    @pytest.mark.asyncio
    async def test_full_exit_records_the_sold_qty(self, db_env):
        s = _seed(db_env)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=40, filled_price=74000.0))

        ok = await eng._execute_exit(s, broker, 74000.0, "take_profit")

        assert ok is True
        assert _row(db_env, s.id).exit_fill_qty == pytest.approx(40)

    @pytest.mark.asyncio
    async def test_ladder_adds_up_every_step(self, db_env):
        """★조각마다 더한다★ 40주를 50%씩 두 계단으로 팔면 합이 40 이어야 한다."""
        s = _seed(db_env, auto_hold_enabled=True, auto_hold_level=1,
                  auto_hold_scale_pct=50.0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=20, filled_price=74000.0))

        await eng._execute_auto_hold_scale(s, broker, 74000.0, 1)
        first = _row(db_env, s.id)
        assert first.exit_fill_qty == pytest.approx(20)
        assert first.entry_fill_qty == pytest.approx(20)   # 보유는 깎였다
        assert first.status != "exited"

        # 둘째 계단이 남은 20주를 전부 가져간다(잔량 소진 = 계단 종료).
        s.auto_hold_scale_pct = 100.0
        broker.sell = MagicMock(return_value=_Res(filled_qty=20, filled_price=76000.0))
        await eng._execute_auto_hold_scale(s, broker, 76000.0, 2)

        last = _row(db_env, s.id)
        assert last.status == "exited"
        assert last.entry_fill_qty == 0, "보유는 소진됐다"
        assert last.exit_fill_qty == pytest.approx(40), (
            "마지막 조각(20)만 적혔다 — 고객은 40주를 팔았는데 화면엔 20주로 뜬다"
        )

    @pytest.mark.asyncio
    async def test_split_sell_adds_up_every_tranche(self, db_env):
        s = _seed(db_env, split_sell_count=2, split_sell_done=0,
                  split_sell_interval_sec=0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=20, filled_price=74000.0))

        await eng._split_sell_tranche(s, broker, 74000.0, "take_profit", True)
        first = _row(db_env, s.id)
        assert first.exit_fill_qty == pytest.approx(20)
        assert first.status == "exiting"

        await eng._split_sell_tranche(s, broker, 74000.0, "take_profit", False)

        last = _row(db_env, s.id)
        assert last.status == "exited"
        assert last.exit_fill_qty == pytest.approx(40)

    @pytest.mark.asyncio
    async def test_unfinished_ladder_does_not_claim_an_exit(self, db_env):
        """★아직 안 끝난 계단은 청산이 아니다★ 칸은 차도 청산 행 조건은 안 선다."""
        s = _seed(db_env, auto_hold_enabled=True, auto_hold_level=1,
                  auto_hold_scale_pct=30.0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=12, filled_price=74000.0))

        await eng._execute_auto_hold_scale(s, broker, 74000.0, 1)

        row = _row(db_env, s.id)
        assert row.exit_filled_at is None
        assert (row.exit_fill_price or 0) == 0

    @pytest.mark.asyncio
    async def test_rearm_clears_the_column(self, db_env_recurse):
        """★사이클마다 비운다★ 안 비우면 다음 회가 지난 회 위에 더한다."""
        s = _seed(db_env_recurse, recursive=True, status="exited",
                  exit_fill_qty=40.0, exit_fill_price=74000.0,
                  exit_filled_at=datetime.now(timezone.utc))

        await eng._maybe_recurse(s, 74000.0)

        row = _row(db_env_recurse, s.id)
        assert row.status == "pending_entry"
        assert row.exit_fill_qty is None, "재무장했는데 지난 회의 판 수량이 남아 있다"


# ── 라우트: 옛 행은 한 글자도 안 바뀐다 ─────────────────────────────────────

def _inst(id_, name, is_mock):
    i = MagicMock()
    i.id, i.name, i.is_mock = id_, name, is_mock
    return i


def _exited(id_, when, *, entry_qty, exit_qty):
    s = MagicMock()
    s.id = id_
    s.instance_id = 3
    s.symbol = "005930"
    s.symbol_name = "삼성전자"
    s.asset_class = "stock"
    s.entry_filled_at = None
    s.entry_fill_qty = entry_qty
    s.entry_fill_price = 70000
    s.exit_filled_at = when
    s.exit_fill_price = 74000
    s.exit_fill_qty = exit_qty
    return s


def _call(strategies):
    def query(model):
        q = MagicMock()
        if model is TradingInstanceModel:
            q.filter.return_value.all.return_value = [_inst(3, "메인", False)]
        else:
            q.filter.return_value.order_by.return_value.limit.return_value.all.return_value = strategies
        return q

    db = MagicMock()
    db.query.side_effect = query
    user = MagicMock()
    user.id = 1
    return get_recent_fills(current_user=user, db=db)


NOW = datetime.now(timezone.utc) - timedelta(minutes=1)


class TestRouteUsesTheMeasuredQty:
    def test_stepped_exit_now_shows_the_sold_qty(self):
        """★이 자리를 고친 이유★ 보유는 0 인데 판 수량은 40 이다."""
        out = _call([_exited(11, NOW, entry_qty=0, exit_qty=40)])
        row = [f for f in out["fills"] if f["fill_id"] == "exit-11"][0]
        assert row["qty"] == pytest.approx(40)

    def test_old_rows_keep_the_old_contract(self):
        """★옛 행은 NULL 이다★ 종전대로 진입 수량을 적는다 — 0 으로 뒤집지 않는다."""
        out = _call([_exited(12, NOW, entry_qty=10, exit_qty=None)])
        row = [f for f in out["fills"] if f["fill_id"] == "exit-12"][0]
        assert row["qty"] == pytest.approx(10)

    def test_zero_measured_is_not_replaced_by_the_holding(self):
        """0 을 «못 잰 것» 으로 읽어 진입 수량으로 메우면 없는 수가 나간다."""
        out = _call([_exited(13, NOW, entry_qty=10, exit_qty=0)])
        row = [f for f in out["fills"] if f["fill_id"] == "exit-13"][0]
        assert row["qty"] == pytest.approx(0)
