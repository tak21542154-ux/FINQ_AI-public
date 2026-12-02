import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchCryptoOrderbook, fetchCryptoOrderbookResult } from './coinmarket'
import { orderbookFailText } from '../lib/orderbookFailText'
import { NETWORK_FAIL_CAUSE } from '../lib/apiErrorText'

/**
 * KRW 코인 호가(업비트/빗썸/코인원) — **왜 못 받았는지**를 사유별로 구분하는지 못박는다.
 *
 * ★왜 이 파일이 생겼나★ 글로벌 호가는 `3200790a` 에서 사유를 나누게 됐는데,
 * 같은 화면의 KRW 호가는 원인이 무엇이든 '호가 연결 안 됨 / 잠시 후 자동 재시도됩니다'
 * 한 마디만 했다. 인터넷이 끊긴 경우와 서버가 옛 빌드라 라우트가 없는 경우는
 * 고객이 할 수 있는 조치가 서로 다르고, 옛 서버는 **기다려도 안 풀린다**.
 */

let originalFetch: typeof globalThis.fetch

beforeEach(() => { originalFetch = globalThis.fetch })
afterEach(() => { globalThis.fetch = originalFetch; vi.restoreAllMocks() })

const BOOK = {
  symbol: 'BTC',
  bids: [{ price: 118_000_000, quantity: 0.5 }],
  asks: [{ price: 118_010_000, quantity: 0.3 }],
  timestamp: '1',
}

function resFetch(body: string, status: number) {
  return vi.fn(() => Promise.resolve(new Response(body, { status })))
}

describe('fetchCryptoOrderbookResult — 사유를 버리지 않는다', () => {
  it('실호가를 받으면 그대로 돌려준다', async () => {
    globalThis.fetch = resFetch(JSON.stringify(BOOK), 200) as unknown as typeof fetch
    const r = await fetchCryptoOrderbookResult('BTC', 'upbit')
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.book.asks[0].price).toBe(118_010_000)
  })

  it('404 는 옛 서버다 — 기다리라고 하지 않는다', async () => {
    globalThis.fetch = resFetch('Not Found', 404) as unknown as typeof fetch
    const r = await fetchCryptoOrderbookResult('BTC', 'upbit')
    expect(r).toEqual({ ok: false, reason: 'not_deployed' })
    expect(orderbookFailText(r as never, 'BTC', '업비트').retryHelps).toBe(false)
  })

  it('503 은 백엔드가 준 사유를 그대로 전한다', async () => {
    globalThis.fetch = resFetch(
      JSON.stringify({ detail: '코인 호가 연결 안 됨 (빗썸)' }), 503,
    ) as unknown as typeof fetch
    const r = await fetchCryptoOrderbookResult('BTC', 'bithumb')
    expect(r).toEqual({ ok: false, reason: 'no_source', detail: '코인 호가 연결 안 됨 (빗썸)' })
  })

  it('503 본문이 JSON 이 아니면 사유를 지어내지 않는다', async () => {
    globalThis.fetch = resFetch('service unavailable', 503) as unknown as typeof fetch
    const r = await fetchCryptoOrderbookResult('BTC', 'upbit')
    expect(r).toEqual({ ok: false, reason: 'no_source', detail: undefined })
  })

  it('그 밖의 오류는 상태코드를 남긴다', async () => {
    globalThis.fetch = resFetch('boom', 500) as unknown as typeof fetch
    const r = await fetchCryptoOrderbookResult('BTC', 'upbit')
    expect(r).toEqual({ ok: false, reason: 'server_error', status: 500 })
  })

  it('서버에 닿지 못하면 사유를 고르지 않고 말할 수 있게 unreachable 이다', async () => {
    globalThis.fetch = vi.fn(() => Promise.reject(new TypeError('failed to fetch'))) as unknown as typeof fetch
    const r = await fetchCryptoOrderbookResult('BTC', 'upbit')
    expect(r).toEqual({ ok: false, reason: 'unreachable' })
    // ★조각 ᵈʳᵛ-g⁶ᵃ¹(2026-09-20)★ 종전에는 「네트워크를 확인하라」고 단정했다.
    // 이 갈래는 `timedFetch` 가 던진 회라 고객 인터넷인지 우리 서버가 내려간 것인지
    // 구분되지 않는다 — 제품 한 벌의 어휘(`NETWORK_FAIL_CAUSE`)로 말한다.
    expect(orderbookFailText(r as never, 'BTC', '업비트').detail).toContain(NETWORK_FAIL_CAUSE)
  })

  it('200 인데 호가가 비면 값이 아니라 사유다 — 합성하지 않는다', async () => {
    globalThis.fetch = resFetch(
      JSON.stringify({ symbol: 'BTC', bids: [], asks: [], timestamp: '' }), 200,
    ) as unknown as typeof fetch
    const r = await fetchCryptoOrderbookResult('BTC', 'upbit')
    expect(r).toEqual({ ok: false, reason: 'no_source', detail: '호가가 비어 있습니다.' })
  })
})

describe('fetchCryptoOrderbook — 예전 호출부(MultiOrderbook)의 계약은 그대로다', () => {
  it('성공하면 호가를, 실패하면 null 을 준다', async () => {
    globalThis.fetch = resFetch(JSON.stringify(BOOK), 200) as unknown as typeof fetch
    expect((await fetchCryptoOrderbook('BTC', 'upbit'))?.bids[0].price).toBe(118_000_000)

    globalThis.fetch = resFetch('boom', 503) as unknown as typeof fetch
    expect(await fetchCryptoOrderbook('BTC', 'upbit')).toBeNull()
  })
})
