"""운영자 답변을 «앱을 껐을 때도» 고객에게 알린다 — 게시판 조각 ⓖ-2 (2026-09-06).

★왜 필요한가★ 앞선 조각들이 만든 배지(PC·폰)는 **앱이 떠 있을 때만** 「답이 왔다」를
말한다. 앱을 끄고 있는 고객은 여전히 게시판을 열어 봐야만 알 수 있었다. 폰에는 푸시
배선(토큰 등록·카테고리 토글)이 이미 있었고, 없던 것은 **운영자 답변을 그 통로에
태우는 자리**뿐이다.

★알리는 것은 「답변이 달렸다」까지다★ 본문을 잠금화면에 싣지 않는다. 답글은 운영자가
쓰는 글이라 계좌·연락처 같은 것이 섞일 수 있고, 잠금화면은 남이 볼 수 있는 자리다.
고객이 앱을 열어 읽게 한다(제목은 고객 자신이 쓴 글의 제목이라 새로 노출되는 것이
없다).

★§178 — 보내지 않은 것을 보냈다고 하지 않는다★
· 활성 단말이 없으면 `no_device` 로 **건너뛴다**(0건 성공을 성공이라 하지 않는다).
· 고객이 「시스템 알림」을 껐으면 `category_off` 로 보내지 않는다.
· Firebase 가 설정돼 있지 않으면 `send_batch_push` 가 실패를 돌려준다 — 그대로 실패다.
· 이 결과는 어떤 API 응답에도 담기지 않는다. 답글 저장의 성패와 무관하다(로그에만).
"""
import logging
from typing import List, Optional

from app.services import firebase_service

logger = logging.getLogger(__name__)

#: 이 알림이 속한 푸시 카테고리 — 폰 설정의 「시스템 알림」 토글이 이 값이다.
PUSH_CATEGORY = "system"

#: 잠금화면에 실을 제목 길이. 고객이 쓴 제목은 최대 200자다(support.TITLE_MAX).
_TITLE_IN_BODY_MAX = 40

PUSH_TITLE = "운영자 답변이 도착했습니다"


def staff_reply_push_message(*, post_id: int, post_title: str) -> dict:
    """푸시 문구를 만든다(순수 함수 — 발송하지 않는다).

    ★제목을 못 읽으면 지어내지 않는다★ 빈 제목이면 글 번호만 말한다.
    `data` 는 문자열만 담는다 — FCM 이 문자열 외를 받지 않는다.
    """
    title = (post_title or "").strip()
    if len(title) > _TITLE_IN_BODY_MAX:
        title = title[: _TITLE_IN_BODY_MAX - 1] + "…"
    body = (f"「{title}」 글에 답변이 달렸습니다. 앱에서 확인하세요."
            if title else f"오류신고·건의 #{post_id} 글에 답변이 달렸습니다. 앱에서 확인하세요.")
    return {
        "title": PUSH_TITLE,
        "body": body,
        # 앱이 눌렀을 때 어디로 갈지 판단할 수 있게 종류와 번호를 싣는다.
        "data": {"type": "support_reply", "post_id": str(post_id)},
    }


def send_staff_reply_push(
    *,
    tokens: List[str],
    post_id: int,
    post_title: str,
    category_enabled: bool = True,
) -> dict:
    """운영자 답변 푸시를 보낸다. 보내지 못한 이유를 **감추지 않고** 돌려준다.

    Returns: {"sent": int, "failed": int, "skipped": str|None, "error": str|None}
    """
    if not category_enabled:
        return {"sent": 0, "failed": 0, "skipped": "category_off", "error": None}
    live = [t for t in (tokens or []) if t]
    if not live:
        return {"sent": 0, "failed": 0, "skipped": "no_device", "error": None}

    msg = staff_reply_push_message(post_id=post_id, post_title=post_title)
    try:
        result = firebase_service.send_batch_push(
            tokens=live, title=msg["title"], body=msg["body"], data=msg["data"],
        )
    except Exception as exc:  # noqa: BLE001
        logger.error("[support] #%s 답변 푸시 예외: %s", post_id, exc)
        return {"sent": 0, "failed": len(live), "skipped": None, "error": str(exc)}

    sent = int(result.get("success_count") or 0)
    failed = int(result.get("failure_count") or 0)
    error: Optional[str] = result.get("error")
    if sent:
        logger.info("[support] #%s 답변 푸시 %s건 발송(실패 %s)", post_id, sent, failed)
    else:
        logger.warning("[support] #%s 답변 푸시 미발송 — %s", post_id, error or "발송 실패")
    return {"sent": sent, "failed": failed, "skipped": None, "error": error}
