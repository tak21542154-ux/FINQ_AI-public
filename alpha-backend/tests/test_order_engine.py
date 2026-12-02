"""
OrderEngine 단위 테스트 (test_order_engine.py)

- OrderTask 데이터클래스
- OrderEngine 싱글턴
- start / stop
- enqueue / create_and_enqueue
- _execute_with_retry: 성공, 1회 실패 후 성공, 최종 실패
- _execute_order: BUY 성공, SELL 성공, 어댑터 미연결, 주문 거부, 체결 타임아웃
- _check_fill: 체결/미체결
- _recover_pending_orders: 미체결 복구
- _notify_admin_failure: FCM 알림
- _update_queue_status / _log 헬퍼
"""

import asyncio
import pytest
from dataclasses import fields
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch, PropertyMock

# ─────────────────────────────────────────────────────────────────────────────
# OrderTask 단위 테스트
# ─────────────────────────────────────────────────────────────────────────────

class TestOrderTask:
    """OrderTask 데이터클래스 기본 검증"""

    def test_required_fields(self):
        from app.engine.order_engine import OrderTask
        t = OrderTask(
            queue_id=1,
            order_number="ORD001",
            user_id=10,
            stock_code="005930",
            stock_name="삼성전자",
            order_type="BUY",
            order_price=70000.0,
            order_quantity=10,
        )
        assert t.queue_id == 1
        assert t.order_number == "ORD001"
        assert t.order_type == "BUY"

    def test_default_values(self):
        from app.engine.order_engine import OrderTask
        t = OrderTask(
            queue_id=1, order_number="X", user_id=1,
            stock_code="A", stock_name="B",
            order_type="SELL", order_price=100.0, order_quantity=1,
        )
        assert t.broker_type == "mock"
        assert t.account_no == ""
        assert t.retry_count == 0
        assert isinstance(t.created_at, datetime)

    def test_custom_broker_type(self):
        from app.engine.order_engine import OrderTask
        t = OrderTask(
            queue_id=2, order_number="Y", user_id=2,
            stock_code="B", stock_name="C",
            order_type="BUY", order_price=200.0, order_quantity=5,
            broker_type="kiwoom", account_no="12345678",
        )
        assert t.broker_type == "kiwoom"
        assert t.account_no == "12345678"

    def test_created_at_is_utc(self):
        from app.engine.order_engine import OrderTask
        t = OrderTask(
            queue_id=3, order_number="Z", user_id=3,
            stock_code="C", stock_name="D",
            order_type="BUY", order_price=50.0, order_quantity=1,
        )
        # created_at이 datetime 타입인지 확인
        assert isinstance(t.created_at, datetime)


# ─────────────────────────────────────────────────────────────────────────────
# OrderEngine 싱글턴 테스트
# ─────────────────────────────────────────────────────────────────────────────

class TestOrderEngineSingleton:
    """싱글턴 패턴 검증"""

    def test_same_instance(self):
        from app.engine.order_engine import OrderEngine
        # 싱글턴 리셋 (테스트 격리)
        OrderEngine._instance = None
        a = OrderEngine()
        b = OrderEngine()
        assert a is b

    def test_initialized_flag(self):
        from app.engine.order_engine import OrderEngine
        OrderEngine._instance = None
        e = OrderEngine()
        assert e._initialized is True

    def test_queue_created(self):
        from app.engine.order_engine import OrderEngine
        OrderEngine._instance = None
        e = OrderEngine()
        assert isinstance(e._queue, asyncio.Queue)

    def test_running_false_initially(self):
        from app.engine.order_engine import OrderEngine
        OrderEngine._instance = None
        e = OrderEngine()
        assert e._running is False


# ─────────────────────────────────────────────────────────────────────────────
# start / stop 테스트
# ─────────────────────────────────────────────────────────────────────────────

