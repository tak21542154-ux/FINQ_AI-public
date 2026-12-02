import { describe, it, expect } from 'vitest'
import { coinHeldQty, coinSellableQty } from './coinHeldQty'
import { ccxtBase } from '../api/coinmarket'

describe('ccxtBase — 종목코드에서 기초자산 심볼만', () => {
  it('마켓마다 다른 모양을 같은 심볼로 읽는다', () => {
    expect(ccxtBase('KRW-BTC')).toBe('BTC')
    expect(ccxtBase('BTCUSDT')).toBe('BTC')
    expect(ccxtBase('BTC/USDT')).toBe('BTC')
    expect(ccxtBase('BTC/USDT:USDT')).toBe('BTC')
    expect(ccxtBase('btc')).toBe('BTC')
    expect(ccxtBase('  eth  ')).toBe('ETH')
  })

  it('빈 값·꼬리만 있는 코드는 null', () => {
    expect(ccxtBase('')).toBeNull()
    expect(ccxtBase('   ')).toBeNull()
    expect(ccxtBase('USDT')).toBeNull()
    expect(ccxtBase('KRW')).toBeNull()
  })
})

describe('coinHeldQty — 이 종목을 얼마나 들고 있나', () => {
  const rows = [
    { currency: 'BTC', balance: 0.5 },
    { currency: 'ETH', balance: 3 },
  ]

  it('국내 코드(KRW-BTC)와 글로벌 코드(BTCUSDT)가 같은 행을 찾는다', () => {
    expect(coinHeldQty(rows, 'KRW-BTC')).toBe(0.5)
    expect(coinHeldQty(rows, 'BTCUSDT')).toBe(0.5)
    expect(coinHeldQty(rows, 'BTC/USDT:USDT')).toBe(0.5)
  })

  it('★못 받았다(null)와 안 들고 있다(0)를 가른다★', () => {
    expect(coinHeldQty(null, 'KRW-BTC')).toBeNull()
    expect(coinHeldQty(undefined, 'KRW-BTC')).toBeNull()
    expect(coinHeldQty([], 'KRW-BTC')).toBe(0)
    expect(coinHeldQty(rows, 'KRW-DOGE')).toBe(0)
  })

  it('종목을 모르면 null — 아무 코인이나 집지 않는다', () => {
    expect(coinHeldQty(rows, null)).toBeNull()
    expect(coinHeldQty(rows, '')).toBeNull()
  })

  it('대소문자·공백이 섞인 잔고 행도 읽는다', () => {
    expect(coinHeldQty([{ currency: ' btc ', balance: 1.25 }], 'KRW-BTC')).toBe(1.25)
  })

  it('음수·NaN 수량은 세지 않는다 (가짜 보유 금지)', () => {
    expect(coinHeldQty([{ currency: 'BTC', balance: -1 }], 'KRW-BTC')).toBe(0)
    expect(coinHeldQty([{ currency: 'BTC', balance: NaN }], 'KRW-BTC')).toBe(0)
  })
})

describe('coinSellableQty — 지금 주문에 넣을 수 있는 수량', () => {
  it('묶인 수량을 뺀 값을 준다', () => {
    expect(coinSellableQty([{ currency: 'BTC', balance: 0.5, available: 0.2 }], 'KRW-BTC')).toBe(0.2)
  })

  it('전부 묶였으면 0 이다 — 그건 사실이지 "모른다" 가 아니다', () => {
    expect(coinSellableQty([{ currency: 'BTC', balance: 0.5, available: 0 }], 'KRW-BTC')).toBe(0)
  })

  it('★거래소가 안 줬으면 null 이다 — 0 으로 넘겨짚지 않는다★', () => {
    expect(coinSellableQty([{ currency: 'BTC', balance: 0.5 }], 'KRW-BTC')).toBeNull()
  })

  it('그 코인 행이 아예 없으면 null 이다(여기서 말할 것이 없다)', () => {
    expect(coinSellableQty([{ currency: 'ETH', balance: 3, available: 3 }], 'KRW-BTC')).toBeNull()
  })

  it('holdings 를 못 받았으면 null 이다', () => {
    expect(coinSellableQty(null, 'KRW-BTC')).toBeNull()
    expect(coinSellableQty(undefined, 'KRW-BTC')).toBeNull()
  })

  it('한 행이라도 못 세면 그 코인 전체를 모르는 것으로 둔다', () => {
    const rows = [
      { currency: 'BTC', balance: 0.3, available: 0.1 },
      { currency: 'BTC', balance: 0.2 },
    ]
    expect(coinSellableQty(rows, 'KRW-BTC')).toBeNull()
  })

  it('종목코드 모양이 달라도 같은 기초자산으로 센다', () => {
    const rows = [{ currency: 'BTC', balance: 0.5, available: 0.2 }]
    expect(coinSellableQty(rows, 'BTCUSDT')).toBe(0.2)
    expect(coinSellableQty(rows, 'BTC/USDT:USDT')).toBe(0.2)
  })

  it('숫자가 아닌 값은 못 센 것으로 본다', () => {
    const rows = [{ currency: 'BTC', balance: 0.5, available: NaN }]
    expect(coinSellableQty(rows, 'KRW-BTC')).toBeNull()
  })
})
