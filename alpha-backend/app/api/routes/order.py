"""
주문 API 라우터
- 5단계 검증 미들웨어 적용
- 주문 실행 엔진 큐 삽입
- 주문 결과 WebSocket 통지 (주문을 낸 본인에게만 — `send_execution_to_owner`)
"""

import random
import string
import logging

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.api.deps import get_current_user
from app.models.models import User, Order, Account, OrderQueue
from app.schemas.schemas import OrderRequest, OrderModify, OrderCancel, OrderResponse
from app.middleware.order_validator import order_validator
from app.engine.order_engine import order_engine
from app.services.partial_fill import (
    measured_filled_qty,
    modify_cash_delta,
    quantity_below_filled,
    settled_executed_qty,
)
from app.services.order_queue_sync import (
    queue_status_after_cancel,
    queue_values_after_modify,
)
from app.ws.realtime import manager as ws_manager

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/order", tags=["주문"])


def generate_order_number() -> str:
    return "ORD" + "".join(random.choices(string.digits, k=12))


async def _create_order(
    db: Session, user: User, data: OrderRequest, order_type: str
) -> OrderResponse:
    """공통 주문 생성 로직 — 5단계 검증 → DB 저장 → 엔진 큐 삽입 → WS 통지(본인만)"""

    # ── 1. 5단계 검증 ─────────────────────────────────────────────
    order_validator.validate(
        db=db,
        user=user,
        stock_code=data.stock_code,
        order_price=data.price,
        order_quantity=data.quantity,
        order_type=order_type,
    )

    # ── 2. 잔고 체크 (BUY) ────────────────────────────────────────
    account = db.query(Account).filter(Account.user_id == user.id).first()
    total_amount = data.price * data.quantity

    if order_type == "BUY" and account.cash_balance < total_amount:
        raise HTTPException(status_code=400, detail="잔고가 부족합니다.")

    # ── 3. Order DB 저장 ──────────────────────────────────────────
    order_number = generate_order_number()
    order = Order(
        user_id=user.id,
        order_number=order_number,
        stock_code=data.stock_code,
        stock_name=data.stock_name,
        order_type=order_type,
        order_price=data.price,
        order_quantity=data.quantity,
        executed_price=None,
        executed_quantity=0,
        status="PENDING",
    )
    db.add(order)

    if order_type == "BUY":
        account.cash_balance -= total_amount

    db.commit()
    db.refresh(order)

    # ── 4. 주문 실행 엔진 큐 삽입 ─────────────────────────────────
    task = await order_engine.create_and_enqueue(
        db=db,
        order_number=order_number,
        user_id=user.id,
        stock_code=data.stock_code,
        stock_name=data.stock_name,
        order_type=order_type,
        order_price=data.price,
        order_quantity=data.quantity,
    )

    # ── 5. WebSocket 통지 — 주문을 낸 본인에게만 ──────────────────
    await ws_manager.send_execution_to_owner(user.id, {
        "event": "order_created",
        "order_number": order_number,
        "stock_code": data.stock_code,
        "stock_name": data.stock_name,
        "order_type": order_type,
        "price": data.price,
        "quantity": data.quantity,
        "status": "PENDING",
        "queue_id": task.queue_id,
    })

    return OrderResponse(
        order_number=order.order_number,
        stock_code=order.stock_code,
        stock_name=order.stock_name,
        order_type=order_type,
        price=order.order_price,
        quantity=order.order_quantity,
        status=order.status,
        created_at=order.created_at,
    )