class TestOrderEngineStartStop:
    """start/stop 라이프사이클"""

    @pytest.fixture(autouse=True)
    def reset_singleton(self):
        from app.engine import order_engine as oe_mod
        oe_mod.OrderEngine._instance = None
        yield
        oe_mod.OrderEngine._instance = None

    def test_start_sets_running(self):
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()

        async def _run():
            with patch.object(engine, '_recover_pending_orders', new_callable=AsyncMock):
                await engine.start()
                assert engine._running is True
                await engine.stop()

        asyncio.run(_run())

    def test_double_start_no_duplicate_workers(self):
        from app.engine.order_engine import OrderEngine
        from app.engine import order_engine as oe_mod
        engine = OrderEngine()

        async def _run():
            with patch.object(engine, '_recover_pending_orders', new_callable=AsyncMock):
                await engine.start()
                worker_count_1 = len(engine._worker_tasks)
                await engine.start()  # 중복 호출
                worker_count_2 = len(engine._worker_tasks)
                assert worker_count_1 == worker_count_2
                await engine.stop()

        asyncio.run(_run())

    def test_stop_clears_workers(self):
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()

        async def _run():
            with patch.object(engine, '_recover_pending_orders', new_callable=AsyncMock):
                await engine.start()
                await engine.stop()
                assert engine._running is False
                assert len(engine._worker_tasks) == 0

        asyncio.run(_run())


# ─────────────────────────────────────────────────────────────────────────────
# enqueue 테스트
# ─────────────────────────────────────────────────────────────────────────────

class TestEnqueue:
    """enqueue 메서드 — 큐 삽입 + DB 상태 pending"""

    @pytest.fixture(autouse=True)
    def reset_singleton(self):
        from app.engine import order_engine as oe_mod
        oe_mod.OrderEngine._instance = None
        yield
        oe_mod.OrderEngine._instance = None

    def test_enqueue_adds_to_pending(self):
        from app.engine.order_engine import OrderEngine, OrderTask
        engine = OrderEngine()

        async def _run():
            task = OrderTask(
                queue_id=1, order_number="ORD001", user_id=1,
                stock_code="005930", stock_name="삼성전자",
                order_type="BUY", order_price=70000.0, order_quantity=5,
            )
            with patch.object(engine, '_update_queue_status', new_callable=AsyncMock):
                await engine.enqueue(task)
            assert "ORD001" in engine._pending

        asyncio.run(_run())

    def test_enqueue_calls_update_status(self):
        from app.engine.order_engine import OrderEngine, OrderTask
        engine = OrderEngine()

        async def _run():
            task = OrderTask(
                queue_id=2, order_number="ORD002", user_id=1,
                stock_code="035720", stock_name="카카오",
                order_type="SELL", order_price=50000.0, order_quantity=3,
            )
            mock_update = AsyncMock()
            with patch.object(engine, '_update_queue_status', mock_update):
                await engine.enqueue(task)
            mock_update.assert_called_once_with(2, "pending")

        asyncio.run(_run())

    def test_enqueue_puts_in_queue(self):
        from app.engine.order_engine import OrderEngine, OrderTask
        engine = OrderEngine()

        async def _run():
            task = OrderTask(
                queue_id=3, order_number="ORD003", user_id=1,
                stock_code="000660", stock_name="SK하이닉스",
                order_type="BUY", order_price=130000.0, order_quantity=2,
            )
            with patch.object(engine, '_update_queue_status', new_callable=AsyncMock):
                await engine.enqueue(task)
            assert engine._queue.qsize() == 1

        asyncio.run(_run())


# ─────────────────────────────────────────────────────────────────────────────
# _execute_order 테스트
# ─────────────────────────────────────────────────────────────────────────────

