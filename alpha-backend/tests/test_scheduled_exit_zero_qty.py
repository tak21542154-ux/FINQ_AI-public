# -*- coding: utf-8 -*-
"""보유가 0 인데 청산이 걸리면 **0주 매도 주문이 실제로 나가고 있었다.**

★고친 문제★
    `_execute_exit` 는 `qty = strategy.entry_fill_qty` 를 한 번도 **보지 않고**
    그대로 `broker.sell(sym, int(qty), …)` 로 보냈다. 0 이 들어오는 길은 둘이다:

      ① 고객이 증권사 앱에서 직접 전량 매도해 `entry_fill_qty` 가 0 이 된 뒤,
         익절선·손절선·종가매도가 걸린 경우
      ② 자동보유선 부분매도가 1주에 못 미쳐 `_execute_auto_hold_scale` 이
         「남은 전량 청산」으로 `_execute_exit(reason="auto_hold_final")` 를
         부르는데, 그 남은 전량이 0 인 경우

    증권사는 0주 주문을 **수량 오류로 거절**한다. 그 거절이 둘을 망친다:
      · 카드에 증권사 원문이 붙어 「증권사가 거절했습니다」로 읽힌다 — 0 을 만든
        것은 우리 쪽 계산인데 고객이 증권사에 헛되이 문의한다(§178).
      · `_record_order_failure` 가 연속실패를 세어 **3회에 서킷브레이커가 전략을
        영구 정지**시킨다(자동 재개 없음). 형제 갈래(`_execute_auto_hold_scale`)는
        이미 「거부 3회 → 오해성 서킷브레이커」를 막아 두었는데 이 자리만 비어 있었다.

    → 주문을 내지 않고 왜 0 인지만 적는다. 절반매도·분할매도의 수량 0 갈래와
      **같은 규칙**으로, 증권사 원문은 붙이지 않는다.

★막을 수 있는 주문을 막지 않는다★ `qty > 0` 이면 한 글자도 안 달라진다는 것을
아래 회귀 테스트가 못박는다 — 실제 청산이 이 문으로 사라지면 그게 더 나쁘다.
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
    """브로커 OrderResult 흉내 — `_order_ok` 는 `success`, `_result_message` 는 `message`."""

    def __init__(self, message="", success=True, order_no=None):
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
    monkeypatch.setattr(eng, "_audit_real_order", MagicMock())
    monkeypatch.setattr(eng, "_trade_log", MagicMock())
    yield Session
    engine.dispose()


def _seed(Session, *, qty, asset_class="stock"):
    db = Session()
    try:
        u = m.User(username=f"exzq_{qty}_{asset_class}", email=f"exzq{qty}{asset_class}@t.com",
                   hashed_password="x", is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        s = m.ScheduledStrategy(
            user_id=u.id, instance_id=1, asset_class=asset_class,
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="market",
            entry_size_type="shares", entry_size_value=10,
            take_profit_pct=2.0, stop_loss_pct=5.0, use_market_exit=True,
            status="entered", entry_fill_qty=qty, entry_fill_price=70000.0,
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


def _open_the_gates(monkeypatch, reserve=MagicMock(return_value=1)):
    """멱등 예약·미확정 대사 같은 앞단 문은 연다 — 재는 것은 «수량 0» 갈래다."""
    monkeypatch.setattr(eng, "_unsettled_exit_boundary", lambda *a, **k: None)
    monkeypatch.setattr(eng, "_reserve_or_skip", reserve)
    monkeypatch.setattr(eng, "_finalize_execution", MagicMock())


class TestZeroQtyExitSendsNoOrder:
    @pytest.mark.asyncio
    async def test_no_sell_order_leaves_the_engine(self, db_env, monkeypatch):
        """★한 건도 안 나간다★ 0주 주문은 거절당해 서킷브레이커를 오발동시킨다."""
        s = _seed(db_env, qty=0)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("주문수량이 올바르지 않습니다", success=False))

        ok = await eng._execute_exit(s, broker, 71400.0, "take_profit")

        assert ok is False
        broker.sell.assert_not_called()

    @pytest.mark.asyncio
    async def test_no_execution_row_is_reserved(self, db_env, monkeypatch):
        """원장에 0주 SELL 예약을 남기지 않는다 — 대사가 쫓을 주문이 아니다."""
        s = _seed(db_env, qty=0)
        reserve = MagicMock(return_value=1)
        _open_the_gates(monkeypatch, reserve=reserve)

        await eng._execute_exit(s, MagicMock(), 71400.0, "stop_loss")

        reserve.assert_not_called()

    @pytest.mark.asyncio
    async def test_none_qty_does_not_explode(self, db_env, monkeypatch):
        """`entry_fill_qty` 가 None 이면 종전 코드는 `int(None)` 으로 터졌다."""
        s = _seed(db_env, qty=None)
        _open_the_gates(monkeypatch)
        broker = MagicMock()

        ok = await eng._execute_exit(s, broker, 71400.0, "close_time")

        assert ok is False
        broker.sell.assert_not_called()


class TestTheCardSaysWhy:
    @pytest.mark.asyncio
    async def test_card_stops_showing_the_stale_note(self, db_env, monkeypatch):
        s = _seed(db_env, qty=0)
        _open_the_gates(monkeypatch)

        await eng._execute_exit(s, MagicMock(), 71400.0, "take_profit")

        note = _row(db_env, s.id).last_check_note
        assert note != "조건 감시 중", "청산이 안 나갔는데 카드는 예전 문장 그대로였다"
        assert "보유 수량이 0" in note
        assert "주문은 한 건도 나가지 않았습니다" in note

    @pytest.mark.asyncio
    async def test_which_exit_was_held_is_named(self, db_env, monkeypatch):
        """손절이 보류된 것과 익절이 보류된 것은 고객에게 급함이 다르다."""
        s = _seed(db_env, qty=0)
        _open_the_gates(monkeypatch)

        await eng._execute_exit(s, MagicMock(), 66000.0, "stop_loss")

        assert "손절" in _row(db_env, s.id).last_check_note

    @pytest.mark.asyncio
    async def test_broker_is_not_blamed(self, db_env, monkeypatch):
        """★증권사 탓으로 적지 않는다★ 여기는 증권사에게 물어보기도 «전» 이다."""
        s = _seed(db_env, qty=0)
        _open_the_gates(monkeypatch)
        # 지난 사이클의 증권사 원문이 남아 있어도 새지 않아야 한다.
        setattr(s, "_order_fail_note", "증권사 원문: 잔고가 부족합니다")

        await eng._execute_exit(s, MagicMock(), 71400.0, "take_profit")

        note = _row(db_env, s.id).last_check_note
        assert "잔고가 부족합니다" not in note
        assert "증권사" not in note

    @pytest.mark.asyncio
    async def test_note_fits_the_200_char_column(self, db_env, monkeypatch):
        s = _seed(db_env, qty=0)
        _open_the_gates(monkeypatch)

        await eng._execute_exit(s, MagicMock(), 71400.0, "auto_hold_final")

        assert len(_row(db_env, s.id).last_check_note) <= 200


class TestStateIsUntouched:
    @pytest.mark.asyncio
    async def test_status_and_qty_do_not_move(self, db_env, monkeypatch):
        """★이 전략을 끝내야 하는지는 아직 안 쟀다★ 여기서 단정하지 않는다."""
        s = _seed(db_env, qty=0)
        _open_the_gates(monkeypatch)

        await eng._execute_exit(s, MagicMock(), 71400.0, "take_profit")

        row = _row(db_env, s.id)
        assert row.status == "entered"
        assert (row.entry_fill_qty or 0) == 0
        assert not row.exit_reason, "청산하지도 않았는데 청산 사유가 박혔다"
        assert row.exit_filled_at is None

    @pytest.mark.asyncio
    async def test_no_fake_success_in_the_real_order_ledger(self, db_env, monkeypatch):
        """§178 — 주문이 안 나갔으니 실주문 원장·체결알림에 아무것도 안 적는다."""
        s = _seed(db_env, qty=0)
        _open_the_gates(monkeypatch)

        await eng._execute_exit(s, MagicMock(), 71400.0, "take_profit")

        eng._audit_real_order.assert_not_called()
        eng._trade_log.assert_not_called()
        eng._notify.assert_not_awaited()


class TestRealExitsStillGoOut:
    """★막을 수 있는 주문을 막지 않는다★ 이게 깨지면 고객 손절이 사라진다."""

    @pytest.mark.asyncio
    async def test_stock_exit_with_qty_is_unchanged(self, db_env, monkeypatch):
        s = _seed(db_env, qty=10)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("정상처리", success=True, order_no="A1"))

        ok = await eng._execute_exit(s, broker, 71400.0, "take_profit")

        assert ok is True
        broker.sell.assert_called_once()
        assert broker.sell.call_args[0][1] == 10

    @pytest.mark.asyncio
    async def test_crypto_dust_below_one_still_goes_out(self, db_env, monkeypatch):
        """코인은 1 미만도 실수량이다 — 0.5개를 «0주» 취급하면 청산이 사라진다."""
        s = _seed(db_env, qty=0.5, asset_class="crypto")
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell_market = MagicMock(return_value=_Res("ok", success=True, order_no="B2"))

        ok = await eng._execute_exit(s, broker, 71400.0, "stop_loss")

        assert ok is True
        broker.sell_market.assert_called_once()
        assert broker.sell_market.call_args[0][1] == 0.5
