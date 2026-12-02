"""라이선스 만료 알림 자동화 (v13 — 2026-05-19 리팩토링).

기존: 텔레그램 + 네이버 톡톡 + 깨진 import (app.database / user.name / lic.is_active).
신규: v12 alert_fanout 으로 텔레그램+디스코드+슬랙 동시 발송 + 올바른 모델 필드 사용.

알림 타이밍 (만료일 기준):
- D-7, D-3, D-1, D-day (=만료당일), D+3 (= 만료 3일 뒤 복귀 유도)

idempotency:
- UserActivityEvent (event_type=`license_remind_d{N}`) 로 이미 보낸 알림 추적
- 같은 사용자에 같은 D-day 알림은 1회만

사용:
    from app.services.license_reminder import run_daily_reminders
    result = run_daily_reminders()  # {"sent": 5, "skipped": 12, "total": 30, "errors": 0}
"""
from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy.orm import Session

from app.db.database import SessionLocal
from app.models.models import License, User, UserActivityEvent
from app.services.alert_fanout import notify_user
from app.services.customer_links import RENEW_URL
from app.services.license_dday import license_dday_text
from app.services.license_service import days_left_kst, kst_date_str
from app.services.user_push import CATEGORY_SYSTEM, send_user_push

logger = logging.getLogger(__name__)

# ★고객의 달력은 KST 다★ 이 파일의 문구는 "오늘 만료됩니다"·"내일 만료됩니다" 처럼
#   **고객의 달력 날짜**를 단언한다. 그런데 예전에는 UTC 날짜로 셌다. 컨테이너
#   (Render)가 UTC 라 KST 로 환산하지 않으면 한국 고객 기준으로 하루가 어긋난다 —
#   `ai_scheduler` 가 08:30 KST 브리핑을 17:30 에 보내던 것과 같은 결함이다.
KST = timezone(timedelta(hours=9))


# 알림 타이밍 (만료일 기준 며칠 전/후)
REMIND_DAYS: tuple[int, ...] = (7, 3, 1, 0, -3)

REMIND_MESSAGES: dict[int, str] = {
    7: "⏰ 라이선스가 7일 후 만료됩니다. 지금 연장하시면 끊김 없이 이용하실 수 있습니다.",
    3: "⚠️ 라이선스가 3일 후 만료됩니다. 서비스 중단 전에 연장해주세요.",
    1: "🔴 내일 라이선스가 만료됩니다! 오늘 연장하지 않으시면 내일부터 이용이 중단됩니다.",
    0: "❌ 오늘 라이선스가 만료됩니다. 계속 이용하시려면 지금 바로 연장해주세요.",
    -3: "📴 라이선스가 만료된 지 3일이 지났습니다. 다시 시작하시겠습니까?",
}

#: 등급을 못 읽은 회에 쓰는 자리표시자. ★이름을 지어내지 않는다(§178)★
#:   `License.type` 이 비어 있으면 «무엇을 샀는지 우리도 모른다» 는 뜻이고,
#:   그걸 「체험」이나 「스타터」로 메우면 고객이 낸 돈과 읽는 글이 어긋난다.
NO_GRADE_PLACEHOLDER = "—"


def _grade_label(license_type: str | None) -> str:
    """고객이 읽는 등급 이름 — ★이 파일은 제 이름표를 들지 않는다★

    ── 왜 고쳤나 (2026-10-01 · BACKLOG `ᵈʳᵛ-ʳᵐᵈᵏᵃᵇˡ`) ─────────────────────────────
    여기엔 **넷뿐인 제 이름표**(`TYPE_LABELS`)가 있었다 — trial·starter·pro·vip.
    그런데 「내 라이선스」 화면이 쓰는 한 벌(`instance_manager.get_license_label`)과
    **이름이 서로 달랐다.** 아홉 값을 전부 틀어 재어 보니 **여덟이 어긋났다**
    (`trial` 하나만 같았다) ::
      · `starter`  화면 「🥇 골드」      ↔ 이 알림 「🥉 스타터」
      · `pro`      화면 「🥈 플래티넘」   ↔ 이 알림 「🏆 프로」
      · `vip`      화면 「💎 다이아」     ↔ 이 알림 「💎 VIP」
      · `paid`     화면 「유료」         ↔ 이 알림 **「paid」**(영문 키가 샜다)
      · `master`·`gold`·`platinum`·`diamond` 도 전부 **영문 키**가 그대로 샜다.
    ★그 어긋남이 돈을 낸 고객에게 간다★ 골드(500만원)를 결제하면 라이선스 종류는
    `starter` 다(`virtual_account.GRADE_TO_LICENSE_TYPE['gold'] == 'starter'`).
    그 고객의 「내 라이선스」는 「🥇 골드」라고 말하는데, **연장을 권하는 바로 그
    알림**(앱 알림함 · 푸시 · 텔레그램·디스코드·슬랙)은 「등급: 🥉 스타터」라고
    적었다 — 500만원을 낸 사람이 자기가 산 적 없는 **동메달 등급**을 읽는다.
    그리고 월요금·이관 유료회원(`"paid"`) **전원**은 「등급: paid」를 읽었다.
    ★새 이름을 짓지 않았다★ 이 함수는 화면이 쓰는 **그 함수를 그대로 부른다** —
    이름표를 다섯째로 베끼면 다음 회차에 또 갈라진다.
    """
    key = str(license_type or "").strip()
    if not key:
        return NO_GRADE_PLACEHOLDER
    # ★지연 import★ `instance_manager` 는 무거운 모듈이고 이 파일은 발송 경로에서만
    #   등급을 쓴다(`notification_service._tier_label` 이 같은 이유로 그렇게 한다).
    try:
        from app.services.instance_manager import get_license_label
    except Exception:  # noqa: BLE001 — 등급 이름 때문에 안내를 멈추지 않는다
        from app.services import grade_names
        return grade_names.of(key) or key
    return get_license_label(key) or key

