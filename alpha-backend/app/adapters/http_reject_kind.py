"""증권사가 ⟪HTTP 로⟫ 자격증명을 거절한 회를 가르는 한 벌 (순수).

Why 한 벌인가 :: 조회 실패를 어떤 예외로 올리는지가 ★고객 화면 한 줄을
세우거나 지운다★ — `instance_sync_engine._sync_one` 은
`upstream_error_kind(exc) == "auth"` 인 회에만 계좌 목록의 ⚠ 를 세우고, 그
판정은 ⟪예외의 클래스 이름⟫ 만 본다(`upstream_error_text._AUTH_MARKS`).
그래서 이 한 줄을 어댑터마다 베껴 쓰면 ⟪증권사마다 다른 말을 하는 목록⟫ 이
된다. 지금 이 한 벌을 쓰는 곳은 `kiwoom_broker`·`db_broker`·`ebest_broker`·
`alpaca_broker` ⟪넷⟫ 이다 — 같은 꼴의 `_balance_body` 를 가진 어댑터 중
`toss_broker` ★하나★ 만 아직 종전대로 `RuntimeError` 다(BACKLOG 에 적어
둔다 — 그 어댑터는 ⟪어느 모드로도 토큰을 받지 못한다⟫ 는 실측이 먼저라
이 ⚠ 가 고객에게 닿는지부터 모른다).

★왜 401·403 ⟪둘뿐⟫ 인가 — 이 저장소가 이미 쥔 잣대다★
`upstream_error_text._AUTH_MARKS` 가 「HTTP 계층은 `Unauthorized`·`Forbidden`
을 쓴다」 고 ★적어 두고 있다★ — 401 은 ⟪자격증명을 받아들이지 않았다⟫,
403 은 ⟪알아는 봤는데 이 호출을 허락하지 않는다⟫ 이고 둘 다 고객이 손댈 수
있는 자리(키·시크릿·IP 허용 목록·계좌 권한)를 가리킨다. 새 규칙이 아니다.

★나머지는 한 바이트도 바뀌지 않는다(§178)★ 500·502·429·타임아웃·상태를 못
읽은 회는 ⟪우리 쪽이거나 증권사 쪽 일시 장애⟫ 일 수 있다 — 그것을 「키를
확인하세요」 로 말하면 멀쩡한 계좌에 ★없는 병★ 을 적는다.
"""
from __future__ import annotations

from app.brokers.base import BrokerAuthError

# 자격증명 거절로 읽는 HTTP 상태 ⟪둘⟫. 넓히려면 ★실측 근거를 먼저★ 적을 것.
AUTH_REJECT_STATUS = frozenset({401, 403})


def http_reject_error(message: str, status) -> Exception:
    """조회 실패 한 건을 ⟪올려 보낼 예외⟫ 로 바꾼다 — 문구는 부르는 쪽 것 그대로.

    :param message: 고객 화면에 닿는 사유 한 문장. ★이 함수가 한 글자도
        만들지 않는다★ (라우트가 `open_orders_error_reason` 으로 그대로 적는다).
    :param status: 그 회의 HTTP 상태. `None`(응답에 없음)이면 ⟪모른다⟫ 다.
    :return: 401·403 이면 `BrokerAuthError`, 그 밖은 종전대로 `RuntimeError`.
        ★올리지 않고 돌려준다★ — 부르는 쪽의 `raise` 자리가 그대로 보이도록
        (한투 `_balance_failure` 가 쓰는 같은 꼴).
    """
    if status in AUTH_REJECT_STATUS:
        return BrokerAuthError(message)
    return RuntimeError(message)
