"""도는 봇 스냅샷에 «누구의 어떤 계좌인가» 를 붙인다 (어드민 감시 전용).

봇 스냅샷(`WildSniperBot.snapshot()`)이 아는 것은 `instance_id` 하나뿐이다.
어드민이 「지금 도는 봇」을 보고 조치하려면 주인과 그 계좌의 상태가 함께 있어야
한다 — 특히 **계좌는 [정지] 인데 봇만 도는** 회. 그 상태는 실제로 만들어진다
(봇을 켜는 라우트가 인스턴스 상태를 보지 않는다), 그리고 그때 고객 화면에는
'중지' 로 보이는데 거래소에서는 주문이 나간다.

★모르는 것은 지어내지 않는다(§178)★
- 인스턴스 행을 못 찾거나 DB 조회가 실패하면 소유자·계좌 상태는 `None` 으로
  남긴다. 그 회차에는 어긋남 여부도 «모름»(`None`)이지 «정상»(False)이 아니다.
- 판정을 새로 만들지 않는다. 계정 잠금은 인증이 이미 쓰는 `User.is_active`
  같은 사실 하나만 본다.

이 모듈은 DB 를 모른다 — 라우트가 색인을 만들어 넘긴다(순수 함수라 테스트가 쉽다).
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

# 인스턴스가 이 상태일 때만 «봇이 돌아도 어긋난 것이 아니다».
RUNNING_INSTANCE_STATUS = "running"


def annotate_bots(
    bots: List[Dict[str, Any]],
    owner_index: Optional[Dict[int, Dict[str, Any]]],
) -> List[Dict[str, Any]]:
    """봇 스냅샷 목록에 소유자·계좌 상태·어긋남 표식을 더한다.

    `owner_index` 가 None 이면 «조회 자체를 못 했다» 는 뜻이다 — 그때는 모든 봇을
    «모름» 으로 둔다. 원래 칸은 한 개도 지우거나 바꾸지 않는다.
    """
    out: List[Dict[str, Any]] = []
    for bot in bots:
        item = dict(bot)
        info = None
        if owner_index is not None:
            info = owner_index.get(item.get("instance_id"))

        if info is None:
            # 인스턴스 행이 없거나 조회를 못 했다. 이름을 지어내지 않는다.
            item["owner"] = None
            item["instance_name"] = None
            item["instance_status"] = None
            item["account_locked"] = None
            item["bot_running_on_inactive_instance"] = None
        else:
            item["owner"] = {
                "user_id": info.get("user_id"),
                "username": info.get("username"),
            }
            item["instance_name"] = info.get("instance_name")
            item["instance_status"] = info.get("instance_status")
            is_active = info.get("user_is_active")
            item["account_locked"] = (None if is_active is None else (not is_active))
            item["bot_running_on_inactive_instance"] = bool(
                item.get("running")
            ) and info.get("instance_status") != RUNNING_INSTANCE_STATUS
        out.append(item)
    return out


def count_inactive_instance_bots(bots: List[Dict[str, Any]]) -> int:
    """어긋남이 **확인된** 봇 수. 모름(None)은 세지 않는다(§178)."""
    return sum(1 for b in bots if b.get("bot_running_on_inactive_instance") is True)
