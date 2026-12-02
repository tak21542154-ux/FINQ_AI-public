// cryptoQuoteHub — 심볼당 폴러 하나 (2026-11-02, 토니 지시)
//
// 같은 심볼을 구독하는 컴포넌트가 몇 개든 실제 네트워크 호출은 1개 폴러만 돈다는
// 것을 실측(가짜 타이머 + 모킹된 fetch 호출수)으로 못박는다.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('../api/coinmarket', () => ({
  fetchCryptoOrderbookResult: vi.fn(async () => ({
    ok: true,
    book: { symbol: 'BTC', asks: [{ price: 100, quantity: 1 }], bids: [{ price: 99, quantity: 1 }], timestamp: '' },
  })),
  fetchGlobalOrderbookResult: vi.fn(async () => ({
    ok: true,
    book: { symbol: 'BTC/USDT', asks: [{ price: 100, quantity: 1 }], bids: [{ price: 99, quantity: 1 }], timestamp: '' },
  })),
  fetchCryptoTickerResult: vi.fn(async () => ({
    ok: true, ticker: { symbol: 'BTC', name: '비트코인', price: 100, change24h: 0, volume24h: 0 },
  })),
  fetchGlobalTickerAcrossResult: vi.fn(async () => ({
    ok: true, hit: { ticker: { last: 100 }, exchange: 'okx', taker: null },
  })),
}))

import {
  fetchCryptoOrderbookResult, fetchGlobalOrderbookResult, fetchCryptoTickerResult, fetchGlobalTickerAcrossResult,
} from '../api/coinmarket'
import {
  subscribeKrOrderbook, subscribeGlobalOrderbook, subscribeKrTicker, subscribeGlobalTicker,
  CRYPTO_QUOTE_POLL_MS,
} from './cryptoQuoteHub'

describe('cryptoQuoteHub — 같은 심볼이면 네트워크 호출은 심볼당 1개', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('국내 호가 — 구독자 2명이어도 호출은 1번씩만 늘어난다', async () => {
    const calls = (fetchCryptoOrderbookResult as ReturnType<typeof vi.fn>).mock.calls.length
    const l1 = vi.fn()
    const unsub1 = subscribeKrOrderbook('KRHUB1', 'upbit', l1)
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchCryptoOrderbookResult).toHaveBeenCalledTimes(calls + 1)

    // 두 번째 구독자가 합류해도 새 요청은 없다 — 캐시된 마지막 값을 즉시 받는다.
    const l2 = vi.fn()
    const unsub2 = subscribeKrOrderbook('KRHUB1', 'upbit', l2)
    expect(fetchCryptoOrderbookResult).toHaveBeenCalledTimes(calls + 1)
    expect(l2).toHaveBeenCalledTimes(1)

    // 한 틱이 지나도 호출은 +1 뿐 — 구독자 수와 무관하다.
    await vi.advanceTimersByTimeAsync(CRYPTO_QUOTE_POLL_MS)
    expect(fetchCryptoOrderbookResult).toHaveBeenCalledTimes(calls + 2)
    expect(l1.mock.calls.length).toBeGreaterThanOrEqual(2)
    expect(l2.mock.calls.length).toBeGreaterThanOrEqual(2)

    unsub1()
    unsub2()
  })

  it('마지막 구독자가 해지하면 폴링이 멈춘다', async () => {
    const calls = (fetchCryptoOrderbookResult as ReturnType<typeof vi.fn>).mock.calls.length
    const l1 = vi.fn()
    const unsub1 = subscribeKrOrderbook('KRHUB2', 'upbit', l1)
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchCryptoOrderbookResult).toHaveBeenCalledTimes(calls + 1)

    unsub1()
    await vi.advanceTimersByTimeAsync(CRYPTO_QUOTE_POLL_MS * 3)
    expect(fetchCryptoOrderbookResult).toHaveBeenCalledTimes(calls + 1)   // 더 안 늘어난다
  })

  it('글로벌 호가도 같은 규칙 — 심볼당 1개', async () => {
    const calls = (fetchGlobalOrderbookResult as ReturnType<typeof vi.fn>).mock.calls.length
    const l1 = vi.fn()
    const l2 = vi.fn()
    const unsub1 = subscribeGlobalOrderbook('ETH/USDT', 'binance', l1)
    await vi.advanceTimersByTimeAsync(0)
    const unsub2 = subscribeGlobalOrderbook('ETH/USDT', 'binance', l2)
    expect(fetchGlobalOrderbookResult).toHaveBeenCalledTimes(calls + 1)
    unsub1()
    unsub2()
  })

  it('국내 시세도 같은 규칙 — 심볼당 1개', async () => {
    const calls = (fetchCryptoTickerResult as ReturnType<typeof vi.fn>).mock.calls.length
    const l1 = vi.fn()
    const l2 = vi.fn()
    const unsub1 = subscribeKrTicker('XRPHUB', 'upbit', l1)
    await vi.advanceTimersByTimeAsync(0)
    const unsub2 = subscribeKrTicker('XRPHUB', 'upbit', l2)
    expect(fetchCryptoTickerResult).toHaveBeenCalledTimes(calls + 1)
    unsub1()
    unsub2()
  })

  it('글로벌 시세도 같은 규칙 — 심볼당 1개', async () => {
    const calls = (fetchGlobalTickerAcrossResult as ReturnType<typeof vi.fn>).mock.calls.length
    const l1 = vi.fn()
    const l2 = vi.fn()
    const unsub1 = subscribeGlobalTicker('SOL/USDT', 'binance', l1)
    await vi.advanceTimersByTimeAsync(0)
    const unsub2 = subscribeGlobalTicker('SOL/USDT', 'binance', l2)
    expect(fetchGlobalTickerAcrossResult).toHaveBeenCalledTimes(calls + 1)
    unsub1()
    unsub2()
  })

  it('다른 심볼은 서로 독립 — 한쪽을 구독해도 다른 심볼 호출은 늘지 않는다', async () => {
    const calls = (fetchCryptoOrderbookResult as ReturnType<typeof vi.fn>).mock.calls.length
    const unsubA = subscribeKrOrderbook('KRHUB_A', 'upbit', vi.fn())
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchCryptoOrderbookResult).toHaveBeenCalledTimes(calls + 1)
    const unsubB = subscribeKrOrderbook('KRHUB_B', 'upbit', vi.fn())
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchCryptoOrderbookResult).toHaveBeenCalledTimes(calls + 2)
    unsubA()
    unsubB()
  })
})
