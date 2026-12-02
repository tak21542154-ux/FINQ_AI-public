import { describe, it, expect } from 'vitest'
import { stockQtyShort, stockQtyExact } from './orderQtyText'

describe('stockQtyShort — 호가 잔량 칸의 주식수 축약 (조각 ㋸⁗³ᵐ⁸ᵖ²)', () => {
  it('1만 미만은 원값 그대로 — 여기서 줄이면 잃는 것만 있다', () => {
    expect(stockQtyShort(12)).toBe('12')
    expect(stockQtyShort(9_999)).toBe('9,999')
  })

  it('1만 이상은 만 단위로 줄인다 — 9자가 6자 아래로 내려간다', () => {
    expect(stockQtyShort(10_000)).toBe('1만')
    expect(stockQtyShort(128_540)).toBe('12.8만')
    expect(stockQtyShort(1_234_567)).toBe('123만')
    expect(stockQtyShort(12_345_678)).toBe('1,234만')
    expect(stockQtyShort(99_999_999)).toBe('9,999만')
  })

  it('1억 이상은 억 단위', () => {
    expect(stockQtyShort(100_000_000)).toBe('1억')
    expect(stockQtyShort(123_456_789)).toBe('1.2억')
  })

  it('★반올림하지 않는다★ 축약이 원값보다 큰 잔량을 말하면 안 된다', () => {
    expect(stockQtyShort(19_999)).toBe('1.9만')        // 2만 이 아니다
    expect(stockQtyShort(12_349_999)).toBe('1,234만')  // 1,235만 이 아니다
    expect(stockQtyShort(199_999_999)).toBe('1.9억')   // 2억 이 아니다
  })

  it('값을 못 받았으면 0 으로 위장하지 않는다', () => {
    expect(stockQtyShort(Number.NaN)).toBe('—')
    expect(stockQtyShort(Number.POSITIVE_INFINITY)).toBe('—')
  })
})

describe('stockQtyExact — hover 원값', () => {
  it('축약이 버린 자릿수를 여기서 읽는다', () => {
    expect(stockQtyExact(1_234_567)).toBe('1,234,567')
    expect(stockQtyExact(12)).toBe('12')
  })

  it('표시값과 같은 판정 — 화면이 `—` 인데 hover 만 값을 말하지 않는다', () => {
    expect(stockQtyExact(Number.NaN)).toBe('—')
    expect(stockQtyShort(Number.NaN)).toBe('—')
  })
})
