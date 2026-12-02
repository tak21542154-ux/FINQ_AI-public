"""서버가 대신 켜 주려던 인스턴스가 못 떴음을 «앱을 껐을 때도» 고객에게 알린다.
   — 인스턴스 동시 가동 항목의 ⓔ/ⓖ (2026-09-06)

★왜 필요한가★ `auto_start_runner` 는 백엔드가 뜰 때 `auto_start=True` 인 인스턴스를
고객 대신 켠다. 앞선 조각들이 실패 사유를 인스턴스 카드에 남기게 만들었지만, 그것은
**고객이 앱을 열어 그 화면까지 가야** 보인다. 그런데 이 갈래는 **고객이 누른 적이
없는** 자리다 — 켜졌는지 확인할 이유조차 없다. 그래서 장이 열리는 동안 한 대도 안
떠 있는데 아무도 그것을 모른 채 하루가 지나갔다.

★잠금화면에 사유를 싣지 않는다★ 실패 사유는 예외 문자열에서 만들어진다
(`start_instance` 의 `증권사/거래소 연결 실패: {e}`) — 무엇이 섞여 들어올지 서버가
보장하지 못한다. 잠금화면은 남이 볼 수 있는 자리이므로 «못 떴다» 까지만 말하고
사유는 앱에서 읽게 한다(카드에 이미 적혀 있다). 인스턴스 이름은 고객이 스스로 붙인
이름이라 새로 노출되는 것이 없다 — `support_push` 가 글 제목을 싣는 것과 같은 판단이다.

★§178 — 보내지 않은 것을 보냈다고 하지 않는다★
· 활성 단말이 없으면 `no_device` 로 건너뛴다(0건 성공을 성공이라 하지 않는다).
· 고객이 「시스템 알림」을 껐으면 `category_off` — 끈 것은 고객의 선택이다.
· Firebase 미설정이면 `send_batch_push` 가 실패를 돌려준다. 그대로 실패다.
· 이 결과는 어떤 API 응답에도 담기지 않는다(로그에만). 자동 시작의 성패와 무관하다.
"""
import logging
from typing import List, Optional, Sequence

from app.services import firebase_service

logger = logging.getLogger(__name__)

#: 이 알림이 속한 푸시 카테고리 — 폰 설정의 「시스템 알림」 토글이 이 값이다.
PUSH_CATEGORY = "system"

PUSH_TITLE = "자동 시작이 되지 않았습니다"

#: 잠금화면에 실을 인스턴스 이름 길이.
_NAME_MAX = 40


def _label(inst: dict) -> str:
    """카드에 적힌 그 이름. 이름이 없으면 **지어내지 않고** 번호로 부른다."""
    name = str((inst or {}).get("name") or "").strip()
    if name:
        if len(name) > _NAME_MAX:
            name = name[: _NAME_MAX - 1] + "…"
        return f"「{name}」"
    iid = (inst or {}).get("id")
    return f"#{iid} 인스턴스" if iid is not None else "인스턴스"


def auto_start_failure_message(*, instances: Sequence[dict]) -> Optional[dict]:
    """푸시 문구를 만든다(순수 함수 — 발송하지 않는다).

    Args:
        instances: `[{"id": int, "name": str}, ...]` — **실제로 못 뜬 것만.**

    Returns:
        문구 dict. 알릴 것이 없으면 `None`(빈 알림을 보내지 않는다).
    """
    items = [i for i in (instances or []) if i]
    if not items:
        return None

    head = _label(items[0])
    if len(items) == 1:
        body = f"{head} 인스턴스가 자동으로 시작되지 못했습니다." if head.startswith("「") \
            else f"{head}가 자동으로 시작되지 못했습니다."
    else:
        body = f"{head} 외 {len(items) - 1}개 인스턴스가 자동으로 시작되지 못했습니다."
    body += " 앱에서 사유를 확인해 주세요."

    first_id = items[0].get("id")
    return {
        "title": PUSH_TITLE,
        "body": body,
        # 앱이 눌렀을 때 어디로 갈지 판단할 수 있게 종류와 번호를 싣는다.
        # ★FCM 은 문자열 외를 받지 않는다★
        "data": {
            "type": "instance_auto_start_failed",
            "instance_id": "" if first_id is None else str(first_id),
            "count": str(len(items)),
        },
    }


def send_auto_start_failure_push(
    *,
    tokens: List[str],
    instances: Sequence[dict],
    category_enabled: bool = True,
) -> dict:
    """자동 시작 실패 푸시를 보낸다. 보내지 못한 이유를 **감추지 않고** 돌려준다.

    Returns: {"sent": int, "failed": int, "skipped": str|None, "error": str|None}
    """
    msg = auto_start_failure_message(instances=instances)
    if msg is None:
        return {"sent": 0, "failed": 0, "skipped": "nothing_to_notify", "error": None}
    if not category_enabled:
        return {"sent": 0, "failed": 0, "skipped": "category_off", "error": None}
    live = [t for t in (tokens or []) if t]
    if not live:
        return {"sent": 0, "failed": 0, "skipped": "no_device", "error": None}

    try:
        result = firebase_service.send_batch_push(
            tokens=live, title=msg["title"], body=msg["body"], data=msg["data"],
        )
    except Exception as exc:  # noqa: BLE001
        logger.error("[auto-start] 실패 알림 예외: %s", exc)
        return {"sent": 0, "failed": len(live), "skipped": None, "error": str(exc)}

    sent = int((result or {}).get("success_count") or 0)
    failed = int((result or {}).get("failure_count") or 0)
    err = (result or {}).get("error")
    if sent == 0:
        # 0건 발송을 성공이라 적지 않는다.
        logger.warning("[auto-start] 실패 알림 미발송 — 단말 %d대, 사유: %s",
                       len(live), err or "발송 실패")
    return {"sent": sent, "failed": failed, "skipped": None, "error": err}
