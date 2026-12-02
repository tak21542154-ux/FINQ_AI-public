# -*- coding: utf-8 -*-
"""절반이 0주인 전략은 익절·손절까지 «같이» 멈춰 있었다.

★고친 문제★
    매도 평가 순서는 ②절반매도 → ③청산(TP/SL) 인데, ②가 결과를 보지 않고
    `return` 했다. `half_sold` 는 절반매도가 **성공해야만** True 가 되므로,
    1주만 들고 절반매도를 걸어 둔 고객의 전략은 매 사이클 ② 가지로 들어갔다
    나오며 ③ 이 **한 번도 평가되지 않았다** — 손절선을 지나도 안 팔렸다.

    그렇다고 False 를 전부 통과시키면 안 된다. 거절·예외·접수불명·멱등 스킵도
    같은 False 라서, 통과시키면 **절반매도가 거절된 바로 뒤에 전량 청산이
    나간다.** 그래서 「주문을 한 건도 내지 않았고 앞으로도 낼 수 없는」 수량 0
    갈래 하나만 `_half_sell_qty_zero` 로 갈라 통과시킨다.

    보유 자체가 0 인 경우는 통과시키지 않는다 — 팔 것이 없는데 내려보내면
    수량 0 짜리 청산 주문을 내게 된다.
"""

import inspect
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
import app.models.models as m
import app.engine.scheduled_strategy_engine as eng


class _Res:
    def __init__(self, message="", success=False, order_no=None):
        self.message = message
        self.success = success
        self.order_no = order_no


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
    yield Session
    engine.dispose()