@router.post("/buy", response_model=OrderResponse, summary="매수 주문")
async def buy_order(
    data: OrderRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return await _create_order(db, current_user, data, "BUY")


@router.post("/sell", response_model=OrderResponse, summary="매도 주문")
async def sell_order(
    data: OrderRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return await _create_order(db, current_user, data, "SELL")


@router.post("/modify", summary="주문 정정")
async def modify_order(
    data: OrderModify,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # ── 5단계 검증 (수량/가격 변경 기준으로 재검증) ──────────────────
    order = db.query(Order).filter(
        Order.order_number == data.order_number,
        Order.user_id == current_user.id,
        Order.status == "PENDING",
    ).first()
    if not order:
        raise HTTPException(status_code=404, detail="미체결 주문을 찾을 수 없습니다.")

    # ★이 주문이 지금까지 실제로 체결된 수량 — 취소와 **같은 자(尺)** 다★
    # 부분체결은 `Order.executed_quantity` 를 0 으로 두고 실측치를
    # `OrderQueue.filled_qty` 에만 적는다(엔진의 의도된 설계 — `_record_partial_fill`).
    # 그것을 안 보면 아래 두 가지가 모두 어긋난다. BUY 뿐 아니라 SELL 도 재야 한다 —
    # 수량 판정에는 방향이 없다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴‴′).
    filled_qty = settled_executed_qty(
        order.executed_quantity,
        measured_filled_qty(db, [order.order_number]).get(order.order_number),
        order.order_quantity,
    )

    # ★이미 체결된 수량보다 적게 깎지 못하게 막는다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴‴′)★
    # 아래 `order.order_quantity = data.new_quantity` 는 주문량을 통째로 갈아끼울 뿐
    # 체결량과 대조하지 않는다. 폰은 이미 막아 두었지만(조각 ㋿¹⁹⁵′ᶜ) PC·API 직접
    # 호출은 그대로 통과해 **주문량보다 많이 체결된 줄**이 남았다.
    # 5단계 검증보다 **앞에서** 막는다 — `validate` 는 라이센스·한도·리스크를 보는
    # 자리고 통과 시 중복주문 캐시에 시각을 적으므로, 거절할 정정 때문에 뒤이은
    # 정상 주문이 5초간 막히면 안 된다.
    # ★§178★ 못 재면 막지 않는다(`quantity_below_filled` 가 `filled=0` 에 침묵한다).
    if quantity_below_filled(data.new_quantity, filled_qty):
        # 여기 오면 `filled_qty` 는 0 보다 큰 수다. `6.0` 으로 보이지 않게만 다듬는다.
        filled_text = (
            str(int(filled_qty)) if float(filled_qty).is_integer() else str(filled_qty)
        )
        raise HTTPException(
            status_code=400,
            detail=(
                f"이미 {filled_text}주가 체결됐습니다. "
                "그보다 적은 수량으로는 정정할 수 없습니다."
            ),
        )

    order_validator.validate(
        db=db,
        user=current_user,
        stock_code=order.stock_code,
        order_price=data.new_price,
        order_quantity=data.new_quantity,
        order_type=order.order_type,
        order_number=order.order_number,
    )

    # 잔고 차액 조정 (BUY)
    if order.order_type == "BUY":
        account = db.query(Account).filter(Account.user_id == current_user.id).first()
        # ★이미 체결된 몫은 다시 값을 매기지 않는다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴‴)★
        # 값을 내리면 이미 쓴 돈이 잔고로 되살아나고, 값을 올리면 필요 없는 돈까지
        # 더 요구해 「잔고가 부족합니다」로 막힌다.
        diff = modify_cash_delta(
            order.order_price,
            order.order_quantity,
            data.new_price,
            data.new_quantity,
            filled_qty,
        )
        if diff > 0 and account.cash_balance < diff:
            raise HTTPException(status_code=400, detail="잔고가 부족합니다.")
        account.cash_balance -= diff

    order.order_price = data.new_price
    order.order_quantity = data.new_quantity

    # ★아직 안 나간 주문은 실행 큐 행도 함께 고친다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴‴‴ᵃ¹)★
    # 증권사로 주문을 내는 것은 `Order` 가 아니라 `OrderQueue` 행이다. 위 두 줄은
    # 장부만 고치므로, 그 행이 `pending` 인 채로 서버가 재기동하면
    # `order_engine._recover_pending_orders` 가 **정정 전 가격·수량**으로 증권사에
    # 보낸다 — 고객이 2,000원에서 1,500원으로 내려 두었는데 2,000원에 산다.
    # ★`pending` 만 고친다★ 취소와 **같은 자(尺)** 다(`queue_values_after_modify`).
    # 이미 나갔거나 나가는 중인 행에 새 값을 적으면 「증권사에 이 가격으로 보냈다」는
    # 없는 사실이 된다(§178).
    # ★정정을 막지 않는다★ 큐 행이 없거나 조회가 실패해도 정정 자체는 종전 그대로
    # 진행된다 — 고객이 가격을 고치는 자리가 부수효과가 되면 더 나쁘다.
    try:
        oq = db.query(OrderQueue).filter(
            OrderQueue.order_number == data.order_number
        ).first()
        if oq is not None:
            next_values = queue_values_after_modify(
                oq.status, data.new_price, data.new_quantity
            )
            if next_values:
                oq.order_price = next_values["order_price"]
                oq.order_quantity = next_values["order_quantity"]
    except Exception as exc:  # noqa: BLE001
        logger.warning(
            "[Order] 정정 큐 반영 실패(정정은 그대로 진행): %s / %s",
            data.order_number, exc,
        )

    db.commit()

    # WS 통지 — 주문을 낸 본인에게만
    await ws_manager.send_execution_to_owner(current_user.id, {
        "event": "order_modified",
        "order_number": data.order_number,
        "new_price": data.new_price,
        "new_quantity": data.new_quantity,
        "status": "PENDING",
    })

    return {"message": "주문이 정정되었습니다.", "order_number": data.order_number}


@router.post("/cancel", summary="주문 취소")
async def cancel_order(
    data: OrderCancel,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(
        Order.order_number == data.order_number,
        Order.user_id == current_user.id,
        Order.status == "PENDING",
    ).first()
    if not order:
        raise HTTPException(status_code=404, detail="미체결 주문을 찾을 수 없습니다.")

    if order.order_type == "BUY":
        account = db.query(Account).filter(Account.user_id == current_user.id).first()
        # ★이미 쓴 돈은 돌려주지 않는다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ³′)★
        # 현금은 주문 시점에 **전량 선차감**되고(`_create_order`), 엔진은 체결 때
        # 현금을 한 줄도 건드리지 않는다. 그래서 환불은 「아직 안 쓴 만큼」이다.
        # 그런데 부분체결은 `Order.executed_quantity` 를 0 으로 두므로(엔진의 의도된
        # 설계 — `_record_partial_fill`), 그 값만 빼면 **증권사에서 이미 체결된
        # 수량의 현금까지** 돌려준다. 실측치(`OrderQueue.filled_qty`)를 읽어 뺀다.
        filled_qty = settled_executed_qty(
            order.executed_quantity,
            measured_filled_qty(db, [order.order_number]).get(order.order_number),
            order.order_quantity,
        )
        remaining_qty = order.order_quantity - filled_qty
        # 못 재거나 실측이 주문량을 넘어도 **음수 환불(= 추가 차감)은 하지 않는다.**
        # 취소는 고객이 돈을 돌려받는 자리지 더 빼앗기는 자리가 아니다.
        if remaining_qty > 0:
            account.cash_balance += order.order_price * remaining_qty

    order.status = "CANCELLED"

    # ★아직 안 나간 주문은 실행 큐에서도 내린다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴‴‴ᵃ)★
    # 증권사로 주문을 내는 것은 `Order` 가 아니라 `OrderQueue` 행이고, 그 행은
    # 취소 뒤에도 `pending` 그대로 남는다. `order_engine._recover_pending_orders`
    # 는 재기동 때 `pending` 행을 전부 다시 큐에 넣어 증권사로 보낸다 —
    # 환불까지 받은 주문이 배포 한 번에 되살아난다.
    # ★`pending` 만 내린다★ 그것이 엔진이 「전송 이력이 없다」고 못박은 유일한
    # 상태다. 나머지는 이미 나갔거나 나가는 중이라 결과를 모른다(§178).
    # ★환불을 막지 않는다★ 큐 행이 없거나 조회가 실패해도 취소 자체는 그대로
    # 진행된다 — 고객이 돈을 돌려받는 자리가 부수효과가 되면 더 나쁘다.
    try:
        oq = db.query(OrderQueue).filter(
            OrderQueue.order_number == data.order_number
        ).first()
        if oq is not None:
            next_status = queue_status_after_cancel(oq.status)
            if next_status:
                oq.status = next_status
    except Exception as exc:  # noqa: BLE001
        logger.warning(
            "[Order] 취소 큐 반영 실패(취소는 그대로 진행): %s / %s",
            data.order_number, exc,
        )

    db.commit()

    # WS 통지 — 주문을 낸 본인에게만
    await ws_manager.send_execution_to_owner(current_user.id, {
        "event": "order_cancelled",
        "order_number": data.order_number,
        "status": "CANCELLED",
    })

    return {"message": "주문이 취소되었습니다.", "order_number": data.order_number}
