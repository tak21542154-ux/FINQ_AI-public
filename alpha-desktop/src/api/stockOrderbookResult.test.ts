import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchStockOrderbook, fetchStockOrderbookResult } from './backend'

/**
 * 국내·미국 주식 호가 조회 — **왜 못 받았는지**를 사유별로 구분하는지 못박는다.
 * 코인 쪽(`krOrderbookResult.test.ts`)과 같은 계약이고, 이 라우트에만 있는
 * `auth` 갈래(백엔드 `market.py:174` 가 `Depends(get_current_user)`)를 더 본다.
 */

let originalFetch: typeof globalThis.fetch

beforeEach(() => { originalFetch = globalThis.fetch })
afterEach(() => { globalThis.fetch = originalFetch; vi.restoreAllMocks(); localStorage.clear() })

const BOOK = {
  stock_code: '005930',
  stock_name: '삼성전자',
  current_price: 71_000,
  asks: [{ price: 71_100, quantity: 120 }],
  bids: [{ price: 70_900, quantity: 90 }],
  stale: false,
}

function resFetch(body: string, status: number) {
  return vi.fn(() => Promise.resolve(new Response(body, { status })))
}

describe('fetchStockOrderbookResult — 사유를 버리지 않는다', () => {
  it('실호가를 받으면 그대로 돌려준다', async () => {
    globalThis.fetch = resFetch(JSON.stringify(BOOK), 200) as unknown as typeof fetch
    const r = await fetchStockOrderbookResult('005930')
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.book.asks[0].price).toBe(71_100)
  })

  it('401 은 로그인 만료다 — 연결 문제로 말하지 않는다', async () => {
    globalThis.fetch = resFetch('Unauthorized', 401) as unknown as typeof fetch
    const r = await fetchStockOrderbookResult('005930')
    expect(r).toEqual({ ok: false, reason: 'auth' })
  })

  it('404 는 옛 서버다', async () => {
    globalThis.fetch = resFetch('Not Found', 404) as unknown as typeof fetch
    const r = await fetchStockOrderbookResult('005930')
    expect(r).toEqual({ ok: false, reason: 'not_deployed' })
  })

  it('503 은 백엔드가 적어 보낸 사유를 그대로 전한다', async () => {
    globalThis.fetch = resFetch(
      JSON.stringify({ detail: '시세 데이터 연결 안 됨 (현재가)' }), 503,
    ) as unknown as typeof fetch
    const r = await fetchStockOrderbookResult('005930')
    expect(r).toEqual({ ok: false, reason: 'no_source', detail: '시세 데이터 연결 안 됨 (현재가)' })
  })

  it('500 은 상태코드를 남긴다', async () => {
    globalThis.fetch = resFetch('boom', 500) as unknown as typeof fetch
    const r = await fetchStockOrderbookResult('005930')
    expect(r).toEqual({ ok: false, reason: 'server_error', status: 500 })
  })

  it('네트워크가 끊기면 unreachable 이다', async () => {
    globalThis.fetch = vi.fn(() => Promise.reject(new Error('Failed to fetch'))) as unknown as typeof fetch
    const r = await fetchStockOrderbookResult('005930')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toBe('unreachable')
  })

  it('본문이 JSON 이 아니면 실호가로 치지 않는다', async () => {
    globalThis.fetch = resFetch('<html>', 200) as unknown as typeof fetch
    const r = await fetchStockOrderbookResult('005930')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toBe('server_error')
  })
})

describe('fetchStockOrderbook — 기존 호출부 계약은 그대로다', () => {
  it('성공하면 호가를 그대로 돌려준다', async () => {
    globalThis.fetch = resFetch(JSON.stringify(BOOK), 200) as unknown as typeof fetch
    const ob = await fetchStockOrderbook('005930')
    expect(ob.stock_name).toBe('삼성전자')
  })

  it('실패하면 예전처럼 throw 한다 (OrderBook.tsx 의 catch 가 그대로 돈다)', async () => {
    globalThis.fetch = resFetch('Not Found', 404) as unknown as typeof fetch
    await expect(fetchStockOrderbook('005930')).rejects.toThrow()
  })
})