# ── 「연장하려면 어디로 가나」 — 두 기기에 실재하는 자리만 짚는다 ──────────────
# ★왜 고쳐 적는가(2026-09-20 · BACKLOG ʷʳᵈ-a⁵ᵇ)★ 이 안내는 앱 알림함에
#   한 줄로 적히고(`_save_license_inbox`), 그 장부는 **PC·폰 둘 다** 읽는다
#   (`GET /api/notifications` — PC `NotificationsPanel` · 폰 `app/notifications.tsx`).
#   그런데 짚던 길은 「모바일 앱 → 설정 → 라이선스 구독 등급 안내」였다:
#     · PC 고객에겐 **폰을 집으라는 말**이다 — PC 에도 같은 화면이 있다
#       (`components/modals/MyLicenseModal.tsx` 「🔑 내 라이선스」).
#     · 폰에도 「라이선스 구독 등급 안내」라는 이름은 **0건**이다
#       (설정의 그 줄은 「라이센스 / 구독 등급」·「내 라이선스 현황 …」 둘이다).
#   `ᵈʳᵛ-n²`·`ᵈʳᵛ-p`·`ᵈʳᵛ-p²` 가 못 박은 그 규약을 그대로 건다 —
#   **화면에 없는 이름을 대지 않고, 기기마다 실재하는 이름으로 적는다.**

#: 두 기기 모두에 실재하는 화면 이름 — 등급·만료일·남은 일수·연장 자리를 모은 그 화면.
#: (폰 `app/my-license.tsx` 헤더 제목 · PC `MyLicenseModal.tsx` 제목)
MY_LICENSE_SCREEN = "내 라이선스"

#: 폰에서 그 화면으로 가는 길 — 설정의 그 줄(`app/settings.tsx` 의
#: 「내 라이선스 현황 (등급 · 만료일 · 사용량)」 앞 토막이다).
PHONE_MY_LICENSE_PATH = "폰 앱 [설정] → [내 라이선스 현황]"

#: PC 에서 그 화면으로 가는 길 — 타이틀바 왼쪽 끝의 만료일 배지를 누른다
#: (`components/TitleBar.tsx` → `MyLicenseModal`).
#: ★PC 에는 이 자리의 «이름» 이 없다★ 배지 글자는 남은 날짜마다 바뀐다
#: (`lib/licenseBadge.ts` — 「D-7 만료」·「오늘 만료」·「만료 +3일」) 없는 이름을
#: 지어내지 않고 **자리**로 적는다(§178).
PC_MY_LICENSE_PATH = "PC 프로그램 창 왼쪽 위 만료일 배지"

RENEW_HINT = (
    f"💳 연장은 앱 「{MY_LICENSE_SCREEN}」 에서 확인하실 수 있습니다.\n"
    f"· {PHONE_MY_LICENSE_PATH}\n"
    f"· {PC_MY_LICENSE_PATH}\n"
    # ★대표번호를 적지 않는다(2026-10-18 · 토니 지시)★ 제품 전역의 옛 대표번호를
    # 치우기로 했고, 요금·결제 문의 창구는 위 URL 로 이미 충분하다 — 법적으로
    # 번호가 필요한 자리가 아니다.
    f"요금·결제 문의: {RENEW_URL}"
)

# ── 앱 알림함(고객 본인) ────────────────────────────────────────────────────
# ★왜 여기 있나(2026-09-19 · BACKLOG ˢⁿᵖ-b′³ᶜ 를 세다가 옆에서 나왔다)★
#   이 파일의 만료 예고는 통로가 `alert_fanout.notify_user` **하나**뿐이고, 그
#   함수가 보는 것은 텔레그램·디스코드·슬랙 **셋뿐**이다(`alert_fanout.py:68~130`).
#   셋 다 `user.<채널>_alerts_enabled` + 주소가 있어야 시도조차 한다 — 즉 어느
#   것도 연결하지 않은 고객에게 D-7·D-3·D-1·D-day·D+3 안내는 **0줄**이었다.
#   돈을 내고 쓰는 고객이 "내일부터 이용이 중단됩니다" 를 **어디에서도 못 보고**
#   끊기는 자리다(이 파일이 위에서 "예고 없이 끊긴 것이고 해지 사유가 된다" 고
#   적어 둔 바로 그 상황이다).
#   고치는 길은 코인 봇·예약매매 엔진·주문 체결 알림이 쓴 그 한 벌이다
#   (`app_inbox.save_user_inbox_message` — BACKLOG ˢⁿᵖ-b′·ˢⁿᵖ-b′³·ˢⁿᵖ-b′³ᵇ).
#
# ★푸시(FCM)도 같이 나간다(2026-09-20 · BACKLOG ˡᶜⁿ-a³)★ 알림함 한 줄만으로는
#   **앱을 안 열어 둔 고객이 만료일까지 모른다** — 바깥 채널 셋을 하나도 연결하지
#   않은 고객이 바로 그 고객이다(그가 이 조각의 이유다). 이제 같은 안내가 그
#   고객의 활성 단말로도 간다(`user_push.send_user_push` — 코인 봇·예약매매 엔진·
#   주문 체결 알림이 쓰는 그 한 벌).
#
# ★«발송 횟수를 늘리는 결정» 의 값을 재서 적는다(§178)★ 여기서 느는 통 수는
#   **이 파일이 실제로 보낸 안내 한 건당 FCM 1회**다. 그 건수는 종전과 똑같이
#   `_already_sent` 로 막혀 **한 만료 주기에 임계값당 1회**이고 임계값은 다섯이다
#   (D-7·D-3·D-1·D0·D+3) — 즉 고객 한 사람의 한 주기에 최대 5통이다. 게다가 이
#   파일을 부르는 곳은 어드민 버튼 둘뿐이라(ˡᶜⁿ-a¹) 사람이 누른 회에만 돈다.
#   `run_daily_reminders` 가 그 회에 실제로 닿은 단말 수를 `push_sent` 로 돌려준다.
#
# ★두 번 울리지 않는다★ `trial_expiry_scheduler` 가 같은 주기·같은 임계값을 이미
#   알림함에 적었으면(`inbox_already_written`) 그 회는 **푸시도 안 보낸다** —
#   그쪽 경로는 제 손으로 FCM 을 이미 보냈다(`notification_service._fcm_push`).
#   바깥 채널(`notify_user`)은 종전 그대로다 — 막히는 것은 알림함과 푸시뿐이다.

