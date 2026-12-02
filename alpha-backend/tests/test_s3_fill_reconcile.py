"""S3 — 체결확인 재폴링 + 재기동 대사(reconciliation) + 보강 차단 2건 테스트.

검증 항목(지시서 S3 + 어드버서리얼 보강 A/B):
  A. ★qty-키 우회 차단★: percent_balance/krw 사이징은 가격 변동으로 qty 가 달라져
     새 멱등키가 생긴다 — submitting(AMBIGUOUS)/acked 행이 있으면 qty 무관 선차단
  B. ★exit 사유 변경 창구 차단★: 미확정(submitting/acked) SELL exit 가 있으면
     다른 reason 의 exit 도 새로 내지 않음(같은 포지션 이중 매도 방지).
     단, 이전 사이클의 미확정 exit 는 현재 사이클을 막지 않는다(스코프 검증)
  1. fill 재폴링: acked 후 get_order_fills 재확인 — 확인 시 filled+fill_qty/price,
     미확인 지정가는 acked 유지(실패 아님 — §178 정직), 부분체결은 acked 유지+기록
  2. 재기동 대사: submitting/acked 행을 체결/미체결 조회로 filled/rejected 확정,
     판단 불가·자격증명 없음은 유지/스킵 + 경고(규칙 6: 단정 금지)
  3. 대사 결과가 ScheduledStrategy 상태와 모순되면 로그로 표면화(§178)
"""
import asyncio
import logging
from datetime import datetime, timezone, timedelta
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
import app.models.models as m
import app.engine.scheduled_strategy_engine as eng
from app.adapters.broker_base import OrderResult
from app.services.order_reservation import execution_idempotency_key

DISCONNECT_MSG = "server disconnected — 주문 접수 여부 불명(재전송 안 함, 대사 필요)"


class CountingBroker:
    """buy/sell 호출을 실측하는 mock 브로커 (get_order_fills 없음 → 재폴링 미대상)."""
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


class FillPollBroker(CountingBroker):
    """get_order_fills 응답 시퀀스를 지정할 수 있는 브로커 (재폴링 검증용)."""

    def __init__(self, fill_results=None, **kw):
        super().__init__(**kw)
        self.fill_calls: list = []
        self._fill_results = list(fill_results or [])

    async def get_order_fills(self, order_no, date_yyyymmdd=""):
        self.fill_calls.append(order_no)
        if self._fill_results:
            return self._fill_results.pop(0)
        return {"found": False, "filled_qty": 0, "filled_price": 0.0,
                "order_qty": 0, "status_name": ""}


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
        u = m.User(username=f"s3_user_{id(over)}", email=f"s3_{id(over)}@t.com",
                   hashed_password="x", is_active=True, is_admin=False)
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
        return s.id, u.id
    finally:
        db.close()


def _load(Session, sid):
    db = Session()
    try:
        s = db.get(m.ScheduledStrategy, sid)
        _ = (s.status, s.entry_fill_price, s.entry_fill_qty, s.cycle_count,
             s.consecutive_failures, s.half_sold)
        db.expunge(s)
        return s
    finally:
        db.close()


def _exec_rows(Session):
    db = Session()
    try:
        return [
            {"id": r.id, "boundary": r.boundary, "status": r.status,
             "action": r.action, "broker_order_no": r.broker_order_no,
             "error": r.error_message, "qty": r.qty,
             "fill_qty": r.fill_qty, "fill_price": r.fill_price,
             "fill_source": r.fill_source}
            for r in db.query(m.OrderExecution).order_by(m.OrderExecution.id).all()
        ]
    finally:
        db.close()


def _mk_exec(Session, sid, uid, *, boundary="entry", action="BUY",
             status="submitting", qty=10.0, order_no=None, day=None,
             error=None):
    """OrderExecution 행 직접 시드 — 재기동 직후(미확정 잔존) 상황 재현."""
    db = Session()
    try:
        day = day or eng._kst_trading_day()
        now = datetime.now(timezone.utc)
        row = m.OrderExecution(
            idempotency_key=execution_idempotency_key(sid, action, boundary, day, qty),
            strategy_id=sid, user_id=uid, action=action, boundary=boundary,
            trading_day=day, qty=qty, req_price=100.0, status=status,
            broker_order_no=order_no, error_message=error,
            created_at=now, updated_at=now,
        )
        db.add(row)
        db.commit()
        db.refresh(row)
        return row.id
    finally:
        db.close()


