import { describe, expect, it } from 'vitest'
import {
  cellPriceFromTicker, globalCellMarket, globalCellName, globalGridExchangeLabel,
} from './globalOrderbookCell'
import { toCcxtSymbol, expectedMarketType } from '../api/coinmarket'

/**
 * 멀티호가 글로벌(USDT) 셀 — **받을 수 있는 호가를 못 받던 일**을 지운 조각(백로그 ㊶).
 *
 * 예전 `MultiOrderbook.tsx` 는 `mode==='coin_global'` 이면 조회를 아예 하지 않고
 * "호가 depth 는 브리지/거래소 연결 시 표시" 라고 적었다. 그 라우트는 `1b3f0ac0`
 * 이후 있다(`fetchGlobalOrderbookResult`) — 즉 화면이 **사실이 아닌 말**을 했다.
 *
 * 여기서 못 박는 것은 '무엇을 묻는가' 다. 시장을 잘못 짚으면 현물 라벨 아래
 * 무기한 선물의 매도벽이 그려진다.
 */
describe('globalCellMarket — 인스턴스가 최우선, 없으면 코드 모양', () => {
  it('선물 인스턴스는 선물이다', () => {
    expect(globalCellMarket('futures', 'BTCUSDT')).toBe('futures')
  })
  it('현물 인스턴스는 현물이다 — 콜론 없는 코드와 같이 와도', () => {
    expect(globalCellMarket('spot', 'BTCUSDT')).toBe('spot')
  })
  it('★현물 인스턴스면 코드에 콜론이 있어도 현물이다★ 고객이 붙인 것이 기준이다', () => {
    expect(globalCellMarket('spot', 'BTC/USDT:USDT')).toBe('spot')
  })
  it('인스턴스를 모르면 콜론만 근거다 — 무기한 형식이면 선물', () => {
    expect(globalCellMarket(undefined, 'BTC/USDT:USDT')).toBe('futures')
  })
  it('인스턴스를 모르고 콜론도 없으면 현물이다', () => {
    expect(globalCellMarket(undefined, 'BTCUSDT')).toBe('spot')
    expect(globalCellMarket('stock', 'ETH/USDT')).toBe('spot')
  })
})

describe('심볼로 이어지면 백엔드가 읽을 시장이 실제로 갈린다', () => {
  it('선물 셀은 콜론이 붙은 심볼을 만든다', () => {
    const sym = toCcxtSymbol('BTCUSDT', globalCellMarket('futures', 'BTCUSDT'))!
    expect(sym).toBe('BTC/USDT:USDT')
    expect(expectedMarketType(sym)).toBe('future')
  })
  it('★현물 셀은 콜론이 없어야 한다★ 붙으면 무기한 선물 호가가 온다', () => {
    const sym = toCcxtSymbol('BTCUSDT', globalCellMarket('spot', 'BTCUSDT'))!
    expect(sym).toBe('BTC/USDT')
    expect(expectedMarketType(sym)).toBe('spot')
  })
})

describe('globalCellName — 어느 거래소의 호가인지 셀이 적는다', () => {
  it('심볼과 거래소를 함께 적는다 — 국내 코인 셀과 같은 규칙', () => {
    expect(globalCellName('BTC/USDT', 'Binance')).toBe('BTC/USDT · Binance')
    expect(globalCellName('BTC/USDT:USDT', 'OKX')).toBe('BTC/USDT:USDT · OKX')
  })
  it('★거래소를 모르면 심볼만 적는다★ 지어내지 않는다', () => {
    expect(globalCellName('BTC/USDT', null)).toBe('BTC/USDT')
    expect(globalCellName('BTC/USDT', '  ')).toBe('BTC/USDT')
  })
})

/**
 * 호가가 실패해도 **현재가는 살릴 수 있는가**(백로그 조각 ㊿).
 *
 * 예전 셀은 호가가 실패하면 `price: 0` 이라 헤더 현재가가 `-` 였다. 시세는 별도
 * 라우트로 살아 있는데도 그랬다 — 있는 값을 없다고 말한 것이다(§178).
 * 여기서 못 박는 것은 **무엇을 값으로 치는가**와 **출처가 갈릴 때 밝히는가** 다.
 */
