"""고객 **한 사람**의 활성 단말로 푸시를 보낸다 — 토큰 자리에 `user_id` 를 넣던 자리를 닫는다.

★왜 이 파일이 생겼나(2026-09-19 · 소스로 셌다 · BACKLOG ˢⁿᵖ-b′³ᵃ)★
`firebase_service.send_push(token, title, body)` 의 첫 인자는 **FCM 디바이스 토큰**인데,
`scheduled_strategy_engine._notify` 는 거기에 정수 `user_id` 를 넣고 있었다. Firebase 가
초기화돼 있지 않으면 예외조차 없이 `{"success": False}` 로 끝나므로 로그에도 안 남았다 —
그래서 예약매매 체결·청산·물타기·분할·만료·서킷브레이커 정지 푸시가 **여태 한 통도**
고객 폰에 도착하지 않았다.

바른 사용례는 같은 저장소에 이미 있었다(`order_engine.py:699~705` — `DeviceToken` 에서
그 고객의 `is_active` 토큰을 읽어 `token=dt.token`). 다만 그 꼴이 라우터·서비스에 흩어져
있어 다시 틀리기 쉬웠다. 여기에 한 벌로 둔다.

★§178 — 보내지 않은 것을 보냈다고 하지 않는다★
· 활성 단말이 없으면 `no_device` (0건 성공을 성공이라 적지 않는다).
· 고객이 그 카테고리 알림을 껐으면 `category_off` — 끈 것은 고객의 선택이다.
· Firebase 미설정이면 `send_batch_push` 가 실패를 돌려준다. 그대로 실패다.
· 이 결과는 어떤 API 응답에도 담기지 않는다(로그에만). 매매의 성패와 무관하다.
"""
from __future__ import annotations

import logging
from typing import Callable, List, Optional

from app.services import firebase_service

logger = logging.getLogger(__name__)

#: 체결·청산처럼 «주문이 실제로 나간» 사건의 기본 카테고리.
#  폰 설정의 「체결 알림」 토글이 이 값이다(`app/api/routes/push.py` `DEFAULT_PREFS`).
CATEGORY_EXECUTION = "execution"

#: 만료·자동정지처럼 매매 체결이 아닌 사건. 「시스템 알림」 토글이다.
CATEGORY_SYSTEM = "system"

#: 「이 조건을 통과했다」처럼 **주문이 나가기 전** 사건. 「신호 알림」 토글이다.
#  `DEFAULT_PREFS` 에 이미 있던 다섯 중 하나인데 여기에 이름이 없어, 부르는 쪽이
#  문자열을 손으로 적다가 오타 하나면 `is_category_enabled` 가 못 찾고 늘 켜진 것으로
#  본다 — 고객이 끈 신호 알림이 그대로 나간다.
CATEGORY_SIGNAL = "signal"

#: 「목표 도달 알림」 토글. 익절(`take_profit`)처럼 **목표가에 닿아서** 나간 청산이다.
CATEGORY_TARGET = "target"

#: 「손절 알림」 토글. 손절선·보유선을 **아래로** 뚫어서 나간 청산이다.
CATEGORY_STOP_LOSS = "stop_loss"

#: 청산 사유 → 고객이 폰 「설정」에서 실제로 켜고 끄는 토글.
#  ★왜 표가 필요한가(2026-09-19 · 소스로 셌다 · BACKLOG ˢⁿᵖ-b′³ᵃ³)★
#  폰 설정에는 토글이 다섯인데(`DEFAULT_PREFS`) 보내는 쪽이 쓰던 이름은 셋
#  (`execution`·`system`·`signal`)뿐이었다 — 「목표 도달 알림」·「손절 알림」 을 끈
#  고객에게도 익절·손절 청산 푸시가 그대로 나갔다(그 둘을 쓰는 발송자가 0곳이었다).
#  ★여기 없는 사유는 종전 그대로 「체결 알림」이다★ 이름만 보고 옮기지 않는다(§178):
#  · `trailing_stop` — 보통 이익 구간에서 고점 대비 되돌림으로 나간다. 「손절」도
#    「목표 도달」도 아니라서 고객이 어느 토글로 읽을지 이 레인이 정할 수 없다.
#  · `close_time`(종가 청산) · `auto_hold_floor`(직전 목표가 하락 터치) — 위와 같다.
_EXIT_CATEGORY = {
    "take_profit": CATEGORY_TARGET,
    "stop_loss": CATEGORY_STOP_LOSS,
    # 보유선은 «손절 로직을 대체» 하는 하드 스탑이다(`_check_exit_condition` 주석).
    "hold_line_stop": CATEGORY_STOP_LOSS,
}


