"""S2 — 엔진 주문 지점 멱등 예약 통합 + ack/fill 상태 분리 테스트.

검증 항목(지시서 S2 완료판정):
  1. 같은 전략·같은 boundary 로 _execute_entry 2회 연속 호출 → 브로커 buy 는 1회만
  2. ack ≠ fill: 접수 성공은 'acked'(filled 아님) + broker_order_no 기록 (§178)
  3. ★disconnect 특칙★: msg_cd=DISCONNECTED(접수 여부 불명)는 rejected 가 아니라
     submitting 유지(+메모) → 재진입 시 주문 스킵(멱등)이 이중주문을 자동 차단
  4. rejected/failed 는 '접수 안 됨 확정'이므로 정당한 재시도 허용(예약 재무장)
  5. 반복매매 재무장(_maybe_recurse 실경로) 후 재진입은 새 boundary(entry_c{n})로
     정당히 실행 — 멱등이 정당한 재실행을 막으면 안 된다
  6. exit/dca/half_sell/split_buy 각 지점의 boundary 명명 + stale 상태 재실행 차단
"""
import asyncio
from datetime import datetime, timezone, timedelta
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
import app.models.models as m
import app.engine.scheduled_strategy_engine as eng
from app.adapters.broker_base import OrderResult


# S5 hantu_broker 가 disconnect 시 돌려주는 실제 메시지 형태 (msg_cd=DISCONNECTED → OrderResult.message)
DISCONNECT_MSG = "server disconnected — 주문 접수 여부 불명(재전송 안 함, 대사 필요)"


class CountingBroker:
    """buy/sell 호출 횟수를 세는 mock 브로커 — 응답 시퀀스 지정 가능(§178: 실호출 실측)."""
    is_mock = True

    def __init__(self, buy_results=None, sell_results=None):
        self.buy_calls: list = []
        self.sell_calls: list = []
        self._buy_results = list(buy_results or [])
        self._sell_results = list(sell_results or [])

    async def buy(self, code, qty, price, order_type="지정가"):
        self.buy_calls.append((code, qty, price))
        if self._buy_results:
            r = self._buy_results.pop(0)
            if isinstance(r, Exception):
                raise r
            return r
        return OrderResult(success=True, order_no=f"B{len(self.buy_calls)}",
                           filled_qty=int(qty), filled_price=price)

    async def sell(self, code, qty, price, order_type="지정가"):
        self.sell_calls.append((code, qty, price))
        if self._sell_results:
            r = self._sell_results.pop(0)
            if isinstance(r, Exception):
                raise r
            return r
        return OrderResult(success=True, order_no=f"S{len(self.sell_calls)}",
                           filled_qty=int(qty), filled_price=price)


@pytest.fixture
def db_env(monkeypatch):
    """인메모리 SQLite + 엔진 SessionLocal 치환 (알림/감사는 외부 부수효과라 mock)."""
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(eng, "SessionLocal", Session)
    monkeypatch.setattr(eng, "_audit_real_order", MagicMock())
    monkeypatch.setattr(eng, "_notify", AsyncMock())
    yield Session
    engine.dispose()


