import { describe, it, expect } from 'vitest'
import {
  GLOBAL_QUOTE_EXCHANGES,
  exchangeTryOrder,
  exchangeDisplayName,
} from './quoteExchange'

describe('GLOBAL_QUOTE_EXCHANGES', () => {
  // 종목 목록이 'Binance'·'Binance Futures' 라고 적혀 있으므로 바이낸스가 먼저다.
  // 그쪽이 응답하면 라벨과 값이 저절로 일치한다.
  it('바이낸스를 먼저 시도한다', () => {
    expect(GLOBAL_QUOTE_EXCHANGES[0]).toBe('binance')
  })
  it('후보가 하나뿐이면 폴백이 없다 — 둘 이상이어야 한다', () => {
    expect(GLOBAL_QUOTE_EXCHANGES.length).toBeGreaterThan(1)
    expect(GLOBAL_QUOTE_EXCHANGES).toContain('okx')
  })
})

describe('exchangeTryOrder', () => {
  it('아는 것이 없으면 정해진 순서 그대로다', () => {
    expect(exchangeTryOrder(null)).toEqual(['binance', 'okx'])
    expect(exchangeTryOrder(undefined)).toEqual(['binance', 'okx'])
  })

  // 바이낸스가 500 인 동안 매 틱마다 죽은 쪽부터 두드리면 갱신이 그만큼 밀린다.
  it('직전에 값을 준 거래소를 앞으로 당긴다', () => {
    expect(exchangeTryOrder('okx')).toEqual(['okx', 'binance'])
  })

  it('앞으로 당겨도 나머지 후보를 잃지 않는다', () => {
    for (const ex of GLOBAL_QUOTE_EXCHANGES) {
      const order = exchangeTryOrder(ex)
      expect(order.length).toBe(GLOBAL_QUOTE_EXCHANGES.length)
      expect(new Set(order)).toEqual(new Set(GLOBAL_QUOTE_EXCHANGES))
    }
  })

  it('후보에 없는 거래소를 우선으로 주면 무시한다 — 없는 곳을 두드리지 않는다', () => {
    expect(exchangeTryOrder('coinbase')).toEqual(['binance', 'okx'])
    expect(exchangeTryOrder('')).toEqual(['binance', 'okx'])
  })
})

describe('exchangeDisplayName', () => {
  it('아는 거래소는 표기를 맞춰 준다', () => {
    expect(exchangeDisplayName('binance')).toBe('Binance')
    expect(exchangeDisplayName('okx')).toBe('OKX')
    expect(exchangeDisplayName('BINANCE')).toBe('Binance')
    expect(exchangeDisplayName(' okx ')).toBe('OKX')
  })

  it('ccxt 의 binanceusdm 도 바이낸스다', () => {
    expect(exchangeDisplayName('binanceusdm')).toBe('Binance')
  })

  // 모르는 id 를 지어내지 않는다 — 백엔드가 준 문자열을 그대로 보여 준다.
  it('모르는 거래소는 받은 문자열을 그대로 쓴다', () => {
    expect(exchangeDisplayName('gateio')).toBe('Gateio')
  })

  it('값이 없으면 null 이다 — 모르면 화면이 거래소를 말하지 않는다', () => {
    expect(exchangeDisplayName(null)).toBeNull()
    expect(exchangeDisplayName(undefined)).toBeNull()
    expect(exchangeDisplayName('')).toBeNull()
    expect(exchangeDisplayName('   ')).toBeNull()
  })
})
