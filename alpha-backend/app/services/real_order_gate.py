"""실자금 수동 주문 문지기 — 라이선스 유효성 · 등급 한도 · 5초 중복 (WO-L1 / Q-173, 2026-10-28).

★무엇이 없었나★ 예약매매 엔진은 `_license_blocks_buy`·`_limit_blocks_buy` 로 만료 라이선스와
등급 한도를 막는데, **수동 실주문 경로 셋**(`POST /api/instances/{id}/order` ·
`POST /api/crypto/order` · 코인 전략 시작)에는 그 검사가 한 줄도 없었다. 체험이 끝난 고객도,
한도의 수십 배도 그대로 나갔다. 기준표는 새로 만들지 않고 엔진과 **같은 한 벌**
(`order_validator.limits_for_license_type` · `daily_buy_usage.daily_buy_used_krw`)을 쓴다.

규칙(엔진과 동일):
  · 모의(is_mock)는 미적용 — 연습에 한도를 걸 이유가 없다.
  · 매도는 막지 않는다 — 만료 뒤에도 보유분 정리는 허용해야 안전하다.
  · 한도 조회가 실패하면 막지 않고 사유를 남긴다(엔진과 같은 fail-open — 조회 장애로 고객
    주문을 전부 막지 않는다). 라이선스 판정은 fail-closed(`is_license_valid` 가 그렇다).
"""
from __future__ import annotations

import logging
import threading
import time
from typing import Optional

from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

#: 같은 사용자·인스턴스·종목·방향의 수동 주문이 이 초 안에 다시 오면 중복으로 본다.
DUPLICATE_WINDOW_SEC = 5.0
_recent: dict[tuple, float] = {}
_recent_lock = threading.Lock()


class RealOrderBlocked(Exception):
    """호출부가 HTTP 상태코드로 옮긴다 — 403(라이선스) · 400(한도) · 409(중복)."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def _duplicate(key: tuple, now: Optional[float] = None) -> bool:
    now = time.monotonic() if now is None else now
    with _recent_lock:
        last = _recent.get(key)
        _recent[key] = now
        if len(_recent) > 5000:  # 메모리 상한 — 오래된 것부터 버린다
            for k in sorted(_recent, key=_recent.get)[:2500]:
                _recent.pop(k, None)
    return last is not None and (now - last) < DUPLICATE_WINDOW_SEC


def check_real_order(
    db: Session,
    *,
    user_id: int,
    is_mock: bool,
    side: str,
    amount_krw: Optional[float] = None,
    dup_key: Optional[tuple] = None,
    label: str = "수동 주문",
) -> None:
    """막아야 하면 `RealOrderBlocked` 를 던진다. 통과하면 조용히 돌아온다.

    amount_krw: 알 수 있을 때만(지정가 = 수량×가격). 시장가처럼 모르면 None — 한도는 건너뛰고
    라이선스·중복만 본다(모르는 금액을 지어내 막지 않는다 §178).
    """
    if is_mock:
        return
    if dup_key is not None and _duplicate(dup_key):
        raise RealOrderBlocked(
            409, f"같은 {label}이 {int(DUPLICATE_WINDOW_SEC)}초 안에 다시 들어왔습니다 — "
                 "앞 주문의 결과를 확인한 뒤 다시 시도해 주세요(이중주문 방지).")
    if (side or "").lower() != "buy":
        return

    from app.services.license_service import is_license_valid
    if not is_license_valid(db, user_id):
        logger.warning("[real-order-gate] 라이선스 만료/무효 — %s 차단 user=%s", label, user_id)
        raise RealOrderBlocked(
            403, "라이선스가 만료되었거나 유효하지 않아 실자금 매수를 접수하지 않습니다 — "
                 "보유분 매도는 가능합니다. 이용권을 갱신해 주세요.")

    if amount_krw is None or amount_krw <= 0:
        return
    try:
        from app.middleware.order_validator import limits_for_license_type, unknown_grade_note
        from app.models.models import License
        from app.services.daily_buy_usage import daily_buy_used_krw

        lic = (db.query(License).filter(License.user_id == user_id)
               .order_by(License.created_at.desc()).first())
        limits, unknown_grade = limits_for_license_type(getattr(lic, "type", None))
        note = unknown_grade_note(unknown_grade)
        if amount_krw > limits["per_stock"]:
            raise RealOrderBlocked(
                400, f"종목당 주문 한도 초과 ({amount_krw:,.0f}원 > {limits['per_stock']:,.0f}원){note}")
        used = daily_buy_used_krw(db, user_id)
        if used + amount_krw > limits["daily"]:
            raise RealOrderBlocked(
                400, f"일일 매수 한도 초과 (오늘 {used:,.0f}원 + 이번 {amount_krw:,.0f}원 "
                     f"> {limits['daily']:,.0f}원){note}")
    except RealOrderBlocked:
        raise
    except Exception as exc:  # noqa: BLE001 — 한도 조회 장애로 전 고객 주문을 막지 않는다(엔진과 동일)
        logger.warning("[real-order-gate] 한도 조회 실패(주문은 진행) user=%s: %s", user_id, exc)
