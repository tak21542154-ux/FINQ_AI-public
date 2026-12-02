import { describe, it, expect } from 'vitest'
import { fillAssetClass } from './fillAssetClass'

describe('fillAssetClass — 서버 값이 우선', () => {
  it('라우트가 준 asset_class 를 그대로 쓴다', () => {
    expect(fillAssetClass('futures', '005930')).toBe('futures')
    expect(fillAssetClass('kr_options', 'KRW-BTC')).toBe('kr_options')
    expect(fillAssetClass('US_STOCK', 'AAPL')).toBe('us_stock')
  })

  it('아는 값이 아니면 서버 값을 믿지 않고 심볼로 내려간다', () => {
    expect(fillAssetClass('bogus', '005930')).toBe('stock')
    expect(fillAssetClass('', 'KRW-BTC')).toBe('crypto')
  })
})

describe('fillAssetClass — 구 백엔드(asset_class 없음) 심볼 판정', () => {
  it('6자리 숫자는 국내주식', () => {
    expect(fillAssetClass(undefined, '005930')).toBe('stock')
    expect(fillAssetClass(null, '000660')).toBe('stock')
  })

  it('원화마켓 코인은 crypto — 업비트/ccxt 두 표기 모두', () => {
    expect(fillAssetClass(undefined, 'KRW-BTC')).toBe('crypto')
    expect(fillAssetClass(undefined, 'BTC/KRW')).toBe('crypto')
  })

  it('USDT 마켓은 spot — 현물·무기한은 표기가 같아 가르지 않는다', () => {
    expect(fillAssetClass(undefined, 'BTCUSDT')).toBe('spot')
    expect(fillAssetClass(undefined, 'BTC/USDT')).toBe('spot')
    expect(fillAssetClass(undefined, 'BTC/USDT:USDT')).toBe('spot')
  })

  it('★모르면 null★ 미국 티커와 국내 선물코드는 구분할 근거가 없다', () => {
    expect(fillAssetClass(undefined, 'AAPL')).toBeNull()
    expect(fillAssetClass(undefined, '101W9000')).toBeNull()
    expect(fillAssetClass(undefined, '')).toBeNull()
    expect(fillAssetClass(undefined, undefined)).toBeNull()
  })
})
