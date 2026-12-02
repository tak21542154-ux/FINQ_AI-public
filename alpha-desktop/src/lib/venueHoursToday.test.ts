// @vitest-environment node
// ↑ 순수 함수뿐이다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
/**
 * ★그 날만 다른 시간표를 ⟪서버가 말할 때만⟫ 적는다★
 * (2026-10-09 · BACKLOG `ᵈʳᵛ-ʰʳˢᵗᵈʸ` ㊀ᵇ — PC 몫)
 *
 * 수능일(2026-11-19) KRX 는 10:00~16:30 인데 PC 화면은 평소 표(09:00~15:30)를
 * 적었다. 그 수를 읽은 고객은 **실제로 열려 있는 한 시간(15:30~16:30)** 을 안 쓴다.
 * 여기서 못박는 것은 ⑴ 서버가 세 칸을 다 줄 때만 바꾼다 ⑵ 평소 수를 지우지 않는다
 * ⑶ 반쪽짜리 시간표는 평소 표를 그대로 둔다(§178) 셋이다.
 *
 * ★문장은 폰과 한 글자도 다르지 않다★ 그 맞댐은 `scripts/check_qty_text_parity.py`
 * 의 「그 날 시간표 판정·문장」 쌍이 본다 — 여기서는 **값**을 본다.
 */
import { describe, it, expect } from 'vitest'
import { venueHoursTodayView } from './venueHoursToday'

const NORMAL = { open_time: '09:00', close_time: '15:30' }

describe('venueHoursTodayView — 평소와 같은 날은 0픽셀(§178)', () => {
  it('hours_today 가 없으면 평소 표를 그대로 두고 한 줄도 안 적는다', () => {
    expect(venueHoursTodayView(NORMAL)).toEqual({
      openValue: '09:00', closeValue: '15:30', note: null, dayClosedNote: null,
    })
  })

  it('hours_today 가 null 이어도 같다 — 서버가 「평소와 같다」 고 말한 회다', () => {
    expect(venueHoursTodayView({ ...NORMAL, hours_today: null }).note).toBeNull()
  })

  it.each([
    ['개장이 빈 값', { open: '', close: '16:30', reason: '수능' }],
    ['폐장이 빈 값', { open: '10:00', close: '', reason: '수능' }],
    ['사유가 빈 값', { open: '10:00', close: '16:30', reason: '' }],
    ['개장이 null', { open: null, close: '16:30', reason: '수능' }],
    ['수가 아닌 값', { open: 10 as unknown as string, close: '16:30', reason: '수능' }],
  ])('반쪽짜리 시간표(%s)는 평소 표를 그대로 둔다 — 평소 표보다 나쁘다', (_l, hours_today) => {
    const r = venueHoursTodayView({ ...NORMAL, hours_today })
    expect(r).toEqual({ openValue: '09:00', closeValue: '15:30', note: null, dayClosedNote: null })
  })
})

describe('venueHoursTodayView — 그 날만 다른 날', () => {
  it('수능일 KRX — 두 값을 바꾸고 ⟪평소⟫ 까지 함께 말한다', () => {
    expect(venueHoursTodayView({
      ...NORMAL, hours_today: { open: '10:00', close: '16:30', reason: '수능' },
    })).toEqual({
      openValue: '10:00',
      closeValue: '16:30',
      note: '오늘은 수능이라 10:00~16:30만 주문이 접수됩니다. (평소 09:00~15:30)',
      dayClosedNote: null,
    })
  })

  it('수능일 NXT·SOR — 프리마켓이 없어 08:00~10:00 두 시간이 사라진다', () => {
    expect(venueHoursTodayView({
      open_time: '08:00', close_time: '20:00',
      hours_today: { open: '10:00', close: '20:00', reason: '수능' },
    }).note).toBe('오늘은 수능이라 10:00~20:00만 주문이 접수됩니다. (평소 08:00~20:00)')
  })

  it('평소 표가 비어 온 회에는 ⟪(평소 …)⟫ 괄호를 안 붙인다 — 없는 수를 짓지 않는다', () => {
    expect(venueHoursTodayView({
      hours_today: { open: '10:00', close: '16:30', reason: '수능' },
    }).note).toBe('오늘은 수능이라 10:00~16:30만 주문이 접수됩니다.')
  })

  it('사유는 ★서버가 준 말 그대로★ 다 — 화면이 짓지 않는다', () => {
    expect(venueHoursTodayView({
      ...NORMAL, hours_today: { open: '10:00', close: '16:30', reason: '임시 단축' },
    }).note).toContain('오늘은 임시 단축이라')
  })

  it('앞뒤 공백은 떼고 본다', () => {
    expect(venueHoursTodayView({
      open_time: ' 09:00 ', close_time: ' 15:30 ',
      hours_today: { open: ' 10:00 ', close: ' 16:30 ', reason: ' 수능 ' },
    }).note).toBe('오늘은 수능이라 10:00~16:30만 주문이 접수됩니다. (평소 09:00~15:30)')
  })
})

// ── 하루 내내 휴장인 날 (`dayClosedNote` · 2026-10-09 · BACKLOG `ᵈʳᵛ-ʰʳˢᵗᵈʸ` ㊁) ──
describe('venueHoursTodayView — 평일인데 하루 내내 휴장인 날', () => {
  it('서버가 사유를 주면 ⟪한 건도 접수되지 않는다⟫ 를 말한다', () => {
    const r = venueHoursTodayView({ ...NORMAL, day_closed_reason: '한글날' })
    expect(r.dayClosedNote).toBe('오늘은 한글날이라 휴장입니다 — 주문이 접수되지 않습니다.')
    // ★두 칸은 다른 사건이다★ 시간표가 옮겨진 것이 아니라 하루가 없다 —
    //   「개장」·「폐장」 은 평소 표 그대로 두고 `note` 는 0글자다.
    expect(r.note).toBeNull()
    expect(r.openValue).toBe('09:00')
    expect(r.closeValue).toBe('15:30')
  })

  it.each([
    ['추석 연휴'], ['설날'], ['연말 폐장일'], ['지방선거일'],
  ])('사유는 서버가 준 말 그대로다(%s) — 화면이 짓지 않는다', (reason) => {
    expect(venueHoursTodayView({ ...NORMAL, day_closed_reason: reason }).dayClosedNote)
      .toBe(`오늘은 ${reason}이라 휴장입니다 — 주문이 접수되지 않습니다.`)
  })

  it.each([
    ['칸이 없다(구버전 서버)', undefined],
    ['평소 영업일·주말(서버가 null)', null],
    ['빈 글자', ''],
    ['공백뿐', '   '],
    ['글자가 아니다', 7 as unknown as string],
  ])('모르는 회(%s)는 0픽셀이다(§178)', (_l, day_closed_reason) => {
    expect(venueHoursTodayView({ ...NORMAL, day_closed_reason }).dayClosedNote).toBeNull()
  })

  it('수능일처럼 시간표가 옮겨진 날에도 이 칸은 섞이지 않는다', () => {
    const r = venueHoursTodayView({
      ...NORMAL, hours_today: { open: '10:00', close: '16:30', reason: '수능' },
    })
    expect(r.dayClosedNote).toBeNull()
    expect(r.note).toContain('10:00~16:30만 주문이 접수됩니다')
  })
})