class TestExecuteOrder:
    """_execute_order — 어댑터 조회 + BUY/SELL + 체결 폴링"""

    @pytest.fixture(autouse=True)
    def reset_singleton(self):
        from app.engine import order_engine as oe_mod
        oe_mod.OrderEngine._instance = None
        yield
        oe_mod.OrderEngine._instance = None

    def _make_task(self, order_type="BUY", broker="mock"):
        from app.engine.order_engine import OrderTask
        return OrderTask(
            queue_id=10, order_number="ORD010", user_id=1,
            stock_code="005930", stock_name="삼성전자",
            order_type=order_type, order_price=70000.0, order_quantity=5,
            broker_type=broker,
        )

    def _make_result(self, success=True, order_no="BR001"):
        from app.adapters.broker_base import OrderResult
        r = OrderResult(success=success)
        r.order_no = order_no
        r.message = "성공" if success else "잔고 부족"
        r.filled_qty = 5
        r.filled_price = 70000.0
        return r

    def test_buy_success(self):
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()
        task = self._make_task("BUY")
        result = self._make_result(True, "BR001")

        mock_adapter = MagicMock()
        mock_adapter.buy = AsyncMock(return_value=result)

        async def _run():
            with patch('app.engine.order_engine.broker_registry') as mock_reg, \
                 patch.object(engine, '_update_broker_order_no', new_callable=AsyncMock), \
                 patch.object(engine, '_check_fill', new_callable=AsyncMock, return_value=True), \
                 patch.object(engine, '_mark_order_filled', new_callable=AsyncMock):
                mock_reg.get_adapter.return_value = mock_adapter
                ok = await engine._execute_order(task)
            assert ok is True
            mock_adapter.buy.assert_called_once()

        asyncio.run(_run())

    def test_sell_success(self):
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()
        task = self._make_task("SELL")
        result = self._make_result(True, "BR002")

        mock_adapter = MagicMock()
        mock_adapter.sell = AsyncMock(return_value=result)

        async def _run():
            with patch('app.engine.order_engine.broker_registry') as mock_reg, \
                 patch.object(engine, '_update_broker_order_no', new_callable=AsyncMock), \
                 patch.object(engine, '_check_fill', new_callable=AsyncMock, return_value=True), \
                 patch.object(engine, '_mark_order_filled', new_callable=AsyncMock):
                mock_reg.get_adapter.return_value = mock_adapter
                ok = await engine._execute_order(task)
            assert ok is True
            mock_adapter.sell.assert_called_once()

        asyncio.run(_run())

    def test_no_adapter_raises_connection_error(self):
        # 실거래 증권사(non-mock)는 어댑터 미연결 시 ConnectionError. (mock 은 페이퍼라
        # MockBroker 로 폴백하므로 별도 테스트에서 검증)
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()
        task = self._make_task("BUY", broker="kiwoom")

        async def _run():
            with patch('app.engine.order_engine.broker_registry') as mock_reg:
                mock_reg.get_adapter.return_value = None
                with pytest.raises(ConnectionError):
                    await engine._execute_order(task)

        asyncio.run(_run())

    def test_mock_falls_back_when_no_adapter(self):
        """페이퍼(모의) 트레이딩은 어댑터 미등록이어도 즉석 MockBroker 로 체결된다.

        ★MockBroker 는 이제 실시세로 체결한다★ — 테스트에서 실제 네트워크(FDR)를
        때리지 않도록 시장 스냅샷을 주입한다.
        """
        from app.engine.order_engine import OrderEngine
        from app.engine.paper_fill import MarketSnapshot
        engine = OrderEngine()
        task = self._make_task("BUY", broker="mock")

        def _snap(code, orderbook=None):
            return MarketSnapshot(code=code, last_price=10_000.0, source="test_stub")

        async def _run():
            with patch('app.engine.order_engine.broker_registry') as mock_reg, \
                 patch('app.services.paper_market.get_snapshot', _snap), \
                 patch.object(engine, '_update_broker_order_no', new_callable=AsyncMock), \
                 patch.object(engine, '_mark_order_filled', new_callable=AsyncMock):
                mock_reg.get_adapter.return_value = None
                ok = await engine._execute_order(task)
            assert ok is True  # ConnectionError 없이 MockBroker 가 즉시 체결

        asyncio.run(_run())

    def test_mock_order_refused_without_market_data(self):
        """★§178★ 실시세가 없으면 모의 체결도 만들지 않는다."""
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()
        task = self._make_task("BUY", broker="mock")

        async def _run():
            with patch('app.engine.order_engine.broker_registry') as mock_reg, \
                 patch('app.services.paper_market.get_snapshot', lambda c, orderbook=None: None), \
                 patch.object(engine, '_update_broker_order_no', new_callable=AsyncMock), \
                 patch.object(engine, '_mark_order_filled', new_callable=AsyncMock):
                mock_reg.get_adapter.return_value = None
                with pytest.raises(RuntimeError):
                    await engine._execute_order(task)

        asyncio.run(_run())

    def test_order_rejected_raises_runtime_error(self):
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()
        task = self._make_task("BUY")
        result = self._make_result(False)

        mock_adapter = MagicMock()
        mock_adapter.buy = AsyncMock(return_value=result)

        async def _run():
            with patch('app.engine.order_engine.broker_registry') as mock_reg:
                mock_reg.get_adapter.return_value = mock_adapter
                with pytest.raises(RuntimeError, match="주문 거부"):
                    await engine._execute_order(task)

        asyncio.run(_run())

    def test_invalid_order_type_raises(self):
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()
        task = self._make_task("CANCEL")  # 잘못된 타입

        mock_adapter = MagicMock()

        async def _run():
            with patch('app.engine.order_engine.broker_registry') as mock_reg:
                mock_reg.get_adapter.return_value = mock_adapter
                with pytest.raises(ValueError, match="알 수 없는 주문 유형"):
                    await engine._execute_order(task)

        asyncio.run(_run())

    def test_fill_timeout_raises_fill_pending(self):
        """★접수됨 + 체결 미확인 → FillPendingError★ (과거엔 False 를 돌려줘 재전송됐음)

        False 를 돌려주면 `_execute_with_retry` 가 '체결 실패'로 보고 **같은 주문을
        증권사에 다시 보낸다**(실계좌 중복 체결). 접수 사실이 있으므로 재시도 대상이
        아니라는 것을 타입으로 구분한다.
        """
        from app.engine.order_engine import OrderEngine, FillPendingError
        engine = OrderEngine()
        task = self._make_task("BUY")
        result = self._make_result(True, "BR003")
        # 즉시 체결 수량이 0 이어야 폴링→타임아웃 경로를 탄다 (filled_qty>0 이면 즉시 체결).
        # KIS 해외주식(kis_us)이 실제로 이 형태로 접수만 보고한다.
        result.filled_qty = 0

        mock_adapter = MagicMock()
        mock_adapter.buy = AsyncMock(return_value=result)

        async def _run():
            with patch('app.engine.order_engine.broker_registry') as mock_reg, \
                 patch.object(engine, '_update_broker_order_no', new_callable=AsyncMock), \
                 patch.object(engine, '_check_fill', new_callable=AsyncMock, return_value=False), \
                 patch('app.engine.order_engine.FILL_TIMEOUT', 0.01), \
                 patch('app.engine.order_engine.POLL_INTERVAL', 0.02):
                mock_reg.get_adapter.return_value = mock_adapter
                with pytest.raises(FillPendingError) as ei:
                    await engine._execute_order(task)
            # 브로커 주문번호를 물고 나와야 사후 대사가 가능하다
            assert ei.value.order_no == "BR003"
            # 주문은 정확히 한 번만 전송됐어야 한다
            mock_adapter.buy.assert_called_once()

        asyncio.run(_run())


