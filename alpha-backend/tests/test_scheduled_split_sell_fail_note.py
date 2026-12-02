# -*- coding: utf-8 -*-
"""분할 매도 한 조각이 막히면 화면이 **그것을 말해야** 한다.

★고친 문제★
    앞 회차가 `_execute_exit`(전량 청산)의 실패 갈래를 카드에 닿게 했다. 그런데
    **분할 매도**(`_split_sell_tranche`)는 자기 주문을 따로 내고 따로 실패하는데
    `_record_check` 가 **0건**이었다 — 거절·예외·접수불명·미지원 네 갈래 전부가
    조용히 `return` 했다.

    분할 매도는 전량 청산보다 **오래 숨는다**: 조각 하나가 막히면 `split_sell_done`
    이 안 올라가 나머지 조각도 영영 안 나간다. 그동안 카드에는 직전 점검의 예전
    문장이 그대로 남아 있어, 고객은 「2/5회차까지 팔리고 멈춰 있다」 는 사실도,
    왜 멈췄는지도 모른 채 남은 보유분을 들고 있게 된다.

    → 네 갈래 모두 `_record_check` 로 사유를 남긴다. 증권사 원문은 전량 청산 때와
      **같은 헬퍼**로 가공 없이 붙이고(§178), 접수 여부가 불명일 때는 «거절» 이라고
      단정하지 않는다(같은 조각을 손으로 또 팔면 이중 매도가 된다).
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


def _seed(Session, *, count=5, done=1, asset_class="stock"):
    db = Session()
    try:
        u = m.User(username="spfn_user", email="spfn@t.com", hashed_password="x",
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
            take_profit_pct=2.0, stop_loss_pct=5.0, use_market_exit=True,
            status="exiting", entry_fill_qty=40, entry_fill_price=70000.0,
            split_sell_count=count, split_sell_done=done, split_sell_interval_sec=60,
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


class TestSplitSellFailureReachesTheCard:
    @pytest.mark.asyncio
    async def test_rejected_tranche_says_which_tranche_and_why(self, db_env, monkeypatch):
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("주문가능수량이 부족합니다"))

        await eng._split_sell_tranche(s, broker, 71400.0, "take_profit", first=False)

        note = _note(db_env, s.id)
        assert note != "조건 감시 중", "조각이 막혔는데 카드는 예전 문장 그대로였다"
        assert "분할 매도 2/5회차" in note, f"몇 번째 조각이 막혔는지가 없다: {note}"
        assert "익절" in note
        assert "남은 보유분을 그대로 들고 있습니다" in note
        assert "주문가능수량이 부족합니다" in note, "증권사 원문이 가공·누락 없이 붙어야 한다"

    @pytest.mark.asyncio
    async def test_rejected_tranche_does_not_advance_the_counter(self, db_env, monkeypatch):
        """★거짓 진행 금지(§178)★ 안 팔린 조각을 팔린 것으로 세면 안 된다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("거래정지 종목입니다"))

        await eng._split_sell_tranche(s, broker, 71400.0, "stop_loss", first=False)

        db = db_env()
        try:
            row = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == s.id).first()
            assert row.split_sell_done == 1
            assert row.entry_fill_qty == 40
        finally:
            db.close()
        assert "손절" in _note(db_env, s.id)

    @pytest.mark.asyncio
    async def test_exception_during_tranche_is_not_silence(self, db_env, monkeypatch):
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(side_effect=RuntimeError("토큰이 만료됐습니다"))

        await eng._split_sell_tranche(s, broker, 71400.0, "take_profit", first=False)

        note = _note(db_env, s.id)
        assert "토큰이 만료됐습니다" in note
        assert "남은 보유분을 그대로 들고 있습니다" in note

    @pytest.mark.asyncio
    async def test_disconnect_is_not_called_a_rejection(self, db_env, monkeypatch):
        """★단정 금지★ 응답을 못 받았을 뿐 접수됐을 수도 있다 — 손으로 또 팔면 이중 매도다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        monkeypatch.setattr(eng, "_is_disconnect_result", lambda res: True)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("connection reset"))

        await eng._split_sell_tranche(s, broker, 71400.0, "take_profit", first=False)

        note = _note(db_env, s.id)
        assert "접수 여부를 확인 중" in note
        assert "거절" not in note
        assert "다시 내지 않습니다" in note

    @pytest.mark.asyncio
    async def test_unsupported_asset_class_says_why(self, db_env, monkeypatch):
        """조용히 return 하면 고객은 전략이 죽은 줄 안다(§178)."""
        s = _seed(db_env, asset_class="no_such_class")
        _open_the_gates(monkeypatch)

        await eng._split_sell_tranche(s, MagicMock(), 71400.0, "take_profit", first=False)

        note = _note(db_env, s.id)
        assert "보낼 수 없습니다" in note
        assert "no_such_class" in note
        assert "남은 보유분은 그대로 있습니다" in note

    @pytest.mark.asyncio
    async def test_successful_tranche_does_not_leave_a_failure_note(self, db_env, monkeypatch):
        """★성공을 실패처럼 적지 않는다★ 팔린 조각에 거절 문장이 남으면 안 된다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("정상처리", success=True, order_no="A1"))

        await eng._split_sell_tranche(s, broker, 71400.0, "take_profit", first=False)

        assert _note(db_env, s.id) == "조건 감시 중"

    @pytest.mark.asyncio
    async def test_idempotent_skip_does_not_overwrite_a_better_reason(self, db_env, monkeypatch):
        """멱등 중복 스킵은 **일부러 안 적는다** — 직전의 더 구체적인 사유를 덮는다."""
        s = _seed(db_env)
        monkeypatch.setattr(eng, "_reserve_or_skip", lambda *a, **k: None)

        await eng._split_sell_tranche(s, MagicMock(), 71400.0, "take_profit", first=False)

        assert _note(db_env, s.id) == "조건 감시 중"

    @pytest.mark.asyncio
    async def test_last_cycle_reason_does_not_stick_to_this_one(self, db_env, monkeypatch):
        """지난 사이클 사유가 이번 실패에 붙으면 화면이 거짓말을 한다(§178)."""
        s = _seed(db_env)
        setattr(s, "_order_fail_note", "지난 번 거절 사유")
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(""))

        await eng._split_sell_tranche(s, broker, 71400.0, "take_profit", first=False)

        assert "지난 번 거절 사유" not in _note(db_env, s.id)

    @pytest.mark.asyncio
    async def test_note_is_not_truncated_by_a_long_broker_message(self, db_env, monkeypatch):
        """`last_check_note` 는 200자다 — 사유가 칸을 통째로 먹으면 앞 문장이 잘린다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("가" * 500))

        await eng._split_sell_tranche(s, broker, 71400.0, "take_profit", first=False)

        note = _note(db_env, s.id)
        assert note.startswith("분할 매도 2/5회차(익절) 주문이 체결되지 않아"), note[:60]
        assert len(note) <= 200

    @pytest.mark.asyncio
    async def test_unknown_exit_reason_is_passed_through_verbatim(self, db_env, monkeypatch):
        """모르는 사유에 우리가 한글을 지어 붙이면 고객이 증권사에 물을 근거가 사라진다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res("장 시간이 아닙니다"))

        await eng._split_sell_tranche(s, broker, 71400.0, "some_new_reason", first=False)

        assert "some_new_reason" in _note(db_env, s.id)


class TestWiring:
    """★배선이 조용히 빠지는 것을 잡는다★ 순수 함수만 재면 «만들어 두고 안 부르는»
    꼴이 전부 초록이다. 분할 매도 실패 갈래가 실제로 화면에 닿는지를 소스로 센다."""

    def test_every_split_sell_failure_branch_records_a_note(self):
        src = inspect.getsource(eng._split_sell_tranche)
        n = src.count("_record_check(")
        assert n >= 4, f"분할 매도 실패 갈래 중 화면에 닿는 것이 {n}건뿐이다"
        assert "_order_fail_suffix(strategy)" in src, "증권사 원문을 안 붙이고 있다"
        assert "_set_order_fail_note(strategy, res=res)" in src

    def test_the_stale_reason_is_cleared_before_the_order(self):
        src = inspect.getsource(eng._split_sell_tranche)
        i = src.find('setattr(strategy, "_order_fail_note", "")')
        assert i != -1, "지난 사이클 사유를 안 지운다 — 화면이 거짓말을 한다"
        assert i < src.find("_reserve_or_skip"), "주문을 낸 뒤에 지우면 이번 사유가 지워진다"