def _run(coro):
    """스폰된 후처리 task(fill 재폴링/CB 알림)까지 소진한 뒤 반환 — 테스트 결정성."""
    async def _wrap():
        result = await coro
        pending = [t for t in asyncio.all_tasks() if t is not asyncio.current_task()]
        if pending:
            await asyncio.gather(*pending, return_exceptions=True)
        return result
    return asyncio.run(_wrap())


# ── A. ★qty-키 우회 차단★ ─────────────────────────────────────────────────────

class TestQtyKeyBypassBlock:
    def test_ambiguous_submitting_blocks_new_qty_order(self, db_env):
        """krw 사이징: disconnect(submitting) 후 가격이 변해 qty 가 달라져도
        같은 boundary 신규 주문은 나가면 안 된다(멱등키 우회 차단)."""
        Session = db_env
        sid, _uid = _seed_strategy(Session, entry_size_type="krw",
                                   entry_size_value=100_000)
        broker = CountingBroker(
            buy_results=[OrderResult(success=False, message=DISCONNECT_MSG)])

        ok1 = _run(eng._execute_entry(_load(Session, sid), broker, 10_000.0))
        assert ok1 is False
        rows = _exec_rows(Session)
        assert len(rows) == 1 and rows[0]["status"] == "submitting"
        assert rows[0]["qty"] == 10.0  # 100,000 / 10,000

        # 가격 하락 → qty=11 → 새 멱등키 — 그래도 qty 무관 선차단으로 주문 스킵
        ok2 = _run(eng._execute_entry(_load(Session, sid), broker, 9_000.0))
        assert ok2 is False
        assert len(broker.buy_calls) == 1          # ★브로커 buy 1회만★
        assert len(_exec_rows(Session)) == 1       # 새 예약 행도 생기지 않음

    def test_acked_row_blocks_new_qty_order(self, db_env):
        """acked 행(상태 전이 유실로 pending_entry 잔존 가정)도 qty 무관 차단."""
        Session = db_env
        sid, _uid = _seed_strategy(Session, entry_size_type="krw",
                                   entry_size_value=100_000)
        broker = CountingBroker()

        ok1 = _run(eng._execute_entry(_load(Session, sid), broker, 10_000.0))
        assert ok1 is True
        assert _exec_rows(Session)[0]["status"] == "acked"

        # 전략 상태 갱신이 유실돼 재폴링됐다고 가정 — qty 가 달라도 차단
        stale = _load(Session, sid)
        stale.status = "pending_entry"
        ok2 = _run(eng._execute_entry(stale, broker, 9_000.0))
        assert ok2 is False
        assert len(broker.buy_calls) == 1
        assert len(_exec_rows(Session)) == 1


# ── B. ★exit 사유 변경 창구 차단★ ─────────────────────────────────────────────

class TestExitReasonChangeBlock:
    def test_ambiguous_exit_blocks_other_reason_exit(self, db_env):
        Session = db_env
        sid, _uid = _seed_strategy(Session, status="entered",
                                   entry_fill_price=10_000.0, entry_fill_qty=10)
        broker = CountingBroker(
            sell_results=[OrderResult(success=False, message=DISCONNECT_MSG)])

        ok1 = _run(eng._execute_exit(_load(Session, sid), broker, 10_200.0, "take_profit"))
        assert ok1 is False
        rows = _exec_rows(Session)
        assert rows[0]["boundary"] == "exit_take_profit"
        assert rows[0]["status"] == "submitting"

        # 가격 급락 → stop_loss 트리거 — boundary 가 달라도 신규 exit 금지(대사 우선)
        ok2 = _run(eng._execute_exit(_load(Session, sid), broker, 9_000.0, "stop_loss"))
        assert ok2 is False
        assert len(broker.sell_calls) == 1         # ★이중 매도 없음★
        rows = _exec_rows(Session)
        assert len(rows) == 1                      # exit_stop_loss 예약 행도 안 생김

    def test_acked_exit_blocks_other_reason_exit(self, db_env):
        Session = db_env
        sid, _uid = _seed_strategy(Session, status="entered",
                                   entry_fill_price=10_000.0, entry_fill_qty=10)
        broker = CountingBroker()

        ok1 = _run(eng._execute_exit(_load(Session, sid), broker, 10_200.0, "take_profit"))
        assert ok1 is True                          # acked (미체결 지정가일 수 있음)

        stale = _load(Session, sid)
        stale.status = "entered"                    # 상태 전이 유실 가정
        ok2 = _run(eng._execute_exit(stale, broker, 9_000.0, "stop_loss"))
        assert ok2 is False
        assert len(broker.sell_calls) == 1

    def test_previous_cycle_exit_does_not_block_current_cycle(self, db_env):
        """이전 사이클의 영구 미확정(acked) exit 가 다음 사이클 청산을 막으면 안 된다."""
        Session = db_env
        sid, uid = _seed_strategy(Session, status="entered", recursive=True,
                                  cycle_count=1,
                                  entry_fill_price=10_000.0, entry_fill_qty=10)
        # 사이클 0 의 acked exit 잔존 (boundary 에 _c suffix 없음 = cycle 0)
        _mk_exec(Session, sid, uid, boundary="exit_take_profit", action="SELL",
                 status="acked", order_no="OLD1")
        broker = CountingBroker()

        ok = _run(eng._execute_exit(_load(Session, sid), broker, 10_300.0, "take_profit"))
        assert ok is True                           # 현재 사이클(c1)은 정당 실행
        assert len(broker.sell_calls) == 1
        rows = _exec_rows(Session)
        assert [r["boundary"] for r in rows] == ["exit_take_profit", "exit_take_profit_c1"]