# ─────────────────────────────────────────────────────────────────────────────
# _execute_with_retry 테스트
# ─────────────────────────────────────────────────────────────────────────────

class TestExecuteWithRetry:
    """_execute_with_retry — 성공, 재시도 후 성공, 최종 실패"""

    @pytest.fixture(autouse=True)
    def reset_singleton(self):
        from app.engine import order_engine as oe_mod
        oe_mod.OrderEngine._instance = None
        yield
        oe_mod.OrderEngine._instance = None

    def _make_task(self):
        from app.engine.order_engine import OrderTask
        return OrderTask(
            queue_id=20, order_number="ORD020", user_id=1,
            stock_code="005380", stock_name="현대차",
            order_type="BUY", order_price=180000.0, order_quantity=2,
        )

    def test_first_attempt_success(self):
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()
        task = self._make_task()

        async def _run():
            with patch.object(engine, '_update_queue_status', new_callable=AsyncMock), \
                 patch.object(engine, '_execute_order', new_callable=AsyncMock, return_value=True), \
                 patch.object(engine, '_log', new_callable=AsyncMock):
                await engine._execute_with_retry(task)
            assert task.order_number not in engine._pending

        asyncio.run(_run())

    def test_retry_once_then_success(self):
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()
        task = self._make_task()
        call_count = 0

        async def _execute_side(t):
            nonlocal call_count
            call_count += 1
            if call_count < 2:
                raise RuntimeError("일시적 오류")
            return True

        async def _run():
            with patch.object(engine, '_update_queue_status', new_callable=AsyncMock), \
                 patch.object(engine, '_execute_order', side_effect=_execute_side), \
                 patch.object(engine, '_log', new_callable=AsyncMock), \
                 patch('asyncio.sleep', new_callable=AsyncMock):
                await engine._execute_with_retry(task)
            assert call_count == 2

        asyncio.run(_run())

    def test_max_retry_exhausted_notifies_admin(self):
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()
        task = self._make_task()
        engine._pending[task.order_number] = task

        async def _run():
            with patch.object(engine, '_update_queue_status', new_callable=AsyncMock), \
                 patch.object(engine, '_execute_order',
                              new_callable=AsyncMock, side_effect=RuntimeError("서버 오류")), \
                 patch.object(engine, '_log', new_callable=AsyncMock), \
                 patch.object(engine, '_notify_admin_failure', new_callable=AsyncMock) as mock_notify, \
                 patch('asyncio.sleep', new_callable=AsyncMock):
                await engine._execute_with_retry(task)
            mock_notify.assert_called_once_with(task)

        asyncio.run(_run())

    def test_max_retry_removes_from_pending(self):
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()
        task = self._make_task()
        engine._pending[task.order_number] = task

        async def _run():
            with patch.object(engine, '_update_queue_status', new_callable=AsyncMock), \
                 patch.object(engine, '_execute_order',
                              new_callable=AsyncMock, side_effect=RuntimeError("오류")), \
                 patch.object(engine, '_log', new_callable=AsyncMock), \
                 patch.object(engine, '_notify_admin_failure', new_callable=AsyncMock), \
                 patch('asyncio.sleep', new_callable=AsyncMock):
                await engine._execute_with_retry(task)
            assert task.order_number not in engine._pending

        asyncio.run(_run())


