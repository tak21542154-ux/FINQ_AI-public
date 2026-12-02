"""
입출금 내역 통합 API (READ-ONLY)
=================================
GET /api/transfers?instance_id=&days=&limit=

잔고 대시보드에서 모든 인스턴스의 입금/출금 내역을 파악하기 위한 조회 전용 라우터.

원칙:
- READ-ONLY: 주문/출금 '실행'은 절대 없다. 어댑터의 입출금 '조회' API 만 호출한다.
- 지원 어댑터: coinone / upbit (get_transfer_history 구현). 미지원 어댑터
  (빗썸 구 API·KIS·키움·mock 등)는 supported=false 로 정직하게 표기 —
  가짜 데이터 생성 절대 금지(§178).
- 자격증명: 인스턴스에 저장된 api_key_enc/api_secret_enc 를
  instance_manager._decrypt 로 복호화 (instances.py crypto-balance 와 동일 방식).
"""
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.adapters.crypto_factory import get_crypto_exchange
from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.models import TradingInstance as TradingInstanceModel, User

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/transfers", tags=["입출금 내역"])

# 미지원 사유 (정직 표기 — 가짜 금지)
_REASON_NOT_CRYPTO = "코인(국내 거래소) 인스턴스만 입출금 내역 조회를 지원합니다 (증권사 입출금 API 미연동)."
_REASON_CCXT = "해외/파생(CCXT) 거래소 인스턴스는 입출금 내역 조회가 아직 연동되지 않았습니다."
_REASON_NO_METHOD = "이 거래소 어댑터는 통합 입출금 내역 조회 API 를 지원하지 않습니다."
_REASON_BITHUMB = "빗썸 구(1.0) API 는 통합 입출금 내역 조회를 지원하지 않습니다 (코인별 개별 조회만 가능)."
_REASON_NO_KEYS = "API 키가 등록되지 않은 인스턴스입니다."


def _instance_status(
    inst: TradingInstanceModel,
    supported: bool,
    reason: Optional[str] = None,
    count: int = 0,
    error: Optional[str] = None,
) -> Dict[str, Any]:
    return {
        "instance_id": inst.id,
        "instance_name": inst.name,
        "exchange": inst.broker_type,
        "supported": supported,
        "reason": reason,
        "count": count,
        "error": error,
    }


async def _fetch_instance_transfers(
    inst: TradingInstanceModel, days: int
) -> List[Dict[str, Any]]:
    """인스턴스 저장 키로 어댑터를 만들어 입출금 내역을 READ-ONLY 조회.

    가동 중인 인스턴스는 런타임 broker 를 재사용하고, 아니면 임시 어댑터를
    생성해 connect → get_transfer_history → disconnect 한다.
    미지원/키없음은 ValueError(사유) 로 올려 호출측에서 supported=false 처리.
    """
    from app.services.instance_manager import instance_manager, _decrypt

    api_key = _decrypt(inst.api_key_enc) if inst.api_key_enc else ""
    api_secret = _decrypt(inst.api_secret_enc) if inst.api_secret_enc else ""
    if not api_key or not api_secret:
        raise ValueError(_REASON_NO_KEYS)

    rt = instance_manager._runtime.get(inst.id)
    adapter = rt.broker if (rt and rt.broker) else None
    owns_adapter = False
    try:
        if adapter is None:
            adapter = get_crypto_exchange(inst.broker_type)
            owns_adapter = True
        fn = getattr(adapter, "get_transfer_history", None)
        if not callable(fn):
            raise ValueError(
                _REASON_BITHUMB if inst.broker_type == "bithumb" else _REASON_NO_METHOD
            )
        if owns_adapter:
            await adapter.connect(api_key, api_secret)
        rows = await fn(days=days)
        return [
            {
                "instance_id": inst.id,
                "instance_name": inst.name,
                "exchange": inst.broker_type,
                **row,
            }
            for row in (rows or [])
        ]
    finally:
        if owns_adapter and adapter is not None:
            try:
                await adapter.disconnect()
            except Exception:
                pass


@router.get("", summary="전체 인스턴스 입출금 내역 (READ-ONLY)")
async def list_transfers(
    instance_id: Optional[int] = Query(None, description="특정 인스턴스만 조회"),
    days: int = Query(30, ge=1, le=90, description="조회 기간(일) — 코인원 제약상 최대 90일"),
    limit: int = Query(100, ge=1, le=500, description="통합 결과 최대 건수"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """사용자의 모든 인스턴스에서 거래소별 입금/출금 내역을 통합 반환 (최신순).

    - transfers: [{instance_id, instance_name, exchange,
                   type("deposit"|"withdrawal"), currency, amount, fee,
                   status, timestamp(UTC ISO8601), tx_id}] — 최신순
    - instances: 인스턴스별 지원 여부/건수/오류. 미지원 어댑터는
      supported=false + reason 으로 정직하게 표기 (항목을 만들어내지 않음).
    """
    q = db.query(TradingInstanceModel).filter(
        TradingInstanceModel.user_id == current_user.id
    )
    if instance_id is not None:
        q = q.filter(TradingInstanceModel.id == instance_id)
    instances = q.all()
    if instance_id is not None and not instances:
        raise HTTPException(status_code=404, detail="인스턴스를 찾을 수 없습니다.")

    transfers: List[Dict[str, Any]] = []
    statuses: List[Dict[str, Any]] = []

    for inst in instances:
        ac = getattr(inst, "asset_class", None) or "stock"
        if ac in ("spot", "futures"):
            statuses.append(_instance_status(inst, supported=False, reason=_REASON_CCXT))
            continue
        if ac != "crypto":
            statuses.append(_instance_status(inst, supported=False, reason=_REASON_NOT_CRYPTO))
            continue
        try:
            rows = await _fetch_instance_transfers(inst, days=days)
        except ValueError as e:
            # 미지원/키없음 — 정직 표기
            statuses.append(_instance_status(inst, supported=False, reason=str(e)))
            continue
        except Exception as e:  # noqa: BLE001 — API 오류는 인스턴스 단위 error 로
            logger.warning(f"[Transfers] instance={inst.id} 조회 실패: {e}")
            statuses.append(
                _instance_status(
                    inst, supported=True, count=0, error=f"{type(e).__name__}: {e}"
                )
            )
            continue
        statuses.append(_instance_status(inst, supported=True, count=len(rows)))
        transfers.extend(rows)

    # 통합 최신순 정렬 (timestamp 는 어댑터에서 UTC ISO8601 로 정규화됨)
    transfers.sort(key=lambda t: t.get("timestamp") or "", reverse=True)
    if len(transfers) > limit:
        transfers = transfers[:limit]

    return {
        "transfers": transfers,
        "instances": statuses,
        "count": len(transfers),
        "server_time": datetime.now(timezone.utc).isoformat(),
    }