#: 라이선스 안내가 알림함에서 갖는 타입 → 앱 아이콘 `system`.
#: ★`ALERT`(=`signal`)를 쓰지 않는다★ 이 글은 매매 «신호» 가 아니라 구독 안내다.
#: 신호 아이콘을 달면 앱 알림 목록에서 포착·체결 알림과 구별되지 않는다.
#: 앱이 아는 다섯(`execution|target|stop_loss|system|signal`) 밖으로 나가면
#: 아이콘이 빈다 — `api/routes/notifications._MESSAGE_TYPE_MAP` 이 그 다섯 안에
#: 넣는 표이고 `SYSTEM` 은 거기 이미 있다.
LICENSE_INBOX_TYPE = "SYSTEM"


def _inbox_content(message: str, type_label: str, end_str: str,
                   effective_d: int) -> str:
    """알림함 본문 — **발송된 글 그대로** + 다른 채널의 embed 칸 셋을 평문 줄로.

    ★문구를 여기서 새로 짓지 않는다(§178)★ 텔레그램·디스코드와 다른 말을 하면
    고객이 한 사건을 두 가지로 읽는다. 등급·만료일·남은 일수는 디스코드·슬랙만
    받던 칸이라(`embed_fields`) 앱에서도 같은 값을 볼 수 있게 평문으로 옮긴다.
    """
    return (
        f"{message}\n\n"
        f"등급: {type_label}\n"
        f"만료일: {end_str}\n"
        f"남은 일수: {license_dday_text(effective_d)}"
    )


def _save_license_inbox(user_id: int, title: str, content: str) -> bool:
    """이 안내를 **그 고객의** 앱 알림함에 남긴다. 실패해도 발송을 막지 않는다.

    ★주인을 모르면 한 줄도 안 적는다(§178)★ 판정은 `app_inbox` 한 벌이다 —
    `user_id` 가 없으면 전체 공지(``NULL``)로 떨어져 **남의 만료일이 모든
    고객에게** 보인다.
    """
    try:
        from app.services.app_inbox import save_user_inbox_message
        return save_user_inbox_message(
            user_id, title, content, message_type=LICENSE_INBOX_TYPE
        )
    except Exception as exc:  # noqa: BLE001
        logger.warning("[Reminder] 알림함 저장 실패 (user=%s): %s", user_id, exc)
        return False


#: 만료 예고 푸시가 쓰는 토글 — 폰 「설정」의 「시스템 알림」.
#: ★`execution`(체결 알림) 아래 숨기지 않는다★ 구독 안내는 체결이 아니다.
#: 알림함 타입(`LICENSE_INBOX_TYPE = "SYSTEM"`)과 **같은 뜻의 한 벌**이다.
LICENSE_PUSH_CATEGORY = CATEGORY_SYSTEM


def _push_body(message: str, effective_d: int) -> str:
    """푸시 본문 — **발송된 글의 핵심 한 줄 그대로**. 새로 짓는 글자 0자(§178).

    잠금화면은 몇 줄밖에 못 보여 주므로 인사말·연장 문의까지 실으면 정작
    「내일부터 이용이 중단됩니다」 가 잘린다. 그래서 `_catchup_message` 가 만든
    **그 한 줄**을 그대로 쓴다 — 알림함·텔레그램 본문 안에 글자까지 같은 줄로
    들어 있다(시험이 그것을 센다). 다른 말을 지어내면 한 사건이 두 가지로 읽힌다.
    """
    line = _catchup_message(effective_d)
    return line if line in message else message


def _send_license_push(user_id: int, title: str, body: str) -> dict:
    """이 안내를 그 고객의 **활성 단말**로도 보낸다. 실패해도 발송을 막지 않는다.

    ★보내지 않은 것을 보냈다고 하지 않는다(§178)★ 끈 카테고리(`category_off`)·
    단말 없음(`no_device`)·Firebase 미설정은 전부 `send_user_push` 가 사유로
    돌려준다. 그 값을 그대로 실어 어드민이 「왜 0통인가」 를 읽을 수 있게 한다.
    """
    try:
        return send_user_push(
            user_id=user_id,
            title=title,
            body=body,
            category=LICENSE_PUSH_CATEGORY,
            data={"type": "license_reminder"},
        )
    except Exception as exc:  # noqa: BLE001 — 푸시 실패가 안내를 막지 않는다
        logger.warning("[Reminder] 푸시 발송 실패 (user=%s): %s", user_id, exc)
        return {"sent": 0, "failed": 0, "devices": 0,
                "skipped": None, "error": str(exc)}


