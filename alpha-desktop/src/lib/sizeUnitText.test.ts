import { describe, it, expect } from 'vitest'
import { sizeUnitText } from './sizeUnitText'

describe('sizeUnitText', () => {
  it("해외주식은 'usdt' 필드값이라도 USD 로 말한다 (등록 화면과 같은 표기)", () => {
    expect(sizeUnitText('usdt', 'us_stock')).toBe('USD($)')
  })

  it('글로벌 현물·선물은 그대로 USDT', () => {
    expect(sizeUnitText('usdt', 'spot')).toBe('USDT')
    expect(sizeUnitText('usdt', 'futures')).toBe('USDT')
    expect(sizeUnitText('usdt')).toBe('USDT')
  })

  it('나머지 타입은 종전 표기 그대로', () => {
    expect(sizeUnitText('krw', 'stock')).toBe('원')
    expect(sizeUnitText('krw', 'crypto')).toBe('원')
    expect(sizeUnitText('shares', 'kr_futures')).toBe('계약')
    expect(sizeUnitText('percent_balance', 'stock')).toBe('% (잔고 비율)')
  })

  it('모르는 타입에는 단위를 지어내지 않는다', () => {
    expect(sizeUnitText(undefined)).toBe('')
    expect(sizeUnitText('gold_bar', 'us_stock')).toBe('')
  })
})
