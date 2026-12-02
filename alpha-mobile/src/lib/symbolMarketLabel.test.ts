import { describe, it, expect } from 'vitest'
import {
  CRYPTO_KR_MARKET,
  GLOBAL_PERP_MARKET,
  GLOBAL_SPOT_MARKET,
  globalMarketLabel,
} from './symbolMarketLabel'
import { GLOBAL_QUOTE_EXCHANGES, exchangeDisplayName } from './quoteExchange'
import { CRYPTO_SPOT, CRYPTO_FUTURES, CRYPTO_KR, KR_STOCKS, searchSymbols } from '../data/symbols'

describe('globalMarketLabel', () => {
  it('코인 세 갈래가 모두 라벨을 받는다', () => {
    expect(globalMarketLabel('spot')).toBe(GLOBAL_SPOT_MARKET)
    expect(globalMarketLabel('futures')).toBe(GLOBAL_PERP_MARKET)
    expect(globalMarketLabel('crypto')).toBe(CRYPTO_KR_MARKET)
  })

  it('상장 시장이 하나로 정해진 갈래는 건드리지 않는다 — null', () => {
    expect(globalMarketLabel('stock')).toBeNull()
    expect(globalMarketLabel('us_stock')).toBeNull()
  })

  it('세 라벨의 글자가 서로 다르다 — 목록에서 갈래가 구별된다', () => {
    expect(new Set([GLOBAL_SPOT_MARKET, GLOBAL_PERP_MARKET, CRYPTO_KR_MARKET]).size).toBe(3)
  })
})

describe('글로벌 코인 종목표는 거래소를 지목하지 않는다', () => {
  // ★이 테스트가 이 조각의 자물쇠다★ 어느 거래소가 값을 줄지는 시세를 받는
  // 순간에야 정해진다(`quoteExchange.ts`). 목록이 후보 거래소 중 하나를 이름으로
  // 적으면 다시 §178 거짓이 된다.
  const globalItems = [...CRYPTO_SPOT, ...CRYPTO_FUTURES]

  it('종목이 하나도 빠짐없이 시장 라벨을 갖는다', () => {
    expect(globalItems.length).toBeGreaterThan(0)
    for (const s of globalItems) {
      expect(s.market).toBe(globalMarketLabel(s.assetClass))
    }
  })

  it('후보 거래소 이름이 라벨에 한 글자도 없다', () => {
    const names = GLOBAL_QUOTE_EXCHANGES.map((e) => exchangeDisplayName(e) ?? e)
    expect(names).toContain('Binance')
    for (const s of globalItems) {
      for (const n of names) {
        expect((s.market ?? '').toLowerCase()).not.toContain(n.toLowerCase())
      }
    }
  })

  it('상장 시장이 하나뿐인 갈래는 예전 그대로다', () => {
    expect(KR_STOCKS.some((s) => s.market === 'KOSPI')).toBe(true)
  })
})

describe('국내 코인 종목표도 거래소를 지목하지 않는다 (조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵇ)', () => {
  // ★이 테스트가 이 조각의 자물쇠다★ 국내 코인도 조각 ᵇ⁵ 이후로는 고객이 고른
  // 거래소를 두드린다(`cryptoKrVenue.ts`). 목록이 셋 중 하나를 이름으로 적으면
  // 빗썸·코인원 고객에게 다시 §178 거짓이 된다.
  const KR_VENUE_NAMES = ['upbit', '업비트', 'bithumb', '빗썸', 'coinone', '코인원']

  it('종목이 하나도 빠짐없이 시장 라벨을 갖는다', () => {
    expect(CRYPTO_KR.length).toBeGreaterThan(0)
    for (const s of CRYPTO_KR) {
      expect(s.market).toBe(CRYPTO_KR_MARKET)
    }
  })

  it('국내 거래소 이름이 라벨에 한 글자도 없다', () => {
    for (const s of CRYPTO_KR) {
      for (const n of KR_VENUE_NAMES) {
        expect((s.market ?? '').toLowerCase()).not.toContain(n)
      }
    }
  })
})

describe('searchSymbols — 시장으로도 찾는다', () => {
  it('"무기한" 은 무기한 종목만 부른다', () => {
    const r = searchSymbols('무기한')
    expect(r.length).toBe(CRYPTO_FUTURES.length)
    expect(r.every((s) => s.assetClass === 'futures')).toBe(true)
  })

  it('"현물" 은 현물 종목만 부른다', () => {
    const r = searchSymbols('현물')
    expect(r.length).toBeGreaterThan(0)
    expect(r.every((s) => s.assetClass === 'spot')).toBe(true)
  })

  it('"kospi" 는 대소문자를 가리지 않고 국내주식을 부른다', () => {
    const r = searchSymbols('KOSPI')
    expect(r.length).toBeGreaterThan(0)
    expect(r.every((s) => s.market === 'KOSPI')).toBe(true)
  })

  it('"원화" 는 코인 KR 을 부른다', () => {
    const r = searchSymbols('원화')
    expect(r.length).toBe(CRYPTO_KR.length)
    expect(r.every((s) => s.assetClass === 'crypto')).toBe(true)
  })

  it('"upbit" 으로는 더 이상 코인 KR 이 불리지 않는다 — 거래소는 그때 정해진다', () => {
    expect(searchSymbols('upbit')).toEqual([])
    expect(searchSymbols('업비트')).toEqual([])
  })

  it('종목명·코드·섹터 검색은 예전 그대로다', () => {
    expect(searchSymbols('삼성전자').some((s) => s.code === '005930')).toBe(true)
    expect(searchSymbols('005930').some((s) => s.code === '005930')).toBe(true)
    expect(searchSymbols('반도체').every((s) => s.sector === '반도체')).toBe(true)
  })

  it('빈 검색어는 전체를 그대로 준다', () => {
    expect(searchSymbols('').length).toBe(searchSymbols(' ').length)
  })

  it('자산군 탭과 함께 쓰면 탭이 먼저 좁힌다', () => {
    expect(searchSymbols('무기한', 'spot')).toEqual([])
  })
})