def _as_utc(dt: datetime) -> datetime:
    """tz-naive 입력은 UTC 로 간주해 aware 로 승격."""
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _calendar_days_left(end_date: datetime, now: datetime) -> int:
    """**KST 캘린더 날짜 차이**. 시각을 인자로 받아 어느 시각에서든 재현된다.

    ★고친 문제 (2026-08-26)★ 예전에는 UTC 날짜로 뺐다(`end.date() - now.date()`).
    한국 고객 기준으로 **하루 어긋난다.** 실측:

        만료 = KST 2026-09-25 03:00 (= UTC 09-24 18:00)
        KST 09-24 09:00 스캔 → 옛 코드 D-0 → "❌ 오늘 라이선스가 만료됩니다"
                              → 실제로는 **내일 새벽** 만료
        KST 09-23 09:00 스캔 → 옛 코드 D-1 → "🔴 내일 만료됩니다! 내일부터 이용 중단"
                              → 실제로는 **모레** 만료

    D-day 를 하루 일찍 써 버리면 **진짜 마지막 날에는 아무 안내도 안 간다**
    (`_mark_stale_thresholds` 가 지나친 임계값을 닫는다). 유료 서비스에서
    "오늘 끊깁니다" 를 틀리게 말하는 것은 그 자체로 §178 이다.

    영향 범위는 **만료 시각이 KST 00:00~09:00 인 라이선스** — end_date 는
    `now + timedelta(days=N)` 이라 결제 시각이 그대로 남는다(새벽 결제·연장).
    스캔이 09:00 KST 보다 이르면 반대 방향으로도 어긋났다.

    - 만료가 오늘(KST)이면 0 (D-day)
    - 만료가 정확히 7일 후 → 7
    - 만료가 3일 전이면 -3

    ★계산은 `license_service.days_left_kst` 하나만 한다 (2026-08-26)★ 같은 "남은
    일수"를 화면·SMS·텔레그램이 각자 세다가 서로 다른 숫자를 말했다. 여기는 이
    파일의 문구 규약(D-day 이름)을 지키는 얇은 이름일 뿐이다.
    """
    return days_left_kst(end_date, now)


def _days_left(end_date: datetime) -> int:
    """지금 기준 남은 일수 (KST 캘린더). 계산은 `_calendar_days_left` 참조.

    ★2026-08-26: 흩어져 있던 계산을 `license_service.days_left_kst` 로 합쳤다★
    예전에는 `check_expiry_status`(경과시간 floor) · `onboarding`(올림) · 여기
    (KST 달력) 가 서로 달라, 같은 라이선스가 화면에선 "0일" 인데 이 알림은
    "내일 만료" 라고 말했다. 이제 전부 같은 자를 쓴다.
    """
    if end_date is None:
        return 9999
    return _calendar_days_left(end_date, datetime.now(timezone.utc))


def _kst_date_str(end_date: Optional[datetime]) -> str:
    """고객에게 보여 줄 만료일 — **KST 달력 날짜**.

    같은 어긋남이 여기에도 있었다. 위 실측 예에서 옛 코드는 만료일을
    `2026-09-24` 로 적었지만 고객의 라이선스는 `2026-09-25` 까지다.
    표기 규칙은 `license_service.kst_date_str` 하나만 쓴다 — 만료일을 적는
    자리가 여러 곳이라 각자 포맷하면 또 갈린다.
    """
    return kst_date_str(end_date)


def _period_tag(license_obj) -> str:
    """이 라이선스의 **현재 만료 주기** 이름 — `license:{id}:{만료일(KST)}`.

    ★고친 문제 (2026-08-27)★ 발송 기록이 **user_id + 임계값** 두 개만 봤다.
    그런데 연장은 `License` 행을 새로 만들지 않고 **같은 행의 `end_date` 를
    늘린다** — `admin_payment`(어드민 수납) · `virtual_account`(입금 자동확인) ·
    `deposit_telegram_bot` · `license_service.lock_expired_accounts`(auto_renew)
    **네 경로 전부** 그렇다. 그래서 한 번 안내를 받은 고객은
    `license_remind_d7` 이벤트가 영원히 남아, **두 번째 만료부터는 어떤 안내도
    받지 못했다.** `_mark_stale_thresholds` 가 지나친 임계값을 함께 닫으므로
    D-7·D-3·D-1·D-day·D+3 **다섯 개 전부**가 막힌다.

    돈을 내고 연장한 고객일수록 이 침묵을 겪는다 — 이 파일이 위에서 "예고 없이
    서비스가 끊긴 것이고 해지 사유가 된다" 고 적어 둔 바로 그 상황이다.

    만료일은 **고객의 달력(KST)** 으로 적는다 — 알림 본문의 만료일
    (`_kst_date_str`)과 같은 자다. 만료 '시각' 만 바뀌고 KST 날짜가 같으면
    같은 주기이므로 재발송하지 않는다.
    """
    lic_id = getattr(license_obj, "id", None)
    end = getattr(license_obj, "end_date", None)
    if end is None:
        return f"license:{lic_id}"
    return f"license:{lic_id}:{kst_date_str(end)}"


def _is_legacy_row_of_this_period(feature: Optional[str], occurred_at,
                                  license_obj, days_left: int) -> bool:
    """만료일 없이 남은 **기존 기록**이 지금 주기의 것인지.

    배포 전 기록은 `feature='license:{id}'` 뿐이라 어느 주기인지 적혀 있지 않다.
    그냥 무시하면 배포 직후 이미 안내를 받은 고객에게 **한 통이 더 간다.**
    기록 시각으로 가른다 — 임계값 t 의 안내는 만료 t 일 전쯤 나가므로 그보다
    앞선 기록은 옛 주기의 것이다(연장은 최소 7일 단위라 겹치지 않는다).
    """
    end = getattr(license_obj, "end_date", None)
    if end is None or occurred_at is None:
        return False
    if feature != f"license:{getattr(license_obj, 'id', None)}":
        return False
    return _as_utc(occurred_at) >= _as_utc(end) - timedelta(days=days_left + 1)