def exit_push_category(reason: Optional[str]) -> str:
    """청산 사유에 맞는 푸시 토글 이름. **모르는 사유는 종전 그대로** 「체결 알림」."""
    return _EXIT_CATEGORY.get((reason or "").strip(), CATEGORY_EXECUTION)


def active_device_tokens(user_id: int, db) -> List[str]:
    """그 고객의 **살아 있는** 단말 토큰. 없으면 빈 목록(지어내지 않는다)."""
    from app.models.models import DeviceToken

    rows = (
        db.query(DeviceToken.token)
        .filter(DeviceToken.user_id == user_id, DeviceToken.is_active.is_(True))
        .all()
    )
    return [t for (t,) in rows if t]


def _category_enabled(user_id: int, category: str) -> bool:
    """고객이 그 카테고리를 껐는지 본다. 판단할 수 없으면 **끄지 않은 것으로** 본다."""
    try:
        from app.api.routes.push import is_category_enabled  # 지연 import — 순환 방지
        return bool(is_category_enabled(user_id, category))
    except Exception as exc:  # noqa: BLE001 — 설정을 못 읽는다고 알림을 죽이지 않는다
        logger.warning("[user_push] 푸시 설정 조회 실패(보내는 쪽으로 둔다) user=%s: %s",
                       user_id, exc)
        return True


def send_user_push(
    *,
    user_id: Optional[int],
    title: str,
    body: str,
    category: str = CATEGORY_EXECUTION,
    data: Optional[dict] = None,
    db_factory: Optional[Callable] = None,
) -> dict:
    """고객 한 사람의 모든 활성 단말에 같은 푸시를 보낸다(동기 — 스레드에서 부를 것).

    Returns:
        ``{"sent": int, "failed": int, "devices": int, "skipped": str|None, "error": str|None}``
        — 보내지 못했으면 **왜 못 보냈는지**가 `skipped`·`error` 에 남는다.
    """
    if user_id is None:
        # 주인을 모르는 회다. 아무 폰으로도 보낼 수 없다(전체 발송으로 번지지 않게 한다).
        return {"sent": 0, "failed": 0, "devices": 0, "skipped": "no_user", "error": None}

    if not _category_enabled(user_id, category):
        return {"sent": 0, "failed": 0, "devices": 0, "skipped": "category_off", "error": None}

    if db_factory is None:
        from app.db.database import SessionLocal
        db_factory = SessionLocal

    db = db_factory()
    try:
        tokens = active_device_tokens(user_id, db)
    finally:
        try:
            db.close()
        except Exception:  # noqa: BLE001
            pass

    if not tokens:
        return {"sent": 0, "failed": 0, "devices": 0, "skipped": "no_device", "error": None}

    try:
        result = firebase_service.send_batch_push(
            tokens=tokens, title=title, body=body, data=data or {},
        )
    except Exception as exc:  # noqa: BLE001 — 발송 실패가 매매를 막지 않게(정직 로그)
        logger.error("[user_push] 푸시 예외 user=%s 단말 %d대: %s", user_id, len(tokens), exc)
        return {"sent": 0, "failed": len(tokens), "devices": len(tokens),
                "skipped": None, "error": str(exc)}

    sent = int((result or {}).get("success_count") or 0)
    failed = int((result or {}).get("failure_count") or 0)
    err = (result or {}).get("error")
    if sent == 0:
        # 0건 발송을 성공이라 적지 않는다 — 문의가 들어왔을 때 사유가 남아 있어야 한다.
        logger.warning("[user_push] 미발송 user=%s 단말 %d대, 사유: %s",
                       user_id, len(tokens), err or "발송 실패")
    return {"sent": sent, "failed": failed, "devices": len(tokens),
            "skipped": None, "error": err}
