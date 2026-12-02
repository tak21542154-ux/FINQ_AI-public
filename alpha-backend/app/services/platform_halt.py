"""플랫폼 전역 킬스위치 — 단일 행(`PlatformSettings`, id=1) 판정 한 벌.

(2026-10-18 · 토니 승인 "진행해") `trade_telegram_notifier.emergency_stop_all` 은
**사용자 한 명**만 세운다. 사고가 났을 때(거래소 장애·전략 버그·규제 이슈 등)
전체 고객을 한 번에 세울 스위치가 없었다. 이 모듈이 그 판정 한 벌이다 —
세 주문 진입점(예약매매 평가 루프 / 실시간 코인 전략 폴링 / 수동 주문 라우트)이
모두 같은 함수(`is_order_blocked`)를 부른다. 판정이 갈리면 긴급정지가 반쪽만
먹힌다 — 그래서 여기 한 곳에만 둔다.

★막히면 주문을 만들지 않는다(§178)★ 호출부는 반드시 이 함수가 돌려준 사유를
그대로 보여주거나 기록해야 한다 — 가짜 성공(「주문 접수됨」)을 돌려주지 않는다.
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

#: 단일 행의 고정 id. 여러 행이 생기면 "어느 행을 보는가"가 갈린다.
_SINGLETON_ID = 1

#: 고객/운영자가 읽는 공통 사유 접두사 — 세 진입점이 같은 말을 쓴다.
HALT_NOTICE_PREFIX = "플랫폼 긴급 정지 중"

# ★정지 3종(2026-10-28 · 토니 결정)★
#   all  = 매매정지 — 매수·매도 모두 막는다. 손절도 안 나간다(손절 매도 포함).
#   buy  = 매수정지 — 신규 매수(진입·물타기)만 막고, 손절·익절 매도는 그대로 진행.
#   sell = 매도정지 — 매도만 막고 매수는 그대로.
#   예전 단일 스위치는 «all» 과 같다(기본값) — 기존 행·기존 호출은 동작이 바뀌지 않는다.
HALT_MODES = ("all", "buy", "sell")
HALT_MODE_LABELS = {"all": "매매정지", "buy": "매수정지", "sell": "매도정지"}
_SIDES = ("buy", "sell")


def normalize_mode(raw) -> str:
    """모르는 값·빈 값은 `all` — 정지 범위를 좁게(풀어서) 읽지 않는다(§178)."""
    m = str(raw or "").strip().lower()
    return m if m in HALT_MODES else "all"


def mode_blocks(mode: str, side: Optional[str]) -> bool:
    """이 정지 모드가 `side`(buy|sell) 주문을 막는가. `side` 를 모르면(None) 막는다 —
    정지 중에 어느 쪽 주문인지 모르는 것을 통과시키지 않는다."""
    mode = normalize_mode(mode)
    sd = (side or "").strip().lower()
    if sd == "cancel":
        # 미체결 취소는 위험을 줄이는 쪽이라 부분 정지(매수·매도)에선 열어 둔다.
        return mode == "all"
    if mode == "all" or sd not in _SIDES:
        return True
    return sd == ("buy" if mode == "buy" else "sell")


def get_platform_settings(db: Session):
    """단일 행을 get-or-create 로 돌려준다. 없으면 기본값(정지 아님)으로 만든다."""
    from app.models.models import PlatformSettings

    row = db.query(PlatformSettings).filter(
        PlatformSettings.id == _SINGLETON_ID
    ).first()
    if row is not None:
        return row
    row = PlatformSettings(
        id=_SINGLETON_ID,
        trading_halted=False,
        halted_asset_classes=None,
        halted_reason=None,
    )
    db.add(row)
    try:
        db.commit()
    except Exception as exc:  # noqa: BLE001
        # ★동시에 두 요청이 같이 만들면 unique 충돌이 날 수 있다★ 롤백 후 다시 읽는다 —
        #   없다고 단정해 정지 안 된 것으로 보면 안 된다(§178).
        logger.warning("[PlatformHalt] 설정 행 생성 충돌 — 다시 조회: %s", exc)
        db.rollback()
        row = db.query(PlatformSettings).filter(
            PlatformSettings.id == _SINGLETON_ID
        ).first()
        if row is None:
            raise
    return row


def _normalize_classes(raw) -> list[str]:
    if not raw:
        return []
    return [str(c).strip().lower() for c in raw if str(c).strip()]


def is_halted_for(
    db: Session, asset_class: Optional[str] = None, side: Optional[str] = None,
) -> tuple[bool, str]:
    """이 자산군의 `side`(buy|sell) 주문이 막혀 있는가. `(막혔는가, 사유문구)`.

    `side` 를 안 주면(모르면) 정지가 켜진 어떤 모드에서든 막힌 것으로 본다.

    ★읽기 실패는 "안 막혔다" 로 단정하지 않는다★ 여기서 예외가 나면 호출부가
    그대로 받아 처리한다(§178) — 조용히 통과시키면 긴급정지가 있는지조차
    모르는 채로 주문이 나간다. 그래서 이 함수는 예외를 삼키지 않는다.
    """
    row = get_platform_settings(db)
    if not row.trading_halted:
        return False, ""
    classes = _normalize_classes(row.halted_asset_classes)
    ac = (asset_class or "").strip().lower()
    if classes and ac not in classes:
        # 전체 정지가 아니고, 이 자산군은 그 목록에 없다 — 안 막혔다.
        return False, ""
    mode = normalize_mode(getattr(row, "halt_mode", None))
    if not mode_blocks(mode, side):
        # 매수정지 중의 매도(손절 포함) · 매도정지 중의 매수 — 막지 않는다.
        return False, ""
    scope = "전체 자산군" if not classes else f"{ac or '이 자산군'}"
    mode_tag = "" if mode == "all" else f"{HALT_MODE_LABELS[mode]}·"
    reason = (row.halted_reason or "").strip()
    tail = f" — {reason}" if reason else ""
    return True, f"{HALT_NOTICE_PREFIX}({mode_tag}{scope}){tail}"


def set_platform_halt(
    db: Session,
    *,
    halted: bool,
    asset_classes: Optional[list[str]] = None,
    reason: Optional[str] = None,
    admin_label: str = "",
    mode: str = "all",
):
    """어드민 토글 — on/off + 자산군별 부분 정지 + 정지 3종(mode)."""
    row = get_platform_settings(db)
    row.trading_halted = bool(halted)
    row.halt_mode = normalize_mode(mode) if halted else "all"
    row.halted_asset_classes = _normalize_classes(asset_classes) if halted else []
    row.halted_reason = (reason or "").strip() or None if halted else None
    row.halted_at = datetime.now(timezone.utc) if halted else None
    row.halted_by = admin_label or None
    db.commit()
    logger.warning(
        "[PlatformHalt] halted=%s mode=%s classes=%s reason=%s by=%s",
        row.trading_halted, row.halt_mode, row.halted_asset_classes, row.halted_reason, row.halted_by,
    )
    return row