def _already_sent(db: Session, user_id: int, days_left: int,
                  license_obj=None) -> bool:
    """동일 D-day 알림을 **이번 만료 주기에** 이미 보냈는지 (idempotency)."""
    event_type = f"{LICENSE_REMIND_EVENT_PREFIX}{days_left}"
    rows = (
        db.query(UserActivityEvent.feature, UserActivityEvent.occurred_at)
        .filter(
            UserActivityEvent.user_id == user_id,
            UserActivityEvent.event_type == event_type,
        )
        .all()
    )
    if not rows:
        return False
    if license_obj is None:
        return True
    tag = _period_tag(license_obj)
    for feature, occurred_at in rows:
        if feature == tag:
            return True
        if _is_legacy_row_of_this_period(feature, occurred_at,
                                         license_obj, days_left):
            return True
    return False


def _mark_sent(db: Session, user_id: int, days_left: int, license_obj) -> None:
    """알림 발송 기록 — UserActivityEvent 에 영속(만료 주기까지 적는다)."""
    try:
        evt = UserActivityEvent(
            user_id=user_id,
            event_type=f"{LICENSE_REMIND_EVENT_PREFIX}{days_left}",
            feature=_period_tag(license_obj),
        )
        db.add(evt)
        db.commit()
    except Exception:
        db.rollback()



# ── 알림함 중복방지 장부 ──────────────────────────────────────────────────
# ★왜 «발송» 장부와 이름을 나누나(2026-09-19 · BACKLOG ᵖᵃʸ-b¹)★
#   만료 예고를 고객에게 적는 길이 **둘**이다. 이 파일(D-7·D-3·D-1·D0·D+3)과
#   `trial_expiry_scheduler`(D-3·D-1·만료)다. 둘의 «도는 시각»과 «장부»를 맞대 보면:
#     · 시각 — 이 파일은 **자동으로 도는 곳이 0곳**이다. 부르는 자리는 어드민
#       엔드포인트 둘뿐이고(`license_reminder_admin.run_reminders` ·
#       `payment.run_reminder`), 둘 다 사람이 눌러야 돈다(docstring 의 「매일 09:00
#       cron」 은 실제 배선이 아니다). 저쪽은 `main.py:281` 이 lifespan 에서
#       띄워 **1시간마다 자동으로** 돈다.
#     · 장부 — 이쪽은 `UserActivityEvent(license_remind_d{N})`, 저쪽은
#       `License.d3_notified_for`·`d1_notified_for`·`expired_notified_for` 다.
#       **서로를 보지 않는다.**
#     · 범위 — D-3·D-1 은 양쪽에 다 있고, 이 파일의 D0(「오늘 만료됩니다」)와
#       저쪽의 만료 알림은 같은 KST 날짜에 겹칠 수 있다.
#   그래서 저쪽이 자동으로 돈 주기에 어드민이 이 파일을 누르면 같은 만료 예고가
#   고객의 알림함에 **두 줄** 선다.
# ★«발송» 장부를 공유하지는 않는다★ 공유하면 저쪽이 메일을 보낸 주기에 이 파일의
#   텔레그램·디스코드·슬랙이 통째로 막힌다 — 바깥 채널이 줄어드는 것은 이 조각이
#   고치려던 문제가 아니다. 여기서 세는 것은 **알림함에 적었는가** 하나뿐이고,
#   양쪽의 메일·푸시·팬아웃 동작은 한 글자도 달라지지 않는다.

#: 알림함 중복방지 장부의 이벤트 이름 앞자리. 발송 장부(`license_remind_d{N}`)와
#: **다른 이름**이라 기존 기록을 건드리지 않는다.
LICENSE_INBOX_EVENT_PREFIX = "license_inbox_d"

#: 발송 중복방지 장부의 이벤트 이름 앞자리(`license_remind_d{N}`).
LICENSE_REMIND_EVENT_PREFIX = "license_remind_d"

#: ★고객 「📜 내 기록」에 내보내지 않는 «내부 장부» 이벤트 앞자리 한 벌★
#
#   이 두 앞자리로 쓰이는 `UserActivityEvent` 행은 **고객이 한 일이 아니다** —
#   만료 안내를 두 번 보내지 않으려고 서버가 저에게 적어 두는 장부다
#   (어드민 집계가 읽는 자리는 `routes/license_reminder_admin.py` 다).
#   그런데 `audit_service.get_user_timeline` 은 이 표를 **유형 가림 없이** 긁어
#   고객 타임라인에 얹었다. 그래서 세 가지가 함께 틀렸다 ::
#   ⑴ 이름표가 없어 제목이 영문 원문으로 섰다(`license_remind_d7`).
#   ⑵ `feature` 가 만료주기 딱지(`license:12:2026-10-15`)라 그 값이 타임라인의
#      **`symbol`(종목)** 칸으로 들어갔다 — 있지도 않은 종목이다.
#   ⑶ `_mark_stale_thresholds` 는 **안 보낸** 임계값까지 닫아 두므로(발송 없음),
#      그 행을 고객에게 보이면 **일어나지 않은 일**을 적는 것이 된다(§178).
#   ⑵⑶ 때문에 «이름만 붙이기» 로는 못 고친다 — 게다가 한 번의 안내에 발송·알림함
#   두 장부가 각각 한 줄이라 이름을 붙이면 같은 말이 **두 줄** 선다.
LEDGER_EVENT_PREFIXES: tuple[str, ...] = (
    LICENSE_REMIND_EVENT_PREFIX,
    LICENSE_INBOX_EVENT_PREFIX,
)


def _inbox_event_type(days_left: int) -> str:
    return f"{LICENSE_INBOX_EVENT_PREFIX}{days_left}"