# ─────────────────────────────────────────────────────────────────────────────
# _check_fill 테스트
# ─────────────────────────────────────────────────────────────────────────────

class TestCheckFill:
    """_check_fill — 로컬 DB 조회 + 증권사 체결조회(대사)

    반환 규약: 전량 체결이면 dict{filled_qty, filled_price, source}, 아니면 None.
    (2026-08-23 이전엔 bool 이었다 — 실측 체결가/수량을 올려보내야 해서 dict 로 바꿨다.)
    """

    @pytest.fixture(autouse=True)
    def reset_singleton(self):
        from app.engine import order_engine as oe_mod
        oe_mod.OrderEngine._instance = None
        yield
        oe_mod.OrderEngine._instance = None

    def _make_task(self, order_number="ORD030"):
        from app.engine.order_engine import OrderTask
        return OrderTask(
            queue_id=30, order_number=order_number, user_id=1,
            stock_code="000270", stock_name="기아",
            order_type="BUY", order_price=90000.0, order_quantity=3,
        )

    def _db_returning(self, order):
        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.first.return_value = order
        return mock_db

    def _run(self, engine, task, mock_db, **kw):
        async def _go():
            with patch('app.engine.order_engine.SessionLocal', return_value=mock_db):
                return await engine._check_fill(task, **kw)
        return asyncio.run(_go())

    # ── 로컬 DB 경로 ────────────────────────────────────────────────
    def test_local_executed_returns_fill(self):
        from app.engine.order_engine import OrderEngine
        order = MagicMock()
        order.status = "EXECUTED"
        order.executed_quantity = 3
        order.executed_price = 89500.0

        got = self._run(OrderEngine(), self._make_task(), self._db_returning(order))
        assert got is not None
        assert got["filled_qty"] == 3
        assert got["filled_price"] == 89500.0
        assert got["source"] == "local"

    def test_local_pending_returns_none(self):
        from app.engine.order_engine import OrderEngine
        order = MagicMock()
        order.status = "PENDING"
        assert self._run(OrderEngine(), self._make_task(), self._db_returning(order)) is None

    def test_order_not_found_returns_none(self):
        from app.engine.order_engine import OrderEngine
        assert self._run(OrderEngine(), self._make_task("NOTFOUND"),
                         self._db_returning(None)) is None

    # ── 증권사 체결조회(대사) 경로 ──────────────────────────────────
    def _adapter(self, info):
        ad = MagicMock()
        async def _fills(order_no, *a, **k):
            return info
        ad.get_order_fills = _fills
        return ad

    def test_broker_full_fill_confirms_with_real_values(self):
        """전량 체결 — 접수 가정값이 아니라 증권사 실측 수량/가격을 돌려준다(§178)."""
        from app.engine.order_engine import OrderEngine
        got = self._run(
            OrderEngine(), self._make_task(), self._db_returning(None),
            broker_order_no="0000123", adapter=self._adapter(
                {"found": True, "filled_qty": 3, "order_qty": 3, "filled_price": 89123.0}),
        )
        assert got is not None
        assert got["filled_qty"] == 3
        assert got["filled_price"] == 89123.0
        assert got["source"] == "broker"

    def test_broker_partial_fill_stays_unconfirmed(self):
        """부분체결은 체결로 치지 않는다 — 잔량이 남았는데 승격하면 보유수량이 부푼다."""
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()
        with patch.object(engine, '_record_partial_fill',
                          new=AsyncMock(return_value=None)) as rec:
            got = self._run(
                engine, self._make_task(), self._db_returning(None),
                broker_order_no="0000123", adapter=self._adapter(
                    {"found": True, "filled_qty": 1, "order_qty": 3, "filled_price": 89000.0}),
            )
        assert got is None
        rec.assert_awaited_once()

    def test_broker_zero_fill_returns_none(self):
        """접수만 확인되고 체결 0 — 미체결 지정가는 정상 상황이라 None."""
        from app.engine.order_engine import OrderEngine
        got = self._run(
            OrderEngine(), self._make_task(), self._db_returning(None),
            broker_order_no="0000123", adapter=self._adapter(
                {"found": True, "filled_qty": 0, "order_qty": 3, "filled_price": 0}),
        )
        assert got is None

    def test_broker_query_failure_returns_none(self):
        """조회 실패는 '미체결'이 아니라 '모름' — 체결로 단정하지 않는다."""
        from app.engine.order_engine import OrderEngine
        ad = MagicMock()
        async def _boom(order_no, *a, **k):
            raise RuntimeError("KIS 응답 없음")
        ad.get_order_fills = _boom
        got = self._run(OrderEngine(), self._make_task(), self._db_returning(None),
                        broker_order_no="0000123", adapter=ad)
        assert got is None

    def test_adapter_without_fill_query_is_skipped(self):
        """체결조회를 지원하지 않는 브로커(코인 등)는 가짜 승격 없이 건너뛴다."""
        from app.engine.order_engine import OrderEngine
        ad = MagicMock(spec=[])          # get_order_fills 없음
        got = self._run(OrderEngine(), self._make_task(), self._db_returning(None),
                        broker_order_no="0000123", adapter=ad)
        assert got is None


