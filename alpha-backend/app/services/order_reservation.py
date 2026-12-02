"""멱등 실행예약 계층 (S1, 2026-07) — "조회-후-생성 예약" 패턴.

TradingCodex 검증 패턴(HANDOFF/09_TRADING_STABILITY_RESEARCH.md §11.2 [확인 3-0])을
이식: SHA256 결정론적 키 + DB 유니크 제약 + IntegrityError 경합처리.

핵심 규칙:
  - 모든 실주문은 브로커 호출 **전에** reserve_execution() 으로 예약 행을 확보한다.
  - 키 재료에 ★timestamp 금지★ — 재시도마다 키가 달라지면 멱등성이 무의미해진다.
    같은 실행경계의 정당한 재실행(반복매매 재무장 후 재진입 등)은
    trading_day + boundary 조합이 달라지므로 구분된다.
  - reserve 가 is_new=False 를 돌려주면 호출측은 주문을 스킵해야 한다(멱등의 핵심).

사용 예 (S2 에서 엔진 주문 지점에 통합 예정):
    key = execution_idempotency_key(s.id, "BUY", "entry", trading_day, qty)
    res = reserve_execution(db, key, strategy_id=s.id, user_id=s.user_id,
                            action="BUY", boundary="entry",
                            trading_day=trading_day, qty=qty, req_price=price)
    if not res.is_new:
        logger.warning("중복 실행 차단(멱등): key=%s status=%s", key, res.execution.status)
        return  # 브로커 호출 스킵
"""
from __future__ import annotations

import hashlib
import json
import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import List, Optional, Sequence

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.models import OrderExecution

logger = logging.getLogger(__name__)


def execution_idempotency_key(
    strategy_id: int,
    action: str,
    boundary: str,
    trading_day: str,
    qty: float,
) -> str:
    """실행경계 기반 결정론적 멱등키 — 정렬 직렬화(json sort_keys) → SHA256.

    ⚠️ timestamp 를 재료에 넣지 말 것 (09 문서 §2 제안문의 timestamp 언급은
    이 이유로 채택하지 않음 — TradingCodex 도 실행경계 기반 결정론 키다).
    같은 입력이면 언제 호출해도 같은 키가 나와야 재시도가 멱등해진다.

    Args:
        strategy_id: ScheduledStrategy.id
        action: "BUY" | "SELL"
        boundary: 실행경계 문자열 (entry / dca_t{n} / half_sell / split_buy_{n}
                  / split_sell_{n} / exit_{reason} 등 — 차수/분할/반복 사이클이
                  각각 고유 boundary 를 갖도록 호출측이 보장)
        trading_day: KST 거래일 "YYYY-MM-DD" — 날짜가 다른 정당한 재실행 구분
        qty: 주문 수량

    Returns:
        SHA256 hexdigest (64자)
    """
    material = {
        "strategy_id": int(strategy_id),
        "action": str(action).upper(),
        "boundary": str(boundary),
        "trading_day": str(trading_day),
        "qty": float(qty),
    }
    payload = json.dumps(material, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


@dataclass
class ExecutionReservation:
    """reserve_execution() 반환 — TradingCodex 의 ExecutionReservation 대응.

    is_new=False 면 같은 키의 실행이 이미 존재(submitting/acked/filled/...) —
    호출측은 브로커 호출을 스킵해야 한다.
    """
    execution: OrderExecution
    is_new: bool


def reserve_execution(
    db: Session,
    idempotency_key: str,
    *,
    strategy_id: int,
    user_id: int,
    action: str,
    boundary: str,
    trading_day: str = "",
    qty: float = 0.0,
    req_price: float = 0.0,
) -> ExecutionReservation:
    """조회-후-생성 예약 (TradingCodex §11.2 패턴).

    ① 기존 행 조회 — 있으면 그대로 반환 (is_new=False)
    ② 없으면 status='submitting' 으로 생성 + commit
    ③ 동시생성 경합으로 유니크 충돌(IntegrityError) 시 rollback 후 **재조회 반환**
       (신규 생성 아님 — 경합에서 진 쪽은 is_new=False)

    §178 정직: 성공 판정 기본 False — is_new=True 는 "예약 행을 새로 확보했다"는
    뜻일 뿐 주문 성공이 아니다. 이후 상태는 acked/filled/rejected/failed 로
    호출측이 브로커 실응답에 따라 기록한다.
    """
    existing = (
        db.query(OrderExecution)
        .filter(OrderExecution.idempotency_key == idempotency_key)
        .first()
    )
    if existing is not None:
        return ExecutionReservation(execution=existing, is_new=False)

    now = datetime.now(timezone.utc)  # 규칙 5: tz-aware(UTC)
    row = OrderExecution(
        idempotency_key=idempotency_key,
        strategy_id=strategy_id,
        user_id=user_id,
        action=str(action).upper(),
        boundary=boundary,
        trading_day=trading_day,
        qty=qty,
        req_price=req_price,
        status="submitting",
        created_at=now,
        updated_at=now,
    )
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        # 동시생성 경합 — 다른 트랜잭션이 먼저 같은 키를 커밋함. 재조회 반환.
        db.rollback()
        existing = (
            db.query(OrderExecution)
            .filter(OrderExecution.idempotency_key == idempotency_key)
            .first()
        )
        if existing is None:
            # 유니크 충돌인데 재조회도 실패 — 비정상. 숨기지 않고 올린다(§178).
            raise
        logger.info(
            "[reserve] 멱등키 경합 감지 — 기존 행 반환 key=%s id=%s status=%s",
            idempotency_key, existing.id, existing.status,
        )
        return ExecutionReservation(execution=existing, is_new=False)

    db.refresh(row)
    return ExecutionReservation(execution=row, is_new=True)


def find_unsettled_executions(
    db: Session,
    strategy_id: int,
    *,
    action: Optional[str] = None,
    boundary: Optional[str] = None,
    trading_day: Optional[str] = None,
    statuses: Sequence[str] = ("submitting", "acked"),
) -> List[OrderExecution]:
    """미확정(unsettled) 실행 행 조회 — S3 차단/대사(reconciliation)용 헬퍼.

    ★qty 무관 조회★ (2026-07-09 어드버서리얼 검증자 지적 대응):
    percent_balance/krw 사이징 전략은 가격 변동으로 다음 폴링에 qty 가 달라져
    '새 멱등키'가 생성된다 — 즉 키 유니크 제약만으로는 AMBIGUOUS_DISCONNECT
    (submitting) 행이 남아 있어도 새 주문이 나갈 수 있다. 이 헬퍼는
    (strategy_id, action, boundary, trading_day) 동일 행을 qty 와 무관하게 찾아
    호출측(_reserve_or_skip 등)이 브로커 호출 전에 선차단하게 한다.

    필터 인자는 None 이면 조건에서 제외(전략 단위 조회 등 — S3-(B) exit 차단은
    action='SELL' 만 주고 boundary 는 호출측이 python 으로 거른다).
    기존 함수(execution_idempotency_key / reserve_execution) 시그니처는 불변.
    """
    q = db.query(OrderExecution).filter(
        OrderExecution.strategy_id == int(strategy_id),
        OrderExecution.status.in_(tuple(statuses)),
    )
    if action is not None:
        q = q.filter(OrderExecution.action == str(action).upper())
    if boundary is not None:
        q = q.filter(OrderExecution.boundary == boundary)
    if trading_day is not None:
        q = q.filter(OrderExecution.trading_day == trading_day)
    return q.order_by(OrderExecution.id).all()
