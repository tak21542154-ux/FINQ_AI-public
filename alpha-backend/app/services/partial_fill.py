"""증권사가 **실제로 잰** 부분체결 수량을 읽는 한 벌.

★왜 따로 있나★ 부분체결은 `order_engine._record_partial_fill` 이
`OrderQueue.filled_qty` 에만 적고 `Order` 행은 `executed_quantity=0` ·
`status='PENDING'` 그대로 둔다(의도된 설계 — 잔량이 남았는데 filled 로 승격하면
보유수량이 부풀고 이후 매도가 어긋난다). 그래서 `Order` 만 읽는 곳은 부분체결을
'한 주도 안 붙었다' 로 읽는다. 그 실측치가 필요한 자리가 둘 이상이라
(미체결 표 `/api/account/pending` · 취소 환불 `/api/order/cancel`)
같은 주문을 두 곳이 다르게 판정하지 않도록 규칙을 여기 한 벌로 둔다.

★이 모듈은 읽기만 한다★ `OrderQueue`·`Order` 어느 쪽에도 쓰지 않는다.
부분체결을 장부에 승격시킬지는 엔진의 판단이다.
"""

import logging
from typing import Optional

from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)


def _is_number(v) -> bool:
    """`True`/`False` 는 수로 치지 않는다 — `isinstance(True, int)` 가 참이다."""
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def measured_filled_qty(db: Session, order_numbers: list) -> dict:
    """주문번호별 증권사 실측 부분체결 수량 — `{주문번호: 체결수량}`.

    ★못 재면 빈 dict 다★ 조회가 실패해도 호출부는 **이 모듈이 없던 때와 똑같이**
    장부값으로 굴러가야 한다. 미체결 목록을 통째로 잃거나 취소가 막히는 것이 더 나쁘다.
    """
    numbers = [n for n in (order_numbers or []) if n]
    if not numbers:
        return {}
    try:
        from app.models.models import OrderQueue

        rows = (
            db.query(OrderQueue)
            .filter(OrderQueue.order_number.in_(numbers))
            .all()
        )
        return {
            r.order_number: r.filled_qty
            for r in rows
            if r.order_number and _is_number(r.filled_qty)
        }
    except Exception as e:  # noqa: BLE001
        logger.warning(f"[PartialFill] 부분체결 실측치 조회 실패(장부값 유지): {e}")
        return {}


def settled_executed_qty(ledger, measured: Optional[float], ordered) -> int:
    """이 주문이 **지금까지 실제로 체결된 수량**. 장부가 이미 말한 값이 우선이다.

    ★재지 않은 수를 채우지 않는다★ 실측치는 `0` 보다 클 때만 쓴다.
    `0` 은 부분체결이 아니라 '아직 한 주도 안 붙었다' 이고 장부값과 같다.

    ★실측이 주문량 이상이면 **주문량으로 깎아서** 낸다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴‴″)★
    이 행이 표현할 수 있는 최대는 주문량이다 — 그보다 크게 내면 잔량
    (`주문량 - 체결량`)이 음수가 된다. 그렇다고 `0` 으로 되돌리면 **잰 적 있는
    체결을 '한 주도 안 붙었다' 로 뒤집는 것**이라 그게 §178 위반이다. 예전에는
    `0` 이었고, 그 값이 취소 환불(`/api/order/cancel`)로 흘러 **증권사에서 이미
    나간 돈까지 잔고로 되살아났다.**

    ★이건 승격이 아니다★ `status` 는 한 글자도 건드리지 않는다(이 모듈은 읽기만
    한다). PENDING 인 채로 '이만큼은 붙었다' 고 잰 값을 말할 뿐이고, `EXECUTED`
    로 올릴지는 여전히 엔진의 몫이다.

    ★어떻게 이 상태가 되나★ 엔진의 `_record_partial_fill` 은 증권사가 준 주문량
    보다 **적게** 붙었을 때만 적는다. 그러니 PENDING 행에서 실측이 장부 주문량
    이상이라면 **정정이 주문량을 깎았다**는 뜻이다 — 앞 조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴‴′ 가
    「체결량과 같게 깎기」를 일부러 통과시키므로 고객이 실제로 만들 수 있다.
    """
    if _is_number(ledger) and ledger > 0:
        return ledger
    if measured is None:
        return ledger if _is_number(ledger) else 0
    if not _is_number(ordered):
        return 0
    if measured <= 0 or ordered <= 0:
        return 0
    return measured if measured < ordered else ordered