def _seed(Session, *, asset_class="stock", qty=40):
    db = Session()
    try:
        u = m.User(username="hsbe_user", email="hsbe@t.com", hashed_password="x",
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
            half_sell_pct=2.0, half_sold=False,
            status="exiting", entry_fill_qty=qty, entry_fill_price=70000.0,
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


def _open_the_gates(monkeypatch):
    monkeypatch.setattr(eng, "_reserve_or_skip", lambda *a, **k: 1)
    monkeypatch.setattr(eng, "_finalize_execution", MagicMock())


def _flag(s):
    return getattr(s, "_half_sell_qty_zero", False)


class TestOnlyTheQtyZeroBranchIsLetThrough:
    """★돈이 오가는 갈래를 가른다★ 통과해도 되는 것은 «주문을 못 내는» 하나뿐이다."""

    @pytest.mark.asyncio
    async def test_one_share_holding_is_let_through(self, db_env, monkeypatch):
        """1주 보유 → 절반이 0주 → 영영 못 나간다 → 익절·손절은 평가돼야 한다."""
        s = _seed(db_env, qty=1)
        _open_the_gates(monkeypatch)
        broker = MagicMock()

        ok = await eng._execute_half_sell(s, broker, 71400.0)

        assert ok is False
        broker.sell.assert_not_called()
        assert _flag(s) is True, "절반이 0주인데 익절·손절이 여전히 막혀 있다"

    @pytest.mark.asyncio
    async def test_nothing_held_is_not_let_through(self, db_env, monkeypatch):
        """★보유 0 은 통과시키지 않는다★ 팔 것이 없는데 내려보내면 0주 청산이 나간다."""
        s = _seed(db_env, qty=0)
        _open_the_gates(monkeypatch)

        await eng._execute_half_sell(s, MagicMock(), 71400.0)

        assert _flag(s) is False, "보유가 0 인데 전량 청산 쪽으로 내려보냈다"

    @pytest.mark.asyncio
    async def test_rejected_order_is_not_let_through(self, db_env, monkeypatch):
        """★거절 직후 전량 청산 금지★ 절반이 거절됐다고 전부 파는 일은 없어야 한다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("주문가능수량이 부족합니다"))

        await eng._execute_half_sell(s, broker, 71400.0)

        assert _flag(s) is False, "거절된 절반매도가 전량 청산 쪽으로 내려갔다"

    @pytest.mark.asyncio
    async def test_ambiguous_disconnect_is_not_let_through(self, db_env, monkeypatch):
        """★접수 여부 불명은 더 위험하다★ 접수됐을 수도 있는데 전량까지 팔면 이중 매도다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        monkeypatch.setattr(eng, "_is_disconnect_result", lambda res: True)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("timeout"))

        await eng._execute_half_sell(s, broker, 71400.0)

        assert _flag(s) is False, "접수 불명인데 전량 청산 쪽으로 내려갔다"

    @pytest.mark.asyncio
    async def test_idempotent_skip_is_not_let_through(self, db_env, monkeypatch):
        """★멱등 스킵은 «이미 낸» 주문이다★ 통과시키면 같은 포지션을 두 번 판다."""
        s = _seed(db_env)
        monkeypatch.setattr(eng, "_reserve_or_skip", lambda *a, **k: None)
        monkeypatch.setattr(eng, "_finalize_execution", MagicMock())

        await eng._execute_half_sell(s, MagicMock(), 71400.0)

        assert _flag(s) is False, "멱등으로 스킵된 절반매도가 전량 청산 쪽으로 내려갔다"

    @pytest.mark.asyncio
    async def test_unsupported_asset_class_is_not_let_through(self, db_env, monkeypatch):
        """예약 매도 경로가 없는 계좌는 청산 경로도 같은 자리에서 막힌다 — 통과 금지."""
        s = _seed(db_env, asset_class="kr_options")
        _open_the_gates(monkeypatch)

        await eng._execute_half_sell(s, MagicMock(), 71400.0)

        assert _flag(s) is False, "매도 경로가 없는 계좌가 전량 청산 쪽으로 내려갔다"

    @pytest.mark.asyncio
    async def test_success_is_not_let_through(self, db_env, monkeypatch):
        """★팔린 뒤 바로 전량 청산 금지★ 성공은 당연히 통과시키지 않는다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("체결", success=True))

        await eng._execute_half_sell(s, broker, 71400.0)

        assert _flag(s) is False, "절반매도가 성공했는데 전량 청산 쪽으로 내려갔다"

    @pytest.mark.asyncio
    async def test_stale_flag_from_last_cycle_does_not_leak(self, db_env, monkeypatch):
        """★지난 사이클 값이 남으면 거절 뒤에 전량 청산이 나간다★ 먼저 지워야 한다."""
        s = _seed(db_env)
        setattr(s, "_half_sell_qty_zero", True)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("거래정지 종목입니다"))

        await eng._execute_half_sell(s, broker, 71400.0)

        assert _flag(s) is False, "지난 사이클의 «수량 0» 이 이번 거절에 그대로 붙었다"


class TestTheCallerActuallyUsesIt:
    """★함수만 맞고 호출부가 빠지면 고객에게는 아무것도 달라지지 않는다★"""

    def test_caller_gates_its_return_on_the_flag(self):
        src = inspect.getsource(eng._evaluate_one)
        assert "_half_sell_qty_zero" in src, \
            "호출부가 수량 0 갈래를 통과시키지 않는다 — 익절·손절이 여전히 막혀 있다"
        head = src.split("await _execute_half_sell(")[1].split("# 3)")[0]
        assert "_half_sell_qty_zero" in head, \
            "절반매도 직후가 아니라 엉뚱한 자리에서 본다"
        returns = [ln for ln in head.splitlines() if ln.strip() == "return"]
        assert len(returns) == 1, \
            f"무조건 return 하는 줄이 남아 있거나 갈래가 늘었다: {returns}"


class TestTheCardStillSaysWhy:
    """통과시키더라도 «왜 절반이 안 팔렸는지» 는 그대로 적혀야 한다."""

    @pytest.mark.asyncio
    async def test_note_says_half_is_held_but_tp_sl_still_watched(self, db_env, monkeypatch):
        s = _seed(db_env, qty=1)
        _open_the_gates(monkeypatch)

        await eng._execute_half_sell(s, MagicMock(), 71400.0)

        db = db_env()
        try:
            note = db.query(m.ScheduledStrategy).filter(
                m.ScheduledStrategy.id == s.id).first().last_check_note
        finally:
            db.close()
        assert "1주에 못 미쳐" in note, f"왜 0주인지가 없다: {note}"
        assert "익절" in note and "손절" in note, \
            f"익절·손절은 계속 본다는 사실이 없다: {note}"
        assert len(note) <= 200, f"카드 상한 200자를 넘었다({len(note)}자): {note}"