def inbox_already_written(db: Session, user_id: int, days_left: int,
                          license_obj=None) -> bool:
    """이번 만료 주기에 이 임계값의 만료 예고를 **알림함에 이미 적었는지.**

    ★주기를 모르면 막지 않는다(§178)★ `license_obj` 가 없으면 `_period_tag` 를
    만들 수 없어 «이번 주기» 를 가릴 수 없다. 그 회는 ``False`` 다 — 모르는 것을
    «이미 적었다» 로 단정하면 고객이 마지막 안내를 **한 줄도 못 받는다.**
    연장은 같은 `License` 행의 `end_date` 를 늘리므로 주기 태그가 꼭 필요하다
    (`_period_tag` 의 설명 참조).
    """
    if license_obj is None or not user_id:
        return False
    try:
        return (
            db.query(UserActivityEvent.id)
            .filter(
                UserActivityEvent.user_id == user_id,
                UserActivityEvent.event_type == _inbox_event_type(days_left),
                UserActivityEvent.feature == _period_tag(license_obj),
            )
            .first()
            is not None
        )
    except Exception as exc:  # noqa: BLE001 — 장부 조회 실패가 안내를 막지 않는다
        logger.warning("[Reminder] 알림함 장부 조회 실패 (user=%s): %s", user_id, exc)
        return False


def mark_inbox_written(db: Session, user_id: int, days_left: int,
                       license_obj=None) -> bool:
    """알림함에 **실제로 적힌** 뒤에만 부른다. 성공하면 ``True``.

    ★안 적힌 것을 적었다고 남기지 않는다(§178)★ 저장이 실패한 회에 표식을 남기면
    다음 경로가 «이미 적혀 있다» 고 보고 건너뛰어 그 주기의 알림함이 영영 빈다.
    """
    if license_obj is None or not user_id:
        return False
    try:
        db.add(UserActivityEvent(
            user_id=user_id,
            event_type=_inbox_event_type(days_left),
            feature=_period_tag(license_obj),
        ))
        db.commit()
        return True
    except Exception as exc:  # noqa: BLE001
        try:
            db.rollback()
        except Exception:
            pass
        logger.warning("[Reminder] 알림함 장부 기록 실패 (user=%s): %s", user_id, exc)
        return False


def _due_threshold(db: Session, user_id: int, d: int,
                   license_obj=None) -> Optional[int]:
    """이번에 보내야 할 임계값. 없으면 None.

    ★고친 문제 (2026-08-18)★ 예전에는 `d not in REMIND_DAYS` 면 그냥 건너뛰었다.
    즉 **정확히 그 날짜에 스캔이 돌아야만** 알림이 나갔다. 스케줄러가 그날
    안 돌면(서버 재기동·무료티어 슬립·배포 중단) 그 경고는 **다시는 안 간다.**
    고객 입장에서는 예고 없이 서비스가 끊긴 것이고, 유료 서비스에서 이건
    해지 사유가 된다.

    이제 **이미 지나친 임계값 중 아직 안 보낸 것**을 따라잡는다.
    여러 개가 밀려 있으면 가장 급한(작은) 것 하나만 보낸다 — 한 번에 여러 통을
    보내면 스팸이다.
    """
    crossed = [t for t in REMIND_DAYS if t >= d]      # 이미 지나친 임계값
    sent = [t for t in crossed if _already_sent(db, user_id, t, license_obj)]
    # ★이미 보낸 것보다 덜 급한 경고는 보내지 않는다★
    #   D-3 을 보낸 뒤에 D-7("7일 후 만료")을 보내면 시점이 거꾸로다.
    #   가장 급하게 보낸 임계값(min)보다 **더 급한** 것만 후보로 둔다.
    floor = min(sent) if sent else None
    cands = [t for t in crossed
             if (floor is None or t < floor)
             and not _already_sent(db, user_id, t, license_obj)]
    return min(cands) if cands else None


def _catchup_message(actual_d: int) -> str:
    """실제 남은 일수로 문구를 만든다.

    따라잡기로 보낼 때 임계값 문구를 그대로 쓰면 **거짓말이 된다** —
    D-2 에 "3일 후 만료됩니다" 를 보내는 식이다(§178). 임계값과 실제 일수가
    같을 때만 기존 문구를 쓰고, 어긋나면 실제 일수로 다시 쓴다.
    """
    if actual_d in REMIND_MESSAGES:
        return REMIND_MESSAGES[actual_d]
    if actual_d > 0:
        return (f"⚠️ 라이선스가 {actual_d}일 후 만료됩니다. "
                f"서비스 중단 전에 연장해주세요.")
    if actual_d == 0:
        return REMIND_MESSAGES[0]
    return (f"📴 라이선스가 만료된 지 {abs(actual_d)}일이 지났습니다. "
            f"다시 시작하시겠습니까?")


def _mark_stale_thresholds(db: Session, user_id: int, d: int, sent: int,
                           license_obj) -> None:
    """이미 지나친 임계값들을 발송완료로 표시해 나중에 뒤늦게 튀어나오지 않게 한다.

    D-7 을 놓치고 D-2 에 따라잡아 보냈다면, 남은 D-7 표식이 없어서 다음 스캔이
    또 D-7 을 보내려 한다. 지나친 것은 여기서 함께 닫는다(발송은 하지 않는다).
    """
    for t in REMIND_DAYS:
        if t >= d and t != sent and not _already_sent(db, user_id, t, license_obj):
            _mark_sent(db, user_id, t, license_obj)


