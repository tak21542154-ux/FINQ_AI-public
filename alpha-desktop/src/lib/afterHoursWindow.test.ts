import { describe, it, expect } from 'vitest'
import {
  AFTER_HOURS_DEFAULT,
  afterHoursWindowToday,
  isWithinAfterHours,
} from './afterHoursWindow'

/**
 * ★무엇을 지키는가★ 상태바 「시간외」 배지가 **열려 있지 않은 창**에 서지 않는 것.
 *
 * 고치기 전 `StatusBar.getKstMarketState()` 는 16:00~18:00 을 못박고 있었고,
 * 수능일(2026-11-19 · 2027-11-18)에는 그 창이 **17:00~18:00** 이다 — 정규장은
 * 16:30 에 닫히므로 **16:30~17:00 에는 어느 장도 열려 있지 않다.** 그 30분에
 * 「시간외」 를 읽은 고객은 주문을 넣고 접수되기를 기다렸다.
 */

const CSAT = { open: '17:00', close: '18:00', reason: '수능' }
const m = (h: number, mi = 0) => h * 60 + mi

describe('afterHoursWindowToday — 평소 창', () => {
  it('평소 창은 16:00~18:00 이다', () => {
    expect(AFTER_HOURS_DEFAULT).toEqual({ openMin: m(16), closeMin: m(18) })
  })

  it.each([
    ['null', null],
    ['undefined', undefined],
  ])('서버가 %s 을 주면(=평소와 같은 날) 평소 창이다', (_n, field) => {
    expect(afterHoursWindowToday(field as null)).toEqual(AFTER_HOURS_DEFAULT)
  })
})

describe('afterHoursWindowToday — 그 날만 다른 창', () => {
  it('수능일 창을 그대로 쓴다', () => {
    expect(afterHoursWindowToday(CSAT)).toEqual({ openMin: m(17), closeMin: m(18) })
  })

  it('한 자리 시(9:30)도 읽는다', () => {
    expect(afterHoursWindowToday({ open: '9:30', close: '10:00', reason: '시험' }))
      .toEqual({ openMin: m(9, 30), closeMin: m(10) })
  })
})

describe('afterHoursWindowToday — 모르면 평소 창이다(§178)', () => {
  it.each([
    ['개시만 있다', { open: '17:00', reason: '수능' }],
    ['마감만 있다', { close: '18:00', reason: '수능' }],
    ['사유가 없다', { open: '17:00', close: '18:00' }],
    ['사유가 빈 글자다', { open: '17:00', close: '18:00', reason: '   ' }],
    ['사유가 null 이다', { open: '17:00', close: '18:00', reason: null }],
    ['꼴이 다르다', { open: '17시', close: '18:00', reason: '수능' }],
    ['초까지 왔다', { open: '17:00:00', close: '18:00', reason: '수능' }],
    ['시가 범위 밖이다', { open: '25:00', close: '26:00', reason: '수능' }],
    ['분이 범위 밖이다', { open: '17:70', close: '18:00', reason: '수능' }],
    ['창이 뒤집혔다', { open: '18:00', close: '17:00', reason: '수능' }],
    ['창이 한 점이다', { open: '17:00', close: '17:00', reason: '수능' }],
    ['빈 객체다', {}],
  ])('%s → 평소 창으로 되돌린다', (_n, field) => {
    expect(afterHoursWindowToday(field as never)).toEqual(AFTER_HOURS_DEFAULT)
  })

  it('★창을 잘라 내는 쪽으로 기울지 않는다★ 되돌아가는 값은 언제나 평소 창이다', () => {
    // 모르는 회에 '창이 없다' 로 답하면 실제로 접수되는 시간외 주문을 없앤다.
    const win = afterHoursWindowToday({ open: 'x', close: 'y', reason: 'z' })
    expect(isWithinAfterHours(m(17), win)).toBe(true)
  })
})

describe('isWithinAfterHours — 수능일 16:30~17:00 에 「시간외」가 서지 않는다', () => {
  const csat = afterHoursWindowToday(CSAT)

  it.each([m(16, 30), m(16, 31), m(16, 45), m(16, 59)])(
    '수능일 %i분(16:30~17:00)은 시간외가 아니다 — 종전에는 「시간외」 였다',
    (nowMin) => {
      expect(isWithinAfterHours(nowMin, csat)).toBe(false)
      // 그 30분이 바로 종전의 거짓이다 — 평소 창으로는 참이 된다.
      expect(isWithinAfterHours(nowMin, AFTER_HOURS_DEFAULT)).toBe(true)
    },
  )

  it.each([m(17), m(17, 30), m(18)])('수능일 %i분(17:00~18:00)은 시간외다', (nowMin) => {
    expect(isWithinAfterHours(nowMin, csat)).toBe(true)
  })

  it('18:00 을 넘으면 수능일에도 시간외가 아니다 — 마감은 18:00 그대로다', () => {
    expect(isWithinAfterHours(m(18, 1), csat)).toBe(false)
  })
})

describe('isWithinAfterHours — 평소 날의 경계는 종전 그대로다', () => {
  it.each([
    [m(15, 59), false],
    [m(16), true],
    [m(18), true],
    [m(18, 1), false],
  ])('%i분 → %s', (nowMin, expected) => {
    expect(isWithinAfterHours(nowMin, AFTER_HOURS_DEFAULT)).toBe(expected)
  })
})
