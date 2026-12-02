/**
 * `batchOrderLimitNote` — 이미지 배치 등록이 ⟪N개가 다 안 나간다⟫ 를 미리 말하는가.
 *
 * 수는 지어내지 않는다 — 체험판 한도는 `app/middleware/order_validator.DEFAULT_LIMITS`
 * (`trial`: 종목당 500,000 · 일일 1,000,000)이고, 1회 투입 기본값 500,000 은
 * `ImageProposeModal` 이 실제로 싣는 수다.
 */
import { describe, it, expect } from 'vitest'
import {
  batchOrderLimitNote,
  batchDailyOrderLimitNote,
  type BatchOrderLimitInput,
} from './batchOrderLimitNote'

const TRIAL: BatchOrderLimitInput = {
  count: 20,
  perTierAmount: 500_000,
  sizeType: 'krw',
  perStockLimit: 500_000,
  dailyLimit: 1_000_000,
  usedTodayKrw: 0,
  isMock: false,
}

describe('batchOrderLimitNote — 종목당 주문 한도', () => {
  it('1회 투입금이 한도를 넘으면 N개가 모두 막힌다고 적는다', () => {
    const note = batchOrderLimitNote({ ...TRIAL, perTierAmount: 700_000 })
    expect(note).toContain('700,000원')
    expect(note).toContain('500,000원')
    expect(note).toContain('20개 종목이 모두')
    expect(note).toContain('종목당 주문 한도 초과')
  })

  it('한도와 같으면 침묵한다 — 엔진이 막는 식은 `>` 다', () => {
    expect(batchOrderLimitNote(TRIAL)).toBeNull()
  })

  it('모의계좌·모의인지 모름·원이 아닌 단위·한도 없음은 전부 0픽셀이다', () => {
    expect(batchOrderLimitNote({ ...TRIAL, perTierAmount: 700_000, isMock: true })).toBeNull()
    expect(batchOrderLimitNote({ ...TRIAL, perTierAmount: 700_000, isMock: null })).toBeNull()
    expect(batchOrderLimitNote({ ...TRIAL, perTierAmount: 7, sizeType: 'shares' })).toBeNull()
    expect(batchOrderLimitNote({ ...TRIAL, perTierAmount: 700_000, perStockLimit: null })).toBeNull()
    expect(batchOrderLimitNote({ ...TRIAL, perTierAmount: 700_000, count: 0 })).toBeNull()
  })
})

describe('batchDailyOrderLimitNote — 일일 매수 한도', () => {
  it('체험판 기본값: 20개를 등록해도 2개분만 들어간다', () => {
    const note = batchDailyOrderLimitNote(TRIAL)
    expect(note).toContain('500,000원 × 20개 종목')
    expect(note).toContain('10,000,000원')   // 0 + 500,000 × 20
    expect(note).toContain('1,000,000원')    // 일일 한도
    expect(note).toContain('2개 종목분만 전송되고 나머지 18개')
    expect(note).toContain('일일 매수 한도 초과')
    expect(note).toContain('오늘 아직 매수에 쓴 금액이 없지만')
  })

  it('오늘 이미 쓴 금액을 받으면 그 수에서 센다', () => {
    const note = batchDailyOrderLimitNote({ ...TRIAL, count: 3, usedTodayKrw: 800_000 })
    expect(note).toContain('오늘 이미 매수에 800,000원을 썼으므로')
    expect(note).toContain('0개 종목분만 전송되고 나머지 3개')
  })

  it('못 쟀으면 ⟪바닥⟫ 에서 말한다 — 0 과 섞지 않는다', () => {
    const note = batchDailyOrderLimitNote({ ...TRIAL, usedTodayKrw: null })
    expect(note).toContain('오늘 다른 주문이 0원이어도')
  })

  it('N개가 전부 한도 안이면 침묵한다', () => {
    expect(batchDailyOrderLimitNote({ ...TRIAL, count: 2 })).toBeNull()
  })

  it('종목당에서 먼저 막히는 배치는 침묵한다 — 같은 돈을 두 번 탓하지 않는다', () => {
    expect(batchDailyOrderLimitNote({ ...TRIAL, perTierAmount: 700_000 })).toBeNull()
  })

  it('한도 두 칸 중 하나라도 없으면 0픽셀이다', () => {
    expect(batchDailyOrderLimitNote({ ...TRIAL, dailyLimit: null })).toBeNull()
    expect(batchDailyOrderLimitNote({ ...TRIAL, perStockLimit: null })).toBeNull()
  })

  it('1차만 센 사실을 숨기지 않는다', () => {
    expect(batchDailyOrderLimitNote(TRIAL)).toContain('각 종목 1차 기준')
  })
})
