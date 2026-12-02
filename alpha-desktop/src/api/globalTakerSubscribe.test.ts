import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchGlobalTickerAcross, fetchKrTradingFee, lastGlobalTaker, subscribeGlobalTaker,
  resetGlobalQuoteExchangeMemory,
} from './coinmarket'
import { getAuthToken } from './backend'

vi.mock('./backend', async () => {
  const actual = await vi.importActual<typeof import('./backend')>('./backend')
  return { ...actual, getAuthToken: vi.fn(() => 'test-token') }
})

/**
 * 공시 요율이 들어온 **그 자리에서** 화면에 알린다 (조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵃ).
 *
 * ★왜 필요한가(실측 — 추측 0건)★ 요율 memo(`globalTakerMemo`)는 모듈 변수라
 * 써 넣어도 리액트가 모른다. 그런데 그 값을 채우는 것은 주문패널이 아니라
 * **종목바·차트**의 5초 폴링(`StockInfoBar.tsx:145` · `CoinChartPanel.tsx:474`)이고,
 * 주문패널이 다시 렌더되는 계기는 제 잔고 폴링 **15초**(`CoinOrderPanel.tsx:180`)
 * 뿐이다 — 미연결·`canAskBalance` 가 아닌 회에는 그 인터벌조차 안 돈다.
 * 그래서 요율이 이미 손에 들어와 있는데도 패널은 종전 「0.05% 가정」을 세워 두었고,
 * 그 사이에 누른 [10/25/50/100%] 매수는 **가정 요율**로 수량을 잡았다.
 * 실측(2026-09-06)에서 바이낸스 현물 BTC/USDT 테이커는 0.1% 로 가정의 두 배라,
 * 그 수량은 예산을 넘겨 거래소가 「잔액 부족」으로 되돌린다.
 *
 * ★같이 못박는 것★ 새 요청은 0건이다 — 이 테스트가 두드리는 것은 종목바가
 * 어차피 두드리는 `/api/futures/ticker` 하나뿐이고, 구독은 그 응답이 memo 에
 * 값을 남길 때만 깨어난다.
 */

let originalFetch: typeof globalThis.fetch

beforeEach(() => { originalFetch = globalThis.fetch; resetGlobalQuoteExchangeMemory() })
afterEach(() => { globalThis.fetch = originalFetch; vi.restoreAllMocks() })

function tickerFetch(body: unknown) {
  globalThis.fetch = vi.fn(() =>
    Promise.resolve(new Response(JSON.stringify(body), { status: 200 })),
  ) as unknown as typeof globalThis.fetch
}

const spot = (taker: number | null) => ({
  exchange: 'binance', source: 'public', market_type: 'spot',
  ticker: { last: 80402.2 }, taker,
})