# ── 1. fill 재폴링 ────────────────────────────────────────────────────────────

class TestFillRepoll:
    def test_fill_confirmed_marks_filled(self, db_env):
        Session = db_env
        sid, uid = _seed_strategy(Session)
        exec_id = _mk_exec(Session, sid, uid, status="acked", order_no="B1")
        broker = FillPollBroker(fill_results=[
            {"found": False, "filled_qty": 0, "filled_price": 0, "order_qty": 0},
            {"found": True, "filled_qty": 10, "filled_price": 10_050.0, "order_qty": 10},
        ])

        got = asyncio.run(eng._poll_fill_confirm(exec_id, broker, "B1", interval=0))
        assert got is True
        row = _exec_rows(Session)[0]
        assert row["status"] == "filled"
        assert row["fill_qty"] == 10
        assert row["fill_price"] == 10_050.0
        assert len(broker.fill_calls) == 2          # 2번째 시도에서 확정 → 중단

    def test_unfilled_limit_stays_acked_not_failure(self, db_env):
        """5회 미확인 지정가 = 실패가 아니라 정상 — acked 유지(§178)."""
        Session = db_env
        sid, uid = _seed_strategy(Session)
        exec_id = _mk_exec(Session, sid, uid, status="acked", order_no="B1")
        broker = FillPollBroker()                   # 항상 found=False

        got = asyncio.run(eng._poll_fill_confirm(exec_id, broker, "B1", interval=0))
        assert got is False
        assert len(broker.fill_calls) == eng.FILL_POLL_ATTEMPTS  # 5회
        row = _exec_rows(Session)[0]
        assert row["status"] == "acked"             # ★실패로 강등하지 않음★
        # CB 카운터도 오르면 안 된다 (미체결 ≠ 실패)
        assert (_load(Session, sid).consecutive_failures or 0) == 0

    def test_partial_fill_recorded_but_stays_acked(self, db_env):
        Session = db_env
        sid, uid = _seed_strategy(Session)
        exec_id = _mk_exec(Session, sid, uid, status="acked", order_no="B1")
        broker = FillPollBroker(fill_results=[
            {"found": True, "filled_qty": 4, "filled_price": 10_010.0, "order_qty": 10},
        ])

        got = asyncio.run(eng._poll_fill_confirm(exec_id, broker, "B1",
                                                 attempts=1, interval=0))
        assert got is False
        row = _exec_rows(Session)[0]
        assert row["status"] == "acked"             # 부분체결 — filled 승격 금지(정직)
        assert row["fill_qty"] == 4
        assert row["fill_price"] == 10_010.0

    def test_entry_ack_spawns_poll_task_and_confirms(self, db_env, monkeypatch):
        """엔진 주문 경로 통합: acked → 비블로킹 task 재폴링 → filled 확정."""
        Session = db_env
        monkeypatch.setattr(eng, "FILL_POLL_INTERVAL_SEC", 0.0)
        sid, _uid = _seed_strategy(Session)
        broker = FillPollBroker(fill_results=[
            {"found": True, "filled_qty": 10, "filled_price": 10_000.0, "order_qty": 10},
        ])

        ok = _run(eng._execute_entry(_load(Session, sid), broker, 10_000.0))
        assert ok is True
        row = _exec_rows(Session)[0]
        assert row["status"] == "filled"
        assert row["fill_qty"] == 10