def modify_cash_delta(old_price, old_quantity, new_price, new_quantity, filled) -> float:
    """정정 때 BUY 계좌에서 **추가로 빼야 할 현금**(음수면 돌려줄 돈).

    ★이미 쓴 돈은 다시 값을 매기지 않는다★ 현금은 주문 시점에 **전량 선차감**되고
    (`routes/order.py:_create_order`) 엔진은 체결 때 현금을 한 줄도 건드리지 않는다.
    그래서 계좌가 이 주문으로 잡고 있는 돈은 `구가격 × 주문량` 이고, 그중
    `구가격 × 체결량` 은 **증권사에서 이미 나간 돈**이다 — 정정으로 되돌릴 수 없다.
    정정이 다시 값을 매기는 것은 **아직 안 붙은 몫뿐**이다. 그래서
    `신가격 × 남은신수량 - 구가격 × 남은구수량` 이다.

    ★못 재면 종전과 글자 그대로 같다★ `filled` 가 0(= 재지 못했거나 한 주도 안 붙었다)
    이면 식이 `신가격×신수량 - 구가격×구수량` 으로 **정확히** 되돌아간다(§178).
    이 자리의 판정은 취소와 **한 벌**이다 — 체결량은 `settled_executed_qty` 가 잰다.

    ★남은 수량을 음수로 두지 않는다★ 체결량이 주문량을 넘어 보이는 행(승격 판정은
    엔진의 몫이라 여기서 단정하지 않는다)에서 음수 잔량이 곱해지면 **방향이 뒤집힌
    돈**이 오간다.
    """
    f = filled if _is_number(filled) and filled > 0 else 0
    old_remaining = old_quantity - f
    if old_remaining < 0:
        old_remaining = 0
    new_remaining = new_quantity - f
    if new_remaining < 0:
        new_remaining = 0
    return new_price * new_remaining - old_price * old_remaining


def quantity_below_filled(new_quantity, filled) -> bool:
    """정정 수량이 **실제로 잰** 체결량보다 적은가 — 그러면 막아야 한다.

    ★왜 막나★ `/api/order/modify` 는 `order.order_quantity` 를 통째로 갈아끼우고
    체결량과 대조하지 않는다. 부분체결 6주가 붙은 10주 주문을 4주로 정정하면
    **주문량보다 많이 체결된 줄**이 남는다 — 그 뒤로 잔량(주문량-체결량)을 세는
    모든 자리(미체결 표·환불 계산)가 음수를 만나고, 이미 증권사에서 나간 6주는
    되돌릴 방법이 없는데 장부만 4주라고 말한다.

    ★§178 — 재 봤을 때만 막는다★ `filled` 가 0/미측정(`settled_executed_qty` 가
    재지 못했을 때 주는 값)이면 **막지 않는다.** 재 본 적 없는 것을 근거로
    고객의 정정을 거절하지 않는다 — 판정은 그 뒤 단계가 한다.

    ★같은 수량은 막지 않는다★ 체결량과 같게 깎는 것은 '남은 잔량을 없앤다' 는
    뜻이고 장부가 어긋나지 않는다. 여기서 막는 것은 **더 적게** 깎는 것뿐이다.
    """
    if not (_is_number(filled) and filled > 0):
        return False
    if not _is_number(new_quantity):
        return False
    return new_quantity < filled