def _seed_strategy(Session, **over):
    db = Session()
    try:
        u = m.User(username="s2_user", email="s2@t.com", hashed_password="x",
                   is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        base = dict(
            user_id=u.id, instance_id=1, asset_class="stock",
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="market",
            entry_size_type="shares", entry_size_value=10,
            take_profit_pct=2.0, stop_loss_pct=99.0, use_market_exit=True,
            status="pending_entry", expires_at=now + timedelta(days=3),
            user_consent_at=now,
        )
        base.update(over)
        s = m.ScheduledStrategy(**base)
        db.add(s)
        db.commit()
        db.refresh(s)
        return s.id
    finally:
        db.close()


def _load(Session, sid):
    db = Session()
    try:
        s = db.get(m.ScheduledStrategy, sid)
        _ = (s.status, s.entry_fill_price, s.entry_fill_qty, s.dca_current_tier,
             s.half_sold, s.cycle_count, s.split_buy_done, s.split_sell_done)
        db.expunge(s)
        return s
    finally:
        db.close()


def _exec_rows(Session):
    db = Session()
    try:
        return [
            {"boundary": r.boundary, "status": r.status, "action": r.action,
             "broker_order_no": r.broker_order_no, "error": r.error_message,
             "qty": r.qty, "trading_day": r.trading_day}
            for r in db.query(m.OrderExecution).order_by(m.OrderExecution.id).all()
        ]
    finally:
        db.close()


def _update(Session, sid, **fields):
    db = Session()
    try:
        s = db.get(m.ScheduledStrategy, sid)
        for k, v in fields.items():
            setattr(s, k, v)
        db.commit()
    finally:
        db.close()


# ── 1+2. entry 멱등 + ack≠fill ─────────────────────────────────────────────────

class TestEntryIdempotency:
    def test_same_boundary_twice_buy_called_once(self, db_env):
        Session = db_env
        sid = _seed_strategy(Session)
        broker = CountingBroker()

        ok1 = asyncio.run(eng._execute_entry(_load(Session, sid), broker, 10000.0))
        assert ok1 is True
        # 같은 전략·같은 boundary 재호출(중복 폴링/재기동 시나리오) — 주문 스킵
        ok2 = asyncio.run(eng._execute_entry(_load(Session, sid), broker, 10000.0))
        assert ok2 is False
        assert len(broker.buy_calls) == 1  # ★브로커 buy 1회만★

        rows = _exec_rows(Session)
        assert len(rows) == 1
        assert rows[0]["boundary"] == "entry"
        assert rows[0]["action"] == "BUY"
        # ack ≠ fill — 접수는 'acked' 이지 'filled' 가 아니다(§178, fill 확정은 S3)
        assert rows[0]["status"] == "acked"
        assert rows[0]["broker_order_no"] == "B1"


# ── 3. ★disconnect 특칙★ (접수 여부 불명 = ambiguous) ──────────────────────────

class TestDisconnectAmbiguous:
    def test_disconnect_keeps_submitting_and_blocks_reentry(self, db_env):
        Session = db_env
        sid = _seed_strategy(Session)
        broker = CountingBroker(
            buy_results=[OrderResult(success=False, message=DISCONNECT_MSG)])

        ok = asyncio.run(eng._execute_entry(_load(Session, sid), broker, 10000.0))
        assert ok is False

        rows = _exec_rows(Session)
        assert len(rows) == 1
        # rejected/failed 로 단정하지 않음 — submitting 유지 + ambiguous 메모
        assert rows[0]["status"] == "submitting"
        assert "AMBIGUOUS" in (rows[0]["error"] or "")
        assert "접수 여부 불명" in (rows[0]["error"] or "")

        # 재진입 폴링 — submitting 예약이 남아 있으므로 주문 스킵 = 이중주문 자동 방지
        ok2 = asyncio.run(eng._execute_entry(_load(Session, sid), broker, 10000.0))
        assert ok2 is False
        assert len(broker.buy_calls) == 1

    def test_disconnect_detection_shapes(self):
        # dict(msg_cd) / OrderResult(message) 양쪽 형태 인식 + 일반 거절은 미탐
        assert eng._is_disconnect_result({"rt_cd": "1", "msg_cd": "DISCONNECTED"}) is True
        assert eng._is_disconnect_result(
            OrderResult(success=False, message=DISCONNECT_MSG)) is True
        assert eng._is_disconnect_result(
            OrderResult(success=False, message="잔액 부족")) is False
        assert eng._is_disconnect_result({"rt_cd": "1", "msg_cd": "APBK0918"}) is False
        assert eng._is_disconnect_result(None) is False


# ── 4. rejected/failed 는 정당한 재시도 허용 ────────────────────────────────────

class TestRetryAfterDefiniteFailure:
    def test_rejected_then_retry_allowed(self, db_env):
        Session = db_env
        sid = _seed_strategy(Session)
        broker = CountingBroker(
            buy_results=[OrderResult(success=False, message="잔액 부족")])

        ok1 = asyncio.run(eng._execute_entry(_load(Session, sid), broker, 10000.0))
        assert ok1 is False
        rows = _exec_rows(Session)
        assert rows[0]["status"] == "rejected"
        assert "잔액 부족" in (rows[0]["error"] or "")  # 브로커 원문 보존

        # 접수 안 됨이 '확정'된 거절 → 다음 폴링 재시도는 정당 (예약 재무장 후 진행)
        ok2 = asyncio.run(eng._execute_entry(_load(Session, sid), broker, 10000.0))
        assert ok2 is True
        assert len(broker.buy_calls) == 2
        rows = _exec_rows(Session)
        assert len(rows) == 1               # 행은 1개(재무장) — 신규 행 아님
        assert rows[0]["status"] == "acked"

    def test_exception_marks_failed_then_retry_allowed(self, db_env):
        Session = db_env
        sid = _seed_strategy(Session)
        broker = CountingBroker(buy_results=[RuntimeError("boom")])

        ok1 = asyncio.run(eng._execute_entry(_load(Session, sid), broker, 10000.0))
        assert ok1 is False
        rows = _exec_rows(Session)
        assert rows[0]["status"] == "failed"
        assert "boom" in (rows[0]["error"] or "")

        ok2 = asyncio.run(eng._execute_entry(_load(Session, sid), broker, 10000.0))
        assert ok2 is True
        assert len(broker.buy_calls) == 2


# ── 5. 반복매매 재무장 후 재진입 = 새 boundary 로 정당 실행 ───────────────────────

class TestRecursiveRearmNewBoundary:
    def test_rearm_reenters_with_new_boundary(self, db_env):
        Session = db_env
        sid = _seed_strategy(Session, recursive=True, recursive_max_cycles=0)
        broker = CountingBroker()

        ok1 = asyncio.run(eng._execute_entry(_load(Session, sid), broker, 10000.0))
        assert ok1 is True

        # 실제 재무장 경로(_maybe_recurse) 사용 — exited 후 pending_entry 복귀 + cycle_count 증가
        _update(Session, sid, status="exited")
        asyncio.run(eng._maybe_recurse(_load(Session, sid), 10200.0))
        s2 = _load(Session, sid)
        assert s2.status == "pending_entry" and s2.cycle_count == 1

        # 같은 거래일 재진입 — 새 boundary(entry_c1)라 멱등에 막히지 않고 정당 실행
        ok2 = asyncio.run(eng._execute_entry(s2, broker, 10000.0))
        assert ok2 is True
        assert len(broker.buy_calls) == 2

        rows = _exec_rows(Session)
        assert [r["boundary"] for r in rows] == ["entry", "entry_c1"]
        assert all(r["status"] == "acked" for r in rows)


# ── 6. exit / dca / half_sell / split_buy 지점별 멱등 ───────────────────────────

class TestExitIdempotency:
    def test_exit_same_reason_twice_sell_once(self, db_env):
        Session = db_env
        sid = _seed_strategy(Session, status="entered",
                             entry_fill_price=10000.0, entry_fill_qty=10)
        broker = CountingBroker()

        ok1 = asyncio.run(eng._execute_exit(_load(Session, sid), broker, 10200.0, "take_profit"))
        assert ok1 is True
        # 중복 폴링/재기동으로 같은 청산이 다시 호출돼도 주문은 스킵
        ok2 = asyncio.run(eng._execute_exit(_load(Session, sid), broker, 10200.0, "take_profit"))
        assert ok2 is False
        assert len(broker.sell_calls) == 1

        rows = _exec_rows(Session)
        assert len(rows) == 1
        assert rows[0]["boundary"] == "exit_take_profit"
        assert rows[0]["action"] == "SELL"
        assert rows[0]["status"] == "acked"


class TestDcaIdempotency:
    def test_dca_tier_boundary_and_stale_skip(self, db_env):
        Session = db_env
        sid = _seed_strategy(Session, status="entered",
                             entry_fill_price=10000.0, entry_fill_qty=10,
                             dca_max_tiers=3, dca_drop_pct=5.0, dca_multiplier=1.0,
                             dca_current_tier=1, dca_last_fill_price=10000.0)
        broker = CountingBroker()

        ok1 = asyncio.run(eng._execute_dca_add(_load(Session, sid), broker, 9500.0))
        assert ok1 is True

        # 상태 갱신 전 크래시/중복 폴링을 가정한 stale 객체(tier 그대로 1) 재실행 — 스킵
        s_stale = _load(Session, sid)
        s_stale.dca_current_tier = 1
        ok2 = asyncio.run(eng._execute_dca_add(s_stale, broker, 9500.0))
        assert ok2 is False
        assert len(broker.buy_calls) == 1

        rows = _exec_rows(Session)
        assert len(rows) == 1
        assert rows[0]["boundary"] == "dca_t2"


class TestHalfSellIdempotency:
    def test_half_sell_stale_qty_skip(self, db_env):
        Session = db_env
        sid = _seed_strategy(Session, status="entered", half_sell_pct=1.0,
                             entry_fill_price=10000.0, entry_fill_qty=10)
        broker = CountingBroker()

        ok1 = asyncio.run(eng._execute_half_sell(_load(Session, sid), broker, 10200.0))
        assert ok1 is True

        # 상태 갱신 전 크래시를 가정한 stale 객체(수량/half_sold 원복) 재실행 — 스킵
        s_stale = _load(Session, sid)
        s_stale.entry_fill_qty = 10
        s_stale.half_sold = False
        ok2 = asyncio.run(eng._execute_half_sell(s_stale, broker, 10200.0))
        assert ok2 is False
        assert len(broker.sell_calls) == 1

        rows = _exec_rows(Session)
        assert len(rows) == 1
        assert rows[0]["boundary"] == "half_sell"
        assert rows[0]["qty"] == 5.0


class TestSplitBuyIdempotency:
    def test_split_buy_stale_skip_but_next_tranche_allowed(self, db_env):
        Session = db_env
        sid = _seed_strategy(Session, split_buy_count=3, split_buy_interval_sec=0,
                             entry_size_type="shares", entry_size_value=9)
        broker = CountingBroker()

        asyncio.run(eng._split_buy_tranche(_load(Session, sid), broker, 100.0, first=True))
        assert len(broker.buy_calls) == 1

        # 상태 갱신 전 크래시를 가정한 stale 객체(done=0) 재실행 — split_buy_1 예약이 차단
        s_stale = _load(Session, sid)
        s_stale.split_buy_done = 0
        asyncio.run(eng._split_buy_tranche(s_stale, broker, 100.0, first=True))
        assert len(broker.buy_calls) == 1

        # 정상 진행(다음 조각 split_buy_2)은 실행 — 멱등이 정당한 진행을 막지 않음
        asyncio.run(eng._split_buy_tranche(_load(Session, sid), broker, 100.0, first=False))
        assert len(broker.buy_calls) == 2

        rows = _exec_rows(Session)
        assert [r["boundary"] for r in rows] == ["split_buy_1", "split_buy_2"]