# ── 2·3. 재기동 대사 (reconciliation) ─────────────────────────────────────────

def _getter_for(broker):
    async def _getter(instance_id, asset_class):
        return broker
    return _getter


async def _getter_none(instance_id, asset_class):
    return None


class TestReconcile:
    def test_acked_row_reconciled_to_filled_and_contradiction_logged(self, db_env, caplog):
        """acked 행 → 체결 확인 → filled. 전략이 아직 pending_entry 면 모순 경고(§178)."""
        Session = db_env
        sid, uid = _seed_strategy(Session)          # status=pending_entry (모순 상황)
        exec_id = _mk_exec(Session, sid, uid, status="acked", order_no="B1")
        broker = FillPollBroker(fill_results=[
            {"found": True, "filled_qty": 10, "filled_price": 10_100.0, "order_qty": 10},
        ])

        with caplog.at_level(logging.WARNING, logger="app.engine.scheduled_strategy_engine"):
            summary = asyncio.run(
                eng.reconcile_unsettled_executions(broker_getter=_getter_for(broker)))
        assert summary["filled"] == 1
        row = _exec_rows(Session)[0]
        assert row["status"] == "filled" and row["fill_qty"] == 10
        # 모순 표면화 — 조용히 덮지 않는다
        assert any("모순" in r.message for r in caplog.records)

    def test_acked_unfilled_kept_acked(self, db_env):
        """접수 확인 + 체결 0 = 미체결 지정가 정상 — acked 유지."""
        Session = db_env
        sid, uid = _seed_strategy(Session, status="entered")
        _mk_exec(Session, sid, uid, status="acked", order_no="B1")
        broker = FillPollBroker(fill_results=[
            {"found": True, "filled_qty": 0, "filled_price": 0, "order_qty": 10},
        ])

        summary = asyncio.run(
            eng.reconcile_unsettled_executions(broker_getter=_getter_for(broker)))
        assert summary["acked"] == 1
        assert _exec_rows(Session)[0]["status"] == "acked"

    def test_ambiguous_submitting_matched_by_day_orders(self, db_env):
        """주문번호 없는 submitting(AMBIGUOUS) — 당일 목록 1건 매칭 → 확정 + 번호 연결."""
        Session = db_env
        sid, uid = _seed_strategy(Session)
        _mk_exec(Session, sid, uid, status="submitting", qty=10.0,
                 error="AMBIGUOUS_DISCONNECT: 접수 여부 불명")
        broker = FillPollBroker()
        broker.list_day_orders = AsyncMock(return_value=[
            {"order_no": "77001", "symbol": "005930", "side": "BUY",
             "order_qty": 10, "filled_qty": 10, "filled_price": 10_000.0,
             "status_name": "체결"},
        ])

        summary = asyncio.run(
            eng.reconcile_unsettled_executions(broker_getter=_getter_for(broker)))
        assert summary["filled"] == 1
        row = _exec_rows(Session)[0]
        assert row["status"] == "filled"
        assert row["broker_order_no"] == "77001"

    def test_ambiguous_submitting_no_match_confirms_rejected(self, db_env):
        """목록 조회 '성공' + 매칭 0건 = 접수 안 됨 확정 → rejected (+CB 반영)."""
        Session = db_env
        sid, uid = _seed_strategy(Session)
        _mk_exec(Session, sid, uid, status="submitting", qty=10.0)
        broker = FillPollBroker()
        broker.list_day_orders = AsyncMock(return_value=[])   # 성공 + 주문 없음

        summary = asyncio.run(
            eng.reconcile_unsettled_executions(broker_getter=_getter_for(broker)))
        assert summary["rejected"] == 1
        assert _exec_rows(Session)[0]["status"] == "rejected"
        # 대사가 '확정'한 실패는 CB 카운터에 반영된다 (불명 단계에서는 안 셌던 것)
        assert _load(Session, sid).consecutive_failures == 1

    def test_ambiguous_query_failure_keeps_submitting(self, db_env):
        """목록 조회 '실패'(None) — 접수 안 됨으로 단정 금지(규칙 6) → 유지+경고."""
        Session = db_env
        sid, uid = _seed_strategy(Session)
        _mk_exec(Session, sid, uid, status="submitting", qty=10.0)
        broker = FillPollBroker()
        broker.list_day_orders = AsyncMock(return_value=None)  # 조회 실패

        summary = asyncio.run(
            eng.reconcile_unsettled_executions(broker_getter=_getter_for(broker)))
        assert summary["kept"] == 1
        assert _exec_rows(Session)[0]["status"] == "submitting"
        assert (_load(Session, sid).consecutive_failures or 0) == 0

    def test_ambiguous_multiple_candidates_kept(self, db_env):
        """매칭 후보 2건(모호) — 판단 불가 → 유지+경고."""
        Session = db_env
        sid, uid = _seed_strategy(Session)
        _mk_exec(Session, sid, uid, status="submitting", qty=10.0)
        order = {"order_no": "1", "symbol": "005930", "side": "BUY",
                 "order_qty": 10, "filled_qty": 0, "filled_price": 0.0,
                 "status_name": ""}
        broker = FillPollBroker()
        broker.list_day_orders = AsyncMock(return_value=[
            order, {**order, "order_no": "2"}])

        summary = asyncio.run(
            eng.reconcile_unsettled_executions(broker_getter=_getter_for(broker)))
        assert summary["kept"] == 1
        assert _exec_rows(Session)[0]["status"] == "submitting"

    def test_no_broker_credentials_honest_skip(self, db_env, caplog):
        """브로커 자격증명/어댑터 없음 — 정직하게 스킵 + 로그, 행 불변."""
        Session = db_env
        sid, uid = _seed_strategy(Session)
        _mk_exec(Session, sid, uid, status="acked", order_no="B1")

        with caplog.at_level(logging.WARNING, logger="app.engine.scheduled_strategy_engine"):
            summary = asyncio.run(
                eng.reconcile_unsettled_executions(broker_getter=_getter_none))
        assert summary["skipped"] == 1
        assert _exec_rows(Session)[0]["status"] == "acked"
        assert any("자격증명" in r.message for r in caplog.records)

    def test_rejected_exit_vs_exited_strategy_contradiction_logged(self, db_env, caplog):
        """exit rejected 확정인데 전략은 exited — 실포지션 잔존 가능 모순 경고."""
        Session = db_env
        sid, uid = _seed_strategy(Session, status="exited")
        _mk_exec(Session, sid, uid, boundary="exit_take_profit", action="SELL",
                 status="submitting", qty=10.0)
        broker = FillPollBroker()
        broker.list_day_orders = AsyncMock(return_value=[])

        with caplog.at_level(logging.WARNING, logger="app.engine.scheduled_strategy_engine"):
            asyncio.run(eng.reconcile_unsettled_executions(broker_getter=_getter_for(broker)))
        assert any("모순" in r.message and "exited" in r.message for r in caplog.records)

    def test_nothing_unsettled_noop(self, db_env):
        summary = asyncio.run(eng.reconcile_unsettled_executions(broker_getter=_getter_none))
        assert summary["checked"] == 0


