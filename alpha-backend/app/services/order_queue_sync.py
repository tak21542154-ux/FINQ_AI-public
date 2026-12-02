"""취소가 **아직 안 나간 주문**을 실행 큐에서도 내리는 한 벌.

★왜 필요한가★ `/api/order/cancel` 은 `Order.status` 만 `CANCELLED` 로 바꾸고
현금을 환불한다. 그런데 실제로 증권사에 주문을 내는 것은 `Order` 가 아니라
`OrderQueue` 행이고, 그 행은 취소 뒤에도 `pending` 그대로 남는다.
`order_engine._recover_pending_orders` 는 서버가 재기동할 때
`OrderQueue.status == "pending"` 인 행을 **전부 다시 큐에 넣어 증권사로 보낸다.**
즉 고객이 취소하고 환불까지 받은 주문이, 배포·재기동 한 번에 되살아나 실제로 나간다.

★`pending` 만 내린다★ 엔진 자신의 판정과 **같은 자(尺)** 다 —
`_recover_pending_orders` 의 머리말이 「`pending` 은 워커가 아직 집지 않은 상태 =
브로커 전송 이력이 없으므로 재큐잉해도 안전하다」고 못박아 두었다. 뒤집으면
`pending` 이 아닌 행은 **이미 나갔거나 나가는 중**이라 서버가 결과를 모른다.
그런 행을 `cancelled` 로 적으면 '증권사에서도 취소됐다' 는 없는 사실이 된다(§178).
그 갈래는 여기서 손대지 않고 엔진의 판정(`unconfirmed` 등)에 그대로 맡긴다.

★이 모듈은 판정만 한다★ DB 에 쓰지 않는다 — 쓰는 자리는 라우트 한 곳뿐이다.
"""

from typing import Any, Dict, Optional

# 엔진이 재기동 때 다시 보내는 유일한 상태(`_recover_pending_orders`).
# 이 값이 아닌 행은 전송 이력이 있거나 이미 끝난 행이다.
QUEUE_STATUS_UNSENT = "pending"

# `OrderQueue.status` 가 쓰는 말 그대로다(`models.py:268` 주석의 다섯 값 중 하나).
QUEUE_STATUS_CANCELLED = "cancelled"


def _is_unsent(current) -> bool:
    """이 큐 행이 **아직 증권사로 나가지 않았다**고 말할 수 있는가.

    ★못 재면 아니라고 한다★ 값이 문자열이 아니면(행이 이상하다) 손대지 않는다.
    """
    if not isinstance(current, str):
        return False
    return current.strip().lower() == QUEUE_STATUS_UNSENT


def queue_status_after_cancel(current) -> Optional[str]:
    """주문 취소 뒤 `OrderQueue.status` 에 적을 값. 손대지 말아야 하면 `None`.

    ★못 재면 손대지 않는다★ 값이 문자열이 아니거나(행이 이상하다) `pending` 이
    아니면 `None` 이다. 취소는 **덜 보내는** 쪽으로만 움직여야 하고, 이미 나간
    주문을 장부에서만 지우면 고객은 안 산 줄 아는데 계좌에는 주식이 들어온다.
    """
    if not _is_unsent(current):
        return None
    return QUEUE_STATUS_CANCELLED


def queue_values_after_modify(
    current, new_price, new_quantity
) -> Optional[Dict[str, Any]]:
    """주문 정정 뒤 `OrderQueue` 행에 덮어쓸 값. 손대지 말아야 하면 `None`.

    ★왜 필요한가★ `/api/order/modify` 는 `Order.order_price`·`order_quantity`
    만 바꾸고 큐 행의 같은 두 칸은 **주문 시점의 값 그대로** 둔다. 그 행이
    `pending` 인 채로 서버가 재기동하면 `_recover_pending_orders` 가
    **정정 전 가격·수량**으로 증권사에 보낸다 — 고객이 2,000원에서 1,500원으로
    내려 두었는데 2,000원에 산다.

    ★어긋날 수 있는 칸은 정확히 이 둘이다★ `_recover_pending_orders` 가
    `OrderTask` 에 싣는 칸은 여덟(`queue_id`·`order_number`·`user_id`·
    `stock_code`·`stock_name`·`order_type`·`order_price`·`order_quantity`)인데,
    정정이 건드리는 것은 뒤의 둘뿐이다. 나머지 여섯은 갈라질 길이 없다.

    ★취소와 **같은 자(尺)** 를 쓴다 — `pending` 만★ `pending` 이 아닌 행은 이미
    나갔거나 나가는 중이라, 거기에 새 값을 적으면 「증권사에 이 가격으로 보냈다」
    는 **없는 사실**이 된다(§178). 그 갈래는 손대지 않는다.

    ★쓸 수 없는 값은 적지 않는다★ 라우트가 5단계 검증을 먼저 통과시키므로 여기
    까지 오는 값은 양수지만, 그렇지 않은 값을 큐에 적으면 재기동 때 **0주 주문**
    이 나간다. 못 쓸 값이면 `None` 을 내고 판단은 부르는 쪽에 남긴다.
    """
    if not _is_unsent(current):
        return None
    if isinstance(new_price, bool) or not isinstance(new_price, (int, float)):
        return None
    if isinstance(new_quantity, bool) or not isinstance(new_quantity, int):
        return None
    if new_price <= 0 or new_quantity <= 0:
        return None
    return {"order_price": float(new_price), "order_quantity": new_quantity}
