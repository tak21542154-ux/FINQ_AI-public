# -*- coding: utf-8 -*-
"""물타기·분할매수가 «모르는 평단» 자리에 이번 체결가를 끼워 넣지 않는가
(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴ᵇ³ᵃ²ᵅ⁵¹ᵇ¹).

★고친 문제★
    앞 네 회차가 전량청산(`a5295b1c1`)·절반매도(`cddfe5d30`)·자동보유선 계단
    (`3a123d47d`)·분할매도(`83e0e5494`)에서 «진입가를 모르면 손익을 짓지 않는다»
    를 세웠다. 그 가드는 전부 `entry_fill_price > 0` 를 본다.

    그런데 **매수 쪽**에 그 가드를 통째로 무력화하는 자리가 둘 남아 있었다 —

        s.entry_fill_price = _weighted_avg(s.entry_fill_price or fill_px, ...)
                                                            ^^^^^^^^^^^^

    «체결 사실은 확인됐지만 가격은 모른다»(`_sync_strategy_fill` 의
    `price_known = fill_price > 0`) 는 행에 2차를 태우면, 없는 1차 평단 자리에
    **2차 체결가**가 들어가 가중평균이 그 값으로 끌려간다. 그 뒤 그 행은
    `entry_fill_price > 0` 이라 **«잰 행» 처럼 보인다** — 위 네 가드가 전부
    통과해, 지어낸 평단으로 낸 손익이 고객 카드·거래내역·통계·장 마감 알림에
    «잰 값» 으로 적힌다. 병세가 앞 넷보다 나쁜 이유다.

여기서 못질하는 계약:
  · 앞 조각 평단을 모르면 `entry_fill_price` 는 **0(미산출) 그대로**다
  · 매수 자체는 종전과 똑같이 나가고 수량 누적·차수·`split_buy_done`·상태 전이는 그대로
  · 감사 로그·원장 meta·고객 알림이 `0.0000` 을 «평단» 이라 적지 않는다
  · 평단이 없으면 익절·손절이 판정되지 않는다는 **사실을 고객이 읽을 자리에 적는다**
  · 평단을 아는 회는 **한 글자도 안 달라진다**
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
    def __init__(self, order_no="DCA1"):
        self.message = "정상처리"
        self.success = True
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
    monkeypatch.setattr(eng, "_reserve_or_skip", lambda *a, **k: 1)
    monkeypatch.setattr(eng, "_finalize_execution", MagicMock())
    monkeypatch.setattr(eng, "_expired_blocks_buy", lambda *a, **k: False)
    monkeypatch.setattr(eng, "_license_blocks_buy", lambda *a, **k: False)
    monkeypatch.setattr(eng, "_limit_blocks_buy", lambda *a, **k: False)
    yield Session
    engine.dispose()


def _seed(Session, *, qty=10.0, entry_px=0.0, split_count=0, split_done=0,
          status="entered"):
    db = Session()
    try:
        u = m.User(username="dcanep_user", email="dcanep@t.com",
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
            take_profit_pct=5.0, stop_loss_pct=5.0, use_market_exit=True,
            dca_max_tiers=3, dca_drop_pct=5.0, dca_multiplier=1.0,
            dca_current_tier=1, dca_last_fill_price=80000.0,
            split_buy_count=split_count, split_buy_done=split_done,
            split_buy_interval_sec=0,
            status=status, entry_fill_qty=qty, entry_fill_price=entry_px,
            entry_filled_at=now - timedelta(hours=2),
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


def _arm_buy(monkeypatch, *, fill_px, qty):
    """매수는 «항상 성공» 으로 고정한다 — 이 시험이 보는 것은 평단 계산뿐이다."""
    monkeypatch.setattr(eng, "_calc_qty", AsyncMock(return_value=qty))
    monkeypatch.setattr(
        eng, "_place_buy", AsyncMock(return_value=(_Res(), True, fill_px)))
    monkeypatch.setattr(eng, "_is_disconnect_result", lambda res: False)


def _notify_body():
    return eng._notify.await_args.args[1]


# ──────────────────────────────────────────────────────────────────────────
# 1. 순수 함수 — 여기가 병의 뿌리다
# ──────────────────────────────────────────────────────────────────────────
class TestWeightedAvgDoesNotInvent:
    def test_unknown_prev_avg_stays_unknown(self):
        """★고친 자리★ 10주(평단 미확인) + 5주@60,000 → 60,000 이라 적었다."""
        assert eng._weighted_avg(0.0, 10, 60000.0, 5) == 0.0

    def test_no_prev_position_is_not_a_guess(self):
        """앞 조각이 없으면 이번 체결가가 곧 평단 — 가정이 아니라 사실이다."""
        assert eng._weighted_avg(0.0, 0, 60000.0, 5) == 60000.0

    def test_known_prev_avg_is_untouched(self):
        """평단을 아는 회는 종전과 한 글자도 다르지 않다."""
        assert eng._weighted_avg(80000.0, 10, 60000.0, 5) == pytest.approx(73333.3333)

    def test_empty_position_falls_back_to_fill(self):
        assert eng._weighted_avg(0.0, 0, 60000.0, 0) == 60000.0


# ──────────────────────────────────────────────────────────────────────────
# 2. 물타기 — 실제로 태워서 잰다
# ──────────────────────────────────────────────────────────────────────────
class TestDcaAddWithUnknownAvg:
    @pytest.mark.asyncio
    async def test_avg_is_not_invented(self, db_env, monkeypatch):
        s = _seed(db_env, qty=10.0, entry_px=0.0)
        _arm_buy(monkeypatch, fill_px=60000.0, qty=5.0)

        assert await eng._execute_dca_add(s, MagicMock(), 60000.0) is True

        row = _row(db_env, s.id)
        # 고치기 전: 60,000(2차 체결가)이 «15주의 평단» 으로 적혔다.
        assert row.entry_fill_price == 0.0
        # 매수 자체는 종전 그대로 — 수량·차수는 적힌다.
        assert row.entry_fill_qty == pytest.approx(15.0)
        assert row.dca_current_tier == 2
        assert row.dca_last_fill_price == pytest.approx(60000.0)

    @pytest.mark.asyncio
    async def test_the_row_does_not_look_measured(self, db_env, monkeypatch):
        """★이 조각이 중요한 이유★ 앞 네 회차의 가드가 그대로 걸려야 한다."""
        s = _seed(db_env, qty=10.0, entry_px=0.0)
        _arm_buy(monkeypatch, fill_px=60000.0, qty=5.0)
        await eng._execute_dca_add(s, MagicMock(), 60000.0)

        row = _row(db_env, s.id)
        assert float(row.entry_fill_price or 0) <= 0, (
            "가드들이 보는 값이 0 이 아니면 지어낸 평단으로 손익이 적힌다")
        # 고치기 전에는 여기서 take_profit/stop_loss 가 «남의 가격» 으로 걸렸다.
        assert eng._check_exit_condition(row, 63000.0, 63000.0) is None

    @pytest.mark.asyncio
    async def test_notification_says_it_could_not_measure(self, db_env, monkeypatch):
        s = _seed(db_env, qty=10.0, entry_px=0.0)
        _arm_buy(monkeypatch, fill_px=60000.0, qty=5.0)
        await eng._execute_dca_add(s, MagicMock(), 60000.0)

        body = _notify_body()
        assert "평단 0.0000" not in body, "0 을 «평단» 이라 적었다(§178)"
        assert "산출 안 됨" in body
        # 잰 것은 그대로 적는다 — 체결가·총수량은 남는다.
        assert "체결가 60000.0000" in body

    @pytest.mark.asyncio
    async def test_customer_is_told_exits_will_not_fire(self, db_env, monkeypatch):
        """평단이 없으면 익절·손절이 판정되지 않는다 — 조용히 두지 않는다."""
        s = _seed(db_env, qty=10.0, entry_px=0.0)
        _arm_buy(monkeypatch, fill_px=60000.0, qty=5.0)
        await eng._execute_dca_add(s, MagicMock(), 60000.0)

        note = _row(db_env, s.id).last_check_note or ""
        assert "평단" in note
        assert "익절" in note and "손절" in note

    @pytest.mark.asyncio
    async def test_audit_and_ledger_do_not_carry_a_zero(self, db_env, monkeypatch):
        s = _seed(db_env, qty=10.0, entry_px=0.0)
        _arm_buy(monkeypatch, fill_px=60000.0, qty=5.0)
        await eng._execute_dca_add(s, MagicMock(), 60000.0)

        assert "avg=0.0000" not in eng._audit_real_order.call_args.kwargs["result"]
        assert eng._trade_log.call_args.kwargs["meta"]["avg_price"] is None


class TestDcaAddWithKnownAvg:
    """평단을 아는 회는 한 글자도 안 달라진다."""

    @pytest.mark.asyncio
    async def test_weighted_average_is_still_written(self, db_env, monkeypatch):
        s = _seed(db_env, qty=10.0, entry_px=80000.0)
        _arm_buy(monkeypatch, fill_px=60000.0, qty=5.0)
        await eng._execute_dca_add(s, MagicMock(), 60000.0)

        row = _row(db_env, s.id)
        assert row.entry_fill_price == pytest.approx(73333.3333)
        assert "산출 안 됨" not in _notify_body()
        assert eng._trade_log.call_args.kwargs["meta"]["avg_price"] == pytest.approx(73333.3333)
        # 사유 쪽지는 이 갈래에서 서지 않는다(잰 회다).
        assert "산출하지 못했습니다" not in (row.last_check_note or "")


# ──────────────────────────────────────────────────────────────────────────
# 3. 분할매수 — 같은 꼴이 한 벌 더 있었다
# ──────────────────────────────────────────────────────────────────────────
class TestSplitBuyTranche:
    @pytest.mark.asyncio
    async def test_first_piece_is_unchanged(self, db_env, monkeypatch):
        """첫 조각은 앞 조각이 없다 — 체결가가 곧 평단이다(종전 그대로)."""
        s = _seed(db_env, qty=0.0, entry_px=0.0, split_count=3, split_done=0,
                  status="entering")
        _arm_buy(monkeypatch, fill_px=70000.0, qty=10.0)

        await eng._split_buy_tranche(s, MagicMock(), 70000.0, True)

        row = _row(db_env, s.id)
        assert row.entry_fill_price == pytest.approx(70000.0)
        assert row.split_buy_done == 1

    @pytest.mark.asyncio
    async def test_later_piece_does_not_invent_avg(self, db_env, monkeypatch):
        """★고친 자리★ 앞 조각 평단이 0 인데 이번 체결가가 평단으로 적혔다."""
        s = _seed(db_env, qty=10.0, entry_px=0.0, split_count=3, split_done=1,
                  status="entering")
        _arm_buy(monkeypatch, fill_px=68000.0, qty=10.0)

        await eng._split_buy_tranche(s, MagicMock(), 68000.0, False)

        row = _row(db_env, s.id)
        assert row.entry_fill_price == 0.0
        assert row.entry_fill_qty == pytest.approx(20.0)
        assert row.split_buy_done == 2
        assert "산출 안 됨" in _notify_body()
        assert "익절" in (row.last_check_note or "")

    @pytest.mark.asyncio
    async def test_later_piece_with_known_avg_is_unchanged(self, db_env, monkeypatch):
        s = _seed(db_env, qty=10.0, entry_px=70000.0, split_count=3, split_done=1,
                  status="entering")
        _arm_buy(monkeypatch, fill_px=68000.0, qty=10.0)

        await eng._split_buy_tranche(s, MagicMock(), 68000.0, False)

        row = _row(db_env, s.id)
        assert row.entry_fill_price == pytest.approx(69000.0)
        assert "산출 안 됨" not in _notify_body()