# ─────────────────────────────────────────────────────────────────────────────
# _recover_pending_orders 테스트
# ─────────────────────────────────────────────────────────────────────────────

class TestRecoverPendingOrders:
    """_recover_pending_orders — 서버 재시작 복구"""

    @pytest.fixture(autouse=True)
    def reset_singleton(self):
        from app.engine import order_engine as oe_mod
        oe_mod.OrderEngine._instance = None
        yield
        oe_mod.OrderEngine._instance = None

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

    def test_no_stale_orders_does_nothing(self):
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()

        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.all.return_value = []

        async def _run():
            with patch('app.engine.order_engine.SessionLocal', return_value=mock_db), \
                 patch.object(engine, 'enqueue', new_callable=AsyncMock) as mock_enqueue:
                await engine._recover_pending_orders()
            mock_enqueue.assert_not_called()

        asyncio.run(_run())

    def test_recovers_stale_orders(self):
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()

        oq1 = self._make_oq(1, "OLD001", "pending")
        oq2 = self._make_oq(2, "OLD002", "executing")

        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.all.return_value = [oq1, oq2]

        async def _run():
            with patch('app.engine.order_engine.SessionLocal', return_value=mock_db), \
                 patch.object(engine, 'enqueue', new_callable=AsyncMock) as mock_enqueue, \
                 patch.object(engine, '_log', new_callable=AsyncMock):
                await engine._recover_pending_orders()
            assert mock_enqueue.call_count == 2

        asyncio.run(_run())


# ─────────────────────────────────────────────────────────────────────────────
# _update_queue_status / _log 헬퍼 테스트
# ─────────────────────────────────────────────────────────────────────────────

