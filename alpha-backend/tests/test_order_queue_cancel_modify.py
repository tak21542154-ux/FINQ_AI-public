"""
정정/취소 + OrderQueue 상태전이 + 이중주문 방지(멱등) 테스트
(test_order_queue_cancel_modify.py — Day5 코드측 마무리)

커버 범위:
1) OrderQueue 체결/미체결 상태전이 정확성 (실 in-memory SQLite 로 컬럼 영속 검증)
   - pending → executing → filled (executed_at / filled_qty / filled_price / broker_order_no)
   - pending → failed
2) 이중주문 방지(멱등): 같은 order_number 가 이미 _pending 에 있으면
   _recover_pending_orders 가 재-enqueue(재주문) 하지 않는다.
3) hantu_broker.modify_order/cancel_order 요청 바디(mock httpx):
   - 정정 RVSE_CNCL_DVSN_CD=01, QTY_ALL_ORD_YN=N, ORD_UNPR 호가단위 정렬
   - 취소 RVSE_CNCL_DVSN_CD=02, QTY_ALL_ORD_YN=Y, 잔량전부(ORD_QTY=0)
   - 거부(rt_cd!=0) 시 정직하게 success=False (§178)

주의: KIS 실주문 정정/취소는 이미 라이브 검증됨. 여기선 코드 레벨(요청 규격/상태전이/멱등)만 채운다.
"""

import asyncio
import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool


# ─────────────────────────────────────────────────────────────────────────────
# 공통 픽스처
# ─────────────────────────────────────────────────────────────────────────────

@pytest.fixture(autouse=True)
def reset_order_engine_singleton():
    """OrderEngine 싱글턴 리셋 — _pending 상태 누수 방지(테스트 격리)."""
    from app.engine import order_engine as oe_mod
    oe_mod.OrderEngine._instance = None
    yield
    oe_mod.OrderEngine._instance = None


@pytest.fixture
def real_session_factory():
    """격리된 in-memory SQLite 세션 팩토리 — 실제 컬럼 영속을 검증하기 위함.

    StaticPool 로 동일 커넥션 공유(:memory: 필수). order_engine 의 헬퍼는
    모듈 전역 SessionLocal() 을 호출하므로 이 팩토리로 patch 한다.
    """
    from app.db.database import Base
    import app.models.models  # noqa: F401 — 모델 등록(테이블 메타데이터)

    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    Factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    yield Factory
    engine.dispose()


def _make_task(order_number="ORDQ1", order_type="BUY", qty=5, price=70000.0, queue_id=None):
    from app.engine.order_engine import OrderTask
    t = OrderTask(
        queue_id=queue_id if queue_id is not None else 0,
        order_number=order_number,
        user_id=1,
        stock_code="005930",
        stock_name="삼성전자",
        order_type=order_type,
        order_price=price,
        order_quantity=qty,
    )
    return t


def _insert_order_queue(Factory, order_number="ORDQ1", status="pending",
                        order_type="BUY", qty=5, price=70000.0):
    """OrderQueue pending 행을 실제로 INSERT 하고 id 반환."""
    from app.models.models import OrderQueue
    db = Factory()
    try:
        oq = OrderQueue(
            order_number=order_number,
            user_id=1,
            stock_code="005930",
            stock_name="삼성전자",
            order_type=order_type,
            order_price=price,
            order_quantity=qty,
            status=status,
        )
        db.add(oq)
        db.commit()
        db.refresh(oq)
        return oq.id
    finally:
        db.close()


# ─────────────────────────────────────────────────────────────────────────────
# 1) OrderQueue 상태 전이 정확성 (실 DB)
# ─────────────────────────────────────────────────────────────────────────────

