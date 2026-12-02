import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchGlobalTickerAcrossResult, fetchCryptoTickerResult,
  pickGlobalTickerFailure, resetGlobalQuoteExchangeMemory,
  type GlobalTickerAttemptFail,
} from './coinmarket'

/**
 * 코인 **시세** 실패 사유가 화면까지 오는가 (백로그 조각 ㋓).
 *
 * ★왜 이 파일이 생겼나★ 예전에는 `fetchGlobalTickerAcross`·`fetchCryptoTicker` 가
 * 어떤 실패든 `null` 로 뭉갰다. 그래서 시세정보 패널은 '잠시 후 다시 시도하세요'
 * 한 마디만 했는데, 404(옛 빌드)·다른 시장 응답은 **기다려도 안 풀린다**.
 * 여기서 못박는 것은 두 가지다 — ① 사유가 갈래대로 나온다 ② 값이 올 때의 계약은
 * 하나도 안 변했다(다른 화면이 그 계약을 쓴다).
 */

let originalFetch: typeof globalThis.fetch

beforeEach(() => { originalFetch = globalThis.fetch; resetGlobalQuoteExchangeMemory() })
afterEach(() => { globalThis.fetch = originalFetch; vi.restoreAllMocks() })

function respond(status: number, body: unknown) {
  return vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status })))
}

describe('fetchGlobalTickerAcrossResult — 사유를 버리지 않는다', () => {
  it('라우트가 없으면(404) 옛 빌드라고 말한다', async () => {
    globalThis.fetch = respond(404, { detail: 'Not Found' }) as unknown as typeof fetch
    const res = await fetchGlobalTickerAcrossResult('BTC/USDT', 'binance')
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.fail.reason).toBe('not_deployed')
  })

  it('서버 오류(500)는 상태코드를 들고 온다 — 운영에서 실제로 본 갈래다', async () => {
    globalThis.fetch = respond(500, { detail: '공개 API 응답 없음' }) as unknown as typeof fetch
    const res = await fetchGlobalTickerAcrossResult('BTC/USDT', 'binance')
    expect(res.ok).toBe(false)
    if (!res.ok && res.fail.reason === 'server_error') expect(res.fail.status).toBe(500)
    else expect.unreachable('server_error 가 아니다')
  })

  it('서버에 닿지 못하면 네트워크 사유다', async () => {
    globalThis.fetch = vi.fn(() => Promise.reject(new Error('Failed to fetch'))) as unknown as typeof fetch
    const res = await fetchGlobalTickerAcrossResult('BTC/USDT', 'binance')
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.fail.reason).toBe('unreachable')
  })

  it('실시세가 아니면(mock 폴백) 그 사실을 사유로 낸다 — 그 숫자는 그리지 않는다', async () => {
    globalThis.fetch = respond(200, {
      exchange: 'binance', ticker: { last: 80000 }, source: 'mock', market_type: 'spot',
    }) as unknown as typeof fetch
    const res = await fetchGlobalTickerAcrossResult('BTC/USDT', 'binance')
    expect(res.ok).toBe(false)
    if (!res.ok && res.fail.reason === 'no_source') expect(res.fail.detail).toContain('mock')
    else expect.unreachable('no_source 가 아니다')
  })

  it('현물을 물었는데 선물이 오면 시장 어긋남이다', async () => {
    globalThis.fetch = respond(200, {
      exchange: 'binance', ticker: { last: 80153.6 }, source: 'public', market_type: 'future',
    }) as unknown as typeof fetch
    const res = await fetchGlobalTickerAcrossResult('BTC/USDT', 'binance')
    expect(res.ok).toBe(false)
    if (!res.ok && res.fail.reason === 'market_mismatch') {
      expect(res.fail.want).toBe('spot')
      expect(res.fail.got).toBe('future')
    } else expect.unreachable('market_mismatch 가 아니다')
  })

  it('값이 오면 예전과 똑같이 시세와 거래소를 낸다', async () => {
    globalThis.fetch = respond(200, {
      exchange: 'okx', ticker: { last: 80184.65 }, source: 'public', market_type: 'spot',
    }) as unknown as typeof fetch
    const res = await fetchGlobalTickerAcrossResult('BTC/USDT', 'binance')
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.hit.exchange).toBe('okx')
      expect(res.hit.ticker.last).toBe(80184.65)
    }
  })
})

describe('pickGlobalTickerFailure — 전부 실패했을 때 무엇을 말하는가', () => {
  const noSource = (exchange: string): GlobalTickerAttemptFail =>
    ({ exchange, fail: { ok: false, reason: 'no_source', detail: exchange } })

  it('서버 수준 사유가 하나라도 있으면 그것이다 — 나머지도 같은 벽에 막혔다', () => {
    const picked = pickGlobalTickerFailure(
      [noSource('binance'), { exchange: 'okx', fail: { ok: false, reason: 'not_deployed' } }],
      'binance',
    )
    expect(picked?.fail.reason).toBe('not_deployed')
  })

  it('거래소마다 다른 사유면 고객 인스턴스가 쓰는 거래소를 말한다', () => {
    const picked = pickGlobalTickerFailure([noSource('binance'), noSource('okx')], 'okx')
    expect(picked?.exchange).toBe('okx')
  })

  it('요청한 거래소가 시도 목록에 없으면 첫 시도를 말한다 — 지어내지 않는다', () => {
    const picked = pickGlobalTickerFailure([noSource('binance'), noSource('okx')], 'bybit')
    expect(picked?.exchange).toBe('binance')
  })

  it('시도가 하나도 없으면 사유를 만들지 않는다', () => {
    expect(pickGlobalTickerFailure([], 'binance')).toBeNull()
  })
})

describe('fetchCryptoTickerResult — KRW 시세도 사유를 들고 온다', () => {
  it('503 은 백엔드가 준 detail 을 그대로 전한다', async () => {
    globalThis.fetch = respond(503, { detail: '코인 시세 연결 안 됨 (업비트)' }) as unknown as typeof fetch
    const res = await fetchCryptoTickerResult('BTC', 'upbit')
    expect(res.ok).toBe(false)
    if (!res.ok && res.reason === 'no_source') expect(res.detail).toBe('코인 시세 연결 안 됨 (업비트)')
    else expect.unreachable('no_source 가 아니다')
  })

  it('본문이 JSON 이 아니면 사유 없이 둔다 — 오류 페이지를 화면에 붙이지 않는다', async () => {
    globalThis.fetch = vi.fn(() =>
      Promise.resolve(new Response('<html>502</html>', { status: 503 }))) as unknown as typeof fetch
    const res = await fetchCryptoTickerResult('BTC', 'upbit')
    if (!res.ok && res.reason === 'no_source') expect(res.detail).toBeUndefined()
    else expect.unreachable('no_source 가 아니다')
  })

  it('값이 오면 예전과 똑같이 시세를 낸다', async () => {
    globalThis.fetch = respond(200, {
      symbol: 'BTC', name: '비트코인', price: 1, change24h: 0, volume24h: 0,
    }) as unknown as typeof fetch
    const res = await fetchCryptoTickerResult('BTC', 'upbit')
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.ticker.symbol).toBe('BTC')
  })
})