# ──────────────────────────────────────────────────────────────────────────────
# 4. list_day_orders 연속조회(페이지네이션) — 어드버서리얼 리뷰 결함 수정 검증
#    KIS inquire-daily-ccld 는 ~100건 단위 연속조회(tr_cont/CTX_AREA). 첫 페이지만
#    보고 "없음"을 반환하면 대사가 rejected 오확정 → 재무장 → 이중주문 창구.
#    규약: 전 페이지 수집 성공=list, 도중 실패/페이지 상한 초과=None(판단 불가).
# ──────────────────────────────────────────────────────────────────────────────

def _kis_page(rows, nk="", tr_cont=""):
    """가짜 httpx 응답 — headers 는 dict(.get 지원), json() 은 KIS 응답 형태."""
    res = MagicMock()
    res.headers = {"tr_cont": tr_cont} if tr_cont else {}
    res.json.return_value = {
        "rt_cd": "0",
        "output1": rows,
        "ctx_area_fk100": "FK" if nk else "",
        "ctx_area_nk100": nk,
    }
    return res


def _row(odno, pdno="005930", qty=1):
    return {"odno": odno, "pdno": pdno, "sll_buy_dvsn_cd": "02",
            "ord_qty": qty, "tot_ccld_qty": 0, "avg_prvs": 0, "ord_unpr": 70000,
            "prcs_stat_name": "접수"}


