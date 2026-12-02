// 「어느 화면을 봤다」를 서버에 남길 때 **화면 이름만** 남기는 규칙 (2026-09-17)
//
// ★폰(`alpha-mobile/src/lib/appTrackPath.ts`)과 같은 한 벌★ 규칙이 갈라지면
// 어드민 한 표에 서로 다른 모양이 섞여, 그 숫자를 보고 판단할 수 없게 된다.
// 다른 것은 **무엇을 화면이라 부르는가** 하나뿐이다 —
//   · 폰 : expo-router 경로(`/(tabs)/index`, `/order?code=…`)
//   · PC : 화면 둘(`login`·`main`) + **모달 여닫기**(`showPaymentModal` 등)
// PC 는 라우터가 없고 모달이 곧 이동이다.
//
// ── 왜 필요한가 ──────────────────────────────────────────────────────────────
// 백엔드 `POST /api/track` 과 어드민 8종은 진작 있고 운영에서 돈다. 그런데
// **PC 에서 부르는 곳이 0곳이었다**(grep) — 고객이 어느 창에서 막히는지 몰랐다.
//
// ── ★고객의 것을 보내지 않는다★ ─────────────────────────────────────────────
// 대기 항목이 선을 그어 두었다 — 「종목명·금액 같은 것을 이벤트에 담지 마라.
// 화면 이름과 동작 종류면 충분하다」. 그래서 **남길 것을 미리 정해 둔 목록**으로
// 거른다. 목록에 없으면 `other` 다 — 새 창이 생겨도 모르는 것이 새어 나가지 않는다.

/** 남겨도 되는 PC 화면·창 이름. ★여기 없으면 `other`★ */
export const TRACKED_SCREENS: readonly string[] = [
  // 화면
  'login', 'main',
  // 창(= PC 의 «이동»)
  'strategy', 'payment', 'backtest', 'instance-add',
]

/** 목록에 없는 곳. 「모르는 데 갔다」는 사실만 남긴다. */
export const OTHER_SCREEN = 'other'

const TRACKED = new Set(TRACKED_SCREENS)

/**
 * 화면·창 이름 → 서버에 남길 이름.
 * 값처럼 보이는 것(숫자·쿼리)은 애초에 받지 않지만, 혹시 섞여 와도 버린다.
 */
export function trackScreenName(name: string | null | undefined): string {
  const raw = String(name ?? '').trim()
  if (!raw) return OTHER_SCREEN
  const clean = raw.split('?')[0].split('#')[0].replace(/^\/+|\/+$/g, '')
  if (!clean || /^\d+$/.test(clean)) return OTHER_SCREEN
  return TRACKED.has(clean) ? clean : OTHER_SCREEN
}

/**
 * 서버에 보낼 `path`.
 *
 * ★`/pc/` 로 시작한다★ 폰은 `/app/`, 홈페이지는 그냥 경로다 — 어드민 「상위 페이지」
 * 한 표에서 셋이 섞이면 어느 제품의 숫자인지 알 수 없다.
 */
export function trackPath(name: string | null | undefined): string {
  return `/pc/${trackScreenName(name)}`
}

/**
 * 보내도 되는 이벤트 — 백엔드 `VALID_EVENTS` 와 같은 집합에서 고른다.
 * ★`custom` 은 «서버가 모르는 것을 접는» 자리라 우리가 먼저 보내지 않는다★
 */
export const TRACK_EVENTS = ['pageview', 'app_open', 'signup_start'] as const
export type TrackEvent = (typeof TRACK_EVENTS)[number]

export function isTrackEvent(v: string): v is TrackEvent {
  return (TRACK_EVENTS as readonly string[]).includes(v)
}
