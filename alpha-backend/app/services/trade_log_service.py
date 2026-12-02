"""매매 감사 추적 기록 서비스 (TradeLog, 2026-07)

핀큐AI 시스템 트레이딩의 모든 실행 지점에서 호출되는 비침습 로깅 헬퍼.

핵심 규칙:
  ★ 로깅 실패가 실제 매매를 절대 막지 않는다 ★ — record_trade 는 전부 try/except 로
    감싸 예외를 호출부로 던지지 않는다(best-effort). 실패는 로그만 남기고 조용히 통과.
  ★ 격리된 세션 ★ — 기본적으로 자체 SessionLocal 을 열어 커밋/닫기까지 완결한다.
    호출부의 진행 중 트랜잭션(주문 상태 커밋 등)에 개입하지 않기 위함이다.
  ★ 계좌번호 마스킹 ★ — 원문 저장 금지. 앞4·뒤2 만 남기고 중간은 마스킹.
  ★ §178 정직 ★ — 실제 값만 기록. 값이 없으면 None(가짜 채움 금지).
"""
from __future__ import annotations

import json
import logging
from typing import Any, Optional

from app.db.database import SessionLocal

logger = logging.getLogger(__name__)


def mask_account_no(account_no: Optional[str]) -> Optional[str]:
    """계좌번호 마스킹 — 앞 4자·뒤 2자만 노출, 중간은 '*'.

    - None/빈값 → None
    - 6자 이하(마스킹 여지 부족) → 첫 글자만 남기고 마스킹(원문 유출 방지)
    """
    if account_no is None:
        return None
    s = str(account_no).strip()
    if not s:
        return None
    if len(s) <= 6:
        if len(s) <= 1:
            return "*"
        return s[0] + "*" * (len(s) - 1)
    return s[:4] + "*" * (len(s) - 6) + s[-2:]


def record_trade(
    db_or_session: Any = None,
    *,
    user_id: int,
    event: str,
    source: str,
    symbol: str,
    side: Optional[str] = None,
    qty: Optional[float] = None,
    price: Optional[float] = None,
    filled_qty: Optional[float] = None,
    filled_price: Optional[float] = None,
    order_no: Optional[str] = None,
    broker: Optional[str] = None,
    account_no: Optional[str] = None,
    is_mock: bool = False,
    instance_id: Optional[int] = None,
    strategy_id: Optional[int] = None,
    asset_class: Optional[str] = None,
    symbol_name: Optional[str] = None,
    status: Optional[str] = None,
    message: Optional[str] = None,
    meta: Optional[dict] = None,
) -> Optional[int]:
    """TradeLog 1행 insert + commit. 실패해도 예외를 호출부로 던지지 않는다(best-effort).

    Args:
        db_or_session: 있으면 그 세션을 사용(테스트 등), 없으면 자체 SessionLocal 을 연다.
            ★기본 None 권장★ — 자체 세션으로 격리해 호출부 트랜잭션에 개입하지 않는다.
        account_no: 원문을 넘겨도 내부에서 마스킹해 저장한다(원문 저장 금지).

    Returns:
        생성된 TradeLog.id (성공 시). 실패 시 None.
    """
    own = db_or_session is None
    db = None
    try:
        from app.models.trade_log import TradeLog  # 지연 import(순환 방지)

        db = db_or_session or SessionLocal()
        meta_str: Optional[str] = None
        if meta is not None:
            try:
                meta_str = json.dumps(meta, ensure_ascii=False, default=str)[:8000]
            except Exception:  # noqa: BLE001
                meta_str = None

        row = TradeLog(
            user_id=user_id,
            instance_id=instance_id,
            strategy_id=strategy_id,
            source=(source or "other")[:20],
            event=(event or "other")[:20],
            side=(side[:4] if side else None),
            asset_class=(asset_class[:20] if asset_class else None),
            broker=(broker[:20] if broker else None),
            account_no=mask_account_no(account_no),
            is_mock=bool(is_mock),
            symbol=(str(symbol)[:30] if symbol is not None else ""),
            symbol_name=(symbol_name[:50] if symbol_name else None),
            qty=(float(qty) if qty is not None else None),
            price=(float(price) if price is not None else None),
            filled_qty=(float(filled_qty) if filled_qty is not None else None),
            filled_price=(float(filled_price) if filled_price is not None else None),
            order_no=(str(order_no)[:40] if order_no else None),
            status=(str(status)[:20] if status else None),
            message=(str(message)[:8000] if message else None),
            meta_json=meta_str,
        )
        db.add(row)
        db.commit()
        try:
            db.refresh(row)
        except Exception:  # noqa: BLE001
            pass
        return row.id
    except Exception as exc:  # noqa: BLE001 — 로깅 실패가 매매를 깨지 않게(정직 로그만)
        logger.warning("[TradeLog] 기록 실패(무시, 매매 흐름 유지): %s", exc)
        if db is not None:
            try:
                db.rollback()
            except Exception:  # noqa: BLE001
                pass
        return None
    finally:
        if own and db is not None:
            try:
                db.close()
            except Exception:  # noqa: BLE001
                pass
