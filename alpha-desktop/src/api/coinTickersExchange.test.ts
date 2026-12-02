import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchCoinTickersResult } from './backend'
import { krExchangeFor } from './coinmarket'

/**
 * 상단 코인 시세바가 **어느 거래소** 값을 묻는가.
 *
 * ★왜 이 파일이 생겼나★ `fetchCoinTickersResult` 는 언제나
 * `/api/crypto/tickers` 를 거래소 없이 불렀고, 백엔드의 그 라우트는 업비트
 * 직결 한 갈래였다. 그래서 빗썸·코인원 계좌로 접속한 고객은 같은 화면에서
 * 위쪽 시세바(업비트)와 아래쪽 호가창·차트(자기 거래소)가 **서로 다른 거래소**
 * 를 말하는 것을 보고 있었다. 호가·차트는 이미 `exchange` 를 넘기고 있었다.
 */

let originalFetch: typeof globalThis.fetch

beforeEach(() => { originalFetch = globalThis.fetch })
afterEach(() => { globalThis.fetch = originalFetch; vi.restoreAllMocks() })

function spyFetch() {
  const spy = vi.fn(() => Promise.resolve(
    new Response(JSON.stringify([{ symbol: 'BTC', name: '비트코인', price: 1, change24h: 0, volume24h: 0 }]), { status: 200 }),
  ))
  globalThis.fetch = spy as unknown as typeof fetch
  return spy
}

function urlOf(spy: ReturnType<typeof spyFetch>) {
  return String((spy.mock.calls[0] as unknown as [string])[0])
}

describe('fetchCoinTickersResult — 고객이 고른 거래소를 묻는다', () => {
  it.each(['bithumb', 'coinone'])('%s 계좌면 그 거래소를 넘긴다', async (ex) => {
    const spy = spyFetch()
    await fetchCoinTickersResult(ex)
    expect(urlOf(spy)).toContain(`/api/crypto/tickers?exchange=${ex}`)
  })

  it('업비트는 예전 그대로 — 쿼리를 붙이지 않는다(서버 기본값과 같다)', async () => {
    const spy = spyFetch()
    await fetchCoinTickersResult('upbit')
    expect(urlOf(spy)).toContain('/api/crypto/tickers')
    expect(urlOf(spy)).not.toContain('exchange=')
  })

  it('거래소를 안 말해도 예전 그대로다 — 종전 호출부가 안 깨진다', async () => {
    const spy = spyFetch()
    await fetchCoinTickersResult()
    expect(urlOf(spy)).not.toContain('exchange=')
  })

  it('빈 문자열·공백도 예전 그대로다', async () => {
    const spy = spyFetch()
    await fetchCoinTickersResult('   ')
    expect(urlOf(spy)).not.toContain('exchange=')
  })

  it('시세바가 쓰는 거래소 규칙은 차트가 쓰는 것과 같은 한 벌이다', () => {
    // 두 벌로 두면 옆 패널과 다른 거래소를 그린다 — `krExchangeFor` 하나만 쓴다.
    expect(krExchangeFor('bithumb')).toBe('bithumb')
    expect(krExchangeFor('coinone')).toBe('coinone')
    expect(krExchangeFor('kiwoom')).toBe('upbit')   // 주식 인스턴스는 종전대로
    expect(krExchangeFor(undefined)).toBe('upbit')
  })

  it('성공 계약은 하나도 안 변했다 — 다른 화면이 이 계약을 쓴다', async () => {
    spyFetch()
    const r = await fetchCoinTickersResult('bithumb')
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.tickers[0].symbol).toBe('BTC')
  })
})
