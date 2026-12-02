import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  expectedMarketType, marketTypeAgrees,
  fetchFuturesTicker, fetchFuturesCandles, fetchGlobalOrderbook,
} from './coinmarket'

/**
 * 글로벌 코인 시세 — **응답이 읽은 시장**과 화면이 적는 시장이 같은지 못박는다.
 *
 * ★왜 이 파일이 생겼나(2026-08-28 실측)★
 * 화면은 자기가 보낸 심볼로 '현물/선물' 라벨을 정한다. 그런데 `9d619f88` 이전의
 * 백엔드는 현물 심볼(`BTC/USDT`)을 물어도 **무기한 선물 값**을 돌려줬다
 * (현물 last 80,184.65 vs 선물 80,153.6 · 24h 거래대금 1.29B vs 13.19B).
 * 그 서버가 오늘 운영에 떠 있다(같은 날 `market_type` 없는 응답을 직접 확인).
 * 그대로 두면 고객은 선물 값을 현물 값이라 믿고 지정가를 정한다(§178).
 *
 * ★같이 못박는 것 — 무기한 선물 경로는 하나도 막히면 안 된다★
 * 옛 서버는 `market_type` 을 안 싣지만 그 서버가 주던 것이 곧 선물이다.
 * 여기서 같이 버리면 지금 잘 뜨는 선물 시세가 통째로 사라진다.
 */

let originalFetch: typeof globalThis.fetch

beforeEach(() => { originalFetch = globalThis.fetch })
afterEach(() => { globalThis.fetch = originalFetch; vi.restoreAllMocks() })

function jsonFetch(body: unknown, status = 200) {
  return vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status })))
}

describe('expectedMarketType — 백엔드 market_type_for 와 같은 규칙', () => {
  it('콜론이 없으면 현물이다', () => {
    expect(expectedMarketType('BTC/USDT')).toBe('spot')
    expect(expectedMarketType('PEPE/USDT')).toBe('spot')
  })
  it('콜론이 있으면 무기한 선물이다', () => {
    expect(expectedMarketType('BTC/USDT:USDT')).toBe('future')
  })
})

describe('marketTypeAgrees — 없는 필드를 어떻게 읽는가', () => {
  it('현물을 물었는데 선물을 읽었다고 하면 어긋난다', () => {
    expect(marketTypeAgrees('BTC/USDT', 'future')).toBe(false)
  })
  it('현물을 물었고 현물을 읽었다고 하면 맞다', () => {
    expect(marketTypeAgrees('BTC/USDT', 'spot')).toBe(true)
  })
  it('★현물인데 필드가 없으면(옛 서버) 믿지 않는다★', () => {
    expect(marketTypeAgrees('BTC/USDT', undefined)).toBe(false)
    expect(marketTypeAgrees('BTC/USDT', null)).toBe(false)
    expect(marketTypeAgrees('BTC/USDT', '')).toBe(false)
  })
  it('★선물인데 필드가 없으면(옛 서버) 그대로 쓴다 — 되던 것을 막지 않는다★', () => {
    expect(marketTypeAgrees('BTC/USDT:USDT', undefined)).toBe(true)
  })
  it('선물을 물었는데 현물을 읽었다고 하면 어긋난다', () => {
    expect(marketTypeAgrees('BTC/USDT:USDT', 'spot')).toBe(false)
  })
})

describe('fetchFuturesTicker', () => {
  it('현물 요청에 선물 티커가 오면 값을 쓰지 않는다', async () => {
    globalThis.fetch = jsonFetch({
      source: 'public', market_type: 'future', ticker: { last: 80153.6 },
    }) as unknown as typeof fetch
    expect(await fetchFuturesTicker('BTC/USDT', 'binance')).toBeNull()
  })
  it('현물 요청에 market_type 이 없는 옛 서버 응답도 쓰지 않는다', async () => {
    globalThis.fetch = jsonFetch({
      source: 'public', ticker: { last: 80153.6 },
    }) as unknown as typeof fetch
    expect(await fetchFuturesTicker('BTC/USDT', 'binance')).toBeNull()
  })
  it('현물을 읽었다고 밝힌 응답은 그대로 쓴다', async () => {
    globalThis.fetch = jsonFetch({
      source: 'public', market_type: 'spot', ticker: { last: 80184.65 },
    }) as unknown as typeof fetch
    expect((await fetchFuturesTicker('BTC/USDT', 'binance'))?.last).toBe(80184.65)
  })
  it('무기한 선물은 market_type 이 없어도 그대로 쓴다(회귀)', async () => {
    globalThis.fetch = jsonFetch({
      source: 'public', ticker: { last: 80153.6 },
    }) as unknown as typeof fetch
    expect((await fetchFuturesTicker('BTC/USDT:USDT', 'binance'))?.last).toBe(80153.6)
  })
})

describe('fetchFuturesCandles — 현재가와 차트가 다른 시장을 말하지 않게', () => {
  const rows = [{ time: 1, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 }]
  it('현물 요청에 선물 캔들이 오면 버린다', async () => {
    globalThis.fetch = jsonFetch({
      source: 'public', market_type: 'future', candles: rows,
    }) as unknown as typeof fetch
    expect(await fetchFuturesCandles('BTC/USDT', 'binance')).toEqual([])
  })
  it('현물 캔들이면 그대로 쓴다', async () => {
    globalThis.fetch = jsonFetch({
      source: 'public', market_type: 'spot', candles: rows,
    }) as unknown as typeof fetch
    expect(await fetchFuturesCandles('BTC/USDT', 'binance')).toHaveLength(1)
  })
  it('무기한 선물은 market_type 이 없어도 그대로 쓴다(회귀)', async () => {
    globalThis.fetch = jsonFetch({ source: 'public', candles: rows }) as unknown as typeof fetch
    expect(await fetchFuturesCandles('BTC/USDT:USDT', 'binance')).toHaveLength(1)
  })
})

describe('fetchGlobalOrderbook — 현물 라벨 아래 선물 벽을 그리지 않는다', () => {
  const book = {
    symbol: 'BTC/USDT', timestamp: '2026-08-28T00:00:00Z',
    asks: [{ price: 80365, quantity: 1.088 }],
    bids: [{ price: 80364.9, quantity: 6.993 }],
  }
  it('현물 요청에 선물 호가가 오면 버린다', async () => {
    globalThis.fetch = jsonFetch({
      ...book, source: 'public', market_type: 'future',
    }) as unknown as typeof fetch
    expect(await fetchGlobalOrderbook('BTC/USDT', 'binance')).toBeNull()
  })
  it('현물 호가면 그대로 쓴다', async () => {
    globalThis.fetch = jsonFetch({
      ...book, source: 'public', market_type: 'spot',
    }) as unknown as typeof fetch
    expect((await fetchGlobalOrderbook('BTC/USDT', 'binance'))?.asks).toHaveLength(1)
  })
})