class TestHelpers:
    """_update_queue_status, _log 헬퍼"""

    @pytest.fixture(autouse=True)
    def reset_singleton(self):
        from app.engine import order_engine as oe_mod
        oe_mod.OrderEngine._instance = None
        yield
        oe_mod.OrderEngine._instance = None

    def test_update_queue_status_filled_sets_executed_at(self):
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()

        mock_oq = MagicMock()
        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.first.return_value = mock_oq

        async def _run():
            with patch('app.engine.order_engine.SessionLocal', return_value=mock_db):
                await engine._update_queue_status(1, "filled")

        asyncio.run(_run())
        assert mock_oq.executed_at is not None

    def test_update_queue_status_no_oq(self):
        from app.engine.order_engine import OrderEngine
        engine = OrderEngine()

        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.first.return_value = None

        async def _run():
            with patch('app.engine.order_engine.SessionLocal', return_value=mock_db):
                # 오류 없이 통과해야 함
                await engine._update_queue_status(99, "pending")

        asyncio.run(_run())  # no exception

    def test_log_creates_order_log(self):
        from app.engine.order_engine import OrderEngine, OrderTask, OrderLog
        engine = OrderEngine()

        task = OrderTask(
            queue_id=50, order_number="LOG001", user_id=1,
            stock_code="035420", stock_name="NAVER",
            order_type="BUY", order_price=200000.0, order_quantity=1,
        )

        mock_db = MagicMock()
        added = []
        mock_db.add.side_effect = added.append

        async def _run():
            with patch('app.engine.order_engine.SessionLocal', return_value=mock_db):
                await engine._log(task, "test_action", "테스트 메시지")

        asyncio.run(_run())
        assert len(added) == 1
        log_obj = added[0]
        assert log_obj.action == "test_action"
        assert log_obj.message == "테스트 메시지"


# ─────────────────────────────────────────────────────────────────────────────
# _notify_admin_failure 테스트
# ─────────────────────────────────────────────────────────────────────────────

class TestNotifyAdminFailure:
    """_notify_admin_failure — 관리자 FCM 알림"""

    @pytest.fixture(autouse=True)
    def reset_singleton(self):
        from app.engine import order_engine as oe_mod
        oe_mod.OrderEngine._instance = None
        yield
        oe_mod.OrderEngine._instance = None

    def test_sends_push_to_admin_tokens(self):
        from app.engine.order_engine import OrderEngine, OrderTask
        engine = OrderEngine()

        task = OrderTask(
            queue_id=60, order_number="FAIL001", user_id=1,
            stock_code="035720", stock_name="카카오",
            order_type="BUY", order_price=50000.0, order_quantity=10,
        )

        mock_dt1 = MagicMock()
        mock_dt1.token = "device_token_admin_1"
        mock_dt1.is_active = True

        mock_db = MagicMock()
        mock_db.query.return_value.join.return_value.filter.return_value.all.return_value = [mock_dt1]

        async def _run():
            with patch('app.engine.order_engine.SessionLocal', return_value=mock_db), \
                 patch('app.engine.order_engine.send_push') as mock_send:
                await engine._notify_admin_failure(task)
            return mock_send

        mock_send = asyncio.run(_run())
        assert mock_send.call_count == 1
        call_kwargs = mock_send.call_args
        assert "device_token_admin_1" in str(call_kwargs)

    def test_no_admin_tokens_no_push(self):
        from app.engine.order_engine import OrderEngine, OrderTask
        engine = OrderEngine()

        task = OrderTask(
            queue_id=61, order_number="FAIL002", user_id=1,
            stock_code="005380", stock_name="현대차",
            order_type="SELL", order_price=180000.0, order_quantity=1,
        )

        mock_db = MagicMock()
        mock_db.query.return_value.join.return_value.filter.return_value.all.return_value = []

        async def _run():
            with patch('app.engine.order_engine.SessionLocal', return_value=mock_db), \
                 patch('app.engine.order_engine.send_push') as mock_send:
                await engine._notify_admin_failure(task)
            return mock_send

        mock_send = asyncio.run(_run())
        mock_send.assert_not_called()


# ─────────────────────────────────────────────────────────────────────────────
# ★실계좌 중복 주문 방지★ (회귀 고정)
#   과거 결함: 브로커가 주문을 접수했는데 FILL_TIMEOUT(30초) 안에 체결이 확인되지
#   않으면 _execute_order 가 False → _execute_with_retry 가 '체결 실패'로 보고
#   **같은 주문을 최대 MAX_RETRY(3)회 재전송**. KIS 해외주식(kis_us)은 접수만
#   보고(filled_qty=0)하고 _check_fill 은 로컬 Order.status=='EXECUTED' 만 보는데
#   그 값을 채우는 곳이 체결 확정 함수 자신뿐이라 폴링이 성립할 수 없어 사실상
#   항상 타임아웃 → 미국주식 주문이 3배로 나갈 수 있었다.
# ─────────────────────────────────────────────────────────────────────────────

