import { describe, it, expect } from 'vitest'
import { stockSearchSource } from './stockSearchMarket'

describe('stockSearchSource — 상단 종목 검색이 어느 시장에 묻는가 (조각 ㋿¹⁴⁸)', () => {
  it('해외주식 인스턴스는 미국에 묻는다 — 종전에는 국내(kr_stock)로 물어 AAPL 이 안 나왔다', () => {
    expect(stockSearchSource('us_stock').market).toBe('us_stock')
  })

  it('해외주식에는 KRX 번들 95종목을 섞지 않는다 — 못 사는 국내 종목이 뜬다', () => {
    expect(stockSearchSource('us_stock').useBundle).toBe(false)
  })

  it('해외주식에서 거래소를 모르면 아무 말도 안 한다 — KRX 라고 붙이면 거짓이다(§178)', () => {
    expect(stockSearchSource('us_stock').exchangeFallback).toBe('')
  })

  it('해외주식에서는 6자리 숫자를 KRX 코드로 곧장 시도하지 않는다', () => {
    expect(stockSearchSource('us_stock').allowsSixDigitCode).toBe(false)
  })

  it('해외주식 부제는 KRX 가 아니다', () => {
    expect(stockSearchSource('us_stock').venueLabel).toBe('해외주식 · 미국')
  })

  // ★여기부터는 «안 바뀌는 것» 을 못박는다★ 종전 화면이 한 글자도 달라지면 안 된다.
  it('국내주식은 종전 그대로다 — 국내에 묻고, 번들을 섞고, KRX 를 붙인다', () => {
    const s = stockSearchSource('stock')
    expect(s.market).toBe('kr_stock')
    expect(s.useBundle).toBe(true)
    expect(s.exchangeFallback).toBe('KRX')
    expect(s.venueLabel).toBe('KRX · KOSPI')
    expect(s.allowsSixDigitCode).toBe(true)
  })

  it('인스턴스가 없으면(자산군 미상) 국내 — 종전 기본값 그대로다', () => {
    expect(stockSearchSource(undefined)).toEqual(stockSearchSource('stock'))
  })

  it('국내선물옵션(kr_futures)도 종전 그대로 국내에 묻는다 — 백엔드가 그 값을 안 받는다(422)', () => {
    expect(stockSearchSource('kr_futures')).toEqual(stockSearchSource('stock'))
  })

  it('코인 갈래가 잘못 들어와도 국내를 돌려준다 — 이 함수 때문에 코인 화면이 바뀌지 않게', () => {
    for (const ac of ['crypto', 'spot', 'futures']) {
      expect(stockSearchSource(ac)).toEqual(stockSearchSource('stock'))
    }
  })
})
