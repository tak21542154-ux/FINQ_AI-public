# -*- coding: utf-8 -*-
"""절반매도가 막히면 화면이 **그것을 말해야** 한다.

★고친 문제★
    앞 회차들이 전량 청산(`_execute_exit`)과 분할 매도(`_split_sell_tranche`)의
    실패 갈래를 카드에 닿게 했다. 그런데 **절반매도**(`_execute_half_sell`)는
    자기 주문을 따로 내고 따로 실패하는데 `_record_check` 가 **0건**이었다 —
    거절·예외·접수불명·미지원 네 갈래 전부가 조용히 `return False` 했고,
    호출부도 돌려받은 False 를 그냥 버리고 `return` 했다.

    절반매도는 **한 번만 나가는 주문**이다(`half_sold` 가 True 가 되면 끝).
    그 한 번이 막히면 `half_sold` 는 False 로 남아 다음 사이클에 또 시도하지만,
    고객 화면에는 직전 점검의 예전 문장이 그대로 남는다. 고객은 목표 수익률에
    닿은 것을 보면서도 「절반이 왜 안 팔렸는지」 를 한 글자도 못 본 채,
    손으로 팔 기회까지 놓친다.

    → 네 갈래 모두 `_record_check` 로 사유를 남긴다. 증권사 원문은 앞 회차들과
      **같은 헬퍼**(`_set_order_fail_note`·`_order_fail_suffix`)로 가공 없이
      붙이고(§178), 접수 여부가 불명일 때는 «거절» 이라고 단정하지 않는다
      (같은 절반을 손으로 또 팔면 이중 매도가 된다).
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


def _seed(Session, *, asset_class="stock"):
    db = Session()
    try:
        u = m.User(username="hsfn_user", email="hsfn@t.com", hashed_password="x",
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
            status="exiting", entry_fill_qty=40, entry_fill_price=70000.0,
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


def _note(Session, sid):
    db = Session()
    try:
        row = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == sid).first()
        return row.last_check_note
    finally:
        db.close()


def _open_the_gates(monkeypatch):
    """멱등 예약 같은 앞단 문은 연다 — 재는 것은 «주문이 나간 뒤»다."""
    monkeypatch.setattr(eng, "_reserve_or_skip", lambda *a, **k: 1)
    monkeypatch.setattr(eng, "_finalize_execution", MagicMock())


class TestHalfSellFailureReachesTheCard:
    @pytest.mark.asyncio
    async def test_rejected_half_sell_says_what_and_why(self, db_env, monkeypatch):
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("주문가능수량이 부족합니다"))

        ok = await eng._execute_half_sell(s, broker, 71400.0)

        assert ok is False
        note = _note(db_env, s.id)
        assert note != "조건 감시 중", "절반매도가 막혔는데 카드는 예전 문장 그대로였다"
        assert "절반매도" in note, f"무슨 주문이 막혔는지가 없다: {note}"
        assert "보유분을 그대로 들고 있습니다" in note
        assert "주문가능수량이 부족합니다" in note, "증권사 원문이 가공·누락 없이 붙어야 한다"

    @pytest.mark.asyncio
    async def test_rejected_half_sell_does_not_mark_it_sold(self, db_env, monkeypatch):
        """★거짓 진행 금지(§178)★ 안 팔린 절반을 팔린 것으로 적으면 다시는 안 나간다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("거래정지 종목입니다"))

        await eng._execute_half_sell(s, broker, 71400.0)

        db = db_env()
        try:
            row = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == s.id).first()
            assert not row.half_sold
            assert row.entry_fill_qty == 40
        finally:
            db.close()
        assert "거래정지 종목입니다" in _note(db_env, s.id)

    @pytest.mark.asyncio
    async def test_exception_during_half_sell_is_not_silence(self, db_env, monkeypatch):
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(side_effect=RuntimeError("토큰이 만료됐습니다"))

        await eng._execute_half_sell(s, broker, 71400.0)

        note = _note(db_env, s.id)
        assert "토큰이 만료됐습니다" in note
        assert "보유분을 그대로 들고 있습니다" in note

    @pytest.mark.asyncio
    async def test_disconnect_is_not_called_a_rejection(self, db_env, monkeypatch):
        """★단정 금지★ 응답을 못 받았을 뿐 접수됐을 수도 있다 — 손으로 또 팔면 이중 매도다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        monkeypatch.setattr(eng, "_is_disconnect_result", lambda res: True)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("connection reset"))

        await eng._execute_half_sell(s, broker, 71400.0)

        note = _note(db_env, s.id)
        assert "접수 여부를 확인 중" in note
        assert "거절" not in note
        assert "다시 내지 않습니다" in note

    @pytest.mark.asyncio
    async def test_unsupported_asset_class_says_why(self, db_env, monkeypatch):
        """조용히 return 하면 고객은 전략이 죽은 줄 안다(§178)."""
        s = _seed(db_env, asset_class="no_such_class")
        _open_the_gates(monkeypatch)

        await eng._execute_half_sell(s, MagicMock(), 71400.0)

        note = _note(db_env, s.id)
        assert "보낼 수 없습니다" in note
        assert "no_such_class" in note
        assert "보유분은 그대로 있습니다" in note

    @pytest.mark.asyncio
    async def test_successful_half_sell_does_not_leave_a_failure_note(self, db_env, monkeypatch):
        """★성공을 실패처럼 적지 않는다★ 팔린 절반에 거절 문장이 남으면 안 된다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("정상처리", success=True, order_no="A1"))

        ok = await eng._execute_half_sell(s, broker, 71400.0)

        assert ok is True
        assert _note(db_env, s.id) == "조건 감시 중"

    @pytest.mark.asyncio
    async def test_idempotent_skip_does_not_overwrite_a_better_reason(self, db_env, monkeypatch):
        """멱등 중복 스킵은 **일부러 안 적는다** — 직전의 더 구체적인 사유를 덮는다."""
        s = _seed(db_env)
        monkeypatch.setattr(eng, "_reserve_or_skip", lambda *a, **k: None)

        await eng._execute_half_sell(s, MagicMock(), 71400.0)

        assert _note(db_env, s.id) == "조건 감시 중"

    @pytest.mark.asyncio
    async def test_stale_reason_from_last_cycle_is_not_glued_onto_this_one(self, db_env, monkeypatch):
        """★남의 사유를 붙이지 않는다(§178)★ 지난 사이클의 원문이 이번 실패에 붙으면
        고객은 증권사가 하지도 않은 말을 읽는다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        setattr(s, "_order_fail_note", "지난번 주문가능수량 부족")
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(""))   # 이번엔 사유가 비어 있다

        await eng._execute_half_sell(s, broker, 71400.0)

        note = _note(db_env, s.id)
        assert "지난번" not in note, f"지난 사이클의 사유가 그대로 붙었다: {note}"
        assert "절반매도" in note


class TestHalfSellQtyZeroReachesTheCard:
    """★주문이 나가기도 «전»에 멈추는 갈래★

    앞의 네 갈래는 주문이 나간 **뒤**라 증권사 원문·원장·실패기록이 남는다.
    수량 0 은 증권사에게 물어보기도 전이다 — 붙일 원문이 아예 없으므로
    절반매도 자신이 «왜 0인지» 를 들고 나와야 한다.

    같은 꼴의 수량 0 이 매도 쪽에 셋인데 둘은 어디론가 간다(자동보유선 →
    전량 청산 · 분할매도 → 마감 처리). 절반매도만 아무 데도 안 가고
    `return False` 하는데 호출부가 그 False 를 보지 않으므로, 고객 화면에는
    직전 점검의 예전 문장이 그대로 남는다.
    """

    @pytest.mark.asyncio
    async def test_one_share_holding_says_half_is_under_one_share(self, db_env, monkeypatch):
        """1주만 들고 있으면 절반이 0주다 — 그 사실을 카드가 말해야 한다."""
        s = _seed(db_env)
        s.entry_fill_qty = 1
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("체결", success=True))

        ok = await eng._execute_half_sell(s, broker, 71400.0)

        assert ok is False
        broker.sell.assert_not_called(), "수량 0 인데 주문이 나갔다"
        note = _note(db_env, s.id)
        assert note != "조건 감시 중", "절반매도가 멈췄는데 카드는 예전 문장 그대로였다"
        assert "절반매도" in note, f"무슨 주문이 멈췄는지가 없다: {note}"
        assert "1주에 못 미쳐" in note, f"왜 0주인지가 없다: {note}"

    @pytest.mark.asyncio
    async def test_nothing_held_says_holding_is_zero_not_under_one_share(self, db_env, monkeypatch):
        """★«없다» 와 «1주에 못 미친다» 는 다른 말이다★ 보유가 0 이면 고객이 할 일도 다르다."""
        s = _seed(db_env)
        s.entry_fill_qty = 0
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("체결", success=True))

        ok = await eng._execute_half_sell(s, broker, 71400.0)

        assert ok is False
        broker.sell.assert_not_called()
        note = _note(db_env, s.id)
        assert "보유 수량이 0" in note, f"보유가 없다는 말이 없다: {note}"
        assert "1주에 못 미쳐" not in note, f"보유 0 인데 «1주 미만» 이라 적었다: {note}"

    @pytest.mark.asyncio
    async def test_qty_zero_does_not_blame_the_broker(self, db_env, monkeypatch):
        """★증권사 탓으로 적지 않는다★ 지난 사이클 원문이 새면 고객이 헛되이 문의한다."""
        s = _seed(db_env)
        s.entry_fill_qty = 1
        setattr(s, "_order_fail_note", "주문가능수량이 부족합니다")
        _open_the_gates(monkeypatch)
        broker = MagicMock()

        await eng._execute_half_sell(s, broker, 71400.0)

        note = _note(db_env, s.id)
        assert "주문가능수량이 부족합니다" not in note, f"지난 사이클 증권사 원문이 샜다: {note}"

    @pytest.mark.asyncio
    async def test_qty_zero_does_not_mark_it_sold(self, db_env, monkeypatch):
        """★거짓 진행 금지(§178)★ 한 주도 안 팔았는데 팔린 것으로 적으면 다시는 안 나간다."""
        s = _seed(db_env)
        s.entry_fill_qty = 1
        _open_the_gates(monkeypatch)

        await eng._execute_half_sell(s, MagicMock(), 71400.0)

        db = db_env()
        try:
            row = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == s.id).first()
            assert not row.half_sold
            assert row.entry_fill_qty == 40, "수량 0 갈래가 보유 수량을 건드렸다"
        finally:
            db.close()

    @pytest.mark.asyncio
    async def test_crypto_fractional_half_still_goes_out(self, db_env, monkeypatch):
        """★막는 판정을 넓히지 않았다★ 코인은 0.5개도 절반이 나간다 — 그대로여야 한다."""
        s = _seed(db_env, asset_class="crypto")
        s.entry_fill_qty = 1
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell_market = MagicMock(return_value=_Res("체결", success=True))

        await eng._execute_half_sell(s, broker, 71400.0)

        broker.sell_market.assert_called_once()
        assert "보류" not in (_note(db_env, s.id) or ""), "코인 절반매도를 수량 0 으로 막았다"

    @pytest.mark.asyncio
    async def test_positive_qty_still_places_the_order(self, db_env, monkeypatch):
        """★주문 경로를 안 건드렸다★ 수량이 나오면 그대로 나가야 한다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("체결", success=True))

        await eng._execute_half_sell(s, broker, 71400.0)

        broker.sell.assert_called_once()
        assert broker.sell.call_args[0][1] == 20, "보유 40 의 절반 20 주가 아니었다"
