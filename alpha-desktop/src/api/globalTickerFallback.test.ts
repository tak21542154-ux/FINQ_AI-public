import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  globalExchangeTryOrder, fetchGlobalTickerAcross, resetGlobalQuoteExchangeMemory,
} from './coinmarket'

/**
 * 글로벌 코인 시세 — **거래소 하나가 죽었다고 화면이 통째로 비면 안 된다.**
 *
 * ★근거는 운영 실측이다(2026-08-28 09:4x KST)★ `exchange=binance` 는 셋 다 HTTP 500,
 * 같은 시각 `exchange=okx` 는 셋 다 200 · source `public`. PC 는 `exchangeIdFor` 의
 * 기본값이 `binance` 하나뿐이라 그 시각 글로벌 코인 시세가 아예 안 떴다.
 *
 * ★같이 못박는 것 — 잣대는 하나도 안 느슨해진다★ 거래소를 바꿔 두드려도 통과
 * 조건은 그대로 `source === 'public'` + 시장 일치다. OKX 가 값을 줘도 그 응답이
 * 현물이라고 밝히지 않으면 현물 자리에 쓰지 않는다.
 */

let originalFetch: typeof globalThis.fetch

beforeEach(() => { originalFetch = globalThis.fetch; resetGlobalQuoteExchangeMemory() })
afterEach(() => { globalThis.fetch = originalFetch; vi.restoreAllMocks() })

/** 거래소별로 다른 응답을 주는 가짜 서버. 어떤 순서로 물었는지도 기록한다. */
function exchangeAwareFetch(byExchange: Record<string, { body: unknown; status?: number }>) {
  const asked: string[] = []
  const fn = vi.fn((url: string) => {
    const ex = new URL(url, 'http://x').searchParams.get('exchange') ?? ''
    asked.push(ex)
    const hit = byExchange[ex]
    if (!hit) return Promise.resolve(new Response('{}', { status: 500 }))
    return Promise.resolve(new Response(JSON.stringify(hit.body), { status: hit.status ?? 200 }))
  })
  globalThis.fetch = fn as unknown as typeof globalThis.fetch
  return asked
}

const okxSpot = { exchange: 'okx', source: 'public', market_type: 'spot', ticker: { last: 80402.2 } }
const okxPerp = { exchange: 'okx', source: 'public', market_type: 'future', ticker: { last: 80364.3 } }

describe('globalExchangeTryOrder — 인스턴스 거래소를 버리지 않는다', () => {
  it('후보 표에 있는 거래소를 물으면 표 순서 그대로다', () => {
    expect(globalExchangeTryOrder('binance', null)).toEqual(['binance', 'okx'])
  })
  it('★후보 표에 없는 거래소(bybit 인스턴스)도 반드시 시도한다★', () => {
    expect(globalExchangeTryOrder('bybit', null)).toEqual(['bybit', 'binance', 'okx'])
  })
  it('직전에 값을 준 거래소가 앞에 온다 — 죽은 쪽을 매번 먼저 두드리지 않는다', () => {
    expect(globalExchangeTryOrder('binance', 'okx')).toEqual(['okx', 'binance'])
  })
})

describe('fetchGlobalTickerAcross — 살아 있는 거래소에서 값을 가져온다', () => {
  it('★바이낸스가 500 이어도 OKX 가 살아 있으면 값이 온다(실측 그대로)★', async () => {
    const asked = exchangeAwareFetch({ okx: { body: okxSpot } })
    const hit = await fetchGlobalTickerAcross('BTC/USDT', 'binance')
    expect(hit?.ticker.last).toBe(80402.2)
    expect(asked).toEqual(['binance', 'okx'])
  })

  it('값을 준 거래소를 밝힌다 — 응답이 스스로 말한 것을 쓴다', async () => {
    exchangeAwareFetch({ okx: { body: okxSpot } })
    const hit = await fetchGlobalTickerAcross('BTC/USDT', 'binance')
    expect(hit?.exchange).toBe('okx')
  })

  it('바이낸스가 살아 있으면 OKX 는 아예 안 두드린다 — 라벨과 값이 저절로 맞는다', async () => {
    const asked = exchangeAwareFetch({
      binance: { body: { exchange: 'binance', source: 'public', market_type: 'future', ticker: { last: 80153.6 } } },
      okx: { body: okxPerp },
    })
    const hit = await fetchGlobalTickerAcross('BTC/USDT:USDT', 'binance')
    expect(hit?.exchange).toBe('binance')
    expect(asked).toEqual(['binance'])
  })

  it('★한 번 성공한 거래소를 기억해 다음 폴링에서 먼저 두드린다★', async () => {
    exchangeAwareFetch({ okx: { body: okxSpot } })
    await fetchGlobalTickerAcross('BTC/USDT', 'binance')
    const asked = exchangeAwareFetch({ okx: { body: okxSpot } })
    await fetchGlobalTickerAcross('BTC/USDT', 'binance')
    expect(asked).toEqual(['okx'])
  })

  it('★현물을 물었는데 선물을 읽었다고 하면 그 거래소도 버린다★ 잣대는 그대로다', async () => {
    const asked = exchangeAwareFetch({
      binance: { body: { exchange: 'binance', source: 'public', market_type: 'future', ticker: { last: 80153.6 } } },
      okx: { body: { exchange: 'okx', source: 'public', market_type: 'future', ticker: { last: 80364.3 } } },
    })
    const hit = await fetchGlobalTickerAcross('BTC/USDT', 'binance')
    expect(hit).toBeNull()
    expect(asked).toEqual(['binance', 'okx'])
  })

  it('★mock 폴백은 어느 거래소에서 와도 값이 아니다★', async () => {
    exchangeAwareFetch({
      binance: { body: { exchange: 'binance', source: 'mock', market_type: 'spot', ticker: { last: 65432 } } },
      okx: { body: { exchange: 'okx', source: 'mock', market_type: 'spot', ticker: { last: 65432 } } },
    })
    expect(await fetchGlobalTickerAcross('BTC/USDT', 'binance')).toBeNull()
  })

  it('전부 죽었으면 null — 화면은 빈 상태와 사유를 그대로 유지한다', async () => {
    const asked = exchangeAwareFetch({})
    expect(await fetchGlobalTickerAcross('BTC/USDT', 'binance')).toBeNull()
    expect(asked).toEqual(['binance', 'okx'])
  })

  it('실패는 기억하지 않는다 — 다음 폴링도 바이낸스부터 간다', async () => {
    exchangeAwareFetch({})
    await fetchGlobalTickerAcross('BTC/USDT', 'binance')
    const asked = exchangeAwareFetch({ binance: { body: okxSpot } })
    await fetchGlobalTickerAcross('BTC/USDT', 'binance')
    expect(asked[0]).toBe('binance')
  })
})