class TestNoDuplicateOrderOnFillTimeout:
    @pytest.fixture(autouse=True)
    def reset_singleton(self):
        from app.engine import order_engine as oe_mod
        oe_mod.OrderEngine._instance = None
        yield
        oe_mod.OrderEngine._instance = None

    def _make_task(self):
        from app.engine.order_engine import OrderTask
        return OrderTask(
            queue_id=77, order_number="ORD077", user_id=1,
            stock_code="AAPL", stock_name="Apple",
            order_type="BUY", order_price=190.0, order_quantity=3,
            broker_type="kis_us",
        )

    def test_accepted_but_unfilled_is_not_resent(self):
        """접수 후 체결 미확인이면 재전송하지 않고 'submitted' 로 남긴다."""
        from app.engine.order_engine import OrderEngine, FillPendingError
        engine = OrderEngine()
        task = self._make_task()
        engine._pending[task.order_number] = task

        statuses = []

        async def _capture_status(queue_id, status):
            statuses.append(status)

        async def _run():
            with patch.object(engine, '_execute_order', new_callable=AsyncMock,
                              side_effect=FillPendingError("BR-US-1")) as ex, \
                 patch.object(engine, '_update_queue_status', side_effect=_capture_status), \
                 patch.object(engine, '_log', new_callable=AsyncMock), \
                 patch.object(engine, '_notify_admin_failure', new_callable=AsyncMock) as notify, \
                 patch('app.engine.order_engine._trade_log'):
                await engine._execute_with_retry(task)

            # ★핵심★ 주문 실행은 단 한 번 — 재시도 없음
            assert ex.await_count == 1
            assert statuses[-1] == "submitted"
            # '최종 실패'가 아니므로 관리자 실패 알림도 아니다
            notify.assert_not_awaited()
            # 대기 목록에서는 제거
            assert task.order_number not in engine._pending

        asyncio.run(_run())

    def test_submission_failure_still_retries(self):
        """제출 실패(어댑터 미연결·거절)는 종전대로 MAX_RETRY 까지 재시도한다."""
        from app.engine.order_engine import OrderEngine, MAX_RETRY
        engine = OrderEngine()
        task = self._make_task()

        async def _run():
            with patch.object(engine, '_execute_order', new_callable=AsyncMock,
                              side_effect=ConnectionError("증권사 미연결")) as ex, \
                 patch.object(engine, '_update_queue_status', new_callable=AsyncMock), \
                 patch.object(engine, '_log', new_callable=AsyncMock), \
                 patch.object(engine, '_notify_admin_failure', new_callable=AsyncMock) as notify, \
                 patch('app.engine.order_engine.BASE_BACKOFF', 1.0), \
                 patch('app.engine.order_engine.asyncio.sleep', new_callable=AsyncMock), \
                 patch('app.engine.order_engine._trade_log'):
                await engine._execute_with_retry(task)

            assert ex.await_count == MAX_RETRY
            notify.assert_awaited_once()

        asyncio.run(_run())


class TestRecoverDoesNotResendInflight:
    """재기동 복구가 전송중(executing) 주문을 다시 큐에 넣지 않는지."""

    @pytest.fixture(autouse=True)
    def reset_singleton(self):
        from app.engine import order_engine as oe_mod
        oe_mod.OrderEngine._instance = None
        yield
        oe_mod.OrderEngine._instance = None

    def test_executing_marked_unconfirmed_not_requeued(self):
        from app.engine.order_engine import OrderEngine

        engine = OrderEngine()

        inflight = MagicMock()
        inflight.status = "executing"
        inflight.order_number = "ORD-INFLIGHT"

        class _Query:
            def __init__(self, rows):
                self._rows = rows

            def filter(self, *a, **kw):
                return self

            def all(self):
                return self._rows

        calls = {"n": 0}

        class _Session:
            def query(self, *a, **kw):
                calls["n"] += 1
                # 1번째 호출 = executing 조회, 2번째 = pending 조회
                return _Query([inflight] if calls["n"] == 1 else [])

            def commit(self):
                pass

            def close(self):
                pass

        async def _run():
            with patch('app.engine.order_engine.SessionLocal', return_value=_Session()), \
                 patch.object(engine, 'enqueue', new_callable=AsyncMock) as enq:
                await engine._recover_pending_orders()
            # 전송중이던 주문은 재큐잉하지 않는다
            enq.assert_not_awaited()
            # 상태는 '미확정'으로 표기되어 사람이 확인할 수 있어야 한다
            assert inflight.status == "unconfirmed"

        asyncio.run(_run())