class TestOrderQueueStateTransition:
    """pending → executing → filled / failed — 실제 컬럼 영속 검증."""

    def _status(self, Factory, qid):
        from app.models.models import OrderQueue
        db = Factory()
        try:
            return db.query(OrderQueue).filter(OrderQueue.id == qid).first()
        finally:
            db.close()

    @pytest.mark.asyncio
    async def test_pending_to_executing(self, real_session_factory):
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()
        qid = _insert_order_queue(real_session_factory, "ORDQ_EXEC", status="pending")

        with patch("app.engine.order_engine.SessionLocal", real_session_factory):
            await engine._update_queue_status(qid, "executing")

        oq = self._status(real_session_factory, qid)
        assert oq.status == "executing"
        assert oq.executed_at is None  # executing 은 체결시각 미기록

    @pytest.mark.asyncio
    async def test_update_status_filled_sets_executed_at(self, real_session_factory):
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()
        qid = _insert_order_queue(real_session_factory, "ORDQ_FILL", status="executing")

        with patch("app.engine.order_engine.SessionLocal", real_session_factory):
            await engine._update_queue_status(qid, "filled")

        oq = self._status(real_session_factory, qid)
        assert oq.status == "filled"
        assert oq.executed_at is not None  # filled 는 체결시각 기록

    @pytest.mark.asyncio
    async def test_broker_order_no_persists(self, real_session_factory):
        """증권사 주문번호 컬럼이 실제로 영속되는지(정정/취소·대사에 필수)."""
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()
        qid = _insert_order_queue(real_session_factory, "ORDQ_BRNO", status="executing")

        with patch("app.engine.order_engine.SessionLocal", real_session_factory):
            await engine._update_broker_order_no(qid, "KIS-ODNO-0001")

        oq = self._status(real_session_factory, qid)
        assert oq.broker_order_no == "KIS-ODNO-0001"

    @pytest.mark.asyncio
    async def test_mark_order_filled_records_fill_columns(self, real_session_factory):
        """_mark_order_filled — filled_qty/filled_price/executed_at 정확 기록.

        일치하는 Order 행이 없으면 Order/Holding 갱신은 건너뛰고 OrderQueue 만 체결 처리
        (컬럼 정확성만 격리 검증)."""
        from app.engine.order_engine import OrderEngine
        from app.adapters.broker_base import OrderResult
        engine = OrderEngine()
        qid = _insert_order_queue(real_session_factory, "ORDQ_MARK", status="executing",
                                  qty=10, price=70000.0)
        task = _make_task("ORDQ_MARK", qty=10, price=70000.0, queue_id=qid)

        result = OrderResult(success=True)
        result.order_no = "KIS-ODNO-0002"
        result.filled_qty = 7          # 부분 체결
        result.filled_price = 70100.0

        with patch("app.engine.order_engine.SessionLocal", real_session_factory), \
             patch("app.engine.order_engine.schedule_async_notify"):
            await engine._mark_order_filled(task, result)

        oq = self._status(real_session_factory, qid)
        assert oq.status == "filled"
        assert oq.filled_qty == 7
        assert oq.filled_price == 70100.0
        assert oq.executed_at is not None

    @pytest.mark.asyncio
    async def test_mark_order_filled_defaults_to_task_qty_when_result_zero(self, real_session_factory):
        """result.filled_qty 가 0/None 이면 task 주문수량으로 폴백(체결 컬럼 NULL 방지)."""
        from app.engine.order_engine import OrderEngine
        from app.adapters.broker_base import OrderResult
        engine = OrderEngine()
        qid = _insert_order_queue(real_session_factory, "ORDQ_DEF", status="executing",
                                  qty=4, price=50000.0)
        task = _make_task("ORDQ_DEF", qty=4, price=50000.0, queue_id=qid)

        result = OrderResult(success=True)
        result.order_no = "KIS-ODNO-0003"
        result.filled_qty = 0          # 즉시 체결 수량 미보고
        result.filled_price = 0.0

        with patch("app.engine.order_engine.SessionLocal", real_session_factory), \
             patch("app.engine.order_engine.schedule_async_notify"):
            await engine._mark_order_filled(task, result)

        oq = self._status(real_session_factory, qid)
        assert oq.status == "filled"
        assert oq.filled_qty == 4          # task 수량 폴백
        assert oq.filled_price == 50000.0

    @pytest.mark.asyncio
    async def test_pending_to_failed(self, real_session_factory):
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()
        qid = _insert_order_queue(real_session_factory, "ORDQ_FAIL", status="executing")

        with patch("app.engine.order_engine.SessionLocal", real_session_factory):
            await engine._update_queue_status(qid, "failed")

        oq = self._status(real_session_factory, qid)
        assert oq.status == "failed"
        assert oq.executed_at is None  # 실패는 체결시각 없음

    @pytest.mark.asyncio
    async def test_full_lifecycle_via_execute_with_retry(self, real_session_factory):
        """_execute_with_retry 성공 경로 — 최종 상태가 filled, _pending 에서 제거."""
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()
        qid = _insert_order_queue(real_session_factory, "ORDQ_LIFE", status="pending")
        task = _make_task("ORDQ_LIFE", queue_id=qid)
        engine._pending[task.order_number] = task

        with patch("app.engine.order_engine.SessionLocal", real_session_factory), \
             patch.object(engine, "_execute_order", new_callable=AsyncMock, return_value=True), \
             patch.object(engine, "_log", new_callable=AsyncMock):
            await engine._execute_with_retry(task)

        oq = self._status(real_session_factory, qid)
        assert oq.status == "filled"
        assert task.order_number not in engine._pending

    @pytest.mark.asyncio
    async def test_full_lifecycle_failure_via_execute_with_retry(self, real_session_factory):
        """_execute_with_retry 최종 실패 — 상태 failed, _pending 제거, 관리자 알림."""
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()
        qid = _insert_order_queue(real_session_factory, "ORDQ_LIFEF", status="pending")
        task = _make_task("ORDQ_LIFEF", queue_id=qid)
        engine._pending[task.order_number] = task

        with patch("app.engine.order_engine.SessionLocal", real_session_factory), \
             patch.object(engine, "_execute_order", new_callable=AsyncMock,
                          side_effect=RuntimeError("체결 실패")), \
             patch.object(engine, "_log", new_callable=AsyncMock), \
             patch.object(engine, "_notify_admin_failure", new_callable=AsyncMock) as notify, \
             patch("asyncio.sleep", new_callable=AsyncMock):
            await engine._execute_with_retry(task)

        oq = self._status(real_session_factory, qid)
        assert oq.status == "failed"
        assert task.order_number not in engine._pending
        notify.assert_called_once_with(task)