def send_one_reminder(
    db: Session,
    user: User,
    license_obj: License,
    days_left: int,
    actual_days_left: Optional[int] = None,
) -> dict:
    """한 사용자에게 D-day 알림 발송 — 앱 알림함 + 푸시 + 바깥 채널 셋."""
    if days_left not in REMIND_MESSAGES:
        return {"ok": False, "reason": "unknown_days_left"}
    # 따라잡기 발송이면 문구를 **실제 남은 일수**로 다시 쓴다(§178) —
    # D-2 에 "3일 후 만료" 를 보내면 거짓 안내가 된다.
    #
    # ★고친 문제 (2026-08-26)★ `_catchup_message` 는 만들어 놓고 **아무도 부르지
    #   않았다.** 본문은 계속 `REMIND_MESSAGES[days_left]`(임계값 문구)를 썼고
    #   `effective_d` 는 아래 embed 의 "남은 일수" 칸에만 쓰였다. 그래서 따라잡기
    #   발송에서는 **한 통 안에서 본문과 칸이 서로 다른 말**을 했다 —
    #   본문 "3일 후 만료됩니다" / 칸 "D+2". 함수와 테스트는 있는데 배선이 없어
    #   막으려던 거짓 안내가 그대로 나갔다.
    effective_d = days_left if actual_days_left is None else actual_days_left

    if _already_sent(db, user.id, days_left, license_obj):
        return {"ok": False, "reason": "already_sent"}

    type_label = _grade_label(getattr(license_obj, "type", None))
    end_str = _kst_date_str(license_obj.end_date)
    full_name = user.full_name or user.username

    title = "🔔 라이선스 안내"
    message = (
        f"안녕하세요, {full_name}님!\n\n"
        f"{_catchup_message(effective_d)}\n\n"
        f"{RENEW_HINT}"
    )
    embed_fields = [
        {"name": "등급", "value": type_label, "inline": True},
        {"name": "만료일", "value": end_str, "inline": True},
        {"name": "남은 일수", "value": license_dday_text(effective_d), "inline": True},
    ]

    # ★먼저 앱 알림함에 적고 그다음 종전 통로로 보낸다★ 두 통로는 서로를 막지
    #   않는다 — 텔레그램이 터져도 알림함 행은 이미 적혀 있고, 그 반대도 같다.
    # ★단, `trial_expiry_scheduler` 가 이미 적은 주기면 한 줄 더 적지 않는다★
    #   두 경로의 «도는 시각·장부» 를 맞대 본 결과는 위 `LICENSE_INBOX_EVENT_PREFIX`
    #   주석에 적었다. 발송(`notify_user`)은 여기서 막지 않는다 — 막히는 것은
    #   **알림함 한 줄**뿐이다.
    # ★같은 판정이 푸시도 가른다★ 저쪽 경로가 이 주기·이 임계값을 이미 적었으면
    #   그쪽이 제 FCM 을 이미 보냈다 — 여기서 또 보내면 한 사건에 폰이 두 번 운다.
    already_announced = inbox_already_written(db, user.id, effective_d, license_obj)
    if already_announced:
        inbox_ok = False
    else:
        inbox_ok = _save_license_inbox(
            user.id, title, _inbox_content(message, type_label, end_str, effective_d)
        )
        if inbox_ok:
            mark_inbox_written(db, user.id, effective_d, license_obj)

    # ★알림함 «저장 실패» 는 푸시를 막지 않는다★ 막는 것은 «이미 알렸다» 하나뿐이다.
    #   통로는 서로를 막지 않는다 — 알림함이 터져도 폰은 울려야 한다.
    if already_announced:
        push = {"sent": 0, "failed": 0, "devices": 0,
                "skipped": "already_announced", "error": None}
    else:
        push = _send_license_push(user.id, title, _push_body(message, effective_d))

    fanout = notify_user(
        db,
        user.id,
        title=title,
        message=message,
        embed_fields=embed_fields,
    )

    # idempotency 기록 — 채널 무관 시도했음을 영속
    _mark_sent(db, user.id, days_left, license_obj)

    return {
        "ok": True,
        "user_id": user.id,
        "days_left": days_left,
        # ★재는 것만 이름 붙인다(§178)★ `inbox` 는 «알림함에 적혔는가» 이고
        #   `channels_*` 는 종전 그대로 «바깥 채널로 나갔는가» 다. 둘을 한 값으로
        #   합치면 어드민이 "보냈다" 를 어느 뜻으로 읽을지 알 수 없다.
        "inbox": inbox_ok,
        # ★`push` 도 제 이름으로 남는다★ «몇 대에 닿았는가»(`sent`)와 «왜 0인가»
        #   (`skipped`·`error`)를 합치지 않는다 — 어드민이 끈 고객과 단말 없는
        #   고객과 Firebase 미설정을 구별할 수 있어야 한다.
        "push": push,
        "channels_tried": fanout.get("channels_tried", []),
        "channels_ok": fanout.get("channels_ok", []),
    }


