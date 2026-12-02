"""라이선스 「남은 일수」 D-day 한 벌 — 백엔드가 **고객에게 내보내는 문장**에 쓴다.

★왜 백엔드에도 필요한가★ 만료 안내는 서버가 **문장을 다 만들어서** 내보낸다
(앱 알림함 본문 · 디스코드·슬랙 embed 칸). 화면이 그 안의 숫자만 골라 다시 그릴 수
없어서, D-day 표기가 서버에서 틀리면 고객에게 그대로 간다.

★★종전에 고객이 읽던 것 — 다섯 임계값 **전부** 뒤집혀 있었다★★
`license_reminder` 는 「남은 일수」 칸을 `f"D{effective_d:+d}"` 로 적었다.
`days_left` 는 ★남았으면 양수, 지났으면 음수★ 다(`REMIND_DAYS = (7, 3, 1, 0, -3)` ·
`_catchup_message` 가 `actual_d > 0` 을 「N일 후 만료」로, `< 0` 을 「만료된 지 N일」로
쓴다). 그래서 한국어 D-day 관례와 **부호가 정확히 거꾸로** 나갔다 ::

    ┌ 고객의 실제 상태 ┬ 폰·PC 화면 ┬ 종전 안내문(틀림) ┐
    │ 7일 남음         │ `D-7`      │ **`D+7`**         │
    │ 오늘 만료        │ `오늘 만료`│ **`D+0`**         │
    │ 만료 3일 지남    │ `D+3`      │ **`D-3`**         │
    └──────────────────┴────────────┴───────────────────┘

★가장 나쁜 칸은 만료된 쪽이다★ 라이선스가 **이미 끊긴** 고객이 「남은 일수: D-3」을
읽는다 — 한국어에서 그것은 「3일 남았다」는 뜻이다. 그 고객은 연장하지 않고, 그의
시스템 트레이딩은 멎은 채로 있는다. ★10월 판매재개를 막는 자리다★

★그리고 그 칸은 **같은 통 안의 본문과 서로 어긋났다**★ 본문은 「5일 후 만료됩니다」
라고 쓰면서 바로 아래 칸이 「남은 일수: D+5」 였다 — 2026-08-26 에 「한 통 안에서
본문과 칸이 다른 말을 하면 안 된다」고 못 박은 시험이 ★어긋난 그 값을 그대로
고정하고 있었다★(`test_license_reminder_catchup.py` · `_bulk` · `_app_inbox`).
그 세 자리를 이 조각이 같이 바로잡는다.

★새 어휘를 0글자 지었다★ 세 갈래 글자는 폰 「남은 일수 배지」가 **이미 쓰는**
그대로다 — `alpha-mobile/src/lib/licenseHeadNotice.ts:licenseDaysBadgeText`
(`D-{d}` · `오늘 만료` · `D+{-d} (만료됨)`). 같은 라이선스를 서버와 화면이 다르게
부르면 안 되므로 글자까지 맞춘다. 같은 관례를 쓰는 자리가 저장소에 셋 더 있다 ::
  · `alpha-desktop/src/lib/licenseBadge.ts`        (`D-{d} 만료` · `오늘 만료`)
  · `alpha-mobile/src/lib/licenseExpiryBanner.ts`  (`만료 D-{daysLeft}`)
  · `alpha-desktop/src/components/onboarding/OnboardingChecklist.tsx` (`무료체험 D-{n}`)

★어드민 통계 키는 건드리지 않았다★ `license_reminder_admin.by_d_day` 의
`d7`·`d-3` 은 **임계값 이름**(내부 집계 키)이고 고객 문장이 아니다 — 고치면 어드민
화면의 집계 칸 이름이 같이 바뀐다. 이 조각의 범위 밖이다.

★모르는 값은 지어내지 않는다(§178)★ 일수가 수가 아니면 빈 문자열이다 —
'-'·'알 수 없음' 으로 채우면 부르는 쪽이 「칸을 안 적는다」를 고를 수 없다.
"""

from typing import Optional


def license_dday_text(days_left: Optional[int]) -> str:
    """라이선스 「남은 일수」 한 칸.

    ``days_left`` 는 ★남았으면 양수 · 만료일 당일은 0 · 지났으면 음수★ 다
    (`license_reminder.REMIND_DAYS` 와 같은 부호 규칙).

    돌려주는 글자는 폰 `licenseDaysBadgeText` 와 **같은 세 갈래**다 ::
        · 남음   → ``D-7``
        · 당일   → ``오늘 만료``
        · 지남   → ``D+3 (만료됨)``

    수가 아니면 빈 문자열이다(없는 칸을 지어내지 않는다).
    """
    if isinstance(days_left, bool) or not isinstance(days_left, int):
        return ""
    if days_left > 0:
        return f"D-{days_left}"
    if days_left == 0:
        return "오늘 만료"
    return f"D+{-days_left} (만료됨)"