def _paged_broker():
    from app.adapters.hantu_broker import HantuBroker
    b = HantuBroker(is_mock=True)
    b.token = "tok"
    b.token_expires_at = __import__("time").time() + 86400
    b.app_key, b.app_secret, b.account_no = "k", "s", "1234567801"
    return b


class TestListDayOrdersPagination:
    @pytest.mark.asyncio
    async def test_follows_continuation_and_merges_pages(self):
        """tr_cont=F(계속) → 2페이지 병합 반환. 2페이지에만 있는 주문도 잡힌다."""
        b = _paged_broker()
        pages = [
            _kis_page([_row("0001")], nk="NEXT", tr_cont="F"),
            _kis_page([_row("0002")], nk="", tr_cont="D"),
        ]
        calls = {"n": 0, "params": []}

        async def _get(url, headers=None, params=None):
            calls["params"].append((dict(headers or {}), dict(params or {})))
            res = pages[min(calls["n"], len(pages) - 1)]
            calls["n"] += 1
            return res

        b.client = MagicMock()
        b.client.get = AsyncMock(side_effect=_get)
        out = await b.list_day_orders("20260709")
        assert out is not None and [o["order_no"] for o in out] == ["0001", "0002"]
        # 2번째 요청은 연속조회 규격(tr_cont=N + NK100 전달)이어야 한다
        h2, p2 = calls["params"][1]
        assert h2.get("tr_cont") == "N"
        assert p2.get("CTX_AREA_NK100") == "NEXT"

    @pytest.mark.asyncio
    async def test_endless_continuation_returns_none_not_partial(self):
        """페이지 상한 초과(계속 F) → 부분 리스트가 아니라 None(판단 불가)."""
        b = _paged_broker()
        b.client = MagicMock()
        b.client.get = AsyncMock(return_value=_kis_page([_row("0001")], nk="MORE", tr_cont="F"))
        out = await b.list_day_orders("20260709")
        assert out is None  # ★불완전을 '없음/일부'로 위장하지 않는다(§178)

    @pytest.mark.asyncio
    async def test_mid_page_failure_returns_none(self):
        """2페이지째 rt_cd!=0 → 이미 모은 1페이지가 있어도 None(불완전)."""
        b = _paged_broker()
        bad = MagicMock(); bad.headers = {}; bad.json.return_value = {"rt_cd": "1", "msg1": "오류"}
        pages = [_kis_page([_row("0001")], nk="NEXT", tr_cont="F"), bad]
        seq = {"n": 0}

        async def _get(url, headers=None, params=None):
            res = pages[min(seq["n"], 1)]; seq["n"] += 1
            return res

        b.client = MagicMock()
        b.client.get = AsyncMock(side_effect=_get)
        assert await b.list_day_orders("20260709") is None

    @pytest.mark.asyncio
    async def test_single_page_no_more_returns_list(self):
        """단일 페이지(tr_cont=D, NK 공백) → 정상 리스트(기존 동작 보존)."""
        b = _paged_broker()
        b.client = MagicMock()
        b.client.get = AsyncMock(return_value=_kis_page([_row("0001")], nk="", tr_cont="D"))
        out = await b.list_day_orders("20260709")
        assert out is not None and len(out) == 1


# ──────────────────────────────────────────────────────────────────────────────
# 5. 잔고 교차확인 fill 폴백 (S6 ③ 대응) — daily-ccld stale 시 보유수량으로 corroborate
#    모의서버는 당일체결 조회가 지연돼도 잔고엔 즉시 반영(2026-07-09 S6 라이브 실측).
#    BUY + boundary='entry' 에만 적용, DCA/매도 제외. fill_source='balance' 명시(§178).
# ──────────────────────────────────────────────────────────────────────────────

class _HoldingBroker(FillPollBroker):
    """get_order_fills 는 항상 미확인(stale) + get_holding_qty 로 잔고 응답."""
    def __init__(self, held, **kw):
        super().__init__(**kw)  # fill_results 없음 → 항상 found=False
        self._held = held
        self.holding_calls = []

    async def get_holding_qty(self, symbol):
        self.holding_calls.append(symbol)
        return self._held


