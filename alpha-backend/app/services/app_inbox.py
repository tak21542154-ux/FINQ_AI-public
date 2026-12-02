"""고객 «본인만» 보는 앱 알림함 행을 남긴다.

★왜 있나(2026-09-19 · BACKLOG ˢⁿᵖ-b)★ 코인 봇(WILD_SNIPER)의 알림은
텔레그램 **한 곳**으로만 나간다. 그 통로는 `User.telegram_chat_id` 가 비어
있으면 `notify_market_alert` 가 조용히 ``False`` 를 돌려주고 끝난다 — 텔레그램을
연결하지 않은 고객은 봇이 무엇을 했는지 **앱 어디에서도 볼 수 없었다.**

이 모듈은 그 사실을 `Message` 표에 남긴다. `/api/notifications` 와
`/api/messages` 는 `user_id == 나` 이거나 ``NULL``(전체 공지) 인 행을 읽으므로
(`api/routes/notifications.py:260` · `api/routes/messages.py:20`), `user_id` 를
준 행은 **그 고객만** 본다.

★푸시(FCM)는 보내지 않는다★ 발송 횟수가 늘어나는 일은 따로 재기로 한 자리다
(BACKLOG ˢⁿᵖ-c·ᶜᵖⁿ-c). 여기서 하는 것은 DB 한 줄이고, 고객이 앱을 열었을 때
**다시 볼 수 있게** 하는 것이 목적이다.

`ai_scheduler.save_broadcast_message` 와 **같은 표**에 적는다(장부가 갈리지
않는다). 다른 점은 세션뿐이다 — 저쪽은 호출부가 이미 연 세션을 쓰고, 여기는
엔진 루프에서 불리므로 제 세션을 열고 닫는다.
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Optional

logger = logging.getLogger(__name__)

#: 봇 알림이 앱 알림함에서 갖는 타입.
#: ★앱이 아는 5가지 밖으로 나가면 아이콘이 빈다★ 폰 알림 화면의 아이콘·색
#: 테이블은 `execution|target|stop_loss|system|signal` 로 못박혀 있고
#: (`alpha-mobile/app/notifications.tsx`), 서버는 `_MESSAGE_TYPE_MAP`
#: (`api/routes/notifications.py`)으로 그 다섯 안에 넣는다. `ALERT` 는 그 표에
#: 이미 있고 `signal` 로 간다 — 새 타입을 지어내면 그 표에 없어 `system` 으로
#: 떨어진다. 봇이 하는 말은 「이 봇이 무엇을 포착·청산·정지했는가」라 `signal`
#: 이 맞다.
BOT_ALERT_TYPE = "ALERT"


#: 푸시 카테고리(`services/user_push.py`) → 알림함 행의 `message_type`.
#:
#: ★왜 필요한가(2026-09-30 · 소스로 셌다 · 추측 0건)★ 예약매매 엔진
#: (`scheduled_strategy_engine._notify`)은 사건마다 **맞는 카테고리를 이미 쥐고**
#: 있다(`CATEGORY_EXECUTION` 기본 · `CATEGORY_TARGET` · `exit_push_category(reason)`
#: 가 주는 `target`/`stop_loss` · `CATEGORY_SYSTEM`). 그 값으로 FCM 토글을 가리면서
#: **알림함 행에는 그것을 한 글자도 안 넘겼다** — 기본값 `BOT_ALERT_TYPE` 로 적혀
#: `_MESSAGE_TYPE_MAP` 이 전부 `signal` 로 돌려주었다. 그래서 폰 알림함에서
#: 매수 체결·목표수익 청산·손절 청산이 **같은 파란 종 아이콘 하나**였다
#: (`alpha-mobile/app/notifications.tsx` 의 `execution: swap-horizontal` ·
#: `target: trending-up` · `stop_loss: trending-down` 가 한 번도 안 섰다).
#:
#: ★새 어휘 0글자★ 왼쪽은 `user_push` 의 카테고리 이름 그대로, 오른쪽은
#: `_MESSAGE_TYPE_MAP` 에 **이미 있는** 키다(`ALERT`·`EXECUTION`·`SYSTEM`) 또는 그
#: 표에 이 조각이 같이 더한 둘(`TARGET`·`STOP_LOSS`)이다. `signal` 을 `ALERT` 로
#: 보내는 것은 그 표가 종전부터 그렇게 읽기 때문이다(바꾸면 봇 알림이 밀린다).
INBOX_TYPE_BY_CATEGORY = {
    "execution": "EXECUTION",
    "target": "TARGET",
    "stop_loss": "STOP_LOSS",
    "signal": BOT_ALERT_TYPE,
    "system": "SYSTEM",
}


def inbox_type_for_category(category: Optional[str]) -> str:
    """푸시 카테고리에 맞는 알림함 `message_type`.

    ★순수 함수다★ — DB·소켓을 모른다.
    ★모르는 카테고리는 종전 그대로 `BOT_ALERT_TYPE` 이다(§178)★ 지어낸 값을 적으면
    `_MESSAGE_TYPE_MAP` 이 못 찾아 `system` 으로 떨어지고, 체결이 공지와 같은
    아이콘을 단다 — 그것이 이 함수가 없애는 그 결함이다.
    """
    return INBOX_TYPE_BY_CATEGORY.get((category or "").strip().lower(),
                                      BOT_ALERT_TYPE)


def _written_within(created_at, seconds: int) -> bool:
    """이미 적힌 행이 **`seconds` 초 안**의 것인가.

    ★시각을 모르는 행은 «방금 적힌 것» 으로 본다★ `created_at` 은 DB 가 채우는
    값이라(`server_default=func.now()`) 드물게 비어 올 수 있다. 그 회에 「오래된
    것」으로 보면 같은 줄이 한 번 더 선다 — 알림함에 같은 말이 두 줄 서는 쪽이
    고객에게 더 나쁘다.
    """
    if created_at is None:
        return True
    at = created_at
    if at.tzinfo is None:  # SQLite 등 tz 를 안 싣는 백엔드
        at = at.replace(tzinfo=timezone.utc)
    return at >= datetime.now(timezone.utc) - timedelta(seconds=seconds)


def save_user_inbox_message(
    user_id: int,
    title: str,
    content: str,
    message_type: str = BOT_ALERT_TYPE,
    dedupe_sec: Optional[int] = None,
) -> bool:
    """알림 한 줄을 **그 고객의** 알림함에 남긴다. 성공하면 ``True``.

    ★주인을 모르면 안 적는다(§178)★ `user_id` 가 없으면 전체 공지(``NULL``) 로
    떨어져 **남의 계좌 손익이 모든 고객에게** 보인다. 그 회는 적지 않는다.

    ★실패를 성공으로 위장하지 않는다(§178)★ 롤백하고 ``False`` 를 돌려주며
    사유를 남긴다. 저장 실패가 매매나 텔레그램 발송을 막지는 않는다.

    ★문구는 발송된 그대로 적는다★ 텔레그램과 앱이 다른 말을 하면 고객이 같은
    사건을 두 가지로 읽는다.

    ★`dedupe_sec` — 같은 사건을 두 줄로 세우지 않는다★ 그 초 안에 **같은 주인·
    같은 제목·같은 본문** 행이 이미 있으면 새로 적지 않고 ``True`` 를 돌려준다
    (「그 줄이 알림함에 있다」는 뜻이다 — 없던 줄을 만들었다는 뜻이 아니다).
    부르는 쪽이 실패한 회를 **다시 보내는** 경로(PC 도달 알림은 1분 간격으로
    셋까지 다시 본다 — `priceAlertSendGate`)에서 알림함만 세 줄이 되는 것을 막는다.
    기본값 ``None`` 이면 종전과 똑같이 **묻지도 않고** 적는다.
    """
    if not isinstance(user_id, int) or isinstance(user_id, bool) or user_id <= 0:
        logger.warning("[알림함] 주인을 몰라 안 적는다 — user_id=%r title=%r",
                       user_id, title)
        return False

    from app.db.database import SessionLocal
    from app.models.models import Message

    db = SessionLocal()
    try:
        if dedupe_sec is not None and dedupe_sec > 0:
            last = (db.query(Message)
                      .filter(Message.user_id == user_id,
                              Message.title == title,
                              Message.content == content)
                      .order_by(Message.id.desc())
                      .first())
            if last is not None and _written_within(last.created_at, dedupe_sec):
                logger.info("[알림함] 같은 줄이 이미 있다 — 다시 적지 않는다: %r", title)
                return True
        db.add(Message(
            user_id=user_id,
            message_type=message_type,
            title=title,
            content=content,
        ))
        db.commit()
        return True
    except Exception as exc:  # pragma: no cover - DB 장애
        try:
            db.rollback()
        except Exception:
            pass
        logger.error("[알림함] 저장 실패 — 앱에서 다시 볼 수 없습니다: %s", exc)
        return False
    finally:
        db.close()
