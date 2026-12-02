# -*- coding: utf-8 -*-
"""자동보유선 부분매도가 막히면 화면이 **그것을 말해야** 한다.

★고친 문제★
    앞 회차들이 전량 청산(`_execute_exit`) · 분할 매도(`_split_sell_tranche`) ·
    절반매도(`_execute_half_sell`)의 실패 갈래를 카드에 닿게 했다. 그런데
    **자동보유선 부분매도**(`_execute_auto_hold_scale`)는 자기 주문을 따로 내고
    따로 실패하는데 `_record_check` 가 **0건**이었다 — 미지원·접수불명·거절·예외
    네 갈래 전부가 조용히 `return False` 했고, 호출부(`:3361`)도 돌려받은 False 를
    그냥 버리고 `return` 했다.

    자동보유선은 **계단**이다. 한 단계가 막히면 `auto_hold_level` 이 안 올라가
    목표가도 그대로 남는다 — 즉 고객은 목표가에 닿은 것을 보면서도 「몇 단계가
    왜 안 팔렸는지」 를 한 글자도 못 본 채, 다음 폴링마다 같은 목표가만 다시
    본다. 몇 단계가 막혔는지를 모르면 남은 수량도 셀 수 없다.

    → 네 갈래 모두 `_record_check` 로 사유를 남긴다. 증권사 원문은 앞 회차들과
      **같은 헬퍼**(`_set_order_fail_note`·`_order_fail_suffix`)로 가공 없이
      붙이고(§178), 접수 여부가 불명일 때는 «거절» 이라고 단정하지 않는다
      (같은 조각을 손으로 또 팔면 이중 매도가 된다).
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


def _seed(Session, *, asset_class="stock", qty=40):
    db = Session()
    try:
        u = m.User(username="ahfn_user", email="ahfn@t.com", hashed_password="x",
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
            auto_hold_enabled=True, auto_hold_level=1, auto_hold_scale_pct=30.0,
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


class TestAutoHoldScaleFailureReachesTheCard:
    @pytest.mark.asyncio
    async def test_rejected_scale_says_what_and_why(self, db_env, monkeypatch):
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("주문가능수량이 부족합니다"))

        ok = await eng._execute_auto_hold_scale(s, broker, 74000.0, 1)

        assert ok is False
        note = _note(db_env, s.id)
        assert note != "조건 감시 중", "부분매도가 막혔는데 카드는 예전 문장 그대로였다"
        assert "자동보유선" in note, f"무슨 주문이 막혔는지가 없다: {note}"
        assert "2단계" in note, f"몇 단계가 막혔는지를 모르면 남은 수량을 셀 수 없다: {note}"
        assert "보유분을 그대로" in note
        assert "주문가능수량이 부족합니다" in note, "증권사 원문이 가공·누락 없이 붙어야 한다"

    @pytest.mark.asyncio
    async def test_rejected_scale_does_not_advance_the_ladder(self, db_env, monkeypatch):
        """★거짓 진행 금지(§178)★ 안 팔렸는데 레벨이 오르면 목표가만 멀어진다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("거래정지 종목입니다"))

        await eng._execute_auto_hold_scale(s, broker, 74000.0, 1)

        db = db_env()
        try:
            row = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == s.id).first()
            assert row.auto_hold_level == 1
            assert row.entry_fill_qty == 40
        finally:
            db.close()
        assert "거래정지 종목입니다" in _note(db_env, s.id)

    @pytest.mark.asyncio
    async def test_exception_during_scale_is_not_silence(self, db_env, monkeypatch):
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(side_effect=RuntimeError("토큰이 만료됐습니다"))

        await eng._execute_auto_hold_scale(s, broker, 74000.0, 1)

        note = _note(db_env, s.id)
        assert "토큰이 만료됐습니다" in note
        assert "자동보유선" in note and "2단계" in note

    @pytest.mark.asyncio
    async def test_disconnect_is_not_called_a_rejection(self, db_env, monkeypatch):
        """★단정 금지★ 응답을 못 받았을 뿐 접수됐을 수도 있다 — 손으로 또 팔면 이중 매도다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        monkeypatch.setattr(eng, "_is_disconnect_result", lambda res: True)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("connection reset"))

        await eng._execute_auto_hold_scale(s, broker, 74000.0, 1)

        note = _note(db_env, s.id)
        assert "접수 여부를 확인 중" in note
        assert "거절" not in note
        assert "다시 내지 않습니다" in note

    @pytest.mark.asyncio
    async def test_unsupported_asset_class_says_why(self, db_env, monkeypatch):
        """조용히 return 하면 고객은 전략이 죽은 줄 안다(§178)."""
        s = _seed(db_env, asset_class="no_such_class")
        _open_the_gates(monkeypatch)

        await eng._execute_auto_hold_scale(s, MagicMock(), 74000.0, 1)

        note = _note(db_env, s.id)
        assert "보낼 수 없습니다" in note
        assert "no_such_class" in note
        assert "보유분은 그대로 있습니다" in note

    @pytest.mark.asyncio
    async def test_successful_scale_does_not_leave_a_failure_note(self, db_env, monkeypatch):
        """★성공을 실패처럼 적지 않는다★ 팔린 조각에 거절 문장이 남으면 안 된다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("정상처리", success=True, order_no="A1"))

        ok = await eng._execute_auto_hold_scale(s, broker, 74000.0, 1)

        assert ok is True
        assert _note(db_env, s.id) == "조건 감시 중"

    @pytest.mark.asyncio
    async def test_idempotent_skip_does_not_overwrite_a_better_reason(self, db_env, monkeypatch):
        """멱등 중복 스킵은 **일부러 안 적는다** — 직전의 더 구체적인 사유를 덮는다."""
        s = _seed(db_env)
        monkeypatch.setattr(eng, "_reserve_or_skip", lambda *a, **k: None)

        await eng._execute_auto_hold_scale(s, MagicMock(), 74000.0, 1)

        assert _note(db_env, s.id) == "조건 감시 중"

    @pytest.mark.asyncio
    async def test_stale_reason_from_a_previous_cycle_is_not_reused(self, db_env, monkeypatch):
        """★지난 사이클의 사유를 이번 실패에 붙이면 화면이 거짓말을 한다(§178)★"""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        setattr(s, "_order_fail_note", "지난번 사유: 증거금이 부족합니다")
        broker = MagicMock()
        # 사유 없는 거절 — 이번 응답에는 붙일 원문이 없다
        broker.sell = MagicMock(return_value=_Res(""))

        await eng._execute_auto_hold_scale(s, broker, 74000.0, 1)

        note = _note(db_env, s.id)
        assert "증거금이 부족합니다" not in note, f"지난 사이클 사유가 새 실패에 붙었다: {note}"
        assert "자동보유선" in note

    @pytest.mark.asyncio
    async def test_qty_zero_still_goes_to_full_exit_untouched(self, db_env, monkeypatch):
        """★계단 마감 갈래는 손대지 않았다★ 1주 미만이면 전량 청산이 맡는다."""
        s = _seed(db_env, qty=1)          # 1주 × 30% → int() → 0주
        exit_mock = AsyncMock(return_value=True)
        monkeypatch.setattr(eng, "_execute_exit", exit_mock)

        ok = await eng._execute_auto_hold_scale(s, MagicMock(), 74000.0, 1)

        assert ok is True
        assert exit_mock.await_count == 1
        assert exit_mock.await_args[0][3] == "auto_hold_final"
