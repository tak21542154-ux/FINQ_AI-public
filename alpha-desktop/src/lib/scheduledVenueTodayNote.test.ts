// @vitest-environment node
/**
 * 예약 전략 카드의 「거래소 … 평일 08:00~20:00 접수」 **아래 한 줄**.
 * (2026-10-09 · BACKLOG `ᵈʳᵛ-ʰʳˢᵗᵈʸ` ㊀ᵇ — PC 몫 · 폰 몫은 `7dee4a831`)
 *
 * ★모르면 한 글자도 안 적는다(§178)★ 아래 다섯 갈래가 모두 0픽셀이다 —
 * 국내주식이 아닌 전략 · 구버전 서버(필드 자체가 없다) · 표에 없는 venue
 * (시간표를 모른다) · `GET /api/venues` 를 아직 못 받았다 · 그 venue 줄이 응답에 없다.
 */
import { describe, it, expect } from 'vitest'
import { scheduledVenueTodayNote } from './scheduledVenue'

/** 수능일(2026-11-19) 의 `GET /api/venues` `venues[]` — 서버 값 그대로의 꼴. */
const CSAT_ROWS = [
  { id: 'krx', open_time: '09:00', close_time: '15:30', hours_today: { open: '10:00', close: '16:30', reason: '수능' } },
  { id: 'nxt', open_time: '08:00', close_time: '20:00', hours_today: { open: '10:00', close: '20:00', reason: '수능' } },
  { id: 'auto', open_time: '08:00', close_time: '20:00', hours_today: { open: '10:00', close: '20:00', reason: '수능' } },
]
/** 평범한 영업일 — 서버가 세 줄 모두 `hours_today: null` 을 준다. */
const NORMAL_ROWS = CSAT_ROWS.map((r) => ({ ...r, hours_today: null }))

describe('scheduledVenueTodayNote — 그 날만 다른 날에만 선다', () => {
  it('수능일 KRX 전략 — 열려 있는 한 시간(15:30~16:30)을 말한다', () => {
    expect(scheduledVenueTodayNote('stock', 'krx', CSAT_ROWS))
      .toBe('오늘은 수능이라 10:00~16:30만 주문이 접수됩니다. (평소 09:00~15:30)')
  })

  it('venue 가 null·빈 값이면 auto 다 — 엔진과 같은 규칙', () => {
    const want = '오늘은 수능이라 10:00~20:00만 주문이 접수됩니다. (평소 08:00~20:00)'
    expect(scheduledVenueTodayNote('stock', null, CSAT_ROWS)).toBe(want)
    expect(scheduledVenueTodayNote('stock', '  ', CSAT_ROWS)).toBe(want)
    expect(scheduledVenueTodayNote('stock', 'auto', CSAT_ROWS)).toBe(want)
  })

  it('평범한 영업일은 0픽셀이다', () => {
    expect(scheduledVenueTodayNote('stock', 'krx', NORMAL_ROWS)).toBeNull()
  })
})

describe('scheduledVenueTodayNote — 모르는 회는 0픽셀(§178)', () => {
  it('국내주식이 아니면 안 적는다 — 없는 장을 열어 주는 셈이다', () => {
    for (const ac of ['crypto', 'us_stock', 'futures', undefined]) {
      expect(scheduledVenueTodayNote(ac, 'krx', CSAT_ROWS)).toBeNull()
    }
  })

  it('구버전 서버(venue 칸 자체가 없다)는 안 적는다', () => {
    expect(scheduledVenueTodayNote('stock', undefined, CSAT_ROWS)).toBeNull()
  })

  it('표에 없는 venue — 적을 평소 표가 0글자라 안 적는다', () => {
    const rows = [...CSAT_ROWS, { id: 'zzz', hours_today: { open: '10:00', close: '16:30', reason: '수능' } }]
    expect(scheduledVenueTodayNote('stock', 'zzz', rows)).toBeNull()
  })

  it('아직 못 받았다(null·undefined)면 안 적는다', () => {
    expect(scheduledVenueTodayNote('stock', 'krx', null)).toBeNull()
    expect(scheduledVenueTodayNote('stock', 'krx', undefined)).toBeNull()
  })

  it('그 venue 줄이 응답에 없으면 이름을 지어내지 않는다', () => {
    expect(scheduledVenueTodayNote('stock', 'krx', CSAT_ROWS.filter((r) => r.id !== 'krx'))).toBeNull()
  })

  it('반쪽짜리 시간표는 안 적는다 — 평소 표를 그대로 둔다', () => {
    const rows = [{ id: 'krx', open_time: '09:00', close_time: '15:30', hours_today: { open: '10:00', close: '', reason: '수능' } }]
    expect(scheduledVenueTodayNote('stock', 'krx', rows)).toBeNull()
  })
})

// ── 하루 내내 휴장인 날 (2026-10-09 · BACKLOG `ᵈʳᵛ-ʰʳˢᵗᵈʸ` ㊁) ────────────────
//
// ★고객이 겪던 일★ 한글날에 전략 카드는 「거래소 … 평일 08:00~20:00 접수 · 증시
// 휴장일 제외」 와 「감시중」 만 적었다 — ⟪오늘이 그 휴장일⟫ 이라는 말이 0글자라,
// 엔진이 하루 내내 주문을 0건 내는 것을 고객이 고장으로 읽었다.

/** 한글날(2026-10-09) 의 `GET /api/venues` `venues[]` — 서버 값 그대로의 꼴. */
const HOLIDAY_ROWS = NORMAL_ROWS.map((r) => ({ ...r, day_closed_reason: '한글날' }))

describe('scheduledVenueTodayNote — 하루 내내 휴장인 날', () => {
  it('휴장일에는 ⟪주문이 접수되지 않는다⟫ 를 말한다', () => {
    const want = '오늘은 한글날이라 휴장입니다 — 주문이 접수되지 않습니다.'
    expect(scheduledVenueTodayNote('stock', 'krx', HOLIDAY_ROWS)).toBe(want)
    expect(scheduledVenueTodayNote('stock', 'nxt', HOLIDAY_ROWS)).toBe(want)
    expect(scheduledVenueTodayNote('stock', null, HOLIDAY_ROWS)).toBe(want)
  })

  it('휴장이 ⟪그 날 시간표⟫ 보다 앞선다 — 하루가 없으면 창을 말할 것이 없다', () => {
    const rows = CSAT_ROWS.map((r) => ({ ...r, day_closed_reason: '임시공휴일' }))
    expect(scheduledVenueTodayNote('stock', 'krx', rows))
      .toBe('오늘은 임시공휴일이라 휴장입니다 — 주문이 접수되지 않습니다.')
  })

  it('평범한 영업일은 종전 그대로 0픽셀이다', () => {
    expect(scheduledVenueTodayNote('stock', 'krx', NORMAL_ROWS)).toBeNull()
  })

  it('국내주식이 아닌 전략은 휴장일에도 0픽셀이다 — KRX 달력과 무관하다', () => {
    for (const ac of ['crypto', 'us_stock', 'futures']) {
      expect(scheduledVenueTodayNote(ac, 'krx', HOLIDAY_ROWS)).toBeNull()
    }
  })

  it('아직 못 받았거나 그 줄이 없으면 안 적는다', () => {
    expect(scheduledVenueTodayNote('stock', 'krx', null)).toBeNull()
    expect(scheduledVenueTodayNote('stock', 'krx', HOLIDAY_ROWS.filter((r) => r.id !== 'krx'))).toBeNull()
  })
})