class TestBalanceFillFallback:
    def test_entry_buy_confirmed_by_balance_when_ccld_stale(self, db_env):
        """daily-ccld 미확인이어도 보유수량≥주문 → filled(balance-inferred)."""
        Session = db_env
        sid, uid = _seed_strategy(Session)   # symbol 005930
        exec_id = _mk_exec(Session, sid, uid, status="acked", action="BUY",
                           boundary="entry", order_no="B1", qty=10)
        broker = _HoldingBroker(held=10)     # 잔고에 10주 보유 확인
        got = asyncio.run(eng._poll_fill_confirm(exec_id, broker, "B1", interval=0))
        assert got is True
        row = _exec_rows(Session)[0]
        assert row["status"] == "filled"
        assert row["fill_source"] == "balance"
        assert broker.holding_calls == ["005930"]

    def test_insufficient_holding_stays_acked(self, db_env):
        """보유수량 < 주문 → 확정 안 함(acked 유지) — 남의 포지션 오확정 방지."""
        Session = db_env
        sid, uid = _seed_strategy(Session)
        exec_id = _mk_exec(Session, sid, uid, status="acked", action="BUY",
                           boundary="entry", order_no="B1", qty=10)
        broker = _HoldingBroker(held=3)
        got = asyncio.run(eng._poll_fill_confirm(exec_id, broker, "B1", interval=0))
        assert got is False
        assert _exec_rows(Session)[0]["status"] == "acked"

    def test_holding_query_failure_stays_acked(self, db_env):
        """잔고 조회 실패(None=판단 불가) → acked 유지(§178, 단정 금지)."""
        Session = db_env
        sid, uid = _seed_strategy(Session)
        exec_id = _mk_exec(Session, sid, uid, status="acked", action="BUY",
                           boundary="entry", order_no="B1", qty=10)
        broker = _HoldingBroker(held=None)
        got = asyncio.run(eng._poll_fill_confirm(exec_id, broker, "B1", interval=0))
        assert got is False
        assert _exec_rows(Session)[0]["status"] == "acked"

    def test_dca_boundary_skips_balance_check(self, db_env):
        """DCA 차수(entry 아님)는 잔고 교차확인 제외(기존 포지션과 모호) — 조회조차 안 함."""
        Session = db_env
        sid, uid = _seed_strategy(Session)
        exec_id = _mk_exec(Session, sid, uid, status="acked", action="BUY",
                           boundary="dca_t2", order_no="B1", qty=10)
        broker = _HoldingBroker(held=100)    # 잔고 넉넉해도
        got = asyncio.run(eng._poll_fill_confirm(exec_id, broker, "B1", interval=0))
        assert got is False
        assert broker.holding_calls == []    # ★get_holding_qty 호출 자체가 없어야
        assert _exec_rows(Session)[0]["status"] == "acked"


class TestGetHoldingQtyParsing:
    @pytest.mark.asyncio
    async def test_parses_output1_and_matches_symbol(self):
        from app.adapters.hantu_broker import HantuBroker
        b = HantuBroker(is_mock=True)
        b.token = "t"; b.token_expires_at = __import__("time").time() + 86400
        b.app_key = b.app_secret = "x"; b.account_no = "1234567801"
        res = MagicMock(); res.headers = {}
        res.json.return_value = {"rt_cd": "0", "ctx_area_nk100": "",
            "output1": [{"pdno": "005930", "hldg_qty": "10", "pchs_avg_pric": "70000", "evlu_amt": "700000"},
                        {"pdno": "000660", "hldg_qty": "0"}]}  # 0주는 제외
        b.client = MagicMock(); b.client.get = AsyncMock(return_value=res)
        assert await b.get_holding_qty("005930") == 10
        assert await b.get_holding_qty("000660") == 0   # hldg_qty 0 → 미보유 확정
        assert await b.get_holding_qty("999999") == 0   # 목록에 없음 → 미보유 확정

    @pytest.mark.asyncio
    async def test_query_failure_returns_none(self):
        from app.adapters.hantu_broker import HantuBroker
        b = HantuBroker(is_mock=True)
        b.token = "t"; b.token_expires_at = __import__("time").time() + 86400
        b.app_key = b.app_secret = "x"; b.account_no = "1234567801"
        res = MagicMock(); res.headers = {}; res.json.return_value = {"rt_cd": "1", "msg1": "오류"}
        b.client = MagicMock(); b.client.get = AsyncMock(return_value=res)
        assert await b.get_holding_qty("005930") is None   # 실패 = None (0 아님)
