# -*- coding: utf-8 -*-
"""매도 주문이 안 되면 화면이 **그것을 말해야** 한다.

★고친 문제★
    진입 실패는 그래도 「진입 조건은 충족했으나 주문이 체결되지 않았습니다」 한 줄이
    카드에 떴다. 그런데 `_execute_exit` 가 False 를 돌려주는 자리는 호출부 다섯 곳
    (`close_time` · `auto_hold_floor` · `auto_hold_final` · `stop_loss` · TP/트레일링)
    **어느 하나도** `_record_check` 를 하지 않았다 — `if ok:` 만 있고 `else` 가 없다.

    그래서 익절가에 닿았거나 손절선을 뚫고 내려갔는데 팔리지 않아도, 카드에는
    직전 점검의 예전 문장(「조건 감시 중」 같은)이 그대로 남아 있었다. 고객은
    돈이 들어간 포지션이 안 팔린 줄 모르고, 손으로 팔 기회도 놓친다.
    **매도 실패는 진입 실패보다 급하다** — 이미 돈이 들어가 있는 것이다.

    → `_execute_exit` 안에서 실패 갈래마다 `_record_check` 로 사유를 남긴다.
      증권사 원문은 진입 때와 **같은 헬퍼**로 가공 없이 그대로 붙이고(§178),
      접수 여부가 불명일 때는 «거절» 이라고 단정하지 않는다.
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
    """브로커 OrderResult 흉내 — `_order_ok` 는 `success`, `_result_message` 는 `message`."""

    def __init__(self, message="", success=False, order_no=None):
        self.message = message
        self.success = success
        self.order_no = order_no


class TestExitReasonLabel:
    def test_known_reasons_get_korean_names(self):
        assert eng._exit_reason_label("take_profit") == "익절"
        assert eng._exit_reason_label("stop_loss") == "손절"
        assert eng._exit_reason_label("close_time") == "종가 청산"

    def test_unknown_reason_is_passed_through_verbatim(self):
        """★지어내지 않는다(§178)★ 모르는 사유에 한글을 붙이면 틀릴 때 근거가 사라진다."""
        assert eng._exit_reason_label("some_new_reason") == "some_new_reason"

    def test_empty_reason_still_names_the_action(self):
        assert eng._exit_reason_label("") == "매도"
        assert eng._exit_reason_label(None) == "매도"

    def test_every_reason_the_engine_actually_passes_is_covered(self):
        """엔진이 실제로 `_execute_exit` 에 넘기는 사유가 표에 다 있는지 센다."""
        for r in ("take_profit", "stop_loss", "trailing_stop", "hold_line_stop",
                  "close_time", "auto_hold_floor", "auto_hold_final"):
            assert r in eng._EXIT_REASON_LABELS, f"{r} 사유가 이름 없이 카드에 나간다"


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


def _seed(Session):
    db = Session()
    try:
        u = m.User(username="exfn_user", email="exfn@t.com", hashed_password="x",
                   is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        s = m.ScheduledStrategy(
            user_id=u.id, instance_id=1, asset_class="stock",
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="market",
            entry_size_type="shares", entry_size_value=10,
            take_profit_pct=2.0, stop_loss_pct=5.0, use_market_exit=True,
            status="entered", entry_fill_qty=10, entry_fill_price=70000.0,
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
    """멱등 예약·미확정 대사 같은 앞단 문은 연다 — 재는 것은 «거절 이후»다."""
    monkeypatch.setattr(eng, "_unsettled_exit_boundary", lambda *a, **k: None)
    monkeypatch.setattr(eng, "_reserve_or_skip", lambda *a, **k: 1)
    monkeypatch.setattr(eng, "_finalize_execution", MagicMock())


class TestExitFailureReachesTheCard:
    @pytest.mark.asyncio
    async def test_rejected_sell_says_the_position_is_still_held(self, db_env, monkeypatch):
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("주문가능수량이 부족합니다"))

        ok = await eng._execute_exit(s, broker, 71400.0, "take_profit")

        assert ok is False
        note = _note(db_env, s.id)
        assert note != "조건 감시 중", "매도가 안 됐는데 카드는 예전 문장 그대로였다"
        assert "익절" in note
        assert "보유분을 그대로 들고 있습니다" in note
        assert "주문가능수량이 부족합니다" in note, "증권사 원문이 가공·누락 없이 붙어야 한다"

    @pytest.mark.asyncio
    async def test_stop_loss_rejection_is_named_stop_loss(self, db_env, monkeypatch):
        """어느 매도가 실패했는지가 고객에게는 다른 말이다 — 손절과 익절은 급함이 다르다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("거래정지 종목입니다"))

        await eng._execute_exit(s, broker, 66000.0, "stop_loss")

        assert "손절" in _note(db_env, s.id)

    @pytest.mark.asyncio
    async def test_exception_during_sell_is_not_silence(self, db_env, monkeypatch):
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(side_effect=RuntimeError("토큰이 만료됐습니다"))

        ok = await eng._execute_exit(s, broker, 71400.0, "take_profit")

        assert ok is False
        note = _note(db_env, s.id)
        assert "토큰이 만료됐습니다" in note
        assert "보유분을 그대로 들고 있습니다" in note

    @pytest.mark.asyncio
    async def test_disconnect_is_not_called_a_rejection(self, db_env, monkeypatch):
        """★단정 금지★ 연결이 끊긴 것은 접수됐을 수도 있다 — 거절이라고 적으면 거짓말이다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        monkeypatch.setattr(eng, "_is_disconnect_result", lambda res: True)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("connection reset"))

        ok = await eng._execute_exit(s, broker, 71400.0, "take_profit")

        assert ok is False
        note = _note(db_env, s.id)
        assert "접수 여부를 확인 중" in note
        assert "거절" not in note
        assert "다시 내지 않습니다" in note

    @pytest.mark.asyncio
    async def test_unsupported_asset_class_says_why(self, db_env, monkeypatch):
        """조용히 False 만 돌려주면 고객은 전략이 죽은 줄 안다(§178)."""
        s = _seed(db_env)
        s.asset_class = "no_such_class"
        _open_the_gates(monkeypatch)

        ok = await eng._execute_exit(s, MagicMock(), 71400.0, "take_profit")

        assert ok is False
        note = _note(db_env, s.id)
        assert "보낼 수 없습니다" in note
        assert "보유분은 그대로 있습니다" in note

    @pytest.mark.asyncio
    async def test_successful_sell_does_not_leave_a_failure_note(self, db_env, monkeypatch):
        """★성공을 실패처럼 적지 않는다★ 팔린 전략 카드에 거절 문장이 남으면 안 된다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("정상처리", success=True, order_no="A1"))

        ok = await eng._execute_exit(s, broker, 71400.0, "take_profit")

        assert ok is True
        assert _note(db_env, s.id) == "조건 감시 중"

    @pytest.mark.asyncio
    async def test_last_cycle_reason_does_not_stick_to_this_one(self, db_env, monkeypatch):
        """지난 사이클 사유가 이번 실패에 붙으면 화면이 거짓말을 한다(§178)."""
        s = _seed(db_env)
        setattr(s, "_order_fail_note", "지난 번 거절 사유")
        _open_the_gates(monkeypatch)
        monkeypatch.setattr(eng, "_unsettled_exit_boundary", lambda *a, **k: "exit_take_profit")

        await eng._execute_exit(s, MagicMock(), 71400.0, "take_profit")

        assert eng._order_fail_suffix(s) == ""

    @pytest.mark.asyncio
    async def test_note_is_not_truncated_by_a_long_broker_message(self, db_env, monkeypatch):
        """`last_check_note` 는 200자다 — 사유가 칸을 통째로 먹으면 앞 문장이 잘린다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("가" * 500))

        await eng._execute_exit(s, broker, 71400.0, "take_profit")

        note = _note(db_env, s.id)
        assert note.startswith("익절 매도 주문이 체결되지 않아"), note[:60]
        assert len(note) <= 200


class TestWiring:
    """★배선이 조용히 빠지는 것을 잡는다★ 순수 함수만 재면 «만들어 두고 안 부르는»
    꼴이 전부 초록이다. 매도 실패 갈래가 실제로 화면에 닿는지를 소스로 센다."""

    def test_every_exit_failure_branch_records_a_note(self):
        src = inspect.getsource(eng._execute_exit)
        n = src.count("_record_check(")
        assert n >= 4, f"매도 실패 갈래 중 화면에 닿는 것이 {n}건뿐이다"
        assert "_order_fail_suffix(strategy)" in src, "증권사 원문을 안 붙이고 있다"
        assert "_set_order_fail_note(strategy, res=res)" in src

    def test_the_stale_reason_is_cleared_before_the_order(self):
        src = inspect.getsource(eng._execute_exit)
        i = src.find('setattr(strategy, "_order_fail_note", "")')
        assert i != -1, "지난 사이클 사유를 안 지운다 — 화면이 거짓말을 한다"
        assert i < src.find("_reserve_or_skip"), "주문을 낸 뒤에 지우면 이번 사유가 지워진다"