# ─────────────────────────────────────────────────────────────────────────────
# 2) 이중주문 방지(멱등) — 같은 주문이 이미 in-flight면 재주문 금지
# ─────────────────────────────────────────────────────────────────────────────

class TestDoubleOrderPrevention:
    """OrderEngine 의 멱등 가드: order_engine.py:432-434
    `if oq.order_number in self._pending: continue`
    — enqueue 직후 복구 루프가 돌아도 같은 주문을 두 번 처리하지 않는다.
    """

    def _make_oq(self, id, order_number, status="pending"):
        oq = MagicMock()
        oq.id = id
        oq.order_number = order_number
        oq.user_id = 1
        oq.stock_code = "005930"
        oq.stock_name = "삼성전자"
        oq.order_type = "BUY"
        oq.order_price = 70000.0
        oq.order_quantity = 5
        oq.status = status
        return oq

    @pytest.mark.asyncio
    async def test_recover_skips_already_pending(self):
        """이미 _pending 에 있는 주문은 재-enqueue 되지 않는다(이중 체결 방지)."""
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()

        oq = self._make_oq(1, "DUP001", "pending")
        # 이미 메모리 큐(in-flight)에 있음
        engine._pending["DUP001"] = _make_task("DUP001", queue_id=1)

        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.all.return_value = [oq]

        with patch("app.engine.order_engine.SessionLocal", return_value=mock_db), \
             patch.object(engine, "enqueue", new_callable=AsyncMock) as mock_enqueue, \
             patch.object(engine, "_log", new_callable=AsyncMock):
            await engine._recover_pending_orders()

        mock_enqueue.assert_not_called()  # 재주문 없음

    @pytest.mark.asyncio
    async def test_recover_enqueues_only_not_pending(self):
        """일부만 in-flight일 때 — in-flight 아닌 주문만 복구(정확히 1건)."""
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()

        in_flight = self._make_oq(1, "DUP010", "executing")
        fresh = self._make_oq(2, "NEW020", "pending")
        engine._pending["DUP010"] = _make_task("DUP010", queue_id=1)

        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.all.return_value = [in_flight, fresh]

        enqueued = []

        async def _capture(task):
            enqueued.append(task.order_number)

        with patch("app.engine.order_engine.SessionLocal", return_value=mock_db), \
             patch.object(engine, "enqueue", side_effect=_capture), \
             patch.object(engine, "_log", new_callable=AsyncMock):
            await engine._recover_pending_orders()

        assert enqueued == ["NEW020"]  # in-flight(DUP010)는 제외

    @pytest.mark.asyncio
    async def test_enqueue_registers_pending_guard(self):
        """enqueue 는 order_number 를 _pending 에 등록 — 이후 복구가 이를 보고 건너뛴다."""
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()
        task = _make_task("GUARD001", queue_id=7)

        with patch.object(engine, "_update_queue_status", new_callable=AsyncMock):
            await engine.enqueue(task)

        assert "GUARD001" in engine._pending  # 멱등 가드의 상태 소스


