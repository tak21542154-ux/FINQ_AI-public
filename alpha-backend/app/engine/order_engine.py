"""
주문 실행 엔진 (Order Execution Engine)
- asyncio.Queue 기반 주문 큐 (Redis 없이)
- 체결 확인 폴링
- 재시도 3회 + 지수 백오프
- 미체결 주문 자동 추적
- 실패 시 관리자 FCM 알림
"""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Dict, List, Optional

from sqlalchemy.orm import Session

from app.db.database import SessionLocal
from app.models.models import Order, OrderQueue, OrderLog, DeviceToken, User, Account, Holding
from app.services.firebase_service import send_push
from app.services.trade_telegram_notifier import schedule_async_notify
from app.services.holding_accumulator import update_holding_from_fill
from app.adapters.broker_registry import broker_registry
from app.adapters.broker_base import OrderResult
from app.core.background_tasks import spawn as _spawn_bg

logger = logging.getLogger(__name__)


# ── TradeLog 감사 추적 (비침습·best-effort) ──────────────────────
# 로깅 실패가 실제 매매를 절대 막지 않도록 record_trade 내부가 try/except 로 감싼다.
def _trade_log(task: "OrderTask", event: str, *, source: str = "manual", **kw) -> None:
    """OrderTask 공통 필드로 TradeLog 1행 기록. is_mock=(broker_type=='mock').

    order_no 는 브로커 주문번호가 확보된 지점(체결 등)에서만 명시적으로 전달한다.
    내부 관리번호(order_number)는 meta 에 넣어 추적성을 유지한다.
    """
    try:
        from app.services.trade_log_service import record_trade
        meta = kw.pop("meta", None) or {}
        meta.setdefault("order_number", task.order_number)
        record_trade(
            user_id=task.user_id,
            event=event,
            source=source,
            symbol=task.stock_code,
            symbol_name=task.stock_name,
            side=task.order_type,
            broker=task.broker_type,
            account_no=task.account_no,
            is_mock=(task.broker_type == "mock"),
            meta=meta,
            **kw,
        )
    except Exception:  # noqa: BLE001 — 이중 안전망(record_trade 도 삼키지만 import 실패 등 대비)
        pass


# ── 상수 ────────────────────────────────────────────────────────

MAX_RETRY = 3          # 최대 재시도 횟수
BASE_BACKOFF = 2.0     # 지수 백오프 베이스 (초)
POLL_INTERVAL = 5.0    # 체결 확인 폴링 간격 (초)
FILL_TIMEOUT = 30.0    # 체결 대기 타임아웃 (초)


class FillPendingError(Exception):
    """★브로커가 주문을 접수했으나 FILL_TIMEOUT 안에 체결이 확인되지 않음★

    재시도 금지 신호다. 재시도는 **주문 제출 실패**(어댑터 미연결·브로커 거절)에만
    적용된다. 접수된 주문을 다시 보내면 같은 주문이 증권사에 중복 전송되어
    실계좌에서 최대 MAX_RETRY 배로 체결된다.

    과거 결함: 체결 타임아웃 시 `_execute_order` 가 False 를 돌려주고
    `_execute_with_retry` 가 이를 '체결 실패'로 보아 **주문을 재전송**했다.
    KIS 해외주식(`kis_us`)처럼 접수만 보고(`filled_qty=0`)하는 어댑터는
    `_check_fill` 이 로컬 `Order.status=='EXECUTED'` 만 보는데 그 값을 채우는 곳이
    체결 확정 함수 자신뿐이라 폴링이 성립할 수 없어, 사실상 **항상** 타임아웃 →
    중복 주문으로 이어졌다.
    """

    def __init__(self, order_no: str = "", message: str = ""):
        self.order_no = order_no
        super().__init__(message or f"접수됨·체결 미확인 (broker_order_no={order_no or 'N/A'})")
QUEUE_WORKERS = 4      # 동시 처리 워커 수


# ── 주문 데이터 클래스 ────────────────────────────────────────────

@dataclass
class OrderTask:
    """주문 큐에 담기는 작업 단위"""
    queue_id: int
    order_number: str
    user_id: int
    stock_code: str
    stock_name: str
    order_type: str        # BUY / SELL
    order_price: float
    order_quantity: int
    broker_type: str = "mock"
    account_no: str = ""
    retry_count: int = 0
    created_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))


