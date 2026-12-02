import { describe, it, expect } from 'vitest'
import { paperMarketFromInstance } from './paperMarketFromInstance'

describe('paperMarketFromInstance — ★실전 주문창과 같은 판정을 모의투자도 쓴다★', () => {
  it('5자산군은 그대로 대응한다', () => {
    expect(paperMarketFromInstance('stock')).toBe('kr_stock')
    expect(paperMarketFromInstance('us_stock')).toBe('us_stock')
    expect(paperMarketFromInstance('crypto')).toBe('crypto')
    expect(paperMarketFromInstance('spot')).toBe('spot')
    expect(paperMarketFromInstance('futures')).toBe('futures')
  })

  it('국내 선물옵션은 모의투자 상품이 없다 — null(지어내지 않는다)', () => {
    expect(paperMarketFromInstance('kr_futures')).toBeNull()
    expect(paperMarketFromInstance('kr_options')).toBeNull()
  })

  it('인스턴스가 없거나 모르는 값이면 null — 직전 선택을 그대로 둔다', () => {
    expect(paperMarketFromInstance(null)).toBeNull()
    expect(paperMarketFromInstance(undefined)).toBeNull()
    expect(paperMarketFromInstance('unknown_future_asset_class')).toBeNull()
  })
})