describe('cellPriceFromTicker — 값이 아닌 것을 값으로 치지 않는다', () => {
  it('시세가 아예 없으면 null 이다 — 빈 상태와 사유가 그대로 간다', () => {
    expect(cellPriceFromTicker(null, 'binance')).toBeNull()
    expect(cellPriceFromTicker(undefined, 'binance')).toBeNull()
  })
  it('★last 가 0 이면 값이 아니다★ 0 을 현재가로 그리면 거짓이다', () => {
    expect(cellPriceFromTicker({ ticker: { last: 0 }, exchange: 'binance' }, 'binance')).toBeNull()
  })
  it('last 가 없거나 NaN·음수면 값이 아니다', () => {
    expect(cellPriceFromTicker({ ticker: {}, exchange: 'binance' }, 'binance')).toBeNull()
    expect(cellPriceFromTicker({ ticker: { last: NaN }, exchange: 'binance' }, 'binance')).toBeNull()
    expect(cellPriceFromTicker({ ticker: { last: -1 }, exchange: 'binance' }, 'binance')).toBeNull()
  })
  it('같은 거래소가 준 값이면 출처를 두 번 말하지 않는다(헤더가 이미 적는다)', () => {
    expect(cellPriceFromTicker({ ticker: { last: 80184.65 }, exchange: 'binance' }, 'binance'))
      .toEqual({ price: 80184.65, fromLabel: null })
  })
  it('★binance 와 binanceusdm 은 같은 거래소다★ id 가 달라도 표기가 같으면 안 밝힌다', () => {
    expect(cellPriceFromTicker({ ticker: { last: 80153.6 }, exchange: 'binanceusdm' }, 'binance'))
      .toEqual({ price: 80153.6, fromLabel: null })
  })
  it('★다른 거래소가 준 값이면 어디 값인지 밝힌다★ 헤더의 거래소와 갈리기 때문이다', () => {
    expect(cellPriceFromTicker({ ticker: { last: 80200 }, exchange: 'okx' }, 'binance'))
      .toEqual({ price: 80200, fromLabel: 'OKX' })
  })
  it('응답이 거래소를 안 밝혔으면 물어본 곳으로 본다 — 지어내지 않는다', () => {
    expect(cellPriceFromTicker({ ticker: { last: 80200 } }, 'binance'))
      .toEqual({ price: 80200, fromLabel: null })
  })
})

/**
 * 거래소를 **셀마다가 아니라 패널 상단에 한 번** 적어도 되는 때(백로그 조각 ㋵‴).
 *
 * 여기서 못 박는 것은 '언제 옮겨도 거짓이 아닌가' 다. 상단에 거래소 하나를 적어 놓고
 * 그리드에 주식·국내코인 셀이 섞여 있으면, 고객은 **그 셀들까지 그 거래소 호가로**
 * 읽는다(§178). 인스턴스가 없을 때 `resolveMode` 가 코드 모양으로 갈리므로 실제로
 * 섞일 수 있다 — 그래서 '전부 글로벌' 을 조건으로 둔다.
 */
describe('globalGridExchangeLabel — 거래소를 상단으로 옮겨도 되는 때', () => {
  it('보이는 셀이 전부 글로벌이면 거래소 이름을 준다 — 셀은 심볼만 적으면 된다', () => {
    expect(globalGridExchangeLabel(['coin_global', 'coin_global'], 'Binance')).toBe('Binance')
    expect(globalGridExchangeLabel(Array(8).fill('coin_global'), 'OKX')).toBe('OKX')
  })
  it('★한 칸이라도 섞이면 적지 않는다★ 주식·국내코인 셀이 그 거래소로 읽힌다', () => {
    expect(globalGridExchangeLabel(['coin_global', 'stock'], 'Binance')).toBeNull()
    expect(globalGridExchangeLabel(['coin_global', 'coin_kr'], 'Binance')).toBeNull()
    expect(globalGridExchangeLabel(['stock'], 'Binance')).toBeNull()
  })
  it('★거래소를 모르면 적지 않는다★ 지어내지 않는다 — globalCellName 과 같은 규칙', () => {
    expect(globalGridExchangeLabel(['coin_global'], null)).toBeNull()
    expect(globalGridExchangeLabel(['coin_global'], '  ')).toBeNull()
  })
  it('보이는 셀이 없으면 적을 대상이 없다', () => {
    expect(globalGridExchangeLabel([], 'Binance')).toBeNull()
  })
})