# ── 싱글턴 OrderEngine ───────────────────────────────────────────

class OrderEngine:
    """비동기 주문 실행 엔진"""

    _instance: Optional["OrderEngine"] = None

    def __new__(cls) -> "OrderEngine":
        if cls._instance is None:
            cls._instance = super().__new__(cls)
            cls._instance._initialized = False
        return cls._instance

    def __init__(self):
        if self._initialized:
            return
        self._queue: asyncio.Queue[OrderTask] = asyncio.Queue()
        self._pending: Dict[str, OrderTask] = {}   # order_number → task
        self._running = False
        self._worker_tasks: List[asyncio.Task] = []
        self._initialized = True
        logger.info("[OrderEngine] 초기화 완료")

    # ── 시작 / 종료 ────────────────────────────────────────────────

    async def start(self):
        if self._running:
            return
        self._running = True
        for i in range(QUEUE_WORKERS):
            task = asyncio.create_task(self._worker(i), name=f"order-worker-{i}")
            self._worker_tasks.append(task)
        # 미체결 주문 복구
        # ★참조를 붙든다★ 재기동 때 `pending` 을 큐에 다시 넣는 단 한 번의 기회다 —
        #   참조가 없으면 GC 가 실행 중에 가져갈 수 있고, 그러면 고객 주문은
        #   「주문중」에서 영영 안 움직인다(실패해도 지금은 아무 데도 안 찍혔다).
        _spawn_bg(self._recover_pending_orders(), "order-recovery")
        logger.info(f"[OrderEngine] 워커 {QUEUE_WORKERS}개 시작")

    async def stop(self):
        self._running = False
        for t in self._worker_tasks:
            t.cancel()
        self._worker_tasks.clear()
        logger.info("[OrderEngine] 종료")

    # ── 공개 API ──────────────────────────────────────────────────

    async def enqueue(self, task: OrderTask):
        """주문을 큐에 삽입하고 DB 상태를 pending으로 기록"""
        self._pending[task.order_number] = task
        await self._queue.put(task)
        await self._update_queue_status(task.queue_id, "pending")
        logger.info(f"[OrderEngine] 큐 삽입: {task.order_number} ({task.order_type} {task.stock_code})")

    async def create_and_enqueue(
        self,
        db: Session,
        order_number: str,
        user_id: int,
        stock_code: str,
        stock_name: str,
        order_type: str,
        order_price: float,
        order_quantity: int,
    ) -> OrderTask:
        """DB에 OrderQueue 행 생성 후 큐에 삽입"""
        oq = OrderQueue(
            order_number=order_number,
            user_id=user_id,
            stock_code=stock_code,
            stock_name=stock_name,
            order_type=order_type,
            order_price=order_price,
            order_quantity=order_quantity,
            status="pending",
        )
        db.add(oq)
        db.commit()
        db.refresh(oq)

        task = OrderTask(
            queue_id=oq.id,
            order_number=order_number,
            user_id=user_id,
            stock_code=stock_code,
            stock_name=stock_name,
            order_type=order_type,
            order_price=order_price,
            order_quantity=order_quantity,
        )
        await self.enqueue(task)
        return task

    # ── 내부 워커 ─────────────────────────────────────────────────

    async def _worker(self, worker_id: int):
        logger.info(f"[Worker-{worker_id}] 시작")
        while self._running:
            try:
                task: OrderTask = await asyncio.wait_for(
                    self._queue.get(), timeout=1.0
                )
            except asyncio.TimeoutError:
                continue
            except Exception:
                continue

            try:
                await self._execute_with_retry(task)
            except Exception as e:
                logger.error(f"[Worker-{worker_id}] 예외: {e}")
            finally:
                self._queue.task_done()

        logger.info(f"[Worker-{worker_id}] 종료")

    async def _execute_with_retry(self, task: OrderTask):
        """3회 재시도 + 지수 백오프"""
        for attempt in range(1, MAX_RETRY + 1):
            try:
                await self._update_queue_status(task.queue_id, "executing")
                success = await self._execute_order(task)
                if success:
                    await self._update_queue_status(task.queue_id, "filled")
                    self._pending.pop(task.order_number, None)
                    await self._log(task, "execute_success", f"체결 성공 (시도 {attempt}회)")
                    return
                else:
                    raise RuntimeError("체결 실패")
            except FillPendingError as e:
                # 접수 성공 + 체결 미확인 → 재전송하면 중복 주문. 미확정으로 남기고 종료.
                # 2026-08-23: `_check_fill` 이 어댑터의 get_order_fills 로 증권사에 직접
                # 대사하도록 확장했다. 그래도 여기 도달할 수 있다 —
                #   · 체결조회를 지원하지 않는 브로커(코인 등)
                #   · 미체결 지정가 (실패가 아니라 정상 상황)
                #   · 조회 실패 = '미체결'이 아니라 '모름'
                # 어느 쪽이든 체결됐다고 단정하지 않고 '미확정'으로 정직하게 남긴다(§178).
                # healthcheck 의 unconfirmed 계수로 노출돼 사람이 증권사 주문내역과 대조한다.
                # 2026-08-23: kis_us(해외)도 KisOverseasBroker.get_order_fills
                #   (TTTS3035R/VTTS3035R)로 대사한다 — 국내·해외 양쪽 다 실측 확정.
                #   ※ 해외 라이브 왕복 검증은 미장(23:30~06:00 KST) 필요 — 미완.
                await self._update_queue_status(task.queue_id, "submitted")
                self._pending.pop(task.order_number, None)
                await self._log(task, "fill_unconfirmed", str(e))
                _trade_log(
                    task, "submit",
                    qty=task.order_quantity, price=task.order_price,
                    status="pending_fill", message=str(e),
                    order_no=(e.order_no or None),
                )
                logger.warning(
                    "[OrderEngine] %s 미확정 종료 — 중복 주문 방지를 위해 재시도하지 않음",
                    task.order_number,
                )
                return
            except Exception as e:
                logger.warning(
                    f"[OrderEngine] {task.order_number} 실행 실패 "
                    f"(시도 {attempt}/{MAX_RETRY}): {e}"
                )
                await self._log(task, "execute_retry", f"시도 {attempt} 실패: {e}")
                # TradeLog(감사): 재시도 — event='retry'
                _trade_log(
                    task, "retry",
                    qty=task.order_quantity, price=task.order_price,
                    status="retry", message=f"시도 {attempt}/{MAX_RETRY} 실패: {e}",
                )
                if attempt < MAX_RETRY:
                    wait = BASE_BACKOFF ** attempt
                    logger.info(f"[OrderEngine] {wait:.1f}초 후 재시도")
                    await asyncio.sleep(wait)

        # 최종 실패
        await self._update_queue_status(task.queue_id, "failed")
        self._pending.pop(task.order_number, None)
        await self._log(task, "execute_failed", f"최대 재시도 초과 ({MAX_RETRY}회)")
        # TradeLog(감사): 최종 실패 — event='fail'
        _trade_log(
            task, "fail",
            qty=task.order_quantity, price=task.order_price,
            status="FAILED", message=f"최대 재시도 초과 ({MAX_RETRY}회)",
        )
        await self._notify_admin_failure(task)

    async def _execute_order(self, task: OrderTask) -> bool:
        """
        BrokerAdapter를 통해 실제 증권사 API 호출 + 체결 확인 폴링
        broker_registry에서 연결된 어댑터를 조회하여 주문 전송
        """
        logger.info(
            f"[OrderEngine] 주문 전송: {task.order_number} "
            f"{task.order_type} {task.stock_code} "
            f"@{task.order_price:,}원 x{task.order_quantity}주 "
            f"(증권사: {task.broker_type})"
        )

        # 브로커 어댑터 조회
        adapter = broker_registry.get_adapter(
            task.user_id, task.broker_type, task.account_no
        )
        if not adapter and task.broker_type == "mock":
            # 페이퍼(모의) 트레이딩은 항상 가능해야 함 — 미등록 시 즉석 MockBroker.
            # 잔고/보유는 DB(Account/Holding)가 소스이므로 어댑터 상태 비영속이어도 무방.
            from app.adapters.mock_broker import MockBroker
            adapter = MockBroker()
            await adapter.connect("", "", task.account_no)
        if not adapter:
            logger.error(
                f"[OrderEngine] 증권사 어댑터 미연결: {task.broker_type} "
                f"(user={task.user_id}, account={task.account_no})"
            )
            raise ConnectionError(f"증권사 {task.broker_type} 미연결")

        # TradeLog(감사): 주문 전송 직전 — event='submit'
        _trade_log(
            task, "submit",
            qty=task.order_quantity, price=task.order_price,
        )

        # 주문 실행
        result: OrderResult
        if task.order_type == "BUY":
            result = await adapter.buy(
                task.stock_code, task.order_quantity, task.order_price
            )
        elif task.order_type == "SELL":
            result = await adapter.sell(
                task.stock_code, task.order_quantity, task.order_price
            )
        else:
            raise ValueError(f"알 수 없는 주문 유형: {task.order_type}")

        if not result.success:
            logger.warning(
                f"[OrderEngine] 주문 거부: {task.order_number} — {result.message}"
            )
            # TradeLog(감사): 브로커 거절 — event='reject'
            _trade_log(
                task, "reject",
                qty=task.order_quantity, price=task.order_price,
                status="rejected", message=result.message,
                order_no=(result.order_no or None),
            )
            raise RuntimeError(f"주문 거부: {result.message}")

        # 주문 접수 성공 — 체결 확인 폴링
        logger.info(
            f"[OrderEngine] 주문 접수: {task.order_number} → "
            f"증권사 주문번호: {result.order_no}"
        )

        # DB에 증권사 주문번호 기록
        await self._update_broker_order_no(task.queue_id, result.order_no)

        # 즉시 체결 브로커(mock/페이퍼·시장가 등)는 OrderResult 가 체결 수량을 즉시 보고함.
        # 이 경우 Order 테이블 폴링을 기다리지 않고 바로 체결 처리. (이전엔 EXECUTED 를
        # 아무도 세팅하지 않아 30초 폴링 후 무조건 타임아웃 실패하던 버그)
        if result.filled_qty and result.filled_qty > 0:
            await self._mark_order_filled(task, result)
            return True

        # 비동기 체결 증권사: 체결 확인 폴링 (로컬 DB → 증권사 체결조회 순)
        start = asyncio.get_event_loop().time()
        while asyncio.get_event_loop().time() - start < FILL_TIMEOUT:
            fill = await self._check_fill(task, result.order_no, adapter)
            if fill:
                await self._mark_order_filled(task, result, fill)
                return True
            await asyncio.sleep(POLL_INTERVAL)

        # ★접수는 됐다★ — 체결만 확인이 안 됐다. 재시도(=재전송) 금지.
        logger.warning(
            "[OrderEngine] %s 체결 미확인(접수 완료, broker_order_no=%s) — "
            "재전송하지 않고 미확정으로 남긴다",
            task.order_number, result.order_no,
        )
        raise FillPendingError(result.order_no)

    async def _check_fill(
        self, task: OrderTask, broker_order_no: str = "", adapter=None
    ) -> Optional[dict]:
        """체결 확인 — 로컬 DB 우선, 그다음 증권사 체결조회(대사).

        반환: 전량 체결이면 {filled_qty, filled_price, source}, 아니면 None.

        ★왜 어댑터 조회가 필요한가★ 로컬 `Order.status=='EXECUTED'` 를 채우는 곳은
        `_mark_order_filled` 자신뿐이다. 즉 DB 만 보면 "내가 확정해야 확정된다" 는
        순환이라 비동기 체결 증권사에서는 폴링이 영원히 성립하지 않고, 항상
        FillPendingError(미확정) 로 끝났다. 실제 체결 여부는 증권사에 물어야 안다.

        ★부분체결은 체결로 치지 않는다★ 수량/가격만 기록하고 None 을 돌려 계속
        폴링한다. 잔량이 남았는데 filled 로 승격하면 보유수량이 실제보다 부풀고
        이후 매도가 어긋난다(§178: 확인된 것만 확정).
        """
        db = SessionLocal()
        try:
            order = db.query(Order).filter(
                Order.order_number == task.order_number
            ).first()
            if order and order.status == "EXECUTED":
                return {
                    "filled_qty": order.executed_quantity or task.order_quantity,
                    "filled_price": order.executed_price or task.order_price,
                    "source": "local",
                }
        finally:
            db.close()

        # ── 증권사 체결조회 ──────────────────────────────────────────────
        # 지원하지 않는 브로커(모의/코인 등)는 정직하게 생략한다 — 가짜 승격 금지(§178).
        if not broker_order_no or adapter is None:
            return None
        if not hasattr(adapter, "get_order_fills"):
            return None

        try:
            info = await adapter.get_order_fills(broker_order_no)
        except Exception as exc:  # noqa: BLE001 — 조회 실패는 '미체결'이 아니라 '모름'
            logger.warning(
                "[OrderEngine] %s 체결조회 실패(미확정 유지): %s",
                task.order_number, exc,
            )
            return None

        if not isinstance(info, dict) or not info.get("found"):
            return None

        filled_qty = float(info.get("filled_qty") or 0)
        order_qty = float(info.get("order_qty") or 0)
        filled_price = float(info.get("filled_price") or 0)
        if filled_qty <= 0:
            return None  # 접수만 확인됨 — 미체결 대기(지정가는 정상 상황)

        if order_qty > 0 and filled_qty < order_qty:
            # 부분체결 — 실측 수량/가격만 남기고 계속 폴링한다.
            await self._record_partial_fill(task, filled_qty, filled_price, order_qty)
            return None

        return {
            "filled_qty": int(filled_qty),
            "filled_price": filled_price or task.order_price,
            "source": "broker",
        }

    async def _record_partial_fill(
        self, task: OrderTask, filled_qty: float, filled_price: float, order_qty: float
    ) -> None:
        """부분체결 실측치를 OrderQueue 에 기록 — 상태는 올리지 않는다."""
        db = SessionLocal()
        try:
            oq = db.query(OrderQueue).filter(OrderQueue.id == task.queue_id).first()
            if oq:
                oq.filled_qty = int(filled_qty)
                if filled_price > 0:
                    oq.filled_price = filled_price
                db.commit()
            logger.info(
                "[OrderEngine] %s 부분체결 %s/%s — 미확정 유지, 계속 확인",
                task.order_number, filled_qty, order_qty,
            )
        except Exception as exc:  # noqa: BLE001
            logger.warning("[OrderEngine] 부분체결 기록 실패: %s", exc)
        finally:
            db.close()

    async def _update_broker_order_no(self, queue_id: int, broker_order_no: str):
        """증권사 반환 주문번호를 OrderQueue에 기록"""
        db = SessionLocal()
        try:
            oq = db.query(OrderQueue).filter(OrderQueue.id == queue_id).first()
            if oq:
                oq.broker_order_no = broker_order_no
                db.commit()
        except Exception as e:
            logger.error(f"[OrderEngine] broker_order_no 기록 실패: {e}")
        finally:
            db.close()

    async def _mark_order_filled(
        self, task: OrderTask, result: Optional[OrderResult] = None,
        fill: Optional[dict] = None,
    ):
        """OrderQueue 상태를 filled로 업데이트 + 체결 수량/가격 기록 + 보유종목 누적.

        `fill` 은 증권사 체결조회(대사)로 확인한 실측치다. 있으면 그것을 쓴다 —
        `result` 는 주문 접수 응답이라 비동기 체결 증권사에서는 filled_qty=0 이고,
        그대로 두면 '주문한 수량대로 체결됐다'는 가정값이 기록된다(§178 위반).
        """
        filled_qty = task.order_quantity
        filled_price = task.order_price
        db = SessionLocal()
        realized_pnl = None
        try:
            oq = db.query(OrderQueue).filter(
                OrderQueue.id == task.queue_id
            ).first()
            if oq:
                oq.status = "filled"
                oq.executed_at = datetime.now(timezone.utc)
                if fill:
                    oq.filled_qty = int(fill.get("filled_qty") or task.order_quantity)
                    oq.filled_price = float(fill.get("filled_price") or task.order_price)
                    filled_qty = oq.filled_qty
                    filled_price = oq.filled_price
                elif result:
                    oq.filled_qty = result.filled_qty or task.order_quantity
                    oq.filled_price = result.filled_price or task.order_price
                    filled_qty = oq.filled_qty
                    filled_price = oq.filled_price

            # Order 테이블도 체결 상태로 갱신 (이전엔 PENDING 으로 방치 → 화면/조회가
            # 영원히 '주문 처리 중'. _check_fill 의 EXECUTED 신호도 여기서 채워짐)
            order = db.query(Order).filter(
                Order.order_number == task.order_number
            ).first()
            if order:
                order.status = "EXECUTED"
                order.executed_price = float(filled_price or task.order_price)
                order.executed_quantity = int(filled_qty or task.order_quantity)
                # v9: Holding 부분체결 누적 (가중평균 평균단가 + 실현손익)
                try:
                    realized_pnl = self._apply_fill_to_holding(
                        db=db,
                        user_id=task.user_id,
                        stock_code=task.stock_code,
                        stock_name=task.stock_name,
                        side=(task.order_type or "").lower(),
                        fill_qty=float(filled_qty or 0),
                        fill_price=float(filled_price or 0),
                    )
                except Exception as exc:  # noqa: BLE001
                    logger.warning("[OrderEngine] holding 누적 실패: %s", exc)
            # 2026-07: commit 을 if order 블록 밖으로 이동 — 매칭 Order 행이 없는
            # OrderQueue 단독 경로(create_and_enqueue)에서 filled_qty/filled_price/
            # executed_at 이 커밋되지 않고 db.close() 로 롤백되던 체결 컬럼 유실 버그 수정.
            db.commit()
        finally:
            db.close()

        # TradeLog(감사): 체결 확정 — 전량이면 'fill', 부분이면 'partial_fill'
        _is_partial = bool(
            result and result.filled_qty and result.filled_qty < task.order_quantity
        )
        _trade_log(
            task, "partial_fill" if _is_partial else "fill",
            qty=task.order_quantity, price=task.order_price,
            filled_qty=filled_qty, filled_price=filled_price,
            order_no=((result.order_no if result else None) or None),
            status="PARTIAL" if _is_partial else "EXECUTED",
            meta={"realized_pnl": realized_pnl} if realized_pnl is not None else None,
        )

        # 고객 텔레그램 체결 알림 (옵션 — telegram_chat_id 등록된 사용자만)
        try:
            schedule_async_notify(
                user_id=task.user_id,
                side=task.order_type,
                stock_name=task.stock_name,
                stock_code=task.stock_code,
                qty=int(filled_qty or 0),
                price=float(filled_price or 0),
            )
        except Exception as exc:  # noqa: BLE001
            logger.warning("[OrderEngine] 텔레그램 체결 알림 실패: %s", exc)

    # ── 부분체결 → Holding 누적 (v9) ───────────────────────────────

    def _apply_fill_to_holding(
        self,
        db: Session,
        user_id: int,
        stock_code: str,
        stock_name: str,
        side: str,             # 'buy' | 'sell'
        fill_qty: float,
        fill_price: float,
    ) -> Optional[float]:
        """부분/전체 체결 → Holding 평균단가 누적.

        BUY: 가중평균 갱신, SELL: 실현손익 계산 + qty 차감.
        """
        if fill_qty <= 0 or side not in ("buy", "sell"):
            return None
        # 사용자의 활성 계좌 (없으면 생성)
        account = db.query(Account).filter(Account.user_id == user_id).first()
        if not account:
            return None  # 계좌 없으면 누적 불가 — 외부 동기화 흐름에 의존
        holding = db.query(Holding).filter(
            Holding.account_id == account.id,
            Holding.stock_code == stock_code,
        ).first()
        if not holding:
            if side == "sell":
                return None  # 보유분 없는 매도 — 무시 (이상 상태)
            holding = Holding(
                account_id=account.id,
                stock_code=stock_code,
                stock_name=stock_name,
                quantity=0,
                avg_price=0.0,
            )
            db.add(holding)
            db.flush()  # id 확보
        realized = update_holding_from_fill(
            holding=holding,
            side=side,
            fill_qty=fill_qty,
            fill_price=fill_price,
        )
        # 평가/수익률 재계산
        try:
            cur_price = float(holding.current_price or fill_price)
            holding.eval_amount = (holding.quantity or 0) * cur_price
            cost = (holding.quantity or 0) * (holding.avg_price or 0)
            holding.profit = holding.eval_amount - cost
            holding.profit_rate = (holding.profit / cost * 100) if cost > 0 else 0.0
        except Exception:
            pass
        return realized

    # ── 미체결 주문 복구 ───────────────────────────────────────────

    async def _recover_pending_orders(self):
        """서버 재시작 시 미체결 주문 복구.

        ★`executing` 은 재큐잉하지 않는다★ — `executing` 은 워커가 이미 집어서
        브로커로 보냈거나 보내는 중이던 상태다. 재기동했다고 다시 큐에 넣으면
        같은 주문이 증권사에 두 번 나간다(실계좌 중복 체결). 어느 쪽인지 서버는
        알 수 없으므로 §178 대로 '미확정(unconfirmed)'으로 남기고 경고만 남긴다.
        자동 확정 경로는 없다 — healthcheck 의 unconfirmed 계수로 노출되며 증권사
        주문내역과 사람이 대조해야 한다.

        `pending` 은 워커가 아직 집지 않은 상태 = 브로커 전송 이력이 없으므로
        재큐잉해도 안전하다.
        """
        db = SessionLocal()
        try:
            inflight = db.query(OrderQueue).filter(
                OrderQueue.status == "executing"
            ).all()
            if inflight:
                logger.warning(
                    "[OrderEngine] 재기동 시점에 전송중이던 주문 %d건 — 중복 전송 방지를 "
                    "위해 재시도하지 않고 'unconfirmed' 로 표기(계좌 주문내역으로 확인 필요)",
                    len(inflight),
                )
                for oq in inflight:
                    oq.status = "unconfirmed"
                db.commit()

            stale = db.query(OrderQueue).filter(
                OrderQueue.status == "pending"
            ).all()
            if not stale:
                return
            logger.info(f"[OrderEngine] 미체결 주문 {len(stale)}건 복구")
            for oq in stale:
                # 이미 메모리 큐에 있는 주문은 재삽입 금지 (이중 체결 방지).
                # 정상 운영 중 enqueue 직후 복구가 돌아도 같은 주문을 두 번 처리하지 않음.
                if oq.order_number in self._pending:
                    continue
                task = OrderTask(
                    queue_id=oq.id,
                    order_number=oq.order_number,
                    user_id=oq.user_id,
                    stock_code=oq.stock_code,
                    stock_name=oq.stock_name,
                    order_type=oq.order_type,
                    order_price=oq.order_price,
                    order_quantity=oq.order_quantity,
                )
                await self.enqueue(task)
                await self._log(task, "recover", "서버 재시작 후 복구")
                # TradeLog(감사): 미체결 주문 복구 — event='recover'
                _trade_log(
                    task, "recover", source="recover",
                    qty=task.order_quantity, price=task.order_price,
                    status="recover", message="서버 재시작 후 복구",
                )
        finally:
            db.close()

    # ── 관리자 알림 ───────────────────────────────────────────────

    async def _notify_admin_failure(self, task: OrderTask):
        """주문 최종 실패 시 관리자 FCM 알림 발송"""
        db = SessionLocal()
        try:
            admin_tokens = (
                db.query(DeviceToken)
                .join(User, User.id == DeviceToken.user_id)
                .filter(User.is_admin == True, DeviceToken.is_active == True)
                .all()
            )
            for dt in admin_tokens:
                send_push(
                    token=dt.token,
                    title="⚠️ 주문 실행 실패",
                    body=(
                        f"{task.order_type} {task.stock_code} "
                        f"{task.order_quantity}주 @{task.order_price:,}원 — "
                        f"주문번호: {task.order_number}"
                    ),
                    data={
                        "type": "order_failure",
                        "order_number": task.order_number,
                        "user_id": str(task.user_id),
                    },
                )
            logger.info(
                f"[OrderEngine] 관리자 알림 {len(admin_tokens)}명 발송: {task.order_number}"
            )
        finally:
            db.close()

    # ── 헬퍼 ─────────────────────────────────────────────────────

    async def _update_queue_status(self, queue_id: int, status: str):
        db = SessionLocal()
        try:
            oq = db.query(OrderQueue).filter(OrderQueue.id == queue_id).first()
            if oq:
                oq.status = status
                if status == "filled":
                    oq.executed_at = datetime.now(timezone.utc)
                db.commit()
        except Exception as e:
            logger.error(f"[OrderEngine] 큐 상태 업데이트 실패: {e}")
        finally:
            db.close()

    async def _log(self, task: OrderTask, action: str, message: str):
        db = SessionLocal()
        try:
            log = OrderLog(
                queue_id=task.queue_id,
                order_number=task.order_number,
                user_id=task.user_id,
                action=action,
                message=message,
            )
            db.add(log)
            db.commit()
        except Exception as e:
            logger.error(f"[OrderEngine] 로그 저장 실패: {e}")
        finally:
            db.close()


# 싱글턴 인스턴스
order_engine = OrderEngine()
