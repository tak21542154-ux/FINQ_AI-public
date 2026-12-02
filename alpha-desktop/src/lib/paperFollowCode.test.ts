import { describe, it, expect } from 'vitest'
import { paperFollowCode } from './paperFollowCode'

describe('paperFollowCode — 모의 주문창은 메인 화면 종목만 주문한다', () => {
  it('자산군 꼴에 맞으면 그 종목', () => {
    expect(paperFollowCode('kr_stock', '005930')).toBe('005930')
    expect(paperFollowCode('crypto', 'KRW-BTC')).toBe('KRW-BTC')
    expect(paperFollowCode('us_stock', 'aapl')).toBe('AAPL')
    expect(paperFollowCode('spot', 'BTC/USDT')).toBe('BTC/USDT')
    expect(paperFollowCode('futures', 'BTCUSDT')).toBe('BTC/USDT')
    expect(paperFollowCode('spot', 'ETH-USDT')).toBe('ETH/USDT')
  })
  it('꼴이 안 맞으면 빈 문자열 — 다른 종목을 지어내지 않는다', () => {
    expect(paperFollowCode('crypto', '005930')).toBe('')
    expect(paperFollowCode('kr_stock', 'KRW-BTC')).toBe('')
    expect(paperFollowCode('spot', 'KRW-BTC')).toBe('')
    expect(paperFollowCode('crypto', null)).toBe('')
  })
})
