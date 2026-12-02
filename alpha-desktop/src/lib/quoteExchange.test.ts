import { describe, expect, it } from 'vitest'
import { GLOBAL_QUOTE_EXCHANGES, exchangeTryOrder, exchangeDisplayName } from './quoteExchange'

/**
 * 글로벌 코인 시세를 **어느 거래소에서 받는가** — PC 사본.
 *
 * ★왜 이 파일이 생겼나(2026-08-28 운영 실측)★ `exchange=binance` 는
 * `BTC/USDT`·`BTC/USDT:USDT`·`SOL/USDT:USDT` 셋 다 HTTP 500 이고 같은 시각
 * `exchange=okx` 는 셋 다 200(source `public`)이다. PC 는 `exchangeIdFor` 의
 * 기본값이 `binance` 하나뿐이라 글로벌 코인 시세가 통째로 빈 상태였다.
 *
 * 여기서 못박는 것은 두 가지다 — ① 죽은 거래소를 매 폴링마다 먼저 두드리지 않는다
 * ② 모르는 거래소 이름을 지어내지 않는다.
 */

describe('exchangeTryOrder — 살아 있는 거래소를 앞으로 당긴다', () => {
  it('기억이 없으면 후보 표 순서 그대로다 (바이낸스가 먼저 — 목록 라벨과 일치한다)', () => {
    expect(exchangeTryOrder(null)).toEqual(['binance', 'okx'])
    expect(exchangeTryOrder(undefined)).toEqual(['binance', 'okx'])
  })
  it('직전에 값을 준 거래소가 맨 앞에 온다', () => {
    expect(exchangeTryOrder('okx')).toEqual(['okx', 'binance'])
  })
  it('★나머지 후보를 버리지 않는다★ 그 거래소가 살아나면 되돌아가야 한다', () => {
    expect(exchangeTryOrder('okx')).toContain('binance')
  })
  it('모르는 거래소를 기억하고 있어도 후보 표를 흔들지 않는다', () => {
    expect(exchangeTryOrder('tapbit')).toEqual(['binance', 'okx'])
  })
  it('후보 표는 백엔드가 받는 ccxt 거래소 id 그대로다', () => {
    expect([...GLOBAL_QUOTE_EXCHANGES]).toEqual(['binance', 'okx'])
  })
})

describe('exchangeDisplayName — 모르면 지어내지 않는다', () => {
  it('아는 id 는 사람이 읽는 이름으로 적는다', () => {
    expect(exchangeDisplayName('okx')).toBe('OKX')
    expect(exchangeDisplayName('binance')).toBe('Binance')
    expect(exchangeDisplayName('binanceusdm')).toBe('Binance')
  })
  it('대소문자·공백이 섞여도 같은 이름이다', () => {
    expect(exchangeDisplayName(' OKX ')).toBe('OKX')
  })
  it('모르는 id 는 백엔드가 준 문자열을 그대로 보여 준다', () => {
    expect(exchangeDisplayName('tapbit')).toBe('Tapbit')
  })
  it('★빈 값이면 null — 화면이 거래소 칸을 아예 그리지 않는다★', () => {
    expect(exchangeDisplayName(null)).toBeNull()
    expect(exchangeDisplayName(undefined)).toBeNull()
    expect(exchangeDisplayName('   ')).toBeNull()
  })
})
