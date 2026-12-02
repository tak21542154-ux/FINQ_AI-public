"""S4 — Circuit Breaker (연속 최종실패 자동 정지) 테스트.

검증 항목(지시서 S4 완료판정):
  1. rejected/failed(최종 실패)마다 consecutive_failures +1, acked 성공 시 0 리셋
  2. 3회 도달 → status='paused' + exit_reason='circuit_breaker' + 알림 1회
     (★자동 재개 없음★ — 수동 재개)
  3. ★이중 계산 금지★: 브로커 호출 1회(최종 결과 1건) = 카운트 1회
     (rate-limit 재시도는 _send_order 내부에서 소화되어 여기 안 옴)
  4. AMBIGUOUS(접수 여부 불명)는 실패로 세지 않음(대사가 확정할 때 반영)
  5. 알림 발송 실패해도 paused 유지 (fail-safe)
  6. paused 전략은 폴링(ACTIVE_STATUSES)에서 제외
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

DISCONNECT_MSG = "server disconnected — 주문 접수 여부 불명(재전송 안 함, 대사 필요)"


class CountingBroker:
    is_mock = True

    def __init__(self, buy_results=None):
        self.buy_calls: list = []
        self._buy_results = list(buy_results or [])

    async def buy(self, code, qty, price, order_type="지정가"):
        self.buy_calls.append((code, qty, price))
        if self._buy_results:
            r = self._buy_results.pop(0)
            if isinstance(r, Exception):
                raise r
            return r
        return OrderResult(success=True, order_no=f"B{len(self.buy_calls)}",
                           filled_qty=int(qty), filled_price=price)


@pytest.fixture
def db_env(monkeypatch):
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
        u = m.User(username="s4_user", email="s4@t.com", hashed_password="x",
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
        _ = (s.status, s.consecutive_failures, s.exit_reason, s.note,
             s.entry_fill_price, s.entry_fill_qty, s.cycle_count)
        db.expunge(s)
        return s
    finally:
        db.close()


def _run(coro):
    """스폰된 후처리 task(CB 알림 등)까지 소진 — 알림 호출 실측의 결정성 보장."""
    async def _wrap():
        result = await coro
        pending = [t for t in asyncio.all_tasks() if t is not asyncio.current_task()]
        if pending:
            await asyncio.gather(*pending, return_exceptions=True)
        return result
    return asyncio.run(_wrap())


REJECT = OrderResult(success=False, message="잔액 부족")


class TestCircuitBreakerTrip:
    def test_three_consecutive_rejects_pause_and_alert_once(self, db_env):
        Session = db_env
        sid = _seed_strategy(Session)
        broker = CountingBroker(buy_results=[REJECT, REJECT, REJECT])

        for _ in range(3):
            ok = _run(eng._execute_entry(_load(Session, sid), broker, 10_000.0))
            assert ok is False
        assert len(broker.buy_calls) == 3           # rejected 는 정당 재시도(재무장) 허용

        s = _load(Session, sid)
        assert s.consecutive_failures == eng.CB_MAX_CONSECUTIVE_FAILURES == 3
        assert s.status == "paused"                 # ★자동 정지★
        assert s.exit_reason == "circuit_breaker"   # 사유 기록
        assert "자동 재개 없음" in (s.note or "")     # 수동 재개 안내
        assert eng._notify.await_count == 1         # 알림 1회
        title = eng._notify.await_args.args[0]
        assert "서킷브레이커" in title

        # 4번째 폴링이 와도(방어선: 폴링 제외가 1차) 카운터/주문이 더 나가는지 확인 —
        # paused 전략은 루프 쿼리에서 제외되므로 실제로는 호출 자체가 없다(아래 테스트).

    def test_two_failures_then_success_resets_counter(self, db_env):
        Session = db_env
        sid = _seed_strategy(Session)
        broker = CountingBroker(buy_results=[REJECT, RuntimeError("boom")])

        _run(eng._execute_entry(_load(Session, sid), broker, 10_000.0))   # rejected +1
        _run(eng._execute_entry(_load(Session, sid), broker, 10_000.0))   # failed  +1
        assert _load(Session, sid).consecutive_failures == 2

        ok = _run(eng._execute_entry(_load(Session, sid), broker, 10_000.0))  # acked
        assert ok is True
        s = _load(Session, sid)
        assert s.consecutive_failures == 0          # ★성공 시 리셋★
        assert s.status == "entered"                # paused 아님
        assert eng._notify.await_count >= 0         # CB 알림은 없어야 하나 진입 알림은 별개
        # CB 발동 알림(서킷브레이커)이 없었는지 확인
        for call in eng._notify.await_args_list:
            assert "서킷브레이커" not in call.args[0]

    def test_single_final_reject_counts_exactly_once(self, db_env):
        """★이중 계산 금지★ — 브로커 최종 결과 1건 = 카운트 1 (rate-limit 내부 재시도 무관)."""
        Session = db_env
        sid = _seed_strategy(Session)
        broker = CountingBroker(buy_results=[REJECT])

        _run(eng._execute_entry(_load(Session, sid), broker, 10_000.0))
        s = _load(Session, sid)
        assert s.consecutive_failures == 1
        assert s.status == "pending_entry"          # 1회로는 정지 안 함

    def test_ambiguous_disconnect_not_counted(self, db_env):
        """접수 여부 불명(AMBIGUOUS)은 실패 카운트 제외 — 대사가 확정할 때 반영."""
        Session = db_env
        sid = _seed_strategy(Session)
        broker = CountingBroker(
            buy_results=[OrderResult(success=False, message=DISCONNECT_MSG)])

        _run(eng._execute_entry(_load(Session, sid), broker, 10_000.0))
        s = _load(Session, sid)
        assert (s.consecutive_failures or 0) == 0   # ★불명 ≠ 실패★
        assert s.status == "pending_entry"

    def test_alert_failure_keeps_paused_fail_safe(self, db_env, monkeypatch):
        """알림 발송이 죽어도 paused 는 유지 (paused 커밋이 알림보다 먼저)."""
        Session = db_env
        monkeypatch.setattr(eng, "_notify",
                            AsyncMock(side_effect=RuntimeError("telegram down")))
        sid = _seed_strategy(Session)
        broker = CountingBroker(buy_results=[REJECT, REJECT, REJECT])

        for _ in range(3):
            _run(eng._execute_entry(_load(Session, sid), broker, 10_000.0))

        s = _load(Session, sid)
        assert s.status == "paused"                 # ★fail-safe★
        assert s.exit_reason == "circuit_breaker"


class TestPausedExcludedFromPolling:
    def test_paused_not_in_active_statuses(self):
        assert "paused" not in eng.ACTIVE_STATUSES
        # 자동 재개 경로가 엔진에 없음을 상수로 재확인 (재개는 사용자 수동)
        assert set(eng.ACTIVE_STATUSES) == {"pending_entry", "entered", "entering", "exiting"}

    def test_loop_query_excludes_paused_strategy(self, db_env):
        """run_scheduled_strategy_loop 가 쓰는 것과 동일한 쿼리로 paused 제외 실측."""
        Session = db_env
        sid_active = _seed_strategy(Session)
        db = Session()
        try:
            s2 = m.ScheduledStrategy(
                user_id=1, instance_id=1, asset_class="stock", symbol="000660",
                entry_condition_type="market", entry_size_type="shares",
                entry_size_value=1, status="paused", exit_reason="circuit_breaker",
                consecutive_failures=3,
                expires_at=datetime.now(timezone.utc) + timedelta(days=3),
                user_consent_at=datetime.now(timezone.utc),
            )
            db.add(s2)
            db.commit()
            active = db.query(m.ScheduledStrategy).filter(
                m.ScheduledStrategy.status.in_(list(eng.ACTIVE_STATUSES))
            ).all()
            ids = {s.id for s in active}
            assert sid_active in ids
            assert s2.id not in ids                 # ★paused 폴링 제외★
        finally:
            db.close()
