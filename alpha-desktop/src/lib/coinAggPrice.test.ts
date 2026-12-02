import { describe, it, expect } from 'vitest'
import {
  isAggregated, aggBuyPrice, aggCurrentPrice, aggMark, aggNote, type AggPriceInput,
} from './coinAggPrice'

const h = (balance: number, avg_buy_price: number, current_price: number): AggPriceInput =>
  ({ balance, avg_buy_price, current_price })

describe('coinAggPrice — 합산 행의 단가', () => {
  it('보유가 한 건뿐이면 종전 화면과 같은 값이다(대표값 == 가중평균)', () => {
    const one = [h(0.5, 90_000_000, 100_000_000)]
    expect(aggBuyPrice(one)).toBe(90_000_000)
    expect(aggCurrentPrice(one)).toBe(100_000_000)
    expect(isAggregated(one)).toBe(false)
    expect(aggMark(one)).toBeNull()
  })

  it('두 거래소에 나눠 들면 수량가중 평균이다 — 큰 건의 값이 아니다', () => {
    // 업비트 1개 @100, 빗썸 3개 @200 → (100 + 600) / 4 = 175
    const two = [h(1, 100, 100), h(3, 200, 200)]
    expect(aggBuyPrice(two)).toBe(175)
    expect(aggCurrentPrice(two)).toBe(175)
    expect(isAggregated(two)).toBe(true)
    expect(aggMark(two)).toBe('†')
  })

  it('전부 시세 평가면 평가금액 ÷ 보유 수량 = 현재가 가 맞아떨어진다', () => {
    const two = [h(1, 90, 100), h(3, 180, 200)]
    const qty = 1 + 3
    const evalKrw = 1 * 100 + 3 * 200
    expect(aggCurrentPrice(two)).toBeCloseTo(evalKrw / qty, 10)
  })

  it('시세를 못 가져온 건(현재가 0)은 평균에 섞지 않는다', () => {
    const mixed = [h(1, 100, 100), h(3, 200, 0)]
    expect(aggCurrentPrice(mixed)).toBe(100)   // 0 을 섞으면 25 로 내려앉는다
    expect(aggBuyPrice(mixed)).toBe(175)       // 매수가는 둘 다 있으므로 가중평균
  })

  it('가중할 건이 하나도 없으면 null 이다 — 화면은 `—`', () => {
    expect(aggCurrentPrice([h(1, 100, 0)])).toBeNull()
    expect(aggBuyPrice([h(1, 0, 100)])).toBeNull()
    expect(aggBuyPrice([])).toBeNull()
  })

  it('수량 0 인 건은 합친 곳으로 세지 않는다', () => {
    expect(isAggregated([h(1, 100, 100), h(0, 200, 200)])).toBe(false)
  })

  it('표식이 하나도 없으면 각주를 만들지 않는다', () => {
    expect(aggNote(false)).toBeNull()
    expect(aggNote(true)).toContain('수량가중 평균')
  })
})