# ─────────────────────────────────────────────────────────────────────────────
# 3) hantu_broker 정정/취소 요청 바디 (mock httpx)
# ─────────────────────────────────────────────────────────────────────────────

def _make_json_resp(payload):
    r = MagicMock()
    r.status_code = 200
    r.json.return_value = payload
    return r


def _rvsecncl_router(order_payload):
    """POST side_effect — hashkey/주문 URL 분기.

    modify/cancel 은 ensure_token 을 호출하지 않으나(호출측이 이미 토큰 보유),
    _order_headers 가 /uapi/hashkey 를 먼저 POST 한다. URL 로 분기해 각기 응답.
    """
    hash_resp = _make_json_resp({"HASH": "hashed-body"})
    order_resp = _make_json_resp(order_payload)

    async def _post(url, *args, **kwargs):
        if "/uapi/hashkey" in url:
            return hash_resp
        return order_resp

    return _post


def _find_order_call(post_mock):
    """call_args_list 에서 order-rvsecncl 엔드포인트 호출을 찾아 (url, body) 반환."""
    for call in post_mock.call_args_list:
        url = call.args[0] if call.args else call.kwargs.get("url", "")
        if "order-rvsecncl" in url:
            return url, call.kwargs["json"]
    raise AssertionError("order-rvsecncl POST 호출을 찾지 못함")


