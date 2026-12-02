# -*- coding: utf-8 -*-
"""미확정 매도가 손절까지 막는 동안 **카드는 0글자였다.**

★고친 문제(2026-10-07 · 소스로 셌다 · 추측 0건)★
    `_execute_exit` 의 첫 문(S3-(B))은 현재 사이클에 미확정(submitting/acked)
    SELL 행이 있으면 **reason 이 달라도** 새 매도를 내지 않는다 — 같은 포지션
    이중 매도를 막는 옳은 문이다. 그런데 그 문은 `logger.warning` 한 줄만
    남기고 고객이 읽는 자리(`last_check_note`)에는 **한 글자도** 안 적었다.

    그 사이 전략은 `entered` 로 남아 30초마다 평가되는데 ::
      · 절반매도·분할매도·자동보유선 조각이 **접수만 되고 체결 확인이 안 된**
        동안(지정가 미체결은 실패가 아니라 정상이다 — `_poll_fill_confirm`),
      · 가격이 손절선을 뚫어도 **손절 주문이 한 건도 나가지 않는다**(이 문),
      · 카드는 직전 점검의 옛 문장 그대로다 — 고객은 손절선이 포지션을 지키고
        있다고 믿는다(§178).

    → 주문 거동은 ★한 줄도 안 바꾼다★. 보류한다는 사실과 무엇을 기다리는지,
      그래서 손절·익절도 멈춘다는 것을 카드에 적는다.
"""

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
import app.models.models as m
import app.engine.scheduled_strategy_engine as eng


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


_SEQ = {"n": 0}


def _seed(Session, *, split_sell_count=1):
    _SEQ["n"] += 1
    tag = _SEQ["n"]
    db = Session()
    try:
        u = m.User(username=f"expend_{tag}", email=f"expend{tag}@t.com",
                   hashed_password="x", is_active=True, is_admin=False)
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
            split_sell_count=split_sell_count,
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
        return db.query(m.ScheduledStrategy).filter(
            m.ScheduledStrategy.id == sid).first()
    finally:
        db.close()


def _pending(monkeypatch, boundary):
    """미확정 SELL 이 하나 있는 상태로 만든다 — 재는 것은 그 다음 문장이다."""
    monkeypatch.setattr(eng, "_unsettled_exit_boundary", lambda *a, **k: boundary)


class TestOrderBehaviourIsUnchanged:
    """★주문 거동은 한 줄도 안 바꿨다★ — 이중 매도를 막는 문은 그대로다."""

    @pytest.mark.asyncio
    async def test_no_sell_order_leaves_the_engine(self, db_env, monkeypatch):
        s = _seed(db_env)
        _pending(monkeypatch, "half_sell")
        reserve = MagicMock(return_value=1)
        monkeypatch.setattr(eng, "_reserve_or_skip", reserve)
        broker = MagicMock()

        ok = await eng._execute_exit(s, broker, 66000.0, "stop_loss")

        assert ok is False
        broker.sell.assert_not_called()
        reserve.assert_not_called()

    @pytest.mark.asyncio
    async def test_state_is_untouched(self, db_env, monkeypatch):
        s = _seed(db_env)
        _pending(monkeypatch, "half_sell")

        await eng._execute_exit(s, MagicMock(), 66000.0, "stop_loss")

        row = _row(db_env, s.id)
        assert row.status == "entered"
        assert row.entry_fill_qty == 10


class TestTheCardSaysWhy:
    @pytest.mark.asyncio
    async def test_card_stops_showing_the_stale_note(self, db_env, monkeypatch):
        s = _seed(db_env)
        _pending(monkeypatch, "half_sell")

        await eng._execute_exit(s, MagicMock(), 66000.0, "stop_loss")

        note = _row(db_env, s.id).last_check_note
        assert note != "조건 감시 중", "손절이 막혔는데 카드는 예전 문장 그대로였다"
        assert "보류" in note

    @pytest.mark.asyncio
    async def test_it_says_stop_loss_is_also_held(self, db_env, monkeypatch):
        """★이것이 이 조각의 전부다★ 「그 주문을 다시 안 낸다」가 아니라
        「손절·익절도 멈춘다」 를 말해야 고객이 손으로 팔 기회를 갖는다."""
        s = _seed(db_env)
        _pending(monkeypatch, "half_sell")

        await eng._execute_exit(s, MagicMock(), 66000.0, "stop_loss")

        note = _row(db_env, s.id).last_check_note
        assert "손절" in note
        assert "익절" in note
        assert "보유분은 그대로 있습니다" in note

    @pytest.mark.asyncio
    async def test_which_exit_was_held_is_named(self, db_env, monkeypatch):
        """손절이 보류된 것과 익절이 보류된 것은 고객에게 급함이 다르다."""
        s = _seed(db_env)
        _pending(monkeypatch, "half_sell")

        await eng._execute_exit(s, MagicMock(), 71400.0, "take_profit")

        assert "익절 청산을 보류합니다" in _row(db_env, s.id).last_check_note

    @pytest.mark.asyncio
    async def test_the_broker_is_not_blamed(self, db_env, monkeypatch):
        """앞 주문은 거절된 것이 아니다 — 확인을 기다리는 중이다(§178)."""
        s = _seed(db_env)
        _pending(monkeypatch, "half_sell")
        setattr(s, "_order_fail_note", "증권사 원문: 잔고가 부족합니다")

        await eng._execute_exit(s, MagicMock(), 66000.0, "stop_loss")

        note = _row(db_env, s.id).last_check_note
        assert "잔고가 부족합니다" not in note
        assert "거절" not in note

    @pytest.mark.asyncio
    async def test_note_fits_the_200_char_column(self, db_env, monkeypatch):
        s = _seed(db_env, split_sell_count=10)
        _pending(monkeypatch, "auto_hold_9_c3")

        await eng._execute_exit(s, MagicMock(), 66000.0, "trailing_stop")

        assert len(_row(db_env, s.id).last_check_note) <= 200


class TestWhatWeAreWaitingForIsNamed:
    """★새 어휘를 0글자 지었다★ 네 갈래 다 이 파일이 이미 쓰는 그 글자다."""

    def test_half_sell(self):
        s = MagicMock(split_sell_count=1)
        assert eng._pending_sell_label("half_sell", s) == "절반매도"

    def test_cycle_suffix_is_stripped(self):
        s = MagicMock(split_sell_count=1)
        assert eng._pending_sell_label("half_sell_c7", s) == "절반매도"

    def test_auto_hold_counts_like_the_card_does(self):
        """boundary 는 `auto_hold_{level}`, 카드는 `{level+1}단계`다."""
        s = MagicMock(split_sell_count=1)
        assert eng._pending_sell_label("auto_hold_2", s) == "자동보유선 3단계 부분매도"

    def test_split_sell_carries_the_total(self):
        s = MagicMock(split_sell_count=5)
        assert eng._pending_sell_label("split_sell_3_c1", s) == "분할 매도 3/5회차"

    def test_exit_uses_the_exit_reason_label(self):
        s = MagicMock(split_sell_count=1)
        assert eng._pending_sell_label("exit_take_profit", s) == "익절 청산"

    def test_unknown_boundary_is_kept_verbatim(self):
        """지어낸 한글이 틀리면 고객센터에 물을 근거가 사라진다(§178)."""
        s = MagicMock(split_sell_count=1)
        assert eng._pending_sell_label("brand_new_thing", s) == "brand_new_thing"

    def test_empty_boundary_does_not_make_an_empty_sentence(self):
        s = MagicMock(split_sell_count=1)
        assert eng._pending_sell_label("", s) == "앞선 매도"
