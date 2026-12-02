"""★「오늘 이미 쓴 매수 금액」을 ⟪한 벌⟫ 로 센다 (2026-10-09 · 조각 `ᵈʳᵛ-ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊀)★

── 왜 생겼나 ────────────────────────────────────────────────────────────────
엔진은 실계좌 매수를 보낼 때마다 **일일 매수 한도**로 막는다
(`engine/scheduled_strategy_engine.py` `_limit_blocks_buy` ::
 `used + amount > limits["daily"]` → `BLOCKED_LIMIT` · 사유는
 「일일 매수 한도 초과 (오늘 X원 + 이번 Y원 > Z원)」).
그 `used` 를 세는 식이 ★그 함수 안에 인라인★ 으로만 있었다. 그래서
`GET /api/account/license` 는 한도 넷(`per_stock`·`daily`·`max_stocks`·
`daily_loss`)만 내려주고 ★「오늘 이미 쓴 금액」 칸은 0개★ 였다 —
PC·폰의 등록 전 경고(`lib/strategyOrderLimitNote`)가 실제 누계를 말할 수 없어
«오늘 다른 주문이 0원이어도» 라는 ★바닥★ 에서만 말해야 했다.

★식을 복제하지 않는다★ 라우트가 제 나름대로 합산하면 ⟪화면의 수⟫ 와
⟪엔진이 막는 수⟫ 가 갈라지고, 그때 화면은 거짓말을 한다. 그래서 이 모듈을
**엔진이 먼저 쓰고** 라우트가 같은 함수를 읽는다(읽는 자리 둘 · 식 한 벌).

── 두 원장을 함께 센다 (엔진 주석의 그 사유 그대로) ──────────────────────
수동 주문은 `orders`, 예약매매는 `order_executions` 에 쌓인다.
`middleware/order_validator` 의 Step3 는 `orders` 만 보므로 그대로 가져다 쓰면
예약매매가 하루 종일 주문해도 누적이 0으로 잡힌다.

  ① `order_executions` — 최종 거부/실패한 건은 한도를 쓰지 않았으므로 뺀다
     (`submitting`·`acked`·`filled` 만 센다) · 오늘은 ★KST 거래일★ 로 자른다.
  ② `orders` — 같은 사용자의 오늘 매수(`PENDING`·`EXECUTED`·`PARTIAL`).

★②의 날짜 기준은 종전 그대로 둔다(§178)★ 엔진은 ② 를 **UTC 자정**으로 잘랐다.
KST 로 바꾸면 «엔진이 막는 수» 가 이 조각에서 조용히 달라진다 — 그것은
이 조각의 몫이 아니다(화면이 엔진과 같은 수를 말하게 하는 것이 몫이다).
그 어긋남은 BACKLOG 에 남은 조각으로 적는다.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

_KST = timezone(timedelta(hours=9))

#: `order_executions` 중 ⟪한도를 쓴⟫ 상태 — 최종 거부/실패는 쓰지 않았다.
BUY_USED_EXEC_STATUSES = ("submitting", "acked", "filled")
#: `orders` 중 ⟪한도를 쓴⟫ 상태.
BUY_USED_ORDER_STATUSES = ("PENDING", "EXECUTED", "PARTIAL")


def kst_trading_day() -> str:
    """KST 거래일(YYYY-MM-DD). 엔진 `_kst_trading_day()` 와 같은 식이다."""
    return datetime.now(timezone.utc).astimezone(_KST).strftime("%Y-%m-%d")


def daily_buy_used_krw(db: Session, user_id: int,
                       trading_day: str | None = None) -> float:
    """오늘 이 사용자가 **매수에 쓴** 금액(원). 두 원장의 합.

    Args:
        db: 열린 세션(이 함수는 열지도 닫지도 않는다 — 호출부의 몫이다).
        user_id: 사용자.
        trading_day: KST 거래일 "YYYY-MM-DD". 생략하면 지금의 거래일.

    Returns:
        0 이상의 원화 금액. ★예외는 삼키지 않는다★ — 못 재면 호출부가
        ⟪못 쟀다⟫ 를 제 방식으로 다뤄야 한다(엔진은 막지 않고, 라우트는
        칸을 비운다). 여기서 0 을 돌려주면 둘 다 ⟪0원 썼다⟫ 로 읽는다(§178).
    """
    # 지연 import — 이 모듈을 모델 로딩 순서에 끼워 넣지 않는다(엔진과 같은 꼴).
    from app.models.models import Order, OrderExecution

    day = trading_day or kst_trading_day()

    # ① 예약매매 원장
    exec_total = 0.0
    for r in (db.query(OrderExecution)
              .filter(OrderExecution.user_id == user_id,
                      OrderExecution.action == "BUY",
                      OrderExecution.trading_day == day,
                      OrderExecution.status.in_(BUY_USED_EXEC_STATUSES)).all()):
        exec_total += float(r.qty or 0) * float(r.req_price or 0)

    # ② 수동 주문 원장 — UTC 자정 기준(위 모듈 주석의 사유로 종전 그대로).
    today_start = datetime.now(timezone.utc).replace(
        hour=0, minute=0, second=0, microsecond=0)
    manual_total = 0.0
    for o in (db.query(Order)
              .filter(Order.user_id == user_id,
                      Order.order_type == "BUY",
                      Order.status.in_(BUY_USED_ORDER_STATUSES),
                      Order.created_at >= today_start).all()):
        manual_total += float(o.order_price or 0) * float(o.order_quantity or 0)

    return exec_total + manual_total