class TestHantuModifyBody:
    """정정 주문 요청 바디 — RVSE_CNCL_DVSN_CD=01, 일부정정, 호가단위 정렬."""

    def _broker(self):
        from app.adapters.hantu_broker import HantuBroker
        b = HantuBroker(is_mock=True)
        b.token = "tok"
        b.account_no = "1234567801"
        b.app_key = "key"
        b.app_secret = "secret"
        b.client = AsyncMock()
        return b

    @pytest.mark.asyncio
    async def test_modify_body_fields(self):
        b = self._broker()
        b.client.post = AsyncMock(
            side_effect=_rvsecncl_router({"rt_cd": "0", "output": {"ODNO": "HT-NEW"}}))
        res = await b.modify_order("HT-ORIG", 5, 76000.0)
        assert res.success is True

        url, body = _find_order_call(b.client.post)
        assert "order-rvsecncl" in url
        assert body["RVSE_CNCL_DVSN_CD"] == "01"   # 01: 정정
        assert body["QTY_ALL_ORD_YN"] == "N"       # 일부(수량 지정) 정정
        assert body["ORGN_ODNO"] == "HT-ORIG"       # 원주문번호
        assert body["ORD_QTY"] == "5"
        # 정정 TR (모의: VTTC0803U)
        # tr_id 는 헤더에 실림 — 헤더 검증은 _order_headers 를 타므로 여기선 바디만.

    @pytest.mark.asyncio
    async def test_modify_price_tick_aligned(self):
        """정정 가격이 호가단위(tick)로 정렬되는지 — 76,050 → 76,000 (10만 미만 tick=100)."""
        b = self._broker()
        b.client.post = AsyncMock(
            side_effect=_rvsecncl_router({"rt_cd": "0", "output": {"ODNO": "HT-NEW"}}))
        await b.modify_order("HT-ORIG", 3, 76050.0)

        _, body = _find_order_call(b.client.post)
        assert body["ORD_UNPR"] == "76000"  # (76050 // 100) * 100

    @pytest.mark.asyncio
    async def test_modify_rejected_is_honest_failure(self):
        """정정 거부(rt_cd!=0) 시 success=False + 사유 반환(§178 정직)."""
        b = self._broker()
        b.client.post = AsyncMock(
            side_effect=_rvsecncl_router({"rt_cd": "1", "msg1": "정정 불가 주문"}))
        res = await b.modify_order("HT-ORIG", 5, 76000.0)
        assert res.success is False
        assert res.order_no == "HT-ORIG"
        assert "정정" in res.message


class TestHantuCancelBody:
    """취소 주문 요청 바디 — RVSE_CNCL_DVSN_CD=02, 잔량 전부 취소."""

    def _broker(self):
        from app.adapters.hantu_broker import HantuBroker
        b = HantuBroker(is_mock=True)
        b.token = "tok"
        b.account_no = "1234567801"
        b.app_key = "key"
        b.app_secret = "secret"
        b.client = AsyncMock()
        return b

    @pytest.mark.asyncio
    async def test_cancel_body_fields(self):
        b = self._broker()
        b.client.post = AsyncMock(
            side_effect=_rvsecncl_router({"rt_cd": "0", "output": {"ODNO": "HT-ORIG"}}))
        res = await b.cancel_order("HT-ORIG")
        assert res.success is True

        url, body = _find_order_call(b.client.post)
        assert "order-rvsecncl" in url
        assert body["RVSE_CNCL_DVSN_CD"] == "02"   # 02: 취소
        assert body["QTY_ALL_ORD_YN"] == "Y"       # 잔량 전부 취소
        assert body["ORD_QTY"] == "0"
        assert body["ORD_UNPR"] == "0"
        assert body["ORGN_ODNO"] == "HT-ORIG"

    @pytest.mark.asyncio
    async def test_cancel_rejected_is_honest_failure(self):
        """취소 거부(rt_cd!=0) 시 success=False."""
        b = self._broker()
        b.client.post = AsyncMock(
            side_effect=_rvsecncl_router({"rt_cd": "1", "msg1": "취소 불가"}))
        res = await b.cancel_order("HT-ORIG")
        assert res.success is False
        assert res.order_no == "HT-ORIG"

    @pytest.mark.asyncio
    async def test_cancel_passes_org_branch_no(self):
        """원주문 채번지점(KRX_FWDG_ORD_ORGNO) 전달 검증."""
        b = self._broker()
        b.client.post = AsyncMock(
            side_effect=_rvsecncl_router({"rt_cd": "0", "output": {"ODNO": "HT-ORIG"}}))
        await b.cancel_order("HT-ORIG", org_branch_no="00950")

        _, body = _find_order_call(b.client.post)
        assert body["KRX_FWDG_ORD_ORGNO"] == "00950"