def run_daily_reminders(db: Optional[Session] = None) -> dict:
    """매일 09:00 cron 실행 — 활성 라이선스 전수 검사 + 해당 D-day 알림 발송.

    Returns:
        {"sent": N, "skipped": N, "total": N, "errors": N, "details": [...]}
    """
    owned_db = False
    if db is None:
        db = SessionLocal()
        owned_db = True

    # ★`push_sent` 는 «발송 횟수를 늘리는 결정» 의 실측값이다(BACKLOG ˡᶜⁿ-a³)★
    #   이 회에 실제로 닿은 **단말 수**다. 안내 건수(`sent`)와 다른 수다 — 한 고객이
    #   폰 둘을 등록했으면 2, 알림을 껐거나 단말이 없으면 0이다.
    stats: dict = {"sent": 0, "skipped": 0, "total": 0, "errors": 0,
                   "push_sent": 0, "details": []}
    try:
        licenses = db.query(License).filter(License.status == "active").all()
        stats["total"] = len(licenses)

        for lic in licenses:
            try:
                if not lic.end_date:
                    continue
                d = _days_left(lic.end_date)
                # ★놓친 임계값도 따라잡는다★ 예전에는 정확히 그 날짜에 스캔이
                #   돌아야만 알림이 나갔다 — 하루라도 거르면 그 경고는 영영
                #   가지 않았고 고객은 예고 없이 서비스가 끊겼다.
                target = _due_threshold(db, lic.user_id, d, lic)
                if target is None:
                    stats["skipped"] += 1
                    continue

                user = db.query(User).filter(User.id == lic.user_id).first()
                if not user or not user.is_active:
                    stats["skipped"] += 1
                    continue

                result = send_one_reminder(db, user, lic, target, actual_days_left=d)
                if result["ok"]:
                    # 함께 지나친(그러나 안 보낸) 임계값들을 닫아 뒤늦게
                    # 튀어나오지 않게 한다 — 발송은 하지 않는다.
                    _mark_stale_thresholds(db, lic.user_id, d, target, lic)
                    stats["sent"] += 1
                    stats["push_sent"] += int(
                        (result.get("push") or {}).get("sent") or 0
                    )
                    stats["details"].append(result)
                else:
                    stats["skipped"] += 1
            except Exception as exc:  # noqa: BLE001
                logger.warning("[Reminder] license %s 처리 실패: %s", lic.id, exc)
                stats["errors"] += 1
    finally:
        if owned_db:
            db.close()

    logger.info(
        "[Reminder] daily run — sent=%d, push_sent=%d, skipped=%d, total=%d, errors=%d",
        stats["sent"],
        stats["push_sent"],
        stats["skipped"],
        stats["total"],
        stats["errors"],
    )
    return stats


# ─── 후방 호환 alias (구버전 import 호환) ──────────────────────────
def get_license_list() -> list:
    """legacy alias — 비어있는 list 반환 (실제 흐름은 run_daily_reminders 사용)."""
    return []


def send_reminder(user_dict: dict, days_left: int) -> bool:
    """legacy alias — 신버전은 send_one_reminder(db, user, license, days_left) 사용."""
    logger.warning("[Reminder] legacy send_reminder() 호출됨 — 새 코드는 send_one_reminder 사용")
    return False


def run_bulk_remind(grade: Optional[str] = None, days_left: int = 7,
                    db: Optional[Session] = None) -> dict:
    """어드민에서 수동으로 D-day 일괄 발송 — type 필터 가능.

    ★고친 문제 (2026-08-27)★ 이 경로가 **어드민이 고른 임계값 문구를 그대로**
    고객에게 보냈다. `send_one_reminder(..., days_left)` 만 넘기고
    `actual_days_left` 를 안 넘겼기 때문이다(`run_daily_reminders` 는 넘긴다).
    그래서 어드민이 "D-7 일괄 발송" 을 누르면 **실제로는 이틀 남은 고객에게도**
    "⏰ 라이선스가 7일 후 만료됩니다" 가 나가고, embed 의 '남은 일수' 칸도
    `D+7` 로 찍혔다. 만료가 한참 남은(수백 일) 고객·**이미 만료된** 고객까지
    전원에게 같은 문장이 갔다 — 활성 라이선스를 만료일과 무관하게 전수로 돌았다.
    유료 고객에게 만료일을 틀리게 말하는 것은 그 자체로 §178 이다.

    이제 두 가지를 지킨다.

    ① **문구는 실제 남은 일수로 쓴다** — `_catchup_message` 가 이미 하는 일이고
       (`a083f261`·`ca0b470e` 가 세운 한 벌), 일일 스캔과 같은 인자를 넘긴다.
    ② **아직 그 시점에 오지 않은 고객에게는 보내지 않는다** — 어드민이 고른
       임계값은 "여기까지 온 사람에게 보낸다" 는 뜻이다(`d <= days_left`).
       만료가 300일 남은 고객에게 만료 안내를 보내는 것은 안내가 아니라 스팸이고,
       D+3(=-3) 로 일괄 발송할 때 아직 만료도 안 된 고객에게
       "만료된 지 3일이 지났습니다" 를 보내는 것은 거짓이다.

    보낸 뒤에는 일일 스캔과 똑같이 지나친 임계값을 닫는다
    (`_mark_stale_thresholds`). 그러지 않으면 D-7 로 일괄 발송한 그날 밤
    일일 스캔이 D-3 을 또 보내 **하루에 두 통**이 간다.

    Returns:
        {"sent": N, "skipped": N, "not_due": N, "total": N}
        `not_due` 는 skipped 중 "아직 그 시점이 아니라 보내지 않은" 건수다
        (skipped 에도 포함된다 — 어드민 화면의 '건너뜀' 총계를 깨지 않는다).
    """
    owned_db = False
    if db is None:
        db = SessionLocal()
        owned_db = True
    sent = 0
    skipped = 0
    not_due = 0
    total = 0
    try:
        q = db.query(License).filter(License.status == "active")
        if grade:
            q = q.filter(License.type == grade)
        for lic in q.all():
            total += 1
            if not lic.end_date:
                skipped += 1
                continue
            d = _days_left(lic.end_date)
            if d > days_left:
                # 아직 이 임계값에 오지 않았다 — 보내면 만료일을 틀리게 말한다.
                not_due += 1
                skipped += 1
                continue
            user = db.query(User).filter(User.id == lic.user_id).first()
            # 비활성 계정에는 보내지 않는다 — 일일 스캔과 같은 기준이다.
            if not user or not user.is_active:
                skipped += 1
                continue
            result = send_one_reminder(db, user, lic, days_left,
                                       actual_days_left=d)
            if result["ok"]:
                _mark_stale_thresholds(db, lic.user_id, d, days_left, lic)
                sent += 1
            else:
                skipped += 1
        return {"sent": sent, "skipped": skipped,
                "not_due": not_due, "total": total}
    finally:
        if owned_db:
            db.close()
