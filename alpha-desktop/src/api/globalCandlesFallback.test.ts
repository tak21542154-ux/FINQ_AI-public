import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchGlobalCandlesAcross, fetchGlobalTickerAcross, resetGlobalQuoteExchangeMemory,
} from './coinmarket'

/**
 * 글로벌 코인 **캔들** — 거래소 하나가 죽었다고 차트가 통째로 비면 안 된다(조각 ㊺).
 *
 * ★근거는 운영 실측이다(2026-08-28 10:2x KST, 운영 백엔드 직접 호출)★
 * `GET /api/futures/candles/BTC%2FUSDT?interval=1h&count=2`
 *   · `exchange=binance` → HTTP 200 인데 `source:"none"` · candles **0개**
 *   · `exchange=bybit`   → HTTP 200 · `source:"none"` · candles **0개**
 *   · `exchange=okx`     → HTTP 200 · `source:"public"` · candles 정상(3회 연속)
 * 티커에서 본 것과 같은 그림이다 — 그래서 지금 PC 는 시세는 OKX 로 뜨는데
 * 그 아래 차트만 "캔들 없음 (binance 공개 API)" 로 비어 있었다.
 *
 * ★같이 못박는 것 — 잣대는 하나도 안 느슨해지지 않는다★ 거래소를 바꿔 두드려도
 * 통과 조건은 그대로 `source === 'public'` + 시장 일치 + 캔들이 실제로 있을 것이다.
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

const bar = { time: 1787875200000, open: 80212, high: 80676.5, low: 80111.7, close: 80544.2, volume: 2971.3 }

/** 운영에서 바이낸스가 실제로 내려주는 모양 — 200 인데 source none · 빈 배열. */
const binanceEmpty = { exchange: 'binance', source: 'none', market_type: 'spot', candles: [] }
const okxSpotCandles = { exchange: 'okx', source: 'public', market_type: 'spot', candles: [bar] }
const okxPerpCandles = { exchange: 'okx', source: 'public', market_type: 'future', candles: [bar] }

describe('fetchGlobalCandlesAcross — 살아 있는 거래소에서 캔들을 가져온다', () => {
  it('★바이낸스가 빈 배열이어도 OKX 가 살아 있으면 차트가 그려진다(실측 그대로)★', async () => {
    const asked = exchangeAwareFetch({ binance: { body: binanceEmpty }, okx: { body: okxSpotCandles } })
    const res = await fetchGlobalCandlesAcross('BTC/USDT', 'binance', '1h', 2)
    expect(res.candles).toHaveLength(1)
    expect(res.candles[0].close).toBe(80544.2)
    expect(asked).toEqual(['binance', 'okx'])
  })

  it('캔들을 준 거래소를 밝힌다 — 응답이 스스로 말한 것을 쓴다', async () => {
    exchangeAwareFetch({ binance: { body: binanceEmpty }, okx: { body: okxSpotCandles } })
    expect((await fetchGlobalCandlesAcross('BTC/USDT', 'binance')).exchange).toBe('okx')
  })

  it('바이낸스가 살아 있으면 OKX 는 아예 안 두드린다 — 라벨과 캔들이 저절로 맞는다', async () => {
    const asked = exchangeAwareFetch({
      binance: { body: { exchange: 'binance', source: 'public', market_type: 'spot', candles: [bar] } },
      okx: { body: okxSpotCandles },
    })
    const res = await fetchGlobalCandlesAcross('BTC/USDT', 'binance')
    expect(res.exchange).toBe('binance')
    expect(asked).toEqual(['binance'])
  })

  it('★인스턴스 거래소(bybit)는 후보 표에 없어도 반드시 먼저 시도한다★', async () => {
    const asked = exchangeAwareFetch({ okx: { body: okxPerpCandles } })
    await fetchGlobalCandlesAcross('BTC/USDT:USDT', 'bybit')
    expect(asked).toEqual(['bybit', 'binance', 'okx'])
  })

  it('전부 실패하면 빈 캔들과 **두드려 본 거래소 목록**을 낸다 — 사유가 거짓말하지 않게', async () => {
    exchangeAwareFetch({ binance: { body: binanceEmpty } })
    const res = await fetchGlobalCandlesAcross('BTC/USDT', 'binance')
    expect(res.candles).toEqual([])
    expect(res.exchange).toBeNull()
    expect(res.tried).toEqual(['binance', 'okx'])
  })

  it('★한 번 성공한 거래소를 다음 조회에서 먼저 두드린다★ — 죽은 쪽 타임아웃만큼 밀리지 않게', async () => {
    exchangeAwareFetch({ okx: { body: okxSpotCandles } })
    await fetchGlobalCandlesAcross('BTC/USDT', 'binance')
    const asked = exchangeAwareFetch({ okx: { body: okxSpotCandles } })
    await fetchGlobalCandlesAcross('BTC/USDT', 'binance')
    expect(asked).toEqual(['okx'])
  })
})

describe('잣대는 하나도 안 느슨해지지 않는다', () => {
  it('source 가 public 이 아니면 캔들이 와도 쓰지 않는다(가짜 캔들 금지)', async () => {
    exchangeAwareFetch({
      binance: { body: { exchange: 'binance', source: 'mock', market_type: 'spot', candles: [bar] } },
      okx: { body: { exchange: 'okx', source: 'none', market_type: 'spot', candles: [] } },
    })
    expect((await fetchGlobalCandlesAcross('BTC/USDT', 'binance')).candles).toEqual([])
  })

  it('★현물을 물었는데 선물 캔들이라고 밝히면 버리고 다음 거래소로 간다★', async () => {
    const asked = exchangeAwareFetch({
      binance: { body: { exchange: 'binance', source: 'public', market_type: 'future', candles: [bar] } },
      okx: { body: okxSpotCandles },
    })
    const res = await fetchGlobalCandlesAcross('BTC/USDT', 'binance')
    expect(res.exchange).toBe('okx')
    expect(asked).toEqual(['binance', 'okx'])
  })

  it('★`source:"public"` 인데 캔들 0개면 성공이 아니다★ — 빈 차트로 멈추지 않고 다음을 두드린다', async () => {
    const asked = exchangeAwareFetch({
      binance: { body: { exchange: 'binance', source: 'public', market_type: 'spot', candles: [] } },
      okx: { body: okxSpotCandles },
    })
    expect((await fetchGlobalCandlesAcross('BTC/USDT', 'binance')).exchange).toBe('okx')
    expect(asked).toEqual(['binance', 'okx'])
  })
})

describe('조각 ㊹ 이 물은 것 — 캔들과 티커는 같은 기억을 쓴다', () => {
  it('캔들이 OKX 에서 왔으면 그 다음 티커도 OKX 부터 두드린다', async () => {
    exchangeAwareFetch({ binance: { body: binanceEmpty }, okx: { body: okxSpotCandles } })
    await fetchGlobalCandlesAcross('BTC/USDT', 'binance')
    const asked = exchangeAwareFetch({
      okx: { body: { exchange: 'okx', source: 'public', market_type: 'spot', ticker: { last: 80806.3 } } },
    })
    await fetchGlobalTickerAcross('BTC/USDT', 'binance')
    expect(asked).toEqual(['okx'])
  })
})
