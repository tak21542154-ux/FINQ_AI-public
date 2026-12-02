import { describe, it, expect } from 'vitest'
import { krExchangeFor, krExchangeLabel, resolveKrExchange, KR_EXCHANGE_LABEL } from './coinmarket'

// 멀티호가·호가창이 '어느 거래소의 호가인지' 를 같은 이름으로 적는지 못 박는다.
// 두 화면이 이름을 따로 갖고 있으면 같은 거래소에 다른 이름이 붙는다.

describe('krExchangeFor — 아는 국내 거래소만 통과시킨다', () => {
  it.each([
    ['upbit', 'upbit'],
    ['bithumb', 'bithumb'],
    ['coinone', 'coinone'],
    ['UPBIT', 'upbit'],
    ['Bithumb', 'bithumb'],
  ])('%s → %s', (broker, expected) => {
    expect(krExchangeFor(broker)).toBe(expected)
  })

  it('모르는 값·빈 값은 업비트로 떨어진다(기존 동작 — 바꾸지 않았다)', () => {
    for (const b of [undefined, '', 'binance', 'kis', 'ls']) {
      expect(krExchangeFor(b)).toBe('upbit')
    }
  })
})

describe('krExchangeLabel — 거래소 이름을 지어내지 않는다', () => {
  it('세 거래소는 한글 이름을 낸다', () => {
    expect(krExchangeLabel('upbit')).toBe('업비트')
    expect(krExchangeLabel('bithumb')).toBe('빗썸')
    expect(krExchangeLabel('coinone')).toBe('코인원')
  })

  it('대소문자를 가리지 않는다', () => {
    expect(krExchangeLabel('BITHUMB')).toBe('빗썸')
  })

  it('모르는 거래소는 받은 값을 그대로 낸다(없는 한글 이름을 만들지 않는다)', () => {
    expect(krExchangeLabel('binance')).toBe('binance')
  })

  it('빈 값은 기본 거래소(upbit)를 가리킨다 — krExchangeFor 와 같은 기본값이다', () => {
    expect(krExchangeLabel('')).toBe('upbit')
    expect(krExchangeLabel(undefined)).toBe('upbit')
  })

  it('표는 krExchangeFor 가 통과시키는 세 값을 모두 덮는다', () => {
    for (const b of ['upbit', 'bithumb', 'coinone']) {
      expect(KR_EXCHANGE_LABEL[krExchangeFor(b)]).toBeTruthy()
    }
  })
})

// 미니 캔들차트(조건검색·투자대시보드)가 활성 인스턴스 거래소를 따르는지 못 박는다.
// 예전엔 prop 기본값이 'upbit' 라 빗썸·코인원 고객도 업비트 캔들을 봤다.
describe('resolveKrExchange — 명시가 없으면 활성 인스턴스 거래소를 따른다', () => {
  it('명시하지 않으면 인스턴스 거래소', () => {
    expect(resolveKrExchange(undefined, 'bithumb')).toBe('bithumb')
    expect(resolveKrExchange(undefined, 'coinone')).toBe('coinone')
    expect(resolveKrExchange(undefined, 'upbit')).toBe('upbit')
  })

  it('빈 문자열·공백은 명시로 치지 않는다', () => {
    expect(resolveKrExchange('', 'bithumb')).toBe('bithumb')
    expect(resolveKrExchange('   ', 'coinone')).toBe('coinone')
  })

  it('명시한 거래소가 인스턴스보다 우선한다', () => {
    expect(resolveKrExchange('coinone', 'bithumb')).toBe('coinone')
  })

  it('둘 다 모르면 업비트 — 지어내지 않고 기존 동작을 지킨다', () => {
    expect(resolveKrExchange(undefined, undefined)).toBe('upbit')
    expect(resolveKrExchange(undefined, 'kis')).toBe('upbit')
  })

  it('모르는 값을 명시해도 인스턴스 거래소를 버리지 않는다', () => {
    expect(resolveKrExchange('binance', 'bithumb')).toBe('bithumb')
    expect(resolveKrExchange('binance', undefined)).toBe('upbit')
  })
})
