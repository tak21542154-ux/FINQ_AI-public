/**
 * 장후 **시간외단일가** 창 — 상태바 「시간외」 배지가 어느 구간에서 서는가.
 *
 * ★왜 생겼나 — 이 창을 아는 곳이 화면뿐이었다★ 정규장은 백엔드가 판정해
 * 내려주지만(`GET /api/market/session`) 시간외단일가는 서버 모델에 없어서,
 * `StatusBar.getKstMarketState()` 가 **16:00~18:00 을 제 코드에 못박고** 있었다.
 * 그래서 **수능일(2026-11-19 · 2027-11-18)** 에 거짓이 30분 생겼다 ::
 *   · 그 날 정규장은 1시간 순연해 **16:30** 에 닫힌다.
 *   · 그런데 시간외단일가는 **개시만** 밀려 **17:00** 에 열린다(마감 18:00 그대로 ·
 *     출처 세 곳은 `services/market_holidays._KR_SPECIAL_AFTER` 에 적혀 있다).
 *   ⟹ **16:30~17:00 에는 어느 장도 열려 있지 않은데** 상태바는 「시간외」 를
 *     붉게 적었다. 그 배지를 읽은 고객은 주문을 넣고 접수되기를 기다린다.
 *
 * ★달력을 이 파일에 베끼지 않는다★ 휴장일·특례 시간표의 진실원본은 백엔드
 * `services/market_holidays` 하나다(`marketSessionBadge.ts` 머리말이 같은 말을
 * 적어 두었다 — 두 벌이 되면 해가 바뀔 때 한쪽만 낡는다). 그래서 이 파일이
 * 갖는 것은 **평소 창 하나**이고, 그 날만 다른 창은 서버가 말해 준다
 * (`MarketSessionResponse.after_hours_today` · `Venue.hours_today` 와 같은 꼴).
 *
 * ★모르면 평소 창이다(§178)★ 서버 값이 없거나·꼴이 다르거나·반쪽이면 평소
 * 16:00~18:00 을 그대로 쓴다. 모른다고 창을 잘라 내면 **실제로 접수되는**
 * 시간외 주문을 고객이 잃는다 — 그 손해가 반대쪽보다 크다.
 */

/** 평소 장후 시간외단일가 — 16:00~18:00 KST. */
export const AFTER_HOURS_DEFAULT: AfterHoursWindow = { openMin: 16 * 60, closeMin: 18 * 60 }

/** 분 단위 창(자정 기준). 상태바가 KST 시·분을 그대로 분으로 환산해 비교한다. */
export interface AfterHoursWindow {
  openMin: number
  closeMin: number
}

/** 서버가 내려주는 「그 날만 다른 창」. 평소와 같으면 서버가 `null` 을 준다. */
export interface AfterHoursTodayField {
  open?: string | null
  close?: string | null
  reason?: string | null
}

/** "HH:MM" → 자정부터의 분. 꼴이 다르면 `null` — 지어내지 않는다. */
function hhmmToMinutes(v: string | null | undefined): number | null {
  if (typeof v !== 'string') return null
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim())
  if (!m) return null
  const h = parseInt(m[1], 10)
  const min = parseInt(m[2], 10)
  if (!(h >= 0 && h <= 23) || !(min >= 0 && min <= 59)) return null
  return h * 60 + min
}

/**
 * 오늘 쓸 시간외단일가 창. 서버가 「그 날만 다르다」고 말한 회에만 그 창을 쓴다.
 *
 * ★사유(`reason`)까지 있어야 믿는다★ 반쪽짜리 값(개시만·마감만·사유 없음)으로
 * 창을 옮기면 근거 없이 구간을 바꾸는 셈이다 — 그런 회는 평소 창으로 되돌린다.
 * ★뒤집힌 창은 받지 않는다★ `open >= close` 면 창이 아니다.
 */
export function afterHoursWindowToday(
  field: AfterHoursTodayField | null | undefined,
): AfterHoursWindow {
  if (!field) return AFTER_HOURS_DEFAULT
  const openMin = hhmmToMinutes(field.open)
  const closeMin = hhmmToMinutes(field.close)
  const reason = typeof field.reason === 'string' ? field.reason.trim() : ''
  if (openMin === null || closeMin === null || !reason) return AFTER_HOURS_DEFAULT
  if (openMin >= closeMin) return AFTER_HOURS_DEFAULT
  return { openMin, closeMin }
}

/** 지금(KST 분)이 그 창 안인가. 경계는 **종전 그대로 양끝 포함**이다. */
export function isWithinAfterHours(nowMin: number, win: AfterHoursWindow): boolean {
  return nowMin >= win.openMin && nowMin <= win.closeMin
}