describe('subscribeGlobalTaker — 요율이 들어온 자리에서 화면을 깨운다', () => {
  it('★폴링이 요율을 남기는 순간 구독자가 불린다 — 다음 렌더를 기다리지 않는다★', async () => {
    const seen = vi.fn()
    const off = subscribeGlobalTaker(seen)
    tickerFetch(spot(0.001))
    await fetchGlobalTickerAcross('AAA/USDT', 'binance')
    expect(seen).toHaveBeenCalledTimes(1)
    expect(lastGlobalTaker('AAA/USDT', 'binance')).toBe(0.001)
    off()
  })

  it('★같은 요율이 다시 와도 깨우지 않는다★ 종목바는 5초마다 같은 값을 싣고 온다 — '
    + '그때마다 렌더하면 저사양 PC 에서 주문패널이 헛돈다', async () => {
    const seen = vi.fn()
    const off = subscribeGlobalTaker(seen)
    tickerFetch(spot(0.001))
    await fetchGlobalTickerAcross('BBB/USDT', 'binance')
    await fetchGlobalTickerAcross('BBB/USDT', 'binance')
    await fetchGlobalTickerAcross('BBB/USDT', 'binance')
    expect(seen).toHaveBeenCalledTimes(1)
    off()
  })

  it('요율이 실제로 바뀌면 다시 깨운다 — 그 값으로 수량을 다시 잡아야 한다', async () => {
    const seen = vi.fn()
    const off = subscribeGlobalTaker(seen)
    tickerFetch(spot(0.001))
    await fetchGlobalTickerAcross('CCC/USDT', 'binance')
    tickerFetch(spot(0.0004))
    await fetchGlobalTickerAcross('CCC/USDT', 'binance')
    expect(seen).toHaveBeenCalledTimes(2)
    expect(lastGlobalTaker('CCC/USDT', 'binance')).toBe(0.0004)
    off()
  })

  it('해지하면 더는 불리지 않는다 — 패널이 사라진 뒤에 렌더를 시키지 않는다', async () => {
    const seen = vi.fn()
    subscribeGlobalTaker(seen)()
    tickerFetch(spot(0.001))
    await fetchGlobalTickerAcross('DDD/USDT', 'binance')
    expect(seen).not.toHaveBeenCalled()
  })

  it('★요율을 안 싣는 옛 빌드는 아무도 깨우지 않는다★ 「모른다」는 화면을 바꿀 이유가 '
    + '아니다 — 그 회는 종전 가정 그대로다', async () => {
    const seen = vi.fn()
    const off = subscribeGlobalTaker(seen)
    tickerFetch({ exchange: 'binance', source: 'public', market_type: 'spot', ticker: { last: 1 } })
    await fetchGlobalTickerAcross('EEE/USDT', 'binance')
    expect(seen).not.toHaveBeenCalled()
    expect(lastGlobalTaker('EEE/USDT', 'binance')).toBeNull()
    off()
  })

  it('거래소·심볼이 다르면 각각 깨운다 — 요율은 마켓마다 다르다', async () => {
    const seen = vi.fn()
    const off = subscribeGlobalTaker(seen)
    tickerFetch(spot(0.001))
    await fetchGlobalTickerAcross('FFF/USDT', 'binance')
    tickerFetch({ ...spot(0.001), exchange: 'okx' })
    await fetchGlobalTickerAcross('FFF/USDT', 'okx')
    expect(seen).toHaveBeenCalledTimes(2)
    expect(lastGlobalTaker('FFF/USDT', 'okx')).toBe(0.001)
    off()
  })
})

/**
 * 국내(업비트) 계정별 수수료율 — 1회 조회가 **같은 memo**에 남는지
 * (2026-10-18, BACKLOG ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵇ). `CoinOrderPanel` 은 거래소가 무엇이든
 * `lastGlobalTaker` 하나만 구독하므로, 이 함수가 그 memo 를 채우는지가 계약이다.
 */
describe('fetchKrTradingFee — 국내 거래소 실제 요율도 같은 memo 를 쓴다', () => {
  it('known:true 면 memo 에 남는다 — CoinOrderPanel 이 그대로 읽는다', async () => {
    globalThis.fetch = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ known: true, taker: 0.0005 }), { status: 200 })),
    ) as unknown as typeof globalThis.fetch

    await fetchKrTradingFee('BTC', 'upbit')
    expect(lastGlobalTaker('BTC', 'upbit')).toBe(0.0005)
  })

  it('known:false 면 memo 를 건드리지 않는다 — 종전 「0.05% 가정」 그대로다(§178)', async () => {
    globalThis.fetch = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ known: false, taker: null }), { status: 200 })),
    ) as unknown as typeof globalThis.fetch

    await fetchKrTradingFee('ETH', 'bithumb')
    expect(lastGlobalTaker('ETH', 'bithumb')).toBeNull()
  })

  it('로그인하지 않았으면 애초에 요청하지 않는다', async () => {
    vi.mocked(getAuthToken).mockReturnValueOnce(null)
    const spy = vi.fn()
    globalThis.fetch = spy as unknown as typeof globalThis.fetch

    await fetchKrTradingFee('BTC', 'upbit')
    expect(spy).not.toHaveBeenCalled()
  })

  it('조회가 실패해도(네트워크 오류) 조용히 물러난다 — memo 는 그대로다', async () => {
    globalThis.fetch = vi.fn(() => Promise.reject(new Error('network down'))) as unknown as typeof globalThis.fetch

    await expect(fetchKrTradingFee('XRP', 'upbit')).resolves.toBeUndefined()
    expect(lastGlobalTaker('XRP', 'upbit')).toBeNull()
  })
})
