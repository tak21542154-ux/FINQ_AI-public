import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchQuote, fetchOrderbook, fetchDailyChart } from './bridge'

/**
 * 브리지 시세 조회 3종(`fetchQuote`/`fetchOrderbook`/`fetchDailyChart`) — 종목코드가
 * 검증·인코딩 없이 쿼리에 그대로 붙던 결함(Q-195). 정상 코드는 인코딩돼 나가고,
 * 형식이 아닌 입력은 네트워크 요청 자체를 보내지 않고 바로 거부하는지 못박는다.
 */

let originalFetch: typeof globalThis.fetch

beforeEach(() => { originalFetch = globalThis.fetch })
afterEach(() => { globalThis.fetch = originalFetch; vi.restoreAllMocks() })

function okFetch(body: unknown) {
  return vi.fn((_url: string, _init?: RequestInit) =>
    Promise.resolve(new Response(JSON.stringify(body), { status: 200 })))
}

describe('fetchQuote — 종목코드 검증·인코딩', () => {
  it('정상 6자리 코드는 인코딩된 쿼리로 요청한다', async () => {
    const f = okFetch({ ok: true, code: '005930', price: 70000 })
    globalThis.fetch = f as unknown as typeof fetch
    const q = await fetchQuote('005930')
    expect(q.price).toBe(70000)
    const calledUrl = f.mock.calls[0][0] as string
    expect(calledUrl).toContain('/quote?code=005930')
  })

  it('6자리 숫자가 아니면 요청을 보내지 않고 거부한다', async () => {
    const f = okFetch({ ok: true })
    globalThis.fetch = f as unknown as typeof fetch
    await expect(fetchQuote('005930; rm -rf')).rejects.toThrow('유효하지 않은 종목코드')
    expect(f).not.toHaveBeenCalled()
  })

  it('빈 문자열·자릿수 부족도 거부한다', async () => {
    const f = okFetch({ ok: true })
    globalThis.fetch = f as unknown as typeof fetch
    await expect(fetchQuote('')).rejects.toThrow('유효하지 않은 종목코드')
    await expect(fetchQuote('123')).rejects.toThrow('유효하지 않은 종목코드')
    expect(f).not.toHaveBeenCalled()
  })
})

describe('fetchOrderbook — 종목코드 검증·인코딩', () => {
  it('정상 코드는 인코딩된 쿼리로 요청한다', async () => {
    const f = okFetch({ ok: true, asks: [], bids: [] })
    globalThis.fetch = f as unknown as typeof fetch
    await fetchOrderbook('005930')
    expect(f.mock.calls[0][0] as string).toContain('/orderbook?code=005930')
  })

  it('형식이 아니면 요청 전에 거부한다', async () => {
    const f = okFetch({ ok: true })
    globalThis.fetch = f as unknown as typeof fetch
    await expect(fetchOrderbook('../../etc')).rejects.toThrow('유효하지 않은 종목코드')
    expect(f).not.toHaveBeenCalled()
  })
})

describe('fetchDailyChart — 종목코드 검증·인코딩', () => {
  it('정상 코드는 인코딩된 쿼리로 요청하고 count 를 그대로 보낸다', async () => {
    const f = okFetch({ ok: true, candles: [] })
    globalThis.fetch = f as unknown as typeof fetch
    await fetchDailyChart('005930', 30)
    expect(f.mock.calls[0][0] as string).toContain('/chart?code=005930&count=30')
  })

  it('형식이 아니면 요청 전에 거부한다', async () => {
    const f = okFetch({ ok: true })
    globalThis.fetch = f as unknown as typeof fetch
    await expect(fetchDailyChart('005930&evil=1')).rejects.toThrow('유효하지 않은 종목코드')
    expect(f).not.toHaveBeenCalled()
  })
})
