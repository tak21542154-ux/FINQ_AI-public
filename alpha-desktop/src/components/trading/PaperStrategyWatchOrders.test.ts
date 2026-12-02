import { describe, expect, it } from 'vitest'
import { exitTargetPrice } from './PaperStrategyWatchOrders'

describe('exitTargetPrice — 감시 주문의 익절·손절가', () => {
  it('진입가 × (1 + %/100)', () => {
    expect(exitTargetPrice(100_000, 3)).toBeCloseTo(103_000)
    expect(exitTargetPrice(100_000, -10)).toBeCloseTo(90_000)
  })
  it('진입가를 모르면 가격을 지어내지 않는다', () => {
    expect(exitTargetPrice(0, 3)).toBeNull()
    expect(exitTargetPrice(null, 3)).toBeNull()
    expect(exitTargetPrice(undefined, -5)).toBeNull()
  })
  it('비율이 없으면 null', () => {
    expect(exitTargetPrice(100_000, 0)).toBeNull()
    expect(exitTargetPrice(100_000, Number.NaN)).toBeNull()
  })
})
